/* eslint-disable @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-redundant-type-constituents, @typescript-eslint/no-unnecessary-type-assertion -- NosyGraph parses Obsidian frontmatter, Bases data, and persisted graph JSON whose shapes are validated at runtime. */
import { foldField, readFolds, readGrouping, type Folds, type Rule } from "./gantt/Grouping";
import { captureGraph, mergeGraph, type GraphEdit } from "./GraphExpansionMerge";
import type { App, TFile } from "obsidian";
import { O3GraphState, type O3GraphEmbeddedGraphState } from "./O3GraphState";
import {
  DEFAULT_GRAPH_PROPERTY_KEYS,
  type GraphPropertyKeys,
  normalizeGraphPropertyKeys,
  readFrontmatterPropertyByKey,
  writeFrontmatterProperty
} from "./GraphPropertyKeys";

const GRAPH_STATE_BLOCK_LANGUAGE = "o3graph";
const GRAPH_STATE_BLOCK_REGEX = /```o3graph\s*([\s\S]*?)```/m;

export interface O3GraphSimulationSettings {
  repulsionStrength: number;
  centerStrength: number;
  nodeRadius: number;
  nodeConnectionSizeMultiplier: number;
  nearRestVelocityThreshold: number;
  restVelocityThreshold: number;
  textFadeThreshold: number;
}

// A peer may create the first block after this store read a blockless note.
type CreationToken = { before?: string; after?: string };
const blockGeneration = new WeakMap<TFile, CreationToken>();

type Camera = { x: number; y: number; zoom: number };

interface GraphStateWriteOptions {
  change?: { before: ReturnType<typeof captureGraph>; after: ReturnType<typeof captureGraph>; edit: GraphEdit };
  resetViewport?: boolean;
  forceEmptyOverwrite?: boolean;
  allowNodeRemoval?: boolean;
  requireExistingBlock?: boolean;
}

// Only skip the exact bytes emitted by an atomic navigation write. A subsequent
// content change must still invalidate membership, even in the same event batch.
const navigationContent = new WeakMap<TFile, string>();
export function isNavigationContent(file: TFile, content: string) {
  if (!navigationContent.has(file)) return false;
  if (navigationContent.get(file) === content) return true;
  navigationContent.delete(file);
  return false;
}

export interface GanttViewport { zoom: string; time: number; top: number; grouping?: Rule[]; folds?: Folds }

export class O3GraphStateStore {
  private isWriting = false;
  private queuedWrite: {
    persistedState: Record<string, unknown>;
    options?: GraphStateWriteOptions;
  } | null = null;

  constructor(
    private readonly app: App,
    private readonly file: TFile,
    private readonly graphPropertyKeys: Partial<GraphPropertyKeys> = DEFAULT_GRAPH_PROPERTY_KEYS
  ) {}

  // Compare against this view's last read or write, including prose and frontmatter.
  private baseline?: string;
  private appliedContent?: string;
  private readonly local = new WeakMap<O3GraphState, ReturnType<typeof captureGraph>>();

  private project(content: string): string {
    return content.replace(GRAPH_STATE_BLOCK_REGEX, (_, json: string) => {
      const data = JSON.parse(json) as Record<string, unknown>;
      for (const key of ["nodes", "notes", "embeddedGraphs", "viewport", "ganttViewport"]) delete data[key];
      return JSON.stringify(data);
    });
  }

  expansionUpdate(content: string): O3GraphState | undefined {
    if (!this.appliedContent || !GRAPH_STATE_BLOCK_REGEX.test(content)) return;
    O3GraphStateStore.assertReadableGraphStateBlock(content, this.file.path);
    const previous = GRAPH_STATE_BLOCK_REGEX.test(this.appliedContent) ? this.appliedContent
      : O3GraphStateStore.replaceGraphStateBlock(this.appliedContent, JSON.stringify(new O3GraphState(this.file).toPersistedState()));
    if (this.project(content) !== this.project(previous)) {
      // Navigation or a first Gantt Lens can create a block without menu state.
      if (GRAPH_STATE_BLOCK_REGEX.test(this.appliedContent) || this.project(content) !==
        this.project(O3GraphStateStore.replaceGraphStateBlock(this.appliedContent, '{"version":2,"ui":{}}'))) return;
    }
    const state = new O3GraphState(this.file);
    state.loadFromContent(content);
    if (!state.loadedFromGraphStateBlock) return;
    this.creationToken = undefined;
    blockGeneration.delete(this.file);
    this.accept(content, state);
    return state;
  }

  private accept(content: string, state: O3GraphState) {
    this.appliedContent = content;
    this.baseline = this.withoutCamera(content);
    this.local.set(state, captureGraph(state));
  }

  captureWrite(state: O3GraphState, edit: GraphEdit) {
    const before = this.local.get(state);
    const after = captureGraph(state);
    this.local.set(state, after);
    return before ? { before, after, edit } : undefined;
  }
  private creationToken?: CreationToken;

  private withoutCamera(content: string): string {
    return content.replace(GRAPH_STATE_BLOCK_REGEX, (block, json: string) => {
      try {
        const data = JSON.parse(json) as Record<string, unknown>;
        delete data.ganttViewport;
        if (data.viewport && typeof data.viewport === "object") {
          const extra = { ...data.viewport } as Record<string, unknown>;
          for (const key of ["x", "y", "zoom"]) delete extra[key];
          if (Object.keys(extra).length) data.viewport = extra;
          else delete data.viewport;
        }
        return JSON.stringify(data);
      } catch {
        return block;
      }
    });
  }

  matchesExceptViewport(content: string): boolean {
    const normalized = this.withoutCamera(content);
    if (this.baseline === normalized) return true;
    if (this.creationToken?.after === normalized && this.creationToken.before === this.baseline) {
      this.baseline = normalized;
      this.creationToken = undefined;
      return true;
    }
    return false;
  }

  readGanttViewport(): unknown {
    const match = GRAPH_STATE_BLOCK_REGEX.exec(this.appliedContent ?? "");
    if (!match) return;
    const data = JSON.parse(match[1]) as Record<string, unknown>;
    return data.version === 2 ? data.ganttViewport : undefined;
  }

  async writeMembershipLens(chain: O3GraphEmbeddedGraphState[], expanded: boolean,
    current: () => boolean, eligible: (content: string) => boolean,
    ordinary?: import("./gantt/Related").Request): Promise<"changed" | "satisfied" | "rejected"> {
    let outcome: "changed" | "satisfied" | "rejected" = "rejected";
    const apply = (content: string) => {
      outcome = "rejected";
      if (!current() || !eligible(content) || content.split("```o3graph").length > 2) return content;
      const match = GRAPH_STATE_BLOCK_REGEX.exec(content);
      if (!match && (content.includes("```o3graph") || !this.creationToken
        || this.creationToken !== blockGeneration.get(this.file))) return content;
      const state = new O3GraphState(this.file);
      const raw: Record<string, unknown> = match ? JSON.parse(match[1]) as Record<string, unknown>
        : { version: 2, ui: {}, notes: {}, nodes: {} };
      if (raw.version !== 2 || [raw.embeddedGraphs, raw.nodes, raw.notes].some(value =>
        value !== undefined && (!value || typeof value !== "object" || Array.isArray(value)))) return content;
      if (match) state.loadFromContent(content);
      if (match && !state.loadedFromGraphStateBlock) return content;
      const before = captureGraph(state);
      if (ordinary) {
        const header = (text: string) => text.match(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/)?.[0];
        if (!this.appliedContent || header(content) !== header(this.appliedContent)) return content;
        const { path, property } = ordinary;
        const source = state.ordinarySource(chain, path);
        if (!source || !property || property === "__proto__") return content;
        if (ordinary.edit) {
          const nodes = ordinary.edit(source.parent ? source.parent.snapshots ?? [] : state.toRuntimeNodeSnapshots());
          if (!nodes) return content;
          if (source.parent) source.parent.snapshots = nodes;
          else state.migrateToCurrentLayout(nodes);
          const latest = new O3GraphState(this.file);
          if (match) latest.loadFromContent(content);
          const next = mergeGraph(before, captureGraph(state), latest, raw,
            { reason: source.parent ? "lens-state" : "badge-expansion" });
          outcome = "changed";
          return O3GraphStateStore.replaceGraphStateBlock(content, JSON.stringify(next, null, 2));
        }
        if ((source.node?.badges[property] === "expanded") === expanded) return content;
        const node: import("./O3GraphState").O3GraphRuntimeNodeSnapshot = source.node ??
          { path, nodeId: path, origin: { kind: ordinary.filter ? "filter" : "root" }, x: 0, y: 0, pinned: false, badges: {} };
        node.badges[property] = expanded ? "expanded" : "collapsed";
        let next = raw;
        if (source.parent) {
          if (!source.node) (source.parent.snapshots ??= []).push(node);
          next = mergeGraph(before, captureGraph(state), state, raw, { reason: "lens-state" });
        } else {
          // Allocate against the atomic document. Only copy the new IDs or the one changed badge.
          const nodes = (raw.nodes ??= {}) as Record<string, import("./O3GraphState").O3GraphRuntimeNode>;
          const notes = (raw.notes ??= {}) as Record<string, { path: string }>;
          if (!source.node) state.applyRuntimeNodeSnapshots([...before.nodes, node]);
          const id = Object.keys(state.state.nodes ?? {}).find(key => state.state.nodes?.[key].runtimeId === path);
          if (!id) return content;
          if (!source.node) {
            const saved = (state.toPersistedState().nodes as typeof nodes)[id];
            if (!saved || nodes[id] || (notes[saved.noteId] && notes[saved.noteId].path !== path)) return content;
            notes[saved.noteId] ??= { path };
            nodes[id] = saved;
          } else {
            if (!nodes[id]) return content;
            const badges = nodes[id].badges ??= {};
            const keys = Object.keys(badges).filter(key => key.trim().toLowerCase() === property);
            if (keys.length > 1) return content;
            badges[keys[0] ?? property] = node.badges[property];
          }
        }
        outcome = "changed";
        return O3GraphStateStore.replaceGraphStateBlock(content, JSON.stringify(next, null, 2));
      }
      if (state.membershipLenses()(chain) === expanded) {
        outcome = "satisfied";
        return content;
      }
      if (!state.changeMembershipLens(chain, expanded)) return content;
      outcome = "changed";
      const next = mergeGraph(before, captureGraph(state), state, raw, { reason: "lens-state" });
      return O3GraphStateStore.replaceGraphStateBlock(content, JSON.stringify(next, null, 2));
    };
    const snapshot = await this.app.vault.read(this.file);
    if (apply(snapshot) === snapshot) return outcome;
    await this.app.vault.process(this.file, content => {
      const result = apply(content);
      if (result !== content) blockGeneration.delete(this.file);
      return result;
    });
    return outcome;
  }

  async writeViewport(camera: Camera | Partial<GanttViewport>, current: () => boolean,
    canCreate?: (content: string) => boolean, owns?: (field: string) => boolean): Promise<boolean> {
    const key = "x" in camera ? "viewport" : "ganttViewport";
    const merge = (content: string): string => {
      if (!current()) return content;
      // Recheck ownership inside vault.process after any intervening captures.
      const patch = Object.fromEntries(Object.entries(camera).filter(([field]) => field !== "folds" && (!owns || owns(field))));
      if ("folds" in camera) {
        const folds = Object.fromEntries(Object.entries(readFolds(camera.folds)).filter(([layout]) => !owns || owns(foldField(layout))));
        if (Object.keys(folds).length) patch.folds = folds;
      }
      if (!Object.keys(patch).length) return content;
      if (key === "ganttViewport" && (!canCreate?.(content) || content.split("```o3graph").length > 2)) return content;
      const match = GRAPH_STATE_BLOCK_REGEX.exec(content);
      if (!match) {
        if (!this.creationToken || this.creationToken !== blockGeneration.get(this.file)) return content;
        if (!content.trim() || content.includes("```o3graph") || !canCreate?.(content)) return content;
        return O3GraphStateStore.replaceGraphStateBlock(content,
          JSON.stringify({ version: 2, [key]: patch, ui: {}, notes: {}, nodes: {} }, null, 2));
      }
      O3GraphStateStore.assertReadableGraphStateBlock(content, this.file.path);
      const data = JSON.parse(match[1]) as Record<string, unknown>;
      if (key === "ganttViewport" && data.version !== 2) return content;
      const previous = data[key];
      if (previous !== undefined && (!previous || typeof previous !== "object" || Array.isArray(previous))) return content;
      const before = previous as Record<string, unknown> | undefined;
      if (patch.folds) patch.folds = { ...readFolds(before?.folds), ...readFolds(patch.folds) };
      if (Object.entries(patch).every(([field, value]) => field === "grouping"
        ? JSON.stringify(readGrouping(before?.[field])) === JSON.stringify(value) : field === "folds"
          ? JSON.stringify(readFolds(before?.folds)) === JSON.stringify(value) : before?.[field] === value)) return content;
      data[key] = { ...before, ...patch };
      return O3GraphStateStore.replaceGraphStateBlock(content, JSON.stringify(data, null, 2));
    };
    if (!current()) return false;
    const snapshot = await this.app.vault.read(this.file);
    if (merge(snapshot) === snapshot) return false;
    let wrote = false;
    await this.app.vault.process(this.file, content => {
      const result = merge(content);
      wrote = result !== content;
      if (wrote) {
        navigationContent.set(this.file, result);
        const token = blockGeneration.get(this.file);
        if (token && !GRAPH_STATE_BLOCK_REGEX.test(content)) {
          token.before = content;
          token.after = this.withoutCamera(result);
        }
        if (this.matchesExceptViewport(content)) this.baseline = this.withoutCamera(result);
        blockGeneration.delete(this.file);
      }
      return result;
    });
    return wrote;
  }

  async read(options: { cached?: boolean } = {}): Promise<O3GraphState> {
    const content = options.cached === false
      ? await this.app.vault.read(this.file)
      : await this.app.vault.cachedRead(this.file);
    O3GraphStateStore.assertReadableGraphStateBlock(content, this.file.path);
    const graphState = new O3GraphState(this.file);
    graphState.loadFromContent(content);
    this.accept(content, graphState);
    if (!graphState.loadedFromGraphStateBlock && !content.includes("```o3graph")) {
      this.creationToken = blockGeneration.get(this.file) ?? {};
      blockGeneration.set(this.file, this.creationToken);
    } else {
      this.creationToken = undefined;
      blockGeneration.delete(this.file);
    }
    return graphState;
  }

  readSimulationSettings(defaults: O3GraphSimulationSettings): O3GraphSimulationSettings {
    const frontmatter = this.app.metadataCache.getFileCache(this.file)?.frontmatter;
    return O3GraphStateStore.normalizeSimulationSettings(frontmatter, defaults, this.graphPropertyKeys);
  }

  async writeSimulationSettings(settings: O3GraphSimulationSettings): Promise<void> {
    const keys = normalizeGraphPropertyKeys(this.graphPropertyKeys);
    const normalized = O3GraphStateStore.normalizeSimulationSettings(settings, settings, keys);
    await this.app.fileManager.processFrontMatter(this.file, (frontmatter) => {
      writeFrontmatterProperty(frontmatter, keys, "graphForceGravity", normalized.centerStrength);
      writeFrontmatterProperty(frontmatter, keys, "graphForceRepellent", normalized.repulsionStrength);
      writeFrontmatterProperty(frontmatter, keys, "graphNodeSize", normalized.nodeRadius);
      writeFrontmatterProperty(frontmatter, keys, "graphNodeConnectionSizeMultiplier", normalized.nodeConnectionSizeMultiplier);
      writeFrontmatterProperty(frontmatter, keys, "graphVelocityNearRestThreshold", normalized.nearRestVelocityThreshold);
      writeFrontmatterProperty(frontmatter, keys, "graphVelocityRestThreshold", normalized.restVelocityThreshold);
      writeFrontmatterProperty(frontmatter, keys, "graphTextFadeThreshold", normalized.textFadeThreshold);
    });
  }

  async write(
    graphState: O3GraphState,
    options?: GraphStateWriteOptions
  ): Promise<boolean> {
    const persistedState = options?.change?.after.data ?? O3GraphStateStore.clonePersistedState(graphState.toPersistedState());
    if (this.isWriting) {
      this.queuedWrite = { persistedState, options };
      return false;
    }

    let wrote = false;
    try {
      this.isWriting = true;
      wrote = await this.writeOnce(persistedState, options);
    } finally {
      this.isWriting = false;
      const queued = this.queuedWrite;
      this.queuedWrite = null;
      if (queued) {
        void this.writePersistedState(queued.persistedState, queued.options);
      }
    }
    return wrote;
  }

  private async writePersistedState(
    persistedState: Record<string, unknown>,
    options?: GraphStateWriteOptions
  ): Promise<boolean> {
    if (this.isWriting) {
      this.queuedWrite = {
        persistedState: O3GraphStateStore.clonePersistedState(persistedState),
        options
      };
      return false;
    }
    try {
      this.isWriting = true;
      return await this.writeOnce(persistedState, options);
    } finally {
      this.isWriting = false;
      const queued = this.queuedWrite;
      this.queuedWrite = null;
      if (queued) {
        void this.writePersistedState(queued.persistedState, queued.options);
      }
    }
  }

  private async writeOnce(
    persistedState: Record<string, unknown>,
    options?: GraphStateWriteOptions
  ): Promise<boolean> {
    const serialize = (content: string): string => {
      const match = GRAPH_STATE_BLOCK_REGEX.exec(content);
      if (options?.resetViewport && !match) return JSON.stringify(persistedState, null, 2);
      if (!match) {
        if (content.includes("```o3graph")) throw Error("Incomplete graph state block");
        return JSON.stringify({ ...persistedState, viewport: undefined }, null, 2);
      }
      O3GraphStateStore.assertReadableGraphStateBlock(content, this.file.path);
      const latest = JSON.parse(match[1]) as Record<string, unknown>;
      if (options?.resetViewport) {
        const previous = latest.settings as Record<string, unknown> | undefined;
        const legacy = Object.fromEntries(Object.entries(previous ?? {}).filter(([key]) =>
          key === "groupingRules" || key === "retiredEmptyGroupingRules"));
        return JSON.stringify({ ...persistedState, ...(Object.keys(legacy).length ? { settings: legacy } : {}) }, null, 2);
      }
      if (options?.change && latest.version === 2) {
        const { before, after, edit } = options.change;
        const state = new O3GraphState(this.file);
        state.loadFromContent(content);
        const merged = mergeGraph(before, after, state, latest, edit);
        return JSON.stringify(merged) === JSON.stringify(latest) ? match[1].trim() : JSON.stringify(merged, null, 2);
      }
      const next: Record<string, unknown> = { ...persistedState, viewport: latest.viewport };
      for (const key of ["settings", "ui"]) {
        const previous = latest[key];
        if (previous && typeof previous === "object" && !Array.isArray(previous)) {
          const extra = { ...previous } as Record<string, unknown>;
          for (const name of key === "ui" ? ["linkTypeMenu"] : ["layout"]) delete extra[name];
          if (Object.keys(extra).length) next[key] = { ...extra, ...(next[key] as object) };
        }
      }
      // Keep extensions while allowing known, optional presentation fields to be cleared.
      for (const key of ["version", "viewport", "ui", "settings", "embeddedGraphs", "notes", "nodes", "expansions", "pinned", "linkTypeMenu"]) {
        delete latest[key];
      }
      return JSON.stringify({ ...next, ...latest }, null, 2);
    };
    // Skip no-op writes before entering Vault.process, which may emit modify events.
    // This snapshot is only an optimization; the write uses the atomic callback data.
    const valid = options?.change?.edit.current;
    if (valid && !valid()) return false;
    const current = await this.app.vault.read(this.file);
    // A peer can already have saved this click. Invalidate the old comparison
    // even on a no-op, or a later return to that old state will be missed.
    if (options?.change && !this.matchesExceptViewport(current)) this.baseline = undefined;
    if (!options?.forceEmptyOverwrite && O3GraphStateStore.replaceGraphStateBlock(current, serialize(current)) === current) return false;
    let wrote = false;
    await this.app.vault.process(this.file, (content) => {
      if (valid && !valid()) return content;
      const persistent = options?.change?.edit.persistent;
      if (persistent && !persistent(content)) return content;
      if (options?.requireExistingBlock) {
        if (!GRAPH_STATE_BLOCK_REGEX.test(content)) throw Error("The existing graph state block was removed.");
        O3GraphStateStore.assertReadableGraphStateBlock(content, this.file.path);
      }
      if (!options?.forceEmptyOverwrite && O3GraphStateStore.isUnsafeGraphDocumentWriteTarget(content)) {
        console.warn("[GraphStateStore] Refused graph-state write because the current file content is empty.");
        return content;
      }
      const serialized = serialize(content);
      if (
        !options?.forceEmptyOverwrite
        && O3GraphStateStore.isUnsafeGraphStateOverwrite(content, JSON.parse(serialized) as Record<string, unknown>, options?.allowNodeRemoval === true)
      ) {
        console.warn("[GraphStateStore] Refused unsafe graph-state overwrite.");
        return content;
      }
      const newContent = O3GraphStateStore.replaceGraphStateBlock(content, serialized);
      if (newContent === content) {
        return content;
      }
      if (this.matchesExceptViewport(content)) {
        this.appliedContent = newContent;
        this.baseline = this.withoutCamera(newContent);
      } else this.baseline = undefined;
      blockGeneration.delete(this.file);
      wrote = true;
      return newContent;
    });
    return wrote;
  }

  private static isUnsafeGraphDocumentWriteTarget(content: string): boolean {
    const text = String(content ?? "");
    return text.trim().length === 0;
  }

  static confirmGroupingWrite(file: TFile) {
    blockGeneration.delete(file);
  }

  static replaceGraphStateBlock(content: string, json: string): string {
    const block = "```" + GRAPH_STATE_BLOCK_LANGUAGE + "\n" + json + "\n```";
    if (GRAPH_STATE_BLOCK_REGEX.test(content)) {
      return content.replace(GRAPH_STATE_BLOCK_REGEX, () => block);
    }
    return content + "\n\n## Graph Data\n" + block + "\n";
  }

  private static isUnsafeGraphStateOverwrite(
    content: string,
    nextState: Record<string, unknown>,
    allowNodeRemoval: boolean
  ): boolean {
    const nextNodes = nextState.nodes && typeof nextState.nodes === "object"
      ? Object.keys(nextState.nodes as Record<string, unknown>).length
      : 0;
    const nextNotes = nextState.notes && typeof nextState.notes === "object"
      ? Object.keys(nextState.notes as Record<string, unknown>).length
      : 0;
    if (nextNodes > 0 && nextNotes > 0) return false;

    const match = GRAPH_STATE_BLOCK_REGEX.exec(content);
    if (!match) return false;
    try {
      const previous = JSON.parse(match[1] ?? "{}") as Record<string, unknown>;
      const previousNodes = previous.nodes && typeof previous.nodes === "object"
        ? Object.keys(previous.nodes as Record<string, unknown>).length
        : 0;
      const previousNotes = previous.notes && typeof previous.notes === "object"
        ? Object.keys(previous.notes as Record<string, unknown>).length
        : 0;
      const wouldEmptyPreviouslyPopulatedGraph = (previousNodes > 0 && nextNodes === 0) || (previousNotes > 0 && nextNotes === 0);
      if (wouldEmptyPreviouslyPopulatedGraph) {
        return true;
      }
      if (!allowNodeRemoval && (nextNodes < previousNodes || nextNotes < previousNotes)) {
        return true;
      }
      return false;
    } catch {
      return true;
    }
  }

  private static clonePersistedState(state: Record<string, unknown>): Record<string, unknown> {
    return JSON.parse(JSON.stringify(state)) as Record<string, unknown>;
  }

  private static assertReadableGraphStateBlock(content: string, filePath: string): void {
    const match = GRAPH_STATE_BLOCK_REGEX.exec(content);
    if (!match) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(match[1] ?? "");
    } catch (error) {
      throw new Error(`Refusing to hydrate invalid o3graph data in ${filePath}: ${String(error)}`);
    }
    const version = Number((parsed as Record<string, unknown> | null)?.version);
    if (version !== 1 && version !== 2) {
      throw new Error(`Refusing to hydrate unsupported o3graph version in ${filePath}: ${String(version)}`);
    }
  }

  static normalizeSimulationSettings(
    raw: unknown,
    defaults: O3GraphSimulationSettings,
    graphPropertyKeys: Partial<GraphPropertyKeys> = DEFAULT_GRAPH_PROPERTY_KEYS
  ): O3GraphSimulationSettings {
    const keys = normalizeGraphPropertyKeys(graphPropertyKeys);
    const source = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
    const repulsionStrength = Number(readFrontmatterPropertyByKey(source, keys, "graphForceRepellent") ?? source.repulsionStrength);
    const centerStrength = Number(readFrontmatterPropertyByKey(source, keys, "graphForceGravity") ?? source.centerStrength);
    const nodeRadius = Number(readFrontmatterPropertyByKey(source, keys, "graphNodeSize") ?? source.nodeRadius);
    const nodeConnectionSizeMultiplier = Number(
      readFrontmatterPropertyByKey(source, keys, "graphNodeConnectionSizeMultiplier")
      ?? source.nodeConnectionSizeMultiplier
    );
    const nearRestVelocityThreshold = Number(
      readFrontmatterPropertyByKey(source, keys, "graphVelocityNearRestThreshold")
      ?? source.nearRestVelocityThreshold
    );
    const restVelocityThreshold = Number(
      readFrontmatterPropertyByKey(source, keys, "graphVelocityRestThreshold")
      ?? source.restVelocityThreshold
    );
    const textFadeThreshold = Number(
      readFrontmatterPropertyByKey(source, keys, "graphTextFadeThreshold")
      ?? source.textFadeThreshold
    );
    return {
      repulsionStrength: Number.isFinite(repulsionStrength)
        ? repulsionStrength
        : defaults.repulsionStrength,
      centerStrength: Number.isFinite(centerStrength)
        ? centerStrength
        : defaults.centerStrength,
      nodeRadius: Number.isFinite(nodeRadius)
        ? nodeRadius
        : defaults.nodeRadius,
      nodeConnectionSizeMultiplier: Number.isFinite(nodeConnectionSizeMultiplier)
        ? nodeConnectionSizeMultiplier
        : defaults.nodeConnectionSizeMultiplier,
      nearRestVelocityThreshold: Number.isFinite(nearRestVelocityThreshold)
        ? nearRestVelocityThreshold
        : defaults.nearRestVelocityThreshold,
      restVelocityThreshold: Number.isFinite(restVelocityThreshold)
        ? restVelocityThreshold
        : defaults.restVelocityThreshold,
      textFadeThreshold: Number.isFinite(textFadeThreshold)
        ? Math.max(0, Math.min(100, textFadeThreshold))
        : (Number.isFinite(Number(defaults.textFadeThreshold)) ? defaults.textFadeThreshold : 97)
    };
  }
}
/* eslint-enable @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-redundant-type-constituents, @typescript-eslint/no-unnecessary-type-assertion -- Re-enable dynamic-data lint rules after this module. */
