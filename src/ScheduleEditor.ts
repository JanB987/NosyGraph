import { type App, Modal, TFile, TFolder } from "obsidian";
import { frontmatterMatchesIdentifier, identifierYaml, validIdentifier, type NoteTypeIdentifier } from "./NoteTypeIdentifier";
import { queueGraphDocumentMutation } from "./GraphDocumentMutationQueue";
import { header, patchFields } from "./ProjectSelectionSave";

export const rules = { resolveConflictsOnly: "Resolve conflicts only", preserveBuffer: "Preserve existing buffer",
  exactAlignment: "Exact alignment" };
const names = ["startProperty", "endProperty", "calculationRule", "preserveDuration"];
type Data = Record<string, unknown>;

function destination(app: App, folder: string, name: string) {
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

export class ScheduleEditor extends Modal {
  private closed = false;
  private writing = false;
  private path?: string;
  constructor(app: App, private file: TFile | undefined, private identifier: NoteTypeIdentifier,
    private current: () => boolean, private saved: (file: TFile, data: Data) => void, private done: () => void) {
    super(app);
    this.path = file?.path;
  }

  onClose() {
    this.closed = true;
    this.done();
  }

  private check() {
    if (this.closed || !this.current() || (this.file && (this.file.path !== this.path ||
      this.app.vault.getAbstractFileByPath(this.file.path) !== this.file))) throw new Error("Reopen Schedules. Project or definition changed.");
  }

  onOpen() {
    this.setTitle(this.path ?? "Create Schedule");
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
    const id = this.identifier;
    if (!validIdentifier(id, this.app, names) || (file && !frontmatterMatchesIdentifier(data, id, this.app, file.path)))
      throw new Error("Check the Schedule identifier and reserved fields.");
    const read = (key: string) => {
      const matches = Object.keys(data).filter(k => k.trim().toLowerCase() === key.toLowerCase());
      if (matches.length > 1) throw new Error("Ambiguous " + key + ". Repair in the note.");
      return data[matches[0]];
    };
    const root = this.contentEl;
    const label = (text: string) => root.createDiv().createEl("label", { text: text + " " });
    const input = (key: string, value: unknown = "") => {
      const el = label(key).createEl("input", { attr: { "aria-label": key } });
      el.value = typeof value === "string" ? value : "";
      return el;
    };
    const folder = file ? undefined : input("Folder (blank for vault root)");
    const name = file ? undefined : input("Filename");
    const start = input("Start property", read(names[0]));
    const end = input("End property", read(names[1]));
    const rule = label("Calculation rule").createEl("select", { attr: { "aria-label": "Calculation rule" } });
    for (const [value, text] of Object.entries(rules)) rule.createEl("option", { text, attr: { value } });
    const r = read(names[2]), d = read(names[3]);
    rule.value = typeof r === "string" && Object.prototype.hasOwnProperty.call(rules, r) ? r : "resolveConflictsOnly";
    const duration = label("Preserve duration").createEl("input", { type: "checkbox", attr: { "aria-label": "Preserve duration" } });
    duration.checked = d !== false;
    if ((r !== undefined && r !== rule.value) || (d !== undefined && typeof d !== "boolean"))
      root.createDiv({ text: "Invalid stored options. Saving will apply the displayed values." });
    root.createEl("p", { text: "Saving affects every project using this Schedule, even if you cancel project changes. New mappings can leave bars undated. Task dates are never migrated or recalculated here." });
    const error = root.createDiv({ attr: { role: "alert" } });
    root.createEl("button", { text: "Cancel" }).onclick = () => this.close();
    const save = root.createEl("button", { cls: "mod-cta", text: file ? "Save shared Schedule" : "Create shared Schedule" });
    save.onclick = () => {
      if (this.writing) return;
      this.writing = save.disabled = true;
      const write = async () => {
        this.check();
        const a = start.value.trim(), b = end.value.trim();
        if (!a || !b || a.toLowerCase() === b.toLowerCase() || /[\r\n]/.test(a + b)
          || !Object.prototype.hasOwnProperty.call(rules, rule.value) || typeof duration.checked !== "boolean")
          throw new Error("Enter distinct start and end properties and valid calculation options.");
        const path = file?.path ?? destination(this.app, folder!.value.trim(), name!.value);
        const updates: Data = { startProperty: a, endProperty: b, calculationRule: rule.value, preserveDuration: duration.checked };
        if (file) for (const key of names) {
          if (read(key) === updates[key] || (read(key) === undefined &&
            ((key === names[2] && rule.value === "resolveConflictsOnly") || (key === names[3] && duration.checked)))) delete updates[key];
        }
        const next = Object.keys(updates).length ? patchFields(original || "---\n" + identifierYaml(id, this.app) + "\n---\n",
          new Set(Object.keys(updates).map(k => k.toLowerCase())), updates) : original;
        const fm = header(next).fm;
        const check = () => {
          this.check();
          if (!frontmatterMatchesIdentifier(fm, id, this.app, path)) throw new Error("Invalid Schedule identifier.");
        };
        const result = await queueGraphDocumentMutation(this.app, path, async () => {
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
    (name ?? start).focus();
  }
}
