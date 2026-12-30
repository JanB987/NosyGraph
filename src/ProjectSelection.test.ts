import { timelineLayout } from "./gantt/Timeline";
import { GraphEngine } from "./GraphEngine";
import { O3GraphDocumentStore } from "./O3GraphDocumentStore";
import { O3LinkType } from "./O3LinkType";
import { DEFAULT_LINK_TYPE_PROPERTY_KEYS as keys } from "./NoteTypePropertyKeys";
import { inspectAppearance } from "./ConnectionAppearance";
import { connectionLayer } from "./gantt/Connections";
import { GanttView } from "./GanttView";
import Plugin from "./main";
import { ObsidianBaseViewFilterResolver } from "./ObsidianBaseViewFilterResolver";
import { LinkTypesModal, projectTabs } from "./LinkTypesModal";
import { CreateLinkTypeModal } from "./CreateLinkTypeModal";
import { expect, it, vi } from "vitest";
import { parse } from "yaml";
import { LinkTypeDefinitions } from "./LinkTypeDefinitions";
import { TFile, TFolder } from "obsidian";
import { BasesGraphView } from "./GraphView";
import { lensRows } from "./gantt/LensRows";
import { DEFAULT_GRAPH_PROPERTY_KEYS } from "./GraphPropertyKeys";
import { DEFAULT_NOTE_TYPE_IDENTIFIERS } from "./NoteTypeIdentifier";
import { LinkTypeRegistry } from "./LinkTypeRegistry";
import { changed, draftSelection, type ProjectSelection } from "./ProjectSelection";
import { saveProjectSelection } from "./ProjectSelectionSave";
import { queueGraphDocumentMutation } from "./GraphDocumentMutationQueue";

vi.mock("obsidian", async () => ({
  Setting: class {
    constructor(private host: any) {}
    name = "";
    setName(name: string) { this.name = name; return this; }
    setDesc() { return this; }
    addToggle(cb: Function) { return this.addText(cb); }
    addButton(cb: Function) {
      const field = this.host.createEl("button");
      cb({ setButtonText(text: string) { field.textContent = text; return this; },
        setCta() { return this; }, setDisabled() {}, onClick(fn: Function) { field.onclick = fn; } });
      return this;
    }
    addText(cb: Function) {
      const field = this.host.createEl("input", { text: this.name });
      cb({ setPlaceholder(v: string) { field.placeholder = v; return this; },
        setDisabled() { return this; }, setValue(v: string) { field.value = v; return this; },
        addOption() { return this; }, inputEl: field, onChange(fn: Function) { field.change = fn; } });
    }
    addDropdown(cb: Function) { this.addText(cb); }
  },
  TFile: class {}, TFolder: class {}, EditableFileView: class {
    actions = new Map();
    constructor(public leaf: any) { Object.assign(this, { app: leaf.app, file: leaf.file }); }
    icons = new Map();
    addAction(icon: string, title: string, fn: Function) {
      this.icons.set(title, icon);
      this.actions.set(title, fn);
      return { remove: () => { this.actions.delete(title); this.icons.delete(title); } };
    }
  }, FileView: class {}, Modal: class {
    constructor(public app: any) {}
    contentEl = element();
    modalEl = element();
    setTitle() {}
    open() { (this as any).onOpen(); }
    close() { (this as any).onClose?.(); }
  }, stringifyYaml: (await import("yaml")).stringify,
  MarkdownRenderChild: class {}, MarkdownView: class {}, Plugin: class {}, PluginSettingTab: class {},
  FuzzySuggestModal: class {}, SuggestModal: class {}, parseYaml: (await import("yaml")).parse
}));

function fixture(fields = "") {
  const notes = new Map<string, any>();
  function make(path: string, yaml: string) {
    const file = Object.assign(new TFile(), { path, basename: path.split("/").pop()!.slice(0,-3),
      stat: { mtime: 1 }, extension: "md", text: "---\r\n" + yaml.replace(/\n/g,"\r\n") + "\r\n---\r\nBody\n%%state%%" });
    notes.set(path, file);
    return file;
  }
  const owner = make("P/One.md", "o3Graph: true\n# keep\nother: old # text" + fields);
  const two = make("Two.md", "o3Graph: true");
  const task = make("Task.md", "dateStart: 2026-01-01");
  const lens = "o3LinkType: true\nlinkType: lens\nproperty: parent";
  make("P/Parts.md", lens);
  make("Types/Parts.md", lens);
  make("Types/A.md", "o3LinkType: true\nlinkType: Force Based\nproperty: [first, PARENT]");
  make("Types/B.md", "o3LinkType: true\nlinkType: Force Based\nproperty: parent");
  const fm = (f: any) => parse(f.text.split("---")[1]);
  const lookup = (path: string) => notes.get(path) ?? notes.get(path + ".md");
  const process = vi.fn(async (file, fn) => file.text = fn(file.text));
  const app: any = {
    metadataCache: { getFileCache: (file: any) => ({ frontmatter: fm(file) }),
      getFirstLinkpathDest: (p: string, source: string) => lookup(source.slice(0,source.lastIndexOf("/") + 1) + p) ?? lookup(p)
        ?? [...notes.values()].find(f => f.basename === p) },
    vault: { getFiles: () => [...notes.values()], getAbstractFileByPath: lookup, read: async (f: any) => f.text, process }
  };
  const settings = { graphPropertyKeys: { ...DEFAULT_GRAPH_PROPERTY_KEYS, activeLinkTypes: "use",
    activeOverlayLinkTypes: "extra", visibleLinkTypes: "show" }, linkTypeFolder: "Types",
    defaultVisibleLinkTypes: ["[[Types/Parts]]"], noteTypeIdentifiers: DEFAULT_NOTE_TYPE_IDENTIFIERS };
  async function graph(file = owner, inspect?: (selectors: string[], defs: O3LinkType[]) => void): Promise<ProjectSelection> {
    const registry = new LinkTypeRegistry(app, "Types");
    await registry.load();
    const view = Object.assign(Object.create(BasesGraphView.prototype), settings,
      { app, file, actions: new Map(), icons: new Map(), linkTypeRegistry: new Map(), globalLinkTypeRegistry: registry, graphNotePersistenceEnabled: true });
    await view.readProjectSelection(file, fm(file), () => true);
    expect(view.getAllRuntimeLinkTypeDefinitions()).toEqual(view.activeLinkTypes);
    inspect?.(view.visibleLinkTypes, view.activeLinkTypes);
    expect(view.activeOverlayLinkTypes).toEqual([]);
    return view.projectSelection;
  }
  async function both(expected: string[], file = owner) {
    expect((await graph(file)).selected.map(d => d.definitionId)).toEqual(expected);
    const rows = await lensRows(app, file, settings, [task]);
    expect(rows(undefined, vi.fn())[0].badges?.map(b => b.definition.definitionId)).toEqual(expected);
  }
  const save = (d: ReturnType<typeof draftSelection>) => saveProjectSelection(app, d, () => settings, () => true);
  return { make, task, owner, two, graph, both, save, settings, process, app, notes };
}

it("R9e.5 reopens missing, explicit, empty and removed selections across both views", async () => {
  const h = fixture();
  await h.both([]);
  const d = draftSelection(await h.graph());
  await h.save(d);
  expect(h.process).not.toHaveBeenCalled();
  d.inherited = false;
  d.ids = new Set(["P/Parts.md"]);
  await h.save(d);
  await h.both(["P/Parts.md"]);
  await h.both([], h.two);
  const empty = draftSelection(await h.graph());
  empty.ids.clear();
  await h.save(empty);
  expect(h.owner.text).toContain("use: []");
  await h.both([]);
  await h.save(draftSelection(await h.graph(), true));
  expect(h.owner.text).not.toContain("use:");
  await h.both([]);
});

it("R2a combines legacy selectors, preserves Markdown and rejects a competing tab", async () => {
  const h = fixture('\nuse: ["[[Parts]]"]\nextra: # comment\n  - "[[Parts]]" # entry\nshow: ["[[Types/Parts]]", parent]');
  await h.both(["P/Parts.md", "Types/Parts.md"]);
  const first = draftSelection(await h.graph()), second = draftSelection(await h.graph());
  first.ids.delete("P/Parts.md");
  first.ids.add("P/Parts.md");
  expect(changed(first)).toBe(false);
  await h.save(first);
  expect(h.process).not.toHaveBeenCalled();
  first.ids.delete("P/Parts.md");
  second.ids.clear();
  const update = queueGraphDocumentMutation(h.app, h.owner.path, async () => { h.owner.text = h.owner.text.replace("old", "new"); });
  const result = await Promise.allSettled([update, h.save(first), h.save(second)]);
  expect(result.map(r => r.status)).toEqual(["fulfilled","fulfilled","rejected"]);
  expect(h.owner.text).toBe('---\r\no3Graph: true\r\n# keep\r\nother: new # text\r\n# comment\r\n# entry\r\nuse: ["[[Types/Parts.md]]"]\r\nshow: ["[[Types/Parts.md]]"]\r\n---\r\nBody\n%%state%%');
  expect(h.process).toHaveBeenCalledTimes(1);
});

it("R2a validates secondary keys, Lens overlap and atomic replacement", async () => {
  const h = fixture('\nuse: ["[[Types/A]]"]');
  const d = draftSelection(await h.graph());
  d.ids.add("Types/B.md");
  await expect(h.save(d)).rejects.toThrow("both read parent");
  expect(h.process).not.toHaveBeenCalled();
  d.ids.delete("Types/A.md");
  d.ids.add("Types/Parts.md");
  await h.save(d);
  await h.both(["Types/B.md","Types/Parts.md"]);
});

it.each(["\nuse: null", "\nuse: [123]", '\nuse: ["[[Unknown]]"]', "\nuse: []\nactiveLinkTypes: []",
  "\nshow: [Parts]\nuse: ['[[P/Parts]]']"])("R2a protects unresolved or ambiguous source %s", async fields => {
  const h = fixture(fields);
  await expect(h.save(draftSelection(await h.graph(), true))).rejects.toThrow();
  expect(h.process).not.toHaveBeenCalled();
});

it("R9e.5 checks legacy empty selection, independent defaults, definition validity and owner identity", async () => {
  await fixture("\nextra: []").both([]);
  await fixture("\nextra: []\nshow: []").both([]);
  const h = fixture();
  const d = draftSelection(await h.graph());
  d.inherited = false;
  d.ids.add("Types/B.md");
  h.settings.defaultVisibleLinkTypes = [];
  expect((await h.graph()).signature).toBe(d.base.signature);
  h.settings.defaultVisibleLinkTypes = ["[[Types/Parts]]"];
  h.notes.get("Types/B.md").text = h.notes.get("Types/B.md").text.replace("parent","[]");
  await expect(h.save(d)).rejects.toThrow();
  h.notes.delete(h.owner.path);
  await expect(h.save(d)).rejects.toThrow("changed");
  expect(h.process).not.toHaveBeenCalled();
});

it("R2a rechecks selection in process and keeps an unrelated concurrent edit", async () => {
  const h = fixture("\nuse: []");
  const draft = draftSelection(await h.graph());
  draft.ids.add("Types/A.md");
  h.process.mockImplementationOnce(async (file, change) => {
    file.text = file.text.replace("use: []", 'use: ["[[Types/B]]"]');
    file.text = change(file.text);
  });
  await expect(h.save(draft)).rejects.toThrow("changed");
  await h.both(["Types/B.md"]);
  const latest = draftSelection(await h.graph());
  latest.ids.clear();
  h.process.mockImplementationOnce(async (file, change) => {
    file.text = change(file.text.replace("Body", "Latest body"));
  });
  await h.save(latest);
  expect(h.owner.text).toContain("Latest body\n%%state%%");
  await h.both([]);
});

function element(tag = "", opts: any = {}) {
  const children: any[] = [];
  const node: any = {
    setAttribute(k: string, value: string) { (this.attr ??= {})[k] = value; },
    getBoundingClientRect() { return { left: 0, right: 100, top: 0, height: 20 }; },
    tag, children, textContent: opts.text ?? "", attr: opts.attr, value: "",
    style: { setProperty() {} }, focus: vi.fn(), addClass() {}, toggleClass: vi.fn(),
    empty() { children.length = 0; },
    createEl(name: string, options: any) {
      const child = element(name, options);
      this.appendChild(child);
      return child;
    },
    appendChild(child: any) { child.parent = this; children.push(child); },
    remove() {
      if (!this.parent) return;
      this.parent.children.splice(this.parent.children.indexOf(this), 1);
      this.parent = undefined;
    },
    before(child: any) {
      child.remove();
      child.parent = this.parent;
      this.parent.children.splice(this.parent.children.indexOf(this), 0, child);
    },
    createSpan() { return this.createEl("span"); },
    addEventListener(event: string, fn: Function) {
      const previous = this["on" + event];
      this["on" + event] = (e: any) => { previous?.(e); fn(e); };
    },
    createDiv(options?: any) { return this.createEl("div", options); },
    createSvg(name: string, options: any) { return this.createEl(name, options); },
    all(): any[] { return [this, ...children.flatMap(c => c.all())]; },
    find(text: string) { return this.all().find((n: { textContent?: string; attr?: Record<string, string> }) => n.textContent === text || n.attr?.["aria-label"] === text); }
  };
  return node;
}

async function launch(h: ReturnType<typeof fixture>, graph = false, timeline?: unknown) {
  let view: any;
  if (graph) {
    view = Object.assign(Object.create(BasesGraphView.prototype), h.settings, {
      scheduleDefaults: () => (h.settings as any).defaultGanttSchedules,
      app: h.app, file: h.owner, graphNotePersistenceEnabled: true, currentGraphFiles: [h.task],
      leaf: {}, actions: new Map(), icons: new Map(), activeRootNodeProperties: [], sourceLinkProperties: [],
      linkTypeRegistry: new Map(), globalLinkTypeRegistry: new LinkTypeRegistry(h.app, "Types")
    });
    view.leaf.view = view;
    await view.globalLinkTypeRegistry.load();
    await view.readProjectSelection(h.owner, h.app.metadataCache.getFileCache(h.owner).frontmatter, () => true);
    const panel = element();
    view.renderLinkTypeMenuSections(panel);
    expect(panel.find("Source links")).toBeTruthy();
    expect(panel.find("Create New")).toBeUndefined();
    expect(panel.find("LinkTypes…")).toBeUndefined();
  } else {
    const leaf: any = { app: h.app, file: h.owner };
    view = leaf.view = new GanttView(leaf, () => h.settings as any, {} as any, "graph");
    view.members = [h.task];
    view.timeline = timeline;
    view.syncOptions(h.owner);
  }
  expect(view.icons.get("Project options…")).toBe("sliders-horizontal");
  view.actions.get("Project options…")();
  expect(view.linkDialog).toBeInstanceOf(LinkTypesModal);
  const el = view.linkDialog.contentEl;
  const find = (label: string) => el.find(label);
  const search = (value: string) => {
    const input = find("Search LinkTypes");
    input.value = value;
    input.oninput();
  };
  const toggle = (path: string) => {
    const box = el.all().find((n: any) => n.attr?.["aria-label"]?.startsWith("Use ") && n.attr["aria-label"].endsWith(path));
    box.checked = !box.checked;
    box.onchange();
  };
  await vi.waitFor(() => expect(find("Remove project selection").disabled).toBe(false));
  return { view, el, find, search, toggle };
}

it("R2b opens Gantt alone and Graph with stable groups, duplicate labels, external IDs and Cancel", async () => {
  const h = fixture('\nuse: ["[[P/Parts]]"]');
  for (const graph of [false, true]) {
    const ui = await launch(h, graph);
    expect(ui.find("In use (1 / 1)")).toBeTruthy();
    ui.search("parts");
    expect(ui.find("Details P/Parts.md")).toBeTruthy();
    expect(ui.find("Details Types/Parts.md")).toBeTruthy();
    ui.toggle("P/Parts.md");
    ui.search("unknown");
    expect(ui.find("No matches. Try another search.")).toBeTruthy();
    ui.search("");
    expect(ui.find("In use (1 / 1)")).toBeTruthy();
    expect(ui.find("Use Parts P/Parts.md").checked).toBe(false);
    ui.find("Remove project selection").onclick();
    expect(ui.find("Use Parts Types/Parts.md").checked).toBe(false);
    ui.find("Cancel").onclick();
    expect(ui.view.linkDialog).toBeUndefined();
  }
  expect(h.process).not.toHaveBeenCalled();
});

it("R2b commits explicit empty once, rejects competing changes and removes selection across views", async () => {
  const h = fixture('\nuse: ["[[Types/Parts]]"]');
  const a = await launch(h), b = await launch(h, true);
  a.toggle("Types/Parts.md");
  b.toggle("Types/A.md");
  a.find("Save project changes").onclick();
  a.find("Save project changes").onclick();
  await vi.waitFor(() => expect(h.process).toHaveBeenCalledOnce());
  expect(h.process).toHaveBeenCalledOnce();
  expect(h.owner.text).toContain("use: []");
  b.find("Save project changes").onclick();
  await vi.waitFor(() => expect(b.el.all().some((n: any) => n.textContent.includes("changed. Cancel"))).toBe(true));
  expect(b.find("Use A Types/A.md").checked).toBe(true);
  b.find("Cancel").onclick();
  const reopened = await launch(h, true);
  reopened.find("Remove project selection").onclick();
  reopened.find("Save project changes").onclick();
  await vi.waitFor(() => expect(h.owner.text).not.toContain("use:"));
  expect(h.owner.text).toContain("other: old # text");
  await h.both([]);
});

it("R2b prevents stale writes and shows conflicts even when filtered", async () => {
  const h = fixture();
  const ui = await launch(h);
  ui.toggle("Types/A.md");
  ui.toggle("Types/B.md");
  ui.search("no match");
  expect(ui.find("Save project changes").disabled).toBe(true);
  expect(ui.el.all().some((n: any) => n.textContent.includes("both read"))).toBe(true);
  ui.search("");
  ui.toggle("Types/B.md");
  ui.find("Save project changes").onclick();
  ui.view.file = h.two;
  await new Promise(resolve => setTimeout(resolve, 10));
  expect(h.process).not.toHaveBeenCalled();
});

it("R2b separates Details, Open File and Create from the pending draft and returns focus", async () => {
  const h = fixture();
  h.task.text = "---\nrelated: '[[Two]]'\n---\n";
  const openFile = vi.fn(async () => {});
  h.app.workspace = { getLeaf: vi.fn(() => ({ openFile })) };
  h.app.vault.createFolder = vi.fn();
  h.app.vault.create = vi.fn(async (path, text) => h.make(path, text.split("---")[1]));
  const ui = await launch(h);
  const nested = vi.spyOn(CreateLinkTypeModal.prototype, "open").mockImplementation(() => {});
  try {
    ui.toggle("Types/B.md");
    ui.search("Types/Parts");
    const scroll = ui.find("Project LinkTypes");
    scroll.scrollTop = 42;
    const details = () => {
      ui.find("Details Types/Parts.md").onclick();
      return ui.view.linkDialog.editor;
    };
    const cancel = details();
    expect(cancel.propertyOptions).toContain("related");
    cancel.close();
    expect(ui.find("Details Types/Parts.md").focus).toHaveBeenCalled();
    details().onOpenFile();
    await vi.waitFor(() => expect(ui.view.linkDialog.editor).toBeUndefined());
    expect(h.app.workspace.getLeaf).toHaveBeenCalledWith("tab");
    expect(openFile).toHaveBeenCalledWith(h.notes.get("Types/Parts.md"), { active: true });
    const editor = details();
    const payload = { property: "parent", label: "Edited", linkType: "lens" };
    await editor.onSubmit(payload);
    editor.close();
    expect(scroll.scrollTop).toBe(42);
    expect(ui.find("Search LinkTypes").value).toBe("Types/Parts");
    expect(ui.find("Edited")).toBeTruthy();
    expect(ui.find("Details Types/Parts.md").focus).toHaveBeenCalled();
    expect(h.notes.get("Types/Parts.md").text).toContain("Body\n%%state%%");
    await expect(editor.onSubmit(payload)).rejects.toThrow("changed");
    ui.find("Create LinkType").onclick();
    const create = ui.view.linkDialog.editor;
    await create.onSubmit({ ...payload, label: "Fresh", property: "related" });
    create.close();
    ui.search("");
    expect(ui.find("Use Fresh Types/LinkType - Fresh.md").checked).toBe(false);
    expect(ui.find("Use B Types/B.md").checked).toBe(true);
    ui.find("Cancel").onclick();
    expect(h.process).toHaveBeenCalledOnce();
    expect(h.notes.get("Types/Parts.md").text).toContain("Edited");
    expect(h.owner.text).not.toContain("use:");
  } finally { nested.mockRestore(); }
});

it("R2b keeps draft choices on write errors and rejects duplicate or stale definition submits", async () => {
  const h = fixture();
  const ui = await launch(h);
  ui.toggle("Types/B.md");
  h.process.mockRejectedValueOnce(new Error("Disk unavailable"));
  ui.find("Save project changes").onclick();
  await vi.waitFor(() => expect(ui.view.linkDialog.alert.textContent).toContain("Error: Disk unavailable"));
  expect(ui.find("Use B Types/B.md").checked).toBe(true);
  const nested = vi.spyOn(CreateLinkTypeModal.prototype, "open").mockImplementation(() => {});
  try {
    ui.find("Details Types/B.md").onclick();
    const editor = ui.view.linkDialog.editor;
    const payload = { property: "parent", label: "Edited", linkType: "lens" };
    const file = h.notes.get("Types/B.md");
    file.text += "\nConcurrent change";
    const pending = editor.onSubmit(payload);
    await expect(editor.onSubmit(payload)).rejects.toThrow("changed");
    await expect(pending).rejects.toThrow("Definition changed");
    editor.close();
    expect(file.text).toContain("Concurrent change");
    expect(ui.find("Use B Types/B.md").checked).toBe(true);
    ui.find("Cancel").onclick();
    await expect(editor.onSubmit(payload)).rejects.toThrow("changed");
    expect(h.process).toHaveBeenCalledOnce();
  } finally { nested.mockRestore(); }
});

it("R2b revalidates the draft against the edited shared properties, retaining unrelated YAML", async () => {
  const h = fixture();
  const file = h.notes.get("Types/B.md");
  file.text = file.text.replace("property: parent", "property: other\ncustom: 10 # retain\nuseForScheduling: true");
  const ui = await launch(h);
  ui.toggle("Types/A.md");
  ui.toggle("Types/B.md");
  expect(ui.find("Save project changes").disabled).toBe(false);
  const nested = vi.spyOn(CreateLinkTypeModal.prototype, "open").mockImplementation(() => {});
  try {
    ui.find("Details Types/B.md").onclick();
    const editor = ui.view.linkDialog.editor;
    await editor.onSubmit({ property: "parent", label: "Changed", linkType: "Force Based", linkForce: 1, linkDistance: 80 });
    editor.close();
    expect(ui.find("Save project changes").disabled).toBe(true);
    expect(ui.el.all().some((n: any) => n.textContent.includes("both read"))).toBe(true);
    expect(file.text).toContain("custom: 10 # retain");
    expect(file.text).toContain("useForScheduling: true");
    ui.find("Cancel").onclick();
    expect(h.owner.text).not.toContain("use:");
  } finally { nested.mockRestore(); }
});

it("R2b keeps one Graph header action across refreshes and retires old callbacks on project switch", async () => {
  const h = fixture();
  const ui = await launch(h, true);
  const view = ui.view;
  const title = "Project options…";
  const first = view.actions.get(title);
  const refresh = (file: any) => view.readProjectSelection(file, h.app.metadataCache.getFileCache(file).frontmatter, () => true);
  const add = vi.spyOn(view, "addAction");
  await refresh(h.owner);
  expect(add).not.toHaveBeenCalled();
  first();
  expect(view.linkDialog.contentEl).toBe(ui.el);
  view.file = h.two;
  await refresh(h.two);
  expect(add).toHaveBeenCalledOnce();
  first();
  expect(view.linkDialog).toBeUndefined();
  view.actions.get(title)();
  expect(view.linkDialog.owner).toBe(h.two);
  view.clearLinkTypesAction();
  expect(view.actions.has(title)).toBe(false);
  expect(view.linkDialog).toBeUndefined();
  expect(h.process).not.toHaveBeenCalled();
});

it("R2c.1 previews, cancels and saves mapped appearance independently of project drafts", async () => {
  const h = fixture();
  const file = h.notes.get("Types/B.md");
  file.text = file.text.replace("property: parent", "property: parent\ncustom: 10 # retain\nuseForScheduling: true");
  const original = file.text, owner = h.owner.text;
  const mapping = { ...keys, linkLineType: "pattern", linkLineTransparency: "fade", linkArrowheadSize: "tip" };
  Object.assign(h.settings, { linkTypePropertyKeys: mapping });
  const ui = await launch(h);
  ui.toggle("Types/A.md");
  ui.search("Types/B");
  const nested = vi.spyOn(CreateLinkTypeModal.prototype, "open").mockImplementation(() => {});
  vi.stubGlobal("window", { setTimeout: vi.fn() });
  const edit = () => {
    ui.find("Appearance Types/B.md · outgoing").onclick();
    return ui.view.linkDialog.editor;
  };
  try {
    const first = edit();
    first.renderAppearance(first.contentEl);
    expect(first.contentEl.all().find((n: any) => n.tag === "details").open).toBe(true);
    first.contentEl.find("Line type").change("dashed");
    expect(first.contentEl.all().find((n: any) => n.tag === "path").attr["stroke-dasharray"]).toBe("7 4");
    first.close();
    expect(file.text).toBe(original);
    const payload = { label: "B", property: "parent", linkType: "Force Based", positionOnly: true, linkForce: 1, linkDistance: 80 };
    const second = edit();
    await expect(second.onSubmit({ ...payload, appearance: { linkLineThickness: "18" } })).rejects.toThrow("Thickness");
    expect(file.text).toBe(original);
    await second.onSubmit({ ...payload, appearance: { linkLineType: "dotted", linkLineTransparency: "0",
      linkLineColor: "#abc", linkLineThickness: "3", linkArrowheadSize: "150" } });
    second.close();
    expect(parse(file.text.split("---")[1])).toMatchObject({ pattern: "dotted", fade: 0, tip: 150, linkLineColor: "#abc" });
    expect(ui.find("Appearance Types/B.md · outgoing").children[0].children[0].attr["stroke-dasharray"]).toBe("1 4");
    const third = edit();
    await third.onSubmit({ ...payload, appearance: { linkLineThickness: "" } });
    third.close();
    ui.search("");
    expect(ui.find("Use A Types/A.md").checked).toBe(true);
    ui.find("Cancel").onclick();
    expect(file.text).not.toContain("linkLineThickness");
    expect(file.text).toContain("custom: 10 # retain");
    expect(file.text).toContain("Body\n%%state%%");
    expect(file.text).toContain("useForScheduling: true");
    expect(file.text).toContain("fade: 0");
    expect(h.owner.text).toBe(owner);
    expect(h.process).toHaveBeenCalledTimes(2);
    expect(inspectAppearance({ pattern: "solid", linkLineType: "solid", fade: 98 }, mapping, "id").issues).toHaveLength(2);
    expect(inspectAppearance({}, mapping, "id").draft).toEqual({});
  } finally { nested.mockRestore(); vi.unstubAllGlobals(); }
});

it("R2c.1 redraws incoming and undirected connections without leaking styles or changing hit paths", () => {
  const h = fixture(), file = h.notes.get("Types/B.md");
  const base = { property: "parent", pointerDirection: "incoming", linkForce: 0 };
  const def = new O3LinkType(file, base);
  const next = new O3LinkType(file, { ...base, linkLineColor: "#abc", linkLineTransparency: 50,
    linkLineType: "dashed", linkArrowheadSize: 200 });
  const sheet = element();
  const anchors = new Map(["a", "b"].map(k => [k, { path: k, occurrence: k, element: element() }]));
  const edge = { source: "a", dependent: "b", pointer: "incoming", definition: def, remove() {} };
  const redraw = connectionLayer(sheet, 0, anchors, [edge, { ...edge, pointer: "none", definition: undefined }] as any);
  redraw();
  const [line, head, hit, plain] = sheet.children[0].children;
  const d = hit.attr.d;
  const stack: number[] = [];
  const ctx = { globalAlpha: .8, save() { stack.push(this.globalAlpha); }, restore() { this.globalAlpha = stack.pop()!; },
    setLineDash: vi.fn(), beginPath() {}, moveTo() {}, lineTo: vi.fn(), stroke() {}, translate: vi.fn(), rotate() {},
    closePath() {}, fill: vi.fn() };
  const graph = Object.assign(Object.create(GraphEngine.prototype), { ctx, activeNodeBadgeLinkTypes: [def],
    activeLinkTypeVisualByProperty: new Map(), visibleNodeBadgeLinkTypes: [], embeddedGraphContainers: new Map(),
    nodeMap: new Map([["a", {}], ["b", {}]]), camera: { zoom: 1 }, getRenderedNodeRadius: () => 5, requestRender: vi.fn() });
  expect(graph.refreshLinkTypeBadgeIcon(next, def)).toBe(true);
  expect(graph.requestRender).toHaveBeenCalledOnce();
  graph.drawConnection({ definitionId: file.path, from: "a", to: "b" }, 0, 0, 100, 0, "#abc", 1);
  graph.drawConnection({ from: "a", to: "b", type: "other" }, 0, 0, 100, 0, "#999", 1);
  expect(ctx.setLineDash.mock.calls.map(c => c[0])).toEqual([[7, 4], [], [], []]);
  expect(ctx.globalAlpha).toBe(.8);
  expect(ctx.fill).toHaveBeenCalledOnce();
  expect(ctx.translate.mock.calls[0][0]).toBeLessThan(10);
  expect(ctx.lineTo.mock.calls[1][0]).toBeCloseTo(-24.4);
  redraw();
  expect(line.attr).toMatchObject({ stroke: "#abc", opacity: "0.5", "stroke-dasharray": "7 4" });
  expect(head.attr.d).toContain("l-16 -10 v20");
  expect(hit.attr).toMatchObject({ d, "stroke-width": 9 });
  expect(plain.attr).toMatchObject({ opacity: "1", "stroke-dasharray": "none", "stroke-width": 2 });
  expect(sheet.children[0].children).toHaveLength(5);
});

it("R2c.3 switches actual Graph menus and persists Source links through settings refresh", async () => {
  const h = fixture();
  const { view } = await launch(h, true);
  view.clearLinkTypesAction();
  const container = element();
  const engine = view.engine = Object.assign(Object.create(GraphEngine.prototype), {
    container, menuOptions: {}, selectedLinkTypes: new Set(), createElement: element,
    appendLayoutSetting: vi.fn(), appendSliderSetting: vi.fn(), appendToggleSetting: vi.fn(),
    appendGroupingSettings: vi.fn(), setLinkTypeMenuSize: vi.fn(), disableDefaultLinkTypeList: true
  });
  engine.initMenus();
  const click = (button: any) => button.onmousedown({ stopPropagation() {} });
  expect(container.find("Link Types ")).toBe(engine.menuButton);
  click(engine.menuButton);
  expect(engine.menuOpen).toBe(true);
  const fm: any = { rootNodeProperties: [] };
  view.defaultRootNodeProperties = [];
  h.app.fileManager = { processFrontMatter: async (_file: any, change: Function) => change(fm) };
  view.reloadFromFile = vi.fn(async () => {
    view.activeRootNodeProperties = [...fm.rootNodeProperties];
    view.renderLinkTypeMenu();
  });
  for (const owner of [h.owner, h.two]) {
    view.file = owner;
    view.sourceLinkProperties = [];
    engine.appendSliderSetting.mockClear();
    await view.readProjectSelection(owner, {}, () => true);
    expect(container.find("Link Types ")).toBeUndefined();
    expect(container.all()).not.toContain(engine.menuPanel);
    expect(engine.menuOpen).toBe(false);
    click(engine.settingsButton);
    expect(engine.settingsOpen).toBe(true);
    expect(engine.settingsPanel.find("No source links found in this note.")).toBeTruthy();
    expect(engine.settingsPanel.find("Graph settings…")).toBeTruthy();
    expect(engine.appendSliderSetting).not.toHaveBeenCalled();
    view.sourceLinkProperties = ["parts"];
    view.renderLinkTypeMenu();
    const box = () => engine.settingsPanel.all().find((n: any) => n.tag === "input");
    box().checked = true;
    box().onchange();
    await vi.waitFor(() => expect(fm.rootNodeProperties).toEqual(["parts"]));
    click(engine.settingsButton);
    click(engine.settingsButton);
    expect(box().checked).toBe(true);
    expect(engine.settingsPanel.all().filter((n: any) => n.textContent === "Source links")).toHaveLength(1);
    box().checked = false;
    box().onchange();
    await vi.waitFor(() => expect(fm.rootNodeProperties).toEqual([]));
    view.clearLinkTypesAction();
    expect(container.find("Link Types ")).toBe(engine.menuButton);
    expect(container.find("Source links")).toBeUndefined();
    expect(container.all().filter((n: any) => n === engine.menuPanel)).toHaveLength(1);
  }
});

it("R2d round trips mapped position edits through shared Details independently of the project", async () => {
  const h = fixture();
  const file = h.notes.get("Types/B.md");
  file.text = file.text.replace("property: parent", 'property: parent\npull: "0"\ngap: broken # retain');
  const owner = h.owner.text;
  h.app.vault.createFolder = vi.fn();
  h.app.vault.create = vi.fn(async (path, text) => h.make(path, text.split("---")[1]));
  Object.assign(h.settings, { linkTypePropertyKeys: { ...keys, linkForce: "pull", linkDistance: "gap" } });
  const ui = await launch(h);
  ui.search("Types/B");
  const open = () => {
    ui.find("Details Types/B.md").onclick();
    return ui.view.linkDialog.editor.contentEl;
  };
  const submit = async (form: any) => {
    form.find("Save definition").onclick();
    await vi.waitFor(() => expect(ui.view.linkDialog.editor).toBeUndefined());
  };
  const first = open();
  expect(first.find("Link Force").value).toBe("0");
  first.find("Link Force").change("bad");
  first.find("Save definition").onclick();
  expect(first.find("Invalid number for linkForce.")).toBeTruthy();
  first.find("Link Force").change("0.5");
  await submit(first);
  expect(file.text).toContain("pull: 0.5");
  expect(file.text).toContain("gap: broken # retain");
  const second = open();
  expect(second.find("Link Force").value).toBe("0.5");
  second.find("Link Distance").change(" ");
  await submit(second);
  expect(file.text).not.toContain("gap:");
  const third = open();
  expect(third.find("Link Distance")).toMatchObject({ value: "", placeholder: "120" });
  third.find("Link Force").change("0");
  await submit(third);
  expect(file.text).toContain("pull: 0");
  const fourth = open();
  fourth.find("Link Distance").change("900");
  fourth.find("Cancel").onclick();
  const style = open();
  style.find("Line type").change("dashed");
  await submit(style);
  expect(file.text).toContain("pull: 0");
  ui.find("Create LinkType").onclick();
  const create = ui.view.linkDialog.editor.contentEl;
  create.find("Property").change("parent");
  create.find("Label").change("Fresh");
  create.find("Link Force").change("0.5");
  create.find("Create LinkType").onclick();
  await vi.waitFor(() => expect(ui.view.linkDialog.editor).toBeUndefined());
  const created = h.notes.get("Types/LinkType - Fresh.md").text;
  expect(created).toContain("pull: 0.5");
  expect(created).not.toContain("gap:");
  expect(file.text).not.toContain("gap:");
  expect(h.owner.text).toBe(owner);
});

it("R2d clears only the mapped key and reopens zero axes", async () => {
  const h = fixture();
  const file = h.notes.get("Types/B.md");
  file.text = file.text.replace("Force Based", "Direction Based\nacross: 0\nlinkXAxis: 25\nlinkYAxis: 40");
  Object.assign(h.settings, { linkTypePropertyKeys: { ...keys, linkXAxis: "across" } });
  const ui = await launch(h);
  ui.search("Types/B");
  const open = () => {
    ui.find("Details Types/B.md").onclick();
    return ui.view.linkDialog.editor.contentEl;
  };
  const form = open();
  expect(form.find("Link X Axis").value).toBe("0");
  form.find("Link X Axis").change("");
  form.find("Link Y Axis").change("0");
  form.find("Save definition").onclick();
  await vi.waitFor(() => expect(ui.view.linkDialog.editor).toBeUndefined());
  expect(file.text).not.toContain("across:");
  expect(file.text).toContain("linkXAxis: 25");
  const reopened = open();
  expect(reopened.find("Link X Axis").value).toBe("25");
  expect(reopened.find("Link Y Axis").value).toBe("0");
  reopened.find("Cancel").onclick();
});

it("R4a navigates panels without rebuilding their controls", () => {
  const list = element(), first = element(), second = element();
  const field = first.createEl("input");
  field.value = "draft";
  projectTabs(list, [{ label: "LinkTypes", panel: first }, { label: "Synthetic", panel: second }]);
  const [a, b] = list.children;
  expect(a.attr["aria-controls"]).toBe(first.id);
  expect(second.attr["aria-labelledby"]).toBe(b.id);
  for (const [tab, key, target] of [[a, "ArrowLeft", b], [b, "ArrowRight", a], [a, "End", b], [b, "Home", a]]) {
    tab.onkeydown({ key, preventDefault: vi.fn() });
    expect(target.focus).toHaveBeenCalled();
    expect(target.tabIndex).toBe(0);
    expect(tab.tabIndex).toBe(-1);
    expect(first.hidden).toBe(target === b);
    expect(second.hidden).toBe(target === a);
  }
  expect(first.children[0].value).toBe("draft");
});

it("R4a routes the command through both visualization hosts and retires Gantt callbacks", async () => {
  for (const graph of [false, true]) {
    const h = fixture();
    const { view, find } = await launch(h, graph);
    const plugin = Object.create(Plugin.prototype);
    expect(find("LinkTypes").attr.role).toBe("tab");
    expect(find(h.owner.path)).toBeTruthy();
    find("Cancel").onclick();
    expect(plugin.projectOptions(view.leaf, true)).toBe(true);
    expect(view.linkDialog).toBeUndefined();
    expect(plugin.projectOptions(view.leaf, false)).toBe(true);
    expect(view.linkDialog.owner).toBe(h.owner);
    const old = view.actions.get("Project options…");
    view.file = h.task;
    expect(view.linkDialog.current()).toBe(false);
    if (!graph) {
      view.syncOptions(h.task);
      expect(view.actions.has("Project options…")).toBe(false);
      expect(view.actions.has("Recalculate…")).toBe(true);
      old();
      expect(view.linkDialog).toBeUndefined();
    } else view.clearLinkTypesAction();
    expect(plugin.projectOptions(view.leaf, true)).toBe(false);
  }
});

it("R4a resolves Base members only on Markdown open and isolates concurrent leaves", async () => {
  const h = fixture();
  const leaves: any[] = [];
  h.make("External.md", "type: graphStyleRule\nproperty: test\noperator: exists");
  Object.assign(h.settings, { defaultActiveStyleRules: ["External.md"] });
  h.app.workspace = { getLeavesOfType: () => leaves };
  const plugin = Object.assign(Object.create(Plugin.prototype), {
    app: h.app, settings: { ...h.settings, defaultRootNodeProperties: [] },
    graphTabs: { isGraphTab: (leaf: any) => leaf.aux }, markdownOptions: new Map(), markdownGraphSwitchActions: new Map()
  });
  const title = "Project options…";
  const buttons = new Set<any>();
  function makeLeaf(file: any) {
    const leaf: any = { view: { file, getViewType: () => "markdown",
      addAction(icon: string, label: string, click: Function) {
        const button = { icon, label, click, addEventListener() {}, remove() { buttons.delete(button); } };
        if (label === title) buttons.add(button);
        return button;
      } } };
    leaves.push(leaf);
    return leaf;
  }
  const base = vi.spyOn(ObsidianBaseViewFilterResolver.prototype, "resolveAll").mockResolvedValue({
    files: [h.task], baseFiles: [], results: [], filterId: null, source: "base-yaml"
  });
  const opened = vi.spyOn(LinkTypesModal.prototype, "onOpen");
  try {
    const one = makeLeaf(h.task);
    plugin.refreshMarkdownHeaders();
    expect(buttons.size).toBe(0);
    expect(plugin.projectOptions(one, true)).toBe(false);
    one.view.file = h.owner;
    plugin.refreshMarkdownHeaders();
    const stale = [...buttons][0];
    plugin.refreshMarkdownHeaders();
    expect(buttons.size).toBe(1);
    expect([...buttons][0]).toBe(stale);
    one.view.file = h.two;
    plugin.refreshMarkdownHeaders();
    stale.click();
    one.view.file = h.owner;
    plugin.refreshMarkdownHeaders();
    expect(plugin.projectOptions(one, true)).toBe(true);
    expect(base).not.toHaveBeenCalled();
    [...buttons][0].click();
    one.view.file = h.two;
    plugin.refreshMarkdownHeaders();
    await Promise.resolve();
    expect(opened).not.toHaveBeenCalled();
    one.view.file = h.owner;
    const two = makeLeaf(h.owner);
    plugin.refreshMarkdownHeaders();
    [...buttons][0].click();
    plugin.projectOptions(two, false);
    await vi.waitFor(() => expect(opened).toHaveBeenCalledTimes(2));
    const [a, b] = opened.mock.instances as any[];
    expect(a.members()).toEqual([h.task]);
    await vi.waitFor(() => expect(b.draft).toBeTruthy());
    expect(a.draft).not.toBe(b.draft);
    expect(a.preview).toBeUndefined();
    const gravity = a.contentEl.find("Gravity slider");
    gravity.value = "0.012";
    gravity.oninput();
    expect(b.contentEl.find("Gravity value").value).toBe("0");
    expect(h.process).not.toHaveBeenCalled();
    expect(a.styles.draft.ids).toEqual(["External.md"]);
    expect(a.contentEl.find("Groups").attr.role).toBe("tab");
    expect(a.schedules.draft.builtin).toBe(true);
    expect(b.contentEl.find("Schedules").attr.role).toBe("tab");
    const save = async (dialog: any) => {
      dialog.restore.onclick();
      const box = dialog.contentEl.all().find((n: any) => n.attr?.["aria-label"]?.startsWith("Use ") && n.checked);
      box.checked = false;
      box.onchange();
      await dialog.commit();
    };
    await save(a);
    const saved = h.owner.text;
    expect(saved).toContain("graphForce_Gravity: 0.012");
    await save(b);
    expect(h.owner.text).toBe(saved);
    expect(b.warning.textContent).toMatch(/changed/i);
    leaves.pop();
    one.aux = true;
    plugin.refreshMarkdownHeaders();
    expect(buttons.size).toBe(0);
    expect(plugin.markdownOptions.size).toBe(0);
    expect(a.current()).toBe(false);
    expect(b.current()).toBe(false);
  } finally {
    opened.mockRestore();
    base.mockRestore();
  }
});

const scheduleYaml = "o3Schedule: true\nstartProperty: start\nendProperty: end";
function choose(find: (label: string) => any, label: string, value: string) {
  const control = find(label);
  control.value = value;
  control.onchange();
}

it("R4d.2 separates live grouping from reopening and applies None to the initiating timeline only", async () => {
  const h = fixture();
  h.owner.text += '\n```o3graph\n{"version":2,"extra":7,"ganttViewport":{"top":43,"grouping":[{"by":"Schedule","order":"asc"}]}}\n```';
  const timeline = () => ({ reveal: vi.fn(), disarmDates: vi.fn(), currentGrouping: () => [{ by: "Task", order: "desc" }], applyGrouping: vi.fn() });
  const first = timeline(), second = timeline();
  const a = await launch(h,false,first), b = await launch(h,false,second);
  expect(a.find("Grouping").value).toBe("Task");
  choose(a.find,"Undated node spacing","wide");
  await a.view.linkDialog.commit();
  expect(first.applyGrouping).not.toHaveBeenCalled();
  expect(h.owner.text).toContain('"by":"Schedule"');
  choose(a.find,"Grouping","");
  await a.view.linkDialog.commit();
  expect(first.applyGrouping).toHaveBeenCalledWith([]);
  expect(second.applyGrouping).not.toHaveBeenCalled();
  expect(h.owner.text).toContain('"top":43');
  expect(h.owner.text).toContain('"extra":7');
  const saved = h.owner.text;
  choose(b.find,"Grouping","Task,Schedule");
  await b.view.linkDialog.commit();
  expect(h.owner.text).toBe(saved);
  expect(second.applyGrouping).not.toHaveBeenCalled();
});

it("R4d.2 saves two levels with Graph and duplicate Schedule names, superseding only pending grouping", async () => {
  const h = fixture();
  h.make("A/Plan.md", scheduleYaml);
  h.make("B/Plan.md", scheduleYaml);
  const peer = new O3GraphDocumentStore(h.app, h.owner, {});
  await peer.readState({ cached: false });
  const close = peer.captureGantt({ top: 87, grouping: [{ by: "Schedule", order: "asc" }] }, () => true);
  const { view, find, toggle } = await launch(h);
  toggle("A/Plan.md");
  toggle("B/Plan.md");
  choose(find,"Badge Schedule","B/Plan.md");
  choose(find,"Grouping","Task,Schedule");
  choose(find,"Level 2 order","desc");
  choose(find,"Undated node spacing","wide");
  find("Gravity value").value = "0.03";
  find("Gravity value").oninput();
  await view.linkDialog.commit();
  expect(h.process).toHaveBeenCalledTimes(1);
  expect(h.owner.text).toContain('ganttBadgeSchedule: "[[B/Plan.md]]"');
  expect(h.owner.text).toContain("graphForce_Gravity: 0.03");
  expect(h.owner.text).toContain('ganttNodeSpacing: "wide"');
  await close!();
  await peer.readState({ cached: false });
  expect(peer.readGanttViewport()).toMatchObject({ top: 87, grouping: [{by:"Task",order:"original"},{by:"Schedule",order:"desc"}] });
  expect(view.linkDialog.save.disabled).toBe(true);
});

it.each(['{"version":2}', '{"version":2,"ganttViewport":{}}', '{"version":2,"ganttViewport":{"top":42}}'])(
  "R4d.2 inserts grouping into an existing block %s", async json => {
    const h = fixture();
    h.owner.text += "\n```o3graph\r\n" + json + "\r\n```";
    const { view, find } = await launch(h);
    choose(find,"Grouping","Schedule");
    await view.linkDialog.commit();
    expect(JSON.parse(h.owner.text.split("```o3graph")[1].split("```")[0]).ganttViewport.grouping)
      .toEqual([{ by: "Schedule", order: "original" }]);
  });

it.each(["mapping","removed","stale","unsafe"])("R4d.2 rejects mixed %s edits atomically", async kind => {
  const h = fixture();
  const file = h.make("A/Plan.md", scheduleYaml);
  const { view, find, toggle } = await launch(h);
  toggle(file.path);
  choose(find,"Badge Schedule",file.path);
  choose(find,"Grouping","Task");
  choose(find,"Undated node spacing","compact");
  if (kind === "mapping") h.settings.graphPropertyKeys.activeGroups = "GANTTNODESPACING";
  if (kind === "removed") file.text = file.text.replace("o3Schedule: true","o3Schedule: false");
  if (kind === "stale") h.owner.text = h.owner.text.replace("# keep","ganttNodeSpacing: wide");
  if (kind === "unsafe") h.owner.text += "\n```o3graph\n{}\n```";
  const before = h.owner.text;
  await view.linkDialog.commit();
  expect(h.owner.text).toBe(before);
  expect(view.linkDialog.alert.textContent).toBeTruthy();
  expect(find("Grouping").value).toBe("Task");
});

it("R4d.2 keeps unavailable preference until reset and cancels mixed drafts", async () => {
  const h = fixture('\nganttBadgeSchedule: "[[Gone.md]]"');
  const before = h.owner.text;
  const a = await launch(h);
  choose(a.find,"Grouping","Schedule");
  a.find("Cancel").onclick();
  expect(h.owner.text).toBe(before);
  const { view, find } = await launch(h);
  expect(find("Badge Schedule").value).toBe("saved");
  choose(find,"Undated node spacing","compact");
  await view.linkDialog.commit();
  expect(h.owner.text).toContain("Gone.md");
  choose(find,"Badge Schedule","");
  await view.linkDialog.commit();
  expect(h.owner.text).not.toContain("Gone.md");
  expect(h.owner.text).not.toContain("o3graph");
});
it("R4b switches real tabs in both visualizations, cancels and commits ordered paths once", async () => {
  const h = fixture();
  h.make("A/Plan.md", scheduleYaml);
  h.make("B/Plan.md", scheduleYaml);
  Object.assign(h.settings, { defaultGanttSchedules: ["A/Plan.md"] });
  h.settings.graphPropertyKeys.ganttSchedules = "lanes";
  const original = h.owner.text;
  for (const graph of [true, false]) {
    const { view, find, toggle, search } = await launch(h, graph);
    const dialog = view.linkDialog;
    expect(dialog.schedules.draft.ids).toEqual(["A/Plan.md"]);
    if (!graph) expect(find("Schedules").attr["aria-selected"]).toBe("true");
    find("LinkTypes").onclick();
    toggle("Types/Parts.md");
    search("parts");
    find("LinkTypes").onkeydown({ key: "End", preventDefault() {} });
    expect(find("Gantt").attr["aria-selected"]).toBe("true");
    find("Gantt").onkeydown({ key: "ArrowLeft", preventDefault() {} });
    expect(find("Graph").attr["aria-selected"]).toBe("true");
    find("Graph").onkeydown({ key: "ArrowLeft", preventDefault() {} });
    expect(find("Schedules").attr["aria-selected"]).toBe("true");
    toggle("B/Plan.md");
    find("Move up B/Plan.md").onclick();
    expect(find("Search LinkTypes").value).toBe("parts");
    if (graph) {
      find("Cancel").onclick();
      expect(h.owner.text).toBe(original);
    } else {
      await dialog.commit();
      expect(h.owner.text).toContain('lanes: ["[[B/Plan.md]]","[[A/Plan.md]]"]');
      expect(h.owner.text).toContain('use: ["[[Types/Parts.md]]"]');
      expect(h.process).toHaveBeenCalledTimes(1);
    }
  }
});

it.each(["use", "ganttSchedules"])("R4b blocks both selections on stale %s", async key => {
  const h = fixture();
  const { view, toggle, find } = await launch(h);
  toggle("Types/Parts.md");
  find("Select none").onclick();
  h.owner.text = h.owner.text.replace("other: old", key + ": []");
  await view.linkDialog.commit();
  expect(h.process).not.toHaveBeenCalled();
  expect(view.linkDialog.alert.textContent).toMatch(/changed/);
  expect(view.linkDialog.schedules.draft.inherited).toBe(false);
});

it("R4b preserves legacy fields, removes unresolved references explicitly and restores fallback", async () => {
  const h = fixture('\nshow: [parent] # legacy\nganttSchedules: ["[[Gone]]"] # missing');
  const { view, find } = await launch(h);
  const dialog = view.linkDialog;
  expect(dialog.schedules.draft.missing).toHaveLength(1);
  find("Remove").onclick();
  await dialog.commit();
  expect(h.owner.text).toContain("ganttSchedules: []");
  dialog.schedules.actions.find("Restore defaults").onclick();
  await dialog.commit();
  expect(h.owner.text).not.toContain("ganttSchedules:");
  expect(h.owner.text).toContain("show: [parent] # legacy");
  expect(h.owner.text).toContain("# missing");
  expect(dialog.schedules.draft.builtin).toBe(true);
});

it("R4b creates and edits shared definitions independently of project and dates", async () => {
  const h = fixture();
  const original = [h.owner.text, h.task.text];
  h.app.vault.create = vi.fn(async (path, text) => h.make(path, text.split("---")[1].trim()));
  const { view, find, toggle } = await launch(h);
  const panel = view.linkDialog.schedules;
  toggle("Types/Parts.md");
  find("Create Schedule").onclick();
  const form = panel.editor.contentEl;
  form.find("Filename").value = "Plan";
  form.find("Start property").value = "a";
  form.find("End property").value = "A";
  form.find("Create shared Schedule").onclick();
  await vi.waitFor(() => expect(form.all().some((n: any) => n.textContent.includes("distinct"))).toBe(true));
  form.find("End property").value = "b";
  form.find("Create shared Schedule").onclick();
  await vi.waitFor(() => expect(panel.editor).toBeUndefined());
  expect(panel.draft.ids).toEqual([]);
  find("Schedule details Plan.md").onclick();
  const edit = panel.editor.contentEl;
  await vi.waitFor(() => expect(edit.find("Save shared Schedule")).toBeTruthy());
  edit.find("Calculation rule").value = "exactAlignment";
  edit.find("Preserve duration").checked = false;
  edit.find("Save shared Schedule").onclick();
  await vi.waitFor(() => expect(panel.editor).toBeUndefined());
  find("Cancel").onclick();
  expect(h.notes.get("Plan.md").text).toContain("exactAlignment");
  expect(h.notes.get("Plan.md").text).toContain("preserveDuration: false");
  expect([h.owner.text, h.task.text]).toEqual(original);
});

it("R4b keeps Schedule aliases on LinkType-only save and blocks remaps after queue waits", async () => {
  const h = fixture('\nganttSchedules: ["[[Plan|Alias]]"] # unchanged');
  h.make("P/Plan.md", scheduleYaml);
  const { view, find, toggle } = await launch(h);
  toggle("Types/Parts.md");
  await view.linkDialog.commit();
  expect(h.owner.text).toContain('ganttSchedules: ["[[Plan|Alias]]"] # unchanged');
  find("Select none").onclick();
  const competing = queueGraphDocumentMutation(h.app, h.owner.path, async () => {
    h.settings.graphPropertyKeys.ganttSchedules = "newLanes";
  });
  await Promise.all([competing, view.linkDialog.commit()]);
  expect(h.process).toHaveBeenCalledTimes(1);
  expect(view.linkDialog.alert.textContent).toMatch(/Schedules changed/);
});

it.each([
  ["tag", "tags", "#plan", "tags: [plan]"],
  ["custom", "kind", "Lane", "kind: Lane"],
  ["link", "kind", "[[Kind]]", 'kind: "[[Kind]]"']
])("R4b discovers %s identifiers, supports drag and rejects stale defaults", async (mode, property, value, yaml) => {
  const h = fixture();
  h.make("Kind.md", "kind: marker");
  for (const name of ["A", "B"]) h.make(name + ".md", scheduleYaml.replace("o3Schedule: true", yaml));
  h.settings.noteTypeIdentifiers = { ...DEFAULT_NOTE_TYPE_IDENTIFIERS, schedule: { mode: mode as any, property, value } };
  Object.assign(h.settings, { defaultGanttSchedules: ["A.md", "B.md"] });
  const { view, find } = await launch(h);
  const panel = view.linkDialog.schedules;
  expect(panel.draft.ids).toEqual(["A.md", "B.md"]);
  const row = (id: string) => find("Use Schedule " + id).parent.parent;
  row("A.md").ondragstart({});
  row("B.md").ondrop({ preventDefault() {} });
  expect(panel.draft.ids).toEqual(["B.md", "A.md"]);
  Object.assign(h.settings, { defaultGanttSchedules: [] });
  await view.linkDialog.commit();
  expect(h.process).not.toHaveBeenCalled();
  expect(view.linkDialog.alert.textContent).toMatch(/Schedules changed/);
});

it("R4b refuses unsafe combined YAML and retains both drafts", async () => {
  const h = fixture('\nganttSchedules: &lanes ["[[Plan]]"]\ncopy: *lanes');
  h.make("P/Plan.md", scheduleYaml);
  const before = h.owner.text;
  const { view, toggle, find } = await launch(h);
  toggle("Types/Parts.md");
  find("Select none").onclick();
  await view.linkDialog.commit();
  expect(h.owner.text).toBe(before);
  expect(view.linkDialog.save.disabled).toBe(false);
  expect(view.linkDialog.alert.textContent).toMatch(/safely/);
});

it("R4b rejects case collisions and existing destinations with no task writes", async () => {
  const h = fixture('\nganttSchedules: []\nGANTTSCHEDULES: []');
  h.app.vault.create = vi.fn();
  const { view, find } = await launch(h);
  expect(view.linkDialog.schedules.draft.ambiguous).toBe(true);
  find("Create Schedule").onclick();
  const form = view.linkDialog.schedules.editor.contentEl;
  form.find("Filename").value = "task.md";
  form.find("Start property").value = "a";
  form.find("End property").value = "b";
  form.find("Create shared Schedule").onclick();
  await vi.waitFor(() => expect(form.all().some((n: any) => n.textContent.includes("already exists"))).toBe(true));
  expect(h.app.vault.create).not.toHaveBeenCalled();
  expect(h.process).not.toHaveBeenCalled();
});

it("R4b restores empty defaults without writing display order and preserves concurrent body edits", async () => {
  const h = fixture('\nganttSchedules: ["[[Plan]]"]');
  h.make("P/Plan.md", scheduleYaml);
  Object.assign(h.settings, { defaultGanttSchedules: [] });
  const { view } = await launch(h);
  const panel = view.linkDialog.schedules;
  panel.actions.find("Restore defaults").onclick();
  expect(panel.draft.builtin).toBe(false);
  expect(panel.draft.ids).toEqual([]);
  h.owner.text += "\nConcurrent";
  await view.linkDialog.commit();
  expect(h.owner.text).not.toContain("ganttSchedules");
  expect(h.owner.text).toContain("Concurrent");
  expect(panel.draft.inherited).toBe(true);
});

const groupYaml = "type: graphStyleRule\nproperty: status\nvalue: review";
it("R4c cancels and saves three selections together with mapped Style Rules outside membership", async () => {
  const h = fixture();
  h.make("A/Flag.md", groupYaml);
  h.make("B/Flag.md", groupYaml);
  h.make("Plan.md", scheduleYaml);
  Object.assign(h.settings, { defaultActiveStyleRules: ["A/Flag.md"] });
  h.settings.graphPropertyKeys.activeStyleRules = "styles";
  const original = h.owner.text;
  for (const graph of [true, false]) {
    const { view, find, toggle } = await launch(h, graph);
    const dialog = view.linkDialog;
    expect(dialog.styles.draft.ids).toEqual(["A/Flag.md"]);
    toggle("Types/Parts.md");
    find("LinkTypes").onkeydown({ key: "ArrowRight", preventDefault() {} });
    expect(find("Groups").attr["aria-selected"]).toBe("true");
    toggle("B/Flag.md");
    find("Search Style Rules").value = "absent";
    find("Search Style Rules").oninput();
    find("Move up B/Flag.md").onclick();
    toggle("Plan.md");
    if (graph) {
      find("Cancel").onclick();
      expect(h.owner.text).toBe(original);
    } else await dialog.commit();
  }
  expect(h.process).toHaveBeenCalledTimes(1);
  expect(h.owner.text).toContain('styles: ["[[B/Flag.md]]","[[A/Flag.md]]"]');
  expect(h.owner.text).toContain('use: ["[[Types/Parts.md]]"]');
  expect(h.owner.text).toContain("Plan.md");
  expect((await launch(h, true)).view.linkDialog.styles.draft.ids).toEqual(["B/Flag.md", "A/Flag.md"]);
});

it.each(["none", "restore", "use"])("R4c preserves legacy empty on deliberate %s and reopens", async choice => {
  const h = fixture();
  h.make("Style.md", groupYaml);
  Object.assign(h.settings, { defaultActiveStyleRules: ["Style.md"] });
  h.owner.text += '\n```o3graph\n{"version":2,"settings":{"layout":"tree","groupingRules":[]},"custom":42}\n```';
  const { view, toggle } = await launch(h);
  const panel = view.linkDialog.styles;
  expect(panel.draft.ids).toEqual(["Style.md"]);
  expect(h.process).not.toHaveBeenCalled();
  if (choice === "use") { toggle("Style.md"); toggle("Style.md"); }
  else panel.actions.find(choice === "none" ? "Select none" : "Restore defaults").onclick();
  await view.linkDialog.commit();
  expect(h.owner.text).toContain('"layout":"tree","groupingRules":[]},"custom":42');
  const reopened = (await launch(h, true)).view.linkDialog.styles.draft;
  expect(reopened.ids).toEqual(choice === "none" ? [] : ["Style.md"]);
  expect(reopened.inherited).toBe(choice === "restore");
});

it("R4c rejects a competing Group change without partial project writes", async () => {
  const h = fixture();
  h.make("Flag.md", groupYaml);
  const { view, toggle } = await launch(h);
  toggle("Types/Parts.md");
  toggle("Flag.md");
  h.owner.text = h.owner.text.replace("other: old", "activeStyleRules: []");
  await view.linkDialog.commit();
  expect(h.process).not.toHaveBeenCalled();
  expect(view.linkDialog.styles.draft.ids).toEqual(["Flag.md"]);
});

it("R4c saves a mapped shared edit independently and preserves typed fields", async () => {
  const h = fixture();
  const file = h.make("Flag.md", "type: graphStyleRule\nproperty: status\nvalue: 42\ncolor: red\nextra: true");
  Object.assign(h.settings, { groupPropertyKeys: { icon: "symbol" } });
  const original = h.owner.text;
  const { view, toggle, find } = await launch(h);
  toggle("Flag.md");
  find("Style Rule details Flag.md").onclick();
  const panel = view.linkDialog.styles, form = panel.editor.contentEl;
  await vi.waitFor(() => expect(form.find("Save shared Style Rule")).toBeTruthy());
  form.find("Color").value = "";
  form.find("Icon").value = "./flag.svg";
  form.find("Save shared Style Rule").onclick();
  await vi.waitFor(() => expect(panel.editor).toBeUndefined());
  expect(panel.draft.ids).toEqual(["Flag.md"]);
  find("Cancel").onclick();
  expect(h.owner.text).toBe(original);
  expect(parse(file.text.split("---")[1])).toEqual({ type: "graphStyleRule", property: "status", value: 42, extra: true, symbol: "./flag.svg" });
});

it.each(["link", "tag", "custom"])("R4c creates %s Style Rules safely without activation", async mode => {
  const h = fixture();
  h.make("Kind.md", "label: kind");
  const group = { mode, property: mode === "tag" ? "tags" : "kind",
    value: mode === "tag" ? "#style" : mode === "link" ? "[[Kind]]" : "style" };
  Object.assign(h.settings, { noteTypeIdentifiers: { ...h.settings.noteTypeIdentifiers, styleRule: group } });
  h.app.vault.create = vi.fn(async (path, text) => h.make(path, text.split("---")[1].trim()));
  const { view, find } = await launch(h);
  find("Create Style Rule").onclick();
  const panel = view.linkDialog.styles, form = panel.editor.contentEl;
  form.find("Filename").value = "Kind";
  form.find("Property").value = "test";
  form.find("Operator").value = "exists";
  form.find("Create shared Style Rule").onclick();
  await vi.waitFor(() => expect(form.all().some((n: any) => n.textContent.includes("already exists"))).toBe(true));
  form.find("Filename").value = "NewStyle";
  form.find("Create shared Style Rule").onclick();
  await vi.waitFor(() => expect(panel.editor).toBeUndefined());
  expect(panel.draft.ids).toEqual([]);
  expect(find("Use Style Rule NewStyle.md").disabled).toBe(false);
  find("Style Rule details NewStyle.md").onclick();
  const edit = panel.editor.contentEl;
  await vi.waitFor(() => expect(edit.find("Save shared Style Rule")).toBeTruthy());
  edit.find("Color").value = "red";
  h.notes.get("NewStyle.md").text += "\nConcurrent";
  edit.find("Save shared Style Rule").onclick();
  await vi.waitFor(() => expect(edit.all().some((n: any) => n.textContent.includes("Definition changed"))).toBe(true));
  expect(h.notes.get("NewStyle.md").text.endsWith("Concurrent")).toBe(true);
});

it("R4d.1 validates mapped values and saves only dirty Graph properties with selections", async () => {
  const h = fixture("\ngraphForce_Gravity: 0.02 # old\nlayout: old\ngraphNode_Size: 99");
  h.settings.graphPropertyKeys.graphForceGravity = "pull";
  Object.assign(h.settings, { defaultBadgeFarViewThreshold: 0.85 });
  const { view, find, toggle } = await launch(h);
  const dialog = view.linkDialog;
  expect(dialog.preview).toBeUndefined();
  expect(find("Badge far-view threshold value").value).toBe("0.85");
  expect(find("Gravity value").value).toBe("0.02");
  toggle("Types/Parts.md");
  const input = find("Gravity value");
  input.value = "-1";
  input.oninput();
  expect(dialog.save.disabled).toBe(true);
  input.value = "0";
  input.oninput();
  h.owner.text = h.owner.text.replace("other: old", "other: fresh");
  await dialog.commit();
  expect(h.process).toHaveBeenCalledTimes(1);
  expect(h.owner.text).toContain("pull: 0");
  expect(h.owner.text).toContain('use: ["[[Types/Parts.md]]"]');
  expect(h.owner.text).toContain("other: fresh # text");
  expect(h.owner.text).toContain("# old");
  expect(h.owner.text).toContain("layout: old");
  expect(h.owner.text).toContain("graphNode_Size: 99");
  expect(h.owner.text).not.toContain("graphBadge");
  expect(h.owner.text).toContain("%%state%%");
  expect(dialog.save.disabled).toBe(true);
  find("Cancel").onclick();
  expect((await launch(h, true)).find("Gravity value").value).toBe("0");
});

it.each(["field", "alias", "mapping", "collision"])("R4d.1 rejects concurrent %s without partial writes", async kind => {
  const h = fixture("\ngraphForce_Gravity: 0.01");
  const { view, find, toggle } = await launch(h);
  toggle("Types/Parts.md");
  const slider = find("Gravity slider");
  slider.value = "0.04";
  slider.oninput();
  if (kind === "mapping") h.settings.graphPropertyKeys.graphForceGravity = "pull";
  if (kind === "collision") h.settings.graphPropertyKeys.rootNodes = "graphForce_Gravity";
  if (kind === "alias") h.owner.text = h.owner.text.replace("# keep", "GRAPHFORCE_GRAVITY: 0");
  if (kind === "field") h.owner.text = h.owner.text.replace("0.01", "0.03");
  const before = h.owner.text;
  await view.linkDialog.commit();
  expect(h.owner.text).toBe(before);
  expect(view.linkDialog.alert.textContent).toMatch(/Graph/);
  expect(find("Gravity value").value).toBe("0.04");
});

it("R4d.1 isolates two Graphs, coalesces frames and abandons motion on close or switch", async () => {
  const h = fixture();
  const a = (await launch(h, true)).view;
  const b = (await launch(h, true)).view;
  const frames = new Map<number, Function>();
  let seq = 0;
  vi.stubGlobal("window", {
    requestAnimationFrame(fn: Function) { frames.set(++seq, fn); return seq; },
    cancelAnimationFrame(id: number) { frames.delete(id); }
  });
  const engine = () => Object.assign(Object.create(GraphEngine.prototype), {
    nodes: [{ id: "n", x: 5 }], parentContainers: new Map(), embeddedGraphContainers: new Map(),
    centerStrength: 0, canvas: {}, ctx: {}, getTargetFrameIntervalMs: () => 1,
    simulateForceLayout(this: any) { this.nodes[0].x++; return 1; },
    shouldContinueSimulation: () => true, draw: vi.fn(), menuOptions: { onSettingsChange: vi.fn() }
  });
  try {
    for (const view of [a,b]) {
      view.linkDialog.close();
      view.engine = engine();
      view.projectOptions(false, true);
      await vi.waitFor(() => expect(view.linkDialog.draft).toBeTruthy());
    }
    const dialog = a.linkDialog;
    const input = dialog.contentEl.find("Gravity slider");
    for (const n of ["0.01", "0.02", "0.03"]) { input.value = n; input.oninput(); }
    expect(frames.size).toBe(1);
    const tick = () => { const fn = frames.get(seq)!; frames.delete(seq); fn(100); };
    tick();
    dialog.contentEl.find("Groups").onclick();
    expect(a.engine.previewScene.centerStrength).toBe(0.03);
    expect(a.engine.previewScene.nodes[0].x).toBe(6);
    expect(a.engine.nodes[0].x).toBe(5);
    expect(b.engine.previewScene).toBeUndefined();
    a.engine.centerStrength = 0.045;
    input.oninput();
    dialog.close();
    expect(frames.size).toBe(0);
    expect(a.engine.centerStrength).toBe(0.045);
    const other = b.linkDialog.contentEl.find("Node size value");
    other.value = "10";
    other.oninput();
    b.file = h.two;
    tick();
    expect(b.engine.previewScene).toBeUndefined();
    expect(a.engine.menuOptions.onSettingsChange).not.toHaveBeenCalled();
    expect(h.process).not.toHaveBeenCalled();
  } finally { vi.unstubAllGlobals(); }
});

it("R4d.1 rebases Graph save, preserves legacy fields and drops later preview on modal close", async () => {
  const h = fixture("\ncenterStrength: 0.02\ngraphNode_ConnectionSizeMultiplier: 0\ngraphText_FadeThreshold: 0");
  const { view } = await launch(h, true);
  view.linkDialog.close();
  const previewProjectSettings = vi.fn();
  view.engine = { previewProjectSettings };
  view.projectOptions(false);
  const dialog = view.linkDialog;
  await vi.waitFor(() => expect(dialog.draft).toBeTruthy());
  const find = (label: string) => dialog.contentEl.find(label);
  expect(find("Connection size growth value").value).toBe("0");
  expect(find("Text fade threshold (%) value").value).toBe("0");
  const change = (value: string) => {
    const field = find("Gravity value");
    field.value = value;
    field.oninput();
  };
  change("0");
  expect(previewProjectSettings.mock.lastCall?.[0]).toEqual({ centerStrength: 0 });
  await dialog.commit();
  expect(find("Gravity value").value).toBe("0");
  change("0.04");
  find("Gantt").onclick();
  choose(find,"Undated node spacing","wide");
  expect(previewProjectSettings.mock.lastCall?.[0]).toEqual({ centerStrength: 0.04 });
  find("Cancel").onclick();
  expect(previewProjectSettings.mock.lastCall?.[0]).toBeUndefined();
  expect(h.process).toHaveBeenCalledTimes(1);
  expect(h.owner.text).toContain("centerStrength: 0.02");
  expect(h.owner.text).toContain("graphForce_Gravity: 0");
  expect(h.owner.text).not.toContain("graphNode_Size");
});

it("R8 saves newly activated Groups and four levels together, then reopens the project", async () => {
  const h = fixture();
  h.make("Types/Phase.md", "type: graphGroup\nassignmentProperty: phase");
  h.make("Section.md", "type: graphGroup\nassignmentProperty: section");
  const { view, find, toggle } = await launch(h, true);
  toggle("Types/Phase.md");
  toggle("Section.md");
  for (const by of ["Phase","Schedule","Section","Task"]) find("Add " + by).onclick();
  await view.linkDialog.commit();
  expect(h.process).toHaveBeenCalledTimes(1);
  const reopened = await launch(h, false);
  expect([1,2,3,4].map(i => reopened.find("Level " + i + " grouping").value))
    .toEqual(["Group:Types/Phase.md","Schedule","Group:Section.md","Task"]);
});

import { groupMembership as linkedMembership } from "./gantt/GroupMembership";

function linkedFixture() {
  const h = fixture('\nactiveGroups: ["[[Phase]]", "[[Section]]"]');
  h.app.vault.getMarkdownFiles = h.app.vault.getFiles;
  h.make("Phase.md", "type: graphGroup\nassignmentProperty: [phase, stage]\nlinkDiscoveryDirection: both");
  h.make("Section.md", "type: graphGroup\nassignmentProperty: section");
  const task = h.make("Design.md", 'phase: ["[[Preparation]]", "[[Delivery]]", "[[Preparation|alias]]"]\nsection: "[[Technical]]"\ndateStart: 2026-01-01');
  const prep = h.make("Preparation.md", 'stage: "[[Design]]"');
  h.make("Delivery.md", "other: ok");
  h.make("Technical.md", "other: ok");
  h.make("Commercial.md", "other: ok");
  const read = () => linkedMembership(h.app, h.owner, h.settings).forRow(task);
  return { ...h, task, prep, read };
}

it("R7 deduplicates aliases while retaining both directions and unresolved targets", () => {
  const h = linkedFixture();
  const phases = h.read().groups.get("Phase.md")!;
  expect(phases.map(p => p.id)).toEqual(["Preparation.md","Delivery.md"]);
  expect(phases[0].relations?.map(r => r.key)).toEqual(["phase","phase","stage"]);
  h.task.text = h.task.text.replace("Delivery", "Lost");
  expect(h.read().groups.get("Phase.md")![1].missing).toBe(true);
});

import { applyDrop, planDrop } from "./gantt/GroupDrop";
import { groupPresentation as linkedPresentation } from "./gantt/Grouping";
import type { Row as LinkedRow } from "./gantt/Timeline";
import { stringify as serializeGroup } from "yaml";

function dropFixture() {
  const h = linkedFixture();
  h.app.fileManager = { processFrontMatter: vi.fn(async (file, edit) => {
    const data = h.app.metadataCache.getFileCache(file).frontmatter;
    edit(data);
    file.text = "---\n" + serializeGroup(data) + "---\nBody";
  }) };
  const path = (phase: string, section?: string) => ["Group:Phase.md",phase,...(section ? ["Group:Section.md", section] : [])];
  const row = () => ({ ...h.read(), file: h.task, path: h.task.path } as unknown as LinkedRow);
  const plan = (phase: string, section?: string, add = false) =>
    planDrop(row(),path("Preparation.md","Technical.md"),path(phase,section),add);
  return { ...h, row, plan };
}

it("R7 clears every relation, retains empty headings and undoes without touching dates or unrelated changes", async () => {
  const h = dropFixture();
  const memory = new Map();
  const tree = () => linkedPresentation([{ row: h.row(), first: true }] as unknown as Parameters<typeof linkedPresentation>[0], [{ by: "Group:Phase.md", order: "original" }], new Set(), memory).tree;
  expect(tree()).toHaveLength(2);
  const op = h.plan("unassigned",undefined,true);
  await applyDrop(op);
  expect(tree().map(g => g.members.length)).toEqual([0,0,1]);
  expect(h.read().groups.get("Section.md")![0].id).toBe("Technical.md");
  h.task.text = h.task.text.replace("Body","Other");
  h.task.text = h.task.text.replace("dateStart:", "keep: yes\ndateStart:");
  await applyDrop(op,true);
  expect(h.task.text).toContain("Preparation|alias");
  expect(h.task.text).toContain("keep: yes");
  expect(h.task.text).toContain("2026-01-01");
  expect(h.read().groups.get("Phase.md")![0].relations).toHaveLength(3);
  memory.clear();
  await applyDrop(op);
  expect(tree()).toHaveLength(1);
});

it.each([[true,true,2,2],[false,true,1,1],[false,false,1,1]] as const)("R7 add %s nested %s", async (add,nested,p,s) => {
  const h = dropFixture();
  await applyDrop(h.plan("Delivery.md",nested ? "Commercial.md" : undefined,add));
  const result = h.read().groups;
  expect(result.get("Phase.md")).toHaveLength(p);
  expect(result.get("Section.md")).toHaveLength(s);
  expect(result.get("Section.md")!.at(-1)?.id).toBe(nested ? "Commercial.md" : "Technical.md");
});

it("R7 restores on second file failure and refuses stale undo", async () => {
  const h = dropFixture();
  const op = h.plan("unassigned");
  const save = h.app.fileManager.processFrontMatter;
  save.mockImplementationOnce(save.getMockImplementation()).mockRejectedValueOnce(Error("offline"));
  await expect(applyDrop(op)).rejects.toThrow("offline");
  expect(h.read().groups.get("Phase.md")).toHaveLength(2);
  await applyDrop(op);
  h.task.text = h.task.text.replace("phase: []", 'phase: "[[Delivery]]"');
  await expect(applyDrop(op,true)).rejects.toThrow("changed");
});

import { queueGraphDocumentMutation as queueGroup } from "./GraphDocumentMutationQueue";

it("R7 rejects a queued stale assignment without writing", async () => {
  const h = dropFixture();
  const op = h.plan("unassigned");
  let resume!: () => void;
  const wait = new Promise<void>(resolve => { resume = resolve; });
  const queued = queueGroup(h.app,h.task.path,async () => {
    await wait;
    h.task.text = h.task.text.replace("Preparation","Delivery");
  });
  const saving = applyDrop(op);
  await new Promise(resolve => setTimeout(resolve,10));
  resume();
  await queued;
  await expect(saving).rejects.toThrow("changed");
  expect(h.app.fileManager.processFrontMatter).not.toHaveBeenCalled();
});

it("R7 moves incoming only and restores absent fields", async () => {
  const h = dropFixture();
  const phase = h.notes.get("Phase.md");
  phase.text = phase.text.replace("both","incoming");
  const op = h.plan("Delivery.md");
  expect(op.edits.map(e => e.path)).toEqual(["Preparation.md","Delivery.md"]);
  const original = h.task.text;
  await applyDrop(op);
  expect(h.read().groups.get("Phase.md")![0].id).toBe("Delivery.md");
  await applyDrop(op,true);
  expect(h.notes.get("Delivery.md").text).not.toContain("stage:");
  expect(h.task.text).toBe(original);
});

it("R7 saves Group and independent Style Rule selections across both surfaces", async () => {
  const h = fixture('\nactiveGroups: ["[[Legacy]]"]');
  h.make("Legacy.md",groupYaml);
  h.make("Phase.md","type: graphGroup\nassignmentProperty: phase");
  h.make("Accent.md",groupYaml.replace("graphGroup","graphStyleRule"));
  const { view, toggle, find } = await launch(h,true);
  expect(view.linkDialog.groups.draft.missing[0]).toContain("Style Rules");
  find("Remove").onclick();
  toggle("Phase.md");
  find("Style Rules").onclick();
  toggle("Accent.md");
  await view.linkDialog.commit();
  expect(h.owner.text).toContain('activeStyleRules: ["[[Accent.md]]"]');
  const dialog = (await launch(h,false)).view.linkDialog;
  expect(dialog.groups.draft.ids).toEqual(["Phase.md"]);
  expect(dialog.styles.draft.ids).toEqual(["Accent.md"]);
  expect(dialog.groups.linkedIds()).toEqual(["Phase.md"]);
});

it("R7 Test Vault mappings give the example placements and keep folder identities separate", () => {
  const h = fixture('\nactiveGroups: ["[[Phase]]", "[[Section]]"]');
  Object.assign(h.settings,{noteTypeIdentifiers:{...h.settings.noteTypeIdentifiers,group:{property:"type",value:"[[graphGroup]]"}},
    linkTypePropertyKeys:{linkDiscoveryDirection:"LinkDiscoveryDirection"}});
  h.make("graphGroup.md","role: marker");
  for (const name of ["Phase","Section"]) h.make(name+".md",'type: "[[graphGroup]]"\nassignmentProperty: '+name.toLowerCase()+'\nLinkDiscoveryDirection: outgoing');
  for (const name of ["Preparation","Delivery","Technical","Commercial","B/Technical"]) h.make(name+".md","title: ordinary");
  const tasks = [
    h.make("Design.md",'phase: ["[[Preparation]]", "[[Delivery]]"]\nsection: ["[[Technical]]"]'),
    h.make("Review.md",'phase: "[[Delivery]]"\nsection: "[[Commercial]]"'),
    h.make("Documentation.md",'section: "[[Technical]]"'),
    h.make("Folders.md",'section: ["[[Technical]]","[[B/Technical|Technical]]"]')
  ];
  const m = linkedMembership(h.app,h.owner,h.settings);
  const placements = tasks.map(task => [...m.forTask(task).values()].map(level => level.map(g => g.id)));
  expect(placements).toEqual([
    [["Preparation.md","Delivery.md"],["Technical.md"]],
    [["Delivery.md"],["Commercial.md"]],
    [["unassigned"],["Technical.md"]],
    [["unassigned"],["Technical.md","B/Technical.md"]]
  ]);
});

it("R7 recovers matching siblings without overwriting an intervening edit", async () => {
  const h = dropFixture();
  const op = h.plan("Delivery.md","Commercial.md");
  const save = h.app.fileManager.processFrontMatter;
  save.mockImplementationOnce(save.getMockImplementation()).mockImplementationOnce(async () => {
    h.task.text = h.task.text.replace("[[Commercial]]","[[Independent]]");
    throw Error("offline");
  });
  await expect(applyDrop(op)).rejects.toThrow("Design.md");
  expect(h.task.text).toContain("[[Independent]]");
  expect(h.task.text).toContain("[[Preparation|alias]]");
});

it("R8 isolates style-only, obsolete and wrong-list references and allows explicit groups", () => {
  const h = fixture('\nactiveStyleRules: ["[[Paint]]"]\nactiveGroupTypes: ["[[Old]]"]');
  h.make("Paint.md", groupYaml + "\nassignmentProperty: groups");
  h.make("Old.md", "type: graphGroupType\nassignmentProperty: groups");
  h.make("Group Type - preparation.md", "type: graphGroup\nvia: groups\ncolor: red");
  Object.assign(h.settings, { groupTypeAssignmentKey: "via", defaultActiveGroups: ["Old.md"] });
  const read = () => linkedMembership(h.app, h.owner, h.settings);
  expect(read().levels).toEqual([]);
  h.owner.text = h.owner.text.replace("other: old", 'activeGroups: ["[[Paint]]","[[Group Type - preparation]]"]');
  h.make("Plan.md", "label: target");
  const tasks = ["One","Two"].map(name => h.make(name+"Task.md", 'groups: "[[Plan]]"\nstatus: review'));
  for (const task of tasks) {
    task.text = task.text.replace("review", "done");
    const groups = read().forTask(task);
    expect([...groups.keys()]).toEqual(["Group Type - preparation.md"]);
    expect(groups.get("Group Type - preparation.md")?.[0].name).toBe("Plan");
  }
});

it.each([true,false])("R8 edits linked Groups, reorders and disables across hosts %s", async graph => {
  const h = fixture('\nactiveGroupTypes: ["[[Unused]]"]\nactiveGroups: ["[[Phase]]"]');
  h.make("Phase.md", "type: graphGroup\nassignmentProperty: phase");
  h.app.vault.create = vi.fn(async (path, text) => h.make(path, text.split("---")[1].trim()));
  const ui = await launch(h,graph);
  expect(ui.find("Group Types")).toBeUndefined();
  ui.find("Create Group").onclick();
  const panel = ui.view.linkDialog.groups;
  const form = panel.editor.contentEl;
  form.find("Filename").value = "Section";
  form.find("Assignment properties (comma-separated)").value = "section, stage";
  form.find("Discovery").value = "both";
  form.find("Create shared Group").onclick();
  await vi.waitFor(() => expect(panel.editor).toBeUndefined());
  ui.toggle("Section.md");
  ui.find("Move up Section.md").onclick();
  await ui.view.linkDialog.commit();
  const next = await launch(h,!graph);
  expect(next.view.linkDialog.groups.draft.ids).toEqual(["Section.md","Phase.md"]);
  const file = h.notes.get("Section.md");
  file.text = file.text.replace("type:", "custom: 42\ntype:");
  next.find("Group details Section.md").onclick();
  const edit = next.view.linkDialog.groups.editor.contentEl;
  await vi.waitFor(() => expect(edit.find("Discovery").value).toBe("both"));
  edit.find("Discovery").value = "incoming";
  edit.find("Save shared Group").onclick();
  await vi.waitFor(() => expect(next.view.linkDialog.groups.editor).toBeUndefined());
  expect(parse(file.text.split("---")[1])).toMatchObject({ custom: 42, assignmentProperty: ["section","stage"], linkDiscoveryDirection: "incoming" });
  expect(file.text).toContain("%%state%%");
  next.toggle("Phase.md");
  await next.view.linkDialog.commit();
  expect(h.owner.text).toContain('activeGroupTypes: ["[[Unused]]"]');
  expect((await launch(h,graph)).view.linkDialog.groups.draft.ids).toEqual(["Section.md"]);
});

it("R8 rejects ambiguous mappings and diagnoses a Group in Style Rules without rewriting it", async () => {
  const h = fixture('\nactiveStyleRules: ["[[Phase]]"]');
  h.make("Phase.md","type: graphGroup\nassignmentProperty: phase");
  h.make("Style.md",groupYaml);
  const ui = await launch(h);
  expect(ui.view.linkDialog.styles.draft.missing[0]).toContain("belongs in Groups");
  ui.toggle("Types/Parts.md");
  await ui.view.linkDialog.commit();
  expect(h.owner.text).toContain('activeStyleRules: ["[[Phase]]"]');
  h.settings.graphPropertyKeys.activeGroups = "activeStyleRules";
  const fresh = await launch(h);
  fresh.toggle("Phase.md");
  expect(fresh.view.linkDialog.save.disabled).toBe(true);
  expect(h.process).toHaveBeenCalledOnce();
});

it("R9e.5 retains standalone Graph defaults and explicit empty overrides", async () => {
  const h = fixture();
  const registry = new LinkTypeRegistry(h.app, "Types");
  await registry.load();
  const view = Object.assign(Object.create(BasesGraphView.prototype), h.settings,
    { app: h.app, file: h.task, globalLinkTypeRegistry: registry });
  expect(view.resolveVisibleLinkTypesFromYamlWithDefaults({})).toEqual(["types/parts.md"]);
  expect(view.resolveVisibleLinkTypesFromYamlWithDefaults({ show: [] })).toEqual([]);
  expect(view.resolveVisibleLinkTypesFromYamlWithDefaults({ show: ["[[Types/B]]"] })).toEqual(["types/b.md"]);
  await h.both([]);
});

it.each(["missing", "folder", "replacement", "moved", "extension"])("R9g refuses %s definitions before any write", async mode => {
  const h = dropFixture();
  const row = h.row(), op = h.plan("unassigned");
  const path = "Phase.md", original = h.notes.get(path);
  const lookup = h.app.vault.getAbstractFileByPath;
  if (mode === "moved") original.path = "Moved.md";
  if (mode === "extension") original.extension = "txt";
  const current = mode === "missing" ? null : mode === "folder" ? Object.assign(new TFolder(), { path, extension: "md" })
    : mode === "replacement" ? Object.assign(new TFile(), original) : original;
  h.app.vault.getAbstractFileByPath = (p: string) => p === path ? current : lookup(p);
  expect(() => h.read()).not.toThrow();
  expect(() => planDrop(row, ["Group:Phase.md","Preparation.md"], ["Group:Phase.md","unassigned"], false)).toThrow();
  await expect(applyDrop(op)).rejects.toThrow();
  expect(h.app.fileManager.processFrontMatter).not.toHaveBeenCalled();
});

it("R9g resolves nested legacy wrappers and diagnoses invalid entries", async () => {
  const h = fixture('\nshow: [{key: {value: [{path: "[[Types/Parts]]"}]}}, null, 3, {bad: 1}, {key: a, name: b}]');
  const result = await h.graph();
  expect(result.selected.map(d => d.definitionId)).toContain("Types/Parts.md");
  expect(result.issues.filter(i => i === "Invalid LinkType selection entry")).toHaveLength(4);
});

it.each(["o3LinkType", " "])("R9g blocks conflicting or malformed mapped names %s", async linkArrowheadSize => {
  const h = fixture();
  h.app.vault.create = vi.fn();
  const service = new LinkTypeDefinitions(h.app, "Types", h.settings.noteTypeIdentifiers, { ...keys, linkArrowheadSize }, () => true);
  const payload = { label: "Example", property: "example", linkType: "Force Based", direction: "both",
    linkDiscoveryDirection: "both", recursive: false, linkDiscovery: false, linkDuplicateNodes: false } as const;
  const def = new O3LinkType(h.notes.get("Types/B.md"), { property: "parent" });
  await expect(service.create(payload)).rejects.toThrow("identifier conflict");
  await expect(service.update(def, payload)).rejects.toThrow("identifier conflict");
  expect(h.app.vault.create).not.toHaveBeenCalled();
  expect(h.process).not.toHaveBeenCalled();
});

it("R9g mirrors Graph selection through keyboard navigation, rerender and reopen", async () => {
  const h = fixture(), ui = await launch(h);
  const modal = ui.view.linkDialog;
  ui.find("Graph").onclick();
  expect(modal.modalEl.toggleClass).toHaveBeenLastCalledWith("ng-graph-active", true);
  ui.find("Graph").onkeydown({ key: "End", preventDefault: vi.fn() });
  expect(modal.graphPanel.hidden).toBe(true);
  expect(modal.modalEl.toggleClass).toHaveBeenLastCalledWith("ng-graph-active", false);
  ui.find("Gantt").onkeydown({ key: "ArrowLeft", preventDefault: vi.fn() });
  modal.update();
  expect(modal.graphPanel.hidden).toBe(false);
  modal.close();
  expect(modal.modalEl.toggleClass).toHaveBeenLastCalledWith("ng-graph-active", false);
  const next = await launch(h);
  expect(next.view.linkDialog.modalEl.toggleClass).toHaveBeenLastCalledWith("ng-graph-active", true);
  next.find("LinkTypes").onclick();
  next.view.linkDialog.close();
});

it.each(["Group", "Style Rule"])("R9g validates a new %s before creating a vault file", async kind => {
  const h = fixture();
  h.app.vault.create = vi.fn();
  const ui = await launch(h);
  ui.find("Create " + kind).onclick();
  const dialog = ui.view.linkDialog;
  const form = (kind === "Group" ? dialog.groups : dialog.styles).editor.contentEl;
  form.find("Filename").value = "Candidate";
  if (kind === "Group") form.find("Assignment properties (comma-separated)").value = "stage, Stage";
  else {
    form.find("Property").value = "stage";
    form.find("Operator").value = "unknown";
    form.find("Value").value = "review";
  }
  form.find("Create shared " + kind).onclick();
  await vi.waitFor(() => expect(form.all().some((n: any) => n.textContent.includes("Invalid"))).toBe(true));
  expect(h.app.vault.create).not.toHaveBeenCalled();
  expect(h.process).not.toHaveBeenCalled();
  dialog.close();
});

it("R9i retains resolved visible choices across edits and drops removed definitions", async () => {
  const h = fixture('\nuse: ["[[Types/A]]"]\nshow: [first, "[[Types/A]]"]');
  const draft = draftSelection(await h.graph());
  expect(draft.base.visibleIds).toEqual(["Types/A.md"]);
  draft.ids.add("Types/Parts.md");
  await h.save(draft);
  expect((await h.graph()).visibleIds).toEqual(["Types/A.md"]);
  const remove = draftSelection(await h.graph());
  remove.ids.delete("Types/A.md");
  await h.save(remove);
  expect(h.owner.text).toContain("show: []");
  await h.save(draftSelection(await h.graph(), true));
  expect(h.owner.text).not.toContain("show:");
});

it("R9i draws the reader's visible subset using the saved definition and secondary property", async () => {
  const h = fixture('\nuse: ["[[Types/A]]"]\nshow: [first]');
  const source = h.make("Source.md", 'parent: ["[[Task]]"]');
  await h.graph(h.owner, (selectors, defs) => {
    expect(selectors).toEqual(["Types/A.md"]);
    const engine = new GraphEngine({} as HTMLElement, h.app, {
      projectBadges: () => defs, initialSettings: {
        repulsionStrength: 1, centerStrength: 1, nodeRadius: 6, nodeConnectionSizeMultiplier: 0,
        nearRestVelocityThreshold: 0.05, restVelocityThreshold: 0.02, textFadeThreshold: 0.5
      }
    });
    Object.assign(engine, { activeNodeBadgeLinkTypes: defs, visibleLinkTypes: new Set(selectors) });
    engine["addVisibleLinkTypeEdges"](new Set(), [source, h.task]);
    expect(engine["edges"]).toMatchObject([{ from: source.path, to: h.task.path, definitionId: "Types/A.md" }]);
  });
});

it("R9i.1 draws explicitly visible scheduling links on first display in each Graph instance", async () => {
  const h = fixture('\nuse: ["[[Types/Blocks]]"]\nshow: ["[[Types/Blocks]]"]');
  h.make("Types/Blocks.md", `o3LinkType: true
linkType: Force Based
property: [blocked_and]
linkDiscoveryDirection: incoming
linkDuplicateNodes: false
ganttRole: blockedAnd
linkLineColor: "#123456"`);
  const a = h.make("A.md", 'blocked_and: ["[[B]]"]');
  const b = h.make("B.md", "other: true");
  const read = async () => {
    let ids: string[] = [];
    let types: O3LinkType[] = [];
    await h.graph(h.owner, (selectors, defs) => { ids = selectors; types = defs; });
    expect(types).toMatchObject([{ semantic: "link", ganttRole: "blockedAnd",
      linkDiscoveryDirection: "incoming", linkDuplicateNodes: false }]);
    return { ids, types };
  };
  const { ids, types } = await read();
  const engine = new GraphEngine({} as HTMLElement, h.app, {
    projectBadges: () => types, initialSettings: {
      repulsionStrength: 1, centerStrength: 1, nodeRadius: 6, nodeConnectionSizeMultiplier: 0,
      nearRestVelocityThreshold: 0.05, restVelocityThreshold: 0.02, textFadeThreshold: 0.5
    }
  });
  Object.assign(engine, { activeNodeBadgeLinkTypes: types, visibleNodeBadgeLinkTypes: [],
    visibleLinkTypes: new Set(ids), selectedLinkTypes: new Set(), requestRender: vi.fn(), reheatSimulation: vi.fn() });
  const { projectConnections } = await import("./gantt/Connections");
  const rows: Parameters<typeof projectConnections>[0] = [a, b].map(file => ({
    file, path: file.path, label: file.basename, occurrence: file.path, branch: [],
    warning: false, start: undefined, end: undefined
  }));
  projectConnections(rows, types, row => row.path === b.path ? [a.path] : []);
  expect(rows.flatMap(row => row.connections ?? [])).toMatchObject([{ source: b.path, dependent: a.path }]);
  const expected: string[][] = [];
  for (const key of ["", "direct/", "lens/", "direct/nested/"]) {
    const memberIds = new Set<string>();
    for (const sourcePath of [a.path, b.path]) {
      const id = key + sourcePath;
      memberIds.add(id);
      const node = { id, sourcePath, stateOwnerPath: key, embeddedInstanceId: key, embeddedRoot: !!key } as never;
      engine["nodes"].push(node);
      engine["nodeMap"].set(id, node);
    }
    if (key) engine["embeddedGraphContainers"].set(key, {
      key, memberIds, visibleLinkTypes: [], linkTypes: [], linkTypeId: key === "lens/" ? "Lens.md" : undefined
    } as never);
    expected.push([key + a.path, key + b.path]);
  }
  const draw = () => {
    engine["edges"] = [];
    engine["addVisibleLinkTypeEdges"](new Set(), [a, b]);
    for (const key of engine["embeddedGraphContainers"].keys()) engine["addEmbeddedVisibleLinkTypeEdges"](key);
  };
  const check = () => {
    expect(engine["expandedByBadge"].size).toBe(0);
    expect(engine["nodes"]).toHaveLength(8);
    expect(engine["edges"].map(e => [e.from, e.to])).toEqual(expected);
    for (const edge of engine["edges"]) expect(engine["getEdgeDefinition"](edge)?.linkLineColor).toBe("#123456");
  };
  draw();
  check();
  draw();
  check();
  engine["visibleLinkTypes"] = new Set((await read()).ids);
  draw();
  check();
  const origin = engine["nodeMap"].get("lens/B.md")!;
  engine["expandedByBadge"].set(engine["badgeKey"](origin.id, "blocked_and"), new Set([a.path]));
  engine["toggleEmbeddedNodeExpansion"](origin, types[0]!, false);
  check();
  const refresh = () => {
    engine.refreshVisibleLinkTypeEdgesForSourcePath(a.path, ["blocked_and"]);
    engine.refreshEmbeddedVisibleLinkTypeEdgesForSourcePath(a.path, ["blocked_and"]);
  };
  const saved = a.text;
  a.text = saved.replace("[[B]]", "[[Missing]]");
  refresh();
  expect(engine["edges"]).toHaveLength(0);
  a.text = saved;
  refresh();
  check();
  h.owner.text = h.owner.text.replace('show: ["[[Types/Blocks]]"]', "show: []");
  engine["visibleLinkTypes"] = new Set((await read()).ids);
  refresh();
  expect(engine["edges"].filter(e => e.from !== a.path)).toHaveLength(0);
  draw();
  expect(engine["edges"]).toHaveLength(0);
});
