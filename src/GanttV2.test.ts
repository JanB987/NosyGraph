import { ObsidianGraphTabController } from "./ObsidianGraphTabController";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TFile } from "obsidian";
import Plugin from "./main";
import { GanttView, GANTT_VIEW } from "./GanttView";
import { BasesGraphView, BASES_GRAPH_VIEW } from "./GraphView";
import { DEFAULT_GRAPH_PROPERTY_KEYS } from "./GraphPropertyKeys";
import { DEFAULT_NOTE_TYPE_IDENTIFIERS } from "./NoteTypeIdentifier";
import { DEFAULT_LINK_TYPE_PROPERTY_KEYS } from "./NoteTypePropertyKeys";
import { DefaultLenses } from "./DefaultLenses";
import { O3GraphDocumentStore } from "./O3GraphDocumentStore";
import { rowDates } from "./gantt/Timeline";
import { DAY, parseWallTime } from "./gantt/schedule";
import { timeScale, ZOOM_LEVELS } from "./gantt/time-scale";
import { scrollLeftFor, timeAt } from "./gantt/timeline-window";

vi.mock("obsidian", () => ({
  TFile: class {}, TFolder: class {}, FuzzySuggestModal: class {}, SuggestModal: class {}, Plugin: class {}, Component: class {}, Modal: class {}, Menu: class {},
  Notice: class {}, PluginSettingTab: class {}, MarkdownRenderChild: class {}, MarkdownView: class {},
  parseYaml: JSON.parse,
  FileView: class {},
  EditableFileView: class {
    actions = new Map();
    constructor(public leaf: any) { Object.assign(this, { app: leaf.app, file: leaf.file }); }
    addAction(_: string, title: string, callback: unknown) { this.actions.set(title, callback); return { remove: () => this.actions.delete(title) }; }
    contentEl = { ownerDocument: {} };
    registerDomEvent() {}
    registerEvent() {}
    async onOpen() { this.leaf.enableTitle(); }
    async onRename(file: TFile) { this.leaf.renameTitle(file); }
    async onClose() {}
    async onUnloadFile() {}
  }
}));
vi.mock("./gantt/Timeline", async importOriginal => ({
  ...await importOriginal<typeof import("./gantt/Timeline")>(),
  Timeline: class {
    constructor(_: unknown, public save: (v: unknown) => void, _links: unknown, public controls: any) {}
    update = vi.fn();
    destroy = vi.fn();
    highlight = vi.fn();
    endDrop = vi.fn();
    freeze = vi.fn();
    reveal = vi.fn();
    disarmDates = vi.fn();
  }
}));

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("window", { setTimeout, clearTimeout });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

function fixture(fm: Record<string, unknown> = { o3Graph: true, parts: "[[A]]" }) {
  const note = (path: string, frontmatter: Record<string, unknown> = {}) => Object.assign(new TFile(), {
    path, basename: path.split(".")[0], extension: path.split(".").pop(), frontmatter
  });
  const file = note("Project.md", fm), a = note("A.md", { include: true }), b = note("B.md", { include: true });
  const base = note("Tasks.base");
  const files = [file, a, b, base, note("Parts.md", { o3LinkType: true, linkType: "lens", property: ["items"], LinkDiscoveryDirection: "outgoing" })];
  const lookup = (path: string) => files.find(f => f.path === path || f.path === path + ".md");
  const prefix = "---\n" + JSON.stringify(fm) + "\n---\nProse\n";
  const host = { text: prefix, active: a };
  const events: Record<string, Function> = {};
  const on = (name: string, fn: Function) => events[name] = fn;
  const process = vi.fn(async (_: TFile, change: Function) => host.text = change(host.text));
  const read = vi.fn(async (target: TFile) => target === base
    ? JSON.stringify({ filters: "include == true", views: [{ name: "Open" }] }) : host.text);
  const app: any = {
    vault: { read, process, on, getAbstractFileByPath: lookup, getMarkdownFiles: () => files.filter(f => f.extension === "md"), getFiles: () => files },
    workspace: { on, getActiveFile: () => host.active },
    metadataCache: { on, getFirstLinkpathDest: lookup, getFileCache: (f: any) => ({ frontmatter: f.frontmatter }) }
  };
  const settings = { graphPropertyKeys: { ...DEFAULT_GRAPH_PROPERTY_KEYS, rootNodeProperties: "roots", connectedBaseFilter: "base" },
    defaultRootNodeProperties: ["parts"], noteTypeIdentifiers: DEFAULT_NOTE_TYPE_IDENTIFIERS };
  const lenses = new DefaultLenses(app);
  lenses.configure(["[[Parts]]"], () => "Parts", settings.noteTypeIdentifiers, DEFAULT_LINK_TYPE_PROPERTY_KEYS);
  const create = () => {
    const leaf: any = { file, app, enableTitle: vi.fn(), renameTitle: vi.fn(), setViewState: vi.fn() };
    return leaf.view = new GanttView(leaf, () => settings, lenses, BASES_GRAPH_VIEW) as any;
  };
  const open = async () => {
    const view = create();
    await view.onOpen();
    await view.onLoadFile(file);
    return view;
  };
  return { file, a, b, settings, app, lenses, host, create, open, events, process, prefix, read };
}

it("keeps the Gantt native title and actions bound to the renamed project", async () => {
  const { open, file, a, process, app } = fixture();
  const view = await open(), { leaf, timeline } = view;
  app.workspace.getActiveViewOfType = () => view;
  expect(leaf.enableTitle).toHaveBeenCalledTimes(1);
  await view.onRename(a);
  expect(leaf.renameTitle).not.toHaveBeenCalled();
  expect(view.timeline).toBe(timeline);
  Object.assign(file, { path: "Moved.md", basename: "Moved" });
  await view.onRename(file);
  expect(leaf.renameTitle).toHaveBeenCalledExactlyOnceWith(file);
  expect(view.getDisplayText()).toBe("Moved");
  expect(timeline.controls.active()).toBe(false);
  expect(view.timeline.controls.active()).toBe(true);
  expect(leaf.enableTitle).toHaveBeenCalledTimes(1);
  expect(view.actions.has("Project options\u2026")).toBe(true);
  expect(view.actions.has("Recalculate…")).toBe(true);
  view.actions.get("Open as NosyGraph")();
  expect(leaf.setViewState.mock.calls[0][0].state.file).toBe("Moved.md");
  await view.onClose();
  expect(process).not.toHaveBeenCalled();
});

it("switches the same leaf and protects Graph Tab actions", async () => {
  const { open, file, process } = fixture();
  const view = await open(), leaf = view.leaf;
  const actions = new Map();
  const addAction = (_: string, title: string, fn: Function) => {
    actions.set(title, fn);
    return { remove: () => actions.delete(title), addEventListener: vi.fn() };
  };
  const plugin = Object.assign(Object.create(Plugin.prototype), {
    app: { vault: { getAbstractFileByPath: () => null }, workspace: { setActiveLeaf: vi.fn() } }, isGraphFile: async () => true,
    markdownOptions: new Map(), markdownGraphSwitchActions: new Map(), graphTabs: { isGraphTab: () => false }
  });
  leaf.view = { file, addAction, getViewType: () => "markdown" };
  plugin.syncMarkdownGraphSwitchAction(leaf);
  plugin.syncMarkdownGraphSwitchAction(leaf);
  actions.get("Open as NosyGraph")();
  await Promise.resolve();
  const firstGraph = leaf.view = Object.assign(Object.create(BasesGraphView.prototype), { file, leaf, addAction });
  firstGraph.syncGraphTabActions();
  actions.get("Open as Gantt")();
  leaf.view = view;
  expect(view.actions.has("Recalculate…")).toBe(true);
  view.actions.get("Open as Markdown")();
  view.actions.get("Open as NosyGraph")();
  const graph = leaf.view = Object.assign(Object.create(BasesGraphView.prototype), { file, leaf, addAction,
    onSwitchToMarkdownActionBound: () => graph.switchToMarkdownView() });
  graph.syncGraphTabActions();
  actions.get("Open as Gantt")();
  actions.get("Open as Markdown")();
  expect(leaf.setViewState.mock.calls.map(([state]: any) => state)).toEqual(
    [BASES_GRAPH_VIEW, GANTT_VIEW, "markdown", BASES_GRAPH_VIEW, GANTT_VIEW, "markdown"].map(type => ({ type, active: true, state: { file: file.path } })));
  graph.graphTabMode = true;
  const show = vi.fn();
  graph.addAction = vi.fn((_: string, title: string, callback: Function) => ({
    ...addAction(_, title, callback), closest: () => ({ classList: { add: show } }), setAttribute: vi.fn()
  }));
  graph.graphTabs = Object.assign(Object.create(ObsidianGraphTabController.prototype), { toggle: vi.fn(), openSourceMenu: vi.fn() });
  graph.syncGraphTabActions();
  expect(graph.getDisplayText()).toBe("Graph: Project");
  expect(show).toHaveBeenCalledWith("view-header-always-show");
  actions.get("Graph Tab source")("event");
  expect(graph.graphTabs.openSourceMenu).toHaveBeenCalledWith(leaf, "event");
  actions.get("Switch to Markdown")();
  expect(graph.graphTabs.toggle).toHaveBeenCalledWith(leaf);
  graph.syncGraphTabActions();
  expect(graph.addAction).toHaveBeenCalledTimes(2);
  expect(actions.has("Open as Gantt")).toBe(false);
  await graph.switchToMarkdownView();
  expect(graph.graphTabs.toggle).toHaveBeenCalledWith(leaf, "markdown");
  await view.onClose();
  expect(process).not.toHaveBeenCalled();
});

it.each([
  [{ parts: "[[A]]" }, ["A.md"]],
  [{ roots: [], parts: "[[A]]" }, []],
  [{ items: ["[[B]]"] }, ["B.md"]],
  [{ parts: "[[A]]", base: ["[[Tasks.base#Open]]", "[[Missing.base#Other]]"] }, ["A.md", "B.md"]]
] as const)("matches Graph file-mode membership %j", async (fm, paths) => {
  const { app, file, open, settings, lenses, process } = fixture(fm);
  const stop = new Error("membership ready");
  const graph = Object.assign(Object.create(BasesGraphView.prototype), {
    app, file, ...settings, initialized: true, isFileMode: false, defaultLenses: lenses,
    graphSettings: {}, viewStateModel: { rootNodes: [] }, globalLinkTypeRegistry: { getAll: () => [] }, loadLinkTypeRegistry: vi.fn(),
    engine: { refreshOpenLensDefinitions: vi.fn(), setBadgeFarViewThreshold: vi.fn(), setSimulationSettings: vi.fn(), setLinkTypeMenuSize: vi.fn() },
    loadReferencedLinkTypesFromGraphFrontmatter: vi.fn(), readActiveGroupsValueWithDefaults: () => { throw stop; }
  });
  await expect(graph.reloadFromFile()).rejects.toBe(stop);
  expect(graph.isFileMode).toBe(true);
  const gantt = await open();
  const rows = gantt.timeline.update.mock.calls[0][0].map((r: any) => r.path);
  expect(rows).toEqual(paths);
  expect(rows).toEqual(graph.getProjectMembership().files.map((f: TFile) => f.path));
  gantt.timeline.save({ zoom: "Daily", top: 0, time: 100 });
  await gantt.onClose();
  expect(process).not.toHaveBeenCalled();
});

it("refreshes saved dates, tracks active notes and discards stale work", async () => {
  const { open, host, events, a, b, process, file } = fixture();
  const view = await open(), timeline = view.timeline;
  host.active = b;
  events["active-leaf-change"]();
  expect(timeline.highlight).toHaveBeenLastCalledWith(b.path);
  a.frontmatter.dateEnd = "2026-01-03";
  events.changed(a, "edited");
  await vi.advanceTimersByTimeAsync(100);
  expect(timeline.update.mock.lastCall[0][0].label).toContain("End 2026-01-03");
  const refresh = view.refresh();
  file.path = "Renamed.md";
  await refresh;
  const late = view.refresh();
  await view.onClose(); await late;
  expect(timeline.update).toHaveBeenCalledTimes(2);
  expect(timeline.destroy).toHaveBeenCalledOnce();
  expect(process).not.toHaveBeenCalled();
});

const viewport = { zoom: "Weekly", time: 9000000, top: 130 };
it.each([true,false])("interleaves Lens, Graph and Gantt navigation, reverse=%s", async reverse => {
  const { host, app, file, open, prefix, process, events } = fixture();
  const fence = "```";
  host.text += fence + 'o3graph\n{"version":2,"nodes":{},"notes":{},"extra":42,"ganttViewport":{"ext":7}}\n' + fence;
  const a = await open(), b = await open();
  const graph = new O3GraphDocumentStore(app, file, {});
  const state = await graph.readState({ cached: false });
  a.timeline.save({ ...viewport, time: 1 });
  b.timeline.save(viewport);
  const camera = { x: 4, y: 7, zoom: 2 };
  const commit = graph.captureNavigation(file, camera)!;
  const edit = async () => {
    state.setEmbeddedGraphExpansion("A.md", "Lens.md", true);
    await graph.writeState(state, { reason: "lens-state" });
    await commit();
  };
  if (reverse) await edit();
  await b.onUnloadFile(file);
  if (!reverse) await edit();
  await a.onClose();
  events.changed(file,host.text);
  await vi.advanceTimersByTimeAsync(300);
  expect(process).toHaveBeenCalledTimes(3);
  const json = JSON.parse(host.text.split(fence)[1].slice(7));
  expect(json).toMatchObject({ extra: 42, viewport: camera, ganttViewport: { ...viewport, ext: 7 } });
  expect(JSON.stringify(json.embeddedGraphs)).toContain("Lens.md");
  expect(host.text.startsWith(prefix)).toBe(true);
  expect((await open()).timeline.update.mock.lastCall[1]).toMatchObject(viewport);
});

it.each(["removed", "malformed", "demoted"])("guards a %s block or note", async mode => {
  const { host, open, prefix, process } = fixture();
  host.text += "```o3graph\n{\"version\":2}\n```";
  const view = await open();
  view.timeline.save(viewport);
  host.text = mode === "removed" ? prefix : mode === "malformed" ? prefix + "```o3graph" : host.text.replace("true","false");
  await view.onClose();
  expect(process).not.toHaveBeenCalled();
});

it("creates a first block only on navigation and ignores peer presentation", async () => {
  const { open, host, events, process } = fixture();
  const a = await open(), b = await open();
  expect(process).not.toHaveBeenCalled();
  a.timeline.save(viewport);
  await a.onClose();
  events.changed(b.file, host.text);
  await vi.advanceTimersByTimeAsync(500);
  expect(b.timeline.update).toHaveBeenCalledOnce();
  expect(process).toHaveBeenCalledOnce();
  expect((await open()).timeline.update.mock.lastCall[1]).toEqual(viewport);
});

it.each([
  [undefined, undefined, "Undated"], ["2026-03-01", undefined, "Start"], [null, "2026-03-02", "End"],
  ["2026-02-29", "2026-03-02", "Invalid start"], ["2026-03-03", "2026-03-02", "End before start"],
  ["2026-03-01", "2026-03-02", "Start"], ["2026-03-01T10:00", "2026-03-01T12:15", "12:15"]
])("reads %s to %s", (dateStart, dateEnd, label) => {
  const row = rowDates({ dateStart, dateEnd });
  expect(row.label).toContain(label);
  if (row.start && row.end) expect(row.end - row.start).toBe(label === "12:15" ? 8100 : 2 * DAY);
  if (label === "Invalid start") expect(row.end).toBeDefined();
});
it("anchors across every zoom", () => {
  const time = parseWallTime("2026-03-29T02:30")!.time;
  for (const zoom of ZOOM_LEVELS) {
    const axis = { start: 0, end: time * 2, scale: timeScale(zoom) };
    expect(timeAt(axis, scrollLeftFor(axis, { time, offset: 122 }), 122)).toBeCloseTo(time);
  }
});

it("renders fixed labels, bars and markers with independent live scroll and zoom", async () => {
  const { Timeline } = await vi.importActual<typeof import("./gantt/Timeline")>("./gantt/Timeline");
  const disconnect = vi.fn();
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect = disconnect; });
  function element(cls = ""): any {
    const children: any[] = [];
    const el: any = {
      cls, children, dataset: {}, ownerDocument: {}, style: { setProperty: vi.fn() },
      classList: { toggle: vi.fn() }, setAttribute: vi.fn(), addEventListener: vi.fn(),
      addClass: vi.fn(), removeClass: vi.fn(), clientWidth: 850, scrollWidth: 5000,
      scrollTop: 0, scrollLeft: 0, empty: () => children.splice(0),
      createDiv(options: any) {
        const child = element(typeof options === "string" ? options : options?.cls);
        children.push(child);
        return child;
      }
    };
    el.createSpan = el.createDiv;
    el.createEl = (_: string, options: any) => el.createDiv(options);
    return el;
  }
  vi.setSystemTime(new Date("2026-03-01T12:00"));
  const save = vi.fn(), root = element(), first = new Timeline(root, save);
  const peer = new Timeline(element(), save);
  const rows = [
    { path: "A/X.md", ...rowDates({ dateStart: "2026-03-01", dateEnd: "2026-03-02" }) },
    { path: "B/X.md", ...rowDates({ dateStart: "2026-03-01" }) },
    { path: "C.md", ...rowDates({}) }
  ];
  first.update(rows); peer.update(rows);
  const [tools, scroll] = root.children;
  const lines = scroll.children[0].children.filter((child: any) => child.cls === "ngt-row");
  expect(lines.map((line: any) => line.children[1]?.cls)).toEqual(["ngt-bar", "ngt-marker", "ngt-undated-node"]);
  expect(lines.every((line: any) => !line.dataset.hasGrip)).toBe(true);
  expect(lines[1].children[1].children[0].cls).toBe("ngt-marker-caption");
  expect(lines[0].children[1].style.width).toBe("88px");
  first.highlight("B/X.md");
  expect(lines[1].addClass).toHaveBeenCalledWith("ngt-active");
  scroll.onscroll();
  expect(save).not.toHaveBeenCalled();
  scroll.onkeydown({ key: "PageDown" });
  scroll.scrollTop = 73;
  scroll.onscroll();
  const zoom = tools.children[0];
  zoom.value = "Monthly";
  zoom.onchange();
  expect(save.mock.calls[0][0]).toEqual({ top: 73 });
  expect(save.mock.calls[1][0]).toEqual({ zoom: "Monthly" });
  expect((first as any).position).toMatchObject({ zoom: "Monthly", top: 73 });
  expect((peer as any).position).toMatchObject({ zoom: "Daily", top: 0 });
  first.update(rows, viewport);
  expect(save).toHaveBeenCalledTimes(2);
  first.destroy(); peer.destroy();
  expect(disconnect).toHaveBeenCalledTimes(2);
});

it("leaves pane title input to the host across file changes, rename and delayed layout after close", async () => {
  const { file, a } = fixture();
  const title = Object.assign(new EventTarget(), { title: "Host", style: { cursor: "text" } });
  const frames: Function[] = [];
  Object.assign(window, { requestAnimationFrame: (fn: Function) => frames.push(fn) });
  const labels: string[] = [];
  const leaf: any = { enableTitle: vi.fn(), renameTitle: vi.fn(), updateHeader: () => labels.push(leaf.view.getDisplayText()) };
  const graph = leaf.view = Object.assign(Object.create(BasesGraphView.prototype), {
    leaf, containerEl: { closest: () => ({ querySelector: () => title }) },
    addAction: vi.fn(() => ({})), globalLinkTypeRegistry: { getAll: () => [] }, loadLinkTypeRegistry: vi.fn(), mountViewShell: vi.fn(),
    attachResizeObserver: vi.fn(), publishGraphTabSelection: vi.fn(), initializeGraph: vi.fn(),
    flushPendingViewportStateWrite: vi.fn(), flushGroupingStateWrite: vi.fn(),
    metadataDebounceTimers: new Map(), badgeFarViewThresholdWriteTimer: null,
    graphOpenRetryTimer: null, graphTruthReconciliationTimer: null,
    viewContainer: { isConnected: true, clientWidth: 800, clientHeight: 600, removeEventListener: vi.fn() }
  });
  const host = vi.fn();
  for (const type of ["click", "contextmenu"]) title.addEventListener(type, host);
  const dedicated = Object.assign(Object.create(BasesGraphView.prototype), graph, { graphTabMode: true });
  leaf.view = dedicated;
  await dedicated.onLoadFile(file);
  expect(labels).toEqual(["Graph: Project"]);
  leaf.view = graph;
  expect(leaf.enableTitle).not.toHaveBeenCalled();
  labels.length = 0;
  await graph.onOpen();
  await graph.onLoadFile(file);
  await graph.onLoadFile(a);
  await graph.onRename(file);
  await graph.onRename(Object.assign(a, { basename: "New", path: "New.md" }));
  expect(leaf.enableTitle).toHaveBeenCalledTimes(1);
  expect(leaf.renameTitle).toHaveBeenCalledExactlyOnceWith(a);
  expect(labels).toEqual(["Project", "A", "New"]);
  expect(graph.filePath).toBe("New.md");
  graph.syncGraphTabActions();
  expect(graph.addAction.mock.calls.map((args: string[]) => args[1])).toEqual(["Open as Gantt", "Open as Markdown"]);
  for (const closing of [false, true]) {
    if (closing) {
      await graph.onClose();
      leaf.view = { file };
      while (frames.length) frames.shift()!();
    }
    for (const type of ["click", "contextmenu"]) {
      expect(title.dispatchEvent(new Event(type, { cancelable: true }))).toBe(true);
    }
    expect(title.title).toBe("Host");
    expect(title.style.cursor).toBe("text");
  }
  expect(host).toHaveBeenCalledTimes(4);
  expect(graph.initializeGraph).not.toHaveBeenCalled();
});

it.each([true, false])("R3a.1 merges deliberate fields across tabs, close A first=%s", async first => {
  const { open, host, process } = fixture();
  host.text += '```o3graph\n{"version":2,"extra":42,"ganttViewport":{"ext":7,"time":123,"zoom":"Daily"}}\n```';
  const a = await open(), b = await open();
  const task = { by: "Task", order: "asc" }, schedule = { by: "Schedule", order: "desc" };
  expect(process).not.toHaveBeenCalled();
  a.timeline.save({ top: 10, time: 456 });
  b.timeline.save({ grouping: [task] });
  a.timeline.save({ grouping: [schedule, task] });
  b.timeline.save({ top: 52 });
  for (const tab of first ? [a,b] : [b,a]) await tab.onClose();
  const reopened = await open();
  expect(reopened.timeline.update.mock.lastCall[1]).toEqual({
    ext: 7, time: 456, top: 52, zoom: "Daily", grouping: [schedule, task]
  });
  const count = process.mock.calls.length;
  reopened.timeline.save({ grouping: [schedule, task] });
  await vi.advanceTimersByTimeAsync(250);
  expect(process).toHaveBeenCalledTimes(count);
  reopened.timeline.save({ grouping: [] });
  await reopened.onClose();
  expect((await open()).timeline.update.mock.lastCall[1]).toMatchObject({ grouping: [], top: 52, ext: 7 });
  expect(host.text).toContain('"extra": 42');
});

it.each([true, false])("R3a.3 merges layouts by ownership and snapshots mutable folds on immediate unload · %s", async first => {
  const { open, host, process } = fixture();
  host.text += '```o3graph\n{"version":2,"extra":42,"viewport":{"x":7,"y":8,"zoom":2},"ganttViewport":{"ext":7,"time":123,"zoom":"Daily"},"notes":{},"nodes":{}}\n```';
  const a = await open(), b = await open();
  const task = '["Task"]', schedule = '["Schedule"]', nested = '["Task","Schedule"]';
  const path = '["Task","A"]', other = '["Schedule","p"]';
  const mutable = { [task]: [path] };
  a.timeline.save({ folds: mutable }); mutable[task].push('["Task","B"]');
  b.timeline.save({ folds: { [schedule]: [other] }, top: 52 });
  a.timeline.save({ folds: { [nested]: ['["Task","A","Schedule","p"]'] } });
  b.timeline.save({ grouping: [{ by: "Schedule", order: "asc" }] });
  for (const tab of first ? [a,b] : [b,a]) await tab.onClose();
  const reopened = await open();
  expect(reopened.timeline.update.mock.lastCall[1]).toMatchObject({ ext: 7, top: 52, time: 123,
    folds: { [task]: [path], [schedule]: [other], [nested]: ['["Task","A","Schedule","p"]'] } });
  const c = await open();
  reopened.timeline.save({ folds: { [task]: [path] } });
  c.timeline.save({ folds: { [task]: [] } });
  await reopened.onClose(); await c.onClose();
  const d = await open();
  expect(d.timeline.update.mock.lastCall[1].folds).toEqual({ [task]: [], [schedule]: [other], [nested]: ['["Task","A","Schedule","p"]'] });
  expect(host.text).toContain('"x": 7'); expect(host.text).toContain('"extra": 42');
  const count = process.mock.calls.length; await d.onClose(); expect(process).toHaveBeenCalledTimes(count);
});
