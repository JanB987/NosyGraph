import { planChain, type Hop } from "../BadgeChain";
import type { O3GraphRuntimeNodeSnapshot as Node } from "../O3GraphState";
import type { O3LinkType } from "../O3LinkType";
import type { ObsidianGraphLinkResolver } from "../graph-application/ObsidianGraphLinkResolver";
import { resolveLensTargets } from "../GraphLenses";
import type { TFile } from "obsidian";
import type { O3GraphEmbeddedGraphState as Entry } from "../O3GraphState";

export interface Request {
  scope?: Scope;
  edit?: (nodes: Node[]) => Node[] | undefined;
  source: string;
  filter?: boolean;
  chain: Entry[];
  path: string;
  property: string;
  name: string;
  expanded: boolean;
  targets: { path: string; file: TFile | null; properties: string[] }[];
}

interface Scope {
  definition: O3LinkType;
  resolver: ObsidianGraphLinkResolver;
  nodes: Node[];
  file: TFile;
  members: Map<string, boolean>;
}

function childId(definition: O3LinkType, property: string, parent: string, path: string) {
  return definition.linkDuplicateNodes
    ? ["__o3dup__", encodeURIComponent(path), encodeURIComponent(parent), encodeURIComponent(property)].join("::")
    : path;
}

// Derive ownership from live edges rooted in members, never from row placement.
export function descendants(request: Request) {
  const scope = request.scope;
  if (!scope || !request.expanded) return [];
  const { nodes, resolver, definition } = scope;
  const byId = new Map(nodes.map(n => [n.nodeId, n]));
  const seen = new Set([request.path]);
  const result: Request[] = [];
  const queue = [{ id: request.path, targets: request.targets }];
  for (const parent of queue) {
    for (const target of parent.targets) {
      if (!target.file) continue;
      const id = childId(definition, request.property, parent.id, target.path);
      if (seen.has(id)) continue;
      seen.add(id);
      const node = byId.get(id);
      if (!node || node.path !== target.path || node.origin.kind !== "expansion"
        || node.badges[request.property] !== "expanded") continue;
      const targets = resolveLensTargets(resolver, target.file, definition, true)
        .map(t => ({ path: t.target.path, file: t.target.file, properties: t.properties }));
      result.push({ ...request, path: target.path, targets });
      queue.push({ id, targets });
    }
  }
  return result;
}

export async function chainRequest(request: Request, current: () => boolean) {
  const scope = request.scope;
  if (!scope) return;
  const { definition, resolver, nodes, file, members } = scope;
  const { property, path } = request;
  const byId = new Map(nodes.map(n => [n.nodeId, n]));
  const plan = await planChain({ id: path, file }, definition, !!request.chain.length, resolver,
    hop => byId.get(hop.id)?.badges[property] === "expanded",
    (parent, child) => childId(definition, property, parent.id, child.path), current);
  if (!plan || !plan.valid()) return;
  const targets = [...plan.targets].map(([path, file]) => ({ path, file, properties: [] }));
  const edit = (live: Node[]) => {
    const map = new Map(live.map(n => [n.nodeId, n]));
    if (map.size !== live.length || !plan.valid()) return;
    const checked = new Set<string>();
    for (const change of plan.changes) {
      let hop: Hop | undefined = change;
      while (hop && !checked.has(hop.id)) {
        const old = byId.get(hop.id), node = map.get(hop.id);
        if (node?.badges[property] !== old?.badges[property] || node?.path !== old?.path
          || JSON.stringify(node?.origin) !== JSON.stringify(old?.origin)
          || (node && node.path !== hop.file.path)) return;
        checked.add(hop.id);
        hop = hop.parent;
      }
      const id = change.id, path = change.file.path;
      const member = id === path && members.has(path);
      let node = map.get(id);
      if (!node) {
        if (live.some(n => n.path === path) && !definition.linkDuplicateNodes) return;
        if (!member && !change.parent) return;
        node = { nodeId: id, path, x: 0, y: 0, pinned: false, badges: {},
          origin: member ? { kind: members.get(path) ? "filter" : "root" }
            : { kind: "expansion", sourceNodeId: change.parent!.id, linkType: property,
              ...(definition.linkDuplicateNodes ? { duplicate: true } : {}) } };
        map.set(id, node);
      }
      node.badges[property] = "expanded";
    }
    return [...map.values()];
  };
  return { ...request, expanded: false, targets, edit, changed: plan.changes.length > 0 };
}

// Reassign shared descendants before removing the exclusively owned subtree.
export function collapseRequest(request: Request, requests: Request[]) {
  const scope = request.scope;
  if (!scope) return request;
  const { property, path } = request;
  const edit = (nodes: Node[]) => {
    const map = new Map(nodes.map(n => [n.nodeId, n]));
    const source = map.get(path);
    if (!source || source.badges[property] !== "expanded") return;
    source.badges[property] = "collapsed";
    // A queued collapse must not discard a newly opened owner or branch.
    const expected = new Map(scope.nodes.map(n => [n.nodeId, n]));
    for (const n of nodes) {
      const old = expected.get(n.nodeId);
      if (n.nodeId !== path && ((old?.badges[property] ?? "collapsed") !== (n.badges[property] ?? "collapsed")
        || (n.origin.kind === "expansion" && JSON.stringify(old?.origin) !== JSON.stringify(n.origin)))) return;
    }
    const removed = new Set<string>();
    const children = new Map<string, Node[]>();
    for (const node of nodes) if (node.origin.kind === "expansion") {
      const list = children.get(node.origin.sourceNodeId) ?? [];
      list.push(node);
      children.set(node.origin.sourceNodeId, list);
    }
    const queue = [path];
    for (const parent of queue) for (const child of children.get(parent) ?? []) {
      if (child.origin.kind !== "expansion" || removed.has(child.nodeId)
        || (parent === path && child.origin.linkType !== property)) continue;
      removed.add(child.nodeId);
      queue.push(child.nodeId);
    }
    for (const other of requests) {
      if (other === request || !other.expanded || other.scope?.members !== scope.members
        || map.get(other.path)?.badges[other.property] !== "expanded") continue;
      const keep = [other, ...descendants(other)];
      for (const owner of keep) for (const target of owner.targets) {
        const id = childId(other.scope.definition, owner.property, owner.path, target.path);
        const child = map.get(id);
        if (!child || !removed.delete(id)) continue;
        child.origin = { ...child.origin, kind: "expansion", sourceNodeId: owner.path, linkType: owner.property };
        const retained = [id];
        for (const parent of retained) for (const n of children.get(parent) ?? [])
          if (removed.delete(n.nodeId)) retained.push(n.nodeId);
      }
    }
    return nodes.filter(n => !removed.has(n.nodeId));
  };
  return { ...request, edit };
}

export function relatedRows(native: { occurrence: string; path: string }[], requests: Request[]) {
  const present = new Set(native.map(row => row.path));
  return requests.flatMap(request => !request.expanded ? [] : request.targets.flatMap(target => {
    if (!target.file || present.has(target.path)) return [];
    present.add(target.path);
    return [{ request, file: target.file, properties: target.properties }];
  }));
}

export function revealTargets(rows: { occurrence: string; path: string }[], request: Request) {
  const matches: string[] = [], issues: string[] = [];
  let focus: string | undefined;
  for (const target of request.targets) {
    const found = rows.filter(row => row.path === target.path);
    if (!target.file || !found.length) issues.push("Missing " + target.path);
    else {
      matches.push(...found.map(row => row.occurrence));
      if (found.length === 1) focus ??= found[0].occurrence;
      else issues.push(target.path + " · " + found.length + " matches");
    }
  }
  return { matches, issues, focus };
}
