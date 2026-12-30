import { it, expect, vi } from "vitest";
import { TFile, type App } from "obsidian";
vi.mock("obsidian", () => ({
  TFile: class {
  }
}));
import { DEFAULT_GRAPH_PROPERTY_KEYS } from "./GraphPropertyKeys";
import { resolveDirectRoots, resolveProjectMembership } from "./ProjectMembership";
function fixture() {
  const graph = Object.assign(new TFile(), { path: "Folder/Graph.md", extension: "md" });
  const a = Object.assign(new TFile(), { path: "Folder/A.md", extension: "md" });
  const b = Object.assign(new TFile(), { path: "Folder/B.md", extension: "md" });
  const byPath = new Map<string, TFile>([[graph.path, graph], [a.path, a], [b.path, b]]);
  const byName = new Map<string, TFile>([["A", a], ["B", b]]);
  const app = {
    vault: {
      getAbstractFileByPath: (p: string) => byPath.get(p) ?? null,
    },
    metadataCache: {
      getFirstLinkpathDest: (lp: string) => byName.get(lp.replace(/\.md$/, "")) ?? null,
      getFileCache: (f: TFile) => {
        if (f !== graph)
          return null;
        return {
          links: [
            { link: "B", original: "[[B]]" },
            { link: "B", original: "[[B|again]]" },
            { link: "Missing", original: "[[Missing]]" },
          ],
        };
      },
    },
  } as unknown as App;
  const keys = { ...DEFAULT_GRAPH_PROPERTY_KEYS, rootNodeProperties: "sources" };
  return { app, graph, a, b, keys };
}

it("resolves direct roots with defaults, property sources, and raw values", () => {
  const { app, graph, a, b, keys } = fixture();
  const fm: Record<string, unknown> = {
    Sources: ["parts", "None-type links", "related"],
    Parts: ["[[./A|alias]]", "[[Missing]]", "[[A]]"],
    related: "[[B]]",
  };
  const result = resolveDirectRoots(app, graph, fm, keys, ["other"]);
  undefined;
  expect(result.sources.get(a.path)).toEqual([{ kind: "property", property: "Parts" }]);
  expect(result.sources.get(b.path)).toEqual([
    { kind: "body" },
    { kind: "property", property: "related" },
  ]);
  expect(result.rawValues).toEqual([fm.Parts, undefined, fm.related]);
});

it("honors explicit empty overrides and falls back to defaults when absent, without writes", () => {
  const { app, graph, a, keys } = fixture();
  const fm = Object.freeze({ parts: "[[A]]" });
  expect(resolveDirectRoots(app, graph, fm, keys, ["parts"]).files).toEqual([a]);
  expect(resolveDirectRoots(app, graph, { ...fm, sources: [] }, keys, ["parts"]).files).toEqual([]);
  expect(resolveDirectRoots(app, graph, { ...fm, sources: null }, keys, ["parts"]).files).toEqual([]);
});

it("resolves base views and keeps roots property-only", async () => {
  const { app, graph, a, b, keys } = fixture();
  const baseFile = Object.assign(new TFile(), { path: "Index.base" });
  const common = {
    baseFile,
    filterId: "Index",
    source: "base-yaml" as const,
    status: "resolved" as const
  };
  const bases = {
    files: [b, a],
    baseFiles: [baseFile],
    results: [
      { ...common, files: [b, a], viewName: "All" },
      { ...common, files: [a], viewName: "More" },
      {
        ...common,
        files: [],
        status: "filter-unsupported" as const,
        viewName: "Broken",
        message: "unsupported"
      }
    ],
    filterId: "Index",
    source: "base-yaml" as const
  };
  const resolver = { resolveAll: vi.fn(async () => bases) };
  const result = await resolveProjectMembership(
    app,
    graph,
    { parts: "[[A]]", connected_base_filter: "Index" },
    keys,
    ["parts"],
    resolver
  );
  expect(result.files.map(f => f.path)).toEqual([a.path, b.path]);
  expect(result.roots.files.map(f => f.path)).toEqual([a.path]);
  expect(result.bases).toBe(bases);
  expect(resolver.resolveAll).toHaveBeenCalledTimes(1);
  expect(resolver.resolveAll).toHaveBeenCalledWith("Index", graph);
  expect(result.sources.get(a.path)).toEqual([
    { kind: "property", property: "parts" },
    { kind: "base", basePath: "Index.base", viewName: "All", filterId: "Index" },
    { kind: "base", basePath: "Index.base", viewName: "More", filterId: "Index" }
  ]);
  expect(result.roots.sources.get(a.path)).toEqual([{ kind: "property", property: "parts" }]);
});

it("needs no Base or engine", async () => {
  const { app, graph, keys } = fixture();
  const result = await resolveProjectMembership(app, graph, {}, keys, []);
  expect(result.files).toEqual([]);
  expect(result.bases.results).toEqual([]);
});
