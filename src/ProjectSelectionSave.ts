import type { GanttDraft } from "./ProjectGantt";
import { O3GraphDocumentStore } from "./O3GraphDocumentStore";
import type { GraphDraft } from "./ProjectGraph";
import { groupChanged, groupInputs, validateGroups, type GroupDraft } from "./GroupSelection";
import { parseYaml, type App, TFile } from "obsidian";
import { isMap, isScalar, Lexer, parseDocument } from "yaml";
import { queueGraphDocumentMutation } from "./GraphDocumentMutationQueue";
import { LinkTypeRegistry } from "./LinkTypeRegistry";
import { frontmatterMatchesIdentifier } from "./NoteTypeIdentifier";
import { changed, fields, resolveProjectSelection, selectionConflict, selectionKeys, type SelectionDraft } from "./ProjectSelection";
import type { LensSettings } from "./gantt/LensRows";

import { scheduleChanged, scheduleInputs, validateSchedules, type ScheduleDraft } from "./ScheduleSelection";

const stale = "Project or LinkTypes changed. Cancel and reload before saving.";
export function header(content: string) {
  const match = /^(\uFEFF?---(\r?\n))([\s\S]*?)^---[ \t]*(?=\r?$)/m.exec(content);
  if (!match || match.index !== 0) throw new Error("Check the project frontmatter before saving.");
  const fm: unknown = parseYaml(match[3]);
  if (!fm || typeof fm !== "object" || Array.isArray(fm)) throw new Error("Invalid project frontmatter.");
  return { fm: fm as Record<string, unknown>, start: match[1].length, yaml: match[3], eol: match[2] };
}

// Edit only targeted field spans. Never serialize the surrounding Markdown or YAML.
export function patchFields(content: string, aliases: Set<string>, updates: Record<string, unknown>) {
  const { yaml, start, eol, fm } = header(content);
  const doc = parseDocument(yaml);
  const unsafe = "Cannot safely edit these selection fields. Check YAML, aliases and comments.";
  if (!isMap(doc.contents) || doc.contents.flow || doc.errors.length) throw new Error(unsafe);
  const isSelection = (name: string) => aliases.has(name.trim().toLowerCase());
  let result = yaml;
  let removed = 0;
  for (const { key, value } of [...doc.contents.items].reverse()) {
    if (!isScalar(key) || typeof key.value !== "string") throw new Error(unsafe);
    if (!isSelection(key.value)) continue;
    if (!key.range || !value || typeof value !== "object" || !("range" in value) || !Array.isArray(value.range)) throw new Error(unsafe);
    const from = key.range[0];
    const end = value.range[2];
    if (from && yaml[from - 1] !== "\n") throw new Error(unsafe);
    const span = yaml.slice(from, end);
    const tokens = [...new Lexer().lex(span)];
    if (tokens.some(t => /^[&*!]/.test(t))) throw new Error(unsafe);
    const comments = tokens.filter(t => t.startsWith("#")).map(t => t + eol).join("");
    result = result.slice(0, from) + comments + result.slice(end);
    removed++;
  }
  if (removed !== Object.keys(fm).filter(isSelection).length) throw new Error(unsafe);
  for (const [name, value] of Object.entries(updates)) {
    if (["__proto__", "constructor", "prototype", "position"].includes(name.toLowerCase())) throw new Error(unsafe);
    const field = /^[\w-]+$/.test(name) ? name : JSON.stringify(name);
    result += field + ": " + JSON.stringify(value) + eol;
  }
  const next = content.slice(0, start) + result + content.slice(start + yaml.length);
  const expected = Object.fromEntries(Object.entries(fm).filter(([k]) => !isSelection(k)));
  Object.assign(expected, updates);
  if (JSON.stringify(header(next).fm) !== JSON.stringify(expected)) throw new Error(unsafe);
  return next;
}

export async function saveProjectSelection(app: App, draft: SelectionDraft, settings: () => LensSettings, current: () => boolean,
  schedules?: ScheduleDraft, groupSelection?: GroupDraft, graph?: GraphDraft, gantt?: GanttDraft, style?: GroupDraft) {
  const links = changed(draft);
  const lanes = scheduleChanged(schedules) ? schedules : undefined;
  const validated = lanes ?? (gantt?.explicit ? schedules : undefined);
  const styles = groupChanged(style) ? style : undefined;
  const groups = groupChanged(groupSelection) ? groupSelection : undefined;
  if (!styles && !links && !lanes && !groups && !graph?.changes.size && !gantt?.dirty) return;
  const { base, inherited } = draft;
  const { owner, path } = base;
  const ids = [...draft.ids];
  await queueGraphDocumentMutation(app, path, async () => {
    const config = settings();
    const relevant = (s: LensSettings) => JSON.stringify([s.noteTypeIdentifiers.graph, s.graphPropertyKeys,
      styles && [s.groupPropertyKeys, s.noteTypeIdentifiers.styleRule, s.defaultActiveStyleRules],
      groups && [s.groupPropertyKeys, s.noteTypeIdentifiers.group, s.groupTypeAssignmentKey, s.linkTypePropertyKeys?.linkDiscoveryDirection],
      links && [fields.map(k => s.graphPropertyKeys[k]), s.linkTypeFolder, s.linkTypePropertyKeys,
        s.noteTypeIdentifiers.linkType],
      validated && [s.graphPropertyKeys.ganttSchedules, s.noteTypeIdentifiers.schedule,
        (validated.inherited || validated.base.inherited) && s.defaultGanttSchedules]]);
    const snapshot = relevant(config);
    const check = () => {
      if (!current() || owner.path !== path || app.vault.getAbstractFileByPath(path) !== owner
        || relevant(settings()) !== snapshot) throw new Error(stale);
    };
    check();
    const { graphPropertyKeys: keys, noteTypeIdentifiers: identifiers } = config;
    if (links && fields.some(field => selectionKeys(keys, field).has(identifiers.graph.property.trim().toLowerCase()))) {
      throw new Error("Choose separate project identifier and selection keys.");
    }
    const inspect = (content: string) => {
      const { fm } = header(content);
      if (!frontmatterMatchesIdentifier(fm, identifiers.graph, app, path)) throw new Error(stale);
      return fm;
    };
    const original = await app.vault.read(owner);
    const fm = inspect(original);
    const stamps = new Map<TFile, { path: string; time: number }>();
    const cache = new Map<TFile, Record<string, unknown>>();
    if (styles) {
      for (const id of styles.ids) {
        const file = app.vault.getAbstractFileByPath(id);
        if (!(file instanceof TFile)) throw new Error("Missing Style Rule " + id);
        stamps.set(file, { path: id, time: file.stat.mtime });
        cache.set(file, header(await app.vault.read(file)).fm);
      }
      validateGroups(app, owner, fm, config, styles, cache);
    }
    if (groups) {
      for (const id of groups.ids) {
        const file = app.vault.getAbstractFileByPath(id);
        if (!(file instanceof TFile)) throw new Error("Missing Group " + id);
        stamps.set(file, { path: id, time: file.stat.mtime });
        cache.set(file, header(await app.vault.read(file)).fm);
      }
      validateGroups(app, owner, fm, config, groups, cache);
    }
    if (validated) {
      for (const id of validated.ids) {
        const file = app.vault.getAbstractFileByPath(id);
        if (!(file instanceof TFile)) throw new Error("Schedules · Missing " + id);
        stamps.set(file, { path: id, time: file.stat.mtime });
        cache.set(file, header(await app.vault.read(file)).fm);
      }
      validateSchedules(app, owner, fm, config, validated, cache);
    }
    if (links) {
      const registry = new LinkTypeRegistry(app, config.linkTypeFolder ?? "", identifiers, config.linkTypePropertyKeys,
        async file => {
          stamps.set(file, { path: file.path, time: file.stat.mtime });
          const text = await app.vault.read(file);
          return /^\uFEFF?---\r?\n/.test(text) ? header(text).fm : null;
        });
      await registry.load();
      const fresh = await resolveProjectSelection(app, owner, fm, keys, registry);
      if (base.signature !== fresh.signature || (inherited && ids.length)) throw new Error(stale);
      const issue = [...base.issues, ...fresh.issues][0];
      if (issue) throw new Error(issue + ". Resolve it before saving.");
      await registry.loadReferencedFiles(ids.map(id => app.vault.getAbstractFileByPath(id))
        .filter((file): file is TFile => file instanceof TFile));
      const final = ids.map(id => {
        const d = registry.getById(id);
        if (!d?.isValid || !d.isSupportedLinkType || /[#|[\]\r\n]/.test(id)
          || app.metadataCache.getFirstLinkpathDest(id, path) !== d.file) throw new Error("Check LinkType " + id + " and reload.");
        return d;
      });
      const conflict = selectionConflict(final);
      if (conflict) throw new Error(conflict);
    }
    const aliases = new Set(fields.flatMap(field => [...selectionKeys(keys, field)]));
    const groupKeys = selectionKeys(keys, "activeGroups");
    if (links && [...selectionKeys(keys, "activeStyleRules")].some(k => aliases.has(k))) throw new Error("Style Rules and LinkTypes need separate keys.");
    if (links && [...groupKeys].some(k => aliases.has(k))) throw new Error("Groups and LinkTypes need separate keys.");
    if (links && [...selectionKeys(keys, "ganttSchedules")].some(name => aliases.has(name)))
      throw new Error("LinkTypes and Schedules need separate keys.");
    const inputs = (data: Record<string, unknown>) => JSON.stringify([
      links && Object.entries(data).filter(([name]) => aliases.has(name.trim().toLowerCase())),
      styles && Object.entries(data).filter(([k]) => selectionKeys(keys, "activeStyleRules").has(k.trim().toLowerCase())),
      groups && groupInputs(data, config),
      validated && scheduleInputs(data, config)]);

    check();
    await app.vault.process(owner, content => {
      check();
      if (inputs(inspect(content)) !== inputs(fm)) throw new Error(stale);
      for (const [file, stamp] of stamps) {
        if (file.path !== stamp.path || file.stat.mtime !== stamp.time || app.vault.getAbstractFileByPath(file.path) !== file) throw new Error(stale);
      }
      const refs = (paths: string[]) => paths.map(id => "[[" + id + "]]");
      if (styles) validateGroups(app, owner, fm, config, styles, cache);
      if (validated) validateSchedules(app, owner, fm, config, validated, cache);
      const patch = graph?.patch(header(content).fm, settings());
      const prefs = gantt?.dirty ? gantt.patch(header(content).fm, config, schedules?.ids ?? []) : undefined;
      const grouped = gantt?.group(content) ?? content;
      const preferred = prefs?.aliases.size ? patchFields(grouped, prefs.aliases, prefs.updates) : grouped;
      const initial = patch?.aliases.size ? patchFields(preferred, patch.aliases, patch.updates) : preferred;
      const next = links ? patchFields(initial, aliases, inherited ? {} : {
        [keys.activeLinkTypes]: refs(ids),
        ...(base.hasVisible ? { [keys.visibleLinkTypes]: refs(base.visibleIds.filter(id => ids.includes(id))) } : {})
      }) : initial;
      const scheduled = lanes ? patchFields(next, selectionKeys(keys, "ganttSchedules"),
        lanes.inherited ? {} : { [keys.ganttSchedules]: refs(lanes.ids) }) : next;
      const groupRefs = (draft: GroupDraft) => draft.ids.map(id => {
        const i = draft.base.references.findIndex(file => file?.path === id);
        return !draft.base.inherited && i >= 0 ? draft.base.entries[i] : "[[" + id + "]]";
      });
      const styled = styles ? patchFields(scheduled, selectionKeys(keys, "activeStyleRules"),
        styles.inherited ? {} : { [keys.activeStyleRules]: groupRefs(styles) }) : scheduled;
      if (!groups) return styled;
      validateGroups(app, owner, fm, config, groups, cache);
      const updated = patchFields(styled, groupKeys, { [keys.activeGroups]: groupRefs(groups) });
      return updated;
    });
    if (gantt?.groupingChanged) O3GraphDocumentStore.groupingSaved(owner);
  });
}
