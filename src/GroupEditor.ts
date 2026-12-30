import { type App, Modal, TFile, TFolder } from "obsidian";
import { frontmatterMatchesIdentifier, identifierYaml, validIdentifier } from "./NoteTypeIdentifier";
import { queueGraphDocumentMutation } from "./GraphDocumentMutationQueue";
import { header, patchFields } from "./ProjectSelectionSave";

import { checkFields, groupAliases, groupFields, linkedDefinition, definition } from "./GroupSelection";
import { normalizeGroupPropertyKeys } from "./NoteTypePropertyKeys";
import { O3GraphGroup } from "./O3GraphGroup";
import type { LensSettings } from "./gantt/LensRows";
type Data = Record<string, unknown>;

export function destination(app: App, folder: string, name: string) {
  const stem = name.trim().replace(/\.md$/i, "");
  const parts = [...(folder ? folder.split("/") : []), stem];
  if (parts.some(s => !s || s !== s.trim() || s.startsWith(".") || s.endsWith(".")
    || /[\\/:*?"<>|#[\]\r\n]/.test(s) || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(s))
    || (folder && !(app.vault.getAbstractFileByPath(folder) instanceof TFolder)))
    throw new Error("Choose an existing vault folder and a valid filename.");
  const path = parts.join("/") + ".md";
  if (app.vault.getAbstractFileByPath(path) || app.vault.getFiles().some(f => f.path.toLowerCase() === path.toLowerCase()))
    throw new Error("File already exists.");
  return path;
}

export class GroupEditor extends Modal {
  private closed = false;
  private writing = false;
  private path?: string;
  constructor(app: App, private file: TFile | undefined, private settings: LensSettings,
    private current: () => boolean, private saved: (file: TFile, data: Data) => void, private done: () => void, private style = false) {
    super(app);
    this.path = file?.path;
  }

  onClose() {
    this.closed = true;
    this.done();
  }

  private check() {
    if (this.closed || !this.current() || (this.file && (this.file.path !== this.path ||
      this.app.vault.getAbstractFileByPath(this.file.path) !== this.file))) throw new Error("Reopen Groups. Project or definition changed.");
  }

  onOpen() {
    this.setTitle(this.path ?? (this.style ? "Create Style Rule" : "Create Group"));
    const root = this.contentEl;
    const alert = root.createDiv({ attr: { role: "alert" } });
    const fail = (error: unknown) => { alert.textContent = String(error); };
    if (this.file) {
      const file = this.file;
      root.createEl("button", { text: "Open file" }).onclick = () => {
        if (!this.writing && this.current() && this.app.vault.getAbstractFileByPath(this.path!) === file)
          void this.app.workspace.getLeaf("tab").openFile(file, { active: true }).then(() => this.close(), fail);
      };
    }
    void this.form().catch(fail);
  }

  private async form() {
    const file = this.file;
    const original = file ? await this.app.vault.read(file) : "";
    this.check();
    const data: Data = file ? header(original).fm : {};
    const kind = this.style ? "Style Rule" : "Group";
    const id = this.settings.noteTypeIdentifiers[this.style ? "styleRule" : "group"];
    const assignment = this.settings.groupTypeAssignmentKey || "assignmentProperty";
    const direction = this.settings.linkTypePropertyKeys?.linkDiscoveryDirection || "linkDiscoveryDirection";
    const keys = this.style ? checkFields(this.settings, data) : normalizeGroupPropertyKeys(this.settings.groupPropertyKeys);
    const names = this.style ? groupFields.flatMap(k => [...groupAliases(keys, k)])
      : [assignment, direction, "assignmentProperty", "linkDiscoveryDirection"];
    if (!validIdentifier(id, this.app, names) || (file && !frontmatterMatchesIdentifier(data, id, this.app, file.path)))
      throw new Error("Check the identifier and reserved fields.");
    const spec = file && !this.style ? linkedDefinition(this.app, file, data, this.settings) : undefined;
    const g = file && this.style ? new O3GraphGroup(file, data, keys) : undefined;
    const root = this.contentEl;
    const label = (text: string) => root.createDiv().createEl("label", { text: text + " " });
    const input = (key: string, value: unknown = "") => {
      const el = label(key).createEl("input", { attr: { "aria-label": key } });
      el.value = typeof value === "string" ? value : "";
      return el;
    };
    const folder = file ? undefined : input("Folder (blank for vault root)", this.style ? this.settings.styleRuleFolder : this.settings.groupFolder);
    const name = file ? undefined : input("Filename");
    let collect: (aliases: Set<string>, updates: Data) => void;
    let focus: HTMLInputElement;
    if (!this.style) {
      const fields = focus = input("Assignment properties (comma-separated)", spec?.fields.join(", "));
      const discovery = label("Discovery").createEl("select", { attr: { "aria-label": "Discovery" } });
      for (const text of ["outgoing", "incoming", "both"]) discovery.createEl("option", { text, attr: { value: text } });
      discovery.value = spec?.direction ?? "outgoing";
      collect = (aliases, updates) => {
        const values = fields.value.split(",").map(k => k.trim());
        if (JSON.stringify(values) !== JSON.stringify(spec?.fields)) {
          aliases.add(assignment.toLowerCase()).add("assignmentproperty");
          updates[assignment] = values.length === 1 ? values[0] : values;
        }
        if (discovery.value !== spec?.direction) {
          aliases.add(direction.toLowerCase()).add("linkdiscoverydirection");
          updates[direction] = discovery.value;
        }
      };
    } else {
      const property = focus = input("Property", g?.property);
      const operator = label("Operator").createEl("select", { attr: { "aria-label": "Operator" } });
      for (const text of ["equals", "contains", "exists"]) operator.createEl("option", { text, attr: { value: text } });
      operator.value = g?.operator ?? "equals";
      const value = input("Value", String(g?.value ?? ""));
      const visibility = () => { if (value.parentElement) value.parentElement.hidden = operator.value === "exists"; };
      operator.onchange = visibility;
      visibility();
      const color = input("Color", g?.colorExplicit ? g.color : "");
      const icon = input("Icon", g?.icon);
      const controls = { property, operator, value, color, icon };
      const initial = groupFields.map(k => controls[k].value);
      collect = (aliases, updates) => {
        if (!property.value.trim() || (operator.value !== "exists" && !value.value.trim()))
          throw new Error("Enter a complete condition.");
        groupFields.forEach((field, index) => {
          const text = controls[field].value.trim();
          if ((field === "value" && operator.value === "exists") || (file && text === initial[index])) return;
          groupAliases(keys, field).forEach(k => aliases.add(k));
          if (text) updates[keys[field]] = text;
        });
      };
    }
    root.createEl("p", { text: "Saving affects every project using this " + kind + ", even if you cancel project changes." });
    const error = root.createDiv({ attr: { role: "alert" } });
    root.createEl("button", { text: "Cancel" }).onclick = () => this.close();
    const save = root.createEl("button", { cls: "mod-cta", text: (file ? "Save shared " : "Create shared ") + kind });
    save.onclick = () => {
      if (this.writing) return;
      this.writing = save.disabled = true;
      const write = async () => {
        this.check();
        const path = file?.path ?? destination(this.app, folder!.value.trim(), name!.value);
        const aliases = new Set<string>();
        const updates: Data = {};
        collect(aliases, updates);
        const next = aliases.size ? patchFields(original || "---\n" + identifierYaml(id, this.app) + "\n---\n",
          aliases, updates) : original;
        const fm = header(next).fm;
        const result = await queueGraphDocumentMutation(this.app, path, async () => {
          this.check();
          const check = () => {
            this.check();
            const candidate = file ?? ({ path } as TFile);
            if (!(this.style ? definition(this.app, candidate, fm, this.settings)
              : linkedDefinition(this.app, candidate, fm, this.settings))) throw new Error("Invalid " + kind + " definition.");
          };
          check();
          if (!file) {
            if (destination(this.app, folder!.value.trim(), name!.value) !== path) throw new Error("Destination changed.");
            return this.app.vault.create(path, next);
          }
          if (next !== original) await this.app.vault.process(file, latest => {
            check();
            if (latest !== original) throw new Error("Definition changed. Reopen Details.");
            return next;
          });
          return file;
        });
        if (!this.closed) { this.saved(result, fm); this.close(); }
      };
      void write().catch(reason => {
        this.writing = save.disabled = false;
        error.textContent = String(reason);
      });
    };
    (name ?? focus).focus();
  }
}
