export interface GraphRelationshipEdgeVisibilityInput {
  selected: boolean;
  parentSemantic: boolean;
  duplicateNodes: boolean;
  discoveryEnabled: boolean;
  targetAlreadyVisible: boolean;
}

export interface GraphNodeBadgeVisibilityInput {
  project?: boolean;
  marqueeSelectionActive: boolean;
  dragging: boolean;
  draggedNode: boolean;
  showAll: boolean;
  selected: boolean;
  dragRevealTarget: boolean;
}

export interface GraphBadgeDefinitionVisibilityInput extends GraphNodeBadgeVisibilityInput {
  semantic: "link" | "parent" | "lens";
  hasRelationships: boolean;
}

export interface GraphEdgeLineWidthInput {
  baseWidth: number;
  zoom: number;
  renderScale: number;
  highlighted: boolean;
  parentSemantic: boolean;
}

/**
 * Host-neutral presentation policy for relationships that already belong to
 * the visible graph. It does not discover notes, mutate expansion ownership,
 * or access renderer/Obsidian state.
 */
export class GraphRenderVisibilityPolicy {
  // Both endpoints are already present and the project selected this definition.
  allowsOrdinaryConnection(definition: import("../O3LinkType").O3LinkType): boolean {
    return !definition.ganttRole && definition.semantic === "link" && definition.isValid
      && definition.isSupportedLinkType && this.shouldRenderRelationshipEdge({
        selected: true, parentSemantic: false, duplicateNodes: definition.linkDuplicateNodes,
        discoveryEnabled: definition.linkDiscovery !== false, targetAlreadyVisible: true
      });
  }

  shouldRenderRelationshipEdge(input: GraphRelationshipEdgeVisibilityInput): boolean {
    return input.selected
      && !input.parentSemantic
      && !input.duplicateNodes
      && input.discoveryEnabled
      && input.targetAlreadyVisible;
  }

  shouldShowNodeBadges(input: GraphNodeBadgeVisibilityInput): boolean {
    if (input.marqueeSelectionActive) return false;
    if (input.dragging && input.draggedNode) return false;
    return input.selected || input.showAll || (input.dragging && input.dragRevealTarget);
  }

  shouldShowBadge(input: GraphBadgeDefinitionVisibilityInput): boolean {
    return this.shouldShowNodeBadges(input);
  }

  getEdgeLineWidth(input: GraphEdgeLineWidthInput): number {
    const baseWidth = Number.isFinite(input.baseWidth) ? Math.max(0, input.baseWidth) : 1;
    const zoom = Number.isFinite(input.zoom) ? Math.max(0, input.zoom) : 1;
    const renderScale = Number.isFinite(input.renderScale) ? Math.max(0, input.renderScale) : 1;
    const scaled = Math.max(1, baseWidth * zoom * renderScale);
    if (input.highlighted) return Math.max(scaled, 1.4);
    if (input.parentSemantic) return Math.max(scaled, 1);
    return scaled;
  }
}
