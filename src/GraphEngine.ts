import { blockedShortcut, defaultFreeze, shortcutPopup, startsFreeze, startsReveal } from "./gantt/EditAction";
import { resolveAppearance } from "./ConnectionAppearance";
import { planChain, type Hop } from "./BadgeChain";
import { beginBadgeGesture, badgeCommands, resolveBadgeDefinition, type BadgeContext, type BadgeOccurrence } from "./BadgeCommands";
import { getBadgeLinkWriteDescriptor, matchesBadgeLinkWriteDescriptor } from "./BadgeLinkWrite";
import type { GraphCutChange } from "./ObsidianGraphNodeCutHost";
import type { GraphCutDefinition, GraphCutOrigin, GraphNodeCutSelection } from "./graph-application/GraphNodeCutService";
import { reconcileLensMembershipSnapshots, reconcileRootSnapshots } from "./GraphRootSnapshotReconciliation";
/* eslint-disable @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-redundant-type-constituents, @typescript-eslint/no-unnecessary-type-assertion -- NosyGraph parses Obsidian frontmatter, Bases data, and persisted graph JSON whose shapes are validated at runtime. */
import { App, Component, EventRef, Menu, Notice, TFile, getIcon } from "obsidian";
import { extractInternalLinkCandidates, NONE_LINK_TYPE } from "./linkResolver";
import { type GraphPropertyKeys, normalizeGraphPropertyKeys, readFrontmatterPropertyByKey } from "./GraphPropertyKeys";
import { createGraphBadgeId } from "./graph-domain/GraphBadge";
import { createGraphBadgeExpansionEdgeId } from "./graph-domain/GraphEdge";
import type { GraphEdge as ModelGraphEdge } from "./GraphModel";
import type { O3GraphEmbeddedGraphState, O3GraphEmbeddedLensState, O3GraphNodeOrigin, O3GraphRuntimeNodeSnapshot, O3GraphRuntimeState } from "./O3GraphState";
import { positionFields } from "./graph-domain/GraphPhysicsSettings";
import { explicitPosition, O3LinkType } from "./O3LinkType";
import { renderGraphLensGantt } from "./gantt/GraphLensGantt";
import { lensScope } from "./LensScope";
import { resolveLensTargets, lensRuntimeGraphPath } from "./GraphLenses";
import { normalizeLensReadProperties } from "./link-types/LensLinkTypeDefinition";
import type { LinkTypePropertyKeys } from "./NoteTypePropertyKeys";
import type {
  GraphBadgeLinkInputRequest, GraphBadgeMembershipContext, GraphBadgeMembershipDestination, GraphLinkBadgeDropMutationRequest, GraphLinkBadgeDropMutationResult,
  GraphLinkMutationNodeRef, GraphLinkWriteDescriptor
} from "./graph-application/GraphLinkMutation";
import { O3NodeBadge } from "./O3NodeBadge";
import { getLinkTypeBadgeIconKind, renderLinkTypeBadgeIcon } from "./LinkTypeBadgeIcon";
import { setStyle } from "./domStyle";
import { GraphController } from "./graph-application/GraphController";
import { GraphBadgeToggleHandler } from "./graph-application/GraphBadgeToggleHandler";
import { GraphBadgeExpansionCoordinator } from "./graph-application/GraphBadgeExpansionCoordinator";
import { GraphLegacyExpansionService } from "./graph-application/GraphLegacyExpansionService";
import { GraphRenderVisibilityPolicy } from "./graph-application/GraphRenderVisibilityPolicy";
import {
  allowsRelationshipEdges,
  resolveRelationshipEdgeCandidates,
  type RelationshipEdgeCandidate
} from "./graph-application/GraphRelationshipEdgePolicy";
import { isExpansionSourceAvailable } from "./graph-application/GraphExpansionRuntimeVisibility";
import { GraphBadgeToggleShadowComparator } from "./graph-application/GraphBadgeToggleShadowComparator";
import { GraphBadgeToggleShadowService } from "./graph-application/GraphBadgeToggleShadowService";
import { GraphBadgeToggleService } from "./graph-application/GraphBadgeToggleService";
import { GraphQueries } from "./graph-application/GraphQueries";
import { GraphStore } from "./graph-application/GraphStore";
import { graphTabSelection } from "./graph-application/GraphTabSession";
import {
  GraphPhysicsShadowInputService,
  type GraphPhysicsShadowInputCapture
} from "./graph-application/GraphPhysicsShadowInputService";
import {
  GraphPhysicsShadowObserver,
  type GraphPhysicsShadowObservation,
  type GraphPhysicsShadowObservationSink
} from "./graph-application/GraphPhysicsShadowObserver";
import type { GraphPhysicsShadowSummary } from "./graph-application/GraphPhysicsShadowDiagnostics";
import {
  GraphPhysicsShadowSampleService,
  type GraphPhysicsShadowSample
} from "./graph-application/GraphPhysicsShadowSampleService";
import { GraphPhysicsExperimentRunner } from "./graph-application/GraphPhysicsExperimentRunner";
import {
  GraphPhysicsParityService,
  type GraphPhysicsParityResult
} from "./graph-application/GraphPhysicsParityService";
import type { GraphKinematicsComparisonOptions } from "./graph-application/GraphKinematicsFrameComparator";
import { LegacyBadgeCommandAdapter } from "./graph-application/LegacyBadgeCommandAdapter";
import {
  LegacyGraphKinematicsAdapter,
  type LegacyGraphKinematicsReadResult
} from "./graph-application/LegacyGraphKinematicsAdapter";
import { LegacyGraphBadgeToggleExecutor } from "./graph-application/LegacyGraphBadgeToggleExecutor";
import { LegacyGraphExpansionBadgeAdapter } from "./graph-application/LegacyGraphExpansionBadgeAdapter";
import { ObsidianNoteRepository } from "./graph-application/ObsidianNoteRepository";
import { ObsidianRelationshipTargetReader } from "./graph-application/ObsidianRelationshipTargetReader";
import {
  ObsidianGraphLinkResolver,
  type ObsidianGraphLinkTarget
} from "./graph-application/ObsidianGraphLinkResolver";
import type { LegacyGraphPhysicsReadState } from "./graph-application/LegacyGraphPhysicsReadAdapter";
import { LegacyGraphRuntimeState } from "./graph-application/LegacyGraphRuntimeState";
import { ObsidianGraphExpansionNoteAdapter } from "./graph-application/ObsidianGraphExpansionNoteAdapter";
import {
  LegacyGraphSnapshotAdapter,
  ROOT_GRAPH_CONTEXT_ID,
  contextIdForLegacyNode,
  resolveLegacyGraphEdgeIdentity,
  uniqueExistingNodeIds,
  type LegacyGraphReadBadge,
  type LegacyGraphReadEdge,
  type LegacyGraphReadExpansion,
  type LegacyGraphReadLens,
  type LegacyGraphReadNode,
  type LegacyGraphReadState
} from "./graph-application/LegacyGraphSnapshotAdapter";

interface GraphNode {
  id: string;
  sourcePath: string;
  label: string;
  x: number;
  y: number;
  fx?: number;
  fy?: number;
  vx: number;
  vy: number;
  mass: number;
  isBase: boolean;
  depth: number;
  isPinned?: boolean;
  repositioningPin?: boolean;
  pinButton?: HTMLButtonElement | null;
  lensButton?: HTMLButtonElement | null;
  isLocked?: boolean;
  lockX?: number;
  lockY?: number;
  expandedVia?: Array<{
    type: "parent";
    linkType: string;
    origin: string;
  }>;
  stateOwnerPath?: string;
  /** Graph-capable note whose frontmatter defines this embedded runtime. */
  embeddedDefinitionPath?: string;
  embeddedInstanceId?: string;
  embeddedSourceNodeId?: string;
  embeddedRoot?: boolean;
  embeddedOrigin?: O3GraphNodeOrigin;
  embeddedAncestry?: string[];
  isMissingFile?: boolean;
  relationshipProperties?: string[];
}

type GraphNodeExpansionRef = NonNullable<GraphNode["expandedVia"]>[number];
export type GraphLineStyle = "normal" | "dashed";

interface Edge {
  from: string;
  to: string;
  type: string;
  linkType?: string;
  relationship?: "parent";
  mode?: "overlay" | "visible";
  origin?: string;
  definitionId?: string;
}

type EdgeCandidate = RelationshipEdgeCandidate<O3LinkType>;

type GraphLinkTarget = ObsidianGraphLinkTarget;

interface BadgeDropTarget {
  lensBody?: EmbeddedGraphContainerState;
  nodeId: string;
  linkType: string;
}

interface BadgeExpansionRuntimeEvent {
  sourceNodeId: string;
  sourcePath: string;
  linkType: string;
  expanded: boolean;
  expansionId: string;
  parentExpansionId: string | null;
}

interface ParentContainerState {
  key: string;
  origin: string;
  linkType: string;
  memberIds: Set<string>;
  left: number;
  top: number;
  right: number;
  bottom: number;
  color: string;
  lastOriginX: number;
  lastOriginY: number;
  anchorDirectionX: number;
  anchorDirectionY: number;
  anchorVelocityX: number;
  anchorVelocityY: number;
  collisionPressureX: number;
  collisionPressureY: number;
}

export interface EmbeddedGraphDefinition {
  graphPath: string;
  /** Graph note that owns runtime state; may differ from the definition path. */
  persistenceOwnerPath?: string;
  /** Lens LinkType viewports use a definition identity for restoration. */
  runtimeOnly?: boolean;
  /** Canonical Lens LinkType note identity for definition-keyed restoration. */
  linkTypeId?: string;
  color: string;
  colorSource?: "explicit" | "group" | "default";
  linkForce: number;
  snapshots: O3GraphRuntimeNodeSnapshot[];
  sourceCenter?: { x: number; y: number };
  ancestry: string[];
  lens?: O3GraphEmbeddedLensState;
  embeddedGraphs?: LiveEmbeddedGraphState[];
  lensView?: "graph" | "gantt";
  scopedLens?: boolean;
  linkTypes: O3LinkType[];
  visibleLinkTypes?: string[];
  visibleLinkTypeDefinitions?: O3LinkType[];
}

interface CutExpansionClaim {
  sourceNodeId: string;
  selector: string;
  children: Set<string>;
}

interface LiveEmbeddedGraphState extends O3GraphEmbeddedGraphState {
  sourceCenter?: { x: number; y: number };
  embeddedGraphs?: LiveEmbeddedGraphState[];
}

export function restoreEmbeddedGraphDefinition(
  definition: EmbeddedGraphDefinition,
  saved: Partial<Pick<EmbeddedGraphDefinition, "snapshots" | "lens" | "sourceCenter" | "embeddedGraphs">>
): EmbeddedGraphDefinition {
  const isLens = definition.runtimeOnly && definition.linkTypeId;
  const previous = saved.snapshots ?? definition.snapshots;
  const snapshots = isLens
    ? reconcileLensMembershipSnapshots(previous, definition.snapshots)
    : reconcileRootSnapshots(previous, definition.snapshots);
  const children = saved.embeddedGraphs ?? definition.embeddedGraphs;
  const memberIds = new Set(snapshots.map(({ nodeId }) => nodeId));
  return {
    ...definition,
    snapshots,
    sourceCenter: saved.sourceCenter ?? definition.sourceCenter,
    lens: saved.lens ?? definition.lens,
    embeddedGraphs: isLens ? children?.filter(({ originNodeId }) => memberIds.has(originNodeId)) : children
  };
}

interface EmbeddedGraphContainerState {
  key: string;
  origin: string;
  lensView?: "graph" | "gantt";
  scopedLens?: boolean;
  originSourcePath: string;
  graphPath: string;
  persistenceOwnerPath: string;
  runtimeOnly?: boolean;
  pendingEmbeddedGraphs?: LiveEmbeddedGraphState[];
  linkTypeId?: string;
  memberIds: Set<string>;
  interactionLocked?: boolean;
  color: string;
  colorSource: "explicit" | "group" | "default";
  linkForce: number;
  sourceCenterX: number;
  sourceCenterY: number;
  viewportWidth: number;
  viewportHeight: number;
  left: number;
  top: number;
  right: number;
  bottom: number;
  ancestry: string[];
  linkTypes: O3LinkType[];
  lastOriginX: number;
  lastOriginY: number;
  anchorDirectionX: number;
  anchorDirectionY: number;
  anchorVelocityX: number;
  anchorVelocityY: number;
  collisionPressureX: number;
  collisionPressureY: number;
  visibleLinkTypes: string[];
  visibleLinkTypeDefinitions: O3LinkType[];
  viewZoom?: number;
  viewPanX?: number;
  viewPanY?: number;
  lensWidth: number;
  lensHeight: number;
  lensOffsetX: number;
  lensOffsetY: number;
  lensUserPositioned?: boolean;
  lensMaximized?: boolean;
  lensRestoreWidth?: number;
  lensRestoreHeight?: number;
  lensRestoreOffsetX?: number;
  lensRestoreOffsetY?: number;
  lensRestoreUserPositioned?: boolean;
}

type GraphIconRender =
  | { kind: "text"; text: string; replaceNodeBody?: boolean }
  | { kind: "image"; file: TFile; replaceNodeBody?: boolean };

interface GraphIconImageCacheEntry {
  status: "loading" | "loaded" | "error";
  image: HTMLImageElement;
}

export interface GraphNodeOpenRequest {
  nodeId: string;
  path: string;
  newTab?: boolean;
}

export interface GraphNodeZoomRequest {
  nodeId: string;
  path: string;
}

interface MarqueeSelection {
  startX: number;
  startY: number;
  currentX: number;
  currentY: number;
}

interface VisibleLinkTypeEdgeContext {
  sourceNodeIds: string[];
  targetNodeIdsByPath: Map<string, string[]>;
  candidates: EdgeCandidate[];
}

export interface GraphUpdateOptions {
  labels?: Map<string, string>;
  linkTypeSourceFiles?: TFile[];
  rootFilePaths?: string[];
  filterFilePaths?: string[];
  filterId?: string | null;
  overlayLinkTypes?: string[];
  overlayLinkTypeDefinitions?: O3LinkType[];
  visibleLinkTypes?: string[];
  visibleLinkTypeDefinitions?: O3LinkType[];
  edgeLinkTypeDefinitions?: O3LinkType[];
  knownLinkTypeDefinitions?: O3LinkType[];
  visibleLinkTypeLineStyle?: GraphLineStyle;
  discoveredLinkLineStyle?: GraphLineStyle;
  graphBackgroundColor?: string | null;
  showNodeIcons?: boolean;
  nodeLimit?: number;
  disableLinkTypeDiscovery?: boolean;
  graphState?: O3GraphRuntimeState | null;
  debugMeta?: Record<string, unknown>;
}

export type GraphImageExportArea = "current-viewport" | "fit-to-content";

export interface GraphImageExportOptions {
  area: GraphImageExportArea;
  backgroundColor?: string | null;
  padding?: number;
}

export interface GraphEngineMenuOptions {
  hoverParent?: Component;
  hoverSourcePath?: () => string;
  initialSelectedLinkTypes?: string[];
  onSelectedLinkTypesChange?: (types: string[]) => void;
  onLinkTypeSemanticsChange?: (semantics: Record<string, "link" | "parent">) => void;
  onLinkTypePhysicsChange?: (physics: Record<string, { preferredDistance?: number; strength?: number }>) => void;
  onBadgeFarViewThresholdChange?: (threshold: number) => void | Promise<void>;
  onParentExpansionRequested?: (payload: {
    sourceNodeId: string;
    sourcePath: string;
    sourceLabel: string;
    parentLinkType: string;
    ownerGraphPath?: string;
    ownerInstanceId?: string;
    ownerNodeId?: string;
  }) => void;
  initialSettings: GraphSimulationSettings;
  initialLayoutId?: string;
  layoutOptions?: GraphLayoutOption[];
  onLayoutChange?: (layoutId: string) => void;
  nodeDragHoldDurationMs?: number;
  initialHideNodesWithoutSelectedLinkTypes?: boolean;
  onHideNodesWithoutSelectedLinkTypesChange?: (enabled: boolean) => void;
  onSettingsChange?: (settings: GraphSimulationSettings) => void;
  onBadgeExpansionToggled?: (
    sourceNodeId: string,
    sourcePath: string,
    linkType: string,
    expanded: boolean,
    expansionId: string,
    parentExpansionId: string | null,
    chain?: string[], current?: () => boolean
  ) => void | Promise<void>;
  onGraphLinkBadgeDrop?: (
    request: GraphLinkBadgeDropMutationRequest
  ) => Promise<GraphLinkBadgeDropMutationResult | void> | GraphLinkBadgeDropMutationResult | void;
  shouldAutoExpandDroppedLinkTypes?: () => boolean;
  onGraphLinkInputRequested?: (
    request: GraphBadgeLinkInputRequest
  ) => Promise<GraphLinkBadgeDropMutationResult | void> | GraphLinkBadgeDropMutationResult | void;
  linkTypePropertyKeys?: LinkTypePropertyKeys;
  onNodeOpen?: (request: GraphNodeOpenRequest) => Promise<void> | void;
  onZoomIntoNode?: (request: GraphNodeZoomRequest) => Promise<void> | void;
  groupingEvaluator?: (nodePath: string) => string | null;
  groupingStyleEvaluator?: (nodePath: string) => { color?: string; icon?: string; iconSourcePath?: string } | null;
  renderLinkTypeMenuExtras?: (container: HTMLElement) => void;
  disableDefaultLinkTypeList?: boolean;
  initialLinkTypeMenuSize?: LinkTypeMenuSize;
  onLinkTypeMenuSizeChange?: (size: LinkTypeMenuSize) => void;
  initialRootNodeRingColor?: string;
  initialActiveNodeRingColor?: string;
  initialNearestActiveLinkedNodeEnabled?: boolean;
  initialNearestActiveLinkedNodeColor?: string;
  initialNearestActiveLinkedNodeOpacityPercent?: number;
  nearestActiveLinkedNodeEvaluator?: (
    activePath: string,
    candidates: ActiveLinkedVisibleNodeCandidate[]
  ) => string | null;
  initialShowAllLinkTypeBadgesKey?: string;
  initialFreezeGraphKey?: string;
  lensSettings?: () => import("./gantt/LensRows").LensSettings;
  projectBadges?: () => O3LinkType[] | undefined;
  lensDefinitions?: () => O3LinkType[];
  getMembershipOwnerPath?: () => string;
  onCutSelectedNodes?: (selection: GraphNodeCutSelection[]) => Promise<void> | void;
  canCutSelectedNodes?: (selection: GraphNodeCutSelection[]) => boolean;
  onCopySelectedNodeLinks?: () => Promise<void> | void;
  onAddRootNodeRequested?: (context?: { ownerPath?: string | null }) => Promise<void> | void;
  isGraphNote?: (path: string) => boolean;
  onEmbeddedGraphExpansionRequested?: (payload: {
    originNodeId: string;
    graphPath: string;
    ancestry: string[];
    ownerGraphPath?: string;
    linkTypeId?: string;
  }) => Promise<EmbeddedGraphDefinition | null> | EmbeddedGraphDefinition | null;
  onEmbeddedGraphExpansionChanged?: (
    originNodeId: string,
    graphPath: string,
    expanded: boolean,
    ownerGraphPath?: string,
    lens?: O3GraphEmbeddedLensState,
    parentChain?: O3GraphEmbeddedGraphState[],
    linkTypeId?: string,
    instanceId?: string,
    geometryOnly?: boolean
  ) => void;
  onEmbeddedNodePositionChanged?: (payload: {
    ownerGraphPath: string;
    instanceId: string;
    sourceNodeId: string;
    x?: number;
    y?: number;
    pinned: boolean;
  }) => Promise<void> | void;
  onEmbeddedGraphRuntimeChanged?: (
    ownerGraphPath: string,
    instanceId?: string,
    reason?: "badge-expansion" | "node-position", current?: () => boolean
  ) => Promise<void> | void;
  onGraphRuntimeChanged?: () => Promise<void> | void;
  onEmbeddedRootRemoveRequested?: (payload: {
    ownerGraphPath: string;
    sourcePath: string;
  }) => Promise<void> | void;
  graphPropertyKeys?: Partial<GraphPropertyKeys>;
  initialSubnodeOpacityPercent?: number;
  initialIconOpacityPercent?: number;
}

export interface ActiveLinkedVisibleNodeCandidate {
  id: string;
  path: string;
  isCore: boolean;
  depth: number;
  x: number;
  y: number;
}

export interface GraphSimulationSettings {
  repulsionStrength: number;
  centerStrength: number;
  nodeRadius: number;
  nodeConnectionSizeMultiplier: number;
  nearRestVelocityThreshold: number;
  restVelocityThreshold: number;
  textFadeThreshold: number;
}

export const FORCE_GRAPH_LAYOUT_ID = "force";
export const DIRECTION_GRAPH_LAYOUT_ID = "direction";

export interface GraphLayoutOption {
  id: string;
  label: string;
  enabled?: boolean;
}

export interface LinkTypeMenuSize {
  width: number;
  height: number;
}

export interface LinkTypePhysicsConfig {
  preferredDistance?: number;
  strength?: number;
}

type DirectionPlacement = "right" | "left" | "up" | "down";
type LinkPointerDirection = "outgoing" | "incoming" | "none";

interface LinkTypeVisualConfig {
  dash?: number[];
  opacity?: number;
  head?: number;
  color?: string;
  thickness?: number;
  pointerDirection: LinkPointerDirection;
}

type SettingKey = keyof GraphSimulationSettings | "badgeFarViewThreshold";

export class GraphEngine {
  onNodePositionChanged?: (path: string, x?: number, y?: number) => void;
  onViewportChanged?: (
    viewport: { x: number; y: number; zoom: number },
    options?: { isFinal?: boolean }
  ) => void;

  private container: HTMLElement;
  private canvas!: HTMLCanvasElement;
  private ctx!: CanvasRenderingContext2D;
  private readonly architectureQueries: GraphQueries;
  private readonly architecturePhysicsShadow: GraphPhysicsShadowInputService;
  private readonly architecturePhysicsSample: GraphPhysicsShadowSampleService;
  private readonly architecturePhysicsParity: GraphPhysicsParityService;

  private openProjectGraph?: () => void;
  private projectSourceLinks?: (panel: HTMLElement) => void;
  private sourceLinksHost?: HTMLElement;
  private menuButton!: HTMLButtonElement;
  private fitButton!: HTMLButtonElement;
  private menuCount!: HTMLSpanElement;
  private menuPanel!: HTMLDivElement;
  private menuSearch!: HTMLInputElement;
  private menuList!: HTMLDivElement;
  private settingsButton!: HTMLButtonElement;
  private settingsPanel!: HTMLDivElement;
  private parentOverlay!: HTMLDivElement;
  private badgeOverlay!: HTMLDivElement;
  private menuOpen = false;
  private settingsOpen = false;
  private menuSearchTerm = "";
  private settingControls: Partial<Record<SettingKey, {
    slider: HTMLInputElement;
    valueText: HTMLSpanElement;
    formatter: (value: number) => string;
  }>> = {};

  private nodes: GraphNode[] = [];
  private edges: Edge[] = [];
  private nodeMap = new Map<string, GraphNode>();
  private availableLinkTypes = new Set<string>();
  private selectedLinkTypes = new Set<string>();
  private linkTypeSemantics: Map<string, "link" | "parent"> = new Map();
  private linkTypePhysics = new Map<string, LinkTypePhysicsConfig>();
  private parentLinkTypeCache = new Map<string, string[]>();
  private nodeParentBadgeTypes = new Map<string, string[]>();
  private nodePinButtons = new Map<string, HTMLButtonElement>();
  private nodeLensButtons = new Map<string, HTMLButtonElement>();
  private nodeConnectionCountCache = new Map<string, number>();
  private nodeConnectionCountsDirty = true;
  private badgeExpansionRefreshTimers = new Map<string, number>();
  private pendingBadgeClipboardRefreshes = new Map<string, Array<{ write: GraphLinkWriteDescriptor; expiresAt: number }>>();
  private pendingBadgeMembershipLensRefreshes = new Map<string, Map<string, number>>();
  private destroyed = false;
  private badgeYamlLinkPresenceCache = new Map<string, boolean>();
  private badgesDirty = true;
  private activeNodeBadgeLinkTypes: O3LinkType[] = [];
  private edgeLinkTypeDefinitions?: O3LinkType[];
  private overlayLinkTypeDefinitions?: O3LinkType[];
  private knownLinkTypeDefinitions: O3LinkType[] = [];
  private visibleNodeBadgeLinkTypes: O3LinkType[] = [];
  private activeLinkTypePhysicsByProperty = new Map<string, { preferredDistance?: number; strength?: number }>();
  private activeLinkTypeDirectionByProperty = new Map<string, { direction: DirectionPlacement; cx: number; cy: number }>();
  private activeLinkTypeDiscoveryByProperty = new Map<string, boolean>();
  private activeLinkTypeDiscoveryDirectionByProperty = new Map<string, "incoming" | "outgoing" | "both">();
  private activeLinkTypeDuplicateNodesByProperty = new Map<string, boolean>();
  private activeLinkTypeVisualByProperty = new Map<string, LinkTypeVisualConfig>();
  private activeLinkTypeExpansionPropertiesByProperty = new Map<string, string[]>();
  private activeLinkTypeWritePropertyByProperty = new Map<string, string>();
  private readonly linkResolver: ObsidianGraphLinkResolver;
  private readonly badgeExpansionCoordinator: GraphBadgeExpansionCoordinator<GraphNode, TFile>;
  private readonly legacyExpansionService: GraphLegacyExpansionService<GraphNode, TFile>;
  private readonly renderVisibilityPolicy = new GraphRenderVisibilityPolicy();
  private recentGraphLinkMutationTargets = new Map<string, Map<string, number>>();
  private readonly recentGraphLinkMutationTargetTtlMs = 10000;
  private parentContainers = new Map<string, ParentContainerState>();
  private embeddedGraphContainers = new Map<string, EmbeddedGraphContainerState>();
  private graphLensFocusOrder = new Map<string, number>();
  private graphLensFocusSequence = 0;
  private lockedEmbeddedGraphContainerKeys = new Set<string>();
  private isReconcilingGraphTopology = false;
  private duplicateNodeSourceById = new Map<string, string>();
  private duplicateNodeIdsBySourcePath = new Map<string, Set<string>>();
  private directionLockedNodeTargets = new Map<string, { x: number; y: number }>();
  private directionLayoutDirty = true;
  private currentFiles = new Set<string>();
  private rootFilePaths = new Set<string>();
  private filterFilePaths = new Set<string>();
  private currentFilterId: string | null = null;
  private overlayLinkTypes = new Set<string>();
  private visibleLinkTypes = new Set<string>();
  private visibleLinkTypeLineStyle: GraphLineStyle = "dashed";
  private discoveredLinkLineStyle: GraphLineStyle = "normal";
  private expandedByBadge: Map<string, Set<string>> = new Map();
  // ExpansionKey = `${sourceFile}::${linkTypeName}`
  private expansionNodes = new Map<string, Set<string>>();
  private expansionDefinitionIds = new Map<string, string>();
  private nodeOwners = new Map<string, Set<string>>();
  // childExpansionKey -> parentExpansionKey (or null)
  private expansionParent = new Map<string, string | null>();
  private hoveredExpansionKey: string | null = null;
  private hoveredHighlightNodes: Set<string> | null = null;
  private hoveredDuplicateNodeIds: Set<string> | null = null;
  private dragBadgeRevealNodeId: string | null = null;

  private lastFiles: TFile[] = [];
  private lastLinkTypeSourceFiles: TFile[] = [];
  private lastNodeLimit = Number.POSITIVE_INFINITY;
  private lastDisableLinkTypeDiscovery = false;
  private lastTopologySignature = "";
  private legacyStructuralRevision = 0;
  private topologyUpdateFrozenNodeIds = new Set<string>();
  private lastKnownNodePositions = new Map<string, { x: number; y: number }>();
  private activeLinkTypeSignature = "";
  private linkTypePhysicsSignature = "";
  private graphState: O3GraphRuntimeState | null = null;
  private lastDebugMeta: Record<string, unknown> = {};
  private lastLabels = new Map<string, string>();
  private expandedParentRequests = new Map<string, { origin: string; linkType: string }>();
  private baseNodeIds = new Set<string>();
  private collapsePreviewNodeIds = new Set<string>();
  private nodeUnlockTimers = new Map<string, number>();
  private lastFocalNodeId: string | null = null;
  private isAltPressed = false;
  private readonly graphStore = new GraphStore();
  private onGraphTabInteraction?: () => void;
  private onGraphTabProjectionChange?: () => void;
  private preferredGraphTabNodeId?: string;
  private pendingGraphTabSelection?: ReturnType<GraphEngine["readGraphTabSelection"]>;

  observeGraphTab(onInteraction: () => void, onChange: () => void): () => void {
    this.onGraphTabInteraction = onInteraction;
    this.onGraphTabProjectionChange = onChange;
    const unsubscribe = this.graphStore.subscribeSelection(preferredId => {
      this.preferredGraphTabNodeId = preferredId;
      onChange();
    });
    return () => {
      unsubscribe();
      this.onGraphTabInteraction = undefined;
      this.onGraphTabProjectionChange = undefined;
    };
  }

  readGraphTabSelection() {
    return graphTabSelection(this.getSelectedNodeRefs(), this.preferredGraphTabNodeId);
  }

  restoreGraphTabSelection(selection: ReturnType<GraphEngine["readGraphTabSelection"]>): void {
    const ids = selection.notes.flatMap(note => note.instanceIds.filter(id => {
      const node = this.nodeMap.get(id);
      return node && this.getGraphNodeMutationRef(node)?.path === note.path;
    }));
    this.graphController.replaceSelection(ids);
    this.pendingGraphTabSelection = ids.length < selection.notes.reduce((count, note) => count + note.instanceIds.length, 0)
      ? selection : undefined;
    this.badgesDirty = true;
    this.requestRender();
  }

  clearGraphTabSelection(): void {
    this.pendingGraphTabSelection = undefined;
    this.graphController.clearSelection();
  }

  captureGraphTabLayout() {
    return {
      viewport: this.getViewportSnapshot(),
      pins: this.nodes.filter(node => this.isNodePinned(node))
        .map(node => ({ id: node.id, path: node.sourcePath, x: node.x, y: node.y })),
      lenses: [...this.embeddedGraphContainers.values()].map(container => ({
        originNodeId: container.origin, graphPath: container.graphPath, linkTypeId: container.linkTypeId,
        ancestry: [...container.ancestry.slice(0, -1)], lens: this.getEmbeddedGraphLensStateForContainer(container)
      }))
    };
  }

  restoreGraphTabLayout(layout: ReturnType<GraphEngine["captureGraphTabLayout"]>): void {
    this.applyGraphViewportState(layout.viewport);
    for (const pin of layout.pins) {
      const node = this.nodeMap.get(pin.id);
      if (!node || node.sourcePath !== pin.path) continue;
      node.x = pin.x;
      node.y = pin.y;
      this.pinNode(node, { persist: false });
    }
    this.requestRender();
  }

  private graphTabTopologyChanged(): void {
    if (this.pendingGraphTabSelection) this.restoreGraphTabSelection(this.pendingGraphTabSelection);
    if (this.onGraphTabProjectionChange && this.graphStore.getSelectedNodeCount()) this.onGraphTabProjectionChange();
  }
  private readonly graphController: GraphController;
  private pinnedNodePaths = new Set<string>();
  private marqueeFrozenNodeIds = new Set<string>();

  private animationFrame: number | null = null;
  private settledFrameCount = 0;
  private lastAnimationFrameAt = 0;
  private activeNodePath: string | null = null;

  // -------------------
  // Camera
  // -------------------
  private camera = { x: 0, y: 0, zoom: 1 };
  private hasRestoredViewportFromState = false;
  private hasInitializedGravityCenteredViewport = false;
  private suppressViewportChangedEvents = false;
  private lastEmittedViewport: { x: number; y: number; zoom: number } | null = null;
  private isPanning = false;
  private panningEmbeddedContainer: EmbeddedGraphContainerState | null = null;
  private movingGraphLens: EmbeddedGraphContainerState | null = null;
  private resizingGraphLens: EmbeddedGraphContainerState | null = null;
  private pendingEmbeddedLensClickNodeId: string | null = null;
  private embeddedPanStart = { x: 0, y: 0 };
  private lensMoveStart = { x: 0, y: 0 };
  private lensResizeStart = {
    width: 0,
    height: 0,
    offsetX: 0,
    offsetY: 0,
    edgeX: 0,
    edgeY: 0,
    viewportCenterX: 0,
    viewportCenterY: 0
  };
  private marqueeSelection: MarqueeSelection | null = null;
  private panStart = { x: 0, y: 0 };
  private cameraStart = { x: 0, y: 0 };
  private didPan = false;
  private mouseDownScreen = { x: 0, y: 0 };
  private pressedNode: GraphNode | null = null;
  private draggedNode: GraphNode | null = null;
  private draggedNodeOriginPositions = new Map<string, { x: number; y: number }>();
  private repositioningPinnedNodeIds = new Set<string>();
  private isDraggingNode = false;
  private nativeGraphDragActive = false;
  private nativeGraphDropHandled = false;
  private lastNativeDragClient: { x: number; y: number } | null = null;
  private transparentDragImage: HTMLElement | null = null;
  private dragHoldTimer: number | null = null;
  private dragHoldDurationMs = 180;
  private dragPointerClient = { x: 0, y: 0 };
  private hideNodesWithoutSelectedLinkTypes = false;
  private activeLayoutId = FORCE_GRAPH_LAYOUT_ID;
  private layoutOptions: GraphLayoutOption[] = [
    { id: FORCE_GRAPH_LAYOUT_ID, label: "Force layout", enabled: true }
  ];
  private nodeFillColors = new Map<string, string | null>();
  private graphIconImageCache = new Map<string, GraphIconImageCacheEntry>();
  private graphPropertyKeys: GraphPropertyKeys;
  private subnodeOpacity = 0.78;
  private iconOpacity = 1;
  private showNodeIcons = true;
  private graphBackgroundColor: string | null = null;
  private disableDefaultLinkTypeList = false;
  private menuPanelResizeObserver: ResizeObserver | null = null;
  private menuSizeEmitTimer: number | null = null;
  private suppressMenuSizeChangedEvents = false;
  private hoverPreviewTargetEl: HTMLDivElement | null = null;
  private hoverPreviewTimer: number | null = null;
  private hoverPreviewNodeId: string | null = null;
  private hoverPreviewTriggeredNodeId: string | null = null;
  private readonly hoverPreviewDelayMs = 450;
  private rootNodeRingColor = "#6eaaff";
  private activeNodeRingColor = "#ff6b6b";
  private nearestActiveLinkedNodeEnabled = true;
  private nearestActiveLinkedNodeColor = "#7aa2ff";
  private nearestActiveLinkedNodeOpacityPercent = 45;
  private nearestActiveLinkedNodeId: string | null = null;
  private showAllLinkTypeBadgesKey = "b";
  private freezeGraphKey = defaultFreeze;
  private showAllLinkTypeBadgesHeld = false;
  private simulationFrozenByHotkey = false;
  private suppressDomOverlayRender = false;

  // Node interaction uses a small movement threshold to separate click from drag.
  private clickDragThreshold = 5;
  private nodeRadius: number;
  private nodeConnectionSizeMultiplier: number;

  // -------------------
  // Physics
  // -------------------
  private repulsionStrength: number;
  private linkStrength = 0.01;
  private centerStrength: number;
  private nearRestVelocityThreshold: number;
  private restVelocityThreshold: number;
  private textFadeThreshold: number;
  private badgeFarViewThreshold = 0.55;
  private damping = 0.85;
  private linkDistance = 120;
  private debugEnabled = false;
  private lastSimulationReheat = 0;
  private readonly settleFrameCount = 24;
  private readonly activeFrameIntervalMs = 16;
  private readonly nearSettleFrameIntervalMs = 50;
  private lastSimulationMaxVelocity = Number.POSITIVE_INFINITY;

  private onWindowResize = () => this.handleResize(this.container.clientWidth, this.container.clientHeight);
  private styleSettingsObserver: MutationObserver | null = null;
  private styleSettingsRenderTimer: number | null = null;
  private styleSettingsCssChangeRef: EventRef | null = null;
  private onOutsideClick = (e: MouseEvent) => {
    const target = e.target as EventTarget | null;
    if (!this.isHTMLElement(target)) return;
    const parentOverlayVisible = !!this.parentOverlay && this.parentOverlay.style.display !== "none";
    if (!this.menuOpen && !this.settingsOpen && !parentOverlayVisible) return;
    if (!this.menuPanel || !this.settingsPanel || !this.menuButton || !this.settingsButton) return;
    if (this.menuPanel.contains(target) || this.menuButton.contains(target)) return;
    if (this.settingsPanel.contains(target) || this.settingsButton.contains(target)) return;
    if (this.parentOverlay?.contains(target)) return;
    this.menuOpen = false;
    this.settingsOpen = false;
    this.hideParentOverlay();
    this.syncPanelVisibility();
  };

  constructor(
    parent: HTMLElement,
    private app: App,
    private menuOptions: GraphEngineMenuOptions
  ) {
    this.container = parent;
    this.graphPropertyKeys = normalizeGraphPropertyKeys(menuOptions.graphPropertyKeys);
    this.badgeExpansionCoordinator = new GraphBadgeExpansionCoordinator<GraphNode, TFile>({
      getSourcePath: (file) => file.path,
      getNode: (nodeId) => this.nodeMap.get(nodeId),
      expandEmbedded: (node, linkType) => this.toggleEmbeddedNodeExpansion(node, linkType),
      expandParent: (node, property) => this.triggerParentExpansion(node, property),
      toggleLinkType: (file, property, sourceNodeId) => this.toggleExpansion(file, property, { sourceNodeId })
    }, (value) => this.normalizeLinkType(value));
    this.linkResolver = this.createLinkResolver();
    this.legacyExpansionService = new GraphLegacyExpansionService<GraphNode, TFile>({
      expandedByBadge: this.expandedByBadge,
      expansionNodes: this.expansionNodes,
      nodeOwners: this.nodeOwners,
      expansionParent: this.expansionParent,
      rootFilePaths: this.rootFilePaths,
      isFilterMember: id => this.filterFilePaths.has(id),
      getFile: (source) => {
        if (source instanceof TFile) return source;
        const file = this.app.vault.getAbstractFileByPath(String(source ?? "").trim());
        return file instanceof TFile ? file : undefined;
      },
      getSourcePath: (file) => file.path,
      resolveTargets: (file, property, sourceNodeId) => {
        const candidate = this.getExpansionEdgeCandidate(sourceNodeId, property);
        return candidate ? this.resolveExpansionTargets(file, candidate) : [];
      },
      getNode: (nodeId) => this.nodeMap.get(nodeId),
      ensureTarget: (target, sourceNodeId, property, anchorNode, preferExistingVisibleTarget) =>
        this.ensureExpansionTargetNode(target as GraphLinkTarget, sourceNodeId, property, {
          anchorNode,
          preferExistingVisibleTarget
        }),
      isVisibleLinkType: (property) => this.isVisibleEdgeProperty(property),
      isDuplicateNodesEnabled: (property) => this.activeLinkTypeDuplicateNodesByProperty.get(property) === true,
      addCurrentFile: (path) => this.currentFiles.add(path),
      removeCurrentFileIfUnowned: (path) => this.currentFiles.delete(path),
      getHoveredExpansionKey: () => this.hoveredExpansionKey,
      clearHoveredExpansion: () => { this.hoveredExpansionKey = null; },
      refreshHoveredHighlightNodes: () => this.refreshHoveredHighlightNodes(),
      reconcileCurrentFilesFromVisibleState: () => this.reconcileCurrentFilesFromVisibleState(),
      getCurrentFiles: () => this.getCurrentFilesAsTFiles(),
      setLastFiles: (files) => {
        this.lastFiles = files;
        this.lastLinkTypeSourceFiles = files;
      },
      rebuildEdges: () => this.rebuildEdges(),
      onToggle: (event) => void this.menuOptions.onBadgeExpansionToggled?.(
        event.sourceNodeId,
        event.sourcePath,
        event.linkType,
        event.expanded,
        event.expansionId,
        event.parentExpansionId
      )
    });
    const architectureNoteReader = new ObsidianGraphExpansionNoteAdapter<TFile>({
      getFile: (noteId) => {
        const file = this.app.vault.getAbstractFileByPath(noteId);
        return file instanceof TFile ? file : undefined;
      },
      getPath: (file) => file.path,
      getName: (file) => file.basename,
      getProperties: (file) => {
        const frontmatter = this.app.metadataCache.getFileCache(file)?.frontmatter;
        return frontmatter && typeof frontmatter === "object"
          ? frontmatter as Record<string, unknown>
          : undefined;
      },
      getConfiguredSize: (properties) => {
        const raw = readFrontmatterPropertyByKey(
          properties,
          this.graphPropertyKeys,
          "nodeIndividualSize"
        );
        const size = Number(raw);
        return Number.isFinite(size) && Number.isInteger(size) && size > 0
          ? this.clamp(size, 3, 120)
          : undefined;
      },
      getIcon: (properties) => {
        const raw = readFrontmatterPropertyByKey(
          properties,
          this.graphPropertyKeys,
          "graphIcon"
        );
        const icon = typeof raw === "string" ? raw.trim() : "";
        return icon || undefined;
      }
    });
    const snapshotAdapter = new LegacyGraphSnapshotAdapter(
      { getLegacyGraphReadState: () => this.getLegacyGraphReadState() },
      {
        readNote: (path, fallbackName) => architectureNoteReader.readNoteNow(
          path,
          fallbackName
        ) ?? {
          id: path,
          path,
          name: fallbackName,
          availability: "missing",
          properties: {}
        }
      }
    );
    this.architectureQueries = new GraphQueries(snapshotAdapter);
    const legacyRuntime = new LegacyGraphRuntimeState(
      snapshotAdapter,
      { getStructuralRevision: () => this.legacyStructuralRevision }
    );
    this.architecturePhysicsShadow = new GraphPhysicsShadowInputService(
      legacyRuntime,
      { getLegacyPhysicsReadState: () => this.getLegacyPhysicsReadState() }
    );
    this.architecturePhysicsSample = new GraphPhysicsShadowSampleService(
      { captureArchitecturePhysicsInput: (sequence) =>
        this.captureArchitecturePhysicsInput(sequence) },
      { captureLegacyKinematicsFrame: (sequence) =>
        this.captureLegacyKinematicsFrame(sequence) }
    );
    const physicsExperiments = new GraphPhysicsExperimentRunner({
      captureArchitecturePhysicsInput: (sequence) =>
        this.captureArchitecturePhysicsInput(sequence)
    });
    this.architecturePhysicsParity = new GraphPhysicsParityService(
      { captureLegacyKinematicsFrame: (sequence) =>
        this.captureLegacyKinematicsFrame(sequence) },
      physicsExperiments
    );
    const noteRepository = new ObsidianNoteRepository<TFile>({
      listMarkdownFiles: () => this.app.vault.getMarkdownFiles(),
      getFile: (path) => {
        const file = this.app.vault.getAbstractFileByPath(path);
        return file instanceof TFile ? file : undefined;
      },
      getPath: (file) => file.path,
      getName: (file) => file.basename,
      getProperties: (file) => this.app.metadataCache.getFileCache(file)?.frontmatter,
      resolveLink: (candidate, sourcePath) => this.linkResolver.resolveLinkPath(candidate, sourcePath)
    });
    const relationshipTargetReader = new ObsidianRelationshipTargetReader({
      notes: noteRepository,
      getRelationshipType: (linkTypeId, contextId) => {
        const linkType = this.getLegacyRelationshipLinkType(linkTypeId, contextId);
        if (!linkType) return undefined;
        return {
          property: String(linkType.property ?? linkType.properties?.[0] ?? ""),
          properties: this.getLinkTypeExpansionProperties(linkType),
          direction: linkType.linkDiscoveryDirection ?? "outgoing"
        };
      }
    });
    const toggleService = new GraphBadgeToggleService(
      this.architectureQueries,
      relationshipTargetReader
    );
    const liveToggleExecutor = new LegacyGraphBadgeToggleExecutor<GraphNode, TFile, O3LinkType>({
      getNode: (nodeId) => this.nodeMap.get(nodeId),
      getFile: (sourcePath) => {
        const file = this.app.vault.getAbstractFileByPath(sourcePath);
        return file instanceof TFile ? file : undefined;
      },
      getLinkTypes: (node) => this.getPersistableBadgeLinkTypesForNode(node),
      normalizeLinkType: (value) => this.normalizeLinkType(value),
      isExpanded: (expansionId) => this.isBadgeExpansionExpanded(expansionId),
      toggle: ({ node, file, linkType }) => this.badgeExpansionCoordinator.expandFromNode(file, linkType, node.id)
    });
    const expansionBadgeReader = new LegacyGraphExpansionBadgeAdapter({
      getDefinitions: (contextId) => this.getPersistableBadgeLinkTypesForContext(contextId)
        .flatMap((linkType) => {
          const legacyLinkTypeId = this.linkTypeLegacyId(linkType);
          const linkTypeId = this.linkTypeBadgeId(linkType);
          if (!legacyLinkTypeId || !linkTypeId) return [];
          return [{
            linkTypeId,
            legacyLinkTypeId,
            label: String(linkType.key ?? linkType.property ?? "").trim() || linkTypeId,
            color: this.getBadgeBaseColor(legacyLinkTypeId, linkType.color),
            semantic: linkType.semantic === "parent"
              ? "parent" as const
              : linkType.semantic === "lens"
                ? "lens" as const
                : "link" as const,
            iconKind: getLinkTypeBadgeIconKind(linkType),
            linkTypeIcon: linkType.linkTypeIcon,
            duplicateNodes: linkType.linkDuplicateNodes === true
          }];
        }),
      hasRelationships: (noteId, linkTypeId) =>
        this.hasBadgeYamlLinks(noteId, linkTypeId)
    });
    const shadowComparator = new GraphBadgeToggleShadowComparator();
    const toggleExecutor = new GraphBadgeToggleShadowService(
      snapshotAdapter,
      architectureNoteReader,
      expansionBadgeReader,
      liveToggleExecutor,
      {
        getMaterializerOptions: () => ({ defaultNodeRadius: this.nodeRadius }),
        observe: (observation) => {
          const comparison = shadowComparator.compare(observation);
          if (comparison.status === "not-comparable") {
            if (comparison.reason === "legacy-not-applied") return;
            console.warn("[NosyGraph architecture shadow] Transition could not be compared.");
            return;
          }
          if (!comparison.matches) {
            console.warn("[NosyGraph architecture shadow] Legacy state disagreed with the calculated transition.");
          }
        }
      }
    );
    const toggleHandler = new GraphBadgeToggleHandler(toggleService, toggleExecutor);
    const badgePort = new LegacyBadgeCommandAdapter<GraphNode, TFile, O3LinkType>({
      getNode: (nodeId) => this.nodeMap.get(nodeId),
      getFile: (sourcePath) => {
        const file = this.app.vault.getAbstractFileByPath(sourcePath);
        return file instanceof TFile ? file : undefined;
      },
      getLinkTypes: (node) => this.getPersistableBadgeLinkTypesForNode(node),
      normalizeLinkType: (value) => this.normalizeLinkType(value),
      context: ({ node, linkType }) => this.badgeContext(node, linkType),
      handleNormalToggle: async (request) => { await toggleHandler.handle(request); },
      toggleLens: ({ node, linkType }) => this.toggleLensLinkType(node, linkType),
      toggle: ({ node, file, linkType }) => this.badgeExpansionCoordinator.expandFromNode(file, linkType, node.id),
      openInput: ({ node, linkType }, current) => this.openBadgeLinkInput(node.id, linkType, current),
      expandChain: ({ node, file, linkType }) => this.expandLinkTypeChainFromNode(file, linkType, node.id)
    });
    this.graphController = new GraphController(this.graphStore, {
      queries: this.architectureQueries,
      badgePort
    });

    for (const type of menuOptions.initialSelectedLinkTypes ?? []) {
      const t = String(type ?? "").trim();
      if (t.length > 0) {
        this.selectedLinkTypes.add(t);
      }
    }

    const initial = menuOptions.initialSettings;
    this.repulsionStrength = this.readRequiredSetting("repulsionStrength", initial.repulsionStrength);
    this.centerStrength = this.readRequiredSetting("centerStrength", initial.centerStrength);
    this.nodeRadius = this.readRequiredSetting("nodeRadius", initial.nodeRadius);
    this.nodeConnectionSizeMultiplier = this.readRequiredSetting("nodeConnectionSizeMultiplier", initial.nodeConnectionSizeMultiplier);
    this.nearRestVelocityThreshold = this.readRequiredSetting("nearRestVelocityThreshold", initial.nearRestVelocityThreshold);
    this.restVelocityThreshold = this.readRequiredSetting("restVelocityThreshold", initial.restVelocityThreshold);
    this.textFadeThreshold = this.normalizeTextFadeThreshold(initial.textFadeThreshold);
    if (Number.isFinite(menuOptions.nodeDragHoldDurationMs)) {
      this.dragHoldDurationMs = Math.max(0, Number(menuOptions.nodeDragHoldDurationMs));
    }
    if (typeof menuOptions.initialHideNodesWithoutSelectedLinkTypes === "boolean") {
      this.hideNodesWithoutSelectedLinkTypes = menuOptions.initialHideNodesWithoutSelectedLinkTypes;
    }
    this.layoutOptions = this.normalizeLayoutOptions(menuOptions.layoutOptions);
    this.activeLayoutId = this.resolveInitialLayoutId(menuOptions.initialLayoutId);
    this.disableDefaultLinkTypeList = menuOptions.disableDefaultLinkTypeList === true;
    if (typeof menuOptions.initialRootNodeRingColor === "string" && menuOptions.initialRootNodeRingColor.trim().length > 0) {
      this.rootNodeRingColor = menuOptions.initialRootNodeRingColor.trim();
    }
    if (typeof menuOptions.initialActiveNodeRingColor === "string" && menuOptions.initialActiveNodeRingColor.trim().length > 0) {
      this.activeNodeRingColor = menuOptions.initialActiveNodeRingColor.trim();
    }
    this.nearestActiveLinkedNodeEnabled = menuOptions.initialNearestActiveLinkedNodeEnabled !== false;
    if (typeof menuOptions.initialNearestActiveLinkedNodeColor === "string" && menuOptions.initialNearestActiveLinkedNodeColor.trim().length > 0) {
      this.nearestActiveLinkedNodeColor = menuOptions.initialNearestActiveLinkedNodeColor.trim();
    }
    const nearestOpacity = Number(menuOptions.initialNearestActiveLinkedNodeOpacityPercent);
    if (Number.isFinite(nearestOpacity)) {
      this.nearestActiveLinkedNodeOpacityPercent = Math.max(0, Math.min(100, Math.round(nearestOpacity)));
    }
    const badgeKey = this.normalizeKeyboardKey(menuOptions.initialShowAllLinkTypeBadgesKey);
    if (badgeKey) {
      this.showAllLinkTypeBadgesKey = badgeKey;
    }
    const freezeKey = this.normalizeKeyboardKey(menuOptions.initialFreezeGraphKey);
    if (freezeKey) {
      this.freezeGraphKey = freezeKey;
    }
    this.subnodeOpacity = this.normalizeOpacityPercent(menuOptions.initialSubnodeOpacityPercent, 78) / 100;
    this.iconOpacity = this.normalizeOpacityPercent(menuOptions.initialIconOpacityPercent, 100) / 100;
  }

  private readRequiredSetting(name: keyof GraphSimulationSettings, value: unknown): number {
    const n = Number(value);
    if (Number.isFinite(n)) {
      return n;
    }
    throw new Error(`[GraphEngine] Missing or invalid initial setting: ${name}`);
  }

  private normalizeLayoutId(layoutId: unknown): string {
    const normalized = String(layoutId ?? "").trim().toLowerCase();
    return normalized || FORCE_GRAPH_LAYOUT_ID;
  }

  private normalizeLayoutOptions(raw: GraphLayoutOption[] | undefined): GraphLayoutOption[] {
    const defaults: GraphLayoutOption[] = [
      { id: FORCE_GRAPH_LAYOUT_ID, label: "Force layout", enabled: true }
    ];
    if (!Array.isArray(raw) || raw.length === 0) {
      return defaults;
    }

    const out: GraphLayoutOption[] = [];
    const seen = new Set<string>();
    for (const item of raw) {
      if (!item || typeof item !== "object") continue;
      const id = this.normalizeLayoutId(item.id);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const label = String(item.label ?? "").trim() || id;
      out.push({
        id,
        label,
        enabled: item.enabled !== false
      });
    }

    if (!seen.has(FORCE_GRAPH_LAYOUT_ID)) {
      out.unshift({ id: FORCE_GRAPH_LAYOUT_ID, label: "Force layout", enabled: true });
    }

    return out.length > 0 ? out : defaults;
  }

  private resolveInitialLayoutId(layoutId: unknown): string {
    const requested = this.normalizeLayoutId(layoutId);
    const requestedOption = this.layoutOptions.find((option) => option.id === requested && option.enabled !== false);
    if (requestedOption) {
      return requestedOption.id;
    }
    return this.layoutOptions.find((option) => option.enabled !== false)?.id ?? FORCE_GRAPH_LAYOUT_ID;
  }

  private normalizeMenuSize(raw: Partial<LinkTypeMenuSize> | null | undefined): LinkTypeMenuSize {
    const width = Number(raw?.width);
    const height = Number(raw?.height);
    return {
      width: Number.isFinite(width) ? Math.max(220, Math.min(900, Math.round(width))) : 260,
      height: Number.isFinite(height) ? Math.max(180, Math.min(900, Math.round(height))) : 360
    };
  }

  private handleMenuPanelResized(): void {
    if (this.suppressMenuSizeChangedEvents) return;
    if (this.menuSizeEmitTimer !== null) {
      window.clearTimeout(this.menuSizeEmitTimer);
    }
    this.menuSizeEmitTimer = window.setTimeout(() => {
      this.menuSizeEmitTimer = null;
      this.menuOptions.onLinkTypeMenuSizeChange?.(this.getLinkTypeMenuSize());
    }, 180);
  }

  // =========================
  // INITIALIZATION
  // =========================

  init() {
    this.initCanvas();
    this.initMenus();
    this.observeStyleSettingsChanges();
    this.startSimulation();
  }

  destroy() {
    this.cancelBadgeGesture?.();
    this.destroyed = true;
    this.previewProjectSettings();
    this.openProjectGraph = undefined;
    this.projectSourceLinks = undefined;
    this.sourceLinksHost = undefined;
    this.pendingBadgeClipboardRefreshes.clear();
    this.pendingBadgeMembershipLensRefreshes.clear();
    if (this.animationFrame) {
      cancelAnimationFrame(this.animationFrame);
      this.animationFrame = null;
    }
    if (this.dragHoldTimer !== null) {
      window.clearTimeout(this.dragHoldTimer);
      this.dragHoldTimer = null;
    }
    for (const timer of this.nodeUnlockTimers.values()) {
      window.clearTimeout(timer);
    }
    this.nodeUnlockTimers.clear();
    for (const timer of this.badgeExpansionRefreshTimers.values()) {
      window.clearTimeout(timer);
    }
    this.badgeExpansionRefreshTimers.clear();
    if (this.menuSizeEmitTimer !== null) {
      window.clearTimeout(this.menuSizeEmitTimer);
      this.menuSizeEmitTimer = null;
    }
    this.clearNodeHoverPreview();
    if (this.styleSettingsRenderTimer !== null) {
      window.clearTimeout(this.styleSettingsRenderTimer);
      this.styleSettingsRenderTimer = null;
    }
    this.styleSettingsObserver?.disconnect();
    this.styleSettingsObserver = null;
    if (this.styleSettingsCssChangeRef) {
      this.app.workspace.offref(this.styleSettingsCssChangeRef);
      this.styleSettingsCssChangeRef = null;
    }
    this.menuPanelResizeObserver?.disconnect();
    this.menuPanelResizeObserver = null;

    window.removeEventListener("resize", this.onWindowResize);
    document.removeEventListener("mousedown", this.onOutsideClick, true);

    this.canvas?.removeEventListener("wheel", this.onWheelBound);
    this.canvas?.removeEventListener("mousedown", this.onMouseDownBound);
    this.canvas?.removeEventListener("dblclick", this.onDoubleClickBound);
    this.canvas?.removeEventListener("contextmenu", this.onContextMenuBound);
    this.badgeOverlay?.removeEventListener("mouseover", this.onBadgeHover);
    this.badgeOverlay?.removeEventListener("mouseout", this.onBadgeHover);
    this.badgeOverlay?.removeEventListener("wheel", this.onWheelBound);
    this.badgeOverlay?.removeEventListener("mousedown", this.onMouseDownBound);
    this.badgeOverlay?.removeEventListener("dblclick", this.onDoubleClickBound);
    this.badgeOverlay?.removeEventListener("contextmenu", this.onContextMenuBound);
    this.badgeOverlay?.removeEventListener("dragstart", this.onNativeDragStartBound);
    this.badgeOverlay?.removeEventListener("dragover", this.onNativeDragOverBound);
    this.badgeOverlay?.removeEventListener("drop", this.onNativeDropBound);
    this.badgeOverlay?.removeEventListener("dragend", this.onNativeDragEndBound);
    this.container?.ownerDocument.defaultView?.removeEventListener("blur", this.onContainerBlurBound);
    this.container?.removeEventListener("pointercancel", this.onContainerBlurBound);
    this.container?.ownerDocument.defaultView?.removeEventListener("mousemove", this.onMouseMoveBound);
    this.container?.ownerDocument.defaultView?.removeEventListener("mouseup", this.onMouseUpBound);
    this.simulationFrozenByHotkey = false;
    this.container?.removeEventListener("keydown", this.onContainerKeyDownBound);
    this.container?.removeEventListener("keyup", this.onContainerKeyUpBound);
    this.container?.removeEventListener("blur", this.onContainerBlurBound);
    this.container?.removeEventListener("focusin", this.onGraphTabFocusBound);

    this.menuPanel?.remove();
    this.menuButton?.remove();
    this.fitButton?.remove();
    this.settingsPanel?.remove();
    this.settingsButton?.remove();
    this.retainedBadges?.clear();
    this.badgeStrips?.clear();
    this.hoveredBadge = undefined;
    this.badgeOverlay?.remove();
    this.parentOverlay?.remove();
    this.hoverPreviewTargetEl?.remove();
    this.hoverPreviewTargetEl = null;
    for (const view of this.ganttLenses.values()) view.destroy();
    this.ganttLenses.clear();
    this.canvas?.remove();
    this.transparentDragImage?.remove();
    this.transparentDragImage = null;

    for (const button of this.nodePinButtons.values()) {
      button.remove();
    }
    this.nodePinButtons.clear();
    for (const button of this.nodeLensButtons.values()) {
      button.remove();
    }
    this.nodeLensButtons.clear();
  }

  private observeStyleSettingsChanges(): void {
    if (this.styleSettingsObserver) return;
    const scheduleRender = () => {
      if (this.styleSettingsRenderTimer !== null) {
        window.clearTimeout(this.styleSettingsRenderTimer);
      }
      this.styleSettingsRenderTimer = window.setTimeout(() => {
        this.styleSettingsRenderTimer = null;
        this.requestRender();
      }, 50);
    };
    this.styleSettingsObserver = new MutationObserver(() => {
      scheduleRender();
    });
    this.styleSettingsObserver.observe(document.head, {
      attributes: true,
      childList: true,
      characterData: true,
      subtree: true
    });
    this.styleSettingsObserver.observe(document.body, {
      attributes: true,
      attributeFilter: ["class", "style"]
    });
    this.styleSettingsCssChangeRef = this.app.workspace.on("css-change", scheduleRender);
  }

  // =========================
  // CANVAS + UI
  // =========================

  private onWheelBound = (e: WheelEvent) => this.onWheel(e);
  private onMouseDownBound = (e: MouseEvent) => this.onMouseDown(e);
  private onMouseMoveBound = (e: MouseEvent) => this.onMouseMove(e);
  private onMouseUpBound = (e: MouseEvent) => this.onMouseUp(e);
  private onDoubleClickBound = (e: MouseEvent) => this.onDoubleClick(e);
  private onContextMenuBound = (e: MouseEvent) => this.onContextMenu(e);
  private onNativeDragStartBound = (e: DragEvent) => this.onNativeDragStart(e);
  private onNativeDragOverBound = (e: DragEvent) => this.onNativeDragOver(e);
  private onNativeDropBound = (e: DragEvent) => this.onNativeDrop(e);
  private onNativeDragEndBound = (e: DragEvent) => this.onNativeDragEnd(e);
  private onContainerKeyDownBound = (e: KeyboardEvent) => this.onContainerKeyDown(e);
  private onContainerKeyUpBound = (e: KeyboardEvent) => this.onContainerKeyUp(e);
  private onContainerBlurBound = () => {
    if (this.isDraggingNode || this.pressedNode) this.finishNativeGraphDrag(false);
    this.releaseShortcuts();
  };
  private onGraphTabFocusBound = (event: FocusEvent) => {
    if (event.target === this.container) this.onGraphTabInteraction?.();
  };

  private initCanvas() {
    this.container.empty();

    this.container.classList.add("o3-graph-view");
    setStyle(this.container, "position", "relative");
    setStyle(this.container, "overflow", "hidden");
    this.container.tabIndex = 0;

    this.canvas = this.container.createEl("canvas");
    setStyle(this.canvas, "position", "absolute");
    setStyle(this.canvas, "inset", "0");
    setStyle(this.canvas, "zIndex", "0");

    this.hoverPreviewTargetEl = this.container.createDiv();
    setStyle(this.hoverPreviewTargetEl, "position", "absolute");
    setStyle(this.hoverPreviewTargetEl, "width", "1px");
    setStyle(this.hoverPreviewTargetEl, "height", "1px");
    setStyle(this.hoverPreviewTargetEl, "pointerEvents", "none");
    setStyle(this.hoverPreviewTargetEl, "opacity", "0");
    setStyle(this.hoverPreviewTargetEl, "zIndex", "1");

    this.ctx = this.canvas.getContext("2d")!;
    this.initializeSize();

    window.addEventListener("resize", this.onWindowResize);
    document.addEventListener("mousedown", this.onOutsideClick, true);

    this.canvas.addEventListener("wheel", this.onWheelBound, { passive: false });
    this.canvas.addEventListener("mousedown", this.onMouseDownBound);
    this.canvas.addEventListener("dblclick", this.onDoubleClickBound);
    this.canvas.addEventListener("contextmenu", this.onContextMenuBound);
    this.container?.ownerDocument.defaultView?.addEventListener("blur", this.onContainerBlurBound);
    this.container?.addEventListener("pointercancel", this.onContainerBlurBound);
    this.container?.ownerDocument.defaultView?.addEventListener("mousemove", this.onMouseMoveBound);
    this.container?.ownerDocument.defaultView?.addEventListener("mouseup", this.onMouseUpBound);
    this.container.addEventListener("keydown", this.onContainerKeyDownBound);
    this.container.addEventListener("keyup", this.onContainerKeyUpBound);
    this.container.addEventListener("blur", this.onContainerBlurBound);
    this.container.addEventListener("focusin", this.onGraphTabFocusBound);
  }

  private onContainerKeyDown(e: KeyboardEvent): void {
    if (e.key === "Escape" && this.isDraggingNode) {
      this.finishNativeGraphDrag(false);
      return;
    }
    if (e.ctrlKey || e.metaKey || e.key === "AltGraph") this.simulationFrozenByHotkey = false;
    if (shortcutPopup(this.container?.ownerDocument) || this.isEditableKeyboardTarget(e.target)
        || this.isEditableKeyboardTarget(this.container?.ownerDocument?.activeElement ?? null)) return;
    if (e.altKey) {
      this.isAltPressed = true;
      if (this.dragPointerClient.x || this.dragPointerClient.y) {
        this.updateGraphLensCursor(this.dragPointerClient.x, this.dragPointerClient.y);
      }
    }
    this.pendingGraphTabSelection = undefined;
    this.onGraphTabInteraction?.();
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && this.normalizeKeyboardKey(e.key) === "x") {
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) void this.menuOptions.onCutSelectedNodes?.(this.getSelectedNodeCutRefs());
      return;
    }
    if ((e.ctrlKey || e.metaKey) && !e.altKey && this.normalizeKeyboardKey(e.key) === "c") {
      e.preventDefault();
      e.stopPropagation();
      void this.menuOptions.onCopySelectedNodeLinks?.();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && !e.altKey && this.normalizeKeyboardKey(e.key) === "a") {
      e.preventDefault();
      e.stopPropagation();
      this.selectAllNodes();
      return;
    }
    if (startsReveal(e, this.showAllLinkTypeBadgesKey)) {
      if (this.showAllLinkTypeBadgesHeld) return;
      this.showAllLinkTypeBadgesHeld = true;
      this.badgesDirty = true;
      this.requestRender();
      return;
    }
    if (startsFreeze(e, this.freezeGraphKey)) {
      if (this.simulationFrozenByHotkey) return;
      this.simulationFrozenByHotkey = true;
      this.requestRender();
    }
  }

  private onContainerKeyUp(e: KeyboardEvent): void {
    if (e.key === "Alt") this.isAltPressed = false;
    if (this.dragPointerClient.x || this.dragPointerClient.y) {
      this.updateGraphLensCursor(this.dragPointerClient.x, this.dragPointerClient.y);
    }
    if (this.normalizeKeyboardKey(e.key) === this.showAllLinkTypeBadgesKey) {
      this.showAllLinkTypeBadgesHeld = false;
      this.badgesDirty = true;
      this.requestRender();
      return;
    }
    if (this.normalizeKeyboardKey(e.key) === this.freezeGraphKey) {
      this.simulationFrozenByHotkey = false;
      this.requestRender();
    }
  }

  releaseShortcuts(): void {
    if (!this.marqueeSelection && !this.isAltPressed && !this.showAllLinkTypeBadgesHeld && !this.simulationFrozenByHotkey) return;
    this.endMarqueeSelection();
    this.isAltPressed = false;
    this.showAllLinkTypeBadgesHeld = false;
    this.simulationFrozenByHotkey = false;
    this.badgesDirty = true;
    this.requestRender();
  }

  initializeSize(): void {
    this.handleResize(this.container.clientWidth, this.container.clientHeight, { reheat: false });
  }

  handleResize(width: number, height: number, options?: { reheat?: boolean }): void {
    if (!this.canvas) return;
    const w = Math.floor(Number(width));
    const h = Math.floor(Number(height));
    if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return;

    if (this.canvas.width === w && this.canvas.height === h) {
      return;
    }

    this.canvas.width = w;
    this.canvas.height = h;

    if (!this.graphState?.viewport && !this.hasInitializedGravityCenteredViewport) {
      this.centerViewportOnGravityCenter({ emit: false });
    }

    // Keep overlays in sync with the canvas coordinate space without rebuilding the graph.
    this.refreshBadges();
    this.safeDraw();
    if (options?.reheat !== false) {
      this.reheatSimulation(0.3, "resize");
    }
  }

  private initMenus() {
    const overlay = this.container.createDiv();
    setStyle(overlay, "position", "absolute");
    setStyle(overlay, "top", "8px");
    setStyle(overlay, "left", "8px");
    setStyle(overlay, "zIndex", "2");
    setStyle(overlay, "display", "block");

    const buttonRow = overlay.createDiv();
    setStyle(buttonRow, "display", "flex");
    setStyle(buttonRow, "gap", "8px");
    setStyle(buttonRow, "alignItems", "center");

    this.menuButton = buttonRow.createEl("button");
    this.menuButton.type = "button";
    this.menuButton.textContent = "Link Types ";
    setStyle(this.menuButton, "display", "flex");
    setStyle(this.menuButton, "alignItems", "center");
    setStyle(this.menuButton, "gap", "6px");
    setStyle(this.menuButton, "padding", "6px 10px");
    setStyle(this.menuButton, "cursor", "pointer");

    this.fitButton = this.container.createEl("button");
    this.fitButton.type = "button";
    this.fitButton.textContent = "⤢";
    this.fitButton.title = "Fit graph to content";
    setStyle(this.fitButton, "position", "absolute");
    setStyle(this.fitButton, "left", "8px");
    setStyle(this.fitButton, "bottom", "8px");
    setStyle(this.fitButton, "zIndex", "3");
    setStyle(this.fitButton, "display", "inline-flex");
    setStyle(this.fitButton, "alignItems", "center");
    setStyle(this.fitButton, "justifyContent", "center");
    setStyle(this.fitButton, "width", "30px");
    setStyle(this.fitButton, "height", "30px");
    setStyle(this.fitButton, "padding", "0");
    setStyle(this.fitButton, "cursor", "pointer");
    setStyle(this.fitButton, "fontSize", "16px");
    setStyle(this.fitButton, "lineHeight", "1");
    setStyle(this.fitButton, "borderRadius", "6px");

    this.menuCount = this.menuButton.createSpan();
    this.menuCount.textContent = "0";
    setStyle(this.menuCount, "minWidth", "18px");
    setStyle(this.menuCount, "height", "18px");
    setStyle(this.menuCount, "padding", "0 6px");
    setStyle(this.menuCount, "borderRadius", "999px");
    setStyle(this.menuCount, "background", "var(--interactive-accent, #6b8cff)");
    setStyle(this.menuCount, "color", "white");
    setStyle(this.menuCount, "fontSize", "11px");
    setStyle(this.menuCount, "lineHeight", "18px");
    setStyle(this.menuCount, "textAlign", "center");

    this.menuPanel = overlay.createDiv();
    setStyle(this.menuPanel, "display", "none");
    setStyle(this.menuPanel, "position", "absolute");
    setStyle(this.menuPanel, "top", "36px");
    setStyle(this.menuPanel, "left", "0");
    setStyle(this.menuPanel, "width", "260px");
    setStyle(this.menuPanel, "height", "360px");
    setStyle(this.menuPanel, "overflow", "hidden");
    setStyle(this.menuPanel, "resize", "both");
    setStyle(this.menuPanel, "minWidth", "220px");
    setStyle(this.menuPanel, "minHeight", "180px");
    setStyle(this.menuPanel, "maxWidth", "min(90vw, 900px)");
    setStyle(this.menuPanel, "maxHeight", "min(85vh, 900px)");
    setStyle(this.menuPanel, "display", "none");
    setStyle(this.menuPanel, "flexDirection", "column");
    setStyle(this.menuPanel, "padding", "8px");
    setStyle(this.menuPanel, "borderRadius", "8px");
    setStyle(this.menuPanel, "border", "1px solid var(--background-modifier-border)");
    setStyle(this.menuPanel, "background", "var(--background-primary)");
    setStyle(this.menuPanel, "boxShadow", "0 8px 24px rgba(0,0,0,0.2)");

    this.settingsButton = buttonRow.createEl("button");
    this.settingsButton.type = "button";
    this.settingsButton.textContent = "⚙";
    this.settingsButton.title = "Graph settings";
    setStyle(this.settingsButton, "display", "inline-flex");
    setStyle(this.settingsButton, "alignItems", "center");
    setStyle(this.settingsButton, "justifyContent", "center");
    setStyle(this.settingsButton, "width", "30px");
    setStyle(this.settingsButton, "height", "30px");
    setStyle(this.settingsButton, "padding", "0");
    setStyle(this.settingsButton, "fontSize", "16px");
    setStyle(this.settingsButton, "lineHeight", "1");
    setStyle(this.settingsButton, "borderRadius", "6px");
    setStyle(this.settingsButton, "cursor", "pointer");

    this.settingsPanel = overlay.createDiv();
    setStyle(this.settingsPanel, "display", "none");
    setStyle(this.settingsPanel, "position", "absolute");
    setStyle(this.settingsPanel, "top", "36px");
    setStyle(this.settingsPanel, "left", "0");
    setStyle(this.settingsPanel, "width", "280px");
    setStyle(this.settingsPanel, "padding", "10px");
    setStyle(this.settingsPanel, "borderRadius", "8px");
    setStyle(this.settingsPanel, "border", "1px solid var(--background-modifier-border)");
    setStyle(this.settingsPanel, "background", "var(--background-primary)");
    setStyle(this.settingsPanel, "boxShadow", "0 8px 24px rgba(0,0,0,0.2)");

    this.badgeOverlay = this.container.createDiv();
    setStyle(this.badgeOverlay, "position", "absolute");
    setStyle(this.badgeOverlay, "inset", "0");
    setStyle(this.badgeOverlay, "zIndex", "1");
    setStyle(this.badgeOverlay, "pointerEvents", "auto");
    this.badgeOverlay.draggable = false;
    this.badgeOverlay.addEventListener("mouseover", this.onBadgeHover);
    this.badgeOverlay.addEventListener("mouseout", this.onBadgeHover);
    this.badgeOverlay.addEventListener("wheel", this.onWheelBound, { passive: false });
    this.badgeOverlay.addEventListener("mousedown", this.onMouseDownBound);
    this.badgeOverlay.addEventListener("dblclick", this.onDoubleClickBound);
    this.badgeOverlay.addEventListener("contextmenu", this.onContextMenuBound);
    this.badgeOverlay.addEventListener("dragstart", this.onNativeDragStartBound);
    this.badgeOverlay.addEventListener("dragover", this.onNativeDragOverBound);
    this.badgeOverlay.addEventListener("drop", this.onNativeDropBound);
    this.badgeOverlay.addEventListener("dragend", this.onNativeDragEndBound);

    this.parentOverlay = this.container.createDiv();
    setStyle(this.parentOverlay, "position", "absolute");
    setStyle(this.parentOverlay, "display", "none");
    setStyle(this.parentOverlay, "zIndex", "4");
    setStyle(this.parentOverlay, "minWidth", "220px");
    setStyle(this.parentOverlay, "maxWidth", "300px");
    setStyle(this.parentOverlay, "padding", "8px");
    setStyle(this.parentOverlay, "borderRadius", "8px");
    setStyle(this.parentOverlay, "border", "1px solid var(--background-modifier-border)");
    setStyle(this.parentOverlay, "background", "var(--background-primary)");
    setStyle(this.parentOverlay, "boxShadow", "0 8px 24px rgba(0,0,0,0.2)");

    this.menuSearch = this.menuPanel.createEl("input");
    this.menuSearch.type = "text";
    this.menuSearch.placeholder = "Search link types...";
    setStyle(this.menuSearch, "width", "100%");
    setStyle(this.menuSearch, "marginBottom", "8px");
    setStyle(this.menuSearch, "display", this.disableDefaultLinkTypeList ? "none" : "block");

    this.menuList = this.menuPanel.createDiv();
    setStyle(this.menuList, "flex", "1");
    setStyle(this.menuList, "minHeight", "0");
    setStyle(this.menuList, "overflowY", "auto");

    this.menuButton.addEventListener("mousedown", (e) => {
      e.stopPropagation();
      this.settingsOpen = false;
      this.menuOpen = !this.menuOpen;
      this.syncPanelVisibility();
      if (this.menuOpen) {
        this.renderLinkTypeMenu();
      }
    });

    this.settingsButton.addEventListener("mousedown", (e) => {
      e.stopPropagation();
      this.menuOpen = false;
      this.settingsOpen = !this.settingsOpen;
      this.syncPanelVisibility();
    });

    this.menuSearch.addEventListener("input", () => {
      this.menuSearchTerm = this.menuSearch.value.toLowerCase().trim();
      this.renderLinkTypeMenu();
    });

    this.fitButton.addEventListener("mousedown", (e) => {
      e.stopPropagation();
      this.fitToNodes({ padding: 48, maxZoom: 1.8 });
      this.reheatSimulation(0.2, "fit-to-content");
    });

    [this.menuPanel, this.menuButton, this.fitButton, this.settingsPanel, this.settingsButton, this.parentOverlay].forEach(el => {
      ["mousedown", "mouseup", "mousemove", "click", "wheel"].forEach(evt => {
        el.addEventListener(evt, (e) => e.stopPropagation());
      });
    });

    this.buildSettingsMenu();
    this.setLinkTypeMenuSize(this.menuOptions.initialLinkTypeMenuSize);
    if (typeof ResizeObserver !== "undefined") {
      this.menuPanelResizeObserver = new ResizeObserver(() => this.handleMenuPanelResized());
      this.menuPanelResizeObserver.observe(this.menuPanel);
    }
    this.syncPanelVisibility();
    this.updateMenuCounter();
  }

  private syncPanelVisibility() {
    setStyle(this.menuPanel, "display", this.menuOpen ? "flex" : "none");
    setStyle(this.settingsPanel, "display", this.settingsOpen ? "block" : "none");
  }

  // =========================
  // INCREMENTAL GRAPH UPDATE
  // =========================

  updateGraph(files: TFile[], options: GraphUpdateOptions = {}) {
    const previousGraphState = this.graphState;
    const embeddedBadgeKeys = new Set(
      Array.from(this.expandedByBadge.keys()).filter((badgeKey) => {
        const separator = badgeKey.lastIndexOf("::");
        const sourceNodeId = separator > 0 ? badgeKey.slice(0, separator) : "";
        return Boolean(sourceNodeId && this.nodeMap.get(sourceNodeId)?.stateOwnerPath);
      })
    );
    const preservedEmbeddedExpandedByBadge = new Map(
      Array.from(this.expandedByBadge.entries())
        .filter(([badgeKey]) => embeddedBadgeKeys.has(badgeKey))
        .map(([badgeKey, paths]) => [badgeKey, new Set(paths)])
    );
    const preservedEmbeddedExpansionNodes = new Map(
      Array.from(this.expansionNodes.entries())
        .filter(([badgeKey]) => embeddedBadgeKeys.has(badgeKey))
        .map(([badgeKey, nodeIds]) => [badgeKey, new Set(nodeIds)])
    );
    const preservedEmbeddedExpansionParents = new Map(
      Array.from(this.expansionParent.entries())
        .filter(([badgeKey]) => embeddedBadgeKeys.has(badgeKey))
    );
    this.lastFiles = files;
    this.lastLinkTypeSourceFiles = options.linkTypeSourceFiles ?? files;
    this.currentFiles = new Set(files.map((f) => f.path));
    this.badgeYamlLinkPresenceCache.clear();
    // The expansion service holds this Set across graph updates.
    this.rootFilePaths.clear();
    for (const path of options.rootFilePaths ?? files.map(f => f.path)) {
      if (path.trim()) this.rootFilePaths.add(path.trim());
    }
    this.filterFilePaths = new Set((options.filterFilePaths ?? []).map((path) => String(path ?? "").trim()).filter(Boolean));
    this.currentFilterId = String(options.filterId ?? "").trim() || null;
    this.edgeLinkTypeDefinitions = options.edgeLinkTypeDefinitions;
    this.overlayLinkTypeDefinitions = options.overlayLinkTypeDefinitions;
    this.refreshEmbeddedEdgeDefinitions(options.knownLinkTypeDefinitions ?? []);
    this.overlayLinkTypes = new Set((options.overlayLinkTypes ?? []).map((type) => this.normalizeLinkType(type)).filter(Boolean));
    this.visibleLinkTypes = new Set((options.visibleLinkTypes ?? []).map((type) => this.normalizeLinkType(type).toLowerCase()).filter(Boolean));
    this.visibleLinkTypeLineStyle = this.normalizeGraphLineStyle(options.visibleLinkTypeLineStyle, "dashed");
    this.discoveredLinkLineStyle = this.normalizeGraphLineStyle(options.discoveredLinkLineStyle, "normal");
    this.graphBackgroundColor = this.normalizeCssColor(options.graphBackgroundColor);
    this.showNodeIcons = options.showNodeIcons !== false;
    this.visibleNodeBadgeLinkTypes = this.normalizeBadgeLinkTypeDefinitions(options.visibleLinkTypeDefinitions ?? []);
    for (const linkType of this.visibleNodeBadgeLinkTypes) {
      this.registerLinkTypeRuntimeConfig(linkType);
    }
    for (const badgeKey of this.expansionDefinitionIds.keys()) {
      if (!embeddedBadgeKeys.has(badgeKey)) this.expansionDefinitionIds.delete(badgeKey);
    }
    this.expandedByBadge.clear();
    this.expansionNodes.clear();
    this.nodeOwners.clear();
    this.expansionParent.clear();
    for (const [badgeKey, paths] of preservedEmbeddedExpandedByBadge) {
      this.expandedByBadge.set(badgeKey, paths);
    }
    for (const [badgeKey, nodeIds] of preservedEmbeddedExpansionNodes) {
      this.expansionNodes.set(badgeKey, nodeIds);
    }
    for (const [badgeKey, parentKey] of preservedEmbeddedExpansionParents) {
      this.expansionParent.set(badgeKey, parentKey);
    }
    this.hoveredExpansionKey = null;
    this.hoveredHighlightNodes = null;
    const limit = Number(options.nodeLimit);
    this.lastNodeLimit = Number.isFinite(limit) ? Math.max(1, Math.round(limit)) : Number.POSITIVE_INFINITY;
    this.lastDisableLinkTypeDiscovery = options.disableLinkTypeDiscovery === true;
    this.graphState = options.graphState ?? null;
    if (this.graphState !== previousGraphState) {
      this.hasRestoredViewportFromState = false;
      this.hasInitializedGravityCenteredViewport = false;
    }
    this.syncPinnedNodePathsFromGraphState();
    this.lastDebugMeta = options.debugMeta ?? {};
    this.lastLabels = options.labels ?? new Map<string, string>();
    this.parentLinkTypeCache.clear();
    this.directionLayoutDirty = true;

    this.isReconcilingGraphTopology = true;
    try {
      this.rebuildEdges(files, this.lastLinkTypeSourceFiles);
    } finally {
      this.isReconcilingGraphTopology = false;
    }
    if (this.graphState && !this.hasRestoredViewportFromState) {
      this.applyGraphViewportState();
    }
    if (!this.graphState?.viewport && !this.hasInitializedGravityCenteredViewport) {
      this.centerViewportOnGravityCenter({ emit: false });
    }
  }

  private syncPinnedNodePathsFromGraphState(): void {
    this.pinnedNodePaths.clear();
    const pinned = this.graphState?.pinned;
    if (!pinned) return;

    for (const [path, position] of Object.entries(pinned)) {
      const normalizedPath = String(path ?? "").trim();
      if (!normalizedPath) continue;
      const x = Number((position as { x?: unknown })?.x);
      const y = Number((position as { y?: unknown })?.y);
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      this.pinnedNodePaths.add(this.resolvePersistedNodeIdToRuntimeId(normalizedPath));
    }

    for (const [nodeId, nodeState] of Object.entries(this.graphState?.nodes ?? {})) {
      const normalizedNodeId = String(nodeId ?? "").trim();
      if (!normalizedNodeId || nodeState?.pinned !== true) continue;
      this.pinnedNodePaths.add(this.resolvePersistedNodeIdToRuntimeId(normalizedNodeId));
    }
  }

  private rebuildEdges(
    files: TFile[] = this.getCurrentFilesAsTFiles(),
    linkTypeSourceFiles: TFile[] = files
  ) {
    this.rememberCurrentNodePositions();
    const fileSet = new Set(files.map(f => f.path));
    const embeddedEdges = this.edges.filter((edge) => {
      const from = this.nodeMap.get(edge.from);
      const to = this.nodeMap.get(edge.to);
      return Boolean(
        from?.stateOwnerPath
        && to?.stateOwnerPath
        && from.embeddedInstanceId
        && from.embeddedInstanceId === to.embeddedInstanceId
        && edge.mode !== "visible"
      );
    });
    this.edges = [];
    this.nodeConnectionCountsDirty = true;
    this.duplicateNodeSourceById.clear();
    this.duplicateNodeIdsBySourcePath.clear();
    this.hoveredDuplicateNodeIds = null;
    // Preserve duplicate-instance identity across rebuild passes so nested duplicate expansions
    // can safely use duplicate parents as edge sources.
    for (const [nodeId, node] of this.nodeMap.entries()) {
      if (node.stateOwnerPath || node.embeddedInstanceId) continue;
      const sourcePath = String(node?.sourcePath ?? "").trim();
      if (!sourcePath) continue;
      if (sourcePath === String(nodeId ?? "").trim()) continue;
      this.duplicateNodeSourceById.set(nodeId, sourcePath);
      if (!this.duplicateNodeIdsBySourcePath.has(sourcePath)) {
        this.duplicateNodeIdsBySourcePath.set(sourcePath, new Set<string>());
      }
      this.duplicateNodeIdsBySourcePath.get(sourcePath)!.add(nodeId);
    }
    // Also seed from persisted expansion keys, which may reference duplicate parent
    // instances not currently present in nodeMap.
    for (const badgeKey of this.expandedByBadge.keys()) {
      const separator = badgeKey.lastIndexOf("::");
      if (separator < 0) continue;
      const sourceNodeId = badgeKey.slice(0, separator);
      if (this.nodeMap.get(sourceNodeId)?.stateOwnerPath) continue;
      const sourcePath = this.tryGetDuplicateSourcePathFromId(sourceNodeId);
      if (!sourcePath) continue;
      this.duplicateNodeSourceById.set(sourceNodeId, sourcePath);
      if (!this.duplicateNodeIdsBySourcePath.has(sourcePath)) {
        this.duplicateNodeIdsBySourcePath.set(sourcePath, new Set<string>());
      }
      this.duplicateNodeIdsBySourcePath.get(sourcePath)!.add(sourceNodeId);
    }

    const seen = new Set<string>();
    const discoveredTypes = this.lastDisableLinkTypeDiscovery
      ? new Set<string>()
      : this.collectDiscoveredTypes(linkTypeSourceFiles);
    const selectedCandidates = this.getSelectedEdgeCandidates();
    const selectedTypeSourceNodeIds = this.lastDisableLinkTypeDiscovery
      ? new Set<string>()
      : this.collectSelectedTypeSourceNodeIds(linkTypeSourceFiles);

    for (const file of files) {
      for (const edge of this.collectOrdinaryEdges(file, selectedCandidates, (path) => fileSet.has(path))) {
        this.pushEdge(seen, edge.source, edge.target, edge.type, { definitionId: edge.definitionId });
      }
    }

    // Runtime badge expansions must remain visible even when link-type menu filters are active.
    const runtimeNodeIds = new Set(this.nodeMap.keys());
    const replayPaths = new Map<string, Set<string>>();
    for (const [badgeKey, targetPaths] of this.expandedByBadge.entries()) {
      const separator = badgeKey.lastIndexOf("::");
      if (separator < 0) continue;
      const sourceNodeId = badgeKey.slice(0, separator);
      const linkType = badgeKey.slice(separator + 2);
      if (!sourceNodeId || !linkType) continue;
      if (this.nodeMap.get(sourceNodeId)?.stateOwnerPath) continue;
      const candidate = this.getExpansionEdgeCandidate(sourceNodeId, linkType);
      if (!candidate || this.getEdgeCandidateSemantic(candidate) === "parent") continue;
      const sourcePath = this.getSourcePathForNodeId(sourceNodeId);
      if (!sourcePath) continue;
      if (!isExpansionSourceAvailable(sourcePath, sourceNodeId, fileSet, runtimeNodeIds)) continue;

      const eligibleTargets = this.getReplayRelationshipPaths(sourcePath, candidate, replayPaths);
      const property = candidate.property;
      const duplicateMode = candidate.definition?.linkDuplicateNodes ?? this.isLinkDuplicateNodesEnabled(property);
      for (const targetPath of targetPaths) {
        if (eligibleTargets && !eligibleTargets.has(targetPath)) continue;
        const targetNodeId = duplicateMode
          ? this.resolveRuntimeTargetNodeId(sourceNodeId, targetPath, property, {
              preferExistingVisibleTarget: this.isVisibleEdgeProperty(property)
            })
          : targetPath;
        if (!fileSet.has(targetPath) && !this.nodeMap.has(targetNodeId)) continue;
        this.pushEdge(seen, sourceNodeId, targetNodeId, property, { definitionId: candidate.definition?.definitionId });
      }
    }

    this.addOverlayEdges(seen, files);
    this.addVisibleLinkTypeEdges(seen, files);
    this.nodeConnectionCountsDirty = true;

    const visibleFiles = this.computeVisibleFiles(files, selectedTypeSourceNodeIds);
    const visibleIds = new Set(visibleFiles.map(file => file.path));
    this.baseNodeIds = new Set(visibleIds);
    this.edges = this.edges.filter(edge =>
      this.isNodeVisibleAfterFileFilter(edge.from, visibleIds)
      && this.isNodeVisibleAfterFileFilter(edge.to, visibleIds)
    );
    const previousNodeIds = new Set(this.nodes.map((node) => node.id));
    this.syncNodes(visibleFiles);
    this.syncDuplicateNodesFromEdges();
    for (const edge of embeddedEdges) {
      if (!this.nodeMap.has(edge.from) || !this.nodeMap.has(edge.to)) continue;
      const eligible = this.reconcileEmbeddedRelationshipEdge(edge, replayPaths);
      if (eligible) this.edges.push(eligible);
    }
    for (const key of this.embeddedGraphContainers.keys()) this.addEmbeddedVisibleLinkTypeEdges(key);
    this.renderBadges();
    this.reapplyExpandedParentRequests();
    this.updateNodeColors();
    this.availableLinkTypes = discoveredTypes;
    this.directionLayoutDirty = true;
    this.badgesDirty = true;
    this.debug("rebuildEdges", {
      filesCount: files.length,
      linkTypeSourceFilesCount: linkTypeSourceFiles.length,
      nodeLimit: this.lastNodeLimit,
      selectedLinkTypes: Array.from(this.selectedLinkTypes).sort((a, b) => a.localeCompare(b)),
      discoveredTypesCount: discoveredTypes.size,
      discoveredTypesSample: Array.from(discoveredTypes).sort((a, b) => a.localeCompare(b)).slice(0, 30),
      visibleNodeCount: visibleFiles.length,
      edgesCount: this.edges.length,
      selectedTypeSourceNodeCount: selectedTypeSourceNodeIds.size,
      overlayLinkTypes: Array.from(this.overlayLinkTypes).sort((a, b) => a.localeCompare(b)),
      visibleLinkTypes: Array.from(this.visibleLinkTypes).sort((a, b) => a.localeCompare(b)),
      debugMeta: this.lastDebugMeta
    });
    this.normalizeSelectedTypes();
    this.updateMenuCounter();
    this.refreshNearestActiveLinkedNode();
    if (this.menuOpen) {
      this.renderLinkTypeMenu();
    }
    const topologySignature = this.buildTopologySignature();
    const topologyChanged = topologySignature !== this.lastTopologySignature;
    this.lastTopologySignature = topologySignature;
    if (topologyChanged) {
      this.legacyStructuralRevision += 1;
      this.freezeExistingNodesForTopologyUpdate(previousNodeIds);
      this.startSimulation();
    } else {
      this.requestRender();
    }
  }

  private getCurrentFilesAsTFiles(): TFile[] {
    const files: TFile[] = [];
    for (const path of this.currentFiles) {
      const file = this.app.vault.getAbstractFileByPath(path);
      if (file instanceof TFile) {
        files.push(file);
      }
    }
    return files;
  }

  private reconcileCurrentFilesFromVisibleState(): void {
    const next = new Set<string>();
    const expansionNodeIds = new Set<string>();
    const duplicateExpansionTargetPaths = new Set<string>();
    for (const [badgeKey, nodeIds] of this.expansionNodes.entries()) {
      for (const nodeId of nodeIds) expansionNodeIds.add(nodeId);
      const separator = badgeKey.lastIndexOf("::");
      const linkType = separator > 0 ? this.normalizeLinkType(badgeKey.slice(separator + 2)) : "";
      if (this.activeLinkTypeDuplicateNodesByProperty.get(linkType) !== true) continue;
      for (const targetPath of this.expandedByBadge.get(badgeKey) ?? []) {
        if (targetPath) duplicateExpansionTargetPaths.add(targetPath);
      }
    }
    // Remove stale canonical copies left by the old reconciliation behavior. The
    // badge-owned duplicate instances remain and are the only nodes that should
    // represent these targets while the badge is expanded.
    const staleCanonicalNodeIds = this.nodes
      .filter((node) =>
        !node.stateOwnerPath
        && duplicateExpansionTargetPaths.has(node.sourcePath)
        && !expansionNodeIds.has(node.id)
        && !this.rootFilePaths.has(node.sourcePath)
        && !this.filterFilePaths.has(node.sourcePath)
        && !(this.nodeOwners.get(node.id)?.size)
      )
      .map((node) => node.id);
    for (const nodeId of staleCanonicalNodeIds) {
      this.removeNodeById(nodeId);
    }
    for (const path of this.rootFilePaths) {
      if (path) next.add(path);
    }
    for (const path of this.filterFilePaths) {
      if (path) next.add(path);
    }
    for (const edge of this.edges) {
      if (edge.relationship !== "parent") continue;
      const sourcePath = this.getSourcePathForNodeId(edge.from);
      const targetPath = this.getSourcePathForNodeId(edge.to);
      if (sourcePath) next.add(sourcePath);
      if (targetPath) next.add(targetPath);
    }
    for (const [badgeKey, nodeIds] of this.expansionNodes.entries()) {
      const separator = badgeKey.lastIndexOf("::");
      const sourceNodeId = separator > 0 ? badgeKey.slice(0, separator) : "";
      const linkType = separator > 0 ? this.normalizeLinkType(badgeKey.slice(separator + 2)) : "";
      if (sourceNodeId && this.nodeMap.get(sourceNodeId)?.stateOwnerPath) continue;
      // Duplicate-node link types already own concrete runtime nodes per badge. Adding
      // their source paths to currentFiles also creates canonical/filter instances,
      // which makes the same relationship appear expanded from every root node.
      if (this.activeLinkTypeDuplicateNodesByProperty.get(linkType) === true) continue;
      for (const nodeId of nodeIds) {
        const sourcePath = this.getSourcePathForNodeId(nodeId);
        if (sourcePath) next.add(sourcePath);
      }
    }
    this.currentFiles = next;
  }

  private buildTopologySignature(): string {
    const nodePart = this.nodes
      .map((node) => node.id)
      .sort((a, b) => a.localeCompare(b))
      .join("\n");
    const edgePart = this.edges
      .map((edge) => [
        edge.from,
        edge.to,
        this.normalizeLinkType(edge.linkType ?? edge.type),
        edge.mode ?? ""
      ].join("::"))
      .sort((a, b) => a.localeCompare(b))
      .join("\n");
    return `${nodePart}\n---edges---\n${edgePart}`;
  }

  private freezeExistingNodesForTopologyUpdate(previousNodeIds: Set<string>): void {
    this.topologyUpdateFrozenNodeIds.clear();
    for (const node of this.nodes) {
      if (!previousNodeIds.has(node.id)) continue;
      node.vx = 0;
      node.vy = 0;
      this.topologyUpdateFrozenNodeIds.add(node.id);
    }
  }

  private clearTopologyUpdateFreeze(): void {
    if (this.topologyUpdateFrozenNodeIds.size === 0) return;
    for (const nodeId of this.topologyUpdateFrozenNodeIds) {
      const node = this.nodeMap.get(nodeId);
      if (!node) continue;
      node.vx = 0;
      node.vy = 0;
    }
    this.topologyUpdateFrozenNodeIds.clear();
  }

  private getCurrentNodeIdSet(): Set<string> {
    return new Set(this.nodes.map((node) => node.id));
  }

  private rememberNodePosition(node: GraphNode): void {
    if (!Number.isFinite(node.x) || !Number.isFinite(node.y)) return;
    this.lastKnownNodePositions.set(node.id, { x: node.x, y: node.y });
  }

  private rememberCurrentNodePositions(): void {
    for (const node of this.nodes) {
      this.rememberNodePosition(node);
    }
  }

  private getRememberedNodePosition(nodeId: string): { x: number; y: number } | null {
    const normalizedNodeId = String(nodeId ?? "").trim();
    if (!normalizedNodeId) return null;
    const position = this.lastKnownNodePositions.get(normalizedNodeId);
    if (!position) return null;
    if (!Number.isFinite(position.x) || !Number.isFinite(position.y)) return null;
    return { x: position.x, y: position.y };
  }

  private buildActiveLinkTypeSignature(linkTypes: O3LinkType[] | undefined): string {
    return (linkTypes ?? [])
      .filter((lt): lt is O3LinkType => Boolean(lt))
      .map((lt) => {
        const property = this.normalizeLinkType(String(lt.property ?? ""));
        if (!property) return "";
        const expansionProperties = this.getLinkTypeExpansionProperties(lt).join(",");
        return [
          String(lt.definitionId ?? ""),
          String(lt.semantic ?? "link"),
          String(lt.key ?? ""),
          property,
          expansionProperties,
          String(lt.linkType ?? ""),
          String(lt.linkDirection ?? ""),
          String(explicitPosition(lt, "linkXAxis") ?? ""),
          String(explicitPosition(lt, "linkYAxis") ?? ""),
          String(explicitPosition(lt, "linkDistance") ?? ""),
          String(explicitPosition(lt, "linkForce") ?? ""),
          String(lt.direction ?? ""),
          String(lt.linkDiscoveryDirection ?? "outgoing"),
          lt.linkDiscovery === false ? "discovery:false" : "discovery:true",
          lt.linkDuplicateNodes === true ? "duplicate:true" : "duplicate:false"
        ].join("\u001f");
      })
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b))
      .join("\u001e");
  }

  private buildLinkTypePhysicsSignature(configMap: Record<string, LinkTypePhysicsConfig> | undefined): string {
    if (!configMap || typeof configMap !== "object") return "";
    return Object.entries(configMap)
      .map(([type, rawConfig]) => {
        const normalizedType = this.normalizeLinkType(type);
        if (!normalizedType) return "";
        const normalized = this.normalizeLinkTypePhysicsConfig(rawConfig);
        return [
          normalizedType,
          Number.isFinite(normalized.preferredDistance) ? Number(normalized.preferredDistance) : "",
          Number.isFinite(normalized.strength) ? Number(normalized.strength) : ""
        ].join("\u001f");
      })
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b))
      .join("\u001e");
  }

  private buildSimulationSettingsSignature(): string {
    return [
      this.repulsionStrength,
      this.centerStrength,
      this.nodeRadius,
      this.nodeConnectionSizeMultiplier,
      this.nearRestVelocityThreshold,
      this.restVelocityThreshold,
      this.textFadeThreshold
    ].map((value) => String(Number.isFinite(Number(value)) ? Number(value) : "")).join("\u001f");
  }

  private labelFromPath(pathRaw: string): string {
    const path = String(pathRaw ?? "").trim();
    return path.split("/").pop()?.replace(/\.md$/i, "") || path;
  }

  private collectDiscoveredTypes(files: TFile[]): Set<string> {
    const discoveredTypes = new Set<string>();
    for (const file of files) {
      for (const type of this.linkResolver.collectFrontmatterLinkTypeKeys(file)) {
        discoveredTypes.add(type);
      }

      const frontmatterByType = this.linkResolver.collectFrontmatterLinksByType(file);
      for (const [type, targets] of frontmatterByType.entries()) {
        if (targets.size > 0) {
          discoveredTypes.add(type);
        }
      }
    }
    return discoveredTypes;
  }

  private collectSelectedTypeSourceNodeIds(files: TFile[]): Set<string> {
    const sourceIds = new Set<string>();
    if (this.selectedLinkTypes.size === 0) {
      return sourceIds;
    }

    for (const file of files) {
      const frontmatterByType = this.linkResolver.collectFrontmatterLinksByType(file);
      let hasSelectedType = false;
      for (const [type, targets] of frontmatterByType.entries()) {
        if (!this.selectedLinkTypes.has(type)) continue;
        const duplicateMode = this.isLinkDuplicateNodesEnabled(type);
        if (duplicateMode) {
          if (this.isBadgeExpanded(file.path, type) && targets.size > 0) {
            hasSelectedType = true;
            break;
          }
          continue;
        }
        if (!this.isLinkDiscoveryEnabled(type)) continue;
        if (targets.size > 0) {
          hasSelectedType = true;
          break;
        }
      }

      if (!hasSelectedType && this.selectedLinkTypes.has(NONE_LINK_TYPE)) {
        const cache = this.app.metadataCache.getFileCache(file);
        const links = cache?.links ?? [];
        const frontmatterTargets = new Set<string>();
        for (const targets of frontmatterByType.values()) {
          for (const targetPath of targets) {
            frontmatterTargets.add(targetPath);
          }
        }

        for (const link of links) {
          const target = this.app.metadataCache.getFirstLinkpathDest(link.link, file.path);
          if (!target) continue;
          if (frontmatterTargets.has(target.path)) continue;
          hasSelectedType = true;
          break;
        }
      }

      if (hasSelectedType) {
        sourceIds.add(file.path);
      }
    }

    return sourceIds;
  }

  private buildEdgeKey(from: string, to: string, type: string, linkType?: string): string {
    return `${from}::${to}::${type}::${linkType ?? ""}`;
  }

  private getSelectedEdgeCandidates(): EdgeCandidate[] {
    return this.resolveEdgeCandidates(this.selectedLinkTypes, this.edgeLinkTypeDefinitions ?? this.activeNodeBadgeLinkTypes);
  }

  private refreshEmbeddedEdgeDefinitions(definitions: O3LinkType[]): void {
    const previousIds = new Set(this.knownLinkTypeDefinitions.map(({ definitionId }) => definitionId));
    this.knownLinkTypeDefinitions = definitions;
    if (!previousIds.size || !this.embeddedGraphContainers.size) return;
    const current = new Map(definitions.map((definition) => [definition.definitionId, definition]));
    const reconcile = (enabled: O3LinkType[]) => enabled.flatMap((definition) => {
      const latest = current.get(definition.definitionId);
      return latest ? [latest] : previousIds.has(definition.definitionId) ? [] : [definition];
    });
    for (const container of this.embeddedGraphContainers.values()) {
      container.linkTypes = reconcile(container.linkTypes);
      container.visibleLinkTypeDefinitions = reconcile(container.visibleLinkTypeDefinitions);
    }
  }

  private resolveEdgeCandidates(selectors: Iterable<string>, enabled: readonly O3LinkType[] = []): EdgeCandidate[] {
    return resolveRelationshipEdgeCandidates(selectors, enabled, [
      ...enabled,
      ...(this.activeNodeBadgeLinkTypes ?? []),
      ...(this.visibleNodeBadgeLinkTypes ?? []),
      ...(this.overlayLinkTypeDefinitions ?? []),
      ...(this.knownLinkTypeDefinitions ?? [])
    ]).map((candidate) =>
      !candidate.definition && candidate.property === NONE_LINK_TYPE.toLowerCase()
        ? { ...candidate, property: NONE_LINK_TYPE }
        : candidate
    );
  }

  private getExpansionEdgeCandidate(nodeId: string, selector: string): EdgeCandidate | undefined {
    const instanceId = this.nodeMap.get(nodeId)?.embeddedInstanceId;
    const container = instanceId ? this.embeddedGraphContainers.get(instanceId) : undefined;
    const enabled = container
      ? [...container.linkTypes, ...(container.visibleLinkTypeDefinitions ?? [])]
      : [
        ...(this.edgeLinkTypeDefinitions ?? this.activeNodeBadgeLinkTypes ?? []),
        ...(this.visibleNodeBadgeLinkTypes ?? []),
        ...(this.overlayLinkTypeDefinitions ?? [])
      ];
    const identity = this.expansionDefinitionIds.get(this.badgeKey(nodeId, this.normalizeLinkType(selector))) ?? selector;
    return this.resolveEdgeCandidates([identity], this.menuOptions?.projectBadges?.() ?? enabled)[0];
  }

  private getEdgeCandidateSemantic(candidate: EdgeCandidate): "link" | "parent" {
    const semantic = candidate.definition?.semantic;
    return semantic ? (semantic === "parent" ? "parent" : "link") : this.getLinkTypeSemantic(candidate.property);
  }

  private getVisibleEdgeCandidates(container?: EmbeddedGraphContainerState): EdgeCandidate[] {
    if (!container) return this.resolveEdgeCandidates(this.visibleLinkTypes, [
      ...(this.edgeLinkTypeDefinitions ?? this.activeNodeBadgeLinkTypes ?? []),
      ...(this.visibleNodeBadgeLinkTypes ?? [])
    ]);
    const candidates = this.resolveEdgeCandidates(container.visibleLinkTypes,
      [...container.linkTypes, ...(container.visibleLinkTypeDefinitions ?? [])]);
    const ids = new Set(candidates.map(candidate => candidate.definition?.definitionId));
    const inherited = this.menuOptions?.projectBadges?.() && this.visibleLinkTypes.size
      ? this.getVisibleEdgeCandidates() : [];
    if (container.linkTypeId) inherited.push(...this.getSelectedEdgeCandidates().filter(({ definition }) =>
      definition && this.renderVisibilityPolicy.allowsOrdinaryConnection(definition)));
    for (const candidate of inherited) {
      const id = candidate.definition?.definitionId;
      if (!id || ids.has(id)) continue;
      ids.add(id);
      candidates.push(candidate);
    }
    return candidates;
  }

  private isVisibleEdgeProperty(property: string): boolean {
    return this.getVisibleEdgeCandidates().some((candidate) => candidate.property === property);
  }

  private collectCandidateTargetPaths(frontmatter: Map<string, Set<string>>, candidate: EdgeCandidate): Set<string> {
    return new Set(candidate.readProperties.flatMap((property) => [...(frontmatter.get(property) ?? [])]));
  }

  private resolveExpansionTargets(file: TFile, candidate: EdgeCandidate): GraphLinkTarget[] {
    if (!candidate.definition) return this.linkResolver.resolveLinkedTargets(file, { property: candidate.property } as O3LinkType);
    const targets = new Map<string, GraphLinkTarget>();
    for (const property of candidate.readProperties) {
      for (const target of this.linkResolver.resolveLinkedTargets(file, {
        property, linkDiscoveryDirection: candidate.definition.linkDiscoveryDirection
      }, { includePropertyAliases: false })) targets.set(target.path, target);
    }
    return [...targets.values()];
  }

  private getReplayRelationshipPaths(
    sourcePath: string, candidate: EdgeCandidate, cached?: Map<string, Set<string>>
  ): Set<string> | null {
    if (!candidate.definition && this.normalizeLinkType(candidate.property) === this.normalizeLinkType(NONE_LINK_TYPE)) return null;
    const key = `${sourcePath}::${candidate.definition?.definitionId ?? candidate.property}`;
    const previous = cached?.get(key);
    if (previous) return previous;
    const file = this.app.vault.getAbstractFileByPath(sourcePath);
    const paths = new Set(file instanceof TFile ? this.resolveExpansionTargets(file, candidate).map(({ path }) => path) : []);
    cached?.set(key, paths);
    return paths;
  }

  private reconcileEmbeddedRelationshipEdge(edge: Edge, cached: Map<string, Set<string>>): Edge | null {
    const candidate = this.getExpansionEdgeCandidate(edge.from, edge.definitionId ?? edge.linkType ?? edge.type);
    const definitionId = candidate?.definition?.definitionId;
    if (!candidate || (edge.definitionId && definitionId !== edge.definitionId)) return null;
    const paths = this.getReplayRelationshipPaths(this.getSourcePathForNodeId(edge.from), candidate, cached);
    if (paths && !paths.has(this.getSourcePathForNodeId(edge.to))) return null;
    return definitionId === edge.definitionId ? edge : { ...edge, definitionId };
  }

  /** Shared by full graph rebuilds and metadata-driven canonical edge replacement. */
  collectSelectedRelationshipEdges(file: TFile): ModelGraphEdge[] {
    return this.collectOrdinaryEdges(file, this.getSelectedEdgeCandidates(), (path) => this.hasNode(path));
  }

  private collectOrdinaryEdges(
    file: TFile, candidates: EdgeCandidate[], targetVisible: (path: string) => boolean
  ): ModelGraphEdge[] {
    if (candidates.length === 0) return [];
    const frontmatter = this.linkResolver.collectFrontmatterLinksByType(file, false);
    const edges = new Map<string, ModelGraphEdge>();
    const add = (target: string, type: string, definitionId?: string) => {
      const id = `${file.path}::${target}::${type}`;
      if (!edges.has(id)) edges.set(id, { id, source: file.path, target, type, ...(definitionId ? { definitionId } : {}) });
    };
    for (const candidate of candidates) {
      const { property, definition } = candidate;
      if (property === NONE_LINK_TYPE) {
        const frontmatterTargets = new Set([...frontmatter.values()].flatMap((targets) => [...targets]));
        for (const link of this.app.metadataCache.getFileCache(file)?.links ?? []) {
          const target = this.app.metadataCache.getFirstLinkpathDest(link.link, file.path);
          if (target && !frontmatterTargets.has(target.path) && targetVisible(target.path)) add(target.path, property);
        }
        continue;
      }
      for (const target of this.collectCandidateTargetPaths(frontmatter, candidate)) {
        if (!this.renderVisibilityPolicy.shouldRenderRelationshipEdge({
          selected: true,
          parentSemantic: this.getEdgeCandidateSemantic(candidate) === "parent",
          duplicateNodes: definition?.linkDuplicateNodes ?? this.isLinkDuplicateNodesEnabled(property),
          discoveryEnabled: definition ? definition.linkDiscovery !== false : this.isLinkDiscoveryEnabled(property),
          targetAlreadyVisible: targetVisible(target)
        })) continue;
        add(target, property, definition?.definitionId);
      }
    }
    return [...edges.values()];
  }

  private pushEdge(
    seen: Set<string>,
    from: string,
    to: string,
    type: string,
    options?: { linkType?: string; relationship?: "parent"; mode?: "overlay" | "visible"; definitionId?: string }
  ) {
    const key = `${options?.mode === "overlay" ? "overlay" : "edge"}::${this.buildEdgeKey(from, to, type, options?.linkType)}`;
    if (seen.has(key)) return;
    seen.add(key);
    this.edges.push({
      from,
      to,
      type,
      ...(options?.definitionId ? { definitionId: options.definitionId } : {}),
      ...(options?.linkType ? { linkType: options.linkType } : {}),
      ...(options?.relationship ? { relationship: options.relationship } : {}),
      ...(options?.mode ? { mode: options.mode } : {})
    });
    this.nodeConnectionCountsDirty = true;
  }

  private hasSemanticEdge(from: string, to: string, linkType: string): boolean {
    const normalizedFrom = String(from ?? "").trim();
    const normalizedTo = String(to ?? "").trim();
    const normalizedType = this.normalizeLinkType(linkType);
    if (!normalizedFrom || !normalizedTo || !normalizedType) return false;
    const fromPath = this.getSourcePathForNodeId(normalizedFrom) || normalizedFrom;
    const toPath = this.getSourcePathForNodeId(normalizedTo) || normalizedTo;
    return this.edges.some((edge) =>
      (this.getSourcePathForNodeId(edge.from) || edge.from) === fromPath
      && (this.getSourcePathForNodeId(edge.to) || edge.to) === toPath
      && this.nodeMap.get(edge.from)?.embeddedInstanceId === this.nodeMap.get(from)?.embeddedInstanceId
      && this.nodeMap.get(edge.to)?.embeddedInstanceId === this.nodeMap.get(to)?.embeddedInstanceId
      && this.normalizeLinkType(edge.linkType ?? edge.type) === normalizedType
    );
  }

  private pushVisibleEdge(
    seen: Set<string>,
    from: string,
    to: string,
    candidate: EdgeCandidate
  ): void {
    if (this.hasSemanticEdge(from, to, candidate.property)) return;
    this.pushEdge(seen, from, to, candidate.property, { mode: "visible", definitionId: candidate.definition?.definitionId });
  }

  private removeVisibleSemanticEdges(from: string, to: string, linkType: string): void {
    const normalizedFrom = String(from ?? "").trim();
    const normalizedTo = String(to ?? "").trim();
    const normalizedType = this.normalizeLinkType(linkType);
    if (!normalizedFrom || !normalizedTo || !normalizedType) return;
    const fromPath = this.getSourcePathForNodeId(normalizedFrom) || normalizedFrom;
    const toPath = this.getSourcePathForNodeId(normalizedTo) || normalizedTo;
    const before = this.edges.length;
    this.edges = this.edges.filter((edge) => {
      if (edge.mode !== "visible") return true;
      return !(
        (this.getSourcePathForNodeId(edge.from) || edge.from) === fromPath
        && (this.getSourcePathForNodeId(edge.to) || edge.to) === toPath
        && this.nodeMap.get(edge.from)?.embeddedInstanceId === this.nodeMap.get(from)?.embeddedInstanceId
        && this.nodeMap.get(edge.to)?.embeddedInstanceId === this.nodeMap.get(to)?.embeddedInstanceId
        && this.normalizeLinkType(edge.linkType ?? edge.type) === normalizedType
      );
    });
    if (this.edges.length !== before) {
      this.nodeConnectionCountsDirty = true;
    }
  }

  private addOverlayEdges(seen: Set<string>, files: TFile[]): void {
    const candidates = this.resolveEdgeCandidates(this.overlayLinkTypes, this.overlayLinkTypeDefinitions ?? this.activeNodeBadgeLinkTypes);
    if (candidates.length === 0) return;
    const corePaths = new Set<string>([
      ...Array.from(this.rootFilePaths),
      ...Array.from(this.filterFilePaths)
    ]);
    if (corePaths.size === 0) return;

    for (const file of files) {
      if (!corePaths.has(file.path)) continue;
      const frontmatterByType = this.linkResolver.collectFrontmatterLinksByType(file, false);
      for (const candidate of candidates) {
        for (const targetPath of this.collectCandidateTargetPaths(frontmatterByType, candidate)) {
          if (!corePaths.has(targetPath)) continue;
          this.pushEdge(seen, file.path, targetPath, candidate.property, { mode: "overlay", definitionId: candidate.definition?.definitionId });
        }
      }
    }
  }

  private addVisibleLinkTypeEdges(seen: Set<string>, files: TFile[]): void {
    if (this.visibleLinkTypes.size === 0) return;
    const context = this.buildVisibleLinkTypeEdgeContext(
      files.map((file) => file.path),
      this.getVisibleEdgeCandidates()
    );
    this.addVisibleLinkTypeEdgesForContext(seen, context);
  }

  private addEmbeddedVisibleLinkTypeEdges(containerKey: string): void {
    const container = this.embeddedGraphContainers.get(containerKey);
    if (!container || container.memberIds.size === 0) return;
    const candidates = this.getVisibleEdgeCandidates(container);
    if (!candidates.length) return;

    const seen = new Set(
      this.edges.map((edge) =>
        `${edge.mode === "overlay" ? "overlay" : "edge"}::${this.buildEdgeKey(edge.from, edge.to, edge.type, edge.linkType)}`
      )
    );
    const context = this.buildVisibleLinkTypeEdgeContext(
      Array.from(container.memberIds),
      candidates
    );
    this.addVisibleLinkTypeEdgesForContext(seen, context);
  }

  private buildVisibleLinkTypeEdgeContext(
    sourceNodeIdsRaw: Iterable<string>,
    candidates: EdgeCandidate[]
  ): VisibleLinkTypeEdgeContext {
    const sourceNodeIds: string[] = [];
    const targetNodeIdsByPath = new Map<string, string[]>();

    for (const nodeIdRaw of sourceNodeIdsRaw ?? []) {
      const nodeId = String(nodeIdRaw ?? "").trim();
      if (!nodeId) continue;
      const sourcePath = this.getSourcePathForNodeId(nodeId) || nodeId;
      if (!sourcePath) continue;
      sourceNodeIds.push(nodeId);
      const runtimeIds = targetNodeIdsByPath.get(sourcePath) ?? [];
      runtimeIds.push(nodeId);
      targetNodeIdsByPath.set(sourcePath, runtimeIds);
    }

    return {
      sourceNodeIds,
      targetNodeIdsByPath,
      candidates
    };
  }

  private addVisibleLinkTypeEdgesForContext(
    seen: Set<string>,
    context: VisibleLinkTypeEdgeContext
  ): void {
    this.addVisibleLinkTypeEdgesForSourceNodes(seen, context.sourceNodeIds, context.candidates, context.targetNodeIdsByPath);
  }

  /**
   * Refresh visible edges for a known set of source instances.  Metadata
   * changes are file-scoped, so rebuilding the context for every visible
   * source causes an avoidable read of every note in a large graph.
   */
  private addVisibleLinkTypeEdgesForSourceNodes(
    seen: Set<string>,
    sourceNodeIds: Iterable<string>,
    candidates: EdgeCandidate[],
    targetNodeIdsByPath: Map<string, string[]>
  ): void {
    if (candidates.length === 0) return;

    const frontmatterByPath = new Map<string, Map<string, Set<string>>>();
    for (const sourceNodeIdRaw of sourceNodeIds ?? []) {
      const sourceNodeId = String(sourceNodeIdRaw ?? "").trim();
      if (!sourceNodeId) continue;
      const sourcePath = this.getSourcePathForNodeId(sourceNodeId) || sourceNodeId;
      if (!sourcePath) continue;
      let frontmatterByType = frontmatterByPath.get(sourcePath);
      if (!frontmatterByType) {
        const file = this.app.vault.getAbstractFileByPath(sourcePath);
        if (!(file instanceof TFile)) continue;
        frontmatterByType = this.linkResolver.collectFrontmatterLinksByType(file, false);
        frontmatterByPath.set(sourcePath, frontmatterByType);
      }
      for (const candidate of candidates) {
        for (const targetPath of this.collectCandidateTargetPaths(frontmatterByType, candidate)) {
          const targetNodeIds = targetNodeIdsByPath.get(targetPath) ?? [];
          for (const targetNodeId of targetNodeIds) {
            if (!this.isVisibleDuplicateEdgeOwnedBySource(sourceNodeId, targetNodeId, targetPath, candidate)) {
              continue;
            }
            this.pushVisibleEdge(seen, sourceNodeId, targetNodeId, candidate);
          }
        }
      }
    }
  }

  private isVisibleDuplicateEdgeOwnedBySource(
    sourceNodeId: string,
    targetNodeId: string,
    targetPath: string,
    candidate: EdgeCandidate
  ): boolean {
    const linkType = candidate.property;
    if (!(candidate.definition?.linkDuplicateNodes ?? this.isLinkDuplicateNodesEnabled(linkType))) return true;

    const sourceNode = this.nodeMap.get(sourceNodeId);
    const sourceIsDuplicate = Boolean(
      this.tryGetDuplicateSourcePathFromId(sourceNodeId)
      || sourceNode?.embeddedOrigin?.kind === "expansion" && sourceNode.embeddedOrigin.duplicate === true
    );
    if (sourceIsDuplicate && !this.expandedByBadge.has(this.badgeKey(sourceNodeId, this.normalizeLinkType(linkType)))) {
      return false;
    }

    const outerDuplicatePath = this.tryGetDuplicateSourcePathFromId(targetNodeId);
    if (outerDuplicatePath) {
      return targetNodeId === this.formatDuplicateNodeId(sourceNodeId, targetPath, linkType);
    }

    const targetNode = this.nodeMap.get(targetNodeId);
    if (targetNode?.embeddedOrigin?.kind !== "expansion" || targetNode.embeddedOrigin.duplicate !== true) {
      return true;
    }
    const expectedEmbeddedSourceId = sourceNode?.embeddedSourceNodeId ?? sourceNode?.sourcePath ?? sourceNodeId;
    return targetNode.embeddedOrigin.sourceNodeId === expectedEmbeddedSourceId
      && this.normalizeLinkType(targetNode.embeddedOrigin.linkType) === this.normalizeLinkType(linkType);
  }

  private syncVisibleLinkTypeEdgesAfterBadgeMutation(
    targetPathRaw: string,
    linkTypeRaw: string,
    discoveryDirection: "incoming" | "outgoing" | "both",
    result: GraphLinkBadgeDropMutationResult | void | undefined
  ): void {
    const targetPath = String(targetPathRaw ?? "").trim();
    const linkType = this.normalizeLinkType(linkTypeRaw).toLowerCase();
    if (!targetPath || !linkType || !result) return;

    const addedPaths = Array.from(new Set((result.added ?? []).map((path) => String(path ?? "").trim()).filter(Boolean)));
    const removedPaths = Array.from(new Set((result.removed ?? []).map((path) => String(path ?? "").trim()).filter(Boolean)));
    if (addedPaths.length === 0 && removedPaths.length === 0) return;

    const relationship = (path: string): { fromPath: string; toPath: string } =>
      discoveryDirection === "incoming"
        ? { fromPath: path, toPath: targetPath }
        : { fromPath: targetPath, toPath: path };

    let changed = false;
    for (const sourcePath of removedPaths) {
      const { fromPath, toPath } = relationship(sourcePath);
      changed = this.removeVisibleSemanticEdgesForPaths(fromPath, toPath, linkType) || changed;
    }

    const seen = new Set(
      this.edges.map((edge) =>
        `${edge.mode === "overlay" ? "overlay" : "edge"}::${this.buildEdgeKey(edge.from, edge.to, edge.type, edge.linkType)}`
      )
    );
    for (const sourcePath of addedPaths) {
      const { fromPath, toPath } = relationship(sourcePath);
      changed = this.pushVisibleSemanticEdgesForPaths(seen, fromPath, toPath, linkType) || changed;
    }

    if (!changed) {
      const affectedPaths = Array.from(new Set([targetPath, ...addedPaths, ...removedPaths]));
      for (const path of affectedPaths) {
        changed = this.refreshVisibleLinkTypeEdgesForSourcePath(path, [linkType]) || changed;
        changed = this.refreshEmbeddedVisibleLinkTypeEdgesForSourcePath(path, [linkType]) || changed;
      }
    }

    if (changed) {
      this.badgesDirty = true;
      this.requestRender();
    }
  }

  private pushVisibleSemanticEdgesForPaths(
    seen: Set<string>,
    fromPath: string,
    toPath: string,
    linkType: string
  ): boolean {
    let changed = false;
    for (const edgeScope of this.getVisibleEdgeScopesForLinkType(linkType)) {
      const fromNodeIds = edgeScope.nodeIdsByPath.get(fromPath) ?? [];
      const toNodeIds = edgeScope.nodeIdsByPath.get(toPath) ?? [];
      for (const fromNodeId of fromNodeIds) {
        for (const toNodeId of toNodeIds) {
          const before = this.edges.length;
          if (!this.isVisibleDuplicateEdgeOwnedBySource(fromNodeId, toNodeId, toPath, edgeScope.candidate)) continue;
          this.pushVisibleEdge(seen, fromNodeId, toNodeId, edgeScope.candidate);
          changed = this.edges.length !== before || changed;
        }
      }
    }
    if (changed) {
      this.nodeConnectionCountsDirty = true;
      this.reheatSimulation(0.08, "visible link mutation");
    }
    return changed;
  }

  private removeVisibleSemanticEdgesForPaths(fromPath: string, toPath: string, linkType: string): boolean {
    const file = this.app.vault.getAbstractFileByPath(fromPath);
    const frontmatter = file instanceof TFile ? this.linkResolver.collectFrontmatterLinksByType(file, false) : new Map();
    const scopes = this.getVisibleEdgeScopesForLinkType(linkType);
    const before = this.edges.length;
    this.edges = this.edges.filter((edge) => {
      if (this.getSourcePathForNodeId(edge.from) !== fromPath || this.getSourcePathForNodeId(edge.to) !== toPath) return true;
      // Full draws can satisfy the persistent line with a canonical root edge.
      const canonical = !edge.mode && !edge.relationship && !edge.linkType && !this.nodeMap.get(edge.from)?.stateOwnerPath
        && this.menuOptions?.projectBadges?.() && this.isVisibleEdgeProperty(edge.type);
      if (!canonical && edge.mode !== "visible") return true;
      const scope = scopes.find(({ candidate, nodeIdsByPath }) =>
        candidate.property === (edge.linkType ?? edge.type)
        && (!edge.definitionId || edge.definitionId === candidate.definition?.definitionId)
        && nodeIdsByPath.get(fromPath)?.includes(edge.from)
        && nodeIdsByPath.get(toPath)?.includes(edge.to)
      );
      return !scope || scope.candidate.readProperties.some((property) => property !== linkType && frontmatter.get(property)?.has(toPath));
    });
    const changed = this.edges.length !== before;
    if (changed) {
      this.nodeConnectionCountsDirty = true;
      this.reheatSimulation(0.08, "visible link mutation");
    }
    return changed;
  }

  private getVisibleEdgeScopesForLinkType(linkType: string): Array<{ nodeIdsByPath: Map<string, string[]>; candidate: EdgeCandidate }> {
    const normalizedType = this.normalizeLinkType(linkType).toLowerCase();
    if (!normalizedType) return [];
    const scopes: Array<{ nodeIdsByPath: Map<string, string[]>; candidate: EdgeCandidate }> = [];
    const add = (candidates: EdgeCandidate[], getNodeIds: () => string[]) => {
      const matching = candidates.filter((candidate) => candidate.readProperties.includes(normalizedType));
      if (!matching.length) return;
      const nodeIdsByPath = this.buildNodeIdsBySourcePath(getNodeIds());
      for (const candidate of matching) scopes.push({ candidate, nodeIdsByPath });
    };
    add(this.getVisibleEdgeCandidates(), () => this.nodes.filter((node) => !node.stateOwnerPath).map((node) => node.id));
    for (const container of this.embeddedGraphContainers.values()) {
      add(this.getVisibleEdgeCandidates(container), () => [...container.memberIds]);
    }
    return scopes;
  }

  private buildNodeIdsBySourcePath(nodeIds: string[]): Map<string, string[]> {
    const out = new Map<string, string[]>();
    for (const nodeId of nodeIds) {
      const path = this.getSourcePathForNodeId(nodeId) || nodeId;
      if (!path) continue;
      const ids = out.get(path) ?? [];
      ids.push(nodeId);
      out.set(path, ids);
    }
    return out;
  }

  refreshVisibleLinkTypeEdgesForSourcePath(
    pathRaw: string,
    changedPropertiesRaw: string[] = []
  ): boolean {
    const path = String(pathRaw ?? "").trim();
    if (!path || this.visibleLinkTypes.size === 0) return false;
    const changedProperties = new Set(
      changedPropertiesRaw
        .map((property) => this.normalizeLinkType(property).toLowerCase())
        .filter(Boolean)
    );
    const candidates = this.getVisibleEdgeCandidates();
    if (changedProperties.size && candidates.length
      && !candidates.some((candidate) => candidate.readProperties.some((property) => changedProperties.has(property)))) return false;
    const sourceNodeIds = this.nodes
      .filter((node) => !node.stateOwnerPath && node.sourcePath === path)
      .map((node) => node.id);
    if (sourceNodeIds.length === 0) return false;
    const sourceNodeIdSet = new Set(sourceNodeIds);
    const before = this.edges.length;
    this.edges = this.edges.filter((edge) =>
      !(edge.mode === "visible" && sourceNodeIdSet.has(edge.from))
    );
    const seen = new Set(
      this.edges.map((edge) =>
        `${edge.mode === "overlay" ? "overlay" : "edge"}::${this.buildEdgeKey(edge.from, edge.to, edge.type, edge.linkType)}`
      )
    );
    const remaining = this.edges.length;
    this.addVisibleLinkTypeEdgesForSourceNodes(
      seen,
      sourceNodeIds,
      candidates,
      this.buildNodeIdsBySourcePath(this.nodes.filter((node) => !node.stateOwnerPath).map((node) => node.id))
    );
    if (before === remaining && remaining === this.edges.length) return false;
    this.nodeConnectionCountsDirty = true;
    this.reheatSimulation(0.08, "visible link refresh");
    return true;
  }

  refreshEmbeddedVisibleLinkTypeEdgesForSourcePath(
    pathRaw: string,
    changedPropertiesRaw: string[] = []
  ): boolean {
    const path = String(pathRaw ?? "").trim();
    if (!path) return false;
    const changedProperties = new Set(
      changedPropertiesRaw
        .map((property) => this.normalizeLinkType(property).toLowerCase())
        .filter(Boolean)
    );
    let refreshed = false;
    const replayPaths = new Map<string, Set<string>>();
    for (const container of this.embeddedGraphContainers.values()) {
      const sourceNodeIds = Array.from(container.memberIds).filter((nodeId) =>
        this.nodeMap.get(nodeId)?.sourcePath === path
      );
      if (sourceNodeIds.length === 0) continue;
      const sourceNodeIdSet = new Set(sourceNodeIds);
      this.edges = this.edges.flatMap((edge) => {
        if (edge.mode === "visible" || !sourceNodeIdSet.has(edge.from) || !container.memberIds.has(edge.to)) return [edge];
        const eligible = this.reconcileEmbeddedRelationshipEdge(edge, replayPaths);
        if (eligible !== edge) refreshed = true;
        return eligible ? [eligible] : [];
      });
      const candidates = this.getVisibleEdgeCandidates(container);
      if (changedProperties.size && candidates.length
        && !candidates.some((candidate) => candidate.readProperties.some((property) => changedProperties.has(property)))) continue;
      const before = this.edges.length;
      this.edges = this.edges.filter((edge) => {
        if (edge.mode !== "visible") return true;
        return !(sourceNodeIdSet.has(edge.from) && container.memberIds.has(edge.to));
      });
      const targetNodeIdsByPath = new Map<string, string[]>();
      for (const nodeId of container.memberIds) {
        const node = this.nodeMap.get(nodeId);
        if (!node) continue;
        const ids = targetNodeIdsByPath.get(node.sourcePath) ?? [];
        ids.push(node.id);
        targetNodeIdsByPath.set(node.sourcePath, ids);
      }
      const seen = new Set(
        this.edges.map((edge) =>
          `${edge.mode === "overlay" ? "overlay" : "edge"}::${this.buildEdgeKey(edge.from, edge.to, edge.type, edge.linkType)}`
        )
      );
      this.addVisibleLinkTypeEdgesForSourceNodes(
        seen,
        sourceNodeIds,
        candidates,
        targetNodeIdsByPath
      );
      refreshed = refreshed || before !== this.edges.length || candidates.length > 0;
    }
    if (refreshed) {
      this.nodeConnectionCountsDirty = true;
      this.reheatSimulation(0.08, "embedded visible link refresh");
      this.requestRender();
    }
    return refreshed;
  }

  private createLinkResolver(): ObsidianGraphLinkResolver {
    return new ObsidianGraphLinkResolver(this.app, {
      isFile: (value): value is TFile => value instanceof TFile,
      getLabels: () => this.lastLabels,
      getExpansionPropertyAliases: () => this.activeLinkTypeExpansionPropertiesByProperty,
      getDiscoveryDirections: () => this.activeLinkTypeDiscoveryDirectionByProperty
    });
  }

  private normalizeLinkType(type: string): string {
    return String(type ?? "").trim();
  }

  private normalizeGraphLineStyle(raw: unknown, fallback: GraphLineStyle): GraphLineStyle {
    const value = String(raw ?? "").trim().toLowerCase();
    if (["dash", "dashed"].includes(value)) return "dashed";
    if (["normal", "solid", "line"].includes(value)) return "normal";
    return fallback;
  }

  private normalizeCssColor(raw: unknown): string | null {
    const value = String(raw ?? "").trim();
    if (!value) return null;
    if (typeof CSS !== "undefined" && typeof CSS.supports === "function") {
      return CSS.supports("color", value) ? value : null;
    }
    return /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value) ? value : null;
  }

  private getLinkTypeExpansionProperties(linkType: Pick<O3LinkType, "property"> & Partial<Pick<O3LinkType, "properties">>): string[] {
    const out: string[] = [];
    const seen = new Set<string>();
    const add = (raw: unknown): void => {
      const property = this.normalizeLinkType(String(raw ?? "").trim().toLowerCase());
      if (!property || seen.has(property)) return;
      seen.add(property);
      out.push(property);
    };
    add(linkType.property);
    for (const property of linkType.properties ?? []) {
      add(property);
    }
    return out;
  }

  private getLinkTypeWriteProperty(linkType: string): string {
    const normalized = this.normalizeLinkType(linkType);
    if (!normalized) return "";
    return this.activeLinkTypeWritePropertyByProperty.get(normalized) ?? normalized;
  }

  private normalizePointerDirection(direction: unknown): LinkPointerDirection {
    const raw = String(direction ?? "outgoing").trim().toLowerCase();
    if (raw === "incoming" || raw === "none") return raw;
    if (raw === "both") return "none";
    return "outgoing";
  }

  private getEdgeVisualConfig(edge: Edge): LinkTypeVisualConfig {
    const definition = this.getEdgeDefinition(edge);
    if (definition) return this.getDefinitionEdgeVisualConfig(definition);
    const linkType = this.normalizeLinkType(edge.linkType ?? edge.type);
    return this.activeLinkTypeVisualByProperty.get(linkType) ?? {
      pointerDirection: edge.relationship === "parent" ? "outgoing" : "none"
    };
  }

  private getEdgeDefinition(edge: Edge): O3LinkType | undefined {
    if (!edge.definitionId) return undefined;
    const matches = (definition: O3LinkType) => definition.definitionId === edge.definitionId && allowsRelationshipEdges(definition);
    const instanceId = this.nodeMap.get(edge.from)?.embeddedInstanceId;
    if (instanceId) {
      const container = this.embeddedGraphContainers.get(instanceId);
      return container?.linkTypes.find(matches) ?? container?.visibleLinkTypeDefinitions?.find(matches)
        ?? this.menuOptions?.projectBadges?.()?.find(matches)
        ?? (container?.linkTypeId ? this.activeNodeBadgeLinkTypes.find(matches) : undefined);
    }
    return this.activeNodeBadgeLinkTypes.find(matches)
      ?? this.overlayLinkTypeDefinitions?.find(matches)
      ?? this.visibleNodeBadgeLinkTypes.find(matches);
  }

  private getDefinitionEdgeVisualConfig(definition: O3LinkType): LinkTypeVisualConfig {
    return {
      ...resolveAppearance(definition),
      pointerDirection: this.normalizePointerDirection(definition.pointerDirection)
    };
  }

  private getEdgeStrokeColor(edge: Edge, highlighted: boolean, alpha: number): string {
    if (highlighted) return "rgba(120, 200, 255, 0.9)";
    const visual = this.getEdgeVisualConfig(edge);
    if (visual.color) return visual.color;
    if (edge.mode === "overlay") return visual.opacity === undefined ? "rgba(150, 170, 190, 0.42)" : "rgb(150, 170, 190)";
    if (edge.relationship === "parent" && visual.opacity !== undefined) return "rgb(110, 150, 220)";
    if (edge.relationship === "parent") return `rgba(110, 150, 220, ${alpha.toFixed(3)})`;
    return this.getCssColorVariable("--text-muted", "#888888");
  }

  private getEdgeLineWidth(edge: Edge, highlighted: boolean): number {
    const visual = this.getEdgeVisualConfig(edge);
    const base = visual.thickness ?? (edge.relationship === "parent" ? 1.25 : 1);
    const renderScale = this.getEdgeEmbeddedRenderScale(edge);
    return this.renderVisibilityPolicy.getEdgeLineWidth({
      baseWidth: base,
      zoom: this.camera.zoom,
      renderScale,
      highlighted,
      parentSemantic: edge.relationship === "parent"
    });
  }

  private getEdgeEmbeddedRenderScale(edge: Edge): number {
    const from = this.nodeMap.get(edge.from);
    const to = this.nodeMap.get(edge.to);
    if (!from || !to) return 1;
    if (!from.embeddedInstanceId || from.embeddedInstanceId !== to.embeddedInstanceId) return 1;
    const container = this.embeddedGraphContainers.get(from.embeddedInstanceId);
    return container ? this.getEmbeddedContainerRenderTransform(container).scale : this.getEmbeddedNodeVisualScale(from);
  }

  private drawConnection(edge: Edge, x: number, y: number, endX: number, endY: number, color: string, width: number) {
    const visual = this.getEdgeVisualConfig(edge);
    const dash = visual.dash ?? (this.shouldRenderEdgeDashed(edge) ? [5, 5] : []);
    this.ctx.save();
    this.ctx.globalAlpha *= visual.opacity ?? 1;
    this.ctx.strokeStyle = color;
    this.ctx.lineWidth = width;
    this.ctx.setLineDash(dash);
    this.ctx.beginPath();
    this.ctx.moveTo(x, y);
    this.ctx.lineTo(endX, endY);
    this.ctx.stroke();
    this.ctx.setLineDash([]);
    this.drawEdgeArrow(edge, x, y, endX, endY, color, width);
    this.ctx.restore();
  }

  private drawEdgeArrow(
    edge: Edge,
    sx1: number,
    sy1: number,
    sx2: number,
    sy2: number,
    color: string,
    lineWidth: number
  ): void {
    const visual = this.getEdgeVisualConfig(edge);
    if (visual.pointerDirection === "none") return;

    const fromNode = this.nodeMap.get(edge.from);
    const toNode = this.nodeMap.get(edge.to);
    if (!fromNode || !toNode) return;

    const targetNode = visual.pointerDirection === "incoming" ? fromNode : toNode;
    const targetX = visual.pointerDirection === "incoming" ? sx1 : sx2;
    const targetY = visual.pointerDirection === "incoming" ? sy1 : sy2;
    const sourceX = visual.pointerDirection === "incoming" ? sx2 : sx1;
    const sourceY = visual.pointerDirection === "incoming" ? sy2 : sy1;
    const dx = targetX - sourceX;
    const dy = targetY - sourceY;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (!Number.isFinite(dist) || dist < 1) return;

    const targetRadius = this.getRenderedNodeRadius(targetNode) * this.camera.zoom;
    const renderScale = this.getEdgeEmbeddedRenderScale(edge);
    const strokeWidth = Number.isFinite(lineWidth) ? Math.max(0.35, lineWidth) : 1;
    const zoomScale = Math.max(0.25, Math.min(1.8, this.camera.zoom * renderScale));
    const arrowLength = Math.max(2.5, Math.min(40, strokeWidth * 4.2 + 8 * zoomScale)) * (visual.head ?? 1);
    const arrowWidth = Math.max(1.8, Math.min(30, strokeWidth * 2.4 + 5 * zoomScale)) * (visual.head ?? 1);
    const tipOffset = targetRadius + Math.max(1.2, strokeWidth * 0.85);
    if (dist <= tipOffset + arrowLength * 0.55) return;
    const tipX = targetX - (dx / dist) * tipOffset;
    const tipY = targetY - (dy / dist) * tipOffset;
    const angle = Math.atan2(dy, dx);

    this.ctx.save();
    this.ctx.translate(tipX, tipY);
    this.ctx.rotate(angle);
    this.ctx.fillStyle = color;
    this.ctx.strokeStyle = color;
    this.ctx.lineWidth = Math.max(0.35, strokeWidth * 0.35);
    this.ctx.beginPath();
    this.ctx.moveTo(0, 0);
    this.ctx.lineTo(-arrowLength, -arrowWidth / 2);
    this.ctx.lineTo(-arrowLength, arrowWidth / 2);
    this.ctx.closePath();
    this.ctx.fill();
    this.ctx.stroke();
    this.ctx.restore();
  }

  private clamp(value: number, min: number, max: number): number {
    return Math.max(min, Math.min(max, value));
  }

  private badgeKey(nodeId: string, linkType: string): string {
    return createGraphBadgeId(nodeId, linkType);
  }

  /** Canonical badge identity; property keys remain a legacy lookup alias. */
  private linkTypeBadgeId(linkType: Pick<O3LinkType, "property"> & Partial<Pick<O3LinkType, "definitionId">>): string {
    const definitionId = String(linkType.definitionId ?? "").trim();
    return definitionId || this.normalizeLinkType(String(linkType.property ?? ""));
  }

  private linkTypeLegacyId(linkType: Pick<O3LinkType, "property">): string {
    return this.normalizeLinkType(String(linkType.property ?? ""));
  }

  private isBadgeExpansionExpanded(expansionId: string): boolean {
    const raw = String(expansionId ?? "").trim();
    const separator = raw.lastIndexOf("::");
    if (separator <= 0) return false;
    const nodeId = raw.slice(0, separator);
    const definitionId = raw.slice(separator + 2);
    const definition = this.findRuntimeLinkTypeById(definitionId);
    if (definition?.semantic === "lens") {
      const graphPath = this.lensRuntimeGraphPath(this.linkTypeBadgeId(definition));
      return this.embeddedGraphContainers.has(this.embeddedGraphKey(nodeId, graphPath));
    }
    return this.expandedByBadge.has(raw) || Boolean(definition && this.expandedByBadge.has(
      this.badgeKey(nodeId, this.linkTypeLegacyId(definition))
    ));
  }

  private findRuntimeLinkTypeById(definitionId: string): O3LinkType | undefined {
    const normalized = String(definitionId ?? "").trim();
    if (!normalized) return undefined;
    return this.getRuntimeLinkTypeDefinitions().find((candidate) => String(candidate.definitionId ?? "").trim() === normalized);
  }

  private getRuntimeLinkTypeDefinitions(): O3LinkType[] {
    return [
      ...this.activeNodeBadgeLinkTypes,
      ...this.visibleNodeBadgeLinkTypes,
      ...Array.from(this.embeddedGraphContainers.values()).flatMap((container) => [
        ...container.linkTypes,
        ...(container.visibleLinkTypeDefinitions ?? [])
      ])
    ];
  }

  /** Refresh connection and badge presentation and leave other metadata changes to normal hydration. */
  refreshLinkTypeBadgeIcon(next: O3LinkType, registered?: O3LinkType): boolean {
    const definitions = new Set(this.getRuntimeLinkTypeDefinitions()
      .filter((definition) => definition.definitionId === next.definitionId));
    if (registered?.definitionId === next.definitionId) definitions.add(registered);
    for (const def of this.overlayLinkTypeDefinitions ?? []) {
      if (def.definitionId === next.definitionId) definitions.add(def);
    }
    const before = definitions.values().next().value;
    if (!before) return false;
    if ([...definitions].every(def => def.canRefreshAppearance(next))
      && [...definitions].some(def => JSON.stringify(def.appearanceDraft) !== JSON.stringify(next.appearanceDraft))) {
      for (const def of definitions) def.refreshAppearance(next);
      for (const def of this.activeNodeBadgeLinkTypes) {
        if (allowsRelationshipEdges(def)) this.activeLinkTypeVisualByProperty.set(
          this.normalizeLinkType(def.property), this.getDefinitionEdgeVisualConfig(def));
      }
      this.requestRender();
      return true;
    }
    const moved = [...definitions].some(definition => definition.badgePosition !== next.badgePosition);
    const redraw = [...definitions].some((definition) => definition.linkTypeIcon !== next.linkTypeIcon);
    let requestChanged = false;
    for (const definition of definitions) {
      definition.badgePosition = next.badgePosition;
      if (definition.applyBadgeIconFrom(next)) requestChanged = true;
    }
    if (redraw) {
      const iconKind = getLinkTypeBadgeIconKind(before);
      const badges = this.badgeOverlay?.querySelectorAll<HTMLElement>("[data-o3-badge-definition-id]");
      for (const badge of Array.from(badges ?? [])) {
        if (badge.dataset.o3BadgeDefinitionId !== next.definitionId) continue;
        const icon = badge.querySelector<HTMLElement>(".o3-node-badge-icon");
        if (icon) {
          renderLinkTypeBadgeIcon(icon, iconKind, next.linkTypeIcon, getIcon);
          const retained = this.retainedBadges?.get(badge.dataset.o3ExpansionKey ?? "");
          if (retained?.badgeEl === badge) retained.icon = next.linkTypeIcon;
        }
      }
    }
    if (moved || (redraw && (this.retainedBadges?.size || this.getRuntimeLinkTypeDefinitions().some(definition => definition.badgePosition)))) {
      this.badgesDirty = true;
      this.requestRender();
    }
    return (moved || requestChanged) && [...definitions].every((definition) => definition.hasSameDefinitionExceptBadgeIcon(next));
  }

  private isBadgeExpanded(sourcePath: string, linkType: string, definition?: O3LinkType): boolean {
    const source = String(sourcePath ?? "").trim();
    const type = String(linkType ?? "").trim().toLowerCase();
    if (!source || !type) return false;
    const resolvedDefinition = definition ?? this.findRuntimeLinkTypeById(type);
    if (resolvedDefinition?.semantic === "lens") {
      const graphPath = this.lensRuntimeGraphPath(this.linkTypeBadgeId(resolvedDefinition));
      return this.embeddedGraphContainers.has(this.embeddedGraphKey(source, graphPath));
    }
    return this.expandedByBadge.has(this.badgeKey(source, type));
  }

  private badgeVisuals = new WeakMap<HTMLElement, string>();

  private setNodeBadgeVisualState(
    badge: HTMLElement,
    sourcePath: string,
    linkType: string,
    baseLabel: string,
    options: { hasYamlLinks: boolean; color?: string; definition?: O3LinkType } = { hasYamlLinks: false }
  ): void {
    const label = String(baseLabel ?? "").trim();
    const expanded = this.isBadgeExpanded(sourcePath, linkType, options.definition);
    const hasYamlLinks = options.hasYamlLinks === true;
    const baseColor = this.getBadgeBaseColor(linkType, options.color);
    const symbol = expanded ? "-" : "+";
    const compact = this.camera.zoom < this.badgeFarViewThreshold;
    const visuals = this.badgeVisuals ??= new WeakMap();
    const state = JSON.stringify([label, linkType, expanded, compact, hasYamlLinks, baseColor]);
    if (visuals.get(badge) === state) return;
    visuals.set(badge, state);
    const displayedLabel = compact ? this.getCompactBadgeLabel(label) : label;
    const labelElement = badge.querySelector<HTMLElement>(".o3-node-badge-label");
    if (labelElement) {
      labelElement.textContent = displayedLabel ? `${symbol} ${displayedLabel}` : symbol;
    } else {
      badge.textContent = displayedLabel ? `${symbol} ${displayedLabel}` : symbol;
    }
    const title = `${expanded ? "Collapse" : "Expand"} ${label || linkType}${hasYamlLinks ? "" : " (no YAML links)"}`;
    badge.title = title;
    badge.setAttribute("aria-label", title);
    badge.dataset.o3ExpansionState = expanded ? "expanded" : "collapsed";
    badge.dataset.o3BadgePopulated = hasYamlLinks ? "true" : "false";
    badge.classList.toggle("o3-node-badge--expanded", expanded);
    badge.classList.toggle("o3-node-badge--empty", !hasYamlLinks);
    badge.classList.toggle("o3-node-badge--populated", hasYamlLinks);
    setStyle(badge, "--o3-badge-color", baseColor);
    setStyle(badge, "--o3-badge-text-color", this.getBadgeTextColor(baseColor, hasYamlLinks || expanded ? 1 : 0.86));
  }

  private getCompactBadgeLabel(labelRaw: string): string {
    const label = String(labelRaw ?? "").trim();
    if (!label) return "";
    const words = label
      .split(/[\s_\-/\\.:]+/)
      .map((word) => word.trim())
      .filter(Boolean);
    const initials = words.map((word) => word.charAt(0)).join("").toUpperCase();
    return initials || label.charAt(0).toUpperCase();
  }

  private hasBadgeYamlLinks(sourcePath: string, linkType: string): boolean {
    const path = String(sourcePath ?? "").trim();
    const normalizedType = this.normalizeLinkType(linkType);
    if (!path || !normalizedType) return false;
    const cacheKey = `${path}::${normalizedType}`;
    const cached = this.badgeYamlLinkPresenceCache.get(cacheKey);
    if (cached !== undefined) return cached;
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) return false;
    const hasLinks = this.linkResolver.resolveLinkedTargets(file, { property: normalizedType } as O3LinkType).length > 0;
    this.badgeYamlLinkPresenceCache.set(cacheKey, hasLinks);
    return hasLinks;
  }

  private hasBadgeYamlLinksForLinkType(sourcePath: string, linkType: O3LinkType): boolean {
    const path = String(sourcePath ?? "").trim();
    if (!path) return false;
    const properties = this.getLinkTypeExpansionProperties(linkType);
    return properties.some((property) => this.hasBadgeYamlLinks(path, property));
  }

  private normalizeBadgeColor(color: unknown): string {
    const raw = String(color ?? "").trim();
    if (/^#[0-9a-fA-F]{6}$/.test(raw)) return raw;
    if (/^#[0-9a-fA-F]{3}$/.test(raw)) {
      const r = raw[1];
      const g = raw[2];
      const b = raw[3];
      return `#${r}${r}${g}${g}${b}${b}`;
    }
    return "#6e96dc";
  }

  private getBadgeBaseColor(linkType: string, fallbackColor?: string): string {
    const normalizedType = this.normalizeLinkType(linkType);
    const visualColor = normalizedType
      ? this.activeLinkTypeVisualByProperty.get(normalizedType)?.color
      : undefined;
    return this.normalizeBadgeColor(fallbackColor ?? visualColor);
  }

  private getBadgeTextColor(baseColor: string, alpha = 1): string {
    const rgb = this.hexToRgb(this.normalizeBadgeColor(baseColor));
    return this.getReadableTextColorForRgb(rgb, alpha);
  }

  private getReadableTextColor(color: string, alpha = 1): string {
    const rgb = this.parseCssRgb(color) ?? this.hexToRgb(this.normalizeBadgeColor(color));
    return this.getReadableTextColorForRgb(rgb, alpha);
  }

  private getReadableTextColorForRgb(rgb: { r: number; g: number; b: number }, alpha = 1): string {
    const channel = (value: number): number => {
      const normalized = value / 255;
      return normalized <= 0.03928
        ? normalized / 12.92
        : Math.pow((normalized + 0.055) / 1.055, 2.4);
    };
    const luminance = (0.2126 * channel(rgb.r)) + (0.7152 * channel(rgb.g)) + (0.0722 * channel(rgb.b));
    const textRgb = luminance > 0.58 ? { r: 18, g: 18, b: 18 } : { r: 255, g: 255, b: 255 };
    return alpha >= 1
      ? `rgb(${textRgb.r}, ${textRgb.g}, ${textRgb.b})`
      : `rgba(${textRgb.r}, ${textRgb.g}, ${textRgb.b}, ${this.clamp(alpha, 0, 1)})`;
  }

  private parseCssRgb(color: string): { r: number; g: number; b: number } | null {
    const trimmed = String(color ?? "").trim();
    const match = trimmed.match(/^rgba?\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)(?:\s*,\s*[\d.]+)?\s*\)$/i);
    if (!match) return null;
    return {
      r: this.clamp(Math.round(Number(match[1])), 0, 255),
      g: this.clamp(Math.round(Number(match[2])), 0, 255),
      b: this.clamp(Math.round(Number(match[3])), 0, 255)
    };
  }

  private mixHexColors(left: string, right: string, amount: number): string {
    const leftRgb = this.hexToRgb(this.normalizeBadgeColor(left));
    const rightRgb = this.hexToRgb(this.normalizeBadgeColor(right));
    const ratio = this.clamp(amount, 0, 1);
    const mix = (a: number, b: number) => Math.round(a + ((b - a) * ratio));
    return `rgb(${mix(leftRgb.r, rightRgb.r)}, ${mix(leftRgb.g, rightRgb.g)}, ${mix(leftRgb.b, rightRgb.b)})`;
  }

  private hexToRgba(hex: string, alpha: number): string {
    const rgb = this.hexToRgb(this.normalizeBadgeColor(hex));
    return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${this.clamp(alpha, 0, 1)})`;
  }

  private hexToRgb(hex: string): { r: number; g: number; b: number } {
    const normalized = this.normalizeBadgeColor(hex).slice(1);
    return {
      r: Number.parseInt(normalized.slice(0, 2), 16),
      g: Number.parseInt(normalized.slice(2, 4), 16),
      b: Number.parseInt(normalized.slice(4, 6), 16)
    };
  }

  private getCssColorVariable(name: string, fallback: string): string {
    const value = getComputedStyle(this.container).getPropertyValue(name).trim();
    return value || fallback;
  }

  private getCssNumberVariable(name: string, fallback: number): number {
    const fromBody = Number.parseFloat(getComputedStyle(document.body).getPropertyValue(name).trim());
    if (Number.isFinite(fromBody)) {
      return fromBody > 1 && fromBody <= 100 ? fromBody / 100 : fromBody;
    }
    const fromContainer = Number.parseFloat(getComputedStyle(this.container).getPropertyValue(name).trim());
    if (Number.isFinite(fromContainer)) {
      return fromContainer > 1 && fromContainer <= 100 ? fromContainer / 100 : fromContainer;
    }
    return fallback;
  }

  private getGraphLensBodyOpacity(): number {
    return this.clamp(this.getCssNumberVariable("--o3-graph-lens-opacity", 0.9), 0, 1);
  }

  private fillGraphBackground(): void {
    if (!this.graphBackgroundColor) return;
    this.ctx.save();
    this.ctx.fillStyle = this.graphBackgroundColor;
    this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    this.ctx.restore();
  }

  private cssColorWithAlpha(color: string, alpha: number): string {
    const normalizedAlpha = this.clamp(alpha, 0, 1);
    const trimmed = String(color ?? "").trim();
    if (!trimmed) return `rgba(0, 0, 0, ${normalizedAlpha})`;
    if (trimmed.startsWith("#")) {
      return this.hexToRgba(trimmed, normalizedAlpha);
    }
    if (/^rgb\(/i.test(trimmed)) {
      return trimmed.replace(/^rgb\((.+)\)$/i, `rgba($1, ${normalizedAlpha})`);
    }
    return trimmed;
  }

  private darkenCssColor(color: string, amount: number): string {
    const trimmed = String(color ?? "").trim();
    if (!trimmed) return trimmed;
    const ratio = this.clamp(amount, 0, 0.75);
    if (trimmed.startsWith("#")) {
      return this.mixHexColors(trimmed, "#000000", ratio);
    }
    const rgbMatch = trimmed.match(/^rgba?\((\d+(?:\.\d+)?),\s*(\d+(?:\.\d+)?),\s*(\d+(?:\.\d+)?)(?:,\s*([\d.]+))?\)$/i);
    if (!rgbMatch) return trimmed;
    const r = Math.round(Number(rgbMatch[1]) * (1 - ratio));
    const g = Math.round(Number(rgbMatch[2]) * (1 - ratio));
    const b = Math.round(Number(rgbMatch[3]) * (1 - ratio));
    return rgbMatch[4] === undefined
      ? `rgb(${r}, ${g}, ${b})`
      : `rgba(${r}, ${g}, ${b}, ${this.clamp(Number(rgbMatch[4]), 0, 1)})`;
  }

  private getGraphLensColors(container: EmbeddedGraphContainerState): {
    fill: string;
    border: string;
    titleBar: string;
    text: string;
    connector: string;
    buttonFill: string;
    buttonBorder: string;
    buttonIcon: string;
  } {
    const depth = Math.max(0, container.ancestry.length);
    const darken = this.clamp(depth * 0.12, 0, 0.48);
    const baseFill = this.darkenCssColor(this.getCssColorVariable("--o3-graph-lens-fill", "#24324a"), darken);
    const baseBorder = this.darkenCssColor(this.getCssColorVariable("--o3-graph-lens-border", "#88a6ff"), darken * 0.75);
    if (container.colorSource !== "default") {
      const readableAccentText = this.getReadableTextColor(container.color);
      return {
        fill: baseFill,
        border: baseBorder,
        titleBar: container.color,
        text: readableAccentText,
        connector: container.color,
        buttonFill: container.color,
        buttonBorder: readableAccentText,
        buttonIcon: readableAccentText
      };
    }
    return {
      fill: baseFill,
      border: baseBorder,
      titleBar: this.darkenCssColor(this.getCssColorVariable("--o3-graph-lens-titlebar", "#2f4270"), darken),
      text: this.getCssColorVariable("--o3-graph-lens-text", "#ffffff"),
      connector: this.darkenCssColor(this.getCssColorVariable("--o3-graph-lens-connector", "#88a6ff"), darken * 0.75),
      buttonFill: this.darkenCssColor(this.getCssColorVariable("--o3-graph-lens-button-fill", "#3f5590"), darken),
      buttonBorder: this.darkenCssColor(this.getCssColorVariable("--o3-graph-lens-button-border", "#c8d6ff"), darken * 0.55),
      buttonIcon: this.getCssColorVariable("--o3-graph-lens-button-icon", "#ffffff")
    };
  }

  private doBadgeRectsOverlap(
    a: { left: number; top: number; right: number; bottom: number },
    b: { left: number; top: number; right: number; bottom: number },
    padding = 4
  ): boolean {
    return !(
      a.right + padding <= b.left
      || b.right + padding <= a.left
      || a.bottom + padding <= b.top
      || b.bottom + padding <= a.top
    );
  }

  private positionNodeBadgeAnchor(
    anchor: HTMLElement,
    width: number,
    height: number,
    desiredX: number,
    desiredY: number,
    occupiedRects: Array<{ left: number; top: number; right: number; bottom: number }>
  ): void {
    const xStep = Math.max(6, Math.round(width * 0.2));
    const yStep = Math.max(6, Math.round(height * 0.65));

    const candidates: Array<{ x: number; y: number }> = [{ x: desiredX, y: desiredY }];
    for (let layer = 1; layer <= 4; layer++) {
      const dx = layer * xStep;
      const dy = layer * yStep;
      candidates.push({ x: desiredX + dx, y: desiredY });
      candidates.push({ x: desiredX + dx, y: desiredY - dy });
      candidates.push({ x: desiredX, y: desiredY - dy });
      candidates.push({ x: desiredX - dx, y: desiredY - dy });
      candidates.push({ x: desiredX - dx, y: desiredY });
      candidates.push({ x: desiredX - dx, y: desiredY + dy });
      candidates.push({ x: desiredX, y: desiredY + dy });
      candidates.push({ x: desiredX + dx, y: desiredY + dy });
    }

    let chosen = candidates[0];
    for (const candidate of candidates) {
      const rect = {
        left: candidate.x,
        top: candidate.y,
        right: candidate.x + width,
        bottom: candidate.y + height
      };
      const collides = occupiedRects.some((existing) => this.doBadgeRectsOverlap(existing, rect));
      if (!collides) {
        chosen = candidate;
        break;
      }
    }

    this.moveBadge(anchor, chosen.x, chosen.y);
    occupiedRects.push({
      left: chosen.x,
      top: chosen.y,
      right: chosen.x + width,
      bottom: chosen.y + height
    });
  }

  private buildExpandedParentRequestKey(origin: string, linkType: string): string {
    return `${origin}::${linkType}`;
  }

  private normalizeLinkTypeSemantic(role: unknown): "link" | "parent" {
    return role === "parent" ? "parent" : "link";
  }

  private normalizeLinkTypePhysicsConfig(raw: unknown): LinkTypePhysicsConfig {
    const out: LinkTypePhysicsConfig = {};
    if (!raw || typeof raw !== "object") {
      return out;
    }

    const obj = raw as Record<string, unknown>;
    const preferredDistance = Number(obj.preferredDistance);
    const strength = Number(obj.strength);
    if (Number.isFinite(preferredDistance)) {
      out.preferredDistance = preferredDistance;
    }
    if (Number.isFinite(strength)) {
      out.strength = strength;
    }
    return out;
  }

  private normalizeDirectionPlacement(raw: unknown): DirectionPlacement {
    const normalized = String(raw ?? "").trim().toLowerCase();
    if (normalized === "left" || normalized === "up" || normalized === "down") {
      return normalized;
    }
    return "right";
  }

  private positionKey(x: number, y: number): string {
    const rx = Math.round(Number(x) * 1000) / 1000;
    const ry = Math.round(Number(y) * 1000) / 1000;
    return `${rx},${ry}`;
  }

  private normalizeSelectedTypes() {
    const before = Array.from(this.selectedLinkTypes).sort().join("|");

    const after = Array.from(this.selectedLinkTypes).sort().join("|");
    if (before !== after) {
      this.emitSelectedTypes();
    }
  }

  private emitSelectedTypes() {
    this.menuOptions.onSelectedLinkTypesChange?.(Array.from(this.selectedLinkTypes));
  }

  private emitLinkTypeSemantics() {
    const snapshot: Record<string, "link" | "parent"> = {};
    for (const [type, role] of this.linkTypeSemantics.entries()) {
      snapshot[type] = role;
    }
    this.menuOptions.onLinkTypeSemanticsChange?.(snapshot);
  }

  private emitLinkTypePhysics() {
    const snapshot: Record<string, LinkTypePhysicsConfig> = {};
    for (const [type, config] of this.linkTypePhysics.entries()) {
      const normalized = this.normalizeLinkTypePhysicsConfig(config);
      if (
        !Number.isFinite(normalized.preferredDistance) &&
        !Number.isFinite(normalized.strength)
      ) {
        continue;
      }
      snapshot[type] = normalized;
    }
    this.menuOptions.onLinkTypePhysicsChange?.(snapshot);
  }

  refreshGroupStyles(): void {
    this.updateNodeColors();
    this.updateEmbeddedContainerInheritedColors();
  }

  updateNodeColors(nodeIds?: string[]): void {
    const evaluator = this.menuOptions.groupingEvaluator;
    if (!evaluator) {
      if (nodeIds && nodeIds.length > 0) {
        for (const id of nodeIds) {
          this.nodeFillColors.delete(String(id ?? "").trim());
        }
      } else {
        this.nodeFillColors.clear();
      }
      this.requestRender();
      return;
    }

    if (Array.isArray(nodeIds) && nodeIds.length > 0) {
      for (const rawId of nodeIds) {
        const id = String(rawId ?? "").trim();
        if (!id || !this.nodeMap.has(id)) continue;
        this.nodeFillColors.set(id, evaluator(this.getSourcePathForNodeId(id)));
      }
      this.requestRender();
      return;
    }

    for (const node of this.nodes) {
      this.nodeFillColors.set(node.id, evaluator(node.sourcePath));
    }
    this.requestRender();
  }

  private getLinkTypePhysicsConfig(type: string): LinkTypePhysicsConfig {
    const normalizedType = this.normalizeLinkType(type);
    if (!normalizedType) return {};
    return this.normalizeLinkTypePhysicsConfig(this.linkTypePhysics.get(normalizedType));
  }

  private getEdgePhysics(edge: Edge): { preferredDistance: number; strength: number } {
    const physicsKey = this.normalizeLinkType(edge.linkType ?? edge.type);
    const definition = this.getEdgeDefinition(edge);
    const fileConfig = definition
      ? (definition.linkType === "Direction Based" ? undefined : {
          preferredDistance: explicitPosition(definition, "linkDistance"), strength: explicitPosition(definition, "linkForce")
        })
      : this.activeLinkTypePhysicsByProperty.get(physicsKey);
    const config = this.getLinkTypePhysicsConfig(physicsKey);
    return {
      preferredDistance: fileConfig?.preferredDistance ?? this.clamp(config.preferredDistance ?? this.linkDistance, 20, 800),
      strength: fileConfig?.strength ?? this.clamp(config.strength ?? this.linkStrength, 0.001, 0.3)
    };
  }

  reheatSimulation(amount = 0.15, _reason?: string): void {
    const magnitude = Math.max(0, Number.isFinite(amount) ? amount : 0.15);
    if (magnitude <= 0) return;
    this.startSimulation();
  }

  private getParentSemanticLinkTypes(): string[] {
    return Array.from(this.availableLinkTypes)
      .map(type => this.normalizeLinkType(type))
      .filter(type => type.length > 0)
      .filter(type => this.getLinkTypeSemantic(type) === "parent")
      .sort((a, b) => a.localeCompare(b));
  }

  private refreshNodeBadgeDefinitions(): void {
    this.nodeParentBadgeTypes.clear();
    const activeParentTypes = this.activeNodeBadgeLinkTypes
      .map(linkType => this.normalizeLinkType(String(linkType.property ?? "")))
      .filter(type => type.length > 0)
      .filter(type => this.getLinkTypeSemantic(type) === "parent");
    const availableParentTypes = new Set(activeParentTypes.length > 0
      ? activeParentTypes
      : Array.from(this.availableLinkTypes)
        .map(type => this.normalizeLinkType(type))
        .filter(type => type.length > 0)
        .filter(type => this.getLinkTypeSemantic(type) === "parent"));

    const visibleTypes = this.visibleNodeBadgeLinkTypes
      .map((linkType) => this.linkTypeBadgeId(linkType))
      .map((type) => this.normalizeLinkType(type))
      .filter(Boolean);

    if (availableParentTypes.size === 0 && visibleTypes.length === 0) {
      this.badgesDirty = false;
      return;
    }

    const badgeTypes = Array.from(new Set([
      ...availableParentTypes,
      ...visibleTypes
    ])).sort((a, b) => a.localeCompare(b));
    for (const node of this.nodes) {
      const sourcePath = String(node.sourcePath ?? "").trim();
      if (!sourcePath) continue;
      this.nodeParentBadgeTypes.set(node.id, badgeTypes);
    }

    this.badgesDirty = false;
  }

  private setBadgeButtonVisualState(button: HTMLButtonElement, nodeId: string, linkType: string): void {
    const active = this.isParentExpansionActive(nodeId, linkType);
    const sourcePath = this.getSourcePathForNodeId(nodeId) ?? nodeId;
    const node = this.nodeMap.get(nodeId);
    const definitions = node ? this.getBadgeLinkTypesForNode(node) : this.activeNodeBadgeLinkTypes;
    const linkTypeConfig = definitions.find((candidate) => this.linkTypeBadgeId(candidate) === linkType)
      ?? definitions.find((candidate) => candidate.semantic === "parent" && this.linkTypeLegacyId(candidate) === linkType);
    const hasYamlLinks = this.hasBadgeYamlLinks(sourcePath, linkType);
    const baseColor = this.getBadgeBaseColor(linkType, linkTypeConfig?.color);
    const semantic = linkTypeConfig?.semantic ?? "parent";
    const iconKind = linkTypeConfig ? getLinkTypeBadgeIconKind(linkTypeConfig) : "parent";
    let iconElement = button.querySelector<HTMLElement>(".o3-node-badge-icon");
    if (!iconElement) {
      iconElement = button.createSpan({ cls: "o3-node-badge-icon" });
      button.createSpan({ cls: "o3-node-badge-label" });
    }
    renderLinkTypeBadgeIcon(iconElement, iconKind, linkTypeConfig?.linkTypeIcon, getIcon);
    if (linkTypeConfig?.definitionId) button.dataset.o3BadgeDefinitionId = linkTypeConfig.definitionId;
    else delete button.dataset.o3BadgeDefinitionId;
    const labelElement = button.querySelector<HTMLElement>(".o3-node-badge-label");
    const compact = this.camera.zoom < this.badgeFarViewThreshold;
    const displayedLabel = compact ? this.getCompactBadgeLabel(linkType) : linkType;
    if (labelElement) labelElement.textContent = `${active ? "-" : "+"} ${displayedLabel}`;
    button.classList.add(`o3-node-badge--${iconKind}`);
    button.classList.toggle("o3-node-badge--expanded", active);
    button.classList.toggle("o3-node-badge--empty", !hasYamlLinks);
    button.dataset.o3BadgeSemantic = semantic;
    button.dataset.o3BadgeIcon = iconKind;
    button.dataset.o3BadgeCompact = compact ? "true" : "false";
    button.title = `${active ? "Collapse" : "Expand"} ${linkType}${hasYamlLinks ? "" : " (no YAML links)"}`;
    button.setAttribute("aria-label", button.title);
    button.dataset.o3BadgePopulated = hasYamlLinks ? "true" : "false";
    setStyle(button, "--o3-badge-color", baseColor);
    setStyle(button, "--o3-badge-text-color", this.getBadgeTextColor(baseColor, hasYamlLinks || active ? 1 : 0.86));
  }

  private clearCollapsePreview(): void {
    if (this.collapsePreviewNodeIds.size === 0) return;
    this.collapsePreviewNodeIds.clear();
  }

  private computeCollapsePreviewNodeIds(originPath: string, linkType: string): Set<string> {
    const normalizedOrigin = String(originPath ?? "").trim();
    const normalizedLinkType = this.normalizeLinkType(linkType);
    const preview = new Set<string>();
    if (!normalizedOrigin || !normalizedLinkType) return preview;

    const workingEdges = this.edges.map(edge => ({ ...edge }));
    const workingNodeRefs = new Map<string, Array<NonNullable<GraphNode["expandedVia"]>[number]>>();
    for (const node of this.nodes) {
      workingNodeRefs.set(node.id, [...(node.expandedVia ?? [])]);
    }
    const workingRequests = new Map<string, { origin: string; linkType: string }>(this.expandedParentRequests);
    const collapsedKeys = new Set<string>();

    const collapseByOriginAndLinkType = (sourceOrigin: string, sourceLinkType: string) => {
      const collapseKey = this.buildExpandedParentRequestKey(sourceOrigin, sourceLinkType);
      if (collapsedKeys.has(collapseKey)) return;
      collapsedKeys.add(collapseKey);
      workingRequests.delete(collapseKey);

      const matchingEdges = workingEdges.filter(edge =>
        edge.relationship === "parent"
        && edge.origin === sourceOrigin
        && edge.linkType === sourceLinkType
      );
      if (matchingEdges.length === 0) return;

      const edgeKeysToRemove = new Set(
        matchingEdges.map(edge => this.buildEdgeKey(edge.from, edge.to, edge.type, edge.linkType))
      );
      for (let i = workingEdges.length - 1; i >= 0; i--) {
        const edge = workingEdges[i];
        const edgeKey = this.buildEdgeKey(edge.from, edge.to, edge.type, edge.linkType);
        if (edgeKeysToRemove.has(edgeKey)) {
          workingEdges.splice(i, 1);
        }
      }

      const targetIds = new Set(matchingEdges.map(edge => edge.to));
      for (const targetId of targetIds) {
        const refs = (workingNodeRefs.get(targetId) ?? []).filter(ref =>
          !(ref.origin === sourceOrigin && ref.linkType === sourceLinkType && ref.type === "parent")
        );
        workingNodeRefs.set(targetId, refs);

        if (refs.length > 0) continue;
        if (this.baseNodeIds.has(targetId)) continue;

        const descendantRequests = Array.from(workingRequests.values())
          .filter(req => req.origin === targetId);
        for (const req of descendantRequests) {
          collapseByOriginAndLinkType(req.origin, req.linkType);
        }

        for (let i = workingEdges.length - 1; i >= 0; i--) {
          const edge = workingEdges[i];
          if (edge.from === targetId || edge.to === targetId) {
            workingEdges.splice(i, 1);
          }
        }

        preview.add(targetId);
        workingNodeRefs.delete(targetId);
      }
    };

    collapseByOriginAndLinkType(normalizedOrigin, normalizedLinkType);
    return preview;
  }

  private updateCollapsePreviewForBadge(nodeId: string, linkType: string): void {
    if (!this.isParentExpansionActive(nodeId, linkType)) {
      this.clearCollapsePreview();
      return;
    }
    this.collapsePreviewNodeIds = this.computeCollapsePreviewNodeIds(nodeId, linkType);
  }

  private renderPinIcon(node: GraphNode): HTMLButtonElement | null {
    if (!this.badgeOverlay) return null;
    const existing = this.nodePinButtons.get(node.id);
    if (existing) {
      node.pinButton = existing;
      return existing;
    }

    const pin = this.createElement("button");
    pin.type = "button";
    pin.classList.add("o3-node-pin");
    pin.textContent = "📌";
    pin.title = "Unpin node";
    setStyle(pin, "position", "absolute");
    setStyle(pin, "transform", "translate(-50%, -50%)");
    setStyle(pin, "pointerEvents", "auto");
    setStyle(pin, "cursor", "pointer");
    setStyle(pin, "fontSize", "12px");
    setStyle(pin, "lineHeight", "1");
    setStyle(pin, "width", "18px");
    setStyle(pin, "height", "18px");
    setStyle(pin, "padding", "0");
    setStyle(pin, "border", "none");
    setStyle(pin, "borderRadius", "999px");
    setStyle(pin, "background", "var(--background-primary)");
    setStyle(pin, "boxShadow", "0 1px 4px rgba(0,0,0,0.3)");
    setStyle(pin, "display", "block");
    ["mousedown", "mouseup", "click"].forEach(evt => {
      pin.addEventListener(evt, (e) => {
        e.stopPropagation();
        e.preventDefault();
      });
    });
    pin.addEventListener("click", () => {
      const currentNode = this.nodeMap.get(node.id);
      if (!currentNode) return;
      this.unpinNode(currentNode);
    });

    this.badgeOverlay.appendChild(pin);
    this.nodePinButtons.set(node.id, pin);
    node.pinButton = pin;
    return pin;
  }

  private positionPinIcon(node: GraphNode): void {
    const pin = this.renderPinIcon(node);
    if (!pin) return;

    const renderedCenter = this.getRenderedNodeCenter(node);
    const sx = (renderedCenter.x + this.camera.x) * this.camera.zoom;
    const sy = (renderedCenter.y + this.camera.y) * this.camera.zoom;
    const radius = this.getRenderedNodeRadius(node) * this.camera.zoom;
    setStyle(pin, "left", `${sx + radius + 7}px`);
    setStyle(pin, "top", `${sy - radius - 7}px`);
    pin.dataset.o3BadgeCompact = this.camera.zoom < this.badgeFarViewThreshold ? "true" : "false";
    setStyle(pin, "display", "block");
  }

  private removePinIcon(node: GraphNode): void {
    const pin = node.pinButton ?? this.nodePinButtons.get(node.id);
    if (!pin) return;
    pin.remove();
    this.nodePinButtons.delete(node.id);
    node.pinButton = null;
  }

  private renderLensIcon(node: GraphNode): HTMLButtonElement | null {
    if (!this.badgeOverlay) return null;
    const existing = this.nodeLensButtons.get(node.id);
    if (existing) {
      node.lensButton = existing;
      return existing;
    }

    const button = this.createElement("button");
    button.type = "button";
    button.className = "o3-node-lens-button";
    button.textContent = "⌕";
    setStyle(button, "position", "absolute");
    setStyle(button, "transform", "translate(-50%, -50%)");
    setStyle(button, "pointerEvents", "auto");
    setStyle(button, "cursor", "pointer");
    setStyle(button, "fontSize", "14px");
    setStyle(button, "lineHeight", "1");
    setStyle(button, "width", "18px");
    setStyle(button, "height", "18px");
    setStyle(button, "padding", "0");
    setStyle(button, "borderRadius", "999px");
    setStyle(button, "boxShadow", "0 1px 4px rgba(0,0,0,0.3)");
    setStyle(button, "display", "block");
    setStyle(button, "fontWeight", "700");
    button.addEventListener("mousedown", (event) => {
      event.stopPropagation();
      event.preventDefault();
      if (event.button !== 0) return;
      const currentNode = this.nodeMap.get(node.id);
      if (!currentNode) return;
      const owner = this.getEmbeddedClipContainerForNode(currentNode);
      if (owner) this.focusGraphLens(owner);
      void this.toggleEmbeddedGraph(currentNode.id);
    });
    ["mouseup", "click", "dblclick"].forEach(evt => {
      button.addEventListener(evt, (event) => {
        event.stopPropagation();
        event.preventDefault();
      });
    });

    this.badgeOverlay.appendChild(button);
    this.nodeLensButtons.set(node.id, button);
    node.lensButton = button;
    return button;
  }

  private positionLensIcon(node: GraphNode): void {
    const button = this.renderLensIcon(node);
    if (!button) return;

    const expanded = this.isEmbeddedGraphExpanded(node.id, node.sourcePath);
    const renderedCenter = this.getRenderedNodeCenter(node);
    const sx = (renderedCenter.x + this.camera.x) * this.camera.zoom;
    const sy = (renderedCenter.y + this.camera.y) * this.camera.zoom;
    const radius = this.getRenderedNodeRadius(node) * this.camera.zoom;
    const iconWorldX = renderedCenter.x - ((radius + 7) / Math.max(0.001, this.camera.zoom));
    const iconWorldY = renderedCenter.y - ((radius + 7) / Math.max(0.001, this.camera.zoom));
    if (
      !this.isRenderedPointInsideNodeLens(node, renderedCenter.x, renderedCenter.y)
      || !this.isRenderedPointInsideNodeLens(node, iconWorldX, iconWorldY)
      || this.isRenderedPointCoveredByOtherGraphLens(node, renderedCenter.x, renderedCenter.y)
      || this.isRenderedPointCoveredByOtherGraphLens(node, iconWorldX, iconWorldY)
    ) {
      setStyle(button, "display", "none");
      return;
    }
    button.title = expanded ? "Close graph lens" : "Open graph lens";
    button.setAttribute("aria-label", button.title);
    setStyle(button, "left", `${sx - radius - 7}px`);
    setStyle(button, "top", `${sy - radius - 7}px`);
    setStyle(button, "border", expanded
      ? "1px solid var(--interactive-accent)"
      : "1px solid var(--background-modifier-border)");
    setStyle(button, "background", expanded ? "var(--interactive-accent)" : "var(--background-primary)");
    setStyle(button, "color", expanded ? "var(--text-on-accent)" : "var(--text-muted)");
    setStyle(button, "display", "block");
  }

  private isRenderedPointInsideNodeLens(node: GraphNode, x: number, y: number): boolean {
    const container = this.getEmbeddedClipContainerForNode(node);
    if (!container) return true;
    const bounds = this.getGraphLensBounds(container);
    return x >= bounds.left && x <= bounds.right && y >= bounds.top && y <= bounds.bottom;
  }

  private isRenderedPointCoveredByOtherGraphLens(node: GraphNode, x: number, y: number): boolean {
    const ownContainer = this.getEmbeddedClipContainerForNode(node);
    return this.getGraphLensCoverAlphaAtPoint(x, y, ownContainer) < 0.999;
  }

  private removeLensIcon(node: GraphNode): void {
    const button = node.lensButton ?? this.nodeLensButtons.get(node.id);
    if (!button) return;
    button.remove();
    this.nodeLensButtons.delete(node.id);
    node.lensButton = null;
  }

  private pinNode(node: GraphNode, options?: { persist?: boolean }): void {
    const x = Number.isFinite(node.x) ? node.x : 0;
    const y = Number.isFinite(node.y) ? node.y : 0;

    node.x = x;
    node.y = y;
    node.fx = x;
    node.fy = y;
    node.vx = 0;
    node.vy = 0;
    node.isPinned = true;
    node.isLocked = true;
    node.lockX = x;
    node.lockY = y;
    this.pinnedNodePaths.add(node.id);
    this.positionPinIcon(node);

    if (options?.persist !== false) {
      this.emitNodePositionChanged(node, x, y, true);
    }
  }

  private unpinNode(
    node: GraphNode,
    options?: { persist?: boolean; restartSimulation?: boolean }
  ): void {
    delete node.fx;
    delete node.fy;
    node.isPinned = false;
    node.isLocked = false;
    delete node.lockX;
    delete node.lockY;
    this.pinnedNodePaths.delete(node.id);
    this.removePinIcon(node);

    if (options?.persist !== false) {
      this.emitNodePositionChanged(node, undefined, undefined, false);
    }

    if (options?.restartSimulation !== false) {
      this.reheatSimulation(0.3, "node unpin");
    }
  }

  private syncPinnedNodeIcons(): void {
    if (!this.badgeOverlay) return;

    const neededNodeIds = new Set<string>();
    for (const node of this.nodes) {
      if (!node.isPinned) continue;
      neededNodeIds.add(node.id);
      this.positionPinIcon(node);
    }

    for (const [nodeId, button] of Array.from(this.nodePinButtons.entries())) {
      if (neededNodeIds.has(nodeId)) continue;
      button.remove();
      this.nodePinButtons.delete(nodeId);
    }
  }

  private syncLensNodeIcons(): void {
    if (!this.badgeOverlay) return;

    const neededNodeIds = new Set<string>();
    for (const node of this.nodes) {
      if (!this.menuOptions.isGraphNote?.(node.sourcePath)) {
        this.removeLensIcon(node);
        continue;
      }
      neededNodeIds.add(node.id);
      this.positionLensIcon(node);
    }

    for (const [nodeId, button] of Array.from(this.nodeLensButtons.entries())) {
      if (neededNodeIds.has(nodeId)) continue;
      button.remove();
      this.nodeLensButtons.delete(nodeId);
    }
  }

  private getEffectiveNodeRadius(node: GraphNode): number {
    const frontmatterSize = this.getFrontmatterNodeSize(node);
    if (frontmatterSize !== null) {
      return frontmatterSize;
    }

    const multiplier = Number.isFinite(this.nodeConnectionSizeMultiplier)
      ? Math.max(0, this.nodeConnectionSizeMultiplier)
      : 0;
    if (multiplier <= 0) {
      return this.nodeRadius;
    }

    const connectionCount = this.getNodeConnectionCount(node);
    const maxRadius = Math.max(this.nodeRadius, 96);
    return this.clamp(this.nodeRadius + (connectionCount * multiplier), this.nodeRadius, maxRadius);
  }

  private getEmbeddedNodeVisualScale(node: GraphNode): number {
    if (!node.embeddedInstanceId) return 1;
    const nestingDepth = Math.max(1, node.embeddedAncestry?.length ?? 1);
    return this.clamp(0.38 * Math.pow(0.72, nestingDepth - 1), 0.18, 0.42);
  }

  private getRenderedNodeRadius(node: GraphNode): number {
    if (node.embeddedInstanceId) {
      const container = this.embeddedGraphContainers.get(node.embeddedInstanceId);
      if (container) {
        return this.getEffectiveNodeRadius(node) * this.getEmbeddedContainerRenderTransform(container).scale;
      }
    }
    return this.getEffectiveNodeRadius(node) * this.getEmbeddedNodeVisualScale(node);
  }

  private getEmbeddedLabelFontSize(node: GraphNode): number {
    if (!node.embeddedInstanceId) return 12;
    const container = this.embeddedGraphContainers.get(node.embeddedInstanceId);
    const scale = container
      ? this.getEmbeddedContainerRenderTransform(container).scale
      : this.getEmbeddedNodeVisualScale(node);
    return Math.max(6, 11 * this.camera.zoom * scale);
  }

  private getFrontmatterNodeSize(node: GraphNode): number | null {
    const file = this.app.vault.getAbstractFileByPath(node.sourcePath);
    if (!(file instanceof TFile)) return null;
    const frontmatter = this.app.metadataCache.getFileCache(file)?.frontmatter;
    if (!frontmatter) return null;
    const raw = readFrontmatterPropertyByKey(frontmatter, this.graphPropertyKeys, "nodeIndividualSize");
    const size = Number(raw);
    if (!Number.isFinite(size) || !Number.isInteger(size) || size <= 0) return null;
    return this.clamp(size, 3, 120);
  }

  private getFrontmatterGraphIcon(node: GraphNode): GraphIconRender | null {
    const file = this.app.vault.getAbstractFileByPath(node.sourcePath);
    if (!(file instanceof TFile)) return null;
    const frontmatter = this.app.metadataCache.getFileCache(file)?.frontmatter;
    if (!frontmatter) return null;
    const raw = readFrontmatterPropertyByKey(frontmatter, this.graphPropertyKeys, "graphIcon");
    if (typeof raw !== "string") return null;
    const value = raw.trim();
    if (!value) return null;

    const imageFile = this.resolveGraphIconImageFile(value, file.path);
    if (imageFile) {
      return { kind: "image", file: imageFile };
    }
    return { kind: "text", text: value.slice(0, 8) };
  }

  private getNodeIcon(node: GraphNode): GraphIconRender | null {
    if (!this.showNodeIcons) return null;
    const explicitIcon = this.getFrontmatterGraphIcon(node);
    if (explicitIcon) return explicitIcon;

    const groupStyle = this.menuOptions.groupingStyleEvaluator?.(node.sourcePath);
    const value = String(groupStyle?.icon ?? "").trim();
    if (!value) return null;
    const sourcePath = String(groupStyle?.iconSourcePath ?? node.sourcePath).trim() || node.sourcePath;
    const imageFile = this.resolveGraphIconImageFile(value, sourcePath);
    if (imageFile) {
      return { kind: "image", file: imageFile, replaceNodeBody: true };
    }
    return { kind: "text", text: value.slice(0, 8), replaceNodeBody: true };
  }

  private resolveGraphIconImageFile(value: string, sourcePath: string): TFile | null {
    const candidates = extractInternalLinkCandidates(value);
    if (!candidates.includes(value)) {
      candidates.push(value);
    }

    for (const candidateRaw of candidates) {
      const candidate = String(candidateRaw ?? "").trim();
      if (!candidate) continue;
      const direct = this.app.vault.getAbstractFileByPath(candidate);
      const exportedExcalidrawImage = direct instanceof TFile
        ? this.resolveExcalidrawExportImageFile(direct)
        : null;
      if (exportedExcalidrawImage) return exportedExcalidrawImage;
      if (direct instanceof TFile && this.isGraphIconImagePath(direct.path)) {
        return direct;
      }
      const resolved = this.app.metadataCache.getFirstLinkpathDest(candidate, sourcePath);
      const resolvedExcalidrawImage = resolved instanceof TFile
        ? this.resolveExcalidrawExportImageFile(resolved)
        : null;
      if (resolvedExcalidrawImage) return resolvedExcalidrawImage;
      if (resolved instanceof TFile && this.isGraphIconImagePath(resolved.path)) {
        return resolved;
      }
    }

    return null;
  }

  private resolveExcalidrawExportImageFile(file: TFile): TFile | null {
    if (!/\.excalidraw\.md$/i.test(file.path)) return null;
    const basePath = file.path.replace(/\.excalidraw\.md$/i, "");
    for (const extension of ["svg", "png", "webp", "jpg", "jpeg"]) {
      const exported = this.app.vault.getAbstractFileByPath(`${basePath}.${extension}`);
      if (exported instanceof TFile) return exported;
    }
    return null;
  }

  private isGraphIconImagePath(path: string): boolean {
    return /\.(?:png|jpe?g|webp|gif|svg)$/i.test(String(path ?? "").trim());
  }

  private drawNodeIconText(
    icon: string,
    sx: number,
    sy: number,
    screenRadius: number,
    color: string,
    replaceNodeBody = false
  ): void {
    const fontSize = Math.max(13, Math.min(96, screenRadius * 1.45));
    this.ctx.save();
    if (replaceNodeBody) {
      this.drawNodeIconGroupColorRing(sx, sy, screenRadius, color);
    } else {
      this.drawNodeIconBackground(sx, sy, screenRadius, color);
    }
    this.ctx.globalAlpha *= this.iconOpacity;
    this.ctx.font = `${fontSize}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
    this.ctx.textAlign = "center";
    this.ctx.textBaseline = "middle";
    this.ctx.fillStyle = color;
    this.ctx.fillText(icon, sx, sy + (fontSize * 0.03));
    this.ctx.restore();
  }

  private drawNodeIconImage(
    file: TFile,
    sx: number,
    sy: number,
    screenRadius: number,
    color: string,
    replaceNodeBody = false
  ): boolean {
    const entry = this.getGraphIconImage(file);
    if (!entry || entry.status !== "loaded") {
      return false;
    }

    const size = Math.max(12, screenRadius * (replaceNodeBody ? 1.3 : 1.55));
    this.ctx.save();
    if (replaceNodeBody) {
      this.drawNodeIconGroupColorRing(sx, sy, screenRadius, color);
    } else {
      this.drawNodeIconBackground(sx, sy, screenRadius, color);
    }
    this.ctx.globalAlpha *= this.iconOpacity;
    this.ctx.drawImage(entry.image, sx - size / 2, sy - size / 2, size, size);
    this.ctx.restore();
    return true;
  }

  private drawNodeIconBackground(sx: number, sy: number, screenRadius: number, color: string): void {
    this.ctx.beginPath();
    this.ctx.arc(sx, sy, screenRadius, 0, Math.PI * 2);
    this.ctx.fillStyle = color;
    this.ctx.fill();
  }

  private drawNodeIconGroupColorRing(sx: number, sy: number, screenRadius: number, color: string): void {
    this.ctx.beginPath();
    this.ctx.arc(sx, sy, screenRadius, 0, Math.PI * 2);
    this.ctx.fillStyle = this.hexToRgba(color, 0.2);
    this.ctx.fill();
    this.ctx.strokeStyle = this.hexToRgba(color, 0.95);
    this.ctx.lineWidth = Math.max(1.5, screenRadius * 0.14);
    this.ctx.stroke();
  }

  private getGraphIconImage(file: TFile): GraphIconImageCacheEntry | null {
    const cached = this.graphIconImageCache.get(file.path);
    if (cached) return cached;

    const image = new Image();
    const entry: GraphIconImageCacheEntry = { status: "loading", image };
    this.graphIconImageCache.set(file.path, entry);
    image.onload = () => {
      entry.status = "loaded";
      this.requestRender();
    };
    image.onerror = () => {
      entry.status = "error";
    };
    image.src = this.app.vault.getResourcePath(file);
    return entry;
  }

  private readFrontmatterValueCaseInsensitive(frontmatter: Record<string, unknown>, property: string): unknown {
    const normalized = String(property ?? "").trim().toLowerCase();
    if (!normalized) return undefined;
    for (const [key, value] of Object.entries(frontmatter)) {
      if (String(key ?? "").trim().toLowerCase() === normalized) {
        return value;
      }
    }
    return undefined;
  }

  private getNodeConnectionCount(node: GraphNode): number {
    this.refreshNodeConnectionCountsIfNeeded();
    return this.nodeConnectionCountCache.get(node.id) ?? 0;
  }

  private getNodeRenderOpacity(node: GraphNode): number {
    if (node.isMissingFile) return Math.min(this.subnodeOpacity, 0.42);
    return node.depth > 0 ? this.subnodeOpacity : 1;
  }

  private refreshNodeConnectionCountsIfNeeded(): void {
    if (!this.nodeConnectionCountsDirty) return;
    this.nodeConnectionCountCache.clear();
    for (const node of this.nodes) {
      this.nodeConnectionCountCache.set(node.id, 0);
    }

    const runtimeIdsBySource = new Map<string, Set<string>>();
    for (const node of this.nodes) {
      const sourcePath = String(node.sourcePath ?? "").trim();
      if (!sourcePath) continue;
      if (!runtimeIdsBySource.has(sourcePath)) {
        runtimeIdsBySource.set(sourcePath, new Set<string>());
      }
      runtimeIdsBySource.get(sourcePath)!.add(node.id);
    }

    const add = (id: string) => {
      const node = this.nodeMap.get(id);
      if (node) {
        this.nodeConnectionCountCache.set(node.id, (this.nodeConnectionCountCache.get(node.id) ?? 0) + 1);
        return;
      }
      const sourcePath = this.getSourcePathForNodeId(id);
      if (!sourcePath) return;
      for (const runtimeId of runtimeIdsBySource.get(sourcePath) ?? []) {
        this.nodeConnectionCountCache.set(runtimeId, (this.nodeConnectionCountCache.get(runtimeId) ?? 0) + 1);
      }
    };

    for (const edge of this.edges) {
      add(edge.from);
      add(edge.to);
    }
    this.nodeConnectionCountsDirty = false;
  }

  private shouldShowNodeBadges(node: GraphNode): boolean {
    const draggedNode = Boolean(
      this.isDraggingNode
      && this.draggedNode
      && (this.draggedNodeOriginPositions.has(node.id) || node.id === this.draggedNode.id)
    );
    const context = {
      marqueeSelectionActive: Boolean(this.marqueeSelection),
      dragging: Boolean(this.isDraggingNode && this.draggedNode),
      draggedNode,
      showAll: this.showAllLinkTypeBadgesHeld,
      selected: this.graphStore.isNodeSelected(node.id),
      dragRevealTarget: this.dragBadgeRevealNodeId === node.id
    };
    return this.renderVisibilityPolicy.shouldShowNodeBadges(context);
  }

  private syncNodeBadges(): void {
    if (!this.badgeOverlay) return;
    if (this.badgesDirty) this.refreshNodeBadgeDefinitions();
    this.renderBadges();
  }

  private retainedBadges = new Map<string, {
    node: GraphNode; definition: O3LinkType; anchor: HTMLElement; badgeEl: HTMLElement;
    icon?: string; property: string;
  }>();
  private badgeStrips = new Map<string, HTMLElement>();
  private hoveredBadge?: HTMLElement;

  private onBadgeHover = (event: MouseEvent): void => {
    const target = event.target as Element | null;
    const badge = target?.closest<HTMLElement>(".o3-node-badge");
    if (!badge || badge.contains(event.relatedTarget as Node | null)) return;
    const live = this.retainedBadges.get(badge.dataset.o3ExpansionKey ?? "");
    if (live?.badgeEl !== badge) return;
    if (event.type === "mouseover") {
      this.hoveredBadge = badge;
      badge.classList.add("o3-node-badge--hover");
      this.updateCollapsePreviewForBadge(live.node.id, live.property);
    } else if (this.hoveredBadge === badge) {
      badge.classList.remove("o3-node-badge--hover");
      this.hoveredBadge = undefined;
      this.clearCollapsePreview();
    }
  };

  private orderBadgeElements(parent: HTMLElement, elements: HTMLElement[]): void {
    // Leave unrelated overlay controls alone. Only move out-of-order survivors.
    let previous: HTMLElement | undefined;
    for (const element of elements) {
      if (element.parentElement && element.parentElement !== parent) parent.appendChild(element);
      if (previous && element.previousElementSibling !== previous && element.parentElement === parent) {
        parent.insertBefore(element, previous.nextSibling);
      }
      previous = element;
    }
  }

  private moveBadge(anchor: HTMLElement, x: number, y: number): void {
    if (anchor.style.left !== x + "px") setStyle(anchor, "left", x + "px");
    if (anchor.style.top !== y + "px") setStyle(anchor, "top", y + "px");
  }

  private cancelBadgeGesture?: () => void;

  private badgeNodeGeometry(node: GraphNode) {
    const center = this.getRenderedNodeCenter(node);
    const { x, y, zoom } = this.camera;
    return {
      sx: (center.x + x) * zoom,
      sy: (center.y + y) * zoom,
      radius: this.getRenderedNodeRadius(node) * zoom
    };
  }

  private renderBadges(): void {
    if (!this.badgeOverlay) return;
    if (this.cancelBadgeGesture && !this.badgesDirty
      && !Array.from(this.retainedBadges.values()).some(({ node }) => !this.shouldShowNodeBadges(node))) return;
    const previous = this.retainedBadges ??= new Map();
    const next: typeof previous = new Map();
    const icons = new Map<O3LinkType, HTMLElement>();
    const strips = this.badgeStrips ??= new Map();
    const usedStrips = new Set<string>();
    const ordered: HTMLElement[] = [];
    const focused = previous.size ? this.badgeOverlay.ownerDocument?.activeElement : null;

    type PendingBadge = {
      anchor: HTMLElement; badgeEl: HTMLElement; side?: string;
      desiredX: number; desiredY: number; width: number; height: number;
    };
    const layouts: Array<{
      node: GraphNode;
      sx: number; sy: number; radius: number; bounds: ReturnType<GraphEngine["badgeGroupBounds"]>; badges: PendingBadge[];
    }> = [];
    for (const node of this.nodes) {
      // The embedded timeline supplies its own rail for these same members.
      if (node.embeddedInstanceId && node.embeddedOrigin?.kind !== "expansion" && this.menuOptions?.lensSettings
        && this.embeddedGraphContainers.get(node.embeddedInstanceId)?.lensView === "gantt") continue;
      if (!this.shouldShowNodeBadges(node)) continue;
      const file = this.app.vault.getAbstractFileByPath(node.sourcePath);
      if (!(file instanceof TFile)) continue;

      const matchingLinkTypes = this.getBadgeLinkTypesForNode(node).filter((linkType) =>
        this.shouldRenderLinkTypeBadge(node, linkType)
      );

      if (matchingLinkTypes.length === 0) continue;

      const { sx, sy, radius } = this.badgeNodeGeometry(node);
      const configured = matchingLinkTypes.some(type => type.badgePosition);
      const bounds = configured ? this.badgeGroupBounds(node, sx, sy, radius) : null;
      if (configured && !bounds) continue;
      const badges: PendingBadge[] = [];
      for (let i = 0; i < matchingLinkTypes.length; i++) {
        const linkType = matchingLinkTypes[i];
        const normalizedProperty = this.linkTypeLegacyId(linkType);
        const badgeIdentity = this.linkTypeBadgeId(linkType);
        if (!normalizedProperty || !badgeIdentity) continue;
        const hasYamlLinks = this.hasBadgeYamlLinksForLinkType(node.sourcePath, linkType);
        const expansionKey = this.badgeKey(node.id, badgeIdentity);
        const badgeLabel = String(linkType.key ?? linkType.property ?? "").trim() || normalizedProperty;
        const desiredX = sx + radius + 4;
        const desiredY = sy - radius - 4 - (i * 14);
        if (next.has(expansionKey)) continue;
        let entry = previous.get(expansionKey);
        if (!entry) {
          const anchor = this.createElement("div");
          anchor.className = "o3-node-badge-anchor";
          anchor.dataset.o3ExpansionKey = expansionKey;
          setStyle(anchor, "position", "absolute");
          setStyle(anchor, "left", desiredX + "px");
          setStyle(anchor, "top", desiredY + "px");
          setStyle(anchor, "pointerEvents", "auto");
          this.badgeOverlay.appendChild(anchor);

          // Resolve through the current map so detached controls cannot dispatch.
          const current = () => {
            const live = this.retainedBadges.get(expansionKey);
            return live?.anchor === anchor ? live : undefined;
          };
          const badge = new O3NodeBadge(anchor, linkType, type => {
            const live = current();
            if (!live) return;
            const owner = this.getEmbeddedClipContainerForNode(live.node);
            if (owner) this.focusGraphLens(owner);
            void this.graphController.executeBadge({ type, badgeId: expansionKey });
          }, getIcon, (event, el, click) => {
            const live = current();
            return !!live && this.startBadgeGesture(live.node, live.definition, event, el, click);
          });
          // The visual pass supplies the expanded or compact label before measurement.
          const badgeEl = badge.render("", icons);
          badgeEl.dataset.o3ExpansionKey = expansionKey;
          badgeEl.dataset.o3BadgeDefinitionId = badgeIdentity;
          entry = { node, definition: linkType, anchor, badgeEl, icon: linkType.linkTypeIcon, property: normalizedProperty };
        } else {
          const el = entry.badgeEl;
          const kind = getLinkTypeBadgeIconKind(linkType);
          const old = el.dataset.o3BadgeIcon;
          if (old !== kind || entry.icon !== linkType.linkTypeIcon) {
            const icon = el.querySelector<HTMLElement>(".o3-node-badge-icon")!;
            el.classList.remove("o3-node-badge--" + old);
            el.classList.add("o3-node-badge--" + kind);
            icon.classList.remove("o3-node-badge-icon--" + old);
            icon.classList.add("o3-node-badge-icon--" + kind);
            el.dataset.o3BadgeIcon = kind;
            renderLinkTypeBadgeIcon(icon, kind, linkType.linkTypeIcon, getIcon);
            entry.icon = linkType.linkTypeIcon;
          }
          if (el.dataset.o3BadgeSemantic !== linkType.semantic) el.dataset.o3BadgeSemantic = linkType.semantic;
          if (this.hoveredBadge === el && (entry.node !== node || entry.property !== normalizedProperty)) {
            this.updateCollapsePreviewForBadge(node.id, normalizedProperty);
          }
          entry.node = node;
          entry.definition = linkType;
          entry.property = normalizedProperty;
        }
        next.set(expansionKey, entry);
        const { anchor, badgeEl } = entry;
        const compact = String(this.camera.zoom < this.badgeFarViewThreshold);
        if (!previous.size || badgeEl.dataset.o3BadgeCompact !== compact) badgeEl.dataset.o3BadgeCompact = compact;
        this.setNodeBadgeVisualState(badgeEl, node.id, normalizedProperty, badgeLabel, {
          hasYamlLinks, color: linkType.color, definition: linkType
        });
        badges.push({ anchor, badgeEl, side: linkType.badgePosition, desiredX, desiredY, width: 0, height: 0 });
      }
      if (badges.length) layouts.push({ node, sx, sy, radius, bounds, badges });
    }

    for (const [key, entry] of previous) {
      if (!next.has(key)) entry.anchor.remove();
    }
    this.retainedBadges = next;

    // Keep all layout reads together, including across different node occurrences.
    for (const { badges } of layouts) {
      for (const badge of badges) {
        badge.width = Math.max(1, badge.badgeEl.offsetWidth);
        badge.height = Math.max(1, badge.badgeEl.offsetHeight);
      }
    }

    for (const { node, sx, sy, radius, bounds, badges } of layouts) {
      if (bounds) {
        const strip = this.placeBadgeGroups(node, bounds, sx, sy, radius, badges);
        if (strip) {
          ordered.push(strip);
          usedStrips.add(node.id);
        } else {
          for (const item of badges) ordered.push(item.anchor);
        }
        continue;
      }
      const occupiedRects: Array<{ left: number; top: number; right: number; bottom: number }> = [];
      for (const { anchor, width, height, desiredX, desiredY } of badges) {
        ordered.push(anchor);
        this.positionNodeBadgeAnchor(anchor, width, height, desiredX, desiredY, occupiedRects);
      }
    }
    // A fresh overlay was appended in display order unless a strip regrouped it.
    if (previous.size || usedStrips.size) this.orderBadgeElements(this.badgeOverlay, ordered);
    for (const [id, strip] of strips) {
      if (usedStrips.has(id)) continue;
      strip.remove();
      strips.delete(id);
    }
    if (this.hoveredBadge && !next.has(this.hoveredBadge.dataset.o3ExpansionKey!)) {
      this.hoveredBadge = undefined;
      this.clearCollapsePreview();
    }
    if (focused && focused !== focused.ownerDocument.activeElement && this.badgeOverlay.contains(focused)) {
      (focused as HTMLElement).focus({ preventScroll: true });
    }
  }

  private badgeGroupBounds(node: GraphNode,
    sx: number, sy: number, radius: number) {
    const { x, y, zoom } = this.camera;
    const screen = (container: EmbeddedGraphContainerState) => {
      const bounds = this.getGraphLensBounds(container);
      return { left: (bounds.left + x) * zoom, right: (bounds.right + x) * zoom,
        top: (bounds.top + y) * zoom, bottom: (bounds.bottom + y) * zoom };
    };
    const box = { left: sx - radius, right: sx + radius, top: sy - radius, bottom: sy + radius };
    const owner = this.getEmbeddedClipContainerForNode(node);
    const clip = owner ? screen(owner) : { left: 0, top: 0, right: this.canvas.width, bottom: this.canvas.height };
    if (box.right < clip.left || box.left > clip.right || box.bottom < clip.top || box.top > clip.bottom) {
      return null;
    }
    return { box, clip };
  }

  private placeBadgeGroups(node: GraphNode,
    bounds: NonNullable<ReturnType<GraphEngine["badgeGroupBounds"]>>, sx: number, sy: number,
    radius: number, badges: Array<{ anchor: HTMLElement; side?: string; width: number; height: number }>): HTMLElement | undefined {
    const { box, clip } = bounds;
    const occupied = [box];
    let below = box.bottom;
    if (node.label && (this.shouldDrawNodeLabels() || this.graphStore.isNodeSelected(node.id))) {
      const size = this.getEmbeddedLabelFontSize(node);
      this.ctx.save();
      this.ctx.font = `${size}px sans-serif`;
      const half = this.ctx.measureText(node.label).width / 2;
      this.ctx.restore();
      const top = sy + Math.max(radius + 4, 8);
      below = top + size + 2;
      occupied.push({ left: sx - half, right: sx + half, top, bottom: below });
    }
    const sides = ["right", "left", "over", "under"];
    const groups = sides.map(side => badges.filter(b => b.side === side)).filter(group => group.length);
    groups.push(...badges.filter(b => !b.side).map(b => [b]));
    const placements: Array<{ anchor: HTMLElement; left: number; top: number }> = [];
    for (const group of groups) {
      const width = group.reduce((sum, item) => sum + item.width + 4, -4);
      const height = Math.max(...group.map(item => item.height));
      const preferred = group[0].side;
      const order = preferred ? [preferred, ...sides.filter(side => side !== preferred)] : sides;
      let found = false;
      for (let layer = 0; layer <= groups.length && !found; layer++) {
        for (const side of order) {
          const vertical = side === "over" || side === "under";
          const dx = 4 + layer * (width + 4);
          const dy = 4 + layer * (height + 4);
          const px = vertical ? (box.left + box.right - width) / 2 : side === "left" ? box.left - dx - width : box.right + dx;
          const py = !vertical ? (box.top + box.bottom - height) / 2 : side === "over" ? box.top - dy - height : below + dy;
          let left = Math.max(clip.left + 4, Math.min(px, clip.right - width - 4));
          const top = Math.max(clip.top + 4, Math.min(py, clip.bottom - height - 4));
          const rect = { left, top, right: left + width, bottom: top + height };
          if (rect.right > clip.right || rect.bottom > clip.bottom || occupied.some(other => this.doBadgeRectsOverlap(other, rect))) continue;
          occupied.push(rect);
          for (const item of group) {
            placements.push({ anchor: item.anchor, left, top });
            left += item.width + 4;
          }
          found = true;
          break;
        }
      }
      if (!found) {
        // Keep every action reachable even when a group exceeds its enclosing frame.
        let strip = this.badgeStrips.get(node.id);
        if (!strip) {
          strip = this.createElement("div");
          strip.className = "o3-node-badge-anchor";
          this.badgeStrips.set(node.id, strip);
          this.badgeOverlay.appendChild(strip);
        }
        const height = Math.max(...badges.map(item => item.height)) + 12;
        const style = {
          position: "absolute", overflow: "auto", pointerEvents: "auto",
          left: clip.left + 4 + "px", width: Math.max(1, clip.right - clip.left - 8) + "px",
          top: (below + height + 4 <= clip.bottom ? below + 4 : Math.max(clip.top, box.top - height - 4)) + "px",
          height: Math.min(height, clip.bottom - clip.top) + "px"
        };
        for (const key of Object.keys(style) as Array<keyof typeof style>) {
          if (strip.style[key] !== style[key]) setStyle(strip, key, style[key]);
        }
        const items = groups.flat();
        this.orderBadgeElements(strip, items.map(item => item.anchor));
        let offset = 0;
        for (const item of items) {
          this.moveBadge(item.anchor, offset, 0);
          offset += item.width + 4;
        }
        return strip;
      }
    }
    for (const item of placements) this.moveBadge(item.anchor, item.left, item.top);
    return undefined;
  }

  private shouldRenderLinkTypeBadge(node: GraphNode, linkType: O3LinkType): boolean {
    const property = this.normalizeLinkType(String(linkType.property ?? "").trim().toLowerCase());
    if (!property) return false;
    return this.shouldShowNodeBadges(node);
  }

  private normalizeBadgeLinkTypeDefinitions(linkTypes: O3LinkType[]): O3LinkType[] {
    const out: O3LinkType[] = [];
    const seen = new Set<string>();
    for (const linkType of linkTypes ?? []) {
      if (!linkType) continue;
      const property = this.normalizeLinkType(String(linkType.property ?? ""));
      const definitionId = String(linkType.definitionId ?? "").trim();
      const identity = definitionId || property;
      if (!property || !identity || seen.has(identity)) continue;
      seen.add(identity);
      out.push(linkType);
    }
    return out;
  }

  private mergeBadgeLinkTypeDefinitions(...groups: O3LinkType[][]): O3LinkType[] {
    return this.normalizeBadgeLinkTypeDefinitions(groups.flat());
  }

  private reapplyExpandedParentRequests(): void {
    if (this.expandedParentRequests.size === 0) return;
    for (const { origin, linkType } of this.expandedParentRequests.values()) {
      this.expandParentLinks(origin, linkType);
    }
  }

  isEmbeddedGraphExpanded(originNodeId: string, graphPath: string): boolean {
    return this.embeddedGraphContainers.has(this.embeddedGraphKey(originNodeId, graphPath));
  }

  private getExpandedEmbeddedContainerForOrigin(
    originNodeIdRaw: string
  ): EmbeddedGraphContainerState | null {
    const originNodeId = String(originNodeIdRaw ?? "").trim();
    if (!originNodeId) return null;
    return Array.from(this.embeddedGraphContainers.values())
      .find((container) => container.origin === originNodeId) ?? null;
  }

  private embeddedGraphContainersHasOrigin(originNodeIdRaw: string): boolean {
    return this.getExpandedEmbeddedContainerForOrigin(originNodeIdRaw) !== null;
  }

  private getEmbeddedContainerRawBounds(container: EmbeddedGraphContainerState): {
    centerX: number;
    centerY: number;
    width: number;
    height: number;
  } {
    const members = Array.from(container.memberIds)
      .map((id) => this.nodeMap.get(id))
      .filter((node): node is GraphNode => Boolean(node));
    if (members.length === 0) {
      return {
        centerX: (container.left + container.right) / 2,
        centerY: (container.top + container.bottom) / 2,
        width: Math.max(1, container.right - container.left),
        height: Math.max(1, container.bottom - container.top)
      };
    }
    const anchorX = Number.isFinite(container.sourceCenterX)
      ? container.sourceCenterX
      : (container.left + container.right) / 2;
    const anchorY = Number.isFinite(container.sourceCenterY)
      ? container.sourceCenterY
      : (container.top + container.bottom) / 2;
    const padding = Math.max(this.nodeRadius * 1.8, 28);
    const objectBounds: Array<{ left: number; top: number; right: number; bottom: number }> = members.map((member) => ({
      left: member.x - this.getEffectiveNodeRadius(member),
      top: member.y - this.getEffectiveNodeRadius(member),
      right: member.x + this.getEffectiveNodeRadius(member),
      bottom: member.y + this.getEffectiveNodeRadius(member)
    }));
    for (const nested of this.parentContainers.values()) {
      if (nested.key === container.key) continue;
      const origin = this.nodeMap.get(nested.origin);
      if (!origin || origin.embeddedInstanceId !== container.key) continue;
      objectBounds.push({
        left: nested.left,
        top: nested.top,
        right: nested.right,
        bottom: nested.bottom
      });
    }
    const left = Math.min(...objectBounds.map((bounds) => bounds.left)) - padding;
    const top = Math.min(...objectBounds.map((bounds) => bounds.top)) - padding;
    const right = Math.max(...objectBounds.map((bounds) => bounds.right)) + padding;
    const bottom = Math.max(...objectBounds.map((bounds) => bounds.bottom)) + padding;
    const radiusX = Math.max(anchorX - left, right - anchorX, this.nodeRadius * 2);
    const radiusY = Math.max(anchorY - top, bottom - anchorY, this.nodeRadius * 2);
    return {
      centerX: anchorX,
      centerY: anchorY,
      width: Math.max(1, radiusX * 2),
      height: Math.max(1, radiusY * 2)
    };
  }

  private getEmbeddedContainerContentBounds(container: EmbeddedGraphContainerState): {
    centerX: number;
    centerY: number;
    width: number;
    height: number;
  } | null {
    const members = Array.from(container.memberIds)
      .map((id) => this.nodeMap.get(id))
      .filter((node): node is GraphNode => Boolean(node));
    if (members.length === 0) return null;
    const padding = Math.max(this.nodeRadius * 1.8, 28);
    const objectBounds: Array<{ left: number; top: number; right: number; bottom: number }> = members.map((member) => ({
      left: member.x - this.getEffectiveNodeRadius(member),
      top: member.y - this.getEffectiveNodeRadius(member),
      right: member.x + this.getEffectiveNodeRadius(member),
      bottom: member.y + this.getEffectiveNodeRadius(member)
    }));
    for (const nested of this.parentContainers.values()) {
      if (nested.key === container.key) continue;
      const origin = this.nodeMap.get(nested.origin);
      if (!origin || origin.embeddedInstanceId !== container.key) continue;
      objectBounds.push({
        left: nested.left,
        top: nested.top,
        right: nested.right,
        bottom: nested.bottom
      });
    }
    const left = Math.min(...objectBounds.map((bounds) => bounds.left)) - padding;
    const top = Math.min(...objectBounds.map((bounds) => bounds.top)) - padding;
    const right = Math.max(...objectBounds.map((bounds) => bounds.right)) + padding;
    const bottom = Math.max(...objectBounds.map((bounds) => bounds.bottom)) + padding;
    return {
      centerX: (left + right) / 2,
      centerY: (top + bottom) / 2,
      width: Math.max(1, right - left),
      height: Math.max(1, bottom - top)
    };
  }

  private getEmbeddedContainerGravityCenter(container: EmbeddedGraphContainerState): { x: number; y: number } {
    return {
      x: (container.left + container.right) / 2,
      y: (container.top + container.bottom) / 2
    };
  }

  private getEmbeddedContainerRenderTransform(container: EmbeddedGraphContainerState): {
    sourceCenterX: number;
    sourceCenterY: number;
    targetCenterX: number;
    targetCenterY: number;
    scale: number;
  } {
    const bounds = this.getEmbeddedContainerRawBounds(container);
    const gravityCenter = this.getEmbeddedContainerGravityCenter(container);
    const lensBounds = this.getGraphLensBounds(container);
    const targetCenterX = (lensBounds.left + lensBounds.right) / 2;
    const targetCenterY = (lensBounds.top + lensBounds.bottom) / 2;
    const viewportWidth = Math.max(1, lensBounds.right - lensBounds.left);
    const viewportHeight = Math.max(1, lensBounds.bottom - lensBounds.top);
    const fitScale = Math.min(viewportWidth / bounds.width, viewportHeight / bounds.height);
    const baseMaxScale = this.getEmbeddedContainerMaxRenderScale(container);
    const maxScale = container.lensMaximized
      ? Math.max(baseMaxScale, Math.min(fitScale, 3.5))
      : baseMaxScale;
    const userZoom = Number.isFinite(container.viewZoom) ? this.clamp(Number(container.viewZoom), 0.1, 80) : 1;
    const scale = this.clamp(fitScale * userZoom, 0.04, maxScale * userZoom);
    if (
      !Number.isFinite(bounds.centerX)
      || !Number.isFinite(bounds.centerY)
      || !Number.isFinite(targetCenterX)
      || !Number.isFinite(targetCenterY)
      || !Number.isFinite(scale)
    ) {
      const fallbackCenterX = (container.left + container.right) / 2;
      const fallbackCenterY = (container.top + container.bottom) / 2;
      return {
        sourceCenterX: fallbackCenterX,
        sourceCenterY: fallbackCenterY,
        targetCenterX: fallbackCenterX,
        targetCenterY: fallbackCenterY,
        scale: 0.2
      };
    }
    return {
      sourceCenterX: gravityCenter.x,
      sourceCenterY: gravityCenter.y,
      targetCenterX: targetCenterX + (Number.isFinite(container.viewPanX) ? Number(container.viewPanX) : 0),
      targetCenterY: targetCenterY + (Number.isFinite(container.viewPanY) ? Number(container.viewPanY) : 0),
      scale
    };
  }

  private getEmbeddedContainerMaxRenderScale(container: EmbeddedGraphContainerState): number {
    const memberCount = Math.max(1, container.memberIds.size);
    const origin = this.nodeMap.get(container.origin);
    const depthScale = origin ? this.clamp(this.getEmbeddedNodeVisualScale(origin) / 0.38, 0.5, 1.1) : 1;
    const countScale = this.clamp(0.95 / Math.sqrt(memberCount), 0.22, 0.95);
    return this.clamp(countScale * depthScale, 0.18, 0.95);
  }

  private getGraphLensBounds(container: EmbeddedGraphContainerState): {
    left: number;
    top: number;
    right: number;
    bottom: number;
  } {
    const origin = this.nodeMap.get(container.origin);
    const anchor = this.getGraphLensAnchorCenter(container, origin);
    const compactCenterX = anchor.x;
    const compactCenterY = anchor.y;
    const width = Math.max(this.getMinimumContainerViewportSize(), Number(container.lensWidth) || this.getGraphLensWidth(origin));
    const height = Math.max(this.getMinimumContainerViewportSize(), Number(container.lensHeight) || this.getGraphLensHeight(origin));
    const offsetX = Number.isFinite(container.lensOffsetX) ? container.lensOffsetX : Math.max(80, this.nodeRadius * 4);
    const offsetY = Number.isFinite(container.lensOffsetY) ? container.lensOffsetY : -Math.max(18, this.nodeRadius * 0.9);
    const centerX = compactCenterX + offsetX + width / 2;
    const centerY = compactCenterY + offsetY;
    if (
      !Number.isFinite(centerX)
      || !Number.isFinite(centerY)
      || !Number.isFinite(width)
      || !Number.isFinite(height)
    ) {
      const fallbackX = origin?.x ?? 0;
      const fallbackY = origin?.y ?? 0;
      const fallbackWidth = this.getGraphLensWidth(origin);
      const fallbackHeight = this.getGraphLensHeight(origin);
      return {
        left: fallbackX,
        top: fallbackY - fallbackHeight / 2,
        right: fallbackX + fallbackWidth,
        bottom: fallbackY + fallbackHeight / 2
      };
    }
    return {
      left: centerX - width / 2,
      top: centerY - height / 2,
      right: centerX + width / 2,
      bottom: centerY + height / 2
    };
  }

  private getGraphLensAnchorCenter(
    container: EmbeddedGraphContainerState,
    origin = this.nodeMap.get(container.origin)
  ): { x: number; y: number } {
    if (origin) return this.getRenderedNodeCenter(origin);
    return {
      x: (container.left + container.right) / 2,
      y: (container.top + container.bottom) / 2
    };
  }

  private layoutGraphLenses(): void {
    const placed: Array<{ left: number; top: number; right: number; bottom: number }> = [];
    const containers = Array.from(this.embeddedGraphContainers.values())
      .sort((a, b) => {
        const ancestryDelta = a.ancestry.length - b.ancestry.length;
        return ancestryDelta !== 0 ? ancestryDelta : a.key.localeCompare(b.key);
      });
    for (const container of containers) {
      if (!container.lensUserPositioned) {
        const origin = this.nodeMap.get(container.origin);
        const radius = origin ? this.getEffectiveNodeRadius(origin) : this.nodeRadius;
        const baseDistance = Math.max(80, radius * 4);
        const verticalStep = Math.max(34, radius * 1.8);
        const candidates = [
          { x: baseDistance, y: -verticalStep * 0.5 },
          { x: baseDistance, y: verticalStep * 2.5 },
          { x: -baseDistance - (Number(container.lensWidth) || this.getGraphLensWidth(origin)), y: -verticalStep * 0.5 },
          { x: baseDistance, y: -verticalStep * 4 },
          { x: -baseDistance - (Number(container.lensWidth) || this.getGraphLensWidth(origin)), y: verticalStep * 2.5 },
          { x: baseDistance, y: verticalStep * 6 },
          { x: -baseDistance - (Number(container.lensWidth) || this.getGraphLensWidth(origin)), y: -verticalStep * 4 }
        ];
        for (const candidate of candidates) {
          container.lensOffsetX = candidate.x;
          container.lensOffsetY = candidate.y;
          const bounds = this.getGraphLensBounds(container);
          if (!placed.some((existing) => this.doBadgeRectsOverlap(existing, bounds, Math.max(8, this.nodeRadius * 0.4)))) {
            break;
          }
        }
      }
      placed.push(this.getGraphLensBounds(container));
    }
  }

  private getRenderedNodeCenter(node: GraphNode): { x: number; y: number } {
    if (node.embeddedInstanceId) {
      const container = this.embeddedGraphContainers.get(node.embeddedInstanceId);
      if (container) {
        const transform = this.getEmbeddedContainerRenderTransform(container);
        return {
          x: transform.targetCenterX + ((node.x - transform.sourceCenterX) * transform.scale),
          y: transform.targetCenterY + ((node.y - transform.sourceCenterY) * transform.scale)
        };
      }
    }
    return { x: node.x, y: node.y };
  }

  private getNodeWorldPointFromRenderedPoint(
    node: GraphNode,
    renderedX: number,
    renderedY: number
  ): { x: number; y: number } {
    if (node.embeddedInstanceId) {
      const container = this.embeddedGraphContainers.get(node.embeddedInstanceId);
      if (container) {
        const transform = this.getEmbeddedContainerRenderTransform(container);
        if (transform.scale > 0.001) {
          return {
            x: transform.sourceCenterX + ((renderedX - transform.targetCenterX) / transform.scale),
            y: transform.sourceCenterY + ((renderedY - transform.targetCenterY) / transform.scale)
          };
        }
      }
    }
    return { x: renderedX, y: renderedY };
  }


  private getRenderedEdgeEndpoint(
    node: GraphNode,
    towardX: number,
    towardY: number
  ): { x: number; y: number } {
    const center = this.getRenderedNodeCenter(node);
    const centerX = center.x;
    const centerY = center.y;
    const dx = towardX - centerX;
    const dy = towardY - centerY;
    const length = Math.hypot(dx, dy);
    if (length < 0.001) return { x: centerX, y: centerY };
    const radius = this.getRenderedNodeRadius(node);
    return {
      x: centerX + (dx / length) * radius,
      y: centerY + (dy / length) * radius
    };
  }

  private getEdgeBoundaryGeometry(
    first: GraphNode,
    second: GraphNode
  ): {
    firstPoint: { x: number; y: number };
    secondPoint: { x: number; y: number };
    directionX: number;
    directionY: number;
    gap: number;
  } {
    const firstCenter = this.getRenderedNodeCenter(first);
    const secondCenter = this.getRenderedNodeCenter(second);
    let centerDx = secondCenter.x - firstCenter.x;
    let centerDy = secondCenter.y - firstCenter.y;
    let centerDistance = Math.hypot(centerDx, centerDy);
    if (centerDistance < 0.001) {
      const angle = this.deterministicAngle(`${first.id}::${second.id}`);
      centerDx = Math.cos(angle);
      centerDy = Math.sin(angle);
      centerDistance = 1;
    }
    const directionX = centerDx / centerDistance;
    const directionY = centerDy / centerDistance;
    const firstPoint = this.getRenderedEdgeEndpoint(first, secondCenter.x, secondCenter.y);
    const secondPoint = this.getRenderedEdgeEndpoint(second, firstCenter.x, firstCenter.y);
    const boundaryDx = secondPoint.x - firstPoint.x;
    const boundaryDy = secondPoint.y - firstPoint.y;
    const boundaryDistance = Math.hypot(boundaryDx, boundaryDy);
    const followsCenterDirection = (boundaryDx * directionX) + (boundaryDy * directionY);
    return {
      firstPoint,
      secondPoint,
      directionX,
      directionY,
      gap: followsCenterDirection >= 0 ? boundaryDistance : -boundaryDistance
    };
  }

  private getPhysicsEdgeBoundaryGeometry(
    first: GraphNode,
    second: GraphNode
  ): {
    directionX: number;
    directionY: number;
    gap: number;
  } {
    let centerDx = second.x - first.x;
    let centerDy = second.y - first.y;
    let centerDistance = Math.hypot(centerDx, centerDy);
    if (centerDistance < 0.001) {
      const angle = this.deterministicAngle(`${first.id}::${second.id}`);
      centerDx = Math.cos(angle);
      centerDy = Math.sin(angle);
      centerDistance = 1;
    }
    const directionX = centerDx / centerDistance;
    const directionY = centerDy / centerDistance;
    const gap = Math.max(
      0,
      centerDistance - this.getEffectiveNodeRadius(first) - this.getEffectiveNodeRadius(second)
    );
    return { directionX, directionY, gap };
  }

  getEmbeddedGraphInstances(graphPathRaw: string): Array<{
    originNodeId: string;
    ancestry: string[];
    persistenceOwnerPath: string;
    instanceId: string;
  }> {
    const graphPath = String(graphPathRaw ?? "").trim();
    if (!graphPath) return [];
    return Array.from(this.embeddedGraphContainers.values())
      .filter((container) => container.graphPath === graphPath)
      .map((container) => ({
        originNodeId: container.origin,
        ancestry: [...container.ancestry],
        persistenceOwnerPath: container.persistenceOwnerPath,
        instanceId: container.key
      }));
  }

  getEmbeddedGraphLensState(originNodeIdRaw: string, graphPathRaw: string): O3GraphEmbeddedLensState | undefined {
    const container = this.embeddedGraphContainers.get(this.embeddedGraphKey(originNodeIdRaw, graphPathRaw));
    return container ? this.getEmbeddedGraphLensStateForContainer(container) : undefined;
  }

  private getEmbeddedGraphLensStateForContainer(container: EmbeddedGraphContainerState): O3GraphEmbeddedLensState {
    return {
      lensWidth: container.lensWidth,
      lensHeight: container.lensHeight,
      lensOffsetX: container.lensOffsetX,
      lensOffsetY: container.lensOffsetY,
      ...(container.lensUserPositioned ? { lensUserPositioned: true } : {}),
      ...(container.lensMaximized ? { lensMaximized: true } : {}),
      ...(Number.isFinite(container.lensRestoreWidth) ? { lensRestoreWidth: container.lensRestoreWidth } : {}),
      ...(Number.isFinite(container.lensRestoreHeight) ? { lensRestoreHeight: container.lensRestoreHeight } : {}),
      ...(Number.isFinite(container.lensRestoreOffsetX) ? { lensRestoreOffsetX: container.lensRestoreOffsetX } : {}),
      ...(Number.isFinite(container.lensRestoreOffsetY) ? { lensRestoreOffsetY: container.lensRestoreOffsetY } : {}),
      ...(container.lensRestoreUserPositioned ? { lensRestoreUserPositioned: true } : {}),
      ...(Number.isFinite(container.viewZoom) ? { viewZoom: Number(container.viewZoom) } : {}),
      ...(Number.isFinite(container.viewPanX) ? { viewPanX: Number(container.viewPanX) } : {}),
      ...(Number.isFinite(container.viewPanY) ? { viewPanY: Number(container.viewPanY) } : {})
    };
  }

  private getEmbeddedGraphPersistenceContext(container: EmbeddedGraphContainerState): {
    originNodeId: string;
    ownerGraphPath?: string;
    parentChain: O3GraphEmbeddedGraphState[];
  } {
    const persistedOriginId = (candidate: EmbeddedGraphContainerState): string => {
      const origin = this.nodeMap.get(candidate.origin);
      return String(origin?.embeddedSourceNodeId ?? candidate.origin ?? "").trim();
    };
    const parentChain: O3GraphEmbeddedGraphState[] = [];
    let cursor: EmbeddedGraphContainerState | undefined = container;
    let rootOrigin = this.nodeMap.get(container.origin);
    while (cursor) {
      const origin = this.nodeMap.get(cursor.origin);
      rootOrigin = origin ?? rootOrigin;
      const parent = origin?.embeddedInstanceId
        ? this.embeddedGraphContainers.get(origin.embeddedInstanceId)
        : undefined;
      if (!parent) break;
      parentChain.unshift({
        originNodeId: persistedOriginId(parent),
        graphPath: parent.graphPath,
        expanded: true,
        ...(parent.linkTypeId ? { linkTypeId: parent.linkTypeId } : {})
      });
      cursor = parent;
    }
    return {
      originNodeId: persistedOriginId(container),
      ownerGraphPath: rootOrigin?.stateOwnerPath,
      parentChain
    };
  }

  applyEmbeddedGraphLensState(
    originNodeIdRaw: string,
    graphPathRaw: string,
    lens?: O3GraphEmbeddedLensState
  ): boolean {
    const container = this.embeddedGraphContainers.get(this.embeddedGraphKey(originNodeIdRaw, graphPathRaw));
    if (!container || !lens) return false;
    this.applyLensStateToContainer(container, lens);
    this.notifyEmbeddedGraphLensChanged(container);
    this.requestRender();
    return true;
  }

  private applyLensStateToContainer(
    container: EmbeddedGraphContainerState,
    lens: O3GraphEmbeddedLensState
  ): void {
    const applyNumber = (key: keyof O3GraphEmbeddedLensState, assign: (value: number) => void) => {
      const value = Number(lens[key]);
      if (Number.isFinite(value)) assign(value);
    };
    applyNumber("lensWidth", (value) => { container.lensWidth = Math.max(this.getMinimumContainerViewportSize(), value); });
    applyNumber("lensHeight", (value) => { container.lensHeight = Math.max(this.getMinimumContainerViewportSize(), value); });
    applyNumber("lensOffsetX", (value) => { container.lensOffsetX = value; });
    applyNumber("lensOffsetY", (value) => { container.lensOffsetY = value; });
    applyNumber("lensRestoreWidth", (value) => { container.lensRestoreWidth = Math.max(this.getMinimumContainerViewportSize(), value); });
    applyNumber("lensRestoreHeight", (value) => { container.lensRestoreHeight = Math.max(this.getMinimumContainerViewportSize(), value); });
    applyNumber("lensRestoreOffsetX", (value) => { container.lensRestoreOffsetX = value; });
    applyNumber("lensRestoreOffsetY", (value) => { container.lensRestoreOffsetY = value; });
    applyNumber("viewZoom", (value) => { container.viewZoom = this.clamp(value, 0.1, 80); });
    applyNumber("viewPanX", (value) => { container.viewPanX = value; });
    applyNumber("viewPanY", (value) => { container.viewPanY = value; });
    container.lensUserPositioned = lens.lensUserPositioned === true;
    container.lensMaximized = lens.lensMaximized === true;
    container.lensRestoreUserPositioned = lens.lensRestoreUserPositioned === true;
  }

  replaceEmbeddedGraphInstance(
    originNodeId: string,
    definition: EmbeddedGraphDefinition,
    preserveLiveLayout = false,
    reconcileCutMembership = false
  ): boolean {
    const graphPath = String(definition.graphPath ?? "").trim();
    if (!graphPath || !this.nodeMap.has(originNodeId)) return false;
    const key = this.embeddedGraphKey(originNodeId, graphPath);
    const previousContainer = this.embeddedGraphContainers.get(key);
    const previousDefinition = previousContainer
      ? this.getEmbeddedGraphDefinitionForContainer(previousContainer)
      : null;
    const isLens = definition.runtimeOnly && definition.linkTypeId;
    if (reconcileCutMembership && previousDefinition && previousContainer) {
      previousDefinition.snapshots = this.preserveCutExpansionMemberships(previousContainer, previousDefinition.snapshots, definition.snapshots);
      if (!isLens) definition = { ...definition, snapshots: reconcileRootSnapshots(previousDefinition.snapshots, definition.snapshots) };
    }
    const previousLens = previousDefinition?.lens ?? this.getEmbeddedGraphLensState(originNodeId, graphPath);
    const replacement = isLens && previousDefinition
      ? restoreEmbeddedGraphDefinition(definition, previousDefinition)
      : {
        ...definition,
        lens: preserveLiveLayout ? previousLens ?? definition.lens : definition.lens ?? previousLens,
        ...(preserveLiveLayout && previousDefinition ? {
          embeddedGraphs: previousDefinition.embeddedGraphs, sourceCenter: previousDefinition.sourceCenter
        } : {})
      };
    this.collapseEmbeddedGraph(originNodeId, graphPath, { preserveFocus: true });
    const replaced = this.expandEmbeddedGraph(originNodeId, replacement);
    if (replaced) {
      this.rebindEmbeddedGestureContainers();
      return true;
    }
    if (previousDefinition) {
      const rollback = isLens
        ? restoreEmbeddedGraphDefinition({ ...previousDefinition, snapshots: definition.snapshots }, previousDefinition)
        : previousDefinition;
      this.expandEmbeddedGraph(originNodeId, rollback);
    }
    this.rebindEmbeddedGestureContainers();
    return false;
  }

  private rebindEmbeddedGestureContainers(): void {
    const current = (container: EmbeddedGraphContainerState | null): EmbeddedGraphContainerState | null =>
      container ? this.embeddedGraphContainers.get(container.key) ?? null : null;
    if (this.movingGraphLens) this.movingGraphLens = current(this.movingGraphLens);
    if (this.resizingGraphLens) this.resizingGraphLens = current(this.resizingGraphLens);
    if (this.panningEmbeddedContainer) this.panningEmbeddedContainer = current(this.panningEmbeddedContainer);
  }

  private preserveCutExpansionMemberships(
    container: EmbeddedGraphContainerState, previous: O3GraphRuntimeNodeSnapshot[], configured: O3GraphRuntimeNodeSnapshot[]
  ): O3GraphRuntimeNodeSnapshot[] {
    const reachable = new Set(configured.filter(snapshot => snapshot.origin.kind !== "expansion")
      .map(snapshot => this.embeddedRuntimeNodeId(container.key, snapshot.nodeId)));
    const claims = new Map<string, CutExpansionClaim[]>();
    for (const claim of this.collectCutExpansionClaims().values()) {
      if (!container.memberIds.has(claim.sourceNodeId)) continue;
      const list = claims.get(claim.sourceNodeId) ?? [];
      list.push(claim);
      claims.set(claim.sourceNodeId, list);
    }
    const owned = new Map<string, O3GraphNodeOrigin>();
    for (const sourceId of reachable) {
      const source = this.nodeMap.get(sourceId);
      if (!source?.embeddedSourceNodeId) continue;
      for (const claim of claims.get(sourceId) ?? []) {
        for (const childId of claim.children) {
          if (!container.memberIds.has(childId) || reachable.has(childId)) continue;
          reachable.add(childId);
          owned.set(childId, { kind: "expansion", sourceNodeId: source.embeddedSourceNodeId, linkType: claim.selector });
        }
      }
    }
    return previous.map(snapshot => {
      const origin = owned.get(this.embeddedRuntimeNodeId(container.key, snapshot.nodeId));
      if (!origin) return snapshot;
      return { ...snapshot, origin, relationshipProperties: undefined };
    });
  }

  private getEmbeddedGraphDefinitionForContainer(container: EmbeddedGraphContainerState): EmbeddedGraphDefinition {
    return {
      graphPath: container.graphPath,
      persistenceOwnerPath: container.persistenceOwnerPath,
      ...(container.runtimeOnly ? { runtimeOnly: true } : {}),
      ...(container.linkTypeId ? { linkTypeId: container.linkTypeId } : {}),
      color: container.color,
      colorSource: container.colorSource,
      linkForce: container.linkForce,
      snapshots: this.getEmbeddedGraphSnapshotsForContainer(container),
      sourceCenter: { x: container.sourceCenterX, y: container.sourceCenterY },
      ancestry: [...container.ancestry],
      lens: this.getEmbeddedGraphLensStateForContainer(container),
      embeddedGraphs: this.getEmbeddedGraphChildStates(container),
      lensView: container.lensView, scopedLens: container.scopedLens,
      linkTypes: [...container.linkTypes],
      visibleLinkTypes: [...container.visibleLinkTypes],
      visibleLinkTypeDefinitions: [...container.visibleLinkTypeDefinitions]
    };
  }

  private getEmbeddedGraphChildStates(container: EmbeddedGraphContainerState): LiveEmbeddedGraphState[] {
    const children = Array.from(this.embeddedGraphContainers.values())
      .filter((candidate) => container.memberIds.has(candidate.origin));
    const liveChildren = children.map((child) => {
      const origin = this.nodeMap.get(child.origin);
      return {
        graphPath: child.graphPath,
        originNodeId: String(origin?.embeddedSourceNodeId ?? child.origin ?? "").trim(),
        expanded: true,
        ...(child.linkTypeId ? { linkTypeId: child.linkTypeId } : {}),
        lens: this.getEmbeddedGraphLensStateForContainer(child),
        snapshots: this.getEmbeddedGraphSnapshotsForContainer(child),
        sourceCenter: { x: child.sourceCenterX, y: child.sourceCenterY },
        embeddedGraphs: this.getEmbeddedGraphChildStates(child)
      };
    }).filter((entry) => entry.originNodeId.length > 0);
    return [...liveChildren, ...(container.pendingEmbeddedGraphs ?? [])];
  }

  refreshEmbeddedRelationshipsForSourcePath(pathRaw: string, changedProperties: string[] = []): boolean {
    const path = String(pathRaw ?? "").trim();
    if (!path) return false;
    let refreshed = false;
    for (const node of this.nodes.filter((candidate) =>
      candidate.sourcePath === path
      && Boolean(candidate.embeddedInstanceId)
      && Boolean(candidate.stateOwnerPath)
    )) {
      const activeLinkTypes = this.getLinkTypesForNode(node).filter((linkType) => {
        const property = this.normalizeLinkType(String(linkType.property ?? ""));
        return property && this.expandedByBadge.has(this.badgeKey(node.id, property))
          && (!changedProperties.length || linkType.properties.some((key) => changedProperties.includes(key)));
      });
      for (const linkType of activeLinkTypes) {
        this.refreshEmbeddedBadgeExpansionAfterMutation(node, linkType, true);
        refreshed = true;
      }
    }
    if (this.refreshOpenLensDefinitionsForSourcePath(path, changedProperties)) {
      refreshed = true;
    }
    return refreshed;
  }

  private openingLens(container: EmbeddedGraphContainerState) {
    return (this.menuOptions?.projectBadges?.() ?? container.linkTypes)
      .find(d => d.definitionId === container.linkTypeId);
  }

  /**
   * Rebuilds open runtime Lens viewports after their source note changes.
   * Viewport geometry and nested expansions are retained; only the resolved
   * target snapshots are replaced. Missing definitions are closed in memory,
   * while the graph-state entry remains available for a later recovery.
   */
  refreshOpenLensDefinitionsForSourcePath(pathRaw: string, changedProperties: string[] = [], definitionId?: string, reconcileCutMembership = false): boolean {
    const path = String(pathRaw ?? "").trim();
    if (!path) return false;
    let refreshed = false;
    for (const container of Array.from(this.embeddedGraphContainers.values())) {
      if (!container.runtimeOnly || !container.linkTypeId) continue;
      if (definitionId && container.linkTypeId !== definitionId) continue;
      const definition = this.openingLens(container);
      const originChanged = container.originSourcePath === path;
      const incoming = definition?.linkDiscoveryDirection === "incoming"
        || definition?.linkDiscoveryDirection === "both";
      if (!originChanged && !incoming) continue;
      if (changedProperties.length && (!definition || !normalizeLensReadProperties(definition.properties ?? definition.property)
        .some(key => changedProperties.includes(key)))) continue;
      let relevant = originChanged;
      if (!relevant && definition) {
        relevant = Array.from(container.memberIds).some((id) => this.nodeMap.get(id)?.sourcePath === path);
        if (!relevant) {
          const originFile = this.app.vault.getAbstractFileByPath(container.originSourcePath);
          if (originFile instanceof TFile) {
            relevant = resolveLensTargets(this.linkResolver, originFile, definition).some(({ target }) => target.path === path);
          }
        }
      }
      if (!relevant) continue;
      if (this.embeddedGraphContainers.get(container.key) === container
        && this.refreshOpenLensContainer(container, reconcileCutMembership)) refreshed = true;
    }
    return refreshed;
  }

  /** Rebuilds open incoming Lens viewports after a vault rename moved a member path. */
  refreshOpenLensesAfterRename(oldPathRaw: string, newPathRaw: string): boolean {
    const oldPath = String(oldPathRaw ?? "").trim();
    const newPath = String(newPathRaw ?? "").trim();
    if (!oldPath || !newPath || oldPath === newPath) return false;
    this.linkResolver.clearIncomingLinkIndex();
    this.badgeYamlLinkPresenceCache.clear();
    this.parentLinkTypeCache.delete(oldPath);
    this.parentLinkTypeCache.delete(newPath);
    let refreshed = false;
    for (const container of Array.from(this.embeddedGraphContainers.values())) {
      if (!container.runtimeOnly || !container.linkTypeId || container.originSourcePath === oldPath) continue;
      const definition = this.openingLens(container);
      if (!definition || (definition.linkDiscoveryDirection !== "incoming"
        && definition.linkDiscoveryDirection !== "both")) continue;
      if (this.embeddedGraphContainers.get(container.key) === container
        && this.refreshOpenLensContainer(container)) refreshed = true;
    }
    return refreshed;
  }

  /** Reconcile active ownership in place so independent owners and surviving layout stay intact. */
  reconcileAfterPropertyCut(changes: readonly GraphCutChange[]): boolean {
    const byPath = new Map(changes.map(change => [change.file.path, change.properties]));
    const readsChanged = (path: string, properties: readonly string[]) =>
      properties.some(property => byPath.get(path)?.has(this.normalizeLinkType(property)));
    for (const { file } of changes) {
      this.updateLinkDiscoveryIndexForFile(file);
      this.parentLinkTypeCache.delete(file.path);
    }
    const claims = this.collectCutExpansionClaims();
    const lost = new Set<string>();
    let changed = false;
    for (const [id, claim] of claims) {
      const source = this.nodeMap.get(claim.sourceNodeId);
      if (!source) continue;
      const candidate = this.getCutExpansionCandidate(source, claim.selector, id);
      if (!candidate || this.normalizeLinkType(candidate.property) === this.normalizeLinkType(NONE_LINK_TYPE)) continue;
      const direction = candidate.definition?.linkDiscoveryDirection ?? "outgoing";
      const outgoingChanged = direction !== "incoming" && readsChanged(source.sourcePath, candidate.readProperties);
      const relevant = [...claim.children].filter(childId => {
        const child = this.nodeMap.get(childId);
        return child && (outgoingChanged || direction !== "outgoing" && readsChanged(child.sourcePath, candidate.readProperties));
      });
      if (!relevant.length) continue;
      const file = this.app.vault.getAbstractFileByPath(source.sourcePath);
      const paths = new Set(file instanceof TFile ? this.resolveExpansionTargets(file, candidate).map(target => target.path) : []);
      for (const childId of relevant) {
        const child = this.nodeMap.get(childId);
        if (!child || paths.has(child.sourcePath)) continue;
        changed = true;
        lost.add(childId);
        claim.children.delete(childId);
        this.expansionNodes.get(id)?.delete(childId);
        const ownership = this.nodeOwners.get(childId);
        ownership?.delete(id);
        if (!ownership?.size) this.nodeOwners.delete(childId);
        if (child.expandedVia) {
          child.expandedVia = child.expandedVia.filter(ref => this.badgeKey(ref.origin, ref.linkType) !== id);
        }
        this.edges = this.edges.filter(edge => !(edge.from === source.id && edge.to === childId
          && this.normalizeLinkType(edge.linkType ?? edge.type) === this.normalizeLinkType(candidate.property)
          && (!edge.definitionId || !candidate.definition || edge.definitionId === candidate.definition.definitionId)));
      }
      if (this.expandedByBadge.has(id)) {
        this.expandedByBadge.set(id, new Set([...claim.children].flatMap(child => this.nodeMap.get(child)?.sourcePath ?? [])));
      }
    }
    if (changed) {
      const owners = new Map<string, Array<[string, CutExpansionClaim]>>();
      const children = new Map<string, Set<string>>();
      for (const entry of claims) {
        const [, claim] = entry;
        const outgoing = children.get(claim.sourceNodeId) ?? new Set<string>();
        children.set(claim.sourceNodeId, outgoing);
        for (const child of claim.children) {
          outgoing.add(child);
          const active = owners.get(child) ?? [];
          owners.set(child, active);
          active.push(entry);
        }
      }
      const reachable = new Set(this.nodes.filter(node =>
        node.embeddedInstanceId ? node.embeddedRoot || node.embeddedOrigin?.kind === "filter"
          : node.id === node.sourcePath && (this.rootFilePaths.has(node.sourcePath) || this.filterFilePaths.has(node.sourcePath))
      ).map(node => node.id));
      for (const source of reachable) for (const child of children.get(source) ?? []) reachable.add(child);
      for (const source of lost) for (const child of children.get(source) ?? []) lost.add(child);
      for (const childId of lost) {
        const node = this.nodeMap.get(childId);
        if (!node) continue;
        if (reachable.has(childId)) {
          const replacement = owners.get(childId)?.find(([, claim]) => reachable.has(claim.sourceNodeId));
          const source = replacement && this.nodeMap.get(replacement[1].sourceNodeId);
          if (replacement && source && node.embeddedOrigin?.kind === "expansion") {
            node.embeddedOrigin = { ...node.embeddedOrigin, sourceNodeId: source.embeddedSourceNodeId ?? source.sourcePath,
              linkType: replacement[1].selector };
          }
          continue;
        }
        if (node.embeddedInstanceId) this.embeddedGraphContainers.get(node.embeddedInstanceId)?.memberIds.delete(childId);
        this.removeNodeById(childId);
      }
      for (const [id, claim] of claims) {
        if (this.nodeMap.has(claim.sourceNodeId)) continue;
        this.expandedByBadge.delete(id);
        this.expansionNodes.delete(id);
        this.expansionParent.delete(id);
        this.expansionDefinitionIds.delete(id);
        for (const child of claim.children) this.nodeOwners.get(child)?.delete(id);
      }
      this.edges = this.edges.filter(edge => this.nodeMap.has(edge.from) && this.nodeMap.has(edge.to));
      this.reconcileCurrentFilesFromVisibleState();
      this.rebuildEdges();
    }
    for (const { file, properties } of changes) {
      changed = this.refreshOpenLensDefinitionsForSourcePath(file.path, [...properties], undefined, true) || changed;
      this.refreshMetadataRelationshipEdges(file);
    }
    this.removeStaleCutSelection();
    return changed;
  }

  private revalidateEmbeddedCutSnapshots(
    candidates: O3GraphRuntimeNodeSnapshot[], enabledDefinitions: O3LinkType[], replayPaths: Map<string, Set<string>>
  ): O3GraphRuntimeNodeSnapshot[] {
    const valid = candidates.filter(snapshot => snapshot.path && snapshot.nodeId);
    const surviving = new Map(valid.filter(snapshot => snapshot.origin.kind !== "expansion").map(snapshot => [snapshot.nodeId, snapshot]));
    const byParent = new Map<string, O3GraphRuntimeNodeSnapshot[]>();
    for (const snapshot of valid) {
      if (snapshot.origin.kind !== "expansion") continue;
      const children = byParent.get(snapshot.origin.sourceNodeId) ?? [];
      children.push(snapshot);
      byParent.set(snapshot.origin.sourceNodeId, children);
    }
    for (const source of surviving.values()) {
      for (const child of byParent.get(source.nodeId) ?? []) {
        if (child.origin.kind !== "expansion" || surviving.has(child.nodeId)) continue;
        const matches = this.resolveEdgeCandidates([child.origin.linkType], enabledDefinitions);
        // Keep legacy entries whose original definition cannot be identified safely.
        const candidate = matches.length === 1 ? matches[0] : undefined;
        const paths = candidate ? this.getReplayRelationshipPaths(source.path, candidate, replayPaths) : null;
        if (!paths || paths.has(child.path)) surviving.set(child.nodeId, child);
      }
      for (const [selector, status] of Object.entries(source.badges)) {
        if (status !== "expanded") continue;
        const matches = this.resolveEdgeCandidates([selector], enabledDefinitions);
        const candidate = matches.length === 1 ? matches[0] : undefined;
        if (!candidate || candidate.definition?.linkDuplicateNodes) continue;
        const paths = this.getReplayRelationshipPaths(source.path, candidate, replayPaths);
        if (!paths?.size) continue;
        for (const child of valid) {
          if (surviving.has(child.nodeId) || child.origin.kind !== "expansion" || child.nodeId !== child.path || !paths.has(child.path)) continue;
          surviving.set(child.nodeId, { ...child, origin: { kind: "expansion", sourceNodeId: source.nodeId, linkType: candidate.property } });
        }
      }
    }
    return valid.flatMap(snapshot => surviving.get(snapshot.nodeId) ?? []);
  }

  getOpenCutLensSnapshots() {
    return [...this.embeddedGraphContainers.keys()].flatMap(id => this.getEmbeddedGraphPersistenceSnapshot(id) ?? []);
  }

  removeStaleCutSelection(): void {
    this.graphController.replaceSelection(this.graphStore.getSelectedNodeIds().filter(id => this.nodeMap.has(id)));
    this.badgesDirty = true;
    this.requestRender();
  }
  /** Refreshes every open runtime Lens after LinkType registry changes. */
  refreshOpenLensDefinitions(): void {
    for (const container of Array.from(this.embeddedGraphContainers.values())) {
      if (!container.runtimeOnly || !container.linkTypeId) continue;
      if (this.embeddedGraphContainers.get(container.key) !== container) continue;
      this.refreshOpenLensContainer(container);
    }
  }

  private refreshOpenLensContainer(container: EmbeddedGraphContainerState, reconcileCutMembership = false): boolean {
    const origin = this.nodeMap.get(container.origin);
    const linkType = origin && this.lensDefinitionForOrigin(origin, container.linkTypeId ?? "");
    if (!origin || !linkType) {
      this.collapseEmbeddedGraph(container.origin, container.graphPath);
      return true;
    }
    const definition = this.buildLensEmbeddedGraphDefinition(origin, linkType, container.ancestry);
    if (!definition) {
      this.collapseEmbeddedGraph(container.origin, container.graphPath);
      return true;
    }
    const replaced = this.replaceEmbeddedGraphInstance(container.origin, definition, false, reconcileCutMembership);
    if (!replaced) return false;
    const refreshedContainer = this.embeddedGraphContainers.get(container.key);
    if (refreshedContainer) this.notifyEmbeddedGraphLensChanged(refreshedContainer);
    return true;
  }

  refreshOuterRelationshipsForSourcePath(
    pathRaw: string,
    changedPropertiesRaw: string[] = []
  ): boolean {
    const path = String(pathRaw ?? "").trim();
    if (!path) return false;
    const changedProperties = new Set(
      changedPropertiesRaw
        .map((property) => this.normalizeLinkType(property))
        .filter(Boolean)
    );
    let refreshed = false;
    for (const node of this.nodes.filter((candidate) =>
      candidate.sourcePath === path
      && !candidate.stateOwnerPath
    )) {
      for (const linkType of this.getLinkTypesForNode(node)) {
        const property = this.normalizeLinkType(String(linkType.property ?? ""));
        if (!property) continue;
        const configuredProperties = new Set(
          [
            property,
            ...(linkType.properties ?? [])
              .map((candidate) => this.normalizeLinkType(String(candidate ?? "")))
          ].filter(Boolean)
        );
        if (
          changedProperties.size > 0
          && !Array.from(configuredProperties).some((candidate) => changedProperties.has(candidate))
        ) {
          continue;
        }
        const expanded = this.expandedByBadge.has(this.badgeKey(node.id, property))
          || this.isParentExpansionActive(node.id, property);
        if (!expanded) continue;
        this.refreshBadgeExpansionAfterMutation(node.id, node.sourcePath, property, true);
        refreshed = true;
      }
    }
    return refreshed;
  }

  clearEmbeddedGraphRuntime(options?: { preserveFocus?: boolean }): void {
    for (const container of Array.from(this.embeddedGraphContainers.values())) {
      if (container.runtimeOnly && container.linkTypeId) {
        this.collapseEmbeddedGraph(container.origin, container.graphPath, options);
        continue;
      }
      this.edges = this.edges.filter((edge) => !container.memberIds.has(edge.from) && !container.memberIds.has(edge.to));
      for (const nodeId of container.memberIds) {
        this.removeNodeById(nodeId);
      }
    }
    this.embeddedGraphContainers.clear();
    if (!options?.preserveFocus) {
      this.graphLensFocusOrder?.clear();
      this.graphLensFocusSequence = 0;
    }
    this.badgesDirty = true;
  }

  async toggleEmbeddedGraph(originNodeIdRaw: string): Promise<boolean> {
    const originNodeId = String(originNodeIdRaw ?? "").trim();
    const originNode = this.nodeMap.get(originNodeId);
    if (!originNode || !this.menuOptions.isGraphNote?.(originNode.sourcePath)) {
      console.warn("[GraphEngine] Graph lens did not open: origin is not graph-capable");
      return false;
    }
    const graphPath = originNode.sourcePath;
    const key = this.embeddedGraphKey(originNodeId, graphPath);
    const existingContainer = this.embeddedGraphContainers.get(key);
    if (existingContainer) {
      return this.closeEmbeddedGraph(originNodeId, graphPath);
    }

    const ancestry = Array.from(new Set([
      ...(originNode.embeddedAncestry ?? []),
      ...(originNode.stateOwnerPath ? [originNode.stateOwnerPath] : [])
    ].filter(Boolean)));
    if (ancestry.includes(graphPath)) {
      console.warn("[GraphEngine] Graph lens did not open: cyclic embedded graph blocked");
      return false;
    }
    const definition = await this.menuOptions.onEmbeddedGraphExpansionRequested?.({
      originNodeId,
      graphPath,
      ancestry,
      ...(originNode.stateOwnerPath ? { ownerGraphPath: originNode.stateOwnerPath } : {})
    });
    if (!definition) {
      console.warn("[GraphEngine] Graph lens did not open: embedded graph definition empty");
      return false;
    }
    const expanded = this.expandEmbeddedGraph(originNodeId, definition);
    if (expanded) {
      const container = this.embeddedGraphContainers.get(key);
      if (container) this.focusGraphLens(container);
      const context = container
        ? this.getEmbeddedGraphPersistenceContext(container)
        : {
            originNodeId: String(originNode.embeddedSourceNodeId ?? originNodeId),
            ownerGraphPath: originNode.stateOwnerPath,
            parentChain: [] as O3GraphEmbeddedGraphState[]
          };
      const lens = this.getEmbeddedGraphLensState(originNodeId, graphPath);
      this.menuOptions.onEmbeddedGraphExpansionChanged?.(
        context.originNodeId,
        graphPath,
        true,
        context.ownerGraphPath,
        lens,
        context.parentChain,
        undefined,
        container?.key
      );
    }
    return expanded;
  }

  /**
   * Opens a Lens LinkType in the existing embedded viewport runtime. The
   * pseudo graph path is definition-based so same-property Lens notes remain
   * independent. The canonical definition identity is carried alongside the
   * runtime path so the viewport can be restored without replaying a badge
   * click.
   */
  private async toggleLensLinkType(originNode: GraphNode, linkType: O3LinkType): Promise<void> {
    if (linkType.semantic !== "lens") return;
    const definitionId = this.linkTypeBadgeId(linkType);
    const graphPath = this.lensRuntimeGraphPath(definitionId);
    const key = this.embeddedGraphKey(originNode.id, graphPath);
    if (this.embeddedGraphContainers.has(key)) {
      this.closeEmbeddedGraph(originNode.id, graphPath);
      return;
    }
    const ancestry = Array.from(new Set([
      ...(originNode.embeddedAncestry ?? []),
      ...(originNode.stateOwnerPath ? [originNode.stateOwnerPath] : [])
    ].filter(Boolean)));
    const definition = this.buildLensEmbeddedGraphDefinition(originNode, linkType, ancestry);
    if (!definition || !this.expandEmbeddedGraph(originNode.id, definition)) return;
    const container = this.embeddedGraphContainers.get(key);
    if (!container) return;
    this.focusGraphLens(container);
    const context = this.getEmbeddedGraphPersistenceContext(container);
    this.menuOptions.onEmbeddedGraphExpansionChanged?.(
      context.originNodeId,
      graphPath,
      true,
      context.ownerGraphPath,
      this.getEmbeddedGraphLensStateForContainer(container),
      context.parentChain,
      definitionId,
      container.key
    );
  }

  private lensDefinitionForOrigin(origin: GraphNode, id: string): O3LinkType | undefined {
    return this.getPersistableBadgeLinkTypesForNode(origin).find(d => d.definitionId === id);
  }

  /** Builds a definition for restoring or opening a persisted Lens viewport. */
  getLensEmbeddedGraphDefinition(
    originNodeIdRaw: string,
    definitionIdRaw: string,
    ancestry: string[] = []
  ): EmbeddedGraphDefinition | null {
    const originNode = this.nodeMap.get(String(originNodeIdRaw ?? "").trim());
    const definitionId = String(definitionIdRaw ?? "").trim();
    const linkType = originNode && this.lensDefinitionForOrigin(originNode, definitionId);
    if (!originNode || !linkType) return null;
    return this.buildLensEmbeddedGraphDefinition(originNode, linkType, ancestry);
  }

  private buildLensEmbeddedGraphDefinition(
    originNode: GraphNode,
    linkType: O3LinkType,
    ancestry: string[]
  ): EmbeddedGraphDefinition | null {
    if (linkType.semantic !== "lens") return null;
    const sourceFile = this.app.vault.getAbstractFileByPath(originNode.sourcePath);
    if (!(sourceFile instanceof TFile)) return null;
    const definitionId = this.linkTypeBadgeId(linkType);
    const graphPath = this.lensRuntimeGraphPath(definitionId);
    const parentContainer = originNode.embeddedInstanceId
      ? this.embeddedGraphContainers.get(originNode.embeddedInstanceId)
      : undefined;
    // Project selectors are merged live. Snapshot only local or standalone choices.
    const project = this.menuOptions?.projectBadges?.();
    const visibleLinkTypes = parentContainer?.visibleLinkTypes ?? (project ? [] : Array.from(this.visibleLinkTypes));
    const visibleLinkTypeDefinitions = parentContainer?.visibleLinkTypeDefinitions
      ?? (project ? [] : this.visibleNodeBadgeLinkTypes);
    const ownerPath = (parentContainer
      ? this.getEmbeddedGraphPersistenceContext(parentContainer).ownerGraphPath
      : originNode.stateOwnerPath) ?? this.menuOptions.getMembershipOwnerPath?.();
    // A definition can repeat at successive levels. Guard the note ancestry
    // of this instance only, so sibling branches can contain the same member.
    const ancestors = new Set([sourceFile.path]);
    let cursor = parentContainer;
    while (cursor?.linkTypeId) {
      ancestors.add(cursor.originSourcePath);
      const parentId = this.nodeMap.get(cursor.origin)?.embeddedInstanceId;
      cursor = parentId ? this.embeddedGraphContainers.get(parentId) : undefined;
    }
    const parentScope = parentContainer?.scopedLens ? parentContainer.linkTypes : undefined;
    const scope = linkType.lensLinkTypes ? lensScope(this.app, linkType, parentScope ?? this.mergeBadgeLinkTypeDefinitions(
      this.getPersistableBadgeLinkTypesForNode(originNode), this.menuOptions.lensDefinitions?.() ?? []
    )) : parentScope;
    const targets = resolveLensTargets(this.linkResolver, sourceFile, linkType)
      .filter(({ target }) => !ancestors.has(target.path));
    const snapshots: O3GraphRuntimeNodeSnapshot[] = targets.map(({ target, properties }, index) => {
      const angle = (Math.PI * 2 * index) / targets.length;
      const distance = 120;
      return {
        nodeId: target.path,
        path: target.path,
        x: Math.cos(angle) * distance,
        y: Math.sin(angle) * distance,
        pinned: false,
        origin: { kind: "root" },
        badges: {},
        relationshipProperties: properties
      };
    });
    return {
      graphPath,
      ...(ownerPath ? { persistenceOwnerPath: ownerPath } : {}),
      runtimeOnly: true,
      linkTypeId: definitionId,
      color: linkType.color ?? "#6e96dc",
      linkForce: Number(linkType.linkForce) || 0.015,
      snapshots,
      ancestry,
      lensView: linkType.lensView ?? parentContainer?.lensView ?? "graph",
      scopedLens: !!scope,
      linkTypes: scope ?? [linkType],
      // A Lens viewport inherits the graph view's resolved visibility contract.
      // This keeps default visible LinkTypes available inside the dedicated
      // Lens without changing the source graph's activeLinkTypes list.
      visibleLinkTypes: scope ? scope.flatMap(d => d.properties) : [...visibleLinkTypes],
      visibleLinkTypeDefinitions: scope ?? [...visibleLinkTypeDefinitions]
    };
  }

  private lensRuntimeGraphPath(definitionId: string): string {
    return lensRuntimeGraphPath(definitionId);
  }

  expandEmbeddedGraph(originNodeIdRaw: string, definition: EmbeddedGraphDefinition): boolean {
    const originNodeId = String(originNodeIdRaw ?? "").trim();
    const graphPath = String(definition.graphPath ?? "").trim();
    const originNode = this.nodeMap.get(originNodeId);
    if (!originNode || !graphPath) return false;
    const ancestry = Array.from(new Set((definition.ancestry ?? []).map((path) => String(path ?? "").trim()).filter(Boolean)));
    if (!definition.linkTypeId && ancestry.includes(graphPath)) return false;

    const key = this.embeddedGraphKey(originNodeId, graphPath);
    if (this.embeddedGraphContainers.has(key)) return true;
    // Replay saved requests against their canonical host definitions. Edge
    // discovery still uses the viewport's own linkTypes and visible selectors.
    const project = this.menuOptions?.projectBadges?.();
    const inherited = new Set<O3LinkType>();
    if (!project && definition.linkTypeId && !definition.scopedLens) {
      for (const snapshot of definition.snapshots) for (const [property, status] of Object.entries(snapshot.badges)) {
        if (status !== "expanded") continue;
        const matches = this.resolveEdgeCandidates([property], [
          ...(this.activeNodeBadgeLinkTypes ?? []), ...(definition.visibleLinkTypeDefinitions ?? [])
        ]);
        if (matches.length === 1 && matches[0].definition?.semantic === "link") inherited.add(matches[0].definition);
      }
    }
    const enabledDefinitions = project ?? [
      ...(definition.linkTypes ?? []), ...inherited,
      ...(definition.visibleLinkTypeDefinitions ?? [])
    ];
    const expansionCandidate = (selector: string) => this.resolveEdgeCandidates([selector], enabledDefinitions)[0];
    const replayPaths = new Map<string, Set<string>>();

    const snapshots = this.revalidateEmbeddedCutSnapshots(definition.snapshots, enabledDefinitions, replayPaths);
    const sourceCenterX = definition.sourceCenter?.x
      ?? snapshots.reduce((sum, snapshot) => sum + Number(snapshot.x || 0), 0) / Math.max(1, snapshots.length);
    const sourceCenterY = definition.sourceCenter?.y
      ?? snapshots.reduce((sum, snapshot) => sum + Number(snapshot.y || 0), 0) / Math.max(1, snapshots.length);
    const viewportWidth = this.getEmbeddedGraphViewportWidth(originNode);
    const viewportHeight = this.getEmbeddedGraphViewportHeight(originNode);
    const containerCenterX = originNode.x;
    const containerCenterY = originNode.y;
    const memberIds = new Set<string>();
    const runtimeIdBySourceId = new Map<string, string>();
    const addedOrUpdatedNodeIds: string[] = [];

    for (const snapshot of snapshots) {
      const runtimeId = this.embeddedRuntimeNodeId(key, snapshot.nodeId);
      runtimeIdBySourceId.set(snapshot.nodeId, runtimeId);
      memberIds.add(runtimeId);
      const file = this.app.vault.getAbstractFileByPath(snapshot.path);
      const sourcePath = file instanceof TFile ? file.path : String(snapshot.path ?? "").trim();
      if (!sourcePath) continue;
      const existing = this.nodeMap.get(runtimeId);
      const node: GraphNode = existing ?? {
        id: runtimeId,
        sourcePath,
        label: file instanceof TFile ? file.basename : this.labelFromPath(sourcePath),
        x: containerCenterX + (Number(snapshot.x || 0) - sourceCenterX),
        y: containerCenterY + (Number(snapshot.y || 0) - sourceCenterY),
        vx: 0,
        vy: 0,
        mass: 1,
        isBase: snapshot.origin.kind === "root",
        depth: 1
      };
      node.stateOwnerPath = String(definition.persistenceOwnerPath ?? graphPath).trim() || graphPath;
      node.embeddedDefinitionPath = graphPath;
      node.embeddedInstanceId = key;
      node.embeddedSourceNodeId = snapshot.nodeId;
      node.embeddedRoot = snapshot.origin.kind === "root";
      node.embeddedOrigin = snapshot.origin;
      node.embeddedAncestry = [...ancestry, graphPath];
      node.relationshipProperties = Array.from(new Set(
        (snapshot.relationshipProperties ?? [])
          .map((property) => this.normalizeLinkType(property))
          .filter(Boolean)
      ));
      node.isPinned = snapshot.pinned;
      node.isMissingFile = !(file instanceof TFile);
      addedOrUpdatedNodeIds.push(runtimeId);
      if (snapshot.pinned) {
        node.fx = node.x;
        node.fy = node.y;
        node.isLocked = true;
        node.lockX = node.x;
        node.lockY = node.y;
        this.pinnedNodePaths.add(runtimeId);
      }
      if (!existing) {
        this.nodes.push(node);
        this.nodeMap.set(runtimeId, node);
      }
    }

    const pendingOrdinary: { source: GraphNode; definition: O3LinkType }[] = [];
    for (const snapshot of snapshots) {
      const runtimeSourceId = runtimeIdBySourceId.get(snapshot.nodeId);
      if (!runtimeSourceId) continue;
      for (const [linkTypeRaw, status] of Object.entries(snapshot.badges ?? {})) {
        if (status !== "expanded") continue;
        const linkType = this.normalizeLinkType(linkTypeRaw);
        const candidates = this.resolveEdgeCandidates([linkType], enabledDefinitions);
        const candidate = candidates[0];
        if (!candidate) continue;
        const paths = candidates.length === 1 ? this.getReplayRelationshipPaths(snapshot.path, candidate, replayPaths) : null;
        const badgeKey = this.badgeKey(runtimeSourceId, candidate.property);
        const childSnapshots = snapshots.filter(child => {
          if (child.nodeId === snapshot.nodeId || (paths && !paths.has(child.path))) return false;
          if (child.origin.kind === "expansion" && child.origin.sourceNodeId === snapshot.nodeId
            && this.normalizeLinkType(child.origin.linkType) === linkType) return true;
          // A merged runtime member can also be owned by another active badge.
          return Boolean(paths && child.nodeId === child.path && candidate.definition?.linkDuplicateNodes !== true);
        });
        // A Gantt-first open stores only the source badge. Materialize missing
        // children in Graph after the container exists, without a write-back.
        const source = this.nodeMap.get(runtimeSourceId);
        if (definition.linkTypeId && source && candidate.definition?.semantic === "link" && paths
          && [...paths].some(path => !childSnapshots.some(child => child.path === path))) {
          pendingOrdinary.push({ source, definition: candidate.definition });
          continue;
        }
        if (candidates.length === 1 && candidate.definition) this.expansionDefinitionIds.set(badgeKey, candidate.definition.definitionId);
        this.expandedByBadge.set(badgeKey, new Set(childSnapshots.map((candidate) => candidate.path)));
        this.expansionNodes.set(badgeKey, new Set(
          childSnapshots
            .map((candidate) => runtimeIdBySourceId.get(candidate.nodeId))
            .filter((id): id is string => Boolean(id))
        ));
        this.expansionParent.set(badgeKey, null);
      }
    }

    for (const snapshot of snapshots) {
      if (snapshot.origin.kind !== "expansion") continue;
      const from = runtimeIdBySourceId.get(snapshot.origin.sourceNodeId);
      const to = runtimeIdBySourceId.get(snapshot.nodeId);
      if (!from || !to) continue;
      const candidate = expansionCandidate(snapshot.origin.linkType);
      if (!candidate) continue;
      const paths = this.getReplayRelationshipPaths(this.getSourcePathForNodeId(from), candidate, replayPaths);
      if (paths && !paths.has(snapshot.path)) continue;
      const property = candidate.property;
      this.removeVisibleSemanticEdges(from, to, property);
      if (this.hasEdge(from, to, property)) continue;
      const relationship = this.getEdgeCandidateSemantic(candidate) === "parent"
        ? "parent" as const
        : undefined;
      this.edges.push({
        from,
        to,
        type: property,
        linkType: property,
        ...(candidate.definition ? { definitionId: candidate.definition.definitionId } : {}),
        ...(relationship ? { relationship, origin: from } : {})
      });
      if (relationship) {
        this.expandedParentRequests.set(
          this.buildExpandedParentRequestKey(from, property),
          { origin: from, linkType: property }
        );
      }
    }

    const containerState: EmbeddedGraphContainerState = {
      key,
      origin: originNodeId,
      originSourcePath: originNode.sourcePath,
      graphPath,
      persistenceOwnerPath: String(definition.persistenceOwnerPath ?? graphPath).trim() || graphPath,
      runtimeOnly: definition.runtimeOnly === true,
      ...(definition.linkTypeId ? { linkTypeId: definition.linkTypeId } : {}),
      memberIds,
      interactionLocked: this.lockedEmbeddedGraphContainerKeys.has(key),
      color: this.normalizeBadgeColor(definition.color),
      colorSource: definition.colorSource ?? "explicit",
      linkForce: this.clamp(Number(definition.linkForce) || 0.015, 0, 1),
      sourceCenterX,
      sourceCenterY,
      viewportWidth,
      viewportHeight,
      left: containerCenterX - viewportWidth / 2,
      top: containerCenterY - viewportHeight / 2,
      right: containerCenterX + viewportWidth / 2,
      bottom: containerCenterY + viewportHeight / 2,
      ancestry,
      lensView: definition.lensView, scopedLens: definition.scopedLens,
      linkTypes: [...new Set([...(definition.linkTypes ?? []), ...inherited])],
      visibleLinkTypes: Array.from(new Set(
        (definition.visibleLinkTypes ?? [])
          .map((type) => this.normalizeLinkType(type).toLowerCase())
          .filter(Boolean)
      )),
      visibleLinkTypeDefinitions: this.normalizeBadgeLinkTypeDefinitions(definition.visibleLinkTypeDefinitions ?? []),
      lastOriginX: originNode.x,
      lastOriginY: originNode.y,
      anchorDirectionX: 1,
      anchorDirectionY: 0,
      anchorVelocityX: 0,
      anchorVelocityY: 0,
      collisionPressureX: 0,
      collisionPressureY: 0,
      lensWidth: definition.lensView === "gantt" ? 600 : this.getGraphLensWidth(originNode),
      lensHeight: definition.lensView === "gantt" ? 350 : this.getGraphLensHeight(originNode),
      lensOffsetX: Math.max(80, this.getEffectiveNodeRadius(originNode) * 4),
      lensOffsetY: -Math.max(18, this.getEffectiveNodeRadius(originNode) * 0.9)
    };
    if (definition.lens) {
      this.applyLensStateToContainer(containerState, definition.lens);
    }
    this.embeddedGraphContainers.set(key, containerState);
    for (const item of pendingOrdinary) this.toggleEmbeddedNodeExpansion(item.source, item.definition, false);
    this.nodeConnectionCountsDirty = true;
    this.addEmbeddedVisibleLinkTypeEdges(key);
    this.badgesDirty = true;
    this.updateNodeColors(addedOrUpdatedNodeIds);
    this.refreshNearestActiveLinkedNode();
    this.reheatSimulation(0.18, "embedded graph expansion");
    for (const nested of definition.embeddedGraphs ?? []) {
      const nestedOriginId = runtimeIdBySourceId.get(nested.originNodeId);
      if (!nestedOriginId) continue;
      const nestedOrigin = this.nodeMap.get(nestedOriginId);
      if (!nestedOrigin) continue;
      const nestedAncestry = [
        ...(nestedOrigin.embeddedAncestry ?? []),
        ...(nestedOrigin.stateOwnerPath ? [nestedOrigin.stateOwnerPath] : [])
      ];
      if (nested.linkTypeId) {
        const child = this.getLensEmbeddedGraphDefinition(nestedOriginId, nested.linkTypeId, nestedAncestry);
        if (child) this.expandEmbeddedGraph(nestedOriginId, restoreEmbeddedGraphDefinition(child, nested));
        continue;
      }
      (containerState.pendingEmbeddedGraphs ??= []).push(nested);
      window.setTimeout(() => {
        void (async () => {
          if (this.destroyed || this.embeddedGraphContainers.get(key) !== containerState
            || !this.nodeMap.has(nestedOriginId)) return;
          const nestedDefinition = await this.menuOptions.onEmbeddedGraphExpansionRequested?.({
            originNodeId: nestedOriginId,
            graphPath: nested.graphPath,
            ancestry: nestedAncestry,
            ...(nestedOrigin.stateOwnerPath ? { ownerGraphPath: nestedOrigin.stateOwnerPath } : {})
          });
          if (this.destroyed || this.embeddedGraphContainers.get(key) !== containerState
            || !this.nodeMap.has(nestedOriginId)) return;
          containerState.pendingEmbeddedGraphs = containerState.pendingEmbeddedGraphs?.filter((entry) => entry !== nested);
          if (nestedDefinition) this.expandEmbeddedGraph(nestedOriginId, restoreEmbeddedGraphDefinition(nestedDefinition, nested));
        })().catch((error) => console.error("[GraphEngine] Failed to restore a nested graph:"));
      }, 0);
    }
    this.graphTabTopologyChanged();
    return true;
  }

  // Apply a child-only delta in place. Recreating the outer container would
  // discard unsaved positions and focus in the rest of the subtree.
  reconcileLensChildren(origin: string, before: O3GraphEmbeddedGraphState, after: O3GraphEmbeddedGraphState): boolean {
    const key = this.embeddedGraphKey(origin, before.graphPath);
    const container = this.embeddedGraphContainers.get(key);
    if (!container?.linkTypeId || container.linkTypeId !== before.linkTypeId
      || JSON.stringify({ ...before, embeddedGraphs: undefined }) !== JSON.stringify({ ...after, embeddedGraphs: undefined })) return false;
    const old = before.embeddedGraphs ?? [], next = after.embeddedGraphs ?? [];
    const identity = (e: O3GraphEmbeddedGraphState) => JSON.stringify([e.originNodeId, e.graphPath, e.linkTypeId]);
    const prior = new Map(old.map(e => [identity(e), e]));
    const desired = new Map(next.map(e => [identity(e), e]));
    if (prior.size !== old.length || desired.size !== next.length) return true;
    for (const id of new Set([...prior.keys(), ...desired.keys()])) {
      const previous = prior.get(id), entry = desired.get(id);
      if (JSON.stringify(previous) === JSON.stringify(entry)) continue;
      const child = entry ?? previous;
      if (!child?.linkTypeId || child.graphPath !== this.lensRuntimeGraphPath(child.linkTypeId)) return false;
      const runtime = this.embeddedRuntimeNodeId(key, child.originNodeId);
      if (!container.memberIds.has(runtime)) continue;
      if (previous && entry && this.reconcileLensChildren(runtime, previous, entry)) continue;
      if (previous) this.collapseEmbeddedGraph(runtime, child.graphPath, { preserveFocus: !!entry });
      if (!entry) continue;
      const node = this.nodeMap.get(runtime);
      const ancestry = [...(node?.embeddedAncestry ?? []), container.persistenceOwnerPath];
      const definition = this.getLensEmbeddedGraphDefinition(runtime, child.linkTypeId, ancestry);
      if (definition) this.expandEmbeddedGraph(runtime, restoreEmbeddedGraphDefinition(definition, entry));
    }
    return true;
  }

  /** User close action. Internal refresh/teardown keeps using collapseEmbeddedGraph. */
  private closeEmbeddedGraph(originNodeId: string, graphPath: string): boolean {
    const container = this.embeddedGraphContainers.get(this.embeddedGraphKey(originNodeId, graphPath));
    if (!container) return false;
    const context = this.getEmbeddedGraphPersistenceContext(container);
    if (!this.collapseEmbeddedGraph(originNodeId, graphPath)) return false;
    this.menuOptions.onEmbeddedGraphExpansionChanged?.(
      context.originNodeId,
      graphPath,
      false,
      context.ownerGraphPath,
      undefined,
      context.parentChain,
      container.linkTypeId,
      container.key
    );
    return true;
  }

  collapseEmbeddedGraph(originNodeIdRaw: string, graphPathRaw: string, options?: { preserveFocus?: boolean }): boolean {
    const key = this.embeddedGraphKey(originNodeIdRaw, graphPathRaw);
    const container = this.embeddedGraphContainers.get(key);
    if (!container) return false;
    for (const nested of Array.from(this.embeddedGraphContainers.values())) {
      if (container.memberIds.has(nested.origin)) {
        this.collapseEmbeddedGraph(nested.origin, nested.graphPath, options);
      }
    }
    this.edges = this.edges.filter((edge) => !container.memberIds.has(edge.from) && !container.memberIds.has(edge.to));
    for (const badgeKey of this.expandedByBadge.keys()) {
      const nodeId = badgeKey.slice(0, badgeKey.lastIndexOf("::"));
      if (!container.memberIds.has(nodeId)) continue;
      this.expandedByBadge.delete(badgeKey);
      this.expansionNodes.delete(badgeKey);
      this.expansionDefinitionIds.delete(badgeKey);
      this.expansionParent.delete(badgeKey);
    }
    for (const nodeId of container.memberIds) {
      this.removeNodeById(nodeId);
    }
    this.embeddedGraphContainers.delete(key);
    if (!options?.preserveFocus) this.graphLensFocusOrder?.delete(key);
    this.lockedEmbeddedGraphContainerKeys.delete(key);
    this.nodeConnectionCountsDirty = true;
    this.badgesDirty = true;
    this.requestRender();
    return true;
  }

  getEmbeddedGraphPathAtClientPosition(clientX: number, clientY: number): string | null {
    const world = this.clientToWorld(clientX, clientY);
    const containers = this.getGraphLensesTopFirst();
    return containers.find((container) => {
      const bounds = this.getGraphLensBounds(container);
      return world.x >= bounds.left && world.x <= bounds.right
        && world.y >= bounds.top && world.y <= bounds.bottom;
    })?.graphPath ?? null;
  }

  getEmbeddedGraphSnapshots(graphPathRaw: string): O3GraphRuntimeNodeSnapshot[] {
    const graphPath = String(graphPathRaw ?? "").trim();
    const container = Array.from(this.embeddedGraphContainers.values()).find((candidate) => candidate.graphPath === graphPath);
    if (!container) return [];
    return this.getEmbeddedGraphSnapshotsForContainer(container);
  }

  getEmbeddedGraphSnapshotsForInstance(instanceIdRaw: string): O3GraphRuntimeNodeSnapshot[] {
    const instanceId = String(instanceIdRaw ?? "").trim();
    if (!instanceId) return [];
    const container = this.embeddedGraphContainers.get(instanceId);
    if (!container) return [];
    return this.getEmbeddedGraphSnapshotsForContainer(container);
  }

  getEmbeddedGraphPersistenceSnapshot(instanceIdRaw: string): {
    originSourcePath: string;
    ownerGraphPath?: string;
    originNodeId: string;
    graphPath: string;
    parentChain: O3GraphEmbeddedGraphState[];
    snapshots: O3GraphRuntimeNodeSnapshot[];
  } | null {
    const instanceId = String(instanceIdRaw ?? "").trim();
    if (!instanceId) return null;
    const container = this.embeddedGraphContainers.get(instanceId);
    if (!container) return null;
    const context = this.getEmbeddedGraphPersistenceContext(container);
    return {
      ...context,
      originSourcePath: container.originSourcePath,
      ownerGraphPath: container.persistenceOwnerPath,
      graphPath: container.graphPath,
      snapshots: this.getEmbeddedGraphSnapshotsForContainer(container)
    };
  }

  private getEmbeddedGraphSnapshotsForContainer(container: EmbeddedGraphContainerState): O3GraphRuntimeNodeSnapshot[] {
    const centerX = (container.left + container.right) / 2;
    const centerY = (container.top + container.bottom) / 2;
    return Array.from(container.memberIds).flatMap((nodeId) => {
      const node = this.nodeMap.get(nodeId);
      if (!node?.embeddedSourceNodeId) return [];
      return [{
        nodeId: node.embeddedSourceNodeId,
        path: node.sourcePath,
        x: container.sourceCenterX + (node.x - centerX),
        y: container.sourceCenterY + (node.y - centerY),
        pinned: Boolean(node.isPinned),
        origin: node.embeddedOrigin ?? (node.embeddedRoot ? { kind: "root" as const } : { kind: "filter" as const }),
        badges: this.getNodeBadgeSnapshot(node.id),
        ...(node.relationshipProperties && node.relationshipProperties.length > 0
          ? { relationshipProperties: [...node.relationshipProperties] }
          : {})
      }];
    });
  }

  private embeddedGraphKey(originNodeIdRaw: string, graphPathRaw: string): string {
    return `embed::${encodeURIComponent(String(originNodeIdRaw ?? "").trim())}::${encodeURIComponent(String(graphPathRaw ?? "").trim())}`;
  }

  private embeddedRuntimeNodeId(instanceId: string, sourceNodeId: string): string {
    return `__o3embed__::${encodeURIComponent(instanceId)}::${encodeURIComponent(String(sourceNodeId ?? "").trim())}`;
  }

  private deterministicAngle(seedRaw: string): number {
    const seed = String(seedRaw ?? "");
    let hash = 2166136261;
    for (let index = 0; index < seed.length; index++) {
      hash ^= seed.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    return ((hash >>> 0) / 0xffffffff) * Math.PI * 2;
  }

  private hideParentOverlay(): void {
    if (!this.parentOverlay) return;
    setStyle(this.parentOverlay, "display", "none");
    this.parentOverlay.empty();
  }

  private showParentOverlayForNode(node: GraphNode): void {
    if (!this.parentOverlay || !this.canvas) return;

    this.parentOverlay.empty();

    const title = this.createElement("div");
    title.textContent = `Parent actions for: ${node.label || node.id}`;
    setStyle(title, "fontWeight", "600");
    setStyle(title, "fontSize", "12px");
    setStyle(title, "marginBottom", "8px");
    this.parentOverlay.appendChild(title);

    const parentTypes = this.getParentSemanticLinkTypes();
    if (parentTypes.length === 0) {
      const empty = this.createElement("div");
      empty.textContent = "No parent link types defined";
      setStyle(empty, "fontSize", "12px");
      setStyle(empty, "opacity", "0.8");
      this.parentOverlay.appendChild(empty);
    } else {
      const actions = this.createElement("div");
      setStyle(actions, "display", "grid");
      setStyle(actions, "gap", "6px");
      this.parentOverlay.appendChild(actions);

      for (const parentType of parentTypes) {
        const button = this.createElement("button");
        button.type = "button";
        button.textContent = parentType;
        setStyle(button, "textAlign", "left");
        setStyle(button, "padding", "4px 8px");
        setStyle(button, "cursor", "pointer");
        if (this.isParentExpansionActive(node.id, parentType)) {
          setStyle(button, "background", "rgba(110, 150, 220, 0.2)");
          setStyle(button, "borderColor", "rgba(110, 150, 220, 0.6)");
        }
        button.addEventListener("click", () => {
          void this.graphController.executeBadge({
            type: "toggle-badge",
            badgeId: this.badgeKey(node.id, parentType)
          });
        });
        actions.appendChild(button);
      }
    }

    const renderedCenter = this.getRenderedNodeCenter(node);
    const sx = (renderedCenter.x + this.camera.x) * this.camera.zoom;
    const sy = (renderedCenter.y + this.camera.y) * this.camera.zoom;
    const canvasRect = this.canvas.getBoundingClientRect();
    const containerRect = this.container.getBoundingClientRect();
    const offsetX = 12;
    const offsetY = -12;
    const leftRaw = (canvasRect.left - containerRect.left) + sx + offsetX;
    const topRaw = (canvasRect.top - containerRect.top) + sy + offsetY;
    const maxLeft = Math.max(8, this.container.clientWidth - 320);
    const maxTop = Math.max(8, this.container.clientHeight - 220);
    const left = Math.min(Math.max(8, leftRaw), maxLeft);
    const top = Math.min(Math.max(8, topRaw), maxTop);

    setStyle(this.parentOverlay, "left", `${left}px`);
    setStyle(this.parentOverlay, "top", `${top}px`);
    setStyle(this.parentOverlay, "display", "block");
  }

  private triggerParentExpansion(node: GraphNode, parentLinkType: string): void {
    this.lastFocalNodeId = node.id;
    const sourcePath = String(node.sourcePath ?? "").trim() || String(node.id ?? "").trim();
    this.menuOptions.onParentExpansionRequested?.({
      sourceNodeId: node.id,
      sourcePath,
      sourceLabel: node.label,
      parentLinkType,
      ...(node.stateOwnerPath ? { ownerGraphPath: node.stateOwnerPath } : {}),
      ...(node.embeddedInstanceId ? { ownerInstanceId: node.embeddedInstanceId } : {}),
      ...(node.embeddedSourceNodeId ? { ownerNodeId: node.embeddedSourceNodeId } : {})
    });
    this.hideParentOverlay();
  }

  private updateMenuCounter() {
    if (!this.menuCount) return;
    this.menuCount.textContent = String(this.selectedLinkTypes.size);
  }

  private computeVisibleFiles(files: TFile[], selectedTypeSourceNodeIds: Set<string>): TFile[] {
    const applyLimit = (items: TFile[]) => items.slice(0, this.lastNodeLimit);

    if (this.selectedLinkTypes.size === 0) {
      return applyLimit(files);
    }

    const visibleNodeIds = new Set<string>();
    for (const path of this.rootFilePaths) {
      if (path) visibleNodeIds.add(path);
    }
    for (const path of this.filterFilePaths) {
      if (path) visibleNodeIds.add(path);
    }
    for (const edge of this.edges) {
      visibleNodeIds.add(edge.from);
      visibleNodeIds.add(edge.to);
    }
    for (const id of selectedTypeSourceNodeIds) {
      visibleNodeIds.add(id);
    }

    const matching = files.filter(file => visibleNodeIds.has(file.path));
    if (this.hideNodesWithoutSelectedLinkTypes) {
      return applyLimit(matching);
    }

    const nonMatching = files.filter(file =>
      !visibleNodeIds.has(file.path)
      && !this.shouldSuppressOriginalNodeForDuplicate(file.path)
    );
    return applyLimit([...matching, ...nonMatching]);
  }

  private syncNodes(files: TFile[]) {
    const newSet = new Set(files.map(f => f.path));

    for (const id of Array.from(this.nodeMap.keys())) {
      if (this.nodeMap.get(id)?.stateOwnerPath) continue;
      if (this.duplicateNodeSourceById.has(id)) continue;
      if (!newSet.has(id)) {
        const node = this.nodeMap.get(id)!;
        if (node.isMissingFile && this.currentFiles.has(node.sourcePath)) {
          continue;
        }
        this.rememberNodePosition(node);
        this.nodes = this.nodes.filter(n => n !== node);
        this.syncNodeMapFromNodes();
        this.nodeMap.delete(id);
        this.removePinIcon(node);
        this.pinnedNodePaths.delete(id);
      }
    }

    for (const file of files) {
      if (!this.nodeMap.has(file.path)) {
        const rememberedPosition = this.getRememberedNodePosition(file.path);
        const initialPosition = rememberedPosition ?? this.getInitialPositionForNewNode(file.path);
        const node: GraphNode = {
          id: file.path,
          sourcePath: file.path,
          label: this.lastLabels.get(file.path) ?? file.basename ?? file.name,
          x: initialPosition.x,
          y: initialPosition.y,
          vx: 0,
          vy: 0,
          mass: 1,
          isBase: this.rootFilePaths.has(file.path),
          depth: 0
        };

        this.nodes.push(node);
        this.nodeMap.set(file.path, node);
        this.applyPinnedStateToNode(node, { restorePersistedPosition: rememberedPosition === null });
      } else {
        const node = this.nodeMap.get(file.path)!;
        node.sourcePath = file.path;
        node.label = this.lastLabels.get(file.path) ?? file.basename ?? file.name;
        node.isMissingFile = false;
        node.isBase = this.rootFilePaths.has(file.path);
        node.depth = 0;
        this.applyPinnedStateToNode(node, { restorePersistedPosition: false });
      }
    }
  }

  private syncNodeMapFromNodes(): void {
    this.nodeMap.clear();
    for (const node of this.nodes) {
      this.nodeMap.set(node.id, node);
    }
    this.graphTabTopologyChanged();
  }

  private getInitialPositionForNewNode(path: string): { x: number; y: number } {
    const normalizedPath = String(path ?? "").trim();
    const rememberedPosition = this.getRememberedNodePosition(normalizedPath);
    if (rememberedPosition) return rememberedPosition;

    const anchors: Array<{ node: GraphNode; linkType: string }> = [];
    for (const edge of this.edges) {
      const otherId = edge.from === normalizedPath
        ? edge.to
        : edge.to === normalizedPath
          ? edge.from
          : null;
      if (!otherId) continue;
      const anchor = this.nodeMap.get(otherId);
      if (anchor) {
        anchors.push({
          node: anchor,
          linkType: this.normalizeLinkType(edge.linkType ?? edge.type)
        });
      }
    }

    if (anchors.length > 0) {
      const first = anchors[0];
      return this.getExpandedChildInitialPosition(normalizedPath, normalizedPath, first.node, first.linkType);
    }

    const visibleNodes = this.nodes.filter((node) => Number.isFinite(node.x) && Number.isFinite(node.y));
    if (visibleNodes.length > 0) {
      const x = visibleNodes.reduce((sum, node) => sum + node.x, 0) / visibleNodes.length;
      const y = visibleNodes.reduce((sum, node) => sum + node.y, 0) / visibleNodes.length;
      return this.ensureInitialPositionIsSeparated({ x: x + 32, y: y + 32 }, normalizedPath, null);
    }

    const center = this.clientToWorld(this.canvas.width / 2, this.canvas.height / 2);
    return { x: center.x, y: center.y };
  }

  private getPreferredDistanceForLinkType(linkType: string | undefined): number {
    const normalizedType = this.normalizeLinkType(String(linkType ?? ""));
    const fileConfig = normalizedType ? this.activeLinkTypePhysicsByProperty.get(normalizedType) : undefined;
    const config = normalizedType ? this.getLinkTypePhysicsConfig(normalizedType) : {};
    return fileConfig?.preferredDistance ?? this.clamp(config.preferredDistance ?? this.linkDistance, 20, 800);
  }

  private getExpandedChildInitialPosition(
    nodeId: string,
    sourcePath: string,
    anchorNode: GraphNode | null,
    linkType?: string
  ): { x: number; y: number } {
    const normalizedNodeId = String(nodeId ?? "").trim();
    const normalizedSourcePath = String(sourcePath ?? "").trim();
    const rememberedPosition = this.getRememberedNodePosition(normalizedNodeId)
      ?? (normalizedNodeId === normalizedSourcePath ? this.getRememberedNodePosition(normalizedSourcePath) : null);
    if (rememberedPosition) {
      return rememberedPosition;
    }
    if (!anchorNode) {
      return this.ensureInitialPositionIsSeparated(this.getInitialPositionForNewNode(sourcePath), nodeId, null, linkType);
    }

    const normalizedLinkType = this.normalizeLinkType(String(linkType ?? ""));
    const siblingCount = this.countExistingExpansionSiblings(anchorNode.id, normalizedLinkType);
    const distance = Math.max(
      this.nodeRadius * 4,
      this.getPreferredDistanceForLinkType(normalizedLinkType) * 0.75
    );
    const angle = this.getExpansionSiblingAngle(siblingCount);
    const base = {
      x: anchorNode.x + Math.cos(angle) * distance,
      y: anchorNode.y + Math.sin(angle) * distance
    };
    return this.ensureInitialPositionIsSeparated(base, nodeId, anchorNode, normalizedLinkType);
  }

  private getExpansionSiblingAngle(index: number): number {
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    return -Math.PI / 2 + index * goldenAngle;
  }

  private countExistingExpansionSiblings(anchorNodeId: string, linkType: string): number {
    const normalizedAnchor = String(anchorNodeId ?? "").trim();
    const normalizedType = this.normalizeLinkType(linkType);
    if (!normalizedAnchor) return 0;

    const ids = new Set<string>();
    for (const edge of this.edges) {
      if (edge.from !== normalizedAnchor) continue;
      if (normalizedType && this.normalizeLinkType(edge.linkType ?? edge.type) !== normalizedType) continue;
      ids.add(edge.to);
    }
    for (const node of this.nodes) {
      for (const ref of node.expandedVia ?? []) {
        if (ref.origin !== normalizedAnchor) continue;
        if (normalizedType && this.normalizeLinkType(ref.linkType) !== normalizedType) continue;
        ids.add(node.id);
      }
    }
    return ids.size;
  }

  private ensureInitialPositionIsSeparated(
    position: { x: number; y: number },
    nodeId: string,
    anchorNode: GraphNode | null,
    linkType?: string
  ): { x: number; y: number } {
    const minDistance = Math.max(this.nodeRadius * 2.6, 40);
    if (!this.isPositionCrowded(position, nodeId, minDistance)) {
      return position;
    }

    const origin = anchorNode
      ? { x: anchorNode.x, y: anchorNode.y }
      : position;
    const baseDistance = Math.max(
      minDistance,
      this.getPreferredDistanceForLinkType(linkType) * 0.75
    );
    const startIndex = anchorNode
      ? this.countExistingExpansionSiblings(anchorNode.id, this.normalizeLinkType(String(linkType ?? "")))
      : 0;
    for (let i = 0; i < 24; i++) {
      const ring = Math.floor(i / 8);
      const angle = this.getExpansionSiblingAngle(startIndex + i);
      const distance = baseDistance + ring * minDistance;
      const candidate = {
        x: origin.x + Math.cos(angle) * distance,
        y: origin.y + Math.sin(angle) * distance
      };
      if (!this.isPositionCrowded(candidate, nodeId, minDistance)) {
        return candidate;
      }
    }
    return {
      x: position.x + minDistance,
      y: position.y + minDistance
    };
  }

  private isPositionCrowded(position: { x: number; y: number }, nodeId: string, minDistance: number): boolean {
    for (const node of this.nodes) {
      if (node.id === nodeId) continue;
      const distance = Math.hypot(node.x - position.x, node.y - position.y);
      if (distance < minDistance) return true;
    }
    return false;
  }

  private applyPinnedStateToNode(
    node: GraphNode,
    options: { restorePersistedPosition?: boolean } = {}
  ): void {
    const restorePersistedPosition = options.restorePersistedPosition !== false;
    const persistedEntry = this.getPersistedNodeEntryForRuntimeId(node.id);
    const persistedNode = persistedEntry?.node;
    const persistedX = Number(persistedNode?.x);
    const persistedY = Number(persistedNode?.y);
    if (restorePersistedPosition && Number.isFinite(persistedX) && Number.isFinite(persistedY)) {
      node.x = persistedX;
      node.y = persistedY;
    }

    if (this.pinnedNodePaths.has(node.id)) {
      const pinned = this.graphState?.pinned?.[node.id] ?? (persistedEntry ? this.graphState?.pinned?.[persistedEntry.id] : undefined);
      const x = Number((pinned as { x?: unknown } | undefined)?.x ?? persistedX);
      const y = Number((pinned as { y?: unknown } | undefined)?.y ?? persistedY);
      if (Number.isFinite(x) && Number.isFinite(y)) {
        node.x = x;
        node.y = y;
      }
      this.pinNode(node, { persist: false });
      return;
    }

    if (node.isPinned) {
      this.unpinNode(node, { persist: false, restartSimulation: false });
    }
  }

  private getPersistedNodeEntryForRuntimeId(runtimeId: string): { id: string; node: NonNullable<O3GraphRuntimeState["nodes"]>[string] } | null {
    const normalizedRuntimeId = String(runtimeId ?? "").trim();
    if (!normalizedRuntimeId) return null;
    const nodes = this.graphState?.nodes ?? {};
    const direct = nodes[normalizedRuntimeId];
    if (direct) return { id: normalizedRuntimeId, node: direct };

    for (const [persistedNodeId, node] of Object.entries(nodes)) {
      if (String(node?.runtimeId ?? "").trim() === normalizedRuntimeId) {
        return { id: persistedNodeId, node };
      }
    }
    return null;
  }

  private resolvePersistedNodeIdToRuntimeId(nodeId: string): string {
    const normalizedNodeId = String(nodeId ?? "").trim();
    if (!normalizedNodeId) return "";
    const node = this.graphState?.nodes?.[normalizedNodeId];
    return String(node?.runtimeId ?? "").trim() || normalizedNodeId;
  }

  private applyGraphViewportState(viewport = this.graphState?.viewport): void {
    if (!viewport) return;

    const zoom = Number(viewport.zoom);
    const x = Number(viewport.x);
    const y = Number(viewport.y);
    if (!Number.isFinite(zoom) || !Number.isFinite(x) || !Number.isFinite(y)) {
      return;
    }

    this.suppressViewportChangedEvents = true;
    this.camera.zoom = Math.max(0.1, Math.min(5, zoom));
    this.camera.x = x;
    this.camera.y = y;
    this.lastEmittedViewport = {
      x: this.camera.x,
      y: this.camera.y,
      zoom: this.camera.zoom
    };
    this.suppressViewportChangedEvents = false;
    this.hasRestoredViewportFromState = true;
    this.hasInitializedGravityCenteredViewport = true;
    this.refreshBadges();
  }

  centerViewportOnGravityCenter(options?: { zoom?: number; emit?: boolean }): void {
    if (!this.canvas) return;
    const canvasWidth = Math.max(1, this.canvas.width);
    const canvasHeight = Math.max(1, this.canvas.height);
    if (canvasWidth <= 1 || canvasHeight <= 1) return;

    const requestedZoom = Number(options?.zoom);
    const zoom = Number.isFinite(requestedZoom)
      ? this.clamp(requestedZoom, 0.1, 5)
      : this.clamp(this.camera.zoom, 0.1, 5);

    this.camera.zoom = zoom;
    this.camera.x = canvasWidth / (2 * zoom);
    this.camera.y = canvasHeight / (2 * zoom);
    this.lastEmittedViewport = {
      x: this.camera.x,
      y: this.camera.y,
      zoom: this.camera.zoom
    };
    this.hasInitializedGravityCenteredViewport = true;
    this.refreshBadges();
    this.safeDraw();
    if (options?.emit === true) {
      this.emitViewportChanged();
    }
  }

  getViewportSnapshot(): { x: number; y: number; zoom: number } {
    return {
      x: this.camera.x,
      y: this.camera.y,
      zoom: this.camera.zoom
    };
  }

  private emitViewportChanged(options?: { isFinal?: boolean }): void {
    if (this.suppressViewportChangedEvents) return;
    const current = this.getViewportSnapshot();
    const last = this.lastEmittedViewport;
    if (
      last
      && Math.abs(last.x - current.x) < 1e-6
      && Math.abs(last.y - current.y) < 1e-6
      && Math.abs(last.zoom - current.zoom) < 1e-6
    ) {
      return;
    }
    this.lastEmittedViewport = current;
    this.onViewportChanged?.(current, options);
  }

  private removeNodeById(nodeId: string): void {
    const node = this.getNode(nodeId);
    if (!node) return;
    this.removeContainersOwnedByNode(nodeId);
    this.rememberNodePosition(node);
    this.nodes = this.nodes.filter(n => n !== node);
    this.syncNodeMapFromNodes();
    this.nodeMap.delete(nodeId);
    this.removePinIcon(node);
    this.removeLensIcon(node);
    this.pinnedNodePaths.delete(nodeId);
    this.nodeFillColors.delete(nodeId);
    this.parentLinkTypeCache.delete(nodeId);
    this.nodeParentBadgeTypes.delete(nodeId);
    const sourcePath = this.duplicateNodeSourceById.get(nodeId);
    if (sourcePath) {
      this.duplicateNodeSourceById.delete(nodeId);
      const siblings = this.duplicateNodeIdsBySourcePath.get(sourcePath);
      siblings?.delete(nodeId);
      if (siblings && siblings.size === 0) {
        this.duplicateNodeIdsBySourcePath.delete(sourcePath);
      }
    }
    this.badgesDirty = true;
  }

  private removeContainersOwnedByNode(nodeIdRaw: string): void {
    const nodeId = String(nodeIdRaw ?? "").trim();
    if (!nodeId) return;

    if (this.isReconcilingGraphTopology) return;

    for (const container of Array.from(this.embeddedGraphContainers.values())) {
      if (container.origin !== nodeId) continue;
      this.collapseEmbeddedGraph(container.origin, container.graphPath);
    }

    const ownedParentRequests = Array.from(this.expandedParentRequests.values())
      .filter((request) => request.origin === nodeId);
    for (const request of ownedParentRequests) {
      this.collapseParentLinks(request.origin, request.linkType);
    }

    for (const [key, container] of Array.from(this.parentContainers.entries())) {
      if (container.origin === nodeId) {
        this.parentContainers.delete(key);
      }
    }
  }

  reconcileEmbeddedGraphContainersAfterTopologyUpdate(): void {
    const claimedOrigins = new Set(
      Array.from(this.embeddedGraphContainers.values())
        .filter((container) => this.nodeMap.has(container.origin))
        .map((container) => container.origin)
    );
    for (const container of Array.from(this.embeddedGraphContainers.values())) {
      if (this.nodeMap.has(container.origin)) continue;
      const replacement = this.nodes
        .filter((node) =>
          !node.stateOwnerPath
          && node.sourcePath === container.originSourcePath
          && !claimedOrigins.has(node.id)
          && !this.getExpandedEmbeddedContainerForOrigin(node.id)
        )
        .sort((a, b) =>
          Math.hypot(a.x - container.lastOriginX, a.y - container.lastOriginY)
          - Math.hypot(b.x - container.lastOriginX, b.y - container.lastOriginY)
        )[0];
      if (!replacement) {
        this.collapseEmbeddedGraph(container.origin, container.graphPath);
        continue;
      }

      const previousKey = container.key;
      const nextKey = this.embeddedGraphKey(replacement.id, container.graphPath);
      this.embeddedGraphContainers.delete(previousKey);
      const focusOrder = this.graphLensFocusOrder?.get(previousKey);
      if (focusOrder !== undefined) {
        this.graphLensFocusOrder.delete(previousKey);
        this.graphLensFocusOrder.set(nextKey, focusOrder);
      }
      if (this.lockedEmbeddedGraphContainerKeys.delete(previousKey) || container.interactionLocked) {
        this.lockedEmbeddedGraphContainerKeys.add(nextKey);
        container.interactionLocked = true;
      }
      container.key = nextKey;
      container.origin = replacement.id;
      container.originSourcePath = replacement.sourcePath;
      container.lastOriginX = replacement.x;
      container.lastOriginY = replacement.y;
      this.embeddedGraphContainers.set(nextKey, container);
      claimedOrigins.add(replacement.id);

      for (const memberId of container.memberIds) {
        const member = this.nodeMap.get(memberId);
        if (member?.embeddedInstanceId === previousKey) {
          member.embeddedInstanceId = nextKey;
        }
      }
    }
  }

  private ensureNodeForFile(
    file: TFile,
    options: {
      anchorNode?: GraphNode | null;
      expandedVia?: GraphNodeExpansionRef;
    } = {}
  ): GraphNode {
    const existing = this.nodeMap.get(file.path);
    if (existing) {
      existing.sourcePath = file.path;
      existing.label = this.lastLabels.get(file.path) ?? file.basename ?? file.name;
      existing.isMissingFile = false;
      const parentDepth = Math.max(0, options.anchorNode?.depth ?? 0);
      if (!existing.isBase) {
        const nextDepth = parentDepth + 1;
        existing.depth = Number.isFinite(existing.depth)
          ? Math.min(existing.depth, nextDepth)
          : nextDepth;
      } else {
        existing.depth = 0;
      }
      const { expandedVia } = options;
      if (expandedVia) {
        const refs = existing.expandedVia ?? [];
        const hasRef = refs.some(ref =>
          ref.origin === expandedVia.origin
          && ref.linkType === expandedVia.linkType
          && ref.type === expandedVia.type
        );
        if (!hasRef) {
          existing.expandedVia = [...refs, expandedVia];
        } else if (!existing.expandedVia) {
          existing.expandedVia = refs;
        }
      }
      return existing;
    }

    const anchor = options.anchorNode ?? null;
    const parentDepth = Math.max(0, options.anchorNode?.depth ?? 0);
    const initialPosition = anchor
      ? this.getExpandedChildInitialPosition(file.path, file.path, anchor, options.expandedVia?.linkType)
      : this.getInitialPositionForNewNode(file.path);
    const rememberedPosition = this.getRememberedNodePosition(file.path);
    const node: GraphNode = {
      id: file.path,
      sourcePath: file.path,
      label: this.lastLabels.get(file.path) ?? file.basename ?? file.name,
      x: initialPosition.x,
      y: initialPosition.y,
      vx: 0,
      vy: 0,
      mass: 1,
      isBase: false,
      depth: parentDepth + 1,
      ...(options.expandedVia ? { expandedVia: [options.expandedVia] } : {})
    };
    this.nodes.push(node);
    this.nodeMap.set(file.path, node);
    this.applyPinnedStateToNode(node, { restorePersistedPosition: rememberedPosition === null });
    this.badgesDirty = true;
    return node;
  }

  private ensureNodeForTarget(
    target: GraphLinkTarget,
    options: {
      anchorNode?: GraphNode | null;
      expandedVia?: GraphNodeExpansionRef;
    } = {}
  ): GraphNode {
    if (target.file instanceof TFile) {
      return this.ensureNodeForFile(target.file, options);
    }
    return this.ensureMissingNodeForTarget(target, options);
  }

  private ensureMissingNodeForTarget(
    target: GraphLinkTarget,
    options: {
      anchorNode?: GraphNode | null;
      expandedVia?: GraphNodeExpansionRef;
    } = {}
  ): GraphNode {
    const path = String(target.path ?? "").trim();
    if (!path) {
      throw new Error("Cannot create missing graph node without a path.");
    }
    const existing = this.nodeMap.get(path);
    const parentDepth = Math.max(0, options.anchorNode?.depth ?? 0);
    const file = this.app.vault.getAbstractFileByPath(path);
    if (file instanceof TFile) {
      return this.ensureNodeForFile(file, options);
    }
    if (existing) {
      existing.sourcePath = path;
      existing.label = target.label || this.labelFromPath(path);
      existing.isMissingFile = true;
      existing.isBase = false;
      existing.depth = Number.isFinite(existing.depth)
        ? Math.min(existing.depth, parentDepth + 1)
        : parentDepth + 1;
      const { expandedVia } = options;
      if (expandedVia) {
        const refs = existing.expandedVia ?? [];
        const hasRef = refs.some(ref =>
          ref.origin === expandedVia.origin
          && ref.linkType === expandedVia.linkType
          && ref.type === expandedVia.type
        );
        if (!hasRef) {
          existing.expandedVia = [...refs, expandedVia];
        } else if (!existing.expandedVia) {
          existing.expandedVia = refs;
        }
      }
      return existing;
    }

    const anchor = options.anchorNode ?? null;
    const initialPosition = anchor
      ? this.getExpandedChildInitialPosition(path, path, anchor, options.expandedVia?.linkType)
      : this.getInitialPositionForNewNode(path);
    const rememberedPosition = this.getRememberedNodePosition(path);
    const node: GraphNode = {
      id: path,
      sourcePath: path,
      label: target.label || this.labelFromPath(path),
      x: rememberedPosition?.x ?? initialPosition.x,
      y: rememberedPosition?.y ?? initialPosition.y,
      vx: 0,
      vy: 0,
      mass: 1,
      isBase: false,
      depth: parentDepth + 1,
      isMissingFile: true,
      ...(options.expandedVia ? { expandedVia: [options.expandedVia] } : {})
    };
    this.nodes.push(node);
    this.nodeMap.set(path, node);
    this.applyPinnedStateToNode(node, { restorePersistedPosition: rememberedPosition === null });
    this.badgesDirty = true;
    return node;
  }

  private ensureDuplicateNodeForFile(
    file: TFile,
    nodeId: string,
    options: {
      anchorNode?: GraphNode | null;
      expandedVia?: GraphNodeExpansionRef;
    } = {}
  ): GraphNode {
    const normalizedNodeId = String(nodeId ?? "").trim();
    if (!normalizedNodeId) {
      return this.ensureNodeForFile(file, options);
    }
    this.duplicateNodeSourceById.set(normalizedNodeId, file.path);
    if (!this.duplicateNodeIdsBySourcePath.has(file.path)) {
      this.duplicateNodeIdsBySourcePath.set(file.path, new Set<string>());
    }
    this.duplicateNodeIdsBySourcePath.get(file.path)!.add(normalizedNodeId);

    const existing = this.nodeMap.get(normalizedNodeId);
    const parentDepth = Math.max(0, options.anchorNode?.depth ?? 0);
    if (existing) {
      existing.sourcePath = file.path;
      existing.label = this.lastLabels.get(file.path) ?? file.basename ?? file.name;
      existing.isBase = false;
      existing.isMissingFile = false;
      existing.depth = Number.isFinite(existing.depth)
        ? Math.min(existing.depth, parentDepth + 1)
        : parentDepth + 1;
      const { expandedVia } = options;
      if (expandedVia) {
        const refs = existing.expandedVia ?? [];
        const hasRef = refs.some(ref =>
          ref.origin === expandedVia.origin
          && ref.linkType === expandedVia.linkType
          && ref.type === expandedVia.type
        );
        if (!hasRef) {
          existing.expandedVia = [...refs, expandedVia];
        } else if (!existing.expandedVia) {
          existing.expandedVia = refs;
        }
      }
      return existing;
    }

    const anchor = options.anchorNode ?? null;
    const initialPosition = anchor
      ? this.getExpandedChildInitialPosition(normalizedNodeId, file.path, anchor, options.expandedVia?.linkType)
      : this.ensureInitialPositionIsSeparated(this.getInitialPositionForNewNode(file.path), normalizedNodeId, null, options.expandedVia?.linkType);
    const rememberedPosition = this.getRememberedNodePosition(normalizedNodeId);
    const node: GraphNode = {
      id: normalizedNodeId,
      sourcePath: file.path,
      label: this.lastLabels.get(file.path) ?? file.basename ?? file.name,
      x: rememberedPosition?.x ?? initialPosition.x,
      y: rememberedPosition?.y ?? initialPosition.y,
      vx: 0,
      vy: 0,
      mass: 1,
      isBase: false,
      depth: parentDepth + 1,
      ...(options.expandedVia ? { expandedVia: [options.expandedVia] } : {})
    };
    this.nodes.push(node);
    this.nodeMap.set(normalizedNodeId, node);
    this.applyPinnedStateToNode(node, { restorePersistedPosition: rememberedPosition === null });
    this.badgesDirty = true;
    return node;
  }

  private ensureDuplicateNodeForTarget(
    target: GraphLinkTarget,
    nodeId: string,
    options: {
      anchorNode?: GraphNode | null;
      expandedVia?: GraphNodeExpansionRef;
    } = {}
  ): GraphNode {
    if (target.file instanceof TFile) {
      return this.ensureDuplicateNodeForFile(target.file, nodeId, options);
    }

    const normalizedNodeId = String(nodeId ?? "").trim();
    if (!normalizedNodeId) {
      return this.ensureMissingNodeForTarget(target, options);
    }
    const sourcePath = String(target.path ?? "").trim();
    if (!sourcePath) {
      throw new Error("Cannot create duplicate missing graph node without a path.");
    }
    this.duplicateNodeSourceById.set(normalizedNodeId, sourcePath);
    if (!this.duplicateNodeIdsBySourcePath.has(sourcePath)) {
      this.duplicateNodeIdsBySourcePath.set(sourcePath, new Set<string>());
    }
    this.duplicateNodeIdsBySourcePath.get(sourcePath)!.add(normalizedNodeId);

    const existing = this.nodeMap.get(normalizedNodeId);
    const parentDepth = Math.max(0, options.anchorNode?.depth ?? 0);
    if (existing) {
      existing.sourcePath = sourcePath;
      existing.label = target.label || this.labelFromPath(sourcePath);
      existing.isBase = false;
      existing.isMissingFile = true;
      existing.depth = Number.isFinite(existing.depth)
        ? Math.min(existing.depth, parentDepth + 1)
        : parentDepth + 1;
      const { expandedVia } = options;
      if (expandedVia) {
        const refs = existing.expandedVia ?? [];
        const hasRef = refs.some(ref =>
          ref.origin === expandedVia.origin
          && ref.linkType === expandedVia.linkType
          && ref.type === expandedVia.type
        );
        if (!hasRef) {
          existing.expandedVia = [...refs, expandedVia];
        } else if (!existing.expandedVia) {
          existing.expandedVia = refs;
        }
      }
      return existing;
    }

    const anchor = options.anchorNode ?? null;
    const initialPosition = anchor
      ? this.getExpandedChildInitialPosition(normalizedNodeId, sourcePath, anchor, options.expandedVia?.linkType)
      : this.ensureInitialPositionIsSeparated(this.getInitialPositionForNewNode(sourcePath), normalizedNodeId, null, options.expandedVia?.linkType);
    const rememberedPosition = this.getRememberedNodePosition(normalizedNodeId);
    const node: GraphNode = {
      id: normalizedNodeId,
      sourcePath,
      label: target.label || this.labelFromPath(sourcePath),
      x: rememberedPosition?.x ?? initialPosition.x,
      y: rememberedPosition?.y ?? initialPosition.y,
      vx: 0,
      vy: 0,
      mass: 1,
      isBase: false,
      depth: parentDepth + 1,
      isMissingFile: true,
      ...(options.expandedVia ? { expandedVia: [options.expandedVia] } : {})
    };
    this.nodes.push(node);
    this.nodeMap.set(normalizedNodeId, node);
    this.applyPinnedStateToNode(node, { restorePersistedPosition: rememberedPosition === null });
    this.badgesDirty = true;
    return node;
  }

  private renderLinkTypeMenu(options: { resetScroll?: boolean } = {}) {
    this.menuList.empty();
    if (this.disableDefaultLinkTypeList) {
      if (this.menuOptions.renderLinkTypeMenuExtras) {
        const extrasHost = this.createElement("div");
        setStyle(extrasHost, "display", "grid");
        setStyle(extrasHost, "gap", "8px");
        setStyle(extrasHost, "padding", "2px");
        this.menuList.appendChild(extrasHost);
        this.menuOptions.renderLinkTypeMenuExtras(extrasHost);
      }
      if (options.resetScroll) {
        this.menuList.scrollTop = 0;
      }
      return;
    }

    const all = [NONE_LINK_TYPE, ...Array.from(new Set<string>([
      ...this.availableLinkTypes,
      ...this.selectedLinkTypes
    ])).filter(t => t !== NONE_LINK_TYPE).sort((a, b) => a.localeCompare(b))];
    const filtered = all.filter(t =>
      t.toLowerCase().includes(this.menuSearchTerm)
    );

    const selected: string[] = [];
    const unselected: string[] = [];
    for (const type of filtered) {
      if (this.selectedLinkTypes.has(type)) {
        selected.push(type);
      } else {
        unselected.push(type);
      }
    }

    const appendDivider = (label: string) => {
      const divider = this.createElement("div");
      divider.className = "linktype-divider";
      divider.textContent = label;
      setStyle(divider, "fontSize", "10px");
      setStyle(divider, "fontWeight", "600");
      setStyle(divider, "opacity", "0.7");
      setStyle(divider, "textTransform", "uppercase");
      setStyle(divider, "letterSpacing", "0.04em");
      setStyle(divider, "padding", "6px 2px 2px");
      setStyle(divider, "marginTop", "4px");
      setStyle(divider, "borderTop", "1px solid var(--background-modifier-border)");
      this.menuList.appendChild(divider);
    };

    const appendLinkTypeRow = (type: string) => {
      const row = this.createElement("div");
      setStyle(row, "display", "flex");
      setStyle(row, "flexDirection", "column");
      setStyle(row, "gap", "4px");
      setStyle(row, "padding", "4px 2px");

      const checkboxRow = this.createElement("label");
      setStyle(checkboxRow, "display", "flex");
      setStyle(checkboxRow, "alignItems", "center");
      setStyle(checkboxRow, "gap", "8px");
      setStyle(checkboxRow, "cursor", "pointer");

      const checkbox = this.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = this.selectedLinkTypes.has(type);
      checkbox.addEventListener("change", () => {
        if (checkbox.checked) {
          this.selectedLinkTypes.add(type);
        } else {
          this.selectedLinkTypes.delete(type);
        }

        this.emitSelectedTypes();
        this.updateMenuCounter();
        this.rebuildEdges(this.lastFiles, this.lastLinkTypeSourceFiles);
        this.menuList.scrollTop = 0;
      });

      const text = this.createElement("span");
      text.textContent = type;

      checkboxRow.appendChild(checkbox);
      checkboxRow.appendChild(text);
      row.appendChild(checkboxRow);

      const physicsConfig = this.getLinkTypePhysicsConfig(type);
      const physicsBlock = this.createElement("div");
      setStyle(physicsBlock, "display", "grid");
      setStyle(physicsBlock, "gap", "4px");
      setStyle(physicsBlock, "marginLeft", "22px");

      const makePhysicsSlider = (config: {
        label: string;
        min: number;
        max: number;
        step: number;
        defaultValue: number;
        currentValue?: number;
        formatter: (value: number) => string;
        onChange: (value: number) => void;
      }) => {
        const wrap = this.createElement("div");
        setStyle(wrap, "display", "grid");
        setStyle(wrap, "gap", "2px");

        const labelRow = this.createElement("div");
        setStyle(labelRow, "display", "flex");
        setStyle(labelRow, "justifyContent", "space-between");
        setStyle(labelRow, "alignItems", "center");
        setStyle(labelRow, "fontSize", "10px");

        const labelEl = this.createElement("span");
        const valueEl = this.createElement("span");
        setStyle(valueEl, "fontFamily", "var(--font-monospace)");
        labelRow.appendChild(labelEl);
        labelRow.appendChild(valueEl);
        wrap.appendChild(labelRow);

        const slider = this.createElement("input");
        slider.type = "range";
        slider.min = String(config.min);
        slider.max = String(config.max);
        slider.step = String(config.step);
        const initialValue = Number.isFinite(config.currentValue)
          ? Number(config.currentValue)
          : config.defaultValue;
        slider.value = String(initialValue);
        setStyle(slider, "width", "100%");
        ["mousedown", "mouseup", "click", "wheel"].forEach(evt => {
          slider.addEventListener(evt, (e) => e.stopPropagation());
        });

        const renderLabel = (value: number) => {
          labelEl.textContent = `${config.label}: ${config.formatter(value)}`;
          valueEl.textContent = `(Default: ${config.formatter(config.defaultValue)})`;
        };
        renderLabel(initialValue);

        slider.addEventListener("input", () => {
          const next = Number(slider.value);
          if (!Number.isFinite(next)) return;
          renderLabel(next);
          config.onChange(next);
        });
        wrap.appendChild(slider);
        return wrap;
      };

      physicsBlock.appendChild(makePhysicsSlider({
        label: "Distance",
        min: 30,
        max: 400,
        step: 5,
        defaultValue: this.linkDistance,
        currentValue: physicsConfig.preferredDistance,
        formatter: (v) => String(Math.round(v)),
        onChange: (value) => this.setLinkTypePhysicsOverride(
          type,
          { preferredDistance: value },
          { rerenderMenu: false, reheatAmount: 0.15 }
        )
      }));

      physicsBlock.appendChild(makePhysicsSlider({
        label: "Strength",
        min: 0.005,
        max: 0.2,
        step: 0.005,
        defaultValue: this.linkStrength,
        currentValue: physicsConfig.strength,
        formatter: (v) => Number(v).toFixed(3).replace(/0+$/, "").replace(/\.$/, ""),
        onChange: (value) => this.setLinkTypePhysicsOverride(
          type,
          { strength: value },
          { rerenderMenu: false, reheatAmount: 0.15 }
        )
      }));

      row.appendChild(physicsBlock);
      this.menuList.appendChild(row);
    };

    if (selected.length > 0) {
      appendDivider("Active Link Types");
      for (const type of selected) {
        appendLinkTypeRow(type);
      }
    }

    if (unselected.length > 0) {
      appendDivider("Available Link Types");
      for (const type of unselected) {
        appendLinkTypeRow(type);
      }
    }

    if (this.menuOptions.renderLinkTypeMenuExtras) {
      appendDivider("Graph Link Type Config");
      const extrasHost = this.createElement("div");
      setStyle(extrasHost, "display", "grid");
      setStyle(extrasHost, "gap", "8px");
      setStyle(extrasHost, "padding", "6px 2px 2px");
      this.menuList.appendChild(extrasHost);
      this.menuOptions.renderLinkTypeMenuExtras(extrasHost);
    }

    if (options.resetScroll) {
      this.menuList.scrollTop = 0;
    }
  }

  setProjectSourceLinks(render?: (panel: HTMLElement) => void, openGraph?: () => void): void {
    if (this.destroyed || !this.settingsPanel) return;
    this.projectSourceLinks = render;
    this.openProjectGraph = openGraph;
    this.menuOpen = false;
    this.settingsOpen = false;
    this.syncPanelVisibility();
    if (render) {
      this.menuPanelResizeObserver?.disconnect();
      this.menuButton.remove();
      this.menuPanel.remove();
      this.menuList.empty();
    } else {
      this.settingsButton.before(this.menuButton);
      this.settingsPanel.before(this.menuPanel);
      this.menuPanelResizeObserver?.observe(this.menuPanel);
      this.updateMenuCounter();
    }
    this.buildSettingsMenu();
  }

  refreshLinkTypeMenu(): void {
    if (this.projectSourceLinks && this.sourceLinksHost) {
      this.sourceLinksHost.empty();
      this.projectSourceLinks(this.sourceLinksHost);
      return;
    }
    if (!this.menuOpen) return;
    this.renderLinkTypeMenu();
  }

  private buildSettingsMenu() {
    this.settingsPanel.empty();
    this.settingControls = {};

    const title = this.createElement("div");
    title.textContent = "Graph Settings";
    setStyle(title, "fontWeight", "600");
    setStyle(title, "marginBottom", "10px");
    this.settingsPanel.appendChild(title);

    this.sourceLinksHost = undefined;
    setStyle(this.settingsPanel, "maxHeight", this.projectSourceLinks ? "75vh" : "");
    setStyle(this.settingsPanel, "overflowY", this.projectSourceLinks ? "auto" : "");
    if (this.projectSourceLinks) {
      this.sourceLinksHost = this.settingsPanel.createDiv();
      this.projectSourceLinks(this.sourceLinksHost);
    }
    if (this.openProjectGraph) {
      const button = this.settingsPanel.createEl("button", { text: "Graph settings…" });
      button.onclick = () => {
        this.settingsOpen = false;
        this.syncPanelVisibility();
        this.openProjectGraph?.();
      };
    } else this.appendSimulationControls();

    this.appendToggleSetting({
      label: "Hide nodes without selected link types",
      value: this.hideNodesWithoutSelectedLinkTypes,
      onChange: (enabled) => {
        this.hideNodesWithoutSelectedLinkTypes = enabled;
        this.menuOptions.onHideNodesWithoutSelectedLinkTypesChange?.(enabled);
        this.rebuildEdges(this.lastFiles, this.lastLinkTypeSourceFiles);
      }
    });
  }

  private appendSimulationControls() {
    this.appendLayoutSetting();

    this.appendSliderSetting({
      key: "repulsionStrength",
      label: "Repellent force",
      min: 500,
      max: 20000,
      step: 100,
      value: this.repulsionStrength,
      formatter: (v) => String(Math.round(v)),
      onChange: (v) => {
        this.repulsionStrength = v;
        this.emitSettings();
      }
    });

    this.appendSliderSetting({
      key: "centerStrength",
      label: "Gravity",
      min: 0,
      max: 0.05,
      step: 0.001,
      value: this.centerStrength,
      formatter: (v) => v.toFixed(3),
      onChange: (v) => {
        this.centerStrength = v;
        this.emitSettings();
      }
    });

    this.appendSliderSetting({
      key: "nodeRadius",
      label: "Node size",
      min: 3,
      max: 20,
      step: 1,
      value: this.nodeRadius,
      formatter: (v) => String(Math.round(v)),
      onChange: (v) => {
        this.nodeRadius = v;
        this.emitSettings();
      }
    });

    this.appendSliderSetting({
      key: "nodeConnectionSizeMultiplier",
      label: "Connection size growth",
      min: 0,
      max: 6,
      step: 0.25,
      value: this.nodeConnectionSizeMultiplier,
      formatter: (v) => v.toFixed(2),
      onChange: (v) => {
        this.nodeConnectionSizeMultiplier = v;
        this.emitSettings();
      }
    });

    this.appendSliderSetting({
      key: "nearRestVelocityThreshold",
      label: "Near-rest velocity",
      min: 0.005,
      max: 1,
      step: 0.005,
      value: this.nearRestVelocityThreshold,
      formatter: (v) => v.toFixed(3),
      onChange: (v) => {
        this.nearRestVelocityThreshold = v;
        this.emitSettings();
      }
    });

    this.appendSliderSetting({
      key: "restVelocityThreshold",
      label: "Rest velocity",
      min: 0.001,
      max: 0.2,
      step: 0.001,
      value: this.restVelocityThreshold,
      formatter: (v) => v.toFixed(3),
      onChange: (v) => {
        this.restVelocityThreshold = v;
        this.emitSettings();
      }
    });

    this.appendSliderSetting({
      key: "textFadeThreshold",
      label: "Text fade threshold",
      min: 0,
      max: 100,
      step: 1,
      value: this.textFadeThreshold,
      formatter: (v) => v <= 0 ? "Hidden" : (v >= 100 ? "Always" : `${Math.round(v)}%`),
      onChange: (v) => {
        this.textFadeThreshold = this.normalizeTextFadeThreshold(v);
        this.emitSettings({ restartSimulation: false });
      }
    });

    this.appendSliderSetting({
      key: "badgeFarViewThreshold",
      label: "Badge far-view threshold",
      min: 0.1,
      max: 5,
      step: 0.05,
      value: this.badgeFarViewThreshold,
      formatter: (v) => v.toFixed(2),
      onChange: (v) => {
        this.setBadgeFarViewThreshold(v);
        void this.menuOptions.onBadgeFarViewThresholdChange?.(this.badgeFarViewThreshold);
      }
    });
  }

  private appendLayoutSetting() {
    const wrapper = this.createElement("div");
    setStyle(wrapper, "marginBottom", "10px");

    const label = this.createElement("div");
    label.textContent = "Layout";
    setStyle(label, "fontSize", "12px");
    setStyle(label, "marginBottom", "4px");
    wrapper.appendChild(label);

    const select = this.createElement("select");
    setStyle(select, "width", "100%");
    setStyle(select, "fontSize", "12px");
    setStyle(select, "padding", "2px 4px");

    for (const option of this.layoutOptions) {
      const entry = this.createElement("option");
      entry.value = option.id;
      entry.textContent = option.enabled === false ? `${option.label} (coming soon)` : option.label;
      entry.disabled = option.enabled === false;
      select.appendChild(entry);
    }

    select.value = this.activeLayoutId;
    if (!select.value) {
      select.value = FORCE_GRAPH_LAYOUT_ID;
    }
    select.addEventListener("change", () => {
      this.setLayout(select.value);
      select.value = this.activeLayoutId;
    });

    wrapper.appendChild(select);
    this.settingsPanel.appendChild(wrapper);
  }

  private appendSliderSetting(config: {
    key: SettingKey;
    label: string;
    min: number;
    max: number;
    step: number;
    value: number;
    formatter: (value: number) => string;
    onChange: (value: number) => void;
  }) {
    const wrapper = this.createElement("div");
    setStyle(wrapper, "marginBottom", "10px");

    const labelRow = this.createElement("div");
    setStyle(labelRow, "display", "flex");
    setStyle(labelRow, "justifyContent", "space-between");
    setStyle(labelRow, "fontSize", "12px");
    setStyle(labelRow, "marginBottom", "4px");

    const labelText = this.createElement("span");
    labelText.textContent = config.label;
    const valueText = this.createElement("span");
    valueText.textContent = config.formatter(config.value);
    setStyle(valueText, "fontFamily", "var(--font-monospace)");

    labelRow.appendChild(labelText);
    labelRow.appendChild(valueText);
    wrapper.appendChild(labelRow);

    const slider = this.createElement("input");
    slider.type = "range";
    slider.min = String(config.min);
    slider.max = String(config.max);
    slider.step = String(config.step);
    slider.value = String(config.value);
    setStyle(slider, "width", "100%");
    slider.addEventListener("input", () => {
      const value = Number(slider.value);
      if (!Number.isFinite(value)) return;
      valueText.textContent = config.formatter(value);
      config.onChange(value);
    });
    wrapper.appendChild(slider);

    this.settingControls[config.key] = {
      slider,
      valueText,
      formatter: config.formatter
    };

    this.settingsPanel.appendChild(wrapper);
  }

  private appendToggleSetting(config: {
    label: string;
    value: boolean;
    onChange: (value: boolean) => void;
  }) {
    const wrapper = this.createElement("label");
    setStyle(wrapper, "display", "flex");
    setStyle(wrapper, "alignItems", "center");
    setStyle(wrapper, "justifyContent", "space-between");
    setStyle(wrapper, "gap", "10px");
    setStyle(wrapper, "marginTop", "2px");
    setStyle(wrapper, "fontSize", "12px");

    const labelText = this.createElement("span");
    labelText.textContent = config.label;

    const checkbox = this.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = config.value;
    checkbox.addEventListener("change", () => {
      config.onChange(checkbox.checked);
    });

    wrapper.appendChild(labelText);
    wrapper.appendChild(checkbox);
    this.settingsPanel.appendChild(wrapper);
  }

  private emitSettings(options?: { restartSimulation?: boolean }) {
    if (options?.restartSimulation !== false) {
      this.startSimulation();
    }
    this.requestRender();
    this.menuOptions.onSettingsChange?.({
      repulsionStrength: this.repulsionStrength,
      centerStrength: this.centerStrength,
      nodeRadius: this.nodeRadius,
      nodeConnectionSizeMultiplier: this.nodeConnectionSizeMultiplier,
      nearRestVelocityThreshold: this.nearRestVelocityThreshold,
      restVelocityThreshold: this.restVelocityThreshold,
      textFadeThreshold: this.textFadeThreshold
    });
  }

  // =========================
  // SIMULATION LOOP
  // =========================

  private startSimulation() {
    if (this.animationFrame !== null) return;
    this.settledFrameCount = 0;

    const step = (timestamp: number) => {
      const targetFrameInterval = this.getTargetFrameIntervalMs();
      if (timestamp - this.lastAnimationFrameAt < targetFrameInterval) {
        this.animationFrame = window.requestAnimationFrame(step);
        return;
      }

      this.lastAnimationFrameAt = timestamp;
      const maxVelocity = this.simulate();
      this.safeDraw();
      if (this.simulationFrozenByHotkey) {
        this.animationFrame = window.requestAnimationFrame(step);
        return;
      }
      if (!this.shouldContinueSimulation(maxVelocity)) {
        this.clearTopologyUpdateFreeze();
        this.animationFrame = null;
        return;
      }
      this.animationFrame = window.requestAnimationFrame(step);
    };

    this.animationFrame = window.requestAnimationFrame(step);
  }

  private getTargetFrameIntervalMs(): number {
    if (this.isInteractionActive()) return this.activeFrameIntervalMs;
    return this.lastSimulationMaxVelocity <= this.getEffectiveNearRestVelocityThreshold()
      ? this.nearSettleFrameIntervalMs
      : this.activeFrameIntervalMs;
  }

  private shouldContinueSimulation(maxVelocity: number): boolean {
    this.lastSimulationMaxVelocity = maxVelocity;
    if (this.isInteractionActive()) {
      this.clearTopologyUpdateFreeze();
      this.settledFrameCount = 0;
      return true;
    }
    if (maxVelocity > this.getEffectiveRestVelocityThreshold()) {
      this.settledFrameCount = 0;
      return true;
    }
    this.settledFrameCount += 1;
    return this.settledFrameCount < this.settleFrameCount;
  }

  private getEffectiveNearRestVelocityThreshold(): number {
    return Math.max(
      this.getEffectiveRestVelocityThreshold(),
      Number.isFinite(this.nearRestVelocityThreshold) ? Math.max(0, this.nearRestVelocityThreshold) : 0.08
    );
  }

  private getEffectiveRestVelocityThreshold(): number {
    return Number.isFinite(this.restVelocityThreshold) ? Math.max(0, this.restVelocityThreshold) : 0.015;
  }

  private isInteractionActive(): boolean {
    return this.isDraggingNode
      || this.isPanning
      || this.marqueeSelection !== null
      || this.pressedNode !== null;
  }

  private simulate(): number {
    const activelyDraggedNode = this.isDraggingNode ? this.draggedNode : null;
    if (activelyDraggedNode) {
      const world = this.clientToWorld(this.dragPointerClient.x, this.dragPointerClient.y);
      this.updateDraggedNodePositions(world.x, world.y);
    }

    if (this.simulationFrozenByHotkey) return 0;
    if (this.activeLayoutId === FORCE_GRAPH_LAYOUT_ID) {
      return this.simulateForceLayout(activelyDraggedNode);
    }

    // Layout engine not implemented yet; keep existing force behavior as fallback.
    return this.simulateForceLayout(activelyDraggedNode);
  }

  private snapDirectionCenter(low: number, high: number, step: number): number {
    const center = low / 2 + high / 2;
    return step && Number.isFinite(center / step) ? Math.round(center / step) * step : center;
  }

  private computeDirectionLockedTargets(): void {
    const previousTargets = new Map<string, { x: number; y: number }>(this.directionLockedNodeTargets);
    this.directionLockedNodeTargets.clear();
    if (this.edges.length === 0) {
      return;
    }

    const incomingByChild = new Map<string, Array<{
      parentId: string;
      property: string;
      config: { direction: DirectionPlacement; cx: number; cy: number };
      order: number;
    }>>();
    const directionSourceIds = new Set<string>();

    for (let i = 0; i < this.edges.length; i++) {
      const edge = this.edges[i];
      if (edge.mode === "overlay") continue;
      const property = this.normalizeLinkType(edge.linkType ?? edge.type);
      if (!property) continue;
      const definition = this.getEdgeDefinition(edge);
      const config = definition
        ? this.getDefinitionDirectionConfig(definition)
        : this.activeLinkTypeDirectionByProperty.get(property);
      if (!config) continue;
      if (!this.nodeMap.has(edge.from) || !this.nodeMap.has(edge.to)) continue;
      directionSourceIds.add(edge.from);
      const arr = incomingByChild.get(edge.to) ?? [];
      arr.push({ parentId: edge.from, property, config, order: i });
      incomingByChild.set(edge.to, arr);
    }

    const directionChildIds = new Set<string>(incomingByChild.keys());
    const directionNodeIds = new Set<string>([...directionSourceIds, ...directionChildIds]);

    const siblingGroups = new Map<string, string[]>();
    for (const [childId, incoming] of incomingByChild.entries()) {
      if (incoming.length !== 1) continue;
      const only = incoming[0];
      const key = `${only.parentId}::${only.property}`;
      const list = siblingGroups.get(key) ?? [];
      list.push(childId);
      siblingGroups.set(key, list);
    }

    const orderedChildren = Array.from(incomingByChild.entries())
      .sort((a, b) => (a[1][0]?.order ?? 0) - (b[1][0]?.order ?? 0));

    // Keep previous solved positions for stability across expansion/collapse interactions.
    const workingTargets = new Map<string, { x: number; y: number }>();
    for (const nodeId of directionNodeIds) {
      const prev = previousTargets.get(nodeId);
      if (prev) {
        workingTargets.set(nodeId, { x: prev.x, y: prev.y });
      }
    }

    // Ensure root sources are anchored if not already preserved.
    for (const sourceId of directionSourceIds) {
      if (directionChildIds.has(sourceId)) continue;
      if (workingTargets.has(sourceId)) continue;
      const node = this.nodeMap.get(sourceId);
      if (!node) continue;
      workingTargets.set(sourceId, { x: node.x, y: node.y });
    }

    const occupied = new Set<string>();
    for (const [nodeId, pos] of workingTargets.entries()) {
      if (!directionNodeIds.has(nodeId)) continue;
      occupied.add(this.positionKey(pos.x, pos.y));
    }

    const pending = new Set<string>(incomingByChild.keys());
    let madeProgress = true;
    while (pending.size > 0 && madeProgress) {
      madeProgress = false;

      for (const [childId, incoming] of orderedChildren) {
        if (!pending.has(childId)) continue;
        if (workingTargets.has(childId)) {
          pending.delete(childId);
          continue;
        }

        const child = this.nodeMap.get(childId);
        if (!child || incoming.length === 0) {
          pending.delete(childId);
          continue;
        }

        const first = incoming[0];
        const config = first.config;
        const { cx, cy } = config;
        const parentNodes = incoming
          .map((entry) => workingTargets.get(entry.parentId))
          .filter((node): node is { x: number; y: number } => Boolean(node));

        if (parentNodes.length === 0) {
          continue;
        }

        let x = child.x;
        let y = child.y;

        if (parentNodes.length === 1) {
          const parent = parentNodes[0];
          const siblingKey = `${first.parentId}::${first.property}`;
          const siblings = siblingGroups.get(siblingKey) ?? [childId];
          const k = Math.max(0, siblings.indexOf(childId));
          const n = Math.max(1, siblings.length);
          const offset = (n - 1) / 2;

          if (config.direction === "right") {
            x = parent.x + cx;
            y = parent.y + (k - offset) * cy;
          } else if (config.direction === "left") {
            x = parent.x - cx;
            y = parent.y + (k - offset) * cy;
          } else if (config.direction === "down") {
            y = parent.y + cy;
            x = parent.x + (k - offset) * cx;
          } else {
            y = parent.y - cy;
            x = parent.x + (k - offset) * cx;
          }
        } else {
          const xs = parentNodes.map((n) => n.x);
          const ys = parentNodes.map((n) => n.y);
          if (config.direction === "right") {
            x = Math.max(...xs.map((px) => px + cx));
            const minY = Math.min(...ys);
            const maxY = Math.max(...ys);
            y = this.snapDirectionCenter(minY, maxY, cy);
          } else if (config.direction === "left") {
            x = Math.min(...xs.map((px) => px - cx));
            const minY = Math.min(...ys);
            const maxY = Math.max(...ys);
            y = this.snapDirectionCenter(minY, maxY, cy);
          } else if (config.direction === "down") {
            y = Math.max(...ys.map((py) => py + cy));
            const minX = Math.min(...xs);
            const maxX = Math.max(...xs);
            x = this.snapDirectionCenter(minX, maxX, cx);
          } else {
            y = Math.min(...ys.map((py) => py - cy));
            const minX = Math.min(...xs);
            const maxX = Math.max(...xs);
            x = this.snapDirectionCenter(minX, maxX, cx);
          }
        }

        let key = this.positionKey(x, y);
        const horizontal = config.direction === "right" || config.direction === "left";
        while (occupied.has(key)) {
          const nextX = horizontal ? x : x + cx;
          const nextY = horizontal ? y + cy : y;
          const next = this.positionKey(nextX, nextY);
          // Zero or sub-resolution spacing cannot advance the occupied slot.
          if (next === key || !Number.isFinite(nextX) || !Number.isFinite(nextY)) break;
          x = nextX;
          y = nextY;
          key = next;
        }
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        occupied.add(key);
        workingTargets.set(childId, { x, y });
        pending.delete(childId);
        madeProgress = true;
      }
    }

    // Fallback for unresolved cycles: keep current on-canvas position and lock it.
    for (const childId of pending) {
      const node = this.nodeMap.get(childId);
      if (!node) continue;
      workingTargets.set(childId, { x: node.x, y: node.y });
    }

    this.directionLockedNodeTargets = workingTargets;
  }

  private springForce(gap: number, physics: { preferredDistance: number; strength: number }): number {
    if (!physics.strength || !Number.isFinite(gap)) return 0;
    return this.clamp(physics.strength * (gap - physics.preferredDistance), -5, 5);
  }

  private simulateForceLayout(activelyDraggedNode: GraphNode | null): number {
    this.syncParentContainers();
    this.syncEmbeddedGraphContainers();
    if (this.directionLayoutDirty) {
      this.computeDirectionLockedTargets();
      this.directionLayoutDirty = false;
    }
    const isDirectionLocked = (node: GraphNode): boolean => this.directionLockedNodeTargets.has(node.id);
    const isMarqueeFrozen = (node: GraphNode): boolean => this.marqueeFrozenNodeIds.has(node.id);
    const isTopologyUpdateFrozen = (node: GraphNode): boolean => this.topologyUpdateFrozenNodeIds.has(node.id);
    const ownsOpenLens = (node: GraphNode): boolean => this.embeddedGraphContainersHasOrigin(node.id);
    const isActivelyDragged = (node: GraphNode): boolean =>
      activelyDraggedNode === node || this.draggedNodeOriginPositions.has(node.id);
    const draggedLensDescendantIds = activelyDraggedNode
      ? this.getDraggedLensDescendantNodeIds()
      : new Set<string>();
    const isDraggedLensDescendant = (node: GraphNode): boolean => draggedLensDescendantIds.has(node.id);

    // Repulsion (O(n^2))
    for (let i = 0; i < this.nodes.length; i++) {
      for (let j = i + 1; j < this.nodes.length; j++) {

        const n1 = this.nodes[i];
        const n2 = this.nodes[j];
        if (this.nodesAreSeparatedByContainerBoundary(n1, n2)) {
          continue;
        }

        const dx = n2.x - n1.x;
        const dy = n2.y - n1.y;

        const distance = Math.hypot(dx, dy) || 1;
        const boundaryDistance = Math.max(
          1,
          distance - this.getEffectiveNodeRadius(n1) - this.getEffectiveNodeRadius(n2)
        );
        const force = this.clamp(this.repulsionStrength / boundaryDistance, 0, 8);

        const fx = force * (dx / distance);
        const fy = force * (dy / distance);

        const n1Dragged = isActivelyDragged(n1);
        const n2Dragged = isActivelyDragged(n2);

        if (!n1Dragged && !isDraggedLensDescendant(n1) && !ownsOpenLens(n1) && !isDirectionLocked(n1) && !isMarqueeFrozen(n1) && !isTopologyUpdateFrozen(n1)) {
          n1.vx -= fx;
          n1.vy -= fy;
        }
        if (!n2Dragged && !isDraggedLensDescendant(n2) && !ownsOpenLens(n2) && !isDirectionLocked(n2) && !isMarqueeFrozen(n2) && !isTopologyUpdateFrozen(n2)) {
          n2.vx += fx;
          n2.vy += fy;
        }
      }
    }

    this.applyContainerRepulsion(
      isActivelyDragged,
      isDirectionLocked,
      isMarqueeFrozen,
      isTopologyUpdateFrozen,
      isDraggedLensDescendant
    );
    this.applyContainerToContainerRepulsion();

    // Link springs
    for (const e of this.edges) {
      if (e.mode === "overlay") continue;

      const n1 = this.nodeMap.get(e.from);
      const n2 = this.nodeMap.get(e.to);
      if (!n1 || !n2) continue;
      if (this.nodesAreSeparatedByContainerBoundary(n1, n2)) continue;

      const geometry = this.getPhysicsEdgeBoundaryGeometry(n1, n2);
      const edgePhysics = this.getEdgePhysics(e);
      const force = this.springForce(geometry.gap, edgePhysics);

      const fx = geometry.directionX * force;
      const fy = geometry.directionY * force;

      if (!isActivelyDragged(n1) && !isDraggedLensDescendant(n1) && !ownsOpenLens(n1) && !isDirectionLocked(n1) && !isMarqueeFrozen(n1) && !isTopologyUpdateFrozen(n1)) {
        n1.vx += fx;
        n1.vy += fy;
      }
      if (!isActivelyDragged(n2) && !isDraggedLensDescendant(n2) && !ownsOpenLens(n2) && !isDirectionLocked(n2) && !isMarqueeFrozen(n2) && !isTopologyUpdateFrozen(n2)) {
        n2.vx -= fx;
        n2.vy -= fy;
      }
    }

    // Integrate
    let maxVelocity = 0;
    for (const n of this.nodes) {
      if (isDraggedLensDescendant(n) || (ownsOpenLens(n) && !isActivelyDragged(n)) || isTopologyUpdateFrozen(n)) {
        n.vx = 0;
        n.vy = 0;
        continue;
      }
      const directionTarget = this.directionLockedNodeTargets.get(n.id);
      if (directionTarget && !isActivelyDragged(n)) {
        n.vx = 0;
        n.vy = 0;
        n.x = directionTarget.x;
        n.y = directionTarget.y;
        continue;
      }
      if (n.isLocked) {
        n.vx = 0;
        n.vy = 0;
        if (Number.isFinite(n.lockX)) {
          n.x = Number(n.lockX);
        }
        if (Number.isFinite(n.lockY)) {
          n.y = Number(n.lockY);
        }
        continue;
      }
      if (isMarqueeFrozen(n)) {
        n.vx = 0;
        n.vy = 0;
        continue;
      }
      if (isActivelyDragged(n)) continue;
      const embeddedContainer = n.embeddedInstanceId
        ? this.embeddedGraphContainers.get(n.embeddedInstanceId)
        : null;
      if (embeddedContainer) {
        const gravityCenter = this.getEmbeddedContainerGravityCenter(embeddedContainer);
        const centerX = gravityCenter.x;
        const centerY = gravityCenter.y;
        const dx = centerX - n.x;
        const dy = centerY - n.y;
        const distance = Math.hypot(dx, dy);
        const centeringDeadZone = Math.max(this.getEffectiveRestVelocityThreshold() * 8, 0.25);
        if (distance > centeringDeadZone) {
          const forceScale = ((distance - centeringDeadZone) / distance) * embeddedContainer.linkForce;
          n.vx += dx * forceScale;
          n.vy += dy * forceScale;
        }
      } else if (!this.isNodeInsideParentContainer(n.id)) {
        n.vx += -n.x * this.centerStrength;
        n.vy += -n.y * this.centerStrength;
      }
      n.vx *= this.damping;
      n.vy *= this.damping;

      n.x += n.vx;
      n.y += n.vy;
      this.constrainNodeToParentContainers(n);
      this.constrainNodeToEmbeddedGraphContainer(n);
      maxVelocity = Math.max(maxVelocity, Math.hypot(n.vx, n.vy));
    }
    maxVelocity = Math.max(maxVelocity, this.anchorContainersToParents());
    for (const node of this.nodes) {
      this.constrainNodeToParentContainers(node);
      this.constrainNodeToEmbeddedGraphContainer(node);
    }
    return maxVelocity;
  }

  private applyContainerRepulsion(
    isActivelyDragged: (node: GraphNode) => boolean,
    isDirectionLocked: (node: GraphNode) => boolean,
    isMarqueeFrozen: (node: GraphNode) => boolean,
    isTopologyUpdateFrozen: (node: GraphNode) => boolean,
    isDraggedLensDescendant: (node: GraphNode) => boolean = () => false
  ): void {
    const influenceDistance = Math.max(120, this.nodeRadius * 16);
    const containers = [
      ...Array.from(this.parentContainers.values()),
      ...Array.from(this.embeddedGraphContainers.values())
    ];
    for (const container of containers) {
      const containerCircle = this.getContainerPhysicsCircle(container);
      const origin = this.nodeMap.get(container.origin);
      for (const node of this.nodes) {
        if (
          node.id === container.origin
          || this.isNodePartOfContainer(node, container)
          || (origin && this.nodesAreSeparatedByContainerBoundary(origin, node))
          || isActivelyDragged(node)
          || isDirectionLocked(node)
          || isMarqueeFrozen(node)
          || isTopologyUpdateFrozen(node)
          || isDraggedLensDescendant(node)
          || node.isLocked
        ) {
          continue;
        }

        const radius = this.getEffectiveNodeRadius(node);
        let dx = node.x - containerCircle.x;
        let dy = node.y - containerCircle.y;
        let centerDistance = Math.hypot(dx, dy);
        if (centerDistance < 0.001) {
          const angle = this.deterministicAngle(`${container.key}::${node.id}`);
          dx = Math.cos(angle);
          dy = Math.sin(angle);
          centerDistance = 1;
        }
        const boundaryDistance = centerDistance - containerCircle.radius - radius;
        if (boundaryDistance > influenceDistance) continue;

        const magnitude = boundaryDistance <= 0
          ? this.clamp(
              this.repulsionStrength / Math.max(20, Math.abs(boundaryDistance)),
              0.5,
              8
            )
          : this.clamp(
              (this.repulsionStrength / Math.max(1, boundaryDistance))
              * (1 - boundaryDistance / influenceDistance),
              0,
              8
            );
        const fx = (dx / centerDistance) * magnitude;
        const fy = (dy / centerDistance) * magnitude;
        node.vx += fx;
        node.vy += fy;
        if (
          origin
          && origin.id !== node.id
          && !isActivelyDragged(origin)
          && !this.embeddedGraphContainersHasOrigin(origin.id)
          && !isDirectionLocked(origin)
          && !isMarqueeFrozen(origin)
          && !isTopologyUpdateFrozen(origin)
          && !isDraggedLensDescendant(origin)
          && !origin.isLocked
        ) {
          origin.vx -= fx;
          origin.vy -= fy;
        }
      }
    }
  }

  private getContainerPhysicsCircle(
    container: ParentContainerState | EmbeddedGraphContainerState
  ): { x: number; y: number; radius: number } {
    if ("graphPath" in container) {
      const origin = this.nodeMap.get(container.origin);
      if (origin) {
        return {
          x: origin.x,
          y: origin.y,
          radius: this.getEffectiveNodeRadius(origin)
        };
      }
    }
    const width = Math.max(1, container.right - container.left);
    const height = Math.max(1, container.bottom - container.top);
    return {
      x: (container.left + container.right) / 2,
      y: (container.top + container.bottom) / 2,
      radius: Math.max(width, height) / 2
    };
  }

  private isNodePartOfContainer(
    node: GraphNode,
    container: ParentContainerState | EmbeddedGraphContainerState
  ): boolean {
    if (container.memberIds.has(node.id)) return true;
    return "graphPath" in container
      && node.embeddedAncestry?.includes(container.graphPath) === true;
  }

  private applyContainerToContainerRepulsion(): void {
    const repulsion = Math.max(0, this.repulsionStrength);
    if (repulsion <= 0) return;
    const containers = [
      ...Array.from(this.parentContainers.values()),
      ...Array.from(this.embeddedGraphContainers.values())
    ];
    const influenceDistance = Math.max(36, this.nodeRadius * 4);
    for (let firstIndex = 0; firstIndex < containers.length; firstIndex++) {
      for (let secondIndex = firstIndex + 1; secondIndex < containers.length; secondIndex++) {
        const first = containers[firstIndex];
        const second = containers[secondIndex];
        if (!this.shouldContainersRepel(first, second)) continue;

        const firstCircle = this.getContainerPhysicsCircle(first);
        const secondCircle = this.getContainerPhysicsCircle(second);
        let dx = secondCircle.x - firstCircle.x;
        let dy = secondCircle.y - firstCircle.y;
        let centerDistance = Math.hypot(dx, dy);
        if (centerDistance < 0.001) {
          const angle = this.deterministicAngle(`${first.key}::${second.key}`);
          dx = Math.cos(angle);
          dy = Math.sin(angle);
          centerDistance = 1;
        }
        const boundaryDistance = centerDistance - firstCircle.radius - secondCircle.radius;
        if (boundaryDistance > influenceDistance) continue;

        const magnitude = boundaryDistance <= 0
          ? this.clamp(
              (repulsion / 20)
              * (0.35 + Math.min(1, Math.abs(boundaryDistance) / influenceDistance)),
              0,
              repulsion / 40
            )
          : this.clamp(
              (repulsion / Math.max(1, boundaryDistance))
              * (1 - boundaryDistance / influenceDistance),
              0,
              repulsion / 40
            );
        const fx = (dx / centerDistance) * magnitude;
        const fy = (dy / centerDistance) * magnitude;
        const firstOrigin = this.nodeMap.get(first.origin);
        const secondOrigin = this.nodeMap.get(second.origin);
        if (firstOrigin && !firstOrigin.isLocked) {
          firstOrigin.vx -= fx;
          firstOrigin.vy -= fy;
        }
        if (secondOrigin && !secondOrigin.isLocked) {
          secondOrigin.vx += fx;
          secondOrigin.vy += fy;
        }
      }
    }
  }

  private shouldContainersRepel(
    first: ParentContainerState | EmbeddedGraphContainerState,
    second: ParentContainerState | EmbeddedGraphContainerState
  ): boolean {
    if (first.key === second.key) return false;
    if (first.memberIds.has(second.origin) || second.memberIds.has(first.origin)) return false;
    for (const nodeId of first.memberIds) {
      if (second.memberIds.has(nodeId)) return false;
    }
    return true;
  }

  private isNodePartOfEmbeddedContainer(
    node: GraphNode,
    container: EmbeddedGraphContainerState
  ): boolean {
    return container.memberIds.has(node.id)
      || node.embeddedAncestry?.includes(container.graphPath) === true;
  }

  private syncEmbeddedGraphContainers(): void {
    for (const container of this.embeddedGraphContainers.values()) {
      const origin = this.nodeMap.get(container.origin);
      const width = this.getEmbeddedGraphViewportWidth(origin);
      const height = this.getEmbeddedGraphViewportHeight(origin);
      container.viewportWidth = width;
      container.viewportHeight = height;
      const centerX = (container.left + container.right) / 2;
      const centerY = (container.top + container.bottom) / 2;
      container.left = centerX - width / 2;
      container.right = centerX + width / 2;
      container.top = centerY - height / 2;
      container.bottom = centerY + height / 2;
    }
  }

  private getEmbeddedGraphViewportWidth(origin?: GraphNode): number {
    const radius = origin ? this.getEffectiveNodeRadius(origin) : this.nodeRadius;
    return Math.max(this.getMinimumContainerViewportSize(), radius * 2.8);
  }

  private getEmbeddedGraphViewportHeight(origin?: GraphNode): number {
    const radius = origin ? this.getEffectiveNodeRadius(origin) : this.nodeRadius;
    return Math.max(this.getMinimumContainerViewportSize(), radius * 2.8);
  }

  private getGraphLensWidth(origin?: GraphNode): number {
    const radius = origin ? this.getEffectiveNodeRadius(origin) : this.nodeRadius;
    return Math.max(220, radius * 12);
  }

  private getGraphLensHeight(origin?: GraphNode): number {
    const radius = origin ? this.getEffectiveNodeRadius(origin) : this.nodeRadius;
    return Math.max(160, radius * 8);
  }

  private getMinimumContainerViewportSize(): number {
    return Math.max(44, this.nodeRadius * 2.2);
  }

  private constrainNodeToEmbeddedGraphContainer(node: GraphNode): void {
    // Embedded graph nodes use their own raw layout space and are fitted into
    // the visible container at render time. Clamping raw positions to the small
    // viewport collapses the internal graph and makes expansions unusable.
  }

  private syncParentContainers(): void {
    const directChildrenByKey = new Map<string, Set<string>>();
    const requestByKey = new Map<string, { origin: string; linkType: string }>();

    for (const [key, request] of this.expandedParentRequests.entries()) {
      requestByKey.set(key, request);
    }

    for (const edge of this.edges) {
      if (edge.relationship !== "parent" || !edge.origin || !edge.linkType) continue;
      const key = this.buildExpandedParentRequestKey(edge.origin, edge.linkType);
      if (!requestByKey.has(key)) continue;
      const members = directChildrenByKey.get(key) ?? new Set<string>();
      members.add(edge.to);
      directChildrenByKey.set(key, members);
    }

    const nextKeys = new Set<string>();
    for (const [key, request] of requestByKey.entries()) {
      // A parent container owns only the targets discovered by this exact
      // expansion. Other badge expansions and nested parent relationships
      // retain their own layout/container ownership.
      const memberIds = new Set(directChildrenByKey.get(key) ?? []);
      const memberNodes = Array.from(memberIds)
        .map((id) => this.nodeMap.get(id))
        .filter((node): node is GraphNode => Boolean(node));
      if (memberNodes.length === 0) continue;

      nextKeys.add(key);
      const padding = Math.max(6, this.nodeRadius * 0.45);
      const minLeft = Math.min(...memberNodes.map((node) => node.x - this.getEffectiveNodeRadius(node))) - padding;
      const minTop = Math.min(...memberNodes.map((node) => node.y - this.getEffectiveNodeRadius(node))) - padding;
      const maxRight = Math.max(...memberNodes.map((node) => node.x + this.getEffectiveNodeRadius(node))) + padding;
      const maxBottom = Math.max(...memberNodes.map((node) => node.y + this.getEffectiveNodeRadius(node))) + padding;
      const minWidth = this.getMinimumContainerViewportSize();
      const minHeight = this.getMinimumContainerViewportSize();
      const desiredWidth = Math.max(minWidth, maxRight - minLeft);
      const desiredHeight = Math.max(minHeight, maxBottom - minTop);
      const centerX = (minLeft + maxRight) / 2;
      const centerY = (minTop + maxBottom) / 2;
      const desired = {
        left: centerX - desiredWidth / 2,
        top: centerY - desiredHeight / 2,
        right: centerX + desiredWidth / 2,
        bottom: centerY + desiredHeight / 2
      };
      const visual = this.activeLinkTypeVisualByProperty.get(this.normalizeLinkType(request.linkType));
      const color = this.normalizeBadgeColor(visual?.color ?? "#6e96dc");
      const existing = this.parentContainers.get(key);
      if (!existing) {
        const originNode = this.nodeMap.get(request.origin);
        const container: ParentContainerState = {
          key,
          origin: request.origin,
          linkType: request.linkType,
          memberIds,
          ...desired,
          color,
          lastOriginX: originNode?.x ?? centerX,
          lastOriginY: originNode?.y ?? centerY,
          ...this.createContainerAnchorState(originNode, desired)
        };
        if (originNode) {
          this.attachContainerToOrigin(container, originNode, desiredWidth, desiredHeight, false);
        }
        this.parentContainers.set(key, container);
        continue;
      }

      existing.memberIds = memberIds;
      existing.color = color;
      existing.origin = request.origin;
      existing.linkType = request.linkType;
      existing.left = desired.left;
      existing.right = desired.right;
      existing.top = desired.top;
      existing.bottom = desired.bottom;
    }

    for (const key of Array.from(this.parentContainers.keys())) {
      if (!nextKeys.has(key)) {
        this.parentContainers.delete(key);
      }
    }
  }

  private createContainerAnchorState(
    parent: GraphNode | undefined,
    bounds: Pick<ParentContainerState, "left" | "top" | "right" | "bottom">
  ): Pick<
    ParentContainerState,
    "anchorDirectionX" | "anchorDirectionY"
    | "anchorVelocityX" | "anchorVelocityY"
    | "collisionPressureX" | "collisionPressureY"
  > {
    const centerX = (bounds.left + bounds.right) / 2;
    const centerY = (bounds.top + bounds.bottom) / 2;
    const dx = centerX - (parent?.x ?? centerX - 1);
    const dy = centerY - (parent?.y ?? centerY);
    const length = Math.hypot(dx, dy) || 1;
    return {
      anchorDirectionX: dx / length,
      anchorDirectionY: dy / length,
      anchorVelocityX: 0,
      anchorVelocityY: 0,
      collisionPressureX: 0,
      collisionPressureY: 0
    };
  }

  private attachContainerToOrigin(
    container: ParentContainerState | EmbeddedGraphContainerState,
    parent: GraphNode,
    widthRaw: number,
    heightRaw: number,
    translateMembers = true
  ): void {
    const radius = this.getEffectiveNodeRadius(parent);
    const gap = Math.max(4, radius * 0.2);
    const width = Math.max(this.getMinimumContainerViewportSize(), widthRaw);
    const height = Math.max(this.getMinimumContainerViewportSize(), heightRaw);
    const oldCenterX = (container.left + container.right) / 2;
    const oldCenterY = (container.top + container.bottom) / 2;
    const directionLength = Math.hypot(container.anchorDirectionX, container.anchorDirectionY) || 1;
    const ux = container.anchorDirectionX / directionLength;
    const uy = container.anchorDirectionY / directionLength;
    container.anchorDirectionX = ux;
    container.anchorDirectionY = uy;
    const halfWidth = width / 2;
    const halfHeight = height / 2;
    const supportX = Math.abs(ux) > 0.0001 ? halfWidth / Math.abs(ux) : Number.POSITIVE_INFINITY;
    const supportY = Math.abs(uy) > 0.0001 ? halfHeight / Math.abs(uy) : Number.POSITIVE_INFINITY;
    const centerDistance = Math.min(supportX, supportY) + radius + gap;
    const centerX = parent.x + ux * centerDistance;
    const centerY = parent.y + uy * centerDistance;
    container.left = centerX - halfWidth;
    container.right = centerX + halfWidth;
    container.top = centerY - halfHeight;
    container.bottom = centerY + halfHeight;
    if (!translateMembers) return;
    const dx = centerX - oldCenterX;
    const dy = centerY - oldCenterY;
    const translationDeadZone = Math.max(this.getEffectiveRestVelocityThreshold(), 0.01);
    if (Math.hypot(dx, dy) < translationDeadZone) return;
    for (const nodeId of container.memberIds) {
      const node = this.nodeMap.get(nodeId);
      if (!node) continue;
      node.x += dx;
      node.y += dy;
      if (Number.isFinite(node.fx)) node.fx = Number(node.fx) + dx;
      if (Number.isFinite(node.fy)) node.fy = Number(node.fy) + dy;
    }
  }

  private attachEmbeddedContainerToOrigin(
    container: EmbeddedGraphContainerState,
    parent: GraphNode,
    widthRaw: number,
    heightRaw: number,
    translateMembers = true
  ): void {
    const width = Math.max(this.getMinimumContainerViewportSize(), widthRaw);
    const height = Math.max(this.getMinimumContainerViewportSize(), heightRaw);
    const oldCenterX = (container.left + container.right) / 2;
    const oldCenterY = (container.top + container.bottom) / 2;
    const centerX = parent.x;
    const centerY = parent.y;
    container.left = centerX - width / 2;
    container.right = centerX + width / 2;
    container.top = centerY - height / 2;
    container.bottom = centerY + height / 2;
    if (!translateMembers) return;
    const dx = centerX - oldCenterX;
    const dy = centerY - oldCenterY;
    const translationDeadZone = Math.max(this.getEffectiveRestVelocityThreshold(), 0.01);
    if (Math.hypot(dx, dy) < translationDeadZone) return;
    for (const nodeId of container.memberIds) {
      const node = this.nodeMap.get(nodeId);
      if (!node) continue;
      node.x += dx;
      node.y += dy;
      if (Number.isFinite(node.fx)) node.fx = Number(node.fx) + dx;
      if (Number.isFinite(node.fy)) node.fy = Number(node.fy) + dy;
    }
  }

  private constrainNodeToParentContainers(node: GraphNode): void {
    const memberships = Array.from(this.parentContainers.values())
      .filter((container) => container.memberIds.has(node.id));
    if (memberships.length === 0) return;

    const radius = this.getEffectiveNodeRadius(node);
    for (const container of memberships) {
      const minX = container.left + radius + 10;
      const maxX = container.right - radius - 10;
      const minY = container.top + radius + 18;
      const maxY = container.bottom - radius - 10;
      const nextX = this.clamp(node.x, minX, maxX);
      const nextY = this.clamp(node.y, minY, maxY);
      if (nextX !== node.x) node.vx = 0;
      if (nextY !== node.y) node.vy = 0;
      node.x = nextX;
      node.y = nextY;
    }
  }

  private isNodeInsideParentContainer(nodeIdRaw: string): boolean {
    const nodeId = String(nodeIdRaw ?? "").trim();
    if (!nodeId) return false;
    return Array.from(this.parentContainers.values())
      .some((container) => container.memberIds.has(nodeId));
  }

  private nodesAreSeparatedByContainerBoundary(first: GraphNode, second: GraphNode): boolean {
    const firstContainers = this.getNodeContainerKeys(first);
    const secondContainers = this.getNodeContainerKeys(second);
    if (firstContainers.size === 0 && secondContainers.size === 0) return false;
    return !Array.from(firstContainers).some((key) => secondContainers.has(key));
  }

  private getNodeContainerKeys(node: GraphNode): Set<string> {
    const keys = new Set<string>();
    for (const container of this.parentContainers.values()) {
      if (container.memberIds.has(node.id)) keys.add(`parent:${container.key}`);
    }
    for (const container of this.embeddedGraphContainers.values()) {
      if (this.isNodePartOfEmbeddedContainer(node, container)) keys.add(`embedded:${container.key}`);
    }
    return keys;
  }

  private anchorContainersToParents(): number {
    const containers = [
      ...Array.from(this.parentContainers.values()),
      ...Array.from(this.embeddedGraphContainers.values())
    ];
    const velocityDeadZone = Math.max(this.getEffectiveRestVelocityThreshold(), 0.02);
    for (const container of containers) {
      container.anchorVelocityX = 0;
      container.anchorVelocityY = 0;
      container.collisionPressureX = 0;
      container.collisionPressureY = 0;
    }
    for (const container of containers) {
      const origin = this.nodeMap.get(container.origin);
      if (!origin) continue;
      const originMovement = Math.hypot(
        origin.x - (Number.isFinite(container.lastOriginX) ? container.lastOriginX : origin.x),
        origin.y - (Number.isFinite(container.lastOriginY) ? container.lastOriginY : origin.y)
      );
      if ("graphPath" in container) {
        this.attachEmbeddedContainerToOrigin(
          container,
          origin,
          container.right - container.left,
          container.bottom - container.top,
          false
        );
      } else {
        this.attachContainerToOrigin(
          container,
          origin,
          container.right - container.left,
          container.bottom - container.top,
          originMovement >= velocityDeadZone
        );
      }
      container.lastOriginX = origin.x;
      container.lastOriginY = origin.y;
    }
    return 0;
  }

  private getEmbeddedClipContainerForNode(node: GraphNode): EmbeddedGraphContainerState | null {
    if (!node.embeddedInstanceId) return null;
    return this.embeddedGraphContainers.get(node.embeddedInstanceId) ?? null;
  }

  private getSharedEmbeddedClipContainer(first: GraphNode, second: GraphNode): EmbeddedGraphContainerState | null {
    if (!first.embeddedInstanceId || first.embeddedInstanceId !== second.embeddedInstanceId) return null;
    return this.embeddedGraphContainers.get(first.embeddedInstanceId) ?? null;
  }

  private getRenderedContainerBounds(
    container: ParentContainerState | EmbeddedGraphContainerState
  ): { left: number; top: number; right: number; bottom: number } {
    const origin = this.nodeMap.get(container.origin);
    if (!origin?.embeddedInstanceId) {
      return {
        left: container.left,
        top: container.top,
        right: container.right,
        bottom: container.bottom
      };
    }
    const outer = this.embeddedGraphContainers.get(origin.embeddedInstanceId);
    if (!outer) {
      return {
        left: container.left,
        top: container.top,
        right: container.right,
        bottom: container.bottom
      };
    }
    const transform = this.getEmbeddedContainerRenderTransform(outer);
    return {
      left: transform.targetCenterX + ((container.left - transform.sourceCenterX) * transform.scale),
      top: transform.targetCenterY + ((container.top - transform.sourceCenterY) * transform.scale),
      right: transform.targetCenterX + ((container.right - transform.sourceCenterX) * transform.scale),
      bottom: transform.targetCenterY + ((container.bottom - transform.sourceCenterY) * transform.scale)
    };
  }

  private clipToEmbeddedContainer(container: EmbeddedGraphContainerState): void {
    const bounds = this.getGraphLensBounds(container);
    const x = (bounds.left + this.camera.x) * this.camera.zoom;
    const y = (bounds.top + this.camera.y) * this.camera.zoom;
    const width = (bounds.right - bounds.left) * this.camera.zoom;
    const height = (bounds.bottom - bounds.top) * this.camera.zoom;
    if (width <= 0 || height <= 0) return;
    this.ctx.beginPath();
    this.roundRectPath(x, y, width, height, Math.max(6, 10 * this.camera.zoom));
    this.ctx.clip();
  }

  private isWorldPointInsideAnyGraphLens(
    x: number,
    y: number,
    exceptInstanceId?: string | null
  ): boolean {
    for (const container of this.embeddedGraphContainers.values()) {
      if (exceptInstanceId && container.key === exceptInstanceId) continue;
      const bounds = this.getGraphLensBounds(container);
      if (x >= bounds.left && x <= bounds.right && y >= bounds.top && y <= bounds.bottom) {
        return true;
      }
    }
    return false;
  }

  private getGraphLensCoverAlphaAtPoint(
    x: number,
    y: number,
    ownContainer?: EmbeddedGraphContainerState | null
  ): number {
    let alpha = 1;
    const visibleThroughLensAlpha = 1 - this.getGraphLensBodyOpacity();
    for (const container of this.getGraphLensesTopFirst()) {
      if (container.key === ownContainer?.key) break;
      if (ownContainer && this.isSameOrAncestorGraphLens(container, ownContainer)) continue;
      const bounds = this.getGraphLensBounds(container);
      if (x >= bounds.left && x <= bounds.right && y >= bounds.top && y <= bounds.bottom) {
        alpha *= visibleThroughLensAlpha;
      }
    }
    return this.clamp(alpha, 0, 1);
  }

  private isSameOrAncestorGraphLens(
    candidate: EmbeddedGraphContainerState,
    container: EmbeddedGraphContainerState
  ): boolean {
    if (candidate.key === container.key) return true;
    let cursor: EmbeddedGraphContainerState | undefined = container;
    while (cursor) {
      const origin = this.nodeMap.get(cursor.origin);
      const parent = origin?.embeddedInstanceId
        ? this.embeddedGraphContainers.get(origin.embeddedInstanceId)
        : undefined;
      if (!parent) return false;
      if (parent.key === candidate.key) return true;
      cursor = parent;
    }
    return false;
  }

  private findEmbeddedContainerAtScreenPosition(
    clientX: number,
    clientY: number
  ): EmbeddedGraphContainerState | null {
    const world = this.clientToWorld(clientX, clientY);
    return this.getTopGraphLensAtWorldPoint(world.x, world.y);
  }

  private findGraphLensMoveHandleAtScreenPosition(
    clientX: number,
    clientY: number
  ): EmbeddedGraphContainerState | null {
    const world = this.clientToWorld(clientX, clientY);
    const container = this.getTopGraphLensAtWorldPoint(world.x, world.y);
    if (!container) return null;
    const bounds = this.getGraphLensBounds(container);
    return this.isWorldPointInGraphLensTitleBar(world.x, world.y, bounds)
      && !this.isWorldPointInGraphLensButton(world.x, world.y, bounds)
      ? container
      : null;
  }

  private findGraphLensResizeTargetAtScreenPosition(
    clientX: number,
    clientY: number
  ): { container: EmbeddedGraphContainerState; edgeX: -1 | 0 | 1; edgeY: -1 | 0 | 1 } | null {
    const world = this.clientToWorld(clientX, clientY);
    for (const container of this.getGraphLensesTopFirst()) {
      const bounds = this.getGraphLensBounds(container);
      const hit = this.getGraphLensResizeHitMetrics();
      if (
        world.x < bounds.left - hit.side
        || world.x > bounds.right + hit.side
        || world.y < bounds.top
        || world.y > bounds.bottom + hit.bottom
      ) {
        continue;
      }
      const edge = this.getGraphLensResizeEdge(world.x, world.y, bounds);
      if (edge.edgeX !== 0 || edge.edgeY !== 0) return { container, ...edge };
      if (this.isWorldPointInsideGraphLensBounds(world.x, world.y, bounds)) return null;
    }
    return null;
  }

  private findGraphLensButtonAtScreenPosition(
    clientX: number,
    clientY: number
  ): { container: EmbeddedGraphContainerState; action: "close" | "maximize" | "fit" } | null {
    const world = this.clientToWorld(clientX, clientY);
    const container = this.getTopGraphLensAtWorldPoint(world.x, world.y);
    if (!container) return null;
    const bounds = this.getGraphLensBounds(container);
    const action = this.getGraphLensButtonAction(world.x, world.y, bounds);
    return action ? { container, action } : null;
  }

  private getGraphLensStackPath(container: EmbeddedGraphContainerState): EmbeddedGraphContainerState[] {
    const chain: EmbeddedGraphContainerState[] = [];
    const seen = new Set<string>();
    let current: EmbeddedGraphContainerState | undefined = container;
    while (current && !seen.has(current.key)) {
      seen.add(current.key);
      chain.unshift(current);
      const parentKey: string | undefined = this.nodeMap.get(current.origin)?.embeddedInstanceId;
      current = parentKey ? this.embeddedGraphContainers.get(parentKey) : undefined;
    }
    return chain;
  }

  private focusGraphLens(container: EmbeddedGraphContainerState): void {
    this.graphLensFocusOrder ??= new Map();
    this.graphLensFocusSequence = (this.graphLensFocusSequence ?? 0) + 1;
    for (const item of this.getGraphLensStackPath(container)) {
      this.graphLensFocusOrder.set(item.key, this.graphLensFocusSequence);
    }
    this.badgesDirty = true;
    this.requestRender();
  }

  /** One foreground order for frames, content, occlusion, and pointer input. */
  private getGraphLensesTopFirst(): EmbeddedGraphContainerState[] {
    const containers = Array.from(this.embeddedGraphContainers?.values() ?? []);
    const paths = new Map(containers.map((container) => [container.key, this.getGraphLensStackPath(container)]));
    return containers.sort((a, b) => {
      const first = paths.get(a.key)!;
      const second = paths.get(b.key)!;
      let index = 0;
      while (index < first.length && index < second.length && first[index].key === second[index].key) index++;
      // A child always stays above its parent, even when the parent is activated.
      if (index === first.length || index === second.length) return second.length - first.length;
      const branchA = first[index];
      const branchB = second[index];
      const focusDelta = (this.graphLensFocusOrder?.get(branchB.key) ?? 0) - (this.graphLensFocusOrder?.get(branchA.key) ?? 0);
      if (focusDelta) return focusDelta;
      const ancestryDelta = branchB.ancestry.length - branchA.ancestry.length;
      if (ancestryDelta) return ancestryDelta;
      const boundsA = this.getGraphLensBounds(branchA);
      const boundsB = this.getGraphLensBounds(branchB);
      return (boundsA.right - boundsA.left) * (boundsA.bottom - boundsA.top)
        - (boundsB.right - boundsB.left) * (boundsB.bottom - boundsB.top);
    });
  }

  private getGraphNodesInPaintOrder(): GraphNode[] {
    const lenses = this.getGraphLensesTopFirst().reverse();
    if (!lenses.length) return this.nodes;
    const ranks = new Map(lenses.map((container, index) => [container.key, index]));
    return [...this.nodes].sort((a, b) => (ranks.get(a.embeddedInstanceId ?? "") ?? -1) - (ranks.get(b.embeddedInstanceId ?? "") ?? -1));
  }

  private getTopGraphLensAtWorldPoint(x: number, y: number): EmbeddedGraphContainerState | null {
    return this.getGraphLensesTopFirst().find((container) =>
      this.isWorldPointInsideGraphLensBounds(x, y, this.getGraphLensBounds(container))
    ) ?? null;
  }

  private isWorldPointInsideGraphLensBounds(
    x: number,
    y: number,
    bounds: { left: number; top: number; right: number; bottom: number }
  ): boolean {
    return x >= bounds.left && x <= bounds.right && y >= bounds.top && y <= bounds.bottom;
  }

  private getGraphLensTitleBarHeight(): number {
    return Math.max(18 / this.camera.zoom, this.nodeRadius * 0.55);
  }

  private getGraphLensEdgeHitSize(): number {
    return Math.max(4 / this.camera.zoom, this.nodeRadius * 0.1);
  }

  private getGraphLensResizeHitMetrics(): {
    top: number;
    side: number;
    bottom: number;
    corner: number;
  } {
    const base = this.getGraphLensEdgeHitSize();
    return {
      top: base,
      side: Math.max(base, 10 / this.camera.zoom, this.nodeRadius * 0.25),
      bottom: Math.max(base, 14 / this.camera.zoom, this.nodeRadius * 0.35),
      corner: Math.max(base, 20 / this.camera.zoom, this.nodeRadius * 0.45)
    };
  }

  private isWorldPointInGraphLensTitleBar(
    x: number,
    y: number,
    bounds: { left: number; top: number; right: number; bottom: number }
  ): boolean {
    return x >= bounds.left
      && x <= bounds.right
      && y >= bounds.top
      && y <= bounds.top + this.getGraphLensTitleBarHeight();
  }

  private getGraphLensResizeEdge(
    x: number,
    y: number,
    bounds: { left: number; top: number; right: number; bottom: number }
  ): { edgeX: -1 | 0 | 1; edgeY: -1 | 0 | 1 } {
    if (this.isWorldPointInGraphLensButton(x, y, bounds)) return { edgeX: 0, edgeY: 0 };
    const hit = this.getGraphLensResizeHitMetrics();
    const nearBottom = y >= bounds.bottom - hit.bottom && y <= bounds.bottom + hit.bottom;
    const nearTop = y >= bounds.top && y <= bounds.top + hit.top;
    const nearLeft = x >= bounds.left - hit.side && x <= bounds.left + hit.side;
    const nearRight = x >= bounds.right - hit.side && x <= bounds.right + hit.side;
    const nearBottomLeft = nearBottom && x >= bounds.left - hit.corner && x <= bounds.left + hit.corner;
    const nearBottomRight = nearBottom && x >= bounds.right - hit.corner && x <= bounds.right + hit.corner;
    const edgeX: -1 | 0 | 1 = nearBottomLeft || nearLeft ? -1 : nearBottomRight || nearRight ? 1 : 0;
    const edgeY: -1 | 0 | 1 = nearBottom ? 1 : nearTop ? -1 : 0;
    return { edgeX, edgeY };
  }

  private getGraphLensResizeCursor(edgeX: -1 | 0 | 1, edgeY: -1 | 0 | 1): string {
    if (edgeX !== 0 && edgeY !== 0) {
      return edgeX === edgeY ? "nwse-resize" : "nesw-resize";
    }
    if (edgeX !== 0) return "ew-resize";
    if (edgeY !== 0) return "ns-resize";
    return "";
  }

  private setGraphCursor(cursor: string): void {
    if (this.canvas) setStyle(this.canvas, "cursor", cursor);
    if (this.badgeOverlay) setStyle(this.badgeOverlay, "cursor", cursor);
    if (this.container) setStyle(this.container, "cursor", cursor);
  }

  private updateGraphLensCursor(clientX: number, clientY: number): void {
    if (this.resizingGraphLens) {
      this.setGraphCursor(this.getGraphLensResizeCursor(
        this.lensResizeStart.edgeX as -1 | 0 | 1,
        this.lensResizeStart.edgeY as -1 | 0 | 1
      ));
      return;
    }
    if (this.movingGraphLens) {
      this.setGraphCursor("move");
      return;
    }
    if (this.panningEmbeddedContainer) {
      this.setGraphCursor("grabbing");
      return;
    }
    if (this.isPanning && this.didPan) {
      this.setGraphCursor("grabbing");
      return;
    }
    if (this.findGraphLensButtonAtScreenPosition(clientX, clientY)) {
      this.setGraphCursor("pointer");
      return;
    }
    const resizeTarget = this.findGraphLensResizeTargetAtScreenPosition(clientX, clientY);
    if (resizeTarget) {
      this.setGraphCursor(this.getGraphLensResizeCursor(resizeTarget.edgeX, resizeTarget.edgeY));
      return;
    }
    if (this.findGraphLensMoveHandleAtScreenPosition(clientX, clientY)) {
      this.setGraphCursor("move");
      return;
    }
    if (this.findActualNodeAtScreenPosition(clientX, clientY)) {
      this.setGraphCursor("pointer");
      return;
    }
    if (this.isAltPressed) {
      this.setGraphCursor("crosshair");
      return;
    }
    if (this.findEmbeddedContainerAtScreenPosition(clientX, clientY)) {
      this.setGraphCursor("grab");
      return;
    }
    this.setGraphCursor("grab");
  }

  private isWorldPointInGraphLensButton(
    x: number,
    y: number,
    bounds: { left: number; top: number; right: number; bottom: number }
  ): boolean {
    return this.getGraphLensButtonAction(x, y, bounds) !== null;
  }

  private getGraphLensButtonAction(
    x: number,
    y: number,
    bounds: { left: number; top: number; right: number; bottom: number }
  ): "close" | "maximize" | "fit" | null {
    if (!this.isWorldPointInGraphLensTitleBar(x, y, bounds)) return null;
    const buttonSize = Math.max(14 / this.camera.zoom, this.nodeRadius * 0.42);
    const gap = Math.max(4 / this.camera.zoom, this.nodeRadius * 0.12);
    const top = bounds.top + Math.max(2 / this.camera.zoom, this.nodeRadius * 0.08);
    const closeRight = bounds.right - gap;
    const closeLeft = closeRight - buttonSize;
    const maximizeRight = closeLeft - gap;
    const maximizeLeft = maximizeRight - buttonSize;
    const fitRight = maximizeLeft - gap;
    const fitLeft = fitRight - buttonSize;
    const bottom = top + buttonSize;
    if (y < top || y > bottom) return null;
    if (x >= closeLeft && x <= closeRight) return "close";
    if (x >= maximizeLeft && x <= maximizeRight) return "maximize";
    if (x >= fitLeft && x <= fitRight) return "fit";
    return null;
  }

  private getClosestPointOnRectEdge(
    point: { x: number; y: number },
    bounds: { left: number; top: number; right: number; bottom: number }
  ): { x: number; y: number } {
    const clampedX = this.clamp(point.x, bounds.left, bounds.right);
    const clampedY = this.clamp(point.y, bounds.top, bounds.bottom);
    const candidates = [
      { x: clampedX, y: bounds.top },
      { x: bounds.right, y: clampedY },
      { x: clampedX, y: bounds.bottom },
      { x: bounds.left, y: clampedY }
    ];
    const selected = candidates.sort((a, b) =>
      Math.hypot(point.x - a.x, point.y - a.y)
      - Math.hypot(point.x - b.x, point.y - b.y)
    )[0];
    const centerX = (bounds.left + bounds.right) / 2;
    const centerY = (bounds.top + bounds.bottom) / 2;
    const minOffset = Math.max(8 / this.camera.zoom, this.nodeRadius * 0.18);
    const horizontalEdge = Math.abs(selected.y - bounds.top) < 0.001 || Math.abs(selected.y - bounds.bottom) < 0.001;
    const verticalEdge = Math.abs(selected.x - bounds.left) < 0.001 || Math.abs(selected.x - bounds.right) < 0.001;
    if (Math.abs(selected.x - point.x) < 0.001 && horizontalEdge) {
      const sign = point.x <= centerX ? 1 : -1;
      selected.x = this.clamp(selected.x + (sign * minOffset), bounds.left, bounds.right);
    }
    if (Math.abs(selected.y - point.y) < 0.001 && verticalEdge) {
      const sign = point.y <= centerY ? 1 : -1;
      selected.y = this.clamp(selected.y + (sign * minOffset), bounds.top, bounds.bottom);
    }
    return selected;
  }

  private getRayRectIntersection(
    from: { x: number; y: number },
    to: { x: number; y: number },
    bounds: { left: number; top: number; right: number; bottom: number }
  ): { x: number; y: number } {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const candidates: Array<{ t: number; x: number; y: number }> = [];
    const addCandidate = (t: number): void => {
      if (!Number.isFinite(t) || t < 0 || t > 1) return;
      const x = from.x + dx * t;
      const y = from.y + dy * t;
      if (x < bounds.left - 0.001 || x > bounds.right + 0.001) return;
      if (y < bounds.top - 0.001 || y > bounds.bottom + 0.001) return;
      candidates.push({ t, x, y });
    };
    if (Math.abs(dx) > 0.0001) {
      addCandidate((bounds.left - from.x) / dx);
      addCandidate((bounds.right - from.x) / dx);
    }
    if (Math.abs(dy) > 0.0001) {
      addCandidate((bounds.top - from.y) / dy);
      addCandidate((bounds.bottom - from.y) / dy);
    }
    return candidates.sort((a, b) => a.t - b.t)[0] ?? to;
  }

  private resetEmbeddedContainerView(container: EmbeddedGraphContainerState): void {
    container.viewZoom = 1;
    container.viewPanX = 0;
    container.viewPanY = 0;
    this.notifyEmbeddedGraphLensChanged(container);
    this.requestRender();
  }

  private fitEmbeddedContainerViewToLens(container: EmbeddedGraphContainerState): void {
    container.viewZoom = 1;
    container.viewPanX = 0;
    container.viewPanY = 0;
    const contentBounds = this.getEmbeddedContainerContentBounds(container);
    if (!contentBounds) return;
    const transform = this.getEmbeddedContainerRenderTransform(container);
    container.viewPanX = -(contentBounds.centerX - transform.sourceCenterX) * transform.scale;
    container.viewPanY = -(contentBounds.centerY - transform.sourceCenterY) * transform.scale;
  }

  private setEmbeddedContainerViewportCenter(
    container: EmbeddedGraphContainerState,
    viewportCenterX: number,
    viewportCenterY: number
  ): void {
    if (!Number.isFinite(viewportCenterX) || !Number.isFinite(viewportCenterY)) return;
    const afterTransform = this.getEmbeddedContainerRenderTransform(container);
    if (!Number.isFinite(afterTransform.scale) || Math.abs(afterTransform.scale) < 0.001) {
      return;
    }
    const afterBounds = this.getGraphLensBounds(container);
    const afterLensCenterX = (afterBounds.left + afterBounds.right) / 2;
    const afterLensCenterY = (afterBounds.top + afterBounds.bottom) / 2;

    container.viewPanX = afterLensCenterX - (afterTransform.targetCenterX - (Number.isFinite(container.viewPanX) ? Number(container.viewPanX) : 0))
      - ((viewportCenterX - afterTransform.sourceCenterX) * afterTransform.scale);
    container.viewPanY = afterLensCenterY - (afterTransform.targetCenterY - (Number.isFinite(container.viewPanY) ? Number(container.viewPanY) : 0))
      - ((viewportCenterY - afterTransform.sourceCenterY) * afterTransform.scale);
  }

  private notifyEmbeddedGraphLensChanged(container: EmbeddedGraphContainerState): void {
    const context = this.getEmbeddedGraphPersistenceContext(container);
    this.menuOptions.onEmbeddedGraphExpansionChanged?.(
      context.originNodeId,
      container.graphPath,
      true,
      context.ownerGraphPath,
      this.getEmbeddedGraphLensStateForContainer(container),
      context.parentChain,
      container.linkTypeId,
      container.key,
      true
    );
  }

  private toggleGraphLensMaximized(container: EmbeddedGraphContainerState): void {
    const origin = this.nodeMap.get(container.origin);
    if (container.lensMaximized) {
      container.lensMaximized = false;
      const radius = origin ? this.getEffectiveNodeRadius(origin) : this.nodeRadius;
      container.lensWidth = Number.isFinite(container.lensRestoreWidth)
        ? Math.max(this.getMinimumContainerViewportSize(), Number(container.lensRestoreWidth))
        : this.getGraphLensWidth(origin);
      container.lensHeight = Number.isFinite(container.lensRestoreHeight)
        ? Math.max(this.getMinimumContainerViewportSize(), Number(container.lensRestoreHeight))
        : this.getGraphLensHeight(origin);
      container.lensOffsetX = Number.isFinite(container.lensRestoreOffsetX)
        ? Number(container.lensRestoreOffsetX)
        : Math.max(80, radius * 4);
      container.lensOffsetY = Number.isFinite(container.lensRestoreOffsetY)
        ? Number(container.lensRestoreOffsetY)
        : -Math.max(18, radius * 0.9);
      container.lensUserPositioned = container.lensRestoreUserPositioned === true;
      container.lensMaximized = false;
      container.lensRestoreWidth = undefined;
      container.lensRestoreHeight = undefined;
      container.lensRestoreOffsetX = undefined;
      container.lensRestoreOffsetY = undefined;
      container.lensRestoreUserPositioned = undefined;
      this.fitEmbeddedContainerViewToLens(container);
      this.notifyEmbeddedGraphLensChanged(container);
      this.requestRender();
      return;
    }
    const viewportWidth = Math.max(1, this.canvas.width / this.camera.zoom);
    const viewportHeight = Math.max(1, this.canvas.height / this.camera.zoom);
    const anchor = this.getGraphLensAnchorCenter(container, origin);
    const cameraCenterX = (this.canvas.width / 2 / this.camera.zoom) - this.camera.x;
    const cameraCenterY = (this.canvas.height / 2 / this.camera.zoom) - this.camera.y;
    const width = Math.max(this.getGraphLensWidth(origin), viewportWidth * 0.72);
    const height = Math.max(this.getGraphLensHeight(origin), viewportHeight * 0.72);
    container.lensRestoreWidth = container.lensWidth;
    container.lensRestoreHeight = container.lensHeight;
    container.lensRestoreOffsetX = container.lensOffsetX;
    container.lensRestoreOffsetY = container.lensOffsetY;
    container.lensRestoreUserPositioned = container.lensUserPositioned === true;
    container.lensWidth = width;
    container.lensHeight = height;
    container.lensOffsetX = cameraCenterX - anchor.x - (width / 2);
    container.lensOffsetY = cameraCenterY - anchor.y;
    container.lensUserPositioned = true;
    container.lensMaximized = true;
    this.fitEmbeddedContainerViewToLens(container);
    this.notifyEmbeddedGraphLensChanged(container);
    this.requestRender();
  }

  // =========================
  // RENDER
  // =========================

  private draw() {

    this.syncParentContainers();
    this.syncEmbeddedGraphContainers();
    this.layoutGraphLenses();
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.fillGraphBackground();
    this.drawParentContainers();
    this.drawGraphLenses();
    this.drawContainerNecks();
    const activePath = this.activeNodePath;
    const accent = getComputedStyle(this.container).getPropertyValue("--interactive-accent").trim() || "#6b8cff";
    const edgeHighlightedNodes = this.hoveredHighlightNodes;
    const highlightedNodes = this.getCombinedHoveredNodes();

    for (const e of this.edges) {
      if (e.relationship === "parent") continue;

      const n1 = this.nodeMap.get(e.from);
      const n2 = this.nodeMap.get(e.to);
      if (!n1 || !n2) continue;
      const edgeClipContainer = this.getSharedEmbeddedClipContainer(n1, n2);

      const geometry = this.getEdgeBoundaryGeometry(n1, n2);
      const midpointX = (geometry.firstPoint.x + geometry.secondPoint.x) / 2;
      const midpointY = (geometry.firstPoint.y + geometry.secondPoint.y) / 2;
      const edgeLensCoverAlpha = this.getGraphLensCoverAlphaAtPoint(midpointX, midpointY, edgeClipContainer);
      const sx1 = (geometry.firstPoint.x + this.camera.x) * this.camera.zoom;
      const sy1 = (geometry.firstPoint.y + this.camera.y) * this.camera.zoom;
      const sx2 = (geometry.secondPoint.x + this.camera.x) * this.camera.zoom;
      const sy2 = (geometry.secondPoint.y + this.camera.y) * this.camera.zoom;

      const childDepth = Math.max(0, Number(n2.depth ?? 0));
      const parentEdgeAlpha = Math.max(0.35, 0.9 - (childDepth * 0.1));

      const edgeHighlighted = edgeHighlightedNodes?.has(e.to) ?? false;
      const strokeColor = this.getEdgeStrokeColor(e, edgeHighlighted, parentEdgeAlpha);
      const edgeLineWidth = this.getEdgeLineWidth(e, edgeHighlighted);

      let edgeLensAlphaSaved = false;
      if (edgeLensCoverAlpha < 0.999) {
        this.ctx.save();
        this.ctx.globalAlpha *= edgeLensCoverAlpha;
        edgeLensAlphaSaved = true;
      }
      if (edgeClipContainer) {
        this.ctx.save();
        this.clipToEmbeddedContainer(edgeClipContainer);
      }

      this.drawConnection(e, sx1, sy1, sx2, sy2, strokeColor, edgeLineWidth);
      if (edgeClipContainer) {
        this.ctx.restore();
      }
      if (edgeLensAlphaSaved) {
        this.ctx.restore();
      }
    }

    // Nodes: draw foreground-lens content after the layers behind it.
    for (const n of this.getGraphNodesInPaintOrder()) {
      const nodeClipContainer = this.getEmbeddedClipContainerForNode(n);
      const renderedCenter = this.getRenderedNodeCenter(n);
      const nodeLensCoverAlpha = this.getGraphLensCoverAlphaAtPoint(renderedCenter.x, renderedCenter.y, nodeClipContainer);
      if (nodeClipContainer) {
        this.ctx.save();
        this.clipToEmbeddedContainer(nodeClipContainer);
      }
      let nodeLensAlphaSaved = false;
      if (nodeLensCoverAlpha < 0.999) {
        this.ctx.save();
        this.ctx.globalAlpha *= nodeLensCoverAlpha;
        nodeLensAlphaSaved = true;
      }

      const sx = (renderedCenter.x + this.camera.x) * this.camera.zoom;
      const sy = (renderedCenter.y + this.camera.y) * this.camera.zoom;
      const radius = this.getRenderedNodeRadius(n);
      const screenRadius = radius * this.camera.zoom;

      const groupedFill = this.nodeFillColors.get(n.id);
      const isHighlighted = highlightedNodes?.has(n.id) ?? false;
      const nodeFill = isHighlighted
        ? (groupedFill ?? (n.isBase ? "rgba(255,255,255,1)" : "rgba(240,240,240,1)"))
        : (groupedFill ?? (n.isBase ? "rgba(255,255,255,0.98)" : "rgba(225,225,225,1)"));
      const graphIcon = this.getNodeIcon(n);

      this.ctx.save();
      this.ctx.globalAlpha *= this.getNodeRenderOpacity(n);
      if (graphIcon?.kind === "text") {
        this.drawNodeIconText(graphIcon.text, sx, sy, screenRadius, nodeFill, graphIcon.replaceNodeBody === true);
      } else if (graphIcon?.kind === "image" && this.drawNodeIconImage(
        graphIcon.file,
        sx,
        sy,
        screenRadius,
        nodeFill,
        graphIcon.replaceNodeBody === true
      )) {
        // Image drawn.
      } else {
        this.ctx.beginPath();
        this.ctx.arc(sx, sy, screenRadius, 0, Math.PI * 2);
        this.ctx.fillStyle = nodeFill;
        this.ctx.fill();
      }
      this.ctx.restore();

      if (isHighlighted) {
        this.ctx.save();
        this.ctx.beginPath();
        this.ctx.arc(sx, sy, (radius + 4) * this.camera.zoom, 0, Math.PI * 2);
        this.ctx.strokeStyle = "rgba(255, 214, 102, 0.85)";
        this.ctx.lineWidth = Math.max(1.4, 1.2 * this.camera.zoom);
        this.ctx.shadowColor = "rgba(255, 214, 102, 0.45)";
        this.ctx.shadowBlur = 8;
        this.ctx.stroke();
        this.ctx.restore();
      }

      if (this.graphStore.isNodeSelected(n.id)) {
        this.ctx.save();
        this.ctx.beginPath();
        this.ctx.arc(sx, sy, (radius + 8) * this.camera.zoom, 0, Math.PI * 2);
        this.ctx.strokeStyle = "rgba(255, 214, 102, 0.95)";
        this.ctx.lineWidth = Math.max(2.5, 1.8 * this.camera.zoom);
        this.ctx.setLineDash([6, 4]);
        this.ctx.shadowColor = "rgba(255, 214, 102, 0.4)";
        this.ctx.shadowBlur = 9;
        this.ctx.stroke();
        this.ctx.setLineDash([]);
        this.ctx.restore();
      }

      if (n.isBase) {
        this.ctx.save();
        this.ctx.beginPath();
        this.ctx.arc(sx, sy, (radius + 3.5) * this.camera.zoom, 0, Math.PI * 2);
        this.ctx.strokeStyle = this.rootNodeRingColor;
        this.ctx.lineWidth = Math.max(1, 1 * this.camera.zoom);
        this.ctx.shadowColor = this.rootNodeRingColor;
        this.ctx.shadowBlur = 6;
        this.ctx.stroke();
        this.ctx.restore();
      }

      if (activePath && n.sourcePath === activePath) {
        this.ctx.save();
        this.ctx.beginPath();
        this.ctx.arc(sx, sy, (radius + 12) * this.camera.zoom, 0, Math.PI * 2);
        this.ctx.strokeStyle = this.activeNodeRingColor;
        this.ctx.lineWidth = Math.max(3, 2.2 * this.camera.zoom);
        this.ctx.shadowColor = this.activeNodeRingColor;
        this.ctx.shadowBlur = 10;
        this.ctx.stroke();
        this.ctx.restore();
      }

      if (this.nearestActiveLinkedNodeId === n.id) {
        const opacity = Math.max(0, Math.min(1, this.nearestActiveLinkedNodeOpacityPercent / 100));
        if (opacity > 0) {
          this.ctx.save();
          this.ctx.beginPath();
          this.ctx.arc(sx, sy, (radius + 10) * this.camera.zoom, 0, Math.PI * 2);
          this.ctx.strokeStyle = this.hexToRgba(this.nearestActiveLinkedNodeColor, opacity);
          this.ctx.lineWidth = Math.max(2, 1.8 * this.camera.zoom);
          this.ctx.setLineDash([4, 5]);
          this.ctx.shadowColor = this.hexToRgba(this.nearestActiveLinkedNodeColor, opacity * 0.7);
          this.ctx.shadowBlur = 6;
          this.ctx.stroke();
          this.ctx.setLineDash([]);
          this.ctx.restore();
        }
      }

      if (this.collapsePreviewNodeIds.has(n.id)) {
        this.ctx.save();
        this.ctx.beginPath();
        this.ctx.arc(sx, sy, (radius + 2) * this.camera.zoom, 0, Math.PI * 2);
        this.ctx.strokeStyle = "rgba(255, 110, 110, 0.8)";
        this.ctx.lineWidth = Math.max(1.2, 1 * this.camera.zoom);
        this.ctx.setLineDash([4, 3]);
        this.ctx.stroke();
        this.ctx.setLineDash([]);
        this.ctx.beginPath();
        this.ctx.arc(sx, sy, screenRadius, 0, Math.PI * 2);
        this.ctx.fillStyle = "rgba(255, 80, 80, 0.12)";
        this.ctx.fill();
        this.ctx.restore();
      }

      if (activePath && n.id === activePath) {
        this.ctx.save();
        this.ctx.beginPath();
        this.ctx.arc(sx, sy, (radius + 5) * this.camera.zoom, 0, Math.PI * 2);
        this.ctx.strokeStyle = accent;
        this.ctx.lineWidth = Math.max(2, 1.5 * this.camera.zoom);
        this.ctx.shadowColor = accent;
        this.ctx.shadowBlur = 8;
        this.ctx.stroke();
        this.ctx.restore();
      }
      if (nodeLensAlphaSaved) {
        this.ctx.restore();
      }
      if (nodeClipContainer) {
        this.ctx.restore();
      }
    }

    this.drawLabels();
    this.drawMarqueeSelection();
    if (!this.suppressDomOverlayRender) {
      if (!this.isDraggingNode || this.badgesDirty || this.dragBadgeRevealNodeId) {
        this.renderBadges();
      }
      this.syncPinnedNodeIcons();
      this.syncLensNodeIcons();
    }
  }

  private drawMarqueeSelection(): void {
    if (!this.marqueeSelection) return;
    const left = Math.min(this.marqueeSelection.startX, this.marqueeSelection.currentX);
    const top = Math.min(this.marqueeSelection.startY, this.marqueeSelection.currentY);
    const width = Math.abs(this.marqueeSelection.currentX - this.marqueeSelection.startX);
    const height = Math.abs(this.marqueeSelection.currentY - this.marqueeSelection.startY);

    this.ctx.save();
    this.ctx.fillStyle = "rgba(255, 214, 102, 0.12)";
    this.ctx.strokeStyle = "rgba(255, 214, 102, 0.9)";
    this.ctx.lineWidth = 1;
    this.ctx.setLineDash([6, 4]);
    this.ctx.fillRect(left, top, width, height);
    this.ctx.strokeRect(left, top, width, height);
    this.ctx.setLineDash([]);
    this.ctx.restore();
  }

  // =========================
  // ZOOM
  // =========================

  private onWheel(e: WheelEvent) {
    this.onGraphTabInteraction?.();

    e.preventDefault();

    const zoomFactor = 1.1;
    const rect = this.canvas.getBoundingClientRect();

    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    const worldX = (mouseX / this.camera.zoom) - this.camera.x;
    const worldY = (mouseY / this.camera.zoom) - this.camera.y;
    const embeddedContainer = this.findEmbeddedContainerAtScreenPosition(e.clientX, e.clientY);
    if (embeddedContainer) {
      this.focusGraphLens(embeddedContainer);
      const before = this.getEmbeddedContainerRenderTransform(embeddedContainer);
      const rawX = before.sourceCenterX + ((worldX - before.targetCenterX) / before.scale);
      const rawY = before.sourceCenterY + ((worldY - before.targetCenterY) / before.scale);
      const currentZoom = Number.isFinite(embeddedContainer.viewZoom) ? Number(embeddedContainer.viewZoom) : 1;
      embeddedContainer.viewZoom = this.clamp(
        e.deltaY < 0 ? currentZoom * zoomFactor : currentZoom / zoomFactor,
        0.1,
        80
      );
      const after = this.getEmbeddedContainerRenderTransform(embeddedContainer);
      const afterWorldX = after.targetCenterX + ((rawX - after.sourceCenterX) * after.scale);
      const afterWorldY = after.targetCenterY + ((rawY - after.sourceCenterY) * after.scale);
      embeddedContainer.viewPanX = (Number.isFinite(embeddedContainer.viewPanX) ? Number(embeddedContainer.viewPanX) : 0) + (worldX - afterWorldX);
      embeddedContainer.viewPanY = (Number.isFinite(embeddedContainer.viewPanY) ? Number(embeddedContainer.viewPanY) : 0) + (worldY - afterWorldY);
      this.notifyEmbeddedGraphLensChanged(embeddedContainer);
      this.requestRender();
      return;
    }

    if (e.deltaY < 0) {
      this.camera.zoom *= zoomFactor;
    } else {
      this.camera.zoom /= zoomFactor;
    }

    this.camera.zoom = Math.max(0.1, Math.min(5, this.camera.zoom));

    this.camera.x = (mouseX / this.camera.zoom) - worldX;
    this.camera.y = (mouseY / this.camera.zoom) - worldY;
    this.emitViewportChanged();
    this.requestRender();
  }

  // =========================
  // PAN
  // =========================

  private selectOnlyNode(nodeId: string): void {
    if (!this.graphController.selectOnly(nodeId).changed) return;
    this.badgesDirty = true;
    this.requestRender();
  }

  private toggleNodeSelection(nodeId: string): void {
    if (!this.graphController.toggleSelection(nodeId).changed) return;
    this.badgesDirty = true;
    this.requestRender();
  }

  private clearNodeSelection(): void {
    if (!this.graphController.clearSelection().changed) return;
    this.badgesDirty = true;
    this.requestRender();
  }

  selectAllNodes(): number {
    this.pendingGraphTabSelection = undefined;
    this.onGraphTabInteraction?.();
    const next = new Set(
      this.nodes
        .map((node) => String(node.id ?? "").trim())
        .filter(Boolean)
    );
    if (!this.graphController.selectAll(Array.from(next)).changed) return next.size;
    this.badgesDirty = true;
    this.requestRender();
    return next.size;
  }

  private onContextMenu(e: MouseEvent): void {
    e.preventDefault();
    e.stopPropagation();
    this.container.focus();
    this.pendingGraphTabSelection = undefined;
    this.onGraphTabInteraction?.();

    const clickedNode = this.findActualNodeAtScreenPosition(e.clientX, e.clientY);
    if (clickedNode && !this.graphStore.isNodeSelected(clickedNode.id)) {
      this.selectOnlyNode(clickedNode.id);
    }

    const selectedNodes = this.getSelectedNodes();
    const menu = new Menu();

    if (selectedNodes.length > 0) {
      if (selectedNodes.some((node) => !this.isNodePinned(node))) {
        menu.addItem((item) => {
          item
            .setTitle(selectedNodes.length === 1 ? "Pin node" : "Pin nodes")
            .onClick(() => this.pinSelectedNodes(selectedNodes));
        });
      }

      if (selectedNodes.some((node) => this.isNodePinned(node))) {
        menu.addItem((item) => {
          item
            .setTitle(selectedNodes.length === 1 ? "Unpin node" : "Unpin nodes")
            .onClick(() => this.unpinSelectedNodes(selectedNodes));
        });
      }

      if (this.menuOptions.onCopySelectedNodeLinks) {
        menu.addItem((item) => {
          item
            .setTitle(selectedNodes.length === 1 ? "Copy node link" : "Copy node links")
            .onClick(() => {
              void this.menuOptions.onCopySelectedNodeLinks?.();
            });
        });
      }

      if (this.menuOptions.onCutSelectedNodes) {
        const selection = this.getSelectedNodeCutRefs();
        menu.addItem(item => item.setTitle(selectedNodes.length === 1 ? "Cut node" : "Cut nodes")
          .setIcon("scissors")
          .setDisabled(this.menuOptions.canCutSelectedNodes?.(selection) === false)
          .onClick(() => { void this.menuOptions.onCutSelectedNodes?.(selection); }));
      }

      const nodeToOpen = clickedNode ?? (selectedNodes.length === 1 ? selectedNodes[0] : null);
      if (nodeToOpen) {
        const embeddedContainer = this.getExpandedEmbeddedContainerForOrigin(nodeToOpen.id);
        if (embeddedContainer) {
          menu.addItem((item) => {
            item
              .setTitle(embeddedContainer.interactionLocked ? "Unlock expanded graph" : "Lock expanded graph")
              .onClick(() => this.setEmbeddedGraphContainerInteractionLocked(
                embeddedContainer,
                !embeddedContainer.interactionLocked
              ));
          });
          menu.addItem((item) => {
            item
              .setTitle("Reset expanded graph view")
              .onClick(() => this.resetEmbeddedContainerView(embeddedContainer));
          });
          menu.addItem((item) => {
            item
              .setTitle("Auto-place lens")
              .onClick(() => {
                embeddedContainer.lensUserPositioned = false;
                this.layoutGraphLenses();
                this.notifyEmbeddedGraphLensChanged(embeddedContainer);
                this.requestRender();
              });
          });
        }

        menu.addItem((item) => {
          item
            .setTitle("Open node in new tab")
            .onClick(() => {
              void this.openNodeFile(nodeToOpen, true);
            });
        });
      }

      const nodeToZoom = selectedNodes.length === 1 ? selectedNodes[0] : null;
      if (
        nodeToZoom
        && this.menuOptions.onZoomIntoNode
        && this.menuOptions.isGraphNote?.(nodeToZoom.sourcePath)
      ) {
        menu.addItem((item) => {
          item
            .setTitle("Zoom into node")
            .onClick(() => {
              void this.menuOptions.onZoomIntoNode?.({
                nodeId: nodeToZoom.id,
                path: nodeToZoom.sourcePath
              });
            });
        });
      }

      const removableEmbeddedRoots = selectedNodes.filter((node) =>
        node.embeddedRoot && node.embeddedDefinitionPath
        && !this.embeddedGraphContainers.get(node.embeddedInstanceId ?? "")?.runtimeOnly
      );
      if (removableEmbeddedRoots.length > 0 && this.menuOptions.onEmbeddedRootRemoveRequested) {
        menu.addItem((item) => {
          item
            .setTitle(removableEmbeddedRoots.length === 1
              ? "Remove embedded root node"
              : "Remove embedded root nodes")
            .onClick(() => {
              for (const node of removableEmbeddedRoots) {
                void this.menuOptions.onEmbeddedRootRemoveRequested?.({
                  ownerGraphPath: node.embeddedDefinitionPath!,
                  sourcePath: node.sourcePath
                });
              }
            });
        });
      }

      if (this.menuOptions.onAddRootNodeRequested) {
        menu.addSeparator();
      }
    }

    if (this.menuOptions.onAddRootNodeRequested) {
      menu.addItem((item) => {
        item
          .setTitle("Add root node")
          .onClick(() => {
            const ownerPath = this.getEmbeddedGraphPathAtClientPosition(e.clientX, e.clientY);
            void this.menuOptions.onAddRootNodeRequested?.({ ownerPath });
          });
      });
    }

    menu.showAtMouseEvent(e);
  }

  private getSelectedNodes(): GraphNode[] {
    const nodes: GraphNode[] = [];
    for (const nodeId of this.graphStore.getSelectedNodeIds()) {
      const node = this.nodeMap.get(nodeId);
      if (node) nodes.push(node);
    }
    return nodes;
  }

  private isNodePinned(node: GraphNode): boolean {
    return Boolean(node.isPinned || this.pinnedNodePaths.has(node.id));
  }

  private pinSelectedNodes(nodes: GraphNode[]): void {
    for (const node of nodes) {
      if (this.isNodePinned(node)) continue;
      this.pinNode(node);
    }
    this.badgesDirty = true;
    this.requestRender();
  }

  private unpinSelectedNodes(nodes: GraphNode[]): void {
    let changed = false;
    for (const node of nodes) {
      if (!this.isNodePinned(node)) continue;
      this.unpinNode(node, { restartSimulation: false });
      changed = true;
    }
    if (changed) {
      this.reheatSimulation(0.3, "context menu unpin");
      this.badgesDirty = true;
      this.requestRender();
    }
  }

  private setEmbeddedGraphContainerInteractionLocked(
    container: EmbeddedGraphContainerState,
    locked: boolean
  ): void {
    container.interactionLocked = locked;
    if (locked) {
      this.lockedEmbeddedGraphContainerKeys.add(container.key);
    } else {
      this.lockedEmbeddedGraphContainerKeys.delete(container.key);
    }
    this.notifyEmbeddedGraphLensChanged(container);
    this.requestRender();
  }

  private drawParentContainers(): void {
    const containers = Array.from(this.parentContainers.values())
      .sort((a, b) => b.memberIds.size - a.memberIds.size || a.key.localeCompare(b.key));

    for (const container of containers) {
      const bounds = this.getRenderedContainerBounds(container);
      const x = (bounds.left + this.camera.x) * this.camera.zoom;
      const y = (bounds.top + this.camera.y) * this.camera.zoom;
      const width = (bounds.right - bounds.left) * this.camera.zoom;
      const height = (bounds.bottom - bounds.top) * this.camera.zoom;
      if (width <= 0 || height <= 0) continue;
      if (x > this.canvas.width || y > this.canvas.height || x + width < 0 || y + height < 0) continue;

      const radius = Math.max(6, 10 * this.camera.zoom);
      this.ctx.save();
      this.ctx.beginPath();
      this.roundRectPath(x, y, width, height, radius);
      this.ctx.fillStyle = this.hexToRgba(container.color, 0.14);
      this.ctx.fill();
      this.ctx.strokeStyle = this.hexToRgba(container.color, 0.68);
      this.ctx.lineWidth = Math.max(1.25, 1.5 * this.camera.zoom);
      this.ctx.stroke();

      if (this.camera.zoom >= 0.35) {
        const label = this.activeNodeBadgeLinkTypes.find((linkType) =>
          this.normalizeLinkType(String(linkType.property ?? "")) === this.normalizeLinkType(container.linkType)
        )?.key ?? container.linkType;
        const origin = this.nodeMap.get(container.origin);
        const fontSize = origin?.embeddedInstanceId
          ? Math.max(7, 11 * this.camera.zoom * this.getEmbeddedNodeVisualScale(origin))
          : Math.max(10, 11 * this.camera.zoom);
        this.ctx.font = `${fontSize}px sans-serif`;
        this.ctx.textAlign = "left";
        this.ctx.textBaseline = "top";
        this.ctx.fillStyle = this.hexToRgba(container.color, 0.95);
        this.ctx.fillText(String(label), x + Math.max(3, fontSize * 0.7), y + Math.max(2, fontSize * 0.45));
      }
      this.ctx.restore();
    }
  }

  private drawEmbeddedGraphContainers(): void {
    const containers = Array.from(this.embeddedGraphContainers.values())
      .sort((a, b) => (a.right - a.left) * (a.bottom - a.top) - (b.right - b.left) * (b.bottom - b.top));
    for (const container of containers) {
      const bounds = this.getRenderedContainerBounds(container);
      const x = (bounds.left + this.camera.x) * this.camera.zoom;
      const y = (bounds.top + this.camera.y) * this.camera.zoom;
      const width = (bounds.right - bounds.left) * this.camera.zoom;
      const height = (bounds.bottom - bounds.top) * this.camera.zoom;
      if (width <= 0 || height <= 0) continue;
      const radius = Math.max(6, 10 * this.camera.zoom);
      this.ctx.save();
      this.ctx.beginPath();
      this.roundRectPath(x, y, width, height, radius);
      this.ctx.fillStyle = this.hexToRgba(container.color, 0.12);
      this.ctx.fill();
      this.ctx.strokeStyle = this.hexToRgba(container.color, 0.78);
      this.ctx.lineWidth = Math.max(1.5, 2 * this.camera.zoom);
      this.ctx.stroke();
      if (container.interactionLocked) {
        this.ctx.save();
        this.ctx.beginPath();
        this.roundRectPath(x + 4, y + 4, Math.max(24, 34 * this.camera.zoom), Math.max(16, 20 * this.camera.zoom), Math.max(4, 5 * this.camera.zoom));
        this.ctx.fillStyle = this.hexToRgba(container.color, 0.18);
        this.ctx.fill();
        this.ctx.strokeStyle = this.hexToRgba(container.color, 0.5);
        this.ctx.lineWidth = Math.max(1, 1 * this.camera.zoom);
        this.ctx.stroke();
        const lockCx = x + Math.max(16, 21 * this.camera.zoom);
        const lockCy = y + Math.max(12, 14 * this.camera.zoom);
        const lockScale = Math.max(0.75, this.camera.zoom);
        this.ctx.strokeStyle = this.hexToRgba(container.color, 0.92);
        this.ctx.fillStyle = this.hexToRgba(container.color, 0.82);
        this.ctx.lineWidth = Math.max(1.2, 1.2 * this.camera.zoom);
        this.ctx.beginPath();
        this.ctx.arc(lockCx, lockCy - 2.5 * lockScale, 4.2 * lockScale, Math.PI, 0);
        this.ctx.stroke();
        this.ctx.beginPath();
        this.ctx.roundRect(lockCx - 5.5 * lockScale, lockCy - 1.5 * lockScale, 11 * lockScale, 8 * lockScale, 2 * lockScale);
        this.ctx.fill();
        this.ctx.restore();
      }
      if (this.activeNodePath && container.graphPath === this.activeNodePath) {
        this.ctx.beginPath();
        this.roundRectPath(x - 7, y - 7, width + 14, height + 14, radius + 7);
        this.ctx.strokeStyle = this.activeNodeRingColor;
        this.ctx.lineWidth = Math.max(3, 2.2 * this.camera.zoom);
        this.ctx.shadowColor = this.activeNodeRingColor;
        this.ctx.shadowBlur = 10;
        this.ctx.stroke();
      }
      if (this.graphStore.isNodeSelected(container.origin)) {
        this.ctx.beginPath();
        this.roundRectPath(x - 3, y - 3, width + 6, height + 6, radius + 3);
        this.ctx.strokeStyle = "rgba(255, 214, 102, 0.95)";
        this.ctx.lineWidth = Math.max(2, 2.2 * this.camera.zoom);
        this.ctx.setLineDash([7, 5]);
        this.ctx.stroke();
        this.ctx.setLineDash([]);
      }
      const shouldDrawTitle = this.shouldDrawNodeLabels() || this.graphStore.isNodeSelected(container.origin);
      if (shouldDrawTitle) {
        const label = container.graphPath.split("/").pop()?.replace(/\.md$/i, "") ?? container.graphPath;
        const origin = this.nodeMap.get(container.origin);
        const fontSize = origin?.embeddedInstanceId
          ? Math.max(7, 11 * this.camera.zoom * this.getEmbeddedNodeVisualScale(origin))
          : Math.max(10, 11 * this.camera.zoom);
        this.ctx.font = `${fontSize}px sans-serif`;
        this.ctx.textAlign = "left";
        this.ctx.textBaseline = "top";
        this.ctx.fillStyle = this.hexToRgba(container.color, 0.98);
        this.ctx.fillText(label, x + Math.max(3, fontSize * 0.7), y + Math.max(2, fontSize * 0.45));
      }
      this.ctx.restore();
    }
  }

  private ganttLenses = new Map<EmbeddedGraphContainerState, ReturnType<typeof renderGraphLensGantt>>();

  refreshGanttLenses() {
    if (!this.ganttLenses?.size) return;
    for (const body of this.ganttLenses.values()) body.destroy();
    this.ganttLenses.clear();
    this.requestRender();
  }

  private drawGraphLenses(): void {
    for (const [view, body] of this.ganttLenses) if (this.embeddedGraphContainers.get(view.key) !== view) {
      body.destroy();
      this.ganttLenses.delete(view);
    }
    const containers = this.getGraphLensesTopFirst().reverse();
    for (const container of containers) {
      const bounds = this.getGraphLensBounds(container);
      const x = (bounds.left + this.camera.x) * this.camera.zoom;
      const y = (bounds.top + this.camera.y) * this.camera.zoom;
      const width = (bounds.right - bounds.left) * this.camera.zoom;
      const height = (bounds.bottom - bounds.top) * this.camera.zoom;
      if (width <= 0 || height <= 0) continue;
      const colors = this.getGraphLensColors(container);
      const radius = Math.max(5, 8 * this.camera.zoom);
      this.ctx.save();
      this.ctx.beginPath();
      this.roundRectPath(x, y, width, height, radius);
      const bodyOpacity = this.getGraphLensBodyOpacity();
      this.ctx.fillStyle = this.cssColorWithAlpha(colors.fill, bodyOpacity);
      this.ctx.fill();
      this.ctx.strokeStyle = colors.border;
      this.ctx.lineWidth = Math.max(1, 1.25 * this.camera.zoom);
      this.ctx.setLineDash([6, 4]);
      this.ctx.stroke();
      this.ctx.setLineDash([]);

      const titleBarHeight = this.getGraphLensTitleBarHeight() * this.camera.zoom;
      if (container.lensView === "gantt" && this.menuOptions.lensSettings) {
        let body = this.ganttLenses.get(container);
        if (!body) {
          const origin = this.app.vault.getAbstractFileByPath(container.originSourcePath);
          const members = new Map<TFile, GraphNode>();
          for (const id of container.memberIds) {
            const node = this.nodeMap.get(id);
            if (!node || node.embeddedOrigin?.kind === "expansion") continue;
            const file = this.app.vault.getAbstractFileByPath(node.sourcePath);
            if (file instanceof TFile) members.set(file, node);
          }
          if (origin instanceof TFile) {
            body = renderGraphLensGantt(this.container, this.app, origin, this.menuOptions.lensSettings(),
              [...members.keys()], this.menuOptions.projectBadges?.() ?? this.mergeBadgeLinkTypeDefinitions(
                container.linkTypes, container.visibleLinkTypeDefinitions ?? []), (file, def, type) => {
                const node = members.get(file);
                if (!node || this.nodeMap.get(node.id) !== node || !this.ganttLenses.has(container)) return;
                if (this.menuOptions.projectBadges?.()) {
                  void this.graphController.executeBadge({ type, badgeId: this.badgeKey(node.id, this.linkTypeBadgeId(def)) });
                } else if (def.semantic === "lens") void this.toggleLensLinkType(node, def);
              }, (file, def) => {
                const node = members.get(file);
                if (!node || !this.menuOptions.projectBadges?.() || !this.menuOptions.onGraphLinkBadgeDrop) return;
                const guard = badgeCommands(this.badgeContext(node, def), {});
                if (!guard.writable) return;
                return occurrence => {
                  const peer = [...members.values()].find(n => n.sourcePath === occurrence);
                  if (!peer || peer === node) return;
                  const context = this.badgeContext(peer, def);
                  const source = badgeCommands(context, {});
                  const current = () => this.ganttLenses.get(container) === body && this.nodeMap.get(node.id) === node
                    && this.nodeMap.get(peer.id) === peer && guard.current() && source.occurrenceCurrent();
                  if (!current()) return;
                  return { id: occurrence, current, commit: () => {
                    if (current()) void this.applyBadgeSources(node, def, [context.target], current);
                  } };
                };
              });
            this.ganttLenses.set(container, body);
          }
        }
        if (body) {
          const host = body.host;
          host.style.left = x + 3 + "px";
          host.style.top = y + titleBarHeight + "px";
          host.style.width = Math.max(0, width - 6) + "px";
          host.style.height = Math.max(0, height - titleBarHeight - 8) + "px";
        }
      }
      this.ctx.beginPath();
      this.roundRectPath(x, y, width, Math.min(height, titleBarHeight), radius);
      this.ctx.fillStyle = colors.titleBar;
      this.ctx.fill();

      const buttonSize = Math.max(14, this.getGraphLensButtonSizeScreen());
      const buttonGap = Math.max(4, 4 * this.camera.zoom);
      const buttonTop = y + Math.max(2, 2 * this.camera.zoom);
      const closeRight = x + width - buttonGap;
      const closeLeft = closeRight - buttonSize;
      const maximizeRight = closeLeft - buttonGap;
      const maximizeLeft = maximizeRight - buttonSize;
      const fitRight = maximizeLeft - buttonGap;
      const fitLeft = fitRight - buttonSize;
      this.drawGraphLensButton(fitLeft, buttonTop, buttonSize, colors, "fit");
      this.drawGraphLensButton(maximizeLeft, buttonTop, buttonSize, colors, container.lensMaximized ? "restore" : "maximize");
      this.drawGraphLensButton(closeLeft, buttonTop, buttonSize, colors, "close");

      const origin = this.nodeMap.get(container.origin);
      const originCenter = origin
        ? this.getRenderedNodeCenter(origin)
        : {
          x: (container.left + container.right) / 2,
          y: (container.top + container.bottom) / 2
        };
      const compactCenterX = (originCenter.x + this.camera.x) * this.camera.zoom;
      const compactCenterY = (originCenter.y + this.camera.y) * this.camera.zoom;
      const originInsideLens = originCenter.x >= bounds.left
        && originCenter.x <= bounds.right
        && originCenter.y >= bounds.top
        && originCenter.y <= bounds.bottom;
      if (!originInsideLens) {
        const lensCenter = {
          x: (bounds.left + bounds.right) / 2,
          y: (bounds.top + bounds.bottom) / 2
        };
        const lensAnchor = this.getRayRectIntersection(originCenter, lensCenter, bounds);
        const lensAnchorX = (lensAnchor.x + this.camera.x) * this.camera.zoom;
        const lensAnchorY = (lensAnchor.y + this.camera.y) * this.camera.zoom;
        this.ctx.beginPath();
        this.ctx.moveTo(compactCenterX, compactCenterY);
        this.ctx.lineTo(lensAnchorX, lensAnchorY);
        this.ctx.strokeStyle = colors.connector;
        this.ctx.lineWidth = Math.max(0.8, 1 * this.camera.zoom);
        this.ctx.stroke();
      }

      const label = "Lens";
      const fontSize = Math.max(8, 10 * this.camera.zoom);
      this.ctx.font = `${fontSize}px sans-serif`;
      this.ctx.textAlign = "left";
      this.ctx.textBaseline = "top";
      this.ctx.fillStyle = colors.text;
      this.ctx.fillText(label, x + Math.max(4, 6 * this.camera.zoom), y + Math.max(3, 4 * this.camera.zoom));
      this.ctx.restore();
    }
  }

  private getGraphLensButtonSizeScreen(): number {
    return Math.max(14, this.getGraphLensTitleBarHeight() * this.camera.zoom - Math.max(4, 4 * this.camera.zoom));
  }

  private drawGraphLensButton(
    x: number,
    y: number,
    size: number,
    colors: ReturnType<GraphEngine["getGraphLensColors"]>,
    kind: "close" | "maximize" | "restore" | "fit"
  ): void {
    this.ctx.save();
    this.ctx.beginPath();
    this.roundRectPath(x, y, size, size, Math.max(3, size * 0.18));
    this.ctx.fillStyle = colors.buttonFill;
    this.ctx.fill();
    this.ctx.strokeStyle = colors.buttonBorder;
    this.ctx.lineWidth = Math.max(1, this.camera.zoom);
    this.ctx.stroke();
    this.ctx.strokeStyle = colors.buttonIcon;
    this.ctx.lineWidth = Math.max(1, size * 0.08);
    this.ctx.beginPath();
    if (kind === "close") {
      this.ctx.moveTo(x + size * 0.32, y + size * 0.32);
      this.ctx.lineTo(x + size * 0.68, y + size * 0.68);
      this.ctx.moveTo(x + size * 0.68, y + size * 0.32);
      this.ctx.lineTo(x + size * 0.32, y + size * 0.68);
    } else if (kind === "maximize") {
      this.ctx.rect(x + size * 0.3, y + size * 0.3, size * 0.4, size * 0.4);
    } else if (kind === "fit") {
      const left = x + size * 0.28;
      const right = x + size * 0.72;
      const top = y + size * 0.28;
      const bottom = y + size * 0.72;
      const tick = size * 0.16;
      this.ctx.moveTo(left, top + tick);
      this.ctx.lineTo(left, top);
      this.ctx.lineTo(left + tick, top);
      this.ctx.moveTo(right - tick, top);
      this.ctx.lineTo(right, top);
      this.ctx.lineTo(right, top + tick);
      this.ctx.moveTo(right, bottom - tick);
      this.ctx.lineTo(right, bottom);
      this.ctx.lineTo(right - tick, bottom);
      this.ctx.moveTo(left + tick, bottom);
      this.ctx.lineTo(left, bottom);
      this.ctx.lineTo(left, bottom - tick);
    } else {
      this.ctx.rect(x + size * 0.24, y + size * 0.36, size * 0.34, size * 0.34);
      this.ctx.moveTo(x + size * 0.38, y + size * 0.24);
      this.ctx.lineTo(x + size * 0.72, y + size * 0.24);
      this.ctx.lineTo(x + size * 0.72, y + size * 0.58);
    }
    this.ctx.stroke();
    this.ctx.restore();
  }

  private drawContainerNecks(): void {
    const containers = [
      ...Array.from(this.parentContainers.values()),
    ];
    for (const container of containers) {
      const parent = this.nodeMap.get(container.origin);
      if (!parent) continue;

      const centerX = (container.left + container.right) / 2;
      const centerY = (container.top + container.bottom) / 2;
      let directionX = centerX - parent.x;
      let directionY = centerY - parent.y;
      const directionLength = Math.hypot(directionX, directionY);
      if (directionLength < 0.001) continue;
      directionX /= directionLength;
      directionY /= directionLength;

      const halfWidth = Math.max(1, (container.right - container.left) / 2);
      const halfHeight = Math.max(1, (container.bottom - container.top) / 2);
      const hitX = Math.abs(directionX) > 0.0001
        ? halfWidth / Math.abs(directionX)
        : Number.POSITIVE_INFINITY;
      const hitY = Math.abs(directionY) > 0.0001
        ? halfHeight / Math.abs(directionY)
        : Number.POSITIVE_INFINITY;
      const hitDistance = Math.min(hitX, hitY);
      const edgeX = centerX - directionX * hitDistance;
      const edgeY = centerY - directionY * hitDistance;
      const hitsVerticalEdge = hitX <= hitY;
      const edgeTangentX = hitsVerticalEdge ? 0 : 1;
      const edgeTangentY = hitsVerticalEdge ? 1 : 0;
      const nodeTangentX = -directionY;
      const nodeTangentY = directionX;
      const parentRadius = this.getEffectiveNodeRadius(parent);
      const edgeSpan = Math.min(
        18,
        Math.max(7, (hitsVerticalEdge ? halfHeight : halfWidth) * 0.18)
      );
      const nodeSpan = Math.min(10, Math.max(4, parentRadius * 0.42));
      const parentEdgeX = parent.x + directionX * (parentRadius + 1);
      const parentEdgeY = parent.y + directionY * (parentRadius + 1);

      this.ctx.save();
      this.ctx.strokeStyle = this.hexToRgba(container.color, 0.78);
      this.ctx.lineWidth = Math.max(1.1, 1.5 * this.camera.zoom);
      this.ctx.lineCap = "round";
      for (const side of [-1, 1]) {
        const startX = (parentEdgeX + nodeTangentX * nodeSpan * side + this.camera.x) * this.camera.zoom;
        const startY = (parentEdgeY + nodeTangentY * nodeSpan * side + this.camera.y) * this.camera.zoom;
        const endX = (edgeX + edgeTangentX * edgeSpan * side + this.camera.x) * this.camera.zoom;
        const endY = (edgeY + edgeTangentY * edgeSpan * side + this.camera.y) * this.camera.zoom;
        this.ctx.beginPath();
        this.ctx.moveTo(startX, startY);
        this.ctx.lineTo(endX, endY);
        this.ctx.stroke();
      }
      this.ctx.restore();
    }
  }

  private roundRectPath(x: number, y: number, width: number, height: number, radiusRaw: number): void {
    const radius = Math.max(0, Math.min(radiusRaw, width / 2, height / 2));
    this.ctx.moveTo(x + radius, y);
    this.ctx.lineTo(x + width - radius, y);
    this.ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
    this.ctx.lineTo(x + width, y + height - radius);
    this.ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
    this.ctx.lineTo(x + radius, y + height);
    this.ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
    this.ctx.lineTo(x, y + radius);
    this.ctx.quadraticCurveTo(x, y, x + radius, y);
    this.ctx.closePath();
  }

  private getCanvasPoint(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: clientX - rect.left,
      y: clientY - rect.top
    };
  }

  private beginMarqueeSelection(e: MouseEvent): void {
    const point = this.getCanvasPoint(e.clientX, e.clientY);
    this.marqueeSelection = {
      startX: point.x,
      startY: point.y,
      currentX: point.x,
      currentY: point.y
    };
    this.graphController.clearSelection();
    this.marqueeFrozenNodeIds = new Set(this.nodes.map((node) => node.id));
    this.badgesDirty = true;
    this.requestRender();
  }

  private updateMarqueeSelection(e: MouseEvent): void {
    if (!this.marqueeSelection) return;
    const point = this.getCanvasPoint(e.clientX, e.clientY);
    this.marqueeSelection.currentX = point.x;
    this.marqueeSelection.currentY = point.y;

    const left = Math.min(this.marqueeSelection.startX, this.marqueeSelection.currentX);
    const right = Math.max(this.marqueeSelection.startX, this.marqueeSelection.currentX);
    const top = Math.min(this.marqueeSelection.startY, this.marqueeSelection.currentY);
    const bottom = Math.max(this.marqueeSelection.startY, this.marqueeSelection.currentY);
    const next = new Set<string>();

    for (const node of this.nodes) {
      const renderedCenter = this.getRenderedNodeCenter(node);
      const sx = (renderedCenter.x + this.camera.x) * this.camera.zoom;
      const sy = (renderedCenter.y + this.camera.y) * this.camera.zoom;
      if (sx >= left && sx <= right && sy >= top && sy <= bottom
        && this.isNodeInSelectableRegion(node, renderedCenter.x, renderedCenter.y)) {
        next.add(node.id);
      }
    }

    if (this.graphController.replaceSelection(Array.from(next)).changed) {
      this.badgesDirty = true;
    }
    this.requestRender();
  }

  private endMarqueeSelection(): void {
    if (!this.marqueeSelection) return;
    this.marqueeSelection = null;
    this.marqueeFrozenNodeIds.clear();
    this.badgesDirty = true;
    this.requestRender();
  }

  private captureDraggedNodeOrigins(anchorNode: GraphNode): void {
    const nodeIds = this.graphStore.isNodeSelected(anchorNode.id)
      ? [...this.graphStore.getSelectedNodeIds()]
      : [anchorNode.id];
    const excludedLensMemberIds = this.getOpenLensDescendantNodeIds(anchorNode.id);
    this.draggedNodeOriginPositions.clear();
    for (const nodeId of nodeIds) {
      if (nodeId !== anchorNode.id && excludedLensMemberIds.has(nodeId)) continue;
      const node = this.nodeMap.get(nodeId);
      if (!node) continue;
      this.draggedNodeOriginPositions.set(node.id, { x: node.x, y: node.y });
    }
  }

  private getOpenLensDescendantNodeIds(originNodeIdRaw: string): Set<string> {
    const originNodeId = String(originNodeIdRaw ?? "").trim();
    const out = new Set<string>();
    if (!originNodeId) return out;
    const queue = Array.from(this.embeddedGraphContainers.values())
      .filter((container) => container.origin === originNodeId);
    while (queue.length > 0) {
      const container = queue.shift()!;
      for (const nodeId of container.memberIds) {
        out.add(nodeId);
      }
      for (const nested of this.embeddedGraphContainers.values()) {
        if (container.memberIds.has(nested.origin)) {
          queue.push(nested);
        }
      }
    }
    return out;
  }

  private getDraggedLensDescendantNodeIds(): Set<string> {
    const out = new Set<string>();
    const ownerIds = new Set<string>();
    if (this.draggedNode) ownerIds.add(this.draggedNode.id);
    for (const nodeId of this.draggedNodeOriginPositions.keys()) {
      ownerIds.add(nodeId);
    }
    for (const ownerId of ownerIds) {
      for (const descendantId of this.getOpenLensDescendantNodeIds(ownerId)) {
        if (!ownerIds.has(descendantId)) {
          out.add(descendantId);
        }
      }
    }
    return out;
  }

  private updateDraggedNodePositions(pointerWorldX: number, pointerWorldY: number): void {
    if (!this.draggedNode) return;
    if (this.draggedNodeOriginPositions.size === 0) {
      this.captureDraggedNodeOrigins(this.draggedNode);
    }

    const draggedOrigin = this.draggedNodeOriginPositions.get(this.draggedNode.id) ?? {
      x: this.draggedNode.x,
      y: this.draggedNode.y
    };
    const target = this.getNodeWorldPointFromRenderedPoint(this.draggedNode, pointerWorldX, pointerWorldY);
    const dx = target.x - draggedOrigin.x;
    const dy = target.y - draggedOrigin.y;

    for (const [nodeId, origin] of this.draggedNodeOriginPositions.entries()) {
      const node = this.nodeMap.get(nodeId);
      if (!node) continue;
      node.x = origin.x + dx;
      node.y = origin.y + dy;
      node.vx = 0;
      node.vy = 0;
    }
  }

  private persistDraggedNodePositions(options?: { excludeNodeIds?: Set<string> }): void {
    for (const nodeId of this.draggedNodeOriginPositions.keys()) {
      if (options?.excludeNodeIds?.has(nodeId)) continue;
      const node = this.nodeMap.get(nodeId);
      if (!node) continue;
      this.emitNodePositionChanged(node, node.x, node.y, this.isNodePinned(node));
    }
  }

  private emitNodePositionChanged(node: GraphNode, x?: number, y?: number, pinned = false): void {
    if (node.stateOwnerPath && node.embeddedInstanceId && node.embeddedSourceNodeId) {
      const container = this.embeddedGraphContainers.get(node.embeddedInstanceId);
      if (!container) return;
      const centerX = (container.left + container.right) / 2;
      const centerY = (container.top + container.bottom) / 2;
      void this.menuOptions.onEmbeddedNodePositionChanged?.({
        ownerGraphPath: node.stateOwnerPath,
        instanceId: node.embeddedInstanceId,
        sourceNodeId: node.embeddedSourceNodeId,
        ...(x === undefined || y === undefined
          ? {}
          : {
              x: container.sourceCenterX + (x - centerX),
              y: container.sourceCenterY + (y - centerY)
            }),
        pinned
      });
      return;
    }
    this.onNodePositionChanged?.(node.id, x, y);
  }

  private beginPinnedNodeRepositioning(): void {
    this.repositioningPinnedNodeIds.clear();
    for (const nodeId of this.draggedNodeOriginPositions.keys()) {
      const node = this.nodeMap.get(nodeId);
      if (!node || !this.isNodePinned(node)) continue;
      this.repositioningPinnedNodeIds.add(node.id);
      node.repositioningPin = true;
      delete node.fx;
      delete node.fy;
      node.isLocked = false;
      delete node.lockX;
      delete node.lockY;
    }
  }

  private finishPinnedNodeRepositioning(options?: { persist?: boolean }): void {
    for (const nodeId of this.repositioningPinnedNodeIds) {
      const node = this.nodeMap.get(nodeId);
      if (!node) continue;
      this.pinNode(node, { persist: options?.persist !== false });
      node.repositioningPin = false;
    }
    this.repositioningPinnedNodeIds.clear();
  }

  private onMouseDown(e: MouseEvent) {
    if (e.button !== 0) return;
    this.clearNodeHoverPreview();
    this.clearTopologyUpdateFreeze();
    this.container.focus();
    if (this.freezeGraphKey === defaultFreeze)
      this.simulationFrozenByHotkey = e.altKey && !blockedShortcut(e) && !shortcutPopup(this.container.ownerDocument);
    this.pendingGraphTabSelection = undefined;
    this.onGraphTabInteraction?.();
    this.isAltPressed = e.altKey;

    this.dragPointerClient = { x: e.clientX, y: e.clientY };
    this.mouseDownScreen = { x: e.clientX, y: e.clientY };
    this.pressedNode = null;
    this.draggedNode = null;
    this.isDraggingNode = false;
    this.dragBadgeRevealNodeId = null;
    this.panningEmbeddedContainer = null;
    this.movingGraphLens = null;
    this.resizingGraphLens = null;
    this.pendingEmbeddedLensClickNodeId = null;
    this.isPanning = true;
    this.didPan = false;
    this.panStart = { x: e.clientX, y: e.clientY };
    this.cameraStart = { ...this.camera };

    const lensButtonTarget = this.findGraphLensButtonAtScreenPosition(e.clientX, e.clientY);
    if (lensButtonTarget) {
      this.focusGraphLens(lensButtonTarget.container);
      if (lensButtonTarget.action === "close") {
        this.closeEmbeddedGraph(lensButtonTarget.container.origin, lensButtonTarget.container.graphPath);
      } else if (lensButtonTarget.action === "maximize") {
        this.toggleGraphLensMaximized(lensButtonTarget.container);
      } else {
        this.fitEmbeddedContainerViewToLens(lensButtonTarget.container);
        this.notifyEmbeddedGraphLensChanged(lensButtonTarget.container);
        this.requestRender();
      }
      this.isPanning = false;
      this.didPan = true;
      return;
    }

    const lensResizeTarget = this.findGraphLensResizeTargetAtScreenPosition(e.clientX, e.clientY);
    if (lensResizeTarget) {
      this.focusGraphLens(lensResizeTarget.container);
      this.resizingGraphLens = lensResizeTarget.container;
      const transform = this.getEmbeddedContainerRenderTransform(lensResizeTarget.container);
      const bounds = this.getGraphLensBounds(lensResizeTarget.container);
      const lensCenterX = (bounds.left + bounds.right) / 2;
      const lensCenterY = (bounds.top + bounds.bottom) / 2;
      const viewportCenterX = Number.isFinite(transform.scale) && Math.abs(transform.scale) >= 0.001
        ? transform.sourceCenterX + ((lensCenterX - transform.targetCenterX) / transform.scale)
        : 0;
      const viewportCenterY = Number.isFinite(transform.scale) && Math.abs(transform.scale) >= 0.001
        ? transform.sourceCenterY + ((lensCenterY - transform.targetCenterY) / transform.scale)
        : 0;
      this.lensResizeStart = {
        width: Number(lensResizeTarget.container.lensWidth) || this.getGraphLensWidth(this.nodeMap.get(lensResizeTarget.container.origin)),
        height: Number(lensResizeTarget.container.lensHeight) || this.getGraphLensHeight(this.nodeMap.get(lensResizeTarget.container.origin)),
        offsetX: Number.isFinite(lensResizeTarget.container.lensOffsetX) ? lensResizeTarget.container.lensOffsetX : 0,
        offsetY: Number.isFinite(lensResizeTarget.container.lensOffsetY) ? lensResizeTarget.container.lensOffsetY : 0,
        edgeX: lensResizeTarget.edgeX,
        edgeY: lensResizeTarget.edgeY,
        viewportCenterX,
        viewportCenterY
      };
      this.isPanning = false;
      this.setGraphCursor(this.getGraphLensResizeCursor(lensResizeTarget.edgeX, lensResizeTarget.edgeY));
      return;
    }

    const lensMoveTarget = this.findGraphLensMoveHandleAtScreenPosition(e.clientX, e.clientY);
    if (lensMoveTarget) {
      this.focusGraphLens(lensMoveTarget);
      this.movingGraphLens = lensMoveTarget;
      this.lensMoveStart = {
        x: Number.isFinite(lensMoveTarget.lensOffsetX) ? lensMoveTarget.lensOffsetX : 0,
        y: Number.isFinite(lensMoveTarget.lensOffsetY) ? lensMoveTarget.lensOffsetY : 0
      };
      this.isPanning = false;
      this.setGraphCursor("move");
      return;
    }

    const hit = this.findActualNodeAtScreenPosition(e.clientX, e.clientY);
    if (e.altKey && !hit) {
      this.isPanning = false;
      this.didPan = true;
      this.beginMarqueeSelection(e);
      this.setGraphCursor("crosshair");
      return;
    }

    const embeddedContainer = this.findEmbeddedContainerAtScreenPosition(e.clientX, e.clientY);
    if (embeddedContainer) {
      this.focusGraphLens(embeddedContainer);
      const embeddedClickedNode = hit;
      if (embeddedClickedNode?.embeddedInstanceId === embeddedContainer.key) {
        this.pressedNode = embeddedClickedNode;
        if (e.shiftKey) {
          this.toggleNodeSelection(this.pressedNode.id);
          this.requestRender();
          this.pressedNode = null;
          this.isPanning = false;
          return;
        }
        if (!this.graphStore.isNodeSelected(this.pressedNode.id)) {
          this.selectOnlyNode(this.pressedNode.id);
        }
        this.captureDraggedNodeOrigins(this.pressedNode);
        this.pressedNode.repositioningPin = false;
        this.isPanning = false;
        this.requestRender();
        return;
      }
      this.pendingEmbeddedLensClickNodeId = embeddedClickedNode?.embeddedInstanceId === embeddedContainer.key
        ? embeddedClickedNode.id
        : null;
      this.panningEmbeddedContainer = embeddedContainer;
      this.embeddedPanStart = {
        x: Number.isFinite(embeddedContainer.viewPanX) ? Number(embeddedContainer.viewPanX) : 0,
        y: Number.isFinite(embeddedContainer.viewPanY) ? Number(embeddedContainer.viewPanY) : 0
      };
      this.isPanning = false;
      this.didPan = false;
      this.setGraphCursor("grab");
      return;
    }

    this.pressedNode = hit;
    if (this.pressedNode) {
      if (e.shiftKey) {
        this.toggleNodeSelection(this.pressedNode.id);
        this.requestRender();
        this.pressedNode = null;
        this.isPanning = false;
        return;
      }

      if (!this.graphStore.isNodeSelected(this.pressedNode.id)) {
        this.selectOnlyNode(this.pressedNode.id);
      }
      this.captureDraggedNodeOrigins(this.pressedNode);
      this.pressedNode.repositioningPin = false;
      this.isPanning = false;
      this.requestRender();
      return;
    }

    this.setGraphCursor("grab");
  }

  private onMouseMove(e: MouseEvent) {
    this.dragPointerClient = { x: e.clientX, y: e.clientY };
    this.isAltPressed = e.altKey;
    this.updateGraphLensCursor(e.clientX, e.clientY);
    if (!this.isClientPointInsideContainer(e.clientX, e.clientY)) {
      this.setDragBadgeRevealNodeId(null);
      this.clearNodeHoverPreview();
      return;
    }
    if (this.marqueeSelection) {
      this.clearNodeHoverPreview();
      this.updateMarqueeSelection(e);
      return;
    }
    if (this.panningEmbeddedContainer) {
      this.clearNodeHoverPreview();
      const dx = (e.clientX - this.panStart.x) / this.camera.zoom;
      const dy = (e.clientY - this.panStart.y) / this.camera.zoom;
      this.panningEmbeddedContainer.viewPanX = this.embeddedPanStart.x + dx;
      this.panningEmbeddedContainer.viewPanY = this.embeddedPanStart.y + dy;
      this.didPan = Math.hypot(e.clientX - this.panStart.x, e.clientY - this.panStart.y) > this.clickDragThreshold;
      this.requestRender();
      return;
    }
    if (this.movingGraphLens) {
      this.clearNodeHoverPreview();
      const dx = (e.clientX - this.panStart.x) / this.camera.zoom;
      const dy = (e.clientY - this.panStart.y) / this.camera.zoom;
      this.movingGraphLens.lensOffsetX = this.lensMoveStart.x + dx;
      this.movingGraphLens.lensOffsetY = this.lensMoveStart.y + dy;
      this.movingGraphLens.lensUserPositioned = true;
      this.didPan = Math.hypot(e.clientX - this.panStart.x, e.clientY - this.panStart.y) > this.clickDragThreshold;
      this.requestRender();
      return;
    }
    if (this.resizingGraphLens) {
      this.clearNodeHoverPreview();
      const dx = (e.clientX - this.panStart.x) / this.camera.zoom;
      const dy = (e.clientY - this.panStart.y) / this.camera.zoom;
      const minSize = this.getMinimumContainerViewportSize();
      if (this.lensResizeStart.edgeX !== 0) {
        const proposedWidth = this.lensResizeStart.width + (this.lensResizeStart.edgeX * dx);
        const newWidth = Math.max(minSize, proposedWidth);
        const consumedDx = this.lensResizeStart.edgeX === -1
          ? this.lensResizeStart.width - newWidth
          : newWidth - this.lensResizeStart.width;
        this.resizingGraphLens.lensWidth = newWidth;
        if (this.lensResizeStart.edgeX === -1) {
          this.resizingGraphLens.lensOffsetX = this.lensResizeStart.offsetX + consumedDx;
        }
      }
      if (this.lensResizeStart.edgeY !== 0) {
        const proposedHeight = this.lensResizeStart.height + (this.lensResizeStart.edgeY * dy);
        const newHeight = Math.max(minSize, proposedHeight);
        const consumedDy = this.lensResizeStart.edgeY === -1
          ? this.lensResizeStart.height - newHeight
          : newHeight - this.lensResizeStart.height;
        this.resizingGraphLens.lensHeight = newHeight;
        this.resizingGraphLens.lensOffsetY = this.lensResizeStart.offsetY + (consumedDy / 2);
      }
      this.resizingGraphLens.lensUserPositioned = true;
      this.resizingGraphLens.lensMaximized = false;
      this.setEmbeddedContainerViewportCenter(
        this.resizingGraphLens,
        this.lensResizeStart.viewportCenterX,
        this.lensResizeStart.viewportCenterY
      );
      this.didPan = Math.hypot(e.clientX - this.panStart.x, e.clientY - this.panStart.y) > this.clickDragThreshold;
      this.requestRender();
      return;
    }
    const targetEl = this.isHTMLElement(e.target)
      ? e.target.closest("[data-o3-expansion-key]") as HTMLElement | null
      : null;
    const nextHoveredExpansionKey = targetEl?.dataset?.o3ExpansionKey ?? null;
    if (nextHoveredExpansionKey !== this.hoveredExpansionKey) {
      this.hoveredExpansionKey = nextHoveredExpansionKey;
      this.refreshHoveredHighlightNodes();
      this.requestRender();
    }

    const hoveredNode = this.findNodeAtScreenPosition(e.clientX, e.clientY);
    const actualHoveredNode = this.findActualNodeAtScreenPosition(e.clientX, e.clientY);
    if (!this.isDraggingNode && !this.pressedNode && !this.isPanning) {
      this.scheduleNodeHoverPreview(actualHoveredNode, e);
    } else {
      this.clearNodeHoverPreview();
    }
    const nextHoveredDuplicateNodeIds = this.computeHoveredDuplicateNodeIds(hoveredNode);
    if (!this.areSetsEqual(nextHoveredDuplicateNodeIds, this.hoveredDuplicateNodeIds)) {
      this.hoveredDuplicateNodeIds = nextHoveredDuplicateNodeIds;
      this.requestRender();
    }

    if (this.isDraggingNode && this.draggedNode) {
      this.clearNodeHoverPreview();
      const world = this.clientToWorld(e.clientX, e.clientY);
      this.updateDraggedNodePositions(world.x, world.y);
      if (this.draggedNode.isBase) {
        this.directionLockedNodeTargets.clear();
        this.directionLayoutDirty = true;
      }
      this.updateDragBadgeRevealTarget(e.clientX, e.clientY);
      this.didPan = true;
      return;
    }

    if (this.pressedNode) {
      this.clearNodeHoverPreview();
      const dragDistance = Math.hypot(
        e.clientX - this.mouseDownScreen.x,
        e.clientY - this.mouseDownScreen.y
      );
      if (dragDistance > this.clickDragThreshold) {
        this.startSimulation();
        this.didPan = true;
        this.draggedNode = this.pressedNode;
        this.draggedNode.repositioningPin = false;
        this.beginPinnedNodeRepositioning();
        this.isDraggingNode = true;
        this.badgesDirty = true;
        const world = this.clientToWorld(e.clientX, e.clientY);
        this.updateDraggedNodePositions(world.x, world.y);
        this.updateDragBadgeRevealTarget(e.clientX, e.clientY);
        this.requestRender();
      }
      return;
    }

    if (!this.isPanning) return;

    const dx = (e.clientX - this.panStart.x) / this.camera.zoom;
    const dy = (e.clientY - this.panStart.y) / this.camera.zoom;

    const dragDistance = Math.hypot(
      e.clientX - this.panStart.x,
      e.clientY - this.panStart.y
    );
    if (dragDistance > this.clickDragThreshold) {
      this.startSimulation();
      this.didPan = true;
      this.setGraphCursor("grabbing");
    }

    this.camera.x = this.cameraStart.x + dx;
    this.camera.y = this.cameraStart.y + dy;
    this.emitViewportChanged();
    this.requestRender();
  }

  private onMouseUp(e: MouseEvent) {
    if (this.dragHoldTimer !== null) {
      window.clearTimeout(this.dragHoldTimer);
      this.dragHoldTimer = null;
    }
    const wasPanningEmbeddedContainer = this.panningEmbeddedContainer !== null;
    const wasMovingGraphLens = this.movingGraphLens !== null;
    const wasResizingGraphLens = this.resizingGraphLens !== null;
    const pannedEmbeddedContainer = this.panningEmbeddedContainer;
    const movedGraphLens = this.movingGraphLens;
    const resizedGraphLens = this.resizingGraphLens;
    this.panningEmbeddedContainer = null;
    this.movingGraphLens = null;
    this.resizingGraphLens = null;
    this.updateGraphLensCursor(e.clientX, e.clientY);

    if (e.button === 0) {
      if (wasPanningEmbeddedContainer || wasMovingGraphLens || wasResizingGraphLens) {
        if (wasPanningEmbeddedContainer && this.didPan && pannedEmbeddedContainer) {
          this.notifyEmbeddedGraphLensChanged(pannedEmbeddedContainer);
        }
        if (wasMovingGraphLens && this.didPan && movedGraphLens) {
          this.notifyEmbeddedGraphLensChanged(movedGraphLens);
        }
        if (wasResizingGraphLens && this.didPan && resizedGraphLens) {
          this.notifyEmbeddedGraphLensChanged(resizedGraphLens);
        }
        if (
          wasPanningEmbeddedContainer
          && !this.didPan
          && this.pendingEmbeddedLensClickNodeId
          && this.nodeMap.has(this.pendingEmbeddedLensClickNodeId)
        ) {
          if (e.shiftKey) {
            this.toggleNodeSelection(this.pendingEmbeddedLensClickNodeId);
          } else {
            this.selectOnlyNode(this.pendingEmbeddedLensClickNodeId);
          }
        } else if (wasPanningEmbeddedContainer && !this.didPan) {
          this.clearNodeSelection();
        }
      } else if (this.isDraggingNode) {
        const dragged = this.draggedNode;
        if (dragged) {
          const badgeDropTarget = this.findBadgeDropTargetAtClientPosition(e.clientX, e.clientY, dragged.id);
          const lensBodyDropTarget = badgeDropTarget
            ? null
            : this.findLensBodyDropTargetAtScreenPosition(e.clientX, e.clientY, dragged.id);
          if (badgeDropTarget || lensBodyDropTarget) {
            void this.applyNodeDropToBadge(dragged, badgeDropTarget ?? lensBodyDropTarget!, e.altKey);
          } else {
            this.persistDraggedNodePositions({ excludeNodeIds: this.repositioningPinnedNodeIds });
          }
          this.finishPinnedNodeRepositioning();
          if (dragged.isBase) {
            this.directionLockedNodeTargets.clear();
          }
          this.directionLayoutDirty = true;
          dragged.repositioningPin = false;
        }
        this.isDraggingNode = false;
        this.draggedNode = null;
        this.draggedNodeOriginPositions.clear();
        this.setDragBadgeRevealNodeId(null);
        this.repositioningPinnedNodeIds.clear();
        this.badgesDirty = true;
      } else if (this.marqueeSelection) {
        this.endMarqueeSelection();
      } else if (this.pressedNode && !this.didPan) {
        this.selectOnlyNode(this.pressedNode.id);
      } else if (this.isPanning && !this.didPan) {
        const clickedNode = this.findActualNodeAtScreenPosition(e.clientX, e.clientY);
        if (clickedNode) {
          this.selectOnlyNode(clickedNode.id);
        } else {
          this.clearNodeSelection();
        }
      }
    }

    const wasPanning = this.isPanning;
    const didPan = this.didPan;
    this.isPanning = false;
    if (this.pressedNode) {
      this.pressedNode.repositioningPin = false;
    }
    if (!this.isDraggingNode) {
      this.draggedNodeOriginPositions.clear();
      this.repositioningPinnedNodeIds.clear();
    }
    this.pressedNode = null;
    this.pendingEmbeddedLensClickNodeId = null;
    this.isAltPressed = e.altKey;
    this.dragPointerClient = { x: 0, y: 0 };
    if (!this.marqueeSelection) {
      this.marqueeFrozenNodeIds.clear();
    }
    if (wasPanning && didPan) {
      this.emitViewportChanged({ isFinal: true });
    }
    if (this.badgeOverlay) {
      this.badgeOverlay.draggable = false;
    }
  }

  private onDoubleClick(e: MouseEvent): void {
    if (e.button !== 0) return;
    const node = this.findActualNodeAtScreenPosition(e.clientX, e.clientY);
    if (!node) return;
    this.selectOnlyNode(node.id);
    void this.openNodeFile(node);
  }

  private onNativeDragStart(e: DragEvent): void {
    const transfer = e.dataTransfer;
    if (!transfer) {
      e.preventDefault();
      return;
    }

    const node = this.findActualNodeAtScreenPosition(e.clientX, e.clientY);
    if (!node) {
      e.preventDefault();
      return;
    }

    if (!this.graphStore.isNodeSelected(node.id)) {
      this.selectOnlyNode(node.id);
    }
    this.captureDraggedNodeOrigins(node);

    const refs = this.getDraggedGraphNodeMutationRefs(node);
    if (refs.length === 0) {
      e.preventDefault();
      return;
    }

    const paths = refs.map((ref) => ref.path);
    const markdownLinks = paths.map((path) => this.pathToWikiLink(path)).join("\n");
    transfer.effectAllowed = "copyMove";
    transfer.setData("application/x-o3-graph-node-paths", JSON.stringify(paths));
    transfer.setData("text/markdown", markdownLinks);
    transfer.setData("text/plain", markdownLinks);
    this.startObsidianFileDrag(e, paths);
    this.setTransparentDragImage(transfer);

    if (this.dragHoldTimer !== null) {
      window.clearTimeout(this.dragHoldTimer);
      this.dragHoldTimer = null;
    }
    this.nativeGraphDragActive = true;
    this.nativeGraphDropHandled = false;
    this.lastNativeDragClient = { x: e.clientX, y: e.clientY };
    this.draggedNode = node;
    this.isDraggingNode = true;
    this.isPanning = false;
    this.didPan = true;
    this.badgesDirty = true;
    this.requestRender();
  }

  private onNativeDragOver(e: DragEvent): void {
    if (!this.nativeGraphDragActive || !this.draggedNode) return;
    this.lastNativeDragClient = { x: e.clientX, y: e.clientY };
    if (!this.isClientPointInsideContainer(e.clientX, e.clientY)) return;
    e.preventDefault();
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = "move";
    }
    const world = this.clientToWorld(e.clientX, e.clientY);
    this.updateDraggedNodePositions(world.x, world.y);
    this.requestRender();
  }

  private onNativeDrop(e: DragEvent): void {
    if (!this.nativeGraphDragActive) return;
    if (!this.isClientPointInsideContainer(e.clientX, e.clientY)) return;
    e.preventDefault();
    this.nativeGraphDropHandled = true;
    this.finishNativeGraphDrag(true);
  }

  private onNativeDragEnd(e: DragEvent): void {
    if (this.nativeGraphDragActive) {
      this.lastNativeDragClient = { x: e.clientX, y: e.clientY };
      const keepGraphPosition = this.nativeGraphDropHandled || this.isClientPointInsideContainer(e.clientX, e.clientY);
      this.finishNativeGraphDrag(keepGraphPosition);
      return;
    }

    if (this.dragHoldTimer !== null) {
      window.clearTimeout(this.dragHoldTimer);
      this.dragHoldTimer = null;
    }
    if (this.badgeOverlay) {
      this.badgeOverlay.draggable = false;
    }

    const dragged = this.draggedNode;
    if (this.isDraggingNode && dragged) {
      this.persistDraggedNodePositions({ excludeNodeIds: this.repositioningPinnedNodeIds });
      this.finishPinnedNodeRepositioning();
      dragged.repositioningPin = false;
    }

    this.isDraggingNode = false;
    this.draggedNode = null;
    this.draggedNodeOriginPositions.clear();
    this.setDragBadgeRevealNodeId(null);
    this.repositioningPinnedNodeIds.clear();
    if (this.pressedNode) {
      this.pressedNode.repositioningPin = false;
    }
    this.pressedNode = null;
    this.isPanning = false;
    this.didPan = false;
    this.dragPointerClient = { x: 0, y: 0 };
    this.marqueeFrozenNodeIds.clear();
    this.isAltPressed = e.altKey;
    this.badgesDirty = true;
    this.requestRender();
  }

  private finishNativeGraphDrag(keepGraphPosition: boolean): void {
    if (this.dragHoldTimer !== null) {
      window.clearTimeout(this.dragHoldTimer);
      this.dragHoldTimer = null;
    }
    if (keepGraphPosition) {
      this.persistDraggedNodePositions({ excludeNodeIds: this.repositioningPinnedNodeIds });
      this.finishPinnedNodeRepositioning();
    } else {
      this.restoreDraggedNodeOriginPositions();
      this.finishPinnedNodeRepositioning({ persist: false });
    }
    this.nativeGraphDragActive = false;
    this.nativeGraphDropHandled = false;
    this.lastNativeDragClient = null;
    this.isDraggingNode = false;
    this.draggedNode = null;
    this.draggedNodeOriginPositions.clear();
    this.setDragBadgeRevealNodeId(null);
    this.repositioningPinnedNodeIds.clear();
    if (this.pressedNode) {
      this.pressedNode.repositioningPin = false;
    }
    this.pressedNode = null;
    this.isPanning = false;
    this.didPan = false;
    this.dragPointerClient = { x: 0, y: 0 };
    this.marqueeFrozenNodeIds.clear();
    this.badgesDirty = true;
    this.requestRender();
  }

  private startObsidianFileDrag(event: DragEvent, paths: string[]): void {
    const dragManager = (this.app as unknown as {
      dragManager?: {
        dragFile?: (event: DragEvent, file: TFile) => unknown;
        dragFiles?: (event: DragEvent, files: TFile[]) => unknown;
        onDragStart?: (event: DragEvent, dragData: unknown) => void;
      };
    }).dragManager;
    if (!dragManager?.onDragStart) return;

    const files = paths
      .map((path) => this.app.vault.getAbstractFileByPath(path))
      .filter((file): file is TFile => file instanceof TFile);
    if (files.length === 0) return;

    try {
      const dragData = files.length > 1 && dragManager.dragFiles
        ? dragManager.dragFiles(event, files)
        : dragManager.dragFile?.(event, files[0]);
      if (dragData !== undefined) {
        dragManager.onDragStart(event, dragData);
      }
    } catch {
      if (this.debugEnabled) {
        console.warn("[GraphEngine] Obsidian drag manager failed.");
      }
    }
  }

  private shouldRenderEdgeDashed(edge: Edge): boolean {
    if (edge.mode === "visible") return this.visibleLinkTypeLineStyle === "dashed";
    if (edge.mode === "overlay") return true;
    if (edge.relationship === "parent") return false;
    return this.discoveredLinkLineStyle === "dashed";
  }

  private setTransparentDragImage(transfer: DataTransfer): void {
    try {
      const image = this.getTransparentDragImage();
      transfer.setDragImage(image, 0, 0);
    } catch {
      if (this.debugEnabled) {
        console.warn("[GraphEngine] Failed to set transparent drag image.");
      }
    }
  }

  private getTransparentDragImage(): HTMLElement {
    if (this.transparentDragImage) return this.transparentDragImage;
    const image = this.createElement("div");
    setStyle(image, "position", "fixed");
    setStyle(image, "left", "-10000px");
    setStyle(image, "top", "-10000px");
    setStyle(image, "width", "1px");
    setStyle(image, "height", "1px");
    setStyle(image, "opacity", "0");
    setStyle(image, "pointerEvents", "none");
    document.body.appendChild(image);
    this.transparentDragImage = image;
    return image;
  }

  private restoreDraggedNodeOriginPositions(): void {
    for (const [nodeId, origin] of this.draggedNodeOriginPositions.entries()) {
      const node = this.nodeMap.get(nodeId);
      if (!node) continue;
      node.x = origin.x;
      node.y = origin.y;
      node.vx = 0;
      node.vy = 0;
    }
  }

  private isClientPointInsideContainer(clientX: number, clientY: number): boolean {
    const rect = this.container.getBoundingClientRect();
    return clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom;
  }

  private pathToWikiLink(path: string): string {
    const normalized = String(path ?? "").trim().replace(/\\/g, "/").replace(/\.md$/i, "");
    return normalized ? `[[${normalized}]]` : "";
  }

  private pathToHoverLinkText(path: string): string {
    return String(path ?? "").trim().replace(/\\/g, "/").replace(/\.md$/i, "");
  }

  private scheduleNodeHoverPreview(node: GraphNode | null, event: MouseEvent): void {
    const nodeId = node?.id ?? null;
    if (!nodeId) {
      this.clearNodeHoverPreview();
      return;
    }

    if (this.hoverPreviewTriggeredNodeId === nodeId) {
      this.positionHoverPreviewTarget(event.clientX, event.clientY);
      return;
    }

    if (this.hoverPreviewNodeId === nodeId && this.hoverPreviewTimer !== null) {
      this.positionHoverPreviewTarget(event.clientX, event.clientY);
      return;
    }

    this.clearNodeHoverPreview();
    this.hoverPreviewNodeId = nodeId;
    this.positionHoverPreviewTarget(event.clientX, event.clientY);
    const clientX = event.clientX;
    const clientY = event.clientY;
    this.hoverPreviewTimer = window.setTimeout(() => {
      this.hoverPreviewTimer = null;
      const currentNode = this.nodeMap.get(nodeId);
      const hoveredNode = this.findActualNodeAtScreenPosition(clientX, clientY);
      if (!currentNode || hoveredNode?.id !== nodeId) {
        this.clearNodeHoverPreview();
        return;
      }
      this.triggerNodeHoverPreview(currentNode, event);
    }, this.hoverPreviewDelayMs);
  }

  private clearNodeHoverPreview(): void {
    if (this.hoverPreviewTimer !== null) {
      window.clearTimeout(this.hoverPreviewTimer);
      this.hoverPreviewTimer = null;
    }
    this.hoverPreviewNodeId = null;
    this.hoverPreviewTriggeredNodeId = null;
  }

  private positionHoverPreviewTarget(clientX: number, clientY: number): void {
    if (!this.hoverPreviewTargetEl) return;
    const rect = this.container.getBoundingClientRect();
    setStyle(this.hoverPreviewTargetEl, "left", `${Math.max(0, clientX - rect.left)}px`);
    setStyle(this.hoverPreviewTargetEl, "top", `${Math.max(0, clientY - rect.top)}px`);
  }

  private triggerNodeHoverPreview(node: GraphNode, event: MouseEvent): void {
    const targetEl = this.hoverPreviewTargetEl ?? this.canvas;
    const hoverParent = this.menuOptions.hoverParent;
    if (!hoverParent || !targetEl) return;
    const ref = this.getGraphNodeMutationRef(node);
    const linktext = this.pathToHoverLinkText(ref?.path ?? node.sourcePath);
    if (!linktext) return;
    this.hoverPreviewTriggeredNodeId = node.id;
    this.app.workspace.trigger("hover-link", {
      event,
      source: "o3-graph-view",
      hoverParent,
      targetEl,
      linktext,
      sourcePath: this.menuOptions.hoverSourcePath?.() ?? ""
    });
  }


  private findBadgeDropTargetAtClientPosition(
    clientX: number,
    clientY: number,
    draggedNodeId: string,
  ): BadgeDropTarget | null {
    const element = document.elementFromPoint(clientX, clientY);
    let badgeElement = this.isHTMLElement(element)
      ? element.closest("[data-o3-expansion-key]") as HTMLElement | null
      : null;
    if (!badgeElement) {
      badgeElement = this.findNearestBadgeElementAtClientPosition(clientX, clientY);
    }
    const expansionKey = badgeElement?.dataset.o3ExpansionKey;
    if (!expansionKey) return null;

    const retained = this.retainedBadges?.get(expansionKey);
    if (retained) {
      const { node, definition, anchor, badgeEl } = retained;
      if ((badgeElement !== anchor && badgeElement !== badgeEl) || node.id === draggedNodeId
        || this.nodeMap.get(node.id) !== node || !this.shouldShowNodeBadges(node)) return null;
      return { nodeId: node.id, linkType: this.linkTypeBadgeId(definition) };
    }
    return null;
  }

  private findLensBodyDropTargetAtScreenPosition(
    clientX: number,
    clientY: number,
    draggedNodeId: string
  ): BadgeDropTarget | null {
    const container = this.findEmbeddedContainerAtScreenPosition(clientX, clientY);
    if (!container?.runtimeOnly) return null;
    const world = this.clientToWorld(clientX, clientY);
    const bounds = this.getGraphLensBounds(container);
    if (
      this.isWorldPointInGraphLensTitleBar(world.x, world.y, bounds)
      || this.isWorldPointInGraphLensButton(world.x, world.y, bounds)
    ) return null;
    const id = container.linkTypeId;
    if (!id || container.origin === draggedNodeId || container.memberIds.has(draggedNodeId)
      || this.nodeMap.get(draggedNodeId)?.embeddedInstanceId === container.key) return null;
    // A scoped viewport lists child definitions. Resolve its defining Lens on the owner.
    return { nodeId: container.origin, linkType: id, lensBody: container };
  }

  private updateDragBadgeRevealTarget(clientX: number, clientY: number): void {
    if (!this.isDraggingNode || !this.draggedNode) {
      this.setDragBadgeRevealNodeId(null);
      return;
    }
    this.setDragBadgeRevealNodeId(this.resolveDragBadgeRevealNodeId(clientX, clientY, this.draggedNode.id));
  }

  private setDragBadgeRevealNodeId(nodeId: string | null): void {
    const normalized = String(nodeId ?? "").trim() || null;
    if (normalized === this.dragBadgeRevealNodeId) return;
    this.dragBadgeRevealNodeId = normalized;
    this.badgesDirty = true;
    this.requestRender();
  }

  private resolveDragBadgeRevealNodeId(clientX: number, clientY: number, draggedNodeId: string): string | null {
    const badgeDropTarget = this.findBadgeDropTargetAtClientPosition(clientX, clientY, draggedNodeId);
    if (badgeDropTarget?.nodeId) return badgeDropTarget.nodeId;

    const excluded = this.getDraggedNodeIdSet(draggedNodeId);
    const hoveredNode = this.findActualNodeAtScreenPosition(clientX, clientY, excluded);
    if (hoveredNode && !excluded.has(hoveredNode.id)) return hoveredNode.id;
    if (
      this.dragBadgeRevealNodeId
      && !excluded.has(this.dragBadgeRevealNodeId)
      && this.isClientPointInNodeBadgeRevealZone(this.dragBadgeRevealNodeId, clientX, clientY)
    ) {
      return this.dragBadgeRevealNodeId;
    }

    return null;
  }

  private getDraggedNodeIdSet(draggedNodeId: string): Set<string> {
    const out = new Set<string>([draggedNodeId]);
    for (const nodeId of this.draggedNodeOriginPositions.keys()) {
      out.add(nodeId);
    }
    if (this.graphStore.isNodeSelected(draggedNodeId)) {
      for (const nodeId of this.graphStore.getSelectedNodeIds()) {
        out.add(nodeId);
      }
    }
    return out;
  }

  private isClientPointInNodeBadgeRevealZone(nodeId: string, clientX: number, clientY: number): boolean {
    const node = this.nodeMap.get(nodeId);
    if (!node || node.id === this.draggedNode?.id) return false;

    const rect = this.canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const { sx, sy, radius } = this.badgeNodeGeometry(node);
    if (Math.hypot(x - sx, y - sy) <= Math.max(80, radius + 72)) return true;

    if (!this.badgeOverlay) return false;
    for (const element of Array.from(this.badgeOverlay.querySelectorAll<HTMLElement>("[data-o3-expansion-key]"))) {
      const expansionKey = element.dataset.o3ExpansionKey ?? "";
      if (!expansionKey.startsWith(`${nodeId}::`)) continue;
      const badgeRect = element.getBoundingClientRect();
      if (!badgeRect.width || !badgeRect.height) continue;
      // Preserve the reveal across the gap to a displaced group or compact strip.
      const dx = badgeRect.left + badgeRect.width / 2 - rect.left - sx;
      const dy = badgeRect.top + badgeRect.height / 2 - rect.top - sy;
      const t = Math.min(1, Math.max(0, ((x - sx) * dx + (y - sy) * dy) / (dx * dx + dy * dy || 1)));
      if (Math.hypot(x - sx - t * dx, y - sy - t * dy) <= 16) return true;
      if (
        clientX >= badgeRect.left - 16
        && clientX <= badgeRect.right + 16
        && clientY >= badgeRect.top - 16
        && clientY <= badgeRect.bottom + 16
      ) {
        return true;
      }
    }
    return false;
  }

  private findNearestBadgeElementAtClientPosition(clientX: number, clientY: number): HTMLElement | null {
    if (!this.badgeOverlay) return null;
    let best: HTMLElement | null = null;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const element of Array.from(this.badgeOverlay.querySelectorAll<HTMLElement>("[data-o3-expansion-key]"))) {
      const rect = element.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;
      const within =
        clientX >= rect.left - 8 &&
        clientX <= rect.right + 8 &&
        clientY >= rect.top - 8 &&
        clientY <= rect.bottom + 8;
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const distance = Math.hypot(clientX - cx, clientY - cy);
      if (!within) continue;
      const strip = this.badgeStrips?.get(this.retainedBadges.get(element.dataset.o3ExpansionKey ?? "")?.node.id ?? "");
      if (strip) {
        const clip = strip.getBoundingClientRect();
        if (clientX < clip.left || clientX > clip.right || clientY < clip.top || clientY > clip.bottom) continue;
      }
      if (distance >= bestDistance) continue;
      bestDistance = distance;
      best = element;
    }
    return best;
  }

  private badgeContext(node: GraphNode, definition: O3LinkType): BadgeContext {
    const target = this.getGraphNodeMutationRef(node) ?? { nodeId: node.id, path: node.sourcePath };
    const file = (path: string) => {
      const entry = this.app.vault.getAbstractFileByPath(path);
      return entry instanceof TFile ? entry : undefined;
    };
    return {
      target, definition, file,
      fresh: d => new O3LinkType(d.file, this.app.metadataCache.getFileCache(d.file)?.frontmatter,
        this.menuOptions.linkTypePropertyKeys),
      lookup: () => {
        const live = this.nodeMap.get(target.nodeId);
        if (!live || this.destroyed) return;
        const anchor = this.resolveFileForGraphNode(live);
        if (!anchor) return;
        const ancestors: BadgeOccurrence["ancestors"] = [];
        let child = live;
        while (child.embeddedInstanceId) {
          const instance = child.embeddedInstanceId;
          const container = this.embeddedGraphContainers.get(instance);
          if (!container || ancestors.some(a => a.instance === instance)) return;
          const origin = this.nodeMap.get(container.origin);
          if (!origin && !container.linkTypeId && !container.origin) {
            ancestors.push({ instance, path: container.graphPath });
            break;
          }
          if (!origin) return;
          const lens = this.openingLens(container);
          if (container.linkTypeId && !lens) return;
          ancestors.push({ instance, path: origin.sourcePath, definition: lens,
            properties: [...(child.relationshipProperties ?? [])] });
          child = origin;
        }
        return { anchor, ancestors, owner: this.menuOptions.getMembershipOwnerPath?.(),
          definitions: this.getPersistableBadgeLinkTypesForNode(live) };
      }
    };
  }

  private startBadgeGesture(node: GraphNode, definition: O3LinkType, event: PointerEvent, el: HTMLElement, click: () => void) {
    if (!this.menuOptions.onGraphLinkBadgeDrop) return false;
    const context = this.badgeContext(node, definition);
    const guard = badgeCommands(context, {});
    if (!guard.writable) return false;
    const key = this.badgeKey(node.id, this.linkTypeBadgeId(definition));
    const live = () => this.retainedBadges.get(key)?.badgeEl === el
      && this.nodeMap.get(node.id) === node && guard.current();
    this.cancelBadgeGesture?.();
    this.cancelBadgeGesture = beginBadgeGesture(event, el, definition.key, e => {
      const surface = el.ownerDocument.elementFromPoint(e.clientX, e.clientY);
      if (surface !== this.canvas && surface !== this.badgeOverlay) return;
      const other = this.findActualNodeAtScreenPosition(e.clientX, e.clientY);
      if (!other) return;
      const peer = this.badgeContext(other, definition);
      if (peer.target.path === context.target.path) return;
      const { occurrenceCurrent } = badgeCommands(peer, {});
      const current = () => this.nodeMap.get(other.id) === other && occurrenceCurrent();
      if (!current() || !live()) return;
      return {
        id: other.id, current,
        commit: () => {
          if (live() && current()) void this.applyBadgeSources(node, definition, [peer.target],
            () => this.nodeMap.get(node.id) === node && guard.current() && current());
        },
        highlight: () => {
          const center = this.getRenderedNodeCenter(other);
          const radius = Math.max(8, this.getRenderedNodeRadius(other) * this.camera.zoom);
          const mark = this.badgeOverlay.createDiv("ng-badge-node-highlight");
          setStyle(mark, "left", (center.x + this.camera.x) * this.camera.zoom - radius + "px");
          setStyle(mark, "top", (center.y + this.camera.y) * this.camera.zoom - radius + "px");
          setStyle(mark, "width", 2 * radius + "px");
          setStyle(mark, "height", 2 * radius + "px");
          return () => mark.remove();
        }
      };
    }, () => { if (live()) click(); }, () => {
      this.cancelBadgeGesture = undefined;
      this.badgesDirty = true;
      this.requestRender();
    });
    return true;
  }

  private async applyNodeDropToBadge(
    draggedNode: GraphNode,
    target: BadgeDropTarget,
    _altKey: boolean,
  ): Promise<void> {
    const targetNode = this.nodeMap.get(target.nodeId);
    if (!targetNode) return;

    const targetRef = this.getGraphNodeMutationRef(targetNode);
    const sourceRefs = this.getDraggedGraphNodeMutationRefs(draggedNode)
      .filter((source) => source.path !== targetRef?.path);
    if (!targetRef || sourceRefs.length === 0) return;

    const body = target.lensBody;
    if (body) {
      const id = target.linkType;
      const lens = resolveBadgeDefinition(this.getPersistableBadgeLinkTypesForNode(targetNode), id);
      if (lens?.semantic !== "lens" || lens.definitionId !== id) return;
      const owner = body.persistenceOwnerPath;
      const sources = sourceRefs.map(ref => this.nodeMap.get(ref.nodeId));
      const current = () => this.embeddedGraphContainers.get(body.key) === body
        && body.origin === target.nodeId && body.originSourcePath === targetRef.path
        && body.persistenceOwnerPath === owner && body.linkTypeId === id
        && this.nodeMap.get(target.nodeId) === targetNode
        && sources.every((node, i) => node && this.nodeMap.get(node.id) === node
          && this.getGraphNodeMutationRef(node)?.path === sourceRefs[i]?.path);
      await this.applyBadgeSources(targetNode, lens, sourceRefs, current, true);
      return;
    }
    const badgeLinkType = target.linkType;
    const definitions = this.getBadgeLinkTypesForNode(targetNode);
    const resolvedLinkType = resolveBadgeDefinition(definitions, badgeLinkType, candidate => this.linkTypeLegacyId(candidate));
    if (resolvedLinkType) await this.applyBadgeSources(targetNode, resolvedLinkType, sourceRefs);
  }

  private async applyBadgeSources(targetNode: GraphNode, resolvedLinkType: O3LinkType,
    sourceRefs: GraphLinkMutationNodeRef[], current?: () => boolean, addOnly = false) {
    const targetRef = this.getGraphNodeMutationRef(targetNode);
    const badgeLinkType = resolvedLinkType.definitionId;
    const drop = this.menuOptions.onGraphLinkBadgeDrop;
    if (!targetRef || !drop) return;
    const discoveryDirection = resolvedLinkType.linkDiscoveryDirection;
    const response: { result?: GraphLinkBadgeDropMutationResult | void } = {};
    const outcome = await badgeCommands(this.badgeContext(targetNode, resolvedLinkType), {
      drop: async request => response.result = await drop(request)
    }).dispatch(addOnly ? "add-lens-member" : "toggle-relationship", sourceRefs, current);
    const result = response.result;
    if (outcome !== "handled") {
      new Notice(addOnly ? "Could not add every Lens member. Check the notes and Lens definition."
        : "Could not toggle every connection. Check the notes and badge definition.");
      if (!result) return;
    }

    this.linkResolver.clearIncomingLinkIndex();
    this.registerRecentGraphLinkMutationTargets(
      targetRef.path,
      badgeLinkType,
      result?.added ?? [],
      result?.removed ?? []
    );
    this.parentLinkTypeCache.delete(targetRef.path);
    this.badgesDirty = true;
    const changed = !result || (result.added.length + result.removed.length > 0);
    if (changed) {
      const shouldAutoExpand = this.menuOptions.shouldAutoExpandDroppedLinkTypes?.() ?? true;
      if (resolvedLinkType?.semantic === "lens") {
        this.refreshLensViewportAfterMutation(targetNode, resolvedLinkType);
      } else if (shouldAutoExpand && targetNode.embeddedInstanceId && resolvedLinkType) {
        this.refreshEmbeddedBadgeExpansionAfterMutation(targetNode, resolvedLinkType);
      } else if (shouldAutoExpand) {
        this.refreshBadgeExpansionAfterMutation(targetNode.id, targetRef.path, badgeLinkType);
      } else {
        this.syncVisibleLinkTypeEdgesAfterBadgeMutation(
          targetRef.path,
          resolvedLinkType?.writeProperty ?? badgeLinkType,
          discoveryDirection,
          result
        );
      }
    }
    this.reheatSimulation(0.2, "badge link mutation");
  }

  requestBadgeLinkInput(sourceNodeId: string, linkType: O3LinkType): void {
    void this.openBadgeLinkInput(sourceNodeId, linkType).catch((error) => {
      console.error("[GraphEngine] Failed to complete badge link input:");
      new Notice("Failed to complete graph link input.");
    });
  }

  private async openBadgeLinkInput(sourceNodeId: string, linkType: O3LinkType, guard?: () => boolean): Promise<void> {
    const targetNode = this.nodeMap.get(sourceNodeId);
    if (!targetNode) return;

    const targetRef = this.getGraphNodeMutationRef(targetNode);
    if (!targetRef) return;
    const badgeLinkType = this.linkTypeLegacyId(linkType);
    const write = this.getBadgeLinkWriteDescriptor(targetRef, linkType);
    const targetContext = targetNode.embeddedInstanceId;
    const membership = this.getBadgeMembershipContext(targetNode, targetRef.path);

    const result = await this.menuOptions.onGraphLinkInputRequested?.({
      target: targetRef,
      write,
      membership,
      isCurrent: guard ?? badgeCommands(this.badgeContext(targetNode, linkType), {}).current
    });
    if (result?.origin !== "single-note-input" || !result.added.length || this.destroyed || linkType.semantic === "lens") return;
    const current = this.nodeMap.get(sourceNodeId);
    if (!current || current.sourcePath !== targetRef.path || current.embeddedInstanceId !== targetContext) return;
    if (current.embeddedInstanceId) {
      this.refreshEmbeddedBadgeExpansionAfterMutation(current, linkType);
    } else {
      this.refreshBadgeExpansionAfterMutation(current.id, targetRef.path, badgeLinkType);
    }
  }

  private getBadgeMembershipContext(node: GraphNode, referencePath: string): GraphBadgeMembershipContext {
    if (!node.embeddedInstanceId) {
      const ownerPath = this.menuOptions.getMembershipOwnerPath?.().trim();
      return ownerPath ? { kind: "note", ownerPath, referencePath }
        : { kind: "unavailable", reason: "The graph has no backing note." };
    }
    const instanceId = node.embeddedInstanceId;
    const container = this.embeddedGraphContainers.get(instanceId);
    if (!container) return { kind: "unavailable", reason: "The enclosing graph is unavailable." };
    if (!container.runtimeOnly && !container.linkTypeId) {
      return { kind: "note", ownerPath: container.graphPath, referencePath, instanceId };
    }
    const origin = this.nodeMap.get(container.origin);
    const definition = this.openingLens(container);
    if (!origin || !definition || definition.semantic !== "lens") {
      return { kind: "unavailable", reason: "The enclosing Lens source or definition is unavailable." };
    }
    return {
      kind: "lens", ownerPath: origin.sourcePath, referencePath, instanceId,
      definitionId: definition.definitionId,
      readProperties: normalizeLensReadProperties(definition.properties ?? definition.property),
      provenance: [...(node.relationshipProperties ?? [])],
      discoveryDirection: definition.linkDiscoveryDirection
    };
  }

  private getBadgeLinkWriteDescriptor(target: GraphLinkMutationNodeRef, linkType: O3LinkType) {
    return getBadgeLinkWriteDescriptor(target, linkType, this.linkTypeBadgeId(linkType));
  }

  private matchesBadgeLinkWriteDescriptor(write: GraphLinkWriteDescriptor, linkType: O3LinkType) {
    return matchesBadgeLinkWriteDescriptor(write, linkType, this.linkTypeBadgeId(linkType));
  }

  refreshAfterBadgeClipboardBatch(write: GraphLinkWriteDescriptor, result: GraphLinkBadgeDropMutationResult): void {
    if (this.destroyed || !result.changedFilePaths?.length) return;
    const now = Date.now();
    for (const [path, pending] of this.pendingBadgeClipboardRefreshes) {
      const current = pending.filter(({ expiresAt }) => expiresAt > now);
      if (current.length) this.pendingBadgeClipboardRefreshes.set(path, current);
      else this.pendingBadgeClipboardRefreshes.delete(path);
    }
    this.linkResolver.clearIncomingLinkIndex();
    for (const path of result.changedFilePaths) {
      const file = this.app.vault.getAbstractFileByPath(path);
      if (!(file instanceof TFile)) continue;
      this.updateLinkDiscoveryIndexForFile(file);
      if (path !== write.target.path && this.hasVisibleNodeForSourcePath(path)) {
        this.refreshOuterRelationshipsForSourcePath(path, [write.property]);
        this.refreshEmbeddedRelationshipsForSourcePath(path, [write.property]);
      }
      const pending = this.pendingBadgeClipboardRefreshes.get(path) ?? [];
      pending.push({ write, expiresAt: now + this.recentGraphLinkMutationTargetTtlMs });
      this.pendingBadgeClipboardRefreshes.set(path, pending);
    }
    this.refreshBadgeClipboardTarget(write, result);
  }

  refreshAfterEnclosingLensMembership(
    destination: GraphBadgeMembershipDestination,
    changedFilePaths: readonly string[] = []
  ): void {
    const { ownerPath, lensDefinitionId } = destination;
    if (this.destroyed || !lensDefinitionId) return;
    for (const path of changedFilePaths) {
      const file = this.app.vault.getAbstractFileByPath(path);
      if (file instanceof TFile) this.updateLinkDiscoveryIndexForFile(file);
    }
    const now = Date.now();
    for (const [path, definitions] of this.pendingBadgeMembershipLensRefreshes) {
      for (const [id, expiresAt] of definitions) if (expiresAt < now) definitions.delete(id);
      if (!definitions.size) this.pendingBadgeMembershipLensRefreshes.delete(path);
    }
    const pending = this.pendingBadgeMembershipLensRefreshes.get(ownerPath) ?? new Map<string, number>();
    pending.set(lensDefinitionId, now + this.recentGraphLinkMutationTargetTtlMs);
    this.pendingBadgeMembershipLensRefreshes.set(ownerPath, pending);
    this.refreshOpenLensDefinitionsForSourcePath(ownerPath, [], lensDefinitionId);
  }

  reconcileBadgeClipboardMetadata(file: TFile): void {
    const lensRefreshes = this.pendingBadgeMembershipLensRefreshes.get(file.path);
    if (lensRefreshes) {
      this.pendingBadgeMembershipLensRefreshes.delete(file.path);
      this.updateLinkDiscoveryIndexForFile(file);
      for (const [definitionId, expiry] of lensRefreshes) {
        if (Date.now() <= expiry) this.refreshOpenLensDefinitionsForSourcePath(file.path, [], definitionId);
      }
    }
    const pending = this.pendingBadgeClipboardRefreshes.get(file.path);
    if (!pending) return;
    this.pendingBadgeClipboardRefreshes.delete(file.path);
    this.updateLinkDiscoveryIndexForFile(file);
    const current = pending.filter(({ expiresAt }) => expiresAt >= Date.now());
    if (!current.length) return;
    const properties = [...new Set(current.map(({ write }) => write.property))];
    this.refreshVisibleLinkTypeEdgesForSourcePath(file.path, properties);
    this.refreshEmbeddedVisibleLinkTypeEdgesForSourcePath(file.path, properties);
    this.refreshOuterRelationshipsForSourcePath(file.path, properties);
    this.refreshEmbeddedRelationshipsForSourcePath(file.path, properties);
    for (const { write } of current) {
      this.refreshBadgeClipboardTarget(write);
    }
  }

  private refreshBadgeClipboardTarget(write: GraphLinkWriteDescriptor, result?: GraphLinkBadgeDropMutationResult): void {
    const path = write.target.path;
    const syncedProperties = new Set<string>();
    for (const node of this.nodes) {
      if (node.sourcePath !== path) continue;
      const definition = this.getPersistableBadgeLinkTypesForNode(node).find(
        (candidate) => this.matchesBadgeLinkWriteDescriptor(write, candidate)
      );
      if (!definition) continue;
      const property = this.linkTypeLegacyId(definition);
      if (result && !syncedProperties.has(property)) {
        syncedProperties.add(property);
        this.registerRecentGraphLinkMutationTargets(path, property, result.added, result.removed);
        this.syncVisibleLinkTypeEdgesAfterBadgeMutation(path, write.property, write.discoveryDirection, result);
      }
      if (definition.semantic === "lens") {
        const key = this.embeddedGraphKey(node.id, this.lensRuntimeGraphPath(this.linkTypeBadgeId(definition)));
        if (this.embeddedGraphContainers.has(key)) {
          this.scheduleBadgeExpansionRefresh(key, () => {
            const container = this.embeddedGraphContainers.get(key);
            if (container) this.refreshOpenLensContainer(container);
          });
        }
      } else if (this.expandedByBadge.has(this.badgeKey(node.id, property))
        || this.isParentExpansionActive(node.id, property)) {
        if (node.embeddedInstanceId) this.refreshEmbeddedBadgeExpansionAfterMutation(node, definition, true);
        else this.refreshBadgeExpansionAfterMutation(node.id, path, property, true);
      }
    }
    this.badgesDirty = true;
    this.requestRender();
    if (result && syncedProperties.size) this.reheatSimulation(0.2, "badge clipboard links");
  }

  private scheduleBadgeExpansionRefresh(key: string, refresh: () => void): void {
    const existing = this.badgeExpansionRefreshTimers.get(key);
    if (existing !== undefined) window.clearTimeout(existing);
    const timer = window.setTimeout(() => {
      this.badgeExpansionRefreshTimers.delete(key);
      refresh();
    }, 250);
    this.badgeExpansionRefreshTimers.set(key, timer);
  }

  private refreshLensViewportAfterMutation(sourceNode: GraphNode, linkType: O3LinkType): void {
    const graphPath = this.lensRuntimeGraphPath(this.linkTypeBadgeId(linkType));
    const key = this.embeddedGraphKey(sourceNode.id, graphPath);
    if (!this.embeddedGraphContainers.has(key)) {
      this.badgesDirty = true;
      this.requestRender();
      return;
    }
    this.scheduleBadgeExpansionRefresh(key, () => {
      const container = this.embeddedGraphContainers.get(key);
      if (container) this.refreshOpenLensContainer(container);
    });
  }

  private refreshBadgeExpansionAfterMutation(
    originNodeIdRaw: string,
    originPath: string,
    linkType: string,
    onlyIfExpanded = false
  ): void {
    const originNodeId = String(originNodeIdRaw ?? "").trim();
    const normalizedOrigin = String(originPath ?? "").trim();
    const normalizedLinkType = this.normalizeLinkType(linkType);
    if (!originNodeId || !normalizedOrigin || !normalizedLinkType) return;
    const refreshKey = this.buildExpandedParentRequestKey(originNodeId, normalizedLinkType);

    const refresh = async () => {
      this.badgeExpansionRefreshTimers.delete(refreshKey);
      if (onlyIfExpanded && !this.expandedByBadge.has(this.badgeKey(originNodeId, normalizedLinkType))
        && !this.isParentExpansionActive(originNodeId, normalizedLinkType)) return;
      const previousNodeIds = this.getCurrentNodeIdSet();
      const expandedBadges = this.captureOuterExpandedBadges();
      const expandedParents = Array.from(this.expandedParentRequests.values())
        .map((request) => ({ ...request }));
      const embeddedGraphs = Array.from(this.embeddedGraphContainers.values())
        .map((container) => {
          const origin = this.nodeMap.get(container.origin);
          return {
            originNodeId: container.origin,
            originSourcePath: origin?.sourcePath ?? container.graphPath,
            parentInstanceId: origin?.embeddedInstanceId,
            originX: origin?.x ?? (container.left + container.right) / 2,
            originY: origin?.y ?? (container.top + container.bottom) / 2,
            graphPath: container.graphPath,
            lensDefinition: container.runtimeOnly && container.linkTypeId
              ? this.getEmbeddedGraphDefinitionForContainer(container)
              : undefined,
            ancestryDepth: container.ancestry.length
          };
        })
        .sort((a, b) => a.ancestryDepth - b.ancestryDepth);
      const positions = new Map(
        this.nodes
          .filter((node) => !node.stateOwnerPath)
          .map((node) => [
            node.id,
            {
              x: node.x,
              y: node.y,
              vx: node.vx,
              vy: node.vy
            }
          ])
      );
      const wasReconcilingGraphTopology = this.isReconcilingGraphTopology;
      this.isReconcilingGraphTopology = true;
      try {
        this.parentLinkTypeCache.delete(originNodeId);
        this.parentLinkTypeCache.delete(normalizedOrigin);
        this.badgesDirty = true;
        if (this.getLinkTypeSemantic(normalizedLinkType) === "parent") {
          this.collapseParentLinks(originNodeId, normalizedLinkType);
          this.expandParentLinks(originNodeId, normalizedLinkType);
        } else {
          const sourceFile = this.app.vault.getAbstractFileByPath(normalizedOrigin);
          if (sourceFile instanceof TFile) {
            const badgeKey = this.badgeKey(originNodeId, normalizedLinkType);
            if (this.expandedByBadge.has(badgeKey)) {
              this.toggleExpansion(sourceFile, normalizedLinkType, {
                persist: false,
                sourceNodeId: originNodeId
              });
            }
            this.toggleExpansion(sourceFile, normalizedLinkType, {
              persist: false,
              sourceNodeId: originNodeId
            });
          }
        }
        this.restoreOuterExpandedBadges(expandedBadges);
        for (const request of expandedParents) {
          if (this.expandedParentRequests.has(
            this.buildExpandedParentRequestKey(request.origin, request.linkType)
          )) {
            continue;
          }
          if (this.nodeMap.has(request.origin)) {
            this.expandParentLinks(request.origin, request.linkType);
          }
        }
      } finally {
        this.isReconcilingGraphTopology = wasReconcilingGraphTopology;
      }
      if (!this.isReconcilingGraphTopology) {
        this.reconcileEmbeddedGraphContainersAfterTopologyUpdate();
      }
      for (const node of this.nodes) {
        if (node.stateOwnerPath) continue;
        const position = positions.get(node.id);
        if (!position) continue;
        node.x = position.x;
        node.y = position.y;
        node.vx = position.vx;
        node.vy = position.vy;
        if (node.isPinned || node.isLocked) {
          node.fx = position.x;
          node.fy = position.y;
          node.lockX = position.x;
          node.lockY = position.y;
        }
      }
      const claimedEmbeddedOrigins = new Set<string>();
      for (const embedded of embeddedGraphs) {
        if (this.isEmbeddedGraphExpanded(embedded.originNodeId, embedded.graphPath)) {
          claimedEmbeddedOrigins.add(embedded.originNodeId);
          continue;
        }
        if (embedded.parentInstanceId && !this.nodeMap.has(embedded.originNodeId)) continue;
        const restoredOriginId = this.nodeMap.has(embedded.originNodeId)
          ? embedded.originNodeId
          : this.nodes
              .filter((node) =>
                !node.stateOwnerPath
                && node.sourcePath === embedded.originSourcePath
                && !claimedEmbeddedOrigins.has(node.id)
                && !this.getExpandedEmbeddedContainerForOrigin(node.id)
              )
              .sort((a, b) =>
                Math.hypot(a.x - embedded.originX, a.y - embedded.originY)
                - Math.hypot(b.x - embedded.originX, b.y - embedded.originY)
              )[0]?.id;
        if (!restoredOriginId) continue;
        claimedEmbeddedOrigins.add(restoredOriginId);
        if (embedded.lensDefinition?.linkTypeId) {
          const definition = this.getLensEmbeddedGraphDefinition(
            restoredOriginId, embedded.lensDefinition.linkTypeId, embedded.lensDefinition.ancestry
          );
          if (definition) {
            this.expandEmbeddedGraph(restoredOriginId, restoreEmbeddedGraphDefinition(definition, embedded.lensDefinition));
          }
        } else {
          await this.toggleEmbeddedGraph(restoredOriginId);
        }
      }
      this.freezeExistingNodesForTopologyUpdate(previousNodeIds);
      void this.menuOptions.onGraphRuntimeChanged?.();
      this.reheatSimulation(0.2, "badge expansion refresh");
    };

    const existing = this.badgeExpansionRefreshTimers.get(refreshKey);
    if (existing !== undefined) {
      window.clearTimeout(existing);
    }
    const timer = window.setTimeout(() => {
      void refresh();
    }, 250);
    this.badgeExpansionRefreshTimers.set(refreshKey, timer);
  }

  private captureOuterExpandedBadges(): Array<{
    sourceNodeId: string;
    sourcePath: string;
    property: string;
    depth: number;
  }> {
    const expanded: Array<{
      sourceNodeId: string;
      sourcePath: string;
      property: string;
      depth: number;
    }> = [];
    for (const badgeKey of this.expandedByBadge.keys()) {
      const separator = badgeKey.lastIndexOf("::");
      if (separator <= 0) continue;
      const sourceNodeId = badgeKey.slice(0, separator);
      const property = this.normalizeLinkType(badgeKey.slice(separator + 2));
      const node = this.nodeMap.get(sourceNodeId);
      if (!node || node.stateOwnerPath || !property) continue;
      expanded.push({
        sourceNodeId,
        sourcePath: node.sourcePath,
        property,
        depth: node.depth
      });
    }
    return expanded.sort((a, b) => a.depth - b.depth);
  }

  private restoreOuterExpandedBadges(
    expandedBadges: Array<{
      sourceNodeId: string;
      sourcePath: string;
      property: string;
      depth: number;
    }>
  ): void {
    const pending = [...expandedBadges];
    let progressed = true;
    while (pending.length > 0 && progressed) {
      progressed = false;
      for (let index = pending.length - 1; index >= 0; index--) {
        const entry = pending[index];
        const node = this.nodeMap.get(entry.sourceNodeId);
        if (!node) continue;
        const badgeKey = this.badgeKey(node.id, entry.property);
        if (!this.expandedByBadge.has(badgeKey)) {
          const sourceFile = this.app.vault.getAbstractFileByPath(entry.sourcePath);
          if (!(sourceFile instanceof TFile)) {
            pending.splice(index, 1);
            progressed = true;
            continue;
          }
          this.toggleExpansion(sourceFile, entry.property, {
            persist: false,
            sourceNodeId: node.id
          });
        }
        pending.splice(index, 1);
        progressed = true;
      }
    }
  }

  private refreshEmbeddedBadgeExpansionAfterMutation(
    sourceNode: GraphNode,
    linkType: O3LinkType,
    onlyIfExpanded = false
  ): void {
    const instanceId = sourceNode.embeddedInstanceId;
    const ownerPath = sourceNode.stateOwnerPath;
    const property = this.normalizeLinkType(String(linkType.property ?? ""));
    if (!instanceId || !ownerPath || !property) return;
    const refreshKey = `embedded::${sourceNode.id}::${property}`;

    const refresh = () => {
      this.badgeExpansionRefreshTimers.delete(refreshKey);
      const currentNode = this.nodeMap.get(sourceNode.id);
      if (!currentNode?.embeddedInstanceId) return;
      const badgeKey = this.badgeKey(currentNode.id, property);
      if (onlyIfExpanded && !this.expandedByBadge.has(badgeKey)) return;
      const expandedBadges = this.captureEmbeddedExpandedBadges(instanceId);
      const positions = new Map(
        this.nodes
          .filter((node) => node.embeddedInstanceId === instanceId && node.embeddedSourceNodeId)
          .map((node) => [
            node.embeddedSourceNodeId!,
            {
              x: node.x,
              y: node.y,
              vx: node.vx,
              vy: node.vy
            }
          ])
      );
      if (this.expandedByBadge.has(badgeKey)) {
        this.toggleEmbeddedNodeExpansion(currentNode, linkType, false);
      }
      this.toggleEmbeddedNodeExpansion(currentNode, linkType, false);
      this.restoreEmbeddedExpandedBadges(instanceId, expandedBadges);
      for (const node of this.nodes) {
        if (node.embeddedInstanceId !== instanceId || !node.embeddedSourceNodeId) continue;
        const position = positions.get(node.embeddedSourceNodeId);
        if (!position) continue;
        node.x = position.x;
        node.y = position.y;
        node.vx = position.vx;
        node.vy = position.vy;
        if (node.isPinned || node.isLocked) {
          node.fx = position.x;
          node.fy = position.y;
          node.lockX = position.x;
          node.lockY = position.y;
        }
      }
      void this.menuOptions.onEmbeddedGraphRuntimeChanged?.(ownerPath, instanceId, "badge-expansion");
      this.reheatSimulation(0.16, "embedded badge mutation refresh");
    };

    const existing = this.badgeExpansionRefreshTimers.get(refreshKey);
    if (existing !== undefined) {
      window.clearTimeout(existing);
    }
    this.badgeExpansionRefreshTimers.set(refreshKey, window.setTimeout(refresh, 300));
  }

  private captureEmbeddedExpandedBadges(instanceId: string): Array<{
    sourceNodeId: string;
    property: string;
    depth: number;
  }> {
    const expanded: Array<{ sourceNodeId: string; property: string; depth: number }> = [];
    for (const node of this.nodes) {
      if (node.embeddedInstanceId !== instanceId || !node.embeddedSourceNodeId) continue;
      for (const linkType of this.getLinkTypesForNode(node)) {
        const property = this.normalizeLinkType(String(linkType.property ?? ""));
        if (!property || !this.expandedByBadge.has(this.badgeKey(node.id, property))) continue;
        expanded.push({
          sourceNodeId: node.embeddedSourceNodeId,
          property,
          depth: node.depth
        });
      }
    }
    return expanded.sort((a, b) => a.depth - b.depth);
  }

  private restoreEmbeddedExpandedBadges(
    instanceId: string,
    expandedBadges: Array<{ sourceNodeId: string; property: string; depth: number }>
  ): void {
    const pending = [...expandedBadges];
    let progressed = true;
    while (pending.length > 0 && progressed) {
      progressed = false;
      for (let index = pending.length - 1; index >= 0; index--) {
        const entry = pending[index];
        const node = this.nodes.find((candidate) =>
          candidate.embeddedInstanceId === instanceId
          && candidate.embeddedSourceNodeId === entry.sourceNodeId
        );
        if (!node) continue;
        const badgeKey = this.badgeKey(node.id, entry.property);
        if (!this.expandedByBadge.has(badgeKey)) {
          const linkType = this.getLinkTypesForNode(node).find((candidate) =>
            this.normalizeLinkType(String(candidate.property ?? "")) === entry.property
          );
          if (!linkType) {
            pending.splice(index, 1);
            progressed = true;
            continue;
          }
          this.toggleEmbeddedNodeExpansion(node, linkType, false);
        }
        pending.splice(index, 1);
        progressed = true;
      }
    }
  }

  private getGraphNodeMutationRef(node: GraphNode): GraphLinkMutationNodeRef | null {
    const path = String(this.duplicateNodeSourceById.get(node.id) ?? node.sourcePath ?? node.id ?? "").trim();
    if (!path) return null;
    const file = this.resolveFileForGraphNode(node);
    return { nodeId: node.id, path: file?.path ?? path };
  }

  private getDraggedGraphNodeMutationRefs(draggedNode: GraphNode): GraphLinkMutationNodeRef[] {
    const nodeIds = this.graphStore.isNodeSelected(draggedNode.id)
      ? Array.from(new Set([...this.graphStore.getSelectedNodeIds(), draggedNode.id]))
      : [draggedNode.id];
    const refs: GraphLinkMutationNodeRef[] = [];
    const seen = new Set<string>();
    for (const nodeId of nodeIds) {
      const node = this.nodeMap.get(nodeId);
      if (!node) continue;
      const ref = this.getGraphNodeMutationRef(node);
      if (!ref || seen.has(ref.path)) continue;
      seen.add(ref.path);
      refs.push(ref);
    }
    return refs;
  }

  private resolveFileForGraphNode(node: GraphNode): TFile | null {
    const path = this.duplicateNodeSourceById.get(node.id) ?? node.sourcePath ?? node.id;
    const file = this.app.vault.getAbstractFileByPath(path);
    return file instanceof TFile ? file : null;
  }

  private clientToWorld(clientX: number, clientY: number) {
    const rect = this.canvas.getBoundingClientRect();
    const mouseX = clientX - rect.left;
    const mouseY = clientY - rect.top;
    return {
      x: (mouseX / this.camera.zoom) - this.camera.x,
      y: (mouseY / this.camera.zoom) - this.camera.y
    };
  }

  private findNodeAtScreenPosition(
    clientX: number,
    clientY: number,
    excludeNodeIds: Set<string> = new Set(),
    options?: { ignoreLockedEmbeddedContainers?: boolean }
  ): GraphNode | null {
    const directNode = this.findActualNodeAtScreenPosition(clientX, clientY, excludeNodeIds);
    if (directNode) return directNode;
    const world = this.clientToWorld(clientX, clientY);
    const containers = this.getGraphLensesTopFirst();
    for (const container of containers) {
      if (excludeNodeIds.has(container.origin)) continue;
      if (options?.ignoreLockedEmbeddedContainers && container.interactionLocked) continue;
      const bounds = this.getGraphLensBounds(container);
      if (
        world.x >= bounds.left
        && world.x <= bounds.right
        && world.y >= bounds.top
        && world.y <= bounds.bottom
      ) {
        return this.nodeMap.get(container.origin) ?? null;
      }
    }
    return null;
  }

  private findActualNodeAtScreenPosition(
    clientX: number,
    clientY: number,
    excludeNodeIds: Set<string> = new Set()
  ): GraphNode | null {
    const rect = this.canvas.getBoundingClientRect();
    const mouseX = clientX - rect.left;
    const mouseY = clientY - rect.top;

    let bestNode: GraphNode | null = null;
    let bestDistSq = Number.POSITIVE_INFINITY;

    const world = { x: mouseX / this.camera.zoom - this.camera.x, y: mouseY / this.camera.zoom - this.camera.y };
    const topLens = this.getTopGraphLensAtWorldPoint(world.x, world.y);
    for (const node of this.nodes) {
      if (excludeNodeIds.has(node.id)) continue;
      if (!this.isNodeInSelectableRegion(node, world.x, world.y, topLens)) continue;
      const renderedCenter = this.getRenderedNodeCenter(node);
      const sx = (renderedCenter.x + this.camera.x) * this.camera.zoom;
      const sy = (renderedCenter.y + this.camera.y) * this.camera.zoom;
      const dx = sx - mouseX;
      const dy = sy - mouseY;
      const distSq = dx * dx + dy * dy;
      const hitRadius = Math.max(this.getRenderedNodeRadius(node) * this.camera.zoom, 8);
      const hitRadiusSq = hitRadius * hitRadius;

      if (distSq <= hitRadiusSq && distSq < bestDistSq) {
        bestDistSq = distSq;
        bestNode = node;
      }
    }

    return bestNode;
  }

  private isNodeInSelectableRegion(node: GraphNode, x: number, y: number, lens = this.getTopGraphLensAtWorldPoint(x, y)): boolean {
    if (lens && (node.embeddedInstanceId !== lens.key || this.isWorldPointInGraphLensTitleBar(x, y, this.getGraphLensBounds(lens)))) return false;
    return this.isRenderedPointInsideNodeLens(node, x, y);
  }

  private async openNodeFile(node: GraphNode, newTab = false): Promise<void> {
    if (this.menuOptions.onNodeOpen) {
      await this.menuOptions.onNodeOpen({
        nodeId: node.id,
        path: node.sourcePath,
        newTab
      });
      return;
    }

    const target = this.app.vault.getAbstractFileByPath(node.sourcePath);
    if (!(target instanceof TFile)) return;

    const leaf = this.app.workspace.getLeaf(newTab ? "tab" : false);
    await leaf.openFile(target, { active: true });
  }

  private drawLabels() {
    const shouldDrawUnselectedLabels = this.shouldDrawNodeLabels();
    if (!shouldDrawUnselectedLabels && this.graphStore.getSelectedNodeCount() === 0) return;

    this.ctx.fillStyle = "#cfcfcf";
    this.ctx.textAlign = "center";
    this.ctx.textBaseline = "top";

    for (const node of this.getGraphNodesInPaintOrder()) {
      if (!node.label) continue;
      if (!shouldDrawUnselectedLabels && !this.graphStore.isNodeSelected(node.id)) continue;

      const clipContainer = this.getEmbeddedClipContainerForNode(node);
      if (clipContainer) {
        this.ctx.save();
        this.clipToEmbeddedContainer(clipContainer);
      }
      const renderedCenter = this.getRenderedNodeCenter(node);
      const labelLensCoverAlpha = this.getGraphLensCoverAlphaAtPoint(renderedCenter.x, renderedCenter.y, clipContainer);
      const sx = (renderedCenter.x + this.camera.x) * this.camera.zoom;
      const sy = (renderedCenter.y + this.camera.y) * this.camera.zoom;
      const labelOffset = Math.max(this.getRenderedNodeRadius(node) * this.camera.zoom + 4, 8);
      this.ctx.font = `${this.getEmbeddedLabelFontSize(node)}px sans-serif`;

      if (sx < -80 || sx > this.canvas.width + 80 || sy < -30 || sy > this.canvas.height + 30) {
        if (clipContainer) this.ctx.restore();
        continue;
      }

      let labelLensAlphaSaved = false;
      if (labelLensCoverAlpha < 0.999) {
        this.ctx.save();
        this.ctx.globalAlpha *= labelLensCoverAlpha;
        labelLensAlphaSaved = true;
      }
      this.ctx.fillText(node.label, sx, sy + labelOffset);
      if (labelLensAlphaSaved) this.ctx.restore();
      if (clipContainer) this.ctx.restore();
    }
  }

  private shouldDrawNodeLabels(): boolean {
    const visibility = this.normalizeTextFadeThreshold(this.textFadeThreshold);
    if (visibility <= 0) return false;
    if (visibility >= 100) return true;

    const minZoom = 0.1;
    const maxZoom = 5;
    const requiredZoom = maxZoom - ((visibility / 100) * (maxZoom - minZoom));
    return this.camera.zoom >= requiredZoom;
  }

  setSelectedLinkTypes(types: string[]) {
    const nextTypes = (types ?? [])
      .map((type) => this.normalizeLinkType(type))
      .filter((type) => type.length > 0)
      .sort((a, b) => a.localeCompare(b));
    const currentTypes = Array.from(this.selectedLinkTypes).sort((a, b) => a.localeCompare(b));
    if (nextTypes.length === currentTypes.length && nextTypes.every((type, index) => type === currentTypes[index])) {
      this.updateMenuCounter();
      return;
    }

    this.selectedLinkTypes = new Set<string>();
    for (const type of nextTypes) {
      this.selectedLinkTypes.add(type);
    }

    this.rebuildEdges(this.lastFiles, this.lastLinkTypeSourceFiles);
    this.updateMenuCounter();
    if (this.menuOpen) {
      this.renderLinkTypeMenu({ resetScroll: true });
    }
  }

  setActiveLinkTypes(linkTypes: O3LinkType[]): void {
    const nextSignature = this.buildActiveLinkTypeSignature(linkTypes);
    const changed = nextSignature !== this.activeLinkTypeSignature;
    this.activeLinkTypeSignature = nextSignature;
    const previous = changed && this.edges.length
      ? new Map(this.activeNodeBadgeLinkTypes.map(type => [type.definitionId, type]))
      : undefined;

    // LinkType definitions changed (possibly direction/cx/cy), so invalidate cached directional placements.
    if (changed) {
      this.directionLockedNodeTargets.clear();
      this.refreshGanttLenses();
    }
    this.activeLinkTypePhysicsByProperty.clear();
    this.activeLinkTypeDirectionByProperty.clear();
    this.activeLinkTypeDiscoveryByProperty.clear();
    this.activeLinkTypeDiscoveryDirectionByProperty.clear();
    this.activeLinkTypeDuplicateNodesByProperty.clear();
    this.activeLinkTypeVisualByProperty.clear();
    this.activeLinkTypeExpansionPropertiesByProperty.clear();
    this.activeLinkTypeWritePropertyByProperty.clear();
    this.activeNodeBadgeLinkTypes = (linkTypes ?? [])
      .filter((lt): lt is O3LinkType => Boolean(lt))
      .filter((lt) => String(lt.property ?? "").trim().length > 0);
    for (const linkType of this.activeNodeBadgeLinkTypes) {
      this.registerLinkTypeRuntimeConfig(linkType);
    }
    this.linkResolver.clearIncomingLinkIndex();
    if (changed) {
      this.directionLayoutDirty = true;
      this.badgesDirty = true;
      if (previous && this.activeNodeBadgeLinkTypes.some(type => {
        const old = previous.get(type.definitionId);
        return old && allowsRelationshipEdges(type) && (
          old.linkType !== type.linkType || old.linkDirection !== type.linkDirection ||
          positionFields.some(key => explicitPosition(old, key) !== explicitPosition(type, key))
        );
      })) this.reheatSimulation(0.15, "link definition physics");
    }
  }

  private registerLinkTypeRuntimeConfig(linkType: O3LinkType): void {
    if (!allowsRelationshipEdges(linkType)) return;
    const property = this.normalizeLinkType(String(linkType.property ?? ""));
    if (!property) return;
    if (linkType.semantic === "parent") {
      this.linkTypeSemantics.set(property, "parent");
    }
    this.activeLinkTypeExpansionPropertiesByProperty.set(property, this.getLinkTypeExpansionProperties(linkType));
    const writeProperty = this.normalizeLinkType(String(linkType.writeProperty ?? linkType.properties?.[0] ?? linkType.property ?? "").trim().toLowerCase());
    if (writeProperty) {
      this.activeLinkTypeWritePropertyByProperty.set(property, writeProperty);
    }
    const duplicateNodes = linkType.linkDuplicateNodes === true;
    this.activeLinkTypeDuplicateNodesByProperty.set(property, duplicateNodes);
    this.activeLinkTypeDiscoveryByProperty.set(property, duplicateNodes ? false : (linkType.linkDiscovery !== false));
    this.activeLinkTypeDiscoveryDirectionByProperty.set(property, linkType.linkDiscoveryDirection);
    this.activeLinkTypeVisualByProperty.set(property, this.getDefinitionEdgeVisualConfig(linkType));
    const directionConfig = this.getDefinitionDirectionConfig(linkType);
    if (directionConfig) {
      this.activeLinkTypeDirectionByProperty.set(property, directionConfig);
    } else {
      this.activeLinkTypePhysicsByProperty.set(property, {
        preferredDistance: explicitPosition(linkType, "linkDistance"),
        strength: explicitPosition(linkType, "linkForce")
      });
    }
  }

  private getDefinitionDirectionConfig(linkType: O3LinkType) {
    if (linkType.linkType !== "Direction Based") return undefined;
    return {
      direction: this.normalizeDirectionPlacement(linkType.linkDirection),
      cx: Math.abs(explicitPosition(linkType, "linkXAxis") ?? 120),
      cy: Math.abs(explicitPosition(linkType, "linkYAxis") ?? 1)
    };
  }

  isBadgeExpansionActive(sourcePath: string, linkType: string): boolean {
    const source = String(sourcePath ?? "").trim();
    const type = this.normalizeLinkType(linkType);
    if (!source || !type) return false;
    return this.expandedByBadge.has(this.badgeKey(source, type));
  }

  private toggleEmbeddedNodeExpansion(
    sourceNode: GraphNode,
    linkType: O3LinkType,
    persist = true
  ): void {
    if (!allowsRelationshipEdges(linkType)) return;
    const property = this.normalizeLinkType(String(linkType.property ?? ""));
    const instanceId = sourceNode.embeddedInstanceId;
    const ownerPath = sourceNode.stateOwnerPath;
    const container = instanceId ? this.embeddedGraphContainers.get(instanceId) : null;
    if (!property || !instanceId || !ownerPath || !container) return;
    const badgeKey = this.badgeKey(sourceNode.id, property);

    if (this.expandedByBadge.has(badgeKey)) {
      const linkedNodeIds = new Set(this.expansionNodes.get(badgeKey) ?? []);
      const removedNodeIds = new Set(
        Array.from(linkedNodeIds).filter((nodeId) => {
          const node = this.nodeMap.get(nodeId);
          return Boolean(
            node
            && !node.embeddedRoot
            && node.embeddedOrigin?.kind === "expansion"
            && node.embeddedOrigin.sourceNodeId === (sourceNode.embeddedSourceNodeId ?? sourceNode.sourcePath)
            && this.normalizeLinkType(node.embeddedOrigin.linkType) === property
          );
        })
      );
      const queue = Array.from(removedNodeIds);
      while (queue.length > 0) {
        const parentId = queue.shift()!;
        for (const edge of this.edges) {
          if (edge.from !== parentId || !container.memberIds.has(edge.to)) continue;
          const child = this.nodeMap.get(edge.to);
          if (!child || child.embeddedRoot || removedNodeIds.has(child.id)) continue;
          if (container.runtimeOnly && container.linkTypeId
            && (child.embeddedOrigin?.kind !== "expansion"
              || child.embeddedOrigin.sourceNodeId !== this.nodeMap.get(parentId)?.embeddedSourceNodeId)) continue;
          removedNodeIds.add(child.id);
          queue.push(child.id);
        }
      }
      // Rebuild ownership from surviving roots. An internal cycle alone cannot
      // retain a removed subtree, but a second open badge can.
      const reachable = new Set([...container.memberIds].filter(id => {
        const node = this.nodeMap.get(id);
        return node?.embeddedRoot || node?.embeddedOrigin?.kind === "filter";
      }));
      const outgoing = new Map<string, [string, Set<string>][]>();
      for (const [key, children] of this.expansionNodes) {
        if (key === badgeKey) continue;
        const split = key.lastIndexOf("::");
        const parent = key.slice(0, split);
        if (!container.memberIds.has(parent)) continue;
        const claims = outgoing.get(parent) ?? [];
        claims.push([key.slice(split + 2), children]);
        outgoing.set(parent, claims);
      }
      for (const parent of reachable) for (const [linkType, children] of outgoing.get(parent) ?? []) {
        for (const id of children) {
          if (!container.memberIds.has(id) || reachable.has(id)) continue;
          reachable.add(id);
          const child = this.nodeMap.get(id);
          const owner = this.nodeMap.get(parent);
          if (removedNodeIds.delete(id) && child?.embeddedOrigin?.kind === "expansion" && owner)
            child.embeddedOrigin = { ...child.embeddedOrigin, sourceNodeId: owner.embeddedSourceNodeId ?? owner.sourcePath, linkType };
        }
      }
      this.edges = this.edges.filter((edge) =>
        !(edge.from === sourceNode.id && linkedNodeIds.has(edge.to) && edge.linkType === property)
        && !removedNodeIds.has(edge.from)
        && !removedNodeIds.has(edge.to)
      );
      for (const childId of removedNodeIds) {
        container.memberIds.delete(childId);
        this.removeNodeById(childId);
        for (const expansionKey of Array.from(this.expandedByBadge.keys())) {
          if (!expansionKey.startsWith(`${childId}::`)) continue;
          this.expandedByBadge.delete(expansionKey);
          this.expansionNodes.delete(expansionKey);
          this.expansionDefinitionIds.delete(expansionKey);
          this.expansionParent.delete(expansionKey);
        }
      }
      this.expansionNodes.delete(badgeKey);
      this.expansionDefinitionIds.delete(badgeKey);
      this.expandedByBadge.delete(badgeKey);
      this.expansionParent.delete(badgeKey);
      this.expandedParentRequests.delete(this.buildExpandedParentRequestKey(sourceNode.id, property));
      sourceNode.embeddedOrigin = sourceNode.embeddedOrigin ?? (sourceNode.embeddedRoot
        ? { kind: "root" }
        : { kind: "filter" });
      this.addEmbeddedVisibleLinkTypeEdges(container.key);
      if (persist) {
        void this.menuOptions.onEmbeddedGraphRuntimeChanged?.(ownerPath, instanceId, "badge-expansion");
      }
      this.badgesDirty = true;
      this.requestRender();
      return;
    }

    const sourceFile = this.app.vault.getAbstractFileByPath(sourceNode.sourcePath);
    if (!(sourceFile instanceof TFile)) return;
    const candidate = this.resolveEdgeCandidates([this.linkTypeBadgeId(linkType)], [linkType])[0];
    if (!candidate) return;
    const targets = this.resolveExpansionTargets(sourceFile, candidate);
    const targetPaths = new Set<string>();
    const childIds = new Set<string>();
    const addedOrUpdatedNodeIds: string[] = [sourceNode.id];
    for (const target of targets) {
      const targetIdentity = this.resolveEmbeddedTargetIdentity(
        container,
        sourceNode,
        target.path,
        linkType
      );
      const childSourceId = targetIdentity.sourceNodeId;
      const childId = targetIdentity.runtimeNodeId;
      targetPaths.add(target.path);
      childIds.add(childId);
      let child = this.nodeMap.get(childId);
      if (!child) {
        const angle = this.deterministicAngle(`${sourceNode.id}::${target.path}::${property}`);
        const distance = linkType.linkType === "Direction Based" ? 120
          : explicitPosition(linkType, "linkDistance") ?? this.clamp(
            this.getLinkTypePhysicsConfig(property).preferredDistance ?? this.linkDistance, 20, 800);
        child = {
          id: childId,
          sourcePath: target.path,
          label: target.label,
          x: sourceNode.x + Math.cos(angle) * distance,
          y: sourceNode.y + Math.sin(angle) * distance,
          vx: 0,
          vy: 0,
          mass: 1,
          isBase: false,
          depth: sourceNode.depth + 1,
          stateOwnerPath: ownerPath,
          embeddedDefinitionPath: sourceNode.embeddedDefinitionPath ?? container.graphPath,
          embeddedInstanceId: instanceId,
          embeddedSourceNodeId: childSourceId,
          embeddedRoot: false,
          isMissingFile: target.missing,
          embeddedOrigin: {
            kind: "expansion",
            sourceNodeId: sourceNode.embeddedSourceNodeId ?? sourceNode.sourcePath,
            linkType: property,
            ...(targetIdentity.duplicate ? { duplicate: true } : {})
          },
          embeddedAncestry: sourceNode.embeddedAncestry
        };
        this.nodes.push(child);
        this.nodeMap.set(childId, child);
        container.memberIds.add(childId);
      } else {
        child.sourcePath = target.path;
        child.label = target.label;
        child.isMissingFile = target.missing;
      }
      addedOrUpdatedNodeIds.push(childId);
      this.removeVisibleSemanticEdges(sourceNode.id, childId, property);
      if (!this.hasEdge(sourceNode.id, childId, property)) {
        const relationship = linkType.semantic === "parent" ? "parent" as const : undefined;
        this.edges.push({
          from: sourceNode.id,
          to: childId,
          type: property,
          linkType: property,
          ...(linkType.definitionId ? { definitionId: linkType.definitionId } : {}),
          ...(relationship ? { relationship, origin: sourceNode.id } : {})
        });
      }
    }
    this.expansionNodes.set(badgeKey, childIds);
    if (linkType.definitionId) this.expansionDefinitionIds.set(badgeKey, linkType.definitionId);
    this.expandedByBadge.set(badgeKey, targetPaths);
    this.expansionParent.set(badgeKey, null);
    if (linkType.semantic === "parent") {
      this.expandedParentRequests.set(
        this.buildExpandedParentRequestKey(sourceNode.id, property),
        { origin: sourceNode.id, linkType: property }
      );
    }
    if (persist) {
      void this.menuOptions.onEmbeddedGraphRuntimeChanged?.(ownerPath, instanceId, "badge-expansion");
    }
    this.nodeConnectionCountsDirty = true;
    this.badgesDirty = true;
    this.updateNodeColors(addedOrUpdatedNodeIds);
    this.refreshNearestActiveLinkedNode();
    this.reheatSimulation(0.16, "embedded badge expansion");
  }

  private resolveEmbeddedTargetIdentity(
    container: EmbeddedGraphContainerState,
    sourceNode: GraphNode,
    targetPathRaw: string,
    linkType: O3LinkType
  ): { sourceNodeId: string; runtimeNodeId: string; duplicate: boolean } {
    const targetPath = String(targetPathRaw ?? "").trim();
    const instanceId = sourceNode.embeddedInstanceId ?? container.key;
    const property = this.normalizeLinkType(String(linkType.property ?? ""));
    if (linkType.linkDuplicateNodes === true && container.visibleLinkTypes.includes(property)) {
      const existingTargetId = this.findSemanticEdgeTargetNodeId(sourceNode.id, targetPath, property, container.memberIds)
        ?? this.findVisibleNodeIdForSourcePath(targetPath, container.memberIds);
      const existing = existingTargetId ? this.nodeMap.get(existingTargetId) : null;
      if (existing) {
        return {
          sourceNodeId: existing.embeddedSourceNodeId ?? existing.sourcePath,
          runtimeNodeId: existing.id,
          duplicate: false
        };
      }
    }
    if (linkType.linkDuplicateNodes === true) {
      const sourceNodeId = this.formatDuplicateNodeId(
        sourceNode.embeddedSourceNodeId ?? sourceNode.sourcePath,
        targetPath,
        property
      );
      return {
        sourceNodeId,
        runtimeNodeId: this.embeddedRuntimeNodeId(instanceId, sourceNodeId),
        duplicate: true
      };
    }

    const existing = Array.from(container.memberIds)
      .map((nodeId) => this.nodeMap.get(nodeId))
      .filter((node): node is GraphNode => {
        if (!node || node.sourcePath !== targetPath) return false;
        return node.embeddedOrigin?.kind !== "expansion"
          || node.embeddedOrigin.duplicate !== true;
      })
      .sort((a, b) => {
        if (a.embeddedRoot !== b.embeddedRoot) return a.embeddedRoot ? -1 : 1;
        return a.id.localeCompare(b.id);
      })[0];
    if (existing?.embeddedSourceNodeId) {
      return {
        sourceNodeId: existing.embeddedSourceNodeId,
        runtimeNodeId: existing.id,
        duplicate: false
      };
    }

    return {
      sourceNodeId: targetPath,
      runtimeNodeId: this.embeddedRuntimeNodeId(instanceId, targetPath),
      duplicate: false
    };
  }

  expandLinkTypeChainFromNode(
    sourceFile: TFile,
    linkType: O3LinkType,
    sourceNodeId?: string
  ): Promise<void> {
    return this.expandLinkTypeChainFromNodeAsync(sourceFile, linkType, sourceNodeId);
  }

  private async expandLinkTypeChainFromNodeAsync(
    sourceFile: TFile,
    linkType: O3LinkType,
    sourceNodeId?: string
  ): Promise<void> {
    if (!allowsRelationshipEdges(linkType)) return;
    const property = this.normalizeLinkType(String(linkType.property ?? ""));
    if (!property) return;

    const id = sourceNodeId || sourceFile.path;
    const source = this.nodeMap.get(id);
    if (!source) return;
    const instance = source.embeddedInstanceId;
    const container = instance && this.embeddedGraphContainers.get(instance);
    if (instance && !container) return;
    const matches = this.resolveEdgeCandidates([property], this.getPersistableBadgeLinkTypesForNode(source));
    if (matches.length !== 1 || matches[0].definition?.definitionId !== linkType.definitionId) {
      new Notice("Ambiguous badge definition for " + property);
      return;
    }
    const guard = badgeCommands(this.badgeContext(source, linkType), {});
    const current = () => this.nodeMap.get(id) === source && guard.current()
      && (!instance || this.embeddedGraphContainers.get(instance) === container);
    const key = (node: string) => this.badgeKey(node, property);
    const open = (hop: Hop) => this.expandedByBadge.has(key(hop.id));
    const actual = (parent: string, file: TFile) => {
      const matches = [...(this.expansionNodes.get(key(parent)) ?? [])].filter(child => {
        const node = this.nodeMap.get(child);
        return node?.sourcePath === file.path && node.embeddedInstanceId === instance;
      });
      return matches.length === 1 ? matches[0] : undefined;
    };
    const plan = await planChain({ id, file: sourceFile }, linkType, !!instance, this.linkResolver, open,
      (parent, file) => {
        if (open(parent)) return actual(parent.id, file);
        return linkType.linkDuplicateNodes ? this.formatDuplicateNodeId(parent.id, file.path, property) : file.path;
      }, current);
    if (!plan || !plan.valid()) return;
    for (const [path, file] of plan.targets) if (!file) new Notice("Missing " + path);
    if (!plan.changes.length) return;
    const changed: string[] = [];
    const runtime = new Map<string, string>();
    for (const hop of plan.changes) {
      const parent = hop.parent;
      const nodeId = parent ? actual(runtime.get(parent.id) ?? parent.id, hop.file) : id;
      if (!nodeId) continue;
      runtime.set(hop.id, nodeId);
      if (this.expandedByBadge.has(key(nodeId))) continue;
      if (instance) this.toggleEmbeddedNodeExpansion(this.nodeMap.get(nodeId)!, linkType, false);
      else if (!this.expandBadgeRuntime(hop.file, this.linkTypeBadgeId(linkType), nodeId)) continue;
      changed.push(nodeId);
    }
    const first = changed[0];
    if (!first) return;
    if (instance && source.stateOwnerPath) {
      await this.menuOptions.onEmbeddedGraphRuntimeChanged?.(source.stateOwnerPath, instance, "badge-expansion", plan.valid);
      return;
    }
    this.refreshHoveredHighlightNodes();
    this.reconcileCurrentFilesFromVisibleState();
    this.lastFiles = this.lastLinkTypeSourceFiles = this.getCurrentFilesAsTFiles();
    this.rebuildEdges();
    await this.menuOptions.onBadgeExpansionToggled?.(first, this.getSourcePathForNodeId(first), property,
      true, key(first), this.expansionParent.get(key(first)) ?? null, changed, plan.valid);
  }

  private expandBadgeRuntime(
    source: TFile,
    propertyRaw: string,
    expansionSourceNodeIdRaw: string
  ): BadgeExpansionRuntimeEvent | null {
    const expansionSourceNodeId = String(expansionSourceNodeIdRaw ?? "").trim() || source.path;
    const candidate = this.getExpansionEdgeCandidate(expansionSourceNodeId, propertyRaw);
    if (!candidate) return null;
    const property = candidate.property;

    const badgeKey = this.badgeKey(expansionSourceNodeId, property);
    if (this.expandedByBadge.has(badgeKey)) return null;
    if (candidate.definition && this.normalizeLinkType(propertyRaw) === this.normalizeLinkType(candidate.definition.definitionId)) {
      this.expansionDefinitionIds.set(badgeKey, candidate.definition.definitionId);
    }
    const targets = this.resolveExpansionTargets(source, candidate);
    const targetPaths = new Set<string>();
    if (!this.expansionNodes.has(badgeKey)) {
      this.expansionNodes.set(badgeKey, new Set<string>());
    }
    if (!this.expansionParent.has(badgeKey)) {
      let parentKey: string | null = null;
      if (!this.rootFilePaths.has(expansionSourceNodeId)) {
        const owners = this.nodeOwners.get(expansionSourceNodeId);
        if (owners && owners.size > 0) {
          parentKey = Array.from(owners).sort((a, b) => a.localeCompare(b))[0] ?? null;
        }
      }
      this.expansionParent.set(badgeKey, parentKey);
    }

    for (const target of targets) {
      const targetPath = target.path;
      this.currentFiles.add(targetPath);
      targetPaths.add(targetPath);
      const anchorNode = this.nodeMap.get(expansionSourceNodeId) ?? null;
      const childNodeId = this.ensureExpansionTargetNode(target, expansionSourceNodeId, property, {
        anchorNode,
        preferExistingVisibleTarget: this.isVisibleEdgeProperty(property)
      });
      this.expansionNodes.get(badgeKey)!.add(childNodeId);
      if (!this.nodeOwners.has(childNodeId)) {
        this.nodeOwners.set(childNodeId, new Set<string>());
      }
      this.nodeOwners.get(childNodeId)!.add(badgeKey);
    }

    this.expandedByBadge.set(badgeKey, targetPaths);
    return {
      sourceNodeId: expansionSourceNodeId,
      sourcePath: source.path,
      linkType: property,
      expanded: true,
      expansionId: badgeKey,
      parentExpansionId: this.expansionParent.get(badgeKey) ?? null
    };
  }

  toggleExpansion(
    sourceFile: TFile | string,
    linkTypeName: string,
    options: { persist?: boolean; sourceNodeId?: string } = {}
  ): void {
    const sourceId = options.sourceNodeId ?? (typeof sourceFile === "string" ? sourceFile : sourceFile.path);
    const candidate = this.getExpansionEdgeCandidate(sourceId, linkTypeName);
    if (!candidate) return;
    const key = this.badgeKey(sourceId, candidate.property);
    if (!this.expandedByBadge.has(key) && candidate.definition
      && this.normalizeLinkType(linkTypeName) === this.normalizeLinkType(candidate.definition.definitionId)) {
      this.expansionDefinitionIds.set(key, candidate.definition.definitionId);
    }
    this.legacyExpansionService.toggle(sourceFile, candidate.property, options);
    for (const badgeKey of this.expansionDefinitionIds.keys()) {
      if (!this.expandedByBadge.has(badgeKey)) this.expansionDefinitionIds.delete(badgeKey);
    }
  }

  private requestRender(): void {
    if (!this.canvas || !this.ctx) return;
    this.safeDraw();
  }

  private previewFrame?: number;
  private previewSource?: GraphNode[];
  private previewCurrent?: () => boolean;
  private previewOverlay?: HTMLDivElement;
  private previewScene?: GraphEngine;
  private previewValues?: Partial<GraphSimulationSettings & { badgeFarViewThreshold: number }>;

  // Only the drawing pass sees this scene. Snapshot readers and the normal
  // simulation always use the live engine, even during unload or a peer write.
  previewProjectSettings(values?: Partial<GraphSimulationSettings & { badgeFarViewThreshold: number }>, current?: () => boolean) {
    if (this.previewFrame !== undefined) window.cancelAnimationFrame(this.previewFrame);
    this.previewFrame = undefined;
    this.previewValues = values;
    this.previewCurrent = current;
    if (!values || !current || this.destroyed) {
      if (!this.previewOverlay && !this.previewScene) return;
      this.previewOverlay?.remove();
      if (this.previewOverlay) this.badgeOverlay.hidden = false;
      this.previewOverlay = undefined;
      this.previewSource = undefined;
      this.previewScene = undefined;
      this.badgesDirty = true;
      if (!this.destroyed) this.requestRender();
      return;
    }

    const frame = (time: number) => {
      if (this.previewValues !== values) return;
      this.previewFrame = undefined;
      if (!current() || this.destroyed) {
        this.previewProjectSettings();
        return;
      }
      if (!this.previewScene || this.previewSource !== this.nodes) {
        this.previewSource = this.nodes;
        const scene = Object.create(this) as GraphEngine;
        scene.previewValues = undefined;
        scene.nodes = this.nodes.map(node => ({ ...node, pinButton: null, lensButton: null }));
        if (this.badgeOverlay) {
          if (!this.previewOverlay) {
            this.previewOverlay = this.badgeOverlay.cloneNode(false) as HTMLDivElement;
            this.previewOverlay.inert = true;
            this.badgeOverlay.after(this.previewOverlay);
            this.badgeOverlay.hidden = true;
          }
          this.previewOverlay.empty();
          scene.badgeOverlay = this.previewOverlay;
          scene.retainedBadges = new Map();
          scene.badgeStrips = new Map();
          scene.nodePinButtons = new Map();
          scene.nodeLensButtons = new Map();
        }
        scene.nodeMap = new Map(scene.nodes.map(node => [node.id, node]));
        scene.parentContainers = new Map([...this.parentContainers].map(([id, c]) => [id, { ...c }]));
        scene.embeddedGraphContainers = new Map([...this.embeddedGraphContainers].map(([id, c]) => [id, { ...c }]));
        scene.directionLockedNodeTargets = new Map(this.directionLockedNodeTargets);
        scene.topologyUpdateFrozenNodeIds = new Set();
        scene.previewScene = undefined;
        this.previewScene = scene;
      }
      const scene = this.previewScene;
      if (scene.previewValues !== values) {
        // Removing a draft override exposes the current committed engine value.
        for (const key of Object.keys(scene.previewValues ?? {})) Reflect.deleteProperty(scene, key);
        Object.assign(scene, values);
        scene.previewValues = values;
        scene.badgesDirty = true;
        scene.settledFrameCount = 0;
        scene.lastAnimationFrameAt = 0;
      }
      if (time - scene.lastAnimationFrameAt >= scene.getTargetFrameIntervalMs()) {
        scene.lastAnimationFrameAt = time;
        const speed = scene.simulationFrozenByHotkey ? 0 : scene.simulateForceLayout(null);
        scene.safeDraw();
        if (!scene.shouldContinueSimulation(speed)) return;
      }
      this.previewFrame = window.requestAnimationFrame(frame);
    };
    this.previewFrame = window.requestAnimationFrame(frame);
  }

  private safeDraw(): void {
    try {
      if (this.previewScene && this.previewSource !== this.nodes && this.previewFrame === undefined) {
        this.previewProjectSettings(this.previewValues, this.previewCurrent);
      }
      (this.previewScene ?? this).draw();
    } catch {
      console.error("[GraphEngine] render error");
    }
  }

  private refreshHoveredHighlightNodes(): void {
    if (!this.hoveredExpansionKey) {
      this.hoveredHighlightNodes = null;
      return;
    }
    const subtree = this.getExpansionSubtree(this.hoveredExpansionKey);
    const highlightSet = new Set<string>();
    for (const subKey of subtree) {
      const nodes = this.expansionNodes.get(subKey);
      if (!nodes) continue;
      for (const nodeId of nodes) {
        highlightSet.add(nodeId);
      }
    }
    this.hoveredHighlightNodes = highlightSet.size > 0 ? highlightSet : null;
  }

  private getExpansionSubtree(rootKey: string): Set<string> {
    return this.legacyExpansionService.getExpansionSubtree(rootKey);
  }

  private registerRecentGraphLinkMutationTargets(
    sourcePathRaw: string,
    linkTypeRaw: string,
    addedPathsRaw: string[] = [],
    removedPathsRaw: string[] = []
  ): void {
    const sourcePath = String(sourcePathRaw ?? "").trim();
    const linkType = this.normalizeLinkType(String(linkTypeRaw ?? "").trim().toLowerCase());
    if (!sourcePath || !linkType) return;
    const addedPaths = addedPathsRaw
      .map((path) => String(path ?? "").trim())
      .filter(Boolean);
    const removedPaths = removedPathsRaw
      .map((path) => String(path ?? "").trim())
      .filter(Boolean);
    if (addedPaths.length === 0 && removedPaths.length === 0) return;

    const key = this.graphLinkMutationTargetKey(sourcePath, linkType);
    const now = Date.now();
    const targets = this.recentGraphLinkMutationTargets.get(key) ?? new Map<string, number>();
    for (const removed of removedPaths) {
      targets.delete(removed);
    }
    for (const added of addedPaths) {
      targets.set(added, now);
    }
    if (targets.size > 0) {
      this.recentGraphLinkMutationTargets.set(key, targets);
    } else {
      this.recentGraphLinkMutationTargets.delete(key);
    }
  }

  private getRecentGraphLinkMutationTargets(sourcePathRaw: string, linkTypeRaw: string): string[] {
    const sourcePath = String(sourcePathRaw ?? "").trim();
    const linkType = this.normalizeLinkType(String(linkTypeRaw ?? "").trim().toLowerCase());
    if (!sourcePath || !linkType) return [];
    const key = this.graphLinkMutationTargetKey(sourcePath, linkType);
    const targets = this.recentGraphLinkMutationTargets.get(key);
    if (!targets) return [];

    const now = Date.now();
    const out: string[] = [];
    for (const [targetPath, createdAt] of targets.entries()) {
      if (now - createdAt > this.recentGraphLinkMutationTargetTtlMs) {
        targets.delete(targetPath);
        continue;
      }
      out.push(targetPath);
    }
    if (targets.size === 0) {
      this.recentGraphLinkMutationTargets.delete(key);
    }
    return out;
  }

  private graphLinkMutationTargetKey(sourcePath: string, linkType: string): string {
    return `${sourcePath}::${this.normalizeLinkType(String(linkType ?? "").trim().toLowerCase())}`;
  }

  updateLinkDiscoveryIndexForFile(file: TFile): void {
    this.linkResolver.updateLinkDiscoveryIndexForFile(file);
    this.badgeYamlLinkPresenceCache.clear();
    this.parentLinkTypeCache.clear();
  }

  private clearIncomingLinkIndex(): void {
    this.linkResolver.clearIncomingLinkIndex();
    this.badgeYamlLinkPresenceCache.clear();
  }

  private isLinkDiscoveryEnabled(linkType: string): boolean {
    const normalizedType = this.normalizeLinkType(linkType);
    if (!normalizedType || normalizedType === NONE_LINK_TYPE) return true;
    return this.activeLinkTypeDiscoveryByProperty.get(normalizedType) !== false;
  }

  private isLinkDuplicateNodesEnabled(linkType: string): boolean {
    const normalizedType = this.normalizeLinkType(linkType);
    if (!normalizedType || normalizedType === NONE_LINK_TYPE) return false;
    return this.activeLinkTypeDuplicateNodesByProperty.get(normalizedType) === true;
  }

  private getLinkTypesForNode(node: GraphNode): O3LinkType[] {
    const project = this.menuOptions?.projectBadges?.();
    if (project) return project;
    if (!node.embeddedInstanceId) return this.activeNodeBadgeLinkTypes;
    return this.embeddedGraphContainers.get(node.embeddedInstanceId)?.linkTypes
      ?? this.activeNodeBadgeLinkTypes;
  }

  // Keep the opening Lens in linkTypes for membership and edge replay. Resolve
  // badge inheritance live so changing project selection also updates open Lenses.
  private badgeDefinitionsForHost(container: EmbeddedGraphContainerState | undefined, includeVisible: boolean): O3LinkType[] {
    const project = this.menuOptions?.projectBadges?.();
    if (project) return project;
    while (container?.linkTypeId && !container.scopedLens) {
      const origin = this.nodeMap.get(container.origin);
      if (!origin) return [];
      if (!origin.embeddedInstanceId) {
        container = undefined;
        break;
      }
      container = this.embeddedGraphContainers.get(origin.embeddedInstanceId);
      if (!container) return [];
    }
    const active = container?.linkTypes ?? this.activeNodeBadgeLinkTypes;
    if (!includeVisible || container?.scopedLens) return active;
    return this.mergeBadgeLinkTypeDefinitions(
      active, container?.visibleLinkTypeDefinitions ?? [], this.visibleNodeBadgeLinkTypes
    );
  }

  private getBadgeLinkTypesForNode(node: GraphNode): O3LinkType[] {
    const container = node.embeddedInstanceId ? this.embeddedGraphContainers.get(node.embeddedInstanceId) : undefined;
    return this.badgeDefinitionsForHost(container,
      !node.embeddedInstanceId || this.graphStore.isNodeSelected(node.id) || this.showAllLinkTypeBadgesHeld
        || (this.isDraggingNode && this.dragBadgeRevealNodeId === node.id));
  }

  private getPersistableBadgeLinkTypesForNode(node: GraphNode): O3LinkType[] {
    return this.getPersistableBadgeLinkTypesForContext(
      contextIdForLegacyNode(node.embeddedInstanceId)
    );
  }

  private getPersistableBadgeLinkTypesForContext(contextId: string): O3LinkType[] {
    const embeddedPrefix = "embedded:";
    const container = contextId.startsWith(embeddedPrefix)
      ? this.embeddedGraphContainers.get(contextId.slice(embeddedPrefix.length))
      : undefined;
    return this.badgeDefinitionsForHost(container, true);
  }

  private getLegacyRelationshipLinkType(
    linkTypeIdRaw: string,
    contextIdRaw: string
  ): O3LinkType | undefined {
    const rawLinkTypeId = String(linkTypeIdRaw ?? "").trim();
    const linkTypeId = this.normalizeLinkType(rawLinkTypeId);
    if (!rawLinkTypeId) return undefined;
    const contextId = String(contextIdRaw ?? "").trim();
    const embeddedPrefix = "embedded:";
    const project = this.menuOptions?.projectBadges?.();
    if (project) return resolveBadgeDefinition(project, rawLinkTypeId, d => this.linkTypeLegacyId(d));
    const embeddedContainer = contextId.startsWith(embeddedPrefix)
      ? this.embeddedGraphContainers.get(contextId.slice(embeddedPrefix.length))
      : undefined;
    const candidates = [
      ...(embeddedContainer?.linkTypes ?? []),
      ...(embeddedContainer?.visibleLinkTypeDefinitions ?? []),
      ...this.activeNodeBadgeLinkTypes,
      ...this.visibleNodeBadgeLinkTypes
    ];
    return candidates.find((candidate) =>
      String(candidate.definitionId ?? "").trim() === rawLinkTypeId
      || this.normalizeLinkType(String(candidate.property ?? "")) === linkTypeId
    );
  }

  private createDuplicateNodeId(sourcePath: string, targetPath: string, linkType: string): string {
    const id = this.formatDuplicateNodeId(sourcePath, targetPath, linkType);
    const normalizedTarget = String(targetPath ?? "").trim();
    this.duplicateNodeSourceById.set(id, normalizedTarget);
    if (!this.duplicateNodeIdsBySourcePath.has(normalizedTarget)) {
      this.duplicateNodeIdsBySourcePath.set(normalizedTarget, new Set<string>());
    }
    this.duplicateNodeIdsBySourcePath.get(normalizedTarget)!.add(id);
    return id;
  }

  private resolveRuntimeTargetNodeId(
    sourceNodeId: string,
    targetPath: string,
    linkType: string,
    options: { preferExistingVisibleTarget?: boolean; memberIds?: Set<string> } = {}
  ): string {
    const normalizedTarget = String(targetPath ?? "").trim();
    if (!normalizedTarget) return normalizedTarget;
    if (!this.isLinkDuplicateNodesEnabled(linkType)) {
      return normalizedTarget;
    }
    if (options.preferExistingVisibleTarget === true) {
      const semanticTarget = this.findSemanticEdgeTargetNodeId(sourceNodeId, normalizedTarget, linkType, options.memberIds);
      if (semanticTarget) return semanticTarget;
      const visibleTarget = this.findVisibleNodeIdForSourcePath(normalizedTarget, options.memberIds);
      if (visibleTarget) return visibleTarget;
    }
    return this.createDuplicateNodeId(sourceNodeId, normalizedTarget, linkType);
  }

  private ensureExpansionTargetNode(
    target: GraphLinkTarget,
    sourceNodeId: string,
    linkType: string,
    options: {
      anchorNode?: GraphNode | null;
      preferExistingVisibleTarget?: boolean;
      memberIds?: Set<string>;
      expandedVia?: GraphNodeExpansionRef;
    } = {}
  ): string {
    const property = this.normalizeLinkType(linkType);
    const targetPath = String(target.path ?? "").trim();
    const childNodeId = this.resolveRuntimeTargetNodeId(sourceNodeId, targetPath, property, {
      preferExistingVisibleTarget: options.preferExistingVisibleTarget === true,
      memberIds: options.memberIds
    });
    const targetIsDuplicate = childNodeId !== targetPath
      && this.tryGetDuplicateSourcePathFromId(childNodeId) === targetPath;
    const ensureOptions = {
      anchorNode: options.anchorNode ?? null,
      ...(options.expandedVia ? { expandedVia: options.expandedVia } : {})
    };
    if (targetIsDuplicate) {
      this.ensureDuplicateNodeForTarget(target, childNodeId, ensureOptions);
    } else {
      this.ensureNodeForTarget(target, ensureOptions);
    }
    return childNodeId;
  }

  private findSemanticEdgeTargetNodeId(
    sourceNodeId: string,
    targetPath: string,
    linkType: string,
    memberIds?: Set<string>
  ): string | null {
    const sourcePath = this.getSourcePathForNodeId(sourceNodeId) || String(sourceNodeId ?? "").trim();
    const normalizedTarget = String(targetPath ?? "").trim();
    const normalizedType = this.normalizeLinkType(linkType);
    if (!sourcePath || !normalizedTarget || !normalizedType) return null;
    const match = this.edges.find((edge) => {
      if (memberIds && (!memberIds.has(edge.from) || !memberIds.has(edge.to))) return false;
      return (this.getSourcePathForNodeId(edge.from) || edge.from) === sourcePath
        && (this.getSourcePathForNodeId(edge.to) || edge.to) === normalizedTarget
        && this.normalizeLinkType(edge.linkType ?? edge.type) === normalizedType;
    });
    return match?.to ?? null;
  }

  private findVisibleNodeIdForSourcePath(
    sourcePathRaw: string,
    memberIds?: Set<string>
  ): string | null {
    const sourcePath = String(sourcePathRaw ?? "").trim();
    if (!sourcePath) return null;
    const candidates = this.nodes
      .filter((node) => node.sourcePath === sourcePath)
      .filter((node) => !memberIds || memberIds.has(node.id))
      .sort((a, b) => {
        if ((a.id === sourcePath) !== (b.id === sourcePath)) return a.id === sourcePath ? -1 : 1;
        const aDuplicate = this.tryGetDuplicateSourcePathFromId(a.id) === sourcePath;
        const bDuplicate = this.tryGetDuplicateSourcePathFromId(b.id) === sourcePath;
        if (aDuplicate !== bDuplicate) return aDuplicate ? 1 : -1;
        if (a.isBase !== b.isBase) return a.isBase ? -1 : 1;
        return a.id.localeCompare(b.id);
      });
    return candidates[0]?.id ?? null;
  }

  private formatDuplicateNodeId(sourcePath: string, targetPath: string, linkType: string): string {
    const from = encodeURIComponent(String(sourcePath ?? "").trim());
    const to = encodeURIComponent(String(targetPath ?? "").trim());
    const type = encodeURIComponent(this.normalizeLinkType(linkType));
    return `__o3dup__::${to}::${from}::${type}`;
  }

  private isNodeVisibleAfterFileFilter(nodeId: string, visibleFileIds: Set<string>): boolean {
    if (visibleFileIds.has(nodeId)) return true;
    if (this.duplicateNodeSourceById.has(nodeId)) return true;
    if (this.tryGetDuplicateSourcePathFromId(nodeId)) return true;
    const existing = this.nodeMap.get(nodeId);
    if (existing && String(existing.sourcePath ?? "").trim() !== String(existing.id ?? "").trim()) {
      return true;
    }
    return false;
  }

  private shouldSuppressOriginalNodeForDuplicate(path: string): boolean {
    const normalizedPath = String(path ?? "").trim();
    if (!normalizedPath) return false;
    if (!this.duplicateNodeIdsBySourcePath.has(normalizedPath)) return false;
    const hasDirectEdge = this.edges.some((edge) =>
      edge.from === normalizedPath || edge.to === normalizedPath
    );
    return !hasDirectEdge;
  }

  private syncDuplicateNodesFromEdges(): void {
    const requiredDuplicateNodeIds = new Set<string>();
    const anchorByDuplicateNodeId = new Map<string, string>();
    const expandedViaByDuplicateNodeId = new Map<string, NonNullable<GraphNode["expandedVia"]>[number]>();
    for (const edge of this.edges) {
      const fromIsDuplicate = this.duplicateNodeSourceById.has(edge.from);
      const toIsDuplicate = this.duplicateNodeSourceById.has(edge.to);
      if (fromIsDuplicate) {
        requiredDuplicateNodeIds.add(edge.from);
        if (!anchorByDuplicateNodeId.has(edge.from)) {
          anchorByDuplicateNodeId.set(edge.from, edge.to);
        }
        if (edge.relationship === "parent" && edge.linkType && edge.origin) {
          expandedViaByDuplicateNodeId.set(edge.from, {
            type: "parent",
            linkType: this.normalizeLinkType(edge.linkType),
            origin: edge.origin
          });
        }
      }
      if (toIsDuplicate) {
        requiredDuplicateNodeIds.add(edge.to);
        if (!anchorByDuplicateNodeId.has(edge.to)) {
          anchorByDuplicateNodeId.set(edge.to, edge.from);
        }
        if (edge.relationship === "parent" && edge.linkType && edge.origin) {
          expandedViaByDuplicateNodeId.set(edge.to, {
            type: "parent",
            linkType: this.normalizeLinkType(edge.linkType),
            origin: edge.origin
          });
        }
      }
    }

    for (const nodeId of Array.from(this.nodeMap.keys())) {
      if (!this.duplicateNodeSourceById.has(nodeId)) continue;
      if (requiredDuplicateNodeIds.has(nodeId)) continue;
      this.removeNodeById(nodeId);
    }

    for (const duplicateNodeId of requiredDuplicateNodeIds) {
      if (this.nodeMap.has(duplicateNodeId)) continue;
      const sourcePath = this.duplicateNodeSourceById.get(duplicateNodeId);
      if (!sourcePath) continue;
      const file = this.app.vault.getAbstractFileByPath(sourcePath);
      const anchorNodeId = anchorByDuplicateNodeId.get(duplicateNodeId) ?? "";
      const anchorNode = this.nodeMap.get(anchorNodeId) ?? null;
      const labelFromPath = sourcePath.split("/").pop()?.replace(/\.md$/i, "") ?? sourcePath;
      const label = (file instanceof TFile)
        ? (this.lastLabels.get(sourcePath) ?? file.basename ?? file.name)
        : (this.lastLabels.get(sourcePath) ?? labelFromPath);
      const parentDepth = Math.max(0, anchorNode?.depth ?? 0);
      const rememberedPosition = this.getRememberedNodePosition(duplicateNodeId);
      const duplicateLinkType = this.normalizeLinkType(
        this.edges.find((edge) => edge.to === duplicateNodeId)?.linkType ?? ""
      );
      const initialPosition = rememberedPosition
        ?? (anchorNode
          ? this.getExpandedChildInitialPosition(duplicateNodeId, sourcePath, anchorNode, duplicateLinkType)
          : this.ensureInitialPositionIsSeparated(
            this.getInitialPositionForNewNode(sourcePath),
            duplicateNodeId,
            null,
            duplicateLinkType
          ));
      const node: GraphNode = {
        id: duplicateNodeId,
        sourcePath,
        label,
        x: initialPosition.x,
        y: initialPosition.y,
        vx: 0,
        vy: 0,
        mass: 1,
        isBase: false,
        depth: parentDepth + 1,
        isMissingFile: !(file instanceof TFile),
        ...(expandedViaByDuplicateNodeId.has(duplicateNodeId)
          ? { expandedVia: [expandedViaByDuplicateNodeId.get(duplicateNodeId)!] }
          : {})
      };
      this.nodes.push(node);
      this.nodeMap.set(duplicateNodeId, node);
      this.applyPinnedStateToNode(node, { restorePersistedPosition: rememberedPosition === null });
      this.badgesDirty = true;
    }

    const nextDuplicateNodeIdsBySourcePath = new Map<string, Set<string>>();
    for (const duplicateNodeId of requiredDuplicateNodeIds) {
      const sourcePath = this.duplicateNodeSourceById.get(duplicateNodeId);
      if (!sourcePath) continue;
      if (!nextDuplicateNodeIdsBySourcePath.has(sourcePath)) {
        nextDuplicateNodeIdsBySourcePath.set(sourcePath, new Set<string>());
      }
      nextDuplicateNodeIdsBySourcePath.get(sourcePath)!.add(duplicateNodeId);
    }
    this.duplicateNodeIdsBySourcePath = nextDuplicateNodeIdsBySourcePath;
  }

  private getSourcePathForNodeId(nodeId: string): string {
    const normalizedNodeId = String(nodeId ?? "").trim();
    if (!normalizedNodeId) return "";
    const fromDuplicateMap = this.duplicateNodeSourceById.get(normalizedNodeId);
    if (fromDuplicateMap) return fromDuplicateMap;
    const fromDuplicateId = this.tryGetDuplicateSourcePathFromId(normalizedNodeId);
    if (fromDuplicateId) return fromDuplicateId;
    const fromNode = this.nodeMap.get(normalizedNodeId);
    if (fromNode && String(fromNode.sourcePath ?? "").trim()) {
      return String(fromNode.sourcePath ?? "").trim();
    }
    return normalizedNodeId;
  }

  private tryGetDuplicateSourcePathFromId(nodeId: string): string | null {
    const raw = String(nodeId ?? "").trim();
    if (!raw.startsWith("__o3dup__::")) return null;
    const parts = raw.split("::");
    if (parts.length < 4) return null;
    try {
      const decoded = decodeURIComponent(parts[1] ?? "");
      return decoded.trim() || null;
    } catch {
      return null;
    }
  }

  private computeHoveredDuplicateNodeIds(node: GraphNode | null): Set<string> | null {
    if (!node) return null;
    const sourcePath = String(node.sourcePath ?? "").trim();
    if (!sourcePath) return null;
    const duplicateNodeIds = this.duplicateNodeIdsBySourcePath.get(sourcePath);
    if (!duplicateNodeIds || duplicateNodeIds.size === 0) return null;
    return new Set<string>(duplicateNodeIds);
  }

  private areSetsEqual(a: Set<string> | null, b: Set<string> | null): boolean {
    if (a === b) return true;
    if (!a || !b) return !a && !b;
    if (a.size !== b.size) return false;
    for (const item of a) {
      if (!b.has(item)) return false;
    }
    return true;
  }

  private getCombinedHoveredNodes(): Set<string> | null {
    if (!this.hoveredHighlightNodes && !this.hoveredDuplicateNodeIds) return null;
    const out = new Set<string>();
    for (const id of this.hoveredHighlightNodes ?? []) out.add(id);
    for (const id of this.hoveredDuplicateNodeIds ?? []) out.add(id);
    return out;
  }

  setLinkTypeSemantic(type: string, role: "link" | "parent"): void {
    const normalizedType = this.normalizeLinkType(type);
    if (!normalizedType) return;

    const normalizedRole = this.normalizeLinkTypeSemantic(role);
    if (normalizedRole === "link") {
      this.linkTypeSemantics.delete(normalizedType);
    } else {
      this.linkTypeSemantics.set(normalizedType, normalizedRole);
    }

    if (this.menuOpen) {
      this.renderLinkTypeMenu();
    }
    this.parentLinkTypeCache.clear();
    this.refreshBadges();
    this.emitLinkTypeSemantics();
  }

  setLinkTypePhysicsOverride(
    type: string,
    patch: Partial<LinkTypePhysicsConfig>,
    options: { rerenderMenu?: boolean; reheatAmount?: number } = {}
  ): void {
    const normalizedType = this.normalizeLinkType(type);
    if (!normalizedType) return;

    const current = this.getLinkTypePhysicsConfig(normalizedType);
    const next: LinkTypePhysicsConfig = {
      preferredDistance: patch.preferredDistance === undefined ? current.preferredDistance : patch.preferredDistance,
      strength: patch.strength === undefined ? current.strength : patch.strength
    };
    const normalized = this.normalizeLinkTypePhysicsConfig(next);

    if (
      !Number.isFinite(normalized.preferredDistance) &&
      !Number.isFinite(normalized.strength)
    ) {
      this.linkTypePhysics.delete(normalizedType);
    } else {
      this.linkTypePhysics.set(normalizedType, normalized);
    }

    if (options.rerenderMenu !== false && this.menuOpen) {
      this.renderLinkTypeMenu();
    }
    if (this.lastFocalNodeId && this.hasNode(this.lastFocalNodeId)) {
      this.lockNode(this.lastFocalNodeId);
      this.reheatSimulation(options.reheatAmount ?? 0.15, "link type physics override");
      this.scheduleUnlock(this.lastFocalNodeId);
    } else {
      this.reheatSimulation(options.reheatAmount ?? 0.15, "link type physics override");
    }
    this.emitLinkTypePhysics();
  }

  updateLinkTypePhysics(configMap: Record<string, LinkTypePhysicsConfig>): void {
    this.setLinkTypePhysics(configMap);
  }

  setLinkTypePhysics(configMap: Record<string, LinkTypePhysicsConfig>): void {
    const nextSignature = this.buildLinkTypePhysicsSignature(configMap);
    const changed = nextSignature !== this.linkTypePhysicsSignature;
    this.linkTypePhysicsSignature = nextSignature;

    this.linkTypePhysics.clear();
    if (configMap && typeof configMap === "object") {
      for (const [type, rawConfig] of Object.entries(configMap)) {
        const normalizedType = this.normalizeLinkType(type);
        if (!normalizedType) continue;
        const normalized = this.normalizeLinkTypePhysicsConfig(rawConfig);
        if (
          !Number.isFinite(normalized.preferredDistance) &&
          !Number.isFinite(normalized.strength)
        ) {
          continue;
        }
        this.linkTypePhysics.set(normalizedType, normalized);
      }
    }
    if (this.menuOpen) {
      this.renderLinkTypeMenu();
    }
    if (changed) {
      this.freezeExistingNodesForTopologyUpdate(this.getCurrentNodeIdSet());
      this.reheatSimulation(0.15, "link type physics apply");
    } else {
      this.requestRender();
    }
  }

  lockNode(path: string): void {
    const normalizedPath = String(path ?? "").trim();
    if (!normalizedPath) return;
    const node = this.getNode(normalizedPath);
    if (!node) return;

    node.isLocked = true;
    node.lockX = node.x;
    node.lockY = node.y;
    node.vx = 0;
    node.vy = 0;
    this.lastFocalNodeId = normalizedPath;
  }

  unlockNode(path: string): void {
    const normalizedPath = String(path ?? "").trim();
    if (!normalizedPath) return;
    const node = this.getNode(normalizedPath);
    const timer = this.nodeUnlockTimers.get(normalizedPath);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      this.nodeUnlockTimers.delete(normalizedPath);
    }
    if (!node) return;
    if (node.isPinned) {
      node.isLocked = true;
      node.lockX = Number.isFinite(node.fx) ? Number(node.fx) : node.x;
      node.lockY = Number.isFinite(node.fy) ? Number(node.fy) : node.y;
      return;
    }
    node.isLocked = false;
  }

  scheduleUnlock(path: string, delayMs = 600): void {
    const normalizedPath = String(path ?? "").trim();
    if (!normalizedPath) return;
    if (!this.nodeMap.has(normalizedPath)) return;

    const existingTimer = this.nodeUnlockTimers.get(normalizedPath);
    if (existingTimer !== undefined) {
      window.clearTimeout(existingTimer);
    }

    const timer = window.setTimeout(() => {
      this.nodeUnlockTimers.delete(normalizedPath);
      this.unlockNode(normalizedPath);
    }, Math.max(0, Math.round(delayMs)));
    this.nodeUnlockTimers.set(normalizedPath, timer);
  }

  getLinkTypeSemantic(type: string): "link" | "parent" {
    const normalizedType = this.normalizeLinkType(type);
    if (!normalizedType) return "link";
    return this.normalizeLinkTypeSemantic(this.linkTypeSemantics.get(normalizedType));
  }

  setAllLinkTypeSemantics(semantics: Record<string, "link" | "parent">): void {
    this.linkTypeSemantics.clear();
    if (semantics && typeof semantics === "object") {
      for (const [type, role] of Object.entries(semantics)) {
        const normalizedType = this.normalizeLinkType(type);
        if (!normalizedType) continue;
        const normalizedRole = this.normalizeLinkTypeSemantic(role);
        if (normalizedRole === "parent") {
          this.linkTypeSemantics.set(normalizedType, normalizedRole);
        }
      }
    }

    if (this.menuOpen) {
      this.renderLinkTypeMenu();
    }
    this.parentLinkTypeCache.clear();
    this.refreshBadges();
  }

  updateNodeHighlightOnly(path: string | null): void {
    const nextPath = typeof path === "string" && path.trim().length > 0
      ? path.trim()
      : null;
    if (this.activeNodePath === nextPath) return;
    this.activeNodePath = nextPath;
    this.refreshNearestActiveLinkedNode();
    this.requestRender();
  }

  private refreshNearestActiveLinkedNode(): void {
    const previous = this.nearestActiveLinkedNodeId;
    this.nearestActiveLinkedNodeId = null;
    const activePath = String(this.activeNodePath ?? "").trim();
    if (!this.nearestActiveLinkedNodeEnabled || !activePath || !this.menuOptions.nearestActiveLinkedNodeEvaluator) {
      return;
    }
    const activeVisibleAsNode = this.nodes.some((node) => node.sourcePath === activePath || node.id === activePath);
    const activeVisibleAsContainer = Array.from(this.embeddedGraphContainers.values()).some((container) => container.graphPath === activePath);
    if (activeVisibleAsNode || activeVisibleAsContainer) {
      return;
    }
    const candidates: ActiveLinkedVisibleNodeCandidate[] = this.nodes
      .map((node) => ({
        id: node.id,
        path: node.sourcePath,
        isCore: Boolean(node.isBase || this.rootFilePaths.has(node.sourcePath) || this.filterFilePaths.has(node.sourcePath)),
        depth: Math.max(0, Number(node.depth ?? 0)),
        x: node.x,
        y: node.y
      }));
    const nextId = String(this.menuOptions.nearestActiveLinkedNodeEvaluator(activePath, candidates) ?? "").trim();
    this.nearestActiveLinkedNodeId = nextId && this.nodeMap.has(nextId) ? nextId : null;
    if (previous !== this.nearestActiveLinkedNodeId) {
      this.requestRender();
    }
  }

  updateNodeColor(path: string): void {
    const normalizedPath = String(path ?? "").trim();
    if (!normalizedPath) return;
    const nodeIds = this.nodes
      .filter((node) => node.sourcePath === normalizedPath)
      .map((node) => node.id);
    this.updateNodeColors(nodeIds.length > 0 ? nodeIds : [normalizedPath]);
    this.updateEmbeddedContainerInheritedColorsForSourcePath(normalizedPath);
  }

  updateNode(path: string, _metadata: Record<string, unknown>): void {
    const normalizedPath = String(path ?? "").trim();
    if (!normalizedPath) return;
    if (!this.hasNode(normalizedPath) && !this.hasVisibleNodeForSourcePath(normalizedPath)) return;
    const file = this.app.vault.getAbstractFileByPath(normalizedPath);
    if (file instanceof TFile) {
      for (const node of this.nodes) {
        if (node.sourcePath !== normalizedPath && node.id !== normalizedPath) continue;
        node.sourcePath = file.path;
        node.label = this.lastLabels.get(file.path) ?? file.basename ?? file.name;
        node.isMissingFile = false;
      }
    }
    this.clearBadgeYamlLinkPresenceForPath(normalizedPath);
    this.updateNodeColor(normalizedPath);
    this.refreshNearestActiveLinkedNode();
    this.renderBadges();
  }

  private updateEmbeddedContainerInheritedColorsForSourcePath(pathRaw: string): void {
    const path = String(pathRaw ?? "").trim();
    if (!path || !this.menuOptions.groupingEvaluator) return;
    const changed = this.updateEmbeddedContainerInheritedColor((container) => container.originSourcePath === path);
    if (changed) {
      this.badgesDirty = true;
      this.requestRender();
    }
  }

  private updateEmbeddedContainerInheritedColors(): void {
    const changed = this.updateEmbeddedContainerInheritedColor(() => true);
    if (changed) {
      this.badgesDirty = true;
      this.requestRender();
    }
  }

  private updateEmbeddedContainerInheritedColor(
    predicate: (container: EmbeddedGraphContainerState) => boolean
  ): boolean {
    if (!this.menuOptions.groupingEvaluator) return false;
    let changed = false;
    for (const container of this.embeddedGraphContainers.values()) {
      if (!predicate(container) || container.colorSource === "explicit") continue;
      const groupColor = this.menuOptions.groupingEvaluator(container.originSourcePath);
      const nextColor = this.normalizeBadgeColor(groupColor ?? "#6e96dc");
      if (container.color === nextColor) continue;
      container.color = nextColor;
      container.colorSource = groupColor ? "group" : "default";
      changed = true;
    }
    return changed;
  }

  private clearBadgeYamlLinkPresenceForPath(path: string): void {
    const prefix = `${path}::`;
    for (const key of Array.from(this.badgeYamlLinkPresenceCache.keys())) {
      if (key.startsWith(prefix)) {
        this.badgeYamlLinkPresenceCache.delete(key);
      }
    }
  }

  refreshBadges(): void {
    this.badgesDirty = true;
    this.syncNodeBadges();
    this.syncPinnedNodeIcons();
    this.syncLensNodeIcons();
  }

  removeEdgesForNode(path: string): boolean {
    const normalizedPath = String(path ?? "").trim();
    if (!normalizedPath) return false;

    const before = this.edges.length;
    this.edges = this.edges.filter(edge =>
      edge.relationship === "parent" || edge.from !== normalizedPath
    );
    const changed = this.edges.length !== before;
    if (changed) this.nodeConnectionCountsDirty = true;
    return changed;
  }

  addEdge(
    sourcePath: string,
    targetPath: string,
    edgeData: {
      type: string;
      linkType?: string;
      relationship?: "parent";
      origin?: string;
      definitionId?: string;
    },
    options?: { allowNodeCreation?: boolean }
  ): boolean {
    const from = String(sourcePath ?? "").trim();
    const to = String(targetPath ?? "").trim();
    const type = String(edgeData?.type ?? "").trim();
    const allowCreation = options?.allowNodeCreation ?? false;
    if (!from || !to || !type) return false;
    const source = this.nodeMap.get(from);
    if (!source || source.embeddedInstanceId !== this.nodeMap.get(to)?.embeddedInstanceId) return false;
    const candidate = this.getExpansionEdgeCandidate(from, edgeData.definitionId ?? edgeData.linkType ?? type);
    if (!candidate || (edgeData.definitionId && candidate.definition?.definitionId !== edgeData.definitionId)) return false;

    if (!this.nodeMap.has(to)) {
      if (!allowCreation) return false;
      const targetFile = this.app.vault.getAbstractFileByPath(to);
      if (!(targetFile instanceof TFile)) return false;
      const anchorNode = this.nodeMap.get(from) ?? null;
      this.ensureNodeForFile(targetFile, { anchorNode });
      this.updateNodeColors([to]);
    }

    const key = this.buildEdgeKey(from, to, type, edgeData.linkType);
    const exists = this.edges.some(edge =>
      this.buildEdgeKey(edge.from, edge.to, edge.type, edge.linkType) === key
      && !edge.mode
      && edge.relationship === edgeData.relationship
    );
    if (exists) return false;

    this.removeVisibleSemanticEdges(from, to, candidate.property);
    this.edges.push({
      from,
      to,
      type,
      ...(candidate.definition ? { definitionId: candidate.definition.definitionId } : {}),
      ...(edgeData.linkType ? { linkType: edgeData.linkType } : {}),
      ...(edgeData.relationship ? { relationship: edgeData.relationship } : {}),
      ...(edgeData.origin ? { origin: edgeData.origin } : {})
    });
    this.nodeConnectionCountsDirty = true;
    return true;
  }

  updateEdges(path: string, edges: ModelGraphEdge[]): void {
    const normalizedPath = String(path ?? "").trim();
    if (!normalizedPath) return;
    if (!this.hasNode(normalizedPath)) return;

    const previousNodeIds = this.getCurrentNodeIdSet();
    // Keep independent visible edges and explicit expansions while refreshing discovery.
    const before = this.edges.length;
    this.edges = this.edges.filter((edge) =>
      edge.from !== normalizedPath
      || edge.mode === "visible"
      || (edge.mode !== "overlay" && this.isCurrentExpansionEdge(edge))
    );
    const removedCanonicalEdges = this.edges.length !== before;
    if (removedCanonicalEdges) this.nodeConnectionCountsDirty = true;
    let changed = removedCanonicalEdges;
    for (const edge of edges) {
      changed = this.addEdge(
        edge.source,
        edge.target,
        { type: edge.type, definitionId: edge.definitionId },
        { allowNodeCreation: false }
      ) || changed;
    }
    const sourceFile = this.app.vault.getAbstractFileByPath(normalizedPath);
    const beforeOverlay = this.edges.length;
    if (sourceFile instanceof TFile) this.addOverlayEdges(new Set(), [sourceFile]);
    changed = this.edges.length !== beforeOverlay || changed;

    if (!changed) return;
    this.renderBadges();
    this.updateNodeColors([normalizedPath]);
    const now = Date.now();
    if (now - this.lastSimulationReheat > 300) {
      this.freezeExistingNodesForTopologyUpdate(previousNodeIds);
      this.reheatSimulation(0.08, "incremental edges update");
      this.lastSimulationReheat = now;
    }
  }

  private isCurrentExpansionEdge(edge: Edge): boolean {
    const candidate = this.getExpansionEdgeCandidate(edge.from, edge.definitionId ?? edge.linkType ?? edge.type);
    if (!candidate || (edge.definitionId && candidate.definition?.definitionId !== edge.definitionId)) return false;
    if (edge.relationship === "parent") return this.getEdgeCandidateSemantic(candidate) === "parent";
    const targetPath = this.getSourcePathForNodeId(edge.to);
    if (!this.expandedByBadge.get(this.badgeKey(edge.from, candidate.property))?.has(targetPath)) return false;
    const paths = this.getReplayRelationshipPaths(this.getSourcePathForNodeId(edge.from), candidate);
    return !paths || paths.has(targetPath);
  }

  refreshMetadataRelationshipEdges(file: TFile): void {
    if (this.hasOuterVisibleNodeForSourcePath(file.path)) {
      this.updateEdges(file.path, this.collectSelectedRelationshipEdges(file));
    }
    this.refreshVisibleLinkTypeEdgesForSourcePath(file.path);
    this.refreshEmbeddedVisibleLinkTypeEdgesForSourcePath(file.path);
  }

  removeNode(path: string): void {
    const normalizedPath = String(path ?? "").trim();
    if (!normalizedPath) return;
    if (!this.hasNode(normalizedPath) && !this.hasVisibleNodeForSourcePath(normalizedPath)) return;

    const previousNodeIds = this.getCurrentNodeIdSet();
    const removedNodeIds = new Set<string>();
    this.nodes = this.nodes.filter((node) => {
      const match = node.sourcePath === normalizedPath || node.id === normalizedPath;
      if (match) {
        removedNodeIds.add(node.id);
      }
      return !match;
    });
    this.syncNodeMapFromNodes();

    for (const nodeId of removedNodeIds) {
      this.nodeMap.delete(nodeId);
      this.nodePinButtons.get(nodeId)?.remove();
      this.nodePinButtons.delete(nodeId);
      this.nodeLensButtons.get(nodeId)?.remove();
      this.nodeLensButtons.delete(nodeId);
    }
    this.nodeMap.delete(normalizedPath);
    this.nodePinButtons.get(normalizedPath)?.remove();
    this.nodePinButtons.delete(normalizedPath);
    this.nodeLensButtons.get(normalizedPath)?.remove();
    this.nodeLensButtons.delete(normalizedPath);

    this.edges = this.edges.filter((edge) =>
      edge.from !== normalizedPath
      && edge.to !== normalizedPath
      && !removedNodeIds.has(edge.from)
      && !removedNodeIds.has(edge.to)
    );
    this.nodeConnectionCountsDirty = true;

    this.currentFiles.delete(normalizedPath);
    this.rootFilePaths.delete(normalizedPath);
    this.baseNodeIds.delete(normalizedPath);
    this.filterFilePaths.delete(normalizedPath);
    this.duplicateNodeIdsBySourcePath.delete(normalizedPath);
    this.recentGraphLinkMutationTargets.delete(normalizedPath);
    this.parentLinkTypeCache.delete(normalizedPath);
    for (const targets of this.recentGraphLinkMutationTargets.values()) {
      targets.delete(normalizedPath);
    }
    for (const [, nodeIds] of this.duplicateNodeIdsBySourcePath.entries()) {
      for (const nodeId of removedNodeIds) {
        nodeIds.delete(nodeId);
      }
    }

    this.renderBadges();
    this.freezeExistingNodesForTopologyUpdate(previousNodeIds);
    this.reheatSimulation(0.1, "remove node");
  }

  hasNode(path: string): boolean {
    return this.nodeMap.has(path);
  }

  hasVisibleNodeForSourcePath(path: string): boolean {
    const normalizedPath = String(path ?? "").trim();
    if (!normalizedPath) return false;
    return this.nodes.some((node) => node.sourcePath === normalizedPath || node.id === normalizedPath);
  }

  hasOuterVisibleNodeForSourcePath(path: string): boolean {
    const normalizedPath = String(path ?? "").trim();
    if (!normalizedPath) return false;
    return this.nodes.some((node) =>
      (node.sourcePath === normalizedPath || node.id === normalizedPath)
      && !node.stateOwnerPath
    );
  }

  uniqueOuterSource(path: string): string | undefined {
    const matches = this.nodes.filter(node => !node.stateOwnerPath && node.sourcePath === path);
    if (matches.length > 1) console.warn("Ambiguous badge source");
    return matches.length === 1 ? matches[0].id : undefined;
  }

  getVisibleNodeIdForSourcePath(path: string): string | null {
    const normalizedPath = String(path ?? "").trim();
    if (!normalizedPath) return null;
    if (this.nodeMap.has(normalizedPath)) return normalizedPath;
    const candidates = this.nodes
      .filter((node) => node.sourcePath === normalizedPath)
      .sort((a, b) => {
        const depthDelta = (a.depth ?? 0) - (b.depth ?? 0);
        if (depthDelta !== 0) return depthDelta;
        return a.id.localeCompare(b.id);
      });
    return candidates[0]?.id ?? null;
  }

  getSelectedNodePaths(): string[] {
    const paths: string[] = [];
    const seen = new Set<string>();
    for (const nodeId of this.graphStore.getSelectedNodeIds()) {
      const node = this.nodeMap.get(nodeId);
      if (!node) continue;
      const ref = this.getGraphNodeMutationRef(node);
      if (!ref || seen.has(ref.path)) continue;
      seen.add(ref.path);
      paths.push(ref.path);
    }
    return paths;
  }

  /**
   * Returns one mutation reference for every selected runtime node instance.
   * Unlike getSelectedNodePaths(), this intentionally preserves duplicate
   * source paths when the same note is represented by more than one node.
   */
  getSelectedNodeRefs(): GraphLinkMutationNodeRef[] {
    return this.graphStore.getSelectedNodeIds()
      .map((nodeId) => this.nodeMap.get(nodeId))
      .filter((node): node is GraphNode => Boolean(node))
      .map((node) => this.getGraphNodeMutationRef(node))
      .filter((ref): ref is GraphLinkMutationNodeRef => Boolean(ref));
  }

  getSelectedNodeCutRefs(): GraphNodeCutSelection[] {
    const claimsByChild = new Map<string, Array<[string, CutExpansionClaim]>>();
    for (const [id, claim] of this.collectCutExpansionClaims()) {
      for (const child of claim.children) {
        const claims = claimsByChild.get(child) ?? [];
        claims.push([id, claim]);
        claimsByChild.set(child, claims);
      }
    }
    return this.getSelectedNodes().map(node => {
      const path = this.getGraphNodeMutationRef(node)?.path ?? node.sourcePath ?? node.id;
      const contextId = node.embeddedInstanceId;
      let origin: GraphCutOrigin;
      const direct = contextId ? node.embeddedRoot || node.embeddedOrigin?.kind === "root"
        : node.id === path && this.rootFilePaths.has(path);
      if (direct) {
        const membership = this.getBadgeMembershipContext(node, path);
        if (membership.kind === "unavailable") {
          origin = membership;
        } else if (membership.kind === "note") {
          origin = { kind: "graph-membership", ownerPath: membership.ownerPath };
        } else {
          origin = {
            kind: "lens-membership", ownerPath: membership.ownerPath, provenance: membership.provenance,
            definition: {
              definitionId: membership.definitionId,
              readProperties: membership.readProperties,
              semantic: "lens",
              direction: membership.discoveryDirection
            }
          };
        }
      } else {
        const owners: Extract<GraphCutOrigin, { kind: "relationship-expansion" }>["owners"][number][] = [];
        const unavailable: string[] = [];
        for (const [expansionId, claim] of claimsByChild.get(node.id) ?? []) {
          const source = this.nodeMap.get(claim.sourceNodeId);
          if (!source || source.embeddedInstanceId !== contextId) {
            unavailable.push("An introducing expansion no longer has a source in this graph context.");
            continue;
          }
          const candidate = this.getCutExpansionCandidate(source, claim.selector, expansionId);
          if (this.normalizeLinkType(claim.selector) === this.normalizeLinkType(NONE_LINK_TYPE)) {
            unavailable.push("This expansion is backed by note-body links.");
          } else if (!candidate) {
            unavailable.push(`The introducing expansion "${claim.selector}" is ambiguous or its definition is unavailable.`);
          } else {
            owners.push({ expansionId, sourceNodeId: source.id, sourcePath: source.sourcePath,
              ...(candidate.definition ? { definition: this.cutDefinition(candidate.definition, candidate.readProperties) }
                : { rawProperty: candidate.property }) });
          }
        }
        origin = owners.length || unavailable.length
          ? { kind: "relationship-expansion", owners, unavailable }
          : { kind: "unavailable", reason: node.embeddedOrigin?.kind === "filter" || this.filterFilePaths.has(path)
            ? "This instance is supplied only by a Base or graph filter."
            : node.embeddedOrigin?.kind === "expansion"
              ? "The introducing expansion is no longer available."
              : "This instance has no property membership. Note-body links cannot be cut." };
      }
      return { nodeId: node.id, path, contextId, origin };
    });
  }

  private cutDefinition(definition: O3LinkType, readProperties: readonly string[]): GraphCutDefinition {
    return { definitionId: definition.definitionId, readProperties: [...readProperties],
      semantic: definition.semantic, direction: definition.linkDiscoveryDirection };
  }

  private getCutExpansionCandidate(source: GraphNode, selector: string, expansionId: string): EdgeCandidate | undefined {
    const exact = this.expansionDefinitionIds.get(expansionId) ?? selector;
    const container = source.embeddedInstanceId ? this.embeddedGraphContainers.get(source.embeddedInstanceId) : undefined;
    const definitions = container
      ? [...container.linkTypes, ...container.visibleLinkTypeDefinitions]
      : [...(this.edgeLinkTypeDefinitions ?? this.activeNodeBadgeLinkTypes), ...this.visibleNodeBadgeLinkTypes,
        ...(this.overlayLinkTypeDefinitions ?? [])];
    const candidates = this.resolveEdgeCandidates([exact], this.menuOptions?.projectBadges?.() ?? definitions);
    return candidates.length === 1 ? candidates[0] : undefined;
  }

  private collectCutExpansionClaims(): Map<string, CutExpansionClaim> {
    const claims = new Map<string, CutExpansionClaim>();
    for (const [id, children] of this.expansionNodes) {
      if (!this.expandedByBadge.has(id)) continue;
      const separator = id.lastIndexOf("::");
      if (separator > 0) claims.set(id, { sourceNodeId: id.slice(0, separator), selector: id.slice(separator + 2), children: new Set(children) });
    }
    for (const node of this.nodes) {
      for (const { origin, linkType, type } of node.expandedVia ?? []) {
        if (type !== "parent" || !this.isParentExpansionActive(origin, linkType)) continue;
        const id = this.badgeKey(origin, linkType);
        const claim = claims.get(id) ?? { sourceNodeId: origin, selector: linkType, children: new Set<string>() };
        claim.children.add(node.id);
        claims.set(id, claim);
      }
    }
    return claims;
  }

  hasGraphKeyboardFocus(): boolean {
    const document = this.container.ownerDocument;
    if (!document.hasFocus()) return false;
    const focused = document.activeElement;
    return !!focused && this.container.contains(focused) && !this.isEditableKeyboardTarget(focused);
  }
  getSelectedNodeCount(): number {
    return this.graphStore.getSelectedNodeCount();
  }

  private getNode(path: string): GraphNode | undefined {
    return this.nodeMap.get(path);
  }

  hasEdge(from: string, to: string, linkType: string): boolean {
    const normalizedFrom = String(from ?? "").trim();
    const normalizedTo = String(to ?? "").trim();
    const normalizedLinkType = this.normalizeLinkType(linkType);
    if (!normalizedFrom || !normalizedTo || !normalizedLinkType) return false;

    return this.edges.some(edge =>
      edge.from === normalizedFrom
      && edge.to === normalizedTo
      && edge.relationship === "parent"
      && edge.linkType === normalizedLinkType
    );
  }

  isParentExpansionActive(originPath: string, linkType: string): boolean {
    const normalizedOrigin = String(originPath ?? "").trim();
    const normalizedLinkType = this.normalizeLinkType(linkType);
    if (!normalizedOrigin || !normalizedLinkType) return false;
    return this.expandedParentRequests.has(this.buildExpandedParentRequestKey(normalizedOrigin, normalizedLinkType));
  }

  refreshExpandedParentLinksForOrigin(originPath: string): boolean {
    const normalizedOrigin = String(originPath ?? "").trim();
    if (!normalizedOrigin) return false;

    const activeRequests = Array.from(this.expandedParentRequests.values())
      .filter((request) =>
        request.origin === normalizedOrigin
        || this.getSourcePathForNodeId(request.origin) === normalizedOrigin
      );
    if (activeRequests.length === 0) return false;

    let changed = false;
    for (const request of activeRequests) {
      this.parentLinkTypeCache.delete(request.origin);
      this.parentLinkTypeCache.delete(normalizedOrigin);
      this.badgesDirty = true;
      this.collapseParentLinks(request.origin, request.linkType);
      changed = this.expandParentLinks(request.origin, request.linkType) || changed;
    }
    if (changed) {
      this.reheatSimulation(0.12, "expanded parent metadata refresh");
    }
    return changed;
  }

  getParentLinkTargets(originPath: string, linkType: string): string[] {
    const normalizedOrigin = String(originPath ?? "").trim();
    const normalizedLinkType = this.normalizeLinkType(linkType);
    if (!normalizedOrigin || !normalizedLinkType) return [];

    const sourcePath = this.getSourcePathForNodeId(normalizedOrigin) || normalizedOrigin;
    const originFile = this.app.vault.getAbstractFileByPath(sourcePath);
    if (!(originFile instanceof TFile)) return [];

    const candidate = this.getExpansionEdgeCandidate(normalizedOrigin, normalizedLinkType);
    return candidate ? this.resolveExpansionTargets(originFile, candidate).map(({ path }) => path) : [];
  }

  expandParentLinks(originPath: string, linkType: string): boolean {
    const normalizedOrigin = String(originPath ?? "").trim();
    const normalizedLinkType = this.normalizeLinkType(linkType);
    if (!normalizedOrigin || !normalizedLinkType) return false;

    const requestKey = this.buildExpandedParentRequestKey(normalizedOrigin, normalizedLinkType);

    const originNode = this.nodeMap.get(normalizedOrigin);
    if (!originNode) {
      this.expandedParentRequests.delete(requestKey);
      return false;
    }

    const sourcePath = this.getSourcePathForNodeId(normalizedOrigin) || normalizedOrigin;
    const originFile = this.app.vault.getAbstractFileByPath(sourcePath);
    if (!(originFile instanceof TFile)) return false;
    const candidate = this.getExpansionEdgeCandidate(normalizedOrigin, normalizedLinkType);
    if (!candidate || (candidate.definition && candidate.definition.semantic !== "parent")) {
      this.expandedParentRequests.delete(requestKey);
      return false;
    }
    const targets = this.resolveExpansionTargets(originFile, candidate);
    if (targets.length === 0) {
      this.expandedParentRequests.delete(requestKey);
      return false;
    }

    for (const target of targets) {
      const targetNodeId = this.ensureExpansionTargetNode(target, normalizedOrigin, normalizedLinkType, {
        anchorNode: originNode,
        preferExistingVisibleTarget: this.isVisibleEdgeProperty(normalizedLinkType),
        expandedVia: {
          type: "parent",
          linkType: normalizedLinkType,
          origin: normalizedOrigin
        }
      });

      this.removeVisibleSemanticEdges(normalizedOrigin, targetNodeId, normalizedLinkType);
      if (this.hasEdge(normalizedOrigin, targetNodeId, normalizedLinkType)) {
        continue;
      }
      this.edges.push({
        from: normalizedOrigin,
        to: targetNodeId,
        type: "parent",
        origin: normalizedOrigin,
        linkType: normalizedLinkType,
        ...(candidate.definition ? { definitionId: candidate.definition.definitionId } : {}),
        relationship: "parent"
      });
      this.nodeConnectionCountsDirty = true;
      this.updateNodeColors([targetNodeId]);
    }

    this.expandedParentRequests.set(requestKey, {
      origin: normalizedOrigin,
      linkType: normalizedLinkType
    });
    this.badgesDirty = true;
    this.requestRender();
    return true;
  }

  collapseParentLinks(
    originPath: string,
    linkType: string
  ): Array<{ origin: string; linkType: string }> {
    const normalizedOrigin = String(originPath ?? "").trim();
    const normalizedLinkType = this.normalizeLinkType(linkType);
    if (!normalizedOrigin || !normalizedLinkType) return [];

    const removedRequests: Array<{ origin: string; linkType: string }> = [];
    const removedRequestKeys = new Set<string>();

    const deleteRequest = (origin: string, type: string) => {
      const key = this.buildExpandedParentRequestKey(origin, type);
      if (removedRequestKeys.has(key)) return;
      removedRequestKeys.add(key);
      this.expandedParentRequests.delete(key);
      removedRequests.push({ origin, linkType: type });
    };

    const pruneTargetNode = (targetId: string, sourceOrigin: string, sourceLinkType: string) => {
      const node = this.nodeMap.get(targetId);
      if (!node) return;

      const refs = (node.expandedVia ?? []).filter(ref =>
        !(ref.origin === sourceOrigin && ref.linkType === sourceLinkType && ref.type === "parent")
      );

      if (refs.length > 0) {
        node.expandedVia = refs;
        return;
      }

      delete node.expandedVia;
      if (this.baseNodeIds.has(targetId)) {
        return;
      }

      const descendantRequests = Array.from(this.expandedParentRequests.values())
        .filter(req => req.origin === targetId);
      for (const req of descendantRequests) {
        collapseByOriginAndLinkType(req.origin, req.linkType);
      }

      this.edges = this.edges.filter(edge =>
        edge.from !== targetId && edge.to !== targetId
      );
      this.nodeConnectionCountsDirty = true;
      this.removeNodeById(targetId);
    };

    const collapseByOriginAndLinkType = (sourceOrigin: string, sourceLinkType: string) => {
      const matchingEdges = this.edges.filter(edge =>
        edge.relationship === "parent"
        && edge.origin === sourceOrigin
        && edge.linkType === sourceLinkType
      );

      deleteRequest(sourceOrigin, sourceLinkType);

      if (matchingEdges.length === 0) {
        return;
      }

      const edgeKeysToRemove = new Set(
        matchingEdges.map(edge => this.buildEdgeKey(edge.from, edge.to, edge.type, edge.linkType))
      );
      this.edges = this.edges.filter(edge => {
        const key = this.buildEdgeKey(edge.from, edge.to, edge.type, edge.linkType);
        return !edgeKeysToRemove.has(key);
      });
      this.nodeConnectionCountsDirty = true;

      const targetIds = new Set(matchingEdges.map(edge => edge.to));
      for (const targetId of targetIds) {
        pruneTargetNode(targetId, sourceOrigin, sourceLinkType);
      }
    };

    collapseByOriginAndLinkType(normalizedOrigin, normalizedLinkType);
    this.parentContainers.delete(
      this.buildExpandedParentRequestKey(normalizedOrigin, normalizedLinkType)
    );
    this.badgesDirty = true;
    this.requestRender();
    return removedRequests;
  }

  setSimulationSettings(settings: Partial<GraphSimulationSettings>) {
    const before = this.buildSimulationSettingsSignature();
    if (Number.isFinite(settings.repulsionStrength)) {
      this.repulsionStrength = Number(settings.repulsionStrength);
    }
    if (Number.isFinite(settings.centerStrength)) {
      this.centerStrength = Number(settings.centerStrength);
    }
    if (Number.isFinite(settings.nodeRadius)) {
      this.nodeRadius = Number(settings.nodeRadius);
    }
    if (Number.isFinite(settings.nodeConnectionSizeMultiplier)) {
      this.nodeConnectionSizeMultiplier = Number(settings.nodeConnectionSizeMultiplier);
    }
    if (Number.isFinite(settings.nearRestVelocityThreshold)) {
      this.nearRestVelocityThreshold = Number(settings.nearRestVelocityThreshold);
    }
    if (Number.isFinite(settings.restVelocityThreshold)) {
      this.restVelocityThreshold = Number(settings.restVelocityThreshold);
    }
    if (Number.isFinite(settings.textFadeThreshold)) {
      this.textFadeThreshold = this.normalizeTextFadeThreshold(settings.textFadeThreshold);
    }
    this.syncSettingControls();
    const after = this.buildSimulationSettingsSignature();
    if (after !== before) {
      this.freezeExistingNodesForTopologyUpdate(this.getCurrentNodeIdSet());
      this.startSimulation();
    }
    this.requestRender();
  }

  setBadgeFarViewThreshold(value: number): void {
    const next = this.normalizeBadgeFarViewThreshold(value);
    if (next === this.badgeFarViewThreshold) return;
    this.badgeFarViewThreshold = next;
    this.badgesDirty = true;
    this.requestRender();
  }

  getNodeCount(): number {
    return this.nodes.length;
  }

  getEdgeCount(): number {
    return this.edges.length;
  }

  async exportImage(options: GraphImageExportOptions): Promise<Blob> {
    if (!this.canvas || !this.ctx) {
      throw new Error("Graph canvas is not initialized.");
    }
    const area = options.area === "fit-to-content" ? "fit-to-content" : "current-viewport";
    const previousCanvas = this.canvas;
    const previousCtx = this.ctx;
    const previousCamera = { ...this.camera };
    const previousBackgroundColor = this.graphBackgroundColor;
    const previousSuppressDomOverlayRender = this.suppressDomOverlayRender;

    const exportBounds = area === "fit-to-content"
      ? this.getRenderableGraphBounds(Number.isFinite(Number(options.padding)) ? Math.max(0, Number(options.padding)) : 48)
      : this.getCurrentViewportWorldBounds();
    const size = area === "fit-to-content"
      ? this.getExportCanvasSizeForWorldBounds(exportBounds)
      : {
          width: Math.max(1, previousCanvas.width),
          height: Math.max(1, previousCanvas.height),
          zoom: previousCamera.zoom
        };

    const exportCanvas = this.createElement("canvas");
    exportCanvas.width = size.width;
    exportCanvas.height = size.height;
    const exportCtx = exportCanvas.getContext("2d");
    if (!exportCtx) {
      throw new Error("Could not create export canvas context.");
    }

    try {
      this.canvas = exportCanvas;
      this.ctx = exportCtx;
      this.camera = area === "fit-to-content"
        ? {
            zoom: size.zoom,
            x: -exportBounds.left,
            y: -exportBounds.top
          }
        : { ...previousCamera };
      this.graphBackgroundColor = options.backgroundColor === undefined
        ? previousBackgroundColor
        : this.normalizeCssColor(options.backgroundColor) ?? null;
      this.suppressDomOverlayRender = true;
      this.draw();
      return await this.canvasToPngBlob(exportCanvas);
    } finally {
      this.canvas = previousCanvas;
      this.ctx = previousCtx;
      this.camera = previousCamera;
      this.graphBackgroundColor = previousBackgroundColor;
      this.suppressDomOverlayRender = previousSuppressDomOverlayRender;
      this.safeDraw();
    }
  }

  private canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error("Could not encode graph image."));
        }
      }, "image/png");
    });
  }

  private getCurrentViewportWorldBounds(): { left: number; top: number; right: number; bottom: number } {
    const zoom = Math.max(0.001, this.camera.zoom);
    return {
      left: -this.camera.x,
      top: -this.camera.y,
      right: (this.canvas.width / zoom) - this.camera.x,
      bottom: (this.canvas.height / zoom) - this.camera.y
    };
  }

  private getExportCanvasSizeForWorldBounds(bounds: { left: number; top: number; right: number; bottom: number }): {
    width: number;
    height: number;
    zoom: number;
  } {
    const worldWidth = Math.max(1, bounds.right - bounds.left);
    const worldHeight = Math.max(1, bounds.bottom - bounds.top);
    const maxDimension = 4096;
    const preferredZoom = Math.min(2, Math.max(0.2, this.camera.zoom || 1));
    const zoom = Math.min(preferredZoom, maxDimension / Math.max(worldWidth, worldHeight));
    return {
      width: Math.max(1, Math.ceil(worldWidth * zoom)),
      height: Math.max(1, Math.ceil(worldHeight * zoom)),
      zoom
    };
  }

  private getRenderableGraphBounds(padding: number): { left: number; top: number; right: number; bottom: number } {
    let left = Number.POSITIVE_INFINITY;
    let top = Number.POSITIVE_INFINITY;
    let right = Number.NEGATIVE_INFINITY;
    let bottom = Number.NEGATIVE_INFINITY;
    const addBounds = (bounds: { left: number; top: number; right: number; bottom: number }): void => {
      if (![bounds.left, bounds.top, bounds.right, bounds.bottom].every(Number.isFinite)) return;
      left = Math.min(left, bounds.left);
      top = Math.min(top, bounds.top);
      right = Math.max(right, bounds.right);
      bottom = Math.max(bottom, bounds.bottom);
    };

    for (const node of this.nodes) {
      const center = this.getRenderedNodeCenter(node);
      const radius = this.getRenderedNodeRadius(node);
      addBounds({
        left: center.x - radius - 80,
        top: center.y - radius - 20,
        right: center.x + radius + 80,
        bottom: center.y + radius + 34
      });
    }
    for (const container of this.parentContainers.values()) {
      addBounds(this.getRenderedContainerBounds(container));
    }
    for (const container of this.embeddedGraphContainers.values()) {
      addBounds(this.getGraphLensBounds(container));
    }

    if (!Number.isFinite(left) || !Number.isFinite(top) || !Number.isFinite(right) || !Number.isFinite(bottom)) {
      return this.getCurrentViewportWorldBounds();
    }
    return {
      left: left - padding,
      top: top - padding,
      right: right + padding,
      bottom: bottom + padding
    };
  }

  fitToNodes(options?: { padding?: number; maxZoom?: number }): void {
    if (!this.canvas) return;
    if (this.nodes.length === 0) return;

    const padding = Number.isFinite(Number(options?.padding))
      ? Math.max(0, Number(options?.padding))
      : 48;
    const maxZoom = Number.isFinite(Number(options?.maxZoom))
      ? Math.max(0.1, Number(options?.maxZoom))
      : 1.6;

    let minX = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    for (const node of this.nodes) {
      minX = Math.min(minX, node.x);
      maxX = Math.max(maxX, node.x);
      minY = Math.min(minY, node.y);
      maxY = Math.max(maxY, node.y);
    }

    const worldWidth = Math.max(1, maxX - minX);
    const worldHeight = Math.max(1, maxY - minY);
    const canvasWidth = Math.max(1, this.canvas.width);
    const canvasHeight = Math.max(1, this.canvas.height);
    const zoomX = (canvasWidth - (padding * 2)) / worldWidth;
    const zoomY = (canvasHeight - (padding * 2)) / worldHeight;
    const nextZoom = this.clamp(Math.min(zoomX, zoomY, maxZoom), 0.1, 5);

    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;

    this.camera.zoom = nextZoom;
    this.camera.x = (canvasWidth / (2 * nextZoom)) - centerX;
    this.camera.y = (canvasHeight / (2 * nextZoom)) - centerY;
    this.lastEmittedViewport = null;
    this.safeDraw();
    this.emitViewportChanged();
  }

  setLinkTypeMenuSize(size: Partial<LinkTypeMenuSize> | null | undefined): void {
    const next = this.normalizeMenuSize(size);
    this.menuOptions.initialLinkTypeMenuSize = next;
    if (!this.menuPanel) {
      return;
    }
    this.suppressMenuSizeChangedEvents = true;
    setStyle(this.menuPanel, "width", `${next.width}px`);
    setStyle(this.menuPanel, "height", `${next.height}px`);
    window.setTimeout(() => {
      this.suppressMenuSizeChangedEvents = false;
    }, 0);
  }

  setRootNodeRingColor(color: string): void {
    const normalized = String(color ?? "").trim();
    if (!normalized) return;
    this.rootNodeRingColor = normalized;
    this.requestRender();
  }

  setActiveNodeRingColor(color: string): void {
    const normalized = String(color ?? "").trim();
    if (!normalized) return;
    this.activeNodeRingColor = normalized;
    this.requestRender();
  }

  setNearestActiveLinkedNodeIndicator(settings: {
    enabled?: boolean;
    color?: string;
    opacityPercent?: number;
  }): void {
    if (typeof settings.enabled === "boolean") {
      this.nearestActiveLinkedNodeEnabled = settings.enabled;
    }
    const color = String(settings.color ?? "").trim();
    if (color) {
      this.nearestActiveLinkedNodeColor = color;
    }
    const opacity = Number(settings.opacityPercent);
    if (Number.isFinite(opacity)) {
      this.nearestActiveLinkedNodeOpacityPercent = Math.max(0, Math.min(100, Math.round(opacity)));
    }
    this.refreshNearestActiveLinkedNode();
    this.requestRender();
  }

  setShowAllLinkTypeBadgesKey(key: string): void {
    const normalized = this.normalizeKeyboardKey(key);
    if (!normalized) return;
    this.showAllLinkTypeBadgesKey = normalized;
    if (this.showAllLinkTypeBadgesHeld) {
      this.showAllLinkTypeBadgesHeld = false;
      this.badgesDirty = true;
      this.requestRender();
    }
  }

  setFreezeGraphKey(key: string): void {
    const normalized = this.normalizeKeyboardKey(key);
    if (!normalized) return;
    this.freezeGraphKey = normalized;
    if (this.simulationFrozenByHotkey) {
      this.simulationFrozenByHotkey = false;
      this.requestRender();
    }
  }

  setGraphPropertyKeys(keys: Partial<GraphPropertyKeys>): void {
    this.graphPropertyKeys = normalizeGraphPropertyKeys(keys);
    this.requestRender();
  }

  setSubnodeOpacityPercent(percent: number): void {
    this.subnodeOpacity = this.normalizeOpacityPercent(percent, 78) / 100;
    this.requestRender();
  }

  setIconOpacityPercent(percent: number): void {
    this.iconOpacity = this.normalizeOpacityPercent(percent, 100) / 100;
    this.requestRender();
  }

  private normalizeOpacityPercent(percent: unknown, fallback: number): number {
    const parsed = Number(percent);
    return Number.isFinite(parsed) ? this.clamp(parsed, 0, 100) : fallback;
  }

  private normalizeTextFadeThreshold(value: unknown): number {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? this.clamp(parsed, 0, 100) : 97;
  }

  private normalizeBadgeFarViewThreshold(value: unknown): number {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? this.clamp(parsed, 0.1, 5) : 0.55;
  }

  private normalizeKeyboardKey(key: unknown): string {
    return String(key ?? "").trim().toLowerCase();
  }

  private isEditableKeyboardTarget(target: EventTarget | null): boolean {
    if (!this.isHTMLElement(target)) return false;
    const tagName = target.tagName.toLowerCase();
    return tagName === "input"
      || tagName === "textarea"
      || tagName === "select"
      || target.isContentEditable
      || Boolean(target.closest(".cm-editor, .metadata-property, [contenteditable=true], input, textarea, select"));
  }

  getLinkTypeMenuSize(): LinkTypeMenuSize {
    if (!this.menuPanel) {
      return this.normalizeMenuSize(this.menuOptions.initialLinkTypeMenuSize);
    }
    const rect = this.menuPanel.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      return this.normalizeMenuSize({ width: rect.width, height: rect.height });
    }
    return this.normalizeMenuSize({
      width: Number.parseFloat(this.menuPanel.style.width),
      height: Number.parseFloat(this.menuPanel.style.height)
    });
  }

  getRuntimeNodeSnapshots(): O3GraphRuntimeNodeSnapshot[] {
    return this.nodes.filter((node) => !node.stateOwnerPath).map((node) => {
      const owner = this.getPrimaryNodeOwner(node.id);
      const origin = node.id === node.sourcePath && this.rootFilePaths.has(node.sourcePath)
        ? { kind: "root" as const }
        : node.id === node.sourcePath && this.filterFilePaths.has(node.sourcePath)
          ? { kind: "filter" as const, ...(this.currentFilterId ? { filterId: this.currentFilterId } : {}) }
        : owner ? {
            kind: "expansion" as const,
            sourceNodeId: owner.sourceNodeId,
            linkType: owner.linkType,
            ...(node.id !== node.sourcePath ? { duplicate: true } : {})
          }
        : node.isBase
          ? { kind: "root" as const }
          : { kind: "filter" as const, ...(this.filterFilePaths.has(node.sourcePath) && this.currentFilterId ? { filterId: this.currentFilterId } : {}) };
      return {
        nodeId: node.id,
        path: node.sourcePath,
        x: node.x,
        y: node.y,
        pinned: Boolean(node.isPinned || this.pinnedNodePaths.has(node.id)),
        origin,
        badges: this.getNodeBadgeSnapshot(node.id)
      };
    });
  }

  /**
   * Entry point for new read-only features during the architecture migration.
   * Callers receive GraphQueries, never the engine's mutable maps and arrays.
   */
  getArchitectureQueries(): GraphQueries {
    return this.architectureQueries;
  }

  /** Builds normalized shadow input for explicit diagnostics; it never steps physics. */
  captureArchitecturePhysicsInput(frameSequence = 0): GraphPhysicsShadowInputCapture {
    return this.architecturePhysicsShadow.capture(frameSequence);
  }

  /** Explicitly emits one compact shadow observation; there is no automatic sink. */
  observeArchitecturePhysicsInput(
    sink: GraphPhysicsShadowObservationSink,
    frameSequence = 0,
    expected?: GraphPhysicsShadowSummary
  ): GraphPhysicsShadowObservation {
    return new GraphPhysicsShadowObserver(sink).observe(
      this.captureArchitecturePhysicsInput(frameSequence),
      expected
    );
  }

  /** Copies current legacy motion for explicit parity diagnostics only. */
  captureLegacyKinematicsFrame(sequence = 0): LegacyGraphKinematicsReadResult {
    return new LegacyGraphKinematicsAdapter({
      sequence,
      structuralRevision: this.legacyStructuralRevision,
      nodes: this.nodes.map((node) => ({
        nodeId: node.id,
        position: { x: node.x, y: node.y },
        velocity: { x: node.vx, y: node.vy }
      }))
    }).getFrame();
  }

  /** Captures compact input and motion evidence with an exact revision check. */
  captureArchitecturePhysicsSample(sequence = 0): GraphPhysicsShadowSample {
    return this.architecturePhysicsSample.capture(sequence);
  }

  /** Compares current motion with a zero-step detached engine; never advances either side. */
  compareArchitecturePhysicsParity(
    sequence = 0,
    options: GraphKinematicsComparisonOptions = {}
  ): GraphPhysicsParityResult {
    return this.architecturePhysicsParity.compare(sequence, options);
  }

  /**
   * Copies the current legacy runtime into the temporary adapter contract.
   * This method performs no mutation and can be removed once GraphStore owns
   * these state categories.
   */
  getLegacyGraphReadState(): LegacyGraphReadState {
    const existingNodeIds = new Set(this.nodes.map((node) => node.id));
    const nodes: LegacyGraphReadNode[] = this.nodes.map((node) => {
      const contextId = contextIdForLegacyNode(node.embeddedInstanceId);
      const owner = this.getPrimaryNodeOwner(node.id);
      const origin = node.embeddedInstanceId
        ? {
            kind: "embedded-graph" as const,
            lensId: node.embeddedInstanceId,
            sourceNodeId: node.embeddedSourceNodeId ?? node.id
          }
        : owner
          ? {
              kind: "badge-expansion" as const,
              expansionId: this.badgeKey(owner.sourceNodeId, owner.linkType),
              sourceNodeId: owner.sourceNodeId
            }
          : node.isBase || this.rootFilePaths.has(node.sourcePath)
            ? { kind: "root" as const }
            : { kind: "filter" as const, filterId: this.currentFilterId ?? "legacy-filter" };

      return {
        id: node.id,
        noteId: node.sourcePath,
        noteName: node.label,
        contextId,
        position: { x: node.x, y: node.y },
        velocity: { x: node.vx, y: node.vy },
        radius: this.getEffectiveNodeRadius(node),
        pinned: Boolean(node.isPinned || this.pinnedNodePaths.has(node.id)),
        selected: this.graphStore.isNodeSelected(node.id),
        origin
      };
    });

    const expansions: LegacyGraphReadExpansion[] = [];
    for (const [expansionId, expansionNodeIds] of this.expansionNodes) {
      const separator = expansionId.lastIndexOf("::");
      if (separator <= 0) continue;
      const sourceNodeId = expansionId.slice(0, separator);
      const linkTypeId = this.normalizeLinkType(expansionId.slice(separator + 2));
      const sourceNode = this.nodeMap.get(sourceNodeId);
      if (!sourceNode || !linkTypeId) continue;
      const ownedNodeIds = uniqueExistingNodeIds(expansionNodeIds, existingNodeIds);
      const ownedNodeIdSet = new Set(ownedNodeIds);
      const ownedEdgeIds = this.edges
        .filter((edge) =>
          edge.from === sourceNodeId
          && ownedNodeIdSet.has(edge.to)
          && this.normalizeLinkType(edge.linkType ?? edge.type) === linkTypeId
        )
        .map((edge) => {
          const legacyId = `${edge.mode === "overlay" ? "overlay" : "edge"}::${this.buildEdgeKey(
            edge.from,
            edge.to,
            edge.type,
            edge.linkType
          )}`;
          return resolveLegacyGraphEdgeIdentity({
            legacyId,
            badgeExpansionId: createGraphBadgeExpansionEdgeId(
              edge.from,
              edge.to,
              linkTypeId
            ),
            ownedByBadgeExpansion: true,
            ...(edge.relationship ? { relationship: edge.relationship } : {}),
            ...(edge.mode ? { mode: edge.mode } : {})
          }).id;
        });
      const childExpansionIds = Array.from(this.expansionParent.entries())
        .filter(([, parentId]) => parentId === expansionId)
        .map(([childId]) => childId);

      expansions.push({
        id: expansionId,
        sourceNodeId,
        sourceNoteId: sourceNode.sourcePath,
        linkTypeId,
        contextId: sourceNode.embeddedInstanceId
          ? contextIdForLegacyNode(sourceNode.embeddedInstanceId)
          : ROOT_GRAPH_CONTEXT_ID,
        ownedNodeIds,
        ownedEdgeIds,
        childExpansionIds
      });
    }

    const badgesById = new Map<string, LegacyGraphReadBadge>();
    for (const node of this.nodes) {
      for (const linkType of this.getPersistableBadgeLinkTypesForNode(node)) {
        const legacyLinkTypeId = this.linkTypeLegacyId(linkType);
        const linkTypeId = this.linkTypeBadgeId(linkType);
        if (!legacyLinkTypeId || !linkTypeId) continue;
        const id = this.badgeKey(node.id, linkTypeId);
        const semantic = linkType.semantic === "parent"
          ? "parent" as const
          : linkType.semantic === "lens"
            ? "lens" as const
            : "link" as const;
        const expanded = semantic === "parent"
          ? this.isParentExpansionActive(node.id, legacyLinkTypeId)
          : this.isBadgeExpansionExpanded(id);
        badgesById.set(id, {
          id,
          nodeId: node.id,
          linkTypeId,
          legacyLinkTypeId,
          definitionReference: linkType.definitionId,
          contextId: contextIdForLegacyNode(node.embeddedInstanceId),
          label: String(linkType.key ?? linkType.property ?? "").trim() || legacyLinkTypeId,
          color: this.getBadgeBaseColor(legacyLinkTypeId, linkType.color),
          state: expanded ? "expanded" : "collapsed",
          semantic,
          iconKind: getLinkTypeBadgeIconKind(linkType),
          ...(linkType.linkTypeIcon ? { linkTypeIcon: linkType.linkTypeIcon } : {}),
          hasRelationships: this.hasBadgeYamlLinksForLinkType(node.sourcePath, linkType),
          duplicateNodes: linkType.linkDuplicateNodes === true,
          ...(expanded && (this.expansionNodes.has(id) || this.expansionNodes.has(this.badgeKey(node.id, legacyLinkTypeId)))
            ? { expansionId: id }
            : {})
        });
      }
    }
    const badges = Array.from(badgesById.values());

    const edges: LegacyGraphReadEdge[] = this.edges.flatMap((edge) => {
      const fromNode = this.nodeMap.get(edge.from);
      const toNode = this.nodeMap.get(edge.to);
      const linkTypeId = this.normalizeLinkType(edge.linkType ?? edge.type);
      if (!fromNode || !toNode || !linkTypeId) return [];
      const sharedEmbeddedContext = fromNode.embeddedInstanceId
        && fromNode.embeddedInstanceId === toNode.embeddedInstanceId
        ? fromNode.embeddedInstanceId
        : undefined;
      const legacyId = `${edge.mode === "overlay" ? "overlay" : "edge"}::${this.buildEdgeKey(edge.from, edge.to, edge.type, edge.linkType)}`;
      const badgeExpansionId = createGraphBadgeExpansionEdgeId(
        edge.from,
        edge.to,
        linkTypeId
      );
      const ownedByBadgeExpansion = expansions.some((expansion) =>
        expansion.ownedEdgeIds.includes(legacyId)
        || expansion.ownedEdgeIds.includes(badgeExpansionId)
      );
      const identity = resolveLegacyGraphEdgeIdentity({
        legacyId,
        badgeExpansionId,
        ownedByBadgeExpansion,
        ...(edge.relationship ? { relationship: edge.relationship } : {}),
        ...(edge.mode ? { mode: edge.mode } : {})
      });
      return [{
        id: identity.id,
        fromNodeId: edge.from,
        toNodeId: edge.to,
        linkTypeId,
        contextId: contextIdForLegacyNode(sharedEmbeddedContext),
        origin: identity.origin
      }];
    });

    const lenses: LegacyGraphReadLens[] = Array.from(this.embeddedGraphContainers.values()).map((container) => {
      const bounds = this.getGraphLensBounds(container);
      const zoom = Number(container.viewZoom);
      const panX = Number(container.viewPanX);
      const panY = Number(container.viewPanY);
      return {
        id: container.key,
        sourceNodeId: container.origin,
        documentId: container.graphPath,
        contextId: contextIdForLegacyNode(container.key),
        bounds: { ...bounds },
        viewport: {
          x: Number.isFinite(panX) ? panX : 0,
          y: Number.isFinite(panY) ? panY : 0,
          zoom: Number.isFinite(zoom) && zoom > 0 ? zoom : 1
        },
        locked: container.interactionLocked === true
          || this.lockedEmbeddedGraphContainerKeys.has(container.key),
        maximized: container.lensMaximized === true
      };
    });

    return { nodes, badges, edges, expansions, lenses };
  }

  /** Copies live physics inputs for dormant architecture comparison and composition. */
  getLegacyPhysicsReadState(): LegacyGraphPhysicsReadState {
    const positionFor = (node: GraphNode) => ({
      x: Number.isFinite(node.lockX) ? Number(node.lockX) : node.x,
      y: Number.isFinite(node.lockY) ? Number(node.lockY) : node.y
    });
    const dragNodeIds = new Set(this.draggedNodeOriginPositions.keys());
    if (this.draggedNode) dragNodeIds.add(this.draggedNode.id);
    const focalLocks = this.nodes
      .filter((node) => node.isLocked === true)
      .filter((node) => !node.isPinned && !this.repositioningPinnedNodeIds.has(node.id))
      .map((node) => ({ nodeId: node.id, position: positionFor(node) }));
    const pinRepositionLocks = Array.from(this.repositioningPinnedNodeIds)
      .flatMap((nodeId) => {
        const node = this.nodeMap.get(nodeId);
        return node ? [{ nodeId, position: { x: node.x, y: node.y } }] : [];
      });
    const dragTargets = Array.from(dragNodeIds).flatMap((nodeId) => {
      const node = this.nodeMap.get(nodeId);
      return node ? [{ nodeId, position: { x: node.x, y: node.y } }] : [];
    });
    const parentContainers = Array.from(this.parentContainers.values()).map((container) => ({
      key: container.key,
      kind: "parent" as const,
      originNodeId: container.origin,
      memberNodeIds: Array.from(container.memberIds),
      left: container.left,
      top: container.top,
      right: container.right,
      bottom: container.bottom
    }));
    const embeddedContainers = Array.from(this.embeddedGraphContainers.values()).map((container) => ({
      key: container.key,
      kind: "embedded" as const,
      originNodeId: container.origin,
      memberNodeIds: Array.from(container.memberIds),
      left: container.left,
      top: container.top,
      right: container.right,
      bottom: container.bottom,
      linkForce: container.linkForce
    }));

    return {
      settings: {
        simulation: {
          repulsionStrength: this.repulsionStrength,
          centerStrength: this.centerStrength,
          nearRestVelocityThreshold: this.nearRestVelocityThreshold,
          restVelocityThreshold: this.restVelocityThreshold,
          nodeRadius: this.nodeRadius
        },
        activeLinkTypes: this.activeNodeBadgeLinkTypes.filter(allowsRelationshipEdges).map((linkType) => ({
          property: linkType.property,
          linkType: linkType.linkType,
          linkDistance: explicitPosition(linkType, "linkDistance"),
          linkForce: explicitPosition(linkType, "linkForce"),
          linkDirection: linkType.linkDirection,
          linkXAxis: explicitPosition(linkType, "linkXAxis"),
          linkYAxis: explicitPosition(linkType, "linkYAxis")
        })),
        runtimeOverrides: Object.fromEntries(
          Array.from(this.linkTypePhysics, ([id, config]) => [id, { ...config }])
        )
      },
      constraints: {
        simulationFrozen: this.simulationFrozenByHotkey,
        focalLocks,
        pinRepositionLocks,
        dragTargets,
        directionTargets: Array.from(
          this.directionLockedNodeTargets,
          ([nodeId, position]) => ({ nodeId, position: { ...position } })
        ),
        velocityFreezes: {
          "topology-update": Array.from(this.topologyUpdateFrozenNodeIds),
          // Legacy diagnostics call the marquee constraint "alt-drag".
          "alt-drag": Array.from(this.marqueeFrozenNodeIds),
          "lens-owner": Array.from(this.embeddedGraphContainers.values(), (item) => item.origin),
          "dragged-lens-descendant": Array.from(this.getDraggedLensDescendantNodeIds())
        }
      },
      containers: [...parentContainers, ...embeddedContainers]
    };
  }

  private getPrimaryNodeOwner(nodeId: string): { sourceNodeId: string; linkType: string } | null {
    const expandedRef = this.nodeMap.get(nodeId)?.expandedVia?.[0];
    if (expandedRef) {
      return {
        sourceNodeId: expandedRef.origin,
        linkType: this.normalizeLinkType(expandedRef.linkType)
      };
    }

    const owners = this.nodeOwners.get(nodeId);
    // Retain the source that reached this occurrence before any back edge.
    const ownerKey = owners?.values().next().value;
    if (!ownerKey) return null;
    const separator = ownerKey.lastIndexOf("::");
    if (separator <= 0) return null;
    const sourceNodeId = ownerKey.slice(0, separator);
    const linkType = this.normalizeLinkType(ownerKey.slice(separator + 2));
    if (!sourceNodeId || !linkType) return null;
    return { sourceNodeId, linkType };
  }

  private getNodeBadgeSnapshot(nodeId: string): Record<string, "expanded" | "collapsed"> {
    const badges: Record<string, "expanded" | "collapsed"> = {};
    const node = this.nodeMap.get(nodeId);
    const nodeLinkTypes = node ? this.getPersistableBadgeLinkTypesForNode(node) : this.activeNodeBadgeLinkTypes;
    const linkTypes = nodeLinkTypes.length > 0
      ? nodeLinkTypes.map((linkType) => String(linkType.property ?? ""))
      : Array.from(this.availableLinkTypes);
    for (const rawLinkType of linkTypes) {
      const linkType = this.normalizeLinkType(rawLinkType);
      if (!linkType) continue;
      const expanded = this.getLinkTypeSemantic(linkType) === "parent"
        ? this.isParentExpansionActive(nodeId, linkType)
        : this.expandedByBadge.has(this.badgeKey(nodeId, linkType));
      badges[linkType] = expanded
        ? "expanded"
        : "collapsed";
    }
    return badges;
  }

  setLayout(layoutId: string): void {
    const nextId = this.normalizeLayoutId(layoutId);
    const nextOption = this.layoutOptions.find((option) => option.id === nextId && option.enabled !== false);
    if (!nextOption) {
      return;
    }
    if (nextId === this.activeLayoutId) {
      return;
    }

    this.activeLayoutId = nextId;
    if (this.settingsOpen) {
      this.buildSettingsMenu();
    }
    this.menuOptions.onLayoutChange?.(this.activeLayoutId);
  }

  getLayout(): string {
    return this.activeLayoutId;
  }

  getLayoutOptions(): GraphLayoutOption[] {
    return this.layoutOptions.map((option) => ({ ...option }));
  }

  setNodeDragHoldDurationMs(durationMs: number) {
    if (!Number.isFinite(durationMs)) return;
    this.dragHoldDurationMs = Math.max(0, Number(durationMs));
  }

  setHideNodesWithoutSelectedLinkTypes(enabled: boolean) {
    this.hideNodesWithoutSelectedLinkTypes = Boolean(enabled);
    if (this.settingsOpen) {
      this.buildSettingsMenu();
    }
    this.rebuildEdges(this.lastFiles, this.lastLinkTypeSourceFiles);
  }

  private syncSettingControls() {
    const values: GraphSimulationSettings = {
      repulsionStrength: this.repulsionStrength,
      centerStrength: this.centerStrength,
      nodeRadius: this.nodeRadius,
      nodeConnectionSizeMultiplier: this.nodeConnectionSizeMultiplier,
      nearRestVelocityThreshold: this.nearRestVelocityThreshold,
      restVelocityThreshold: this.restVelocityThreshold,
      textFadeThreshold: this.textFadeThreshold
    };

    for (const key of Object.keys(values) as (keyof GraphSimulationSettings)[]) {
      const control = this.settingControls[key];
      if (!control) continue;
      const value = values[key];
      control.slider.value = String(value);
      control.valueText.textContent = control.formatter(value);
    }
  }

  private debug(event: string, payload?: Record<string, unknown>) {
    if (!this.debugEnabled) return;
    void event;
    void payload;
  }

  private isHTMLElement(value: unknown): value is HTMLElement {
    if (!value || typeof value !== "object") return false;
    const ownerDocument = "ownerDocument" in value
      ? (value as { ownerDocument?: Document | null }).ownerDocument
      : null;
    const ownerWindow = ownerDocument?.defaultView ?? window;
    return value instanceof ownerWindow.HTMLElement;
  }

  private createElement<K extends keyof HTMLElementTagNameMap>(tagName: K): HTMLElementTagNameMap[K] {
    return createEl(tagName);
  }
}

/* eslint-enable @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-redundant-type-constituents, @typescript-eslint/no-unnecessary-type-assertion -- Re-enable dynamic-data lint rules after this module. */
