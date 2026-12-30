import { type App, TFile } from "obsidian";
import { type GraphPropertyKeys, readFrontmatterProperty, readFrontmatterPropertyByKey } from "./GraphPropertyKeys";
import { resolveEffectiveRootProperties } from "./GraphRootPropertyResolver";
import { resolveGraphPropertyFiles } from "./ObsidianGraphNoteLinkPaste";
import { NONE_LINK_TYPE } from "./linkResolver";
import { ObsidianBaseViewFilterResolver, type ConnectedBaseFilterResult } from "./ObsidianBaseViewFilterResolver";

import type { DefaultLenses, LensSource } from "./DefaultLenses";
import { DEFAULT_NOTE_TYPE_IDENTIFIERS, frontmatterMatchesIdentifier } from "./NoteTypeIdentifier";
import { hasFrontmatterProperty } from "./GraphPropertyKeys";
import { hasNonEmptyGraphValue } from "./ObsidianGraphCapability";

export type MemberSource = LensSource | {
  kind: "property";
  property: string;
} | {
  kind: "body";
} | {
  kind: "base";
  basePath: string;
  viewName: string | null;
  filterId: string | null;
};

export interface DirectRoots {
  files: TFile[];
  rawValues: unknown[];
  propertyNames: string[];
  sources: Map<string, MemberSource[]>;
}

export interface ProjectMembership {
  files: TFile[];
  roots: DirectRoots;
  bases: ConnectedBaseFilterResult;
  sources: Map<string, MemberSource[]>;
}

export function resolveBodyFiles(app: App, owner: TFile | null): TFile[] {
  if (!owner)
    return [];
  const links = app.metadataCache.getFileCache(owner)?.links ?? [];
  const files: TFile[] = [];
  const seen = new Set<string>();
  for (const link of links) {
    const linkpath = String(link.link ?? "").trim();
    if (!linkpath)
      continue;
    const target = app.metadataCache.getFirstLinkpathDest(linkpath, owner.path);
    if (!(target instanceof TFile))
      continue;
    if (seen.has(target.path))
      continue;
    seen.add(target.path);
    files.push(target);
  }
  return files;
}

export function resolveDirectRoots(
  app: App,
  owner: TFile | null,
  fm: Record<string, unknown>,
  keys: GraphPropertyKeys,
  defaults: readonly string[],
  readBody: () => TFile[] = () => resolveBodyFiles(app, owner)
): DirectRoots {
  const effective = resolveEffectiveRootProperties(fm, keys, defaults);
  const files: TFile[] = [];
  const rawValues: unknown[] = [];
  const propertyNames: string[] = [];
  const sources = new Map<string, MemberSource[]>();
  const seen = new Set<string>();
  const fmKeys = Object.keys(fm);
  for (const name of effective.propertyNames) {
    const trimmedName = name.trim();
    const desired = trimmedName.toLowerCase();
    const exactKey = fmKeys.includes(name) ? name : fmKeys.includes(trimmedName) ? trimmedName : undefined;
    const actualKey = exactKey ?? fmKeys.find(key => key.trim().toLowerCase() === desired);
    const raw = readFrontmatterProperty(fm, name);
    propertyNames.push(name);
    rawValues.push(raw);
    const isNone = desired === NONE_LINK_TYPE.toLowerCase();
    const candidates = isNone ? readBody() : resolveGraphPropertyFiles(app, raw, owner?.path ?? "");
    const source: MemberSource = isNone ? { kind: "body" } : { kind: "property", property: actualKey ?? name };
    const seenForProperty = new Set<string>();
    for (const candidate of candidates) {
      if (!(candidate instanceof TFile))
        continue;
      const path = candidate.path;
      if (seenForProperty.has(path))
        continue;
      seenForProperty.add(path);
      if (!seen.has(path)) {
        seen.add(path);
        files.push(candidate);
      }
      const existing = sources.get(path);
      if (existing) {
        existing.push(source);
      }
      else {
        sources.set(path, [source]);
      }
    }
  }
  return { files, rawValues, propertyNames, sources };
}

export function mergeProjectMembership(
  roots: DirectRoots,
  bases: ConnectedBaseFilterResult
): ProjectMembership {
  const sources = new Map<string, MemberSource[]>();
  for (const [path, members] of roots.sources) {
    sources.set(path, [...members]);
  }
  const files: TFile[] = [];
  const seen = new Set<string>();
  for (const file of [...roots.files, ...bases.files]) {
    if (seen.has(file.path))
      continue;
    seen.add(file.path);
    files.push(file);
  }
  for (const result of bases.results) {
    const baseFile = result.baseFile;
    if (result.status !== "resolved" || !baseFile)
      continue;
    const inResult = new Set<string>();
    for (const file of result.files) {
      if (inResult.has(file.path))
        continue;
      inResult.add(file.path);
      const member: MemberSource = {
        kind: "base",
        basePath: baseFile.path,
        viewName: result.viewName,
        filterId: result.filterId
      };
      const existing = sources.get(file.path);
      if (existing)
        existing.push(member);
      else
        sources.set(file.path, [member]);
    }
  }
  return { files, roots, bases, sources };
}

export async function resolveProjectMembership(
  app: App,
  owner: TFile,
  fm: Record<string, unknown>,
  keys: GraphPropertyKeys,
  defaults: readonly string[],
  resolver: Pick<ObsidianBaseViewFilterResolver, "resolveAll"> = new ObsidianBaseViewFilterResolver(app),
  roots: DirectRoots = resolveDirectRoots(app, owner, fm, keys, defaults),
  lenses?: DefaultLenses,
  identifier = DEFAULT_NOTE_TYPE_IDENTIFIERS.graph
): Promise<ProjectMembership> {
  const bases = await resolver.resolveAll(readFrontmatterPropertyByKey(fm, keys, "connectedBaseFilter"), owner);
  const result = mergeProjectMembership(roots, bases);
  if (!lenses || frontmatterMatchesIdentifier(fm, identifier, app, owner.path)
    || hasFrontmatterProperty(fm, keys, "rootNodeProperties")
    || hasNonEmptyGraphValue(readFrontmatterPropertyByKey(fm, keys, "connectedBaseFilter"))) return result;
  for (const { file, source } of lenses.members(owner)) {
    const existing = result.sources.get(file.path);
    if (existing) existing.push(source);
    else {
      result.files.push(file);
      result.sources.set(file.path, [source]);
    }
  }
  return result;
}
