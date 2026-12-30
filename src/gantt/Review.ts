import type { TFile } from "obsidian";
import { sides, type Binding } from "./DateChanges";
import { forward, type Options, type Task } from "./Forward";
import { boundaryTime, DAY, formatWallTime, parseWallTime, scheduleEvent } from "./schedule";
import type { Schedule } from "./Schedules";

export interface PreviewProject {
  visibleGrip?(grip: import("./DateChanges").Grip): boolean;
  editSettings?: import("./EditAction").EditSettings & { includeMilestones?: boolean };
  schedules: Schedule[];
  warnings: string[];
  snapshot(pair: Schedule): Task[];
  inputsForReview(pair: Schedule, tasks: Task[]): {
    bindings: { path: string; file: TFile; binding: Binding }[];
    config: unknown;
  };
}

export interface Field {
  path: string;
  key: string;
  before: string;
  value: string;
  hidden: boolean;
  reason: string;
}

export function review(project: PreviewProject, pair: Schedule, options: Options, tasks = project.snapshot(pair)) {
  const results = forward(tasks, options);
  const { bindings, config } = project.inputsForReview(pair, tasks);
  const byPath = new Map(bindings.map(item => [item.path, item]));
  const changes = new Map<string, Readonly<Field>>();
  let problem = "";
  for (const { task, after, reason, skipped, simulated } of results) {
    if (options.trial || skipped || simulated || task.children?.length || task.issue) continue;
    const event = scheduleEvent(task);
    if (!event || event.kind === "node" || (!options.milestones && event.kind === "marker")) continue;
    const { path } = task;
    const item = byPath.get(path);
    for (const side of sides) {
      const next = after[side];
      const field = item?.binding[side];
      const collapsed = side === "end" && field?.date?.dateOnly && after.start === next && task.start !== next;
      if (next === task[side] && !collapsed) continue;
      if (!item || item.file.extension !== "md" || item.binding.issue || !field?.date ||
          typeof field.raw !== "string" || next === undefined || boundaryTime(field.date, side) !== task[side] ||
          item.binding.start.key.toLowerCase() === item.binding.end.key.toLowerCase() ||
          (after.start !== undefined && after.end !== undefined && after.start > after.end)) {
        problem = "Unsafe mapping or range in " + path;
        continue;
      }
      // An exclusive midnight cannot encode a zero-hour bar as an inclusive day.
      const day = field.date.dateOnly && next % DAY === 0 && (side === "start" || after.start !== next);
      const time = day && side === "end" ? next - DAY : next;
      const value = formatWallTime(time).slice(0, day ? 10 : field.raw.length === 16 && !(time % 60) ? 16 : 19);
      const parsed = parseWallTime(value);
      const id = JSON.stringify([path, field.key]);
      const prior = changes.get(id);
      if (!parsed || boundaryTime(parsed, side) !== next || (prior && prior.value !== value))
        problem = "Conflicting or invalid date in " + path + " / " + field.key;
      changes.set(id, Object.freeze({ path, key: field.key, before: field.raw, value, hidden: !!task.hidden, reason }));
    }
  }
  const fields = Object.freeze([...changes.values()]);
  const signature = JSON.stringify([project.schedules, project.warnings, pair, options, config, results,
    bindings.map(({ path, binding: b }) => [path, b.mapping, b.start.raw, b.end.raw, b.issue]), fields]);
  const originals = Object.freeze(bindings.map(({ path, file, binding }) => Object.freeze({
    path, file, binding: Object.freeze({ ...binding, start: Object.freeze(binding.start), end: Object.freeze(binding.end) })
  })));
  return Object.freeze({ fields, results, problem, signature, bindings: originals, pair: Object.freeze({ ...pair }),
    options: Object.freeze({ ...options }), paths: Object.freeze([...new Set(fields.map(f => f.path))].sort()) });
}

export type Review = ReturnType<typeof review>;
