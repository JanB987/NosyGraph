import { type App, TFile } from "obsidian";
import { DEFAULT_GRAPH_PROPERTY_KEYS } from "./GraphPropertyKeys";
import { selectionKeys } from "./ProjectSelection";
import { scheduleResolver } from "./gantt/Schedules";
import type { LensSettings } from "./gantt/LensRows";

type Data = Record<string, unknown>;
export function scheduleInputs(data: Data, settings: LensSettings) {
  const keys = selectionKeys(settings.graphPropertyKeys, "ganttSchedules");
  return Object.entries(data).filter(([k]) => keys.has(k.trim().toLowerCase()));
}

export function scheduleDraft(app: App, owner: TFile, data: Data, settings: LensSettings,
  cache: Map<TFile, Data>, restore = false) {
  const inputs = scheduleInputs(data, settings);
  const inherited = restore || !inputs.length;
  const raw = inherited ? settings.defaultGanttSchedules : inputs[0][1];
  const resolver = scheduleResolver(app, settings, file => cache.get(file) ?? {});
  const entries: unknown[] = raw === undefined ? [] : Array.isArray(raw) ? raw : [raw];
  const ids = new Set<string>();
  const missing: string[] = [];
  for (const item of entries) {
    const pair = resolver.resolve(item, inherited ? undefined : owner);
    if (pair) ids.add(pair.id);
    else missing.push(JSON.stringify(item));
  }
  const keys = settings.graphPropertyKeys;
  const aliases = selectionKeys(keys, "ganttSchedules");
  const ambiguous = inputs.some(([name]) => name !== name.trim()) || inputs.length > 1 || (Object.keys(DEFAULT_GRAPH_PROPERTY_KEYS) as (keyof typeof keys)[])
    .some(k => k !== "ganttSchedules" && [...selectionKeys(keys, k)].some(name => aliases.has(name)));
  const base = { inputs: JSON.stringify(inputs), key: keys.ganttSchedules,
    identifier: JSON.stringify(settings.noteTypeIdentifiers.schedule),
    defaults: JSON.stringify(settings.defaultGanttSchedules), ids: [...ids], missing: [...missing], inherited: !inputs.length,
    references: entries
      .map(value => ({ value, file: resolver.reference(value, inherited ? undefined : owner) })) };
  return { base, ids: [...ids], inherited, missing, ambiguous, builtin: raw === undefined,
    warnings: [...resolver.warnings] };
}
export type ScheduleDraft = ReturnType<typeof scheduleDraft>;
export function scheduleChanged(d?: ScheduleDraft) {
  if (!d) return false;
  const base = d.base;
  return base.inherited !== d.inherited || (!d.inherited &&
    JSON.stringify([base.ids, base.missing]) !== JSON.stringify([d.ids, d.missing]));
}

export function validateSchedules(app: App, owner: TFile, data: Data, settings: LensSettings, draft: ScheduleDraft,
  cache: Map<TFile, Data>) {
  const base = draft.base;
  const keys = settings.graphPropertyKeys;
  const fresh = scheduleDraft(app, owner, data, settings, cache, draft.inherited);
  if (fresh.ambiguous || draft.missing.length || !keys.ganttSchedules.trim()
    || selectionKeys(keys, "ganttSchedules").has(settings.noteTypeIdentifiers.graph.property.trim().toLowerCase())
    || base.inputs !== JSON.stringify(scheduleInputs(data, settings)) || base.key !== keys.ganttSchedules
    || base.identifier !== JSON.stringify(settings.noteTypeIdentifiers.schedule)
    || ((base.inherited || draft.inherited) && base.defaults !== JSON.stringify(settings.defaultGanttSchedules))
    || (draft.inherited && (fresh.missing.length || JSON.stringify(fresh.ids) !== JSON.stringify(draft.ids))))
    throw new Error("Schedules changed or ambiguous. Check references, mappings and defaults.");
  const resolver = scheduleResolver(app, settings, file => cache.get(file) ?? {});
  for (const { value, file } of base.references) {
    if (file && resolver.reference(value, base.inherited ? undefined : owner) !== file)
      throw new Error("Schedules changed. Check the original references.");
  }
  for (const id of draft.ids) {
    const file = app.vault.getAbstractFileByPath(id);
    if (!(file instanceof TFile) || file === owner || /[#|[\]\r\n]/.test(id)
      || resolver.resolve(id)?.id !== id || (!draft.inherited && resolver.reference("[[" + id + "]]", owner) !== file))
      throw new Error("Schedules · Check " + id + " and reload.");
  }
}
