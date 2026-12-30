import { badgeCommands, resolveBadgeDefinition, type BadgeContext, type BadgeOutcome } from "../BadgeCommands";
import type { NodeInstanceId } from "../graph-domain/graph-identifiers";
import type { GraphBadgeRequest } from "./GraphBadgeRequest";
import type { GraphBadgeCommandPort } from "./GraphController";

/** Minimum legacy node data needed to resolve a badge command. */
export interface LegacyBadgeNode {
  id: NodeInstanceId;
  sourcePath: string;
}

/** Minimum legacy link-type data needed to match a GraphBadge. */
export interface LegacyBadgeLinkType {
  property?: unknown;
  definitionId?: unknown;
}

export interface LegacyBadgeCommandTarget<
  TNode extends LegacyBadgeNode,
  TFile,
  TLinkType extends LegacyBadgeLinkType
> {
  node: TNode;
  file: TFile;
  linkType: TLinkType;
}

export interface LegacyBadgeCommandAdapterOptions<
  TNode extends LegacyBadgeNode,
  TFile,
  TLinkType extends LegacyBadgeLinkType
> {
  context?(target: LegacyBadgeCommandTarget<TNode, TFile, TLinkType>): BadgeContext;
  getNode(nodeId: NodeInstanceId): TNode | undefined;
  getFile(sourcePath: string): TFile | undefined;
  getLinkTypes(node: TNode): readonly TLinkType[];
  normalizeLinkType(value: string): string;
  handleNormalToggle?(request: GraphBadgeRequest): void | Promise<void>;
  toggleLens?(target: LegacyBadgeCommandTarget<TNode, TFile, TLinkType>): void | Promise<void>;
  toggle(target: LegacyBadgeCommandTarget<TNode, TFile, TLinkType>): void | Promise<void>;
  openInput(target: LegacyBadgeCommandTarget<TNode, TFile, TLinkType>, current?: () => boolean): void | Promise<void>;
  expandChain(target: LegacyBadgeCommandTarget<TNode, TFile, TLinkType>): void | Promise<void>;
}

/**
 * Temporary bridge from host-neutral badge commands to legacy runtime objects.
 *
 * Canonical LinkType-definition IDs are preferred. The normalized property is
 * retained as a fallback so persisted 0.2.9 badge commands remain readable.
 */
export class LegacyBadgeCommandAdapter<
  TNode extends LegacyBadgeNode,
  TFile,
  TLinkType extends LegacyBadgeLinkType
> implements GraphBadgeCommandPort {
  constructor(
    private readonly options: LegacyBadgeCommandAdapterOptions<TNode, TFile, TLinkType>
  ) {}

  executeBadge(request: GraphBadgeRequest): void | Promise<void | BadgeOutcome> {
    const target = this.resolveTarget(request);
    const options = this.options;
    const toggle = () => {
      if (request.semantic === "link" && options.handleNormalToggle) return options.handleNormalToggle(request);
      if (!target) return;
      if (request.semantic === "lens") return options.toggleLens?.(target);
      return options.toggle(target);
    };
    if (target && options.context) {
      const context = options.context(target);
      if (context.definition.semantic !== request.semantic) return Promise.resolve("stale");
      return badgeCommands(context, {
        toggle: request.semantic === "lens" && !options.toggleLens ? undefined : toggle,
        input: (_, current) => options.openInput(target, current), chain: () => options.expandChain(target)
      }).dispatch(request.action);
    }
    if (options.context) return Promise.resolve("stale");
    // Older ports have no occurrence provider.
    if (request.action === "toggle-badge") return toggle();
    if (target) return request.action === "open-badge-input" ? options.openInput(target) : options.expandChain(target);
  }

  private resolveTarget(
    request: GraphBadgeRequest
  ): LegacyBadgeCommandTarget<TNode, TFile, TLinkType> | undefined {
    const node = this.options.getNode(request.nodeId);
    if (!node) return undefined;
    const file = this.options.getFile(node.sourcePath);
    if (!file) return undefined;
    const linkType = resolveBadgeDefinition(this.options.getLinkTypes(node), request.linkTypeId,
      candidate => this.options.normalizeLinkType(String(candidate.property ?? "")));
    return linkType ? { node, file, linkType } : undefined;
  }
}
