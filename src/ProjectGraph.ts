import { DEFAULT_GRAPH_PROPERTY_KEYS, readFrontmatterPropertyByKey, type GraphPropertyKeys } from "./GraphPropertyKeys";
import { O3GraphStateStore } from "./O3GraphStateStore";
import { selectionKeys } from "./ProjectSelection";
import type { LensSettings } from "./gantt/LensRows";

export const graphDefaults = {
  repulsionStrength: 4000, centerStrength: 0, nodeRadius: 6, nodeConnectionSizeMultiplier: 1,
  nearRestVelocityThreshold: 0.08, restVelocityThreshold: 0.015, textFadeThreshold: 97
};

const controls = [
  ["graphForceGravity", "centerStrength", "Gravity", 0, 0.05, 0.001],
  ["graphForceRepellent", "repulsionStrength", "Repellent force", 500, 20000, 100],
  ["graphNodeSize", "nodeRadius", "Node size", 3, 20, 1],
  ["graphNodeConnectionSizeMultiplier", "nodeConnectionSizeMultiplier", "Connection size growth", 0, 6, 0.25],
  ["graphVelocityNearRestThreshold", "nearRestVelocityThreshold", "Near-rest velocity", 0.005, 1, 0.005],
  ["graphVelocityRestThreshold", "restVelocityThreshold", "Rest velocity", 0.001, 0.2, 0.001],
  ["graphTextFadeThreshold", "textFadeThreshold", "Text fade threshold (%)", 0, 100, 1],
  ["graphBadgeFarViewThreshold", "badgeFarViewThreshold", "Badge far-view threshold", 0.1, 5, 0.05]
] as const;
type Field = typeof controls[number][0] | "graphLayout";
type Data = Record<string, unknown>;
export type Preview = Partial<typeof graphDefaults & { badgeFarViewThreshold: number }>;
const norm = (s: string) => s.trim().toLowerCase();
function legacy(field: Field) {
  return field === "graphLayout" ? ["layoutEngine", "layout"] :
    controls.filter(([key]) => key === field && key !== "graphBadgeFarViewThreshold").map(c => c[1]);
}
function signature(field: Field, fm: Data, config: LensSettings) {
  const aliases = selectionKeys(config.graphPropertyKeys, field);
  const old = legacy(field).map(norm);
  return JSON.stringify([config.graphPropertyKeys[field], config.noteTypeIdentifiers.graph,
    field === "graphBadgeFarViewThreshold" && config.defaultBadgeFarViewThreshold,
    Object.entries(fm).filter(([k]) => aliases.has(norm(k)) || old.includes(norm(k))).sort(([a],[b]) => a.localeCompare(b))]);
}

export class GraphDraft {
  changes = new Map<Field, number | string>();
  invalid = new Set<Field>();
  private original = new Map<Field, string>();
  constructor(fm: Data, config: LensSettings, panel: HTMLElement, notify: (values: Preview) => void, live: boolean) {
    const keys = config.graphPropertyKeys;
    const values = O3GraphStateStore.normalizeSimulationSettings(fm, graphDefaults, keys);
    const read = (field: Field) => {
      this.original.set(field, signature(field, fm, config));
      const mapped = readFrontmatterPropertyByKey(fm, keys, field);
      return field === "graphBadgeFarViewThreshold" ? mapped : mapped ?? fm[legacy(field)[0]];
    };
    const update = () => {
      const preview: Preview = {};
      for (const [field, prop] of controls) {
        const value = this.changes.get(field);
        if (typeof value === "number") preview[prop] = value;
      }
      notify(preview);
    };
    panel.empty();
    panel.createDiv({ text: live ? "Live preview in the opening Graph only." : "Changes apply to project Graphs after saving." });
    const row = panel.createDiv({ cls: "ng-graph-setting" });
    row.createSpan().textContent = "Layout";
    const layout = row.createEl("select", { attr: { "aria-label": "Layout" } });
    const raw = read("graphLayout") ?? fm.layout;
    const unsupported = raw != null && String(raw).trim().toLowerCase() !== "force";
    if (unsupported) layout.createEl("option", { text: "Unsupported · using Force", value: "" }).disabled = true;
    layout.createEl("option", { text: "Force", value: "force" });
    layout.createEl("option", { text: "Direction", value: "direction" }).disabled = true;
    layout.value = unsupported ? "" : "force";
    layout.onchange = () => {
      if (unsupported && layout.value === "force") this.changes.set("graphLayout", "force");
      update();
    };
    let host = panel;
    for (const [field, prop, label, min, max, step] of controls) {
      if (field === "graphVelocityNearRestThreshold") {
        host = panel.createEl("details");
        host.createEl("summary", { text: "Advanced" });
      }
      const stored = read(field);
      const initial = prop === "badgeFarViewThreshold"
        ? Number.isFinite(Number(stored)) ? Math.max(min, Math.min(max, Number(stored))) : config.defaultBadgeFarViewThreshold ?? 0.55
        : values[prop];
      const line = host.createDiv({ cls: "ng-graph-setting" });
      line.createSpan().textContent = label;
      const input = (type: string, name: string) => line.createEl("input", { type,
        attr: { min: String(min), max: String(max), step: String(step), "aria-label": name } });
      const range = input("range", label + " slider");
      const number = input("number", label + " value");
      number.value = range.value = String(initial);
      const valid = (v: number) => v >= min && v <= max && Math.abs((v-min)/step - Math.round((v-min)/step)) < 1e-7;
      const unusual = (stored !== undefined && (!valid(Number(stored)) || typeof stored !== "number"))
        || readFrontmatterPropertyByKey(fm, keys, field) === null;
      if (unusual) host.createEl("small", { text: label + " has a nonstandard stored value. Edit to replace it (" + min + "–" + max + ")." });
      const error = host.createDiv({ cls: "ng-warning", attr: { role: "alert" } });
      const change = (source: HTMLInputElement) => {
        const value = Number(source.value);
        const ok = !!source.value && valid(value);
        number.setAttribute("aria-invalid", String(!ok));
        error.textContent = ok ? "" : label + " must be " + min + "–" + max + " in steps of " + step + ".";
        if (!ok) this.invalid.add(field);
        else {
          this.invalid.delete(field);
          if (source === range) number.value = source.value;
          else range.value = source.value;
          if (initial === value && !unusual) this.changes.delete(field);
          else this.changes.set(field, value);
        }
        update();
      };
      range.oninput = () => change(range);
      number.oninput = () => change(number);
    }
  }

  patch(fm: Data, config: LensSettings) {
    const keys = config.graphPropertyKeys;
    const aliases = new Set<string>();
    const updates: Data = {};
    if (this.invalid.size) throw new Error("Check Graph values.");
    for (const [field, value] of this.changes) {
      const names = selectionKeys(keys, field);
      const name = keys[field];
      const other = (Object.keys(DEFAULT_GRAPH_PROPERTY_KEYS) as (keyof GraphPropertyKeys)[])
        .some(k => k !== field && [...selectionKeys(keys, k)].some(n => names.has(n)));
      if (!name.trim() || /[\r\n\0]/.test(name) || name !== name.trim() || other || names.has(norm(config.noteTypeIdentifiers.graph.property))
        || ["layout", "layoutEngine", ...controls.map(c => c[1]), "position", "constructor", "__proto__", "prototype"]
          .some(k => names.has(norm(k)))
        || Object.keys(fm).filter(k => names.has(norm(k))).length > 1)
        throw new Error("Unsafe Graph mapping for " + field);
      if (this.original.get(field) !== signature(field, fm, config)) throw new Error("Graph input changed. Reopen before saving " + name);
      names.forEach(n => aliases.add(n));
      updates[name] = value;
    }
    return { aliases, updates };
  }
}
