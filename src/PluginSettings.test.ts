import { expect, it, vi } from "vitest";
import Plugin, { BasesGraphSettingTab } from "./main";

vi.mock("obsidian", () => ({
  App: class {}, EditableFileView: class {}, FileView: class {}, TFile: class {}, TFolder: class {},
  Modal: class {}, Notice: class {}, FuzzySuggestModal: class {}, MarkdownRenderChild: class {}, MarkdownView: class {},
  Plugin: class { constructor(public app: unknown) {} },
  PluginSettingTab: class { constructor(public app: unknown) {} },
  Setting: class {
    row: any;
    constructor(parent: any) { this.row = parent.createEl("setting"); }
    setName(name: string) { this.row.name = name; return this; }
    setDesc() { return this; }
    setClass() { return this; }
    setHeading() { this.row.heading = true; return this; }
    addText(cb: Function) {
      const field = this.row.createEl("field");
      cb({
        inputEl: field, setPlaceholder() { return this; }, setLimits() { return this; },
        addOptions() { return this; }, addOption() { return this; },
        setValue(v: unknown) { field.value = v; return this; }, getValue() { return field.value; },
        onChange(fn: Function) { field.change = fn; return this; },
        setButtonText() { return this; }, onClick(fn: Function) { field.click = fn; return this; }
      });
      return this;
    }
    addButton = this.addText;
    addDropdown = this.addText;
    addTextArea = this.addText;
    addToggle = this.addText;
    addSlider = this.addText;
    addColorPicker = this.addText;
  }
}));

function element(tag: string, attrs: any = {}) {
  const children: any[] = [];
  return {
    children, tag, ...attrs, addClass() {}, style: { setProperty() {} }, setAttribute() {},
    setText(text: string) { attrs.text = text; this.text = text; },
    empty() { children.length = 0; },
    createEl(name: string, props?: any) {
      const child: any = element(name, props);
      children.push(child);
      return child;
    },
    createDiv(props?: any) { return this.createEl("div", props); },
    all(): any[] { return [this, ...children.flatMap(child => child.all())]; }
  };
}

async function setup() {
  const app: any = { workspace: { getLeavesOfType: () => [] }, vault: { getMarkdownFiles: () => [] } };
  let saved: any = { freezeKeyOverride: "f", ganttBarKey: "b", showAllLinkTypeBadgesKey: "k",
    defaultActiveGroups: ["Old"], graphPropertyKeys: { activeGroupTypes: "OldKey", ganttSchedules: "Plans", visibleLinkTypes: "Seen", activeOverlayLinkTypes: "Other" },
    defaultVisibleLinkTypes: ["owner"], defaultLenses: ["Parts.md"], future: { list: [false, 0, "x"] } };
  const plugin: any = new Plugin(app, {} as any);
  plugin.loadData = async () => saved;
  plugin.saveData = vi.fn(async data => { saved = JSON.parse(JSON.stringify(data)); });
  plugin.applyGraphCapableNoteDefaultsToOpenViews = vi.fn();
  await plugin.loadPluginSettings();
  const root = element("root");
  const tab = Object.assign(new BasesGraphSettingTab(app, plugin), { containerEl: root as any });
  const control = (name: string) => {
    const rows = root.all().filter((n: { name: string }) => n.name === name);
    expect(rows, name).toHaveLength(1);
    return rows[0].children[0];
  };
  tab.display();
  return { tab, plugin, root, control, saved: () => saved };
}

it("R5b opens and reopens read-only with one mapping and a single membership subscription", async () => {
  const { root, plugin, tab, control } = await setup();
  expect(root.all().filter((n: { heading?: boolean }) => n.heading).map((n: { name: string }) => n.name)).toEqual([
    "General and defaults", "Interaction and shortcuts", "Graph", "Gantt", "Advanced property mappings"
  ]);
  for (const detail of root.all().filter((n: { tag: string }) => n.tag === "details")) {
    expect(detail.open).toBeFalsy();
    detail.open = true;
    detail.open = false;
  }
  expect(control("Gantt schedules").value).toBe("Plans");
  expect(control("Visible LinkTypes").value).toBe("Seen");
  expect(control("Overlay LinkTypes").value).toBe("Other");
  expect(control("Default Lenses").value).toBe("Parts.md");
  expect(control("Default LinkTypes (legacy Visible list)").value).toBe("owner");
  tab.display();
  expect(plugin.badgeMembershipPreference.listeners.size).toBe(1);
  tab.hide();
  expect(plugin.badgeMembershipPreference.listeners.size).toBe(0);
  await plugin.settingsWriteQueue;
  expect(plugin.saveData).not.toHaveBeenCalled();
});

it("R5b preserves unknown values, empty vs inherited schedules and queued membership saves", async () => {
  const { plugin, tab, control, saved } = await setup();
  expect(control("Default Gantt schedules").value).toBe("");
  const pending = plugin.badgeMembershipPreference.set(false);
  await control("Default Gantt schedules").change("[]");
  await pending;
  expect(saved()).toMatchObject({ future: { list: [false, 0, "x"] }, defaultGanttSchedules: [],
    freezeKeyOverride: "f", badgeInputAddToMembership: false, graphPropertyKeys: { ganttSchedules: "Plans" } });
  await plugin.loadPluginSettings();
  tab.display();
  expect(control("Default Gantt schedules").value).toBe("[]");
  await control("Default Gantt schedules").change(" ");
  expect(saved()).not.toHaveProperty("defaultGanttSchedules");
  await plugin.loadPluginSettings();
  tab.display();
  expect(control("Default Gantt schedules").value).toBe("");
  await control("Default Gantt schedules").change("B.md\nA.md");
  expect(saved().defaultGanttSchedules).toEqual(["B.md", "A.md"]);
});

it("R5b renders effective movement, refuses a taken reset and persists remaps across reopening", async () => {
  const { root, plugin, tab, control, saved } = await setup();
  const rows = () => root.all().find((n: { tag: string }) => n.tag === "tbody").children;
  const keys = () => rows().map((row: any) => row.children[1].children[0].value);
  expect(keys()).toEqual(["k", "f", "r", "b", "g", "n"]);
  rows()[0].children[4].children[0].onclick();
  expect(keys()[0]).toBe("k");
  expect(plugin.saveData).not.toHaveBeenCalled();
  for (const mode of ["starts", "bars", "edit"]) {
    await control("Default Gantt edit behavior").change(mode);
    expect(rows()[2].children[0].text).toBe(mode === "starts" ? "Edit only" : "Move start dates");
    expect(rows()[3].children[0].text).toBe(mode === "bars" ? "Edit only" : "Move bars");
  }
  rows()[3].children[4].children[0].onclick();
  rows()[0].children[4].children[0].onclick();
  const freeze = rows()[1].children[1].children[0];
  freeze.value = "z";
  freeze.onchange();
  await plugin.settingsWriteQueue;
  expect(saved().freezeKeyOverride).toBe("z");
  await plugin.loadPluginSettings();
  tab.display();
  expect(keys()).toEqual(["b", "z", "r", "shift", "g", "n"]);
});

it("R8 persists assignment mappings and preserves obsolete settings", async () => {
  const { plugin, tab, control, saved } = await setup();
  const field = control("Group assignment property key");
  expect(field.value).toBe("assignmentProperty");
  expect(plugin.saveData).not.toHaveBeenCalled();
  field.value = " Buckets ";
  field.onchange();
  await plugin.settingsWriteQueue;
  expect(saved()).toMatchObject({ groupTypeAssignmentKey: "Buckets", defaultActiveStyleRules: [], defaultActiveGroups: ["Old"], graphPropertyKeys: { activeGroupTypes: "OldKey" } });
  await plugin.loadPluginSettings();
  tab.display();
  expect(control("Group assignment property key").value).toBe("Buckets");
});
