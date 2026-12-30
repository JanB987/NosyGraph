import type { App, TFile } from "obsidian";
import { describe, expect, it } from "vitest";
import { O3GraphDocumentStore } from "./O3GraphDocumentStore";
import { O3GraphState } from "./O3GraphState";

const file = { path: "Graph.md", name: "Graph.md", basename: "Graph" } as TFile;
const rules = [
  { property: "status", operator: "equals", value: "DONE", color: "#00cc77" },
  { property: "tags", operator: "contains", value: "work", color: "#123456" },
  { property: "priority", operator: "exists", color: "#abcdef", colorExplicit: false,
    icon: "!", iconSourcePath: "Groups/Priority.md" }
];

function fixture(groupingRules?: unknown) {
  const initial = {
    version: 2,
    settings: { layout: "force", groupingRules },
    viewport: { x: 10, y: 20, zoom: 0.5 },
    notes: { file_1: { path: "A.md" } },
    nodes: { node_1: { noteId: "file_1", x: 12, y: 34, pinned: true, origin: { kind: "root" }, badges: {} } }
  };
  const prefix = "---\ntype: graph\n---\n# My graph\n\n";
  const suffix = "\n\nKeep these notes.\n";
  let content = prefix + "```o3graph\n" + JSON.stringify(initial) + "\n```" + suffix;
  let writes = 0;
  const app = { vault: {
    getAbstractFileByPath: () => file,
    read: async () => content,
    cachedRead: async () => content,
    process: async (_file: TFile, transform: (value: string) => string) => {
      const next = transform(content);
      if (next !== content) { content = next; writes += 1; }
      return content;
    },
    modify: async (_file: TFile, next: string) => { content = next; writes += 1; }
  } } as unknown as App;
  return { app, prefix, suffix, content: () => content, writes: () => writes };
}

describe("graph-note grouping persistence", () => {
  it("persists a validated last-root reconciliation and preserves note content after reopening", async () => {
    const f = fixture();
    const store = new O3GraphDocumentStore(f.app, file, {});
    const state = await store.readState({ cached: false });
    state.removeVisibleRoot("A.md");
    // Ordinary writes continue to protect populated snapshots from accidental empty overwrites.
    expect(await store.writeState(state, { reason: "viewport" })).toBe(false);
    expect(await store.writeState(state, { reason: "note-truth-reconciliation", forceEmptyOverwrite: true })).toBe(true);
    const reopened = await new O3GraphDocumentStore(f.app, file, {}).readState({ cached: false });
    expect(reopened.toRuntimeNodeSnapshots()).toEqual([]);
    expect(f.content().startsWith(f.prefix)).toBe(true);
    expect(f.content().endsWith(f.suffix)).toBe(true);
    expect(reopened.state.viewport).toEqual({ x: 10, y: 20, zoom: 0.5 });
  });
  it.each([rules, [], "invalid"].map(raw => ({ raw })))("R4c preserves raw legacy data through unrelated saves $raw", async ({ raw }) => {
    const f = fixture(raw);
    const store = new O3GraphDocumentStore(f.app, file, {});
    const state = await store.readState({ cached: false });
    expect(f.writes()).toBe(0);
    const before = state.toPersistedState();
    expect(state.state.settings).toEqual({ layout: "force" });
    state.state.settings = { layout: "tree" };
    expect(await store.writeState(state, { reason: "graph-settings" })).toBe(true);
    const reopened = await new O3GraphDocumentStore(f.app, file, {}).readState({ cached: false });
    expect(reopened.legacyEmptyGroups).toBe(Array.isArray(raw) && !raw.length);
    expect(reopened.state.settings).toEqual({ layout: "tree" });
    expect(JSON.parse(f.content().split("```o3graph")[1].split("```")[0]).settings.groupingRules).toEqual(raw);
    const after = reopened.toPersistedState();
    expect(after.nodes).toEqual(before.nodes);
    expect(after.notes).toEqual(before.notes);
    expect(after.viewport).toEqual(before.viewport);
    expect(f.content().startsWith(f.prefix)).toBe(true);
    expect(f.content().endsWith(f.suffix)).toBe(true);
    reopened.state.settings = { layout: "grid" };
    const manual = new O3GraphDocumentStore(f.app, file, {});
    await manual.writeState(reopened, { reason: "manual-migration" });
    expect(JSON.parse(f.content().split("```o3graph")[1].split("```")[0]).settings).toEqual({ layout: "grid", groupingRules: raw });
    const other = fixture();
    const clean = await new O3GraphDocumentStore(other.app, file, {}).readState();
    expect(clean.legacyEmptyGroups).toBe(false);
    expect(other.writes()).toBe(0);
  });
});
