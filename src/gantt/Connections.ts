import { GraphRenderVisibilityPolicy } from "../graph-application/GraphRenderVisibilityPolicy";
import { resolveAppearance } from "../ConnectionAppearance";
import { scheduleEvent } from "./schedule";
import { Menu } from "obsidian";
import type { O3LinkType } from "../O3LinkType";
import type { ProjectRow } from "./LensRows";
import type { Row } from "./Timeline";

export interface Connection {
  schedule?: string;
  definitionId: string;
  property: string;
  owner: string;
  linked: string;
  source: string;
  dependent: string;
  pointer: O3LinkType["pointerDirection"];
  definition?: O3LinkType;
  color?: string;
  thickness?: number;
  remove?: () => void;
}

function rank(row: ProjectRow, candidate: ProjectRow) {
  let shared = 0;
  while (shared < row.branch.length && shared < candidate.branch.length) {
    const a = row.branch[shared], b = candidate.branch[shared];
    if (a.path !== b.path || a.definition.definitionId !== b.definition.definitionId) break;
    shared++;
  }
  return shared ? shared + 1 : Number(!candidate.branch.length);
}

function counterpart(row: ProjectRow, candidates: ProjectRow[]) {
  let best: ProjectRow | undefined;
  let score = -1;
  for (const candidate of candidates) {
    const shared = rank(row, candidate);
    const exact = row.branch.length === candidate.branch.length &&
      (!row.branch.length || shared === row.branch.length + 1);
    const ancestor = row.branch[candidate.branch.length]?.path === candidate.path &&
      (!candidate.branch.length || shared === candidate.branch.length + 1);
    const child = candidate.branch[row.branch.length]?.path === row.path &&
      (!row.branch.length || shared === row.branch.length + 1);
    const value = exact ? Infinity : ancestor || child ? Math.max(shared, 1) + 0.5 : shared;
    if (value > score) {
      best = candidate;
      score = value;
    } else if (value === score) best = undefined;
  }
  return best;
}

function correspondingSchedules(dependent: ProjectRow, source: ProjectRow) {
  const ids = (row: ProjectRow) => new Set(row.lanes?.map(lane => lane.schedule) ?? [""]);
  const available = ids(source);
  return [...ids(dependent)].filter(id => available.has(id));
}

// Discovery can start at either endpoint. Only the stored owner is the dependent.
export function projectConnections(rows: ProjectRow[], definitions: O3LinkType[],
  discover: (row: ProjectRow, definition: O3LinkType, property: string, direction: "incoming" | "outgoing") => string[]) {
  const copies = new Map<string, ProjectRow[]>();
  for (const row of rows) {
    const group = copies.get(row.path) ?? [];
    group.push(row);
    copies.set(row.path, group);
  }
  const seen = new Set<string>();
  const policy = new GraphRenderVisibilityPolicy();
  for (const def of definitions) {
    const blocked = def.ganttRole === "blockedAnd";
    if (blocked ? !def.isValid || !def.isSupportedLinkType : !policy.allowsOrdinaryConnection(def)) continue;
    for (const [path, [row]] of copies) for (const property of def.properties) {
      for (const direction of ["incoming", "outgoing"] as const) {
        if (def.linkDiscoveryDirection !== "both" && def.linkDiscoveryDirection !== direction) continue;
        for (const other of discover(row, def, property, direction)) {
          const [owner, linked] = direction === "incoming" ? [other, path] : [path, other];
          const key = JSON.stringify([def.definitionId, property, owner, linked]);
          const sources = copies.get(linked);
          if (!sources || owner === linked || seen.has(key)) continue;
          seen.add(key);
          for (const dependent of copies.get(owner) ?? []) {
            const source = !blocked ? counterpart(dependent, sources) : sources.reduce((best, next) => rank(dependent, next) > rank(dependent, best) ? next : best);
            if (!source) continue;
            const lanes = correspondingSchedules(dependent, source);
            for (const schedule of lanes) (dependent.connections ??= []).push({ owner, linked, property, schedule, definitionId: def.definitionId,
              source: source.occurrence, dependent: dependent.occurrence, pointer: def.pointerDirection,
              definition: def, color: def.linkLineColor, thickness: def.linkLineThickness });
          }
        }
      }
    }
  }
}

export function objectRange(row: Row, now: number) {
  const event = scheduleEvent(row);
  if (!event) return;
  if (event.kind === "node") {
    const time = row.ancestorMidpoint ?? now;
    return { kind: "node", start: time, end: time } as const;
  }
  return { kind: event.kind, start: event.receive, end: event.supply,
    side: event.kind === "marker" ? event.side : undefined } as const;
}

export interface ObjectAnchor {
  schedule?: string;
  occurrence: string;
  path: string;
  element: HTMLElement;
}

export function connectionLayer(sheet: HTMLElement, labelWidth: number, anchors: Map<string, ObjectAnchor>, edges: Connection[]) {
  const svg = sheet.createSvg("svg", { cls: "ngt-connections" });
  svg.style.left = labelWidth + "px";
  const lanes = new Map<string, number>();
  const paths = edges.flatMap(edge => {
    const a = anchors.get(edge.source), b = anchors.get(edge.dependent);
    if (!a || !b) return [];
    const pair = JSON.stringify([edge.source, edge.dependent].sort());
    const lane = lanes.get(pair) ?? 0;
    lanes.set(pair, lane + 1);
    const style = () => resolveAppearance(edge.definition ?? { linkLineColor: edge.color, linkLineThickness: edge.thickness });
    const initial = style();
    let width = initial.thickness ?? 2;
    const path = svg.createSvg("path", { attr: { fill: "none", "stroke-width": width } });
    const setWidth = (next: number) => {
      if (width !== next) path.setAttribute("stroke-width", String(next));
      width = next;
    };
    const arrow = edge.pointer === "none" ? undefined : svg.createSvg("path");
    const remove = edge.remove;
    const hit = remove && svg.createSvg("path", { cls: "ngt-edge-hit",
      attr: { fill: "none", stroke: "transparent", "stroke-width": 9 } });
    if (hit && remove) {
      hit.onpointerdown = event => event.stopPropagation();
      hit.onclick = hit.oncontextmenu = event => {
        event.preventDefault();
        event.stopPropagation();
        const menu = new Menu();
        menu.addItem(item => item.setTitle("Remove link").onClick(remove));
        menu.showAtMouseEvent(event);
      };
    }
    return [{ style, setWidth, a, b, path, arrow, hit, lane, incoming: edge.pointer === "incoming" }];
  });
  return () => {
    // Measure border boxes after badge layout. Transforms include the diamond
    // tips, but captions and pseudo-element hit areas do not enlarge the box.
    const origin = svg.getBoundingClientRect();
    const bounds = new Map<ObjectAnchor, DOMRect>();
    for (const { a, b } of paths) {
      if (!bounds.has(a)) bounds.set(a, a.element.getBoundingClientRect());
      if (!bounds.has(b)) bounds.set(b, b.element.getBoundingClientRect());
    }
    for (const { style, setWidth, a, b, path, arrow, hit, lane, incoming } of paths) {
      const { color = "var(--text-muted)", thickness = 2, opacity = 1, dash, head } = style();
      path.setAttribute("stroke", color);
      setWidth(thickness);
      path.setAttribute("stroke-dasharray", dash?.join(" ") || "none");
      path.setAttribute("opacity", String(opacity));
      arrow?.setAttribute("opacity", String(opacity));
      arrow?.setAttribute("fill", color);
      const source = bounds.get(a)!, target = bounds.get(b)!;
      const x1 = source.right - origin.left, x2 = target.left - origin.left;
      const y1 = source.top - origin.top + source.height / 2;
      const y2 = target.top - origin.top + target.height / 2;
      const offset = Math.ceil(lane / 2) * (lane % 2 ? 14 : -14);
      const turn = (x1 + x2) / 2 + offset;
      // Keep a horizontal lead at each side. If the gap is too small,
      // double back between the rows, outside both endpoint outlines.
      const lead = 14 + lane * 12;
      const mid = (y1 + y2) / 2;
      const room = Math.max(0, Math.abs(y2 - y1) / 2 - 16);
      const cross = mid + Math.max(-room, Math.min(room, offset));
      const points = turn >= x1 + 12 && turn <= x2 - 12
        ? [turn, y1, turn, y2]
        : [x1 + lead, y1, x1 + lead, cross, x2 - lead, cross, x2 - lead, y2];
      const d = "M" + x1 + " " + y1 + " L" + [...points, x2, y2].join(" ");
      path.setAttribute("d", d);
      hit?.setAttribute("d", d);
      const [x, y, dx] = incoming ? [x2, y2, -8] : [x1, y1, 8];
      arrow?.setAttribute("d", "M" + x + " " + y + " l" + dx * head + " " + -5 * head + " v" + 10 * head + " Z");
    }
  };
}
