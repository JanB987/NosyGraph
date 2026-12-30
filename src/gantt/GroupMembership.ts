import { type App, TFile } from "obsidian";
import { ObsidianGraphLinkResolver } from "../graph-application/ObsidianGraphLinkResolver";
import { linkedDefinition, groupEntries, groupInputs, groupReference } from "../GroupSelection";
import { extractLinkPath } from "../linkResolver";
import type { LensSettings } from "./LensRows";

export type Linked = NonNullable<ReturnType<typeof linkedDefinition>>;
export interface Relation { file: TFile; key: string; incoming: boolean; value: unknown; index: number }
export interface GroupLevel { linked?: Linked; id: string; name: string }
export interface GroupHeading {
  id: string;
  name: string;
  order: number;
  relations?: Relation[];
  missing?: boolean;
  unassigned?: boolean;
  color?: string;
  icon?: string;
}
type Data = Record<string, unknown>;
const fold = (s: string) => s.trim().toLowerCase();
function missingTarget(app: App, source: string, item: unknown) {
  const path = typeof item === "string" && extractLinkPath(item);
  if (!path || /[[\]|:]/.test(path) || app.metadataCache.getFirstLinkpathDest(path, source)) return;
  const parts = /^\.\.?\//.test(path) ? source.split("/").slice(0, -1) : [];
  for (const segment of path.replace(/\.md$/i, "").split("/")) {
    if (segment === "..") {
      if (!parts.length) return;
      parts.pop();
    } else if (segment && segment !== ".") parts.push(segment);
  }
  return parts.join("/");
}

// Only retain an index in a live plugin with the existing metadata handlers.
const indexes = new WeakMap<App, ObsidianGraphLinkResolver>();
export function updateGroupIndex(app: App, file?: TFile) {
  if (file) indexes.get(app)?.updateLinkDiscoveryIndexForFile(file);
  else indexes.delete(app);
}

export function groupMembership(app: App, owner: TFile, settings: LensSettings, shared?: ObsidianGraphLinkResolver) {
  const fm = (file: TFile): Data => app.metadataCache.getFileCache(file)?.frontmatter ?? {};
  const data = fm(owner);
  const levels = new Map<string, GroupLevel>();

  const explicit = groupInputs(data, settings);
  const linked = new Map<string, Linked>();
  const definitions = new Map<string, TFile>();
  const issues: string[] = [];
  if (explicit.length > 1) issues.push("Ambiguous activeGroups mappings");
  if (explicit.length === 1) for (const item of groupEntries(explicit[0][1])) {
    const file = groupReference(app, item, owner.path);
    if (!file || levels.has(file.path)) continue;
    try {
      const spec = linkedDefinition(app, file, fm(file), settings);
      if (!spec) continue;
      definitions.set(file.path, file);
      linked.set(file.path, spec);
      levels.set(file.path, { id: file.path, name: file.basename, linked: spec });
    } catch (error) { issues.push(String(error)); }
  }
  const resolver = indexes.get(app) ?? shared ?? new ObsidianGraphLinkResolver(app, {
    isFile: (value): value is TFile => value instanceof TFile && value.extension === "md",
    getLabels: () => new Map(), getExpansionPropertyAliases: () => new Map(), getDiscoveryDirections: () => new Map()
  });
  const incoming = [...linked.values()].filter(s => s.direction !== "outgoing").flatMap(s => s.fields);
  if (incoming.length) {
    resolver.registerGroupFields(incoming);
    if (typeof app.metadataCache.on === "function") indexes.set(app, resolver);
  }
  const signature = (initial = false) => JSON.stringify([groupInputs(fm(owner), settings), settings.graphPropertyKeys,
    settings.groupTypeAssignmentKey, settings.linkTypePropertyKeys, settings.noteTypeIdentifiers,
    [...definitions].map(([path, file]) => {
      if (initial) return [path, linked.get(path)];
      if (file.path !== path || file.extension !== "md" || app.vault.getAbstractFileByPath(path) !== file)
        throw new Error("Group definition changed. Refresh " + path);
      return [path, linkedDefinition(app, file, fm(file), settings)];
    })]);
  const context = { app, owner, settings, linked, snapshot: () => "", baseline: "", signature, original: linked.size ? signature(true) : "" };
  const cache = new Map<TFile, { membership: typeof context; groups: Map<string, GroupHeading[]>; groupWarning?: string }>();
  function forRow(file: TFile) {
    const previous = cache.get(file);
    if (previous) return previous;
    const groups = new Map<string, GroupHeading[]>();
    if (!levels.size && !issues.length) return { groups, membership: context };
    const warnings = new Set<string>(issues);
    for (const [id, spec] of linked) {
      const matches = new Map<string, GroupHeading>();
      function collect(source: TFile, key: string, incoming: boolean) {
        const data = fm(source);
        const names = Object.keys(data).filter(name => fold(name) === fold(key));
        if (names.length > 1) warnings.add("Ambiguous assignment " + key + " in " + source.path);
        for (const name of names) {
          const value = data[name];
          (Array.isArray(value) ? value : [value]).forEach((item, index) => {
            const path = typeof item === "string" && extractLinkPath(item);
            if (!path) return;
            const target = app.metadataCache.getFirstLinkpathDest(path, source.path);
            if (incoming && target !== file) return;
            const object = incoming ? source : target;
            const missing = !object && missingTarget(app, source.path, item);
            if (!object && !missing) return;
            const ref = object?.path ?? "missing:" + missing;
            const heading: GroupHeading = matches.get(ref) ?? { id: ref, name: object?.basename ?? String(missing),
              missing: !object, order: matches.size, relations: [] };
            heading.relations!.push({ file: source, key: name, incoming, value, index });
            matches.set(ref, heading);
          });
        }
      }
      for (const property of spec.fields) {
        if (spec.direction !== "incoming") collect(file, property, false);
        if (spec.direction !== "outgoing") for (const hit of resolver.resolveLinkedTargets(file,
          { property, linkDiscoveryDirection: "incoming" }, { includePropertyAliases: false }))
          if (hit.file) collect(hit.file, property, true);
      }
      groups.set(id, matches.size ? [...matches.values()] :
        [{ id: "unassigned", name: "Unassigned", order: Number.MAX_SAFE_INTEGER, unassigned: true }]);
    }
    const snapshot = () => JSON.stringify([...linked.values()].flatMap(spec => spec.fields.map(key =>
      Object.entries(fm(file)).filter(([k]) => fold(k) === fold(key)))));
    const result = { membership: { ...context, snapshot, baseline: linked.size ? snapshot() : "" }, groups, groupWarning: [...warnings].join("\n") || undefined };
    cache.set(file, result);
    return result;
  }
  return { levels: [...levels.values()], forRow, forTask: (file: TFile) => forRow(file).groups };
}
