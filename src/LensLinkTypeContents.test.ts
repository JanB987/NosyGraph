import { describe, expect, it, vi } from "vitest";
import { TFile, type App } from "obsidian";
import { GraphEngine, restoreEmbeddedGraphDefinition } from "./GraphEngine";
import { BasesGraphView } from "./GraphView";
import { O3GraphState, type O3GraphRuntimeNodeSnapshot } from "./O3GraphState";
import { O3LinkType } from "./O3LinkType";

vi.mock("obsidian", () => ({
  TFile: class {}, TFolder: class {}, Component: class {}, Menu: class {},
  Modal: class {}, EditableFileView: class {}, FileView: class {}, Notice: class {}
}));

function file(name: string): TFile {
  return Object.assign(new TFile(), { path: name + ".md", basename: name.split("/").pop(), extension: "md" });
}

function snapshot(name: string, origin: O3GraphRuntimeNodeSnapshot["origin"] = { kind: "root" }): O3GraphRuntimeNodeSnapshot {
  const path = name + ".md";
  return { nodeId: path, path, x: 13, y: 29, pinned: true, origin, badges: {} };
}

function expansion(source: string, linkType: string): O3GraphRuntimeNodeSnapshot["origin"] {
  return { kind: "expansion", sourceNodeId: source + ".md", linkType };
}

function fixture() {
  const files = new Map(["Graph", "A", "B", "C", "Extra", "Explicit", "Obsolete", "Nested", "Types/Scope viewport", "Types/Nested", "Types/Relation"]
    .map((name) => [name + ".md", file(name)]));
  const frontmatter = {
    SCOPE: ["[[B|label]]", "[[A]]", "[[Missing]]"],
    deliverables: ["[[B]]", "[[C]]"],
    "scope-lens": ["[[Extra]]"],
    unrelated: ["[[Extra]]"]
  };
  const properties = new Map<string, Record<string, unknown>>([
    ["A.md", frontmatter],
    ["B.md", { related: ["[[C]]", "[[A]]", "[[Explicit]]"], nested: ["[[Nested]]"] }]
  ]);
  const app = {
    vault: {
      getAbstractFileByPath: (path: string) => files.get(path) ?? null,
      getMarkdownFiles: () => [...files.values()]
    },
    metadataCache: {
      getFileCache: (note: TFile) => ({ frontmatter: properties.get(note.path) }),
      getFirstLinkpathDest: (path: string, sourcePath = "") => {
        let candidate = path;
        if (candidate.startsWith("./") || candidate.startsWith("../")) {
          const parts = sourcePath.split("/").slice(0, -1);
          for (const part of candidate.split("/")) {
            if (!part || part === ".") continue;
            if (part === "..") parts.pop();
            else parts.push(part);
          }
          candidate = parts.join("/");
        }
        return files.get(candidate) ?? files.get(candidate + ".md") ?? null;
      }
    }
  } as unknown as App;
  const graph = files.get("Graph.md")!;
  const engine = new GraphEngine({} as HTMLElement, app, {
    initialSettings: {
      repulsionStrength: 1, centerStrength: 1, nodeRadius: 6, nodeConnectionSizeMultiplier: 0,
      nearRestVelocityThreshold: 0.05, restVelocityThreshold: 0.02, textFadeThreshold: 0.5
    },
    getMembershipOwnerPath: () => graph.path
  });
  const linkType = new O3LinkType(files.get("Types/Scope viewport.md")!, {
    key: "scope-lens", properties: [" SCOPE ", "deliverables"], linkType: "lens"
  });
  const nestedType = new O3LinkType(files.get("Types/Nested.md")!, { property: "nested", linkType: "lens" });
  const relation = new O3LinkType(files.get("Types/Relation.md")!, { property: "related" });
  const outer = { id: "a-instance", sourcePath: "A.md", label: "A", x: 100, y: 80, vx: 0, vy: 0, mass: 1, isBase: true, depth: 0 };
  const runtime = {
    nodeMap: engine["nodeMap"],
    nodes: engine["nodes"],
    containers: engine["embeddedGraphContainers"]
  };
  runtime.nodeMap.set(outer.id, outer);
  runtime.nodes.push(outer);
  Object.assign(engine, {
    activeNodeBadgeLinkTypes: [linkType, nestedType, relation],
    visibleNodeBadgeLinkTypes: [nestedType, relation],
    visibleLinkTypes: new Set(["related"]),
    requestRender: vi.fn()
  });
  // Unrelated active definitions can alias another field into a real read key.
  engine["activeLinkTypeExpansionPropertiesByProperty"].set("scope", ["scope", "unrelated"]);
  vi.spyOn(engine, "reheatSimulation").mockImplementation(() => {});
  function definition() { return engine.getLensEmbeddedGraphDefinition(outer.id, linkType.definitionId)!; }
  function snapshots() { return engine.getEmbeddedGraphSnapshots(definition().graphPath); }
  return { engine, runtime, graph, outer, linkType, nestedType, relation, frontmatter, definition, snapshots, files, properties };
}

function incomingFixture() {
  const names = [
    "Graph", "Atlas", "Bolt", "Cog", "Dodo", "Other", "Prose", "Unrelated",
    "Types/Children", "Types/NestedChildren"
  ];
  const files = new Map(names.map((name) => [name + ".md", file(name)]));
  const properties = new Map<string, Record<string, unknown>>([
    ["Atlas.md", {}],
    ["Bolt.md", {
      Parents: ["[[Atlas|Main assembly]]", "[[Other]]"],
      assemblies: ["[[Atlas]]"]
    }],
    ["Cog.md", {}],
    ["Dodo.md", {}],
    ["Prose.md", {}],
    ["Unrelated.md", { unrelated: ["[[Atlas]]"] }]
  ]);
  const app = {
    vault: {
      getAbstractFileByPath: (path: string) => files.get(path) ?? null,
      getMarkdownFiles: () => [...files.values()]
    },
    metadataCache: {
      getFileCache: (note: TFile) => ({ frontmatter: properties.get(note.path) }),
      getFirstLinkpathDest: (path: string, sourcePath = "") => {
        let candidate = path;
        if (candidate.startsWith("./") || candidate.startsWith("../")) {
          const parts = sourcePath.split("/").slice(0, -1);
          for (const part of candidate.split("/")) {
            if (!part || part === ".") continue;
            if (part === "..") parts.pop();
            else parts.push(part);
          }
          candidate = parts.join("/");
        }
        return files.get(candidate) ?? files.get(candidate + ".md") ?? null;
      }
    }
  } as unknown as App;
  const graph = files.get("Graph.md")!;
  const engine = new GraphEngine({} as HTMLElement, app, {
    initialSettings: {
      repulsionStrength: 1, centerStrength: 1, nodeRadius: 6, nodeConnectionSizeMultiplier: 0,
      nearRestVelocityThreshold: 0.05, restVelocityThreshold: 0.02, textFadeThreshold: 0.5
    },
    getMembershipOwnerPath: () => graph.path
  });
  const atlas = {
    id: "atlas-instance", sourcePath: "Atlas.md", label: "Atlas",
    x: 0, y: 0, vx: 0, vy: 0, mass: 1, isBase: true, depth: 0
  };
  engine["nodeMap"].set(atlas.id, atlas);
  engine["nodes"].push(atlas);
  const lensType = new O3LinkType(files.get("Types/Children.md")!, {
    key: "children-lens",
    properties: ["parents", "assemblies"],
    writeProperty: "parents",
    linkType: "lens",
    linkDiscoveryDirection: "incoming"
  });
  Object.assign(engine, {
    activeNodeBadgeLinkTypes: [lensType],
    visibleNodeBadgeLinkTypes: [],
    visibleLinkTypes: new Set(),
    requestRender: vi.fn()
  });
  vi.spyOn(engine, "reheatSimulation").mockImplementation(() => {});
  return {
    engine, atlas, lensType, files, properties,
    runtime: {
      nodeMap: engine["nodeMap"],
      nodes: engine["nodes"],
      containers: engine["embeddedGraphContainers"]
    },
    snapshots: () => engine.getEmbeddedGraphSnapshots(
      engine["lensRuntimeGraphPath"](lensType.definitionId)
    ),
    beforeOpening: JSON.stringify(Object.fromEntries(properties))
  };
}

describe("Lens LinkType viewport contents", () => {
  it("opens the incoming Children Lens on Atlas and discovers Bolt once with all contributing properties", async () => {
    const { engine, atlas, lensType, properties, beforeOpening } = incomingFixture();
    const definition = engine.getLensEmbeddedGraphDefinition(atlas.id, lensType.definitionId);

    expect(definition).not.toBeNull();
    expect(definition!.snapshots.map(({ path, origin, relationshipProperties }) => [
      path, origin, relationshipProperties
    ])).toEqual([
      ["Bolt.md", { kind: "root" }, ["parents", "assemblies"]]
    ]);

    await engine["toggleLensLinkType"](atlas, lensType);
    const [lens] = engine["embeddedGraphContainers"].values();
    expect(lens).toMatchObject({
      origin: atlas.id,
      originSourcePath: "Atlas.md",
      linkTypeId: lensType.definitionId
    });
    expect([...lens.memberIds].map((id) => engine["nodeMap"].get(id)?.sourcePath)).toEqual(["Bolt.md"]);
    expect(JSON.stringify(Object.fromEntries(properties))).toBe(beforeOpening);
  });

  it("deduplicates incoming aliases, relative links, and casing-colliding keys by resolved path", async () => {
    const { engine, atlas, lensType, files, properties, snapshots } = incomingFixture();
    files.set("Collision.md", file("Collision"));
    properties.set("Collision.md", {
      Parents: ["[[Atlas|Main assembly]]", "[[Atlas]]"],
      parents: ["[Atlas](./Atlas.md#section)"],
      assemblies: ["[[Atlas]]"],
      unrelated: ["[[Atlas]]"]
    });

    await engine["toggleLensLinkType"](atlas, lensType);

    expect(snapshots().map(({ path, relationshipProperties }) => [path, relationshipProperties])).toEqual([
      ["Bolt.md", ["parents", "assemblies"]],
      ["Collision.md", ["parents", "assemblies"]]
    ]);
  });

  it("excludes self-links and terminates on incoming cycles without duplicating the anchor", async () => {
    const { engine, atlas, lensType, properties, runtime, snapshots } = incomingFixture();
    properties.set("Atlas.md", { parents: ["[[Atlas]]", "[[Bolt]]"] });
    properties.set("Dodo.md", { parents: ["[[Bolt]]"] });
    await engine["toggleLensLinkType"](atlas, lensType);
    expect(snapshots().map(({ path }) => path)).toEqual(["Bolt.md"]);

    const bolt = [...runtime.nodeMap.values()].find(({ sourcePath }) => sourcePath === "Bolt.md")!;
    expect(engine.getLensEmbeddedGraphDefinition(bolt.id, lensType.definitionId)?.snapshots
      .map(({ path }) => path)).toEqual(["Dodo.md"]); // The enclosing Lens already owns Atlas.
  });

  it("opens an incoming Lens with an empty result and no relationship writes", async () => {
    const { engine, atlas, lensType, properties, runtime, snapshots } = incomingFixture();
    properties.set("Bolt.md", {});
    properties.set("Unrelated.md", { unrelated: ["[[Atlas]]"] });
    const before = JSON.stringify(Object.fromEntries(properties));
    await engine["toggleLensLinkType"](atlas, lensType);
    expect(snapshots()).toEqual([]);
    expect(runtime.containers.size).toBe(1);
    expect(JSON.stringify(Object.fromEntries(properties))).toBe(before);
  });

  it("keeps duplicate incoming paths independent in sibling nested branches", async () => {
    const { engine, atlas, lensType, files, properties, runtime } = incomingFixture();
    const nestedLensType = new O3LinkType(files.get("Types/NestedChildren.md")!, {
      key: "nested-children", properties: ["parents"], writeProperty: "parents",
      linkType: "lens", linkDiscoveryDirection: "incoming"
    });
    engine["activeNodeBadgeLinkTypes"].push(nestedLensType);
    properties.set("Dodo.md", { parents: ["[[Bolt]]", "[[Cog]]"] });
    properties.set("Cog.md", { parents: ["[[Atlas]]"] });
    await engine["toggleLensLinkType"](atlas, lensType);
    const outer = [...runtime.containers.values()][0]!;
    const boltId = [...outer.memberIds].find((id) => runtime.nodeMap.get(id)?.sourcePath === "Bolt.md")!;
    const cogId = [...outer.memberIds].find((id) => runtime.nodeMap.get(id)?.sourcePath === "Cog.md")!;
    const boltLens = engine.getLensEmbeddedGraphDefinition(boltId, nestedLensType.definitionId)!;
    const cogLens = engine.getLensEmbeddedGraphDefinition(cogId, nestedLensType.definitionId)!;
    expect(engine.expandEmbeddedGraph(boltId, boltLens)).toBe(true);
    expect(engine.expandEmbeddedGraph(cogId, cogLens)).toBe(true);
    const nestedContainers = [...runtime.containers.values()].filter(
      (container) => container.linkTypeId === nestedLensType.definitionId
    );
    expect(nestedContainers).toHaveLength(2);
    const dodoNodeIds = nestedContainers.map((container) => {
      const member = [...container.memberIds].map((id) => runtime.nodeMap.get(id)!);
      expect(member.map(({ sourcePath }) => sourcePath)).toEqual(["Dodo.md"]);
      return member[0]!.id;
    });
    expect(new Set(dodoNodeIds).size).toBe(2);

    engine.collapseEmbeddedGraph(boltId, boltLens.graphPath);
    expect([...runtime.containers.values()].some(
      (container) => container.key === nestedContainers[1]?.key
    )).toBe(true);
    expect(engine.getEmbeddedGraphSnapshotsForInstance(nestedContainers[1]!.key)
      .map(({ path }) => path)).toEqual(["Dodo.md"]);
  });

  it("refreshes an open incoming Lens after member edits and renames without reopening it", async () => {
    const { engine, atlas, lensType, files, properties, runtime, snapshots } = incomingFixture();
    await engine["toggleLensLinkType"](atlas, lensType);
    expect(snapshots().map(({ path }) => path)).toEqual(["Bolt.md"]);

    properties.set("Cog.md", { parents: ["[[Atlas]]"], unrelated: ["[[Other]]"] });
    engine.updateLinkDiscoveryIndexForFile(files.get("Cog.md")!);
    expect(engine.refreshOpenLensDefinitionsForSourcePath("Cog.md")).toBe(true);
    expect(snapshots().map(({ path }) => path)).toEqual(["Bolt.md", "Cog.md"]);

    properties.set("Bolt.md", { Parents: ["[[Other]]"], assemblies: [], unrelated: ["[[Atlas]]"] });
    engine.updateLinkDiscoveryIndexForFile(files.get("Bolt.md")!);
    expect(engine.refreshOpenLensDefinitionsForSourcePath("Bolt.md")).toBe(true);
    expect(snapshots().map(({ path }) => path)).toEqual(["Cog.md"]);
    expect(runtime.containers.size).toBe(1);

    const cog = files.get("Cog.md")!;
    const cogFrontmatter = properties.get("Cog.md")!;
    files.delete("Cog.md");
    properties.delete("Cog.md");
    Object.assign(cog, { path: "Cog2.md", name: "Cog2.md", basename: "Cog2" });
    files.set("Cog2.md", cog);
    properties.set("Cog2.md", cogFrontmatter);
    expect(engine.refreshOpenLensesAfterRename("Cog.md", "Cog2.md")).toBe(true);
    expect(snapshots().map(({ path }) => path)).toEqual(["Cog2.md"]);
    expect(runtime.containers.size).toBe(1);
  });

  it("reconciles a cut incoming member in place and keeps the surviving sibling", async () => {
    const { engine, atlas, lensType, files, properties, snapshots } = incomingFixture();
    properties.set("Cog.md", { parents: ["[[Atlas]]"] });
    await engine["toggleLensLinkType"](atlas, lensType);
    expect(snapshots().map(({ path }) => path).sort()).toEqual(["Bolt.md", "Cog.md"]);

    properties.set("Bolt.md", {
      Parents: ["[[Other]]"], assemblies: [], unrelated: ["[[Atlas]]"]
    });
    expect(engine.reconcileAfterPropertyCut([{
      file: files.get("Bolt.md")!,
      frontmatter: properties.get("Bolt.md")!,
      properties: new Set(["parents", "assemblies"]),
      rootMembership: false
    }])).toBe(true);
    expect(snapshots().map(({ path }) => path)).toEqual(["Cog.md"]);
    expect(files.has("Bolt.md")).toBe(true);
  });

  it("restores an incoming nested Lens branch from saved outer state", async () => {
    const { engine, atlas, lensType, files, properties, runtime } = incomingFixture();
    properties.set("Dodo.md", { parents: ["[[Bolt]]"] });
    const nestedLensType = new O3LinkType(files.get("Types/NestedChildren.md")!, {
      key: "nested-children", properties: ["parents"], writeProperty: "parents",
      linkType: "lens", linkDiscoveryDirection: "incoming"
    });
    engine["activeNodeBadgeLinkTypes"].push(nestedLensType);
    await engine["toggleLensLinkType"](atlas, lensType);
    const outer = [...runtime.containers.values()][0]!;
    const boltId = [...outer.memberIds].find((id) => runtime.nodeMap.get(id)?.sourcePath === "Bolt.md")!;
    const nested = engine.getLensEmbeddedGraphDefinition(boltId, nestedLensType.definitionId);
    expect(nested?.snapshots.map(({ path }) => path)).toEqual(["Dodo.md"]);

    const freshOuter = engine.getLensEmbeddedGraphDefinition(atlas.id, lensType.definitionId, [])!;
    engine.collapseEmbeddedGraph(atlas.id, freshOuter.graphPath);
    expect(runtime.containers.size).toBe(0);
    const restoredOuter = restoreEmbeddedGraphDefinition(freshOuter, {
      snapshots: freshOuter.snapshots,
      embeddedGraphs: [{
        graphPath: nested!.graphPath,
        originNodeId: "Bolt.md",
        expanded: true,
        linkTypeId: nestedLensType.definitionId,
        snapshots: nested!.snapshots
      }]
    });
    expect(engine.expandEmbeddedGraph(atlas.id, restoredOuter)).toBe(true);
    expect(runtime.containers.size).toBe(2);
    const restoredNested = [...runtime.containers.values()].find(
      (container) => container.originSourcePath === "Bolt.md"
    );
    expect(restoredNested).toBeDefined();
    expect(engine.getEmbeddedGraphSnapshotsForInstance(restoredNested!.key).map(({ path }) => path))
      .toEqual(["Dodo.md"]);
  });

  it("inherits live project badges without legacy visibility and reopens Parts under its member", () => {
    const { engine, runtime, outer, linkType, relation, definition, files, properties } = fixture();
    const parts = new O3LinkType(file("Outside/Parts"), { property: "parts", linkType: "lens" });
    files.set("DONE.md", file("DONE"));
    properties.set("B.md", { parts: ["[[DONE]]"] });
    const project = [linkType, parts, relation];
    linkType.lensLinkTypes = [];
    parts.lensLinkTypes = [relation.definitionId];
    engine["menuOptions"].projectBadges = () => engine["activeNodeBadgeLinkTypes"];
    Object.assign(engine, { canvas: { width: 900, height: 700 }, visibleNodeBadgeLinkTypes: [], visibleLinkTypes: new Set() });
    engine.setActiveLinkTypes(project);
    const fresh = definition();
    expect(fresh.snapshots.map(s => s.path)).toEqual(["B.md", "C.md"]);
    engine.expandEmbeddedGraph(outer.id, fresh);
    const [parent] = runtime.containers.values();
    const member = () => [...runtime.nodeMap.values()].find(n => n.sourcePath === "B.md")!;
    const badges = () => engine["getBadgeLinkTypesForNode"](member());
    engine["graphController"].replaceSelection([]);
    expect(project.some(d => engine["shouldRenderLinkTypeBadge"](member(), d))).toBe(false);
    expect(badges()).toEqual(project);
    engine["graphController"].replaceSelection([member().id]);
    expect(engine["shouldRenderLinkTypeBadge"](member(), parts)).toBe(true);
    expect(engine["shouldRenderLinkTypeBadge"](member(), relation)).toBe(true);
    expect(badges()).toEqual(project);
    expect(engine["getPersistableBadgeLinkTypesForNode"](member())).toEqual(project);
    engine.setActiveLinkTypes([linkType]);
    expect(badges()).toEqual([linkType]);
    expect(engine.getLensEmbeddedGraphDefinition(member().id, parts.definitionId)).toBeNull();
    engine.setActiveLinkTypes(project);
    const child = engine.getLensEmbeddedGraphDefinition(member().id, parts.definitionId)!;
    expect(child.snapshots.map(s => s.path)).toEqual(["DONE.md"]);
    engine.expandEmbeddedGraph(member().id, child);
    expect(parent.memberIds.size).toBe(2);
    for (const maximized of [true, false]) {
      engine["toggleGraphLensMaximized"](parent);
      expect(parent.lensMaximized).toBe(maximized);
      expect(badges()).toEqual(project);
    }
    engine.collapseEmbeddedGraph(outer.id, fresh.graphPath);
    engine.expandEmbeddedGraph(outer.id, restoreEmbeddedGraphDefinition(definition(), {
      snapshots: fresh.snapshots, embeddedGraphs: [{ graphPath: child.graphPath, originNodeId: "B.md",
        expanded: true, linkTypeId: parts.definitionId, snapshots: child.snapshots }]
    }));
    expect(runtime.containers.size).toBe(2);
    expect(badges()).toEqual(project);
    const done = [...runtime.nodeMap.values()].filter(n => n.sourcePath === "DONE.md");
    expect(done).toHaveLength(1);
    engine["graphController"].replaceSelection([]);
    expect(project.some(d => engine["shouldRenderLinkTypeBadge"](done[0], d))).toBe(false);
    expect(runtime.containers.size).toBe(2);
    engine["graphController"].replaceSelection([done[0].id]);
    expect(project.every(d => engine["shouldRenderLinkTypeBadge"](done[0], d))).toBe(true);
    expect(engine["getPersistableBadgeLinkTypesForNode"](done[0])).toEqual(project);
    expect([...runtime.nodeMap.values()].filter(n => n.sourcePath === "B.md")).toHaveLength(1);
  });

  it("keeps explicit empty and parent restrictions through nested badge lookup and restore", () => {
    const { engine, runtime, outer, linkType, nestedType, relation, definition } = fixture();
    linkType.lensLinkTypes = [];
    engine.expandEmbeddedGraph(outer.id, definition());
    const member = () => [...runtime.nodeMap.values()].find(n => n.sourcePath === "B.md")!;
    engine["graphController"].replaceSelection([member().id]);
    expect(engine["getBadgeLinkTypesForNode"](member())).toEqual([]);
    expect(engine.getLensEmbeddedGraphDefinition(member().id, nestedType.definitionId)).toBeNull();
    engine.collapseEmbeddedGraph(outer.id, definition().graphPath);
    linkType.lensLinkTypes = [nestedType.definitionId];
    engine.expandEmbeddedGraph(outer.id, definition());
    const child = () => engine.getLensEmbeddedGraphDefinition(member().id, nestedType.definitionId)!;
    expect(child().linkTypes).toEqual([nestedType]);
    nestedType.lensLinkTypes = [relation.definitionId];
    expect(child().linkTypes).toEqual([]);
    delete nestedType.lensLinkTypes;
    engine.expandEmbeddedGraph(member().id, child());
    const nested = [...runtime.nodeMap.values()].find(n => n.sourcePath === "Nested.md")!;
    expect(engine["getPersistableBadgeLinkTypesForNode"](nested)).toEqual([nestedType]);
    expect(engine.getLensEmbeddedGraphDefinition(nested.id, linkType.definitionId)).toBeNull();
  });

  it("materializes only the resolved targets from configured properties and keeps the outer anchor", () => {
    const { engine, runtime, outer, linkType, definition, snapshots } = fixture();
    const fresh = definition();
    expect(linkType.property).toBe("scope-lens");
    expect(fresh.snapshots.map(({ path, origin, relationshipProperties }) => [path, origin, relationshipProperties])).toEqual([
      ["B.md", { kind: "root" }, ["scope", "deliverables"]],
      ["C.md", { kind: "root" }, ["deliverables"]]
    ]);
    expect(engine.expandEmbeddedGraph(outer.id, fresh)).toBe(true);
    const [lens] = runtime.containers.values();
    expect(lens).toMatchObject({ origin: outer.id, originSourcePath: outer.sourcePath, linkTypeId: linkType.definitionId });
    expect(runtime.nodeMap.get(outer.id)).toBe(outer);
    expect([...lens.memberIds].map((id) => runtime.nodeMap.get(id)?.sourcePath)).toEqual(["B.md", "C.md"]);
    expect(snapshots().map(({ origin }) => origin)).toEqual([{ kind: "root" }, { kind: "root" }]);
    const [b, c] = [...lens.memberIds];
    expect(engine["getBadgeMembershipContext"](runtime.nodeMap.get(b)!, "B.md")).toMatchObject({
      ownerPath: outer.sourcePath, definitionId: linkType.definitionId, provenance: ["scope", "deliverables"]
    });
    expect(engine["edges"]).toEqual([expect.objectContaining({ from: b, to: c, type: "related", mode: "visible" })]);
  });

  it("captures the real note, canonical definition, and read union through nested Lens viewports", () => {
    const { engine, runtime, outer, definition, linkType, nestedType, relation } = fixture();
    engine.expandEmbeddedGraph(outer.id, definition());
    const [lens] = runtime.containers.values();
    const [b, c] = [...lens.memberIds];
    engine["toggleEmbeddedNodeExpansion"](runtime.nodeMap.get(b)!, relation, false);
    const nested = engine.getLensEmbeddedGraphDefinition(b, nestedType.definitionId)!;
    engine.expandEmbeddedGraph(b, nested);
    const childLens = [...runtime.containers.values()][1];
    const [member] = [...childLens.memberIds];
    const expanded = [...lens.memberIds].find(id => runtime.nodeMap.get(id)?.sourcePath === "Explicit.md")!;
    engine["graphController"].replaceSelection([b, c, member, expanded]);
    const selection = engine.getSelectedNodeCutRefs();
    expect(selection).toHaveLength(4);
    expect(selection.find(({ nodeId }) => nodeId === b)).toMatchObject({
      path: "B.md", contextId: lens.key,
      origin: { kind: "lens-membership", ownerPath: "A.md", provenance: ["scope", "deliverables"],
        definition: { definitionId: linkType.definitionId, readProperties: ["scope", "deliverables"] } }
    });
    expect(selection.find(({ nodeId }) => nodeId === c)?.origin.kind).toBe("lens-membership");
    expect(selection.find(({ nodeId }) => nodeId === member)).toMatchObject({ origin: {
      kind: "lens-membership", ownerPath: "B.md", definition: { definitionId: nestedType.definitionId }
    } });
    expect(selection.find(({ nodeId }) => nodeId === expanded)).toMatchObject({ path: "Explicit.md", origin: {
      kind: "relationship-expansion", owners: [{ sourcePath: "B.md", definition: { definitionId: relation.definitionId } }]
    } });
  });

  it("cuts an expansion with independent owners in place and prevents stale saved branches from reopening", () => {
    const { engine, runtime, outer, definition, relation, properties, files, snapshots } = fixture();
    properties.set("C.md", { related: ["[[Explicit]]"] });
    engine.expandEmbeddedGraph(outer.id, definition());
    const [lens] = runtime.containers.values();
    const [b, c] = [...lens.memberIds];
    engine["toggleEmbeddedNodeExpansion"](runtime.nodeMap.get(b)!, relation, false);
    engine["toggleEmbeddedNodeExpansion"](runtime.nodeMap.get(c)!, relation, false);
    const selected = [...lens.memberIds].find(id => runtime.nodeMap.get(id)?.sourcePath === "Explicit.md")!;
    engine["graphController"].replaceSelection([selected]);
    expect(engine.getSelectedNodeCutRefs()[0].origin).toMatchObject({
      kind: "relationship-expansion", owners: [{ sourcePath: "B.md" }, { sourcePath: "C.md" }]
    });
    const saved = snapshots();
    const cBefore = saved.find(({ path }) => path === "C.md");
    vi.spyOn(engine, "refreshMetadataRelationshipEdges").mockImplementation(() => {});
    vi.spyOn(engine as unknown as { rebuildEdges(): void }, "rebuildEdges").mockImplementation(() => {});
    properties.set("B.md", { related: ["[[C]]", "[[A]]"], nested: ["[[Nested]]"] });
    expect(engine.reconcileAfterPropertyCut([{ file: files.get("B.md")!, frontmatter: properties.get("B.md")!,
      properties: new Set(["related"]), rootMembership: false }])).toBe(true);
    expect(runtime.nodeMap.has(selected)).toBe(true);
    expect(engine.getSelectedNodeCutRefs()[0].origin).toMatchObject({
      kind: "relationship-expansion", owners: [{ sourcePath: "C.md" }]
    });
    properties.set("C.md", { related: [] });
    expect(engine.reconcileAfterPropertyCut([{ file: files.get("C.md")!, frontmatter: properties.get("C.md")!,
      properties: new Set(["related"]), rootMembership: false }])).toBe(true);
    expect(runtime.nodeMap.has(selected)).toBe(false);
    expect(engine.getSelectedNodeCutRefs()).toEqual([]);
    expect(snapshots().find(({ path }) => path === "C.md")).toEqual(cBefore);
    engine.collapseEmbeddedGraph(outer.id, definition().graphPath);
    expect(engine.expandEmbeddedGraph(outer.id, { ...definition(), snapshots: saved })).toBe(true);
    expect(snapshots().map(({ path }) => path)).not.toContain("Explicit.md");
  });

  it("refreshes to zero and back to one direct member with finite transforms", () => {
    const { engine, runtime, outer, frontmatter, definition, snapshots } = fixture();
    expect(engine.expandEmbeddedGraph(outer.id, definition())).toBe(true);
    frontmatter.SCOPE = [];
    frontmatter.deliverables = [];
    expect(engine.refreshOpenLensDefinitionsForSourcePath("A.md")).toBe(true);
    expect(snapshots()).toEqual([]);
    let [lens] = runtime.containers.values();
    engine["fitEmbeddedContainerViewToLens"](lens);
    expect(Object.values(engine["getEmbeddedContainerRenderTransform"](lens)).every(Number.isFinite)).toBe(true);
    frontmatter.SCOPE = ["[[C]]"];
    expect(engine.refreshOpenLensDefinitionsForSourcePath("A.md")).toBe(true);
    expect(snapshots().map(({ path }) => path)).toEqual(["C.md"]);
    [lens] = runtime.containers.values();
    engine["fitEmbeddedContainerViewToLens"](lens);
    expect(Object.values(engine["getEmbeddedContainerRenderTransform"](lens)).every(Number.isFinite)).toBe(true);
  });

  it("uses the legacy property only when the read-property list is absent", () => {
    const { linkType, definition, frontmatter } = fixture();
    frontmatter.SCOPE = ["[[B]]"];
    Object.assign(linkType, { properties: undefined, property: "scope" });
    expect(definition().snapshots.map(({ path }) => path)).toEqual(["B.md"]);
    Object.assign(linkType, { properties: [] });
    expect(definition().snapshots).toEqual([]);
  });

  it("migrates a saved Lens, preserving genuine expansions and pruning source-clone branches", async () => {
    const { engine, runtime, graph, outer, linkType, nestedType, relation, frontmatter, definition, snapshots } = fixture();
    const state = new O3GraphState(graph);
    const graphPath = definition().graphPath;
    const saved = [
      { ...snapshot("A"), badges: { "scope-lens": "expanded", related: "expanded" } as const },
      { ...snapshot("B", expansion("A", "scope-lens")), badges: { related: "expanded" } as const, relationshipProperties: ["scope"] },
      { ...snapshot("C", expansion("A", "scope-lens")), relationshipProperties: ["deliverables"] },
      snapshot("Explicit", expansion("B", "related")),
      snapshot("Obsolete", expansion("A", "related"))
    ];
    const parent = { originNodeId: outer.id, graphPath, expanded: true, linkTypeId: linkType.definitionId };
    state.setEmbeddedGraphExpansion(outer.id, graphPath, true, { lensWidth: 460, viewZoom: 0.75 }, [], linkType.definitionId);
    state.setEmbeddedGraphSnapshots(outer.id, graphPath, saved);
    const nestedPath = engine["lensRuntimeGraphPath"](nestedType.definitionId);
    for (const name of ["A.md", "B.md"]) {
      state.setEmbeddedGraphExpansion(name, nestedPath, true, { lensWidth: 380 }, [parent], nestedType.definitionId);
      state.setEmbeddedGraphSnapshots(name, nestedPath, [
        snapshot(name.slice(0, -3)),
        { ...snapshot("Nested", { kind: "expansion", sourceNodeId: name, linkType: "nested" }), relationshipProperties: ["nested"] }
      ], [parent]);
    }
    const reloaded = new O3GraphState(graph);
    reloaded.loadFromContent("```o3graph\n" + JSON.stringify(state.toPersistedState()) + "\n```");
    const view = Object.assign(Object.create(BasesGraphView.prototype), { graphState: reloaded, engine, file: graph });
    await view.restoreEmbeddedGraphExpansions();

    expect(snapshots()).toEqual([
      expect.objectContaining({ path: "B.md", origin: { kind: "root" }, pinned: true, x: 13, y: 29,
        badges: expect.objectContaining({ related: "expanded" }), relationshipProperties: ["scope", "deliverables"] }),
      expect.objectContaining({ path: "C.md", origin: { kind: "root" } }),
      expect.objectContaining({ path: "Explicit.md", origin: expansion("B", "related") }),
      // Restoring the expanded relation also resolves its live back-link, never the old root clone.
      expect.objectContaining({ path: "A.md", origin: expansion("B", "related"), pinned: false })
    ]);
    const [lens, child] = runtime.containers.values();
    expect(lens).toMatchObject({ lensWidth: 460, viewZoom: 0.75 });
    expect(child).toMatchObject({ originSourcePath: "B.md", graphPath: nestedPath, lensWidth: 380 });
    expect(engine.getEmbeddedGraphSnapshots(nestedPath)).toEqual([
      expect.objectContaining({ path: "Nested.md", origin: { kind: "root" }, pinned: true })
    ]);
    const persisted = engine.getEmbeddedGraphPersistenceSnapshot(lens.key)!;
    expect(persisted.ownerGraphPath).toBe(graph.path);
    expect(reloaded.setEmbeddedGraphSnapshots(outer.id, graphPath, persisted.snapshots, persisted.parentChain, false, persisted.originSourcePath)).toBe(true);
    expect(reloaded.listExpandedEmbeddedGraphs()[0].embeddedGraphs?.map(({ originNodeId }) => originNodeId)).toEqual(["B.md"]);

    const b = runtime.nodeMap.get(child.origin)!;
    engine["toggleEmbeddedNodeExpansion"](b, relation, false);
    engine["toggleEmbeddedNodeExpansion"](b, relation, false);
    engine.refreshOpenLensDefinitionsForSourcePath("A.md");
    expect(snapshots()).toContainEqual(expect.objectContaining({ path: "A.md", origin: expansion("B", "related") }));
    engine["toggleEmbeddedNodeExpansion"](runtime.nodeMap.get(b.id)!, relation, false);
    expect(snapshots().map(({ path }) => path)).toEqual(["B.md", "C.md"]);
    expect(runtime.containers.has(child.key)).toBe(true);
    frontmatter.SCOPE = [];
    frontmatter.deliverables = ["[[C]]"];
    engine.refreshOpenLensDefinitionsForSourcePath("A.md");
    expect(snapshots().map(({ path }) => path)).toEqual(["C.md"]);
    expect(runtime.containers.size).toBe(1);
  });
});
