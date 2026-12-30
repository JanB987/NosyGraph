import { describe, expect, it, vi } from "vitest";
import { EditableFileView, TFile } from "obsidian";
import { BasesGraphView } from "./GraphView";

vi.mock("obsidian", () => ({
  EditableFileView: class {}, FileView: class {}, Modal: class {}, Component: class {},
  TFile: class {}, TFolder: class {}, Menu: class {}, Notice: class {}, parseYaml: JSON.parse
}));

function fixture(): BasesGraphView {
  const file = Object.assign(new TFile(), { path: "Project.md" });
  return Object.assign(Object.create(BasesGraphView.prototype), {
    file, graphSettings: {}, graphTabMode: true,
    projectSelection: { owner: file, selected: [{ property: "parts" }] },
    applyFileBindingFromState: vi.fn(), refreshLeafHeader: vi.fn(),
    syncViewStateModelFromRuntime: vi.fn(), updateRelevantProperties: vi.fn()
  });
}

describe("optional host view state hooks", () => {
  const payload = { state: { activeLinkTypes: ["old"] } };

  it("restores project selection without host hooks", async () => {
    const view = fixture();
    await view.setViewState(payload);
    expect(view.getViewState()).toMatchObject({
      state: { file: "Project.md", graphTab: true, activeLinkTypes: ["parts"] }
    });
  });

  it("forwards host arguments and preserves host metadata and legacy grouping", async () => {
    const view = fixture();
    const setViewState = vi.fn(async () => {});
    const host = { type: "graph", state: { file: "Project.md", extra: 7, groupingRules: [{ legacy: true }] } };
    const getViewState = vi.fn(() => host);
    Object.assign(EditableFileView.prototype, { getViewState, setViewState });
    try {
      await view.setViewState(payload, false);
      expect(setViewState).toHaveBeenCalledWith(payload, false);
      expect(setViewState.mock.contexts[0]).toBe(view);
      expect(view.getViewState()).toMatchObject(host);
      expect(getViewState.mock.contexts[0]).toBe(view);
    } finally {
      Reflect.deleteProperty(EditableFileView.prototype, "getViewState");
      Reflect.deleteProperty(EditableFileView.prototype, "setViewState");
    }
  });
});
