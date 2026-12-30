import { parseYaml, type App, type TFile } from "obsidian";
import { queueGraphDocumentMutation } from "../GraphDocumentMutationQueue";
import { HOUR, wallDate, DAY, FIRST_TIME, formatWallTime, invertedRange, isBlankDate, LAST_TIME, parseWallTime, type EndpointSide } from "./schedule";
import type { Schedule } from "./Schedules";
import { timeScale, weekStart, type TimeScale } from "./time-scale";

type Data = Record<string, unknown>;
export const sides = ["start", "end"] as const;

export function dateBinding(data: Data, pair: Schedule, lanes: Schedule[]) {
  function resolve(side: EndpointSide) {
    const name = pair[side] ?? "";
    const same = (key?: string) => key?.toLowerCase() === name.toLowerCase();
    const keys = Object.keys(data).filter(same);
    const key = keys[0] ?? name;
    const raw = keys.length ? data[key] : undefined;
    const date = parseWallTime(raw);
    const issue = !name ? "No Schedule mapping"
      : keys.length > 1 || name === "__proto__" || name === "position" ? "Ambiguous or reserved property " + name
      : lanes.some(p => p.id !== pair.id && (same(p.start) || same(p.end))) ? "Shared Schedule property " + name
      : !date && !isBlankDate(raw) ? "Invalid date in " + name : "";
    return { key, raw, date, issue };
  }
  const start = resolve("start"), end = resolve("end");
  const issue = start.issue || end.issue || (start.date && end.date && invertedRange(start.date, end.date) ? "End before start" : "");
  return { pair, start, end, issue, mapping: JSON.stringify([pair.id, pair.start, pair.end, start.key, end.key]) };
}

export type Binding = ReturnType<typeof dateBinding>;
export interface Grip {
  project?: string;
  file: TFile;
  path: string;
  occurrence: string;
  binding: Binding;
  side: EndpointSide;
  origin: number;
  wholeBar?: boolean;
  gridX?: number;
}
export interface Change { grip: Grip; value: string | null }

const steps = {
  Hourly: [300, "5 minutes"], Daily: [HOUR, "1 hour"], Weekly: [6 * HOUR, "6 hours"],
  Monthly: [DAY, "1 day"], Quarterly: [7 * DAY, "1 week"], Yearly: [0, "1 month"]
} as const;

export interface Endpoint {
  id: string;
  name: string;
  side: EndpointSide;
  time: number;
}
export interface Snap { side: EndpointSide; time: number; task?: Endpoint }

// Sorted once per viewport. Only inspect the release window around each raw edge.
function nearby(points: Endpoint[], time: number, radius: number) {
  let lo = 0, hi = points.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (points[mid].time < time - radius) lo = mid + 1;
    else hi = mid;
  }
  const hits: Endpoint[] = [];
  while (lo < points.length && points[lo].time <= time + radius) hits.push(points[lo++]);
  return hits;
}
interface Movement { delta: number; label: string; snap?: Snap }

function monthAt(origin: number, offset: number) {
  const d = wallDate(origin), day = d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth() + offset + 1, 0);
  d.setUTCDate(Math.min(day, d.getUTCDate()));
  return d.getTime() / 1000;
}

export function movement(group: Grip[], lead: Grip, pixels: number, scale: TimeScale,
  free = false, retained?: Snap, grab = 0, points: Endpoint[] = []): Movement {
  const raw = pixels / scale.rate;
  const [step, label] = steps[scale.level];
  const nearest = (value: number, a: number, b: number) =>
    (Math.abs(2 * value - a - b) < 0.00001 ? raw > 0 : value - a > b - value) ? b : a;
  if (free) return { delta: nearest(raw, Math.floor(raw), Math.ceil(raw)), label: "Free" };
  if (!pixels) return { delta: 0, label };
  const months = timeScale("Monthly");
  const edges = lead.wholeBar ? group : [lead];
  const compare = (a: number, b: number) => Math.abs(a - b) < 1e-7 ? 0 : a - b;
  type Hit = Snap & { keep: boolean; distance: number; delta: number; fromGrab: number };
  const order = (a: Hit, b: Hit) => Number(b.keep) - Number(a.keep) || compare(a.distance, b.distance) ||
    Number(!!b.task) - Number(!!a.task) || compare(a.fromGrab, b.fromGrab) ||
    Number(a.side === "end") - Number(b.side === "end") ||
    Number(a.task?.side === "end") - Number(b.task?.side === "end") ||
    (a.task?.id ?? "").localeCompare(b.task?.id ?? "");
  let hit: Hit | undefined;
  for (const { side, origin } of edges) {
    const proposed = origin + raw, a = scale.floor(proposed);
    const interval = step || months.next(proposed) - months.floor(proposed);
    const grid = nearest(proposed, a, scale.next(a));
    const tasks = nearby(points, proposed, 4 / scale.rate);
    for (const task of [undefined, ...tasks]) {
      const time = task?.time ?? grid;
      const keep = retained?.side === side && retained.time === time && retained.task?.id === task?.id;
      const distance = Math.abs(time - proposed) * scale.rate;
      const radius = Math.min(keep ? 4 : 3, interval * scale.rate * (keep ? 0.65 : 0.45));
      if (distance > radius) continue;
      const candidate = { side, time, task, keep, distance, delta: time - origin,
        fromGrab: Math.abs((origin - lead.origin) * scale.rate - grab) };
      if (!hit || order(candidate, hit) < 0) hit = candidate;
    }
  }
  if (hit) {
    const { side, time, task, delta } = hit;
    const title = (edge: EndpointSide) => edge === "start" ? "Start" : "End";
    const reference = task ? task.name + " · " + title(task.side) + " · " : "";
    return { delta, snap: { side, time, task },
      label: title(side) + " → " + reference + formatWallTime(time).replace("T", " ").slice(0, time % 60 ? 19 : 16) };
  }

  const target = lead.origin + raw;
  if (!step) {
    if (!lead.wholeBar) return { delta: nearest(target, months.floor(target), months.next(target)) - lead.origin, label };
    const start = wallDate(lead.origin), end = wallDate(target);
    let offset = 12 * (end.getUTCFullYear() - start.getUTCFullYear()) + end.getUTCMonth() - start.getUTCMonth();
    if (monthAt(lead.origin, offset) > target) offset--;
    return { delta: nearest(target, monthAt(lead.origin, offset), monthAt(lead.origin, offset + 1)) - lead.origin, label };
  }
  const value = lead.wholeBar ? raw : target;
  const lower = !lead.wholeBar && scale.level === "Quarterly" ? weekStart(value) : Math.floor(value / step) * step;
  return { delta: nearest(value, lower, lower + step) - (lead.wholeBar ? 0 : lead.origin), label };
}

export function moved(group: Grip[], lead: Grip, pixels: number, scale: TimeScale): Change[] {
  return translate(group, movement(group, lead, pixels, scale).delta);
}

export function translate(group: Grip[], delta: number): Change[] {
  if (!delta) return [];
  return group.map(grip => {
    const { side, binding, origin } = grip;
    const date = binding[side].date;
    const only = date?.dateOnly && delta % DAY === 0;
    const result = (only ? date.time : origin) + delta;
    if (!Number.isInteger(result) || result < FIRST_TIME || result > LAST_TIME) throw Error("Outside years 0000–9999");
    return { grip, value: formatWallTime(result).slice(0, only ? 10 : 19) };
  });
}

export function check(original: Binding, live?: Binding) {
  if (original.issue || live?.issue) throw Error(original.issue || live?.issue);
  if (!live || original.mapping !== live.mapping || sides.some(s => original[s].raw !== live[s].raw))
    throw Error("Schedule or dates changed. Refresh and reselect.");
}

export function proposal(changes: Change[]) {
  const files = new Map<string, Map<string, Change>>();
  for (const change of changes) {
    const { grip: { binding, side, path }, value } = change;
    check(binding, binding);
    const { key } = binding[side];
    if (value !== null && !parseWallTime(value)) throw Error("Use YYYY-MM-DD or YYYY-MM-DDTHH:mm[:ss]");
    const fields = files.get(path) ?? new Map<string, Change>();
    const prior = fields.get(key);
    if (prior && prior.value !== value) throw Error("Conflicting positions for " + path + " / " + key);
    fields.set(key, change);
    files.set(path, fields);
  }
  for (const [path, fields] of files) {
    for (const { grip: { binding } } of fields.values()) {
      const final = (side: EndpointSide) => {
        const field = binding[side], change = fields.get(field.key);
        return change ? parseWallTime(change.value) : field.date;
      };
      const start = final("start"), end = final("end");
      if (start && end && invertedRange(start, end)) throw Error(path + " · End before start");
    }
    for (const [key, { grip, value }] of fields) {
      const raw = grip.binding[grip.side].raw;
      if (value === raw || (value === null && isBlankDate(raw))) fields.delete(key);
    }
    if (!fields.size) files.delete(path);
  }
  return files;
}

export type Resolve = () => Promise<(grip: Grip) => Binding | undefined>;

export async function readData(app: App, file: TFile): Promise<Data> {
  const text = await app.vault.read(file);
  const match = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)^---[ \t]*\r?$/m.exec(text);
  if (!match || match.index !== 0) {
    if (/^\uFEFF?---[ \t]*\r?\n/.test(text)) throw Error("Incomplete frontmatter in " + file.path);
    return {};
  }
  const data: unknown = parseYaml(match[1]);
  if (data == null) return {};
  if (typeof data !== "object" || Array.isArray(data)) throw Error("Invalid frontmatter in " + file.path);
  return data as Data;
}

export async function saveDates(app: App, changes: Change[], resolve: Resolve, current: () => boolean) {
  const files = proposal(changes);
  if (!files.size) return;
  const done: string[] = [];
  let attempted = false;
  const validate = (path: string, lookup: Awaited<ReturnType<Resolve>>, data: Data) => {
    if (!current()) throw Error("Project changed");
    for (const { grip } of changes) {
      if (grip.path !== path) continue;
      if (grip.file.path !== path || app.vault.getAbstractFileByPath(path) !== grip.file) throw Error("Task replaced or missing: " + path);
      check(grip.binding, lookup(grip));
      check(grip.binding, dateBinding(data, grip.binding.pair, []));
    }
  };
  const lookup = await resolve();
  for (const [path, fields] of files) {
    validate(path, lookup, await readData(app, [...fields.values()][0].grip.file));
  }
  try {
    for (const [path, fields] of files) {
      await queueGraphDocumentMutation(app, path, async () => {
        const live = await resolve();
        const file = [...fields.values()][0].grip.file;
        validate(path, live, await readData(app, file));
        await app.fileManager.processFrontMatter(file, (data: Data) => {
          validate(path, live, data);
          attempted = true;
          for (const [key, change] of fields) data[key] = change.value;
        });
      });
      attempted = false;
      done.push(path);
    }
  } catch (error) {
    const remaining = [...files.keys()].slice(done.length);
    let uncertain = "";
    // A provider can reject after flushing the update. Never retry that file.
    if (attempted) {
      const path = remaining.shift()!;
      const entries = [...files.get(path)!];
      try {
        const data = await readData(app, entries[0][1].grip.file);
        if (entries.every(([key, c]) => data[key] === c.value)) done.push(path);
        else if (entries.every(([key, c]) => data[key] === c.grip.binding[c.grip.side].raw)) remaining.unshift(path);
        else uncertain = path;
      } catch { uncertain = path; }
    }
    throw Error(String(error) + "\nSaved: " + (done.join(", ") || "none") +
      "\nUnfinished: " + (remaining.join(", ") || "none") + (uncertain ? "\nVerify manually: " + uncertain : ""));
  }
}
