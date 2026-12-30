import { renderGraphLensGantt } from "./gantt/GraphLensGantt";
import type { DateHost } from "./gantt/DateHandles";
import * as obsidian from "obsidian";
import { parse } from "yaml";
import { parseWallTime } from "./gantt/schedule";
import { placedRanges } from "./gantt/Placement";
import { dateBinding, type Grip } from "./gantt/DateChanges";
import { dateLines, placeAxis } from "./gantt/DateReadout";
import type { EditPlan } from "./gantt/EditPlan";
import { ObsidianGraphLinkMutationHandler } from "./ObsidianGraphLinkMutationHandler";
import { droppedNote } from "./gantt/BadgeDrop";
import { ObsidianGraphLinkInputHandler } from "./ObsidianGraphLinkInputHandler";
import { connectionLayer, projectConnections, objectRange } from "./gantt/Connections";
import { rowDates, timelineLayout, displayKey, rowSpace } from "./gantt/Timeline";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TFile } from "obsidian";
import { schedules } from "./gantt/Schedules";
import { GanttView } from "./GanttView";
import { BasesGraphView } from "./GraphView";
import { GraphEngine } from "./GraphEngine";
import { LinkTypeRegistry } from "./LinkTypeRegistry";
import { lensRuntimeGraphPath } from "./GraphLenses";
import { DEFAULT_GRAPH_PROPERTY_KEYS } from "./GraphPropertyKeys";
import { DEFAULT_NOTE_TYPE_IDENTIFIERS } from "./NoteTypeIdentifier";
import { DefaultLenses } from "./DefaultLenses";
import { O3GraphDocumentStore } from "./O3GraphDocumentStore";
import { O3GraphDependencyWatcher } from "./O3GraphDependencyWatcher";
import { O3GraphState } from "./O3GraphState";
import { queueGraphDocumentMutation, drainGraphDocumentMutations } from "./GraphDocumentMutationQueue";

const menuAction = vi.hoisted(() => vi.fn());
const notice = vi.hoisted(() => vi.fn());
vi.mock("obsidian", () => ({
  TFile: class {}, TFolder: class {}, FuzzySuggestModal: class {}, SuggestModal: class {}, Plugin: class {}, Component: class {}, Modal: class {
    titleEl = { setText: vi.fn() };
    contentEl = element();
    open() { (this as any).onOpen(); }
    close() { (this as any).onClose(); }
  }, Menu: class { showAtMouseEvent = vi.fn();
    addItem(fn: Function) { fn({ setTitle: (title: string) => ({ setDisabled() { return this; }, onClick: (action: Function) => menuAction(title, action) }) }); } }, Keymap: { isModEvent: (e: any) => e.mod },
  Notice: class { constructor(message: string) { notice(message); } hide() {} setMessage() {} }, PluginSettingTab: class {}, MarkdownRenderChild: class {}, MarkdownView: class {},
  getIcon: () => null, parseYaml: JSON.parse,
  FileView: class {}, EditableFileView: class {
    actions = new Map();
    constructor(public leaf: any) { Object.assign(this, { app: leaf.app, file: leaf.file, contentEl: leaf.root }); }
    addAction(_: string, title: string, callback: unknown) { this.actions.set(title, callback); return { remove: () => this.actions.delete(title) }; }
    handlers: any = {};
    registerDomEvent(_: any, name: string, fn: Function) { this.handlers[name] = fn; }
    registerEvent() {}
    async onOpen() {}
    async onClose() {}
    async onUnloadFile() {}
  }
}));

beforeEach(() => {
  notice.mockClear();
  vi.useFakeTimers();
  vi.stubGlobal("window", { setTimeout, clearTimeout });
  vi.stubGlobal("ResizeObserver", class { constructor(public notify: () => void) {} observe() {} disconnect() {} });
});
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); vi.unstubAllGlobals(); });

function element(doc: any = {}, options: any = {}): any {
  const children: any[] = [], classes = new Set();
  const listeners = new Map<string, Function>();
  const el: any = {
    listeners, querySelector: (selector: string) => children.find(c => "." + c.cls === selector) ?? null, setPointerCapture() {}, hasPointerCapture: () => false, remove() {},
    removeEventListener(name: string) { listeners.delete(name); },
    cls: typeof options === "string" ? options : options.cls, text: options.text, attr: options.attr,
    children, classes, dataset: {}, ownerDocument: doc, style: { setProperty() {}, removeProperty() {} },
    classList: { add() {}, toggle() {} }, setAttribute(key: string, value: string) { (el.attr ??= {})[key] = value; }, addEventListener(name: string, fn: Function) { listeners.set(name, fn); },
    addClass: (name: string) => classes.add(name), removeClass: (name: string) => classes.delete(name),
    clientWidth: 850, clientHeight: 450, scrollWidth: 5000, scrollTop: 0, scrollLeft: 0,
    contains: (node: any) => node === el || children.some(c => c.contains(node)), closest: () => null, empty: () => children.splice(0), focus: () => doc.activeElement = el,
    createDiv(opts: any) {
      const child = element(doc, opts);
      child.offsetTop = 62 + children.filter(c => c.cls === "ngt-row").length * 90;
      child.offsetHeight = 90;
      child.getBoundingClientRect = () => {
        const diamond = child.cls === "ngt-undated-node";
        const width = diamond ? 12 * Math.SQRT2 : parseFloat(child.style.width) || 4;
        const left = (parseFloat(child.style.left) || 0) - (diamond ? width / 2 : 0);
        const top = child.cls === "ngt-connections" ? 0 : (el.offsetTop ?? 0) + child.offsetTop;
        return { left, right: left + width, top, height: child.offsetHeight };
      };
      child.remove = () => {
        const index = children.indexOf(child);
        if (index >= 0) children.splice(index, 1);
        child.isConnected = false;
      };
      children.push(child);
      return child;
    }
  };
  el.createSvg = (_: string, opts: any) => el.createDiv(opts);
  el.createSpan = el.createDiv;
  el.createEl = (_: string, opts: any) => el.createDiv(opts);
  return el;
}

function host(persistent = true, manual = false) {
  const note = (path: string, frontmatter: any) => Object.assign(new TFile(), {
    path, name: path.split("/").pop(), basename: path.split("/").pop()!.split(".")[0], extension: path.split(".").pop(), frontmatter
  });
  const fm = { o3Graph: persistent, parts: ["[[A]]", "[[B]]", "[[C]]"],
    lenses: ["[[Outside/In]]", "[[Out]]", "[[Other]]"], base: ["[[Tasks.base#Open]]"] };
  const owners = [note("One.md", fm), note("Two.md", fm)];
  const definition = (name: string, direction: string, property: string[]) =>
    note(name + ".md", { o3LinkType: true, linkType: "lens", LinkDiscoveryDirection: direction, property });
  const defs = [definition("Outside/In", "incoming", ["parent", "also"]),
    definition("Out", "outgoing", ["parent"]), definition("Other", "both", ["also"])];
  const c = note("C.md", { parent: ["[[A]]", "[[B]]"], also: "[[A]]", dateStart: "2026-03-01" });
  const base = note("Tasks.base", {});
  const files = [...owners, ...defs, note("A.md", {}), note("B.md", {}), c, base,
    note("D.md", { parent: "[[C]]", dateStart: "2026-03-01", dateEnd: "2026-03-02" })];
  const lookup = (path: string) => files.find(f => f.path === path || f.path === path + ".md");
  const prefix = "---\n" + JSON.stringify(fm) + "\n---\nProse\n";
  const bytes = [prefix, prefix], writes: string[] = [];
  const events: Function[] = [];
  const on = (name: string, fn: Function) => { if (name === "changed") events.push(fn); };
  const read = vi.fn(async (file: any) => file === base
    ? JSON.stringify({ filters: "include == true", views: [{ name: "Open" }] }) : bytes[owners.indexOf(file)]);
  const notify = (i = 0, content = bytes[i]) => events.forEach(fn => fn(owners[i], content));
  const changed = (file: TFile) => events.forEach(fn => fn(file, ""));
  const app: any = {
    workspace: { on, getActiveFile: () => c },
    metadataCache: { on, getFirstLinkpathDest: lookup, getFileCache: (file: any) => ({ frontmatter: file.frontmatter }) },
    vault: { on, read, cachedRead: read, getFiles: () => files, getAbstractFileByPath: lookup,
      getMarkdownFiles: () => files.filter(f => f.extension === "md"),
      process: async (file: any, change: Function) => {
        const i = owners.indexOf(file);
        expect(i).toBeGreaterThanOrEqual(0);
        const next = change(bytes[i]);
        if (next !== bytes[i]) { writes.push(file.path); bytes[i] = next; if (!manual) notify(i); }
        return next;
      }
    }
  };
  const settings = { graphPropertyKeys: { ...DEFAULT_GRAPH_PROPERTY_KEYS, activeLinkTypes: "lenses", connectedBaseFilter: "base" },
    defaultRootNodeProperties: ["parts"], noteTypeIdentifiers: DEFAULT_NOTE_TYPE_IDENTIFIERS, linkTypeFolder: "Types" };
  const settle = async () => { await drainGraphDocumentMutations(app); await vi.advanceTimersByTimeAsync(100); };
  async function gantt(i = 0, input?: any) {
    const file = owners[i], root = element(), leaf: any = { root, file, app, setViewState: vi.fn() };
    const view: any = leaf.view = new GanttView(leaf, () => settings, new DefaultLenses(app), "graph", input);
    const keys = new Map<string, Function>();
    Object.assign(root.ownerDocument, { body: element(), querySelectorAll: () => [], defaultView: { keys,
      addEventListener: (name: string, fn: Function) => keys.set(name, fn),
      removeEventListener: (name: string) => keys.delete(name), getComputedStyle: () => ({ fontSize: "16px" }) }, querySelector: () => null });
    app.workspace.getActiveViewOfType = () => view;
    await view.onOpen(); await view.onLoadFile(file);
    const scroll = root.children[1];
    const lines = () => scroll.children[0].children.filter((child: any) => child.cls === "ngt-row");
    const button = (index: number, lens = 0) => lines()[index].children[1].children[0].children[lens];
    const click = async (index: number, lens = 0) => {
      const el = button(index, lens);
      el.focus(); el.onclick(plain()); await settle();
    };
    return { view, lines, button, click, scroll, paths: () => view.timeline.rows.map((r: any) => r.path) };
  }

  async function graph(i = 0) {
    const file = owners[i], store = new O3GraphDocumentStore(app, file, {});
    const state = await store.readState({ cached: false });
    const watcher = new O3GraphDependencyWatcher();
    watcher.updateDependencies({ graphFile: file, linkTypeFiles: [], groupFiles: [], nodeFiles: [],
      linkTypeFolder: "", watchedProperties: [], metadataCache: app.metadataCache });
    const registry = new LinkTypeRegistry(app, "");
    await registry.loadReferencedFiles([...defs, ...files.filter(f => f.path === "Parts.md")]);

    const camera = { x: 7, y: 3, zoom: 2 };
    const engine = Object.assign(Object.create(GraphEngine.prototype), {
      app, linkTypePhysics: new Map(), lastLabels: new Map(), activeLinkTypeDiscoveryDirectionByProperty: new Map(),
      activeLinkTypeExpansionPropertiesByProperty: new Map(), activeNodeBadgeLinkTypes: registry.getAll(), visibleNodeBadgeLinkTypes: [], visibleLinkTypes: new Set(),
      embeddedGraphContainers: new Map(), menuOptions: {}, nodeMap: new Map(["A.md", "B.md", "C.md"].map(id => [id, { id, sourcePath: id, x: 1, y: 1 }])),
      getRuntimeNodeSnapshots: () => [], readGraphTabSelection: () => "B.md", restoreGraphTabSelection: vi.fn(),
      getViewportSnapshot: () => camera, restoreGraphTabLayout: vi.fn(), applyEmbeddedGraphLensState: vi.fn(),
      nodes: [], edges: [], duplicateNodeSourceById: new Map(), expandedByBadge: new Map(), expansionDefinitionIds: new Map(), expansionNodes: new Map(), expansionParent: new Map(), lockedEmbeddedGraphContainerKeys: new Set(),
      getEmbeddedGraphViewportWidth: () => 450, getEmbeddedGraphViewportHeight: () => 300,
      getGraphLensWidth: () => 450, getGraphLensHeight: () => 300, getEffectiveNodeRadius: () => 12,
      getMinimumContainerViewportSize: () => 80, getNodeBadgeSnapshot: () => ({}),
      removeNodeById: (id: string) => engine.nodeMap.delete(id),
      addEmbeddedVisibleLinkTypeEdges: vi.fn(), updateNodeColors: vi.fn(), refreshNearestActiveLinkedNode: vi.fn(),
      reheatSimulation: vi.fn(), graphTabTopologyChanged: vi.fn(), requestRender: vi.fn(), focusGraphLens: vi.fn()
    });
    engine.linkResolver = engine.createLinkResolver();
    const view = Object.assign(Object.create(BasesGraphView.prototype), {
      app, file, engine, initialized: true, isFileMode: true, graphNotePersistenceEnabled: true,
      graphDocumentStore: store, graphState: state, dependencyWatcher: watcher, activeLinkTypes: [],
      hasCompletedInitialGraphRuntimeHydration: true, fileModeFilterFiles: [], fileModeRootFiles: [],
      embeddedGraphStateWriteQueue: Promise.resolve(), reportedEphemeralLensOwners: new Set(),
      noteTypeIdentifiers: settings.noteTypeIdentifiers, reloadFromFile: vi.fn(), refreshConnectedBaseFilterFiles: vi.fn()
    });
    if (manual) {
      Object.assign(view, { registerEvent: vi.fn(), metadataDebounceTimers: new Map(), metadataDebounceDelay: 200,
        suppressMutationMetadataUntil: new Map(), suppressEmbeddedGraphReloadUntil: new Map(),
        embeddedGraphStates: new Map(), globalLinkTypeRegistry: registry, refreshVisibleNodeMetadataForFile: vi.fn() });
      Object.assign(engine, { reconcileBadgeClipboardMetadata: vi.fn(), updateLinkDiscoveryIndexForFile: vi.fn(),
        refreshOpenLensDefinitionsForSourcePath: vi.fn(), refreshEmbeddedRelationshipsForSourcePath: vi.fn() });
      view.registerLifecycleEventHandlers();
    }
    let pending = Promise.resolve();
    engine.menuOptions = { getMembershipOwnerPath: () => file.path,
      onEmbeddedGraphExpansionChanged: (...args: any[]) => { pending = view.handleEmbeddedGraphExpansionChanged(...args); } };
    await view.restoreEmbeddedGraphExpansions();
    const path = lensRuntimeGraphPath(defs[0].path);
    return { view, engine, store, notify: () => view.processMetadataChange(file),
      lens: (origin: string) => {
        const key = engine.embeddedGraphKey(origin, path);
        if (!engine.embeddedGraphContainers.has(key)) return;
        return { container: engine.embeddedGraphContainers.get(key), snapshots: engine.getEmbeddedGraphSnapshotsForInstance(key),
          lens: engine.getEmbeddedGraphLensState(origin, path) };
      },
      async change(origin: string, expanded: boolean, geometry = false) {
        if (geometry) await view.handleEmbeddedGraphExpansionChanged(origin, path, true, file.path,
          { lensWidth: 600 }, [], defs[0].path, undefined, true);
        else {
          expect(engine.isEmbeddedGraphExpanded(origin, path)).toBe(!expanded);
          await engine.toggleLensLinkType(engine.nodeMap.get(origin), registry.getByPath(defs[0].path));
          await pending;
        }
        await settle();
      } };
  }
  return { app, gantt, graph, owners, bytes, writes, notify, changed, settle, prefix, files, settings, note,
    queries: () => read.mock.calls.filter(([file]) => file === base).length };
}

it("opens from Gantt before Graph, restores and synchronizes through owner events both ways", async () => {
  const h = host(), g = await h.gantt();
  expect(h.writes).toEqual([]);
  const queries = h.queries();
  await g.click(0);
  expect(g.paths()).toEqual(["A.md", "C.md", "B.md", "C.md"]);
  expect(g.view.timeline.rows[1].properties).toEqual(["parent", "also"]);
  expect(g.button(0).ownerDocument.activeElement).toBe(g.button(0));
  const graph = await h.graph();
  expect(graph.lens("A.md")?.snapshots.map((s: any) => s.path)).toEqual(["C.md"]);
  await graph.change("A.md", false);
  expect(g.paths()).toHaveLength(3);
  await graph.change("B.md", true);
  expect(g.paths()).toEqual(["A.md", "B.md", "C.md", "C.md"]);
  await g.click(1); await graph.notify();
  expect(graph.lens("B.md")).toBeUndefined();
  await g.click(0); await graph.notify();
  expect(graph.lens("A.md")).toBeDefined();
  expect(graph.engine.restoreGraphTabSelection).toHaveBeenCalledWith("B.md");
  expect(graph.engine.restoreGraphTabLayout).toHaveBeenCalledWith(expect.objectContaining({ viewport: { x: 7, y: 3, zoom: 2 } }));
  expect(graph.view.reloadFromFile).not.toHaveBeenCalled();
  expect(h.queries()).toBe(queries);
  expect(h.writes).toEqual(Array(5).fill("One.md"));
  g.view.actions.get("Open as NosyGraph")();
  expect(g.view.leaf.setViewState).toHaveBeenCalledWith({ type: "graph", state: { file: "One.md" }, active: true }, false);
  await g.view.onClose();
  expect((await h.gantt()).paths()).toHaveLength(4);
});

it("keeps A/C, B/C, root C and another owner independent with cycles, empty and sibling Lenses", async () => {
  const h = host(), g = await h.gantt(), other = await h.gantt(1);
  await g.click(0); await g.click(2); await g.click(1);
  expect(g.paths()).toEqual(["A.md", "C.md", "D.md", "B.md", "C.md", "C.md"]);
  expect(g.lines().filter((l: any) => l.classes.has("ngt-active"))).toHaveLength(3);
  expect(g.lines()[1].children[2].cls).toBe("ngt-marker");
  expect(g.lines()[2].children[2].cls).toBe("ngt-bar");
  expect(g.scroll.children[0].children[0].children[0].text).toBe("Members (3)");
  for (const i of [0, 1, 2]) {
    const label = g.lines()[i].children[0];
    expect(label.children).toHaveLength(1);
    const parts = label.children[0].children;
    expect(parts.at(-1).text).toBe(g.paths()[i].replace(/\.md$/, ""));
    if (i) expect(parts[0].text).toContain("›");
    expect(parts.at(-1).attr["aria-label"]).toContain(g.view.rows[i].label);
  }
  expect(other.paths()).toHaveLength(3);
  await g.click(1, 1);
  expect(g.paths().slice(0, 4)).toEqual(["A.md", "C.md", "D.md", "B.md"]);
  await g.click(1, 2);
  expect(g.button(1, 2).children[1].text).toContain("empty");
  expect(g.button(1).attr["aria-expanded"]).toBe("true");
  const fresh = await h.gantt();
  expect(fresh.paths()).toEqual(g.paths());
  await fresh.click(0);
  expect(g.paths()).toEqual(["A.md", "B.md", "C.md", "C.md"]);
  expect(h.bytes[1]).toBe(h.prefix);
});

it("leaves an unmatched merged outer expansion untouched through nested and navigation saves", async () => {
  const h = host();
  const seed = new O3GraphState(h.owners[0]);
  seed.migrateToCurrentLayout(["A.md","B.md","C.md"].map(path => ({
    path, nodeId: path, x: 2, y: 1, pinned: true, badges: {},
    origin: path === "C.md" ? { kind: "expansion", sourceNodeId: "A.md", linkType: "children" } : { kind: "root" }
  })));
  h.bytes[0] += "```o3graph\n" + JSON.stringify({ ...seed.toPersistedState(), extension: 4 }) + "\n```";
  const g = await h.gantt(), graph = await h.graph();
  await g.click(0); await g.click(2); await graph.notify();
  const before = g.paths();
  await graph.change("C.md", true);
  expect(g.paths()).toEqual(before);
  expect(g.button(4).disabled).toBe(true);
  await g.click(1);
  expect(g.paths()).toEqual(["A.md","C.md","D.md","B.md","C.md","C.md"]);
  g.view.navigate({ time: 100, top: 3, zoom: "Daily" });
  await g.view.flush();
  const fresh = await h.graph();
  expect(fresh.lens("C.md")?.lens.lensWidth).toBe(450);
  expect(h.bytes[0]).toContain('"extension": 4');
});

it("retains a visible row and time, preserves geometry, and rejects a delayed orphan", async () => {
  const h = host(), g = await h.gantt(), graph = await h.graph();
  g.scroll.scrollTop = 90; g.scroll.onscroll();
  const time = g.view.timeline.position.time;
  await graph.change("A.md", true);
  expect(g.scroll.scrollTop).toBe(180);
  expect(g.view.timeline.position.time).toBe(time);
  const old = g.button(1);
  await Promise.all([graph.change("A.md", true, true), g.click(2),
    graph.store.captureNavigation(h.owners[0], { x: 1, y: 2, zoom: 3 })!()]);
  expect(g.paths()).toHaveLength(5);
  expect(h.bytes[0]).toContain('"lensWidth": 600');
  expect(h.bytes[0]).toContain('"zoom": 3');
  await graph.change("A.md", false);
  const previous = h.bytes[0];
  old.onclick(plain()); await h.settle();
  expect(h.bytes[0]).toBe(previous);
  expect((await h.gantt()).paths()).toEqual(["A.md", "B.md", "C.md", "C.md"]);
});

it("keeps ordinary changes temporary and guards malformed, removed and replaced owners", async () => {
  const ordinary = host(false), local = await ordinary.gantt();
  await local.click(0);
  expect(local.paths()).toHaveLength(4);
  expect((await ordinary.gantt()).paths()).toHaveLength(3);
  expect(ordinary.writes).toEqual([]);
  const bad = host();
  bad.bytes[0] += "```o3graph\nbroken\n```";
  const broken = await bad.gantt();
  expect(broken.button(0).disabled).toBe(true);
  expect(bad.writes).toEqual([]);
  const h = host(), g = await h.gantt();
  await g.click(0);
  h.bytes[0] = h.prefix;
  await g.click(2);
  expect(h.bytes[0]).toBe(h.prefix);
  const replacement = host(), old = await replacement.gantt();
  replacement.files[0] = Object.assign(new TFile(), replacement.owners[0]);
  await old.click(0);
  expect(replacement.writes).toEqual([]);
});

it.each(["graph", "gantt"])("R6d restores %s in both hosts with an empty Lens scope and project badges", async lensView => {
  const h = host();
  Object.assign(h.files[2].frontmatter, { lensView, lensLinkTypes: [] });
  const g = await h.gantt();
  await g.click(0);
  expect(g.view.rows[1]).toMatchObject({ path: "C.md", lensView });
  expect(g.view.rows[1].badges.map((b: any) => b.definition.definitionId))
    .toEqual(["Outside/In.md", "Out.md", "Other.md"]);
  const graph = await h.graph();
  expect(graph.lens("A.md")?.container).toMatchObject({ lensView, linkTypes: [], visibleLinkTypeDefinitions: [] });
  expect(graph.lens("A.md")?.snapshots.map((s: { path: string }) => s.path)).toEqual(["C.md"]);
  expect(graph.lens("B.md")).toBeUndefined();
});

it("updates the exact nested container in place, including a repeated Lens definition", async () => {
  const h = host(), g = await h.gantt(), graph = await h.graph();
  await g.click(0); await g.click(2); await graph.notify();
  const a = graph.lens("A.md")!.container, b = graph.lens("B.md")!.container;
  const [ac] = a.memberIds, [bc] = b.memberIds;
  a.lensOffsetX = 721;
  await g.click(1); await graph.notify();
  expect(graph.lens(ac)?.snapshots.map((n: any) => n.path)).toEqual(["D.md"]);
  expect(graph.lens(bc)).toBeUndefined();
  expect(graph.lens("A.md")!.container).toBe(a);
  expect(a.lensOffsetX).toBe(721);
  expect(graph.lens("B.md")!.container).toBe(b);
  await graph.change(ac, false);
  await graph.change(bc, true);
  expect(g.paths()).toEqual(["A.md","C.md","B.md","C.md","D.md","C.md"]);
  expect((await h.graph()).lens(bc)).toBeDefined();
});

it("opens a first block with a live Graph and isolates the top-level occurrence on both peers", async () => {
  const h = host(), graph = await h.graph(), g = await h.gantt();
  const queries = h.queries();
  await g.click(0); await graph.notify();
  expect(graph.lens("A.md")).toBeDefined();
  await g.click(2); await graph.notify();
  await graph.change("C.md", true);
  expect(g.paths()).toEqual(["A.md","C.md","B.md","C.md","C.md","D.md"]);
  await g.click(1); await graph.notify();
  expect(graph.lens("C.md")).toBeDefined();
  await g.click(5); await graph.notify();
  expect(graph.lens("C.md")).toBeUndefined();
  expect(g.paths()).toEqual(["A.md","C.md","D.md","B.md","C.md","C.md"]);
  expect(h.queries()).toBe(queries);
  expect(graph.view.reloadFromFile).not.toHaveBeenCalled();
  expect(h.writes).toHaveLength(5);
});

function plain() { return { button: 0, stopPropagation() {} }; }

it("keeps configured relationships distinct and read-only alongside exact Lens controls", async () => {
  const h = host();
  for (const [id, direction] of [["First", "incoming"], ["Second", "outgoing"], ["Third", "incoming"]]) {
    h.files.push(Object.assign(new TFile(), { path: id + ".md", basename: id, extension: "md",
      frontmatter: { o3LinkType: true, key: "Shared", linkType: "Force Based", property: "parent", LinkDiscoveryDirection: direction } }));
    h.owners[0].frontmatter.lenses.push("[[" + id + "]]", "[[" + id + "]]");
  }
  const g = await h.gantt();
  const ids = (i: number) => g.lines()[i].children[1].children[0].children.map((el: any) => el.dataset.definitionId);
  expect(g.paths()).toEqual(["A.md", "B.md", "C.md"]);
  expect(ids(0)).toEqual(["Outside/In.md", "Out.md", "Other.md", "First.md", "Second.md", "Third.md"]);
  expect(ids(2)).toContain("Second.md");
  const info = g.button(0, 3);
  expect(info.attr["aria-label"]).toContain("incoming · parent");
  info.onclick(plain());
  info.onfocus();
  await h.settle();
  expect(h.writes).toEqual([]); // Three definitions share the same persisted property.
  for (const key of ["altKey", "ctrlKey", "metaKey"]) g.button(0).onclick({ ...plain(), [key]: true });
  await h.settle();
  expect(h.writes).toEqual([]);
  g.button(0).onclick({ ...plain(), shiftKey: true });
  await h.settle();
  expect(g.view.rows[0].badges[0].expanded).toBe(true);
  expect(h.writes).toEqual(["One.md"]);
});

it("positions a single group by markers and bars and falls back without discovery", async () => {
  vi.setSystemTime(new Date("2026-03-01T12:00"));
  const h = host(), g = await h.gantt();
  const group = (i: number) => g.lines()[i].children[1].children[0];
  const cache = vi.spyOn(h.app.metadataCache, "getFileCache");
  g.scroll.clientWidth = 1400;
  g.view.timeline.render();
  expect(g.lines()[0].children[0].children).toHaveLength(1);
  expect(g.lines()[0].children[1].cls).toBe("ngt-badge-rail");
  expect(g.lines()[0].children[1].children).toHaveLength(1);
  expect(g.lines()[0].children[2].cls).toBe("ngt-undated-node");
  expect(parseFloat(group(0).style.left)).toBeGreaterThanOrEqual(6);
  expect(parseFloat(group(2).style.left)).toBeGreaterThan(300);
  const marker = group(2);
  g.scroll.scrollLeft += 1200;
  g.scroll.onscroll();
  expect(group(2)).toBe(marker);
  expect(marker.style.left).toBe("6px");
  expect(cache).not.toHaveBeenCalled();
  await g.click(2);
  expect(g.paths()[3]).toBe("D.md");
  expect(parseFloat(group(3).style.left)).toBeGreaterThan(300);
  g.scroll.clientWidth = 220;
  g.view.timeline.render();
  expect(group(3).style.left).toBe("6px");
  expect(group(3).style.top).toBe("calc(var(--center-y) + var(--half) + 4px)");
  expect(parseFloat(group(3).style.width)).toBeLessThan(124);
  expect(group(3).children).toHaveLength(3);
});

async function inputHost(temporary = false) {
  const h = host();
  const note = (path: string): any => h.app.vault.getAbstractFileByPath(path);
  h.files.push(Object.assign(new TFile(), { path: "Blocks.md", basename: "Blocks", extension: "md",
    frontmatter: { o3LinkType: true, linkType: "Force Based", property: "blocks", LinkDiscoveryDirection: "outgoing" } }));
  h.owners[0].frontmatter.lenses.push("[[Blocks]]");
  note("D.md").frontmatter.include = true;
  const process = vi.fn(async (file, edit) => edit(file.frontmatter));
  h.app.fileManager = { processFrontMatter: process, generateMarkdownLink: (file: TFile) => "[[" + file.basename + "]]" };
  let input: any, request: any, close: Function;
  const dialog = vi.spyOn(ObsidianGraphLinkInputHandler.prototype, "requestLinkInput").mockImplementation(function(this: any, value) {
    input = this;
    request = value;
    return new Promise(resolve => { close = resolve; });
  });
  const workspaceEvents = vi.spyOn(h.app.workspace, "on");
  const g = await h.gantt(0, { matchClipboard: () => undefined, preference: { get: () => ({ value: false }) } });
  // Exercise transient controls separately from the permanent project rail.
  const markTemporaryBlocks = () => {
    for (const row of g.view.rows) {
      const blocks = row.badges.find((badge: any) => badge.definition.definitionId === "Blocks.md");
      expect(blocks).toBeDefined();
      blocks.temporary = true;
    }
    g.view.timeline.render();
  };
  if (temporary) markTemporaryBlocks();
  const leavePane = () => {
    h.app.workspace.getActiveViewOfType = () => null;
    for (const [name, handler] of workspaceEvents.mock.calls) if (name === "active-leaf-change" && typeof handler === "function") handler(null);
  };
  const key = (key = "b") => g.view.handlers.keydown({ key });
  const alt = (i: number, j: number) => g.button(i, j).onclick({ ...plain(), altKey: true });
  const submit = (paths: string[], destination?: any) => {
    expect(request.isCurrent()).toBe(true);
    return input.submit(paths.map(path => ({ path, file: note(path), relationshipComplete: false })),
      "clipboard-batch", destination ? { kind: "destination", destination } : { kind: "off" });
  };
  return { ...h, ...g, markTemporaryBlocks, leavePane, note, key, alt, process, dialog, submit, current: () => request.isCurrent(), prepare: () => request.prepareValidation(),
    destinations: () => input.membership?.destinations(), close: async () => { close({}); await h.settle(); } };
}

it("V3c reveals only on the active configured key and cancels without changing navigation", async () => {
  const g = await inputHost(true), doc = g.scroll.ownerDocument;
  const queries = g.queries();
  g.view.settings().showAllLinkTypeBadgesKey = "k";
  g.key();
  expect(g.button(0, 3)).toBeUndefined();
  doc.activeElement = { closest: () => true };
  g.key("k");
  expect(g.button(0, 3)).toBeUndefined();
  doc.activeElement = g.scroll;
  g.view.linkDialog = {};
  g.key("k");
  expect(g.button(0, 3)).toBeUndefined();
  g.view.linkDialog = undefined;
  g.key("K"); g.view.handlers.blur();
  expect(g.button(0, 3)).toBeUndefined();
  g.key("k");
  const button = g.button(0, 3);
  button.focus();
  button.onkeydown({ ...plain(), altKey: true, key: "Enter", preventDefault() {} });
  g.alt(0, 3);
  g.view.handlers.keyup({ key: "k" });
  expect(g.dialog).toHaveBeenCalledTimes(1);
  expect(g.current()).toBe(true);
  await g.close();
  expect(doc.activeElement).toBe(g.scroll);
  expect(g.queries()).toBe(queries);
  g.alt(0, 2);
  expect(g.dialog).toHaveBeenCalledTimes(1);
  expect(g.process).not.toHaveBeenCalled();
  expect(g.writes).toEqual([]);
});

it("V3c adds outgoing batches once, honors root choice and refuses stale definitions", async () => {
  const g = await inputHost();
  g.key(); g.alt(0, 3);
  const [dest] = g.destinations();
  expect(dest).toMatchObject({ property: "parts", ownerPath: "One.md" });
  const pending = g.submit(["B.md", "D.md"]);
  g.note("A.md").frontmatter.concurrent = 42;
  await pending;
  expect(g.note("A.md").frontmatter).toEqual({ blocks: ["[[B]]", "[[D]]"], concurrent: 42 });
  expect(g.owners[0].frontmatter.parts).not.toContain("[[D]]");
  await g.submit(["D.md"], dest);
  expect(g.owners[0].frontmatter.parts).toContain("[[D]]");
  expect(g.note("A.md").frontmatter.blocks).toHaveLength(2);
  g.note("Blocks.md").frontmatter.property = "changed";
  expect(g.current()).toBe(false);
  await g.close();
});

it("V3c keeps incoming ownership and exact nested membership across redraw and branch loss", async () => {
  const g = await inputHost();
  await g.click(0); await g.click(2);
  g.alt(3, 0);
  const [dest] = g.destinations();
  expect(dest).toMatchObject({ ownerPath: "B.md", referencePath: "C.md", property: "parent", direction: "incoming" });
  await g.submit(["A.md"], dest);
  expect(g.note("A.md").frontmatter.parent).toEqual(["[[C]]", "[[B]]"]);
  g.view.scheduleRefresh(); await g.prepare();
  expect(g.current()).toBe(true);
  expect(g.paths()).toEqual(["A.md", "C.md", "B.md", "A.md", "C.md", "C.md", "D.md"]);
  expect(g.note("C.md").frontmatter.dateStart).toBe("2026-03-01");
  await g.click(2);
  expect(g.current()).toBe(false);
  await g.close();
});

it("V3c offers no invented destination on a Base-only member", async () => {
  const g = await inputHost();
  g.key(); g.alt(g.paths().indexOf("D.md"), 3);
  expect(g.destinations()).toEqual([]);
  await g.close();
});

it("V3d routes native activation, menu and preview by live occurrence and retires old links", async () => {
  const h = host(), g = await h.gantt();
  await g.click(0); await g.click(2);
  const { app, leaf, timeline } = g.view;
  const openFile = vi.fn(), getLeaf = vi.fn(() => ({ openFile }));
  const trigger = vi.fn(), handleLinkContextMenu = vi.fn(() => true);
  Object.assign(app.workspace, { getLeaf, trigger, handleLinkContextMenu });
  const name = (i: number) => g.lines()[i].children[0].children[0];
  const link = (i: number) => name(i).children.at(-1);
  const event = { button: 0, preventDefault: vi.fn(), stopPropagation: vi.fn() };
  expect(name(3).children[0].text).toContain(" \u203a ");
  expect(link(3).text).toBe("C");
  const old = link(3);
  old.focus();
  timeline.update(timeline.rows);
  expect(g.scroll.ownerDocument.activeElement).toBe(link(3));
  old.onclick(event);
  link(3).oncontextmenu(event);
  link(3).onmouseover(event);
  expect(handleLinkContextMenu).toHaveBeenCalledWith(expect.anything(), "C.md", "One.md", leaf);
  expect(trigger).toHaveBeenCalledWith("hover-link", expect.objectContaining({
    source: "nosygraph-gantt", hoverParent: leaf, targetEl: link(3), linktext: "C.md", sourcePath: "One.md"
  }));
  expect(openFile).not.toHaveBeenCalled();
  link(1).onclick(event);
  link(3).onkeydown({ key: "Enter" });
  link(3).onclick({ ...event, detail: 0 }); // browser-generated Enter click
  link(3).onclick({ ...event, mod: "split" });
  link(3).onauxclick({ ...event, button: 1 });
  expect(getLeaf.mock.calls).toEqual([[false], [false], ["split"], [true]]);
  expect(openFile.mock.calls.every(([file]) => file === timeline.rows[4].file)).toBe(true);
  const files = app.vault.getFiles();
  const twins = ["One folder/X & Y.md", "Two/X & Y.md"].map(path => Object.assign(new TFile(), { path }));
  files.push(...twins);
  timeline.update(twins.map(file => ({ file, path: file.path, label: "Undated" })));
  link(0).onclick(event); link(1).onclick(event);
  expect(openFile.mock.calls[4][0]).toBe(twins[0]);
  expect(openFile.mock.calls[5][0]).toBe(twins[1]);
  files.splice(files.indexOf(twins[0]), 1, { ...twins[0] });
  link(0).onclick(event);
  const retired = link(1);
  await g.view.onClose();
  retired.onclick(event);
  expect(openFile).toHaveBeenCalledTimes(6);
});

it("V3d drags only one nested file without opening, arming navigation or toggling badges", async () => {
  const h = host(), g = await h.gantt();
  await g.click(0);
  const { app, timeline } = g.view;
  const link = [...timeline.links.values()][1];
  const file = timeline.rows[1].file;
  app.workspace.getLeaf = vi.fn();
  app.fileManager = { generateMarkdownLink: () => "[[C]]" };
  const dragFile = vi.fn((_: unknown, file: TFile) => ({ file })), onDragStart = vi.fn();
  for (const manager of [undefined, { dragFile, onDragStart }, { dragFile: () => { throw Error(); }, onDragStart }]) {
    app.dragManager = manager;
    const payload = new Map();
    const event = { button: 0, stopPropagation: vi.fn(), preventDefault: vi.fn(),
      dataTransfer: { clearData: () => payload.clear(), setData: payload.set.bind(payload) } };
    link.onpointerdown(event);
    expect(event.stopPropagation).toHaveBeenCalled();
    g.scroll.onkeydown({ key: "Home", target: { tagName: "A" } });
    link.ondragstart(event);
    expect(Object.fromEntries(payload)).toEqual({ "application/x-o3-graph-node-paths": JSON.stringify(["C.md"]), "text/plain": "[[C]]", "text/markdown": "[[C]]" });
    link.onclick(event);
  }
  file.path = "Folder A/C (copy).md";
  app.fileManager.generateMarkdownLink = () => "[C](C%20%28copy%29.md)";
  const setData = vi.fn();
  link.ondragstart({ stopPropagation() {}, dataTransfer: { clearData() {}, setData } });
  expect(setData).toHaveBeenCalledWith("text/markdown", "[C](Folder%20A/C%20%28copy%29.md)");
  expect(dragFile.mock.calls[0]?.[1]).toBe(file);
  expect(onDragStart).toHaveBeenCalledTimes(1);
  expect(app.workspace.getLeaf).not.toHaveBeenCalled();
  expect(timeline.intentUntil).toBe(0);
  expect(g.paths()).toEqual(["A.md", "C.md", "B.md", "C.md"]);
  expect(h.writes).toEqual(["One.md"]);
});

it("R9e.8 reserves the bar hit area, grip focus ring and only occupied strips", () => {
  expect(rowSpace(8, false, false, 0, 0)).toEqual({ height: 27, shift: 0 });
  expect(rowSpace(16, true, false, 0, 0)).toEqual({ height: 46, shift: 9.5 });
  expect(rowSpace(16, true, true, 0, 0).height).toBe(48);
  expect(rowSpace(16, true, false, 0, 40).height).toBe(86);
  expect(rowSpace(40, true, false, 29, 29)).toEqual({ height: 127, shift: 10 });
});

it("R9e.8 pans a nested left and two automatic badges between sides and one scrolling strip", async () => {
  const h = host();
  h.files[2].frontmatter["badge position"] = "left";
  const g = await h.gantt();
  await g.click(0);
  const t = g.view.timeline;
  const row = t.rows[1];
  expect(row.badges).toHaveLength(3);
  const line = g.lines()[1], rail = line.children[1];
  const [before, automatic] = rail.children;
  line.querySelector = (selector: string) => selector === ".ngt-grip" ? {} : null;
  t.placeMixedBadges("probe", (side: string) => side ? before : automatic,
    row.badges, { start: 1, end: 2 }, 500, 1400, false, line, rail, 16);
  const place = t.placements.get("probe");
  before.children[0].focus();
  place(0, 1800);
  expect(line.style.minHeight).toBe("max(var(--ngt-row), 48px)");
  expect(before.style.top).toBe(automatic.style.top);
  place(600, 200);
  expect(rail.classes.has("ngt-scroll-strip")).toBe(true);
  expect(line.style.minHeight).toBe("max(var(--ngt-row), 92px)");
  expect(parseFloat(automatic.style.left)).toBeGreaterThan(parseFloat(before.style.left));
  const reset = vi.spyOn(rail.style, "removeProperty");
  place(600, 500);
  expect(reset).toHaveBeenCalledWith("transform");
  expect(line.style.minHeight).toBe("max(var(--ngt-row), 75px)");
  expect(rail.classes.has("ngt-scroll-strip")).toBe(false);
  place(0, 1800);
  expect(line.style.minHeight).toBe("max(var(--ngt-row), 48px)");
  expect(line.ownerDocument.activeElement).toBe(before.children[0]);
});

it("V3e keeps mixed groups on the timeline across nested rows, reveal and pan", async () => {
  const h = host();
  vi.setSystemTime(new Date("2026-03-01T12:00"));
  for (const [i, side] of ["left", "under", "over"].entries()) {
    h.files[i + 2].frontmatter["badge position"] = side;
  }
  const g = await h.gantt();
  g.scroll.clientWidth = 1400;
  g.view.timeline.render();
  const rail = (i: number) => g.lines()[i].children[1].children;
  const first = g.lines()[0];
  expect(first.dataset.hasGrip).toBe("true");
  expect(rail(0)[0].style.top).toBe("calc(var(--center-y) - var(--half) - 49px)");
  for (const grip of first.children.filter((child: any) => child.cls === "ngt-grip")) grip.remove();
  g.view.timeline.draw();
  expect(first.dataset.hasGrip).toBeUndefined();
  expect(rail(0).map((el: any) => el.style.top).slice(0, 3)).toEqual(["calc(var(--center-y) - var(--half) - 29px)", "calc(var(--center-y) + var(--half) + 4px)", "calc(var(--center-y) - 12.5px)"]);
  expect(rail(0)).toHaveLength(3);
  const control = rail(2)[2].children[0];
  control.focus();
  control.onclick(plain());
  await h.settle();
  expect(g.paths()[3]).toBe("D.md");
  const queries = h.queries(), writes = h.writes.length;
  const row = g.view.timeline.rows[3];
  const add = vi.fn();
  row.badges.push({ definition: { ...row.badges[0].definition, badgePosition: "right", definitionId: "extra" },
    name: "extra", temporary: true, writable: true, activate: add });
  g.view.timeline.reveal(true);
  expect(rail(3)[3].style.top).toBe("calc(var(--center-y) - 12.5px)");
  rail(3)[3].children[0].onkeydown({ key: "Enter", altKey: true, preventDefault() {}, stopPropagation() {} });
  expect(add).toHaveBeenCalledOnce();
  expect(add).toHaveBeenCalledWith("open-badge-input");
  const group = rail(3)[0];
  g.scroll.scrollLeft += 1600;
  g.scroll.onscroll();
  expect(rail(3)[0]).toBe(group);
  expect(group.style.left).toBe("6px");
  g.scroll.clientWidth = 220;
  g.view.timeline.render();
  for (const el of rail(3)) expect(parseFloat(el.style.left) + parseFloat(el.style.width)).toBeLessThan(124);
  expect(h.queries()).toBe(queries);
  expect(h.writes).toHaveLength(writes);
});

function holdRead(h: ReturnType<typeof host>) {
  let release!: () => void;
  h.app.vault.read.mockImplementationOnce(() => {
    const snapshot = h.bytes[0];
    return new Promise(resolve => { release = () => resolve(snapshot); });
  });
  return () => release();
}

const tick = (ms = 200) => vi.advanceTimersByTimeAsync(ms);
async function pair(fromGraph = false, start = false) {
  const h = host(true, true);
  const a = await h.graph(), t = await h.gantt();
  const act = (open: boolean) => fromGraph ? a.change("A.md", open) : t.click(0);
  const deliver = async () => { h.notify(); await tick(); };
  const display = (graph = a, gantt = t) => {
    const state = new O3GraphState(h.owners[0]);
    state.loadFromContent(h.bytes[0]);
    return [!!state.listExpandedEmbeddedGraphs().length, !!graph.lens("A.md"),
      gantt.button(0).attr["aria-expanded"], gantt.lines().length];
  };
  const check = (open: boolean, graph = a, gantt = t) =>
    expect(display(graph, gantt)).toEqual([open, open, String(open), open ? 4 : 3]);
  const queries = h.queries();
  await act(true); await deliver(); check(true);
  if (!start) { await act(false); await deliver(); check(false); }
  return { h, a, t, act, deliver, check, queries };
}

for (const graph of [true, false]) for (const start of [true, false]) {
  it(`V3e.1 from Graph=${graph} return to open=${start} during pending read`, async () => {
    const { h, act, deliver, check, queries } = await pair(graph, start);
    const count = h.writes.length;
    await act(!start);
    const release = holdRead(h);
    await deliver();
    await act(start); await deliver();
    release(); await tick();
    check(start);
    expect(h.writes.length - count).toBe(2);
    expect(h.queries()).toBe(queries);
    check(start, await h.graph(), await h.gantt());
  });
}

it("V3e.1 retries interrupted Graph application of identical bytes", async () => {
  const { a, act, deliver, check } = await pair();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(a.view, "restoreEmbeddedGraphExpansions").mockRejectedValueOnce(Error("interrupted"));
  await act(true); await deliver(); check(true);
  await deliver(); check(true);
});

it("V3e.1 recovers from a transient Gantt read failure", async () => {
  const { h, act, deliver, check } = await pair(true);
  await act(true);
  h.app.vault.read.mockRejectedValueOnce(Error("busy"));
  await deliver(); await deliver();
  check(true);
});

it("V3e.1 saves a deliberate Graph click during peer hydration", async () => {
  const { h, a, t, deliver } = await pair();
  let resume!: () => void;
  const restore = a.view.restoreEmbeddedGraphExpansions.bind(a.view);
  vi.spyOn(a.view, "restoreEmbeddedGraphExpansions").mockImplementationOnce(async (...args) => {
    await new Promise<void>(resolve => { resume = resolve; });
    await restore(...args);
  });
  await t.click(2); await deliver();
  const click = a.change("A.md", true);
  await tick(0); resume(); await click; await deliver();
  const saved = new O3GraphState(h.owners[0]);
  saved.loadFromContent(h.bytes[0]);
  expect([saved.listExpandedEmbeddedGraphs().length, !!a.lens("A.md"),
    t.button(0).attr["aria-expanded"], t.lines().length]).toEqual([2, true, "true", 5]);
});

for (const graph of [true, false]) for (const fail of [true, false]) {
  it(`V3e.1 from Graph=${graph} handles ${fail ? "failed" : "rejected"} process`, async () => {
    const { h, act, check } = await pair(graph);
    vi.spyOn(console, "error").mockImplementation(() => {});
    const process = h.app.vault.process;
    h.app.vault.process = async (file: TFile, change: Function) => {
      if (fail) throw Error("offline");
      h.bytes[0] = h.bytes[0].replace('"o3Graph":true', '"o3Graph":false');
      return process(file, change);
    };
    await act(true); await tick();
    check(false);
    expect(notice).toHaveBeenCalledOnce();
  });
}

for (const graph of [true, false]) {
  it(`V3e.1 from Graph=${graph} delays, duplicates and reorders delivery`, async () => {
    const { h, a, t, act, check, queries } = await pair(graph);
    const count = h.writes.length;
    await act(true);
    const open = h.bytes[0];
    await tick(500); // Withheld event is diagnostic only.
    expect(!!a.lens("A.md")).toBe(graph);
    expect(t.lines()).toHaveLength(graph ? 3 : 4);
    h.notify(); h.notify();
    await tick(199);
    expect(!!a.lens("A.md")).toBe(graph);
    await tick(1); check(true);
    await act(false);
    h.notify(); h.notify(0, open); await tick();
    check(false);
    h.bytes[0] = open; // external edit
    h.notify(); await tick(); check(true);
    expect(h.writes.length - count).toBe(2);
    expect(h.queries()).toBe(queries);
    expect(a.view.reloadFromFile).not.toHaveBeenCalled();
  });

  it(`V3e.1 from Graph=${graph} discards a read after close or switch`, async () => {
    const { h, a, t, act, deliver } = await pair(graph);
    await act(true);
    const release = holdRead(h);
    await deliver();
    if (graph) await t.view.onClose();
    else a.view.file = h.owners[1];
    release(); await tick();
    if (graph) expect(t.view.state).toBeUndefined();
    else expect(a.lens("A.md")).toBeUndefined();
    expect(h.bytes[1]).toBe(h.prefix);
  });

  it(`V3e.1 from Graph=${graph} recognizes a peer-satisfied open`, async () => {
    const { h, a, t, check } = await pair(graph);
    const count = h.writes.length;
    if (graph) { await t.click(0); await a.change("A.md", true); }
    else { await a.change("A.md", true); await t.click(0); }
    h.notify(); await tick(); check(true);
    expect(notice).not.toHaveBeenCalled();
    expect(h.writes.length - count).toBe(1);
  });
}

it("V3e.1 preserves peer geometry on a stale Graph open", async () => {
  const { h, a, check, deliver } = await pair();
  const peer = await h.graph();
  await peer.change("A.md", true);
  await peer.change("A.md", true, true);
  const count = h.writes.length;
  await a.change("A.md", true);
  await deliver();
  check(true);
  expect([h.bytes[0].includes('"lensWidth": 600'), h.writes.length - count]).toEqual([true, 0]);
});

function drag(g: Awaited<ReturnType<typeof inputHost>>, index = 1, object = false) {
  const link = object ? g.lines()[index].children.find((el: any) => el.dataset.occurrence) : g.lines()[index].children[0].children[0].children[0];
  const payload = new Map<string, string>();
  const dataTransfer = { setData: payload.set.bind(payload), clearData: () => payload.clear(),
    getData: (key: string) => payload.get(key) ?? "", get types() { return [...payload.keys()]; } };
  const event = { stopPropagation: vi.fn(), preventDefault: vi.fn(), dataTransfer, clientX: 10, clientY: 10 };
  link.ondragstart(event);
  g.scroll.ondragenter(event);
  expect(object ? g.lines()[index].children.find((el: any) => el.dataset.occurrence) : g.lines()[index].children[0].children[0].children[0]).toBe(link);
  return { payload, event, onto(el: any) {
    const over = { ...event, target: el.children[0], clientX: 55 };
    el.ondragover(over);
    expect(el.classes.has("ngt-drop-target")).toBe(true);
    el.ondrop(over);
    g.scroll.ondrop(over);
    expect(el.classes.has("ngt-drop-target")).toBe(false);
  } };
}

it("V3f toggles once on nested icons, preserves source, sibling and navigation, and cancels", async () => {
  const g = await inputHost();
  await g.click(0);
  await g.click(2);
  const writes = g.writes.length;
  const before = g.paths();
  const i = before.indexOf("B.md");
  for (const add of [true, false]) {
    const d = drag(g, i);
    d.onto(g.button(1, 3));
    await g.settle();
    expect(JSON.stringify(g.note("C.md").frontmatter.blocks ?? [])).toContain(add ? "[[B]]" : "[]");
    expect(g.process).toHaveBeenCalledTimes(add ? 1 : 2);
    expect(g.paths()).toEqual(before);
  }
  drag(g, i);
  expect(g.button(1, 3)).toBeDefined();
  g.scroll.ondragend();
  expect(g.button(1, 3)).toBeDefined();
  g.key();
  drag(g, i);
  g.scroll.ondrop();
  expect(g.button(1, 3)).toBeDefined();
  expect(g.writes).toHaveLength(writes);
  expect(g.process).toHaveBeenCalledTimes(2);
});

it("V3f Graph and Gantt incoming drops match and Graph retains multi-selection", async () => {
  const g = await inputHost();
  const { engine } = await g.graph();
  Object.assign(engine, { duplicateNodeSourceById: new Map(), parentLinkTypeCache: new Map(),
    graphStore: { isNodeSelected: () => false, getSelectedNodeIds: () => ["B.md", "C.md"] },
    registerRecentGraphLinkMutationTargets: vi.fn(), refreshLensViewportAfterMutation: vi.fn() });
  engine.menuOptions.onGraphLinkBadgeDrop = (request: any) => new ObsidianGraphLinkMutationHandler(g.app).applyBadgeDrop(request);
  const graphDrop = () => engine.applyNodeDropToBadge(engine.nodeMap.get("B.md"),
    { nodeId: "A.md", linkType: "Outside/In.md" }, true);
  await graphDrop();
  const added = JSON.stringify(g.note("B.md").frontmatter);
  expect(added).toContain("[[A]]");
  await graphDrop();
  const removed = JSON.stringify(g.note("B.md").frontmatter);
  expect(removed).not.toContain("[[A]]");
  for (const expected of [added, removed]) {
    drag(g).onto(g.button(0));
    await g.settle();
    expect(JSON.stringify(g.note("B.md").frontmatter)).toBe(expected);
  }
  engine.graphStore.isNodeSelected = () => true;
  await graphDrop();
  expect(g.process).toHaveBeenCalledTimes(6);
  expect(g.note("C.md").frontmatter.parent).toEqual(["[[B]]"]);
});

it("V3f rejects self, ambiguous names, mixed payloads and changed queued targets", async () => {
  const g = await inputHost();
  drag(g, 0).onto(g.button(0));
  const d = drag(g);
  d.payload.set("text/plain", "[[C]]");
  d.onto(g.button(0));
  const multi = drag(g);
  multi.payload.set("application/x-o3-graph-node-paths", JSON.stringify(["B.md", "C.md"]));
  multi.onto(g.button(0));
  expect(g.button(0, 2).ondrop).toBeUndefined();
  const copy = Object.assign(new TFile(), g.note("B.md"), { path: "My Folder/B.md" });
  g.files.push(copy);
  const resolve = (text: string) => droppedNote(g.app, { getData: (type: string) => type === "text/plain" ? text : "" } as DataTransfer);
  expect(resolve("[[B]]")).toBeUndefined();
  expect(resolve("[B](My%20Folder/B.md)")).toBe(copy);
  for (const text of ["https://example.com/B.md", "B", "[[B]] [[C]]", "obsidian://open?vault=elsewhere&file=B"])
    expect(resolve(text)).toBeUndefined();
  for (const path of ["One.md", "Outside/In.md", "B.md"]) {
    const original = g.note(path), index = g.files.indexOf(original);
    let release!: () => void;
    void queueGraphDocumentMutation(g.app, "B.md", () => new Promise<void>(done => { release = done; }));
    drag(g).onto(g.button(0));
    await vi.advanceTimersByTimeAsync(0);
    g.files[index] = Object.assign(new TFile(), original);
    release();
    await g.settle();
    g.files[index] = original;
  }
  expect(g.process).not.toHaveBeenCalled();
  expect(g.writes).toEqual([]);
});

it("V3f Gantt ignores unsupported chains, Shift toggles and Alt wins without removing", async () => {
  const g = await inputHost();
  g.button(0).onclick({ ...plain(), ctrlKey: true });
  await g.settle();
  expect(g.writes).toEqual([]);
  g.button(0).onkeydown({ ...plain(), key: "Enter", metaKey: true, shiftKey: true, preventDefault() {} });
  await g.settle();
  expect(g.paths()[1]).toBe("C.md");
  g.button(0).onclick({ ...plain(), ctrlKey: true, altKey: true });
  await g.submit(["C.md"]);
  expect(g.note("C.md").frontmatter.parent).toContain("[[A]]");
  expect(g.dialog).toHaveBeenCalledOnce();
});

it("V3f refreshes an open Lens via metadata without changing sibling expansion", async () => {
  const g = await inputHost();
  await g.click(0);
  await g.click(g.paths().indexOf("B.md"));
  const writes = g.writes.length;
  for (const added of [true, false]) {
    const source = g.paths().lastIndexOf("B.md");
    drag(g, source).onto(g.button(0));
    await g.settle();
    g.changed(g.note("B.md"));
    await g.settle();
    expect(g.paths().filter((p: string) => p === "B.md")).toHaveLength(added ? 2 : 1);
    expect(g.button(0).attr["aria-expanded"]).toBe("true");
    expect(g.button(g.paths().lastIndexOf("B.md")).attr["aria-expanded"]).toBe("true");
  }
  expect(g.writes).toHaveLength(writes);
});

it("V3f requires a fresh hover after reveal, layout change or cancellation", async () => {
  const g = await inputHost();
  const d = drag(g);
  const el = g.button(0, 3);
  el.ondragover(d.event);
  el.ondrop(d.event);
  const next = drag(g);
  const target = g.button(0);
  const over = { ...next.event, clientX: 65 };
  target.ondragover(over);
  g.scroll.scrollLeft += 50;
  g.scroll.onscroll();
  target.ondragover(over);
  target.ondrop(over);
  drag(g);
  g.scroll.ondragleave({ relatedTarget: null });
  expect(g.button(0, 3)).toBeDefined();
  await g.settle();
  expect(g.process).not.toHaveBeenCalled();
  expect(g.writes).toEqual([]);
});

it("V4b.1 refreshes a role on an open timeline and shows then removes a V3f drop", async () => {
  vi.setSystemTime(new Date("2026-03-01T12:00"));
  const g = await inputHost();
  const def = g.note("Blocks.md");
  Object.assign(def.frontmatter, { ganttRole: "blockedAnd", PointerDirection: "incoming", linkLineColor: "#abc", linkLineThickness: 3 });
  g.changed(def);
  await g.settle();
  const paths = () => g.scroll.children[0].children.find((el: any) => el.cls === "ngt-connections")?.children ?? [];
  for (const add of [true, false]) {
    drag(g, 1).onto(g.button(0, 3));
    await g.settle();
    g.changed(g.note("A.md"));
    await g.settle();
    expect(paths()).toHaveLength(add ? 3 : 0);
    const x = (i: number) => parseFloat(g.lines()[i].children[2].style.left);
    expect(x(0) - x(1)).toBeCloseTo(add ? 48 : 0);
    if (add) {
      const timeline = g.view.timeline;
      timeline.position.zoom = "Weekly";
      timeline.render();
      g.scroll.scrollLeft += 50;
      g.scroll.onscroll();
      expect(x(0) - x(1)).toBeCloseTo(48);
      expect(parseFloat(paths()[0].attr.d.slice(1))).toBeCloseTo(x(1) + 6 * Math.SQRT2 - timeline.labelWidth);
      expect(paths()[2].attr.d).toBe(paths()[0].attr.d);
      expect(g.view.timeline.rows[0].connections[0]).toMatchObject({
        owner: "A.md", linked: "B.md", definitionId: "Blocks.md", pointer: "incoming", property: "blocks"
      });
      expect(paths()[0].attr).toMatchObject({ stroke: "#abc", "stroke-width": 3 });
      expect(paths()[1].attr.d).toContain("l-8 -5");
      for (const role of ["future", "", "blockedAnd"]) {
        def.frontmatter.ganttRole = role;
        g.changed(def);
        await g.settle();
        expect(paths()).toHaveLength(role === "blockedAnd" ? 3 : 2);
        expect(x(0) - x(1)).toBeCloseTo(role === "blockedAnd" ? 48 : 0);
      }
    }
    for (const path of ["A.md", "B.md"]) {
      expect(g.note(path).frontmatter.dateStart).toBeUndefined();
      expect(g.note(path).frontmatter.dateEnd).toBeUndefined();
    }
  }
  expect(g.process).toHaveBeenCalledTimes(2);
});

it.each(["bar bar", "bar node", "node bar", "node node", "marker node", "bar marker"])(
  "V4a draws %s across zoom and reopen", async pair => {
    vi.setSystemTime(new Date("2026-03-01T12:00"));
    const h = host();
    const [a,b] = pair.split(" ").map(kind => kind === "bar" ? { dateStart: "2026-03-01", dateEnd: "2026-03-02" }
      : kind === "marker" ? { dateEnd: "2026-03-01T09:00" } : {});
    Object.assign(h.files[3].frontmatter, { ganttRole: "blockedAnd", LinkDiscoveryDirection: "both" });
    Object.assign(h.files[5].frontmatter, a, { parent: ["[[B]]", "[[B]]", "[[D]]"] });
    Object.assign(h.files[6].frontmatter, b, { parent: "[[A]]" });
    const g = await h.gantt();
    const check = (v: any) => {
      const rows = v.view.timeline.rows;
      expect(rows[0].connections).toHaveLength(1);
      expect(rows[1].connections).toHaveLength(1);
      expect(rows[0].connections[0].linked).toBe("B.md");
      const layer = v.scroll.children[0].children.find((el: any) => el.cls === "ngt-connections");
      expect(layer.children).toHaveLength(8);
      for (const i of [0, 1]) {
        const points = coordinates(layer.children[i * 2]);
        const source = v.lines()[1 - i].children[2].getBoundingClientRect();
        const target = v.lines()[i].children[2].getBoundingClientRect();
        expect(points[0]).toBeCloseTo(source.right - v.view.timeline.labelWidth);
        expect(points[1]).toBe(source.top + source.height / 2);
        expect(points.at(-2)).toBeCloseTo(target.left - v.view.timeline.labelWidth);
        expect(points.at(-1)).toBe(target.top + target.height / 2);
      }
      return layer.children[0].attr.d;
    };
    const before = check(g);
    g.view.timeline.position.zoom = "Weekly";
    g.view.timeline.render();
    expect(check(g)).not.toBe(before);
    expect(check(await h.gantt())).toBe(before);
    expect(h.writes).toEqual([]);
  });

it("V4a uses the nearest complete ancestor per copy and updates object kinds without writes", async () => {
  const h = host();
  for (const [i,day] of [[5,"01"],[6,"03"]] as const) {
    Object.assign(h.files[i].frontmatter, { dateStart: "2026-03-" + day, dateEnd: "2026-03-" + day });
  }
  const c = h.files[7];
  delete c.frontmatter.dateStart;
  Object.assign(h.files[2].frontmatter, { ganttRole: "blockedAnd" });
  Object.assign(h.files[3].frontmatter, { ganttRole: "blockedAnd" });
  const g = await h.gantt();
  await g.click(0);
  await g.click(2);
  const rows = g.view.timeline.rows;
  for (const i of [1,3]) {
    expect(rows[i].ancestorMidpoint).toBe((rows[i-1].start + rows[i-1].end) / 2);
    expect(rows[i].connections.filter((e: any) => e.linked === "A.md" && e.property === "parent")).toHaveLength(2);
    expect(g.lines()[i].children[2].cls).toBe("ngt-undated-node");
  }
  expect(rows[1].ancestorMidpoint).not.toBe(rows[3].ancestorMidpoint);
  const count = h.writes.length;
  for (const [dateStart,cls] of [["bad",undefined],["2026-03-01","ngt-marker"],["2026-03-01","ngt-bar"]]) {
    c.frontmatter.dateStart = dateStart;
    if (cls === "ngt-bar") c.frontmatter.dateEnd = "2026-03-04";
    h.changed(c);
    await h.settle();
    expect(g.lines()[1].children[2]?.cls).toBe(cls);
  }
  expect(h.writes).toHaveLength(count);
});

it("V4a ranks one source per dependent by shared branch, top level and stable order", () => {
  const definition: any = { definitionId: "role", properties: ["p"], ganttRole: "blockedAnd",
    isValid: true, isSupportedLinkType: true, linkDiscoveryDirection: "both", pointerDirection: "none" };
  const make = (path: string, occurrence: string, ...parents: string[]): any =>
    ({ path, occurrence, branch: parents.map(path => ({ path, definition })) });
  const a = make("A", "dep", "root", "sub"), b = make("A", "other", "x");
  const sources = [make("B","first","root"), make("B","second","root","sub"),
    make("B","third","root","sub"), make("B","top")];
  const discover = (r: any, _: any, p: string, direction: string) =>
    direction === "incoming" && r.path === "B" ? ["A"] : r.path === "A" && direction === "outgoing" ? ["B","B"] : [];
  projectConnections([a,b,...sources], [definition], discover);
  expect(a.connections.map((e: any) => e.source)).toEqual(["second"]);
  expect(b.connections.map((e: any) => e.source)).toEqual(["top"]);
  const c = make("A","last","x");
  projectConnections([c,...sources.slice(0,3)], [definition], discover);
  expect(c.connections[0].source).toBe("first");
});

it("V4a keeps visual positions separate from dates and invalid ranges", () => {
  const range = (fm: any) => objectRange({ path: "A", ...rowDates(fm) }, 123);
  expect(range({})).toEqual({ kind: "node", start: 123, end: 123 });
  expect(range({ dateStart: "bad" })).toBeUndefined();
  expect(range({ dateStart: "2026-03-02", dateEnd: "2026-03-01" })).toBeUndefined();
  expect(range({ dateStart: "2026-03-01T10:00", dateEnd: "2026-03-01T10:00" })?.kind).toBe("bar");
  expect(range({ dateStart: "bad", dateEnd: "2026-03-01" })).toBeUndefined();
  const day = range({ dateStart: "2026-03-01", dateEnd: "2026-03-01" })!;
  expect(day.end - day.start).toBe(86400);
});

it.each([[1, "ngt-undated-node"], [2, "ngt-marker"], [3, "ngt-bar"]] as const)(
  "V4a.1 toggles from %s %s and back via file link under native drag overrides", async (index, cls) => {
    vi.setSystemTime(new Date("2026-03-01T12:00"));
    const g = await inputHost();
    const source = g.note(g.paths()[index]);
    const original = JSON.stringify(source.frontmatter);
    const def = g.note("Blocks.md");
    def.frontmatter.ganttRole = "blockedAnd";
    g.changed(def);
    await g.settle();
    const object = g.lines()[index].children[2];
    expect(object.cls).toBe(cls);
    expect(object.draggable).toBe(index !== 3);
    g.app.dragManager = {
      dragFile: (_: unknown, file: TFile) => ({ file }),
      onDragStart(event: DragEvent, data: any) {
        this.draggable = data;
        event.dataTransfer!.effectAllowed = "move";
        event.dataTransfer!.setData("text/plain", "host label");
        event.dataTransfer!.setData("text/uri-list", "app://host");
      }
    };
    for (const add of [true,false]) {
      const retired = element(); // Detached rail child. Live buttons survive rail updates.
      const d = drag(g, index, add && index !== 3);
      expect(d.payload.get("text/plain")).toBe("[[" + source.basename + "]]");
      expect(d.event.dataTransfer).toMatchObject({ effectAllowed: "copyMove" });
      g.scroll.ondragleave({ target: retired, relatedTarget: null });
      d.onto(g.button(0, 3));
      await g.settle();
      g.changed(g.note("A.md"));
      await g.settle();
      expect(notice).toHaveBeenLastCalledWith(expect.stringContaining(add ? "Added" : "Removed"));
      expect(g.view.timeline.rows[0].connections ?? []).toHaveLength(add ? 1 : 0);
      expect(g.process).toHaveBeenCalledTimes(add ? 1 : 2);
      expect(JSON.stringify(source.frontmatter)).toBe(original);
    }
    const preventDefault = vi.fn();
    object.ondragstart({ stopPropagation() {}, preventDefault });
    expect(preventDefault).toHaveBeenCalled();
  });

function pointerSequence(el: any, target: any, start = (e: any) => el.onpointerdown(e), altKey = false) {
  const events = new EventTarget();
  el.isConnected = true;
  Object.assign(el.ownerDocument, { defaultView: { ...el.ownerDocument.defaultView, addEventListener: events.addEventListener.bind(events) }, addEventListener: events.addEventListener.bind(events),
    elementFromPoint: () => target, body: { createDiv: () => ({ style: {}, remove() {} }) } });
  target.getAttribute = () => target.dataset?.occurrence;
  const event = (type: string, clientX = 0) => Object.assign(new Event(type), {
    clientX, clientY: 0, pointerId: 1, button: 0, altKey, ...(type === "keydown" ? { key: "Escape" } : {})
  });
  start(event("pointerdown"));
  return (type: string, x = 30) => events.dispatchEvent(event(type, x));
}

it.each([1, 2, 3])("V4b temporary badge to object %i, inverse and repeated removal", async index => {
  vi.setSystemTime(new Date("2026-03-01T12:00"));
  const g = await inputHost();
  g.key();
  const path = g.paths()[index], before = JSON.stringify(g.note(path).frontmatter);
  const move = () => {
    const badge = g.button(0, 3), target = g.lines()[index].children[2];
    const send = pointerSequence(badge, target);
    send("pointermove");
    expect(target.classes.has("ng-badge-target")).toBe(true);
    send("pointerup");
    send("pointerup");
    badge.onclick({ ...plain(), detail: 1, altKey: true });
    expect(target.classes.has("ng-badge-target")).toBe(false);
  };
  for (let i = 0; i < 4; i++) {
    if (i === 1) {
      g.scroll.ownerDocument.elementFromPoint = () => g.button(0, 3);
      drag(g, index, index !== 3).onto(g.button(0, 3));
    } else move();
    await g.settle();
    expect(g.process).toHaveBeenCalledTimes(i + 1);
    expect(!!g.note("A.md").frontmatter.blocks).toBe(i % 2 === 0);
    expect(JSON.stringify(g.note(path).frontmatter)).toBe(before);
  }
  expect(g.dialog).not.toHaveBeenCalled();
  expect(g.writes).toEqual([]);
});

it("V4b cancels, declines queued replacement and preserves short Alt click", async () => {
  const g = await inputHost();
  for (const type of ["keydown", "pointercancel", "queued"]) {
    const send = pointerSequence(g.button(0), g.lines()[1].children[2]);
    send("pointermove");
    if (type !== "queued") send(type);
    send("pointerup");
    if (type === "queued") {
      const file = g.note("B.md");
      g.files[g.files.indexOf(file)] = Object.assign(new TFile(), file);
    }
    await g.settle();
  }
  expect(g.process).not.toHaveBeenCalled();
  expect(g.writes).toEqual([]);
  const badge = g.button(0);
  pointerSequence(badge, badge, undefined, true)("pointerup", 1);
  badge.onclick({ ...plain(), detail: 1, altKey: true });
  expect(g.dialog).toHaveBeenCalledOnce();
});

it("V4b Graph incoming badge uses only the hit node and inverse drop removes", async () => {
  const g = await inputHost();
  const { engine } = await g.graph();
  const other = engine.nodeMap.get("B.md"), node = engine.nodeMap.get("A.md");
  const overlay = { createDiv: () => ({ style: { setProperty() {}, removeProperty() {} }, remove() {} }) };
  Object.assign(engine, { duplicateNodeSourceById: new Map(), parentLinkTypeCache: new Map(),
    graphStore: { isNodeSelected: () => true, getSelectedNodeIds: () => ["B.md", "C.md"] },
    registerRecentGraphLinkMutationTargets: vi.fn(), refreshLensViewportAfterMutation: vi.fn(),
    badgeOverlay: overlay, findActualNodeAtScreenPosition: () => other, getRenderedNodeCenter: () => ({ x: 1, y: 1 }),
    getRenderedNodeRadius: () => 10, camera: { x: 0, y: 0, zoom: 1 }, requestRender: vi.fn() });
  engine.menuOptions.onGraphLinkBadgeDrop = (request: any) => new ObsidianGraphLinkMutationHandler(g.app).applyBadgeDrop(request);
  const def = engine.getBadgeLinkTypesForNode(node).find((d: any) => d.definitionId === "Outside/In.md");
  const el = element(), click = vi.fn();
  engine.retainedBadges = new Map([[engine.badgeKey(node.id, engine.linkTypeBadgeId(def)), { badgeEl: el }]]);
  const send = pointerSequence(el, overlay, e => engine.startBadgeGesture(node, def, e, el, click));
  send("pointermove");
  send("pointerup");
  await g.settle();
  expect(g.process).toHaveBeenCalledOnce();
  expect(JSON.stringify(g.note("B.md").frontmatter.parent)).toContain("[[A]]");
  expect(click).not.toHaveBeenCalled();
  engine.graphStore.isNodeSelected = () => false;
  await engine.applyNodeDropToBadge(other, { nodeId: "A.md", linkType: def.definitionId }, false);
  expect(g.note("B.md").frontmatter.parent).toBeUndefined();
  expect(g.process).toHaveBeenCalledTimes(2);
});

it.each(["remove", "gone", "changed", "duplicate"])("V4b arrow removal %s", async mode => {
  const g = await inputHost();
  const def = g.note("Blocks.md"), fm = g.note("A.md").frontmatter;
  Object.assign(def.frontmatter, { ganttRole: "blockedAnd", PointerDirection: "incoming" });
  Object.assign(fm, { blocks: ["[[B]]", "[[C|keep]]"], parallel: "[[B]]" });
  g.changed(def);
  await g.settle();
  const layer = g.scroll.children[0].children.find((el: any) => el.cls === "ngt-connections");
  menuAction.mockClear();
  layer.children.find((el: any) => el.cls === "ngt-edge-hit").onclick({ ...plain(), preventDefault() {} });
  expect(menuAction).toHaveBeenCalledExactlyOnceWith("Remove link", expect.any(Function));
  menuAction.mock.calls[0][1]();
  fm.extra = "keep";
  if (mode === "gone") fm.blocks.shift();
  if (mode === "changed") fm.blocks[0] = "[[B|changed]]";
  if (mode === "duplicate") fm.blocks.push("[[B]]");
  const expected = mode === "remove" ? ["[[C|keep]]"] : [...fm.blocks];
  await g.settle();
  expect(fm).toEqual({ blocks: expected, parallel: "[[B]]", extra: "keep" });
  expect(g.writes).toEqual([]);
});

it("V4b targets one nested occurrence and cancels retired gestures on redraw", async () => {
  const g = await inputHost();
  await g.click(0);
  g.key();
  const paths = g.paths(), writes = g.writes.length;
  expect(paths[1]).toBe("C.md");
  for (const retire of [true, false]) {
    const send = pointerSequence(g.button(0, 3), g.lines()[1].children[2]);
    send("pointermove");
    if (retire) g.view.timeline.render();
    send("pointerup");
    await g.settle();
    expect(g.process).toHaveBeenCalledTimes(retire ? 0 : 1);
  }
  expect(JSON.stringify(g.note("A.md").frontmatter.blocks)).toContain("[[C]]");
  expect(g.paths()).toEqual(paths);
  expect(g.writes).toHaveLength(writes);
});

it("V4b.1 places occurrence chains, forks and cycles around shared ancestry or Now", () => {
  const node = (occurrence: string, parentOccurrence?: string) =>
    ({ ...rowDates({}), path: "copy", occurrence, parentOccurrence });
  const rows = [node("C","P"), node("A","Q"), node("B","P"), node("D","P"),
    { ...node("P"), start: 100, end: 300 }, { ...node("Q","P"), start: 300, end: 500 },
    { ...node("E"), ancestorMidpoint: 77 }];
  const place = (links: string[]) => placedRanges(rows, links.map(([source,dependent]) =>
    ({source, dependent, pointer: "incoming"})), 0, 2).map(r => r?.start);
  expect(place(["AB","BC","AD","DC","AB","XE"])).toEqual([224,176,200,200,100,300,77]);
  expect(place(["AB","BA","BC","CE"])).toEqual([0,-24,-24,0,100,300,24]);
  expect(place(["AB","BC","AC","DC"])[0]).toBe(224);
});

it("V4b.1 fits between fixed objects and preserves forward order on conflict", () => {
  const place = (left: number, right: number, links: string[]) => {
    const rows = ["L","A","B","R"].map(path => ({ path, ...rowDates({}) }));
    Object.assign(rows[0], { start: 0, end: left });
    Object.assign(rows[3], { end: right });
    const before = JSON.stringify(rows);
    const ranges = placedRanges(rows, links.map(([source,dependent]) => ({source,dependent})), 0, 1);
    expect(JSON.stringify(rows)).toBe(before);
    expect(ranges[0]?.end).toBe(left);
    expect(ranges[3]?.start).toBe(right);
    return ranges.slice(1,3).map(r => r!.start);
  };
  expect(place(10,210,["LA","AB"])).toEqual([58,106]);
  expect(place(10,210,["AB","BR"])).toEqual([114,162]);
  expect(place(10,210,["LA","AB","BR"])).toEqual([86,134]);
  expect(place(10,40,["LA","AB","BR"]).map(Math.round)).toEqual([20,30]);
  expect(place(50,40,["LA","AB","BR"]).map(Math.round)).toEqual([98,146]);
  expect(place(10,210,["RA","AB"])).toEqual([258,306]);
  expect(place(10,210,["AB","BL"])).toEqual([-96,-48]);
});

it("V4b.1 keeps a long chain inside the scroll extent without saving navigation", async () => {
  const h = host(), g = await h.gantt();
  const t = g.view.timeline;
  const rows = Array.from({length: 101}, (_, i) => ({path: String(i), ...rowDates({}),
    connections: i ? [{source: String(i-1), dependent: String(i), pointer: "none", definition: { ganttRole: "blockedAnd" }}] : []}));
  const position = {...t.position};
  t.update(rows);
  const x = (i: number) => parseFloat(t.anchors.get(String(i)).element.style.left);
  expect(x(100) - x(0)).toBeCloseTo(4800);
  expect(x(0)).toBeGreaterThan(t.labelWidth);
  expect(x(100)).toBeLessThan(parseFloat(g.scroll.children[0].style.width));
  expect(t.position).toEqual(position);
  expect(h.writes).toEqual([]);
});

function addSchedules(h: ReturnType<typeof host>) {
  for (const [basename, startProperty, endProperty] of [["Planned", "dateStart", "dateEnd"], ["Recorded", "scheduled", "completed"]]) {
    h.files.push(Object.assign(new TFile(), { path: basename + ".md", basename, extension: "md",
      frontmatter: { o3Schedule: true, startProperty, endProperty } }));
  }
  h.owners[0].frontmatter.ganttSchedules = ["[[Planned]]", "[[Recorded]]", "[[Planned]]"];
}

it("V4c resolves old settings, defaults, overrides, conflicts and valid siblings", () => {
  const h = host();
  addSchedules(h);
  const owner = h.owners[0], fm = owner.frontmatter;
  delete fm.ganttSchedules;
  const settings = { graphPropertyKeys: { ...DEFAULT_GRAPH_PROPERTY_KEYS, ganttSchedules: "pairs" },
    noteTypeIdentifiers: DEFAULT_NOTE_TYPE_IDENTIFIERS };
  const read = (defaultGanttSchedules?: string[]) => schedules(h.app, owner, { ...settings, defaultGanttSchedules });
  expect(read().lanes[0].start).toBe("dateStart");
  expect(read([]).lanes[0].start).toBeUndefined();
  expect(read(["Recorded.md", "Planned"]).lanes.map(l => l.name)).toEqual(["Recorded", "Planned"]);
  fm.pairs = ["[[Recorded]]", "[[Bad]]", "[[Planned]]", "[[Recorded]]"];
  expect(read([]).lanes.map(l => l.name)).toEqual(["Recorded", "Planned"]);
  expect(read().warnings.size).toBe(1);
  fm.Pairs = [];
  expect(read().lanes[0].start).toBeUndefined();
  delete fm.Pairs;
  fm.pairs = "[[Recorded]]";
  const task = Object.assign(Object.create({ completed: "2026-01-03" }), { scheduled: "2026-01-01", Scheduled: "2026-01-02" });
  expect(rowDates(task, read().lanes[0])).toMatchObject({ warning: true, end: undefined, start: undefined });
  h.app.vault.getAbstractFileByPath("Recorded.md").frontmatter.o3Schedule = ["other", true];
  expect(read().lanes[0].name).toBe("Recorded");
  h.app.vault.getAbstractFileByPath("Recorded.md").frontmatter.endProperty = "Scheduled";
  expect(read(["Planned"]).lanes[0].start).toBeUndefined();
  expect(read().warnings.size).toBe(1);
});

it.each([0, 1])("R2e removes incoming link once from arrow %i with independent warnings and plans", async index => {
  const g = await inputHost();
  addSchedules(g);
  const t = (hour: string) => "2027-01-11T" + hour + ":00";
  Object.assign(g.note("Blocks.md").frontmatter, { ganttRole: "blockedAnd", LinkDiscoveryDirection: "incoming" });
  Object.assign(g.note("A.md").frontmatter, { dateEnd: t("10"), completed: t("08") });
  const b = g.note("B.md").frontmatter;
  Object.assign(b, { blocks: "[[A]]", dateStart: t("09"), dateEnd: t("11"), scheduled: t("12"), completed: t("15") });
  await g.view.refresh();
  const row = g.view.rows[1];
  expect(row.lanes.map((l: any) => l.preview.warning)).toEqual([true, false]);
  expect(row.connections.map((e: any) => e.schedule)).toEqual(["Planned.md", "Recorded.md"]);
  expect(row.badges.filter((b: any) => b.definition.definitionId === "Blocks.md")).toHaveLength(1);
  const change = (key: string) => ({
    grip: [...g.view.timeline.handles.grips.values()].find((v: any) =>
      v.path === "A.md" && v.side === "end" && v.binding.end.key === key), value: t("14")
  });
  const plan = (...keys: string[]) => editPlan(g.view.previewProject, keys.map(change), { mode: "bars", exact: false })
    .fields.filter(f => f.path === "B.md").map(f => [f.key, f.value]).sort();
  const planned = [["dateEnd", t("16")], ["dateStart", t("14")]];
  const recorded = [["completed", t("17")], ["scheduled", t("14")]];
  expect(plan("dateEnd")).toEqual(planned);
  expect(plan("completed")).toEqual(recorded);
  expect(plan("dateEnd", "completed")).toEqual([...planned, ...recorded].sort());
  expect(g.process).not.toHaveBeenCalled();
  row.connections[index].remove();
  await g.settle();
  expect(g.process).toHaveBeenCalledOnce();
  expect(b.blocks).toBeUndefined();
  expect(b).toMatchObject({ dateStart: t("09"), dateEnd: t("11"), scheduled: t("12"), completed: t("15") });
  expect(g.writes).toEqual([]);
});

it("R2e isolates both drag directions, stale roles, inactive definitions and exact removal", async () => {
  vi.setSystemTime(new Date("2026-03-01T12:00"));
  const g = await inputHost();
  addSchedules(g);
  const def = g.note("Blocks.md").frontmatter;
  Object.assign(def, { ganttRole: "blockedAnd", ganttSchedule: "[[Recorded]]" });
  const project = g.owners[0].frontmatter;
  def.useForScheduling = false;
  const fm = g.note("A.md").frontmatter;

  await g.view.refresh();
  const x = (index: number) => parseFloat(g.lines()[index].children.find((el: any) => el.dataset.occurrence).style.left);
  expect(x(0) - x(2)).toBeCloseTo(0);
  expect(x(1) - x(3)).toBeCloseTo(0);
  g.key();
  const connect = (index: number) => {
    const send = pointerSequence(g.button(0, 3), g.lines()[index].children.find((el: any) => el.dataset.occurrence));
    send("pointermove");
    send("pointerup");
  };
  connect(3);
  await g.settle();
  expect(g.process).not.toHaveBeenCalled();
  connect(2);
  delete def.ganttRole;
  await g.settle();
  expect(fm.blocks).toBeUndefined();
  def.ganttRole = "blockedAnd";
  await g.view.refresh();
  g.scroll.ownerDocument.elementFromPoint = () => g.button(0, 3);
  drag(g, 3, true).onto(g.button(0, 3));
  await g.settle();
  expect(fm.blocks).toBeUndefined();
  drag(g, 2, true).onto(g.button(0, 3));
  await g.settle();
  expect(JSON.stringify(fm.blocks)).toContain("[[B]]");
  await g.view.refresh();
  expect(x(0) - x(2)).toBeCloseTo(48);
  expect(x(1) - x(3)).toBeCloseTo(48);
  const verifyLanes = () => {
    const layer = g.scroll.children[0].children.find((el: any) => el.cls === "ngt-connections");
    for (const [i, edge] of g.view.rows[0].connections.entries()) {
      const lane = edge.schedule === "Recorded.md" ? 1 : 0;
      const points = coordinates(layer.children[i * 3]);
      const center = (index: number) => {
        const box = g.lines()[index].children.find((el: any) => el.dataset.occurrence).getBoundingClientRect();
        return box.top + box.height / 2;
      };
      expect(points[1]).toBe(center(2 + lane));
      expect(points.at(-1)).toBe(center(lane));
    }
  };
  verifyLanes();
  g.view.timeline.position.zoom = "Weekly";
  g.view.timeline.render();
  verifyLanes();
  const edges = () => g.view.rows[0].connections;
  expect(edges().map((e: any) => e.schedule).sort()).toEqual(["Planned.md", "Recorded.md"]);
  project.ganttSchedules = ["[[Planned]]"];
  await g.view.refresh();
  expect(edges().map((e: any) => e.property)).toEqual(["blocks"]);
  expect(g.view.rows[0].badges.filter((b: any) => b.definition.definitionId === "Blocks.md")).toHaveLength(1);
  project.ganttSchedules.push("[[Recorded]]");
  await g.view.refresh();
  project.ganttSchedules.reverse();
  await g.view.refresh();
  expect(edges().map((e: any) => e.schedule)).toEqual(["Recorded.md", "Planned.md"]);
  const previous = g.process.mock.calls.length;
  edges()[1].remove();
  await g.settle();
  expect(fm.blocks).toBeUndefined();
  expect(g.process).toHaveBeenCalledTimes(previous + 1);
  fm.blocks = "[[B]]";
  project.lenses = project.lenses.filter((item: string) => item !== "[[Blocks]]");
  await g.view.refresh();
  expect(edges() ?? []).toHaveLength(0);
  project.lenses.push("[[Blocks]]");
  delete def.ganttSchedule;
  project.ganttSchedules = [];
  await g.view.refresh();
  expect(g.view.rows[0].badges.find((b: any) => b.definition.definitionId === "Blocks.md").schedule).toBe("none");
  def.ganttSchedule = "[[Missing]]";
  await g.view.refresh();
  expect(g.view.rows.warnings.join()).not.toContain("Missing");
  expect(g.writes).toEqual([]);
});

it("V4c renders ordered lanes once per occurrence and isolates endpoints and ancestor dates", async () => {
  const h = host();
  addSchedules(h);
  const note = (path: string) => h.app.vault.getAbstractFileByPath(path).frontmatter;
  Object.assign(note("A.md"), { dateStart: "2026-03-01", dateEnd: "2026-03-02",
    scheduled: "2026-03-04", completed: "2026-03-05" });
  note("C.md").completed = "2026-03-04";
  note("D.md").include = true;
  const g = await h.gantt();
  expect(g.paths()).toEqual(["A.md", "B.md", "C.md", "D.md"]);
  expect(g.scroll.children[0].children.filter((child: any) => child.cls === "ngt-row")).toHaveLength(8);
  expect(g.lines()).toHaveLength(8);
  for (const line of g.lines()) {
    const buttons = line.children.filter((c: any) => c.cls === "ngt-grip");
    expect(buttons.map((b: any) => b.dataset.side)).toEqual(["start", "end"]);
    expect(buttons[0].style.left).not.toBe(buttons[1].style.left);
  }
  for (const [i, line] of g.lines().slice(0, 2).entries()) {
    const lane = g.view.rows[0].lanes[i];
    const label = line.children[0];
    expect(label.children).toHaveLength(1);
    expect(label.children[0].children.map((el: any) => el.text)).toEqual(["A"]);
    expect(label.title).toContain(lane.name);
    expect(label.title).toContain(lane.label);
    const bar = line.children.find((el: any) => el.cls === "ngt-bar");
    const [start, end] = line.children.filter((el: any) => el.cls === "ngt-grip");
    // Narrow bars spread their grips equally on both sides.
    expect((parseFloat(start.style.left) + parseFloat(end.style.left)) / 2)
      .toBeCloseTo(parseFloat(bar.style.left) + parseFloat(bar.style.width) / 2);
  }
  expect(g.view.timeline.links.size).toBe(8);
  await g.click(0);
  const [a, c] = g.view.rows;
  expect(c.path).toBe("C.md");
  expect(c.lanes.map((l: any) => [l.schedule, !!l.start, !!l.end])).toEqual([
    ["Planned.md", true, false], ["Recorded.md", false, true]]);
  expect(c.lanes.map((l: any) => l.ancestorMidpoint)).toEqual(a.lanes.map((l: any) => (l.start + l.end) / 2));
  note("One.md").ganttSchedules = [];
  await g.view.refresh();
  expect(g.lines()[0].dataset.hasGrip).toBe("true");
  expect(g.lines()[0].children.filter((c: any) => c.cls === "ngt-grip").map((b: any) => b.disabled)).toEqual([true, true]);
  expect(g.view.rows[0].lanes).toMatchObject([{ schedule: "none", start: undefined, end: undefined }]);
});

function coordinates(path: any): number[] {
  return path.attr.d.match(/-?[\d.]+/g).map(Number);
}

it.each([5, -120, 100])("V4c.1 routes parallel side connections across gap %i", gap => {
  const sheet = element();
  let y = 150;
  const anchor = (left: number, right: number, top: () => number) => ({
    element: { getBoundingClientRect: () => ({ left, right, top: top(), height: 18 }) }
  });
  const anchors = new Map<string, any>([["a", anchor(160, 200, () => 40)], ["b", anchor(200 + gap, 204 + gap, () => y)]]);
  const edges = (["incoming", "outgoing", "none"] as const).map(pointer => ({
    source: "a", dependent: "b", pointer, definitionId: pointer, property: pointer, owner: "B", linked: "A", remove: vi.fn()
  }));
  const redraw = connectionLayer(sheet, 50, anchors, edges);
  const paths = sheet.children[0].children;
  expect(paths).toHaveLength(8);
  for (y of [150, -60]) {
    redraw();
    const routes = [0, 3, 6].map(i => coordinates(paths[i]));
    expect(new Set(routes.map(p => p[2])).size).toBe(3);
    for (const [i, points] of routes.entries()) {
      expect(points.slice(0, 2)).toEqual([150, 49]);
      expect(points[2]).toBeGreaterThan(150);
      expect(points[3]).toBe(49);
      expect(points.slice(-2)).toEqual([150 + gap, y + 9]);
      expect(points.at(-4)).toBeLessThan(150 + gap);
      expect(points.at(-3)).toBe(y + 9);
      expect(coordinates(paths[[2, 5, 7][i]])).toEqual(points);
    }
    expect(coordinates(paths[1]).slice(0, 3)).toEqual([150 + gap, y + 9, -8]);
    expect(coordinates(paths[4]).slice(0, 3)).toEqual([150, 49, 8]);
  }
});

it("V4d keeps click, editor, drag, rectangle, cancellation and scoped Delete local", async () => {
  const h = host();
  const peer = await h.gantt(), g = await h.gantt();
  const handles = g.view.timeline.handles;
  const save = handles.host.save = vi.fn(async (_changes: unknown[]) => undefined);
  const buttons = [...handles.buttons.values()] as any[];
  const [a, b] = buttons;
  const event = (extra = {}) => ({ target: a, pointerId: 7, button: 0, clientX: 100, clientY: 100,
    preventDefault() {}, stopPropagation() {}, ...extra });
  const click = (el: any, extra = {}) => {
    el.onpointerdown(event(extra));
    el.listeners.get("pointerup")(event(extra));
  };
  click(a);
  click(b, { ctrlKey: true });
  expect(handles.selected.size).toBe(2);
  expect(peer.view.timeline.handles.selected.size).toBe(0);
  a.oncontextmenu(event());
  expect(handles.selected.size).toBe(2);
  a.onpointerdown(event());
  a.onpointermove(event({ clientX: 144 }));
  expect(save).not.toHaveBeenCalled();
  a.onlostpointercapture(event());
  expect(handles.selected.size).toBe(2);
  const edit = vi.spyOn(handles, "edit").mockImplementation(() => undefined);
  click(a, { altKey: true });
  expect(edit).toHaveBeenCalledOnce();
  click(a);
  const sc = g.scroll, key = sc.ownerDocument.defaultView.keys.get("keydown");
  buttons.forEach((button, i) => button.getBoundingClientRect = () => ({ left: 110 + 20 * i, width: 10, top: 110, height: 10 }));
  const free = { closest: (s: string) => s === ".ngt-sheet" ? sc.children[0] : null };
  for (const [from, to] of [[100, 140], [140, 100]]) {
    sc.listeners.get("pointerdown")(event({ target: free, altKey: true, clientX: from, clientY: from }));
    sc.onpointermove(event({ clientX: to, clientY: to }));
    expect(handles.selected.size).toBe(2);
    const overlay = sc.children[0].children.at(-1);
    g.view.handlers.keydown({ key: "b" });
    g.view.handlers.keyup({ key: "b" });
    expect(sc.children[0].children.at(-1)).toBe(overlay);
    expect(handles.selected.size).toBe(2);
    expect(overlay.cls).toBe("ngt-marquee");
    expect(overlay.children[0].attr).toMatchObject({ width: "40", height: "40", "stroke-dasharray": "6 4" });
    if (from === 100) {
      key(event({ key: "Escape", target: sc }));
      expect(handles.selected.size).toBe(1);
    } else sc.listeners.get("pointerup")(event({ clientX: to, clientY: to }));
  }
  key(event({ key: "Delete", target: { closest: () => null } }));
  expect(save).not.toHaveBeenCalled();
  a.onpointerdown(event({ altKey: true }));
  a.onpointermove(event({ clientX: 144 }));
  expect(save).not.toHaveBeenCalled();
  a.listeners.get("pointerup")(event({ clientX: 144 }));
  expect(edit).toHaveBeenCalledOnce();
  expect(save.mock.calls[0][0]).toHaveLength(2);
});

it("V4d.1 captures Delete for either mapped endpoint after refresh and ignores unrelated focus", async () => {
  const h = host();
  addSchedules(h);
  const fm = (path: string) => h.app.vault.getAbstractFileByPath(path).frontmatter;
  Object.assign(fm("Planned.md"), { startProperty: "date_start", endProperty: "date_end" });
  Object.assign(fm("A.md"), { date_start: "2026-03-01", date_end: "2026-03-02", scheduled: "2026-03-04", completed: "2026-03-05" });
  const g = await h.gantt(), doc = g.scroll.ownerDocument;
  const handles = g.view.timeline.handles;
  const save = handles.host.save = vi.fn(async (_changes: unknown[]) => undefined);
  const key = doc.defaultView.keys.get("keydown");
  const press = () => key({ target: doc.activeElement, key: "Delete", preventDefault() {}, stopPropagation() {} });
  for (const [i, field] of ["date_end", "date_start", "scheduled", "completed"].entries()) {
    const [id, grip] = [...handles.grips].find(([, v]) => v.binding[v.side].key === field);
    const button = handles.buttons.get(id);
    button.onpointerdown({ button: 0, pointerId: 1, clientX: 40, clientY: 40, preventDefault() {}, stopPropagation() {} });
    button.listeners.get("pointerup")({ pointerId: 1, clientX: 40, clientY: 40, preventDefault() {}, stopPropagation() {} });
    await g.view.refresh();
    doc.querySelectorAll = () => [{ getClientRects: () => [1] }];
    press();
    doc.querySelectorAll = () => [{ getClientRects: () => [] }];
    const focus = doc.activeElement;
    doc.activeElement = { tagName: "INPUT" };
    press();
    expect(save).toHaveBeenCalledTimes(i);
    doc.activeElement = focus;
    press();
    expect(save.mock.calls[i][0]).toEqual([{ grip, value: null }]);
    await Promise.resolve();
    await Promise.resolve();
  }
});

it("V4d.2 clears mapped dates through the Obsidian keymap and real mutation queue after focus returns to body", async () => {
  const h = host();
  addSchedules(h);
  const fm = (path: string) => h.app.vault.getAbstractFileByPath(path).frontmatter;
  Object.assign(fm("Planned.md"), { startProperty: "date_start", endProperty: "date_end" });
  const task = fm("A.md");
  Object.assign(task, { date_start: "2026-03-01", date_end: "2026-03-02", scheduled: "2026-05-01" });
  const read = h.app.vault.read;
  h.app.vault.read = (file: TFile) => file.path === "A.md" ? Promise.resolve("---\n" + JSON.stringify(task) + "\n---\nBody") : read(file);
  const write = vi.fn(async (_file: TFile, apply: Function) => apply(task));
  h.app.fileManager = { processFrontMatter: write };
  const register = vi.fn((_mods: string[], _key: string, handler: Function) => handler);
  h.app.scope = { register, unregister: vi.fn() };
  const g = await h.gantt(), doc = g.scroll.ownerDocument;
  doc.body = {};
  const key = register.mock.results[0].value;
  const handles = g.view.timeline.handles;
  const send = () => key({ key: "Delete", target: doc.body, preventDefault() {}, stopPropagation() {} });
  for (const field of ["date_start", "date_end"]) {
    const [id] = [...handles.grips].find(([, v]) => v.binding[v.side].key === field);
    const button = handles.buttons.get(id);
    const event = { pointerId: 1, button: 0, clientX: 40, clientY: 40, preventDefault() {}, stopPropagation() {} };
    button.onpointerdown(event);
    button.listeners.get("pointerup")(event);
    doc.activeElement = doc.body;
    handles.trackFocus({ target: {} });
    expect(send()).toBeUndefined();
    handles.trackFocus({ target: button });
    handles.trackFocus({ type: "focusin", target: doc.body });
    expect(send()).toBe(false);
    await vi.advanceTimersByTimeAsync(150);
    expect(task[field]).toBeNull();
    expect(task.scheduled).toBe("2026-05-01");
  }
  expect(write).toHaveBeenCalledTimes(2);
  g.view.timeline.destroy();
  expect(h.app.scope.unregister).toHaveBeenCalledWith(key);
});

it("V4d.3 activates a previously inactive Gantt pane before a grip consumes pointerdown", async () => {
  const h = host();
  h.app.vault.getAbstractFileByPath("A.md").frontmatter.date_start = "2026-03-01";
  addSchedules(h);
  Object.assign(h.app.vault.getAbstractFileByPath("Planned.md").frontmatter, { startProperty: "date_start", endProperty: "date_end" });
  const g = await h.gantt(), other = await h.gantt(1);
  let active = other.view;
  h.app.workspace.getActiveViewOfType = () => active;
  h.app.workspace.setActiveLeaf = vi.fn((leaf: any) => { active = leaf.view; });
  const handles = g.view.timeline.handles, doc = g.scroll.ownerDocument;
  const save = handles.host.save = vi.fn(async (_changes: unknown[]) => undefined);
  const [button] = handles.buttons.values();
  const event = { pointerId: 1, button: 0, clientX: 40, clientY: 40, preventDefault() {}, stopPropagation() {} };
  button.onpointerdown(event);
  button.listeners.get("pointerup")(event);
  expect(active).toBe(g.view);
  expect(handles.status.textContent).toContain("Del to clear 1");
  const key = doc.defaultView.keys.get("keydown");
  doc.querySelectorAll = (selector: string) => selector.includes(".modal-container,") ? [{ getClientRects: () => [1] }] : [];
  key({ ...event, key: "Delete", target: button, defaultPrevented: true });
  expect(handles.status.textContent).toContain("another shortcut");
  expect(save).not.toHaveBeenCalled();
  key({ ...event, key: "Delete", target: button });
  expect(save.mock.calls[0][0]).toMatchObject([{ grip: { side: "start" }, value: null }]);
  expect(handles.status.textContent).toContain("Clearing");
});

it("V4f.1 uses each milestone as both a target and a source without writes", async () => {
  const g = await inputHost();
  Object.assign(g.note("Blocks.md").frontmatter, { ganttRole: "blockedAnd", useForScheduling: true });
  const a = g.note("A.md").frontmatter, b = g.note("B.md").frontmatter;
  Object.assign(a, { blocks: "[[B]]", dateEnd: "2026-06-11T08:00" });
  Object.assign(b, { blocks: "[[A]]", dateStart: "2026-06-11T09:00" });
  await g.view.refresh();
  const preview = (i: number) => g.view.rows[i].lanes[0].preview;
  expect(preview(0).text).toContain("Finishes 1 h too early");
  expect(preview(1).text).toContain("2026-06-11 08:00");
  const shape = (i: number) => g.lines()[i].children.find((el: any) => el.cls === "ngt-marker" || el.cls === "ngt-bar");
  expect(shape(0).dataset.milestone).toBe("finish");
  expect(shape(0).attr["aria-label"]).toContain("Finish milestone at 2026-06-11 08:00:00");
  expect(shape(1).dataset.milestone).toBe("start");
  const x = parseFloat(shape(1).style.left);
  b.dateEnd = b.dateStart;
  await g.view.refresh();
  expect(shape(1).cls).toBe("ngt-bar");
  expect(parseFloat(shape(1).style.left) + parseFloat(shape(1).style.width) / 2).toBe(x);
  expect(preview(0).text).toContain("Finishes 1 h too early");
  b.dateEnd = "invalid";
  await g.view.refresh();
  expect(preview(0).earliest).toBeUndefined();
  expect(preview(0).text).toContain("Invalid date");
  expect(g.process).not.toHaveBeenCalled();
  expect(g.writes).toEqual([]);
});

it("V4e refreshes a hidden incoming blocker across tabs after normal saves without extra writes", async () => {
  const g = await inputHost();
  addSchedules(g);
  const def = g.note("Blocks.md").frontmatter;
  Object.assign(def, { ganttRole: "blockedAnd", LinkDiscoveryDirection: "incoming", useForScheduling: true });
  const a = g.note("A.md").frontmatter, b = g.note("B.md").frontmatter;
  Object.assign(a, { blocks: ["[[B|alias]]", "[[C]]"], dateStart: "2026-06-11T08:00", dateEnd: "2026-06-12" });
  Object.assign(b, { dateEnd: "2026-06-11T09:00", blocks: "[[A]]", completed: "2026-07-01" });
  g.note("C.md").frontmatter.dateEnd = "2026-06-10T12:00";
  g.owners[1].frontmatter = { ...g.owners[0].frontmatter, parts: ["[[A]]"] };
  const hidden = await g.gantt(1);
  await g.view.refresh();
  expect(hidden.paths()).not.toContain("B.md");
  const check = (text: string) => {
    for (const tab of [g, hidden]) {
      const [planned, recorded] = tab.view.rows[0].lanes;
      expect(planned.preview.text).toContain(text);
      expect(tab.lines()[0].children[0].children[0].children.at(-1).title).toContain("Blocks.md / blocks");
      const label = tab.lines()[0].children[0];
      expect(label.children[0].children[0].cls).toBe("ngt-warning");
      expect(label.title).toContain(planned.preview.details);
      const link = label.children[0].children.at(-1);
      tab.view.contentEl.getBoundingClientRect = () => ({ top: 0, height: 450 });
      link.onfocus();
      expect(tab.view.timeline.groupHint.textContent).toBe(label.title);
      link.onblur();
      expect(tab.view.timeline.groupHint.textContent).toBe("");
      expect(tab.lines()[1].children[0].title).toContain(recorded.name);
      expect(planned.binding.issue).toBe("");
      expect(recorded.preview.text).toContain("Waiting for C.md");
    }
  };
  check("Starts 1 h too early");
  expect(g.view.rows[1].lanes[0].preview.limits).toEqual(["A.md"]);
  const read = g.app.vault.read;
  g.app.vault.read = (file: TFile) => file.path === "B.md" ? Promise.resolve("---\n" + JSON.stringify(b) + "\n---\n") : read(file);
  const save = async (value: string | null, side = "end") => {
    const handles = g.view.timeline.handles;
    const grip = [...handles.grips.values()].find((v: any) => v.path === "B.md" && v.side === side && v.binding.end.key === "dateEnd");
    await handles.host.save([{ grip, value }]);
    g.changed(g.note("B.md"));
    await g.settle();
  };
  await save(null);
  check("Waiting for B.md");
  await save("2026-06-11T11:00", "start");
  check("Starts 3 h too early");
  expect(b.dateEnd).toBeNull();
  await save("2026-06-11T12:00", "start");
  check("Starts 4 h too early");
  expect(b.dateEnd).toBeNull();
  await save(null, "start");
  check("Waiting for B.md");
  await save("2026-06-11T10:00");
  check("Starts 2 h too early");
  def.ganttSchedule = "[[Recorded]]";
  g.changed(g.note("Blocks.md"));
  await g.settle();
  expect(hidden.view.rows[0].lanes[0].preview.text).toContain("Starts 2 h too early");
  expect(hidden.view.rows[0].lanes[1].preview.text).toContain("Waiting for C.md");
  expect(g.process).toHaveBeenCalledTimes(5);
  expect(g.writes).toEqual([]);
});

it("V4e preserves May 31 geometry when enabling and removing a May 17 preview", async () => {
  const g = await inputHost();
  const def = g.note("Blocks.md").frontmatter, a = g.note("A.md").frontmatter;
  Object.assign(def, { ganttRole: "blockedAnd" });
  Object.assign(a, { blocks: ["[[B]]"], dateStart: "2026-05-31", dateEnd: "2026-06-02" });
  g.note("B.md").frontmatter.dateEnd = "2026-05-16";
  await g.view.refresh();
  const geometry = () => g.lines()[0].children.map((el: any) => [el.cls, el.style.left, el.style.width]);
  const before = geometry();
  expect(g.view.rows[0].connections).toHaveLength(1);
  expect(g.view.rows[0].lanes[0].preview.text).toContain("2026-05-17 00:00");
  def.useForScheduling = true;
  await g.view.refresh();
  expect(geometry()).toEqual(before);
  expect(g.view.rows[0].lanes[0].preview.text).toContain("2026-05-17 00:00");
  const layer = g.scroll.children[0].children.find((el: any) => el.cls === "ngt-connections");
  menuAction.mockClear();
  layer.children.find((el: any) => el.cls === "ngt-edge-hit").onclick({ ...plain(), preventDefault() {} });
  menuAction.mock.calls[0][1]();
  await g.settle();
  g.changed(g.note("A.md"));
  await g.settle();
  expect(g.view.rows[0].lanes[0].preview).toBeUndefined();
  expect(a.dateStart).toBe("2026-05-31");
  expect(a.dateEnd).toBe("2026-06-02");
  expect(g.process).toHaveBeenCalledOnce();
});

it("V4e combines definitions per occurrence, retains errors and handles both directions", async () => {
  const g = await inputHost();
  const def = g.note("Blocks.md").frontmatter;
  Object.assign(def, { ganttRole: "blockedAnd", LinkDiscoveryDirection: "both", useForScheduling: true });
  g.files.push(Object.assign(new TFile(), { path: "Needs.md", basename: "Needs", extension: "md",
    frontmatter: { ...def, property: "needs" } }));
  g.owners[0].frontmatter.lenses.push("[[Needs]]");
  const c = g.note("C.md").frontmatter;
  Object.assign(c, { blocks: ["[[B]]"], needs: ["[[B|same]]", "[[D]]"] });
  const b = g.note("B.md").frontmatter;
  b.dateEnd = "2026-03-02";
  await g.view.refresh();
  await g.click(0);
  const copies = g.view.rows.filter((r: any) => r.path === "C.md");
  expect(copies).toHaveLength(2);
  const preview = () => g.view.rows.find((r: any) => r.path === "C.md").lanes[0].preview;
  expect(copies[1].lanes[0].preview).toBe(preview());
  expect(preview().limits).toEqual(["B.md", "D.md"]);
  expect(preview().details).toContain("B.md via Blocks.md / blocks, Needs.md / needs");
  c.blocks.push("[[C]]", "[[Gone]]", 5);
  b.dateStart = "2026-04-01";
  g.note("D.md").frontmatter.dateEnd = "bad";
  await g.view.refresh();
  for (const reason of ["self-reference", "missing note", "Invalid link", "End before start", "Invalid date"]) {
    expect(preview().details).toContain(reason);
  }
  expect(preview().earliest).toBeUndefined();
  expect(g.process).not.toHaveBeenCalled();
});

it("V4f.2 snapshots collapsed repeated members, external facts and Schedule settings without writes", async () => {
  const g = await inputHost();
  addSchedules(g);
  g.owners[0].frontmatter.parts = ["[[A]]","[[B]]"];
  Object.assign(g.note("Planned.md").frontmatter, { calculationRule: "preserveBuffer", preserveDuration: false });
  Object.assign(g.note("Blocks.md").frontmatter, { ganttRole: "blockedAnd", useForScheduling: true });
  Object.assign(g.note("C.md").frontmatter, { blocks: ["[[One]]","[[One]]","[[Missing]]"] });
  g.note("One.md").frontmatter.dateEnd = "2026-03-01";
  await g.view.refresh();
  const rows = g.view.rows;
  expect(rows.schedules[0]).toMatchObject({ calculationRule: "preserveBuffer", preserveDuration: false });
  expect(rows.schedules[1]).toMatchObject({ calculationRule: "resolveConflictsOnly", preserveDuration: true });
  const snapshot = rows.snapshot(rows.schedules[0]);
  expect(snapshot.filter((t: any) => t.path === "C.md")).toMatchObject([{ hidden:true, blockers:[
    { target:"One.md",sources:["Blocks.md / blocks"],end:expect.any(Number) },{ issue:expect.stringContaining("missing") }
  ] }]);
  expect(snapshot.some((t: any) => t.path === "One.md")).toBe(false);
  const recorded = rows.snapshot(rows.schedules[1]).find((t: any) => t.path === "C.md");
  expect(recorded.blockers).toHaveLength(2);
  expect(recorded.blockers[0].end).toBeUndefined();
  Object.assign(g.note("Planned.md").frontmatter, { CalculationRule:"exactAlignment",preserveDuration:"maybe" });
  await g.view.refresh();
  expect(g.view.rows.warnings.join(" ")).toMatch(/calculationRule.*preserveDuration/);
  expect(g.process).not.toHaveBeenCalled();
  expect(g.writes).toEqual([]);
});

it("V4f.2 simulates, switches, clears, cancels and invalidates without changing either lane", async () => {
  const g = await inputHost();
  addSchedules(g);
  Object.assign(g.note("Blocks.md").frontmatter, { ganttRole:"blockedAnd",useForScheduling:true });
  Object.assign(g.note("A.md").frontmatter, { dateEnd:"2026-03-01T09:00" });
  Object.assign(g.note("B.md").frontmatter, { dateStart:"2026-03-01T09:00",dateEnd:"2026-03-01T12:00",
    blocks:"[[A]]",completed:"2026-03-23" });
  await g.view.refresh();
  const baseline = () => JSON.stringify(g.files.map(f => f.frontmatter));
  const saved = baseline(), rows = g.view.rows;
  const open = g.view.actions.get("Recalculate…");
  const all = (el: any): any[] => [el,...el.children.flatMap(all)];
  const elements = () => all(g.view.preview.contentEl);
  const control = (name: string) => elements().find(e => e.text === name + " ").children[0];
  const change = (name: string,value: string) => {
    const el = control(name);
    el.value = value;
    (el.onchange ?? el.oninput)();
  };
  const output = () => elements().map(e => e.text).join(" ");
  open();
  expect(output()).toContain("No dependent changes");
  change("Simulate blocker finish or milestone","A.md");
  change("Trial time","2026-03-01T13:00");
  expect(output()).toContain("Simulated source");
  expect(output()).toContain("13:00 – 2026-03-01 16:00");
  change("Movement","starts");
  expect(output()).toContain("13:00 – 2026-03-01 13:00");
  elements().find(e => e.text === "Clear").onclick();
  expect(output()).toContain("No dependent changes");
  change("Schedule","Recorded.md");
  expect(output()).not.toContain("Simulated source");
  expect(output()).toContain("2026-03-24 00:00");
  elements().find(e => e.text === "Cancel").onclick();
  expect(g.view.preview).toBeUndefined();
  expect(g.view.rows).toBe(rows);
  open();
  expect(output()).toContain("No dependent changes");
  g.changed(g.note("A.md"));
  expect(g.view.preview).toBeUndefined();
  open();
  expect(g.view.preview).toBeUndefined();
  await g.settle();
  open();
  expect(g.view.preview).toBeDefined();
  await g.view.onClose();
  expect(g.view.preview).toBeUndefined();
  expect(baseline()).toBe(saved);
  expect(g.process).not.toHaveBeenCalled();
  expect(g.writes).toEqual([]);
});

it("V4f.3 derives collapsed incoming children per lane and restores literals", async () => {
  const g = await inputHost();
  addSchedules(g);
  g.owners[0].frontmatter.parts = ["[[A]]","[[B]]"];
  g.note("Outside/In.md").frontmatter.deriveParentDates = true;
  Object.assign(g.note("Blocks.md").frontmatter, { ganttRole:"blockedAnd",useForScheduling:true });
  Object.assign(g.note("A.md").frontmatter, { dateStart:"2026-02-01" });
  Object.assign(g.note("B.md").frontmatter, { blocks:"[[A]]" });
  g.note("D.md").frontmatter.completed = "2026-04-04";
  await g.view.refresh();
  const lane = (p:string,i=0) => g.view.rows.find((r:any)=>r.path===p+".md").lanes[i];
  expect(lane("A").label).toContain("2026-03-03");
  expect(lane("A").binding).toBeUndefined();
  expect(lane("A",1).label).toContain("2026-04-05");
  expect(lane("B").preview.earliest).toBe(lane("A").end);
  g.note("D.md").frontmatter.dateEnd = "2026-03-05";
  g.changed(g.note("D.md"));
  await g.settle();
  expect(lane("A").label).toContain("2026-03-06");
  g.note("Outside/In.md").frontmatter.deriveParentDates = false;
  await g.view.refresh();
  expect(lane("A").label).toContain("2026-02-01");
  expect(lane("A").binding).toBeDefined();
  expect(g.process).not.toHaveBeenCalled();
  expect(g.writes).toEqual([]);
});

it("V4f.3 outgoing point, waiting, missing and cyclic summaries", async () => {
  const g = await inputHost();
  g.note("Out.md").frontmatter.deriveParentDates = true;
  const c = g.note("C.md").frontmatter;
  const read = async () => {
    await g.view.refresh();
    return g.view.rows.find((r:any)=>r.path==="C.md").lanes[0];
  };
  expect((await read()).label).toContain("Waiting");
  g.note("A.md").frontmatter.dateEnd="2026-02-01";
  const point=await read();
  expect(point.start).toBeDefined();
  expect(point.start).toBe(point.end);
  expect(point.binding).toBeUndefined();
  const summary = g.lines()[2].children.find((el: any) => el.dataset.summary);
  expect(summary.dataset.moveBar).toBeUndefined();
  c.parent.push("[[Unknown]]");
  expect((await read()).label).toContain("Missing");
  c.parent=["[[C]]"];
  expect((await read()).label).toContain("cycle");
  c.parent=[];
  expect((await read()).binding).toBeDefined();
});

it("V4f.3 simulates a hidden child and clears and cancels without writing or moving the timeline", async () => {
  const g=await inputHost();
  g.owners[0].frontmatter.parts=["[[A]]","[[B]]"];
  g.note("Outside/In.md").frontmatter.deriveParentDates=true;
  Object.assign(g.note("Blocks.md").frontmatter,{ganttRole:"blockedAnd",useForScheduling:true});
  Object.assign(g.note("B.md").frontmatter,{blocks:"[[A]]",dateStart:"2026-03-03",dateEnd:"2026-03-04"});
  g.note("C.md").frontmatter.parent="[[A]]";
  await g.view.refresh();
  const rows=g.view.rows, end=rows[0].end;
  const saved=JSON.stringify(g.files.map(f=>f.frontmatter));
  g.view.actions.get("Recalculate…")();
  const all=(e:any):any[]=>[e,...e.children.flatMap(all)];
  const elements=()=>all(g.view.preview.contentEl);
  const control=(name:string)=>elements().find(e=>e.text===name+" ").children[0];
  const output=()=>elements().map(e=>e.text).join(" ");
  const source=control("Simulate blocker finish or milestone");
  expect(source.children.some((e:any)=>e.text.startsWith("A.md"))).toBe(false);
  expect(source.children.some((e:any)=>e.text.startsWith("D.md"))).toBe(true);
  const initial=output();
  source.value="D.md";
  source.onchange();
  const input=control("Trial time");
  input.value="2026-03-06T09:00";
  input.oninput();
  expect(output()).toContain("Summary · A.md");
  expect(output()).toContain("1 dependent change");
  expect(rows[0].end).toBe(end);
  elements().find(e=>e.text==="Clear").onclick();
  expect(output()).toBe(initial);
  elements().find(e=>e.text==="Cancel").onclick();
  expect(g.view.preview).toBeUndefined();
  expect(g.view.rows).toBe(rows);
  expect(JSON.stringify(g.files.map(f=>f.frontmatter))).toBe(saved);
  expect(g.process).not.toHaveBeenCalled();
  expect(g.writes).toEqual([]);
});

it("V4f.3 keeps repeated nested ranges through collapse with editable leaves only", async () => {
  const g=await inputHost();
  g.note("Outside/In.md").frontmatter.deriveParentDates=true;
  await g.view.refresh();
  const baseline=g.view.rows[0].end;
  await g.click(0);
  expect(g.paths().filter((p:string)=>p==="C.md")).toHaveLength(2);
  await g.click(1);
  const copies=g.view.rows.filter((r:any)=>r.path==="C.md");
  for (const row of copies) {
    expect(row.end).toBe(baseline);
    expect(row.binding).toBeUndefined();
  }
  expect(g.view.rows.find((r:any)=>r.path==="D.md").binding).toBeDefined();
  await g.click(0);
  expect(g.view.rows[0].end).toBe(baseline);
  expect(g.process).not.toHaveBeenCalled();
});

it("V4f.4 applies a collapsed task once after closing the review and rejects stale hidden membership", async () => {
  const g = await inputHost();
  g.owners[0].frontmatter.parts = ["[[A]]", "[[B]]"];
  Object.assign(g.note("Blocks.md").frontmatter, { ganttRole: "blockedAnd", useForScheduling: true });
  Object.assign(g.note("A.md").frontmatter, { dateEnd: "2027-01-11T11:00" });
  Object.assign(g.note("C.md").frontmatter, { blocks: "[[A]]", dateStart: "2027-01-11T09:00", dateEnd: "2027-01-11T12:00" });
  const read = g.app.vault.read;
  let stale = true;
  g.app.vault.read = async (file: any) => {
    if (file.extension === "base") return read(file);
    const data = { ...file.frontmatter };
    if (stale && file.path === "C.md") { delete data.parent; delete data.also; }
    return "---\n" + JSON.stringify(data) + "\n---\nBody";
  };
  await g.view.refresh();
  const all = (el: any): any[] => [el, ...el.children.flatMap(all)];
  const apply = async () => {
    g.view.actions.get("Recalculate…")();
    const button = all(g.view.preview.contentEl).find(e => e.text?.startsWith("Apply changes"));
    expect(button.text).toContain("1 hidden file");
    expect(button.disabled).toBe(false);
    button.onclick();
    button.onclick();
    expect(g.view.preview).toBeUndefined();
    await g.settle();
    await g.settle();
  };
  await apply();
  expect(g.process).not.toHaveBeenCalled();
  stale = false;
  await apply();
  expect(g.process).toHaveBeenCalledTimes(1);
  expect(g.note("C.md").frontmatter.dateEnd).toBe("2027-01-11T14:00");
});

it("R2g.1 resolves the grabbed Schedule, omitted writes, clears and inclusive finishes", () => {
  const pair = { id: "p", name: "Planned", start: "from", end: "to" };
  const binding = dateBinding({ From: "2027-01-11T09:15:03", To: "2027-01-11" }, pair, [pair]);
  const lead: Grip = { file: new TFile(), path: "A.md", occurrence: "two", side: "start", origin: 0, binding };
  const other = dateBinding({}, { ...pair, id: "other", start: "actual" }, []);
  const changes = [
    { grip: { ...lead, path: "B.md" }, value: "2027-01-09" },
    { grip: { ...lead, binding: other }, value: "2027-01-10" },
    { grip: lead, value: "2027-01-11T10:15:03" }
  ];
  const direct = dateLines(lead, changes);
  expect(direct?.lines).toEqual(["Start  2027-01-11 10:15:03", "End  2027-01-11 · All day (inclusive)"]);
  expect(direct?.note).toBe("3 handles");
  const plan = { paths: ["A.md"], fields: [
    { path: "A.md", key: "actual", value: "2027-01-09" },
    { path: "A.md", key: "To", value: "2027-01-12T01:00:00" }
  ] } as unknown as EditPlan;
  expect(dateLines(lead, changes, plan)).toMatchObject({ note: "Adjusted · 3 handles",
    lines: ["Start  2027-01-11 09:15:03", "End  2027-01-12 01:00"], requested: ["Start 2027-01-11 10:15:03", "End 2027-01-11 · All day"] });
  expect(dateLines(lead, [{ grip: { ...lead, side: "end" }, value: null }])?.lines[1]).toBe("End  Unset");
  expect(dateLines(lead, [])?.note).toBe("No change");
  expect(dateLines(lead, changes, { ...plan, problem: "Blocked" })).toBeUndefined();
  expect(placeAxis(790, 200, 800, 220)).toBe(556);
  expect(placeAxis(225, 200, 420, 220)).toBe(200);
  expect(placeAxis(210, 200, 800, 220)).toBe(224);
});

it("keeps configured help in the toolbar sizing slot through movement feedback", async () => {
  const g = await inputHost();
  const h = g.view.timeline.handles;
  const help = h.status.textContent;
  expect(help).toContain("Edit only");
  const keys = g.scroll.ownerDocument.defaultView.keys;
  keys.get("keydown")({ key: "r", target: g.scroll });
  expect(h.status.textContent).toContain("0 selected · Move start dates");
  expect(h.slot.dataset.help).toBe(help);
  keys.get("keyup")({ key: "r" });
  expect(h.slot.dataset.help).toBe(help);
});

it.each([false, true])("V4f.5 stationary R Shift G and Escape preview one coordinated release · body %s", async body => {
  const g = await inputHost();
  const t = (time: string) => "2027-01-11T" + time;
  Object.assign(g.note("Blocks.md").frontmatter, { ganttRole: "blockedAnd", useForScheduling: true });
  Object.assign(g.note("A.md").frontmatter, { ...(body ? { dateStart: t("08:00") } : {}), dateEnd: t("09:00") });
  Object.assign(g.note("B.md").frontmatter, { blocks: "[[A]]", dateStart: t("09:00"), dateEnd: t("12:00") });
  Object.assign(g.note("C.md").frontmatter, { blocks: "[[B]]", dateStart: t("12:00"), dateEnd: t("15:00") });
  const read = g.app.vault.read;
  g.app.vault.read = async (file: any) => file.extension === "base" ? read(file)
    : "---\n" + JSON.stringify(file.frontmatter) + "\n---\nBody";
  const timeline = g.view.timeline;
  timeline.position = { zoom: "Hourly", top: 0, time: Date.parse(t("09:00") + "Z") / 1000 };
  await g.view.refresh();
  const h = timeline.handles;
  const [id] = [...h.grips].find(([, v]) => v.path === "A.md" && v.side === "end");
  const line = g.lines()[0];
  const press = body ? line.children.find((el: any) => el.dataset.moveBar) : h.buttons.get(id);
  const button = body ? g.scroll : press;
  line.closest = (s: string) => s.includes("ngt-row") ? line : null;
  g.scroll.ownerDocument.elementFromPoint = () => line;
  const event = (extra = {}) => ({ target: button, pointerId: 7, button: 0, clientX: 100, clientY: 100,
    preventDefault() {}, stopPropagation() {}, ...extra });
  const move = event({ clientX: 100 + 14400 * timeline.axis.scale.rate });
  const drag = () => { press.onpointerdown(event()); button.onpointermove(move); };
  const boxes = () => g.scroll.ownerDocument.body.children.filter((c: any) => c.cls === "ngt-date-readout");
  const keys = g.scroll.ownerDocument.defaultView.keys;
  const key = (key: string, up = false) => keys.get(up ? "keyup" : "keydown")(event({ key }));
  const dateHost: DateHost = h.host;
  const save = vi.spyOn(dateHost, "save");
  drag();
  expect(boxes()[0].children[2].textContent).toBe("End  2027-01-11 13:00");
  expect(boxes()[0].children[1].textContent).toContain(body ? "2027-01-11" : "Unset");
  expect(h.status.textContent).toContain("Edit only");
  keys.get("keydown")(event({ key: "r", target: {} }));
  expect(h.status.textContent).toContain("Edit only");
  key("r");
  expect(h.status.textContent).toContain("B.md · dateStart " + t("13:00"));
  expect(h.status.textContent).toContain("B.md · dateEnd " + t("13:00"));
  expect(h.status.textContent).toContain("C.md · dateStart " + t("13:00"));
  expect(h.status.textContent).not.toContain("C.md · dateEnd");
  key("Shift");
  expect(h.status.textContent).toContain("Release one");
  expect(boxes()[0].hidden).toBe(true);
  key("r", true);
  expect(h.status.textContent).toContain("B.md · dateEnd " + t("16:00"));
  expect(h.status.textContent).toContain("C.md · dateStart " + t("16:00"));
  expect(h.status.textContent).toContain("C.md · dateEnd " + t("19:00"));
  key("g");
  expect(h.status.textContent).toContain("Exact alignment");
  key("g", true);
  expect(h.status.textContent).not.toContain("Exact alignment");
  key("Shift", true);
  key("g");
  expect(h.status.textContent).toContain("Exact alignment");
  key("Escape");
  expect(boxes()).toHaveLength(0);
  expect(save).not.toHaveBeenCalled();
  drag();
  key("Shift");
  const shown = boxes()[0].children[2].textContent;
  button.listeners.get("pointerup")(move);
  expect(boxes()).toHaveLength(0);
  const end = save.mock.calls[0][1]?.fields.find((f: any) => f.path === "A.md" && f.key === "dateEnd");
  if (!end || typeof end.value !== "string") throw new Error("Missing end date");
  expect(shown).toBe("End  " + end.value.replace("T", " ").slice(0, 16));
  expect(save).toHaveBeenCalledOnce();
  await save.mock.results[0].value;
  expect(g.process).toHaveBeenCalledTimes(3);
  if (body) expect(g.note("A.md").frontmatter.dateStart).toBe(t("12:00") + ":00");
  expect(["A","B","C"].map(n => g.note(n + ".md").frontmatter.dateEnd.slice(11,16))).toEqual(["13:00","16:00","19:00"]);
});

it("V4f.5 confirms a captured multi-Schedule clear once and cancels without mutation", async () => {
  const g = await inputHost();
  addSchedules(g);
  Object.assign(g.note("A.md").frontmatter, { dateEnd: "2027-01-11", completed: "2027-01-12" });
  const read = g.app.vault.read;
  g.app.vault.read = async (file: any) => file.extension === "base" ? read(file)
    : "---\n" + JSON.stringify(file.frontmatter) + "\n---\nBody";
  await g.view.refresh();
  const h = g.view.timeline.handles;
  const ids = [...h.grips].filter(([, v]) => v.path === "A.md" && v.side === "end").map(([id]) => id);
  expect(ids).toHaveLength(2);
  h.select(ids);
  const target = h.buttons.get(ids[0]);
  target.focus();
  const create = h.sc.createEl;
  h.sc.createEl = (tag: string, opts: any) => {
    const el = create(tag, opts);
    el.showModal = () => { el.open = true; };
    el.close = () => { el.open = false; el.onclose(); };
    return el;
  };
  const keys = g.scroll.ownerDocument.defaultView.keys;
  const press = (key: string) => keys.get("keydown")({ key, target, preventDefault() {}, stopPropagation() {} });
  const save = vi.spyOn(h.host, "save");
  press("r");
  press("Shift");
  press("Delete");
  expect(h.dialog).toBeUndefined();
  keys.get("keyup")({ key: "r" });
  press("Delete");
  h.dialog.children.find((e: any) => e.text === "Cancel").onclick();
  expect(save).not.toHaveBeenCalled();
  press("Shift");
  press("Delete");
  keys.get("keyup")({ key: "Shift" });
  h.dialog.children.find((e: any) => e.text === "Clear").onclick();
  expect(save).toHaveBeenCalledOnce();
  expect((save.mock.calls[0][1] as { description: string }).description).toContain("Move bars");
  await save.mock.results[0].value;
  expect(g.process).toHaveBeenCalledOnce();
  expect(g.note("A.md").frontmatter).toMatchObject({ dateEnd: null, completed: null });
});

import { relatedRows, revealTargets, type Request } from "./gantt/Related";
import { resolveLensTargets } from "./GraphLenses";

it("V5a projects mixed and shared demands without duplicate lanes or cycle ownership", () => {
  const h = host();
  const native = ["A.md", "B.md"].map(path => ({ path, occurrence: path }));
  const request = (source: string, ...paths: string[]): Request => ({
    source, path: source, chain: [], name: "Parts", property: "parts", expanded: true,
    targets: paths.map(path => ({ path, file: h.app.vault.getAbstractFileByPath(path) ?? null, properties: ["parts"] }))
  });
  const a = request("A.md", "B.md", "C.md", "Gone.md"), b = request("B.md", "C.md", "A.md");
  expect(relatedRows(native, [a,b]).map(r => r.file.path)).toEqual(["C.md"]);
  expect(relatedRows(native, [b])[0].request).toBe(b);
  expect(relatedRows(native, [])).toEqual([]);
  expect(revealTargets(native, a).focus).toBe("B.md");
  const duplicate = [...native, { path: "B.md", occurrence: "other" }];
  expect(revealTargets(duplicate, request("A.md", "B.md"))).toEqual({
    matches: ["B.md", "other"], issues: ["B.md · 2 matches"], focus: undefined });
  expect(relatedRows([...native, {path: "C.md", occurrence: "lens"}], [a,b])).toEqual([]);
});

it("V5a discovers incoming paths once with both properties", async () => {
  const h = host(), graph = await h.graph();
  const found = resolveLensTargets(graph.engine.linkResolver, h.app.vault.getAbstractFileByPath("A.md"),
    { properties: ["parent","also"], linkDiscoveryDirection: "incoming" } as any, true);
  expect(found.map(t => [t.target.path,t.properties])).toEqual([["C.md",["parent","also"]]]);
});

import { editPlan } from "./gantt/EditPlan";

function ordinaryHost() {
  const h = host();
  h.owners[0].frontmatter.parts = ["[[A]]","[[B]]"];
  h.files.push(Object.assign(new TFile(), { path: "Parts.md", basename: "Parts", extension: "md",
    frontmatter: { o3LinkType: true, key: "Parts", linkType: "Force Based", property: ["pieces","extra"], LinkDiscoveryDirection: "outgoing" } }));
  h.owners[0].frontmatter.lenses.push("[[Parts]]");
  const fm = (id: string) => h.app.vault.getAbstractFileByPath(id + ".md").frontmatter;
  Object.assign(fm("A"), { pieces: ["[[B]]","[[C]]"], extra: "[[C]]" });
  fm("B").pieces = "[[C]]";
  fm("C").pieces = "[[A]]";
  return { ...h, fm };
}

it("V5a focuses B once across lanes, adds just C, shares demand, restores without writes", async () => {
  const h = ordinaryHost();
  addSchedules(h);
  const peer = await h.gantt(), g = await h.gantt();
  const timeline = g.view.timeline;
  const reveal = vi.spyOn(timeline,"revealRelated");
  const other = vi.spyOn(peer.view.timeline,"revealRelated");
  const original = JSON.stringify(h.files);
  const activate = async (path: string) => {
    const row = g.view.rows.find((r: any) => r.path === path);
    const el = [...timeline.buttons.values()].find((b: any) => b.dataset.definitionId === "Parts.md" && b.attr.title.includes("on " + path));
    expect(row.lanes).toHaveLength(2);
    el.onkeydown({ ...plain(), key:"Enter", preventDefault() {} });
    await h.settle();
  };
  await activate("A.md");
  expect(g.paths()).toEqual(["A.md","C.md","B.md"]);
  expect(g.view.rows[1].connections).toContainEqual(expect.objectContaining({ owner: "C.md", linked: "A.md" }));
  expect(g.view.rows[1]).toMatchObject({ via:"Related via Parts", properties:["pieces","extra"], branch:[] });
  expect(g.view.rows[1].badges.map((b: any) => b.definition.definitionId))
    .toEqual(["Outside/In.md", "Out.md", "Other.md", "Parts.md"]);
  expect(g.view.rows[1].badges.every((b: any) => !b.toggle && !b.request)).toBe(true);
  expect(reveal).toHaveBeenCalledTimes(1);
  expect(reveal.mock.calls[0][1]).toBe(g.view.rows[2].occurrence);
  expect(g.scroll.ownerDocument.activeElement.text).toBe("B");
  expect(other).not.toHaveBeenCalled();
  expect(peer.paths()).toEqual(g.paths());
  expect((await h.gantt()).paths()).toEqual(g.paths());
  expect(h.writes).toEqual(["One.md"]);
  await activate("B.md");
  await activate("A.md");
  expect(g.paths()).toEqual(["A.md","B.md","C.md"]);
  await activate("B.md");
  expect(g.paths()).toEqual(["A.md","B.md"]);
  expect(JSON.stringify(h.files)).toBe(original);
});

it("V5a preserves V4f.5 proposed writes, hidden tasks and dependencies through a toggle", async () => {
  const g = await inputHost();
  const t = (time: string) => "2027-01-11T" + time;
  Object.assign(g.note("Blocks.md").frontmatter, { ganttRole:"blockedAnd", useForScheduling:true });
  Object.assign(g.note("A.md").frontmatter, { dateEnd:t("09:00") });
  Object.assign(g.note("B.md").frontmatter, { blocks:"[[A]]", dateStart:t("09:00"),dateEnd:t("12:00") });
  Object.assign(g.note("C.md").frontmatter, { blocks:"[[B]]", dateStart:t("12:00"),dateEnd:t("15:00") });
  await g.view.refresh();
  const check = () => {
    const project = g.view.previewProject;
    const grip = [...g.view.timeline.handles.grips.values()].find((v:any) => v.path === "A.md" && v.side === "end");
    const plan = editPlan(project,[{grip,value:t("13:00")}],{mode:"bars",exact:false});
    expect(plan.fields.some(f => f.path === "C.md" && f.value === t("19:00"))).toBe(true);
    return { fields:plan.fields, signature:plan.signature, snapshot:project.snapshot(project.schedules[0]) };
  };
  const before = check();
  await g.click(1,3);
  expect(g.view.rows[1].badges[3].expanded).toBe(true);
  expect(check()).toEqual(before);
  await g.click(1,3);
  expect(check()).toEqual(before);
  g.button(2,3).onclick({ ...plain(), ctrlKey:true });
  await g.settle();
  expect(g.view.rows[2].badges[3].expanded).toBe(true);
  expect(g.view.rows[1].badges[3].expanded).toBe(true);
  expect(check()).toEqual(before);
  expect(g.process).not.toHaveBeenCalled();
});

it("V5a isolates a nested source and restores its child in a Graph Lens", async () => {
  const h = ordinaryHost();
  h.fm("C").pieces = "[[D]]";
  const g = await h.gantt();
  await g.click(0);
  await g.click(2);
  expect(g.paths()).toEqual(["A.md","C.md","B.md","C.md"]);
  await g.click(1,3);
  expect(g.paths()).toEqual(["A.md","C.md","D.md","B.md","C.md"]);
  expect(g.view.rows[4].badges[3].expanded).toBe(false);
  const graph = await h.graph();
  expect(graph.lens("A.md")?.snapshots.map((s: any) => s.path)).toEqual(["C.md","D.md"]);
  expect(graph.lens("B.md")?.snapshots.map((s: any) => s.path)).toEqual(["C.md"]);
  expect(h.writes).toHaveLength(3);
  await g.click(0);
  expect(g.paths()).toEqual(["A.md","B.md","C.md"]);
  expect(g.view.rows[2].badges[3].expanded).toBe(false);
});

it("V5a reconciles deletion, rename, native replacement and missing links without saving", async () => {
  const h = ordinaryHost(), g = await h.gantt();
  h.fm("Outside/In").deriveParentDates = true;
  await g.view.refresh();
  const inputs = () => {
    const p = g.view.previewProject, pair = p.schedules[0], tasks = p.snapshot(pair);
    return JSON.stringify([tasks,p.inputsForReview(pair,tasks).config,g.view.rows[0].lanes[0].summary]);
  };
  const before = inputs();
  await g.click(0,3);
  expect(inputs()).toEqual(before);
  expect(g.view.rows[1].lanes[0].binding).toBeUndefined();
  await g.click(0);
  expect(g.paths()).toEqual(["A.md","C.md","B.md"]);
  expect(g.view.rows[1].branch).toHaveLength(1);
  await g.click(0);
  expect(g.view.rows[1].via).toBe("Related via Parts");
  h.app.vault.getAbstractFileByPath("C.md").path = "Folder/C.md";
  Object.assign(h.fm("A"), { pieces: ["[[Folder/C]]","[[Ghost]]"], extra:[] });
  await g.view.refresh();
  expect(g.paths()).toEqual(["A.md","Folder/C.md","B.md"]);
  h.fm("A").pieces = ["[[Ghost]]"];
  await g.view.refresh();
  expect(g.paths()).toEqual(["A.md","B.md"]);
  expect(h.writes).toHaveLength(3);
  await g.click(0,3);
  await g.click(0,3);
  expect(notice).toHaveBeenCalledWith(expect.stringContaining("Missing Ghost"));
});

it("V5a marks ambiguous matches without moving, refuses stale controls and preserves the active note", async () => {
  const h = ordinaryHost(), g = await h.gantt();
  await g.click(0);
  await g.click(2);
  const stale = g.button(2,3);
  await g.view.refresh();
  stale.onclick(plain());
  await h.settle();
  expect(h.writes).toHaveLength(2);
  const original = h.app.workspace.getActiveFile();
  await g.click(2,3);
  expect(g.paths()).toEqual(["A.md","C.md","B.md","C.md"]);
  expect(notice).toHaveBeenCalledWith("C.md · 2 matches");
  expect(g.scroll.ownerDocument.activeElement).toBe(g.button(2,3));
  expect(h.app.workspace.getActiveFile()).toBe(original);
  expect(g.lines().filter((l:any) => l.classes.has("ngt-related-match"))).toHaveLength(2);
});

it("V5b follows secondary incoming hops through existing members and reopens every level", async () => {
  const h = ordinaryHost();
  h.owners[0].frontmatter.parts.push("[[C]]");
  h.fm("Parts").LinkDiscoveryDirection = "incoming";
  h.fm("A").pieces = h.fm("A").extra = [];
  h.fm("B").pieces = "[[A]]";
  h.fm("C").pieces = [];
  h.fm("C").extra = "[[B]]";
  h.fm("D").extra = "[[C]]";
  const g = await h.gantt();
  const chain = async (v: typeof g) => {
    v.button(0,3).onclick({ ...plain(), ctrlKey:true });
    await h.settle();
  };
  await chain(g);
  const reopened = await h.gantt();
  expect(reopened.paths()).toEqual(["A.md","B.md","C.md","D.md"]);
  expect(reopened.view.rows.slice(0,3).map((r:any) => r.badges[3].expanded)).toEqual([true,true,true]);
  await chain(reopened);
  expect(h.writes).toEqual(["One.md"]);
  expect((await h.gantt(1)).paths()).not.toContain("D.md");
});

it("V5b advances one Lens level per command across reopen and leaves its sibling closed", async () => {
  const h = ordinaryHost();
  h.fm("C").pieces = "[[D]]";
  h.fm("D").extra = "[[B]]";
  h.fm("B").pieces = "[[A]]";
  h.fm("A").pieces = h.fm("A").extra = [];
  let g = await h.gantt();
  await g.click(0);
  await g.click(2);
  for (const count of [1,2,3,3]) {
    g.button(1,3).onkeydown({ ...plain(), key:"Enter", metaKey:true, preventDefault() {} });
    await h.settle();
    g = await h.gantt();
    const graph = await h.graph();
    const saved = graph.view.graphState.ordinarySource([{ originNodeId:"A.md", graphPath:lensRuntimeGraphPath("Outside/In.md"),
      linkTypeId:"Outside/In.md", expanded:true }],"C.md").parent.snapshots;
    expect(saved.filter((n:any) => n.badges[g.view.rows[1].badges[3].request.property] === "expanded")).toHaveLength(count);
    expect(graph.lens("A.md")?.snapshots).toHaveLength(count + 1);
    expect(graph.lens("B.md")?.snapshots).toHaveLength(1);
    expect(g.paths().filter((p:string) => p === "D.md")).toHaveLength(1);
  }
  expect(h.writes).toHaveLength(5);
});

it("V5b reassigns a shared cyclic branch then drops the last demand", async () => {
  const h = ordinaryHost();
  h.fm("A").pieces = "[[C]]";
  h.fm("C").pieces = "[[D]]";
  h.fm("D").pieces = "[[C]]";
  const g = await h.gantt();
  g.button(0,3).onclick({ ...plain(), ctrlKey:true });
  await h.settle();
  expect(g.paths()).toEqual(["A.md","C.md","D.md","B.md"]);
  const reopen = await h.gantt();
  expect(reopen.paths()).toEqual(g.paths());
  await reopen.click(3,3);
  await reopen.click(0,3);
  expect((await h.gantt()).paths()).toEqual(["A.md","B.md","C.md","D.md"]);
  await reopen.click(1,3);
  expect((await h.gantt()).paths()).toEqual(["A.md","B.md"]);
  await reopen.click(0,3);
  expect((await h.gantt()).paths()).toEqual(["A.md","C.md","B.md"]);
});

it("V5b real Graph handler expands incoming second-property hops and repeats without a callback", async () => {
  const h = ordinaryHost();
  h.fm("Parts").LinkDiscoveryDirection = "incoming";
  h.fm("A").pieces = h.fm("A").extra = [];
  h.fm("B").pieces = "[[A]]";
  h.fm("C").pieces = [];
  h.fm("C").extra = "[[B]]";
  h.fm("D").extra = "[[C]]";
  const { engine:e } = await h.graph();
  const def = e.activeNodeBadgeLinkTypes.find((d:any) => d.definitionId === "Parts.md");
  const save = vi.fn();
  e.menuOptions.onBadgeExpansionToggled = save;
  Object.assign(e, { currentFiles:new Set(), rootFilePaths:new Set(e.nodeMap.keys()), nodeOwners:new Map(),
    ensureExpansionTargetNode: (t:any) => {
      if (!e.nodeMap.has(t.path)) e.nodeMap.set(t.path,{id:t.path,sourcePath:t.path});
      return t.path;
    }, refreshHoveredHighlightNodes:vi.fn(), reconcileCurrentFilesFromVisibleState:vi.fn(),
    getCurrentFilesAsTFiles: () => [], rebuildEdges:vi.fn() });
  for (let i=0;i<2;i++) await e.expandLinkTypeChainFromNode(h.app.vault.getAbstractFileByPath("A.md"),def,"A.md");
  expect(save).toHaveBeenCalledTimes(1);
  expect(save.mock.calls[0][6]).toEqual(["A.md","B.md","C.md"]);
});

it("V5b Graph Lens advances both branches, keeps the shared child and terminates the cycle", async () => {
  const h = ordinaryHost();
  h.fm("C").pieces = ["[[A]]","[[B]]"];
  h.fm("A").pieces = h.fm("B").pieces = "[[D]]";
  h.fm("A").extra = [];
  h.fm("D").pieces = "[[C]]";
  const g = await h.gantt();
  await g.click(0);
  const graph = await h.graph(), e = graph.engine;
  const def = e.activeNodeBadgeLinkTypes.find((d:any) => d.definitionId === "Parts.md");
  const save = vi.fn();
  const opened = graph.lens("A.md");
  if (!opened) throw new Error("Missing Lens");
  opened.container.visibleLinkTypeDefinitions = [def];
  e.menuOptions.onEmbeddedGraphRuntimeChanged = save;
  e.expandedParentRequests = new Map();
  const members = () => [...opened.container.memberIds].map(id => e.nodeMap.get(id));
  const node = (path:string) => members().find(n => n.sourcePath === path);
  const source = node("C.md");
  for (const count of [1,3,4,4]) {
    await e.expandLinkTypeChainFromNode(h.app.vault.getAbstractFileByPath("C.md"),def,source.id);
    expect(e.expandedByBadge.size).toBe(count);
  }
  expect(save).toHaveBeenCalledTimes(3);
  e.toggleEmbeddedNodeExpansion(node("A.md"),def,false);
  expect(node("D.md").embeddedOrigin.sourceNodeId).toBe("B.md");
  e.toggleEmbeddedNodeExpansion(source,def,false);
  expect(members().map(n => n.sourcePath)).toEqual(["C.md"]);
});

it("V5b rejects a definition change inside the atomic callback with no partial chain", async () => {
  const h = ordinaryHost(), g = await h.gantt();
  const process = h.app.vault.process;
  h.app.vault.process = (file:any, change:any) => {
    h.fm("Parts").property = ["other"];
    return process(file, change);
  };
  g.button(0,3).onclick({ ...plain(), ctrlKey:true });
  await h.settle();
  expect(h.writes).toEqual([]);
  expect(g.paths()).toEqual(["A.md","B.md"]);
});

it("V5b resumes after plain open in a nested Lens and skips a missing branch", async () => {
  const h = ordinaryHost();
  h.fm("D").pieces = ["[[B]]","[[Missing]]"];
  h.fm("B").pieces = "[[C]]";
  const g = await h.gantt();
  await g.click(0);
  await g.click(1);
  expect(g.paths()[2]).toBe("D.md");
  await g.click(2,3);
  const reopened = await h.gantt();
  reopened.button(2,3).onclick({ ...plain(), ctrlKey:true });
  await h.settle();
  const next = await h.gantt();
  expect(next.paths()).toEqual(["A.md","C.md","D.md","B.md"]);
  expect(next.view.rows[3].badges[3].expanded).toBe(false);
  const entries = (await h.graph()).view.graphState.listExpandedEmbeddedGraphs();
  const nested = entries[0].embeddedGraphs[0].snapshots;
  expect(nested.map((n:any) => n.path)).toEqual(["D.md","B.md"]);
  expect(nested[1].origin).toMatchObject({kind:"expansion",sourceNodeId:"D.md"});
  expect(h.writes).toHaveLength(4);
});

it("V5b refuses a colliding badge identity without falling back to plain activation", async () => {
  const h = ordinaryHost();
  h.files.push(Object.assign(new TFile(), { path:"Alias.md", basename:"Alias", extension:"md",
    frontmatter:{ o3LinkType:true, linkType:"Force Based", property:"parts", LinkDiscoveryDirection:"outgoing" } }));
  h.owners[0].frontmatter.lenses.push("[[Alias]]");
  const g = await h.gantt();
  g.button(0,3).onclick({ ...plain(), ctrlKey:true });
  await h.settle();
  expect(h.writes).toEqual([]);
  expect(g.paths()).toEqual(["A.md","B.md"]);
});

it("R2c.1 updates the existing timeline paths in place on appearance changes alone", async () => {
  const g = await inputHost();
  const def = g.note("Blocks.md");
  Object.assign(def.frontmatter, { ganttRole: "blockedAnd", PointerDirection: "incoming" });
  g.note("A.md").frontmatter.blocks = ["[[B]]"];
  g.changed(def);
  await g.settle();
  const paths = () => g.scroll.children[0].children.find((el: any) => el.cls === "ngt-connections").children;
  const [line, head, hit] = paths();
  const writes = g.process.mock.calls.length;
  Object.assign(def.frontmatter, { linkLineType: "dotted", linkLineThickness: 4, linkArrowheadSize: 150 });
  g.changed(def);
  await g.settle();
  expect(paths()[0]).toBe(line);
  expect(line.attr).toMatchObject({ "stroke-width": "4", "stroke-dasharray": "1 4" });
  expect(head.attr.d).toContain("l-12 -7.5");
  expect(hit.attr.d).toBe(line.attr.d);
  expect(g.process.mock.calls).toHaveLength(writes);
});

it("R4d.2 keeps badges on the preferred lane through reorder and falls back without mappings", async () => {
  const h = ordinaryHost();
  addSchedules(h);
  h.fm("One").ganttBadgeSchedule = "[[Recorded.md]]";
  const g = await h.gantt();
  for (const [ids, expected] of [[["Planned","Recorded"],"Recorded.md"],[["Recorded","Planned"],"Recorded.md"],[["Planned"],"Planned.md"],[[],"none"]] as const) {
    h.fm("One").ganttSchedules = ids.map(id => "[[" + id + "]]");
    await g.view.refresh();
    const lines = timelineLayout(g.view.rows,100,1).lines.filter(l => l.row.badges?.length);
    expect(new Set(lines.map(l => l.lane?.schedule))).toEqual(new Set([expected]));
  }
});

it.each([32,48,72])("R4d.2 targets %i pixels and compresses tight chains", spacing => {
  const rows = ["L","A","B","R"].map(path => ({ path, ...rowDates({}) }));
  Object.assign(rows[0], { start: 0, end: 10 });
  Object.assign(rows[3], { end: 40 });
  const edges = ["LA","AB","BR"].map(([source,dependent]) => ({source,dependent}));
  expect(placedRanges(rows,edges.slice(0,2),0,2,spacing)[1]?.start).toBe(10 + spacing / 2);
  expect(placedRanges(rows,edges,0,2,spacing).slice(1,3).map(r => Math.round(r!.start))).toEqual([20,30]);
});

it("R2c.3 refreshes the lane matrix by identity without changing badge assignment or storage", async () => {
  const h = ordinaryHost();
  addSchedules(h);
  h.fm("Out").key = "Parts";
  h.fm("Out").property = "pieces";
  h.fm("Parts").LinkDiscoveryDirection = "both";
  const g = await h.gantt();
  const lanes = () => g.view.rows[0].connections?.map((e: any) => e.schedule) ?? [];
  const change = async (id: string, value: unknown) => {
    h.fm(id).preferredLinkTypes = value;
    h.changed(h.app.vault.getAbstractFileByPath(id + ".md"));
    await h.settle();
  };
  const warnings = [...g.view.rows.warnings];
  expect(lanes()).toEqual(["Planned.md", "Recorded.md"]);
  await change("Recorded", ["[[Out]]", "[[Missing]]", ["[[Parts]]"], "[[Parts]]", "[[Parts]]"]);
  expect(lanes()).toEqual(["Planned.md", "Recorded.md"]);
  expect(g.view.rows.warnings).toEqual(warnings);
  await change("Planned", ["[[Parts]]"]);
  expect(lanes()).toEqual(["Planned.md", "Recorded.md"]);
  const a = g.view.rows[0], b = g.view.rows[1];
  expect(a.badges.filter((badge: any) => badge.definition.definitionId === "Parts.md"))
    .toMatchObject([{ schedule: "Planned.md" }]);
  expect(timelineLayout(g.view.rows, 100, 1).edges).toEqual(lanes().map((schedule: string) =>
    expect.objectContaining({ source: displayKey(b.occurrence, schedule), dependent: displayKey(a.occurrence, schedule) })));
  expect(a.connections.every((e: any) => !e.remove)).toBe(true);
  await change("Planned", []);
  h.fm("One").ganttSchedules = ["[[Planned]]"];
  await g.view.refresh();
  expect(lanes()).toEqual(["Planned.md"]);
  h.fm("One").ganttSchedules = ["[[Recorded]]", "[[Planned]]"];
  await change("Recorded", []);
  expect(lanes()).toEqual(["Recorded.md", "Planned.md"]);
  h.fm("One").lenses.pop();
  await g.view.refresh();
  expect(lanes()).toEqual([]);
  expect(h.fm("A").pieces).toEqual(["[[B]]", "[[C]]"]);
  expect(h.writes).toEqual([]);
});

it("R2c.2 matches incoming and both by branch, skips ties and preserves reciprocal links", () => {
  for (const linkDiscoveryDirection of ["incoming", "both", "outgoing"]) {
    const def: any = { definitionId: "Parts", semantic: "link", properties: ["parts"], linkDiscoveryDirection,
      isValid: true, isSupportedLinkType: true };
    const make = (path: string, occurrence: string, parent: string): any =>
      ({ path, occurrence, branch: [{ path: parent, definition: def }] });
    const rows = [make("A","a1","X"),make("A","a2","Y"),make("A","a3","Z"),
      make("B","b1","X"),make("B","b2","Y"),make("B","b3","Z"),make("B","b4","Z")];
    projectConnections(rows, [def], row => row.path === "A" ? ["B","B"] : ["A"]);
    expect(rows.map(r => r.connections?.map((e: any) => e.source))).toEqual(
      [["b1"],["b2"],undefined,["a1"],["a2"],["a3"],["a3"]]);
  }
});

it("R2c.2 isolates undated placement, blockers and previews with a Lens child and real dependency", async () => {
  const g = await inputHost();
  Object.assign(g.note("Blocks.md").frontmatter, { ganttRole: "blockedAnd", useForScheduling: true });
  g.note("A.md").frontmatter.blocks = "[[B]]";
  g.note("One.md").frontmatter.parts = ["[[A]]", "[[B]]"];
  await g.view.refresh();
  await g.click(0);
  const read = () => {
    const rows = g.view.rows;
    return { ranges: timelineLayout(rows, 100000000, 1).lines.map(l => l.range),
      tasks: rows.snapshot(rows.schedules[0]), previews: rows.map((row: any) => row.preview) };
  };
  const before = read();
  const writes = g.writes.length;
  g.files.push(Object.assign(new TFile(), { path: "Parts.md", basename: "Parts", extension: "md",
    frontmatter: { o3LinkType: true, linkType: "Force Based", property: "parent", LinkDiscoveryDirection: "incoming" } }));
  g.note("One.md").frontmatter.lenses.push("[[Parts]]");
  await g.view.refresh();
  const child = g.view.rows.find((row: any) => row.branch.length && row.path === "C.md");
  expect(child.connections.map((e: any) => e.linked).sort()).toEqual(["A.md", "B.md"]);
  expect(g.view.rows[0].connections[0].definition.ganttRole).toBe("blockedAnd");
  expect(read()).toEqual(before);
  expect(g.writes).toHaveLength(writes);
  expect(g.process).not.toHaveBeenCalled();
});
it("R2c.3 ignores legacy fields while retaining Schedule diagnostics", () => {
  const h = ordinaryHost();
  addSchedules(h);
  h.fm("One").ganttSchedules.push("[[Missing]]");
  const read = () => schedules(h.app, h.owners[0], { graphPropertyKeys: DEFAULT_GRAPH_PROPERTY_KEYS,
    noteTypeIdentifiers: DEFAULT_NOTE_TYPE_IDENTIFIERS });
  const before = read();
  expect([...before.warnings].join(" ")).toContain("ambiguous Schedule [[Missing]]");
  for (const value of ["[[Parts]]", null, 3, { invalid: true }, [["[[Missing]]"]], ["[[Parts]]"]]) {
    h.fm("Recorded").preferredLinkTypes = value;
    expect(read()).toMatchObject({ lanes: before.lanes, warnings: before.warnings });
  }
});

it("R2c.3 intersects displayed IDs once even with missing, duplicated or reordered same-label lanes", () => {
  const def: any = { definitionId: "Parts", semantic: "link", properties: ["parts"],
    linkDiscoveryDirection: "outgoing", isValid: true, isSupportedLinkType: true };
  const make = (path: string, ids?: string[]): any => ({ path, occurrence: path, branch: [],
    lanes: ids?.map(schedule => ({ schedule, name: "same" })) });
  const draw = (left?: string[], right?: string[]) => {
    const a = make("A", left);
    projectConnections([a, make("B", right)], [def], row => row.path === "A" ? ["B"] : []);
    return a.connections?.map((e: any) => e.schedule) ?? [];
  };
  expect(draw()).toEqual([""]);
  expect(draw(["P", "R", "P"], ["P"])).toEqual(["P"]);
  expect(draw(["R", "P"], ["P", "R"])).toEqual(["R", "P"]);
  expect(draw(["R"], ["P"])).toEqual([]);
});

it("R2f.1 local milestone link-only drag latches, toggles twice and ignores misses and interruptions", async () => {
  vi.setSystemTime(new Date("2026-03-01T12:00"));
  const g = await inputHost(), t = g.view.timeline;
  const redraw = vi.spyOn(t, "redrawRails"), preview = vi.spyOn(t.dates, "preview"), save = vi.spyOn(t.dates, "save");
  const source = g.note(g.paths()[2]), before = JSON.stringify(source.frontmatter);
  for (const mode of ["miss", "Escape", "cancel", "blur", "schedule", "stale", "add", "remove"]) {
    const line = g.lines()[0], bar = g.lines()[2].children[2];
    const remap = mode === "remove";
    g.view.settings().freezeGraphKey = remap ? "k" : "alt";
    if (remap) {
      expect(bar.draggable).toBe(true);
      g.key("k");
    }
    const send = pointerSequence(bar, line, undefined, !remap);
    expect(bar.draggable).toBe(false);
    g.view.handlers.keyup({ key: remap ? "k" : "Alt" });
    line.closest = (s: string) => s.includes("ngt-row") ? line : null;
    send("pointermove");
    expect(t.dropReveal).toBe(false);
    if (mode === "miss") { send("pointerup"); continue; }
    const strip = [...line.children].reverse().find((c: any) => c.cls === "ngt-badges ngt-local-links");
    expect(strip).toBeUndefined();
    const button = g.button(0, 3);
    button.closest = (s: string) => s.includes("ngt-row") ? line : button;
    bar.ownerDocument.elementFromPoint = () => button;
    send("pointermove");
    expect(button.classes.has("ngt-drop-target")).toBe(true);
    if (mode === "Escape") send("keydown");
    if (mode === "cancel") send("pointercancel");
    if (mode === "blur") g.view.handlers.blur();
    const lanes = t.rows[0].lanes;
    if (mode === "schedule") lanes[0].schedule += "-changed";
    if (mode === "stale") g.changed(source);
    send("pointerup");
    send("pointerup");
    await g.settle();
    if (mode === "schedule") lanes[0].schedule = lanes[0].schedule.replace("-changed", "");
    expect(g.process).toHaveBeenCalledTimes(mode === "add" ? 1 : remap ? 2 : 0);
    expect(!!g.note("A.md").frontmatter.blocks).toBe(mode === "add");
    if (mode === "add") { g.changed(g.note("A.md")); await g.settle(); }
  }
  expect(JSON.stringify(source.frontmatter)).toBe(before);
  for (const fn of [preview, save, redraw]) expect(fn).not.toHaveBeenCalled();
});

it.each([
  ["2026-03-02T09:15", "2026-03-02T12:45", 22, "2026-03-02T21:15:00", "2026-03-03T00:45:00", "Daily"],
  ["2026-03-02", "2026-03-04", -44, "2026-03-01", "2026-03-03", "Daily"],
  ["2026-03-02T09:15", "2026-03-02T09:15", 44, "2026-03-03T09:15:00", "2026-03-03T09:15:00", "Daily"],
  ["1900-03-02", "2026-03-04", 44, "1900-03-03", "2026-03-05", "Daily"],
  ["2026-03-02", "2026-03-02", 44, "2026-03-02T01:00:00", "2026-03-03T01:00:00", "Hourly"],
  ["2026-03-02", "2026-03-04", -28 * 108 * 12 / 365.2425, "2026-02-02", "2026-02-04", "Monthly"]
] as const)("R2f.2 moves Planned %s to %s as one edit", async (dateStart, dateEnd, dx, start, end, zoom = "Daily") => {
  vi.setSystemTime(new Date("2026-03-01T12:00"));
  const g = await inputHost(), t = g.view.timeline, sc = g.scroll;
  addSchedules(g);
  Object.assign(g.note("D.md").frontmatter, { dateStart, dateEnd, scheduled: "2026-03-01", completed: "2026-03-05" });
  t.position = { zoom, top: 0, time: Date.parse("2026-03-02T00:00Z") / 1000 };
  await g.view.refresh();
  const line = g.lines()[6], bar = line.children.find((el: any) => el.dataset.moveBar);
  expect(bar.draggable).toBe(false);
  if (dateStart.startsWith("1900")) expect(line.children.filter((c: any) => c.cls === "ngt-grip")).toHaveLength(1);
  const h = t.handles, save = h.host.save = vi.fn<DateHost["save"]>(async () => {});
  h.select([...h.grips.keys()].slice(0, 3));
  const e = (x: number) => ({ target: bar, pointerId: 7, button: 0, clientX: x, clientY: 100,
    preventDefault() {}, stopPropagation() {} });
  sc.ownerDocument.elementFromPoint = () => line;
  line.closest = (s: string) => s.includes("ngt-row") ? line : null;
  bar.onpointerdown(e(333));
  sc.scrollLeft += 5;
  sc.onpointermove(e(333 + dx - 5));
  const other = g.lines()[7];
  g.key();
  g.view.handlers.keyup({ key: "b" });
  expect(g.lines()[7]).toBe(other);
  expect(save).not.toHaveBeenCalled();
  sc.listeners.get("pointerup")(e(333 + dx - 5));
  expect(save).toHaveBeenCalledOnce();
  expect(save.mock.calls[0][0].map((c: any) => [c.grip.binding.pair.id, c.grip.side, c.value]))
    .toEqual([["Planned.md", "start", start], ["Planned.md", "end", end]]);
  expect(h.selected.size).toBe(3);
});

it("R2f.2 cancels invalid moves and alternates move, Freeze miss and move", async () => {
  vi.setSystemTime(new Date("2026-03-01T12:00"));
  const g = await inputHost(), t = g.view.timeline, sc = g.scroll, h = t.handles;
  const line = g.lines()[3], bar = line.children[2], save = h.host.save = vi.fn<DateHost["save"]>(async () => {});
  const e = (clientX = 100) => ({ target: sc, pointerId: 1, button: 0, clientX, clientY: 100,
    preventDefault() {}, stopPropagation() {} });
  const drag = () => {
    line.closest = (s: string) => s.includes("ngt-row") ? line : null;
    sc.ownerDocument.elementFromPoint = () => line;
    bar.onpointerdown(e());
    sc.onpointermove(e(144));
    t.freeze(true);
    expect(h.status.textContent).toContain("Link");
    t.freeze(false);
  };
  const key = (key: string, up = false) => h[up ? "up" : "onKey"]({ ...e(), key });
  sc.ownerDocument.body = element();
  sc.ownerDocument.elementFromPoint = () => line;
  for (const clientY of [100, 120]) {
    bar.onpointerdown(e());
    sc.onpointermove({ ...e(), clientY });
    sc.listeners.get("pointerup")({ ...e(), clientY });
    expect(save).not.toHaveBeenCalled();
  }
  for (const mode of ["lost", "Escape", "cancel", "blur", "origin", "lane", "badge", "invalid", "stale", "inactive"]) {
    drag();
    if (mode === "lost") sc.onlostpointercapture(e());
    if (mode === "Escape") key("Escape");
    if (mode === "cancel") sc.listeners.get("pointercancel")(e());
    if (mode === "blur") h.blur();
    if (mode === "origin") sc.onpointermove(e());
    if (mode === "lane") sc.ownerDocument.elementFromPoint = () => g.lines()[0];
    if (mode === "badge") sc.ownerDocument.elementFromPoint = () => ({ closest: (s: string) => s.includes("ngt-row") ? line : bar });
    if (mode === "invalid") { key("r"); key("Shift"); }
    if (mode === "stale") g.view.settings().ganttBarKey = "v";
    if (mode === "inactive") vi.spyOn(h.host, "active").mockReturnValueOnce(false);
    sc.listeners.get("pointerup")?.(e(mode === "origin" ? 100 : 144));
    delete g.view.settings().ganttBarKey;
    expect(h.movingBar).toBe(false);
    expect(save).not.toHaveBeenCalled();
  }
  Object.assign(g.view.settings(), { ganttMode: "bars", ganttBarKey: "v" });
  drag();
  expect(h.status.textContent).toContain("Move bars");
  key("v");
  expect(h.status.textContent).toContain("Edit only");
  key("v", true);
  expect(h.status.textContent).toContain("Move bars");
  key("Escape");
  bar.onpointerdown({ ...e(), altKey: true });
  sc.onpointermove({ ...e(144), altKey: true });
  sc.listeners.get("pointerup")({ ...e(144), altKey: true });
  expect(bar.draggable).toBe(false);
  expect(g.process).not.toHaveBeenCalled();
  key("v");
  h.trackFocus({ type: "pointerdown", target: bar });
  drag();
  expect(h.status.textContent).toContain("Edit only");
  sc.listeners.get("pointerup")(e(144));
  expect(save).toHaveBeenCalledOnce();
});

it("R2f.2 previews conflict resolution, then releases R for an edit-only paired save", async () => {
  vi.setSystemTime(new Date("2026-03-01T12:00"));
  const g = await inputHost(), t = g.view.timeline, sc = g.scroll;
  addSchedules(g);
  Object.assign(g.note("Blocks.md").frontmatter, { ganttRole: "blockedAnd", useForScheduling: true });
  Object.assign(g.note("A.md").frontmatter, { dateStart: "2026-03-01", dateEnd: "2026-03-05" });
  const data = g.note("D.md").frontmatter;
  Object.assign(data, { blocks: "[[A]]", scheduled: "2026-03-03", completed: "2026-03-09" });
  const read = g.app.vault.read;
  g.app.vault.read = async (file: any) => file.extension === "base" ? read(file)
    : "---\n" + JSON.stringify(file.frontmatter) + "\n---\nBody";
  await g.view.refresh();
  const save = vi.spyOn(t.dates, "save");
  const e = (clientX: number) => ({ target: sc, pointerId: 7, button: 0, clientX, clientY: 100,
    preventDefault() {}, stopPropagation() {} });
  for (const stale of [true, false]) {
    const line = g.lines()[6], bar = line.children.find((el: any) => el.dataset.moveBar);
    line.closest = (s: string) => s.includes("ngt-row") ? line : null;
    sc.ownerDocument.elementFromPoint = () => line;
    bar.onpointerdown(e(100));
    sc.onpointermove(e(144));
    t.handles.onKey({ ...e(144), key: "r" });
    expect(t.handles.status.textContent).toContain("A.md · dateEnd 2026-03-01 · Blocker finish");
    t.handles.up({ key: "r" });
    if (stale) data.dateEnd = "2026-03-07";
    sc.listeners.get("pointerup")(e(144));
    if (stale) {
      await expect(save.mock.results[0].value).rejects.toThrow();
      expect(g.process).not.toHaveBeenCalled();
      data.dateEnd = "2026-03-02";
      await g.view.refresh();
    } else await save.mock.results[1].value;
  }
  expect(g.process).toHaveBeenCalledOnce();
  expect(g.note("A.md").frontmatter.dateEnd).toBe("2026-03-05");
  expect(data).toMatchObject({ dateStart: "2026-03-02", dateEnd: "2026-03-03", scheduled: "2026-03-03", completed: "2026-03-09" });
});

async function liveBar(remap = false, temporary = true) {
  vi.setSystemTime(new Date("2026-03-01T12:00"));
  const g = await inputHost(), t = g.view.timeline, sc = g.scroll, h = t.handles;
  const freeze = remap ? "k" : "Alt";
  Object.assign(g.view.settings(), { freezeGraphKey: freeze.toLowerCase(), ganttStartKey: remap ? "v" : "r" });
  Object.assign(g.note("D.md").frontmatter, { dateStart: "2026-03-02T09:15", dateEnd: "2026-03-02T12:45" });
  await g.view.refresh();
  if (temporary) g.markTemporaryBlocks();
  const doc = sc.ownerDocument;
  doc.body = element();
  const save = h.host.save = vi.fn<DateHost["save"]>(async () => {});
  let held = false;
  const event = (clientX = 100) => ({ target: sc, pointerId: 7, button: 0, clientX, clientY: 100,
    preventDefault() {}, stopPropagation() {}, altKey: held && !remap });
  const key = (key: string, up = false) => {
    if (key === freeze) held = !up;
    const type = up ? "keyup" : "keydown";
    const e = { ...event(), key };
    doc.defaultView.keys.get(type)(e);
    g.view.handlers[type](e);
  };
  const over = (el: any) => { doc.elementFromPoint = () => el; };
  const start = (link = false) => {
    const source = g.lines()[3], target = g.lines()[0], bar = source.children[2];
    for (const line of [source, target]) line.closest = (s: string) => s.includes("ngt-row") ? line : null;
    over(source);
    if (link) key(freeze);
    bar.onpointerdown({ ...event(), target: bar });
    return { source, target, bar };
  };
  const move = (x = 144) => sc.onpointermove(event(x));
  const drop = (x = 144) => sc.listeners.get("pointerup")?.(event(x));
  const railBlocks = (line: any) => {
    const rail = line.children.find((child: any) => child.cls === "ngt-badge-rail");
    const blocks = rail.children.flatMap((group: any) => group.children)
      .filter((button: any) => button.dataset.definitionId === "Blocks.md");
    expect(blocks).toHaveLength(1);
    return blocks[0];
  };
  const badge = (line: any, existing = false) => {
    const strip = [...line.children].reverse().find((c: any) => c.cls === "ngt-badges ngt-local-links");
    if (!existing) expect(strip).toBeDefined();
    const button = existing ? railBlocks(line) : strip.children.find((c: any) => c.dataset.definitionId === "Blocks.md");
    expect(button).toBeDefined();
    button.closest = (s: string) => s.includes("ngt-row") ? line : button;
    over(button);
    move();
    expect(button.classes.has("ngt-drop-target")).toBe(true);
    return button;
  };
  return { g, t, sc, h, save, key, over, start, move, drop, badge, railBlocks, freeze };
}

it("R2f.3 targets the permanent Blocks project badge without a local strip", async () => {
  const { g, save, start, over, move, badge, drop } = await liveBar(false, false);
  const { target } = start(true);
  over(target);
  move();
  expect(target.children.some((c: any) => c.cls === "ngt-badges ngt-local-links")).toBe(false);
  const button = badge(target, true);
  drop();
  expect(button.classes.has("ngt-drop-target")).toBe(false);
  await g.settle();
  expect(g.process).toHaveBeenCalledOnce();
  expect([g.note("A.md").frontmatter.blocks].flat()).toEqual(["[[D]]"]);
  expect(save).not.toHaveBeenCalled();
});

it.each([false, true])("R2f.3 switches a single move to a link and toggles exactly once · remap %s", async remap => {
  const { g, h, save, key, over, start, move, drop, badge, freeze } = await liveBar(remap);
  for (const remove of [false, true]) {
    const { target, bar } = start();
    move();
    expect(h.status.textContent).toContain("Edit only");
    key(freeze);
    expect(h.status.textContent).toContain("Link");
    over(target);
    move();
    const button = badge(target, remove);
    drop();
    drop();
    key(freeze, true);
    expect(button.classes.has("ngt-drop-target")).toBe(false);
    expect(bar.draggable).toBe(false);
    expect(h.movingBar).toBe(false);
    await g.settle();
    expect(g.process).toHaveBeenCalledTimes(remove ? 2 : 1);
    expect(!!g.note("A.md").frontmatter.blocks).toBe(!remove);
    if (!remove) { g.changed(g.note("A.md")); await g.settle(); }
  }
  expect(save).not.toHaveBeenCalled();
});

it.each([false, true])("R2f.3 resumes the original offset with current stationary keys · remap %s", async remap => {
  const { g, t, sc, h, save, key, start, move, drop, freeze } = await liveBar(remap);
  const redraw = t.redrawConnections = vi.fn();
  const { bar, source } = start(true);
  const grips = source.children.filter((c: any) => c.cls === "ngt-grip");
  const visuals = [h.status, bar, ...grips];
  expect(source.dataset.hasGrip).toBe("true");
  expect(visuals.every(el => el.classes.has("ngt-drag-through"))).toBe(true);
  const clear = [bar, ...grips].map(el => vi.spyOn(el.style, "removeProperty"));
  key(freeze, true);
  key("Shift");
  key(freeze);
  sc.scrollLeft += 10;
  move(134);
  key("Shift", true);
  key(remap ? "v" : "r");
  key("g");
  expect(h.status.textContent).toContain("Link");
  key(freeze, true);
  expect(h.status.textContent).toContain("Move start dates");
  expect(h.status.textContent).toContain("Exact alignment");
  redraw.mockClear();
  clear.forEach(fn => fn.mockClear());
  key(freeze);
  expect(redraw).toHaveBeenCalled();
  clear.forEach(fn => expect(fn).toHaveBeenCalledWith("translate"));
  key("g", true);
  key(freeze, true);
  expect(h.status.textContent).not.toContain("Exact alignment");
  drop(134);
  expect(visuals.some(el => el.classes.has("ngt-drag-through"))).toBe(false);
  expect(save).toHaveBeenCalledOnce();
  expect(save.mock.calls[0][0].map((c: any) => c.value)).toEqual(["2026-03-03T09:15:00", "2026-03-03T12:45:00"]);
  expect(save.mock.calls[0][1]?.options.bars).toBe(false);
  expect(g.process).not.toHaveBeenCalled();
});

it("R2f.3 rejects vanished targets, wrong lanes and interrupted links without replay", async () => {
  const { g, sc, h, save, key, over, start, move, drop, badge, freeze } = await liveBar();
  for (const mode of ["zero", "badge", "lane", "miss", "Escape", "cancel", "lost", "blur", "inactive", "stale"]) {
    const { source, target } = start();
    key(freeze);
    if (mode === "zero") { key(freeze, true); drop(100); continue; }
    over(target);
    move();
    const button = badge(target);
    if (mode === "lane" || mode === "badge") {
      if (mode === "lane") { over(target); move(); }
      key(freeze, true);
      expect(h.status.textContent).toContain("Return");
      over(source);
    }
    if (mode === "miss") over(source);
    if (mode === "Escape") key("Escape");
    if (mode === "cancel") sc.listeners.get("pointercancel")({ pointerId: 7 });
    if (mode === "lost") sc.onlostpointercapture({ pointerId: 7 });
    if (mode === "blur") g.view.handlers.blur();
    if (mode === "inactive") vi.spyOn(h.host, "active").mockReturnValueOnce(false);
    if (mode === "stale") g.changed(g.note("D.md"));
    drop();
    key(freeze, true);
    expect(button.classes.has("ngt-drop-target")).toBe(false);
    expect(h.movingBar).toBe(false);
    expect([h.status, ...source.children].some(el => el.classes.has("ngt-drag-through"))).toBe(false);
    expect(h.status.dataset.preview).toBeUndefined();
  }
  await g.settle();
  expect(save).not.toHaveBeenCalled();
  expect(g.process).not.toHaveBeenCalled();
});

it("R2f.3 requires fresh movement off a removed badge and releases capture for the next drag", async () => {
  const { g, h, sc, save, key, over, start, move, drop, badge, freeze } = await liveBar();
  const capture = vi.spyOn(sc, "setPointerCapture");
  const { source, target, bar } = start(true);
  over(target);
  move();
  const button = badge(target);
  const strip = target.children.find((el: any) => el.cls === "ngt-badges ngt-local-links");
  const remove = vi.spyOn(strip, "remove");
  key(freeze, true);
  expect(remove).toHaveBeenCalledOnce();
  expect(button.classes.has("ngt-drop-target")).toBe(false);
  over(source);
  move();
  expect(h.status.textContent).toContain("Return");
  move(145);
  expect(h.status.textContent).toContain("Edit only");
  expect(capture).toHaveBeenCalledOnce();
  drop(145);
  await g.settle();
  expect(start().bar).toBe(bar);
  move();
  key(freeze);
  drop();
  key(freeze, true);
  expect(capture).toHaveBeenCalledTimes(2);
  expect(save).toHaveBeenCalledOnce();
  expect(g.process).not.toHaveBeenCalled();
});

it.each([false, true])("R2f.4 preserves a stationary paired move across reveal · held first %s", async first => {
  const { g, t, h, save, key, start, move, drop } = await liveBar(false);
  g.view.settings().showAllLinkTypeBadgesKey = "j";
  const render = vi.spyOn(t, "render");
  if (first) key("j");
  const { source } = start();
  move();
  const preview = h.status.textContent;
  if (!first) key("j");
  key("j", true);
  const box = g.scroll.ownerDocument.body.children.find((c: any) => c.cls === "ngt-date-readout");
  expect(box.children.slice(1, 3).map((c: any) => c.textContent)).toEqual(["Start  2026-03-03 09:15", "End  2026-03-03 12:45"]);
  expect(box.hidden).toBe(false);
  expect(h.movingBar).toBe(true);
  expect(g.lines()[3]).toBe(source);
  expect(h.status.textContent).toBe(preview);
  expect(render).not.toHaveBeenCalled();
  expect(save).not.toHaveBeenCalled();
  drop();
  expect(save).toHaveBeenCalledOnce();
  expect(save.mock.calls[0][0].map((c: any) => c.value)).toEqual(["2026-03-03T09:15:00", "2026-03-03T12:45:00"]);
});

it("R2f.4 keeps endpoint selection and recalculation until release", async () => {
  const { g, h, save, key } = await liveBar();
  const grip = g.lines()[3].children.filter((el: any) => el.cls === "ngt-grip").at(-1);
  const event = (clientX: number) => ({ target: grip, pointerId: 7, button: 0, clientX, clientY: 100,
    preventDefault() {}, stopPropagation() {} });
  grip.onpointerdown(event(100));
  grip.onpointermove(event(144));
  key("r");
  const selection = [...h.selected], preview = h.status.textContent;
  expect(preview).toContain("Move start dates");
  key("b");
  key("b", true);
  expect([...h.selected]).toEqual(selection);
  expect(h.status.textContent).toBe(preview);
  expect(save).not.toHaveBeenCalled();
  grip.listeners.get("pointerup")(event(144));
  expect(save).toHaveBeenCalledOnce();
});

it.each([false, true])("R2f.4 discards a lost link highlight and requires fresh targeting · retarget %s", async retarget => {
  const { g, save, key, over, start, move, drop, badge, railBlocks } = await liveBar(true);
  const { target } = start(true);
  over(target);
  move();
  const old = badge(target);
  over(target);
  key("b");
  expect(old.classes.has("ngt-drop-target")).toBe(false);
  expect(target.children.some((c: any) => c.cls === "ngt-badges ngt-local-links")).toBe(false);
  const shown = railBlocks(target);
  shown.closest = (s: string) => s.includes("ngt-row") ? target : shown;
  over(shown);
  move();
  expect(shown.classes.has("ngt-drop-target")).toBe(true);
  over(target);
  key("b", true);
  expect(shown.classes.has("ngt-drop-target")).toBe(false);
  key("b");
  if (retarget) badge(target, true);
  drop();
  await g.settle();
  expect(g.process).toHaveBeenCalledTimes(retarget ? 1 : 0);
  expect(save).not.toHaveBeenCalled();
});

it.each([false, true])("R2f.4 preserves only surviving badge sources · temporary %s", async temporary => {
  const g = await inputHost(true);
  g.key();
  const button = g.button(0, temporary ? 3 : 0), target = g.lines()[1].children[2];
  button.focus();
  const send = pointerSequence(button, target);
  send("pointermove");
  expect(target.classes.has("ng-badge-target")).toBe(true);
  g.view.handlers.keyup({ key: "b" });
  expect(target.classes.has("ng-badge-target")).toBe(!temporary);
  expect(g.scroll.ownerDocument.activeElement).toBe(temporary ? g.scroll : button);
  send("pointerup");
  send("pointerup");
  await g.settle();
  expect(g.process).toHaveBeenCalledTimes(temporary ? 0 : 1);
  expect(g.dialog).not.toHaveBeenCalled();
});

it.each(["Escape", "pane", "blur"])("R2f.4 cancels a surviving badge on %s", async mode => {
  const g = await inputHost();
  const target = g.lines()[1].children[2];
  const send = pointerSequence(g.button(0), target);
  send("pointermove");
  g.key();
  expect(target.classes.has("ng-badge-target")).toBe(true);
  if (mode === "pane") g.leavePane();
  else if (mode === "blur") g.view.handlers.blur();
  else g.key("Escape");
  expect(target.classes.has("ng-badge-target")).toBe(false);
  send("pointerup");
  await g.settle();
  expect(g.process).not.toHaveBeenCalled();
});

it("R2g.2 switches stationary bar geometry, guide and readout through Freeze and free release", async () => {
  const { sc, h, save, key, start, move, drop, freeze } = await liveBar();
  const { bar } = start();
  const paint = vi.spyOn(bar.style, "setProperty");
  const find = (cls: string) => sc.ownerDocument.body.children.find((c: any) => c.cls === cls);
  move(106);
  move(102);
  expect(h.status.textContent).toContain("10:15:00");
  move(121);
  const guide = find("ngt-grid-guide"), box = find("ngt-date-readout");
  expect(guide.hidden).toBe(false);
  expect(box.children[2].textContent).toContain("00:00");
  key("Shift");
  key("n");
  expect(guide.hidden).toBe(true);
  expect(box.children[3].textContent).toContain("Free");
  expect(paint).toHaveBeenLastCalledWith("translate", 41236 * (44 / 86400) + "px");
  key("n", true);
  expect(guide.hidden).toBe(false);
  key(freeze);
  expect(guide.hidden).toBe(true);
  key("n");
  key(freeze, true);
  expect(h.status.textContent).toContain("Free");
  expect(h.status.textContent).toContain("Move bars");
  expect(save).not.toHaveBeenCalled();
  const end = box.children[2].textContent;
  drop(121);
  expect(save).toHaveBeenCalledOnce();
  expect(end).toBe("End  " + save.mock.calls[0][0][1].value?.replace("T", " "));
  expect(find("ngt-grid-guide")).toBeUndefined();
});

it("R2g.2 remaps free movement on a handle and clears it on blur", async () => {
  const { g, h, save, key } = await liveBar();
  g.view.settings().ganttFreeKey = "x";
  const grip = g.lines()[3].children.filter((el: any) => el.cls === "ngt-grip").at(-1);
  const event = (clientX: number) => ({ target: grip, pointerId: 7, button: 0, clientX, clientY: 100,
    preventDefault() {}, stopPropagation() {} });
  const drag = () => { grip.onpointerdown(event(100)); grip.onpointermove(event(121)); };
  key("x");
  drag();
  expect(h.status.textContent).toContain("Free");
  h.blur();
  drag();
  expect(h.status.textContent).toContain("End →");
  key("x");
  expect(h.status.textContent).toContain("Free");
  key("x", true);
  expect(h.status.textContent).toContain("End →");
  expect(save).not.toHaveBeenCalled();
  grip.listeners.get("pointerup")(event(121));
  expect(save.mock.calls[0][0][0].value).toBe("2026-03-03T00:00:00");
});

it.each(["save", "replace", "scroll", "Escape"])("R2g.3 visible milestone, one preview and guarded release · %s", async mode => {
  const { g, t, sc, h, save, key, start, move, drop, freeze } = await liveBar();
  for (const path of ["A.md", "B.md"]) g.note(path).frontmatter.dateEnd = "2026-03-02T19:20:17";
  await g.view.refresh();
  const refs = t.references.filter((r: any) => r.path < "C.md");
  expect(refs).toHaveLength(2);
  let top = 250;
  for (const r of refs) r.line.getBoundingClientRect = () => ({ top, height: 60 });
  const preview = vi.spyOn(h, "preview");
  start();
  move(112);
  expect(preview).toHaveBeenCalledOnce();
  expect(h.status.textContent).toContain("End → A · End · 2026-03-02 19:20:17");
  key("Shift");
  key("n");
  expect(h.status.textContent).toContain("Free");
  key("n", true);
  key(freeze);
  key(freeze, true);
  expect(h.status.textContent).toContain("A · End");
  expect(save).not.toHaveBeenCalled();
  if (mode === "replace") refs[0].line.isConnected = false;
  if (mode === "scroll") {
    top = -100;
    sc.listeners.get("scroll")();
    expect(h.status.textContent).not.toContain("A · End");
    key("Escape");
  }
  if (mode === "Escape") key("Escape");
  drop(112);
  expect(save).toHaveBeenCalledTimes(mode === "save" ? 1 : 0);
  if (mode === "save") expect(save.mock.calls[0][0].map((c: any) => [c.grip.path, c.value])).toEqual([
    ["D.md", "2026-03-02T15:50:17"], ["D.md", "2026-03-02T19:20:17"]]);
});

it("R2g.3 grabs Planned only, deduplicates visible Lens children and clips each saved side", async () => {
  const { g, t, sc, h, save } = await liveBar();
  addSchedules(g);
  Object.assign(g.note("C.md").frontmatter, { dateStart: "2026-02-01", dateEnd: "2026-03-02T19:20:17",
    completed: "2026-03-02T19:17:43" });
  await g.view.refresh();
  await g.click(0);
  expect(g.paths().filter((p: string) => p === "C.md")).toHaveLength(2);
  const copies = t.references.filter((r: any) => r.path === "C.md");
  expect(copies).toHaveLength(4);
  for (const r of copies) r.line.getBoundingClientRect = () => ({ top: 250, height: 50 });
  const lead: any = [...h.grips.values()].find((r: any) => r.path === "D.md" && r.side === "end" && r.binding.pair.name === "Planned");
  const targets = () => t.endpoints(lead, [lead]);
  expect(targets()).toMatchObject([{ name: "C", side: "end" }]);
  const planned = copies.filter((r: any) => r.lane.schedule === lead.binding.pair.id);
  const original = targets()[0].id;
  planned[0].line.getBoundingClientRect = () => ({ top: 0, height: 30 });
  expect(targets()[0].id).not.toBe(original);
  planned[1].lane.summary = "Derived";
  expect(targets()).toEqual([]);
  delete planned[1].lane.summary;
  expect(t.endpoints(lead, [lead, { ...lead, path: "C.md" }])).toEqual([]);
  const grip = g.lines()[g.paths().indexOf("D.md") * 2].children.filter((el: any) => el.cls === "ngt-grip").at(-1);
  const event = (clientX: number) => ({ target: grip, pointerId: 7, button: 0, clientX, clientY: 100,
    preventDefault() {}, stopPropagation() {} });
  grip.onpointerdown(event(100));
  grip.onpointermove(event(112));
  expect(h.status.textContent).toContain("End → C · End · 2026-03-02 19:20:17");
  const guide = sc.ownerDocument.body.children.find((el: any) => el.cls === "ngt-grid-guide");
  expect(parseFloat(guide.style.left)).toBeCloseTo(sc.getBoundingClientRect().left + lead.gridX +
    (targets()[0].time - lead.origin) * t.axis.scale.rate - sc.scrollLeft);
  grip.listeners.get("pointerup")(event(112));
  expect(save.mock.calls[0][0][0].value).toBe("2026-03-02T19:20:17");
});

it.each([360, 1400])("R3a.1 switches all five layouts at width %i without changing lane ownership", async width => {
  const h = host();
  addSchedules(h);
  const g = await h.gantt();
  const t = g.view.timeline;
  g.scroll.clientWidth = width;
  t.update(t.rows);
  const hostEl = g.view.contentEl.children[0].children.find((el: any) => el.cls === "ngt-group");
  const [toggle, panel] = hostEl.children;
  toggle.onclick();
  const click = (text: string) => panel.children.find((el: any) => el.text === text).onclick();
  const ids = [...t.labels.keys()].sort();
  const badges = [...t.buttons.keys()].sort();
  const anchors = [...t.anchors.keys()].sort();
  const n = t.rows.length;
  expect(ids).toHaveLength(2 * n);
  expect(badges.length).toBeGreaterThan(0);
  expect(anchors.length).toBeGreaterThan(0);
  const check = (count: number, links: number) => {
    const headings = g.scroll.children[0].children.filter((el: any) => el.cls === "ngt-heading");
    expect(t.labelWidth).toBe(Math.min(Math.floor(width * 0.44), 280));
    expect(headings).toHaveLength(count);
    expect(new Set(headings.map((el: any) => el.attr["data-group"])).size).toBe(count);
    expect([...t.labels.keys()].sort()).toEqual(ids);
    expect([...t.buttons.keys()].sort()).toEqual(badges);
    expect([...t.anchors.keys()].sort()).toEqual(anchors);
    expect(new Set(t.links.values()).size).toBe(links);
    for (const link of t.links.values()) expect(link.attr.draggable).toBe("true");
  };
  check(0, 2*n);
  click("Add Task");
  check(n, 2*n);
  click("Add Schedule");
  check(3*n, 2*n);
  panel.children[2].children[2].onclick();
  check(2+2*n, 2*n);
  panel.children[2].children[3].onclick();
  check(2, 2*n);
  const [by, order] = panel.children[1].children;
  by.value = "Schedule";
  order.value = "desc";
  order.onchange();
  await g.view.refresh();
  expect([...t.labels.keys()][0]).toContain("Recorded.md");
  check(2, 2*n);
  click("Clear all");
  check(0, 2*n);
  hostEl.onkeydown({ key: "Escape", preventDefault() {}, stopPropagation() {} });
  expect(panel.hidden).toBe(true);
  expect(toggle.ownerDocument.activeElement).toBe(toggle);
});

it("R3a.1 validates rules and keeps equal labels, occurrences and definition IDs distinct", async () => {
  const { readGrouping, groupLines } = await import("./gantt/Grouping");
  const task = { by: "Task", order: "desc" }, schedule = { by: "Schedule", order: "asc" };
  expect(readGrouping({})).toEqual([]);
  const rules = readGrouping([null, {}, "Task", { by: "Task", order: 2 }, task, task, schedule]);
  expect(rules).toEqual([task, schedule]);
  const rows = ["left", "right", "other"].map((occurrence, i) => ({
    ...rowDates({}), path: i === 2 ? "Y/A.md" : "X/A.md", occurrence,
    file: Object.assign(new TFile(), { basename: "A" }),
    lanes: ["one", "two"].map(schedule => ({ ...rowDates({}), name: "Same", schedule }))
  }));
  const { lines } = timelineLayout(rows, Date.now()/1000, 1);
  const grouped = groupLines(lines, rules);
  expect(grouped.map(l => l.row.occurrence)).toEqual(["left","left","right","right","other","other"]);
  expect(new Set(grouped.flatMap(l => l.headings.map(h => h.key))).size).toBe(9);
});

it("R3a.1 restores grouping once, keeps live tabs independent and flushes on unload", async () => {
  const h = host();
  addSchedules(h);
  const a = await h.gantt(), b = await h.gantt();
  const choose = (g: typeof a, text: string) => {
    const menu = g.view.contentEl.children[0].children.find((el: any) => el.cls === "ngt-group");
    menu.children[1].children.find((el: any) => el.text === text).onclick();
  };
  expect(h.writes).toEqual([]);
  choose(b, "Add Schedule");
  choose(a, "Add Task");
  b.view.timeline.save({ top: 36 });
  await a.view.onUnloadFile(h.owners[0]);
  await b.view.refresh();
  expect(b.view.timeline.grouping[0].by).toBe("Schedule");
  await b.view.onClose();
  const c = await h.gantt();
  expect(c.view.timeline.grouping).toEqual([{ by: "Task", order: "original" }]);
  expect(c.view.timeline.position.top).toBe(36);
  choose(c, "Clear all");
  await c.view.onClose();
  const d = await h.gantt();
  expect(d.view.timeline.grouping).toEqual([]);
  const count = h.writes.length;
  await d.view.refresh();
  await d.view.onClose();
  expect(h.writes).toHaveLength(count);
});

it("R3a.2 coalesces live changes, clamps extremes and resets without saves", async () => {
  const h = host();
  addSchedules(h);
  const g = await h.gantt();
  const t = g.view.timeline;
  const save = vi.spyOn(t, "save");
  const render = vi.spyOn(t, "render");
  const queries = h.queries();
  const time = t.position.time;
  const link = [...t.links.values()][0] as HTMLElement;
  link.focus();
  let values: string[] = [];
  const keys = ["task", "schedule", "date", "row", "heading", "bar", "indent"];
  g.scroll.ownerDocument.defaultView = { getComputedStyle: () => ({
    getPropertyValue: (key: string) => values[keys.indexOf(key.replace("--nosygraph-gantt-", ""))] ?? ""
  }) };
  g.scroll.clientWidth = 2600;
  const change = () => (t.observer as any).notify();
  change();
  expect(t.labelWidth).toBe(280);
  change();
  expect(render).toHaveBeenCalledTimes(1);
  values = keys.map(() => "0px");
  change();
  expect(t.labelWidth).toBe(80);
  expect(t.measureLayout().sizes).toEqual({ row:40, heading:24, bar:8, indent:0 });
  values = keys.map(() => "999px");
  change();
  expect(t.labelWidth).toBe(420);
  expect(t.measureLayout().sizes).toEqual({ row:160, heading:80, bar:40, indent:40 });
  values = keys.map(() => "oops");
  change();
  expect(t.labelWidth).toBe(280);
  expect(t.measureLayout().sizes).toEqual({ row:64, heading:34, bar:16, indent:15 });
  values = [];
  change();
  expect(render).toHaveBeenCalledTimes(4);
  expect(t.position.time).toBe(time);
  expect([...t.links.values()]).toContain(g.scroll.ownerDocument.activeElement);
  expect(save).not.toHaveBeenCalled();
  expect(h.queries()).toBe(queries);
  expect(h.writes).toEqual([]);
  t.destroy();
  change();
  expect(render).toHaveBeenCalledTimes(4);
});
function r3Menu(g: any, text: string) {
  const menu = g.view.contentEl.children[0].children.find((el: any) => el.cls === "ngt-group");
  menu.children[1].children.find((el: any) => el.text === text).onclick();
}

it.each(["Task", "Schedule"])("R3a.3 nests independent folds, keeps links and restores descendants · %s", async outer => {
  const h = host(); addSchedules(h);
  const g = await h.gantt(), t = g.view.timeline;
  r3Menu(g, "Add " + outer);
  r3Menu(g, "Add " + (outer === "Task" ? "Schedule" : "Task"));
  const initial = [...t.labels.keys()].sort(), badgeCount = t.buttons.size, time = t.position.time;
  const keys = [...t.disclosures.keys()] as string[];
  const parent = keys[0], child = keys[1];
  const toggle = (key: string) => { t.disclosures.get(key).focus(); t.disclosures.get(key).onclick(plain()); };
  toggle(child);
  expect(t.disclosures.get(child).attr["aria-expanded"]).toBe("false");
  expect(g.scroll.ownerDocument.activeElement).toBe(t.disclosures.get(child));
  toggle(parent);
  expect(t.disclosures.has(child)).toBe(false);
  expect(t.headingLinks.size).toBeGreaterThan(0);
  for (const link of t.headingLinks.values()) expect(link.attr.draggable).toBe("true");
  toggle(parent);
  expect(t.disclosures.get(child).attr["aria-expanded"]).toBe("false");
  expect(g.scroll.ownerDocument.activeElement).toBe(t.disclosures.get(parent));
  r3Menu(g, "Collapse all");
  expect(t.labels.size).toBe(0); expect(t.buttons.size).toBe(0); expect(t.anchors.size).toBe(0);
  expect(t.references).toEqual([]); expect(t.handles.grips.size).toBe(0);
  expect(g.lines()).toEqual([]);
  expect(g.scroll.children[0].children.some((e: any) => e.cls === "ngt-fold-summary")).toBe(true);
  t.grouping = t.grouping.map((r: any) => ({ ...r, order: "desc" })); t.update(t.rows);
  expect(t.labels.size).toBe(0);
  expect(t.position.time).toBe(time);
  r3Menu(g, "Expand all");
  expect([...t.labels.keys()].sort()).toEqual(initial); expect(t.buttons.size).toBe(badgeCount);
  expect(t.folds[JSON.stringify([outer, outer === "Task" ? "Schedule" : "Task"])]).toEqual([]);
  r3Menu(g, "Clear all"); expect(t.disclosures.size).toBe(0);
  expect([...t.labels.keys()].sort()).toEqual(initial);
});

it("R3a.3 summarizes effective Schedule dates, points, date-only ends, warnings and derived ranges", async () => {
  const { groupSummaries, groupPresentation, readFolds } = await import("./gantt/Grouping");
  const rows = [
    { path: "A", lanes: [{ ...rowDates({ dateStart: "2026-03-01T09:00", dateEnd: "2026-03-01T12:00" }), schedule: "p", name: "Same" },
      { ...rowDates({ dateStart: "2026-03-01T11:00" }), schedule: "r", name: "Same" }] },
    { path: "B", lanes: [{ ...rowDates({ dateEnd: "2026-03-01T15:00" }), schedule: "p", name: "Same" },
      { ...rowDates({}), schedule: "r", name: "Same", ancestorMidpoint: 99999999 }] }
  ].map(row => ({ ...rowDates({}), ...row }));
  const { lines } = timelineLayout(rows, 123, 1);
  const summaries = groupSummaries(lines);
  expect(summaries).toMatchObject([{ schedule: "p", start: parseWallTime("2026-03-01T09:00")!.time, end: parseWallTime("2026-03-01T15:00")!.time },
    { schedule: "r", start: parseWallTime("2026-03-01T11:00")!.time, end: parseWallTime("2026-03-01T11:00")!.time, undated: 1 }]);
  const lane = (path: string, data: any, extra = {}) => ({ ...rowDates({}), path,
    lanes: [{ ...rowDates(data), schedule: "p", name: "P", ...extra }] });
  const extra = timelineLayout([
    lane("day", { dateStart: "2026-03-02", dateEnd: "2026-03-02" }),
    lane("invalid", { dateStart: "bad", dateEnd: "2030-01-01" }),
    lane("reversed", { dateStart: "2040-01-02", dateEnd: "2040-01-01" }),
    lane("derived", {}, { start: 5, end: 10, summary: "children", warning: true, label: "Provisional" }),
    lane("preview", {}, { preview: { earliest: 1 } })
  ], 999, 1).lines;
  expect(groupSummaries(extra)).toMatchObject([{ start: 5, end: parseWallTime("2026-03-03")!.time, undated: 3 }]);
  expect(groupSummaries(extra)[0].warnings).toHaveLength(3);
  expect(groupSummaries([extra[3], extra[3]])[0]).toMatchObject({ start: 5, end: 10 });
  const rules: any = [{ by: "Schedule", order: "original" }, { by: "Task", order: "original" }];
  const shown = groupPresentation(lines, rules, new Set(['["Schedule","p"]']));
  expect(shown.hidden.size).toBe(2);
  expect(shown.entries.filter(e => "heading" in e)).toHaveLength(4);
  const key = '["Task"]', path = '["Task","A"]';
  expect(readFolds({ [key]: [path, path, "bad", '["Schedule","A"]'], bad: [], '["Task","Task"]': [] })).toEqual({ [key]: [path] });
});

it("R3a.3 refreshes folded summaries and preserves full calculation snapshots and signatures", async () => {
  const g = await inputHost(); addSchedules(g);
  Object.assign(g.note("Blocks.md").frontmatter, { ganttRole: "blockedAnd", useForScheduling: true });
  Object.assign(g.note("A.md").frontmatter, { dateEnd: "2026-03-01T13:00" });
  Object.assign(g.note("B.md").frontmatter, { dateStart: "2026-03-01T09:00", dateEnd: "2026-03-01T12:00", blocks: "[[A]]" });
  await g.view.refresh();
  const { review } = await import("./gantt/Review");
  const pair = g.view.rows.schedules[0];
  const plan = () => review(g.view.rows, pair, { bars: true, rule: "resolveConflictsOnly", milestones: true });
  const before = plan(), snapshot = JSON.stringify(g.view.rows.snapshot(pair));
  r3Menu(g, "Add Schedule"); r3Menu(g, "Collapse all");
  const after = plan();
  expect(after.signature).toEqual(before.signature); expect(after.fields).toEqual(before.fields);
  expect(JSON.stringify(g.view.rows.snapshot(pair))).toBe(snapshot);
  expect(g.view.timeline.isFolded("B.md", pair.id)).toBe(true);
  g.view.actions.get("Recalculate…")();
  const all = (el: any): any[] => [el, ...el.children.flatMap(all)];
  expect(all(g.view.preview.contentEl).map(e => e.text).join(" ")).toContain("affected folded lanes (presentation only)");
  g.view.preview.close();
  g.note("B.md").frontmatter.dateEnd = "2026-03-05T16:30:17";
  await g.view.refresh();
  const summaries = g.scroll.children[0].children.filter((e: any) => e.cls === "ngt-fold-summary");
  expect(summaries[0].attr["aria-label"]).toContain("2026-03-05 16:30:17");
  expect(g.lines()).toEqual([]); expect(g.process).not.toHaveBeenCalled();
});

it("R6d local Lens disclosures hide lanes and parent folds hide descendants without changing expansion", async () => {
  const h = host(); addSchedules(h);
  const g = await h.gantt();
  await g.click(0);
  const t = g.view.timeline;
  const child = t.rows.find((row: any) => row.parentOccurrence);
  child.lensRules = [{ by: "Schedule", order: "original" }];
  t.update(t.rows);
  const key = [...t.disclosures.keys()][0];
  const toggle = () => t.disclosures.get(key).onclick(plain());
  const visible = () => [...t.labels.values()].filter((item: any) => item.path === child.path).length;
  const initial = visible();
  toggle();
  expect(visible()).toBe(initial - 1);
  expect(t.disclosures.get(key).attr["aria-expanded"]).toBe("false");
  toggle();
  expect(visible()).toBe(initial);
  r3Menu(g, "Add Task");
  r3Menu(g, "Collapse all");
  expect(t.isFolded(child.path, child.lanes[0].schedule)).toBe(true);
  r3Menu(g, "Expand all");
  expect(visible()).toBe(initial);
});

it("R3a.3 reports a repeated lane folded only when every equivalent occurrence is folded and keeps Lens state", async () => {
  const h = host(); addSchedules(h); const g = await h.gantt();
  await g.click(0); await g.click(4);
  const t = g.view.timeline, rows = [...t.rows];
  expect(rows.filter((r: any) => r.path === "C.md").length).toBeGreaterThan(1);
  r3Menu(g, "Add Task"); r3Menu(g, "Add Schedule");
  const copies = rows.filter((r: any) => r.path === "C.md");
  const key = (row: any) => JSON.stringify(["Task", row.occurrence, "Schedule", row.lanes[0].schedule]);
  t.changeFolds(true, key(copies[0]));
  expect(t.isFolded("C.md", copies[0].lanes[0].schedule)).toBe(false);
  for (const copy of copies.slice(1)) t.changeFolds(true, key(copy));
  expect(t.isFolded("C.md", copies[0].lanes[0].schedule)).toBe(true);
  expect(t.isFolded("C.md", copies[0].lanes[1].schedule)).toBe(false);
  r3Menu(g, "Expand all"); expect(t.rows.map((r: any) => r.occurrence)).toEqual(rows.map((r: any) => r.occurrence));
  expect(g.paths().filter((p: string) => p === "C.md")).toHaveLength(copies.length);
});
it("R3a.3 cancels a stale moving gesture when its lane folds without writing dates", async () => {
  const { g, t, h, save, start, move, drop } = await liveBar();
  r3Menu(g, "Add Task");
  start(); move(112);
  expect(h.movingBar).toBe(true);
  r3Menu(g, "Collapse all");
  expect(h.movingBar).toBe(false);
  expect(h.selected.size).toBe(0);
  drop(112);
  expect(save).not.toHaveBeenCalled();
  expect(t.anchors.size).toBe(0); expect(t.buttons.size).toBe(0);
});

it("R3b splits visible Lens runs by occurrence, definition, related interruptions and folds", async () => {
  const { lensSegments, timelineLayout, rowDates } = await import("./gantt/Timeline");
  const { groupPresentation } = await import("./gantt/Grouping");
  const step = (path: string, definitionId: string) => ({ path, definition: { definitionId }, file: { basename: path } });
  const a = step("Atlas", "Tasks"), b = step("Bolt", "Parts");
  const make = (occurrence: string, parentOccurrence?: string, branch: unknown[] = []) => ({
    ...rowDates({}), path: "Pin.md", occurrence, parentOccurrence, branch, via: "same", depth: 2,
    lanes: ["p", "r"].map(schedule => ({ ...rowDates({}), schedule, name: schedule }))
  });
  const rows = [make("root"), make("one", "A", [a]), make("two", "A", [a]),
    make("related"), make("three", "A", [a]), make("four", "A", [step("Atlas", "Other")]),
    make("nested", "A/B", [a, b]), make("copy", "C/B", [step("Case", "Tasks"), b])];
  const { lines } = timelineLayout(rows as any, Date.now(), 1);
  const runs = [...lensSegments(groupPresentation(lines, [], new Set()).entries).values()];
  expect(runs).toHaveLength(12);
  expect(runs.slice(0, 4).map(s => [s.first, s.elbow, s.last])).toEqual([
    [true,true,false], [false,false,false], [false,true,false], [false,false,true]
  ]);
  for (const i of [4,6,8,10]) expect(runs[i].first).toBe(true);
  expect(runs[8].context).toContain("Atlas › Tasks → Bolt › Parts");
  expect(runs[10].context).toContain("Case");
  const grouped = groupPresentation(lines, [{ by: "Task", order: "asc" }], new Set([JSON.stringify(["Task","one"])]));
  const folded = grouped.entries.find(e => "heading" in e && e.collapsed)!;
  expect(lensSegments(grouped.entries).get(folded)).toMatchObject({ first:true, last:true, origin:"Atlas › same" });
});

it("R3b explains mixed children, saved dates and waiting separately per Schedule", async () => {
  const g = await inputHost();
  addSchedules(g);
  g.note("Out.md").frontmatter.deriveParentDates = true;
  Object.assign(g.note("C.md").frontmatter, { parent: ["[[A]]","[[B]]"], scheduled:"2026-03-01" });
  g.note("A.md").frontmatter.dateStart = "2026-02-01";
  await g.view.refresh();
  const lanes = (path: string) => g.view.rows.find((r:any) => r.path === path).lanes;
  const [point, waiting] = lanes("C.md");
  expect(point.start).toBeDefined();
  expect(point.end).toBe(point.start);
  expect(point.explanation).toContain("B.md via");
  expect(waiting.start).toBeUndefined();
  expect(waiting.explanation).toContain("scheduled = missing · completed = missing");
  expect(waiting.explanation).toContain("Saved parent (unused) · scheduled = 2026-03-01");
  expect(lanes("B.md")[1].explanation).toBeUndefined();
  expect(g.lines().flatMap((l:any) => l.children).filter((e:any) => e.dataset.path === "C.md" && e.dataset.summary === "waiting")).toHaveLength(1);
  g.note("B.md").frontmatter.dateEnd = "invalid";
  await g.view.refresh();
  expect(lanes("C.md")[0].explanation).toContain("Invalid end");
  expect(lanes("C.md")[0].start).toBe(point.start);
  expect(g.process).not.toHaveBeenCalled();
});

function launch() {
  const h = host(true, true), fm = h.owners[0].frontmatter;
  addSchedules(h);
  Object.assign(fm, { parts: [], base: [], dateStart: "2026-03-01", dateEnd: "2026-03-31", scheduled: "2026-03-01" });
  const markdown = (data: any) => "---\n" + JSON.stringify(data) + "\n---\nProse\n";
  const read = h.app.vault.read;
  h.app.vault.read = (file: any) => h.owners.includes(file) ? read(file) : markdown(file.frontmatter);
  const native = async () => { h.bytes[0] = markdown(fm); h.notify(); await h.settle(); };
  h.bytes[0] = markdown(fm);
  return { ...h, fm, native };
}

it.each([360, 1400])("R4e empty Launch overlapping strips and native refresh at %i", async width => {
  const h = launch(), g = await h.gantt(), t = g.view.timeline;
  g.scroll.clientWidth = width;
  await g.view.refresh();
  const strips = () => g.scroll.children[0].children.filter((e:any) => e.cls === "ngt-project");
  expect(g.paths()).toEqual([]);
  expect(strips().map((s:any) => s.children.length)).toEqual([3,2]);
  expect(strips()[0].children[1].style.left).toBe(strips()[1].children[1].style.left);
  expect(t.labelWidth).toBeLessThan(width / 2);
  h.fm.dateEnd = null;
  await h.native();
  expect(strips()[0].children).toHaveLength(2);
  h.fm.dateEnd = "2026-03-01T00:00";
  await h.native();
  const [,a,b] = strips()[0].children;
  expect(a.style.left).toBe(b.style.left);
  expect(a.dataset.side).not.toBe(b.dataset.side);
  h.fm.ganttSchedules = [];
  await h.native();
  expect(strips()).toHaveLength(0);
  expect(h.writes).toEqual([]);
});

it("R4e cancels then drags inclusive end with automatic movement and no preview", async () => {
  const h = launch();
  h.fm.parts = ["[[C]]"];
  await h.native();
  h.files.find(f => f.path === "C.md")!.frontmatter.dateEnd = "2026-04-05";
  const g = await h.gantt(), t = g.view.timeline, handles = t.handles;
  expect(g.view.rows[0].lanes[0].end).toBe(parseWallTime("2026-04-06")!.time);
  g.view.settings().ganttMode = "bars";
  handles.host.preview = vi.fn();
  const end = g.scroll.children[0].children.find((e:any) => e.cls === "ngt-project").children[2];
  const event = (clientX:number) => ({ target:end, clientX, clientY:90, pointerId:1, button:0, stopPropagation() {}, preventDefault() {} });
  const dx = t.axis.scale.rate * 86400;
  const drag = () => { end.onpointerdown(event(100)); end.onpointermove(event(100 + dx)); };
  drag();
  handles.onKey({ ...event(100), key:"Escape" });
  expect(end.listeners.has("pointerup")).toBe(false);
  expect(h.writes).toEqual([]);
  h.bytes[0] += "Concurrent prose\n";
  drag();
  end.listeners.get("pointerup")(event(100 + dx));
  await h.settle();
  expect(handles.host.preview).not.toHaveBeenCalled();
  expect(h.writes).toEqual(["One.md"]);
  expect(h.bytes[0]).toBe("---\n" + JSON.stringify({ ...h.fm, dateEnd:"2026-04-01" }) + "\n---\nProse\nConcurrent prose\n");
});

it.each(["owner","definition","other side","clear"])("R4e refuses stale queued %s", async kind => {
  const h = launch(), g = await h.gantt(), handles = g.view.timeline.handles;
  const grip = [...handles.grips.values()].find((x:any) => x.project && x.side === "end");
  const prior = queueGraphDocumentMutation(h.app, "One.md", async () => {
    if (kind === "definition") h.files.find(f => f.path === "Planned.md")!.frontmatter.startProperty = "changed";
    else h.bytes[0] = h.bytes[0].replace(kind === "owner" ? "true" : kind === "clear" ? '"2026-03-31"' : '"2026-03-01"', "null");
  });
  const save = handles.host.save([{ grip, value:"2026-04-01" }]);
  await prior;
  await expect(save).rejects.toThrow();
  expect(h.writes).toEqual([]);
});

it("R4e built-in Delete and Portfolio member refresh", async () => {
  const h = launch();
  delete h.fm.ganttSchedules;
  h.owners[1].frontmatter = { o3Graph:true, parts:["[[One]]"] };
  await h.native();
  const portfolio = await h.gantt(1), g = await h.gantt();
  expect(portfolio.view.rows[0].lanes[0].end).toBe(parseWallTime("2026-04-01")!.time);
  const end = g.scroll.children[0].children.find((e:any) => e.cls === "ngt-project").children[2];
  end.focus();
  const e = { target:end, key:"Delete", preventDefault() {}, stopPropagation() {} };
  end.onclick(e);
  g.view.timeline.handles.onKey(e);
  await h.settle();
  expect(h.writes).toEqual(["One.md"]);
  expect(h.bytes[0]).toContain('"dateEnd":null');
  h.fm.dateEnd = null;
  await h.native();
  expect(portfolio.view.rows[0].lanes[0].end).toBeUndefined();
  expect(portfolio.view.rows[0].lanes[0].start).toBeDefined();
});

it("R4e separates chain centers and respects ancestor and dependency", () => {
  const lanes = ["p","a"].map(schedule => ({ schedule, name:schedule, ...rowDates({}) }));
  const rows:any = ["A","B"].map(path => ({ path, lanes, ...rowDates({}) }));
  rows[0].connections = lanes.map(({schedule}) => ({schedule, source:"A", dependent:"B", definition:{ganttRole:"blockedAnd"}}));
  const starts = new Map([["p",100],["a",500]]);
  const positions = () => timelineLayout(rows,0,1,48,starts).lines.map(l => l.range?.start);
  expect(positions()).toEqual([76,476,124,524]);
  rows[0].lanes = lanes.map(l => ({...l,start:700,end:800}));
  expect(positions()).toEqual([700,700,848,848]);
  rows[0].connections = [];
  rows[1].ancestorMidpoint = 900;
  expect(positions()).toEqual([700,700,900,900]);
});

it("R4e preserves YAML comments and graph state and rejects inversion", async () => {
  const h = launch();
  delete h.fm.ganttSchedules;
  await h.native();
  const g = await h.gantt(), handles = g.view.timeline.handles;
  const grip = [...handles.grips.values()].find((x:any) => x.project && x.side === "start");
  vi.spyOn(obsidian, "parseYaml").mockImplementation(text => parse(text));
  const original = "---\r\no3Graph: true\r\ndateStart: 2026-03-01 # keep\r\ndateEnd: 2026-03-31\r\n---\r\nBody\r\n```o3graph\r\n{}\r\n```";
  h.bytes[0] = original;
  await expect(handles.host.save([{grip,value:"2026-04-01"}])).rejects.toThrow("End before start");
  await handles.host.save([{grip,value:"2026-03-03"}]);
  expect(h.bytes[0]).toBe(original.replace("2026-03-01", '"2026-03-03"'));
});

it.each(["shared","reserved","duplicate","invalid"])("R4e disables unsafe %s mapping", async kind => {
  const h = launch();
  if (kind === "shared") h.files.find(f => f.path === "Recorded.md")!.frontmatter.startProperty = "dateStart";
  if (kind === "reserved") h.files.find(f => f.path === "Planned.md")!.frontmatter.startProperty = "parts";
  if (kind === "duplicate") h.fm.DateStart = h.fm.dateStart;
  if (kind === "invalid") h.fm.dateEnd = "invalid";
  const g = await h.gantt();
  expect(g.view.timeline.boundaries[0].binding.issue).toBeTruthy();
  expect(g.scroll.children[0].children.find((e:any) => e.cls === "ngt-project").children).toHaveLength(1);
  expect(h.writes).toEqual([]);
});

it("R4e scopes menu, focus, Alt editor and delayed input to a single live boundary", async () => {
  const h = launch(), g = await h.gantt(), handles = g.view.timeline.handles;
  const create = g.scroll.createEl;
  g.scroll.createEl = (tag:string, opts:any) => {
    const el = create(tag, opts);
    el.showModal = () => { el.open = true; };
    el.close = () => { el.open = false; el.onclose(); };
    const child = el.createEl;
    el.createEl = (name:string, options:any) => Object.assign(child(name, options), { select() {} });
    return el;
  };
  const [,start,end] = g.scroll.children[0].children.find((e:any) => e.cls === "ngt-project").children;
  const e = { target:start, clientX:99, clientY:85, button:0, pointerId:2, preventDefault() {}, stopPropagation() {} };
  menuAction.mockClear();
  start.oncontextmenu(e);
  expect(menuAction.mock.calls.map(c => c[0])).toEqual(["Edit project start…","Clear project start"]);
  end.focus();
  handles.onKey({...e, target:end, key:"Delete"});
  expect(handles.pending).toBe(false);
  start.onpointerdown({...e, altKey:true});
  start.listeners.get("pointerup")({...e, altKey:true});
  const dialog = handles.dialog;
  expect(dialog.children[1].value).toBe("2026-03-01");
  dialog.children[1].value = "2026-03-01T10:30";
  dialog.children[1].oninput();
  h.fm.dateStart = null;
  await h.native();
  dialog.children.at(-1).onclick();
  menuAction.mock.calls[1][1]();
  await h.settle();
  expect(h.writes).toEqual([]);
});

it("R5a releases badge holds on remap and blocks editor targets and inactive panes", async () => {
  const g = await inputHost(true);
  const doc = g.scroll.ownerDocument;
  doc.querySelectorAll = () => [{ getClientRects: () => [1] }];
  g.key();
  expect(g.button(0, 3)).toBeUndefined();
  doc.querySelectorAll = () => [{ getClientRects: () => [] }];
  g.view.handlers.keydown({ key: "b", target: { closest: () => true } });
  expect(g.button(0, 3)).toBeUndefined();
  g.key();
  expect(g.button(0, 3)).toBeDefined();
  g.view.settings().showAllLinkTypeBadgesKey = "k";
  g.view.refreshShortcuts();
  expect(g.button(0, 3)).toBeUndefined();
  g.key("k");
  expect(g.button(0, 3)).toBeDefined();
  g.leavePane();
  g.key("k");
  expect(g.button(0, 3)).toBeUndefined();
});

it("R8 uses the target project's linked groups, assignment mapping and saved Lens grouping", async () => {
  const h = host();
  Object.assign(h.settings, { taskGroupsProperty: "buckets" });
  const a = h.files.find(file => file.path === "A.md")!;
  Object.assign(a.frontmatter, { activeGroupTypes: ["[[Obsolete]]"], activeGroups: ["[[Section]]"] });
  h.files.push(h.note("Section.md", { type: "graphGroup", assignmentProperty: "buckets" }),
    h.note("Technical.md", { type: "graphGroup", groupType: "[[Section]]" }));
  Object.assign(h.files.find(file => file.path === "C.md")!.frontmatter, { groups: [], buckets: "[[Technical]]" });
  const read = h.app.vault.cachedRead;
  const grouping = [{ by: "Group:Section.md", order: "original" }];
  h.app.vault.cachedRead = async (file: TFile) => file === a
    ? "```o3graph\n" + JSON.stringify({ version: 2, ganttViewport: { grouping } }) + "\n```" : read(file);
  const g = await h.gantt();
  expect(h.writes).toEqual([]);
  await g.click(0);
  const child = g.view.rows[1];
  expect(child.lensRules).toEqual(grouping);
  expect(child.groups.get("Section.md")[0].name).toBe("Technical");
  expect(g.view.rows.find((row: any) => row.path === "C.md" && !row.parentOccurrence).groups.size).toBe(0);
});

it("R8 styles Graph Lens cards from their origin only", async () => {
  const h = host();
  Object.assign(h.files[2].frontmatter, { lensView: "graph" });
  Object.assign(h.files.find(f => f.path === "A.md")!.frontmatter, { activeStyleRules: ["[[Paint]]"] });
  Object.assign(h.files.find(f => f.path === "C.md")!.frontmatter, { status: "done" });
  h.files.push(h.note("Paint.md", { type: "graphStyleRule", property: "status", value: "done", color: "red", groupIcon: "!" }));
  const g = await h.gantt();
  await g.click(0);
  expect(g.view.rows[1]).toMatchObject({ path: "C.md", lensView: "graph" });
  expect(g.view.rows[1].nodeStyle).toMatchObject({ color: "red", icon: "!" });
  expect(g.view.rows.find((row: any) => row.path === "C.md" && !row.parentOccurrence).nodeStyle).toBeUndefined();
});

it.each(["graph", "gantt"])("R9e.5 renders the project chain once per occurrence in %s", async lensView => {
  const h = host();
  const fm = h.owners[0].frontmatter;
  fm.parts = ["[[• module 7]]"];
  fm.lenses = ["[[SubTasks]]", "[[Parts]]", "[[Blocked (And)]]", "[[Parts]]"];
  h.files.push(h.note("• module 7.md", { children: "[[unit 3]]" }),
    h.note("unit 3.md", { parts: "[[END]]", lenses: ["[[Other]]"] }), h.note("END.md", {}),
    h.note("SubTasks.md", { o3LinkType: true, linkType: "lens", property: "children", lensView, lensLinkTypes: [] }),
    h.note("Parts.md", { o3LinkType: true, linkType: "lens", property: "parts", lensLinkTypes: ["[[Other]]"] }),
    h.note("Blocked (And).md", { o3LinkType: true, linkType: "Force Based", property: "blocks", ganttRole: "blockedAnd" }));
  h.bytes[0] = "---\n" + JSON.stringify(fm) + "\n---\n";
  const g = await h.gantt();
  function controls(el: any): any[] {
    return el.dataset.definitionId ? [el] : el.children.flatMap(controls);
  }
  const ids = ["SubTasks.md", "Parts.md", "Blocked (And).md"];
  const check = (count: number) => {
    const buttons = controls(g.scroll);
    expect(buttons.map(b => b.dataset.definitionId)).toEqual(Array(count).fill(ids).flat());
    return buttons;
  };
  check(1)[0].onclick(plain());
  await h.settle();
  if (lensView === "graph") {
    const findStage = (el: any): any => el.cls === "ng-lens-graph"
      ? el.children[1] : el.children.map(findStage).find(Boolean);
    const stage = findStage(g.scroll);
    const card = stage.children[1];
    const row = check(1);
    g.view.timeline.reveal(true);
    const revealed = check(2);
    g.view.timeline.reveal(false);
    expect(check(1)[0]).toBe(row[0]);
    expect(revealed[3].isConnected).toBe(false);
    card.onclick({ target: card.children[0] });
    check(1);
    card.onclick({ target: card });
    check(2);
    stage.onclick({ target: stage });
    check(1);
    card.onclick({ target: card });
  }
  check(2)[4].onclick(plain());
  await h.settle();
  expect(g.paths()).toEqual(["• module 7.md", "unit 3.md", "END.md"]);
  const selectedCount = lensView === "graph" ? 2 : 3;
  check(selectedCount);
  g.view.timeline.reveal(true);
  check(3);
  g.view.timeline.reveal(false);
  check(selectedCount);
  expect((await h.gantt()).paths()).toEqual(g.paths());
  addSchedules(h);
  fm.ganttBadgeSchedule = "[[Recorded.md]]";
  await g.view.refresh();
  g.view.timeline.reveal(true);
  check(3);
  fm.lenses = ["[[Blocked (And)]]"];
  await g.view.refresh();
  expect(controls(g.scroll).map(b => b.dataset.definitionId)).toEqual(["Blocked (And).md"]);
});

it("R9e.5 renders the Graph-hosted timeline rail and dispatches its canonical definition", async () => {
  const h = host();
  const g = await h.gantt();
  const member = h.files.find(f => f.path === "C.md")!;
  const defs = g.view.rows[0].badges.map((b: any) => b.definition);
  const activate = vi.fn();
  const body = renderGraphLensGantt(element(g.scroll.ownerDocument), h.app, h.owners[0], h.settings,
    [member], defs, activate, () => undefined);
  await h.settle();
  const controls = (el: any): any[] => el.dataset.definitionId ? [el] : el.children.flatMap(controls);
  const buttons = controls(body.host);
  expect(buttons.map(b => b.dataset.definitionId)).toEqual(["Outside/In.md", "Out.md", "Other.md"]);
  buttons[1].onclick(plain());
  expect(activate).toHaveBeenCalledExactlyOnceWith(member, defs[1], "toggle-badge");
  body.destroy();
  buttons[1].onclick(plain());
  expect(activate).toHaveBeenCalledOnce();
});
