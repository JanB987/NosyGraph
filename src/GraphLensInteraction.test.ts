import { afterEach, describe, expect, it, vi } from "vitest";
import { TFile, type App } from "obsidian";

vi.mock("obsidian", () => ({
  parseYaml: JSON.parse, TFile: class {}, TFolder: class {}, Component: class {}, Menu: class {},
  Modal: class {}, FileView: class {}, Notice: class {}
}));

import { ObsidianGraphLinkMutationHandler } from "./ObsidianGraphLinkMutationHandler";
import { O3GraphState } from "./O3GraphState";
import { GraphEngine } from "./GraphEngine";
import { O3LinkType } from "./O3LinkType";
import { DEFAULT_LINK_TYPE_PROPERTY_KEYS } from "./NoteTypePropertyKeys";

function file(path: string): TFile {
  const name = path.split("/").pop()!;
  return Object.assign(new TFile(), {
    path, name, basename: name.replace(/\.md$/i, ""), extension: "md"
  });
}

function fixture(nodeRadius = 6) {
  const origin = file("A.md");
  const member = file("B.md");
  const siblingMember = file("C.md");
  const definitions = file("Types/Scope.md");
  const files = new Map([origin, member, siblingMember, definitions].map((entry) => [entry.path, entry]));
  const frontmatter = new Map<string, Record<string, unknown>>([
    [origin.path, { scope: ["[[B]]"] }],
    [member.path, {}],
    [siblingMember.path, {}],
    [definitions.path, {}]
  ]);
  const app = {
    vault: {
      getAbstractFileByPath: (path: string) => files.get(path) ?? null,
      getMarkdownFiles: () => [...files.values()]
    },
    metadataCache: {
      getFileCache: (entry: TFile) => ({ frontmatter: frontmatter.get(entry.path) ?? {} }),
      getFirstLinkpathDest: (candidate: string) => [...files.values()].find(
        (entry) => entry.path === candidate || entry.path === `${candidate}.md` || entry.basename === candidate
      ) ?? null
    }
  } as unknown as App;
  const engine = new GraphEngine({} as HTMLElement, app, {
    initialSettings: {
      repulsionStrength: 1, centerStrength: 1, nodeRadius, nodeConnectionSizeMultiplier: 0,
      nearRestVelocityThreshold: 0.05, restVelocityThreshold: 0.02, textFadeThreshold: 0.5
    },
    getMembershipOwnerPath: () => "Graph.md"
  });
  const anchor = {
    id: origin.path, sourcePath: origin.path, label: "A",
    x: 200, y: 200, vx: 0, vy: 0, mass: 1, isBase: true, depth: 0
  };
  engine["nodeMap"].set(anchor.id, anchor);
  engine["nodes"].push(anchor);
  const lens = new O3LinkType(definitions, {
    key: "Scope", property: "scope", linkType: "lens",
    [DEFAULT_LINK_TYPE_PROPERTY_KEYS.linkDiscoveryDirection]: "outgoing"
  }, {
    ...DEFAULT_LINK_TYPE_PROPERTY_KEYS,
    linkDiscoveryDirection: "linkDiscoveryDirection"
  });
  Object.assign(engine, {
    activeNodeBadgeLinkTypes: [lens], visibleNodeBadgeLinkTypes: [], visibleLinkTypes: new Set(),
    requestRender: vi.fn(), reheatSimulation: vi.fn(),
    canvas: {
      width: 900, height: 700, style: {},
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 900, height: 700 })
    },
    container: {
      focus: vi.fn(), style: {},
      getBoundingClientRect: () => ({ left: 0, top: 0, right: 900, bottom: 700, width: 900, height: 700 })
    },
    camera: { x: 0, y: 0, zoom: 1 },
    clearNodeHoverPreview: vi.fn(), clearTopologyUpdateFreeze: vi.fn(),
    updateGraphLensCursor: vi.fn(), setGraphCursor: vi.fn()
  });
  const expansionChanged = vi.fn();
  engine["menuOptions"].onEmbeddedGraphExpansionChanged = expansionChanged;
  return { engine, origin, member, siblingMember, definitions, files, frontmatter, anchor, lens, expansionChanged };
}

function mouse(clientX: number, clientY: number, button = 0): MouseEvent {
  return { button, clientX, clientY, altKey: false, shiftKey: false } as MouseEvent;
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it("restores finite Lens offsets from the configured radius when the origin and saved offsets are missing", async () => {
  const { engine, anchor, lens } = fixture(30);
  await engine["toggleLensLinkType"](anchor, lens);
  const [container] = engine["embeddedGraphContainers"].values();
  if (!container) throw new Error("Expected an open Lens");
  engine["toggleGraphLensMaximized"](container);
  expect(container.lensMaximized).toBe(true);
  engine["nodeMap"].delete(anchor.id);
  engine["nodes"] = engine["nodes"].filter(node => node.id !== anchor.id);
  delete container.lensRestoreOffsetX;
  delete container.lensRestoreOffsetY;

  engine["toggleGraphLensMaximized"](container);

  expect(container.lensMaximized).toBe(false);
  expect(container.lensOffsetX).toBe(120);
  expect(container.lensOffsetY).toBe(-27);
  const bounds = engine["getGraphLensBounds"](container);
  for (const edge of [bounds.left, bounds.top, bounds.right, bounds.bottom]) {
    expect(Number.isFinite(edge)).toBe(true);
  }
});

describe("open Lens pointer gestures across refreshes", () => {
  it("continues a continuous move after an unchanged metadata refresh replaces the container", async () => {
    vi.useFakeTimers();
    const { engine, anchor, lens, expansionChanged } = fixture();
    await engine["toggleLensLinkType"](anchor, lens);
    const first = [...engine["embeddedGraphContainers"].values()][0]!;
    const bounds = engine["getGraphLensBounds"](first);
    const startX = bounds.left + 40;
    const startY = bounds.top + 9;

    engine["onMouseDown"](mouse(startX, startY));
    expect(engine["movingGraphLens"]).toBe(first);
    vi.advanceTimersByTime(400);
    engine["onMouseMove"](mouse(startX + 30, startY));
    expect(engine["getGraphLensBounds"](first).left).toBeCloseTo(bounds.left + 30);

    vi.advanceTimersByTime(1100);
    engine.refreshOpenLensDefinitions();
    const current = engine["embeddedGraphContainers"].get(first.key)!;
    expect(current).not.toBe(first);
    expect(engine["movingGraphLens"]).toBe(current);

    engine["onMouseMove"](mouse(startX + 70, startY));
    expect(engine["getGraphLensBounds"](current).left).toBeCloseTo(bounds.left + 70);
    engine["onMouseUp"](mouse(startX + 70, startY));
    expect(engine["movingGraphLens"]).toBeNull();
    expect(expansionChanged.mock.calls.at(-1)?.[4]).toMatchObject({
      lensOffsetX: current.lensOffsetX,
      lensWidth: current.lensWidth
    });
  });

  it("keeps alternating move, resize, and repeated gestures usable after refresh and release", async () => {
    vi.useFakeTimers();
    const { engine, anchor, lens } = fixture();
    await engine["toggleLensLinkType"](anchor, lens);
    const first = [...engine["embeddedGraphContainers"].values()][0]!;
    const bounds = engine["getGraphLensBounds"](first);

    engine["onMouseDown"](mouse(bounds.left + 40, bounds.top + 9));
    engine["onMouseMove"](mouse(bounds.left + 70, bounds.top + 19));
    engine.refreshOpenLensDefinitions();
    let current = engine["embeddedGraphContainers"].get(first.key)!;
    engine["onMouseMove"](mouse(bounds.left + 90, bounds.top + 29));
    engine["onMouseUp"](mouse(bounds.left + 90, bounds.top + 29));
    expect(engine["getGraphLensBounds"](current).left).toBeCloseTo(bounds.left + 50);
    expect(engine["getGraphLensBounds"](current).top).toBeCloseTo(bounds.top + 20);

    vi.advanceTimersByTime(250);
    engine.refreshOpenLensDefinitions();
    current = engine["embeddedGraphContainers"].get(first.key)!;
    const resized = engine["getGraphLensBounds"](current);
    engine["onMouseDown"](mouse(resized.right, (resized.top + resized.bottom) / 2));
    engine["onMouseMove"](mouse(resized.right + 25, (resized.top + resized.bottom) / 2));
    engine.refreshOpenLensDefinitions();
    current = engine["embeddedGraphContainers"].get(first.key)!;
    engine["onMouseMove"](mouse(resized.right + 60, (resized.top + resized.bottom) / 2));
    engine["onMouseUp"](mouse(resized.right + 60, (resized.top + resized.bottom) / 2));
    expect(engine["getGraphLensBounds"](current).right - engine["getGraphLensBounds"](current).left)
      .toBeCloseTo(resized.right - resized.left + 60);

    vi.advanceTimersByTime(1500);
    engine.refreshOpenLensDefinitions();
    current = engine["embeddedGraphContainers"].get(first.key)!;
    const nextBounds = engine["getGraphLensBounds"](current);
    engine["onMouseDown"](mouse(nextBounds.left + 40, nextBounds.top + 9));
    engine["onMouseMove"](mouse(nextBounds.left + 55, nextBounds.top + 9));
    engine["onMouseUp"](mouse(nextBounds.left + 55, nextBounds.top + 9));
    expect(engine["getGraphLensBounds"](current).left).toBeCloseTo(nextBounds.left + 15);
  });

  it("keeps a running move gesture attached after a member edit refreshes the viewport", async () => {
    vi.useFakeTimers();
    const { engine, anchor, lens, origin, frontmatter } = fixture();
    await engine["toggleLensLinkType"](anchor, lens);
    const first = [...engine["embeddedGraphContainers"].values()][0]!;
    const bounds = engine["getGraphLensBounds"](first);
    const startX = bounds.left + 40;
    const startY = bounds.top + 9;

    engine["onMouseDown"](mouse(startX, startY));
    engine["onMouseMove"](mouse(startX + 20, startY + 8));
    vi.advanceTimersByTime(1100);
    frontmatter.set(origin.path, { scope: ["[[C]]"] });
    expect(engine.refreshOpenLensDefinitionsForSourcePath(origin.path)).toBe(true);
    const current = engine["embeddedGraphContainers"].get(first.key)!;
    expect(current).not.toBe(first);
    expect(engine.getEmbeddedGraphSnapshotsForInstance(current.key).map(({ path }) => path))
      .toEqual(["C.md"]);
    expect(engine["movingGraphLens"]).toBe(current);

    engine["onMouseMove"](mouse(startX + 60, startY + 8));
    expect(engine["getGraphLensBounds"](current).left).toBeCloseTo(bounds.left + 60);
    engine["onMouseUp"](mouse(startX + 60, startY + 8));
    expect(engine["movingGraphLens"]).toBeNull();
  });
});

async function dragFixture(direction = "outgoing") {
  const f = fixture();
  const { engine, anchor, definitions, frontmatter, files } = f;
  files.set("Graph.md", file("Graph.md"));
  const keys = { ...DEFAULT_LINK_TYPE_PROPERTY_KEYS, linkDiscoveryDirection: "linkDiscoveryDirection" };
  engine["menuOptions"].linkTypePropertyKeys = keys;
  const fm = { key: "Scope", property: "scope", linkType: "lens", linkDiscoveryDirection: direction };
  frontmatter.set(definitions.path, fm);
  if (direction === "incoming") frontmatter.set("B.md", { scope: ["[[A]]"] });
  const lens = new O3LinkType(definitions, fm, keys);
  Object.assign(engine, { activeNodeBadgeLinkTypes: [lens], visibleNodeBadgeLinkTypes: [lens],
    scheduleBadgeExpansionRefresh: vi.fn(), startSimulation: vi.fn(), findBadgeDropTargetAtClientPosition: () => null });
  const write = vi.fn(async (note: TFile, change: (data: Record<string, unknown>) => void) =>
    change(frontmatter.get(note.path)!));
  const app = engine["app"];
  Object.assign(app, { fileManager: { processFrontMatter: write, generateMarkdownLink: (note: TFile) => "[[" + note.basename + "]]" } });
  const handler = new ObsidianGraphLinkMutationHandler(app);
  const drop = vi.fn(handler.applyBadgeDrop.bind(handler));
  const save = vi.fn();
  Object.assign(engine["menuOptions"], { onGraphLinkBadgeDrop: drop, onEmbeddedNodePositionChanged: save });
  await engine["toggleLensLinkType"](anchor, lens);
  const child = engine["nodes"].find(n => n.sourcePath === "B.md")!;
  async function drag(node = child, dx = 12, destination = node) {
    if (node.embeddedInstanceId) engine["focusGraphLens"](engine["embeddedGraphContainers"].get(node.embeddedInstanceId)!);
    const start = engine["getRenderedNodeCenter"](node);
    const end = engine["getRenderedNodeCenter"](destination);
    engine["onMouseDown"](mouse(start.x, start.y));
    expect(engine["pressedNode"]?.id).toBe(node.id);
    engine["onMouseMove"](mouse(end.x + dx, end.y));
    engine["onMouseUp"](mouse(end.x + dx, end.y));
    await Promise.all(drop.mock.results.map(r => r.value));
  }
  return { ...f, lens, child, drag, write, save, drop, handler };
}

it.each([5, 6, 12])("keeps membership after a %i px move", async dx => {
  const { drag, write, save } = await dragFixture();
  await drag(undefined, dx);
  expect(write).not.toHaveBeenCalled();
  expect(save).toHaveBeenCalledTimes(dx > 5 ? 1 : 0);
});

it("reopens the saved position after a member drag", async () => {
  const { engine, child, drag, save } = await dragFixture();
  const state = new O3GraphState(file("Graph.md"));
  const before = engine.getEmbeddedGraphPersistenceSnapshot(child.embeddedInstanceId!)!;
  state.setEmbeddedGraphExpansion(before.originNodeId, before.graphPath, true);
  save.mockImplementation(({ instanceId }: { instanceId: string }) => {
    const row = engine.getEmbeddedGraphPersistenceSnapshot(instanceId)!;
    state.setEmbeddedGraphSnapshots(row.originNodeId, row.graphPath, row.snapshots);
  });
  await drag();
  const reopened = new O3GraphState(file("Graph.md"));
  reopened.loadFromContent("```o3graph\n" + JSON.stringify(state.toPersistedState()) + "\n```");
  const saved = save.mock.calls[0]![0];
  expect(saved.x).not.toEqual(before.snapshots[0]!.x);
  expect(reopened.listExpandedEmbeddedGraphs()[0]?.snapshots?.[0]).toMatchObject({ x: saved.x, y: saved.y });
});

type DragFixture = Awaited<ReturnType<typeof dragFixture>>;
function external(f: DragFixture, path = "C.md") {
  const node = { ...f.anchor, id: "external", sourcePath: path, isBase: false, x: 45, y: 55 };
  f.engine["nodes"].push(node);
  f.engine["nodeMap"].set(node.id, node);
  return node;
}

it.each(["incoming", "outgoing"])("adds once to the defining %s Lens despite child scope", async direction => {
  const f = await dragFixture(direction);
  const { engine, child, drag, write, frontmatter, lens } = f;
  const body = engine["embeddedGraphContainers"].get(child.embeddedInstanceId!)!;
  body.scopedLens = true;
  body.linkTypes = [new O3LinkType(file("Other.md"), { key: "Parts", property: "parts", linkType: "lens" })];
  const node = external(f);
  await drag(node, 10, child);
  expect(f.drop.mock.calls[0]?.[0].definitionId).toBe(lens.definitionId);
  expect(frontmatter.get(direction === "incoming" ? "C.md" : "A.md")?.scope)
    .toEqual(direction === "incoming" ? ["[[A]]"] : ["[[B]]", "[[C]]"]);
  node.x = 45;
  node.y = 55;
  await drag(node, 10, child);
  expect(f.drop).toHaveBeenCalledTimes(2);
  expect(write).toHaveBeenCalledTimes(1);
});

it("leaves an aliased member intact when another placement lands inside", async () => {
  const f = await dragFixture();
  f.frontmatter.set("A.md", { scope: ["[[B|alias]]"] });
  await f.drag(external(f, "B.md"), 10, f.child);
  expect(f.drop).toHaveBeenCalledOnce();
  expect(f.write).not.toHaveBeenCalled();
});

it.each(["close", "direction", "owner"])("rejects a stale body after queued %s change", async change => {
  const f = await dragFixture();
  f.drop.mockImplementation(request => f.handler.applyBadgeDrop({ ...request, prepareValidation: async () => {
    if (change === "close") f.engine["embeddedGraphContainers"].clear();
    if (change === "direction") f.frontmatter.get(f.definitions.path)!.linkDiscoveryDirection = "incoming";
    if (change === "owner") f.files.set("A.md", file("A.md"));
  }}));
  await f.drag(external(f), 10, f.child);
  expect(f.drop).toHaveBeenCalledOnce();
  expect(f.write).not.toHaveBeenCalled();
});

it("removes both selected links on a deliberate badge hit and preserves neighbours", async () => {
  const f = await dragFixture();
  const node = external(f);
  f.frontmatter.set("A.md", { scope: ["[[B]]", "[[C]]", "[[Other]]"] });
  f.engine["selectOnlyNode"](node.id);
  f.engine["toggleNodeSelection"](f.child.id);
  Object.assign(f.engine, { findBadgeDropTargetAtClientPosition: () => ({ nodeId: "A.md", linkType: f.lens.definitionId }) });
  await f.drag(node);
  expect((await f.drop.mock.results[0]!.value).removed.sort()).toEqual(["B.md", "C.md"]);
  expect(f.frontmatter.get("A.md")?.scope).toEqual(["[[Other]]"]);
});

it("keeps nested and sibling memberships on child and multi-selection moves", async () => {
  const f = await dragFixture();
  const { engine, frontmatter, files, lens, anchor, drag, write, save } = f;
  await engine["toggleLensLinkType"](anchor, lens);
  files.set("Leaf.md", file("Leaf.md"));
  frontmatter.set("A.md", { scope: ["[[B]]", "[[C]]"] });
  for (const path of ["B.md", "C.md"]) frontmatter.set(path, { scope: ["[[Leaf]]"] });
  await engine["toggleLensLinkType"](anchor, lens);
  const children = engine["nodes"].filter(n => n.embeddedInstanceId);
  expect(children).toHaveLength(2);
  for (const child of children) await engine["toggleLensLinkType"](child, lens);
  const leaves = engine["nodes"].filter(n => n.sourcePath === "Leaf.md");
  expect(leaves).toHaveLength(2);
  expect(leaves[0]!.embeddedInstanceId).not.toBe(leaves[1]!.embeddedInstanceId);
  leaves.forEach((leaf, i) => {
    Object.assign(engine["embeddedGraphContainers"].get(leaf.embeddedInstanceId!)!, {
      lensOffsetY: 340, lensOffsetX: i ? -320 : 80
    });
  });
  await drag(children[0]!);
  expect(save).toHaveBeenCalledOnce();
  await drag(leaves[1]!);
  expect(save).toHaveBeenCalledTimes(2);
  engine["selectOnlyNode"](leaves[0]!.id);
  engine["toggleNodeSelection"](children[0]!.id);
  await drag(leaves[0]!);
  expect(save).toHaveBeenCalledTimes(4);
  expect(write).not.toHaveBeenCalled();
  expect(f.drop).not.toHaveBeenCalled();
});
