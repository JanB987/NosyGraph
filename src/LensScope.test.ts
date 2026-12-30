import { it, expect } from "vitest";
import type { App, TFile } from "obsidian";
import type { O3LinkType } from "./O3LinkType";
import { lensScope, originGrouping } from "./LensScope";
import { lensPresentation } from "./gantt/Grouping";

it("R6d resolves wiki links and distinguishes inherited from explicit empty", () => {
  const d = { definitionId: "Links/D.md", isValid: true, isSupportedLinkType: true } as O3LinkType;
  const app = { metadataCache: { getFirstLinkpathDest: (path: string) => path === "D" ? { path: d.definitionId } : null } } as unknown as App;
  expect(lensScope(app, d, [d])).toBeUndefined();
  expect(lensScope(app, Object.assign(d, { lensLinkTypes: [] }), [d])).toEqual([]);
  expect(lensScope(app, Object.assign(d, { lensLinkTypes: ["[[D|Alias]]"] }), [d])).toEqual([d]);
});

it("R6d reads multiline target grouping with CRLF", async () => {
  const grouping = [{ by: "Group:Phase.md", order: "asc" }];
  const content = ["# Design", "```o3graph", JSON.stringify({ version: 2, ganttViewport: { grouping } }, null, 2), "```"].join("\r\n");
  const app = { vault: { cachedRead: () => content } } as unknown as App;
  expect(await originGrouping(app, {} as TFile, ["Phase.md"])).toEqual(grouping);
  const inactive: string[] = [];
  expect(await originGrouping(app, {} as TFile, [], path => inactive.push(path))).toEqual([]);
  expect(inactive).toEqual(["Phase.md"]);
});

it("R6d keeps child scopes separate across repeated outer placements and local folds", () => {
  const parent = { occurrence: "design", path: "Design", groups: new Map([["Phase.md", [{ id: "A", name: "A" }, { id: "B", name: "B" }]]]) };
  const child = { occurrence: "review", path: "Review", parentOccurrence: "design", branch: [{ definition: { definitionId: "Tasks" } }],
    lensRules: [{ by: "Task", order: "asc" }] };
  const lines = [{ row: parent }, { row: child }] as unknown as Parameters<typeof lensPresentation>[0];
  const show = (local = new Set<string>()) => lensPresentation(lines, [{ by: "Group:Phase.md", order: "asc" }], new Set(), local);
  const { entries, tree } = show();
  expect(tree.map(g => g.members.length)).toEqual([1, 1]);
  const keys = entries.flatMap(e => "heading" in e && e.heading.by === "Task" ? [e.heading.key] : []);
  expect(new Set(keys).size).toBe(2);
  expect(show(new Set([keys[0]])).entries.filter(e => "line" in e && e.line.row === child)).toHaveLength(1);
  Object.assign(child, { lensView: "graph" });
  expect(show().graphs.size).toBe(2);
});
