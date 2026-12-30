import type { O3GraphState, O3GraphRuntimeNodeSnapshot as Snapshot } from "./O3GraphState";

type Data = Record<string, unknown>;
export type GraphEdit = {
  reason: string;
  badge?: { nodeId: string; property: string; expanded: boolean; chain?: string[] };
  chainValidation?: boolean;
  geometryOnly?: boolean;
  current?: () => boolean;
  persistent?: (content: string) => boolean;
};

const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const record = (value: unknown): Data => value && typeof value === "object" ? value as Data : {};

function indexed(items: unknown, key: string): Data {
  const result: Data = Object.create(null) as Data;
  for (const item of (items ?? []) as Data[]) {
    const id = key === "snapshots" ? String(item.nodeId)
      : JSON.stringify([item.originNodeId, item.graphPath, item.linkTypeId]);
    if (id in result) throw Error("Ambiguous graph instance " + id);
    result[id] = item;
  }
  return result;
}

// Only fields changed in this view participate. Nested lists are keyed within
// their parent so equal note paths in sibling Lenses never share a delta.
function patch(before: unknown, after: unknown, disk: unknown, edit: GraphEdit, key = ""): unknown {
  if (equal(before, after)) return disk;
  if (key === "snapshots" || (key === "embeddedGraphs" && [before, after, disk].some(Array.isArray))) {
    const values = Object.values(record(patch(indexed(before, key), indexed(after, key), indexed(disk, key), edit)));
    return values.length ? values : undefined;
  }
  if (edit.chainValidation && before !== undefined && disk === undefined)
    throw Error("Chain instance no longer exists");
  if (before !== undefined && disk === undefined) return undefined;
  if (after === undefined && key !== "embeddedGraphs" && key !== "badges") return undefined;
  if (Array.isArray(after) || (after !== undefined && (after === null || typeof after !== "object"))) return after;
  const a = record(before), b = record(after), result = { ...record(disk) };
  if (edit.chainValidation && ((a.expanded && !result.expanded) || (a.nodeId
    && (result.path !== a.path || !equal(result.origin, a.origin))))) throw Error("Changed chain instance");
  if (edit.geometryOnly && b.originNodeId && !disk) return undefined;
  // A stale open must not replace an already open occurrence's geometry
  // or snapshots. The same check runs against the atomic callback data.
  if (edit.reason === "lens-state" && before === undefined && b.linkTypeId
    && b.expanded === true && result.expanded === true && result.originNodeId === b.originNodeId
    && result.graphPath === b.graphPath && result.linkTypeId === b.linkTypeId) return disk;
  for (const field of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (field === "__proto__") continue;
    if (edit.geometryOnly && field === "snapshots") continue;
    if (edit.chainValidation && key === "badges" && a[field] !== b[field]
      && (result[field] ?? "collapsed") !== (a[field] ?? "collapsed")) throw Error("Changed chain badge");
    const value = patch(a[field], b[field], result[field], edit, field);
    if (value === undefined) delete result[field];
    else result[field] = value;
  }
  return Object.keys(result).length || key !== "embeddedGraphs" ? result : undefined;
}

export function captureGraph(state: O3GraphState) {
  return { data: JSON.parse(JSON.stringify(state.toPersistedState())) as Data, nodes: state.toRuntimeNodeSnapshots() };
}
type Capture = ReturnType<typeof captureGraph>;

function byInstance(nodes: Snapshot[]) {
  const map = new Map(nodes.map(node => [node.nodeId, node]));
  if (map.size !== nodes.length) throw Error("Ambiguous graph node identity");
  return map;
}

export function mergeGraph(before: Capture, after: Capture, latest: O3GraphState, raw: Data, edit: GraphEdit): Data {
  const result = { ...raw };
  const fields = edit.reason === "graph-settings" ? ["settings"]
    : edit.reason === "link-type-menu" ? ["ui"] : ["embeddedGraphs"];
  for (const key of fields) {
    // Clearing the last layout must leave legacy styles and extensions intact.
    const value = key === "settings" && before.data[key] && !after.data[key]
      ? patch(before.data[key], {}, raw[key], edit, key)
      : patch(before.data[key], after.data[key], raw[key], edit, key);
    if (value === undefined) delete result[key];
    else result[key] = value;
  }
  if (edit.reason === "graph-settings" || edit.reason === "link-type-menu" || edit.reason === "lens-state") return result;
  const base = byInstance(before.nodes), next = byInstance(after.nodes);
  const live = byInstance(latest.toRuntimeNodeSnapshots());
  if (edit.badge?.chain) {
    for (const id of edit.badge.chain) {
      const old = base.get(id), disk = live.get(id);
      if (old && (!disk || old.path !== disk.path || !equal(old.origin, disk.origin)
        || old.badges[edit.badge.property] !== disk.badges[edit.badge.property]))
        throw Error("Chain source changed " + id);
    }
  }
  const structural = edit.reason === "badge-expansion" || edit.reason === "note-truth-reconciliation";
  for (const [id, old] of base) {
    const current = live.get(id), local = next.get(id);
    if (!current || current.path !== old.path) continue;
    if (!local) {
      if (structural && equal(old.origin, current.origin)) live.delete(id);
      continue;
    }
    if (edit.reason === "node-position") {
      for (const field of ["x", "y", "pinned"] as const) {
        if (old[field] !== local[field]) Object.assign(current, { [field]: local[field] });
      }
    }
    if (!structural) continue;
    if (!equal(old.origin, local.origin)) current.origin = local.origin;
    if (!edit.badge) {
      for (const [property, status] of Object.entries(local.badges)) {
        if ((old.badges[property] ?? "collapsed") !== status) current.badges[property] = status;
      }
    }
  }
  // A rename keeps its persisted note ID even when its runtime path changes.
  if (edit.reason === "node-position") {
    const notes = record(raw.notes);
    for (const [id, note] of Object.entries(record(before.data.notes))) {
      const path = record(record(after.data.notes)[id]).path;
      if (path && path !== record(note).path && record(notes[id]).path === record(note).path) {
        result.notes = patch(before.data.notes, after.data.notes, raw.notes, edit);
        return result;
      }
    }
  }
  for (const [id, local] of next) {
    if (!base.has(id) && !live.has(id) && (structural || local.origin.kind !== "expansion")) live.set(id, local);
  }
  if (edit.badge) {
    const { nodeId, property, expanded } = edit.badge;
    for (const id of edit.badge.chain ?? [nodeId]) {
      const source = live.get(id);
      if (!source || source.path !== next.get(id)?.path || (edit.badge.chain
        && !equal(source.origin, next.get(id)?.origin))) throw Error("Missing or changed badge source " + id);
      source.badges[property] = expanded ? "expanded" : "collapsed";
    }
  }
  // Allocate new file/node IDs against the atomic document, never a stale tab.
  const prior = latest.toRuntimeNodeSnapshots();
  if (!equal([...live.values()], prior)) {
    const unchanged = new Set(prior.filter(node => equal(node, live.get(node.nodeId))).map(node => node.nodeId));
    latest.migrateToCurrentLayout([...live.values()]);
    const saved = latest.toPersistedState();
    for (const key of ["notes", "nodes"]) {
      result[key] = Object.fromEntries(Object.entries(record(saved[key])).map(([id, value]) => {
        const previous = record(record(raw[key])[id]);
        const runtimeId = latest.state.nodes?.[id]?.runtimeId;
        if (key === "nodes" && runtimeId && unchanged.has(runtimeId) && record(raw.nodes)[id]) return [id, previous];
        const merged = { ...previous, ...record(value) };
        if (key === "nodes") {
          const badges = record(record(value).badges);
          const spelling = Object.keys({
            ...record(record(record(after.data.nodes)[id]).badges), ...record(previous.badges)
          });
          if (Object.keys(badges).length) merged.badges = Object.fromEntries(Object.entries(badges)
            .map(([name, status]) => [spelling.find(s => s.toLowerCase() === name) ?? name, status]));
          else delete merged.badges;
        }
        return [id, merged];
      }));
    }
  }
  return result;
}
