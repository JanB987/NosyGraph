import { describe, expect, it, vi } from "vitest";
import { TFile, type App } from "obsidian";

const { notice } = vi.hoisted(() => ({ notice: vi.fn() }));

vi.mock("obsidian", () => ({
  EditableFileView: class {}, FileView: class {}, Modal: class {}, Component: class {},
  TFile: class {}, TFolder: class {}, Menu: class {},
  parseYaml: (content: string) => JSON.parse(content),
  Notice: class { constructor(message: string) { notice(message); } }
}));

import { BasesGraphView } from "./GraphView";
import { O3GraphState } from "./O3GraphState";
import { O3GraphDocumentStore } from "./O3GraphDocumentStore";
import { GraphEngine } from "./GraphEngine";
import { O3LinkType } from "./O3LinkType";
import { DEFAULT_LINK_TYPE_PROPERTY_KEYS } from "./NoteTypePropertyKeys";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

function fixture(initiallyExpanded = false) {
  const state = new O3GraphState({ path: "Graph.md" } as TFile);
  if (initiallyExpanded) state.setEmbeddedGraphExpansion("A.md", "Lens.md", true);
  let saved: Record<string, unknown> = state.toPersistedState();
  const writeState = vi.fn(async (value: O3GraphState) => {
    saved = JSON.parse(JSON.stringify(value.toPersistedState()));
    return true;
  });
  const view = Object.assign(Object.create(BasesGraphView.prototype), {
    file: { path: "Graph.md" }, graphState: state,
    graphDocumentStore: { writeState },
    embeddedGraphStates: new Map(), embeddedGraphDocumentStores: new Map(),
    suppressEmbeddedGraphReloadUntil: new Map(),
    isClosingOrUnloadingGraphView: false, isHydratingGraphRuntime: false,
    embeddedGraphStateWriteQueue: Promise.resolve(),
    groupingPersistTimer: null, pendingGroupingWrite: null,
    reportedEphemeralLensOwners: new Set(),
    noteTypeIdentifiers: { graph: { property: "type", value: "[[Graph Note]]" } },
    isPersistentGraphNotePath: vi.fn(async () => true),
    engine: { getEmbeddedGraphPersistenceSnapshot: vi.fn(() => null) }
  });
  const reopened = () => {
    const next = new O3GraphState({ path: "Graph.md" } as TFile);
    next.loadFromContent("```o3graph\n" + JSON.stringify(saved) + "\n```");
    return next;
  };
  return { view, state, writeState, reopened };
}

describe("Lens open/close persistence ordering", () => {
  it.each(["window-close", "node-badge", "internal-refresh"])("writes Markdown only for user close actions, then saves reopening: %s", async (action) => {
    const graphFile = Object.assign(new TFile(), { path: "Graph.md", extension: "md" });
    const prefix = '---\n{"type":["[[Graph Note]]"]}\n---\n# Graph\n';
    const suffix = '\nKeep this paragraph.\n';
    let markdown = prefix + '```o3graph\n' + JSON.stringify({
      version: 2,
      notes: { file_1: { path: "A.md" } },
      nodes: { node_1: { noteId: "file_1", x: 0, y: 0, origin: { kind: "root" }, badges: {} } }
    }) + '\n```' + suffix;
    const modify = vi.fn(async (_file: TFile, content: string) => { markdown = content; });
    const app = { vault: {
      getAbstractFileByPath: (path: string) => path === graphFile.path ? graphFile : null,
      process: async (file: TFile, transform: (value: string) => string) => {
        const next = transform(markdown);
        if (next !== markdown) await modify(file, next);
        return markdown;
      },
      read: async () => markdown, modify
    } } as unknown as App;
    const store = new O3GraphDocumentStore(app, graphFile, {});
    const state = await store.readState({ cached: false });
    state.setEmbeddedGraphExpansion("A.md", "Lens.md", true);
    await store.writeState(state, { reason: "lens-state" });
    modify.mockClear();
    const { view } = fixture();
    Object.assign(view, { app, file: graphFile, graphState: state, graphDocumentStore: store });
    delete view.isPersistentGraphNotePath; // Use the real frontmatter ownership check.

    const origin = { id: "A.md", sourcePath: "Lens.md" };
    const engine = Object.assign(Object.create(GraphEngine.prototype), {
      nodeMap: new Map([[origin.id, origin]]), embeddedGraphContainers: new Map(),
      lockedEmbeddedGraphContainerKeys: new Set(), edges: [], camera: {}, expandedByBadge: new Map(),
      container: { focus: vi.fn() }, clearNodeHoverPreview: vi.fn(), clearTopologyUpdateFreeze: vi.fn(),
      requestRender: vi.fn(), removeNodeById: vi.fn(),
      getEmbeddedGraphLensState: vi.fn(() => ({ lensWidth: 400, lensHeight: 300 })),
      getEmbeddedGraphPersistenceSnapshot: vi.fn(() => null),
      menuOptions: {
        isGraphNote: () => true,
        onEmbeddedGraphExpansionRequested: () => ({ graphPath: "Lens.md", snapshots: [{}] }),
        onEmbeddedGraphExpansionChanged: (...args: unknown[]) => { void view.handleEmbeddedGraphExpansionChanged(...args); }
      }
    });
    view.engine = engine;
    const container = { key: engine.embeddedGraphKey("A.md", "Lens.md"), origin: "A.md", graphPath: "Lens.md", memberIds: new Set() };
    engine.embeddedGraphContainers.set(container.key, container);
    engine.findGraphLensButtonAtScreenPosition = () => ({ action: "close", container });
    if (action === "window-close") {
      engine.onMouseDown({ button: 0, clientX: 10, clientY: 10, altKey: false } as MouseEvent);
    } else if (action === "node-badge") {
      await engine.toggleEmbeddedGraph("A.md");
    } else {
      engine.collapseEmbeddedGraph("A.md", "Lens.md");
      await view.embeddedGraphStateWriteQueue;
      expect(modify).not.toHaveBeenCalled();
      expect((await store.readState({ cached: false })).listExpandedEmbeddedGraphs()).toHaveLength(1);
      return;
    }
    await view.embeddedGraphStateWriteQueue;
    expect(modify).toHaveBeenCalledTimes(1);
    expect((await store.readState({ cached: false })).listExpandedEmbeddedGraphs()).toEqual([]);

    engine.expandEmbeddedGraph = () => { engine.embeddedGraphContainers.set(container.key, container); return true; };
    await engine.toggleEmbeddedGraph("A.md");
    await view.embeddedGraphStateWriteQueue;
    expect(modify).toHaveBeenCalledTimes(2);
    expect((await store.readState({ cached: false })).listExpandedEmbeddedGraphs()).toHaveLength(1);
    expect(markdown.startsWith(prefix)).toBe(true);
    expect(markdown.endsWith(suffix)).toBe(true);
  });

  it.each([false, true])("preserves the last user action when initially expanded=%s", async (initiallyExpanded) => {
    const { view, reopened } = fixture(initiallyExpanded);
    const firstPermission = deferred<boolean>();
    view.isPersistentGraphNotePath.mockImplementationOnce(() => firstPermission.promise);
    const first = view.handleEmbeddedGraphExpansionChanged("A.md", "Lens.md", !initiallyExpanded);
    const last = view.handleEmbeddedGraphExpansionChanged("A.md", "Lens.md", initiallyExpanded);
    await Promise.resolve();
    firstPermission.resolve(true);
    await Promise.all([first, last]);
    expect(reopened().listExpandedEmbeddedGraphs()).toHaveLength(initiallyExpanded ? 1 : 0);
  });

  it("captures Lens snapshots before an async permission check can outlive the container", async () => {
    const { view, reopened } = fixture();
    const permission = deferred<boolean>();
    view.isPersistentGraphNotePath.mockImplementationOnce(() => permission.promise);
    const snapshot = {
      ownerGraphPath: "Graph.md", originNodeId: "A.md", graphPath: "Lens.md", parentChain: [],
      snapshots: [{ nodeId: "A.md", path: "A.md", x: 10, y: 20, pinned: false,
        origin: { kind: "root" }, badges: {} }]
    };
    view.engine.getEmbeddedGraphPersistenceSnapshot.mockReturnValue(snapshot);
    const save = view.handleEmbeddedGraphExpansionChanged("A.md", "Lens.md", true, undefined, undefined, [], undefined, "instance");
    view.engine.getEmbeddedGraphPersistenceSnapshot.mockReturnValue(null);
    permission.resolve(true);
    await save;
    expect(reopened().listExpandedEmbeddedGraphs()[0]?.snapshots).toHaveLength(1);
  });

  it("does not write into a nonpersistent graph-capable note", async () => {
    notice.mockClear();
    const { view, writeState } = fixture();
    view.isPersistentGraphNotePath.mockResolvedValue(false);
    await view.handleEmbeddedGraphExpansionChanged("A.md", "Lens.md", true);
    await view.handleEmbeddedGraphExpansionChanged("A.md", "Lens.md", false);
    expect(writeState).not.toHaveBeenCalled();
    expect(notice).toHaveBeenCalledTimes(1);
    expect(notice.mock.calls[0][0]).toContain("set type to [[Graph Note]]");
  });

  it("finishes an explicit Lens save before unloading its graph note", async () => {
    const { view, reopened } = fixture();
    view.cancelPendingViewportStateWrite = vi.fn();
    const permission = deferred<boolean>();
    view.isPersistentGraphNotePath.mockImplementationOnce(() => permission.promise);
    const save = view.handleEmbeddedGraphExpansionChanged("A.md", "Lens.md", true);
    const close = view.onUnloadFile(view.file);
    permission.resolve(true);
    await Promise.all([save, close]);
    expect(reopened().listExpandedEmbeddedGraphs()).toHaveLength(1);
    expect(view.isClosingOrUnloadingGraphView).toBe(true);
  });

  it("keeps multiple Lens definitions independent when one is closed", async () => {
    const { view, reopened } = fixture();
    await view.handleEmbeddedGraphExpansionChanged("A.md", "LensA", true, undefined, undefined, [], "Types/A.md");
    await view.handleEmbeddedGraphExpansionChanged("A.md", "LensB", true, undefined, undefined, [], "Types/B.md");
    await view.handleEmbeddedGraphExpansionChanged("A.md", "LensA", false, undefined, undefined, [], "Types/A.md");
    expect(reopened().listExpandedEmbeddedGraphs()).toEqual([
      { originNodeId: "A.md", graphPath: "LensB", expanded: true, linkTypeId: "Types/B.md" }
    ]);
  });

  it("orders a Lens runtime snapshot before a later close", async () => {
    const { view, reopened, writeState } = fixture(true);
    const permission = deferred<boolean>();
    view.isPersistentGraphNotePath.mockImplementationOnce(() => permission.promise);
    view.engine.getEmbeddedGraphPersistenceSnapshot.mockReturnValue({
      ownerGraphPath: "Graph.md", originNodeId: "A.md", graphPath: "Lens.md", parentChain: [],
      snapshots: [{ nodeId: "A.md", path: "A.md", x: 25, y: 40, pinned: false,
        origin: { kind: "root" }, badges: {} }]
    });
    const runtime = view.persistEmbeddedGraphRuntime("Graph.md", "instance", "node-position");
    const close = view.handleEmbeddedGraphExpansionChanged("A.md", "Lens.md", false);
    permission.resolve(true);
    await Promise.all([runtime, close]);
    expect(writeState).toHaveBeenCalledTimes(2);
    expect(reopened().listExpandedEmbeddedGraphs()).toEqual([]);
  });

  it("continues saving later actions after a failed ownership read", async () => {
    const { view, reopened } = fixture(true);
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      view.isPersistentGraphNotePath.mockRejectedValueOnce(new Error("read failed"));
      const first = view.handleEmbeddedGraphExpansionChanged("A.md", "Lens.md", true);
      const last = view.handleEmbeddedGraphExpansionChanged("A.md", "Lens.md", false);
      await Promise.all([first, last]);
      expect(reopened().listExpandedEmbeddedGraphs()).toEqual([]);
      expect(error).toHaveBeenCalledTimes(1);
    } finally {
      error.mockRestore();
    }
  });

  it("keeps an explicitly closed Lens closed when the persisted state is read fresh", async () => {
    const { view, reopened } = fixture(true);
    await view.handleEmbeddedGraphExpansionChanged("A.md", "Lens.md", false);
    expect(reopened().listExpandedEmbeddedGraphs()).toEqual([]);
  });

  it("preserves saved Lens state when its definition lookup temporarily fails during restore", async () => {
    const { view } = fixture();
    await view.handleEmbeddedGraphExpansionChanged(
      "A.md", "Lens.md", true, undefined, undefined, [], "Types/Lens.md"
    );
    const savedBefore = JSON.stringify(view.graphState.toPersistedState());
    view.engine.isEmbeddedGraphExpanded = vi.fn(() => false);
    view.engine.getLensEmbeddedGraphDefinition = vi.fn(() => null);
    view.engine.expandEmbeddedGraph = vi.fn();
    view.debug = vi.fn();
    await view.restoreEmbeddedGraphExpansions();
    expect(view.engine.expandEmbeddedGraph).not.toHaveBeenCalled();
    expect(JSON.stringify(view.graphState.toPersistedState())).toBe(savedBefore);
    expect(view.graphState.listExpandedEmbeddedGraphs()[0]).toMatchObject({
      linkTypeId: "Types/Lens.md", expanded: true
    });
  });

  it.each([
    ["incoming", false], ["incoming", true], ["outgoing", false], ["outgoing", true]
  ] as const)(
    "round-trips an open %s Lens (settled=%s) through save, unload, fresh read, and fresh restore",
    async (direction, settleBeforeClose) => {
      const graphFile = Object.assign(new TFile(), {
        path: "Graph.md", name: "Graph.md", basename: "Graph", extension: "md"
      });
      const atlas = Object.assign(new TFile(), {
        path: "Atlas.md", name: "Atlas.md", basename: "Atlas", extension: "md"
      });
      const bolt = Object.assign(new TFile(), {
        path: "Bolt.md", name: "Bolt.md", basename: "Bolt", extension: "md"
      });
      const dodo = Object.assign(new TFile(), {
        path: "Dodo.md", name: "Dodo.md", basename: "Dodo", extension: "md"
      });
      const cog = Object.assign(new TFile(), {
        path: "Cog.md", name: "Cog.md", basename: "Cog", extension: "md"
      });
      const definitionFile = Object.assign(new TFile(), {
        path: "Types/Children.md", name: "Children.md", basename: "Children", extension: "md"
      });
      const nestedDefinitionFile = Object.assign(new TFile(), {
        path: "Types/Nested.md", name: "Nested.md", basename: "Nested", extension: "md"
      });
      const siblingDefinitionFile = Object.assign(new TFile(), {
        path: "Types/Sibling.md", name: "Sibling.md", basename: "Sibling", extension: "md"
      });
      const files = new Map([
        graphFile, atlas, bolt, dodo, cog, definitionFile, nestedDefinitionFile, siblingDefinitionFile
      ].map((file) => [file.path, file]));
      const frontmatter = new Map<string, Record<string, unknown>>([
        [graphFile.path, { type: ["[[Graph Note]]"] }],
        [atlas.path, direction === "outgoing" ? { parents: ["[[Bolt]]"] } : {}],
        [bolt.path, { Parents: ["[[Atlas|Main]]"], assemblies: ["[[Atlas]]"] }],
        [dodo.path, { mentors: ["[[Bolt]]"] }],
        [cog.path, { siblings: ["[[Atlas]]"] }],
        [definitionFile.path, {}],
        [nestedDefinitionFile.path, {}],
        [siblingDefinitionFile.path, {}]
      ]);
      const initial = new O3GraphState(graphFile);
      initial.migrateToCurrentLayout([{
        nodeId: atlas.path, path: atlas.path, x: 12, y: 18, pinned: false,
        origin: { kind: "root" }, badges: {}
      }]);
      let markdown = `---\n${JSON.stringify(frontmatter.get(graphFile.path))}\n---\n# Graph\n\n` +
        "```o3graph\n" + JSON.stringify(initial.toPersistedState()) + "\n```\nKeep this body.\n";
      const app = {
        vault: {
          getAbstractFileByPath: (path: string) => files.get(path) ?? null,
          getMarkdownFiles: () => [atlas, bolt, dodo, cog],
          read: async () => markdown,
          process: async (file: TFile, transform: (content: string) => string) => {
            if (file.path !== graphFile.path) throw new Error(`Unexpected process for ${file.path}`);
            markdown = transform(markdown);
            return markdown;
          }
        },
        metadataCache: {
          getFileCache: (file: TFile) => ({
            frontmatter: file.path === graphFile.path
              ? JSON.parse(/^---\n([\s\S]*?)\n---/.exec(markdown)?.[1] ?? "{}") as Record<string, unknown>
              : frontmatter.get(file.path) ?? {}
          }),
          getFirstLinkpathDest: (candidate: string) => [atlas, bolt, dodo, cog].find(
            (file) => file.path === candidate || file.path === `${candidate}.md` || file.basename === candidate
          ) ?? null
        }
      } as unknown as App;
      const lensType = new O3LinkType(definitionFile, {
        key: "children-lens", properties: ["parents", "assemblies"],
        writeProperty: "parents", linkType: "lens", linkDiscoveryDirection: direction
      }, {
        ...DEFAULT_LINK_TYPE_PROPERTY_KEYS,
        linkDiscoveryDirection: "linkDiscoveryDirection"
      });
      const propKeys = {
        ...DEFAULT_LINK_TYPE_PROPERTY_KEYS,
        linkDiscoveryDirection: "linkDiscoveryDirection"
      };
      const nestedLens = new O3LinkType(nestedDefinitionFile, {
        key: "nested-lens", properties: ["mentors"], writeProperty: "mentors",
        linkType: "lens", linkDiscoveryDirection: "incoming"
      }, propKeys);
      const siblingLens = new O3LinkType(siblingDefinitionFile, {
        key: "sibling-lens", properties: ["siblings"], writeProperty: "siblings",
        linkType: "lens", linkDiscoveryDirection: "incoming"
      }, propKeys);
      const settings = {
        repulsionStrength: 1, centerStrength: 1, nodeRadius: 6, nodeConnectionSizeMultiplier: 0,
        nearRestVelocityThreshold: 0.05, restVelocityThreshold: 0.02, textFadeThreshold: 0.5
      };
      const makeView = (state: O3GraphState, store: O3GraphDocumentStore) =>
        Object.assign(Object.create(BasesGraphView.prototype), {
          app, file: graphFile, graphState: state, graphDocumentStore: store,
          embeddedGraphStates: new Map(), embeddedGraphDocumentStores: new Map(),
          suppressEmbeddedGraphReloadUntil: new Map(), suppressGraphFileReloadUntil: 0,
          isClosingOrUnloadingGraphView: false, isHydratingGraphRuntime: false,
          embeddedGraphStateWriteQueue: Promise.resolve(),
          groupingPersistTimer: null, pendingGroupingWrite: null,
          reportedEphemeralLensOwners: new Set(),
          noteTypeIdentifiers: { graph: { property: "type", value: "[[Graph Note]]" } },
          metadataDebounceTimers: new Map(), resizeObserver: null,
          viewportPersistTimer: null, badgeFarViewThresholdWriteTimer: null,
          graphOpenRetryTimer: null, graphTruthReconciliationTimer: null,
          viewContainer: { removeEventListener: vi.fn() },
          cancelPendingViewportStateWrite: vi.fn(),
          flushGroupingStateWrite: vi.fn(async () => {}),
          stopGraphTabObserver: vi.fn()
        });
      const makeEngine = (view: BasesGraphView) => {
        const engine = new GraphEngine({} as HTMLElement, app, {
          initialSettings: settings,
          getMembershipOwnerPath: () => graphFile.path,
          onEmbeddedGraphExpansionChanged: (...args: unknown[]) => {
            void (view as unknown as {
              handleEmbeddedGraphExpansionChanged(...values: unknown[]): Promise<void>;
            }).handleEmbeddedGraphExpansionChanged(...args);
          }
        });
        Object.assign(engine, {
          requestRender: vi.fn(), reheatSimulation: vi.fn(),
          activeNodeBadgeLinkTypes: [lensType, nestedLens, siblingLens],
          visibleNodeBadgeLinkTypes: [], visibleLinkTypes: new Set()
        });
        const anchor = {
          id: atlas.path, sourcePath: atlas.path, label: "Atlas",
          x: 12, y: 18, vx: 0, vy: 0, mass: 1, isBase: true, depth: 0
        };
        engine["nodeMap"].set(anchor.id, anchor);
        engine["nodes"].push(anchor);
        return { engine, anchor };
      };

      const store1 = new O3GraphDocumentStore(app, graphFile, {});
      const state1 = await store1.readState({ cached: false });
      const view1 = makeView(state1, store1);
      const first = makeEngine(view1);
      view1.engine = first.engine;
      await first.engine["toggleLensLinkType"](first.anchor, lensType);
      await first.engine["toggleLensLinkType"](first.anchor, siblingLens);
      const opened = [...first.engine["embeddedGraphContainers"].values()]
        .find((container) => container.linkTypeId === lensType.definitionId)!;
      const boltNode = [...opened.memberIds]
        .map((id) => first.engine["nodeMap"].get(id))
        .find((node) => node?.sourcePath === bolt.path)!;
      await first.engine["toggleLensLinkType"](boltNode!, nestedLens);
      expect(first.engine["embeddedGraphContainers"].size).toBe(3);
      const siblingOpened = [...first.engine["embeddedGraphContainers"].values()]
        .find((container) => container.linkTypeId === siblingLens.definitionId)!;
      const nestedOpened = [...first.engine["embeddedGraphContainers"].values()]
        .find((container) => container.linkTypeId === nestedLens.definitionId)!;
      expect(first.engine.applyEmbeddedGraphLensState(first.anchor.id, opened.graphPath, {
        lensWidth: 333, lensHeight: 222, lensOffsetX: 44, lensOffsetY: 55,
        lensUserPositioned: true, viewZoom: 1.25
      })).toBe(true);
      expect(first.engine.applyEmbeddedGraphLensState(first.anchor.id, siblingOpened.graphPath, {
        lensWidth: 280, lensHeight: 190, lensOffsetX: -30, lensOffsetY: 70
      })).toBe(true);
      expect(first.engine.applyEmbeddedGraphLensState(boltNode!.id, nestedOpened.graphPath, {
        lensWidth: 180, lensHeight: 140, lensOffsetX: 12, lensOffsetY: 9
      })).toBe(true);
      if (settleBeforeClose) {
        await view1.embeddedGraphStateWriteQueue;
        first.engine.refreshOpenLensDefinitions();
        await view1.embeddedGraphStateWriteQueue;
      }
      await view1.onUnloadFile(graphFile);
      await view1.onClose();
      expect(markdown).toContain(lensType.definitionId);
      expect(markdown.endsWith("Keep this body.\n")).toBe(true);
      expect(markdown).toContain("```o3graph");

      const store2 = new O3GraphDocumentStore(app, graphFile, {});
      const state2 = await store2.readState({ cached: false });
      state2.pruneToCorePaths([atlas.path]);
      state2.migrateToCurrentLayout(state2.toRuntimeNodeSnapshots());
      expect(state2.listExpandedEmbeddedGraphs()).toEqual([
        expect.objectContaining({
          originNodeId: atlas.path,
          linkTypeId: lensType.definitionId, expanded: true
        }),
        expect.objectContaining({
          originNodeId: atlas.path,
          linkTypeId: siblingLens.definitionId, expanded: true
        })
      ]);
      const view2 = makeView(state2, store2);
      const second = makeEngine(view2);
      view2.engine = second.engine;
      await view2["restoreEmbeddedGraphExpansions"]();
      expect(second.engine["embeddedGraphContainers"].size).toBe(3);
      const restoredContainers = [...second.engine["embeddedGraphContainers"].values()];
      const restored = restoredContainers.find((container) => container.linkTypeId === lensType.definitionId)!;
      expect(restored).toMatchObject({
        origin: atlas.path, linkTypeId: lensType.definitionId,
        persistenceOwnerPath: graphFile.path,
        lensWidth: 333, lensHeight: 222, lensOffsetX: 44, lensOffsetY: 55,
        lensUserPositioned: true, viewZoom: 1.25
      });
      expect(second.engine.getEmbeddedGraphSnapshotsForInstance(restored!.key)
        .map(({ path }) => path)).toEqual([bolt.path]);
      const restoredSibling = restoredContainers.find(
        (container) => container.linkTypeId === siblingLens.definitionId
      )!;
      expect(restoredSibling).toMatchObject({
        origin: atlas.path, lensWidth: 280, lensHeight: 190, lensOffsetX: -30, lensOffsetY: 70
      });
      expect(second.engine.getEmbeddedGraphSnapshotsForInstance(restoredSibling.key)
        .map(({ path }) => path)).toEqual([cog.path]);
      const restoredNested = restoredContainers.find(
        (container) => container.linkTypeId === nestedLens.definitionId
      )!;
      expect(restoredNested).toMatchObject({
        originSourcePath: bolt.path, lensWidth: 180, lensHeight: 140,
        lensOffsetX: 12, lensOffsetY: 9
      });
      expect(second.engine.getEmbeddedGraphSnapshotsForInstance(restoredNested.key)
        .map(({ path }) => path)).toEqual([dodo.path]);
    }
  );
});

describe("Cut snapshot persistence", () => {
  it("saves the empty parent-owned Lens and keeps sibling state, geometry, and the note body", async () => {
    const graphFile = Object.assign(new TFile(), { path: "Graph.md", extension: "md" });
    const scope = { originNodeId: "A.md", graphPath: "__nosygraph_lens__/Scope.md", expanded: true as const,
      linkTypeId: "Scope.md", lens: { lensWidth: 420, viewZoom: 0.75 } };
    const node = (path: string): import("./O3GraphState").O3GraphRuntimeNodeSnapshot =>
      ({ nodeId: path, path, x: 100, y: 50, pinned: true, origin: { kind: "root" }, badges: {} });
    const original = new O3GraphState(graphFile);
    original.migrateToCurrentLayout([node("A.md"), node("Keep.md")]);
    original.setEmbeddedGraphExpansion(scope.originNodeId, scope.graphPath, true, scope.lens, [], scope.linkTypeId);
    original.setEmbeddedGraphSnapshots(scope.originNodeId, scope.graphPath, [node("B.md")]);
    original.setEmbeddedGraphExpansion("B.md", "Nested.md", true, { lensWidth: 360 }, [scope]);
    const prefix = '---\n{"type":"[[Graph Note]]","rootNodes":["[[A]]","[[Keep]]"]}\n---\nKeep this body.\n\n';
    const fence = String.fromCharCode(96).repeat(3);
    let markdown = prefix + fence + "o3graph\n" + JSON.stringify(original.toPersistedState()) + "\n" + fence;
    const app = { vault: {
      read: async () => markdown,
      process: async (_file: TFile, write: (content: string) => string) => { markdown = write(markdown); return markdown; }
    } } as unknown as App;
    const store = new O3GraphDocumentStore(app, graphFile, {});
    const state = await store.readState({ cached: false });
    const snapshot = {
      ownerGraphPath: graphFile.path, originNodeId: scope.originNodeId, graphPath: scope.graphPath, parentChain: [],
      snapshots: [] as ReturnType<O3GraphState["toRuntimeNodeSnapshots"]>
    };
    const view = Object.assign(Object.create(BasesGraphView.prototype), {
      app, file: graphFile, graphState: state, graphDocumentStore: store, hasCompletedInitialGraphRuntimeHydration: true,
      cutDirtyOwners: new Set<string>(), isPersistentGraphNotePath: vi.fn(async path => path === graphFile.path),
      engine: { getRuntimeNodeSnapshots: () => [node("A.md"), node("Keep.md")], getOpenCutLensSnapshots: () => [snapshot] }
    });
    view.stageCutRuntime(graphFile, [{ ...snapshot, snapshots: [node("B.md")] }], [node("A.md"), node("Keep.md")]);
    const savedOwners = new Set<string>();
    await view.persistAfterCut([], savedOwners);
    const reopened = await store.readState({ cached: false });
    expect(savedOwners).toEqual(new Set(["Graph.md"]));
    expect(reopened.listExpandedEmbeddedGraphs()).toEqual([scope]);
    expect(reopened.toRuntimeNodeSnapshots()).toEqual([node("A.md"), node("Keep.md")]);
    expect(markdown.startsWith(prefix)).toBe(true);
  });

  it("does not recreate a state block removed just before a Cut reconciliation write", async () => {
    const graphFile = Object.assign(new TFile(), { path: "Graph.md", extension: "md" });
    const original = new O3GraphState(graphFile);
    const fence = String.fromCharCode(96).repeat(3);
    let markdown = "Graph body\n" + fence + "o3graph\n" + JSON.stringify(original.toPersistedState()) + "\n" + fence;
    const app = { vault: {
      read: async () => markdown,
      process: async (_file: TFile, write: (content: string) => string) => {
        markdown = "The user's changed body.";
        markdown = write(markdown);
        return markdown;
      }
    } } as unknown as App;
    const store = new O3GraphDocumentStore(app, graphFile, {});
    const state = await store.readState({ cached: false });
    state.state.viewport = { x: 10, y: 10, zoom: 2 };
    await expect(store.writeState(state, {
      reason: "note-truth-reconciliation", requireExistingBlock: true, forceEmptyOverwrite: true
    })).rejects.toThrow("state block was removed");
    expect(markdown).toBe("The user's changed body.");
  });
});
