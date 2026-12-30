import { resolveProjectMembership } from "./ProjectMembership";
import { expect, it, vi } from "vitest";
import { TFile, type App } from "obsidian";

vi.mock("obsidian", () => ({
  TFile: class {}, TFolder: class {}, EditableFileView: class {}, FileView: class {}, Modal: class {}, Component: class {}, Menu: class {}, Notice: class {},
  parseYaml: (content: string) => JSON.parse(content)
}));

import { ObsidianBaseViewFilterResolver } from "./ObsidianBaseViewFilterResolver";
import { BasesGraphView } from "./GraphView";
import { O3GraphDependencyWatcher } from "./O3GraphDependencyWatcher";
import { DEFAULT_GRAPH_PROPERTY_KEYS } from "./GraphPropertyKeys";

import { DefaultLenses, normalizeDefaultLenses } from "./DefaultLenses";
import { DEFAULT_NOTE_TYPE_IDENTIFIERS as ids } from "./NoteTypeIdentifier";
import { DEFAULT_LINK_TYPE_PROPERTY_KEYS as props } from "./NoteTypePropertyKeys";
import { isObsidianGraphCapable } from "./ObsidianGraphCapability";

function fixture() {
  const file = (name: string, frontmatter: Record<string, unknown> = {}) => Object.assign(new TFile(), {
    path: name + ".md", basename: name.split("/").pop()!, extension: "md", frontmatter
  });
  const lens = (name: string, property: string[], direction: string) =>
    file(name, { o3LinkType: true, linkType: "lens", property, LinkDiscoveryDirection: direction });
  const graph = file("Atlas", { parts: "[[Bolt]]", items: ["[[Cog]]", "[[Atlas]]", "[[Missing]]"], visibleLinkTypes: [] });
  const root = file("Bolt");
  const cog = file("Cog", { owner: "[[Atlas]]" });
  const dial = file("Dial", { owner: "[[Atlas]]", items: "[[Echo]]" });
  const parts = lens("Outside/Parts", ["parts", "items"], "outgoing");
  const children = lens("Children", ["owner"], "incoming");
  const files = [graph, root, cog, dial, file("Echo"), parts, children, lens("Both", ["owner", "items"], "both"),
    lens("X/Dup", ["items"], "outgoing"), lens("Y/Dup", ["items"], "outgoing"),
    file("Invalid", { ...parts.frontmatter, writeProperty: "bad" }), file("Parent", { ...parts.frontmatter, linkType: "parent" })];
  const write = vi.fn();
  const bytes = "---\nparts: '[[Bolt]]'\n---\nProse\n```o3-graph-state\n{}\n```";
  const lookup = (path: string) => files.find(f => f.path === path || f.path === path + ".md") ?? null;
  const app = {
    vault: { getFiles: () => files, getMarkdownFiles: () => files, getAbstractFileByPath: lookup, modify: write, process: write, cachedRead: async () => bytes },
    fileManager: { processFrontMatter: write },
    metadataCache: { getFirstLinkpathDest: lookup, getFileCache: (f: typeof graph) => ({ frontmatter: f.frontmatter }) }
  } as unknown as App;
  const lenses = new DefaultLenses(app);
  const configure = (raw: unknown) => lenses.configure(normalizeDefaultLenses(raw), ref => ref.replace(/[\[\]]/g, ""), ids, props);
  configure("[[Outside/Parts]]\nChildren");
  const resolver = new ObsidianBaseViewFilterResolver(app);
  const keys = { ...DEFAULT_GRAPH_PROPERTY_KEYS, rootNodeProperties: "roots", connectedBaseFilter: "base" };
  const read = (fm = graph.frontmatter) => resolveProjectMembership(app, graph, fm, keys, ["parts"], resolver, undefined, lenses);
  return { app, resolver, graph, root, cog, dial, parts, children, lenses, configure, read, keys, write, bytes };
}

it("merges Atlas in order with every direct source and no recursive, self or missing targets", async () => {
  const { read, root, cog, dial, configure } = fixture();
  const result = await read();
  expect(result.files).toEqual([root, cog, dial]);
  expect(result.roots.files).toEqual([root]);
  expect(result.sources.get(root.path)).toHaveLength(2);
  expect(result.sources.get(cog.path)).toEqual([
    { kind: "lens", definitionId: "Outside/Parts.md", property: "items", direction: "outgoing" },
    { kind: "lens", definitionId: "Children.md", property: "owner", direction: "incoming" }
  ]);
  configure(["Both"]);
  expect((await read()).sources.get(cog.path)?.map(s => s.kind === "lens" && s.direction)).toEqual(["incoming", "outgoing"]);
});

it.each([{}, { roots: [] }, { roots: "" }, { roots: null }, { base: "[[Missing.base]]" }, { o3Graph: true }])(
  "preserves direct membership for %j", async override => {
    const { read, graph, root, configure } = fixture();
    if (!Object.keys(override).length) configure(undefined);
    expect((await read({ ...graph.frontmatter, ...override })).files).toEqual("roots" in override ? [] : [root]);
  }
);

it("enables only matching incoming notes and handles invalid references, duplicates and rename", async () => {
  const { app, graph, root, cog, dial, keys, configure, lenses, read, parts } = fixture();
  configure(["Children", "Children.md", "Dup", "Parent", "Invalid", "Missing", null]);
  expect(isObsidianGraphCapable(app, graph, {}, keys, [], ids.graph, lenses)).toBe(true);
  expect(isObsidianGraphCapable(app, root, {}, keys, [], ids.graph, lenses)).toBe(false);
  expect((await read()).sources.get(cog.path)).toHaveLength(1);
  configure(["Outside/Parts"]);
  const refs = lenses.renamed(["Outside/Parts"], parts.path, "[[Moved]]");
  parts.path = "Moved.md";
  configure(refs);
  expect((await read()).files).toEqual([root, cog]);
  expect((await read()).sources.get(cog.path)).toMatchObject([{ definitionId: "Moved.md" }]);
  configure([]);
  expect((await read()).files).not.toContain(dial);
  expect((await read()).files).toEqual([root]);
});

it("loads two outgoing default Lenses with empty root defaults through the actual file-mode check", async () => {
  const { app, graph, root, cog, dial, parts, children, lenses, configure, keys, write } = fixture();
  parts.path = "System/LinkTypes/LinkType - Lens - Parts.md";
  children.path = "System/LinkTypes/LinkType - Lens - SubTasks.md";
  parts.frontmatter.property = "parts";
  children.frontmatter.property = "subtasks";
  children.frontmatter.LinkDiscoveryDirection = "outgoing";
  graph.frontmatter = { parts: ["[[Bolt]]", "[[Atlas]]"], subtasks: ["[[Cog]]", "[[Dial]]"] };
  const bytes = "---\n" + JSON.stringify(graph.frontmatter) + "\n---\nBody";
  app.vault.read = vi.fn(async () => bytes);
  configure(["[[LinkType - Lens - Parts]]", "[[LinkType - Lens - SubTasks]]"]);
  const stop = new Error("membership ready");
  const view = Object.assign(Object.create(BasesGraphView.prototype), {
    globalLinkTypeRegistry: { getAll: () => [] }, app, file: graph, initialized: true, isFileMode: false,
    graphPropertyKeys: keys, noteTypeIdentifiers: ids, defaultRootNodeProperties: [],
    defaultLenses: lenses, graphSettings: {}, viewStateModel: { rootNodes: [] },
    engine: { getViewportSnapshot: () => ({ x: 0, y: 0, zoom: 1 }), refreshOpenLensDefinitions: vi.fn(), setBadgeFarViewThreshold: vi.fn(),
      setSimulationSettings: vi.fn(), setLinkTypeMenuSize: vi.fn() },
    loadLinkTypeRegistry: vi.fn(), loadReferencedLinkTypesFromGraphFrontmatter: vi.fn(),
    readActiveGroupsValueWithDefaults: () => { throw stop; }
  });
  await expect(view.reloadFromFile()).rejects.toBe(stop);
  expect(view.isFileMode).toBe(true);
  expect(view.isGraphCapablePath(graph.path)).toBe(true);
  expect(view.isGraphNotePath(graph.path)).toBe(false);
  expect(view.fileModeRootFiles).toEqual([]);
  expect(view.currentGraphFiles).toEqual([root, cog, dial]);
  expect(view.fileModeFilterFiles).toEqual([root, cog, dial]);
  configure(["[[LinkType - Lens - Parts]]"]);
  await expect(view.reloadFromFile()).rejects.toBe(stop);
  expect(view.currentGraphFiles).toEqual([root]);
  expect(write).not.toHaveBeenCalled();
});

it("matches file load, member refresh and reopen without writes or visible selectors", async () => {
  const { app, graph, resolver, root, lenses, read, keys, write, bytes, dial, configure } = fixture();
  const watcher = new O3GraphDependencyWatcher();
  const view = Object.assign(Object.create(BasesGraphView.prototype), {
    app,
    file: graph,
    isFileMode: true,
    graphPropertyKeys: keys, defaultLenses: lenses, defaultVisibleLinkTypes: ["owner"],
    defaultRootNodeProperties: ["parts"],
    baseViewFilterResolver: resolver,
    connectedBaseFilterResult: null,
    fileModeRootFiles: [root],
    fileModeFilterFiles: [],
    currentGraphFiles: [],
    globalLinkTypeRegistry: { getAll: () => [], getByPath: () => undefined },
    activeGroups: [],
    activeLinkTypes: [],
    activeOverlayLinkTypes: [],
    noteTypeIdentifiers: ids,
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
  await expect(view.reloadFromFile()).rejects.toBe(stop);
  expect(view.currentGraphFiles).toEqual((await read()).files);
  await view.buildGraph();
  expect(view.rebuildGraph).toHaveBeenCalledWith([root, ...view.fileModeFilterFiles]);
  expect(view.resolveVisibleLinkTypesFromYamlWithDefaults(fm)).toEqual([]);
  expect(view.fileModeRootFiles).toEqual([root]);
  dial.frontmatter.owner = [];
  lenses.update(dial);
  await view.refreshDefaultLenses(dial);
  expect(view.currentGraphFiles).toEqual((await read()).files);
  expect(view.currentGraphFiles).not.toContain(dial);
  expect(view.rebuildGraph).toHaveBeenLastCalledWith((await read()).files);
  configure([]);
  await view.refreshConnectedBaseFilterFiles();
  expect(view.currentGraphFiles).toEqual([root]);
  await expect(view.reloadFromFile()).rejects.toBe(stop);
  expect(view.currentGraphFiles).toEqual([root]);
  expect(write).not.toHaveBeenCalled();
  expect(await app.vault.cachedRead(graph)).toBe(bytes);
});
