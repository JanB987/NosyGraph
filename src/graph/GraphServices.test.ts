import { expect, it } from "vitest";
import type { GraphRootExpansionState } from "../graph-core/graph-types";
import { GraphMutationService } from "./GraphMutationService";
import { GraphInteractionService } from "./GraphInteractionService";

it("edits roots and expansions without a workspace document", () => {
  const service = new GraphMutationService();
  const state: GraphRootExpansionState = {};
  const parent = { nodeId: "a", sourcePath: "A.md", linkTypeId: "parts" };
  expect(service.addRoot(state, parent.sourcePath)).toBe(true);
  expect(service.ensureLinkTypeExpanded(state, parent)).toBe(true);
  expect(service.ensureLinkTypeExpanded(state, parent)).toBe(false);
  expect(state.expansions?.map(entry => entry.id)).toEqual(["a::parts"]);
  service.toggleLinkTypeExpansion(state, parent);
  expect(state.expansions).toEqual([]);
  expect(service.removeRoot(state, parent.sourcePath)).toBe(true);
  expect(state.roots).toEqual([]);
});

it("keeps the resolved child reference when creating a link from a selection", () => {
  const service = new GraphInteractionService();
  const session = { parentLabel: "A", parentPath: "A.md", linkTypeLabel: "Parts", linkTypeProperty: "parts" };
  expect(service.buildQuickSwitcherCommand(session, { childPath: "B" }, "Folder/B.md")).toEqual({
    action: "add_or_create_link", parentReference: "A.md", childReference: "Folder/B.md", property: "parts"
  });
});
