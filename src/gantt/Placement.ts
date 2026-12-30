import { objectRange, type Connection } from "./Connections";
import type { Row } from "./Timeline";

// Iterative Kosaraju traversal. The resulting cycle groups are in dependency order.
function collapse(next: Set<number>[], prev: Set<number>[]) {
  const seen = new Set<number>(), order: number[] = [];
  for (const root of next.keys()) {
    const stack = [root];
    while (stack.length) {
      const i = stack.pop()!;
      if (i < 0) order.push(~i);
      else if (!seen.has(i)) {
        seen.add(i);
        stack.push(~i);
        for (const j of next[i]) stack.push(j);
      }
    }
  }
  const groups: number[][] = [];
  for (const root of order.reverse()) {
    if (!seen.delete(root)) continue;
    const group = [root];
    for (const i of group) for (const j of prev[i]) if (seen.delete(j)) group.push(j);
    groups.push(group);
  }
  return groups;
}

export function placedRanges(rows: Row[], edges: Pick<Connection, "source" | "dependent">[], now: number, rate: number, spacing = 48) {
  const ranges = rows.map(row => objectRange(row, now));
  if (!edges.length) return ranges;
  const ids = new Map(rows.map((r, i) => [r.occurrence ?? r.path, i]));
  const next = rows.map(() => new Set<number>()), prev = rows.map(() => new Set<number>());
  const lower = rows.map(() => -Infinity), upper = rows.map((): number[] => []);
  for (const edge of edges) {
    const a = ids.get(edge.source), b = ids.get(edge.dependent);
    if (a === undefined || b === undefined) continue;
    const start = ranges[a], end = ranges[b];
    if (!start || !end) continue;
    if (start.kind !== "node") lower[b] = Math.max(lower[b], start.end);
    else if (end.kind !== "node") upper[a].push(end.start);
    else {
      next[a].add(b);
      prev[b].add(a);
    }
  }

  const groups = collapse(next, prev);
  const owner = new Map<number, number>();
  const cols = groups.map((members, index) => {
    let left = -Infinity, right = Infinity;
    for (const i of members) {
      owner.set(i, index);
      left = Math.max(left, lower[i]);
      for (const limit of upper[i]) right = Math.min(right, limit);
    }
    return { members, left, right, incoming: new Set<number>(), outgoing: new Set<number>(),
      depth: 0, earliest: -Infinity, latest: Infinity, position: 0 };
  });
  for (const [i, col] of cols.entries()) for (const member of col.members) {
    for (const child of next[member]) {
      const j = owner.get(child)!;
      if (i === j) continue;
      col.outgoing.add(j);
      cols[j].incoming.add(i);
      cols[j].depth = Math.max(cols[j].depth, col.depth + 1);
    }
  }

  function ancestors(i: number) {
    const result = new Set<number>();
    let parent = rows[i].parentOccurrence;
    while (parent !== undefined) {
      const index = ids.get(parent);
      if (index === undefined || result.has(index)) break;
      result.add(index);
      parent = rows[index].parentOccurrence;
    }
    return result;
  }

  const visited = new Set<number>();
  for (const [root, first] of cols.entries()) {
    if (visited.has(root) || ranges[first.members[0]]?.kind !== "node") continue;
    const component = [root];
    visited.add(root);
    for (const i of component) {
      for (const j of [...cols[i].incoming, ...cols[i].outgoing]) if (!visited.has(j)) {
        visited.add(j);
        component.push(j);
      }
    }
    const ordered = component.sort((a, b) => a - b).map(i => cols[i]);
    const reverse = ordered.slice().reverse();
    const members = ordered.flatMap(c => c.members);
    if (members.length === 1 && first.left === -Infinity && first.right === Infinity) continue;
    const common = ancestors(members[0]);
    for (const i of members) {
      if (!common.size) break;
      const parents = ancestors(i);
      for (const p of common) if (!parents.has(p)) common.delete(p);
    }
    let center = now;
    for (const p of common) {
      const { start, end } = rows[p];
      if (start !== undefined && end !== undefined) {
        center = (start + end) / 2;
        break;
      }
    }

    // Convert display spacing to axis units only for the current render.
    const normal = spacing / rate;
    const depth = ordered.reduce((max, c) => Math.max(max, c.depth), 0);
    function bounds(step: number) {
      for (const c of ordered) {
        c.earliest = c.left + step;
        for (const i of c.incoming) c.earliest = Math.max(c.earliest, cols[i].earliest + step);
      }
      for (const c of reverse) {
        c.latest = c.right - step;
        for (const i of c.outgoing) c.latest = Math.min(c.latest, cols[i].latest - step);
      }
      return ordered.every(c => c.earliest <= c.latest);
    }
    let step = normal;
    if (!bounds(step)) {
      // Ignore only conflicting downstream limits, retaining forward constraints.
      bounds(0);
      for (const c of ordered) if (c.right <= c.earliest) {
        c.right = Infinity;
        for (const i of c.members) for (const limit of upper[i]) {
          if (limit > c.earliest) c.right = Math.min(c.right, limit);
        }
      }
      let low = 0, high = normal;
      for (let k = 0; k < 32; k++) {
        const mid = (low + high) / 2;
        if (bounds(mid)) low = mid;
        else high = mid;
      }
      step = low;
      bounds(step);
    }
    for (const c of ordered) {
      const target = Number.isFinite(c.earliest)
        ? Number.isFinite(c.latest) ? (c.earliest + c.latest) / 2 : c.earliest
        : Number.isFinite(c.latest) ? c.latest : center + (c.depth - depth / 2) * step;
      c.position = target;
      for (const i of c.incoming) c.position = Math.max(c.position, cols[i].position + step);
      for (const i of c.members) ranges[i] = { kind: "node", start: c.position, end: c.position };
    }
  }
  return ranges;
}
