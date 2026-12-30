/* eslint-disable @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-redundant-type-constituents, @typescript-eslint/no-unnecessary-type-assertion -- NosyGraph parses Obsidian frontmatter, Bases data, and persisted graph JSON whose shapes are validated at runtime. */
import { TFile, type App } from "obsidian";
import { getGraphMarkdownFile, graphPropertyContainsNote } from "./ObsidianGraphNoteLinkPaste";
import { queueGraphDocumentMutation } from "./GraphDocumentMutationQueue";
import { parseNoteLinkPaste } from "./graph-application/GraphNoteLinkPaste";
import type {
  GraphLinkBadgeDropMutationRequest, GraphLinkBadgeDropMutationResult, GraphLinkMutationNodeRef
} from "./graph-application/GraphLinkMutation";

type BadgeTogglePlan =
  | { kind: "ambiguous" }
  | { kind: "remove"; updates: Array<{ key: string; remaining: unknown[] }> }
  | { kind: "add"; propertyKey: string };

type BadgeAddPlan =
  | { kind: "ambiguous" }
  | { kind: "already-present" }
  | { kind: "add"; propertyKey: string };

export class ObsidianGraphLinkMutationHandler {
  constructor(private readonly app: App) {}

  // Snapshot the unique standalone token when the edge is rendered. Re-read the
  // live array in the queue so edits to neighbouring entries survive.
  connectionRemoval(owner: TFile, linked: TFile, property: string, current: () => boolean,
    prepare?: () => Promise<void>) {
    const path = owner.path, other = linked.path;
    const inspect = (fm: Record<string, unknown>) => {
      const scope = this.frontmatterPropertyScope(fm, [property]);
      if (scope.collision || scope.keys.length !== 1) return;
      const key = scope.keys[0], value = fm[key];
      const entries = Array.isArray(value) ? value : [value];
      const matches = entries.filter(item => graphPropertyContainsNote(this.app, item, other, path));
      if (matches.length !== 1 || !this.isSafeStandaloneReference(matches[0])) return;
      return { key, token: matches[0], remaining: entries.filter(item => item !== matches[0]) };
    };
    const expected = inspect(this.app.metadataCache.getFileCache(owner)?.frontmatter ?? {});
    const valid = () => current() && owner.path === path && linked.path === other
      && getGraphMarkdownFile(this.app, path) === owner && getGraphMarkdownFile(this.app, other) === linked;
    return async () => {
      if (!expected || !valid()) return false;
      let removed = false;
      await queueGraphDocumentMutation(this.app, path, async () => {
        await prepare?.();
        if (!valid()) return;
        await this.app.fileManager.processFrontMatter(owner, fm => {
          if (!valid()) return;
          const live = inspect(fm);
          if (!live || live.key !== expected.key || live.token !== expected.token) return;
          this.applyBadgeRemoval(fm, [live]);
          removed = true;
        });
      });
      return removed;
    };
  }

  async applyBadgeDrop(request: GraphLinkBadgeDropMutationRequest): Promise<GraphLinkBadgeDropMutationResult> {
    if (request.lensBody) {
      if (request.semantic !== "lens" || !request.definitionId || !request.isCurrent
        || !["incoming", "outgoing"].includes(request.discoveryDirection)) {
        return { added: [], removed: [], skipped: request.sources.map(s => s.path) };
      }
      return this.applyBadgeLinkAdd(request);
    }
    return this.applyBadgeLinkToggle(request);
  }

  async applyBadgeLinkAdd(request: GraphLinkBadgeDropMutationRequest): Promise<GraphLinkBadgeDropMutationResult> {
    const result: GraphLinkBadgeDropMutationResult & Required<Pick<
      GraphLinkBadgeDropMutationResult, "alreadyPresent" | "changedFilePaths" | "failed"
    >> = {
      added: [], removed: [], skipped: [], alreadyPresent: [], changedFilePaths: [], failed: [], origin: request.origin
    };
    if (this.isUnsupportedLensDirection(request)) {
      result.skipped.push(...request.sources.map(({ path }) => path));
      return result;
    }
    const incoming = request.discoveryDirection === "incoming";
    const property = request.property.trim();
    const target = getGraphMarkdownFile(this.app, request.target.path);
    if (!target || !property) {
      result.skipped.push(...request.sources.map(({ path }) => path));
      return result;
    }
    const targetPath = request.target.path;
    if (request.sources.some(({ path }) => path === targetPath)) result.skipped.push(targetPath);
    const sources = this.normalizeSources(request.sources, targetPath).flatMap(({ path }) => {
      const file = getGraphMarkdownFile(this.app, path);
      if (file) return [{ path, file }];
      result.skipped.push(path);
      return [];
    });
    const readProperties = this.getReadProperties(request);
    type Source = (typeof sources)[number];
    const write = async (file: TFile, filePath: string, entries: Source[]) => {
      // Publish callback results only after processFrontMatter has completed successfully.
      const added: string[] = [];
      const alreadyPresent: string[] = [];
      const skipped: string[] = [];
      try {
        await queueGraphDocumentMutation(this.app, filePath, async () => {
          if (request.lensBody) await request.prepareValidation?.();
          const identitiesMatch = () => (!request.lensBody || request.isCurrent?.())
            && getGraphMarkdownFile(this.app, targetPath) === target
            && getGraphMarkdownFile(this.app, filePath) === file;
          if (!identitiesMatch()) {
            if (request.lensBody) {
              skipped.push(...entries.map(entry => entry.path));
              return;
            }
            throw new Error("The destination note changed. Paste again to review it.");
          }
          if (request.lensBody) {
            const cached = this.app.metadataCache.getFileCache(file)?.frontmatter ?? {};
            const cachedPlans = entries.map(entry =>
              this.planBadgeAdd(cached, readProperties, incoming ? targetPath : entry.path, filePath, property)
                .kind);
            if (!cachedPlans.includes("add")) {
              entries.forEach((entry, i) => {
                (cachedPlans[i] === "already-present" ? alreadyPresent : skipped).push(entry.path);
              });
              return;
            }
          }
          await this.app.fileManager.processFrontMatter(file, (frontmatter) => {
            added.length = alreadyPresent.length = skipped.length = 0;
            if (!identitiesMatch()) {
              if (request.lensBody) {
                skipped.push(...entries.map(entry => entry.path));
                return;
              }
              throw new Error("The destination note changed. Paste again to review it.");
            }
            const scope = this.frontmatterPropertyScope(frontmatter, readProperties);
            if (scope.collision) {
              skipped.push(...entries.map((entry) => entry.path));
              return;
            }
            const references: string[] = [];
            for (const entry of entries) {
              if (getGraphMarkdownFile(this.app, entry.path) !== entry.file) {
                skipped.push(entry.path);
                continue;
              }
              const referenceFile = incoming ? target : entry.file;
              const referencePath = incoming ? targetPath : entry.path;
              const plan = this.planBadgeAdd(
                frontmatter, readProperties, referencePath, filePath, property
              );
              if (plan.kind === "ambiguous") {
                skipped.push(entry.path);
                continue;
              }
              if (plan.kind === "already-present") {
                alreadyPresent.push(entry.path);
                continue;
              }
              references.push(this.toMarkdownLinkReference(referenceFile, filePath));
              added.push(entry.path);
            }
            if (references.length) {
              const key = this.findFrontmatterPropertyKey(frontmatter, property) ?? property;
              this.appendFrontmatterLinks(frontmatter, key, references, request.origin === "clipboard-batch");
            }
          });
        });
      } catch (error) {
        if (!request.origin) throw error;
        const reason = error instanceof Error ? error.message : String(error);
        result.failed.push(...entries.map(({ path }) => ({ path, filePath, reason })));
        return;
      }
      result.added.push(...added);
      result.alreadyPresent.push(...alreadyPresent);
      result.skipped.push(...skipped);
      if (!request.lensBody) result.skipped.push(...alreadyPresent);
      if (added.length) result.changedFilePaths.push(filePath);
    };
    if (incoming) {
      for (const source of sources) {
        if (getGraphMarkdownFile(this.app, source.path) !== source.file) result.skipped.push(source.path);
        else await write(source.file, source.path, [source]);
      }
    } else if (sources.length) {
      await write(target, targetPath, sources);
    }
    return result;
  }

  private async applyBadgeLinkToggle(
    request: GraphLinkBadgeDropMutationRequest
  ): Promise<GraphLinkBadgeDropMutationResult> {
    if (this.isUnsupportedLensDirection(request)) {
      return { added: [], removed: [], skipped: request.sources.map((source) => source.path) };
    }
    if (request.discoveryDirection === "incoming") {
      return this.applyIncomingBadgeLinkToggle(request);
    }

    const targetFile = this.resolveFile(request.target.path);
    const property = String(request.property ?? "").trim();
    if (!targetFile || !property) {
      return { added: [], removed: [], skipped: request.sources.map((source) => source.path) };
    }

    const uniqueSources = this.normalizeSources(request.sources, targetFile.path);
    const result: GraphLinkBadgeDropMutationResult = { added: [], removed: [], skipped: [] };
    if (uniqueSources.length === 0) {
      return result;
    }
    const sources = uniqueSources.flatMap((source) => {
      const file = this.resolveFile(source.path);
      if (!file) {
        result.skipped.push(source.path);
        return [];
      }
      return [{ path: source.path, file }];
    });
    if (sources.length === 0) return result;

    await queueGraphDocumentMutation(this.app, targetFile.path, async () => {
      await request.prepareValidation?.();
      const identitiesMatch = () => (request.isCurrent?.() ?? true) && getGraphMarkdownFile(this.app, targetFile.path) === targetFile;
      if (!identitiesMatch()) {
        result.skipped.push(...sources.map((source) => source.path));
        return;
      }
      await this.app.fileManager.processFrontMatter(targetFile, (frontmatter) => {
        if (!identitiesMatch()) {
          result.skipped.push(...sources.map((source) => source.path));
          return;
        }
        const active = sources.filter((source) => {
          if (getGraphMarkdownFile(this.app, source.path) !== source.file) {
            result.skipped.push(source.path);
            return false;
          }
          return true;
        });
        const plans = active.map((source) => ({
          source,
          plan: this.planBadgeToggle(frontmatter, request, source.file.path, targetFile.path, property)
        }));
        if (plans.some(({ plan }) => plan.kind === "ambiguous")) {
          result.skipped.push(...plans.map(({ source }) => source.path));
          return;
        }
        for (const { source, plan } of plans) {
          if (plan.kind !== "remove") continue;
          // Earlier removals may have shortened the same array since preflight.
          const live = this.planBadgeToggle(frontmatter, request, source.file.path, targetFile.path, property);
          if (live.kind !== "remove") {
            result.skipped.push(source.path);
            continue;
          }
          this.applyBadgeRemoval(frontmatter, live.updates);
          result.removed.push(source.path);
        }
        for (const { source, plan } of plans) {
          if (plan.kind !== "add") continue;
          this.addFrontmatterLinkValue(
            frontmatter,
            plan.propertyKey,
            this.toMarkdownLinkReference(source.file, targetFile.path),
            source.file.path,
            targetFile.path
          );
          result.added.push(source.path);
        }
      });
    });
    return result;
  }

  private async applyIncomingBadgeLinkToggle(
    request: GraphLinkBadgeDropMutationRequest
  ): Promise<GraphLinkBadgeDropMutationResult> {
    const parentFile = this.resolveFile(request.target.path);
    const property = String(request.property ?? "").trim();
    if (!parentFile || !property) {
      return { added: [], removed: [], skipped: request.sources.map((source) => source.path) };
    }

    const uniqueChildren = this.normalizeSources(request.sources, parentFile.path);
    const result: GraphLinkBadgeDropMutationResult = { added: [], removed: [], skipped: [] };
    for (const child of uniqueChildren) {
      const childFile = this.resolveFile(child.path);
      if (!childFile) {
        result.skipped.push(child.path);
        continue;
      }

      await queueGraphDocumentMutation(this.app, childFile.path, async () => {
        await request.prepareValidation?.();
        const identitiesMatch = () => (request.isCurrent?.() ?? true) && getGraphMarkdownFile(this.app, parentFile.path) === parentFile
          && getGraphMarkdownFile(this.app, childFile.path) === childFile;
        if (!identitiesMatch()) {
          result.skipped.push(child.path);
          return;
        }
        await this.app.fileManager.processFrontMatter(childFile, (frontmatter) => {
          if (!identitiesMatch()) {
            result.skipped.push(child.path);
            return;
          }
          const plan = this.planBadgeToggle(
            frontmatter, request, parentFile.path, childFile.path, property
          );
          if (plan.kind === "ambiguous") {
            result.skipped.push(child.path);
            return;
          }
          if (plan.kind === "remove") {
            this.applyBadgeRemoval(frontmatter, plan.updates);
            result.removed.push(child.path);
            return;
          }

          this.addFrontmatterLinkValue(
            frontmatter,
            plan.propertyKey,
            this.toMarkdownLinkReference(parentFile, childFile.path),
            parentFile.path,
            childFile.path
          );
          result.added.push(child.path);
        });
      });
    }
    return result;
  }

  private normalizeSources(sources: readonly GraphLinkMutationNodeRef[], targetPath: string): GraphLinkMutationNodeRef[] {
    const seen = new Set<string>();
    const out: GraphLinkMutationNodeRef[] = [];
    for (const source of sources) {
      const path = String(source.path ?? "").trim();
      const nodeId = String(source.nodeId ?? "").trim() || path;
      if (!path || path === targetPath || seen.has(path)) continue;
      seen.add(path);
      out.push({ nodeId, path });
    }
    return out;
  }

  private resolveFile(path: string): TFile | null {
    const file = this.app.vault.getAbstractFileByPath(String(path ?? "").trim());
    return file instanceof TFile ? file : null;
  }

  private toMarkdownLinkReference(file: TFile, sourcePath: string): string {
    return this.app.fileManager.generateMarkdownLink(file, sourcePath);
  }

  private findFrontmatterPropertyKey(frontmatter: Record<string, unknown>, property: string): string | null {
    const normalizedProperty = this.normalizeProperty(property);
    return Object.keys(frontmatter).find((key) => this.normalizeProperty(key) === normalizedProperty) ?? null;
  }

  private getReadProperties(request: GraphLinkBadgeDropMutationRequest): string[] {
    const properties = [request.property, ...(request.readProperties ?? [])]
      .map((property) => String(property ?? "").trim())
      .filter(Boolean);
    const seen = new Set<string>();
    return properties.filter((property) => {
      const normalized = this.normalizeProperty(property);
      if (!normalized || seen.has(normalized)) return false;
      seen.add(normalized);
      return true;
    });
  }

  private isUnsupportedLensDirection(request: GraphLinkBadgeDropMutationRequest): boolean {
    return request.semantic === "lens"
      && request.discoveryDirection !== "incoming"
      && request.discoveryDirection !== "outgoing";
  }

  private frontmatterPropertyScope(
    frontmatter: Record<string, unknown>,
    properties: readonly string[]
  ): { keys: string[]; collision: boolean } {
    const names = new Set(properties.map((property) => this.normalizeProperty(property)).filter(Boolean));
    const groups = new Map<string, string[]>();
    for (const key of Object.keys(frontmatter)) {
      const normalized = this.normalizeProperty(key);
      if (!names.has(normalized)) continue;
      const existing = groups.get(normalized) ?? [];
      existing.push(key);
      groups.set(normalized, existing);
    }
    return {
      keys: [...groups.values()].flat(),
      collision: [...groups.values()].some((keys) => keys.length > 1)
    };
  }

  private inspectFrontmatterValue(value: unknown, referencePath: string, sourcePath: string) {
    const entries = Array.isArray(value) ? value : [value];
    const inspected = entries.map((item) => ({
      item,
      matches: graphPropertyContainsNote(this.app, item, referencePath, sourcePath),
      safe: this.isSafeStandaloneReference(item)
    }));
    return {
      matches: inspected.some(({ matches }) => matches),
      ambiguous: inspected.some(({ matches, safe }) => matches && !safe),
      remaining: inspected.filter(({ matches }) => !matches).map(({ item }) => item)
    };
  }

  private isSafeStandaloneReference(value: unknown): boolean {
    if (typeof value !== "string") return false;
    const text = value.trim();
    if (!text) return false;
    const parsed = parseNoteLinkPaste(text);
    if (parsed.kind === "search") return !/[,[\]{},;\n]/.test(text);
    if (parsed.kind !== "links" || parsed.tokens.length !== 1) return false;
    if (parsed.tokens.some((token) => token.issue)) return false;
    return parsed.diagnostics.every((diagnostic) =>
      diagnostic.status === "ignored" && diagnostic.raw.trim().length === 0);
  }

  private planBadgeToggle(
    frontmatter: Record<string, unknown>,
    request: GraphLinkBadgeDropMutationRequest,
    referencePath: string,
    sourcePath: string,
    property: string
  ): BadgeTogglePlan {
    const properties = request.semantic === "lens" ? this.getReadProperties(request) : [property];
    const scope = this.frontmatterPropertyScope(frontmatter, properties);
    if (scope.collision) return { kind: "ambiguous" };
    const inspections = scope.keys.map((key) => ({
      key,
      inspection: this.inspectFrontmatterValue(frontmatter[key], referencePath, sourcePath)
    }));
    if (inspections.some(({ inspection }) => inspection.ambiguous)) return { kind: "ambiguous" };
    const matching = inspections.filter(({ inspection }) => inspection.matches);
    if (matching.length > 0) {
      return {
        kind: "remove",
        updates: matching.map(({ key, inspection }) => ({ key, remaining: inspection.remaining }))
      };
    }
    return {
      kind: "add",
      propertyKey: this.findFrontmatterPropertyKey(frontmatter, property) ?? property
    };
  }

  private planBadgeAdd(
    frontmatter: Record<string, unknown>,
    readProperties: readonly string[],
    referencePath: string,
    sourcePath: string,
    property: string
  ): BadgeAddPlan {
    const scope = this.frontmatterPropertyScope(frontmatter, readProperties);
    if (scope.collision) return { kind: "ambiguous" };
    const inspections = scope.keys.map((key) =>
      this.inspectFrontmatterValue(frontmatter[key], referencePath, sourcePath));
    if (inspections.some((inspection) => inspection.ambiguous)) return { kind: "ambiguous" };
    if (inspections.some((inspection) => inspection.matches)) return { kind: "already-present" };
    return {
      kind: "add",
      propertyKey: this.findFrontmatterPropertyKey(frontmatter, property) ?? property
    };
  }

  private applyBadgeRemoval(
    frontmatter: Record<string, unknown>,
    updates: readonly { key: string; remaining: unknown[] }[]
  ): void {
    for (const { key, remaining } of updates) {
      if (remaining.length === 0) delete frontmatter[key];
      else frontmatter[key] = remaining;
    }
  }

  private addFrontmatterLinkValue(
    frontmatter: Record<string, unknown>,
    propertyKey: string,
    reference: string,
    targetPath: string,
    sourcePath: string,
  ): void {
    if (this.frontmatterValueContainsLink(frontmatter[propertyKey], targetPath, sourcePath)) return;
    this.appendFrontmatterLinks(frontmatter, propertyKey, [reference], false);
  }

  private appendFrontmatterLinks(
    frontmatter: Record<string, unknown>,
    key: string,
    references: string[],
    preserveEmpty: boolean
  ): void {
    const current = Object.prototype.hasOwnProperty.call(frontmatter, key) ? frontmatter[key] : undefined;
    const entries = Array.isArray(current) ? current
      : current === undefined || (!preserveEmpty && (current === null || current === "")) ? [] : [current];
    Object.defineProperty(frontmatter, key, {
      value: [...entries, ...references], enumerable: true, configurable: true, writable: true
    });
  }

  private frontmatterValueContainsLink(value: unknown, targetPath: string, sourcePath: string): boolean {
    return graphPropertyContainsNote(this.app, value, targetPath, sourcePath);
  }

  private normalizeProperty(property: string): string {
    return String(property ?? "").trim().toLowerCase();
  }
}
/* eslint-enable @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-redundant-type-constituents, @typescript-eslint/no-unnecessary-type-assertion -- Re-enable dynamic-data lint rules after this module. */
