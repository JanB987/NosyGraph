import { describe, expect, it } from "vitest";
import { GraphRenderVisibilityPolicy } from "./GraphRenderVisibilityPolicy";

describe("GraphRenderVisibilityPolicy", () => {
  const policy = new GraphRenderVisibilityPolicy();

  it("renders a selected relationship when both endpoint notes are already visible", () => {
    expect(policy.shouldRenderRelationshipEdge({
      selected: true,
      parentSemantic: false,
      duplicateNodes: false,
      discoveryEnabled: true,
      targetAlreadyVisible: true
    })).toBe(true);
  });

  it("does not turn existing-node edge rendering into node discovery", () => {
    expect(policy.shouldRenderRelationshipEdge({
      selected: true,
      parentSemantic: false,
      duplicateNodes: false,
      discoveryEnabled: true,
      targetAlreadyVisible: false
    })).toBe(false);
  });

  it("leaves parent and duplicate relationships to their specialized render paths", () => {
    const baseline = {
      selected: true,
      discoveryEnabled: true,
      targetAlreadyVisible: true
    };
    expect(policy.shouldRenderRelationshipEdge({
      ...baseline,
      parentSemantic: true,
      duplicateNodes: false
    })).toBe(false);
    expect(policy.shouldRenderRelationshipEdge({
      ...baseline,
      parentSemantic: false,
      duplicateNodes: true
    })).toBe(false);
  });

  it("shows badges for selected nodes but hides them on unselected nodes", () => {
    const baseline = {
      marqueeSelectionActive: false,
      dragging: false,
      draggedNode: false,
      showAll: false,
      selected: false,
      dragRevealTarget: false
    };
    expect(policy.shouldShowNodeBadges({
      ...baseline
    })).toBe(false);
    expect(policy.shouldShowNodeBadges({
      ...baseline,
      selected: true
    })).toBe(true);
    expect(policy.shouldShowNodeBadges({
      ...baseline
    })).toBe(false);
  });

  it("keeps drag and marquee suppression behavior intact", () => {
    expect(policy.shouldShowNodeBadges({
      marqueeSelectionActive: true,
      dragging: false,
      draggedNode: false,
      showAll: true,
      selected: true,
      dragRevealTarget: true
    })).toBe(false);
    expect(policy.shouldShowNodeBadges({
      marqueeSelectionActive: false,
      dragging: true,
      draggedNode: true,
      showAll: true,
      selected: true,
      dragRevealTarget: true
    })).toBe(false);
  });

  it("hides populated badges on unselected nodes", () => {
    const base = {
      marqueeSelectionActive: false,
      dragging: false,
      draggedNode: false,
      showAll: false,
      selected: false,
      dragRevealTarget: false,
      hasRelationships: true
    };
    expect(policy.shouldShowBadge({ ...base, semantic: "lens" })).toBe(false);
    expect(policy.shouldShowBadge({ ...base, semantic: "link" })).toBe(false);
    expect(policy.shouldShowBadge({ ...base, semantic: "parent" })).toBe(false);
  });

  it("shows an empty Lens badge when its node is selected", () => {
    expect(policy.shouldShowBadge({
      marqueeSelectionActive: false,
      dragging: false,
      draggedNode: false,
      showAll: false,
      selected: true,
      dragRevealTarget: false,
      semantic: "lens",
      hasRelationships: false
    })).toBe(true);
  });

  it("keeps ordinary edges at least one screen pixel wide at far zoom", () => {
    expect(policy.getEdgeLineWidth({
      baseWidth: 2,
      zoom: 0.18,
      renderScale: 1,
      highlighted: false,
      parentSemantic: false
    })).toBe(1);
    expect(policy.getEdgeLineWidth({
      baseWidth: 2,
      zoom: 1,
      renderScale: 1,
      highlighted: false,
      parentSemantic: false
    })).toBe(2);
  });
});

it("reveals all project types only on selection or show-all", () => {
  const policy = new GraphRenderVisibilityPolicy();
  for (const semantic of ["link", "lens", "parent"] as const) {
    const input = { semantic, project: true, marqueeSelectionActive: false, dragging: false,
      draggedNode: false, selected: false, showAll: false, dragRevealTarget: false, hasRelationships: false };
    expect(policy.shouldShowNodeBadges(input)).toBe(false);
    expect(policy.shouldShowBadge(input)).toBe(false);
    expect(policy.shouldShowBadge({ ...input, dragging: true, dragRevealTarget: true })).toBe(false);
    expect(policy.shouldShowBadge({ ...input, selected: true })).toBe(true);
    expect(policy.shouldShowBadge({ ...input, showAll: true })).toBe(true);
    expect(policy.shouldShowBadge({ ...input, project: false })).toBe(false);
    expect(policy.shouldShowBadge({ ...input, marqueeSelectionActive: true })).toBe(false);
    expect(policy.shouldShowBadge({ ...input, dragging: true, draggedNode: true })).toBe(false);
  }
});
