import { groupPlan } from "./GroupPlan";
import type { Child } from "./Summaries";
import type { Blocker } from "./EarliestStart";
import { FIRST_TIME, LAST_TIME, scheduleEvent } from "./schedule";

export type Rule = "resolveConflictsOnly" | "preserveBuffer" | "exactAlignment";
interface Dates { start?: number; end?: number }
export interface Task extends Dates {
  pinned?: Dates;
  savedReceive?: number;
  movedBar?: boolean;
  path: string;
  children?: Child[];
  schedule?: string;
  occurrences?: number;
  hidden?: boolean;
  issue?: string;
  blockers: Blocker[];
}
export interface Options {
  rule: Rule;
  bars: boolean;
  milestones: boolean;
  trial?: { path: string; time: number };
}
export interface Result {
  task: Task;
  after: Dates;
  reason: string;
  warnings: string[];
  limits: string[];
  original: string[];
  gap?: number;
  skipped?: boolean;
  simulated?: boolean;
}

function valid(time: number) {
  return Number.isInteger(time) && time >= FIRST_TIME && time <= LAST_TIME;
}

export function forward(tasks: Task[], { rule, bars, milestones, trial }: Options) {
  const members = new Map(tasks.map(t => [t.path, t]));
  if (trial && members.get(trial.path)?.children?.length) trial = undefined;
  const results = new Map<string, Result>();
  const pending = new Map<string, number>();
  const successors = new Map<string, Task[]>();
  const ready: Task[] = [];
  // Fixed markers supply their time even if a predecessor cannot be scheduled.
  const fixed = new Map<string, number>();
  for (const task of members.values()) {
    const event = scheduleEvent(task);
    if (!milestones && !task.issue && event?.kind === "marker") {
      fixed.set(task.path, trial?.path === task.path ? trial.time : event.supply);
    }
  }
  function initial(task: Task, reason: string): Result {
    return { task, after: { start: task.start, end: task.end }, reason, warnings: [], original: [], limits: [] };
  }

  function calculate(task: Task, results: Map<string, Result>): Result {
    const r = initial(task, "No blockers");
    if (task.pinned) {
      r.after = { ...task.pinned };
      r.reason = task.pinned.end === task.end ? "Requested start" : "Blocker finish";
    }
    const event = scheduleEvent(task);
    const skip = (reason: string) => ({ ...r, reason, skipped: true });
    if (task.issue || !event || event.kind === "node") return skip(task.issue || "Undated");
    if (trial?.path === task.path) {
      if (!valid(trial.time) || (event.kind === "bar" && trial.time < event.receive)) return skip("Invalid trial finish");
      r.simulated = true;
      r.reason = "Simulated source";
      if (task.end === undefined) r.after.start = trial.time;
      else r.after.end = trial.time;
    } else if (fixed.has(task.path)) r.reason = "Fixed milestone";
    if (!task.blockers.length) return r;

    let saved = -Infinity, proposed = -Infinity;
    for (const b of task.blockers) {
      const prior = results.get(b.target);
      const time = fixed.get(b.target) ?? (members.has(b.target) ? (prior && !prior.skipped ? scheduleEvent(prior.after)?.supply : undefined)
        : trial?.path === b.target ? trial.time : b.end);
      if (b.issue || b.end === undefined || !valid(b.end) || time === undefined || !valid(time) || (b.start !== undefined && trial?.path === b.target && time < b.start)) {
        r.warnings.push(b.issue || "Waiting for " + b.target);
        continue;
      }
      if (b.end > saved) r.original = [];
      if (b.end >= saved) { saved = b.end; r.original.push(b.target); }
      if (time > proposed) r.limits = [];
      if (time >= proposed) { proposed = time; r.limits.push(b.target); }
    }
    if (r.warnings.length) {
      r.original = [];
      r.limits = [];
      return fixed.has(task.path) ? r : skip("Incomplete inputs");
    }
    r.gap = (task.savedReceive ?? event.receive) - saved;
    // Keep incoming warnings, but apply the movement rule only downstream of a body edit.
    if (!fixed.has(task.path) && !r.simulated && !task.movedBar && !task.pinned) {
      const next = rule === "preserveBuffer" ? proposed + r.gap
        : rule === "exactAlignment" ? proposed : Math.max(event.receive, proposed);
      const finish = event.kind === "bar" && bars ? next + (event.supply - event.receive)
        : event.kind === "bar" ? Math.max(event.supply, next) : next;
      if (!valid(next) || !valid(finish)) return skip("Outside supported date range");
      if (task.start !== undefined) r.after.start = next;
      if (task.end !== undefined) r.after.end = finish;
      r.reason = rule === "preserveBuffer" ? "Keep gap" : rule === "exactAlignment" ? "Align"
        : next > event.receive ? "Resolve overlap" : "Already clear";
    }
    if ((r.after.start ?? r.after.end ?? Infinity) < proposed) r.warnings.push("Overlap");
    return r;
  }

  if (tasks.some(t => t.children?.length)) {
    return groupPlan(members, fixed, calculate, { rule, bars, milestones, trial });
  }

  for (const task of members.values()) {
    const event = scheduleEvent(task);
    let count = 0;
    if (!task.issue && event?.kind !== "node") {
      for (const b of task.blockers) {
        if (b.issue || fixed.has(b.target) || !members.has(b.target)) continue;
        const list = successors.get(b.target) ?? [];
        list.push(task);
        successors.set(b.target, list);
        count++;
      }
    }
    pending.set(task.path, count);
    if (!count) ready.push(task);
  }

  for (const task of ready) {
    results.set(task.path, calculate(task, results));
    for (const child of successors.get(task.path) ?? []) {
      const count = (pending.get(child.path) ?? 1) - 1;
      pending.set(child.path, count);
      if (!count) ready.push(child);
    }
  }
  for (const task of members.values()) {
    if (fixed.has(task.path) && !results.has(task.path)) results.set(task.path, calculate(task, results));
  }
  return [...members.values()].map(task => results.get(task.path) ??
    { ...initial(task, "Cycle or blocked by cycle"), skipped: true });
}
