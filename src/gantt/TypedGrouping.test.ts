import { expect, it } from "vitest";
import { groupPresentation, groups, layoutKey, placedEdges, readFolds, readGrouping, reorder, type Rule } from "./Grouping";

const rules: Rule[] = ["Group:Phase.md", "Group:Section.md", "Schedule", "Task"].map(by => ({ by, order: "original" }));
const heading = (id: string, order: number) => ({ id, order, name: "Shared", unassigned: id === "unassigned" });
function sample(count = 2) {
  return ["A","B","C"].slice(0,count).map((id,i) => ({
    row: { path: id, occurrence: id, groups: new Map([
      ["Phase.md", [heading("A/P.md",0),heading("B/P.md",1)]],
      ["Section.md", [heading(i === 1 ? "unassigned" : id,i)]]
    ]) }, lane: { schedule: "Plan", name: "Plan" }
  })) as unknown as Parameters<typeof groups>[0];
}

it("retains sibling order per parent, appends new members and restores manual after alphabetical", () => {
  const tree = groups(sample(), rules);
  const a = tree[0].children, b = tree[1].children;
  expect(reorder(rules, a, a[0].key, b[1].key)).toBeUndefined();
  const moved = reorder(rules, a, a[1].key, a[0].key)!;
  const restored = readGrouping(JSON.parse(JSON.stringify(moved)));
  expect(restored).toEqual(moved);
  const order = (r: Rule[]) => groups(sample(3), r).map(p => p.children.map(h => h.group?.id));
  expect(order(restored)).toEqual([["unassigned","A","C"],["A","C","unassigned"]]);
  const second = groups(sample(3), restored)[1].children;
  const both = reorder(restored, second, second[1].key, second[0].key)!;
  expect(order(both)[1]).toEqual(["C","A","unassigned"]);
  const sorted = both.map(r => ({ ...r, order: "asc" as const, parents: r.parents?.map(p => ({ ...p, manual: false })) }));
  expect(order(sorted)[0]).toEqual(["A","C","unassigned"]);
  expect(order(sorted.map(r => ({ ...r, order: "manual" })))).toEqual(order(both));
});

it("isolates four levels of folds and display copies without touching the original lane", () => {
  const lines = sample();
  const { tree, entries } = groupPresentation(lines, rules, new Set());
  expect(new Set(entries.flatMap(e => "line" in e ? [e.line.placement] : [])).size).toBe(4);
  const paths = [tree[0].key, tree[0].children[0].children[0].children[0].key].sort();
  const folds = { [layoutKey(rules)]: paths };
  expect(readFolds(folds)).toEqual(folds);
  expect(groupPresentation(lines, rules, new Set(paths)).hidden.size).toBe(0);
  expect(groupPresentation(lines, rules, new Set(tree.map(g => g.key))).hidden.size).toBe(2);
  expect(lines).toHaveLength(2);
  expect(lines[0]).not.toHaveProperty("placement");
});

it("matches only the visible Delivery source to Delivery within the original Schedule", () => {
  const edges = [{ source: "Design:Plan", dependent: "Review:Plan" }];
  const copies = new Map([["Design:Plan", ["prep","delivery"]],["Review:Plan",["review"]],["Review:Actual",["actual"]]]);
  const paths = new Map([["prep",["Preparation"]],["delivery",["Delivery"]],["review",["Delivery"]],["actual",["Preparation"]]]);
  expect(placedEdges(edges,copies,paths)).toEqual([{ source: "delivery", dependent: "review" }]);
  copies.set("Design:Plan", ["prep"]);
  expect(placedEdges(edges,copies,paths)).toEqual([{ source: "prep", dependent: "review" }]);
});
