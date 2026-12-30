import { type App, type TFile } from "obsidian";
import { frontmatterMatchesIdentifier } from "./NoteTypeIdentifier";
import { GroupEditor } from "./GroupEditor";
import { linkedDefinition, definition, groupDraft, groupChanged, type GroupDraft } from "./GroupSelection";
import type { O3GraphGroup } from "./O3GraphGroup";
import type { LensSettings } from "./gantt/LensRows";

type Data = Record<string, unknown>;
export class GroupPanel {
  draft!: GroupDraft;
  editor?: GroupEditor;
  private cache = new Map<TFile, Data>();
  private summaries = new Map<string, { pair?: O3GraphGroup; linked?: NonNullable<ReturnType<typeof linkedDefinition>>; warnings: Set<string> }>();
  private files = new Map<string, TFile>();
  private defaults!: GroupDraft;
  private status: HTMLElement;
  private scroll: HTMLElement;
  private actions: HTMLElement;
  private drag?: string;
  search: HTMLInputElement;

  constructor(private app: App, private owner: TFile, private settings: () => LensSettings,
    private ready: () => boolean, private update: () => void, panel: HTMLElement, private style = false) {
    this.search = panel.createEl("input", { type: "search", placeholder: style ? "Search Style Rules" : "Search Groups",
      attr: { "aria-label": style ? "Search Style Rules" : "Search Groups" } });
    this.search.oninput = () => this.render();
    this.status = panel.createDiv({ attr: { role: "status" } });
    this.scroll = panel.createDiv({ cls: "ng-scroll", attr: { tabindex: 0, role: "region", "aria-label": style ? "Project Style Rules" : "Project Groups" } });
    this.actions = panel.createDiv({ cls: "ng-actions" });
    const create = this.actions.createEl("button", { text: style ? "Create Style Rule" : "Create Group" });
    create.onclick = () => this.edit(create);
    if (style) this.actions.createEl("button", { text: "Restore defaults" }).onclick = () => {
      if (!this.ready()) return;
      this.draft = { ...this.defaults, ids: [...this.defaults.ids], missing: [...this.defaults.missing], base: this.draft.base };
      this.refresh();
    };
    this.actions.createEl("button", { text: "Select none" }).onclick = () => {
      if (!this.ready()) return;
      this.draft.ids = [];
      this.draft.missing = [];
      this.explicit();
    };
  }

  private summarize(file: TFile, data: Data) {
    this.files.set(file.path, file);
    const warnings = new Set<string>();
    let pair: O3GraphGroup | undefined;
    try {
      if (this.style) pair = definition(this.app, file, data, this.settings());
      const linked = !this.style && linkedDefinition(this.app, file, data, this.settings());
      if (linked) {
        this.cache.set(file, data);
        this.summaries.set(file.path, { linked, warnings });
        return;
      }
      if (!pair) warnings.add(this.style ? "Check the condition and marker." : "Check assignment properties and marker.");
    } catch (error) { pair = undefined; warnings.add(String(error)); }
    if (pair) this.cache.set(file, data);
    else this.cache.delete(file);
    this.summaries.set(file.path, { pair, warnings });
  }

  load(data: Data) {
    const config = this.settings();
    for (const file of this.app.vault.getFiles()) {
      if (file.extension !== "md" || file === this.owner || this.cache.has(file)) continue;
      const fm = this.app.metadataCache.getFileCache(file)?.frontmatter;
      if (fm && frontmatterMatchesIdentifier(fm, config.noteTypeIdentifiers[this.style ? "styleRule" : "group"], this.app, file.path)) {
        this.summarize(file, fm);
      }
    }
    this.draft = groupDraft(this.app, this.owner, data, config, this.cache, false, this.style);
    if (this.style) this.defaults = groupDraft(this.app, this.owner, data, config, this.cache, true, this.style);
    this.render();
  }

  linkedIds() {
    return this.draft?.ids.filter(id => this.summaries.get(id)?.linked) ?? [];
  }

  private explicit(focus?: string) {
    Object.assign(this.draft, { inherited: false, chosen: true });
    this.refresh(focus);
  }

  private refresh(focus?: string) {
    this.render(undefined, focus);
    this.update();
  }

  private edit(button: HTMLButtonElement, file?: TFile) {
    if (!this.ready() || this.editor) return;
    const id = this.settings();
    const mapping = () => JSON.stringify([this.settings().noteTypeIdentifiers, this.settings().groupPropertyKeys, this.settings().groupTypeAssignmentKey, this.settings().linkTypePropertyKeys, this.settings().graphPropertyKeys]);
    const snapshot = mapping();
    const top = this.scroll.scrollTop, left = this.scroll.scrollLeft;
    let saved = false;
    this.editor = new GroupEditor(this.app, file, id,
      () => this.ready() && snapshot === mapping(),
      (result, data) => {
        this.summarize(result, data);
        if (!file) this.search.value = "";
        saved = true;
      }, () => {
        this.editor = undefined;
        if (!this.ready()) return;
        if (saved) { this.render(file?.path); this.update(); }
        if (!saved || !file) button.focus({ preventScroll: true });
        this.scroll.scrollTop = top;
        this.scroll.scrollLeft = left;
      }, this.style);
    this.editor.open();
  }

  private render(focus?: string, useFocus?: string) {
    const d = this.draft;
    if (!d) return;
    this.drag = undefined;
    const query = this.search.value.trim().toLowerCase();
    const active = new Set(d.ids);
    const top = this.scroll.scrollTop, left = this.scroll.scrollLeft;
    this.scroll.empty();
    this.status.textContent = (d.inherited ? "Using defaults" : "Explicit selection") +
      (groupChanged(d) ? " (pending)" : "") + " · " +
      d.ids.length + (this.style ? " selected. First matching color and icon win independently." :
        " selected. Choose linked levels in Gantt grouping.");
    if (d.ambiguous) this.scroll.createDiv({ cls: "ng-warning", text: "Ambiguous selection keys. Repair before saving." });
    d.missing.forEach((value, i) => {
      const row = this.scroll.createDiv({ cls: "ng-warning", text: "Check reference " + value });
      row.createEl("button", { text: "Remove" }).onclick = () => {
        if (!this.ready()) return;
        d.missing.splice(i, 1);
        this.explicit();
      };
    });
    const table = this.scroll.createEl("table", { cls: "ng-schedules" });
    const head = table.createEl("thead").createEl("tr");
    for (const text of (this.style ? ["Use", "Style Rule", "Condition", "Color", "Icon", "Priority", "Definition"] : ["Use", "Group", "Assignment properties", "Discovery", "Order", "Definition"]))
      head.createEl("th", { text, attr: { scope: "col" } });
    let target: HTMLElement | undefined;
    for (const used of [true, false]) {
      const body = table.createEl("tbody");
      const heading = body.createEl("tr").createEl("th", { attr: { colspan: this.style ? 7 : 6, scope: "rowgroup" } });
      const ids = used ? d.ids : [...this.files.keys()].filter(id => !active.has(id)).sort();
      let count = 0;
      for (const [index, id] of ids.entries()) {
        const file = this.files.get(id);
        if (!file) continue;
        const { pair, linked, warnings } = this.summaries.get(id)!;
        const cells = !this.style ? [linked?.fields.join(", ") ?? "", linked?.direction ?? ""] : pair ? [[pair.property, pair.operator, pair.operator === "exists" ? "" : String(pair.value)].join(" "),
          pair.colorExplicit ? pair.color : "Unset", pair.icon || "Unset"] : ["", "", ""];
        if (!used && ![id, ...cells].join(" ").toLowerCase().includes(query)) continue;
        count++;
        const row = body.createEl("tr");
        const use = row.createEl("td").createEl("input", { type: "checkbox", attr: { "aria-label": (this.style ? "Use Style Rule " : "Use Group ") + id } });
        if (id === useFocus) target = use;
        use.checked = used;
        use.disabled = !this.cache.has(file) && !used;
        use.onchange = () => {
          if (!this.ready()) return;
          d.ids = used ? d.ids.filter(path => path !== id) : [...d.ids, id];
          this.explicit(id);
        };
        const label = row.createEl("td", { text: file.basename });
        label.createEl("small", { text: id });
        for (const warning of warnings) label.createEl("small", { cls: "ng-warning", text: warning });
        for (const text of cells) row.createEl("td", { text: pair || linked ? text : "—" });
        const order = row.createEl("td");
        if (used) {
          order.createSpan({ text: String(index + 1) });
          const move = (from: number, to: number) => {
            if (!this.ready() || from < 0 || from === to || to < 0 || to >= d.ids.length) return;
            const [moved] = d.ids.splice(from, 1);
            d.ids.splice(to, 0, moved);
            this.explicit(moved);
          };
          row.draggable = true;
          row.ondragstart = event => { this.drag = id; event.dataTransfer?.setData("text/plain", id); };
          row.ondragend = () => { this.drag = undefined; };
          row.ondragover = event => { if (this.drag) event.preventDefault(); };
          row.ondrop = event => {
            if (!this.drag) return;
            event.preventDefault();
            move(d.ids.indexOf(this.drag), index);
          };
          for (const step of [-1, 1]) {
            const button = order.createEl("button", { text: step < 0 ? "↑" : "↓",
              attr: { "aria-label": (step < 0 ? "Move up " : "Move down ") + id } });
            button.disabled = !ids[index + step];
            button.onclick = () => move(index, index + step);
          }
        }
        const details = row.createEl("td").createEl("button", { text: "Details…", attr: { "aria-label": (this.style ? "Style Rule details " : "Group details ") + id } });
        details.disabled = !pair && !linked;
        details.onclick = () => this.edit(details, file);
        if (id === focus) target = details;
      }
      heading.textContent = (used ? "In use" : "Available") + " (" + count + " / " + ids.length + ")";
    }
    this.scroll.scrollTop = top;
    this.scroll.scrollLeft = left;
    target?.focus({ preventScroll: !useFocus });
  }
}
