import { describe, expect, it, vi } from "vitest";
import { TFile, type App } from "obsidian";

interface Field {
  kind: "dropdown" | "text" | "toggle" | "button";
  name?: string;
  value?: unknown;
  disabled?: boolean;
  text?: string;
  options: Array<{ value: string; label: string }>;
  onChange?: (value: string | boolean) => void;
  onClick?: () => void;
}

const ui = vi.hoisted(() => {
  const fields: Field[] = [];
  function parse(text: string): Record<string, unknown> {
    try {
      const parsed: unknown = JSON.parse(text);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? parsed as Record<string, unknown>
        : {};
    } catch {
      const out: Record<string, unknown> = {};
      let listKey = "";
      for (const line of text.split(/\r?\n/)) {
        if (/^\s+-\s+/.test(line) && listKey) {
          const list = Array.isArray(out[listKey]) ? out[listKey] as unknown[] : [];
          list.push(line.replace(/^\s+-\s+/, "").trim());
          out[listKey] = list;
          continue;
        }
        const match = /^([^:]+):\s*(.*)$/.exec(line);
        if (!match) continue;
        const key = match[1]!.trim();
        const value = match[2]!.trim();
        listKey = value === "" ? key : "";
        out[key] = value === "" ? [] : value === "true" ? true : value === "false" ? false : value.startsWith('"') ? JSON.parse(value) : value;
      }
      return out;
    }
  }
  function component(field: Field) {
    const control = {
      addOption(value: string, label: string) {
        field.options.push({ value, label });
        return control;
      },
      setValue(value: unknown) {
        field.value = value;
        return control;
      },
      setDisabled(value: boolean) {
        field.disabled = value;
        return control;
      },
      onChange(callback: (value: string | boolean) => void) {
        field.onChange = callback;
        return control;
      },
      onClick(callback: () => void) {
        field.onClick = callback;
        return control;
      },
      setButtonText(text: string) {
        field.text = text;
        return control;
      },
      setPlaceholder() {
        return control;
      },
      setCta() {
        return control;
      }
    };
    return control;
  }
  return { fields, parse, component };
});

vi.mock("obsidian", () => {
  class FakeElement {
    checked = false;
    value = "";
    text = "";
    empty(): void {}
    createDiv(): FakeElement { return new FakeElement(); }
    createEl(): FakeElement { return new FakeElement(); }
    createSpan(): FakeElement { return new FakeElement(); }
    addEventListener(): void {}
    removeEventListener(): void {}
    focus(): void {}
  }
  class Modal {
    contentEl = new FakeElement();
    constructor(_app: unknown) {}
    setTitle(): void {}
    open(): void { (this as unknown as { onOpen?: () => void }).onOpen?.(); }
    close(): void {}
  }
  class Setting {
    controlEl = new FakeElement();
    private name?: string;
    constructor(_el: unknown) {}
    setName(name: string): this { this.name = name; return this; }
    setDesc(): this { return this; }
    private add(kind: Field["kind"]) {
      const field: Field = { kind, name: this.name, options: [] };
      ui.fields.push(field);
      return ui.component(field);
    }
    addDropdown(callback: (control: ReturnType<typeof ui.component>) => void): this {
      callback(this.add("dropdown"));
      return this;
    }
    addText(callback: (control: ReturnType<typeof ui.component>) => void): this {
      callback(this.add("text"));
      return this;
    }
    addToggle(callback: (control: ReturnType<typeof ui.component>) => void): this {
      callback(this.add("toggle"));
      return this;
    }
    addButton(callback: (control: ReturnType<typeof ui.component>) => void): this {
      callback(this.add("button"));
      return this;
    }
  }
  return {
    TFile: class {}, TFolder: class {}, EditableFileView: class {}, FileView: class {}, Modal, Setting, Notice: class {},
    Component: class {}, Menu: class {}, App: class {}, ButtonComponent: class {},
    WorkspaceLeaf: class {}, MarkdownView: class {}, Plugin: class {}, PluginSettingTab: class {},
    FuzzySuggestModal: class {}, parseYaml: ui.parse, stringifyYaml: (value: unknown) => JSON.stringify(value)
  };
});

import { CreateLinkTypeModal, type CreateLinkTypePayload } from "./CreateLinkTypeModal";
import { BasesGraphView } from "./GraphView";
import { O3LinkType } from "./O3LinkType";
import { DEFAULT_NOTE_TYPE_IDENTIFIERS } from "./NoteTypeIdentifier";
import { DEFAULT_LINK_TYPE_PROPERTY_KEYS, normalizeLinkTypePropertyKeys } from "./NoteTypePropertyKeys";

function markdownFile(path: string): TFile {
  const name = path.slice(path.lastIndexOf("/") + 1);
  return Object.assign(new TFile(), {
    path, name, basename: name.replace(/\.md$/i, ""), extension: "md"
  });
}

function frontmatterOf(content: string): Record<string, unknown> {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(content);
  return match ? ui.parse(match[1]!) : {};
}

function lensPayload(overrides: Partial<CreateLinkTypePayload> = {}): CreateLinkTypePayload {
  return {
    property: "parents",
    properties: ["parents", "assemblies"],
    writeProperty: "parents",
    label: "Children",
    linkType: "lens",
    direction: "outgoing",
    linkDiscoveryDirection: "incoming",
    recursive: false,
    linkDiscovery: false,
    linkDuplicateNodes: false,
    ...overrides
  };
}

function modalSubmission(overrides: Partial<CreateLinkTypePayload> = {}) {
  ui.fields.length = 0;
  const submitted: CreateLinkTypePayload[] = [];
  const modal = new CreateLinkTypeModal({} as App, {
    propertyOptions: ["assemblies", "parents"],
    initialProperties: ["parents", "assemblies"],
    initialWriteProperty: "parents",
    initialLabel: "Children",
    initialLinkType: "lens",
    ...(overrides.linkDiscoveryDirection
      ? { initialLinkDiscoveryDirection: overrides.linkDiscoveryDirection }
      : {}),
    title: "Edit LinkType",
    submitLabel: "Save",
    onSubmit: (payload) => { submitted.push(payload); }
  });
  modal.open();
  return {
    submitted,
    field: (name: string, kind: Field["kind"] = "dropdown") =>
      ui.fields.find((candidate) => candidate.name === name && candidate.kind === kind)
  };
}

describe("Lens discovery definition round trip", () => {
  it("requires a single true Lens flag and supports remapping", () => {
    const read = (fm: object) => new O3LinkType(markdownFile("L.md"), { linkType: "lens", property: "kids", ...fm },
      { deriveParentDates: "rollup" }).deriveParentDates;
    expect(read({ rollup: true })).toBe(true);
    for (const data of [{}, { rollup: false }, { rollup: "true" }, { rollup: true, deriveParentDates: true },
      { linkType: "parent", rollup: true }]) expect(read(data)).toBe(false);
    const { submitted, field } = modalSubmission({});
    const toggle = field("Derive parent dates from children", "toggle");
    expect(toggle?.value).toBe(false);
    toggle?.onChange?.(true);
    ui.fields.find(f => f.kind === "button" && f.text === "Save")?.onClick?.();
    expect(submitted[0]).toMatchObject({ deriveParentDates:true, positionOnly:true });
  });
  it.each(["incoming", "both", "outgoing"] as const)(
    "submits %s from the enabled discovery direction dropdown with ordered reads and the chosen write property",
    (direction) => {
      const { submitted, field } = modalSubmission({ linkDiscoveryDirection: direction });
      const discovery = field("Discovery Direction");
      expect(discovery).toMatchObject({ value: direction });
      expect(discovery?.disabled).not.toBe(true);
      expect(discovery?.options.map(({ value }) => value)).toEqual(["outgoing", "incoming", "both"]);
      const submit = ui.fields.find((candidate) => candidate.kind === "button" && candidate.text === "Save");
      submit?.onClick?.();
      expect(submitted).toEqual([expect.objectContaining({
        linkDiscoveryDirection: direction,
        properties: ["parents", "assemblies"],
        writeProperty: "parents"
      })]);
    }
  );
  it("R2e preserves raw retired settings without adding defaults", () => {
    const raw = { useForScheduling: " timing ", ganttSchedule: "timelinePair" };
    expect(normalizeLinkTypePropertyKeys(raw)).toMatchObject(raw);
    expect(normalizeLinkTypePropertyKeys({})).not.toHaveProperty("ganttSchedule");
    expect(normalizeLinkTypePropertyKeys({})).not.toHaveProperty("useForScheduling");
  });

  it("R2e submits a role edit without rewriting graph fields", () => {
    const { submitted, field } = modalSubmission();
    expect(field("Use for scheduling", "toggle")).toBeUndefined();
    expect(field("Gantt schedule", "text")).toBeUndefined();
    field("Gantt role")?.onChange?.("blockedAnd");
    ui.fields.find(candidate => candidate.text === "Save")?.onClick?.();
    expect(submitted[0]).toMatchObject({ ganttRole: "blockedAnd", positionOnly: true });
  });

  it("defaults an absent initial discovery direction to outgoing", () => {
    const { submitted, field } = modalSubmission();
    expect(field("Discovery Direction")?.value).toBe("outgoing");
    ui.fields.find((candidate) => candidate.kind === "button" && candidate.text === "Save")?.onClick?.();
    expect(submitted[0]?.linkDiscoveryDirection).toBe("outgoing");
  });

  it("does not offer Parent container creation and preserves legacy Parent semantics on edit", async () => {
    const { field } = modalSubmission();
    expect(field("Link Type")?.options.map(({ value }) => value)).toEqual([
      "Force Based", "Direction Based", "lens"
    ]);
    const path = "LinkTypes/LinkType - Parents.md";
    const file = markdownFile(path);
    const initial = {
      o3LinkType: true,
      key: "Parents",
      property: "parents",
      linkType: "parent",
      [DEFAULT_LINK_TYPE_PROPERTY_KEYS.linkDiscoveryDirection]: "incoming"
    };
    let markdown = `---\n${JSON.stringify(initial)}\n---\nLegacy definition body.\n`;
    const files = new Map([[path, { file, content: markdown }]]);
    const view = Object.assign(Object.create(BasesGraphView.prototype), {
      linkTypePropertyKeys: DEFAULT_LINK_TYPE_PROPERTY_KEYS,
      noteTypeIdentifiers: DEFAULT_NOTE_TYPE_IDENTIFIERS,
      globalLinkTypeRegistry: { getAll: () => [] },
      app: {
        vault: {
          getAbstractFileByPath: (candidate: string) => files.get(candidate)?.file ?? null,
          read: async () => markdown,
          modify: async (_file: TFile, content: string) => { markdown = content; }
        }
      },
      loadLinkTypeRegistry: vi.fn(async () => {}),
      reloadFromFile: vi.fn(async () => {})
    });
    for (const linkType of ["Force Based", "parent"]) {
      const original = { ...initial, linkType };
      markdown = `---\n${JSON.stringify(original)}\n---\nLegacy definition body.\n`;
      await view.updateExistingLinkType(new O3LinkType(file, original), lensPayload({
        label: "Parents", linkType: "Force Based", positionOnly: true, badgePosition: "right"
      }));
      expect(frontmatterOf(markdown)).toEqual({ ...original, "badge position": "right" });
    }
    const saved = new O3LinkType(file, initial, DEFAULT_LINK_TYPE_PROPERTY_KEYS);
    expect(saved).toMatchObject({ linkType: "Force Based", rawLinkType: "parent", semantic: "parent" });

    await view.updateExistingLinkType(saved, {
      property: "parents", label: "Parents renamed", linkType: "Force Based",
      direction: "outgoing", linkDiscoveryDirection: "incoming",
      recursive: false, linkDiscovery: true, linkDuplicateNodes: false, linkForce: 0.03, linkDistance: 180
    });

    const updated = frontmatterOf(markdown);
    expect(updated).toMatchObject({
      key: "Parents renamed", linkType: "parent",
      [DEFAULT_LINK_TYPE_PROPERTY_KEYS.linkDiscoveryDirection]: "incoming",
      linkForce: 0.03, linkDistance: 180
    });
    expect(markdown).toContain("Legacy definition body.");
    const reopened = new O3LinkType(file, updated, DEFAULT_LINK_TYPE_PROPERTY_KEYS);
    expect(reopened).toMatchObject({
      key: "Parents renamed", linkType: "Force Based", rawLinkType: "parent",
      semantic: "parent", linkDiscoveryDirection: "incoming"
    });
  });

  it("creates, activates, and reopens an incoming Lens without changing its definition fields", async () => {
    const files = new Map<string, { file: TFile; content: string }>();
    const create = vi.fn(async (path: string, content: string) => {
      const file = markdownFile(path);
      files.set(path, { file, content });
      return file;
    });
    let registry: { getAll(): O3LinkType[] } = { getAll: () => [] };
    const activateLinkType = vi.fn(async (_linkType: O3LinkType) => {});
    const view = Object.assign(Object.create(BasesGraphView.prototype), {
      linkTypeFolder: "LinkTypes",
      linkTypePropertyKeys: DEFAULT_LINK_TYPE_PROPERTY_KEYS,
      noteTypeIdentifiers: DEFAULT_NOTE_TYPE_IDENTIFIERS,
      globalLinkTypeRegistry: registry,
      app: {
        vault: {
          getAbstractFileByPath: (path: string) => files.get(path)?.file ?? null,
          createFolder: vi.fn(),
          create,
          read: async (file: TFile) => files.get(file.path)!.content,
          modify: async (file: TFile, content: string) => {
            files.set(file.path, { file, content });
          }
        }
      },
      loadLinkTypeRegistry: vi.fn(async () => {
        registry = {
          getAll: () => [...files.values()].map(({ file, content }) =>
            new O3LinkType(file, frontmatterOf(content), DEFAULT_LINK_TYPE_PROPERTY_KEYS))
        };
        view.globalLinkTypeRegistry = registry;
      }),
      activateLinkType,
      reloadFromFile: vi.fn(async () => {})
    });

    view.linkTypePropertyKeys = { ...DEFAULT_LINK_TYPE_PROPERTY_KEYS, ganttRole: "timelineRole" };
    await view.createAndActivateLinkType(lensPayload({ badgePosition: "under", ganttRole: "blockedAnd" }));

    const path = "LinkTypes/LinkType - Children.md";
    expect(create).toHaveBeenCalledOnce();
    const created = files.get(path)!;
    expect(created.content).toContain(
      `${DEFAULT_LINK_TYPE_PROPERTY_KEYS.linkDiscoveryDirection}: incoming`
    );
    expect(created.content).toContain("badge position: under");
    expect(created.content).not.toMatch(/useForScheduling|ganttSchedule/);
    expect(new O3LinkType(created.file, frontmatterOf(created.content), view.linkTypePropertyKeys).ganttRole).toBe("blockedAnd");
    expect(created.content).toContain("writeProperty: parents");
    expect(created.content.indexOf("- parents")).toBeLessThan(created.content.indexOf("- assemblies"));
    const reopened = new O3LinkType(
      created.file, frontmatterOf(created.content), view.linkTypePropertyKeys
    );
    expect(reopened).toMatchObject({
      semantic: "lens",
      linkDiscoveryDirection: "incoming",
      properties: ["parents", "assemblies"],
      writeProperty: "parents"
    });
    expect(activateLinkType).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      definitionId: path, linkDiscoveryDirection: "incoming"
    }));
  });

  it.each(["incoming", "both"] as const)(
    "edits a saved %s Lens in place, preserves pointer direction, read order, and body",
    async (direction) => {
      const path = "LinkTypes/LinkType - Children.md";
      const file = markdownFile(path);
      const initial = {
        o3LinkType: true,
        key: "Children",
        property: ["parents", "assemblies"],
        writeProperty: "parents",
        linkType: "lens",
        [DEFAULT_LINK_TYPE_PROPERTY_KEYS.linkDiscoveryDirection]: direction,
        direction: "incoming",
        [DEFAULT_LINK_TYPE_PROPERTY_KEYS.pointerDirection]: "incoming",
        custom: { untouched: true }
      };
      const legacy = { timing: false, timelinePair: "[[Old]]", ganttSchedule: 42, useForScheduling: "old" };
      Object.assign(initial, legacy, { "badge position": "future", ganttRole: "future" });
      let markdown = `---\n${JSON.stringify(initial)}\n---\nKeep this body.\n`;
      const files = new Map([[path, { file, content: markdown }]]);
      const modify = vi.fn(async (_file: TFile, content: string) => { markdown = content; });
      const registry = { getAll: () => [new O3LinkType(file, initial, DEFAULT_LINK_TYPE_PROPERTY_KEYS)] };
      const view = Object.assign(Object.create(BasesGraphView.prototype), {
        linkTypePropertyKeys: DEFAULT_LINK_TYPE_PROPERTY_KEYS,
        noteTypeIdentifiers: DEFAULT_NOTE_TYPE_IDENTIFIERS,
        globalLinkTypeRegistry: registry,
        app: {
          vault: {
            getAbstractFileByPath: (candidate: string) => files.get(candidate)?.file ?? null,
            read: async () => markdown,
            modify
          }
        },
        loadLinkTypeRegistry: vi.fn(async () => {}),
        reloadFromFile: vi.fn(async () => {})
      });
      const saved = new O3LinkType(file, initial, DEFAULT_LINK_TYPE_PROPERTY_KEYS);

      await view.updateExistingLinkType(saved, lensPayload({
        label: "Children", deriveParentDates: true, linkDiscoveryDirection: direction,
        lensView: "gantt", lensLinkTypes: direction === "incoming" ? [] : ["[[Tasks]]"]
      }));

      expect(modify).toHaveBeenCalledOnce();
      expect(markdown).toContain("Keep this body.");
      const updated = frontmatterOf(markdown);
      expect(updated).toMatchObject({
        key: "Children",
        property: ["parents", "assemblies"],
        writeProperty: "parents",
        linkType: "lens",
        [DEFAULT_LINK_TYPE_PROPERTY_KEYS.linkDiscoveryDirection]: direction,
        direction: "incoming",
        [DEFAULT_LINK_TYPE_PROPERTY_KEYS.pointerDirection]: "incoming",
        custom: { untouched: true }
      });
      expect(updated.deriveParentDates).toBe(true);
      expect(new O3LinkType(file, updated)).toMatchObject({
        lensView: "gantt", lensLinkTypes: direction === "incoming" ? [] : ["[[Tasks]]"]
      });
      expect(updated["badge position"]).toBe("future");
      view.linkTypePropertyKeys = { ...DEFAULT_LINK_TYPE_PROPERTY_KEYS, badgePosition: "side" };
      expect(updated.ganttRole).toBe("future");
      expect(new O3LinkType(file, updated).ganttRole).toBeUndefined();
      expect(updated).toMatchObject(legacy);
      Object.assign(view.linkTypePropertyKeys, { ganttSchedule: "timelinePair", useForScheduling: "timing" });
      view.linkTypePropertyKeys.ganttRole = "timelineRole";
      for (const ganttRole of ["blockedAnd", ""] as const) {
        await view.updateExistingLinkType(saved, lensPayload({ label: "Children", positionOnly: true, ganttRole }));
        const fm = frontmatterOf(markdown);
        expect(fm).toMatchObject(legacy);
        expect(fm).not.toHaveProperty("ganttRole");
        expect(new O3LinkType(file, fm, view.linkTypePropertyKeys).ganttRole).toBe(ganttRole || undefined);
        expect(fm).toMatchObject({ property: initial.property, linkType: "lens", PointerDirection: "incoming" });
      }
      for (const badgePosition of ["left", ""] as const) {
        await view.updateExistingLinkType(saved, lensPayload({ label: "Children", positionOnly: true, badgePosition }));
        const fm = frontmatterOf(markdown);
        expect(fm).not.toHaveProperty("badge position");
        expect(new O3LinkType(file, fm, view.linkTypePropertyKeys).badgePosition).toBe(badgePosition || undefined);
        expect(fm.property).toEqual(initial.property);
        expect(markdown).toContain("Keep this body.");
      }
      const reopened = new O3LinkType(file, updated, DEFAULT_LINK_TYPE_PROPERTY_KEYS);
      expect(reopened).toMatchObject({
        semantic: "lens",
        linkDiscoveryDirection: direction,
        properties: ["parents", "assemblies"],
        writeProperty: "parents",
        pointerDirection: "incoming"
      });
    }
  );
});
