import type { ConnectedBaseFilterResult } from "./ObsidianBaseViewFilterResolver";
import { resolveProjectMembership } from "./ProjectMembership";
import { describe, expect, it, vi } from "vitest";
import { TFile, type App } from "obsidian";

vi.mock("obsidian", () => ({
  TFile: class {}, TFolder: class {}, EditableFileView: class {}, FileView: class {}, Modal: class {}, Component: class {}, Menu: class {}, Notice: class {},
  parseYaml: (content: string) => JSON.parse(content)
}));

import { ObsidianBaseViewFilterResolver } from "./ObsidianBaseViewFilterResolver";
import { BasesGraphView } from "./GraphView";
import { O3GraphDependencyWatcher } from "./O3GraphDependencyWatcher";
import { DEFAULT_GRAPH_PROPERTY_KEYS } from "./GraphPropertyKeys";

function fixture() {
  const file = (path: string, frontmatter: Record<string, unknown> = {}) => Object.assign(new TFile(), {
    path, basename: path.replace(/\.[^.]+$/, ""), name: path, extension: path.split(".").pop(), frontmatter
  });
  const notes = [
    file("A.md", { include: true, kind: "graph", status: "open" }),
    file("B.md", { include: true, kind: "graph", status: "waiting" }),
    file("C.md", { include: true, kind: "task", status: "waiting" }),
    file("D.md", { include: false, kind: "task", status: "waiting" })
  ];
  const first = file("Graphs.base");
  const second = file("Tasks.base");
  const graph = file("Graph.md", { connected_base_filter: ["[[Graphs.base#Graphs]]", "[[Tasks.base#waiting]]"] });
  const root = file("Root.md");
  const files = [first, second, graph, root, ...notes];
  const documents = new Map<string, Record<string, unknown>>([
    [first.path, { filters: 'include == true', views: [
      { name: "Graphs", filters: 'kind == "graph"' },
      { name: "Tasks", filters: 'status == "waiting"' },
      { name: "Empty", filters: false },
      { name: "Unsupported", filters: 'unsupportedFunction()' }
    ] }],
    [second.path, { filters: 'include == true', views: [{ name: "waiting", filters: 'status == "waiting"' }] }]
  ]);
  const read = vi.fn(async (target: TFile) => {
    const definition = documents.get(target.path);
    if (!definition) throw new Error("Base read failed");
    return JSON.stringify(definition);
  });
  const app = {
    vault: {
      read, getFiles: () => files, getMarkdownFiles: () => notes,
      getAbstractFileByPath: (path: string) => files.find((candidate) => candidate.path === path) ?? null
    },
    metadataCache: {
      getFileCache: (target: TFile) => ({ frontmatter: (target as typeof graph).frontmatter }),
      getFirstLinkpathDest: (path: string) => files.find((candidate) => candidate.path === path) ?? null
    }
  } as unknown as App;
  const resolver = new ObsidianBaseViewFilterResolver(app);
  const paths = (result: { files: TFile[] }) => result.files.map((candidate) => candidate.path);
  return { app, resolver, paths, notes, first, second, graph, root, documents, read };
}

describe("multiple connected Base views", () => {
  it("unions different Bases in list order without duplicate notes", async () => {
    const { resolver, graph, paths } = fixture();
    const result = await resolver.resolveAll(graph.frontmatter.connected_base_filter, graph);
    expect(paths(result)).toEqual(["A.md", "B.md", "C.md"]);
    expect(result.baseFiles.map((file) => file.path)).toEqual(["Graphs.base", "Tasks.base"]);
    expect(result.results).toHaveLength(2);
  });

  it("supports multiple views of one Base and reads that Base only once", async () => {
    const { resolver, graph, paths, read } = fixture();
    const result = await resolver.resolveAll(["[[Graphs.base#Graphs]]", "[[Graphs.base#Tasks]]"], graph);
    expect(paths(result)).toEqual(["A.md", "B.md", "C.md"]);
    expect(result.baseFiles).toHaveLength(1);
    expect(result.results).toHaveLength(2);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("preserves scalar, singleton-list, and empty configurations", async () => {
    const { resolver, graph, paths } = fixture();
    const scalar = await resolver.resolveAll("[[Graphs.base#Graphs]]", graph);
    const list = await resolver.resolveAll(["[[Graphs.base#Graphs]]"], graph);
    expect(paths(scalar)).toEqual(["A.md", "B.md"]);
    expect(list).toEqual(scalar);
    expect(await resolver.resolveAll([], graph)).toMatchObject({ files: [], baseFiles: [], results: [], filterId: null, source: "none" });
  });

  it("deduplicates repeated view references including display aliases and view-name casing", async () => {
    const { resolver, graph, read } = fixture();
    const result = await resolver.resolveAll(["[[Graphs.base#Graphs]]", "[[Graphs.base#graphs|My view]]"], graph);
    expect(result.results).toHaveLength(1);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it.each(["[[Missing.base#Test]]", "[[Graphs.base#Missing]]", "[[Graphs.base#Unsupported]]", "[[Graphs.base#Empty]]"])("retains valid results alongside %s", async (reference) => {
    const { resolver, graph, paths } = fixture();
    const result = await resolver.resolveAll([reference, "[[Tasks.base#waiting]]"], graph);
    expect(paths(result)).toEqual(["B.md", "C.md"]);
    expect(result.results[0].status).toBe(reference.includes("#Empty") ? "resolved"
      : reference.includes("#Unsupported") ? "filter-unsupported"
      : reference.includes("#Missing") ? "view-unresolved" : "base-unresolved");
  });

  it("isolates read errors to the failing connection", async () => {
    const { resolver, graph, paths, documents, first } = fixture();
    documents.delete(first.path);
    const result = await resolver.resolveAll(graph.frontmatter.connected_base_filter, graph);
    expect(paths(result)).toEqual(["B.md", "C.md"]);
    expect(result.results[0]).toMatchObject({ status: "base-unreadable", baseFile: first });
    expect(result.results[0].message).toContain("Base read failed");
  });

  it("applies each view's own limit before forming the union", async () => {
    const { resolver, graph, paths, documents, first, second } = fixture();
    documents.set(first.path, { views: [{ name: "Graphs", filters: 'kind == "graph"', limit: 1 }] });
    documents.set(second.path, { views: [{ name: "waiting", filters: 'status == "waiting"', limit: 1 }] });
    expect(paths(await resolver.resolveAll(graph.frontmatter.connected_base_filter, graph))).toEqual(["A.md", "B.md"]);
  });

  it("watches both Bases and refreshes the union when the second changes or is disconnected", async () => {
    const { app, resolver, graph, root, documents, second, paths } = fixture();
    Object.assign(graph.frontmatter,{rootNodeProperties:["members"],members:["[[Root.md]]"]});
    const watcher = new O3GraphDependencyWatcher();
    const view = Object.assign(Object.create(BasesGraphView.prototype), {
      app, file: graph, isFileMode: true, graphPropertyKeys: DEFAULT_GRAPH_PROPERTY_KEYS,
      defaultRootNodeProperties: [] as string[],
      baseViewFilterResolver: resolver, connectedBaseFilterResult: null,
      fileModeRootFiles: [root], fileModeFilterFiles: [], currentGraphFiles: [],
      globalLinkTypeRegistry: { getAll: () => [], getByPath: () => undefined }, activeGroups: [], activeLinkTypes: [], activeOverlayLinkTypes: [],
      noteTypeIdentifiers: { linkType: { property: "o3LinkType", value: "true" } },
      fileModeActiveGroupFiles: [], groupingRules: [], visibleLinkTypes: [], linkTypeFolder: "", dependencyWatcher: watcher,
      lastConnectedBaseFilterMessage: null, rebuildGraph: vi.fn()
    });
    expect(await view.refreshConnectedBaseFilterFiles()).toBe(true);
    expect(view.currentGraphFiles.map((file: TFile) => file.path)).toEqual(["Root.md", "A.md", "B.md", "C.md"]);
    expect(watcher.isWatched("Graphs.base")).toBe(true);
    expect(watcher.isWatched("Tasks.base")).toBe(true);
    expect(view.isRelevantMetadataChangeFile(second)).toBe(true);
    expect(watcher.emitGraphEvents(second, app.metadataCache)).toEqual([{ type: "BASE_FILTER_CHANGED", path: second.path }]);

    documents.set(second.path, { views: [{ name: "waiting", filters: 'file.name == "B"' }] });
    await view.handleConnectedBaseFilterModify(second);
    expect(paths(view.connectedBaseFilterResult)).toEqual(["A.md", "B.md"]);
    expect(view.rebuildGraph).toHaveBeenCalledTimes(1);
    documents.set(second.path, { filters: 'include == true', views: [{ name: "waiting", filters: 'status == "waiting"' }] });
    await view.refreshConnectedBaseFilterFiles();
    expect(paths(view.connectedBaseFilterResult)).toEqual(["A.md", "B.md", "C.md"]);
    graph.frontmatter.connected_base_filter = ["[[Graphs.base#Graphs]]"];
    await view.refreshConnectedBaseFilterFiles();
    expect(watcher.isWatched("Tasks.base")).toBe(false);
    expect(view.currentGraphFiles.map((file: TFile) => file.path)).toEqual(["Root.md", "A.md", "B.md"]);
    view.scheduleGraphHydration = vi.fn();
    await view.handleVaultRename(second, "PreviousTasks.base");
    expect(view.scheduleGraphHydration).toHaveBeenCalledExactlyOnceWith("connected-base-rename", 150);
  });
});

it("resolves graph files with root node properties", async () => {
  const { app, resolver, graph, documents, paths } = fixture();
  const before = structuredClone(documents);
  const view: any = Object.assign(Object.create(BasesGraphView.prototype), { app, file: graph, graphPropertyKeys: DEFAULT_GRAPH_PROPERTY_KEYS, defaultRootNodeProperties: ["parts"] });
  const fm = { ...graph.frontmatter, rootNodeProperties: [], parts: ["[[A.md]]"] };
  const result = await resolver.resolveAll(graph.frontmatter.connected_base_filter, graph);
  expect(paths(result)).toEqual(["A.md", "B.md", "C.md"]);
  expect(view.resolveRootNodeFilesFromGraphFrontmatter(fm).files).toEqual([]);
  const roots = view.resolveRootNodeFilesFromGraphFrontmatter(fm).files;
  const merged = view.mergeGraphFiles(roots, result.files);
  expect(paths({ files: merged })).toEqual(["A.md", "B.md", "C.md"]);
  expect(documents).toEqual(before);
  const fmDirect = { ...fm, rootNodeProperties: ["parts"] };
  const directRoots = view.resolveRootNodeFilesFromGraphFrontmatter(fmDirect);
  expect(directRoots.files).toHaveLength(1);
  const mergedDirect = view.mergeGraphFiles(directRoots.files, result.files);
  expect(paths({ files: mergedDirect })).toEqual(["A.md", "B.md", "C.md"]);
  expect(documents).toEqual(before);
});

function membershipFixture() {
  const data = fixture();
  const { app, resolver, graph, root } = data;
  const watcher = new O3GraphDependencyWatcher();
  const view = Object.assign(Object.create(BasesGraphView.prototype), {
    app,
    file: graph,
    isFileMode: true,
    graphPropertyKeys: DEFAULT_GRAPH_PROPERTY_KEYS,
    defaultRootNodeProperties: [] as string[],
    baseViewFilterResolver: resolver,
    connectedBaseFilterResult: null,
    fileModeRootFiles: [root],
    fileModeFilterFiles: [],
    currentGraphFiles: [],
    globalLinkTypeRegistry: { getAll: () => [], getByPath: () => undefined },
    activeGroups: [],
    activeLinkTypes: [],
    activeOverlayLinkTypes: [],
    noteTypeIdentifiers: { linkType: { property: "o3LinkType", value: "true" } },
    fileModeActiveGroupFiles: [], groupingRules: [], visibleLinkTypes: [],
    linkTypeFolder: "",
    dependencyWatcher: watcher,
    lastConnectedBaseFilterMessage: null,
    rebuildGraph: vi.fn()
  });
  const fm = graph.frontmatter as Record<string, unknown>;
  const stop = new Error("membership ready");
  Object.assign(view, {
    initialized: true,
    loadLinkTypeRegistry: vi.fn(),
    engine: { refreshOpenLensDefinitions: vi.fn(), setBadgeFarViewThreshold: vi.fn() },
    loadGraphFile: async () => fm,
    loadReferencedLinkTypesFromGraphFrontmatter: vi.fn(),
    scheduleGraphOpenRetry: () => false,
    readActiveGroupsValueWithDefaults: () => { throw stop; }
  });
  const query = vi.spyOn(resolver, "resolveAll");
  const compare = async (load = false) => {
    const headless = await resolveProjectMembership(app, graph, fm, DEFAULT_GRAPH_PROPERTY_KEYS, [], resolver);
    query.mockClear();
    if (load) await expect(view.reloadFromFile()).rejects.toBe(stop);
    else await view.refreshConnectedBaseFilterFiles();
    expect(query).toHaveBeenCalledTimes(1);
    expect(view.currentGraphFiles).toEqual(headless.files);
    expect(view.fileModeRootFiles).toEqual(headless.roots.files);
    expect(view.fileModeFilterFiles).toEqual(headless.bases.files);
    expect(view.getProjectMembership().sources).toEqual(headless.sources);
    expect(view.getProjectMembership().bases.results).toEqual(headless.bases.results);
    return headless;
  };
  return { ...data, view, fm, compare, watcher, query };
}

it("tracks project membership sources across property and base filters", async () => {
  const { graph, fm, compare, paths } = membershipFixture();
  const connections = fm.connected_base_filter;
  fm.rootNodeProperties = ["members"];
  fm.members = ["[[Root.md]]", "[[B.md]]"];
  fm.connected_base_filter = [];
  expect(paths(await compare(true))).toEqual(["Root.md", "B.md"]);
  fm.connected_base_filter = connections;
  expect(paths(await compare(true))).toEqual(["Root.md", "B.md", "A.md", "C.md"]);
  const restored = await compare();
  expect(restored.sources.get("B.md")?.length).toBe(3);
  fm.rootNodeProperties = [];
  const basesOnly = await compare();
  expect(basesOnly.sources.get("B.md")?.length).toBe(2);
  fm.connected_base_filter = [];
  expect(paths(await compare())).toEqual([]);
  expect(paths(await compare(true))).toEqual([]);
});

it("tracks membership edits", async () => {
  const { fm, compare, paths, root } = membershipFixture();
  fm.connected_base_filter = [];
  fm.rootNodeProperties = ["members", "related"];
  fm.members = ["[[Root.md]]", "[[Missing.md]]"];
  fm.related = "[[Root.md]]";
  expect(paths(await compare(true))).toEqual(["Root.md"]);
  fm.members = [];
  expect(paths(await compare())).toEqual(["Root.md"]);
  expect((await compare()).sources.get("Root.md")).toEqual([{ kind: "property", property: "related" }]);
  Object.assign(root, { path: "Moved.md" });
  fm.related = "[[Moved.md]]";
  expect(paths(await compare())).toEqual(["Moved.md"]);
  fm.related = [];
  expect(paths(await compare())).toEqual([]);
});

it("retains partial Base diagnostics and dependencies", async () => {
  const { fm, compare, paths, watcher } = membershipFixture();
  fm.connected_base_filter = ["[[Graphs.base#Graphs]]", "[[Graphs.base#Unsupported]]", "[[Lost.base#Missing]]"];
  const result = await compare();
  expect(paths(result)).toEqual(["A.md", "B.md"]);
  expect(result.bases.results.map(r => r.status)).toEqual(["resolved", "filter-unsupported", "base-unresolved"]);
  expect(watcher.isWatched("Graphs.base")).toBe(true);
});

it("discards stale refresh", async () => {
  const { view, query } = membershipFixture();
  query.mockImplementationOnce(async () => {
    await Promise.resolve();
    return { files: [], baseFiles: [], results: [], filterId: null, source: "none" as const };
  });
  const pending = view.refreshConnectedBaseFilterFiles();
  view.file = null;
  expect(await pending).toBe(false);
  expect(view.connectedBaseFilterResult).toBeNull();
});

it.each([true, false])("handles full Graph load overlapping Base refresh (refreshFirst=%s)", async (refreshFirst) => {
  const { view, query, notes } = membershipFixture();
  const result = (file: TFile): ConnectedBaseFilterResult => ({ files: [file], baseFiles: [], results: [], filterId: null, source: "none" });
  let finishLoad!: (value: ConnectedBaseFilterResult) => void;
  let finishRefresh!: (value: ConnectedBaseFilterResult) => void;
  query
    .mockImplementationOnce(() => new Promise<ConnectedBaseFilterResult>((resolve) => { finishLoad = resolve; }))
    .mockImplementationOnce(() => new Promise<ConnectedBaseFilterResult>((resolve) => { finishRefresh = resolve; }));
  const loaded = expect(view.reloadFromFile()).rejects.toThrow("membership ready");
  await vi.waitFor(() => expect(query).toHaveBeenCalledTimes(1));
  const refreshed = view.refreshConnectedBaseFilterFiles();
  if (refreshFirst) {
    finishRefresh(result(notes[1]));
    await refreshed;
    finishLoad(result(notes[0]));
    await loaded;
  } else {
    finishLoad(result(notes[0]));
    await loaded;
    finishRefresh(result(notes[1]));
    await refreshed;
  }
  expect(view.currentGraphFiles).toEqual([notes[1]]);
  expect(view.getProjectMembership().files).toEqual([notes[1]]);
});

it("keeps latest Base refresh result when first resolves late", async () => {
  const { view, query, notes } = membershipFixture();
  const result = (file: TFile): ConnectedBaseFilterResult => ({ files: [file], baseFiles: [], results: [], filterId: null, source: "none" });
  let finishFirst!: (value: ConnectedBaseFilterResult) => void;
  query
    .mockImplementationOnce(() => new Promise<ConnectedBaseFilterResult>((resolve) => { finishFirst = resolve; }))
    .mockImplementationOnce(() => Promise.resolve(result(notes[1])));
  const first = view.refreshConnectedBaseFilterFiles();
  const second = view.refreshConnectedBaseFilterFiles();
  await second;
  finishFirst(result(notes[0]));
  expect(await first).toBe(false);
  expect(view.currentGraphFiles).toEqual([notes[1]]);
});
