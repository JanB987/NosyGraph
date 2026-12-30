import { scheduleEvent } from "./schedule";

export interface Child {
  path: string;
  sources: string[];
  issue?: string;
}
export interface Bounds {
  start?: number;
  end?: number;
  issue?: string;
}

export function summarize(children: Child[], lookup: (path: string) => Bounds | undefined): Bounds {
  let start: number | undefined, end: number | undefined;
  const issues = new Set<string>();
  for (const child of children) {
    const dates = lookup(child.path);
    const issue = child.issue || (!dates ? "Missing child" : dates.issue);
    if (issue) issues.add(child.path + " via " + child.sources.join(", ") + " · " + issue);
    if (!dates || child.issue || dates.issue) continue;
    const event = scheduleEvent(dates);
    if (!event || event.kind === "node") continue;
    start = Math.min(start ?? Infinity, event.receive);
    end = Math.max(end ?? -Infinity, event.supply);
  }
  return { start, end, issue: [...issues].join("; ") };
}

export function summaries(edges: Map<string, Child[]>, saved: (path: string) => Bounds | undefined) {
  const ranges = new Map<string, Bounds>();
  const visiting = new Set<string>();
  function visit(path: string): Bounds | undefined {
    const children = edges.get(path);
    if (!children) return saved(path);
    if (ranges.has(path)) return ranges.get(path);
    if (visiting.has(path)) return { issue: "Hierarchy cycle at " + path };
    visiting.add(path);
    const result = summarize(children, visit);
    visiting.delete(path);
    ranges.set(path, result);
    return result;
  }
  for (const path of edges.keys()) visit(path);
  return ranges;
}
