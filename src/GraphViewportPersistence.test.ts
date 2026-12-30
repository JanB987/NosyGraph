import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TFile, type App } from "obsidian";
import { O3GraphDependencyWatcher } from "./O3GraphDependencyWatcher";
import { BasesGraphView } from "./GraphView";
import { O3GraphState } from "./O3GraphState";
import { O3GraphDocumentStore } from "./O3GraphDocumentStore";
import { drainGraphDocumentMutations } from "./GraphDocumentMutationQueue";

vi.mock("obsidian", () => ({
  EditableFileView: class { async onOpen() {} }, FileView: class {}, Modal: class {}, Component: class {}, TFile: class {}, TFolder: class {},
  Menu: class {}, Notice: class {}, parseYaml: JSON.parse
}));

const first = { x: 1, y: 2, zoom: 2 };
const last = { x: 42, y: 12, zoom: 0.6 };
const prefix = '---\n{"type":"[[Graph Note]]"}\n---\nProse\n';
const fence = "```";
const node = (path: string) => ({ nodeId: path, path, x: 101, y: 44, pinned: true,
  origin: { kind: "root" as const }, badges: {} });

function fixture() {
  const file = Object.assign(new TFile(), { path: "Graph.md" });
  const seed = new O3GraphState(file);
  seed.migrateToCurrentLayout([node("A.md"), node("Sibling.md")]);
  seed.state.settings = { layout: "free" };
  const host = {
    file, beforeProcess: undefined as (() => void) | undefined,
    text: prefix + fence + "o3graph\n" + JSON.stringify({ ...seed.toPersistedState(), extension: 77 }) + "\n" + fence,
    json: () => JSON.parse(host.text.split(fence)[1].slice(7))
  };
  const process = vi.fn(async (target: TFile, change: (text: string) => string) => {
    expect(target).toBe(file);
    host.beforeProcess?.();
    host.text = change(host.text);
    return host.text;
  });
  const app = { vault: { process, read: async () => host.text, getAbstractFileByPath: () => host.file } } as unknown as App;
  async function open() {
    const store = new O3GraphDocumentStore(app, file, {});
    const state = await store.readState({ cached: false });
    return Object.assign(Object.create(BasesGraphView.prototype), {
      app, file, leaf: {}, graphDocumentStore: store, graphState: state,
      graphNotePersistenceEnabled: true, hasCompletedInitialGraphRuntimeHydration: true,
      noteTypeIdentifiers: { graph: { property: "type", value: "Graph Note" } },
      metadataDebounceTimers: new Map(), viewContainer: { removeEventListener: vi.fn() },
      viewportPersistDelayMs: 250, viewportPersistTimer: null, groupingPersistTimer: null
    });
  }
  return { host, open, process, drain: () => drainGraphDocumentMutations(app) };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("window", { setTimeout, clearTimeout, requestAnimationFrame: vi.fn() });
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("Graph viewport persistence", () => {
  it.each([true, false])("orders input across late timers and close order %s", async reverse => {
    const { open, process } = fixture();
    const a = await open(), b = await open(), untouched = await open();
    const [early, late] = reverse ? [b, a] : [a, b];
    early.viewportPersistDelayMs = 500;
    early.handleViewportChanged(first);
    late.handleViewportChanged(last);
    await vi.advanceTimersByTimeAsync(510);
    await b.onClose();
    await a.onClose();
    await untouched.onClose();
    expect(process).toHaveBeenCalledTimes(1);
    expect((await open()).graphState.state.viewport).toEqual(last);
  });

  it("flushes rapid unload and switch to the captured file only", async () => {
    const { open, process } = fixture();
    const a = await open(), b = await open();
    a.handleViewportChanged(first);
    b.handleViewportChanged(last);
    await b.onUnloadFile(b.file);
    await a.onClose();
    expect((await open()).graphState.state.viewport).toEqual(last);
    const c = await open();
    c.handleViewportChanged(first);
    await c.onLoadFile(Object.assign(new TFile(), { path: "Other.md" }));
    expect((await open()).graphState.state.viewport).toEqual(first);
    expect(process).toHaveBeenCalledTimes(2);
  });

  it.each([true, false])("preserves nested Lens and navigation, camera first %s", async cameraFirst => {
    const { open, host } = fixture();
    const a = await open(), b = await open();
    const state: O3GraphState = a.graphState;
    const scope = { originNodeId: "A.md", graphPath: "Lens.md", expanded: true };
    state.setEmbeddedGraphExpansion("A.md", "Lens.md", true);
    state.setEmbeddedGraphSnapshots("A.md", "Lens.md", [node("B.md")]);
    state.setEmbeddedGraphExpansion("B.md", "Nested.md", true, { lensWidth: 360 }, [scope]);
    const sibling = Object.values(host.json().nodes)[1];
    expect(sibling).toMatchObject({ x: 101, y: 44, pinned: true });
    b.handleViewportChanged(last);
    host.beforeProcess = () => { host.text = host.text.replace("Prose", "Edited"); };
    if (cameraFirst) await b.flushPendingViewportStateWrite();
    await a.graphDocumentStore.writeState(state, { reason: "lens-state" });
    if (!cameraFirst) await b.flushPendingViewportStateWrite();
    const saved = host.json();
    expect(saved).toMatchObject({ viewport: last, settings: { layout: "free" }, extension: 77 });
    expect(Object.values(saved.nodes)[1]).toEqual(sibling);
    expect(JSON.stringify(saved.embeddedGraphs)).toContain("Nested.md");
    expect(host.text.startsWith(prefix.replace("Prose", "Edited"))).toBe(true);
    a.graphState.state.viewport = first;
    Object.values(state.state.nodes!)[0].badges = { Related: "expanded" };
    await a.graphDocumentStore.writeState(state, { reason: "badge-expansion" });
    b.handleViewportChanged(first);
    await b.flushPendingViewportStateWrite();
    expect(Object.values(host.json().nodes)[0]).toMatchObject({ badges: { Related: "expanded" } });
    b.handleViewportChanged(last);
    await b.flushPendingViewportStateWrite();
    expect((await open()).graphState.state.viewport).toEqual(last);
  });

  it("ignores peer navigation but passes a real edit through immediately", async () => {
    const { open, host, process } = fixture();
    const a = await open(), b = await open();
    a.reloadFromFile = vi.fn();
    a.graphState.state.viewport = first;
    b.handleViewportChanged(last);
    await b.onClose();
    a.initialized = true;
    a.isFileMode = true;
    a.connectedBaseFilterResult = { filterId: "Project.base" };
    a.refreshConnectedBaseFilterFiles = vi.fn();
    a.dependencyWatcher = new O3GraphDependencyWatcher();
    a.dependencyWatcher.updateDependencies({
      graphFile: a.file, linkTypeFiles: [], groupFiles: [], nodeFiles: [],
      linkTypeFolder: "", watchedProperties: [], metadataCache: a.app.metadataCache
    });
    const notify = () => a.processMetadataChange(a.file);
    await notify();
    expect(a.reloadFromFile).not.toHaveBeenCalled();
    expect(a.refreshConnectedBaseFilterFiles).not.toHaveBeenCalled();
    expect(a.graphState.state.viewport).toEqual(first);
    expect(host.json()).not.toHaveProperty("selection");
    expect(process).toHaveBeenCalledTimes(1);
    host.text = host.text.replace("Graph Note", "New membership");
    await notify();
    expect(a.reloadFromFile).toHaveBeenCalledOnce();
  });

  it("skips defaults, passive events, identical cameras and removed or invalid blocks", async () => {
    const { open, host, process } = fixture();
    const a = await open();
    a.graphNotePersistenceEnabled = false;
    a.handleViewportChanged(first);
    a.graphNotePersistenceEnabled = true;
    a.isHydratingGraphRuntime = true;
    a.handleViewportChanged(first);
    await a.onClose();
    expect(process).not.toHaveBeenCalled();
    const b = await open();
    b.handleViewportChanged(last);
    await b.onClose();
    const c = await open();
    c.handleViewportChanged(first);
    c.handleViewportChanged(last);
    await vi.advanceTimersByTimeAsync(260);
    c.handleViewportChanged(first);
    host.text = prefix;
    await vi.advanceTimersByTimeAsync(260);
    expect(host.text).toBe(prefix);
    vi.spyOn(console, "error").mockImplementation(() => {});
    host.text += fence + "o3graph\n{bad}" + fence;
    c.handleViewportChanged(last);
    await c.onClose();
    expect(process).toHaveBeenCalledTimes(1);
  });

  it("keeps an ordinary note blockless with default Lenses", async () => {
    const { open, host, process } = fixture();
    host.text = "Ordinary note";
    const a = await open();
    a.defaultLenses = {};
    a.graphNotePersistenceEnabled = false;
    a.handleViewportChanged(last);
    await a.onClose();
    expect(process).not.toHaveBeenCalled();
  });

  it("V4c.2 refuses first-block writes for a longer tag", async () => {
    const { open, host } = fixture();
    host.text = '---\n{"tags":["object/graph/detail"]}\n---\nProse\n';
    const before = host.text;
    const a = await open();
    a.noteTypeIdentifiers.graph = { mode: "tag", property: "tags", value: "object/graph" };
    a.handleViewportChanged(first);
    await a.onClose();
    expect(host.text).toBe(before);
  });

  it("creates a first block only for persistent notes", async () => {
    const { open, host } = fixture();
    host.text = prefix;
    const a = await open(), peer = await open();
    a.handleViewportChanged(first);
    await a.onClose();
    expect(host.json().viewport).toEqual(first);
    expect(peer.graphDocumentStore.matchesExceptViewport(host.text)).toBe(true);
    peer.handleViewportChanged(last);
    host.text = prefix;
    await peer.onClose();
    expect(host.text).toBe(prefix);
  });

  it("rechecks gesture ownership inside process and recovers after rejection", async () => {
    const { open, host, process, drain } = fixture();
    const a = await open(), b = await open();
    host.beforeProcess = () => { b.handleViewportChanged(last); host.beforeProcess = undefined; };
    a.handleViewportChanged(first, { isFinal: true });
    await drain();
    expect(host.json().viewport).toBeUndefined();
    vi.spyOn(console, "error").mockImplementation(() => {});
    process.mockRejectedValueOnce(Error("busy"));
    await b.onClose();
    a.handleViewportChanged(last);
    await a.onClose();
    expect(host.json().viewport).toEqual(last);
  });

  it.each(["rename", "replace"])("rejects a stale timer after %s", async action => {
    const { open, host, process } = fixture();
    const a = await open();
    a.handleViewportChanged(first);
    if (action === "rename") host.file.path = "Moved.md";
    else host.file = Object.assign(new TFile(), { path: "Graph.md" });
    await a.onClose();
    expect(process).not.toHaveBeenCalled();
  });
});
