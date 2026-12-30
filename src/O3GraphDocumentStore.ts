import type { GraphEdit } from "./GraphExpansionMerge";
import { presentationFields, readFolds } from "./gantt/Grouping";
import { queueGraphDocumentMutation } from "./GraphDocumentMutationQueue";
import type { App, TFile } from "obsidian";
import type { GraphPropertyKeys } from "./GraphPropertyKeys";
import { O3GraphState } from "./O3GraphState";
import { O3GraphStateStore, type O3GraphSimulationSettings } from "./O3GraphStateStore";

export type O3GraphDocumentWriteReason =
  | "badge-expansion"
  | "lens-state"
  | "node-position"
  | "viewport"
  | "link-type-menu"
  | "graph-settings"
  | "note-truth-reconciliation"
  | "clear-graph-data"
  | "manual-migration";

export interface O3GraphDocumentWriteOptions extends GraphEdit {
  reason: O3GraphDocumentWriteReason;
  forceEmptyOverwrite?: boolean;
  requireExistingBlock?: boolean;
}

// TFile identity separates replacements, even when they reuse a path.
const latestGantt = new WeakMap<TFile, Map<string, object>>();
const latestNavigation = new WeakMap<TFile, object>();

export class O3GraphDocumentStore {
  private readonly stateStore: O3GraphStateStore;
  private hydrationDepth = 0;
  private hasHydratedSuccessfully = false;

  constructor(
    private readonly app: App,
    private readonly file: TFile,
    graphPropertyKeys: Partial<GraphPropertyKeys>
  ) {
    this.stateStore = new O3GraphStateStore(app, file, graphPropertyKeys);
  }

  beginHydration(): void {
    this.hydrationDepth += 1;
  }

  endHydration(): void {
    this.hydrationDepth = Math.max(0, this.hydrationDepth - 1);
  }

  async readState(options: { cached?: boolean } = {}): Promise<O3GraphState> {
    const state = await this.stateStore.read(options);
    this.hasHydratedSuccessfully = true;
    return state;
  }

  readSimulationSettings(defaults: O3GraphSimulationSettings): O3GraphSimulationSettings {
    return this.stateStore.readSimulationSettings(defaults);
  }

  async writeSimulationSettings(
    settings: O3GraphSimulationSettings,
    options: O3GraphDocumentWriteOptions
  ): Promise<void> {
    if (!this.shouldAllowWrite(options)) return;
    await this.stateStore.writeSimulationSettings(settings);
  }

  expansionUpdate(content: string) {
    return this.stateStore.expansionUpdate(content);
  }

  matchesExceptViewport(content: string): boolean {
    return this.stateStore.matchesExceptViewport(content);
  }

  readGanttViewport() { return this.stateStore.readGanttViewport(); }

  writeOrdinary(request: import("./gantt/Related").Request, valid: () => boolean, eligible: (content: string) => boolean) {
    if (!this.shouldAllowWrite({ reason: "badge-expansion" })) return;
    const path = this.file.path;
    const current = () => valid() && this.file.path === path && this.app.vault.getAbstractFileByPath(path) === this.file;
    return queueGraphDocumentMutation(this.app, path,
      () => this.stateStore.writeMembershipLens(request.chain, !request.expanded, current, eligible, request));
  }

  writeMembershipLens(chain: import("./O3GraphState").O3GraphEmbeddedGraphState[], expanded: boolean,
    eligible: (content: string) => boolean) {
    if (!this.shouldAllowWrite({ reason: "lens-state" })) return;
    const path = this.file.path;
    const current = () => this.file.path === path && this.app.vault.getAbstractFileByPath(path) === this.file;
    return queueGraphDocumentMutation(this.app, path,
      () => this.stateStore.writeMembershipLens(chain, expanded, current, eligible));
  }

  static groupingSaved(file: TFile) {
    latestGantt.get(file)?.delete("grouping");
    O3GraphStateStore.confirmGroupingWrite(file);
  }

  captureGantt(viewport: Partial<import("./O3GraphStateStore").GanttViewport>, eligible: (content: string) => boolean) {
    if (!this.shouldAllowWrite({ reason: "viewport" })) return;
    const file = this.file;
    const path = file.path;
    const snapshot = { ...viewport };
    if (viewport.grouping) snapshot.grouping = viewport.grouping.map(rule => ({ ...rule }));
    if (viewport.folds) snapshot.folds = readFolds(viewport.folds);
    const owners = latestGantt.get(file) ?? new Map<string, object>();
    latestGantt.set(file, owners);
    const fields = presentationFields(snapshot);
    for (const field of fields) owners.set(field, snapshot);
    const owns = (field: string) => owners.get(field) === snapshot;
    const current = () => fields.some(owns) && file.path === path
      && this.app.vault.getAbstractFileByPath(path) === file;
    return () => queueGraphDocumentMutation(this.app, path,
      () => this.stateStore.writeViewport(snapshot, current, eligible, owns));
  }

  captureNavigation(file: TFile, viewport: { x: number; y: number; zoom: number }, canCreate?: (content: string) => boolean) {
    if (file !== this.file || !this.shouldAllowWrite({ reason: "viewport" })) return;
    const path = file.path;
    const camera = { x: viewport.x, y: viewport.y, zoom: viewport.zoom };
    latestNavigation.set(file, camera);
    const current = () => latestNavigation.get(file) === camera && file.path === path
      && this.app.vault.getAbstractFileByPath(path) === file;
    return () => queueGraphDocumentMutation(this.app, path,
      () => this.stateStore.writeViewport(camera, current, canCreate));
  }

  async writeState(
    graphState: O3GraphState,
    options: O3GraphDocumentWriteOptions
  ): Promise<boolean> {
    if (!this.shouldAllowWrite(options)) {
      console.warn("[GraphDocumentStore] Refused graph-state write during hydration.");
      return false;
    }
    if (options.reason === "viewport") {
      const viewport = graphState.state.viewport;
      return viewport ? this.captureNavigation(this.file, viewport)?.() ?? false : false;
    }
    if (options.reason === "clear-graph-data") latestNavigation.delete(this.file);
    const path = this.file.path;
    const current = () => this.file.path === path && (!this.app.vault.getAbstractFileByPath
      || this.app.vault.getAbstractFileByPath(path) === this.file) && (options.current?.() ?? true);
    const change = options.reason === "clear-graph-data" || options.reason === "manual-migration"
      ? undefined : this.stateStore.captureWrite(graphState, { ...options, current });
    return queueGraphDocumentMutation(this.app, path, () => this.stateStore.write(graphState, {
      change,
      resetViewport: options.reason === "clear-graph-data",
      forceEmptyOverwrite: options.forceEmptyOverwrite === true || options.reason === "clear-graph-data",
      requireExistingBlock: options.requireExistingBlock === true || Boolean(change && graphState.loadedFromGraphStateBlock),
      allowNodeRemoval: options.reason === "badge-expansion"
        || options.reason === "note-truth-reconciliation"
        || options.reason === "clear-graph-data"
        || options.reason === "manual-migration"
    }));
  }

  private shouldAllowWrite(options: O3GraphDocumentWriteOptions): boolean {
    if (!options?.reason) return false;
    if (!this.hasHydratedSuccessfully && options.reason !== "manual-migration") return false;
    return this.hydrationDepth === 0 || options.reason === "manual-migration";
  }
}
