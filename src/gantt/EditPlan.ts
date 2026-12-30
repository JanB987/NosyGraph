import { check, dateBinding, proposal, sides, type Change } from "./DateChanges";
import { mapping, modes, type Action } from "./EditAction";
import type { Options, Task } from "./Forward";
import { review, type PreviewProject, type Review } from "./Review";
import { boundaryTime, formatWallTime, scheduleEvent } from "./schedule";
import { summaries } from "./Summaries";

type Write = { path: string; key: string; before: unknown; value: string | null; reason: string; hidden: boolean };
export interface EditPlan extends Pick<Review, "paths" | "bindings" | "problem" | "signature" | "options" | "pair"> {
  fields: readonly Write[];
  replay(project: PreviewProject, validationOnly?: boolean): EditPlan;
  description: string;
}

// A changed child feeds its summary, but only a dependency into a group can move its children.
function scope(tasks: Task[], direct: Set<string>, milestones: boolean) {
  const members = new Map(tasks.map(t => [t.path, t]));
  const successors = new Map<string, Set<string>>(), parents = new Map<string, Set<string>>();
  function connect(map: typeof successors, from: string, to: string) {
    if (!map.has(from)) map.set(from, new Set());
    map.get(from)!.add(to);
  }
  for (const t of tasks) {
    for (const b of t.blockers) connect(successors, b.target, t.path);
    for (const c of t.children ?? []) connect(parents, c.path, t.path);
  }
  const active = new Set(direct), constrained = new Set(direct), translated = new Set<string>();
  function move(path: string) {
    const task = members.get(path);
    if (!task || translated.has(path)) return;
    translated.add(path);
    active.add(path);
    for (const c of task.children ?? []) move(c.path);
  }
  for (const path of active) {
    const task = members.get(path);
    if (!task || (!direct.has(path) && !milestones && !task.children?.length && scheduleEvent(task)?.kind === "marker")) continue;
    for (const parent of parents.get(path) ?? []) active.add(parent);
    for (const next of successors.get(path) ?? []) {
      constrained.add(next);
      move(next);
    }
  }
  const included = new Set(active);
  for (const path of included) for (const c of members.get(path)?.children ?? []) included.add(c.path);
  return tasks.filter(t => included.has(t.path)).map(t => ({
    ...t, blockers: constrained.has(t.path) || (translated.has(t.path) && !t.children?.length) ? t.blockers : []
  }));
}

// Collect requests before applying any of them. Every edge still carries its saved supply.
function pinStarts(saved: Task[], live: Map<string, Task>, targets: Set<string>, options: Options, messages: string[]) {
  const savedByPath = new Map(saved.map(task => [task.path, task]));
  const bounds = new Map<string, number>(), finishes = new Map<string, number>();
  const { rule, bars, milestones } = options;
  for (const before of saved) {
    const task = live.get(before.path)!;
    if (!targets.has(task.path) || task.start === undefined || task.start === before.start) continue;
    task.pinned = { start: task.start, end: task.end };
    if (!before.blockers.length) continue;
    let latest = -Infinity;
    for (const b of before.blockers) {
      if (b.issue || b.end === undefined) return { problem: task.path + " · " + b.target + " · " + (b.issue || "Missing dependency time") };
      const source = savedByPath.get(b.target);
      if (source && scheduleEvent(source)?.supply !== b.end) return { problem: b.target + " · Blocker time changed" };
      latest = Math.max(latest, b.end);
    }
    const receive = scheduleEvent(before)?.receive;
    if (rule === "preserveBuffer" && receive === undefined) messages.push(task.path + " · No saved gap, using zero buffer");
    const bound = task.start - (rule === "preserveBuffer" ? (receive ?? latest) - latest : 0);
    bounds.set(task.path, bound);
    for (const { target, end } of before.blockers) {
      if (end! <= bound && !(rule !== "resolveConflictsOnly" && bound > latest && end === latest)) continue;
      const prior = finishes.get(target);
      if (prior !== undefined && prior !== bound && rule !== "resolveConflictsOnly")
        return { problem: target + " · Incompatible finish requests from " + [...bounds.keys()].join(", ") };
      finishes.set(target, Math.min(prior ?? bound, bound));
    }
  }
  for (const [path, end] of finishes) {
    const task = live.get(path);
    const fail = (why: string) => ({ problem: path + " · " + why });
    if (!task) return fail("Blocker outside this project");
    if (task.children?.length) return fail("Lens-derived finish");
    if (task.issue || task.end === undefined) return fail(task.issue || "No writable finish");
    if (targets.has(path)) return fail("Competing direct edit");
    if (task.start === undefined && !milestones) return fail("Fixed milestone");
    const start = task.start === undefined ? undefined : task.start + (bars ? end - task.end : 0);
    if (start !== undefined && start > end) return fail("Required finish precedes start");
    task.pinned = { start, end };
    targets.add(path);
  }
  return { bounds, savedByPath };
}

function verifyPins(plan: Review, bounds: Map<string, number>, saved: Map<string, Task>) {
  const results = new Map(plan.results.map(r => [r.task.path, r]));
  for (const { task, after, skipped, reason, warnings } of plan.results) {
    const { path, pinned } = task;
    if (skipped && (pinned || reason !== "Undated")) return [path, reason, ...warnings].join(" · ");
    if (warnings.includes("Unresolved group constraint")) return path + " · Unresolved group constraint";
    if (pinned && (after.start !== pinned.start || after.end !== pinned.end)) return path + " · Competing group movement";
    const bound = bounds.get(path);
    let latest = -Infinity;
    // Scope strips incoming edges from summary-only parents. Still check their final ranges.
    for (const b of saved.get(path)?.blockers ?? []) {
      const source = results.get(b.target);
      const finish = source ? scheduleEvent(source.after)?.supply : b.end;
      if (finish === undefined || b.end === undefined || b.issue) {
        if (pinned) return path + " · Cannot verify " + b.target;
        continue;
      }
      latest = Math.max(latest, finish);
      const receive = scheduleEvent(after)?.receive;
      if (bound === undefined && receive !== undefined &&
          (pinned || task.children?.length || plan.options.rule !== "preserveBuffer") &&
          finish - receive > Math.max(0, b.end - (task.savedReceive ?? receive)))
        return path + " · New overlap with " + b.target;
    }
    if (bound !== undefined && (latest > bound || (plan.options.rule !== "resolveConflictsOnly" && latest !== bound)))
      return path + " · Incompatible blocker finishes · " + task.blockers.map(b => b.target).join(", ");
  }
  return "";
}

export function editPlan(project: PreviewProject, changes: Change[], choice: Action, validationOnly = false): EditPlan {
  const direct = proposal(changes);
  if (!direct.size || choice.mode === "edit") throw Error("No recalculation requested");
  const intent = changes.map(({ grip, value }) => {
    const { binding: b } = grip;
    const binding = Object.freeze({ ...b, pair: Object.freeze({ ...b.pair }),
      start: Object.freeze({ ...b.start }), end: Object.freeze({ ...b.end }) });
    return Object.freeze({ grip: Object.freeze({ ...grip, binding }), value });
  });
  const action = Object.freeze({ ...choice });
  const settings = project.editSettings ?? {};
  const milestones = settings.includeMilestones === true;
  const signatures: unknown[] = [mapping(settings), action, milestones, project.schedules, project.warnings];
  const bindings: Review["bindings"][number][] = [];
  const writes = new Map<string, Write>();
  const messages: string[] = [];
  let problem = "";
  let first: Review | undefined;
  for (const id of new Set(intent.map(c => c.grip.binding.pair.id))) {
    const pair = project.schedules.find(p => p.id === id);
    if (!pair || project.schedules.filter(p => p.id === id).length !== 1) throw Error("Schedule changed");
    const saved = project.snapshot(pair);
    const inputs = project.inputsForReview(pair, saved);
    if (new Set(saved.map(t => t.path)).size !== saved.length) throw Error("Ambiguous task in " + pair.name);
    const byPath = new Map(inputs.bindings.map(b => [b.path, b]));
    const targets = new Set<string>();
    for (const { grip } of intent) {
      if (grip.binding.pair.id !== id) continue;
      const item = byPath.get(grip.path);
      if (!item || item.file !== grip.file || !project.visibleGrip?.(grip) ||
          !saved.some(t => t.path === grip.path && !t.hidden && !t.children?.length)) throw Error("Direct target changed · " + grip.path);
      check(grip.binding, item.binding);
      if (direct.get(grip.path)?.has(grip.binding[grip.side].key)) targets.add(grip.path);
    }
    if (!targets.size) continue;
    bindings.push(...inputs.bindings.map(item => Object.freeze({ ...item,
      binding: Object.freeze({ ...item.binding, pair: Object.freeze({ ...pair }),
        start: Object.freeze(item.binding.start), end: Object.freeze(item.binding.end) }) })));
    const overlay = new Map<string, Write>();
    const originals = inputs.bindings.map(({ path, binding: b }) => [path, b.mapping, b.start.raw !== undefined, b.start.raw, b.end.raw !== undefined, b.end.raw, b.issue]);
    signatures.push(saved, originals);
    const live = inputs.bindings.map(item => {
      const { path, binding } = item;
      if (!targets.has(path)) return item;
      const data: Record<string, unknown> = {};
      for (const side of sides) {
        const { key, raw } = binding[side];
        const change = direct.get(path)?.get(key);
        data[key] = change ? change.value : raw;
        if (change) overlay.set(JSON.stringify([path, key]), { path, key, before: raw, value: change.value, hidden: false, reason: "Direct" });
      }
      const next = dateBinding(data, pair, project.schedules);
      if (next.issue) throw Error(next.issue);
      return { ...item, binding: next };
    });
    const dates = new Map(live.map(b => [b.path, b.binding]));
    const tasks = saved.map(t => {
      const task = { ...t, savedReceive: scheduleEvent(t)?.receive };
      if (targets.has(t.path)) for (const side of sides) {
        const date = dates.get(t.path)![side].date;
        task[side] = date && boundaryTime(date, side);
        if (direct.get(t.path)?.get(dates.get(t.path)![side].key)?.grip.wholeBar) task.movedBar = true;
      }
      return task;
    });
    const lookup = new Map<string, Task>(tasks.map(t => [t.path, t]));
    const ranges = summaries(new Map(tasks.flatMap(t => t.children?.length ? [[t.path, t.children] as const] : [])), p => lookup.get(p));
    for (const task of tasks) {
      const bounds = ranges.get(task.path);
      if (bounds) Object.assign(task, bounds);
      task.blockers = task.blockers.map(b => {
        const source = lookup.get(b.target);
        const supply = source && scheduleEvent(source)?.supply;
        if (b.end === undefined && supply !== undefined && !source?.issue && (targets.has(b.target) || ranges.has(b.target)))
          return { ...b, end: supply, issue: undefined };
        return b;
      });
    }
    const bars = action.mode === "schedule" ? pair.preserveDuration !== false : action.mode === "bars";
    const rule = action.exact ? "exactAlignment" : pair.calculationRule ?? "resolveConflictsOnly";
    const pins = pinStarts(saved, lookup, targets, { bars, rule, milestones }, messages);
    problem ||= pins.problem ?? "";
    const plan = review({ ...project, inputsForReview: () => ({ ...inputs, bindings: live }) }, pair,
      { bars, rule, milestones }, scope(tasks, targets, milestones));
    first ??= plan;
    signatures.push(plan.signature);
    problem ||= plan.problem;
    if (pins.bounds?.size)
      problem ||= verifyPins(plan, pins.bounds, pins.savedByPath);
    if (!validationOnly) {
      messages.push([pair.name || "Legacy", bars ? modes.bars : modes.starts,
        rule === "exactAlignment" ? "Exact alignment" : rule === "preserveBuffer" ? "Preserve existing buffer" : "Resolve conflicts only"].join(" · "));
      for (const r of plan.results) {
        if (!r.task.children?.length && (targets.has(r.task.path) || r.limits.length || r.after.start !== r.task.start || r.after.end !== r.task.end)) {
          const times = sides.flatMap(side => r.after[side] === undefined ? [] : [formatWallTime(r.after[side])]);
          messages.push(r.task.path + " · " + (times.join(" – ") || "Undated"));
        }
        if (r.skipped || r.warnings.length) messages.push([r.task.path, r.reason, ...r.warnings].join(" · "));
        if (r.task.children?.length && r.after.end !== undefined) messages.push(r.task.path + " derived finish " + formatWallTime(r.after.end));
      }
    }
    for (const field of plan.fields) {
      const key = JSON.stringify([field.path, field.key]);
      const requested = overlay.get(key);
      if (requested && lookup.get(field.path)?.movedBar) problem = "Group movement conflicts with the dragged bar";
      overlay.set(key, requested ? { ...field, before: requested.before, reason: "Direct " + requested.value + " → " + field.reason } : field);
    }
    for (const field of overlay.values()) {
      const key = JSON.stringify([field.path, field.key.toLowerCase()]);
      const prior = writes.get(key);
      if (prior && (prior.key !== field.key || prior.value !== field.value || prior.before !== field.before))
        problem = "Conflicting changes · " + field.path + " / " + field.key;
      writes.set(key, Object.freeze(field));
    }
  }
  if (!first) throw Error("Missing Schedule");
  const fields = Object.freeze([...writes.values()].filter(f => f.before !== f.value));
  const paths = Object.freeze([...new Set(fields.map(f => f.path))].sort());
  let description = "";
  if (!validationOnly) {
    const hidden = new Set(fields.filter(f => f.hidden).map(f => f.path)).size;
    for (const f of writes.values()) messages.push(f.path + " · " + f.key + " " + (f.value ?? "clear") + " · " + f.reason);
    description = [problem, paths.length + " affected · " + hidden + " hidden", ...messages].filter(Boolean).join("\n");
  }
  return Object.freeze({ fields, paths, bindings: Object.freeze(bindings), pair: first.pair, options: first.options,
    problem, signature: JSON.stringify([signatures, fields]), description,
    replay: (fresh: PreviewProject, verify = false) => editPlan(fresh, intent, action, verify) });
}
