import { expect, it, vi } from "vitest";
import { TFile, type App } from "obsidian";
import { BasesGraphView } from "./GraphView";
import { O3GraphState, type O3GraphRuntimeNodeSnapshot as Node } from "./O3GraphState";
import { O3GraphDocumentStore } from "./O3GraphDocumentStore";
import { O3GraphDependencyWatcher } from "./O3GraphDependencyWatcher";
import { GraphLegacyExpansionService } from "./graph-application/GraphLegacyExpansionService";

vi.mock("obsidian", () => ({
  EditableFileView: class {}, FileView: class {}, Modal: class {}, Component: class {}, TFile: class {}, TFolder: class {},
  Menu: class {}, Notice: class {}, parseYaml: JSON.parse
}));

const C = "C.md", A = "A.md", B = "B.md";
const copy = (parent: string) => "__o3dup__::C.md::" + parent + "::children";
const root = (path: string): Node => ({ nodeId: path, path, badges: {}, x: 1, y: 1, pinned: false, origin: { kind: "root" } });
const task = "---\nchildren: [D]\n---\nTask C";
const prefix = '---\n{"type":"[[Graph Note]]"}\n---\nProse\n';

function project(duplicates = false) {
  const files = [ "One.md", "Two.md", C ].map(path => Object.assign(new TFile(), { path, extension: "md" }));
  const seed = new O3GraphState(files[0]);
  seed.migrateToCurrentLayout([root(A), root(B), ...(duplicates ? [] : [root(C)])]);
  const markdown = prefix + "```o3graph\n" + JSON.stringify(seed.toPersistedState()) + "\n```";
  const bytes = [markdown, markdown, task];
  const writes: string[] = [];
  const host = { before: () => {} };
  const app = { vault: {
    read: async (file: TFile) => bytes[files.indexOf(file)],
    getAbstractFileByPath: (path: string) => files.find(file => file.path === path),
    process: async (file: TFile, change: (text: string) => string) => {
      host.before();
      const i = files.indexOf(file);
      const next = change(bytes[i]);
      if (next !== bytes[i]) writes.push(file.path);
      return bytes[i] = next;
    }
  } } as unknown as App;

  async function open(index = 0) {
    const file = files[index], store = new O3GraphDocumentStore(app, file, {});
    const state = await store.readState({ cached: false });
    const nodes = new Map([A, B, ...(duplicates ? [] : [C])].map(path => [path, root(path)]));
    const roots = new Set(nodes.keys());
    const expanded = new Map<string, Set<string>>(), owners = new Map<string, Set<string>>();
    const lenses = new Map<string, any>();
    const watcher = new O3GraphDependencyWatcher();
    watcher.updateDependencies({ graphFile: file, linkTypeFiles: [], groupFiles: [], nodeFiles: [],
      linkTypeFolder: "", watchedProperties: [], metadataCache: app.metadataCache });
    const view = Object.assign(Object.create(BasesGraphView.prototype), {
      app, file, initialized: true, isFileMode: true, graphNotePersistenceEnabled: true,
      graphDocumentStore: store, graphState: state, dependencyWatcher: watcher,
      hasCompletedInitialGraphRuntimeHydration: true, fileModeFilterFiles: [], fileModeRootFiles: [...roots].map(root),
      activeLinkTypes: [], embeddedGraphStateWriteQueue: Promise.resolve(), reportedEphemeralLensOwners: new Set(),
      noteTypeIdentifiers: { graph: { property: "type", value: "Graph Note" } },
      reloadFromFile: vi.fn(), refreshConnectedBaseFilterFiles: vi.fn(), viewportPersistTimer: null, groupingPersistTimer: null
    });
    let pending = Promise.resolve();
    const service = new GraphLegacyExpansionService<{ id: string }, string>({
      expandedByBadge: expanded, nodeOwners: owners, expansionNodes: new Map(), expansionParent: new Map(),
      rootFilePaths: roots, getFile: path => path, getSourcePath: path => path,
      resolveTargets: (path, property) => property === "empty" ? [] :
        [{ path: path === C ? "D.md" : C, label: "", missing: false }],
      getNode: id => ({ id }),
      ensureTarget(target, parent, linkType) {
        const id = duplicates && target.path === C ? copy(parent) : target.path;
        if (!nodes.has(id)) nodes.set(id, { ...root(target.path), nodeId: id,
          origin: { kind: "expansion", sourceNodeId: parent, linkType, duplicate: id !== target.path } });
        return id;
      },
      removeCurrentFileIfUnowned: id => { nodes.delete(id); },
      isVisibleLinkType: () => false, isDuplicateNodesEnabled: () => duplicates,
      getHoveredExpansionKey: () => null, clearHoveredExpansion: vi.fn(), addCurrentFile: vi.fn(),
      reconcileCurrentFilesFromVisibleState: vi.fn(), refreshHoveredHighlightNodes: vi.fn(),
      getCurrentFiles: () => [], setLastFiles: vi.fn(), rebuildEdges: vi.fn(),
      onToggle: e => { pending = view.writeGraphState("badge-expansion",
        { nodeId: e.sourceNodeId, property: e.linkType, expanded: e.expanded }); }
    });
    const local = { camera: state.state.viewport ?? { x: 0, y: 0, zoom: 1 }, selection: A };
    view.engine = {
      hasNode: (id: string) => nodes.has(id), uniqueOuterSource: () => undefined,
      getRuntimeNodeSnapshots: () => [...nodes.values()].map(n => ({ ...n,
        badges: Object.fromEntries(["children", "empty"].map(p => [p, expanded.has(n.nodeId + "::" + p) ? "expanded" : "collapsed"])) })),
      toggleExpansion: service.toggle.bind(service), isParentExpansionActive: () => false,
      readGraphTabSelection: () => local.selection, restoreGraphTabSelection: (s: string) => local.selection = s,
      getViewportSnapshot: () => local.camera, restoreGraphTabLayout: ({ viewport }: any) => local.camera = viewport,
      isEmbeddedGraphExpanded: (_: string, path: string) => lenses.has(path),
      getEmbeddedGraphPersistenceSnapshot: (path: string) => ({
        ownerGraphPath: file.path, graphPath: path, originNodeId: C, parentChain: [], snapshots: [root(C)]
      }),
      getLensEmbeddedGraphDefinition: (_: string, graphPath: string) => ({ graphPath, snapshots: [root(C)] }),
      expandEmbeddedGraph: (_: string, def: any) => lenses.set(def.graphPath, def),
      collapseEmbeddedGraph: (_: string, path: string) => lenses.delete(path), applyEmbeddedGraphLensState: vi.fn()
    };
    view.replayPersistedBadgeExpansions();
    await view.restoreEmbeddedGraphExpansions();
    return { view, local, lenses, nodes, owners, store,
      notify: () => view.processMetadataChange(file),
      has: (id = C, property = "children") => expanded.has(id + "::" + property),
      click(id = C, property = "children") {
        service.toggle(nodes.get(id)!.path, property, { sourceNodeId: id });
        return pending;
      },
      lens(path: string, on: boolean, parent?: string, geometry = false) {
        if (!parent) {
          if (on) lenses.set(path, {});
          else lenses.delete(path);
        }
        return view.handleEmbeddedGraphExpansionChanged(C, path, on, file.path, { lensWidth: geometry ? 600 : 450 },
          parent ? [{ originNodeId: C, graphPath: parent, expanded: true, linkTypeId: parent }] : [], path, parent ? undefined : path, geometry);
      }
    };
  }
  return { open, bytes, writes, host, files };
}

it("mirrors badge and Lens both ways, including empty collapse, without feedback", async () => {
  const { open, writes } = project();
  const a = await open(), b = await open();
  b.local.selection = B;
  b.local.camera = { x: 42, y: 7, zoom: 3 };
  for (const property of ["children", "empty"]) {
    await a.click(C, property);
    await b.notify(); await b.notify();
    expect(b.has(C, property)).toBe(true);
    expect((await open()).has(C, property)).toBe(true);
    await b.click(C, property); await a.notify();
    expect(a.has(C, property)).toBe(false);
    expect((await open()).has(C, property)).toBe(false);
  }
  await a.lens("L", true); await b.notify();
  expect(b.lenses.has("L")).toBe(true);
  expect((await open()).lenses.has("L")).toBe(true);
  await b.lens("L", false); await a.notify();
  expect(a.lenses.size).toBe(0);
  expect((await open()).lenses.size).toBe(0);
  expect(writes).toEqual(Array(6).fill("One.md"));
  expect(b.local).toMatchObject({ selection: B, camera: { zoom: 3 } });
  expect(b.view.reloadFromFile).not.toHaveBeenCalled();
  expect(b.view.refreshConnectedBaseFilterFiles).not.toHaveBeenCalled();
});

it("isolates Graph documents referencing identical C in both directions", async () => {
  const { open, bytes, writes } = project();
  const one = await open(), two = await open(1), original = bytes[1];
  await one.click(); await one.lens("L", true);
  expect(bytes[1]).toBe(original);
  expect(two.has()).toBe(false);
  expect((await open(1)).lenses.size).toBe(0);
  const saved = bytes[0];
  await two.click(); await two.lens("L", true); await two.click(); await two.lens("L", false);
  expect(bytes[0]).toBe(saved);
  expect(one.has() && (await open()).has()).toBe(true);
  expect((await open()).lenses.has("L")).toBe(true);
  expect((await open(1)).has()).toBe(false);
  expect(bytes[2]).toBe(task);
  expect(writes).toEqual(["One.md", "One.md", ...Array(4).fill("Two.md")]);
});

it("replays separate A/C and B/C, retaining the shared child", async () => {
  const { open } = project(true);
  const a = await open(), b = await open();
  await a.click(A); await a.click(B); await b.notify();
  await a.click(copy(A)); await b.notify();
  for (const v of [a, b, await open()]) expect([v.has(copy(A)), v.has(copy(B))]).toEqual([true, false]);
  await a.click(copy(B)); await b.notify(); await b.click(copy(A)); await a.notify();
  for (const v of [a, b, await open()]) {
    expect([v.has(copy(A)), v.has(copy(B))]).toEqual([false, true]);
    expect(v.nodes.has("D.md")).toBe(true);
  }
});

it("expands a single merged root once and preserves both incoming owners", async () => {
  const { open } = project();
  const a = await open(), b = await open();
  await Promise.all([a.click(A), b.click(B)]);
  await a.notify(); await b.notify();
  await a.click(); await b.notify();
  expect(b.owners.get(C)?.size).toBe(2);
  expect(b.has()).toBe(true);
  await b.click(); await a.notify();
  expect(a.owners.get(C)?.size).toBe(2);
  expect((await open()).nodes.has(C)).toBe(true);
});

it("merges nested siblings and ignores stale geometry after close", async () => {
  const { open, bytes, host } = project();
  const a = await open(), b = await open();
  await a.lens("L", true); await b.notify();
  host.before = () => { bytes[0] = bytes[0].replace("Prose", "Edited"); };
  await Promise.all([a.lens("X", true, "L"), b.lens("Y", true, "L")]);
  await a.lens("M", true);
  const fresh = await open();
  expect(fresh.lenses.get("L").embeddedGraphs.map((e: any) => e.graphPath)).toEqual(["X", "Y"]);
  await fresh.lens("L", false); await b.lens("L", true, undefined, true);
  expect([...(await open()).lenses.keys()]).toEqual(["M"]);
  expect(bytes[0]).toContain("Edited");
});

it("orders opposing actions, skips transient writes and recovers after rejection", async () => {
  const { open, host, bytes } = project();
  const a = await open(), b = await open();
  await a.click();
  await Promise.all([b.click(), a.click()]);
  expect((await open()).has()).toBe(false);
  const saved = bytes[0];
  b.view.graphNotePersistenceEnabled = false;
  await b.click();
  expect(bytes[0]).toBe(saved);
  host.before = () => { throw Error("rejected"); };
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  await a.click();
  host.before = () => {};
  await a.click(B);
  expect((await open()).has(B)).toBe(true);
  expect(error).toHaveBeenCalled();
  error.mockRestore();
});

it("keeps both simultaneous branches through stale layout, settings and navigation", async () => {
  const { open } = project();
  const a = await open(), b = await open(), stale = await open();
  await Promise.all([a.click(), b.click(B)]);
  await stale.view.writeGraphState("node-position");
  await stale.store.writeState(stale.view.graphState, { reason: "graph-settings" });
  const camera = { x: 18, y: 33, zoom: 2 };
  b.view.handleViewportChanged(camera, { isFinal: true });
  await b.view.flushPendingViewportStateWrite();
  await a.notify(); await b.notify();
  await b.view.onUnloadFile(b.view.file);
  await a.view.onUnloadFile(a.view.file);
  const fresh = await open();
  for (const tab of [a, b, fresh]) expect(tab.has() && tab.has(B)).toBe(true);
  expect(fresh.local.camera).toEqual(camera);
});

it.each(["removed", "broken", "replaced", "switched", "demoted"])("protects a %s owner", async mode => {
  const { open, bytes, files, host, writes } = project();
  const a = await open();
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  host.before = () => {
    if (mode === "removed") bytes[0] = prefix;
    if (mode === "broken") bytes[0] = prefix + "```o3graph\n{\n```";
    if (mode === "replaced") files[0] = Object.assign(new TFile(), { path: "One.md" });
    if (mode === "switched") a.view.file = files[1];
    if (mode === "demoted") bytes[0] = bytes[0].replace("Graph Note", "Task");
  };
  await a.click();
  error.mockRestore();
  expect(writes).toEqual([]);
  expect(bytes[2]).toBe(task);
});

it("ignores notifications after close and preserves ordinary notes", async () => {
  const { open, bytes } = project();
  const a = await open(), b = await open();
  b.view.isClosingOrUnloadingGraphView = true;
  await a.click(); await b.notify();
  expect(b.has()).toBe(false);
  bytes[0] = "Ordinary note";
  const transient = await open();
  transient.view.graphNotePersistenceEnabled = false;
  await transient.lens("L", true); await transient.click();
  expect(bytes[0]).toBe("Ordinary note");
});

it("orders a delayed Lens open before a later close from a different tab", async () => {
  const { open } = project();
  const a = await open(), b = await open();
  await b.lens("L", true);
  let release!: () => void;
  const wait = new Promise<void>(resolve => { release = resolve; });
  const check = a.view.isPersistentGraphNotePath.bind(a.view);
  a.view.isPersistentGraphNotePath = async (path: string) => { await wait; return check(path); };
  const first = a.lens("L", true);
  const last = b.lens("L", false);
  release();
  await Promise.all([first, last]);
  await a.notify();
  expect(a.lenses.size).toBe(0);
  expect((await open()).lenses.size).toBe(0);
});

it("shares the first badge block without a membership reload", async () => {
  const { open, bytes } = project();
  bytes[0] = prefix;
  const a = await open(), b = await open();
  await a.click(); await b.notify();
  expect(b.has()).toBe(true);
  expect(b.view.reloadFromFile).not.toHaveBeenCalled();
});

it("V5a opens first from Gantt, replays in Graph, accepts Graph collapse and rejects stale writes", async () => {
  const h = project();
  h.bytes[0] = prefix;
  const gantt = await h.open(), graph = await h.open();
  const request = { source: C, chain: [], path: C, name: "Children", property: "children", expanded: false, targets: [] };
  const write = () => gantt.store.writeOrdinary(request, () => live, () => true);
  let live = true;
  expect(await write()).toBe("changed");
  await graph.notify();
  expect(graph.has()).toBe(true);
  expect((await h.open()).has()).toBe(true);
  expect((await h.open(1)).has()).toBe(false);
  await graph.click();
  expect(gantt.store.expansionUpdate(h.bytes[0])?.ordinarySource([], C)?.node.badges.children).not.toBe("expanded");
  h.host.before = () => { live = false; };
  expect(await write()).toBe("rejected");
  expect(h.writes).toEqual(["One.md","One.md"]);
});

it("V5a writes only an exact nested source and rejects a retired branch", async () => {
  const h = project(), g = await h.open();
  const chain = [{ originNodeId: A, graphPath: "L", linkTypeId: "L", expanded: true }];
  const request = { source: C, chain, path: C, name: "Children", property: "children", expanded: false, targets: [] };
  await g.store.writeMembershipLens(chain,true,() => true);
  expect(await g.store.writeOrdinary(request, () => true, () => true)).toBe("changed");
  const state = await g.store.readState({cached:false});
  expect(state.ordinarySource(chain,C)?.node.badges.children).toBe("expanded");
  expect(state.ordinarySource([],C)?.node.badges.children).not.toBe("expanded");
  await g.store.writeMembershipLens(chain,false,() => true);
  expect(await g.store.writeOrdinary(request, () => true, () => true)).toBe("rejected");
});

it("V5a refuses a merged expansion masquerading as a root", async () => {
  const h = project(true);
  const graph = await h.open();
  await graph.click(A);
  await graph.click(B);
  const g = await h.open();
  const request = { source:C, chain:[], path:C, property:"children", name:"Children", expanded:false, targets:[] };
  const before = h.bytes[0];
  expect(await g.store.writeOrdinary(request, () => true, () => true)).toBe("rejected");
  expect(h.bytes[0]).toBe(before);
});

it("V5b saves all changed existing badge sources through one Graph write", async () => {
  const h = project(), g = await h.open();
  const snapshot = g.view.engine.getRuntimeNodeSnapshots();
  for (const n of snapshot) n.badges.children = "expanded";
  g.view.engine.getRuntimeNodeSnapshots = () => snapshot;
  h.host.before = () => {
    h.bytes[0] = h.bytes[0].replace('{"version":2', '{"ganttViewport":{"left":91},"version":2');
  };
  await g.view.writeGraphState("badge-expansion", { nodeId:A, property:"children", expanded:true, chain:[A,B,C] });
  expect(h.bytes[0]).toMatch(/"left":\s*91/);
  const fresh = await h.open();
  expect([A,B,C].map(id => fresh.has(id))).toEqual([true,true,true]);
  expect(h.writes).toEqual(["One.md"]);
});
