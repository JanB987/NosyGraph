import type { GraphRootExpansionState } from "../graph-core/graph-types.js";
import {
  addGraphRoot,
  ensureGraphExpansion,
  getGraphExpansionId,
  removeGraphRoot,
  toggleGraphExpansion,
} from "../graph-core/graph-actions.js";
import type { GraphLinkMutationCommandCore } from "../graph-core/graph-interactions.js";

export type GraphLinkMutationCommand = GraphLinkMutationCommandCore;

export interface GraphExpansionSource {
  nodeId: string;
  sourcePath: string;
  linkTypeId: string;
}

export class GraphMutationService {
  addRoot(viewState: GraphRootExpansionState, rootPath: string): boolean {
    return addGraphRoot(viewState, rootPath);
  }

  removeRoot(viewState: GraphRootExpansionState, rootPath: string): boolean {
    return removeGraphRoot(viewState, rootPath);
  }

  toggleLinkTypeExpansion(viewState: GraphRootExpansionState, source: GraphExpansionSource): boolean {
    return toggleGraphExpansion(viewState, source);
  }

  ensureLinkTypeExpanded(viewState: GraphRootExpansionState, source: GraphExpansionSource): boolean {
    return ensureGraphExpansion(viewState, source);
  }

  getExpansionId(nodeId: string, linkTypeId: string): string {
    return getGraphExpansionId(nodeId, linkTypeId);
  }
}
