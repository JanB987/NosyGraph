import type { TFile } from "obsidian";
import type { O3LinkType } from "./O3LinkType";
import type { ObsidianGraphLinkResolver } from "./graph-application/ObsidianGraphLinkResolver";
import { resolveLensTargets } from "./GraphLenses";

export interface Hop {
  id: string;
  file: TFile;
  parent?: Hop;
}

// Plan before touching runtime state. An occurrence can be shared, while a
// duplicate on another route has its own badge and ancestry.
export async function planChain(start: Hop, definition: O3LinkType, singleLevel: boolean,
  resolver: ObsidianGraphLinkResolver, open: (hop: Hop) => boolean,
  child: (parent: Hop, file: TFile) => string | undefined, current: () => boolean) {
  const visited = new Set<string>();
  const changes: Hop[] = [];
  const targets = new Map<string, TFile | null>();
  const reads = new Map<TFile, ReturnType<typeof resolveLensTargets>>();
  let level = [start];
  while (level.length) {
    const next: Hop[] = [];
    for (const hop of level) {
      if (visited.has(hop.id)) continue;
      visited.add(hop.id);
      if (visited.size % 25 === 0) {
        await new Promise<void>(resolve => window.setTimeout(resolve, 0));
        if (!current()) return;
      }
      const found = reads.get(hop.file) ?? resolveLensTargets(resolver, hop.file, definition, true);
      reads.set(hop.file, found);
      const expanded = open(hop);
      if (!expanded && found.some(t => t.target.file)) changes.push(hop);
      for (const { target } of found) {
        if (!expanded || !target.file) targets.set(target.path, target.file);
        if (!target.file || (!expanded && singleLevel)) continue;
        let ancestor: Hop | undefined = hop;
        while (ancestor && ancestor.file !== target.file) ancestor = ancestor.parent;
        if (ancestor) continue;
        const id = child(hop, target.file);
        if (id && !visited.has(id)) next.push({ id, file: target.file, parent: hop });
      }
    }
    if (singleLevel && changes.length) break;
    level = next;
  }
  const valid = () => {
    if (!current()) return false;
    if (definition.linkDiscoveryDirection !== "outgoing") resolver.clearIncomingLinkIndex();
    return [...reads].every(([file, old]) => {
      const live = resolveLensTargets(resolver, file, definition, true);
      return live.length === old.length && live.every(({ target, properties }, i) =>
        target.path === old[i].target.path && target.file === old[i].target.file
        && JSON.stringify(properties) === JSON.stringify(old[i].properties));
    });
  };
  return { changes, targets, valid };
}
