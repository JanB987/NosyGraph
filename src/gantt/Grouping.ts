import type { timelineLayout } from "./Timeline";

import type { GroupHeading, GroupLevel } from "./GroupMembership";

type ParentOrder = { key: string; ids: string[]; manual: boolean };
export type Rule = { by: string; order: "original" | "asc" | "desc" | "manual"; parents?: ParentOrder[] };
type Line = ReturnType<typeof timelineLayout>["lines"][number] & { placement?: string };
type Heading = { key: string; by: string; text: string; depth: number; group?: GroupHeading };
const validBy = (by: unknown): by is string => typeof by === "string" &&
  (by === "Task" || by === "Schedule" || /^Group:.+\.md$/i.test(by) && by.startsWith("Group:"));

export function readGrouping(value: unknown): Rule[] {
  const rules: Rule[] = [];
  if (Array.isArray(value)) for (const entry of value as unknown[]) {
    if (!entry || typeof entry !== "object" || !("by" in entry) || !("order" in entry)) continue;
    const { by, order } = entry;
    if (!validBy(by) || rules.some(r => r.by === by) ||
      !(order === "original" || order === "asc" || order === "desc" || order === "manual")) continue;
    const rule: Rule = { by, order };
    if ("parents" in entry) {
      if (!Array.isArray(entry.parents)) continue;
      const parents = new Map<string, ParentOrder>();
      for (const item of entry.parents as unknown[]) {
        if (!item || typeof item !== "object" || !("key" in item) || typeof item.key !== "string" ||
          !("manual" in item) || typeof item.manual !== "boolean" || !("ids" in item) || !Array.isArray(item.ids) ||
          !item.ids.every(id => typeof id === "string") || new Set(item.ids).size !== item.ids.length) continue;
        try {
          const path: unknown = JSON.parse(item.key);
          if (Array.isArray(path) && path.length % 2 === 0 && path.every((v,i) => i % 2 ? typeof v === "string" : validBy(v)))
            parents.set(item.key, { key: item.key, ids: [...item.ids] as string[], manual: item.manual });
        } catch { /* Invalid parent path. */ }
      }
      if (parents.size !== entry.parents.length) continue;
      rule.parents = [...parents.values()];
    }
    rules.push(rule);
  }
  return rules;
}

export function reorder(rules: Rule[], siblings: Group[], from: string, to: string) {
  const a = siblings.findIndex(g => g.key === from), b = siblings.findIndex(g => g.key === to);
  if (a < 0 || b < 0 || a === b) return;
  const paths = siblings.map(g => JSON.parse(g.key) as string[]);
  const key = JSON.stringify(paths[a].slice(0, -2));
  if (paths.some(path => JSON.stringify(path.slice(0, -2)) !== key || path[path.length - 2] !== paths[a][paths[a].length - 2])) return;
  const ids = paths.map(path => path[path.length - 1]);
  ids.splice(b, 0, ...ids.splice(a, 1));
  return rules.map(rule => {
    if (rule.by !== siblings[a].by) return rule;
    const parents = rule.parents ?? [];
    const retained = parents.find(p => p.key === key)?.ids.filter(id => !ids.includes(id)) ?? [];
    return { ...rule, parents: [...parents.filter(p => p.key !== key), { key, ids: [...ids, ...retained], manual: true }] };
  });
}

export function groupLines(lines: Line[], rules: Rule[], parent: string[] = []): (Line & { headings: Heading[] })[] {
  const [rule, ...rest] = rules;
  if (!rule) return lines.map(line => ({ ...line, headings: [] }));
  const buckets = new Map<string, { text: string; members: Line[]; group?: GroupHeading }>();
  for (const line of lines) {
    const { row, lane } = line;
    const task = rule.by === "Task";
    const choices = rule.by.startsWith("Group:") ? row.groups?.get(rule.by.slice(6)) : undefined;
    for (const group of choices?.length ? choices : [undefined]) {
      const key = group?.id ?? (task ? row.occurrence ?? row.path : rule.by === "Schedule" ? lane?.schedule ?? "" : "unassigned");
      const text = group?.name ?? (task ? row.file?.basename ?? row.path.replace(/\.md$/i, "") :
        rule.by === "Schedule" ? lane?.name || "Unconfigured" : "Unassigned");
      const bucket = buckets.get(key) ?? { text, members: [], group };
      bucket.members.push(line);
      buckets.set(key, bucket);
    }
  }
  const entries = [...buckets];
  const saved = rule.parents?.find(p => p.key === JSON.stringify(parent));
  const rank = new Map(saved?.ids.map((id,i) => [id,i]));
  entries.sort(([x,a], [y,b]) => {
    if (saved?.manual || rule.order === "manual") {
      const diff = (rank.get(x) ?? rank.size) - (rank.get(y) ?? rank.size);
      if (diff) return diff;
    }
    const last = Number(!!a.group?.unassigned) - Number(!!b.group?.unassigned);
    if (last) return last;
    if (!saved?.manual && (rule.order === "asc" || rule.order === "desc"))
      return a.text.localeCompare(b.text, undefined, { numeric: true, sensitivity: "base" }) * (rule.order === "asc" ? 1 : -1);
    return (a.group?.order ?? 0) - (b.group?.order ?? 0);
  });
  return entries.flatMap(([id, { text, members, group }]) => {
    const path = [...parent, rule.by, id];
    const children = groupLines(members, rest, path);
    if (!rest.length && path.some((v,i) => !(i % 2) && v.startsWith("Group:")))
      for (const child of children) child.placement = JSON.stringify(path);
    children[0].headings.unshift({ key: JSON.stringify(path), by: rule.by, text, depth: parent.length / 2, group });
    return children;
  });
}

export type Folds = Record<string, string[]>;
export const layoutKey = (rules: Rule[]) => JSON.stringify(rules.map(r => r.by));
export const foldField = (layout: string) => "folds:" + layout;
export function presentationFields(view: { folds?: Folds }) {
  return Object.keys(view).filter(field => field !== "folds").concat(Object.keys(view.folds ?? {}).map(foldField));
}

export function readFolds(value: unknown): Folds {
  const result: Folds = {};
  if (!value || typeof value !== "object" || Array.isArray(value)) return result;
  for (const [layout, paths] of Object.entries(value).sort(([a], [b]) => a.localeCompare(b))) {
    try {
      const criteria: unknown = JSON.parse(layout);
      if (!Array.isArray(criteria) || !criteria.length ||
          criteria.some(c => !validBy(c)) || new Set(criteria).size !== criteria.length || !Array.isArray(paths)) continue;
      result[layout] = [...new Set(paths.filter((path): path is string => {
        if (typeof path !== "string") return false;
        try {
          const parts: unknown = JSON.parse(path);
          return Array.isArray(parts) && parts.length > 0 && parts.length % 2 === 0 && parts.length <= criteria.length * 2 &&
            parts.every((part, i) => typeof part === "string" && (i % 2 === 1 || part === criteria[i / 2]));
        } catch { return false; }
      }))].sort();
    } catch { /* Ignore malformed historical presentation entries. */ }
  }
  return result;
}

export type Group = Heading & { members: Line[]; children: Group[] };
export function groups(lines: Line[], rules: Rule[]): Group[] {
  // Retain the existing ordering, but give each heading explicit ownership of all
  // descendant lanes, independent of whichever lane currently renders first.
  const roots: Group[] = [], stack: Group[] = [];
  for (const { headings, ...line } of groupLines(lines, rules)) {
    for (const heading of headings) {
      stack.length = heading.depth;
      const group: Group = { ...heading, members: [], children: [] };
      (stack.at(-1)?.children ?? roots).push(group);
      stack.push(group);
    }
    for (const group of stack) group.members.push(line);
  }
  return roots;
}

type Memory = Map<string, Group[]>;

function retain(tree: Group[], lines: Line[], rules: Rule[], memory: Memory, scope: string[]) {
  const context = lines[0]?.row.membership;
  if (!context?.linked.size) return;
  const key = JSON.stringify([context.owner.path, scope, layoutKey(rules), [...context.linked]]);
  const merge = (current: Group[], previous: Group[]) => {
    previous.forEach((old, i) => {
      if (!old.group || old.group.unassigned || old.group.missing || !context.linked.has(old.by.slice(6)) ||
        current.some(g => g.key === old.key) || !context.app.vault.getAbstractFileByPath(old.group.id)) return;
      current.splice(i, 0, { ...old, children: [], members: [] });
    });
    const first = current[0];
    if (first?.group && current.some(g => !g.members.length)) {
      const rule = rules.find(r => r.by === first.by);
      const parent = JSON.stringify((JSON.parse(first.key) as string[]).slice(0,-2));
      const saved = rule?.parents?.find(p => p.key === parent);
      const ranks = new Map(saved?.ids.map((id,i) => [id,i]));
      current.sort((a,b) => {
        if (saved?.manual || rule?.order === "manual") {
          const diff = (ranks.get(a.group!.id) ?? ranks.size) - (ranks.get(b.group!.id) ?? ranks.size);
          if (diff) return diff;
        }
        const last = Number(!!a.group?.unassigned) - Number(!!b.group?.unassigned);
        if (last || saved?.manual || (rule?.order !== "asc" && rule?.order !== "desc")) return last;
        return a.text.localeCompare(b.text, undefined, { numeric: true, sensitivity: "base" }) * (rule.order === "asc" ? 1 : -1);
      });
    }
    for (const item of current) merge(item.children, previous.find(g => g.key === item.key)?.children ?? []);
  };
  merge(tree, memory.get(key) ?? []);
  const snapshot = (nodes: Group[]): Group[] => nodes.map(node => ({ ...node, members: [],
    group: node.group && { ...node.group, relations: undefined }, children: snapshot(node.children) }));
  memory.set(key, snapshot(tree));
}

export function groupPresentation(lines: Line[], rules: Rule[], folds: Set<string>, memory?: Memory, scope: string[] = []) {
  const tree = groups(lines, rules);
  if (memory) retain(tree, lines, rules, memory, scope);
  const entries: ({ heading: Group; collapsed: boolean } | { line: Line })[] = [];
  const hidden = new Map<string, string>();
  const id = (line: Line) => JSON.stringify([line.row.occurrence ?? line.row.path, line.lane?.schedule ?? ""]);
  const visible = new Set<string>();
  const visit = (group: Group) => {
    const collapsed = folds.has(group.key);
    entries.push({ heading: group, collapsed });
    if (collapsed) for (const member of group.members) hidden.set(id(member), group.key);
    else if (group.children.length) group.children.forEach(visit);
    else for (const line of group.members) entries.push({ line });
  };
  if (rules.length) tree.forEach(visit);
  else lines.forEach(line => entries.push({ line }));
  for (const entry of entries) if ("line" in entry) visible.add(id(entry.line));
  for (const key of visible) hidden.delete(key);
  return { entries, hidden, tree, id };
}

export function groupSummaries(members: Line[]) {
  const summaries = new Map<string, { schedule: string; name: string; start?: number; end?: number; warnings: string[]; undated: number }>();
  const seen = new Set<string>();
  for (const { row, lane } of members) {
    const schedule = lane?.schedule ?? "";
    const key = JSON.stringify([row.occurrence ?? row.path, schedule]);
    if (seen.has(key)) continue;
    seen.add(key);
    const item = summaries.get(schedule) ?? { schedule, name: lane?.name || "Unconfigured", warnings: [], undated: 0 };
    summaries.set(schedule, item);
    if (row.warning) item.warnings.push(row.path + " · " + row.label);
    const { start, end } = row;
    if ((row.warning && !lane?.summary) || (lane?.summary && (start === undefined || end === undefined)) ||
        (start !== undefined && !Number.isFinite(start)) || (end !== undefined && !Number.isFinite(end)) ||
        (start !== undefined && end !== undefined && end < start)) { item.undated++; continue; }
    const from = start ?? end, to = end ?? start;
    if (from === undefined || to === undefined) { item.undated++; continue; }
    item.start = Math.min(item.start ?? from, from);
    item.end = Math.max(item.end ?? to, to);
  }
  return [...summaries.values()];
}

export function groupMenu(tools: HTMLElement, change: (rules: Rule[]) => void, fold?: (collapse: boolean) => void, types: () => GroupLevel[] = () => []) {
  const host = tools.createDiv("ngt-group");
  const button = host.createEl("button", { text: "Group" });
  const panel = host.createDiv("ngt-group-panel");
  const toggle = (open: boolean) => {
    panel.hidden = !open;
    button.setAttribute("aria-expanded", String(open));
  };
  toggle(false);
  button.onclick = () => toggle(panel.hidden);
  host.onkeydown = event => {
    if (event.key !== "Escape" || panel.hidden) return;
    event.preventDefault();
    event.stopPropagation();
    toggle(false);
    button.focus();
  };
  host.addEventListener("focusout", event => {
    if (event.relatedTarget && !host.contains(event.relatedTarget as Node)) toggle(false);
  });
  function render(rules: Rule[]) {
    button.textContent = rules.length ? "Group (" + rules.length + ")" : "Group";
    panel.empty();
    panel.createDiv({ text: "Levels from outermost to innermost" });
    const apply = (next: Rule[]) => {
      change(next);
      render(next);
      button.focus();
    };
    levelControls(panel, rules, types(), apply);
    if (rules.length) {
      panel.createEl("button", { text: "Collapse all" }).onclick = () => fold?.(true);
      panel.createEl("button", { text: "Expand all" }).onclick = () => fold?.(false);
    }
  }
  return render;
}

export function levelControls(panel: HTMLElement, rules: Rule[], types: Pick<GroupLevel, "id" | "name">[], apply: (next: Rule[]) => void) {
  const labels = new Map([["Task", "Task"], ["Schedule", "Schedule"]]);
  for (const type of types) labels.set("Group:" + type.id,
    types.some(t => t.id !== type.id && t.name === type.name) || ["Task","Schedule"].includes(type.name) ? type.id : type.name);
  if (types.length && !rules.some(rule => rule.by.startsWith("Group:")))
    panel.createDiv({ text: "Add an active level to group the current tasks." });
  const unused = [...labels.keys()].filter(by => !rules.some(rule => rule.by === by));
  rules.forEach((rule, index) => {
    const row = panel.createDiv("ngt-group-rule");
    const level = "Level " + (index + 1);
    const criterion = row.createEl("select", { attr: { "aria-label": level + " grouping" } });
    for (const by of [rule.by, ...unused]) criterion.createEl("option", { text: labels.get(by) ?? "Inactive - " + by.slice(6), attr: { value: by } });
    criterion.value = rule.by;
    const order = row.createEl("select", { attr: { "aria-label": level + " order" } });
    for (const [value, text] of Object.entries({ original: "Original", asc: "A → Z", desc: "Z → A", manual: "Manual" }))
      order.createEl("option", { text, attr: { value } });
    if (rule.order !== "manual" && rule.parents?.some(p => p.manual)) {
      order.createEl("option", { text: "Manual overrides", attr: { value: "mixed", disabled: "true" } });
      order.value = "mixed";
    } else order.value = rule.order;
    criterion.onchange = () => apply(rules.map((r,i) => i === index ? { by: criterion.value, order: "original" } : r));
    order.onchange = () => apply(readGrouping(rules.map((r,i) => i === index ? {
      ...r, order: order.value, ...(r.parents && { parents: r.parents.map(p => ({ ...p, manual: false })) })
    } : r)));
    if (index) row.createEl("button", { text: "↑", attr: { "aria-label": "Move level up" } }).onclick =
      () => apply([...rules.slice(0,index-1), rule, rules[index-1], ...rules.slice(index+1)]);
    row.createEl("button", { text: "×", attr: { "aria-label": "Remove " + (labels.get(rule.by) ?? rule.by) } }).onclick =
      () => apply(rules.filter(r => r !== rule));
  });
  for (const by of unused) panel.createEl("button", { text: "Add " + labels.get(by) }).onclick =
    () => apply([...rules, { by, order: "original" }]);
  if (rules.length) panel.createEl("button", { text: "Clear all" }).onclick = () => apply([]);
}

// Match only within the already schedule-specific occurrence pair. Task headings
// differ for the two endpoints, so compare just the typed group ancestry.
export function placedEdges<T extends { source: string; dependent: string }>(
  edges: T[], copies: Map<string, string[]>, paths: Map<string, string[]>) {
  return edges.flatMap(edge => {
    const sources = copies.get(edge.source) ?? [], targets = copies.get(edge.dependent) ?? [];
    let best = -1;
    const matches: T[] = [];
    for (const source of sources) for (const dependent of targets) {
      const a = paths.get(source) ?? [], b = paths.get(dependent) ?? [];
      let depth = 0;
      while (depth < a.length && a[depth] === b[depth]) depth++;
      if (depth < best) continue;
      if (depth > best) matches.length = 0;
      best = depth;
      if (!matches.length || depth === a.length && depth === b.length)
        matches.push({ ...edge, source, dependent });
    }
    return matches;
  });
}

// Placement changes only presentation. Keep canonical occurrences for state and edits.
export function lensPresentation(lines: Line[], rules: Rule[], folds: Set<string>, local = new Set<string>(), memory?: Memory) {
  const blocks = new Map<string, Map<string, Line[]>>();
  const roots: Line[] = [];
  for (const line of lines) {
    const parent = line.row.parentOccurrence;
    const step = line.row.branch?.[line.row.branch.length - 1];
    if (!parent || !step) { roots.push(line); continue; }
    const children = blocks.get(parent) ?? new Map<string, Line[]>();
    const id = step.definition.definitionId;
    const block = children.get(id) ?? [];
    block.push(line);
    children.set(id, block);
    blocks.set(parent, children);
  }
  const result = groupPresentation(roots, rules, folds, memory);
  type Entry = typeof result.entries[number];
  const graphs = new Map<Entry, Line[]>();
  const legacyKeys = new Map<string, string>();
  const visibleOrigins = new Set<string>();
  const hiddenOrigins = new Map<string, string>();
  const entries: Entry[] = [];
  function append(items: Entry[], prefix: string[] = []) {
    const last = new Map<string, Entry>();
    const key = (line: Line) => JSON.stringify([line.row.occurrence, line.placement]);
    for (const item of items) if ("line" in item) last.set(key(item.line), item);
    for (const item of items) {
      entries.push(item);
      if (!("line" in item)) continue;
      const line = item.line;
      const final = last.get(key(line)) === item;
      const path = [...prefix, ...(line.placement ? JSON.parse(line.placement) as string[] : [])];
      if (prefix.length) line.placement = JSON.stringify(path);
      if (!final) continue;
      for (const [id, children] of blocks.get(line.row.occurrence ?? "") ?? []) {
        const scope = [...path, "Lens", JSON.stringify([line.row.occurrence, id])];
        const graph = children[0].row.lensView === "graph";
        let innerRules = graph ? [] : children[0].row.lensRules ?? [];
        const innerLines = children.map(l => ({ ...l }));
        const scoped = (key: string) => JSON.stringify([...scope, key]);
        const collapsed = new Set<string>();
        // Old Task folds identified a specific occurrence. Recover only exact
        // matches, never a shared Schedule key or an outer typed group.
        if (!graph && !innerRules.length && folds.size && rules.some(r => r.by === "Task") &&
          rules.every(r => r.by === "Task" || r.by === "Schedule")) {
          for (const item of groupPresentation(innerLines, rules, new Set()).entries) {
            if (!("heading" in item) || !folds.has(item.heading.key)) continue;
            const key = item.heading.key;
            if (!(JSON.parse(key) as string[]).some((value, i) => !(i % 2) && value === "Task")) continue;
            innerRules = rules;
            legacyKeys.set(scoped(key), key);
            collapsed.add(key);
          }
        }
        if (local.size) for (const item of groupPresentation(innerLines, innerRules, new Set()).entries)
          if ("heading" in item && local.has(scoped(item.heading.key))) collapsed.add(item.heading.key);
        const inner = groupPresentation(innerLines, innerRules, collapsed, memory, scope);
        for (const [lane, heading] of inner.hidden) result.hidden.set(lane, scoped(heading));
        for (const entry of inner.entries) if ("heading" in entry) {
          entry.heading.key = scoped(entry.heading.key);
          entry.heading.depth++;
        }
        if (graph && inner.entries.length) graphs.set(inner.entries[0], children);
        append(inner.entries, scope);
      }
    }
  }
  append(result.entries);
  // A repeated placement may expose a lane hidden in another copy. Descendants
  // disappear only when the last visible placement of their origin disappears.
  for (const entry of entries) if ("line" in entry) {
    result.hidden.delete(result.id(entry.line));
    visibleOrigins.add(entry.line.row.occurrence ?? entry.line.row.path);
  }
  for (const line of lines) {
    const key = result.hidden.get(result.id(line));
    if (key) hiddenOrigins.set(line.row.occurrence ?? line.row.path, key);
  }
  function hideChildren(parent: string, key: string) {
    if (visibleOrigins.has(parent)) return;
    for (const block of blocks.get(parent)?.values() ?? []) for (const line of block) {
      result.hidden.set(result.id(line), key);
      if (line.first) hideChildren(line.row.occurrence ?? line.row.path, key);
    }
  }
  for (const [parent, key] of hiddenOrigins) hideChildren(parent, key);
  return { ...result, entries, graphs, legacyKeys };
}
