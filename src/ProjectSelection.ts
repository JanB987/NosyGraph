import type { App, TFile } from "obsidian";
import { DEFAULT_GRAPH_PROPERTY_KEYS, hasFrontmatterProperty, readFrontmatterPropertyByKey, type GraphPropertyKeys } from "./GraphPropertyKeys";
import { splitGraphLinkTypeListText, visibleSelectors } from "./GraphLenses";
import { resolveVisibleRelationshipDefinitions } from "./graph-application/GraphRelationshipEdgePolicy";
import { evaluateLinkTypeActivation } from "./link-types/LinkTypeActivationPolicy";
import { resolveWikiLinkArray } from "./linkResolver";
import type { LinkTypeRegistry } from "./LinkTypeRegistry";
import type { O3LinkType } from "./O3LinkType";

export const fields = ["activeLinkTypes", "activeOverlayLinkTypes", "visibleLinkTypes"] as const;
const normalize = (s: string) => s.trim().toLowerCase();
type Data = Record<string, unknown>;

export function selectionKeys(keys: GraphPropertyKeys, key: keyof GraphPropertyKeys) {
  return new Set([keys[key], DEFAULT_GRAPH_PROPERTY_KEYS[key]].filter(Boolean).map(normalize));
}

export function validTaskGroupsKey(name: string, keys: GraphPropertyKeys) {
  const key = normalize(name);
  return !!key && !/[\r\n]/.test(name) && !["position", "__proto__", "constructor", "prototype"].includes(key) &&
    !(Object.keys(DEFAULT_GRAPH_PROPERTY_KEYS) as (keyof GraphPropertyKeys)[]).some(k => selectionKeys(keys, k).has(key));
}

function isRecord(value: unknown): value is Data {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function entries(value: unknown, issues: string[], visible = false): string[] {
  const values: unknown[] = Array.isArray(value) ? value : [value];
  return values.flatMap(item => {
    if (visible && isRecord(item)) {
      const names = Object.keys(item);
      if (names.length === 1 && ["property", "key", "name", "value", "path", "link"].includes(names[0]))
        return entries(item[names[0]], issues, true);
    }
    if (typeof item !== "string" || !item.trim()) {
      issues.push("Invalid LinkType selection entry");
      return [];
    }
    if (visible) {
      const tokens = splitGraphLinkTypeListText(item);
      if (!tokens.length) issues.push("Invalid selector " + item);
      return tokens;
    }
    return Array.isArray(value) || /^\[\[[^\]]+\]\]$/.test(item.trim())
      ? [item.trim()] : item.split(",").map(s => s.trim());
  });
}

export function selectionConflict(definitions: O3LinkType[]) {
  const candidates = definitions.map(d => ({ id: d.definitionId, property: d.properties[0], properties: d.properties, semantic: d.semantic }));
  for (const [i, candidate] of candidates.entries()) {
    const result = evaluateLinkTypeActivation(candidates.slice(0, i), candidate);
    if (!result.accepted) {
      const c = result.conflicts[0];
      return [c.existingDefinitionId, "and", c.requestedDefinitionId, "both read", c.property].join(" ");
    }
  }
}

export async function resolveProjectSelection(app: App, owner: TFile, fm: Data, keys: GraphPropertyKeys,
  registry: LinkTypeRegistry) {
  const path = owner.path;
  const issues: string[] = [];
  const [active, overlay, visible] = fields.map(field => {
    const aliases = selectionKeys(keys, field);
    const matches = Object.keys(fm).filter(k => aliases.has(normalize(k)));
    if (matches.length > 1 || (Object.keys(DEFAULT_GRAPH_PROPERTY_KEYS) as (keyof GraphPropertyKeys)[])
      .some(other => other !== field && [...selectionKeys(keys, other)].some(k => aliases.has(k)))) {
      issues.push("Ambiguous property " + keys[field]);
    }
    return hasFrontmatterProperty(fm, keys, field)
      ? entries(readFrontmatterPropertyByKey(fm, keys, field), issues, field === "visibleLinkTypes") : undefined;
  });
  const inherited = !active && !overlay && !visible;
  const refs = [...(active ?? []), ...(overlay ?? [])];
  const counts = new Map<string, number>();
  for (const f of app.vault.getFiles()) {
    if (f.extension !== "md") continue;
    const name = normalize(f.basename);
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  function reference(token: string, errors: string[]) {
    if ((token.includes("[[") || token.includes("]]")) && !/^\[\[[^\]]+\]\]$/.test(token)) {
      errors.push("Malformed link " + token);
      return;
    }
    const file = resolveWikiLinkArray(app, [token], path)[0];
    const raw = token.replace(/^\[\[/, "").split(/[|#\]]/)[0].replace(/\.md$/i, "");
    if (file && !raw.includes("/") && file.path !== path.slice(0, path.lastIndexOf("/") + 1) + raw + ".md"
      && (counts.get(normalize(raw)) ?? 0) > 1) {
      errors.push("Ambiguous link " + token);
      return;
    }
    return file;
  }
  const direct = refs.map(token => reference(token, issues));
  const links = (tokens: string[], errors: string[]) => tokens
    .filter(t => t.startsWith("[[") || t.includes("/") || /\.md$/i.test(t))
    .map(t => reference(t, errors));
  const visibleFiles = links(visible ?? [], issues);
  const discovered = registry.getAll();
  const referenced = [...direct, ...visibleFiles];
  await registry.loadReferencedFiles(referenced.filter((f): f is TFile => !!f));
  const scope = (files: (TFile | undefined)[]) => {
    const paths = new Set([...discovered.map(d => d.definitionId), ...files.map(f => f?.path)]);
    return registry.getAll().filter(d => paths.has(d.definitionId));
  };
  const explicit = direct.flatMap((file, i) => {
    const def = file && registry.getByPath(file.path);
    if (!def) issues.push("Missing definition " + refs[i]);
    return def ?? [];
  });
  function resolve(all: O3LinkType[], tokens: string[], enabled: O3LinkType[], errors: string[]) {
    return tokens.flatMap(token => {
      const key = normalize(token);
      const named = all.filter(d => normalize(d.key) === key || normalize(d.file.basename) === key);
      const exact = all.find(d => normalize(d.definitionId) === key);
      const property = all.some(d => d.property === key || d.properties.includes(key));
      if (!exact && !property && named.length > 1) {
        errors.push("Ambiguous selector " + token);
        return [];
      }
      const linked = token.startsWith("[[") || token.includes("/");
      const file = linked ? reference(token, errors) : undefined;
      if (linked && !file) {
        errors.push("Unresolved link " + token);
        return [];
      }
      const selectors = file ? [file.path] : visibleSelectors(app, token, all, path);
      const result = resolveVisibleRelationshipDefinitions(selectors, all, enabled);
      if (!result.length) errors.push("Unresolved selector " + token);
      return result;
    });
  }
  const unique = (defs: O3LinkType[]) => [...new Map(defs.map(d => [d.definitionId, d])).values()];
  const resolvedVisible = unique(resolve(scope(referenced), visible ?? [], explicit, issues));
  const selected = unique([...explicit, ...resolvedVisible]);
  const badges = selected.filter(d => d.isValid && d.isSupportedLinkType);
  for (const d of selected) if (!d.isValid || !d.isSupportedLinkType) issues.push("Invalid definition " + d.definitionId);
  const inputs = fields.map(field => Object.entries(fm).filter(([k]) => selectionKeys(keys, field).has(normalize(k))));
  const ids = (defs: O3LinkType[]) => defs.map(d => d.definitionId);
  const visibleIds = ids(resolvedVisible);
  return { owner, path, selected, badges, inherited, issues, visibleIds, hasVisible: visible !== undefined,
    signature: JSON.stringify([fields.map(k => keys[k]), inputs, ids(selected), visibleIds]) };
}

export type ProjectSelection = Awaited<ReturnType<typeof resolveProjectSelection>>;
export function draftSelection(base: ProjectSelection, inherited = base.inherited) {
  const ids = new Set((inherited ? [] : base.selected).map(d => d.definitionId));
  return { base, inherited, ids };
}
export type SelectionDraft = ReturnType<typeof draftSelection>;
export function changed({ base, inherited, ids }: SelectionDraft) {
  return inherited !== base.inherited || ids.size !== base.selected.length || base.selected.some(d => !ids.has(d.definitionId));
}
