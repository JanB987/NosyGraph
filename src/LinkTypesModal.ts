import { GanttDraft, type GanttHost } from "./ProjectGantt";
import { GraphDraft, type Preview } from "./ProjectGraph";
import { GroupPanel } from "./GroupPanel";
import { groupChanged } from "./GroupSelection";
import { preview } from "./ConnectionAppearance";
import { type App, Modal, TFile } from "obsidian";
import { CreateLinkTypeModal } from "./CreateLinkTypeModal";
import { LinkTypeDefinitions, editorValues, linkProperties } from "./LinkTypeDefinitions";
import { LinkTypeRegistry } from "./LinkTypeRegistry";
import { DEFAULT_LINK_TYPE_PROPERTY_KEYS } from "./NoteTypePropertyKeys";
import type { O3LinkType } from "./O3LinkType";
import { changed, draftSelection, resolveProjectSelection, selectionConflict, type SelectionDraft } from "./ProjectSelection";
import { header, saveProjectSelection } from "./ProjectSelectionSave";
import type { LensSettings } from "./gantt/LensRows";

import { SchedulePanel } from "./SchedulePanel";
import { scheduleChanged } from "./ScheduleSelection";

let lastTab = 0;
let tabSequence = 0;

export function projectTabs(list: HTMLElement, sections: { label: string; panel: HTMLElement }[], initial = 0, selected?: (i: number) => void) {
  list.setAttribute("role", "tablist");
  list.setAttribute("aria-label", "Project options");
  const select = (index: number) => {
    selected?.(index);
    tabs.forEach((tab, i) => {
      tab.tabIndex = i === index ? 0 : -1;
      tab.setAttribute("aria-selected", String(i === index));
      sections[i].panel.hidden = i !== index;
    });
  };
  const tabs = sections.map(({ label, panel }, i) => {
    const id = "ng-options-" + ++tabSequence;
    panel.id = id;
    panel.setAttribute("role", "tabpanel");
    panel.setAttribute("aria-labelledby", id + "-tab");
    const tab = list.createEl("button", { text: label, attr: { role: "tab", "aria-controls": id } });
    tab.id = id + "-tab";
    let previous: HTMLElement | undefined;
    panel.addEventListener("focusin", event => {
      if (event.target instanceof HTMLElement) previous = event.target;
    });
    tab.onclick = () => {
      select(i);
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
    tab.onkeydown = event => {
      const n = sections.length;
      const next = new Map([["ArrowLeft", (i + n - 1) % n], ["ArrowRight", (i + 1) % n],
        ["Home", 0], ["End", n - 1]]).get(event.key);
      if (next === undefined) return;
      event.preventDefault();
      select(next);
      tabs[next].focus();
    };
    return tab;
  });
  select(initial);
}

export class LinkTypesModal extends Modal {
  private gantt?: GanttDraft;
  private ganttPanel!: HTMLElement;
  private graph?: GraphDraft;
  private graphPanel!: HTMLElement;
  private styles!: GroupPanel;
  private groups!: GroupPanel;
  private schedules!: SchedulePanel;
  private alert!: HTMLElement;
  private path: string;
  private closed = false;
  private busy = false;
  private draft?: SelectionDraft;
  private definitions: O3LinkType[] = [];
  private originals = new Map<TFile, string>();
  private editor?: CreateLinkTypeModal;
  private search!: HTMLInputElement;
  private scroll!: HTMLElement;
  private status!: HTMLElement;
  private warning!: HTMLElement;
  private save!: HTMLButtonElement;
  private restore!: HTMLButtonElement;
  private create!: HTMLButtonElement;
  private stale = "";
  private error = "";
  private rows = new Map<string, { use: HTMLInputElement; sample?: HTMLButtonElement; details: HTMLButtonElement; row: HTMLElement }>();

  constructor(app: App, readonly owner: TFile, private settings: () => LensSettings,
    private members: () => TFile[], private attached: () => boolean, private release: () => void,
    private preview?: (values?: Preview) => void, private openGraph = false, private ganttHost?: GanttHost) {
    super(app);
    this.path = owner.path;
  }

  current() {
    return !this.closed && this.attached() && this.owner.path === this.path
      && this.app.vault.getAbstractFileByPath(this.path) === this.owner;
  }

  onClose() {
    if (this.closed) return;
    this.modalEl.toggleClass("ng-graph-active", false);
    this.closed = true;
    this.preview?.();
    this.editor?.close();
    this.styles?.editor?.close();
    this.groups?.editor?.close();
    this.schedules?.editor?.close();
    this.release();
    this.contentEl.empty();
  }

  onOpen() {
    this.modalEl.addClass("ng-link-dialog");
    this.setTitle("Project options · " + this.owner.basename);
    const root = this.contentEl;
    root.createDiv({ text: this.path, cls: "ng-options-path" });
    const list = root.createDiv({ cls: "ng-options-tabs" });
    const el = root.createDiv({ cls: "ng-options-panel" });
    const panel = root.createDiv({ cls: "ng-options-panel" });
    const groupPanel = root.createDiv({ cls: "ng-options-panel" });
    const styles = root.createDiv({ cls: "ng-options-panel" });
    this.styles = new GroupPanel(this.app, this.owner, this.settings,
      () => this.current() && !this.busy && !!this.draft && !this.editor,
      () => { this.error = ""; this.update(); }, styles, true);
    this.groups = new GroupPanel(this.app, this.owner, this.settings,
      () => this.current() && !this.busy && !!this.draft && !this.editor,
      () => { this.error = ""; this.update(); }, groupPanel);
    this.graphPanel = root.createDiv({ cls: "ng-options-panel ng-graph-panel" });
    this.graphPanel.tabIndex = 0;
    this.ganttPanel = root.createDiv({ cls: "ng-options-panel ng-gantt-panel" });
    this.ganttPanel.tabIndex = 0;
    if (this.openGraph) lastTab = 4;
    projectTabs(list, [{ label: "LinkTypes", panel: el }, { label: "Groups", panel: groupPanel }, { label: "Style Rules", panel: styles }, { label: "Schedules", panel }, { label: "Graph", panel: this.graphPanel }, { label: "Gantt", panel: this.ganttPanel }], lastTab, i => {
      lastTab = i;
      this.modalEl.toggleClass("ng-graph-active", i === 4);
    });
    this.schedules = new SchedulePanel(this.app, this.owner, this.settings,
      () => this.current() && !this.busy && !!this.draft && !this.editor,
      () => { this.error = ""; this.update(); }, panel);
    this.search = el.createEl("input", { type: "search", placeholder: "Search names, types, roles, properties or paths",
      attr: { "aria-label": "Search LinkTypes" } });
    this.search.oninput = () => this.table();
    this.status = el.createDiv({ attr: { role: "status" } });
    this.warning = el.createDiv({ cls: "ng-warning", attr: { role: "alert" } });
    this.scroll = el.createDiv({ cls: "ng-scroll", attr: { tabindex: 0, role: "region", "aria-label": "Project LinkTypes" } });
    const bar = el.createDiv({ cls: "ng-actions" });
    this.create = bar.createEl("button", { text: "Create LinkType" });
    this.create.onclick = () => this.edit();
    this.restore = bar.createEl("button", { text: "Remove project selection" });
    this.restore.onclick = () => {
      if (!this.draft || this.busy || !this.current()) return;
      this.draft = draftSelection(this.draft.base, true);
      this.error = "";
      this.update();
    };
    this.alert = root.createDiv({ cls: "ng-warning", attr: { role: "alert" } });
    const footer = root.createDiv({ cls: "ng-actions ng-options-footer" });
    footer.createEl("button", { text: "Cancel" }).onclick = () => this.close();
    this.save = footer.createEl("button", { cls: "mod-cta", text: "Save project changes" });
    this.save.onclick = () => { void this.commit(); };
    [this.search, this.groups.search, this.styles.search, this.schedules.search, this.graphPanel, this.ganttPanel][lastTab].focus();
    void this.load();
  }

  private async load(keep = false, created?: string) {
    this.busy = true;
    this.update();
    try {
      const config = this.settings();
      const originals = new Map<TFile, string>();
      const registry = new LinkTypeRegistry(this.app, config.linkTypeFolder ?? "", config.noteTypeIdentifiers,
        config.linkTypePropertyKeys, async file => {
          const content = await this.app.vault.read(file);
          originals.set(file, content);
          return /^\uFEFF?---\r?\n/.test(content) ? header(content).fm : null;
        });
      await registry.load();
      const content = await this.app.vault.read(this.owner);
      const fm = header(content).fm;
      const selection = await resolveProjectSelection(this.app, this.owner, fm,
        config.graphPropertyKeys, registry);
      if (created) {
        const file = this.app.vault.getAbstractFileByPath(created);
        if (file instanceof TFile) await registry.loadReferencedFiles([file]);
      }
      if (!this.current()) return;
      if (!keep) {
        const advanced = this.graphPanel.querySelector?.("details")?.open;
        const scroll = this.graphPanel.scrollTop;
        const graph: GraphDraft = new GraphDraft(fm, config, this.graphPanel, values => {
          if (this.graph !== graph) return;
          if (!this.current()) { this.close(); return; }
          if (this.busy) return;
          this.preview?.(Object.keys(values).length ? values : undefined);
          this.error = "";
          this.update();
        }, !!this.preview);
        this.graph = graph;
        const details = this.graphPanel.querySelector?.("details");
        if (details && advanced) details.open = true;
        this.graphPanel.scrollTop = scroll;
        this.schedules.load(fm);
        this.gantt = new GanttDraft(this.app, this.owner, content, fm, config, this.ganttPanel,
          () => { this.error = ""; this.update(); }, this.ganttHost);
        this.styles.load(fm);
        this.groups.load(fm);
      }
      const previous = keep && this.draft;
      if (previous && previous.base.signature !== selection.signature) {
        this.stale = "Selection changed. Cancel and reopen LinkTypes.";
      } else {
        this.draft = previous ? { ...previous, base: selection } : draftSelection(selection);
      }
      this.originals = originals;
      this.definitions = registry.getAll();
      this.error = "";
      this.table();
    } catch (reason) {
      this.stale = "Could not reload. Cancel and reopen LinkTypes. " + String(reason);
    } finally {
      this.busy = false;
      if (this.current()) this.update();
    }
  }

  private update() {
    const draft = this.draft;
    const selected = this.definitions.filter(d => draft?.ids.has(d.definitionId));
    const problem = this.stale || (draft && (draft.base.issues.join(" · ")
      || (selected.length !== draft.ids.size && "Missing definition. Cancel and reopen.")
      || (selected.some(d => !d.isValid || !d.isSupportedLinkType) && "Uncheck invalid or unsupported definitions before saving.")
      || selectionConflict(selected)));
    this.warning.textContent = this.error || problem || "";
    this.status.textContent = this.busy ? "Working…" : draft
      ? (draft.inherited ? "No project LinkTypes" : "Explicit selection") + " · " + draft.ids.size
        + (changed(draft) ? " selected (pending)" : " selected") : "";
    this.restore.disabled = this.create.disabled = this.busy || !draft || !!this.stale;
    const lanes = this.schedules.draft;
    const pending = scheduleChanged(lanes);
    const groups = this.groups.draft;
    const rulesChanged = groupChanged(this.styles.draft);
    const styling = groupChanged(groups);
    const issue = draft && changed(draft) && problem ? "LinkTypes · " + problem
      : rulesChanged && (this.styles.draft.ambiguous || this.styles.draft.missing.length) ? "Style Rules - Check references and mappings."
      : styling && (groups.ambiguous || groups.missing.length) ? "Groups · Check references and mappings."
      : pending && (lanes.ambiguous || lanes.missing.length) ? "Schedules · Resolve or remove invalid references and check keys." : "";
    this.gantt?.refresh(lanes.ids, this.groups.linkedIds());
    this.ganttPanel.inert = this.graphPanel.inert = this.busy;
    this.alert.textContent = this.error || this.stale || issue || (this.graph?.invalid.size ? "Check invalid Graph values." : "");
    this.save.disabled = this.busy || !draft || !!this.stale || !!issue || !!this.graph?.invalid.size || !!this.gantt?.invalid || (!this.gantt?.dirty && !changed(draft) && !pending && !rulesChanged && !styling && !this.graph?.changes.size);
    for (const [id, { use, details, row, sample }] of this.rows) {
      if (sample) sample.disabled = this.create.disabled;
      use.checked = !!draft?.ids.has(id);
      use.disabled = details.disabled = this.create.disabled;
      row.toggleClass("ng-changed", use.checked !== !!draft?.base.selected.some(d => d.definitionId === id));
    }
  }

  private table() {
    const draft = this.draft;
    if (!draft || !this.current()) return;
    this.rows.clear();
    this.scroll.empty();
    const table = this.scroll.createEl("table");
    const head = table.createEl("thead").createEl("tr");
    for (const text of ["Use", "LinkType", "Type / role", "Properties", "Appearance", "Definition"])
      head.createEl("th", { text, attr: { scope: "col" } });
    const query = this.search.value.trim().toLowerCase();
    const saved = new Set(draft.base.selected.map(d => d.definitionId));
    for (const used of [true, false]) {
      const body = table.createEl("tbody");
      const heading = body.createEl("tr").createEl("th", { attr: { colspan: 6, scope: "rowgroup" } });
      const group = this.definitions.filter(d => saved.has(d.definitionId) === used);
      let count = 0;
      for (const d of group) {
        const id = d.definitionId;
        const name = d.key || d.file.basename;
        const type = (d.semantic === "lens" ? "Lens" : d.linkType) + (d.ganttRole ? " · Blocked And" : "");
        if (![name, type, d.ganttRole, id, ...d.properties].join(" ").toLowerCase().includes(query)) continue;
        count++;
        const row = body.createEl("tr");
        const use = row.createEl("td").createEl("input", { type: "checkbox", attr: { "aria-label": "Use " + name + " " + id } });
        use.onchange = () => {
          if (!this.current() || this.busy || this.rows.get(id)?.use !== use || !this.draft) return;
          this.draft.inherited = false;
          if (use.checked) this.draft.ids.add(id);
          else this.draft.ids.delete(id);
          this.error = "";
          this.update();
        };
        const label = row.createEl("td", { text: name });
        label.createEl("small", { text: id });
        row.createEl("td", { text: type });
        row.createEl("td", { text: d.properties.join(", "), attr: { tabindex: 0 } });
        const cell = row.createEl("td");
        const sample = d.semantic === "lens" ? undefined : cell.createEl("button", {
          attr: { "aria-label": "Appearance " + id + " · " + (d.pointerDirection === "none" ? "undirected" : d.pointerDirection) }
        });
        if (sample) {
          preview(sample, d, d.pointerDirection);
          sample.onclick = () => { if (this.rows.get(id)?.sample === sample) this.edit(d, true); };
          if (d.appearanceIssues?.length) cell.createEl("small", { text: d.appearanceIssues.join(" · ") });
        } else cell.textContent = "Lens";
        const details = row.createEl("td").createEl("button", { text: "Details…", attr: { "aria-label": "Details " + id } });
        details.onclick = () => { if (this.rows.get(id)?.details === details) this.edit(d); };
        this.rows.set(id, { row, use, details, sample });
      }
      heading.textContent = (used ? "In use" : "Available") + " (" + count + " / " + group.length + ")";
    }
    if (!this.rows.size) this.scroll.createDiv({ text: query ? "No matches. Try another search." : "No definitions found." });
    this.update();
  }

  private async commit() {
    if (!this.current() || this.busy || this.editor || this.styles.editor || this.groups.editor || this.schedules.editor || !this.draft || this.save.disabled) return;
    this.busy = true;
    this.update();
    try {
      await saveProjectSelection(this.app, this.draft, this.settings, () => this.current(), this.schedules.draft, this.groups.draft, this.graph, this.gantt, this.styles.draft);
      if (this.current()) {
        this.gantt?.apply();
        this.preview?.();
        await this.load();
      }
    } catch (reason) {
      this.error = (changed(this.draft) ? "LinkTypes" : "") + (groupChanged(this.styles.draft) ? " Style Rules" : "") + (groupChanged(this.groups.draft) ? " Groups" : "") + (scheduleChanged(this.schedules.draft) ? " Schedules" : "") + " · " + String(reason);
    } finally {
      this.busy = false;
      if (this.current()) this.update();
    }
  }

  private edit(d?: O3LinkType, appearance = false) {
    if (this.busy || this.editor || this.stale || !this.current()) return;
    const config = this.settings();
    const relevant = (s: LensSettings) => JSON.stringify([s.linkTypeFolder, s.linkTypePropertyKeys,
      s.noteTypeIdentifiers.linkType, s.noteTypeIdentifiers.graph]);
    const snapshot = relevant(config);
    const properties = linkProperties(this.app, this.members());
    for (const item of this.definitions) for (const key of item.properties) properties.add(key);
    if (!properties.size) {
      this.warning.textContent = "No link properties found on project members or definitions.";
      return;
    }
    const top = this.scroll.scrollTop, left = this.scroll.scrollLeft;
    let writing = false;
    let opening = false;
    const valid = (): boolean => this.current() && this.editor === modal && snapshot === relevant(this.settings());
    const ops = new LinkTypeDefinitions(this.app, config.linkTypeFolder ?? "", config.noteTypeIdentifiers,
      config.linkTypePropertyKeys ?? DEFAULT_LINK_TYPE_PROPERTY_KEYS, valid);
    const modal: CreateLinkTypeModal = new CreateLinkTypeModal(this.app, {
      focusAppearance: appearance,
      propertyOptions: [...properties].sort(),
      ...(d ? editorValues(d) : {}),
      title: d ? "Shared LinkType" : "Create LinkType",
      submitLabel: d ? "Save definition" : "Create LinkType",
      shared: {
        path: label => d?.definitionId ?? ops.path(label),
        done: () => {
          if (this.editor !== modal) return;
          this.editor = undefined;
          if (!this.current()) return;
          (d ? this.rows.get(d.definitionId)?.[appearance ? "sample" : "details"] : this.create)?.focus({ preventScroll: true });
          this.scroll.scrollTop = top;
          this.scroll.scrollLeft = left;
        }
      },
      onOpenFile: d ? () => {
        if (!valid() || writing || opening) return;
        opening = true;
        if (this.app.vault.getAbstractFileByPath(d.definitionId) !== d.file) {
          this.warning.textContent = "Definition moved. Reopen LinkTypes.";
          modal.close();
          return;
        }
        void this.app.workspace.getLeaf("tab").openFile(d.file, { active: true }).then(() => {
          if (valid()) modal.close();
        }, reason => {
          if (valid()) {
            this.error = String(reason);
            modal.close();
            this.update();
          }
        });
      } : undefined,
      onSubmit: async payload => {
        if (!valid() || this.busy || writing || opening) throw new Error("Project changed. Reopen LinkTypes.");
        writing = true;
        try {
          let created: string | undefined;
          if (d) {
            const original = this.originals.get(d.file);
            if (original === undefined || d.file.path !== d.definitionId) throw new Error("Reopen LinkTypes.");
            await ops.update(d, payload, original);
          } else created = await ops.create(payload);
          if (this.current()) await this.load(true, created);
        } finally { writing = false; }
      }
    });
    this.editor = modal;
    modal.open();
  }
}
