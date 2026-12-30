import type { App, TFile } from "obsidian";
import { isMap, isSeq, parseDocument } from "yaml";
import { graphDefaults } from "./ProjectGraph";
import { DEFAULT_GRAPH_PROPERTY_KEYS, type GraphPropertyKeys } from "./GraphPropertyKeys";
import { O3GraphStateStore } from "./O3GraphStateStore";
import { selectionKeys } from "./ProjectSelection";
import { levelControls, readGrouping, type Rule } from "./gantt/Grouping";
import type { LensSettings } from "./gantt/LensRows";
import { preferences } from "./gantt/Schedules";

type Data = Record<string, unknown>;
type Field = "ganttNodeSpacing" | "ganttBadgeSchedule";
export type GanttHost = { read(): Rule[] | undefined; apply(rules: Rule[]): void };
const unsafe = "Check the project o3graph block before saving grouping.";
const record = (value: unknown): value is Data => !!value && typeof value === "object" && !Array.isArray(value);

function state(content: string) {
  const markers = content.match(/(?:`{3,}|~{3,})[ \t]*o3graph/gi);
  if (!markers) return { data: { version: 2, ui: {}, notes: {}, nodes: {} } as Data, viewport: {} as Data, exists: false };
  const match = /^```o3graph[ \t]*\r?\n([\s\S]*?)^```[ \t]*\r?$/m.exec(content);
  if (markers.length !== 1 || !match || match[1].includes("```")) throw Error(unsafe);
  const data: unknown = JSON.parse(match[1]);
  if (!record(data) || data.version !== 2 || ["notes","nodes","ui","ganttViewport"].some(k => k in data && !record(data[k])))
    throw Error(unsafe);
  const viewport = (data.ganttViewport ?? {}) as Data;
  const rules = viewport.grouping;
  if (rules !== undefined && (!Array.isArray(rules) || readGrouping(rules).length !== rules.length)) throw Error(unsafe);
  return { data, viewport, exists: true, json: match[1], offset: match.index + match[0].indexOf("\n") + 1 };
}

export class GanttDraft {
  private saved?: ReturnType<typeof state>;
  private initial: string;
  private rules: Rule[];
  private values = new Map<Field, string>();
  private base: string;
  private badge: HTMLSelectElement;
  private warning: HTMLElement;
  private chosen?: TFile;
  private original: ReturnType<typeof preferences>;
  private options = "";
  invalid = false;
  private levels: (ids: string[]) => void;

  constructor(private app: App, private owner: TFile, content: string, private fm: Data, config: LensSettings,
    panel: HTMLElement, notify: () => void, private host?: GanttHost) {
    try { this.saved = state(content); } catch { /* Other settings remain editable. */ }
    this.rules = host?.read() ?? readGrouping(this.saved?.viewport.grouping);
    this.initial = JSON.stringify(this.rules);
    this.base = JSON.stringify([config.graphPropertyKeys, config.noteTypeIdentifiers.graph]);
    this.original = preferences(app, owner, config, fm);
    panel.empty();
    panel.createDiv({ text: host ? "Grouping applies to this timeline and future opens." : "Grouping applies to future opens." });
    const select = (name: string, options: Record<string, string>, parent = panel) => {
      const label = parent.createEl("label", { cls: "ng-gantt-setting" });
      label.createSpan({ text: name });
      const input = label.createEl("select", { attr: { "aria-label": name } });
      for (const [value, text] of Object.entries(options)) input.createEl("option", { value, text });
      return input;
    };
    const grouping = panel.createDiv();
    let signature: string | undefined;
    this.levels = ids => {
      if (signature === JSON.stringify(ids)) return;
      signature = JSON.stringify(ids);
      grouping.empty();
      const types = ids.map(id => ({ id, name: id.split("/").pop()!.replace(/\.md$/i,"") }));
      if (types.length || this.rules.some(rule => rule.by.startsWith("Group:") || rule.parents || rule.order === "manual")) {
        const levels = grouping.createDiv();
        const render = () => {
          levels.empty();
          levelControls(levels, this.rules, types, next => {
            this.rules = next;
            render();
            notify();
          });
        };
        if (this.saved) render();
        else grouping.createDiv({ cls: "ng-warning", text: unsafe });
      } else {
        const layout = select("Grouping", { "": "None", Task: "Task", Schedule: "Schedule",
          "Task,Schedule": "Task then Schedule", "Schedule,Task": "Schedule then Task" }, grouping);
        layout.value = this.rules.map(r => r.by).join(",");
        const orders = [0,1].map(i => {
          const order = select("Level " + (i + 1) + " order", { original: "Original", asc: "A → Z", desc: "Z → A" }, grouping);
          order.onchange = () => {
            this.rules = readGrouping(this.rules.map((r,j) => i === j ? { ...r, order: order.value } : r));
            notify();
          };
          return order;
        });
        const sync = () => orders.forEach((order,i) => {
          order.disabled = !this.rules[i] || !this.saved;
          order.value = this.rules[i]?.order ?? "original";
        });
        sync();
        layout.disabled = !this.saved;
        if (!this.saved) grouping.createDiv({ cls: "ng-warning", text: unsafe });
        layout.onchange = () => {
          this.rules = readGrouping(layout.value.split(",").map(by => this.rules.find(r => r.by === by) ?? { by, order: "original" }));
          sync();
          notify();
        };
      }
    };
    this.levels([]);
    panel.createDiv({ text: "These preferences apply to all project timelines after saving." });
    const spacing = select("Undated node spacing", { compact: "Compact", normal: "Normal", wide: "Wide" });
    const start = this.original.spacing === 32 ? "compact" : this.original.spacing === 72 ? "wide" : "normal";
    spacing.value = start;
    spacing.onchange = () => {
      if (spacing.value === start) this.values.delete("ganttNodeSpacing");
      else this.values.set("ganttNodeSpacing", spacing.value);
      notify();
    };
    this.badge = select("Badge Schedule", {});
    this.warning = panel.createDiv({ cls: "ng-warning", attr: { role: "status" } });
    this.badge.onchange = () => {
      const id = this.badge.value;
      if (id === "saved" || id === (this.original.preferred ?? (this.original.raw === undefined ? "" : "saved")))
        this.values.delete("ganttBadgeSchedule");
      else this.values.set("ganttBadgeSchedule", id);
      this.chosen = id ? app.vault.getFiles().find(f => f.path === id) : undefined;
      notify();
    };
  }

  refresh(ids: string[], typeIds: string[] = []) {
    this.levels(typeIds);
    const changed = this.values.get("ganttBadgeSchedule");
    const target = changed ?? this.original.preferred;
    const missing = target ? !ids.includes(target) : changed === undefined && this.original.raw !== undefined;
    this.invalid = missing && changed !== undefined;
    this.warning.textContent = this.invalid ? "Choose an active Schedule before saving." :
      missing ? "Saved Badge Schedule unavailable. Using First active." : "";
    const signature = JSON.stringify([ids, missing, target]);
    if (signature === this.options) return;
    this.options = signature;
    this.badge.empty();
    this.badge.createEl("option", { value: "", text: "First active" });
    for (const id of ids) this.badge.createEl("option", { value: id, text: id.split("/").pop()?.replace(/\.md$/i,"") + " · " + id });
    if (missing) this.badge.createEl("option", { value: "saved", text: "Unavailable · First active" }).disabled = true;
    this.badge.value = missing ? "saved" : target ?? "";
  }

  get groupingChanged() { return this.initial !== JSON.stringify(this.rules); }
  get dirty() { return this.groupingChanged || !!this.values.size; }
  get explicit() { return this.values.get("ganttBadgeSchedule"); }
  apply() { if (this.groupingChanged) this.host?.apply(this.rules); }

  patch(fm: Data, config: LensSettings, ids: string[]) {
    const keys = config.graphPropertyKeys;
    const aliases = new Set<string>();
    const updates: Data = {};
    if (this.base !== JSON.stringify([keys, config.noteTypeIdentifiers.graph])) throw Error("Gantt mappings changed.");
    for (const [field, value] of this.values) {
      const names = selectionKeys(keys, field);
      const name = keys[field];
      const inputs = (data: Data) => Object.entries(data).filter(([k]) => names.has(k.trim().toLowerCase()));
      if (!name.trim() || name !== name.trim() || /[\r\n\0]/.test(name) || inputs(fm).length > 1
        || names.has(config.noteTypeIdentifiers.graph.property.trim().toLowerCase())
        || ["layout", "layoutEngine", ...Object.keys(graphDefaults), "badgeFarViewThreshold", "position",
          "constructor", "__proto__", "prototype"].some(k => names.has(k.toLowerCase()))
        || (Object.keys(DEFAULT_GRAPH_PROPERTY_KEYS) as (keyof GraphPropertyKeys)[])
          .some(k => k !== field && [...selectionKeys(keys,k)].some(n => names.has(n)))
        || JSON.stringify(inputs(fm)) !== JSON.stringify(inputs(this.fm))) throw Error("Gantt field changed or ambiguous · " + name);
      names.forEach(n => aliases.add(n));
      if (field === "ganttNodeSpacing") {
        if (value !== "normal") updates[name] = value;
      } else if (value) {
        if (!ids.includes(value) || !this.chosen || this.app.vault.getAbstractFileByPath(value) !== this.chosen
          || this.app.metadataCache.getFirstLinkpathDest(value, this.owner.path) !== this.chosen)
          throw Error("Check Badge Schedule.");
        updates[name] = "[[" + value + "]]";
      }
    }
    return { aliases, updates };
  }

  group(content: string) {
    if (!this.groupingChanged) return content;
    const latest = state(content);
    if (!this.saved || (this.saved.exists && !latest.exists) ||
      JSON.stringify(this.saved.viewport.grouping) !== JSON.stringify(latest.viewport.grouping))
      throw Error("Gantt grouping changed. Reopen before saving.");
    if (!latest.exists || latest.json === undefined || latest.offset === undefined) {
      latest.data.ganttViewport = { grouping: this.rules };
      return O3GraphStateStore.replaceGraphStateBlock(content, JSON.stringify(latest.data, null, 2));
    }
    // JSON was validated above. Use source ranges to preserve every unrelated byte
    // and reject duplicate keys before changing any part of the project.
    const doc = parseDocument(latest.json);
    const root = doc.contents;
    if (doc.errors.length || !isMap(root)) throw Error(unsafe);
    const viewport = root.get("ganttViewport", true);
    const parent = isMap(viewport) ? viewport : root;
    const key = parent === root ? "ganttViewport" : "grouping";
    const node = parent.get(key, true);
    const value = JSON.stringify(parent === root ? { grouping: this.rules } : this.rules);
    if (!parent.range || (node !== undefined && !isSeq(node))) throw Error(unsafe);
    const insert = parent.range[1] - 1;
    const [start, end] = isSeq(node) && node.range ? node.range : [insert, insert];
    const replacement = node ? value : (parent.items.length ? ", " : "") + JSON.stringify(key) + ": " + value;
    const result = content.slice(0, latest.offset + start) + replacement + content.slice(latest.offset + end);
    if (JSON.stringify(state(result).viewport.grouping) !== JSON.stringify(this.rules)) throw Error(unsafe);
    return result;
  }
}
