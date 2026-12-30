import { type App, type TFile } from "obsidian";
import { frontmatterMatchesIdentifier } from "./NoteTypeIdentifier";
import { ScheduleEditor, rules } from "./ScheduleEditor";
import { scheduleDraft, scheduleChanged, type ScheduleDraft } from "./ScheduleSelection";
import { scheduleResolver, type Schedule } from "./gantt/Schedules";
import type { LensSettings } from "./gantt/LensRows";

type Data = Record<string, unknown>;
export class SchedulePanel {
  draft!: ScheduleDraft;
  editor?: ScheduleEditor;
  private cache = new Map<TFile, Data>();
  private summaries = new Map<string, { pair?: Schedule; warnings: Set<string> }>();
  private files = new Map<string, TFile>();
  private defaults!: ScheduleDraft;
  private status: HTMLElement;
  private scroll: HTMLElement;
  private actions: HTMLElement;
  private drag?: string;
  search: HTMLInputElement;

  constructor(private app: App, private owner: TFile, private settings: () => LensSettings,
    private ready: () => boolean, private update: () => void, panel: HTMLElement) {
    this.search = panel.createEl("input", { type: "search", placeholder: "Search Schedules",
      attr: { "aria-label": "Search Schedules" } });
    this.search.oninput = () => this.render();
    this.status = panel.createDiv({ attr: { role: "status" } });
    this.scroll = panel.createDiv({ cls: "ng-scroll", attr: { tabindex: 0, role: "region", "aria-label": "Project Schedules" } });
    this.actions = panel.createDiv({ cls: "ng-actions" });
    const create = this.actions.createEl("button", { text: "Create Schedule" });
    create.onclick = () => this.edit(create);
    this.actions.createEl("button", { text: "Restore defaults" }).onclick = () => {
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
    this.cache.set(file, data);
    this.files.set(file.path, file);
    const resolver = scheduleResolver(this.app, this.settings(), f => this.cache.get(f) ?? {});
    this.summaries.set(file.path, { pair: resolver.resolve(file.path), warnings: resolver.warnings });
  }

  load(data: Data) {
    const config = this.settings();
    for (const file of this.app.vault.getFiles()) {
      if (file.extension !== "md" || file === this.owner || this.cache.has(file)) continue;
      const fm = this.app.metadataCache.getFileCache(file)?.frontmatter;
      if (fm && frontmatterMatchesIdentifier(fm, config.noteTypeIdentifiers.schedule, this.app, file.path)) {
        this.summarize(file, fm);
      }
    }
    this.draft = scheduleDraft(this.app, this.owner, data, config, this.cache);
    this.defaults = scheduleDraft(this.app, this.owner, data, config, this.cache, true);
    this.render();
  }

  private explicit(focus?: string) {
    Object.assign(this.draft, { inherited: false, builtin: false, warnings: [] });
    this.refresh(focus);
  }

  private refresh(focus?: string) {
    this.render(undefined, focus);
    this.update();
  }

  private edit(button: HTMLButtonElement, file?: TFile) {
    if (!this.ready() || this.editor) return;
    const id = this.settings().noteTypeIdentifiers.schedule;
    const snapshot = JSON.stringify(id);
    const top = this.scroll.scrollTop, left = this.scroll.scrollLeft;
    let saved = false;
    this.editor = new ScheduleEditor(this.app, file, id,
      () => this.ready() && snapshot === JSON.stringify(this.settings().noteTypeIdentifiers.schedule),
      (result, data) => {
        this.summarize(result, data);
        saved = true;
      }, () => {
        this.editor = undefined;
        if (!this.ready()) return;
        if (saved) this.render(file?.path);
        if (!saved || !file) button.focus({ preventScroll: true });
        this.scroll.scrollTop = top;
        this.scroll.scrollLeft = left;
      });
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
      (scheduleChanged(d) ? " (pending)" : "") + " · " +
      (d.builtin ? "Built-in dateStart → dateEnd" : d.ids.length ? "Badges on " + d.ids[0] :
        d.missing.length ? "Unresolved selection" : "No mappings") +
      ". First resolved Schedule hosts badges. Group sorting affects display only.";
    if (d.ambiguous) this.scroll.createDiv({ cls: "ng-warning", text: "Ambiguous Schedule keys. Repair before saving." });
    for (const warning of d.warnings) this.scroll.createDiv({ cls: "ng-warning", text: warning });
    d.missing.forEach((value, i) => {
      const row = this.scroll.createDiv({ cls: "ng-warning", text: "Unresolved " + value });
      row.createEl("button", { text: "Remove" }).onclick = () => {
        if (!this.ready()) return;
        d.missing.splice(i, 1);
        this.explicit();
      };
    });
    const table = this.scroll.createEl("table", { cls: "ng-schedules" });
    const head = table.createEl("thead").createEl("tr");
    for (const text of ["Use", "Schedule", "Start", "End", "Calculation rule", "Preserve duration", "Order", "Definition"])
      head.createEl("th", { text, attr: { scope: "col" } });
    let target: HTMLElement | undefined;
    for (const used of [true, false]) {
      const body = table.createEl("tbody");
      const heading = body.createEl("tr").createEl("th", { attr: { colspan: 8, scope: "rowgroup" } });
      const ids = used ? d.ids : [...this.files.keys()].filter(id => !active.has(id)).sort();
      let count = 0;
      for (const [index, id] of ids.entries()) {
        const file = this.files.get(id);
        if (!file) continue;
        const { pair, warnings } = this.summaries.get(id)!;
        const cells = [pair?.start, pair?.end, rules[pair?.calculationRule ?? "resolveConflictsOnly"], pair?.preserveDuration ? "Yes" : "No"];
        if (![id, ...cells].join(" ").toLowerCase().includes(query)) continue;
        count++;
        const row = body.createEl("tr");
        const use = row.createEl("td").createEl("input", { type: "checkbox", attr: { "aria-label": "Use Schedule " + id } });
        if (id === useFocus) target = use;
        use.checked = used;
        use.disabled = !pair && !used;
        use.onchange = () => {
          if (!this.ready()) return;
          d.ids = used ? d.ids.filter(path => path !== id) : [...d.ids, id];
          this.explicit(id);
        };
        const label = row.createEl("td", { text: file.basename });
        label.createEl("small", { text: id });
        for (const warning of warnings) label.createEl("small", { cls: "ng-warning", text: warning });
        for (const text of cells) row.createEl("td", { text: pair ? text : "—" });
        const order = row.createEl("td");
        if (used && !query) {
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
        } else if (used) order.textContent = "Clear search to move";
        const details = row.createEl("td").createEl("button", { text: "Details…", attr: { "aria-label": "Schedule details " + id } });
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
