import { type App, TFile } from "obsidian";
import { LinkTypeRegistry } from "./LinkTypeRegistry";
import type { NoteTypeIdentifierSettings } from "./NoteTypeIdentifier";
import type { LinkTypePropertyKeys } from "./NoteTypePropertyKeys";
import type { O3LinkType } from "./O3LinkType";
import { ObsidianGraphLinkResolver } from "./graph-application/ObsidianGraphLinkResolver";

export type LensSource = {
  kind: "lens";
  definitionId: string;
  property: string;
  direction: "incoming" | "outgoing";
};

export function normalizeDefaultLenses(raw: unknown): string[] {
  const values: unknown[] = Array.isArray(raw) ? raw : [raw];
  return [...new Set(values.flatMap(value => typeof value === "string" ? value.split(/\r?\n/) : [])
    .map(value => value.trim()).filter(Boolean))];
}

// One resolver per plugin instance. Only configuration changes need definition lookup.
export class DefaultLenses {
  private definitions: O3LinkType[] = [];
  private readonly directions = new Map<string, O3LinkType["linkDiscoveryDirection"]>();
  private readonly resolver: ObsidianGraphLinkResolver;
  private readonly names = new Set<string>();
  private readonly references = new Map<string, string>();

  constructor(private readonly app: App) {
    this.resolver = new ObsidianGraphLinkResolver(app, {
      isFile: (value): value is TFile => value instanceof TFile,
      getLabels: () => new Map(),
      getExpansionPropertyAliases: () => new Map(),
      getDiscoveryDirections: () => this.directions
    });
  }

  configure(refs: string[], linkpath: (ref: string) => string, identifiers: NoteTypeIdentifierSettings, keys: LinkTypePropertyKeys): void {
    this.references.clear();
    this.names.clear();
    this.directions.clear();
    this.resolver.clearIncomingLinkIndex();
    this.definitions = [];
    if (!refs.length) return;
    const registry = new LinkTypeRegistry(this.app, "", identifiers, keys);
    const files = this.app.vault.getMarkdownFiles();
    const seen = new Set<string>();
    for (const ref of refs) {
      const path = linkpath(ref).replace(/^\//, "").replace(/\.md$/i, "").toLowerCase();
      if (!path) continue;
      this.names.add(path);
      const matches = files.filter(file => {
        const name = file.path.slice(0, -3).toLowerCase();
        return name === path || name.endsWith("/" + path);
      });
      const file = path.includes("/") ? matches.find(f => f.path.slice(0, -3).toLowerCase() === path)
        ?? (matches.length === 1 ? matches[0] : undefined) : matches.length === 1 ? matches[0] : undefined;
      if (!(file instanceof TFile) || file.extension !== "md") continue;
      this.references.set(ref, file.path);
      if (seen.has(file.path)) continue;
      seen.add(file.path);
      const definition = registry.parseDefinition(file, this.app.metadataCache.getFileCache(file)?.frontmatter);
      if (!definition?.isValid || definition.semantic !== "lens") continue;
      this.definitions.push(definition);
      for (const property of definition.properties) this.directions.set(property, definition.linkDiscoveryDirection);
    }
  }

  rebuild(app: App, identifiers: NoteTypeIdentifierSettings, keys: LinkTypePropertyKeys) {
    const lenses = new DefaultLenses(app);
    lenses.configure([...this.references.values()], ref => ref, identifiers, keys);
    return lenses;
  }

  matchesReference(file: TFile): boolean {
    const name = file.path.replace(/\.md$/i, "").toLowerCase();
    return [...this.names].some(path => name === path || name.endsWith("/" + path));
  }

  referencesFile(path: string): boolean {
    return [...this.references.values()].includes(path);
  }

  renamed(refs: string[], oldPath: string, replacement: string): string[] {
    return normalizeDefaultLenses(refs.map(ref => this.references.get(ref) === oldPath ? replacement : ref));
  }

  update(file: TFile): void {
    this.resolver.updateLinkDiscoveryIndexForFile(file);
  }

  *members(owner: TFile): Generator<{ file: TFile; source: LensSource }> {
    for (const definition of this.definitions) {
      for (const property of definition.properties) {
        for (const direction of ["outgoing", "incoming"] as const) {
          if (definition.linkDiscoveryDirection !== "both" && definition.linkDiscoveryDirection !== direction) continue;
          for (const target of this.resolver.resolveLinkedTargets(owner, {
            property, linkDiscoveryDirection: direction
          }, { includePropertyAliases: false })) {
            if (target.file && !target.missing && target.path !== owner.path) {
              yield { file: target.file, source: { kind: "lens", definitionId: definition.definitionId, property, direction } };
            }
          }
        }
      }
    }
  }
}
