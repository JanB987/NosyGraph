import { describeTime, HOUR, scheduleEvent } from "./schedule";

export interface Blocker {
  target: string;
  sources: string[];
  start?: number;
  end?: number;
  issue?: string;
}

function duration(seconds: number) {
  return seconds % HOUR === 0 ? seconds / HOUR + " h"
    : seconds % 60 === 0 ? seconds / 60 + " min" : seconds + " s";
}

export function earliestStart(owner: string, saved: { start?: number; end?: number }, blockers: Blocker[]) {
  if (!blockers.length) return;
  const issues: string[] = [];
  let bound: number | undefined;
  for (const b of blockers) {
    if (b.issue || b.end === undefined) issues.push(b.issue ?? "Waiting for " + b.target + " end");
    else if (bound === undefined || b.end > bound) bound = b.end;
  }
  const limits = blockers.filter(b => bound !== undefined && !b.issue && b.end === bound).map(b => b.target);
  const conflicts: string[] = [];
  let boundary = "";
  if (bound !== undefined) {
    boundary = (issues.length ? "Lower bound " : "Earliest start ") + describeTime(bound).replace(/:00$/, "");
    const event = scheduleEvent(saved);
    if (event?.receive !== undefined && event.receive < bound) {
      const action = event.kind === "marker" && event.side === "finish" ? "Finishes " : "Starts ";
      conflicts.push(action + (issues.length ? "at least " : "") + duration(bound - event.receive) + " too early");
    }
    if (event?.kind === "bar" && event.supply < bound) conflicts.push("Impossible finish");
  }
  const warning = !!(issues.length || conflicts.length);
  const summary = [...issues, ...conflicts, boundary].filter(Boolean).join(" · ");
  const compact = [issues[0], ...conflicts, boundary].filter(Boolean).join(" · ");
  const details = [owner, summary, limits.length && "Set by " + limits.join(", "),
    ...blockers.map(b => b.target + " via " + b.sources.join(", ") +
      (b.end === undefined ? "" : " · " + describeTime(b.end)))].filter(Boolean).join("\n");
  return { warning, text: (warning ? "⚠ " : "") + compact, details, limits,
    earliest: issues.length ? undefined : bound, bound };
}
