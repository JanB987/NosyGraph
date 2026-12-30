import type { Options, Result, Task } from "./Forward";
import { FIRST_TIME, HOUR, LAST_TIME, scheduleEvent } from "./schedule";
import { summarize } from "./Summaries";

type Calculate = (task: Task, results: Map<string, Result>) => Result;

export function groupPlan(members: Map<string, Task>, fixed: Map<string, number>, calculate: Calculate,
  options: Options): Result[] {
  const groups = [...members.values()].filter(t => t.children?.length);
  const owners = new Map<Task, Map<Task, string[]>>();
  const protectedPaths = new Map<Task, Set<string>>();
  for (const group of groups) {
    if (!group.blockers.length) continue;
    const paths = new Map<Task, string[]>([[group, [group.path]]]);
    const real = new Set<Task>();
    for (const [node, route] of paths) {
      if (!node.children?.length) {
        real.add(node);
        const parents = owners.get(node) ?? new Map<Task, string[]>();
        parents.set(group, route);
        owners.set(node, parents);
      }
      for (const edge of node.children ?? []) {
        const child = members.get(edge.path);
        if (child && !paths.has(child)) paths.set(child, [...route, edge.sources.join(", "), edge.path]);
      }
    }
    const stopped = new Set([...real].filter(t => fixed.has(t.path)).map(t => t.path));
    for (const path of stopped) {
      for (const task of real) if (task.blockers.some(b => b.target === path)) stopped.add(task.path);
    }
    protectedPaths.set(group, stopped);
  }

  const rejected = new Map<Task, string>();
  // A conflict can invalidate already evaluated siblings. Restart from saved facts,
  // permanently excluding at least one more group on each retry.
  for (;;) {
    const results = new Map<string, Result>();
    const requests = new Map<Task, Result>();
    const active = new Set<Task>();
    const planning = new Set<Task>();
    const priorSize = rejected.size;
    function skipped(task: Task, reason: string): Result {
      return { task, after: { start: task.start, end: task.end }, reason, skipped: true,
        warnings: [reason], original: [], limits: [] };
    }
    function blockers(task: Task) {
      for (const b of task.blockers) {
        const source = members.get(b.target);
        if (source && !b.issue && !fixed.has(source.path)) resolve(source);
      }
    }
    function request(group: Task): Result {
      const known = requests.get(group);
      if (known) return known;
      if (planning.has(group)) {
        const cycle = skipped(group, "Hierarchy/dependency cycle at " + group.path);
        requests.set(group, cycle);
        return cycle;
      }
      planning.add(group);
      const conflict = rejected.get(group);
      if (!conflict) blockers(group);
      const result = requests.get(group) ?? (conflict ? skipped(group, conflict) : group.issue ? skipped(group, group.issue)
        : group.start === undefined ? skipped(group, "Waiting for children")
        : calculate(group, results));
      planning.delete(group);
      requests.set(group, result);
      return result;
    }
    function summary(task: Task): Result {
      const plan = request(task);
      if (plan.skipped) return plan;
      const bounds = summarize(task.children ?? [], path => {
        const child = members.get(path);
        if (!child) return;
        const r = resolve(child);
        if (r.skipped && r.reason !== "Undated" && r.reason !== "Waiting for children") return { issue: r.reason };
        return r.after;
      });
      if (bounds.issue) return skipped(task, bounds.issue);
      const warnings = [...plan.warnings];
      if (plan.limits.length && bounds.start !== undefined && plan.after.start !== undefined &&
        (bounds.start < plan.after.start || (options.rule !== "resolveConflictsOnly" && bounds.start !== plan.after.start)))
        warnings.push("Unresolved group constraint");
      return { ...plan, after: { start: bounds.start, end: bounds.end }, reason: "Derived range", warnings };
    }
    function real(task: Task): Result {
      const event = scheduleEvent(task);
      const shifts = new Map<Task, number>();
      for (const [group] of owners.get(task) ?? []) {
        const plan = request(group);
        if (plan.skipped) return skipped(task, plan.warnings.join(" · ") || plan.reason);
        if (event?.receive === undefined || plan.after.start === undefined || group.start === undefined ||
          protectedPaths.get(group)?.has(task.path)) continue;
        const offset = plan.after.start - group.start;
        const shift = options.bars ? offset : offset < 0
          ? (event.receive === group.start ? offset : 0) : Math.max(0, plan.after.start - event.receive);
        if (shift) shifts.set(group, shift);
      }
      if (new Set(shifts.values()).size > 1) {
        const sources = [...shifts].map(([group, shift]) =>
          owners.get(task)?.get(group)?.join(" → ") + " " + (shift > 0 ? "+" : "") + shift / HOUR + " h");
        const message = ["Conflicting shifts", task.path, "Schedule " + (task.schedule || "default"),
          (task.occurrences ?? 0) + " visible occurrences", ...sources].join(" · ");
        if (priorSize === rejected.size) for (const group of shifts.keys()) rejected.set(group, message);
        return skipped(task, message);
      }
      blockers(task);
      const result = calculate(task, results);
      const shift = [...shifts.values()][0];
      if (!shift || result.skipped || result.simulated || event?.receive === undefined) return result;
      const requested = event.receive + shift;
      const own = scheduleEvent(result.after)?.receive;
      // Compare absolute proposals, never add an internal dependency shift twice.
      const next = own === undefined || !result.limits.length ? requested : Math.max(requested, own);
      const finish = options.bars ? event.supply + next - event.receive : Math.max(next, event.supply);
      if (next < FIRST_TIME || next > LAST_TIME || finish > LAST_TIME) return skipped(task, "Outside supported date range");
      if (task.start !== undefined) result.after.start = next;
      if (task.end !== undefined) result.after.end = event.kind === "marker" ? next : finish;
      result.reason = "Group movement · " + [...shifts.keys()].map(g => g.path).join(", ");
      return result;
    }
    function resolve(task: Task): Result {
      const known = results.get(task.path);
      if (known) return known;
      if (active.has(task)) {
        const cycle = skipped(task, "Hierarchy/dependency cycle at " + task.path);
        results.set(task.path, cycle);
        return cycle;
      }
      active.add(task);
      const result = task.children?.length ? summary(task) : real(task);
      active.delete(task);
      const cycle = results.get(task.path);
      if (cycle) return cycle;
      results.set(task.path, result);
      return result;
    }
    const output = [...members.values()].map(resolve);
    if (rejected.size === priorSize) return output;
  }
}
