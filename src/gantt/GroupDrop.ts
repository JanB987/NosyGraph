import { type App, TFile } from "obsidian";
import { queueGraphDocumentMutation } from "../GraphDocumentMutationQueue";
import { extractLinkPath } from "../linkResolver";
import { readData } from "./DateChanges";
import type { Row } from "./Timeline";

type Data = Record<string, unknown>;
type Change = { key: string; before: unknown; after: unknown };
type Edit = { file: TFile; path: string; fields: Change[] };
export type Operation = { app: App; edits: Edit[]; verify: () => void; label: string };
const fold = (s: string) => s.trim().toLowerCase();
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const list = (v: unknown): unknown[] => v == null ? [] : Array.isArray(v) ? v : [v];
const names = (data: Data, key: string) => Object.keys(data).filter(k => fold(k) === fold(key));
const changed = (path: string) => new Error("Group data changed. Refresh before editing " + path);

export function planDrop(row: Row, source: string[], destination: string[], add: boolean): Operation {
  const task = row.file, context = row.membership;
  if (!task || !context || row.groupWarning || task.path !== row.path) throw changed(row.path);
  if (context.snapshot() !== context.baseline) throw changed(task.path);
  const { app, linked, owner } = context;
  const identities = new Map<string, TFile>([[task.path, task], [owner.path, owner]]);
  const resolve = (path: string) => {
    const file = app.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile) || file.path !== path || file.extension !== "md") throw changed(path);
    identities.set(path, file);
    return file;
  };
  if (context.original !== context.signature()) throw changed(owner.path);
  for (const id of linked.keys()) resolve(id);
  const refs: (() => boolean)[] = [];
  const edits = new Map<TFile, Edit>();
  const actions: string[] = [];
  function field(file: TFile, key: string, level: string) {
    identities.set(file.path, file);
    const data: Data = app.metadataCache.getFileCache(file)?.frontmatter ?? {};
    const keys = names(data, key);
    if (keys.length > 1 || [...linked].some(([id, spec]) => id !== level && spec.fields.some(k => fold(k) === fold(key))) ||
      row.lanes?.some(l => [l.binding?.start.key, l.binding?.end.key].some(k => k && fold(k) === fold(key))))
      throw Error("Shared or ambiguous assignment field " + key);
    const name = keys[0] ?? key;
    const before = data[name];
    if (list(before).some(v => typeof v !== "string")) throw Error("Unsupported assignment in " + file.path + " / " + key);
    const edit = edits.get(file) ?? { file, path: file.path, fields: [] as Change[] };
    edits.set(file, edit);
    let change = edit.fields.find(c => c.key === name);
    if (!change) {
      change = { key: name, before, after: before };
      edit.fields.push(change);
    }
    return change;
  }
  for (let i = 0; i < destination.length; i += 2) {
    const by = destination[i], to = destination[i+1];
    if (!by.startsWith("Group:")) continue;
    const level = by.slice(6), spec = linked.get(level);
    const from = source[source.indexOf(by) + 1];
    if (from === to) continue;
    if (!spec || !source.includes(by)) throw Error("Cannot change a legacy or unavailable level.");
    const headings = row.groups?.get(level) ?? [];
    const origin = headings.find(h => h.id === from);
    if (!origin) throw changed(task.path);
    const clear = to === "unassigned";
    if (from !== "unassigned" && !origin.missing) resolve(from);
    const relations = (clear ? headings : [origin]).flatMap(h => h.relations ?? []);
    const routes = new Map(relations.map(r => [JSON.stringify([fold(r.key), r.incoming]), r]));
    if (clear || !add) {
      const removed = new Map<Change, Set<number>>();
      for (const r of relations) {
        const c = field(r.file, r.key, level);
        if (!same(c.before, r.value)) throw changed(r.file.path);
        const item = list(r.value)[r.index];
        const path = typeof item === "string" && extractLinkPath(item);
        const expected = headings.find(h => h.relations?.includes(r));
        if (!path || !expected) throw changed(r.file.path);
        const target = r.incoming ? task : expected.missing ? null : resolve(expected.id);
        refs.push(() => (app.metadataCache.getFirstLinkpathDest(path, r.file.path) ?? null) === target);
        const indices = removed.get(c) ?? new Set<number>();
        indices.add(r.index);
        removed.set(c, indices);
      }
      for (const [c, indices] of removed) c.after = list(c.before).filter((_, j) => !indices.has(j));
    }
    if (clear) { actions.push("Clear all " + level); continue; }
    const target = resolve(to);
    if (add && headings.some(h => h.id === to)) continue;
    const writes = !routes.size || (add && routes.size > 1)
      ? [{ key: spec.fields[0], incoming: spec.direction === "incoming" }] : [...routes.values()];
    for (const { key, incoming } of writes) {
      const file = incoming ? target : task, object = incoming ? task : target;
      const c = field(file, key, level);
      const values = [...list(c.after)];
      const points = (v: unknown) => {
        const path = typeof v === "string" && extractLinkPath(v);
        return path && app.metadataCache.getFirstLinkpathDest(path, file.path) === object;
      };
      const link = "[[" + object.path.replace(/\.md$/i, "") + "]]";
      refs.push(() => !!points(link));
      if (!points(link)) throw Error("Ambiguous link to " + object.path);
      if (!values.some(points)) values.push(link);
      let found = false;
      const unique = values.filter(v => {
        if (!points(v)) return true;
        if (found) return false;
        found = true;
        return true;
      });
      c.after = !Array.isArray(c.before) && unique.length === 1 ? unique[0] : unique;
      actions.push(key + (incoming ? " incoming" : " outgoing"));
    }
  }
  const verify = () => {
    for (const [path, file] of identities) if (app.vault.getAbstractFileByPath(path) !== file || file.path !== path) throw changed(path);
    if (context.original !== context.signature() || refs.some(test => !test())) throw changed(owner.path);
  };
  return { app, verify, label: actions.join(", "), edits: [...edits.values()].map(e =>
    ({ ...e, fields: e.fields.filter(c => !same(c.before, c.after)) })).filter(e => e.fields.length) };
}

export async function applyDrop(op: Operation, undo = false) {
  const { app, edits } = op;
  const done: Edit[] = [];
  function check(edit: Edit, data: Data, reverse: boolean) {
    if (app.vault.getAbstractFileByPath(edit.path) !== edit.file || edit.file.path !== edit.path) throw changed(edit.path);
    for (const c of edit.fields) {
      if (names(data, c.key).some(k => k !== c.key) || !same(data[c.key], reverse ? c.after : c.before))
        throw changed(edit.path + " / " + c.key);
    }
  }
  const write = (edit: Edit, reverse: boolean, recovery = false) =>
    queueGraphDocumentMutation(app, edit.path, async () => {
      const data = await readData(app, edit.file);
      // During recovery a concurrent edit to one field must not prevent restoring its siblings.
      const matching = (fm: Data) => edit.fields.filter(c =>
        !names(fm, c.key).some(k => k !== c.key) && same(fm[c.key], reverse ? c.after : c.before));
      const pending = recovery ? matching(data) : edit.fields;
      check({ ...edit, fields: pending }, data, reverse);
      if (recovery && !pending.length) return check(edit, data, !reverse);
      if (!recovery) op.verify();
      await app.fileManager.processFrontMatter(edit.file, (fm: Data) => {
        const fields = recovery ? matching(fm).filter(c => pending.includes(c)) : pending;
        check({ ...edit, fields }, fm, reverse);
        if (!recovery) { op.verify(); done.push(edit); }
        for (const c of fields) {
          const value = reverse ? c.before : c.after;
          if (value === undefined) delete fm[c.key];
          else fm[c.key] = value;
        }
      });
      check(edit, await readData(app, edit.file), !reverse);
    });
  op.verify();
  for (const edit of edits) check(edit, await readData(app, edit.file), undo);
  try {
    for (const edit of edits) await write(edit, undo);
  } catch (error) {
    const failed: string[] = [];
    for (const edit of done.reverse()) {
      try { await write(edit, !undo, true); } catch { failed.push(edit.path); }
    }
    if (failed.length) throw Error(String(error) + ". Check incomplete recovery in " + failed.join(", "));
    throw error;
  }
}
