import type { App, TFile } from "obsidian";
import { isMap, isScalar, parseDocument } from "yaml";
import { queueGraphDocumentMutation } from "../GraphDocumentMutationQueue";
import { DEFAULT_GRAPH_PROPERTY_KEYS } from "../GraphPropertyKeys";
import { frontmatterMatchesIdentifier } from "../NoteTypeIdentifier";
import { header } from "../ProjectSelectionSave";
import { check, dateBinding, proposal, readData, sides, type Change } from "./DateChanges";
import type { LensSettings } from "./LensRows";
import { schedules } from "./Schedules";

type Data = Record<string, unknown>;
function values<T extends object>(record: T) {
  return (Object.keys(record) as (keyof T)[]).map(key => record[key]);
}
const fold = (s: string) => s.trim().toLowerCase();
const stale = "Project or Schedule changed. Refresh and reselect the boundary.";

export function projectDates(app: App, file: TFile, settings: LensSettings, read?: (file: TFile) => Data) {
  const data = read?.(file) ?? app.metadataCache.getFileCache(file)?.frontmatter ?? {};
  const identifier = settings.noteTypeIdentifiers.graph;
  if (!frontmatterMatchesIdentifier(data, identifier, app, file.path)) return [];
  const { lanes } = schedules(app, file, settings, read);
  const rootKeys = [settings.graphPropertyKeys.rootNodeProperties, "rootNodeProperties"].filter(Boolean).map(fold);
  const roots = Object.entries(data).filter(([key]) => rootKeys.includes(fold(key)))
    .flatMap(([, value]) => Array.isArray(value) ? value.filter((v): v is string => typeof v === "string")
      : typeof value === "string" ? [value] : []);
  const reserved = new Set(["position", "__proto__", "prototype", "constructor", "tags", "aliases", "cssclasses",
    ...Object.keys(DEFAULT_GRAPH_PROPERTY_KEYS), ...values(DEFAULT_GRAPH_PROPERTY_KEYS),
    ...roots, ...values(settings.graphPropertyKeys), ...(settings.defaultRootNodeProperties ?? []),
    ...values(settings.noteTypeIdentifiers).map(id => id.property)].map(fold));
  const marker = Object.keys(data).find(key => fold(key) === fold(identifier.property))!;
  return lanes.filter(pair => pair.start && pair.end).map(pair => {
    const binding = dateBinding(data, pair, lanes);
    for (const side of sides) {
      const key = binding[side].key;
      if (reserved.has(fold(key)) || Object.keys(data).some(k => k !== key && fold(k) === fold(key)))
        binding.issue = "Reserved or ambiguous project property " + key;
    }
    const project = JSON.stringify([identifier, marker, data[marker], settings.noteTypeIdentifiers.schedule,
      lanes.map(l => [l.id, l.start, l.end]), sides.map(s => Object.prototype.hasOwnProperty.call(data, binding[s].key))]);
    return { binding, file, project };
  });
}

// Replace only the scalar token, retaining inline comments, ordering and embedded state.
function patch(text: string, key: string, value: string | null) {
  const { yaml, start, fm } = header(text);
  const doc = parseDocument(yaml);
  const unsafe = "Cannot safely edit project property " + key;
  if (doc.errors.length || !isMap(doc.contents)) throw Error(unsafe);
  const node = doc.contents.get(key, true);
  if (!isScalar(node) || !node.range || node.anchor || node.tag || node.value !== fm[key]) throw Error(unsafe);
  const next = text.slice(0, start + node.range[0]) + JSON.stringify(value) + text.slice(start + node.range[1]);
  if (JSON.stringify(header(next).fm) !== JSON.stringify({ ...fm, [key]: value })) throw Error(unsafe);
  return next;
}

export async function saveBoundary(app: App, owner: TFile, change: Change, settings: () => LensSettings, current: () => boolean) {
  const { grip, value } = change;
  const { path, binding, side } = grip;
  if (!grip.project || !binding[side].date || grip.file !== owner) throw Error(stale);
  if (!proposal([change]).size) return;
  await queueGraphDocumentMutation(app, path, async () => {
    const validate = () => {
      if (!current() || owner.path !== path || app.vault.getAbstractFileByPath(path) !== owner) throw Error(stale);
    };
    validate();
    const data = await readData(app, owner);
    const definitions = new Map<TFile, Data>();
    schedules(app, owner, settings(), file => {
      if (file === owner) return data;
      definitions.set(file, {});
      return {};
    });
    await Promise.all([...definitions.keys()].map(async file => definitions.set(file, await readData(app, file))));
    await app.vault.process(owner, text => {
      validate();
      const latest = header(text).fm;
      const lanes = projectDates(app, owner, settings(), file => {
        if (file === owner) return latest;
        const definition = definitions.get(file);
        if (!definition) throw Error(stale);
        return definition;
      });
      const live = lanes.find(l => l.binding.pair.id === binding.pair.id);
      if (!live || live.project !== grip.project || !live.binding[side].date) throw Error(stale);
      check(binding, live.binding);
      return patch(text, binding[side].key, value);
    });
  });
}
