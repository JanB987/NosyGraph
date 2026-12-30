import { expect, it, vi } from "vitest";


vi.mock("obsidian", () => ({
  EditableFileView: class {}, FileView: class {}, Modal: class {}, Component: class {},
  TFile: class {}, TFolder: class {}, Menu: class {}, Notice: class {}
}));

import { BasesGraphView } from "./GraphView";
import { TFile } from "obsidian";
import { DEFAULT_NOTE_TYPE_IDENTIFIERS } from "./NoteTypeIdentifier";
import { DEFAULT_GRAPH_PROPERTY_KEYS } from "./GraphPropertyKeys";
import { GraphEngine } from "./GraphEngine";

it("R4c retires local editing and refreshes priority and relative icon sources independently", async () => {
  const files = ["A.md", "Folder/B.md"].map(path => Object.assign(new TFile(), { path, extension: "md" }));
  const data = new Map<any, any>([
    [files[0], { type: "graphStyleRule", property: "priority", value: "high", color: "red" }],
    [files[1], { type: "graphStyleRule", property: "status", value: "review", color: "blue", symbol: "./flag.svg" }]
  ]);
  const fm = { activeStyleRules: files.map(f => f.path) };
  const view = Object.assign(Object.create(BasesGraphView.prototype), {
    app: { vault: { getAbstractFileByPath: (p: string) => files.find(f => f.path === p) },
      metadataCache: { getFileCache: (f: any) => ({ frontmatter: data.get(f) ?? fm }),
      getFirstLinkpathDest: (p: string) => files.find(f => f.path === p) } },
    nodeMetadataCache: new Map([["Task", { priority: "high", status: "review" }]]),
    file: { path: "Project.md" }, graphPropertyKeys: DEFAULT_GRAPH_PROPERTY_KEYS,
    groupPropertyKeys: { icon: "symbol" }, noteTypeIdentifiers: DEFAULT_NOTE_TYPE_IDENTIFIERS,
    currentGraphFiles: [], engine: { refreshGroupStyles: vi.fn() },
    updateRelevantProperties: vi.fn(), rebuildGraph: vi.fn()
  });
  const raw = [{ property: "x", extension: 7 }];
  expect(view.serializePresentation({}, { groupingRules: raw }).groupingRules).toBe(raw);
  expect(view.serializePresentation({}, {})).not.toHaveProperty("groupingRules");
  expect(view.scheduleGroupingStateWrite).toBeUndefined();
  expect(GraphEngine.prototype).not.toHaveProperty("appendGroupingSettings");
  const check = async (color: string) => {
    await view.handleGraphEvent({ type: "GROUP_CHANGED" });
    expect(view.evaluateGroupingStyle("Task")).toEqual({ color, icon: "./flag.svg", iconSourcePath: files[1].path });
  };
  view.isFileMode = true;
  view.graphState = { legacyEmptyGroups: true };
  view.defaultActiveStyleRules = files.map(f => f.path);
  expect(view.readActiveGroupsValueWithDefaults({ activeGroups: ["old"] })).toEqual(fm.activeStyleRules);
  expect(view.readActiveGroupsValueWithDefaults({ activeStyleRules: [] })).toEqual([]);
  await check("red");
  fm.activeStyleRules.reverse();
  await check("blue");
  delete data.get(files[1]).color;
  await check("red");
  expect(view.engine.refreshGroupStyles).toHaveBeenCalledTimes(3);
  data.get(files[0]).type = "graphGroup";
  data.get(files[1]).type = "graphGroup";
  await view.handleGraphEvent({ type: "GROUP_CHANGED" });
  expect(view.groupingRules).toEqual([]);
});
