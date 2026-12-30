import type { EditPlan } from "./EditPlan";
import type { App, TFile } from "obsidian";
import { queueGraphDocumentMutation } from "../GraphDocumentMutationQueue";
import { check, dateBinding, readData } from "./DateChanges";
import { review, type PreviewProject, type Review } from "./Review";

type SavePlan = Review | EditPlan;
type Data = Record<string, unknown>;
export type Rebuild = (app: App) => Promise<PreviewProject>;
const outdated = "Preview outdated. Review the dates again.";

function indexPlan(plan: SavePlan) {
  const files = new Map<string, TFile>();
  const fields = new Map<string, EditPlan["fields"][number][]>();
  const bindings = new Map<string, Review["bindings"][number]["binding"][]>();
  for (const field of plan.fields) {
    if (!fields.has(field.path)) fields.set(field.path, []);
    fields.get(field.path)!.push(field);
  }
  for (const { path, file, binding } of plan.bindings) {
    if (files.has(path) && files.get(path) !== file) throw Error(outdated + " " + path);
    files.set(path, file);
    if (!fields.get(path)?.some(f => f.key === binding.start.key || f.key === binding.end.key)) continue;
    if (!bindings.has(path)) bindings.set(path, []);
    bindings.get(path)!.push(binding);
  }
  const checked = new Map<string, string[]>();
  return { files, fields, bindings, checked, paths: new Set(plan.paths), saved: new Set<string>() };
}

type Index = ReturnType<typeof indexPlan>;

function target(app: App, index: Index, path: string) {
  const item = index.files.get(path);
  if (!item || item.path !== path || app.vault.getAbstractFileByPath(path) !== item)
    throw Error(outdated + " " + path);
  return item;
}

function validate(app: App, index: Index, path: string, data: Data, saved: boolean) {
  target(app, index, path);
  const original = { ...data };
  if (saved) for (const f of index.fields.get(path)!) {
    if (data[f.key] !== f.value) throw Error(outdated + " " + path + " / " + f.key);
    if (f.before === undefined) delete original[f.key];
    else original[f.key] = f.before;
  }
  // With the same keys (including case and aliases) and both raw endpoints,
  // dateBinding with no other lanes is deterministic. Keep no mutable YAML.
  const bindings = index.bindings.get(path) ?? [];
  const keys = Object.keys(original);
  const previous = index.checked.get(path);
  if (previous && previous.length === keys.length && keys.every((key, i) => previous[i] === key) &&
      bindings.every(({ start, end }) => original[start.key] === start.raw && original[end.key] === end.raw))
    return original;
  try {
    for (const binding of bindings)
      check(binding, dateBinding(original, binding.pair, []));
  }
  catch { throw Error(outdated + " " + path); }
  index.checked.set(path, keys);
  return original;
}

// Give the existing resolvers a private frontmatter snapshot. Discover additional
// inputs (including incoming links) until every consulted Markdown file is fresh.
async function revalidate(app: App, plan: SavePlan, rebuild: Rebuild, index: Index) {
  const revisions = new Map<TFile, number>();
  const data = new Map<TFile, Data>();
  const pending = new Set<TFile>();
  for (const path of index.files.keys()) pending.add(target(app, index, path));
  const cache = Object.create(app.metadataCache ?? null) as App["metadataCache"];
  cache.getFileCache = file => {
    const cached = app.metadataCache?.getFileCache(file);
    if (file.extension !== "md") return cached;
    const frontmatter = data.get(file);
    if (!frontmatter) {
      pending.add(file);
      return cached;
    }
    return { ...cached, frontmatter, frontmatterLinks: [] };
  };
  const host = Object.create(app) as App;
  Object.defineProperty(host, "metadataCache", { value: cache });
  for (;;) {
    for (const file of pending) {
      revisions.set(file, file.stat?.mtime);
      if (file.extension !== "md") continue;
      const raw = await readData(app, file);
      data.set(file, index.paths.has(file.path) ? validate(app, index, file.path, raw, index.saved.has(file.path)) : raw);
    }
    pending.clear();
    const project = await rebuild(host);
    const pair = project.schedules.find(p => p.id === plan.pair.id);
    if (!pair) throw Error(outdated);
    if (pending.size) continue;
    const fresh = "replay" in plan ? plan.replay(project, true) : review(project, pair, plan.options);
    if (pending.size) continue;
    if (fresh.problem || fresh.signature !== plan.signature ||
        fresh.bindings.some((b, i) => b.file !== plan.bindings[i]?.file)) throw Error(outdated);
    const verify = () => {
      for (const [file, time] of revisions) {
        if (time !== file.stat?.mtime || app.vault.getAbstractFileByPath(file.path) !== file)
          throw Error(outdated + " " + file.path);
      }
    };
    verify();
    return verify;
  }
}

const running = new WeakSet<App>();
const submitted = new WeakSet<SavePlan>();

async function restore(app: App, index: Index, path: string) {
  await queueGraphDocumentMutation(app, path, async () => {
    const file = target(app, index, path);
    validate(app, index, path, await readData(app, file), true);
    let attempted = false;
    try {
      await app.fileManager.processFrontMatter(file, (data: Data) => {
        validate(app, index, path, data, true);
        attempted = true;
        for (const f of index.fields.get(path)!) {
          if (f.before === undefined) delete data[f.key];
          else data[f.key] = f.before;
        }
      });
    } catch (error) {
      if (!attempted) throw error;
      // A rejected acknowledgement can follow a successful restore, too.
    }
    validate(app, index, path, await readData(app, file), false);
  });
}

export async function saveReview(app: App, plan: SavePlan, rebuild: Rebuild, progress?: (message: string) => void) {
  if (plan.options.trial || plan.problem || !plan.paths.length || submitted.has(plan)) throw Error(outdated);
  if (running.has(app)) throw Error("Another recalculation is saving. Review again when it finishes.");
  const index = indexPlan(plan);
  submitted.add(plan);
  running.add(app);
  const saved: string[] = [], restored: string[] = [], skipped: string[] = [], uncertain: string[] = [];
  const describe = (path: string) => path + " [" + index.fields.get(path)!.map(f => f.key).join(", ") + "]";
  try {
    await revalidate(app, plan, rebuild, index);
    for (const path of plan.paths) {
      progress?.("Saving " + (saved.length + 1) + "/" + plan.paths.length + " · " + path);
      await queueGraphDocumentMutation(app, path, async () => {
        const verify = await revalidate(app, plan, rebuild, index);
        const file = target(app, index, path);
        validate(app, index, path, await readData(app, file), false);
        let attempted = false;
        try {
          await app.fileManager.processFrontMatter(file, (data: Data) => {
            verify();
            validate(app, index, path, data, false);
            attempted = true;
            for (const f of index.fields.get(path)!) data[f.key] = f.value;
          });
          if (!attempted) throw Error("No update for " + path);
          validate(app, index, path, await readData(app, file), true);
          saved.push(path);
          index.saved.add(path);
        } catch (error) {
          if (attempted) {
            try {
              const data = await readData(app, file);
              try {
                validate(app, index, path, data, true);
                saved.push(path);
              } catch {
                validate(app, index, path, data, false);
              }
            } catch { uncertain.push(describe(path)); }
          }
          throw error;
        }
      });
    }
    await revalidate(app, plan, rebuild, index);
    return "Saved " + plan.fields.length + " fields · " + saved.join(", ");
  } catch (error) {
    for (const path of [...saved].reverse()) {
      try {
        await restore(app, index, path);
        restored.push(path);
      } catch (reason) { skipped.push(describe(path) + " · " + String(reason)); }
    }
    const list = (paths: string[]) => paths.join(", ") || "none";
    throw Error(String(error) + "\nSaved: " + list(saved) + "\nRestored: " + list(restored) +
      "\nSkipped recovery: " + list(skipped) + "\nUnfinished: " + list(plan.paths.slice(saved.length)) +
      "\nUncertain: " + list(uncertain));
  } finally {
    running.delete(app);
  }
}
