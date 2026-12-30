import { type App, TFile } from "obsidian";
import { normalizeGraphGroupingRules, type GraphGroupingRule } from "./GraphGroupingRules";
import { DEFAULT_GRAPH_PROPERTY_KEYS, type GraphPropertyKeys } from "./GraphPropertyKeys";
import { validTaskGroupsKey, selectionKeys } from "./ProjectSelection";
import { extractLinkPath, resolveWikiLinkArray } from "./linkResolver";
import { frontmatterMatchesIdentifier } from "./NoteTypeIdentifier";
import { DEFAULT_GROUP_PROPERTY_KEYS, normalizeGroupPropertyKeys, type GroupPropertyKeys } from "./NoteTypePropertyKeys";
import { O3GraphGroup } from "./O3GraphGroup";
import type { LensSettings } from "./gantt/LensRows";

type Data = Record<string, unknown>;
export const groupFields = Object.keys(DEFAULT_GROUP_PROPERTY_KEYS) as (keyof GroupPropertyKeys)[];
export function groupAliases(keys: GroupPropertyKeys, field: keyof GroupPropertyKeys) {
  return new Set([keys[field], DEFAULT_GROUP_PROPERTY_KEYS[field]].map(k => k.trim().toLowerCase()));
}
type GroupSettings = Pick<LensSettings, "groupPropertyKeys" | "noteTypeIdentifiers">;
export function checkFields(settings: GroupSettings, data: Data) {
  const keys = normalizeGroupPropertyKeys(settings.groupPropertyKeys);
  const seen = new Set([settings.noteTypeIdentifiers.styleRule.property.trim().toLowerCase()]);
  for (const field of groupFields) {
    const aliases = groupAliases(keys, field);
    if ([...aliases].some(k => seen.has(k)) || Object.keys(data).filter(k => aliases.has(k.trim().toLowerCase())).length > 1)
      throw new Error("Ambiguous Style Rule field " + field);
    aliases.forEach(k => seen.add(k));
  }
  return keys;
}
export function parseLinkedDefinition(app: App, path: string, data: Data, settings: LensSettings) {
  const ids = settings.noteTypeIdentifiers;
  if (!frontmatterMatchesIdentifier(data, ids.group, app, path) ||
    (ids.styleRule && frontmatterMatchesIdentifier(data, ids.styleRule, app, path))) return;
  const read = (key: string, fallback: string) => {
    const names = Object.keys(data).filter(k => [key.toLowerCase(), fallback.toLowerCase()].includes(k.trim().toLowerCase()));
    if (names.length > 1) throw new Error("Ambiguous Group property " + key);
    return names.length ? data[names[0]] : undefined;
  };
  const assignment = settings.groupTypeAssignmentKey || "assignmentProperty";
  const discovery = settings.linkTypePropertyKeys?.linkDiscoveryDirection || "linkDiscoveryDirection";
  const reserved = [ids.group.property.trim().toLowerCase()];
  if ([assignment, discovery, "assignmentProperty", "linkDiscoveryDirection"].some(key => reserved.includes(key.toLowerCase())) ||
    [assignment, "assignmentProperty"].some(key => [discovery.toLowerCase(), "linkdiscoverydirection"].includes(key.toLowerCase())))
    throw new Error("Group assignment, discovery and identifier fields need distinct mappings.");
  const raw = read(assignment, "assignmentProperty");
  if (raw === undefined) return;
  const fields = (Array.isArray(raw) ? raw : [raw]).map(k => typeof k === "string" ? k.trim() : "");
  const direction = read(discovery, "linkDiscoveryDirection") ?? "outgoing";
  if (!fields.length || fields.some(k => !validTaskGroupsKey(k, settings.graphPropertyKeys)) ||
    new Set(fields.map(k => k.toLowerCase())).size !== fields.length ||
    (direction !== "incoming" && direction !== "both" && direction !== "outgoing"))
    throw new Error("Invalid assignmentProperty or linkDiscoveryDirection in " + path);
  return { fields, direction } as const;
}

export function parseStyleRule(app: App, path: string, data: Data, settings: GroupSettings) {
  if (!frontmatterMatchesIdentifier(data, settings.noteTypeIdentifiers.styleRule, app, path) ||
      frontmatterMatchesIdentifier(data, settings.noteTypeIdentifiers.group, app, path)) return;
  const g = O3GraphGroup.parse(data, checkFields(settings, data));
  if (g.property && (g.operator === "exists" || (["equals", "contains"].includes(g.operator) && String(g.value ?? "").trim()))) return g;
}

export function linkedDefinition(app: App, file: TFile, data: Data, settings: LensSettings) {
  return parseLinkedDefinition(app, file.path, data, settings);
}

export function definition(app: App, file: TFile, data: Data, settings: GroupSettings) {
  if (parseStyleRule(app, file.path, data, settings))
    return new O3GraphGroup(file, data, settings.groupPropertyKeys);
}

export function groupEntries(raw: unknown): unknown[] {
  return Array.isArray(raw) ? raw : typeof raw === "string" ? raw.split(",") : [raw];
}
export function groupReference(app: App, item: unknown, source: string) {
  if (typeof item !== "string") return;
  const text = item.trim();
  const link = extractLinkPath(text);
  if (!link && /[[\]#|]/.test(text)) return;
  const [file] = resolveWikiLinkArray(app, [text], source);
  if (!(file instanceof TFile) || file.extension !== "md" || file.path === source || app.vault.getAbstractFileByPath(file.path) !== file) return;
  const path = link ?? text;
  const full = path.replace(/\.md$/i, "") + ".md";
  const local = source.slice(0, source.lastIndexOf("/") + 1) + full;
  if (!path.startsWith(".") && full !== file.path && local !== file.path &&
    app.metadataCache.fileToLinktext?.(file, source, true)?.includes("/")) return;
  return file;
}

export function groupInputs(data: Data, settings: LensSettings) {
  const aliases = selectionKeys(settings.graphPropertyKeys, "activeGroups");
  return Object.entries(data).filter(([k]) => aliases.has(k.trim().toLowerCase()));
}
export function groupDraft(app: App, owner: TFile, data: Data, settings: LensSettings,
  cache: Map<TFile, Data>, restore = false, style = false) {
  const field = style ? "activeStyleRules" : "activeGroups";
  const inputs = Object.entries(data).filter(([k]) => selectionKeys(settings.graphPropertyKeys, field).has(k.trim().toLowerCase()));
  const inherited = style && (restore || !inputs.length);
  const raw = inherited ? settings.defaultActiveStyleRules ?? [] : inputs.length ? inputs[0][1] : [];
  const entries = groupEntries(raw);
  const ids = new Set<string>(), missing: string[] = [];
  const references = entries.map((item: unknown) => {
    const file = groupReference(app, item, owner.path);
    if (file && cache.has(file) && !ids.has(file.path)) ids.add(file.path);
    else {
      const fm = file && app.metadataCache.getFileCache(file)?.frontmatter;
      const other = style ? "group" : "styleRule";
      const hint = file && fm && frontmatterMatchesIdentifier(fm, settings.noteTypeIdentifiers[other], app, file.path)
        ? " belongs in " + (style ? "Groups" : "Style Rules") : "";
      missing.push(String(JSON.stringify(item)) + hint);
    }
    return file;
  });
  const keys = settings.graphPropertyKeys;
  const aliases = selectionKeys(keys, field);
  const ambiguous = inputs.some(([k]) => k !== k.trim()) || inputs.length > 1 ||
    aliases.has(settings.noteTypeIdentifiers.graph.property.trim().toLowerCase()) ||
    (Object.keys(DEFAULT_GRAPH_PROPERTY_KEYS) as (keyof typeof keys)[]).some(k => k !== field &&
      [...selectionKeys(keys, k)].some(name => aliases.has(name)));
  const base = { style, entries, inputs: JSON.stringify(inputs), config: JSON.stringify([keys[field], settings.groupPropertyKeys,
    settings.noteTypeIdentifiers, settings.groupTypeAssignmentKey, settings.linkTypePropertyKeys?.linkDiscoveryDirection]), defaults: JSON.stringify(settings.defaultActiveStyleRules), ids: [...ids],
    inherited, missing: [...missing], references };
  return { base, ids: [...ids], missing, inherited, ambiguous, chosen: restore, files: cache };
}
export type GroupDraft = ReturnType<typeof groupDraft>;
export function groupChanged(d?: GroupDraft) {
  return !!d && (d.base.inherited !== d.inherited ||
    (!d.inherited && JSON.stringify([d.ids, d.missing]) !== JSON.stringify([d.base.ids, d.base.missing])));
}
export function validateGroups(app: App, owner: TFile, data: Data, settings: LensSettings, draft: GroupDraft,
  cache: Map<TFile, Data>) {
  const b = draft.base;
  const fresh = groupDraft(app, owner, data, settings, cache, false, b.style);
  const defaults = draft.inherited ? groupDraft(app, owner, data, settings, cache, true, b.style) : undefined;
  if (fresh.ambiguous || draft.missing.length || !settings.graphPropertyKeys[b.style ? "activeStyleRules" : "activeGroups"]?.trim() ||
    b.inputs !== fresh.base.inputs || b.config !== fresh.base.config ||
    b.references.some((f, i) => f !== fresh.base.references[i]) ||
    ((b.inherited || draft.inherited) && b.defaults !== fresh.base.defaults) ||
    (defaults && (defaults.missing.length || JSON.stringify(defaults.ids) !== JSON.stringify(draft.ids))))
    throw new Error("Selection changed or ambiguous. Check references, mappings and defaults.");
  for (const id of draft.ids) {
    const file = app.vault.getAbstractFileByPath(id);
    const data = file instanceof TFile ? cache.get(file) ?? {} : {};
    const valid = file instanceof TFile && (b.style ? definition(app, file, data, settings) : linkedDefinition(app, file, data, settings));
    if (!(file instanceof TFile) || file === owner || !draft.files.has(file) || /[#|[\]\r\n]/.test(id)
      || !valid
      || groupReference(app, "[[" + id + "]]", owner.path) !== file)
      throw new Error("Project options · Check " + id + " and reload.");
  }
}

export function readStyleSelection(data: Data, keys: GraphPropertyKeys, defaults: string[] = []) {
  const aliases = selectionKeys(keys, "activeStyleRules");
  const entries = Object.entries(data).filter(([name]) => aliases.has(name.trim().toLowerCase()));
  if (!entries.length) return defaults;
  return entries.length === 1 ? entries[0][1] ?? [] : [];
}

export function loadStyleRules(app: App, source: string, raw: unknown, settings: GroupSettings) {
  const files = new Set<TFile>();
  const rules: GraphGroupingRule[] = [];
  for (const item of groupEntries(raw)) {
    const file = groupReference(app, item, source);
    if (!file || files.has(file)) continue;
    files.add(file);
    const data = app.metadataCache.getFileCache(file)?.frontmatter;
    if (!data) continue;
    try {
      const rule = definition(app, file, data, settings);
      if (rule) rules.push(...normalizeGraphGroupingRules([{ ...rule, iconSourcePath: file.path }]));
    } catch {
      // Keep watching ambiguous definitions for repairs made outside the panel.
    }
  }
  return { files: [...files], rules };
}

export function evaluateStyle(rules: GraphGroupingRule[], data: Data) {
  let color: string | undefined, icon: string | undefined, iconSourcePath: string | undefined;
  for (const rule of rules) {
    const raw = Object.entries(data).find(([key]) => key.trim().toLowerCase() === rule.property.toLowerCase())?.[1];
    const expected = rule.value ?? "";
    const matches = rule.operator === "exists" ? raw != null && !(typeof raw === "string" && !raw.trim())
      : expected && (Array.isArray(raw) ? raw : [raw]).some(item => rule.operator === "equals"
        ? String(item ?? "") === expected : String(item ?? "").includes(expected));
    if (!matches) continue;
    if (rule.colorExplicit) color ??= rule.color;
    if (!icon && rule.icon) {
      icon = rule.icon;
      iconSourcePath = rule.iconSourcePath;
    }
    if (color && icon) break;
  }
  return color || icon ? { ...(color ? { color } : {}), ...(icon ? { icon, iconSourcePath } : {}) } : null;
}
