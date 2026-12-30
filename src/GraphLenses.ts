import type { App, TFile } from "obsidian";
import type { O3LinkType } from "./O3LinkType";
import { normalizeLensReadProperties } from "./link-types/LensLinkTypeDefinition";
import { resolveVisibleRelationshipSelector } from "./graph-application/GraphRelationshipEdgePolicy";
import type { ObsidianGraphLinkResolver, ObsidianGraphLinkTarget } from "./graph-application/ObsidianGraphLinkResolver";

interface LensResolvedTarget {
  target: ObsidianGraphLinkTarget;
  properties: string[];
}

export function resolveLensTargets(resolver: ObsidianGraphLinkResolver, sourceFile: TFile, linkType: O3LinkType, includeMissing = false): LensResolvedTarget[] {
  const properties = normalizeLensReadProperties(linkType.properties ?? linkType.property);
  const byPath = new Map<string, LensResolvedTarget>();
  for (const property of properties) {
    const configured = { property, linkDiscoveryDirection: linkType.linkDiscoveryDirection };
    for (const target of resolver.resolveLinkedTargets(sourceFile, configured, { includePropertyAliases: false })) {
      if (target.missing && !includeMissing) continue;
      const existing = byPath.get(target.path);
      if (existing) {
        if (!existing.properties.includes(property)) existing.properties.push(property);
        continue;
      }
      byPath.set(target.path, { target, properties: [property] });
    }
  }
  return Array.from(byPath.values());
}

export function lensRuntimeGraphPath(definitionId: string): string {
  return `__nosygraph_lens__/${encodeURIComponent(String(definitionId ?? "").trim())}`;
}

export function visibleSelectors(app: App, rawValue: unknown, registry: O3LinkType[], ownerPath: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (raw: unknown): void => {
    if (raw == null) return;
    if (Array.isArray(raw)) {
      for (const item of raw) add(item);
      return;
    }
    if (typeof raw === "object") {
      const obj = raw as Record<string, unknown>;
      for (const key of ["property", "key", "name", "value", "path", "link"]) {
        if (obj[key] !== undefined) {
          add(obj[key]);
          return;
        }
      }
      return;
    }
    const text = String(raw ?? "").trim();
    if (!text) return;
    const parts = splitGraphLinkTypeListText(text);
    for (const part of parts) {
      const selector = resolveVisibleRelationshipSelector(part, registry, (path) =>
        (app.metadataCache.getFirstLinkpathDest(path, ownerPath)
          ?? app.metadataCache.getFirstLinkpathDest(path, ""))?.path
      );
      const normalized = selector.trim().toLowerCase();
      if (!normalized || seen.has(normalized)) continue;
      seen.add(normalized);
      out.push(normalized);
    }
  };
  add(rawValue);
  return out;
}

export function splitGraphLinkTypeListText(textRaw: string): string[] {
  const text = String(textRaw ?? "").trim();
  if (!text) return [];
  const out: string[] = [];
  const wikiLinkPattern = /\[\[[^\]]+\]\]/g;
  let cursor = 0;
  const addPlain = (plain: string): void => {
    for (const part of plain.split(/[\s,;]+/).map((value) => value.trim()).filter(Boolean)) {
      out.push(part);
    }
  };
  for (const match of text.matchAll(wikiLinkPattern)) {
    const index = match.index ?? 0;
    addPlain(text.slice(cursor, index));
    out.push(match[0]);
    cursor = index + match[0].length;
  }
  addPlain(text.slice(cursor));
  return out;
}
