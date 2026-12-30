import { defaultFreeze } from "./gantt/EditAction";
import { graphDefaults } from "./ProjectGraph";
import { O3GraphStateStore } from "./O3GraphStateStore";
import { resolveProjectSelection, type ProjectSelection } from "./ProjectSelection";
import { LinkTypesModal } from "./LinkTypesModal";
import { editorValues, linkProperties, LinkTypeDefinitions } from "./LinkTypeDefinitions";
import { queueGraphDocumentMutation } from "./GraphDocumentMutationQueue";
import { GraphRootDrop } from "./GraphRootDrop";
import { resolveEffectiveRootProperties, writableRootProperties } from "./GraphRootPropertyResolver";
import { reconcileRootSnapshots, reconcileEmbeddedRootMembership } from "./GraphRootSnapshotReconciliation";
import { publishGraphNodeLinks } from "./GraphNodeClipboard";
import { resolveBodyFiles, resolveDirectRoots, resolveProjectMembership, type ProjectMembership } from "./ProjectMembership";
import type { GraphBadgeBatchCommitted, GraphBadgeMembershipResult, GraphLinkMutationNodeRef } from "./graph-application/GraphLinkMutation";
import type { GraphNodeCutSelection } from "./graph-application/GraphNodeCutService";
import { isGraphNodeCutActive, isGraphNodeCutHolder, type GraphCutChange, type ObsidianGraphNodeCutHost } from "./ObsidianGraphNodeCutHost";
/* eslint-disable @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-redundant-type-constituents, @typescript-eslint/no-unnecessary-type-assertion -- NosyGraph parses Obsidian frontmatter, Bases data, and persisted graph JSON whose shapes are validated at runtime. */
import { ButtonComponent, EditableFileView, Modal, Notice, WorkspaceLeaf, type ViewStateResult, parseYaml, stringifyYaml, TFile, TFolder } from "obsidian";
import { loadGraphLocalStorage, saveGraphLocalStorage, parseGraphPropertyId } from "./ObsidianCompatibility";
import { setStyle } from "./domStyle";
import { hasNonEmptyGraphValue, isObsidianGraphCapable } from "./ObsidianGraphCapability";
import type { ObsidianGraphTabController } from "./ObsidianGraphTabController";
import type { GraphTabSelection } from "./graph-application/GraphTabSession";
import {
  DIRECTION_GRAPH_LAYOUT_ID,
  FORCE_GRAPH_LAYOUT_ID,
  GraphEngine,
  restoreEmbeddedGraphDefinition,
  type GraphImageExportArea,
  type GraphLineStyle,
  type GraphLayoutOption,
  type EmbeddedGraphDefinition,
  type LinkTypeMenuSize,
  type GraphSimulationSettings,
  type LinkTypePhysicsConfig,
  type ActiveLinkedVisibleNodeCandidate,
} from "./GraphEngine";
import { O3GraphDependencyWatcher } from "./O3GraphDependencyWatcher";
import { O3GraphState, type O3GraphEmbeddedGraphState, type O3GraphEmbeddedLensState, type O3GraphRuntimeNodeSnapshot } from "./O3GraphState";
import { O3GraphDocumentStore, type O3GraphDocumentWriteReason } from "./O3GraphDocumentStore";
import {
  resolveEmbeddedGraphPersistenceOwner,
  shouldPersistEmbeddedGraphRuntime
} from "./graph-application/EmbeddedGraphPersistencePolicy";
import { requestGraphBadgeInput, type GraphBadgeInputIntegration } from "./ObsidianGraphBadgeInputHost";
import { ObsidianGraphLinkMutationHandler } from "./ObsidianGraphLinkMutationHandler";
import { ObsidianGraphNodeOpenHandler } from "./ObsidianGraphNodeOpenHandler";
import { ObsidianGraphRootInputHandler } from "./ObsidianGraphRootInputHandler";
import { offerRootConfiguration, ObsidianGraphRootPropertyMutationHandler } from "./ObsidianGraphRootPropertyMutationHandler";
import { ObsidianBaseViewFilterResolver, type ConnectedBaseFilterResult } from "./ObsidianBaseViewFilterResolver";
import type { ExpandedNodeState, GraphViewState } from "./GraphState";
import { readStyleSelection, loadStyleRules, evaluateStyle } from "./GroupSelection";
import { O3LinkType } from "./O3LinkType";
import { LinkTypeRegistry } from "./LinkTypeRegistry";
import { CreateLinkTypeModal, type CreateLinkTypePayload } from "./CreateLinkTypeModal";
import type { GraphEvent } from "./GraphEvents";
import { GraphModel } from "./GraphModel";
import { visibleSelectors } from "./GraphLenses";
import { resolveVisibleRelationshipDefinitions } from "./graph-application/GraphRelationshipEdgePolicy";
import { extractInternalLinkCandidates, NONE_LINK_TYPE, resolveWikiLinkArray } from "./linkResolver";
import { StateManager } from "./StateManager";
import { renameRootLinkValue } from "./GraphRootLinkRename";
import type { GraphGroupingRule as GroupRule } from "./GraphGroupingRules";
import {
  DEFAULT_GRAPH_PROPERTY_KEYS,
  type GraphPropertyKeys,
  normalizeGraphPropertyKeys,
  readFrontmatterPropertyByKey,
  writeFrontmatterProperty,
  hasFrontmatterProperty
} from "./GraphPropertyKeys";
import {
  DEFAULT_NOTE_TYPE_IDENTIFIERS,
  type NoteTypeIdentifierSettings,
  frontmatterMatchesIdentifier,
  normalizeNoteTypeIdentifiers
} from "./NoteTypeIdentifier";
import {
  DEFAULT_GROUP_PROPERTY_KEYS,
  DEFAULT_LINK_TYPE_PROPERTY_KEYS,
  type GroupPropertyKeys,
  type LinkTypePropertyKeys,
  normalizeGroupPropertyKeys,
  normalizeLinkTypePropertyKeys
} from "./NoteTypePropertyKeys";

export const BASES_GRAPH_VIEW = "nosygraph-view";

export interface GraphTabGraphReturn {
  path: string;
  selection: GraphTabSelection;
  layout: ReturnType<GraphEngine["captureGraphTabLayout"]>;
}
const DEFAULT_GRAPH_SETTINGS = graphDefaults;
const DEFAULT_BADGE_FAR_VIEW_THRESHOLD = 0.55;
const DEFAULT_LAYOUT_ID = FORCE_GRAPH_LAYOUT_ID;
const DEFAULT_NODE_DRAG_HOLD_DURATION_MS = 180;
const DEFAULT_LINK_TYPE_MENU_SIZE: LinkTypeMenuSize = { width: 260, height: 360 };

export interface GraphImageExportRequest {
  area: GraphImageExportArea;
  outputPath: string;
  backgroundColor?: string | null;
}

// Order asynchronous ownership checks across tabs of the same document.
const lensChecks = new WeakMap<TFile, Promise<void>>();

export class BasesGraphView extends EditableFileView {
  private cutDirtyOwners = new Set<string>();
  private graphTabMode = false;
  private nativeTitleReady = false;
  graphTabProblem = "";
  private graphTabSourceAction?: HTMLElement;
  private ganttAction?: HTMLElement;
  private linkTypesAction?: { owner: TFile; path: string; button: HTMLElement };
  private graphTabModeAction?: HTMLElement;
  private graphTabStatus?: HTMLElement;
  private graphTabHydratedPath: string | null = null;
  private publishedGraphTabPath: string | null = null;
  private graphTabRestorePath: string | null = null;
  private stopGraphTabObservation?: () => void;
  private graphTabSelectionTimer?: number;

  private engine: GraphEngine;
  private initialized = false;
  private isInitializing = false;
  private errorEl: HTMLDivElement | null = null;
  private viewContainer: HTMLElement;
  private shellContainer: HTMLElement | null = null;
  private rootControlsEl: HTMLElement | null = null;
  private rootInputEl: HTMLInputElement | null = null;
  private rootListEl: HTMLElement | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private filePath: string | null = null;
  private isFileMode = false;
  private fileModeRootFiles: TFile[] = [];
  private fileModeFilterFiles: TFile[] = [];
  private fileModeActiveGroupFiles: TFile[] = [];
  private projectMembership: ProjectMembership | null = null;
  private loadRequest?: object;
  private refreshRequest?: object;
  private connectedBaseFilterResult: ConnectedBaseFilterResult | null = null;
  private lastConnectedBaseFilterMessage: string | null = null;
  private graphState: O3GraphState | null = null;
  private graphDocumentStore: O3GraphDocumentStore | null = null;
  private embeddedGraphStates = new Map<string, O3GraphState>();
  private embeddedGraphDocumentStores = new Map<string, O3GraphDocumentStore>();
  private linkTypeRegistry: Map<string, O3LinkType> = new Map();
  private readonly globalLinkTypeRegistry: LinkTypeRegistry;
  private baseViewFilterResolver: ObsidianBaseViewFilterResolver;
  private activeLinkTypes: O3LinkType[] = [];
  private activeOverlayLinkTypes: O3LinkType[] = [];
  private visibleLinkTypes: string[] = [];
  private availableLinkTypes: O3LinkType[] = [];
  private discoveredProperties: string[] = [];
  private sourceLinkProperties: string[] = [];
  private activeRootNodeProperties: string[] = [];
  private graphLensFocusOwnerPath: string | null = null;
  private currentGraphFiles: TFile[] = [];
  private dependencyWatcher = new O3GraphDependencyWatcher();
  // GraphModel will later support incremental updates
  // (node metadata updates, edge updates, grouping updates)
  // to avoid full rebuildGraph() calls.
  private graphModel = new GraphModel();
  private configData: Record<string, unknown> = {};
  private config = {
    get: (key: string) => this.configData[key],
    set: (key: string, value: unknown) => {
      this.configData[key] = value;
      this.persistConfigStore();
    }
  };
  private selectedLinkTypes: string[] = [];
  private linkTypeSemantics: Record<string, "link" | "parent"> = {};
  private linkTypePhysics: Record<string, LinkTypePhysicsConfig> = {};
  private groupingRules: GroupRule[] = [];
  private nodeMetadataCache = new Map<string, Record<string, unknown>>();
  private pendingMetadataDiffSnapshots = new Map<string, Record<string, unknown>>();
  private nodeLinkCache = new Map<string, string[]>();
  private activeRelevantProperties: Set<string> = new Set();
  private expandedParents: ExpandedNodeState[] = [];
  private viewStateModel: GraphViewState = StateManager.createDefaultState();
  private graphStateWriteSkippedForEmptySnapshot = false;
  private graphNotePersistenceEnabled = false;
  private pendingGraphNotePromotionSnapshots: O3GraphRuntimeNodeSnapshot[] | null = null;
  private graphSettings: GraphSimulationSettings;
  private badgeFarViewThreshold = DEFAULT_BADGE_FAR_VIEW_THRESHOLD;
  private layoutId = DEFAULT_LAYOUT_ID;
  private linkTypeMenuSize: LinkTypeMenuSize = { ...DEFAULT_LINK_TYPE_MENU_SIZE };
  private nodeDragHoldDurationMs = DEFAULT_NODE_DRAG_HOLD_DURATION_MS;
  private hideNodesWithoutSelectedLinkTypes = false;
  private nodeLimit = 200;
  private persistenceKey: string | null;
  private linkTypePersistTimer: number | null = null;
  private lastPersistedLinkTypeSignature = "";
  private lastPersistedLinkTypeSemanticsSignature = "";
  private lastPersistedLinkTypePhysicsSignature = "";
  private lastPersistedExpandedParentsSignature = "";
  private lastPersistedGraphSettingsSignature = "";
  private lastPersistedHideNodesSignature = "";
  private hasRuntimeLinkTypeChanges = false;
  private hasRuntimeLinkTypeSemanticChanges = false;
  private hasRuntimeLinkTypePhysicsChanges = false;
  private hasRuntimeExpandedParentChanges = false;
  private hasRuntimeGraphSettingsChanges = false;
  private hasRuntimeHideNodesSettingChanges = false;
  private hasHydratedPersistedState = false;
  private pendingNavigation?: () => Promise<void>;
  private navigationWrite?: Promise<void>;
  private viewportPersistTimer: number | null = null;
  private embeddedGraphStateWriteQueue: Promise<void> = Promise.resolve();
  private reportedEphemeralLensOwners = new Set<string>();
  private badgeFarViewThresholdWriteTimer: number | null = null;
  private viewportPersistDelayMs = 250;
  private suppressGraphFileReloadUntil = 0;
  private suppressEmbeddedGraphReloadUntil = new Map<string, number>();
  private suppressMutationMetadataUntil = new Map<string, number>();
  private embeddedGraphRefreshTimers = new Map<string, number>();
  private graphTruthReconciliationTimer: number | null = null;
  private isHydratingGraphRuntime = false;
  private isClosingOrUnloadingGraphView = false;
  private hasCompletedInitialGraphRuntimeHydration = false;
  private debugEnabled = false;
  private sourceDebugEnabled = true;
  private metadataDebounceTimers = new Map<string, number>();
  private metadataDebounceDelay = 200;
  private ownerRead?: object;
  private incompleteExpansionStore?: O3GraphDocumentStore;
  private pendingReloadAfterInitialize = false;
  private graphHydrationTimer: number | null = null;
  private graphHydrationToken = 0;
  private readonly graphStartupHydrationDelayMs = 450;
  private graphOpenRetryTimer: number | null = null;
  private graphOpenRetryCount = 0;
  private onBeforeUnloadBound = () => {
    this.isClosingOrUnloadingGraphView = true;
    void this.flushPendingViewportStateWrite();
    this.persistLinkTypesToConfig(true);
    this.persistLinkTypeSemanticsToConfig(true);
    this.persistLinkTypePhysicsToConfig(true);
    this.persistExpandedParentsToConfig(true);
    this.persistGraphSettingsToConfig(true);
  };
  private onSwitchToMarkdownActionBound = () => {
    void this.switchToMarkdownView();
  };
  private onGraphDragOverBound = (event: DragEvent) => this.onGraphDragOver(event);
  private onGraphDropBound = (event: DragEvent) => {
    void this.onGraphDrop(event);
  };

  constructor(
    leaf: WorkspaceLeaf,
    private defaultNodeDragHoldDurationMs = DEFAULT_NODE_DRAG_HOLD_DURATION_MS,
    private defaultNodeLimit = 200,
    private defaultSourceLimit = 5000,
    private defaultRootNodeProperties: string[] = [],
    private defaultActiveStyleRules: string[] = [],
    private defaultVisibleLinkTypes: string[] = [],
    private defaultAutoExpandDroppedLinkTypes = true,
    private linkTypeFolder = "O3/LinkTypes",
    private rootNodeRingColor = "#6eaaff",
    private activeNodeRingColor = "#ff6b6b",
    private nearestActiveLinkedNodeIndicatorEnabled = true,
    private nearestActiveLinkedNodeIndicatorColor = "#7aa2ff",
    private nearestActiveLinkedNodeIndicatorOpacityPercent = 45,
    private nearestActiveLinkedNodeMaxHops = 8,
    private nearestActiveLinkedNodeMaxVisited = 1000,
    private showAllLinkTypeBadgesKey = "b",
    private freezeGraphKey = defaultFreeze,
    private subnodeOpacityPercent = 78,
    private iconOpacityPercent = 100,
    private graphPropertyKeys: GraphPropertyKeys = DEFAULT_GRAPH_PROPERTY_KEYS,
    private noteTypeIdentifiers: NoteTypeIdentifierSettings = DEFAULT_NOTE_TYPE_IDENTIFIERS,
    private linkTypePropertyKeys: LinkTypePropertyKeys = DEFAULT_LINK_TYPE_PROPERTY_KEYS,
    private groupPropertyKeys: GroupPropertyKeys = DEFAULT_GROUP_PROPERTY_KEYS,
    private onGraphNodeLinksCopied?: (paths: string[], clipboardText: string) => void,
    private onGraphTabOpenNodeInMarkdown?: (graphLeaf: WorkspaceLeaf, path: string) => Promise<void> | void,
    private defaultBadgeFarViewThreshold = DEFAULT_BADGE_FAR_VIEW_THRESHOLD,
    private badgeInput?: GraphBadgeInputIntegration,
    private nodeCutHost?: ObsidianGraphNodeCutHost,
    private graphTabs?: ObsidianGraphTabController,
    private defaultLenses?: import("./DefaultLenses").DefaultLenses,
    private scheduleDefaults?: () => string[] | undefined,
    private definitionSettings?: () => { groupFolder: string; styleRuleFolder: string; groupTypeAssignmentKey: string }
  ) {
    super(leaf);
    this.defaultBadgeFarViewThreshold = this.normalizeBadgeFarViewThreshold(this.defaultBadgeFarViewThreshold);
    this.badgeFarViewThreshold = this.defaultBadgeFarViewThreshold;
    this.graphPropertyKeys = normalizeGraphPropertyKeys(this.graphPropertyKeys);
    this.noteTypeIdentifiers = normalizeNoteTypeIdentifiers(this.noteTypeIdentifiers);
    this.linkTypePropertyKeys = normalizeLinkTypePropertyKeys(this.linkTypePropertyKeys);
    this.groupPropertyKeys = normalizeGroupPropertyKeys(this.groupPropertyKeys);
    this.globalLinkTypeRegistry = new LinkTypeRegistry(this.app, this.linkTypeFolder, this.noteTypeIdentifiers, this.linkTypePropertyKeys);
    // Mark this as a navigable file-backed view so workspace file context follows this leaf.
    this.navigation = true;
    this.viewContainer = this.containerEl.createDiv();
    this.loadConfigStore();
    this.persistenceKey = this.resolvePersistenceKey();
    this.viewStateModel = StateManager.cloneState(this.readAllPersistedGraphState());
    this.selectedLinkTypes = [...this.viewStateModel.activeLinkTypes];
    this.layoutId = this.normalizeLayoutId(this.viewStateModel.graphSettings?.layoutId);
    this.linkTypeSemantics = this.buildLinkTypeSemanticsFromConfig(this.viewStateModel.linkTypeConfig);
    this.linkTypePhysics = this.buildLinkTypePhysicsFromConfig(this.viewStateModel.linkTypeConfig);
    this.expandedParents = this.normalizeExpandedParentsState(this.viewStateModel.expandedParents);
    this.lastPersistedLinkTypeSignature = this.buildLinkTypeSignature(this.selectedLinkTypes);
    this.lastPersistedLinkTypeSemanticsSignature = this.buildLinkTypeConfigSignature(this.viewStateModel.linkTypeConfig);
    this.lastPersistedLinkTypePhysicsSignature = this.buildLinkTypeConfigSignature(this.viewStateModel.linkTypeConfig);
    this.lastPersistedExpandedParentsSignature = this.buildExpandedParentsSignature(this.expandedParents);
    this.updateRelevantProperties();
    this.debug("constructor:init", {
      persistenceKey: this.persistenceKey,
      selectedLinkTypes: this.selectedLinkTypes,
      selectedSignature: this.lastPersistedLinkTypeSignature
    });
    this.graphSettings = this.readGraphSettingsFromConfig();
    this.nodeDragHoldDurationMs = this.readNodeDragHoldDurationFromConfig();
    this.layoutId = this.readLayoutIdFromConfig();
    this.hideNodesWithoutSelectedLinkTypes = this.readHideNodesWithoutSelectedLinkTypesFromConfig();
    this.lastPersistedGraphSettingsSignature = this.buildGraphSettingsSignature(this.graphSettings);
    this.lastPersistedHideNodesSignature = this.buildHideNodesSignature(this.hideNodesWithoutSelectedLinkTypes);
    this.baseViewFilterResolver = new ObsidianBaseViewFilterResolver(this.app);

    this.engine = new GraphEngine(this.viewContainer, this.app, {
      hoverParent: this,
      hoverSourcePath: () => this.file?.path ?? "",
      initialSelectedLinkTypes: this.selectedLinkTypes,
      onSelectedLinkTypesChange: (types) => {
        if (this.isFileMode) {
          if (this.graphNotePersistenceEnabled) return;
          this.selectedLinkTypes = [];
          this.viewStateModel = { ...this.viewStateModel, activeLinkTypes: [] };
          this.debug("onSelectedLinkTypesChange:file-mode-ignored", {
            requested: types
          });
          return;
        }
        const prev = [...this.selectedLinkTypes];
      this.selectedLinkTypes = [...types];
      this.viewStateModel = { ...this.viewStateModel, activeLinkTypes: [...this.selectedLinkTypes] };
      this.updateRelevantProperties();
      this.hasRuntimeLinkTypeChanges = true;
      this.debug("onSelectedLinkTypesChange", {
        prev,
        next: this.selectedLinkTypes
        });
        this.persistLinkTypesToConfig();
        this.persistStateToLocalStorage();
      },
      onLinkTypeSemanticsChange: (semantics) => {
        this.linkTypeSemantics = this.normalizeLinkTypeSemanticsRecord(semantics);
        this.syncLinkTypeConfigFromLegacyMaps();
        this.hasRuntimeLinkTypeSemanticChanges = true;
        this.persistStateToLocalStorage();
        this.persistLinkTypeSemanticsToConfig();
        this.engine.refreshBadges();
      },
      onLinkTypePhysicsChange: (physics) => {
        this.linkTypePhysics = this.normalizeLinkTypePhysicsRecord(physics);
        this.syncLinkTypeConfigFromLegacyMaps();
        this.hasRuntimeLinkTypePhysicsChanges = true;
        this.persistStateToLocalStorage();
        this.persistLinkTypePhysicsToConfig();
      },
      groupingEvaluator: (nodePath) => this.evaluateGrouping(nodePath),
      groupingStyleEvaluator: (nodePath) => this.evaluateGroupingStyle(nodePath),
      onParentExpansionRequested: (payload) => {
        const sourceOrigin = String(payload.sourcePath ?? "").trim() || String(payload.sourceNodeId ?? "").trim();
        const runtimeOrigin = String(payload.sourceNodeId ?? "").trim() || sourceOrigin;
        const ownerGraphPath = String(payload.ownerGraphPath ?? "").trim();
        if (this.engine.isParentExpansionActive(runtimeOrigin, payload.parentLinkType)) {
          this.engine.collapseParentLinks(runtimeOrigin, payload.parentLinkType);
          if (!ownerGraphPath) {
            this.setExpandedParentVisibility(sourceOrigin, payload.parentLinkType, false);
          }
        } else {
          this.engine.lockNode(runtimeOrigin);
          const expanded = this.engine.expandParentLinks(runtimeOrigin, payload.parentLinkType);
          if (!ownerGraphPath) {
            this.setExpandedParentVisibility(sourceOrigin, payload.parentLinkType, expanded);
          }
          if (expanded) {
            if (!ownerGraphPath) {
              this.restoreSubtreeExpansion(sourceOrigin, payload.parentLinkType);
            }
            this.engine.reheatSimulation(0.15, "parent expansion");
          }
          this.engine.scheduleUnlock(runtimeOrigin);
        }
        if (ownerGraphPath) {
          void this.persistEmbeddedGraphRuntime(ownerGraphPath, payload.ownerInstanceId, "badge-expansion");
        } else {
          void this.writeGraphState("badge-expansion");
        }
        this.debug("onParentExpansionRequested", payload);
      },
      initialSettings: this.graphSettings,
      initialLayoutId: this.layoutId,
      layoutOptions: this.getLayoutOptions(),
      onLayoutChange: (layoutId) => {
        const normalized = this.normalizeLayoutId(layoutId);
        if (normalized === this.layoutId) return;
        this.layoutId = normalized;
        this.hasRuntimeGraphSettingsChanges = true;
        this.persistGraphSettingsToConfig();
      },
      nodeDragHoldDurationMs: this.nodeDragHoldDurationMs,
      initialHideNodesWithoutSelectedLinkTypes: this.hideNodesWithoutSelectedLinkTypes,
      onHideNodesWithoutSelectedLinkTypesChange: (enabled) => {
        this.hideNodesWithoutSelectedLinkTypes = Boolean(enabled);
        this.hasRuntimeHideNodesSettingChanges = true;
        this.persistGraphSettingsToConfig();
      },
      onSettingsChange: (settings) => {
        void this.handleGraphSettingsChanged(settings);
      },
      onBadgeFarViewThresholdChange: (threshold) => {
        void this.handleBadgeFarViewThresholdChanged(threshold);
      },
      onGraphLinkBadgeDrop: async (request) => {
        return new ObsidianGraphLinkMutationHandler(this.app).applyBadgeDrop(request);
      },
      shouldAutoExpandDroppedLinkTypes: () => this.shouldAutoExpandDroppedLinkTypes(),
      linkTypePropertyKeys: this.linkTypePropertyKeys,
      onGraphLinkInputRequested: (request) => {
        if (!this.badgeInput) return;
        return requestGraphBadgeInput(this.app, request, this.badgeInput, () => ({
          graphPropertyKeys: this.graphPropertyKeys,
          defaultRootNodeProperties: this.defaultRootNodeProperties,
          linkTypePropertyKeys: this.linkTypePropertyKeys
        }));
      },
      onNodeOpen: (request) => {
        return new ObsidianGraphNodeOpenHandler(this.app, {
          sourceLeaf: this.leaf,
          isGraphCapable: (path) => this.isGraphCapablePath(path),
          openGraphInLeaf: (leaf, path) => leaf.setViewState({
            type: BASES_GRAPH_VIEW,
            state: { file: path },
            active: true
          }, true),
          graphTab: this.graphTabMode,
          openMarkdownFromGraphTab: this.onGraphTabOpenNodeInMarkdown
        }).openNode(request);
      },
      onZoomIntoNode: (request) => {
        return this.zoomIntoNode(request.path);
      },
      getMembershipOwnerPath: () => this.file?.path ?? "",
      projectBadges: () => this.graphNotePersistenceEnabled
        ? (this.projectSelection?.owner === this.file ? this.projectSelection?.badges ?? [] : [])
        : undefined,
      lensDefinitions: () => [...this.linkTypeRegistry.values()],
      lensSettings: () => ({
        graphPropertyKeys: this.graphPropertyKeys, noteTypeIdentifiers: this.noteTypeIdentifiers,
        groupPropertyKeys: this.groupPropertyKeys, linkTypePropertyKeys: this.linkTypePropertyKeys, ...this.definitionSettings?.(),
        defaultGanttSchedules: this.scheduleDefaults?.()
      }),
      onCutSelectedNodes: selection => this.cutSelectedNodesToClipboard(selection),
      canCutSelectedNodes: selection => this.canCutSelectedNodes(selection),
      onCopySelectedNodeLinks: async () => {
        await this.copySelectedNodeLinksToClipboard();
      },
      onAddRootNodeRequested: (context) => {
        return this.requestRootNodeInput(context?.ownerPath ?? null);
      },
      isGraphNote: (path) => this.isGraphNotePath(path),
      onEmbeddedGraphExpansionRequested: (payload) => {
        if (payload.linkTypeId) {
          return this.engine?.getLensEmbeddedGraphDefinition(
            payload.originNodeId,
            payload.linkTypeId,
            payload.ancestry
          ) ?? null;
        }
        return this.loadEmbeddedGraphDefinition(
          payload.graphPath,
          payload.ancestry,
          payload.ownerGraphPath
        );
      },
      onEmbeddedGraphExpansionChanged: (originNodeId, graphPath, expanded, ownerGraphPath, lens, parentChain, linkTypeId, instanceId, geometryOnly) => {
        void this.handleEmbeddedGraphExpansionChanged(
          originNodeId,
          graphPath,
          expanded,
          ownerGraphPath,
          lens,
          parentChain,
          linkTypeId,
          instanceId,
          geometryOnly
        );
      },
      onEmbeddedNodePositionChanged: (payload) => {
        return this.persistEmbeddedGraphRuntime(payload.ownerGraphPath, payload.instanceId, "node-position");
      },
      onEmbeddedGraphRuntimeChanged: (ownerGraphPath, instanceId, reason, current) => {
        return this.persistEmbeddedGraphRuntime(ownerGraphPath, instanceId, reason ?? "badge-expansion", current);
      },
      onGraphRuntimeChanged: () => {
        return this.writeGraphState("badge-expansion");
      },
      onEmbeddedRootRemoveRequested: (payload) => {
        return this.removeEmbeddedRootNode(payload.ownerGraphPath, payload.sourcePath);
      },
      onBadgeExpansionToggled: (sourceNodeId, _sourcePath, linkType, expanded, _key, _parent, chain, current) => {
        return this.writeGraphState("badge-expansion", {
          nodeId: sourceNodeId, property: linkType.trim().toLowerCase(), expanded, chain
        }, current);
      },
      disableDefaultLinkTypeList: true,
      initialLinkTypeMenuSize: this.linkTypeMenuSize,
      onLinkTypeMenuSizeChange: (size) => {
        this.handleLinkTypeMenuSizeChanged(size);
      },
      initialRootNodeRingColor: this.rootNodeRingColor,
      initialActiveNodeRingColor: this.activeNodeRingColor,
      initialNearestActiveLinkedNodeEnabled: this.nearestActiveLinkedNodeIndicatorEnabled,
      initialNearestActiveLinkedNodeColor: this.nearestActiveLinkedNodeIndicatorColor,
      initialNearestActiveLinkedNodeOpacityPercent: this.nearestActiveLinkedNodeIndicatorOpacityPercent,
      nearestActiveLinkedNodeEvaluator: (activePath, candidates) => this.findNearestActiveLinkedVisibleNode(activePath, candidates),
      initialShowAllLinkTypeBadgesKey: this.showAllLinkTypeBadgesKey,
      initialFreezeGraphKey: this.freezeGraphKey,
      initialSubnodeOpacityPercent: this.subnodeOpacityPercent,
      initialIconOpacityPercent: this.iconOpacityPercent,
      graphPropertyKeys: this.graphPropertyKeys,
      renderLinkTypeMenuExtras: (container) => {
        this.renderLinkTypeMenuSections(container);
      }
    });
    this.engine.setBadgeFarViewThreshold(this.badgeFarViewThreshold);
    this.engine.onNodePositionChanged = (path, x, y) => {
      void this.handleNodePositionChanged(path, x, y);
    };
    this.engine.onViewportChanged = (viewport, options) => {
      this.handleViewportChanged(viewport, options);
    };
  }

  setRootNodeRingColor(color: string): void {
    const normalized = String(color ?? "").trim();
    if (!normalized) return;
    this.rootNodeRingColor = normalized;
    this.engine.setRootNodeRingColor(normalized);
  }

  setActiveNodeRingColor(color: string): void {
    const normalized = String(color ?? "").trim();
    if (!normalized) return;
    this.activeNodeRingColor = normalized;
    this.engine.setActiveNodeRingColor(normalized);
  }

  setDefaultBadgeFarViewThreshold(value: number): void {
    this.defaultBadgeFarViewThreshold = this.normalizeBadgeFarViewThreshold(value);
    if (!this.hasGraphBadgeFarViewThresholdOverride()) {
      this.badgeFarViewThreshold = this.defaultBadgeFarViewThreshold;
      this.engine.setBadgeFarViewThreshold(this.badgeFarViewThreshold);
    }
  }

  private async handleBadgeFarViewThresholdChanged(value: number): Promise<void> {
    const normalized = this.normalizeBadgeFarViewThreshold(value);
    this.badgeFarViewThreshold = normalized;
    this.engine.setBadgeFarViewThreshold(normalized);
    if (!this.file) return;

    if (this.badgeFarViewThresholdWriteTimer !== null) {
      window.clearTimeout(this.badgeFarViewThresholdWriteTimer);
    }
    const owner = this.file;
    const path = owner.path;
    this.badgeFarViewThresholdWriteTimer = window.setTimeout(() => {
      this.badgeFarViewThresholdWriteTimer = null;
      if (this.file === owner && owner.path === path && !this.linkTypesAction) {
        void this.writeBadgeFarViewThresholdOverride(normalized);
      }
    }, 300);
  }

  private async writeBadgeFarViewThresholdOverride(value: number): Promise<void> {
    const file = this.file;
    if (!(file instanceof TFile) || this.isClosingOrUnloadingGraphView) return;
    try {
      await this.app.fileManager.processFrontMatter(file, (frontmatter) => {
        writeFrontmatterProperty(
          frontmatter as Record<string, unknown>,
          this.graphPropertyKeys,
          "graphBadgeFarViewThreshold",
          this.normalizeBadgeFarViewThreshold(value)
        );
      });
    } catch {
      console.error("[GraphView] Failed to persist badge far-view threshold:");
    }
  }

  setNearestActiveLinkedNodeIndicator(settings: {
    enabled?: boolean;
    color?: string;
    opacityPercent?: number;
    maxHops?: number;
    maxVisited?: number;
  }): void {
    if (typeof settings.enabled === "boolean") {
      this.nearestActiveLinkedNodeIndicatorEnabled = settings.enabled;
    }
    const color = String(settings.color ?? "").trim();
    if (color) {
      this.nearestActiveLinkedNodeIndicatorColor = color;
    }
    const opacity = Number(settings.opacityPercent);
    if (Number.isFinite(opacity)) {
      this.nearestActiveLinkedNodeIndicatorOpacityPercent = Math.max(0, Math.min(100, Math.round(opacity)));
    }
    const maxHops = Number(settings.maxHops);
    if (Number.isFinite(maxHops)) {
      this.nearestActiveLinkedNodeMaxHops = Math.max(1, Math.min(32, Math.round(maxHops)));
    }
    const maxVisited = Number(settings.maxVisited);
    if (Number.isFinite(maxVisited)) {
      this.nearestActiveLinkedNodeMaxVisited = Math.max(50, Math.min(10000, Math.round(maxVisited)));
    }
    this.engine.setNearestActiveLinkedNodeIndicator({
      enabled: this.nearestActiveLinkedNodeIndicatorEnabled,
      color: this.nearestActiveLinkedNodeIndicatorColor,
      opacityPercent: this.nearestActiveLinkedNodeIndicatorOpacityPercent
    });
  }

  setShowAllLinkTypeBadgesKey(key: string): void {
    const normalized = String(key ?? "").trim().toLowerCase();
    if (!normalized) return;
    this.showAllLinkTypeBadgesKey = normalized;
    this.engine.setShowAllLinkTypeBadgesKey(normalized);
  }

  setFreezeGraphKey(key: string): void {
    const normalized = String(key ?? "").trim().toLowerCase();
    if (!normalized) return;
    this.freezeGraphKey = normalized;
    this.engine.setFreezeGraphKey(normalized);
  }

  refreshGanttLenses() {
    this.engine.refreshGanttLenses();
  }

  setGraphPropertyKeys(keys: Partial<GraphPropertyKeys>): void {
    this.graphPropertyKeys = normalizeGraphPropertyKeys(keys);
    this.engine.setGraphPropertyKeys(this.graphPropertyKeys);
    this.updateRelevantProperties();
    if (this.file && this.graphDocumentStore) {
      this.graphDocumentStore = new O3GraphDocumentStore(this.app, this.file, this.graphPropertyKeys);
    }
  }

  setGraphCapableNoteDefaults(
    rootNodeProperties: string[],
    styleRules: string[],
    visibleLinkTypes: string[]
  ): void {
    this.defaultRootNodeProperties = Array.from(new Set((rootNodeProperties ?? []).map((value) => String(value ?? "").trim()).filter(Boolean)));
    this.defaultActiveStyleRules = Array.from(new Set((styleRules ?? []).map((value) => String(value ?? "").trim()).filter(Boolean)));
    this.defaultVisibleLinkTypes = Array.from(new Set((visibleLinkTypes ?? []).map((value) => String(value ?? "").trim()).filter(Boolean)));
    this.updateRelevantProperties();
    if (this.file) {
      void this.reloadFromFile();
    }
  }

  setDefaultAutoExpandDroppedLinkTypes(enabled: boolean): void {
    this.defaultAutoExpandDroppedLinkTypes = Boolean(enabled);
  }

  setNoteTypeIdentifiers(identifiers: Partial<NoteTypeIdentifierSettings>): void {
    this.noteTypeIdentifiers = normalizeNoteTypeIdentifiers(identifiers);
    this.globalLinkTypeRegistry.setIdentifiers(this.noteTypeIdentifiers);
    void this.reloadFromFile();
  }

  setNoteTypePropertyKeys(
    linkTypeKeys: Partial<LinkTypePropertyKeys>,
    groupKeys: Partial<GroupPropertyKeys>
  ): void {
    this.linkTypePropertyKeys = normalizeLinkTypePropertyKeys(linkTypeKeys);
    this.groupPropertyKeys = normalizeGroupPropertyKeys(groupKeys);
    this.globalLinkTypeRegistry.setPropertyKeys(this.linkTypePropertyKeys);
    void this.reloadFromFile();
  }

  setSubnodeOpacityPercent(percent: number): void {
    const parsed = Number(percent);
    this.subnodeOpacityPercent = Number.isFinite(parsed)
      ? Math.max(0, Math.min(100, Math.round(parsed)))
      : 78;
    this.engine.setSubnodeOpacityPercent(this.subnodeOpacityPercent);
  }

  setIconOpacityPercent(percent: number): void {
    const parsed = Number(percent);
    this.iconOpacityPercent = Number.isFinite(parsed)
      ? Math.max(0, Math.min(100, Math.round(parsed)))
      : 100;
    this.engine.setIconOpacityPercent(this.iconOpacityPercent);
  }

  async copySelectedNodeLinksToClipboard(): Promise<number> {
    const count = await this.publishNodeLinks(this.engine.getSelectedNodePaths());
    if (!count) { new Notice("No graph nodes selected."); return 0; }
    new Notice(count === 1 ? "Copied graph node link." : `Copied ${count} graph node links.`);
    return count;
  }

  private publishNodeLinks(paths: readonly string[], sourcePath = this.file?.path ?? ""): Promise<number> {
    if (this.nodeCutHost) return this.nodeCutHost.publishLinks(paths, sourcePath);
    return publishGraphNodeLinks(paths, sourcePath, {
      serialize: (path, source) => {
        const file = this.app.vault.getAbstractFileByPath(path);
        return file instanceof TFile ? this.app.fileManager.generateMarkdownLink(file, source)
          : `[[${path.replace(/\.md$/i, "")}]]`;
      },
      write: text => navigator.clipboard.writeText(text),
      register: (copied, text) => this.onGraphNodeLinksCopied?.(copied, text)
    });
  }

  getCutSource(): TFile | null {
    return this.isClosingOrUnloadingGraphView ? null : this.file;
  }

  hasCutFocus(): boolean {
    return this.engine?.hasGraphKeyboardFocus() ?? false;
  }

  getCutSelection(): GraphNodeCutSelection[] {
    return this.engine?.getSelectedNodeCutRefs() ?? [];
  }

  getCutSelectedCount(): number {
    return this.engine?.getSelectedNodeCount() ?? 0;
  }

  canCutSelectedNodes(selection?: GraphNodeCutSelection[]): boolean {
    return this.nodeCutHost?.canCut(this, selection) ?? false;
  }

  async cutSelectedNodesToClipboard(selection?: GraphNodeCutSelection[]): Promise<void> {
    await this.nodeCutHost?.cut(this, selection);
  }

  waitForCutWrites(): Promise<void> {
    return this.embeddedGraphStateWriteQueue;
  }

  isCutPersistencePreferred(): boolean {
    return this.isActiveGraphViewForPersistence();
  }

  isCutNoteVisible(path: string): boolean {
    return this.engine.hasVisibleNodeForSourcePath(path);
  }

  async refreshAfterCut(changes: readonly GraphCutChange[]): Promise<void> {
    const source = this.getCutSource();
    if (!source || !this.initialized) return;
    this.cutDirtyOwners.clear();
    const before = this.engine.getOpenCutLensSnapshots();
    const beforeOuter = this.engine.getRuntimeNodeSnapshots();
    const runtimeChanged = this.engine.reconcileAfterPropertyCut(changes);
    const models = [this.graphState, ...this.embeddedGraphStates.values()];
    let reloadRoot = false;
    const classicOwners: TFile[] = [];
    for (const { file, frontmatter, rootMembership, properties } of changes) {
      this.suppressMutationMetadataUntil.set(file.path, Date.now() + 2000);
      const relevantRoot = rootMembership || (source === file || this.engine.getEmbeddedGraphInstances(file.path).length > 0)
        && resolveEffectiveRootProperties(frontmatter, this.graphPropertyKeys, this.defaultRootNodeProperties).propertyKeys
          .some(key => properties.has(key.trim().toLowerCase()));
      if (!relevantRoot) continue;
      if (source === file) reloadRoot = true;
      if (this.engine.getEmbeddedGraphInstances(file.path).length) classicOwners.push(file);
      const roots: O3GraphRuntimeNodeSnapshot[] = this.resolveRootNodeTargetsFromGraphFrontmatter(frontmatter, file)
        .map(({ path }) => ({ nodeId: path, path, x: 0, y: 0, pinned: false, origin: { kind: "root" }, badges: {} }));
      for (const state of models) {
        const entries = state?.state.embeddedGraphs;
        if (!state || !entries) continue;
        for (const [key, entry] of Object.entries(entries)) {
          const next = reconcileEmbeddedRootMembership([entry], file.path, roots)[0];
          if (JSON.stringify(next) === JSON.stringify(entry)) continue;
          entries[key] = next;
          this.cutDirtyOwners.add(state.file.path);
        }
      }
    }
    if (runtimeChanged) this.stageCutRuntime(source, before, beforeOuter);
    if (reloadRoot) {
      this.suppressGraphFileReloadUntil = Date.now() + 2000;
      await this.reloadFromFile(true);
      this.cutDirtyOwners.add(source.path);
    }
    for (const file of classicOwners) {
      this.suppressEmbeddedGraphReloadUntil.set(file.path, Date.now() + 2000);
      await this.refreshEmbeddedGraphDocument(file, true, true);
    }
    if (reloadRoot || classicOwners.length) this.stageCutRuntime(source, before, beforeOuter);
    this.engine.removeStaleCutSelection();
  }

  private stageCutRuntime(
    source: TFile, before: ReturnType<GraphEngine["getOpenCutLensSnapshots"]>, beforeOuter: O3GraphRuntimeNodeSnapshot[]
  ): void {
    if (this.getCutSource() !== source) return;
    const outer = this.engine.getRuntimeNodeSnapshots();
    const topology = (snapshots: O3GraphRuntimeNodeSnapshot[]) =>
      JSON.stringify(snapshots.map(({ nodeId, origin, badges }) => [nodeId, origin, badges]));
    if (this.graphState && topology(outer) !== topology(beforeOuter)) {
      const ids = new Set(outer.map(snapshot => snapshot.nodeId));
      for (const [key, entry] of Object.entries(this.graphState.state.embeddedGraphs ?? {})) {
        if (!ids.has(entry.originNodeId)) delete this.graphState.state.embeddedGraphs?.[key];
      }
      this.graphState.migrateToCurrentLayout(outer);
      this.cutDirtyOwners.add(source.path);
    }
    const previous = new Map(before.map(item => [JSON.stringify([item.ownerGraphPath, item.parentChain, item.originNodeId, item.graphPath]), item]));
    for (const item of this.engine.getOpenCutLensSnapshots()) {
      const old = previous.get(JSON.stringify([item.ownerGraphPath, item.parentChain, item.originNodeId, item.graphPath]));
      if (old && JSON.stringify(old.snapshots) === JSON.stringify(item.snapshots)) continue;
      const owner = item.ownerGraphPath ?? source.path;
      const state = owner === source.path ? this.graphState : this.embeddedGraphStates.get(owner);
      if (!state) continue;
      if (item.graphPath === owner) {
        state.migrateToCurrentLayout(item.snapshots);
      } else if (!state.setEmbeddedGraphSnapshots(item.originNodeId, item.graphPath, item.snapshots, item.parentChain, true, item.originSourcePath)) {
        continue;
      }
      this.cutDirtyOwners.add(owner);
    }
  }

  async persistAfterCut(_changes: readonly GraphCutChange[], savedOwners: Set<string>): Promise<void> {
    const source = this.getCutSource();
    if (!source || !this.hasCompletedInitialGraphRuntimeHydration) return;
    const failures: string[] = [];
    for (const owner of this.cutDirtyOwners) {
      if (savedOwners.has(owner)) continue;
      const isOuter = owner === source.path;
      const state = isOuter ? this.graphState : this.embeddedGraphStates.get(owner);
      const store = isOuter ? this.graphDocumentStore : this.embeddedGraphDocumentStores.get(owner);
      if (!state?.loadedFromGraphStateBlock || !store) continue;
      if (!await this.isPersistentGraphNotePath(owner)) continue;
      if (isOuter) this.suppressGraphFileReloadUntil = Date.now() + 2000;
      else this.suppressEmbeddedGraphReloadUntil.set(owner, Date.now() + 2000);
      try {
        const wrote = await store.writeState(state, { reason: "note-truth-reconciliation", requireExistingBlock: true,
          forceEmptyOverwrite: state.toRuntimeNodeSnapshots().length === 0 });
        const unchanged = !wrote && JSON.stringify({ ...(await store.readState({ cached: false })).toPersistedState(), viewport: undefined })
            === JSON.stringify({ ...state.toPersistedState(), viewport: undefined });
        if (wrote || unchanged) savedOwners.add(owner);
        else failures.push(owner);
      } catch {
        failures.push(owner);
      }
    }
    this.cutDirtyOwners.clear();
    if (failures.length) throw Error(`Could not persist ${failures.join(", ")}`);
  }

  private async zoomIntoNode(pathRaw: string): Promise<void> {
    const path = String(pathRaw ?? "").trim();
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile) || !this.isGraphCapablePath(file.path)) {
      new Notice("This note is not recognized as a NosyGraph-capable note.");
      return;
    }
    if (this.graphTabMode && this.onGraphTabOpenNodeInMarkdown) {
      await this.onGraphTabOpenNodeInMarkdown(this.leaf, file.path);
      return;
    }
    await this.leaf.setViewState({
      type: BASES_GRAPH_VIEW,
      state: { file: file.path },
      active: true
    }, true);
  }

  refreshAfterExternalFrontmatterMutation(filePath: string): void {
    const normalizedPath = String(filePath ?? "").trim();
    if (!normalizedPath || (!this.file || this.file.path !== normalizedPath) && !this.embeddedGraphStates.has(normalizedPath)) {
      return;
    }
    window.setTimeout(() => { void this.reloadFromFile(); }, 0);
  }

  refreshAfterBadgeClipboardBatch: GraphBadgeBatchCommitted = (write, result) => {
    this.engine.refreshAfterBadgeClipboardBatch(write, result);
  };

  async refreshAfterBadgeMembership(result: GraphBadgeMembershipResult): Promise<void> {
    const { destination } = result;
    if (!destination || this.isClosingOrUnloadingGraphView) return;
    if (destination.lensDefinitionId) {
      this.engine.refreshAfterEnclosingLensMembership(destination, result.changedFilePaths);
      return;
    }
    for (const path of result.changedFilePaths) {
      const owner = this.app.vault.getAbstractFileByPath(path);
      if (!(owner instanceof TFile)) continue;
      if (this.file?.path === path) await this.reloadFromFile(true);
      await this.refreshEmbeddedGraphDocument(owner, true);
    }
  }

  selectAllGraphNodes(): number {
    return this.engine.selectAllNodes();
  }

  getSelectedGraphNodeRefs(): GraphLinkMutationNodeRef[] {
    return this.engine.getSelectedNodeRefs();
  }

  getSelectedGraphNodeCount(): number {
    return this.engine.getSelectedNodeCount();
  }

  getViewType(): string {
    return BASES_GRAPH_VIEW;
  }

  getDisplayText(): string {
    if (this.graphTabMode) {
      return this.file ? `Graph: ${this.file.basename}` : "Graph";
    }
    return this.file?.basename ?? super.getDisplayText();
  }

  getIcon(): string {
    return "share-2";
  }

  canAcceptExtension(extension: string): boolean {
    return String(extension ?? "").trim().toLowerCase() === "md";
  }

  getState() {
    const baseState = (super.getState?.() ?? {}) as Record<string, unknown>;
    const boundFilePath = this.file?.path ?? this.filePath ?? null;
    return {
      ...baseState,
      file: boundFilePath,
      ...(this.graphTabMode ? this.graphTabs?.viewState(this.leaf, "graph") ?? { graphTab: true } : {})
    };
  }

  isGraphTab(): boolean {
    return this.graphTabMode;
  }

  isGraphCapablePath(path: string): boolean {
    return this.isGraphNotePath(path, true);
  }

  getFile(): TFile | null {
    return this.file;
  }

  async setState(state: unknown, result: ViewStateResult) {
    await this.embeddedGraphStateWriteQueue;
    const inputState = state && typeof state === "object"
      ? state as Record<string, unknown>
      : {};
    this.graphTabMode = inputState.graphTab === true;
    this.navigation = !this.graphTabMode;
    if (this.graphTabMode) this.allowNoFile = true;
    const controlled = this.graphTabs?.isApplying(this.leaf, inputState);
    const session = this.graphTabMode ? this.graphTabs?.initializeView(this.leaf, inputState, "graph") : undefined;
    const nextFilePath = String(inputState.file ?? inputState.filePath ?? "").trim();
    const previousFilePath = this.file?.path ?? this.filePath ?? "";
    const resolvedFilePath = session ? nextFilePath : nextFilePath || previousFilePath;
    this.graphTabProblem = this.graphTabMode && typeof inputState.graphTabProblem === "string" ? inputState.graphTabProblem : "";
    if (resolvedFilePath !== previousFilePath || this.graphTabProblem) {
      this.graphHydrationToken += 1;
      this.graphTabHydratedPath = null;
      this.graphTabRestorePath = null;
      if (this.graphTabs) this.engine.clearGraphTabSelection();
    }
    const normalizedState = {
      ...inputState,
      ...(resolvedFilePath || session ? { file: resolvedFilePath || null } : {})
    };

    const previousLoadedPath = this.file?.path ?? "";
    if (this.graphTabProblem) this.clearLinkTypesAction();
    if (previousLoadedPath !== resolvedFilePath) {
      this.clearLinkTypesAction();
      await this.flushPendingViewportStateWrite();
    }
    await super.setState(normalizedState, result);
    if (controlled) result.history = false;
    this.filePath = resolvedFilePath || null;
    if (resolvedFilePath) {
      const abstractFile = this.app.vault.getAbstractFileByPath(resolvedFilePath);
      this.file = abstractFile instanceof TFile ? abstractFile : null;
    } else {
      this.file = null;
    }

    await this.ensureNativeTitle();
    this.refreshLeafHeader();
    this.syncGraphTabActions();
    this.publishGraphTabSelection();

    // A graph view can be reused for another graph note (especially a graph tab
    // following the active note). FileView may load the new file without calling
    // our onLoadFile hook in every workspace transition, so setState must always
    // invalidate and hydrate the source set for the file it now owns.
    if (this.file && this.initialized) {
      if (previousLoadedPath !== this.file.path) {
        this.isClosingOrUnloadingGraphView = false;
        this.fileModeRootFiles = [];
        this.fileModeFilterFiles = [];
        this.currentGraphFiles = [];
        this.connectedBaseFilterResult = null;
        this.projectMembership = null;
      }
      this.scheduleGraphHydration("set-state");
    } else if (this.file) {
      this.pendingReloadAfterInitialize = true;
    }
  }

  // onOpen precedes setState. Wait for the mode so a source-following
  // Graph Tab never submits its prefixed label as a filename.
  private async ensureNativeTitle(): Promise<void> {
    if (this.nativeTitleReady || this.graphTabMode || !this.file || this.isClosingOrUnloadingGraphView) return;
    this.nativeTitleReady = true;
    await super.onOpen();
  }

  async onLoadFile(file: TFile): Promise<void> {
    if (this.linkTypesAction && this.linkTypesAction.owner !== file) this.clearLinkTypesAction();
    await this.flushPendingViewportStateWrite();
    await this.embeddedGraphStateWriteQueue;
    const previousLoadedPath = this.file?.path ?? this.filePath ?? "";
    this.file = file;
    this.filePath = file.path;
    this.isClosingOrUnloadingGraphView = false;
    await this.ensureNativeTitle();
    this.refreshLeafHeader();
    if (previousLoadedPath && previousLoadedPath !== file.path) {
      this.fileModeRootFiles = [];
      this.fileModeFilterFiles = [];
      this.currentGraphFiles = [];
      this.connectedBaseFilterResult = null;
      this.projectMembership = null;
    }
    this.publishGraphTabSelection();
    if (this.initialized) {
      this.scheduleGraphHydration("load-file");
    } else {
      this.pendingReloadAfterInitialize = true;
    }
  }

  async onUnloadFile(file: TFile): Promise<void> {
    if (this.linkTypesAction?.owner === file) this.clearLinkTypesAction();
    await this.flushPendingViewportStateWrite();
    await this.embeddedGraphStateWriteQueue;
    if (this.file?.path === file.path) {
      this.isClosingOrUnloadingGraphView = true;
      this.filePath = file.path;
    }
  }

  async onRename(file: TFile): Promise<void> {
    if (this.linkDialog?.owner === file) this.linkDialog.close();
    if (this.file !== file) return;
    await super.onRename(file);
    if (this.file !== file) return;
    this.filePath = file.path;
    this.refreshLeafHeader();
    this.publishGraphTabSelection();
    if (this.initialized) {
      this.scheduleGraphHydration("rename", 150);
    }
  }

  async onOpen(): Promise<void> {
    this.isClosingOrUnloadingGraphView = false;
    this.syncGraphTabActions();
    await this.loadLinkTypeRegistry();
    if (this.isClosingOrUnloadingGraphView) return;
    this.mountViewShell();
    if (this.graphTabs) {
      this.stopGraphTabObservation = this.engine.observeGraphTab(() => this.publishGraphTabSelection(true), () => {
        if (this.graphTabSelectionTimer !== undefined) return;
        this.graphTabSelectionTimer = window.setTimeout(() => {
          this.graphTabSelectionTimer = undefined;
          this.publishGraphTabSelection();
        }, 32);
      });
      this.publishGraphTabSelection();
      this.graphTabs.refresh();
    }
    this.attachResizeObserver();
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        this.initializeGraphAfterLayout();
      });
    });
  }

  async onClose(): Promise<void> {
    this.clearLinkTypesAction();
    this.isClosingOrUnloadingGraphView = true;
    await this.flushPendingViewportStateWrite();
    this.stopGraphTabObserver();
    this.graphHydrationToken += 1;
    await this.embeddedGraphStateWriteQueue;
    for (const timer of this.metadataDebounceTimers.values()) {
      window.clearTimeout(timer);
    }
    this.metadataDebounceTimers.clear();
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    if (this.badgeFarViewThresholdWriteTimer !== null) {
      window.clearTimeout(this.badgeFarViewThresholdWriteTimer);
      this.badgeFarViewThresholdWriteTimer = null;
    }
    if (this.graphOpenRetryTimer !== null) {
      window.clearTimeout(this.graphOpenRetryTimer);
      this.graphOpenRetryTimer = null;
    }
    if (this.graphTruthReconciliationTimer !== null) {
      window.clearTimeout(this.graphTruthReconciliationTimer);
      this.graphTruthReconciliationTimer = null;
    }
    if (this.badgeFarViewThresholdWriteTimer !== null) {
      window.clearTimeout(this.badgeFarViewThresholdWriteTimer);
      this.badgeFarViewThresholdWriteTimer = null;
    }
    this.viewContainer.removeEventListener("dragover", this.onGraphDragOverBound);
    this.viewContainer.removeEventListener("drop", this.onGraphDropBound);
    this.graphTabs?.refresh();
  }

  private stopGraphTabObserver(): void {
    this.stopGraphTabObservation?.();
    this.stopGraphTabObservation = undefined;
    if (this.graphTabSelectionTimer !== undefined) window.clearTimeout(this.graphTabSelectionTimer);
    this.graphTabSelectionTimer = undefined;
  }

  private syncGraphTabActions(): void {
    if (this.graphTabMode && this.graphTabs) {
      this.ganttAction?.remove();
      this.ganttAction = undefined;
      this.graphTabModeAction?.remove();
      this.graphTabModeAction = undefined;
      if (!this.graphTabSourceAction) this.graphTabSourceAction = this.graphTabs.addHeaderActions(this, "graph");
    } else if (!this.graphTabModeAction) {
      this.ganttAction = this.addAction("chart-gantt", "Open as Gantt", () => {
        if (this.leaf.view !== this || this.graphTabMode || !this.file || this.graphTabs?.isGraphTab(this.leaf)) return;
        void this.leaf.setViewState({ type: "nosygraph-gantt", state: { file: this.file.path }, active: true }, false);
      });
      this.graphTabModeAction = this.addAction("document", "Open as Markdown", this.onSwitchToMarkdownActionBound);
    }
  }

  renderGraphTabStatus(sourceStatus: string): void {
    if (this.graphTabSourceAction) this.graphTabs?.updateSourceAction(this.leaf, this.graphTabSourceAction);
    if (!this.shellContainer) return;
    if (!this.graphTabStatus) {
      this.graphTabStatus = this.shellContainer.createDiv({ cls: "nosygraph-graph-tab-status" });
      this.graphTabStatus.setAttribute("role", "status");
      setStyle(this.graphTabStatus, "position", "absolute");
      setStyle(this.graphTabStatus, "zIndex", "2");
      setStyle(this.graphTabStatus, "padding", "var(--size-4-2)");
      setStyle(this.graphTabStatus, "background", "var(--background-primary)");
    }
    const loading = !this.graphTabProblem && !!this.file && this.graphTabHydratedPath !== this.file.path;
    const message = [sourceStatus, this.graphTabProblem || (loading ? "Loading graph…" : "")].filter(Boolean).join(" · ");
    this.graphTabStatus.hidden = !message;
    this.graphTabStatus.setText(message);
    setStyle(this.viewContainer, "visibility", this.graphTabProblem || loading ? "hidden" : null);
  }

  captureGraphTabReturn(): GraphTabGraphReturn | undefined {
    if (!this.file || this.graphTabHydratedPath !== this.file.path) return;
    return { path: this.file.path, selection: this.engine.readGraphTabSelection(), layout: this.engine.captureGraphTabLayout() };
  }

  private publishGraphTabSelection(interacted = false): void {
    const path = this.file?.path;
    if (!this.graphTabs || !path || this.graphTabProblem || this.isClosingOrUnloadingGraphView) return;
    const ready = this.graphTabHydratedPath === path;
    if (!ready && this.publishedGraphTabPath === path && !interacted) return;
    this.publishedGraphTabPath = path;
    this.graphTabs.publishGraph(this.leaf, path, ready ? this.engine.readGraphTabSelection() : null, interacted);
  }

  onDataUpdated() {
    this.rebuildGraph();
  }

  private rebuildGraph(explicitFiles?: TFile[]): void {

    if (!this.initialized) return;

    try {
      this.debug("onDataUpdated:start", {
        persistenceKey: this.persistenceKey,
        hasRuntimeLinkTypeChanges: this.hasRuntimeLinkTypeChanges,
        rootNodesCount: this.viewStateModel.rootNodes.length
      });
      if (!this.isFileMode) {
        this.tryHydratePersistedState();
      }
      if (this.isFileMode) {
        const activeProperties = this.activeLinkTypes
          .map((lt) => String(lt.property ?? "").trim().toLowerCase())
          .filter(Boolean);
        this.selectedLinkTypes = [...activeProperties];
        this.engine.setSelectedLinkTypes(activeProperties);
      }
      this.engine.setActiveLinkTypes(this.getAllRuntimeLinkTypeDefinitions());
      this.updateRelevantProperties();
      const graphFiles = this.isFileMode
        ? [...(explicitFiles ?? this.currentGraphFiles)]
        : this.resolveRootNodeFiles();
      const linkTypeSourceFiles = graphFiles;
      this.refreshGroupingMetadataCache(graphFiles);
      this.refreshNodeLinkCache(graphFiles);

      const modelNodes = graphFiles.map((file) => ({
        id: file.path,
        path: file.path,
        metadata: this.nodeMetadataCache.get(file.path) ?? {}
      }));
      this.graphModel.setNodes(modelNodes);
      // GraphModel will later support incremental updates
      // (node metadata updates, edge updates, grouping updates)
      // to avoid full rebuildGraph() calls.
      // Edges are still derived inside GraphEngine for now.
      this.graphModel.setEdges([]);

      const labels = this.buildNodeLabelsFromFiles(graphFiles);
      const modelData = this.graphModel.getNodes();
      const visibleLinkTypeDefinitions = this.getVisibleLinkTypeDefinitions();
      this.engine.updateGraph(graphFiles, {
        labels,
        linkTypeSourceFiles,
        rootFilePaths: this.isFileMode ? this.fileModeRootFiles.map((file) => file.path) : graphFiles.map((file) => file.path),
        filterFilePaths: this.isFileMode ? this.fileModeFilterFiles.map((file) => file.path) : [],
        filterId: this.connectedBaseFilterResult?.filterId ?? null,
        overlayLinkTypes: this.activeOverlayLinkTypes.map((lt) => lt.definitionId),
        overlayLinkTypeDefinitions: this.activeOverlayLinkTypes,
        edgeLinkTypeDefinitions: this.isFileMode ? this.activeLinkTypes : undefined,
        knownLinkTypeDefinitions: this.globalLinkTypeRegistry.getAll(),
        visibleLinkTypes: this.visibleLinkTypes,
        visibleLinkTypeDefinitions: visibleLinkTypeDefinitions,
        visibleLinkTypeLineStyle: this.readGraphLineStyleFromFrontmatter("visibleLinkTypeLineStyle", "dashed"),
        discoveredLinkLineStyle: this.readGraphLineStyleFromFrontmatter("discoveredLinkLineStyle", "normal"),
        graphBackgroundColor: this.readGraphBackgroundColorFromFrontmatter(),
        showNodeIcons: this.readGraphBooleanFromFrontmatter("showNodeIcons", true),
        disableLinkTypeDiscovery: this.isFileMode,
        graphState: this.graphState?.state ?? null,
        debugMeta: {
          graphModelNodesCount: modelData.length,
          graphFilesCount: graphFiles.length,
          rootNodesCount: this.viewStateModel.rootNodes.length,
          filteredNodesCount: this.fileModeFilterFiles.length,
          overlayLinkTypesCount: this.activeOverlayLinkTypes.length,
          visibleLinkTypesCount: this.visibleLinkTypes.length,
          connectedBaseFilter: this.connectedBaseFilterResult?.filterId ?? null,
          connectedBaseFilterSource: this.connectedBaseFilterResult?.source ?? "none"
        }
      });
      this.engine.refreshGroupStyles();
      this.replayPersistedBadgeExpansions();
      this.highlightActiveNode(this.app.workspace.getActiveFile()?.path ?? null);
      this.replayExpandedParents();
      this.engine.reconcileEmbeddedGraphContainersAfterTopologyUpdate();
      this.scheduleNoteTruthReconciliation();
      this.debug("onDataUpdated:end", {
        fileCount: graphFiles.length,
        selectedLinkTypes: this.selectedLinkTypes
      });
    } catch (error) {
      this.renderError(this.viewContainer, error);
    }
  }

  onunload() {
    this.stopGraphTabObserver();
    this.isClosingOrUnloadingGraphView = true;
    this.debug("onunload", {
      selectedLinkTypes: this.selectedLinkTypes
    });
    this.persistLinkTypesToConfig(true);
    this.persistStateToLocalStorage();
    this.persistLinkTypeSemanticsToConfig(true);
    this.persistLinkTypePhysicsToConfig(true);
    this.persistExpandedParentsToConfig(true);
    this.persistGraphSettingsToConfig(true);
    void this.flushPendingViewportStateWrite();
    window.removeEventListener("beforeunload", this.onBeforeUnloadBound);
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    for (const timer of this.metadataDebounceTimers.values()) {
      window.clearTimeout(timer);
    }
    this.metadataDebounceTimers.clear();
    for (const timer of this.embeddedGraphRefreshTimers.values()) {
      window.clearTimeout(timer);
    }
    this.embeddedGraphRefreshTimers.clear();
    if (this.graphHydrationTimer !== null) {
      window.clearTimeout(this.graphHydrationTimer);
      this.graphHydrationTimer = null;
    }
    if (this.graphTruthReconciliationTimer !== null) {
      window.clearTimeout(this.graphTruthReconciliationTimer);
      this.graphTruthReconciliationTimer = null;
    }
    this.graphHydrationToken += 1;
    this.engine.destroy();
  }

  private highlightActiveNode(path: string | null): void {
    this.engine.updateNodeHighlightOnly(path);
  }

  private initializeGraph(): void {
    if (this.isInitializing || this.initialized) return;
    this.isInitializing = true;

    try {
      this.engine.init();
      this.registerLifecycleEventHandlers();
      this.highlightActiveNode(this.app.workspace.getActiveFile()?.path ?? null);
      window.addEventListener("beforeunload", this.onBeforeUnloadBound);
      this.initialized = true;
    } catch (error) {
      this.renderError(this.viewContainer, error);
    } finally {
      this.isInitializing = false;
    }
  }

  private initializeGraphAfterLayout(): void {
    if (this.isClosingOrUnloadingGraphView || !this.viewContainer.isConnected) return;

    const width = this.viewContainer.clientWidth;
    const height = this.viewContainer.clientHeight;
    if (!width || !height) {
      window.requestAnimationFrame(() => this.initializeGraphAfterLayout());
      return;
    }

    this.initializeGraph();
    this.engine.initializeSize();
    if (this.file && !this.graphTabProblem) {
      this.scheduleGraphHydration("initialize");
      return;
    }
    if (!this.graphTabMode) this.rebuildGraph();
  }

  private scheduleGraphHydration(reason: string, delayMs = this.graphStartupHydrationDelayMs): void {
    if (!this.file || this.graphTabProblem) return;
    this.pendingReloadAfterInitialize = true;
    this.hasCompletedInitialGraphRuntimeHydration = false;
    if (this.graphHydrationTimer !== null) {
      window.clearTimeout(this.graphHydrationTimer);
    }
    const token = ++this.graphHydrationToken;
    this.graphHydrationTimer = window.setTimeout(() => {
      this.graphHydrationTimer = null;
      void this.runDeferredGraphHydration(token, reason);
    }, Math.max(0, delayMs));
  }

  private async runDeferredGraphHydration(token: number, _reason: string): Promise<void> {
    try {
      if (!this.file) return;
      if (!this.initialized) {
        this.pendingReloadAfterInitialize = true;
        return;
      }

      await this.waitForWorkspaceLayoutReady();
      if (!this.isCurrentGraphHydration(token)) return;

      await this.waitForGraphViewLayout(token);
      if (!this.isCurrentGraphHydration(token)) return;

      await this.waitForGraphFileMetadata(token);
      if (!this.isCurrentGraphHydration(token)) return;

      await this.delay(250);
      if (!this.isCurrentGraphHydration(token)) return;

      this.pendingReloadAfterInitialize = false;
      await this.reloadFromFile();
    } catch (error) {
      this.renderError(this.viewContainer, error);
    }
  }

  private isCurrentGraphHydration(token: number): boolean {
    return token === this.graphHydrationToken && Boolean(this.file);
  }

  private waitForWorkspaceLayoutReady(): Promise<void> {
    return new Promise((resolve) => {
      this.app.workspace.onLayoutReady(() => resolve());
    });
  }

  private async waitForGraphViewLayout(token: number): Promise<void> {
    for (let attempt = 0; attempt < 30; attempt++) {
      if (!this.isCurrentGraphHydration(token)) return;
      await this.nextAnimationFrame();
      await this.nextAnimationFrame();
      if (this.viewContainer.isConnected && this.viewContainer.clientWidth > 0 && this.viewContainer.clientHeight > 0) {
        this.engine.initializeSize();
        return;
      }
    }
  }

  private async waitForGraphFileMetadata(token: number): Promise<void> {
    const file = this.file;
    if (!file) return;
    if (this.app.metadataCache.getFileCache(file)) return;

    await new Promise<void>((resolve) => {
      let resolved = false;
      const finish = () => {
        if (resolved) return;
        resolved = true;
        window.clearTimeout(timeout);
        this.app.metadataCache.offref(ref);
        resolve();
      };
      const timeout = window.setTimeout(finish, 1500);
      const ref = this.app.metadataCache.on("resolved", () => {
        if (!this.isCurrentGraphHydration(token)) {
          finish();
          return;
        }
        if (this.file && this.app.metadataCache.getFileCache(this.file)) {
          finish();
        }
      });
    });
  }

  private nextAnimationFrame(): Promise<void> {
    return new Promise((resolve) => window.requestAnimationFrame(() => resolve()));
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => window.setTimeout(resolve, Math.max(0, ms)));
  }

  private attachResizeObserver(): void {
    if (this.resizeObserver || typeof ResizeObserver === "undefined") return;

    this.resizeObserver = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (!rect) return;
      if (rect.width <= 0 || rect.height <= 0) return;
      if (!this.initialized) return;
      this.engine.handleResize(rect.width, rect.height);
    });

    this.resizeObserver.observe(this.viewContainer);
  }

  private async reloadFromFileWhenReady(): Promise<void> {
    // O3 mode temporarily disabled until file-backed refactor
    if (!this.file) return;

    await new Promise<void>((resolve) => {
      this.app.workspace.onLayoutReady(() => resolve());
    });

    await new Promise<void>((resolve) => {
      if (!this.file) {
        resolve();
        return;
      }

      if (this.app.metadataCache.getFileCache(this.file)) {
        resolve();
        return;
      }

      const ref = this.app.metadataCache.on("resolved", () => {
        this.app.metadataCache.offref(ref);
        resolve();
      });
    });

    await this.reloadFromFile();
  }

  private async loadLinkTypeRegistry(): Promise<void> {
    this.linkTypeRegistry.clear();
    await this.globalLinkTypeRegistry.load();
    for (const linkType of this.globalLinkTypeRegistry.getAll()) {
      this.linkTypeRegistry.set(linkType.file.path, linkType);
    }

  }

  private loadActiveGroups(raw: unknown) {
    const { files, rules } = loadStyleRules(this.app, this.file?.path ?? "", raw, {
      noteTypeIdentifiers: this.noteTypeIdentifiers, groupPropertyKeys: this.groupPropertyKeys
    });
    this.fileModeActiveGroupFiles = files;
    this.groupingRules = rules;
  }

  private async loadGraphFile(isCurrent: () => boolean): Promise<Record<string, unknown>> {
    const file = this.file;
    if (!file) return {};

    const fm = await this.readGraphFrontmatterFromDisk(file);
    if (!isCurrent()) return {};
    this.graphNotePersistenceEnabled = frontmatterMatchesIdentifier(
      fm,
      this.noteTypeIdentifiers.graph, this.app, file.path
    );
    this.isFileMode = this.isGraphFrontmatterExpandable(file, fm, true);

    if (this.isFileMode) {
      const keepCamera = this.graphState?.file === file;
      const documentStore = new O3GraphDocumentStore(this.app, file, this.graphPropertyKeys);
      this.graphDocumentStore = documentStore;
      documentStore.beginHydration();
      try {
        const graphState = await documentStore.readState({ cached: false });
        if (!isCurrent()) return {};
        if (keepCamera) graphState.state.viewport = this.engine.getViewportSnapshot();
        this.graphState = graphState;
        this.graphSettings = this.graphNotePersistenceEnabled
          ? O3GraphStateStore.normalizeSimulationSettings(fm, graphDefaults, this.graphPropertyKeys)
          : documentStore.readSimulationSettings(this.graphSettings);
        this.engine.setSimulationSettings(this.graphSettings);
        this.linkTypeMenuSize = this.readLinkTypeMenuSizeFromGraphState(this.graphState.state);
      } finally {
        documentStore.endHydration();
      }
    } else {
      this.graphState = null;
      this.graphDocumentStore = null;
      this.linkTypeMenuSize = { ...DEFAULT_LINK_TYPE_MENU_SIZE };
    }
    this.engine.setLinkTypeMenuSize(this.linkTypeMenuSize);

    return fm;
  }

  private isGraphNotePath(pathRaw: string, includeDefaults = false): boolean {
    const path = String(pathRaw ?? "").trim();
    if (!path) return false;
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) return false;
    const frontmatter = this.app.metadataCache.getFileCache(file)?.frontmatter;
    return this.isGraphFrontmatterExpandable(file, (frontmatter ?? {}) as Record<string, unknown>, includeDefaults);
  }

  // Only top-level navigation and file loading use Default Lenses. Nested expansion
  // keeps its own explicit definition and must not traverse defaults recursively.
  private isGraphFrontmatterExpandable(file: TFile, frontmatter: Record<string, unknown>, includeDefaults = false): boolean {
    return isObsidianGraphCapable(this.app, file, frontmatter, this.graphPropertyKeys,
      this.defaultRootNodeProperties, this.noteTypeIdentifiers.graph, includeDefaults ? this.defaultLenses : undefined);
  }

  private persistentOwner(content: string, source = this.file?.path): boolean {
    return frontmatterMatchesIdentifier(this.parseFrontmatter(content).frontmatter, this.noteTypeIdentifiers.graph, this.app, source);
  }

  private async isPersistentGraphNotePath(pathRaw: string): Promise<boolean> {
    const path = String(pathRaw ?? "").trim();
    if (!path) return false;
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) return false;
    const frontmatter = await this.readGraphFrontmatterFromDisk(file);
    return frontmatterMatchesIdentifier(frontmatter, this.noteTypeIdentifiers.graph, this.app, file.path);
  }

  private async loadEmbeddedGraphDefinition(
    graphPathRaw: string,
    ancestryRaw: string[],
    ownerGraphPathRaw?: string
  ): Promise<EmbeddedGraphDefinition | null> {
    const graphPath = String(graphPathRaw ?? "").trim();
    const ancestry = Array.from(new Set(
      [
        ...(ancestryRaw ?? []),
        this.file?.path ?? ""
      ].map((path) => String(path ?? "").trim()).filter(Boolean)
    ));
    if (!graphPath || ancestry.includes(graphPath)) return null;
    const file = this.app.vault.getAbstractFileByPath(graphPath);
    if (!(file instanceof TFile)) return null;
    const frontmatter = await this.readGraphFrontmatterFromDisk(file);
    if (!this.isGraphFrontmatterExpandable(file, frontmatter)) return null;
    const targetIsPersistentGraphNote = frontmatterMatchesIdentifier(
      frontmatter,
      this.noteTypeIdentifiers.graph, this.app, file.path
    );
    const parentOwnerPath = String(ownerGraphPathRaw ?? this.file?.path ?? "").trim();
    const persistenceOwnerPath = resolveEmbeddedGraphPersistenceOwner({
      targetPath: graphPath,
      targetIsPersistentGraphNote,
      parentOwnerPath
    });
    await this.loadReferencedLinkTypesFromGraphFrontmatter(frontmatter, false);

    let state = this.embeddedGraphStates.get(graphPath);
    let store = this.embeddedGraphDocumentStores.get(graphPath);
    if (!state || !store) {
      store = new O3GraphDocumentStore(this.app, file, this.graphPropertyKeys);
      store.beginHydration();
      try {
        state = await store.readState({ cached: false });
      } finally {
        store.endHydration();
      }
      this.embeddedGraphStates.set(graphPath, state);
      this.embeddedGraphDocumentStores.set(graphPath, store);
    }

    const colorRaw = readFrontmatterPropertyByKey(frontmatter, this.graphPropertyKeys, "graphContainerColor")
      ?? frontmatter.graphContainerColor;
    const forceValue = readFrontmatterPropertyByKey(frontmatter, this.graphPropertyKeys, "graphContainerLinkForce")
      ?? frontmatter.graphContainerLinkForce;
    const forceRaw = Number(forceValue);
    const hasExplicitContainerColor = this.hasNonEmptyGraphValue(colorRaw);
    const groupColor = hasExplicitContainerColor ? null : this.evaluateGrouping(graphPath);
    const containerColor = hasExplicitContainerColor
      ? (String(colorRaw ?? "#6e96dc").trim() || "#6e96dc")
      : (String(groupColor ?? "#6e96dc").trim() || "#6e96dc");
    const containerColorSource = hasExplicitContainerColor
      ? "explicit" as const
      : (groupColor ? "group" as const : "default" as const);
    const embeddedLinkTypes = await this.resolveActiveLinkTypesFromYaml(frontmatter);
    const embeddedVisibleLinkTypes = this.resolveVisibleLinkTypesFromYaml(frontmatter, file.path);
    const embeddedVisibleLinkTypeDefinitions = this.getVisibleLinkTypeDefinitionsForProperties(embeddedVisibleLinkTypes, embeddedLinkTypes);
    let snapshots = state.toRuntimeNodeSnapshots();
    const rootResolution = this.resolveRootNodeFilesFromGraphFrontmatter(frontmatter, file);
    const rootTargets = this.resolveRootNodeTargetsFromGraphFrontmatter(frontmatter, file, rootResolution);
    const rootSnapshots = rootTargets.map((rootTarget, index) => {
      const pinned = state.state.pinned?.[rootTarget.path];
      const x = Number(pinned?.x);
      const y = Number(pinned?.y);
      return {
        nodeId: rootTarget.path,
        path: rootTarget.path,
        x: Number.isFinite(x) ? x : (index % 4) * 100,
        y: Number.isFinite(y) ? y : Math.floor(index / 4) * 100,
        pinned: Boolean(pinned),
        origin: { kind: "root" as const },
        badges: {}
      };
    });
    snapshots = this.mergeConfiguredRootSnapshots(snapshots, rootSnapshots);
    snapshots = this.normalizeEmbeddedSnapshots(snapshots, embeddedLinkTypes);
    return {
      graphPath,
      ...(persistenceOwnerPath ? { persistenceOwnerPath } : {}),
      color: containerColor,
      colorSource: containerColorSource,
      linkForce: Number.isFinite(forceRaw) ? Math.max(0, Math.min(1, forceRaw)) : 0.015,
      snapshots,
      ancestry,
      linkTypes: embeddedLinkTypes,
      visibleLinkTypes: embeddedVisibleLinkTypes,
      visibleLinkTypeDefinitions: embeddedVisibleLinkTypeDefinitions,
      embeddedGraphs: state.listExpandedEmbeddedGraphs().map((entry) => ({
        originNodeId: entry.originNodeId,
        graphPath: entry.graphPath,
        expanded: true,
        ...(entry.linkTypeId ? { linkTypeId: entry.linkTypeId } : {}),
        ...(entry.lens ? { lens: entry.lens } : {}),
        ...(entry.snapshots && entry.snapshots.length > 0
          ? { snapshots: entry.snapshots }
          : {}),
        ...(entry.embeddedGraphs && entry.embeddedGraphs.length > 0
          ? { embeddedGraphs: entry.embeddedGraphs }
          : {})
      }))
    };
  }

  private mergeConfiguredRootSnapshots(
    snapshots: O3GraphRuntimeNodeSnapshot[],
    configuredSnapshots: O3GraphRuntimeNodeSnapshot[]
  ): O3GraphRuntimeNodeSnapshot[] {
    return reconcileRootSnapshots(snapshots, configuredSnapshots);
  }

  private normalizeEmbeddedSnapshots(
    snapshots: O3GraphRuntimeNodeSnapshot[],
    linkTypes: O3LinkType[]
  ): O3GraphRuntimeNodeSnapshot[] {
    const duplicateEnabled = new Set(
      linkTypes
        .filter((linkType) => linkType.linkDuplicateNodes === true)
        .map((linkType) => String(linkType.property ?? "").trim().toLowerCase())
        .filter(Boolean)
    );
    const canonicalByPath = new Map<string, O3GraphRuntimeNodeSnapshot>();
    const remappedNodeIds = new Map<string, string>();
    const kept: O3GraphRuntimeNodeSnapshot[] = [];

    const ordered = [...snapshots].sort((a, b) => {
      const rank = (snapshot: O3GraphRuntimeNodeSnapshot): number =>
        snapshot.origin.kind === "root" ? 0 : snapshot.origin.kind === "filter" ? 1 : 2;
      return rank(a) - rank(b);
    });

    for (const snapshot of ordered) {
      const duplicateAllowed = snapshot.origin.kind === "expansion"
        && duplicateEnabled.has(String(snapshot.origin.linkType ?? "").trim().toLowerCase());
      if (duplicateAllowed) {
        kept.push(snapshot);
        continue;
      }
      const canonical = canonicalByPath.get(snapshot.path);
      if (canonical) {
        remappedNodeIds.set(snapshot.nodeId, canonical.nodeId);
        continue;
      }
      canonicalByPath.set(snapshot.path, snapshot);
      kept.push(snapshot);
    }

    const normalized = kept.map((snapshot) => {
      if (snapshot.origin.kind !== "expansion") return snapshot;
      const sourceNodeId = remappedNodeIds.get(snapshot.origin.sourceNodeId)
        ?? snapshot.origin.sourceNodeId;
      return {
        ...snapshot,
        origin: {
          ...snapshot.origin,
          sourceNodeId,
          ...(duplicateEnabled.has(String(snapshot.origin.linkType ?? "").trim().toLowerCase())
            ? {}
            : { duplicate: false })
        }
      };
    });

    const snapshotById = new Map(normalized.map((snapshot) => [snapshot.nodeId, snapshot]));
    const visibleIds = new Set(
      normalized
        .filter((snapshot) => snapshot.origin.kind === "root" || snapshot.origin.kind === "filter")
        .map((snapshot) => snapshot.nodeId)
    );
    let changed = true;
    while (changed) {
      changed = false;
      for (const snapshot of normalized) {
        if (visibleIds.has(snapshot.nodeId) || snapshot.origin.kind !== "expansion") continue;
        const source = snapshotById.get(snapshot.origin.sourceNodeId);
        if (!source || !visibleIds.has(source.nodeId)) continue;
        const linkType = String(snapshot.origin.linkType ?? "").trim().toLowerCase();
        if (source.badges?.[linkType] !== "expanded") continue;
        visibleIds.add(snapshot.nodeId);
        changed = true;
      }
    }

    return normalized.filter((snapshot) => visibleIds.has(snapshot.nodeId));
  }

  private async handleEmbeddedGraphExpansionChanged(
    originNodeId: string,
    graphPath: string,
    expanded: boolean,
    ownerGraphPath?: string,
    lens?: O3GraphEmbeddedLensState,
    parentChain: O3GraphEmbeddedGraphState[] = [],
    linkTypeId?: string,
    instanceId?: string,
    geometryOnly = false
  ): Promise<void> {
    if (isGraphNodeCutActive(this.app)) return;
    if (this.isClosingOrUnloadingGraphView) return;
    // Replay expands/collapses directly. Only explicit Lens toggles reach
    // this callback with a definition and no geometry flag during restore.
    if (this.isHydratingGraphRuntime && (geometryOnly || !linkTypeId)) return;
    const ownerPath = String(ownerGraphPath ?? this.file?.path ?? "").trim();
    if (!ownerPath) return;
    const ownerState = ownerPath === this.file?.path
      ? this.graphState
      : this.embeddedGraphStates.get(ownerPath);
    const ownerStore = ownerPath === this.file?.path
      ? this.graphDocumentStore
      : this.embeddedGraphDocumentStores.get(ownerPath);
    if (!ownerState || !ownerStore) return;
    // Capture the runtime while this event's Lens still exists. Ownership
    // checks and document writes are asynchronous and must retain event order.
    const persistenceSnapshot = expanded && !geometryOnly && instanceId
      ? this.engine.getEmbeddedGraphPersistenceSnapshot(instanceId)
      : null;
    return this.queueEmbeddedGraphStateWrite(ownerPath, async () => {
      const ownerIsPersistentGraphNote = await this.isPersistentGraphNotePath(ownerPath);
      if (!ownerIsPersistentGraphNote) {
        if (!this.reportedEphemeralLensOwners.has(ownerPath)) {
          this.reportedEphemeralLensOwners.add(ownerPath);
          const identifier = this.noteTypeIdentifiers.graph;
          new Notice(`Lens changes in "${ownerPath}" are temporary. To save them, set ${identifier.property} to ${identifier.value} in that graph note.`);
        }
        return;
      }
      if (ownerStore !== (this.file?.path === ownerPath ? this.graphDocumentStore : this.embeddedGraphDocumentStores.get(ownerPath))) return;
      this.reportedEphemeralLensOwners.delete(ownerPath);
      let changed = ownerState.setEmbeddedGraphExpansion(
        originNodeId,
        graphPath,
        expanded,
        lens,
        parentChain,
        linkTypeId
      );
      if (
        persistenceSnapshot
        && persistenceSnapshot.ownerGraphPath === ownerPath
        && persistenceSnapshot.graphPath !== ownerPath
      ) {
        changed = ownerState.setEmbeddedGraphSnapshots(
          persistenceSnapshot.originNodeId,
          persistenceSnapshot.graphPath,
          persistenceSnapshot.snapshots,
          persistenceSnapshot.parentChain, false, persistenceSnapshot.originSourcePath
        ) || changed;
      }
      if (!changed) return;
      if (ownerPath !== this.file?.path) {
        this.suppressEmbeddedGraphReloadUntil.set(ownerPath, Date.now() + 2000);
      } else {
        this.suppressGraphFileReloadUntil = Date.now() + 2000;
      }
      const owner = this.file;
      const localLens = owner?.path === ownerPath && linkTypeId && !geometryOnly;
      let wrote = false;
      try {
        wrote = await ownerStore.writeState(ownerState, {
          reason: "lens-state", geometryOnly, persistent: text => this.persistentOwner(text, ownerPath)
        });
      } catch (error) {
        if (!localLens) throw error;
        console.error("Could not save Lens");
      }
      if (!wrote && localLens && owner) {
        const current = () => this.file === owner && owner.path === ownerPath && this.graphDocumentStore === ownerStore
          && !this.isClosingOrUnloadingGraphView && this.app.vault.getAbstractFileByPath(ownerPath) === owner;
        if (!current()) return;
        // A no-op can also mean another pane already saved this occurrence.
        try {
          const content = await this.app.vault.read(owner);
          if (!current()) return;
          const latest = ownerStore.expansionUpdate(content)
            ?? (ownerState.loadedFromGraphStateBlock && !content.includes("```o3graph")
              ? undefined : await ownerStore.readState({ cached: false }));
          if (!current()) return;
          if (!latest) {
            new Notice("Lens change was not saved. The Graph block was removed.");
            await this.reloadFromFile();
            return;
          }
          const chain = [...parentChain, { originNodeId, graphPath, linkTypeId, expanded: true }];
          if (latest.membershipLenses()(chain) !== expanded) new Notice("Lens change was not saved.");
          await this.applySharedExpansions(latest);
        } catch (error) {
          new Notice("Could not verify Lens change. Check the owner note.");
          throw error;
        }
        return;
      }
      if (wrote) ownerState.loadedFromGraphStateBlock = true;
      if (wrote && ownerPath === this.file?.path) {
        this.suppressGraphFileReloadUntil = Date.now() + 1500;
      } else if (wrote) {
        this.suppressEmbeddedGraphReloadUntil.set(ownerPath, Date.now() + 1500);
      }
    });
  }

  private queueEmbeddedGraphStateWrite(ownerPath: string, write: () => Promise<void>): Promise<void> {
    if (isGraphNodeCutActive(this.app)) return Promise.resolve();
    const file = this.file;
    const owner = ownerPath === file?.path ? file : this.app?.vault.getAbstractFileByPath(ownerPath);
    const pending = Promise.all([this.embeddedGraphStateWriteQueue, owner instanceof TFile && lensChecks.get(owner)])
      .then(() => { if (file === this.file) return write(); });
    this.embeddedGraphStateWriteQueue = pending.catch((error) => {
      console.error("Failed to persist Lens state:");
    });
    if (owner instanceof TFile) lensChecks.set(owner, this.embeddedGraphStateWriteQueue);
    return this.embeddedGraphStateWriteQueue;
  }

  private async persistEmbeddedGraphRuntime(
    ownerPathRaw: string,
    instanceId?: string,
    reason: "badge-expansion" | "node-position" = "node-position", current?: () => boolean
  ): Promise<void> {
    if (isGraphNodeCutActive(this.app)) return;
    if (this.isClosingOrUnloadingGraphView) return;
    if (this.isHydratingGraphRuntime) return;
    const ownerPath = String(ownerPathRaw ?? "").trim();
    if (!ownerPath) return;
    const state = ownerPath === this.file?.path
      ? this.graphState
      : this.embeddedGraphStates.get(ownerPath);
    const store = ownerPath === this.file?.path
      ? this.graphDocumentStore
      : this.embeddedGraphDocumentStores.get(ownerPath);
    if (!state || !store) return;
    const persistenceSnapshot = instanceId
      ? this.engine.getEmbeddedGraphPersistenceSnapshot(instanceId)
      : null;
    const snapshots = persistenceSnapshot?.snapshots
      ?? (instanceId
        ? this.engine.getEmbeddedGraphSnapshotsForInstance(instanceId)
        : this.engine.getEmbeddedGraphSnapshots(ownerPath));
    if (snapshots.length === 0) return;
    return this.queueEmbeddedGraphStateWrite(ownerPath, async () => {
      const ownerIsPersistentGraphNote = await this.isPersistentGraphNotePath(ownerPath);
      if (!shouldPersistEmbeddedGraphRuntime({
        ownerIsPersistentGraphNote,
        ownerHasReadableGraphState: state.loadedFromGraphStateBlock,
        parentIsPersistentGraphNote: false
      })) return;
      if (persistenceSnapshot && persistenceSnapshot.graphPath !== ownerPath) {
        if (!state.setEmbeddedGraphSnapshots(
          persistenceSnapshot.originNodeId,
          persistenceSnapshot.graphPath,
          snapshots,
          persistenceSnapshot.parentChain, false, persistenceSnapshot.originSourcePath
        )) return;
      } else {
        state.migrateToCurrentLayout(snapshots);
      }
      if (ownerPath === this.file?.path) {
        this.suppressGraphFileReloadUntil = Date.now() + 2000;
      } else {
        this.suppressEmbeddedGraphReloadUntil.set(ownerPath, Date.now() + 2000);
      }
      const wrote = await store.writeState(state, { reason, current, chainValidation: !!current, persistent: text => this.persistentOwner(text, ownerPath) });
      if (!wrote && current && store === this.graphDocumentStore) {
        await this.applySharedExpansions(await store.readState({ cached: false }));
        return;
      }
      if (wrote && ownerPath === this.file?.path) {
        this.suppressGraphFileReloadUntil = Date.now() + 1500;
      } else if (wrote) {
        this.suppressEmbeddedGraphReloadUntil.set(ownerPath, Date.now() + 1500);
      }
    });
  }

  private async readGraphFrontmatterFromDisk(file: TFile, strict = false): Promise<Record<string, unknown>> {
    try {
      const content = await this.app.vault.read(file);
      return this.parseFrontmatter(content).frontmatter;
    } catch (error) {
      console.error("[GraphView] Failed to read graph frontmatter from disk:");
      if (strict) throw error;
      const cache = this.app.metadataCache.getFileCache(file);
      return (cache?.frontmatter ?? {}) as Record<string, unknown>;
    }
  }

  private async resolveActiveLinkTypesFromYaml(frontmatter: Record<string, unknown>): Promise<O3LinkType[]> {
    return this.resolveLinkTypesFromGraphYamlValue(
      readFrontmatterPropertyByKey(frontmatter, this.graphPropertyKeys, "activeLinkTypes") ?? []
    );
  }

  private async loadReferencedLinkTypesFromGraphFrontmatter(frontmatter: Record<string, unknown>, standalone = true): Promise<void> {
    const visibleLinkTypeReferences = hasFrontmatterProperty(
      frontmatter,
      this.graphPropertyKeys,
      "visibleLinkTypes"
    )
      ? readFrontmatterPropertyByKey(frontmatter, this.graphPropertyKeys, "visibleLinkTypes") ?? []
      : standalone ? this.defaultVisibleLinkTypes : [];
    const referencedFiles = this.mergeGraphFiles(
      resolveWikiLinkArray(
        this.app,
        readFrontmatterPropertyByKey(frontmatter, this.graphPropertyKeys, "activeLinkTypes") ?? []
      ),
      resolveWikiLinkArray(
        this.app,
        readFrontmatterPropertyByKey(frontmatter, this.graphPropertyKeys, "activeOverlayLinkTypes") ?? []
      ),
      resolveWikiLinkArray(
        this.app,
        visibleLinkTypeReferences
      )
    );
    if (referencedFiles.length === 0) return;
    await this.globalLinkTypeRegistry.loadReferencedFiles(referencedFiles);
    for (const linkType of this.globalLinkTypeRegistry.getAll()) {
      this.linkTypeRegistry.set(linkType.file.path, linkType);
    }
  }

  private async resolveActiveOverlayLinkTypesFromYaml(frontmatter: Record<string, unknown>): Promise<O3LinkType[]> {
    return this.resolveLinkTypesFromGraphYamlValue(
      readFrontmatterPropertyByKey(frontmatter, this.graphPropertyKeys, "activeOverlayLinkTypes") ?? []
    );
  }

  private resolveVisibleLinkTypesFromYaml(frontmatter: Record<string, unknown>, ownerPath?: string): string[] {
    const rawValue = readFrontmatterPropertyByKey(frontmatter, this.graphPropertyKeys, "visibleLinkTypes") ?? [];
    return visibleSelectors(this.app, rawValue, this.globalLinkTypeRegistry.getAll(), ownerPath ?? this.file?.path ?? "");
  }

  private resolveVisibleLinkTypesFromYamlWithDefaults(frontmatter: Record<string, unknown>, ownerPath?: string): string[] {
    if (hasFrontmatterProperty(frontmatter, this.graphPropertyKeys, "visibleLinkTypes")) {
      return this.resolveVisibleLinkTypesFromYaml(frontmatter, ownerPath);
    }
    return this.resolveVisibleLinkTypesFromYaml({
      [this.graphPropertyKeys.visibleLinkTypes]: this.defaultVisibleLinkTypes
    }, ownerPath);
  }

  private readActiveGroupsValueWithDefaults(frontmatter: Record<string, unknown>): unknown {
    return readStyleSelection(frontmatter, this.graphPropertyKeys, this.defaultActiveStyleRules);
  }

  private shouldAutoExpandDroppedLinkTypes(): boolean {
    if (!this.file) return this.defaultAutoExpandDroppedLinkTypes;
    const frontmatter = this.app.metadataCache.getFileCache(this.file)?.frontmatter;
    const raw = readFrontmatterPropertyByKey(frontmatter, this.graphPropertyKeys, "autoExpandDroppedLinkTypes");
    if (raw === undefined || raw === null || raw === "") return this.defaultAutoExpandDroppedLinkTypes;
    if (typeof raw === "boolean") return raw;
    if (typeof raw === "number") return raw !== 0;
    const normalized = String(raw).trim().toLowerCase();
    if (!normalized) return this.defaultAutoExpandDroppedLinkTypes;
    return !["false", "no", "off", "0"].includes(normalized);
  }

  private readGraphLineStyleFromFrontmatter(
    key: "visibleLinkTypeLineStyle" | "discoveredLinkLineStyle",
    fallback: GraphLineStyle
  ): GraphLineStyle {
    if (!this.file) return fallback;
    const frontmatter = this.app.metadataCache.getFileCache(this.file)?.frontmatter;
    const raw = readFrontmatterPropertyByKey(frontmatter, this.graphPropertyKeys, key);
    const normalized = String(raw ?? "").trim().toLowerCase();
    if (["dash", "dashed"].includes(normalized)) return "dashed";
    if (["normal", "solid", "line"].includes(normalized)) return "normal";
    return fallback;
  }

  private readGraphBackgroundColorFromFrontmatter(): string | null {
    if (!this.file) return null;
    const frontmatter = this.app.metadataCache.getFileCache(this.file)?.frontmatter;
    const raw = readFrontmatterPropertyByKey(frontmatter, this.graphPropertyKeys, "graphBackgroundColor");
    const value = String(raw ?? "").trim();
    return value || null;
  }

  private readGraphBooleanFromFrontmatter(key: "showNodeIcons", fallback: boolean): boolean {
    if (!this.file) return fallback;
    const frontmatter = this.app.metadataCache.getFileCache(this.file)?.frontmatter;
    const raw = readFrontmatterPropertyByKey(frontmatter, this.graphPropertyKeys, key);
    if (raw === undefined || raw === null || raw === "") return fallback;
    if (typeof raw === "boolean") return raw;
    if (typeof raw === "number") return raw !== 0;
    const normalized = String(raw).trim().toLowerCase();
    if (!normalized) return fallback;
    return !["false", "no", "off", "0"].includes(normalized);
  }

  private getVisibleLinkTypeDefinitions(): O3LinkType[] {
    return this.getVisibleLinkTypeDefinitionsForProperties(this.visibleLinkTypes);
  }

  private getVisibleLinkTypeDefinitionsForProperties(selectors: string[], active = this.activeLinkTypes): O3LinkType[] {
    return resolveVisibleRelationshipDefinitions(selectors, this.globalLinkTypeRegistry.getAll(), active);
  }

  private getAllRuntimeLinkTypeDefinitions(): O3LinkType[] {
    const seen = new Set<string>();
    const out: O3LinkType[] = [];
    for (const linkType of [
      ...this.activeLinkTypes,
      ...this.activeOverlayLinkTypes,
      ...this.getVisibleLinkTypeDefinitions()
    ]) {
      const identity = String(linkType.file?.path ?? linkType.property ?? linkType.key ?? "").trim().toLowerCase();
      if (!identity || seen.has(identity)) continue;
      seen.add(identity);
      out.push(linkType);
    }
    return out;
  }

  private async resolveLinkTypesFromGraphYamlValue(value: unknown): Promise<O3LinkType[]> {
    const out: O3LinkType[] = [];
    const registryByPath = new Map(
      this.globalLinkTypeRegistry.getAll().map((linkType) => [String(linkType.file?.path ?? "").trim(), linkType] as const)
    );
    const resolvedFiles = resolveWikiLinkArray(this.app, value);
    for (const file of resolvedFiles) {
      const path = String(file.path ?? "").trim();
      if (!path) continue;
      const linkType = this.linkTypeRegistry.get(path) ?? registryByPath.get(path);
      if (linkType) {
        out.push(linkType);
      }
    }
    return out;
  }

  private resolveRootNodeFilesFromGraphFrontmatter(frontmatter: Record<string, unknown>, sourceFile = this.file) {
    return resolveDirectRoots(this.app, sourceFile, frontmatter, this.graphPropertyKeys, this.defaultRootNodeProperties, () => this.resolveBodyLinkFiles(sourceFile));
  }

  private resolveRootNodeTargetsFromGraphFrontmatter(
    frontmatter: Record<string, unknown>,
    sourceFile: TFile,
    resolved?: ReturnType<typeof resolveDirectRoots>
  ): Array<{ path: string; label: string }> {
    const rootResolution = resolved ?? this.resolveRootNodeFilesFromGraphFrontmatter(frontmatter, sourceFile);
    const out: Array<{ path: string; label: string }> = [];
    const seen = new Set<string>();
    const add = (pathRaw: string, labelRaw?: string): void => {
      const path = String(pathRaw ?? "").trim();
      if (!path || seen.has(path)) return;
      seen.add(path);
      out.push({ path, label: String(labelRaw ?? "").trim() || this.labelFromPath(path) });
    };
    for (const file of rootResolution.files) {
      add(file.path, file.basename);
    }
    for (const rawValue of rootResolution.rawValues) {
      for (const candidate of extractInternalLinkCandidates(rawValue)) {
        const resolvedFile = this.app.metadataCache.getFirstLinkpathDest(candidate, sourceFile.path);
        if (resolvedFile instanceof TFile) {
          add(resolvedFile.path, resolvedFile.basename);
          continue;
        }
        const missingPath = this.normalizeMissingGraphLinkPath(candidate);
        if (missingPath) add(missingPath);
      }
    }
    return out;
  }

  private normalizeMissingGraphLinkPath(rawPath: string): string {
    const path = String(rawPath ?? "")
      .split("|")[0]
      ?.split("#")[0]
      ?.replace(/\\/g, "/")
      .replace(/^\/+/, "")
      .trim() ?? "";
    if (!path) return "";
    return /\.md$/i.test(path) ? path : `${path}.md`;
  }

  private labelFromPath(pathRaw: string): string {
    const path = String(pathRaw ?? "").trim();
    return path.split("/").pop()?.replace(/\.md$/i, "") || path;
  }

  private resolveBodyLinkFiles(sourceFile: TFile | null): TFile[] {
    return resolveBodyFiles(this.app, sourceFile);
  }

  private readLayoutIdFromGraphFrontmatter(frontmatter: Record<string, unknown>): string | null {
    const layoutRaw = readFrontmatterPropertyByKey(frontmatter, this.graphPropertyKeys, "graphLayout")
      ?? frontmatter?.layoutEngine
      ?? frontmatter?.layout;
    const normalized = String(layoutRaw ?? "").trim().toLowerCase();
    if (!normalized) return null;
    return this.normalizeLayoutId(normalized);
  }

  private async reloadFromFile(preserveRuntime = false): Promise<void> {
    if (this.graphTabProblem) return;
    const boundFile = this.file;
    const boundPath = boundFile?.path;
    const loadRequest = {};
    this.loadRequest = loadRequest;
    this.refreshRequest = undefined;
    const priorMembership = this.projectMembership;
    const hydrationToken = this.graphHydrationToken;
    const isCurrent = () =>
      this.loadRequest === loadRequest &&
      this.file === boundFile &&
      boundFile?.path === boundPath &&
      !this.isClosingOrUnloadingGraphView &&
      (!this.graphTabMode || hydrationToken === this.graphHydrationToken);
    const liveSnapshots = preserveRuntime ? this.engine.getRuntimeNodeSnapshots() : null;
    const liveState = preserveRuntime ? this.graphState?.state : null;
    await this.embeddedGraphStateWriteQueue;
    if (!isCurrent()) return;
    if (!this.file) {
      if (this.debugEnabled) {
        console.warn("reloadFromFile called but no file bound.");
      }
      return;
    }
    if (!this.initialized) {
      this.pendingReloadAfterInitialize = true;
      return;
    }

    if (!this.file) {
      if (this.debugEnabled) {
        console.warn("GraphView has no file bound to it.");
      }
    }

    await this.loadLinkTypeRegistry();
    if (!isCurrent()) return;
    this.engine.refreshOpenLensDefinitions();
    const fm = await this.loadGraphFile(isCurrent);
    if (!isCurrent()) return;
    if (liveSnapshots && this.graphState) {
      this.graphState.migrateToCurrentLayout(liveSnapshots);
      if (liveState) {
        this.graphState.state.viewport = liveState.viewport;
        this.graphState.state.embeddedGraphs = liveState.embeddedGraphs;
      }
    }
    if (
      this.graphNotePersistenceEnabled
      && this.pendingGraphNotePromotionSnapshots
      && this.graphState
      && !this.graphState.loadedFromGraphStateBlock
      && this.isActiveGraphViewForPersistence()
    ) {
      this.graphState.migrateToCurrentLayout(this.pendingGraphNotePromotionSnapshots);
      this.pendingGraphNotePromotionSnapshots = null;
    }
    const graphBadgeFarViewThreshold = Number(
      readFrontmatterPropertyByKey(fm, this.graphPropertyKeys, "graphBadgeFarViewThreshold")
    );
    this.badgeFarViewThreshold = Number.isFinite(graphBadgeFarViewThreshold)
      ? this.normalizeBadgeFarViewThreshold(graphBadgeFarViewThreshold)
      : this.defaultBadgeFarViewThreshold;
    this.engine.setBadgeFarViewThreshold(this.badgeFarViewThreshold);
    if (this.graphNotePersistenceEnabled) {
      await this.readProjectSelection(this.file, fm, isCurrent);
    } else {
      this.projectSelection = undefined;
      this.clearLinkTypesAction();
      await this.loadReferencedLinkTypesFromGraphFrontmatter(fm);
    }
    if (!isCurrent()) return;
    const fileModeGraphSettings = this.isFileMode ? { ...this.graphSettings } : null;
    const direct = this.resolveRootNodeFilesFromGraphFrontmatter(fm);
    if (
      this.isFileMode
      && direct.files.length === 0
      && direct.rawValues.some((value) => this.hasNonEmptyGraphValue(value))
      && this.scheduleGraphOpenRetry("rootNodes unresolved")
    ) {
      return;
    }
    this.graphOpenRetryCount = 0;
    const loaded =
      this.isFileMode && this.file
        ? await resolveProjectMembership(
          this.app,
          this.file,
          fm,
          this.graphPropertyKeys,
          this.defaultRootNodeProperties,
          this.baseViewFilterResolver,
          direct, this.defaultLenses, this.noteTypeIdentifiers.graph
        )
        : null;
    if (!isCurrent()) return;
    // A Base refresh can finish during hydration. Keep its membership and continue initializing the view.
    const membership =
      this.projectMembership !== priorMembership ? this.projectMembership : loaded;
    const resolvedRootNodes = membership?.roots ?? direct;
    this.fileModeRootFiles = resolvedRootNodes.files;
    this.activeRootNodeProperties = resolvedRootNodes.propertyNames;
    this.projectMembership = membership;
    this.connectedBaseFilterResult = membership?.bases ?? null;
    this.reportConnectedBaseFilterResult(readFrontmatterPropertyByKey(fm, this.graphPropertyKeys, "connectedBaseFilter"));
    this.fileModeFilterFiles = membership ? this.nonRootMembers(membership) : [];
    this.currentGraphFiles = membership?.files ?? this.resolveRootNodeFiles();
    if (this.isFileMode && this.graphState && this.graphDocumentStore && this.currentGraphFiles.length > 0) {
      const pruned = this.graphState.pruneToCorePaths(this.currentGraphFiles.map((file) => file.path));
      if (pruned) {
        this.suppressGraphFileReloadUntil = Date.now() + 1500;
      }
    }
    if (this.isFileMode && this.graphState) {
      const validPaths = new Set(this.resolveRootNodeTargetsFromGraphFrontmatter(fm, this.file, resolvedRootNodes).map(target => target.path));
      this.graphState.migrateToCurrentLayout(this.graphState.toRuntimeNodeSnapshots().map(snapshot =>
        snapshot.origin.kind === "root" && !validPaths.has(snapshot.path) && this.fileModeFilterFiles.some(file => file.path === snapshot.path)
          ? { ...snapshot, origin: { kind: "filter" as const } } : snapshot));
      for (const snapshot of this.graphState.toRuntimeNodeSnapshots()) {
        if (snapshot.origin.kind === "root" && !validPaths.has(snapshot.path)) {
          this.graphState.removeVisibleRoot(snapshot.path);
        }
      }
    }
    const rawActiveGroups = this.readActiveGroupsValueWithDefaults(fm);
    this.loadActiveGroups(rawActiveGroups);

    if (!this.graphNotePersistenceEnabled) {
      this.activeLinkTypes = await this.resolveActiveLinkTypesFromYaml(fm);
      this.activeOverlayLinkTypes = await this.resolveActiveOverlayLinkTypesFromYaml(fm);
      this.visibleLinkTypes = this.resolveVisibleLinkTypesFromYamlWithDefaults(fm);
    }
    const visibleLinkTypeDefinitions = this.getVisibleLinkTypeDefinitions();
    const activePathSet = new Set(
      [...this.activeLinkTypes, ...this.activeOverlayLinkTypes, ...visibleLinkTypeDefinitions]
        .map((lt) => String(lt.file?.path ?? "").trim())
        .filter(Boolean)
    );
    this.sourceLinkProperties = this.discoverSourceLinkProperties(fm);
    this.availableLinkTypes = this.globalLinkTypeRegistry
      .getAll()
      .filter((lt) => !activePathSet.has(String(lt.file?.path ?? "").trim()))
      .sort((a, b) => String(a.key ?? "").localeCompare(String(b.key ?? "")));
    this.discoveredProperties = Array.from(this.discoverLinkableProperties()).sort((a, b) => a.localeCompare(b));
    const rootNodes = this.fileModeRootFiles.map((file) => this.toRootNodeLinkpath(file));
    const activeLinkTypes = this.activeLinkTypes.map((lt) => String(lt.property ?? "").trim().toLowerCase()).filter(Boolean);
    const hasYamlActiveLinkTypes = hasFrontmatterProperty(fm, this.graphPropertyKeys, "activeLinkTypes");
    const persistedState = StateManager.cloneState(this.readAllPersistedGraphState());
    const frontmatterLayoutId = this.readLayoutIdFromGraphFrontmatter(fm);

    const nextState = this.isFileMode
      ? StateManager.cloneState({
        rootNodes,
        activeLinkTypes,
        ...(frontmatterLayoutId
          ? {
              graphSettings: {
                layoutId: frontmatterLayoutId
              }
            }
          : {})
      })
      : StateManager.cloneState({
        ...persistedState,
        rootNodes: persistedState.rootNodes.length > 0 ? persistedState.rootNodes : rootNodes,
        activeLinkTypes: this.graphNotePersistenceEnabled || hasYamlActiveLinkTypes ? activeLinkTypes : persistedState.activeLinkTypes,
        ...(frontmatterLayoutId
          ? {
              graphSettings: {
                ...persistedState.graphSettings,
                layoutId: frontmatterLayoutId
              }
            }
          : {})
      });

    this.viewStateModel = nextState;
    this.selectedLinkTypes = [...nextState.activeLinkTypes];
    if (this.isFileMode && !this.graphNotePersistenceEnabled && !hasYamlActiveLinkTypes) {
      this.selectedLinkTypes = [];
    }
    this.linkTypeSemantics = this.buildLinkTypeSemanticsFromConfig(nextState.linkTypeConfig);
    for (const linkType of this.activeLinkTypes) {
      const property = String(linkType.property ?? "").trim().toLowerCase();
      if (property && linkType.semantic === "parent") {
        this.linkTypeSemantics[property] = "parent";
      }
    }
    this.linkTypePhysics = this.buildLinkTypePhysicsFromConfig(nextState.linkTypeConfig);
    this.expandedParents = this.normalizeExpandedParentsState(nextState.expandedParents);
    this.graphSettings = fileModeGraphSettings ?? {
      repulsionStrength: nextState.graphSettings.repulsionStrength,
      centerStrength: nextState.graphSettings.centerStrength,
      nodeRadius: nextState.graphSettings.nodeRadius,
      nodeConnectionSizeMultiplier: nextState.graphSettings.nodeConnectionSizeMultiplier,
      nearRestVelocityThreshold: nextState.graphSettings.nearRestVelocityThreshold,
      restVelocityThreshold: nextState.graphSettings.restVelocityThreshold,
      textFadeThreshold: nextState.graphSettings.textFadeThreshold
    };
    this.layoutId = this.normalizeLayoutId(nextState.graphSettings.layoutId);
    this.hideNodesWithoutSelectedLinkTypes = Boolean(nextState.graphSettings.hideNodesWithoutSelectedLinkTypes);
    this.updateRelevantProperties();
    this.dependencyWatcher.updateDependencies({
      graphFile: this.file,
      linkTypeFiles: this.globalLinkTypeRegistry.getAll().map((lt) => lt.file),
      groupFiles: this.fileModeActiveGroupFiles,
      baseFilterFiles: this.connectedBaseFilterResult?.baseFiles ?? [],
      nodeFiles: this.currentGraphFiles,
      linkTypeFolder: this.linkTypeFolder,
      watchedProperties: [
        ...this.getAllRuntimeLinkTypeDefinitions().flatMap((definition) => definition.properties),
        ...this.visibleLinkTypes,
        ...this.groupingRules.map((g) => String(g.property ?? "").trim()),
        this.graphPropertyKeys.rootNodeProperties,
        this.graphPropertyKeys.graphBackgroundColor,
        DEFAULT_GRAPH_PROPERTY_KEYS.rootNodeProperties
      ].filter(Boolean),
      metadataCache: this.app.metadataCache
    });
    this.renderLinkTypeMenu();
    this.hasCompletedInitialGraphRuntimeHydration = false;
    this.isHydratingGraphRuntime = true;
    let hydrationSucceeded = false;
    try {
      this.engine.clearEmbeddedGraphRuntime({ preserveFocus: this.graphLensFocusOwnerPath === this.file?.path });
      this.graphLensFocusOwnerPath = this.file?.path ?? null;
      await this.buildGraph();
      if (!isCurrent()) return;
      await this.restoreEmbeddedGraphExpansions(isCurrent);
      if (!isCurrent()) return;
      await this.restoreGraphTabReturn(isCurrent);
      if (!isCurrent()) return;

      if (this.initialized) {
        const activeProperties = this.isFileMode
          ? this.activeLinkTypes.map((lt) => String(lt.property ?? "").trim().toLowerCase()).filter(Boolean)
          : this.selectedLinkTypes;
        this.selectedLinkTypes = [...activeProperties];
        this.engine.setSelectedLinkTypes(activeProperties);
        this.engine.setAllLinkTypeSemantics(this.linkTypeSemantics);
        this.engine.setLinkTypePhysics(this.linkTypePhysics);
        this.engine.refreshGroupStyles();
        this.engine.setSimulationSettings(this.graphSettings);
        this.engine.setLayout(this.layoutId);
        this.engine.setHideNodesWithoutSelectedLinkTypes(this.hideNodesWithoutSelectedLinkTypes);
        if (!this.isFileMode) {
          this.onDataUpdated();
        }
      }
      hydrationSucceeded = true;
    } finally {
      this.isHydratingGraphRuntime = false;
      this.hasCompletedInitialGraphRuntimeHydration = hydrationSucceeded;
    }
    if (hydrationSucceeded) {
      this.graphTabHydratedPath = this.file?.path ?? null;
      this.publishGraphTabSelection();
      if (this.graphTabMode) this.graphTabs?.refresh();
      // Hydration can materialize roots for a Lens-only block. Persist those
      // positions with the next deliberate edit, never just for opening it.
    }
  }

  private async restoreEmbeddedGraphExpansions(isCurrent?: () => boolean, preserveOpen = false): Promise<void> {
    if (!this.graphState) return;
    for (const entry of this.graphState.listExpandedEmbeddedGraphs()) {
      if (preserveOpen && this.engine.isEmbeddedGraphExpanded(entry.originNodeId, entry.graphPath)) continue;
      if (!this.engine.isEmbeddedGraphExpanded(entry.originNodeId, entry.graphPath)) {
        const definition = entry.linkTypeId
          ? this.engine.getLensEmbeddedGraphDefinition(entry.originNodeId, entry.linkTypeId, [])
          : await this.loadEmbeddedGraphDefinition(entry.graphPath, [], this.file?.path);
        if (isCurrent && !isCurrent()) return;
        if (definition) {
          this.engine.expandEmbeddedGraph(entry.originNodeId, restoreEmbeddedGraphDefinition(definition, entry));
        } else if (entry.linkTypeId) {
          this.debug("restoreEmbeddedGraphExpansions: Lens definition unavailable; preserving persisted entry", {
            originNodeId: entry.originNodeId,
            linkTypeId: entry.linkTypeId
          });
        }
      }
      if (entry.lens) {
        this.engine.applyEmbeddedGraphLensState(entry.originNodeId, entry.graphPath, entry.lens);
      }
    }
  }

  private async restoreGraphTabReturn(isCurrent: () => boolean): Promise<void> {
    const path = this.file?.path;
    if (!this.graphTabMode || !path || !this.graphTabs || this.graphTabRestorePath === path) return;
    const saved = this.graphTabs.takeGraphReturn(this.leaf, path);
    if (saved) {
      for (const lens of saved.layout.lenses) {
        if (!this.engine.isEmbeddedGraphExpanded(lens.originNodeId, lens.graphPath)) {
          const definition = lens.linkTypeId
            ? this.engine.getLensEmbeddedGraphDefinition(lens.originNodeId, lens.linkTypeId, lens.ancestry)
            : await this.loadEmbeddedGraphDefinition(lens.graphPath, lens.ancestry, path);
          if (!isCurrent()) return;
          if (definition) this.engine.expandEmbeddedGraph(lens.originNodeId, { ...definition, lens: lens.lens });
        }
        this.engine.applyEmbeddedGraphLensState(lens.originNodeId, lens.graphPath, lens.lens);
      }
      this.engine.restoreGraphTabLayout(saved.layout);
    }
    const selection = saved?.selection ?? this.graphTabs.localSelection(this.leaf, path);
    if (selection) this.engine.restoreGraphTabSelection(selection);
    this.graphTabRestorePath = path;
  }

  private hasNonEmptyGraphValue(value: unknown): boolean {
    return hasNonEmptyGraphValue(value);
  }

  private scheduleGraphOpenRetry(reason: string): boolean {
    if (!this.initialized || !this.file) return false;
    if (this.graphOpenRetryTimer !== null) return true;
    if (this.graphOpenRetryCount >= 5) {
      console.warn("[GraphView] Graph links still unresolved after retries; rendering current state.");
      this.graphOpenRetryCount = 0;
      return false;
    }
    this.graphOpenRetryCount += 1;
    console.warn("[GraphView] Deferring graph render while graph links resolve:");
    this.graphOpenRetryTimer = window.setTimeout(() => {
      this.graphOpenRetryTimer = null;
      void this.reloadFromFile().catch((error) => this.renderError(this.viewContainer, error));
    }, 750);
    return true;
  }

  private mountViewShell(): void {
    const host = this.contentEl;
    host.empty();

    const shell = host.createDiv();
    setStyle(shell, "display", "grid");
    setStyle(shell, "gridTemplateRows", "1fr");
    setStyle(shell, "height", "100%");

    setStyle(this.viewContainer, "position", "relative");
    setStyle(this.viewContainer, "minHeight", "260px");
    setStyle(this.viewContainer, "height", "100%");
    this.viewContainer.removeEventListener("dragover", this.onGraphDragOverBound);
    this.viewContainer.removeEventListener("drop", this.onGraphDropBound);
    this.viewContainer.addEventListener("dragover", this.onGraphDragOverBound);
    this.viewContainer.addEventListener("drop", this.onGraphDropBound);
    shell.appendChild(this.viewContainer);
    this.shellContainer = shell;
  }

  private renderRootControls(): void {
    const container = this.rootControlsEl;
    if (!container) return;
    container.empty();

    const title = container.createDiv({ text: "Root Nodes" });
    setStyle(title, "fontWeight", "600");

    const row = container.createDiv();
    setStyle(row, "display", "flex");
    setStyle(row, "gap", "8px");

    const input = row.createEl("input", {
      type: "text",
      placeholder: "Type a note name or linkpath"
    });
    setStyle(input, "flex", "1");
    input.addEventListener("keydown", (evt) => {
      if (evt.key === "Enter") {
        evt.preventDefault();
        void this.addRootNodeFromInput();
      }
    });

    const button = row.createEl("button", { text: "Add Root" });
    button.addEventListener("click", () => {
      void this.addRootNodeFromInput();
    });

    const list = container.createDiv();
    setStyle(list, "display", "grid");
    setStyle(list, "gap", "4px");
    this.rootInputEl = input;
    this.rootListEl = list;

    this.renderRootNodeList();
    this.renderLinkTypeMenuSections(container);
  }

  private projectSelection?: ProjectSelection;
  private linkDialog?: LinkTypesModal;

  private async readProjectSelection(owner: TFile, fm: Record<string, unknown>, current: () => boolean) {
    const selection = await resolveProjectSelection(this.app, owner, fm, this.graphPropertyKeys,
      this.globalLinkTypeRegistry);
    if (!current()) return;
    if (this.linkDialog && !this.linkDialog.current()) this.linkDialog.close();
    this.projectSelection = selection;
    this.ensureLinkTypesAction(owner);
    for (const d of this.globalLinkTypeRegistry.getAll()) this.linkTypeRegistry.set(d.definitionId, d);
    this.activeLinkTypes = selection.badges;
    this.activeOverlayLinkTypes = [];
    const visible = new Set(selection.visibleIds);
    this.visibleLinkTypes = selection.badges
      .filter(d => visible.has(d.definitionId) && d.semantic === "link")
      .map(d => d.definitionId);
  }

  private clearLinkTypesAction() {
    if (this.linkTypesAction) this.engine?.setProjectSourceLinks?.();
    this.linkTypesAction?.button.remove();
    this.linkTypesAction = undefined;
    this.linkDialog?.close();
  }

  private ensureLinkTypesAction(owner: TFile) {
    if (this.linkTypesAction?.owner === owner && this.linkTypesAction.path === owner.path) return;
    this.clearLinkTypesAction();
    if (this.file !== owner || this.graphTabProblem || !this.graphNotePersistenceEnabled || this.isClosingOrUnloadingGraphView) return;
    const button = this.addAction("sliders-horizontal", "Project options…", () => {
      if (this.linkTypesAction?.button !== button || this.leaf.view !== this || this.isClosingOrUnloadingGraphView) return;
      this.projectOptions(false);
    });
    this.linkTypesAction = { owner, path: owner.path, button };
    this.engine?.setProjectSourceLinks?.(panel => this.renderSourceLinkPropertySection(panel), () => this.projectOptions(false, true));
  }

  projectOptions(checking: boolean, openGraph = false): boolean {
    const action = this.linkTypesAction;
    if (!action) return false;
    const { owner, path } = action;
    const current = () => this.linkTypesAction === action && this.file === owner && owner.path === path
      && this.leaf.view === this && this.graphNotePersistenceEnabled && !this.isClosingOrUnloadingGraphView
      && frontmatterMatchesIdentifier(this.app.metadataCache.getFileCache(owner)?.frontmatter,
        this.noteTypeIdentifiers.graph, this.app, path);
    if (!current()) return false;
    if (checking || this.linkDialog) return true;
    const engine = this.engine;
    this.linkDialog = new LinkTypesModal(this.app, owner, () => ({
      graphPropertyKeys: this.graphPropertyKeys, noteTypeIdentifiers: this.noteTypeIdentifiers,
      linkTypeFolder: this.linkTypeFolder, linkTypePropertyKeys: this.linkTypePropertyKeys,
      defaultVisibleLinkTypes: this.defaultVisibleLinkTypes,
      defaultActiveStyleRules: this.defaultActiveStyleRules, groupPropertyKeys: this.groupPropertyKeys,
      defaultBadgeFarViewThreshold: this.defaultBadgeFarViewThreshold,
      ...this.definitionSettings?.(),
      defaultGanttSchedules: this.scheduleDefaults?.()
    }), () => this.currentGraphFiles, current, () => { this.linkDialog = undefined; },
    values => engine?.previewProjectSettings?.(values, () => this.engine === engine && current()), openGraph);
    this.linkDialog.open();
    return true;
  }

  private renderLinkTypeMenuSections(container: HTMLElement): void {
    const panel = container.createDiv();
    setStyle(panel, "display", "grid");
    setStyle(panel, "gap", "8px");

    const headerRow = panel.createDiv();
    setStyle(headerRow, "display", "flex");
    setStyle(headerRow, "justifyContent", "space-between");
    setStyle(headerRow, "alignItems", "center");
    const title = headerRow.createDiv({ text: "LinkTypes" });
    setStyle(title, "fontWeight", "600");
    if (this.graphNotePersistenceEnabled) {
      const selection = this.projectSelection;
      this.renderSourceLinkPropertySection(panel);
      if (!selection || selection.owner !== this.file) return;
      title.textContent = "LinkTypes · " + selection.selected.length + " saved";
      return;
    }
    const createButton = headerRow.createEl("button", { text: "Create New" });
    createButton.addEventListener("click", () => {
      this.openCreateLinkTypeModal();
    });

    const selectedByPath = new Set(
      this.activeLinkTypes
        .map((linkType) => String(linkType.file?.path ?? "").trim())
        .filter(Boolean)
    );
    const overlaySelectedByPath = new Set(
      this.activeOverlayLinkTypes
        .map((linkType) => String(linkType.file?.path ?? "").trim())
        .filter(Boolean)
    );
    const visibleSelectedByPath = new Set(
      this.getVisibleLinkTypeDefinitions()
        .map((linkType) => String(linkType.file?.path ?? "").trim())
        .filter(Boolean)
    );

    this.renderSourceLinkPropertySection(panel);

    const allRegistry = this.globalLinkTypeRegistry
      .getAll()
      .filter((linkType) => String(linkType.property ?? "").trim().length > 0);

    const selected = allRegistry
      .filter((linkType) => selectedByPath.has(String(linkType.file?.path ?? "").trim()))
      .sort((a, b) => {
        const propertyCompare = String(a.property ?? "").localeCompare(String(b.property ?? ""));
        if (propertyCompare !== 0) return propertyCompare;
        return String(a.key ?? "").localeCompare(String(b.key ?? ""));
      });
    const unselected = allRegistry
      .filter((linkType) => !selectedByPath.has(String(linkType.file?.path ?? "").trim()))
      .sort((a, b) => {
        const propertyCompare = String(a.property ?? "").localeCompare(String(b.property ?? ""));
        if (propertyCompare !== 0) return propertyCompare;
        return String(a.key ?? "").localeCompare(String(b.key ?? ""));
      });

    if (selected.length === 0 && unselected.length === 0) {
      const empty = panel.createDiv({ text: "No link types found." });
      setStyle(empty, "opacity", "0.7");
      setStyle(empty, "fontSize", "12px");
      return;
    }

    const renderLinkTypeRow = (
      host: HTMLElement,
      linkType: O3LinkType,
      options: { showPropertyColumn: boolean }
    ) => {
      const property = String(linkType.property ?? "").trim().toLowerCase();
      const active = selectedByPath.has(String(linkType.file?.path ?? "").trim());
      const overlayActive = overlaySelectedByPath.has(String(linkType.file?.path ?? "").trim());
      const visibleActive = visibleSelectedByPath.has(String(linkType.file?.path ?? "").trim());

      const row = host.createDiv();
      setStyle(row, "display", "grid");
      setStyle(row, "gridTemplateColumns", options.showPropertyColumn ? "auto auto auto 1fr 1fr" : "auto auto auto 1fr");
      setStyle(row, "gap", "8px");
      setStyle(row, "alignItems", "center");
      setStyle(row, "padding", "4px 0");
      setStyle(row, "borderBottom", "1px solid var(--background-modifier-border-hover)");

      {
        const checkbox = row.createEl("input", { type: "checkbox" });
        checkbox.checked = active;
        checkbox.title = "Use as expansion badge LinkType";
        checkbox.addEventListener("change", () => {
          checkbox.disabled = true;
          const task = checkbox.checked
            ? this.activateLinkType(linkType)
            : this.deactivateLinkType(linkType);
          void task.finally(() => {
            checkbox.disabled = false;
          });
        });

        const overlayCheckbox = row.createEl("input", { type: "checkbox" });
        overlayCheckbox.checked = overlayActive;
        overlayCheckbox.title = "Use as overlay LinkType between core nodes";
        overlayCheckbox.addEventListener("change", () => {
          overlayCheckbox.disabled = true;
          const task = overlayCheckbox.checked
            ? this.activateOverlayLinkType(linkType)
            : this.deactivateOverlayLinkType(linkType);
          void task.finally(() => {
            overlayCheckbox.disabled = false;
          });
        });

        const visibleCheckbox = row.createEl("input", { type: "checkbox" });
        visibleCheckbox.checked = visibleActive;
        visibleCheckbox.title = "Show dashed visible-only edges between already visible nodes";
        visibleCheckbox.addEventListener("change", () => {
          visibleCheckbox.disabled = true;
          const task = visibleCheckbox.checked
            ? this.activateVisibleLinkType(linkType)
            : this.deactivateVisibleLinkType(linkType);
          void task.finally(() => {
            visibleCheckbox.disabled = false;
          });
        });
      }

      const labelCell = row.createDiv();
      setStyle(labelCell, "display", "flex");
      setStyle(labelCell, "alignItems", "center");
      setStyle(labelCell, "gap", "4px");

      const labelButton = labelCell.createEl("button", { text: String(linkType.key ?? "").trim() || property });
      setStyle(labelButton, "fontSize", "12px");
      setStyle(labelButton, "textAlign", "left");
      setStyle(labelButton, "justifySelf", "start");
      setStyle(labelButton, "padding", "2px 4px");
      labelButton.addEventListener("click", () => {
        this.openEditLinkTypeModal(linkType);
      });

      const openFileButton = labelCell.createEl("button", { text: "↗" });
      setStyle(openFileButton, "fontSize", "11px");
      setStyle(openFileButton, "padding", "1px 4px");
      openFileButton.title = "Open LinkType note";
      openFileButton.addEventListener("click", () => {
        void this.openLinkTypeFile(linkType);
      });

      if (options.showPropertyColumn) {
        const propertyEl = row.createDiv({ text: property });
        setStyle(propertyEl, "fontSize", "12px");
        setStyle(propertyEl, "opacity", "0.8");
      }
    };

    if (selected.length > 0) {
      const selectedHeader = panel.createDiv({ text: "Expansion active" });
      setStyle(selectedHeader, "fontSize", "11px");
      setStyle(selectedHeader, "fontWeight", "600");
      setStyle(selectedHeader, "opacity", "0.8");
      setStyle(selectedHeader, "textTransform", "uppercase");
      setStyle(selectedHeader, "letterSpacing", "0.03em");

      const selectedList = panel.createDiv();
      setStyle(selectedList, "display", "grid");
      setStyle(selectedList, "gap", "4px");
      for (const linkType of selected) {
        renderLinkTypeRow(selectedList, linkType, { showPropertyColumn: true });
      }
    }

    if (unselected.length > 0) {
      const unselectedHeader = panel.createDiv({ text: "Expansion inactive (grouped by property)" });
      setStyle(unselectedHeader, "fontSize", "11px");
      setStyle(unselectedHeader, "fontWeight", "600");
      setStyle(unselectedHeader, "opacity", "0.8");
      setStyle(unselectedHeader, "textTransform", "uppercase");
      setStyle(unselectedHeader, "letterSpacing", "0.03em");

      const grouped = new Map<string, O3LinkType[]>();
      for (const linkType of unselected) {
        const property = String(linkType.property ?? "").trim().toLowerCase();
        if (!property) continue;
        const list = grouped.get(property) ?? [];
        list.push(linkType);
        grouped.set(property, list);
      }

      const properties = Array.from(grouped.keys()).sort((a, b) => a.localeCompare(b));
      for (const property of properties) {
        const propertyHeader = panel.createDiv({ text: property });
        setStyle(propertyHeader, "fontSize", "12px");
        setStyle(propertyHeader, "fontWeight", "600");
        setStyle(propertyHeader, "paddingTop", "4px");
        setStyle(propertyHeader, "opacity", "0.9");

        const groupList = panel.createDiv();
        setStyle(groupList, "display", "grid");
        setStyle(groupList, "gap", "4px");
        const groupItems = grouped.get(property) ?? [];
        for (const linkType of groupItems) {
          renderLinkTypeRow(groupList, linkType, { showPropertyColumn: false });
        }
      }
    }
  }

  private renderSourceLinkPropertySection(panel: HTMLElement): void {
    const section = panel.createDiv();
    setStyle(section, "display", "grid");
    setStyle(section, "gap", "4px");
    setStyle(section, "paddingBottom", "8px");
    setStyle(section, "borderBottom", "1px solid var(--background-modifier-border)");

    const header = section.createDiv({ text: "Source links" });
    setStyle(header, "fontSize", "11px");
    setStyle(header, "fontWeight", "600");
    setStyle(header, "opacity", "0.8");
    setStyle(header, "textTransform", "uppercase");
    setStyle(header, "letterSpacing", "0.03em");

    const active = new Set(this.activeRootNodeProperties.map((property) => String(property ?? "").trim().toLowerCase()));
    const properties = Array.from(new Set(this.sourceLinkProperties.map((property) => String(property ?? "").trim()).filter(Boolean)))
      .sort((a, b) => a.localeCompare(b));
    if (properties.length === 0) {
      const empty = section.createDiv({ text: "No source links found in this note." });
      setStyle(empty, "fontSize", "12px");
      setStyle(empty, "opacity", "0.7");
      return;
    }

    for (const property of properties) {
      const normalized = property.toLowerCase();
      const row = section.createDiv();
      setStyle(row, "display", "grid");
      setStyle(row, "gridTemplateColumns", "auto 1fr");
      setStyle(row, "gap", "8px");
      setStyle(row, "alignItems", "center");
      const checkbox = row.createEl("input", { type: "checkbox" });
      checkbox.checked = active.has(normalized);
      checkbox.title = "Use links from this source property as graph root nodes";
      checkbox.addEventListener("change", () => {
        checkbox.disabled = true;
        const task = checkbox.checked
          ? this.addRootNodeProperty(property)
          : this.removeRootNodeProperty(property);
        void task.finally(() => {
          checkbox.disabled = false;
        });
      });
      const label = row.createDiv({ text: property });
      setStyle(label, "fontSize", "12px");
      setStyle(label, "opacity", property === NONE_LINK_TYPE ? "0.78" : "0.9");
    }
  }

  private openCreateLinkTypeModal(): void {
    const propertyOptions = this.discoveredProperties
      .map((item) => String(item ?? "").trim().toLowerCase())
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b));
    if (propertyOptions.length === 0) {
      new Notice("No graph node properties available to create a LinkType.");
      return;
    }

    const project = this.graphNotePersistenceEnabled;
    const modal = new CreateLinkTypeModal(this.app, {
      propertyOptions,
      title: "Create LinkType",
      submitLabel: "Create",
      initialLinkType: "Force Based",
      onSubmit: (payload) => {
        void this.createAndActivateLinkType(payload, project);
      }
    });
    modal.open();
  }

  private openEditLinkTypeModal(linkType: O3LinkType): void {
    const currentProperty = String(linkType.property ?? "").trim().toLowerCase();
    const propertyOptions = Array.from(new Set([
      ...this.discoveredProperties.map((item) => String(item ?? "").trim().toLowerCase()).filter(Boolean),
      ...this.globalLinkTypeRegistry.getAll().flatMap((item) => [
        String(item.property ?? "").trim().toLowerCase(),
        ...(item.properties ?? []).map((property) => String(property ?? "").trim().toLowerCase())
      ]).filter(Boolean),
      currentProperty
    ])).sort((a, b) => a.localeCompare(b));
    if (propertyOptions.length === 0) {
      new Notice("No properties available.");
      return;
    }

    const modal = new CreateLinkTypeModal(this.app, {
      propertyOptions,
      ...editorValues(linkType),
      title: "Edit LinkType",
      submitLabel: "Save",
      openFileLabel: "Open File",
      onOpenFile: () => {
        void this.openLinkTypeFile(linkType);
      },
      onSubmit: (payload) => {
        void this.updateExistingLinkType(linkType, payload);
      }
    });
    modal.open();
  }

  private async openLinkTypeFile(linkType: O3LinkType): Promise<void> {
    const file = linkType.file;
    if (!(file instanceof TFile)) {
      new Notice("LinkType file not found.");
      return;
    }
    const leaf = this.app.workspace.getLeaf(false);
    await leaf.openFile(file, { active: true });
  }

  private definitions() {
    return new LinkTypeDefinitions(this.app, this.linkTypeFolder, this.noteTypeIdentifiers,
      this.linkTypePropertyKeys, () => !this.isClosingOrUnloadingGraphView);
  }

  private async createAndActivateLinkType(payload: CreateLinkTypePayload, project = this.graphNotePersistenceEnabled): Promise<void> {
    let filePath: string;
    try {
      filePath = await this.definitions().create(payload);
    } catch (error) {
      new Notice(error instanceof Error ? error.message : "Failed to create LinkType.");
      return;
    }

    await this.loadLinkTypeRegistry();
    const linkType = this.globalLinkTypeRegistry
      .getAll()
      .find((item) => String(item.file?.path ?? "").trim() === filePath);
    if (!linkType) {
      new Notice("Created LinkType could not be loaded.");
      return;
    }

    if (project || this.graphNotePersistenceEnabled) await this.reloadFromFile(true);
    else await this.activateLinkType(linkType);
  }

  private async updateExistingLinkType(linkType: O3LinkType, payload: CreateLinkTypePayload): Promise<void> {
    try {
      await this.definitions().update(linkType, payload);
      await this.loadLinkTypeRegistry();
      await this.reloadFromFile();
    } catch (error) {
      new Notice(error instanceof Error ? error.message : "Failed to update LinkType.");
    }
  }

  private async activateLinkType(linkType: O3LinkType): Promise<void> {
    if (!linkType.isSupportedLinkType) {
      new Notice(`Cannot activate unsupported LinkType mode: ${linkType.rawLinkType || "unknown"}.`);
      return;
    }
    if (!linkType.isValid) {
      new Notice(`Cannot activate invalid LinkType: ${linkType.validationErrors.join(" ")}`);
      return;
    }
    await this.writeLinkTypeToGraphYaml(linkType);
  }

  private async deactivateLinkType(linkType: O3LinkType): Promise<void> {
    if (!this.file?.path) {
      new Notice("No graph file is currently open.");
      return;
    }

    const file = this.app.vault.getAbstractFileByPath(this.file.path);
    if (!(file instanceof TFile)) {
      new Notice("Graph file not found.");
      return;
    }

    let content: string;
    try {
      content = await this.app.vault.read(file);
    } catch {
      console.error("[GraphView] Failed to read graph file:");
      new Notice("Failed to read graph file.");
      return;
    }

    const { frontmatter, body, hasFrontmatter, eol } = this.parseFrontmatter(content);
    const rawActiveValue = readFrontmatterPropertyByKey(frontmatter, this.graphPropertyKeys, "activeLinkTypes");
    const rawActive = Array.isArray(rawActiveValue)
      ? rawActiveValue
      : [];
    const nextActive: string[] = [];

    for (const item of rawActive) {
      const text = String(item ?? "").trim();
      if (!text) continue;

      const { linkpath, resolved } = this.resolveGraphYamlLinkEntry(text, file.path);

      const matchesByPath = resolved?.path === linkType.file.path;
      const matchesByName = linkpath.length > 0 && (
        linkpath === linkType.file.basename
        || linkpath === linkType.file.path
      );
      const matchesByLabel = text === `[[LinkType - ${String(linkType.key ?? "").trim()}]]`;

      if (matchesByPath || matchesByName || matchesByLabel) {
        continue;
      }
      nextActive.push(text);
    }

    const changed = nextActive.length !== rawActive.length;
    if (!changed) {
      await this.reloadFromFile();
      return;
    }

    writeFrontmatterProperty(frontmatter, this.graphPropertyKeys, "activeLinkTypes", nextActive);
    const updatedContent = this.serializeFrontmatter(frontmatter, body, {
      hasFrontmatter,
      eol
    });

    try {
      await this.app.vault.modify(file, updatedContent);
      await this.reloadFromFile();
    } catch {
      console.error("[GraphView] Failed to deactivate LinkType:");
      new Notice("Failed to deactivate LinkType.");
    }
  }

  private async activateOverlayLinkType(linkType: O3LinkType): Promise<void> {
    if (!linkType.isSupportedLinkType || !linkType.isValid) {
      new Notice(`Cannot activate invalid or unsupported LinkType: ${linkType.key}.`);
      return;
    }
    await this.addLinkTypeToGraphYamlList(linkType, "activeOverlayLinkTypes");
  }

  private async deactivateOverlayLinkType(linkType: O3LinkType): Promise<void> {
    await this.removeLinkTypeFromGraphYamlList(linkType, "activeOverlayLinkTypes");
  }

  private async activateVisibleLinkType(linkType: O3LinkType): Promise<void> {
    if (!linkType.isSupportedLinkType || !linkType.isValid) {
      new Notice(`Cannot activate invalid or unsupported LinkType: ${linkType.key}.`);
      return;
    }
    await this.addLinkTypeToGraphYamlList(linkType, "visibleLinkTypes");
  }

  private async deactivateVisibleLinkType(linkType: O3LinkType): Promise<void> {
    await this.removeLinkTypeFromGraphYamlList(linkType, "visibleLinkTypes");
  }

  private async addLinkTypeToGraphYamlList(
    linkType: O3LinkType,
    propertyKey: "activeOverlayLinkTypes" | "visibleLinkTypes"
  ): Promise<void> {
    const file = this.file?.path ? this.app.vault.getAbstractFileByPath(this.file.path) : null;
    if (!(file instanceof TFile)) {
      new Notice("Graph file not found.");
      return;
    }

    const content = await this.app.vault.read(file);
    const { frontmatter, body, hasFrontmatter, eol } = this.parseFrontmatter(content);
    const wikilink = this.generateLinkTypeReference(linkType.file, file.path);
    const rawValue = readFrontmatterPropertyByKey(frontmatter, this.graphPropertyKeys, propertyKey);
    const rawList = Array.isArray(rawValue) ? rawValue : [];
    const activeList = rawList.map((item) => String(item ?? "").trim()).filter(Boolean);
    const alreadyActive = activeList.some((entry) => this.graphYamlLinkTypeEntryMatches(entry, linkType, file));
    if (!alreadyActive) {
      writeFrontmatterProperty(frontmatter, this.graphPropertyKeys, propertyKey, [...activeList, wikilink]);
      const updatedContent = this.serializeFrontmatter(frontmatter, body, { hasFrontmatter, eol });
      await this.app.vault.modify(file, updatedContent);
    }
    await this.reloadFromFile();
  }

  private async removeLinkTypeFromGraphYamlList(
    linkType: O3LinkType,
    propertyKey: "activeOverlayLinkTypes" | "visibleLinkTypes"
  ): Promise<void> {
    const file = this.file?.path ? this.app.vault.getAbstractFileByPath(this.file.path) : null;
    if (!(file instanceof TFile)) {
      new Notice("Graph file not found.");
      return;
    }

    const content = await this.app.vault.read(file);
    const { frontmatter, body, hasFrontmatter, eol } = this.parseFrontmatter(content);
    const rawValue = readFrontmatterPropertyByKey(frontmatter, this.graphPropertyKeys, propertyKey);
    const rawList = Array.isArray(rawValue) ? rawValue : [];
    const next = rawList
      .map((item) => String(item ?? "").trim())
      .filter(Boolean)
      .filter((entry) => !this.graphYamlLinkTypeEntryMatches(entry, linkType, file));
    if (next.length !== rawList.length) {
      writeFrontmatterProperty(frontmatter, this.graphPropertyKeys, propertyKey, next);
      const updatedContent = this.serializeFrontmatter(frontmatter, body, { hasFrontmatter, eol });
      await this.app.vault.modify(file, updatedContent);
    }
    await this.reloadFromFile();
  }

  private async addRootNodeProperty(propertyName: string): Promise<void> {
    await this.updateRootNodePropertyList(propertyName, true);
  }

  private async removeRootNodeProperty(propertyName: string): Promise<void> {
    await this.updateRootNodePropertyList(propertyName, false);
  }

  private async updateRootNodePropertyList(propertyNameRaw: string, active: boolean): Promise<void> {
    const owner = this.file;
    if (!(owner instanceof TFile)) return;
    const name = propertyNameRaw.trim();
    if (!name) return;
    const path = owner.path;
    const valid = () => this.file === owner && path === owner.path && this.app.vault.getAbstractFileByPath(path) === owner && !this.isClosingOrUnloadingGraphView;
    if (!valid()) return;
    await queueGraphDocumentMutation(this.app, path, async () => {
      if (!valid()) return;
      await this.app.fileManager.processFrontMatter(owner, (fm: Record<string, unknown>) => {
        if (!valid()) return;
        const keys = this.graphPropertyKeys;
        const field = keys.rootNodeProperties;
        const canonical = "rootNodeProperties";
        const matches = Object.keys(fm).filter(k => k.trim().toLowerCase() === field.trim().toLowerCase() || k.trim().toLowerCase() === canonical.toLowerCase());
        if (matches.length > 1) return;
        const selectedKey = matches.length === 1 ? matches[0] : field;
        const raw = fm[selectedKey];
        if (raw !== null && raw !== undefined && typeof raw !== "string" && !(Array.isArray(raw) && raw.every(v => typeof v === "string"))) return;
        if (["__proto__", "prototype", "constructor"].includes(name.toLowerCase())) return;
        if (["__proto__", "prototype", "constructor"].includes(selectedKey.trim().toLowerCase())) return;
        const names = resolveEffectiveRootProperties(fm, keys, this.defaultRootNodeProperties).propertyNames;
        const lower = name.toLowerCase();
        const exists = names.some(n => n.toLowerCase() === lower);
        if (active === exists) return;
        const next = active ? [...names, name] : names.filter(n => n.toLowerCase() !== lower);
        fm[selectedKey] = next;
      });
    });
    if (valid()) await this.reloadFromFile(true);
  }

  private graphYamlLinkTypeEntryMatches(entry: string, linkType: O3LinkType, graphFile: TFile): boolean {
    const text = String(entry ?? "").trim();
    if (!text) return false;
    const { linkpath, resolved } = this.resolveGraphYamlLinkEntry(text, graphFile.path);
    return resolved?.path === linkType.file.path
      || linkpath === linkType.file.basename
      || linkpath === linkType.file.path;
  }

  private generateLinkTypeReference(linkTypeFile: TFile, sourcePath: string): string {
    try {
      return this.app.fileManager.generateMarkdownLink(linkTypeFile, sourcePath);
    } catch {
      return `[[${String(linkTypeFile.path ?? "").replace(/\.md$/i, "")}]]`;
    }
  }

  private resolveGraphYamlLinkEntry(entry: string, sourcePath: string): {
    linkpath: string;
    resolved: TFile | null;
  } {
    const text = String(entry ?? "").trim();
    const wikiMatch = text.match(/^\[\[([^|\]#]+)(?:#[^|\]]+)?(?:\|[^\]]+)?\]\]$/);
    const markdownMatch = text.match(/^\[[^\]]*\]\(([^)#]+)(?:#[^)]*)?\)$/);
    const rawLinkpath = String(wikiMatch?.[1] ?? markdownMatch?.[1] ?? text)
      .trim()
      .replace(/^<|>$/g, "");
    let linkpath = rawLinkpath;
    try {
      linkpath = decodeURIComponent(rawLinkpath);
    } catch {
      // Keep the original linkpath when it contains malformed encoding.
    }
    const resolved = this.app.metadataCache.getFirstLinkpathDest(linkpath, sourcePath)
      ?? this.app.metadataCache.getFirstLinkpathDest(text, sourcePath);
    return { linkpath, resolved };
  }

  private async writeLinkTypeToGraphYaml(linkType: O3LinkType): Promise<void> {
    if (!this.file?.path) {
      new Notice("No graph file is currently open.");
      return;
    }

    const graphPath = this.file.path;
    const file = this.app.vault.getAbstractFileByPath(graphPath);
    if (!file || !(file instanceof TFile)) {
      new Notice("Graph file not found.");
      return;
    }

    let content: string;

    try {
      content = await this.app.vault.read(file);
    } catch {
      console.error("[GraphView] Failed to read graph file:");
      new Notice("Failed to read graph file.");
      return;
    }

    const { frontmatter, body, hasFrontmatter, eol } = this.parseFrontmatter(content);
    const wikilink = this.generateLinkTypeReference(linkType.file, file.path);
    const targetProperties = new Set(
      linkType.properties
        .map((property) => String(property ?? "").trim().toLowerCase())
        .filter(Boolean)
    );

    const rawActive = readFrontmatterPropertyByKey(frontmatter, this.graphPropertyKeys, "activeLinkTypes");
    const activeList = Array.isArray(rawActive)
      ? rawActive.map((item) => String(item ?? "").trim()).filter(Boolean)
      : [];
    const nextActive: string[] = [];
    const conflicts: O3LinkType[] = [];
    let changed = false;

    for (const entry of activeList) {
      const text = String(entry ?? "").trim();
      if (!text) continue;

      const { linkpath, resolved } = this.resolveGraphYamlLinkEntry(text, file.path);

      const isTargetLinkType = resolved?.path === linkType.file.path
        || linkpath === linkType.file.basename
        || linkpath === linkType.file.path;
      if (isTargetLinkType) {
        changed = true;
        continue;
      }

      if (linkType.semantic !== "lens" && resolved && targetProperties.size > 0) {
        const existing = this.linkTypeRegistry.get(resolved.path);
        const existingProperties = new Set(existing?.properties ?? []);
        const overlaps = Array.from(targetProperties).some((property) => existingProperties.has(property));
        if (existing && existing.semantic !== "lens" && overlaps) {
          conflicts.push(existing);
        }
      }

      nextActive.push(text);
    }

    if (conflicts.length > 0) {
      const labels = conflicts
        .map((conflict) => String(conflict.key ?? conflict.file.basename).trim())
        .filter(Boolean)
        .join(", ");
      new Notice(`Cannot activate ${String(linkType.key ?? linkType.file.basename).trim()}: property conflict with ${labels}.`);
      return;
    }

    if (!nextActive.includes(wikilink)) {
      nextActive.push(wikilink);
      changed = true;
    }
    if (!changed) {
      await this.reloadFromFile();
      return;
    }
    writeFrontmatterProperty(frontmatter, this.graphPropertyKeys, "activeLinkTypes", nextActive);

    const updatedContent = this.serializeFrontmatter(frontmatter, body, {
      hasFrontmatter,
      eol
    });

    try {
      await this.app.vault.modify(file, updatedContent);
      await this.reloadFromFile();
    } catch {
      console.error("[GraphView] Failed to activate LinkType:");
      new Notice("Failed to activate LinkType.");
    }
  }

  private async updateLinkTypeFile(
    linkType: O3LinkType,
    updates: {
      linkType?: "Force Based" | "Direction Based" | "parent";
      direction?: string;
      recursive?: boolean;
      linkDiscovery?: boolean;
      linkDuplicateNodes?: boolean;
      linkForce?: number;
      linkDistance?: number;
      linkDirection?: string;
      linkYAxis?: number;
      linkXAxis?: number;
    }
  ): Promise<void> {
    const filePath = String(linkType.file?.path ?? "").trim();
    if (!filePath) {
      new Notice("LinkType file not found.");
      return;
    }

    const abstractFile = this.app.vault.getAbstractFileByPath(filePath);
    if (!(abstractFile instanceof TFile)) {
      new Notice("LinkType file not found.");
      return;
    }

    let content: string;
    try {
      content = await this.app.vault.read(abstractFile);
    } catch {
      console.error("[GraphView] Failed to read LinkType file:");
      new Notice("Failed to read LinkType file.");
      return;
    }

    const { frontmatter, body, hasFrontmatter, eol } = this.parseFrontmatter(content);
    const currentMode = String(this.readLinkTypeFrontmatterProperty(frontmatter, "linkType") ?? "").trim();
    const mode = updates.linkType === "Direction Based"
      ? "Direction Based"
      : updates.linkType === "parent"
        ? "parent"
        : updates.linkType === "Force Based"
          ? "Force Based"
          : currentMode.toLowerCase() === "parent"
            ? "parent"
            : currentMode === "Direction Based"
              ? "Direction Based"
              : "Force Based";
    this.writeLinkTypeFrontmatterProperty(frontmatter, "linkType", mode);

    const nextDirection = String(updates.direction ?? "").trim().toLowerCase();
    if (nextDirection === "outgoing" || nextDirection === "incoming" || nextDirection === "both") {
      this.writeLinkTypeFrontmatterProperty(frontmatter, "direction", nextDirection);
    }
    if (typeof updates.recursive === "boolean") {
      this.writeLinkTypeFrontmatterProperty(frontmatter, "recursive", updates.recursive);
    }
    const linkDuplicateNodes = typeof updates.linkDuplicateNodes === "boolean"
      ? updates.linkDuplicateNodes
      : (this.readLinkTypeFrontmatterProperty(frontmatter, "linkDuplicateNodes") === true);
    this.writeLinkTypeFrontmatterProperty(frontmatter, "linkDuplicateNodes", linkDuplicateNodes);
    if (typeof updates.linkDiscovery === "boolean") {
      this.writeLinkTypeFrontmatterProperty(frontmatter, "linkDiscovery", linkDuplicateNodes ? false : updates.linkDiscovery);
    } else if (typeof this.readLinkTypeFrontmatterProperty(frontmatter, "linkDiscovery") !== "boolean") {
      this.writeLinkTypeFrontmatterProperty(frontmatter, "linkDiscovery", linkDuplicateNodes ? false : true);
    } else if (linkDuplicateNodes) {
      this.writeLinkTypeFrontmatterProperty(frontmatter, "linkDiscovery", false);
    }
    if (mode !== "Direction Based") {
      if (Number.isFinite(Number(updates.linkForce))) {
        this.writeLinkTypeFrontmatterProperty(frontmatter, "linkForce", Number(updates.linkForce));
      } else if (!Number.isFinite(Number(this.readLinkTypeFrontmatterProperty(frontmatter, "linkForce")))) {
        this.writeLinkTypeFrontmatterProperty(frontmatter, "linkForce", 0.01);
      }
      if (Number.isFinite(Number(updates.linkDistance))) {
        this.writeLinkTypeFrontmatterProperty(frontmatter, "linkDistance", Number(updates.linkDistance));
      } else if (!Number.isFinite(Number(this.readLinkTypeFrontmatterProperty(frontmatter, "linkDistance")))) {
        this.writeLinkTypeFrontmatterProperty(frontmatter, "linkDistance", 120);
      }
      this.deleteLinkTypeFrontmatterProperty(frontmatter, "linkDirection");
      this.deleteLinkTypeFrontmatterProperty(frontmatter, "linkYAxis");
      this.deleteLinkTypeFrontmatterProperty(frontmatter, "linkXAxis");
    } else {
      if (typeof updates.linkDirection === "string" && updates.linkDirection.trim().length > 0) {
        const nextDirection = updates.linkDirection.trim().toLowerCase();
        this.writeLinkTypeFrontmatterProperty(frontmatter, "linkDirection", (
          nextDirection === "left" || nextDirection === "up" || nextDirection === "down"
        ) ? nextDirection : "right");
      } else if (typeof this.readLinkTypeFrontmatterProperty(frontmatter, "linkDirection") !== "string" || !String(this.readLinkTypeFrontmatterProperty(frontmatter, "linkDirection") ?? "").trim()) {
        this.writeLinkTypeFrontmatterProperty(frontmatter, "linkDirection", "right");
      }
      if (Number.isFinite(Number(updates.linkYAxis))) {
        this.writeLinkTypeFrontmatterProperty(frontmatter, "linkYAxis", Number(updates.linkYAxis));
      } else if (!Number.isFinite(Number(this.readLinkTypeFrontmatterProperty(frontmatter, "linkYAxis")))) {
        this.writeLinkTypeFrontmatterProperty(frontmatter, "linkYAxis", 1);
      }
      if (Number.isFinite(Number(updates.linkXAxis))) {
        this.writeLinkTypeFrontmatterProperty(frontmatter, "linkXAxis", Number(updates.linkXAxis));
      } else if (!Number.isFinite(Number(this.readLinkTypeFrontmatterProperty(frontmatter, "linkXAxis")))) {
        this.writeLinkTypeFrontmatterProperty(frontmatter, "linkXAxis", 0);
      }
      this.deleteLinkTypeFrontmatterProperty(frontmatter, "linkForce");
      this.deleteLinkTypeFrontmatterProperty(frontmatter, "linkDistance");
    }

    const updatedContent = this.serializeFrontmatter(frontmatter, body, {
      hasFrontmatter,
      eol
    });

    try {
      await this.app.vault.modify(abstractFile, updatedContent);
    } catch {
      console.error("[GraphView] Failed to update LinkType file:");
      new Notice("Failed to update LinkType file.");
    }
  }

  private async buildGraph(): Promise<void> {
    if (!this.initialized) return;
    if (this.isFileMode) {
      this.rebuildGraph(this.currentGraphFiles);
      return;
    }
    this.rebuildGraph();
  }

  private mergeGraphFiles(...groups: TFile[][]): TFile[] {
    const out: TFile[] = [];
    const seen = new Set<string>();
    for (const group of groups) {
      for (const file of group) {
        if (!(file instanceof TFile)) continue;
        if (seen.has(file.path)) continue;
        seen.add(file.path);
        out.push(file);
      }
    }
    return out;
  }

  private renderLinkTypeMenu(): void {
    this.engine.refreshLinkTypeMenu();
  }

  private readLinkTypeFrontmatterProperty(
    frontmatter: Record<string, unknown>,
    key: keyof LinkTypePropertyKeys
  ): unknown {
    const configured = String(this.linkTypePropertyKeys[key] ?? "").trim();
    const fallback = String(DEFAULT_LINK_TYPE_PROPERTY_KEYS[key] ?? "").trim();
    for (const property of [configured, fallback]) {
      if (property && Object.prototype.hasOwnProperty.call(frontmatter, property)) {
        return frontmatter[property];
      }
    }
    return undefined;
  }

  private writeLinkTypeFrontmatterProperty(
    frontmatter: Record<string, unknown>,
    key: keyof LinkTypePropertyKeys,
    value: unknown
  ): void {
    const configured = String(this.linkTypePropertyKeys[key] ?? "").trim();
    const fallback = String(DEFAULT_LINK_TYPE_PROPERTY_KEYS[key] ?? "").trim();
    const property = configured || fallback;
    if (!property) return;
    frontmatter[property] = value;
    if (fallback && fallback !== property && Object.prototype.hasOwnProperty.call(frontmatter, fallback)) {
      delete frontmatter[fallback];
    }
  }

  private deleteLinkTypeFrontmatterProperty(
    frontmatter: Record<string, unknown>,
    key: keyof LinkTypePropertyKeys
  ): void {
    const configured = String(this.linkTypePropertyKeys[key] ?? "").trim();
    const fallback = String(DEFAULT_LINK_TYPE_PROPERTY_KEYS[key] ?? "").trim();
    for (const property of new Set([configured, fallback])) {
      if (property) delete frontmatter[property];
    }
  }

  private parseFrontmatter(content: string): {
    frontmatter: Record<string, unknown>;
    body: string;
    hasFrontmatter: boolean;
    eol: string;
  } {
    const eol = content.includes("\r\n") ? "\r\n" : "\n";
    const frontmatterMatch = content.match(/^---\r?\n([\s\S]*?)\r?\n---(\r?\n|$)/);

    if (!frontmatterMatch) {
      return {
        frontmatter: {},
        body: content,
        hasFrontmatter: false,
        eol
      };
    }

    const frontmatterBody = frontmatterMatch[1];
    const parsed = parseYaml(frontmatterBody);
    const frontmatter: Record<string, unknown> = (parsed && typeof parsed === "object")
      ? { ...(parsed as Record<string, unknown>) }
      : {};
    const body = content.slice(frontmatterMatch[0].length);

    return {
      frontmatter,
      body,
      hasFrontmatter: true,
      eol
    };
  }

  private serializeFrontmatter(
    frontmatter: Record<string, unknown>,
    body: string,
    options: { hasFrontmatter: boolean; eol: string }
  ): string {
    const { hasFrontmatter, eol } = options;
    const nextFrontmatterBody = stringifyYaml(frontmatter).trimEnd();
    const normalizedBody = body.startsWith("\n") || body.startsWith("\r\n")
      ? body.replace(/^\r?\n/, "")
      : body;

    if (hasFrontmatter) {
      return `---${eol}${nextFrontmatterBody}${eol}---${eol}${normalizedBody}`;
    }
    return `---${eol}${nextFrontmatterBody}${eol}---${eol}${body}`;
  }

  private discoverLinkableProperties(): Set<string> {
    return linkProperties(this.app, this.currentGraphFiles);
  }

  private discoverSourceLinkProperties(frontmatter: Record<string, unknown>): string[] {
    const props = new Set<string>();
    for (const [rawKey, rawValue] of Object.entries(frontmatter ?? {})) {
      const key = String(rawKey ?? "").trim().toLowerCase();
      if (!key || key === "position") continue;
      if (extractInternalLinkCandidates(rawValue).length > 0) {
        props.add(key);
      }
    }
    if (this.resolveBodyLinkFiles(this.file).length > 0) {
      props.add(NONE_LINK_TYPE);
    }
    return Array.from(props).sort((a, b) => a.localeCompare(b));
  }

  private renderRootNodeList(): void {
    const list = this.rootListEl;
    if (!list) return;
    list.empty();

    if (this.viewStateModel.rootNodes.length === 0) {
      const empty = list.createDiv({ text: "No roots yet. Add a note to start." });
      setStyle(empty, "opacity", "0.7");
      setStyle(empty, "fontSize", "12px");
      return;
    }

    for (const root of this.viewStateModel.rootNodes) {
      const row = list.createDiv();
      setStyle(row, "display", "flex");
      setStyle(row, "alignItems", "center");
      setStyle(row, "justifyContent", "space-between");
      setStyle(row, "gap", "8px");

      row.createSpan({ text: root });
      const removeBtn = row.createEl("button", { text: "Remove" });
      removeBtn.addEventListener("click", () => {
        this.removeRootNode(root);
      });
    }
  }

  private async addRootNodeFromInput(): Promise<void> {
    const input = this.rootInputEl;
    if (!input) return;
    const raw = String(input.value ?? "").trim();
    if (!raw) return;

    const file = this.app.metadataCache.getFirstLinkpathDest(raw, "");
    if (!(file instanceof TFile)) return;

    await this.addRootFiles([file]);
    input.value = "";
  }

  private async requestRootNodeInput(ownerPath?: string | null): Promise<void> {
    const contextPath = ownerPath?.trim() || "";
    const outer = this.file;
    const owner = contextPath ? this.app.vault.getAbstractFileByPath(contextPath) : null;
    if (contextPath && !(owner instanceof TFile)) return;
    const file = await new ObsidianGraphRootInputHandler(this.app).requestRootFile(contextPath || outer?.path || "");
    if (!(file instanceof TFile) || outer !== this.file) return;
    if (owner instanceof TFile) {
      if (owner.path !== contextPath) return;
      await this.addEmbeddedRoots(owner, [file]);
    } else {
      await this.addRootFiles([file]);
    }
  }

  private onGraphDragOver(event: DragEvent): void {
    if (!new GraphRootDrop(this.app, this.file).canAcceptGraphDrop(event.dataTransfer)) {
      return;
    }
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = "copy";
    }
  }

  private async onGraphDrop(event: DragEvent): Promise<void> {
    const embeddedPath = this.engine.getEmbeddedGraphPathAtClientPosition(event.clientX, event.clientY);
    if (embeddedPath) {
      const embedded = this.app.vault.getAbstractFileByPath(embeddedPath);
      if (!(embedded instanceof TFile)) {
        return;
      }
      const files = new GraphRootDrop(this.app, embedded).resolveDroppedRootFiles(event.dataTransfer);
      if (files.length === 0) {
        return;
      }
      event.preventDefault();
      await this.addEmbeddedRoots(embedded, files);
      return;
    }
    const files = new GraphRootDrop(this.app, this.file).resolveDroppedRootFiles(event.dataTransfer);
    if (files.length === 0) {
      return;
    }
    event.preventDefault();
    await this.addRootFiles(files);
  }

  private offerRootConfiguration(): void {
    const modal = new Modal(this.app);
    modal.setTitle("Configure root node property");
    modal.contentEl.createEl("p", {
      text: `No writable property is available. Configure via Source links below, or edit the YAML property named ${this.graphPropertyKeys.rootNodeProperties} in the Markdown file, then retry.`
    });
    this.renderSourceLinkPropertySection(modal.contentEl);
    new ButtonComponent(modal.contentEl).setButtonText("Close").onClick(() => modal.close());
    modal.open();
  }

  private async addRootFiles(files: TFile[]): Promise<void> {
    const uniqueFiles = files.filter((file, index, array) =>
      file instanceof TFile
      && file.extension === "md"
      && array.findIndex((candidate) => candidate.path === file.path) === index
    );
    if (uniqueFiles.length === 0) return;

    if (this.isFileMode && this.file instanceof TFile) {
      const owner = this.file;
      const added = await new ObsidianGraphRootPropertyMutationHandler(this.app).addTopLevel(
        owner,
        uniqueFiles,
        () => this.readGraphFrontmatterFromDisk(owner, true),
        (fm) => writableRootProperties(fm, this.graphPropertyKeys, this.defaultRootNodeProperties),
        (file) => this.toRootNodeWikiLink(file),
        () => this.offerRootConfiguration(),
        () => this.isFileMode && this.file === owner
      );
      if (added > 0 && this.isFileMode && this.file === owner) await this.reloadFromFile();
      return;
    }

    const existing = new Set(this.viewStateModel.rootNodes);
    const next = [...this.viewStateModel.rootNodes];
    for (const file of uniqueFiles) {
      const root = this.toRootNodeLinkpath(file);
      if (!root || existing.has(root)) continue;
      existing.add(root);
      next.push(root);
    }
    if (next.length === this.viewStateModel.rootNodes.length) return;
    this.viewStateModel = {
      ...this.viewStateModel,
      rootNodes: next
    };
    this.renderRootNodeList();
    this.persistStateToLocalStorage();
    this.onDataUpdated();
  }

  private async addEmbeddedRoots(owner: TFile, files: TFile[]): Promise<void> {
    const engine = this.engine;
    const count = await new ObsidianGraphRootPropertyMutationHandler(this.app).addTopLevel(
      owner,
      files,
      () => this.readGraphFrontmatterFromDisk(owner, true),
      fm => writableRootProperties(fm, this.graphPropertyKeys, this.defaultRootNodeProperties),
      file => this.toRootNodeWikiLink(file),
      () => offerRootConfiguration(this.app, owner, this.graphPropertyKeys.rootNodeProperties),
      () => this.engine === engine && !this.isClosingOrUnloadingGraphView
    );
    if (count > 0 && this.engine === engine && !this.isClosingOrUnloadingGraphView) {
      await this.refreshEmbeddedGraphDocument(owner, true);
    }
  }

  private async removeEmbeddedRootNode(graphPathRaw: string, sourcePathRaw: string): Promise<void> {
    const owner = this.app.vault.getAbstractFileByPath(graphPathRaw);
    if (!(owner instanceof TFile)) return;
    const target = this.app.vault.getAbstractFileByPath(sourcePathRaw);
    if (!(target instanceof TFile)) return;
    const engine = this.engine;
    const changed = await new ObsidianGraphRootPropertyMutationHandler(this.app).removeRoot(owner, target, () => this.readGraphFrontmatterFromDisk(owner, true), fm => writableRootProperties(fm, this.graphPropertyKeys, this.defaultRootNodeProperties), () => engine === this.engine && !this.isClosingOrUnloadingGraphView);
    if (changed && engine === this.engine) {
      if (this.isFileMode && this.file === owner) await this.reloadFromFile(true);
      await this.refreshEmbeddedGraphDocument(owner, true, true);
    }
  }

  private removeRootNode(root: string): void {
    if (this.isFileMode) {
      if (this.file) {
        const target = this.app.metadataCache.getFirstLinkpathDest(root, this.file.path);
        if (target instanceof TFile) void this.removeEmbeddedRootNode(this.file.path, target.path);
      }
      return;
    }
    const next = this.viewStateModel.rootNodes.filter((item) => item !== root);
    if (next.length === this.viewStateModel.rootNodes.length) return;

    this.viewStateModel = {
      ...this.viewStateModel,
      rootNodes: next
    };
    this.renderRootNodeList();
    this.persistStateToLocalStorage();
    this.onDataUpdated();
  }

  private registerLifecycleEventHandlers(): void {
    this.registerEvent(this.app.workspace.on("file-open", (file) => {
      this.handleFileOpen(file ?? null);
    }));

    this.registerEvent(this.app.workspace.on("active-leaf-change", (_leaf) => {
      if (_leaf !== this.leaf) this.engine?.releaseShortcuts();
      const file = this.app.workspace.getActiveFile();
      this.highlightActiveNode(file?.path ?? null);
    }));

    this.registerEvent(this.app.workspace.on("layout-change", () => {
      // Intentionally no graph rebuild/replay/reheat on layout changes.
    }));

    this.registerEvent(this.app.metadataCache.on("changed", (file, data) => {
      if (file === this.file) {
        // Invalidate before debounce, including a return to the applied state.
        const pending = this.ownerRead;
        this.ownerRead = undefined;
        if (!pending && this.incompleteExpansionStore !== this.graphDocumentStore
          && typeof data === "string" && this.graphDocumentStore?.matchesExceptViewport(data)) return;
      }
      if (!(file instanceof TFile) || isGraphNodeCutHolder(this.app, file.path)) return;
      this.engine.refreshGanttLenses?.();
      this.engine.reconcileBadgeClipboardMetadata(file);
      if (this.file?.path === file.path && this.hasGraphNoteIdentifier(file) !== this.graphNotePersistenceEnabled) {
        const becomingPersistent = this.hasGraphNoteIdentifier(file);
        if (becomingPersistent && this.isActiveGraphViewForPersistence()) {
          this.pendingGraphNotePromotionSnapshots = this.engine.getRuntimeNodeSnapshots();
          new Notice("Graph note promotion recognized. The current graph state will be preserved.");
        }
        this.scheduleGraphHydration("graph-note-identifier-change", 0);
        return;
      }
      if (this.isLinkTypeDefinitionFile(file)) {
        const frontmatter = this.app.metadataCache.getFileCache(file)?.frontmatter;
        if (frontmatterMatchesIdentifier(frontmatter, this.noteTypeIdentifiers.linkType, this.app, file.path)) {
          const definition = new O3LinkType(file, frontmatter, this.linkTypePropertyKeys);
          const registered = this.globalLinkTypeRegistry.getByPath(file.path);
          if (this.engine.refreshLinkTypeBadgeIcon(definition, registered)) return;
        }
        this.scheduleGraphHydration("link-type-definition-change", 120);
        return;
      }
      this.engine.updateLinkDiscoveryIndexForFile(file);
      this.engine.refreshOpenLensDefinitionsForSourcePath(file.path);
      if (Date.now() < (this.suppressMutationMetadataUntil.get(file.path) ?? 0)) {
        this.engine.refreshMetadataRelationshipEdges(file);
        return;
      }
      this.refreshVisibleNodeMetadataForFile(file, { preserveDiffSnapshot: true });
      if (this.shouldSuppressEmbeddedGraphReload(file)) {
        return;
      }
      if (this.embeddedGraphStates.has(file.path)) {
        this.scheduleEmbeddedGraphDocumentRefresh(file);
        return;
      }
      const refreshedEmbedded = this.engine.refreshEmbeddedRelationshipsForSourcePath(file.path);
      if (refreshedEmbedded && !this.engine.hasOuterVisibleNodeForSourcePath(file.path)) {
        this.engine.refreshEmbeddedVisibleLinkTypeEdgesForSourcePath(file.path);
        return;
      }
      if (!this.isGraphRelevantFile(file)) {
        return;
      }
      this.scheduleMetadataProcessing(file);
    }));

    this.registerEvent(this.app.vault.on("rename", (file, oldPath) => {
      if (!(file instanceof TFile)) return;
      void this.handleVaultRename(file, oldPath);
    }));

    this.registerEvent(this.app.vault.on("create", (file) => {
      if (!(file instanceof TFile)) return;
      if (!this.file) return;
      if (file.extension === "base") {
        if (this.connectedBaseFilterResult?.filterId) this.scheduleGraphHydration("connected-base-created", 300);
        return;
      }
      if (file.extension !== "md") return;
      window.setTimeout(() => {
        if (!this.initialized) return;
        const currentFile = this.app.vault.getAbstractFileByPath(file.path);
        if (!(currentFile instanceof TFile)) return;
        this.engine.updateLinkDiscoveryIndexForFile(currentFile);
        if (this.isGraphRelevantFile(currentFile)) {
          this.scheduleMetadataProcessing(currentFile);
        }
      }, 300);
    }));

    this.registerEvent(this.app.vault.on("delete", (file) => {
      if (!(file instanceof TFile)) return;
      void this.handleVaultDelete(file);
    }));

    this.registerEvent(this.app.vault.on("modify", (file) => {
      if (!(file instanceof TFile) || isGraphNodeCutHolder(this.app, file.path)) return;
      if (!this.file) return;
      if (Date.now() < (this.suppressMutationMetadataUntil.get(file.path) ?? 0)) {
        return;
      }
      if (this.isConnectedBaseFilterFile(file.path)) {
        void this.handleConnectedBaseFilterModify(file);
        return;
      }
      if (this.embeddedGraphStates.has(file.path)) {
        if (this.shouldSuppressEmbeddedGraphReload(file)) {
          return;
        }
        this.refreshVisibleNodeMetadataForFile(file, { preserveDiffSnapshot: true });
        this.scheduleEmbeddedGraphDocumentRefresh(file);
        return;
      }
      if (this.engine.hasVisibleNodeForSourcePath(file.path)) {
        this.refreshVisibleNodeMetadataForFile(file, { preserveDiffSnapshot: true });
      }
      if (file.path !== this.file.path) return;
      this.handleVaultModify(file);
    }));
  }

  private handleFileOpen(file: TFile | null): void {
    if (!file) return;
    this.highlightActiveNode(file.path);
  }

  private async handleVaultRename(file: TFile, oldPathRaw: string): Promise<void> {
    const oldPath = String(oldPathRaw ?? "").trim();
    const newPath = String(file.path ?? "").trim();
    if (!oldPath || !newPath || oldPath === newPath) return;
    if (file.extension === "base" && this.connectedBaseFilterResult?.filterId) {
      this.scheduleGraphHydration("connected-base-rename", 150);
      return;
    }

    this.moveMapEntry(this.nodeMetadataCache, oldPath, newPath);
    this.moveMapEntry(this.nodeLinkCache, oldPath, newPath);
    this.moveMapEntry(this.embeddedGraphStates, oldPath, newPath);
    this.moveMapEntry(this.embeddedGraphDocumentStores, oldPath, newPath);
    this.moveMapEntry(this.suppressEmbeddedGraphReloadUntil, oldPath, newPath);

    const stateChanged = this.graphState?.renameNotePath(oldPath, newPath) === true;
    const rootNodesChanged = this.file
      ? await this.updateGraphRootNodesForRenamedPath(this.file, oldPath, file)
      : false;
    let embeddedStateChanged = false;
    for (const [graphPath, state] of this.embeddedGraphStates.entries()) {
      if (graphPath === this.file?.path) continue;
      const graphFile = this.app.vault.getAbstractFileByPath(graphPath);
      if (!(graphFile instanceof TFile)) continue;
      const changed = state.renameNotePath(oldPath, newPath);
      const rootsChanged = await this.updateGraphRootNodesForRenamedPath(graphFile, oldPath, file);
      if (!changed) {
        embeddedStateChanged = embeddedStateChanged || rootsChanged;
        continue;
      }
      const store = this.embeddedGraphDocumentStores.get(graphPath);
      if (!store) continue;
      try {
        this.suppressEmbeddedGraphReloadUntil.set(graphPath, Date.now() + 2000);
        const wrote = await store.writeState(state, { reason: "node-position" });
        if (wrote) {
          this.suppressEmbeddedGraphReloadUntil.set(graphPath, Date.now() + 1500);
        }
        embeddedStateChanged = true;
      } catch {
        console.error("[GraphView] Failed to persist embedded graph-state rename migration:");
      }
    }
    const lensRuntimeChanged = this.engine.refreshOpenLensesAfterRename(oldPath, newPath);
    const wasVisible = this.engine.hasNode(oldPath) || this.engine.hasVisibleNodeForSourcePath(oldPath);
    if (!stateChanged && !rootNodesChanged && !embeddedStateChanged && !wasVisible && !lensRuntimeChanged) return;

    if (stateChanged && this.graphDocumentStore && this.graphState?.loadedFromGraphStateBlock) {
      try {
        this.suppressGraphFileReloadUntil = Date.now() + 2000;
        await this.graphDocumentStore.writeState(this.graphState, { reason: "node-position" });
        this.suppressGraphFileReloadUntil = Date.now() + 1500;
      } catch {
        console.error("[GraphView] Failed to persist graph-state rename migration:");
      }
    }

    this.scheduleGraphHydration("vault-rename", 150);
  }

  private async handleVaultDelete(file: TFile): Promise<void> {
    const path = String(file.path ?? "").trim();
    if (!path) return;

    const existingTimer = this.metadataDebounceTimers.get(path);
    if (existingTimer !== undefined) {
      window.clearTimeout(existingTimer);
      this.metadataDebounceTimers.delete(path);
    }

    const wasVisible = this.engine.hasNode(path) || this.engine.hasVisibleNodeForSourcePath(path);
    const wasRelevant = wasVisible
      || this.dependencyWatcher.isWatched(path)
      || this.embeddedGraphStates.has(path)
      || this.embeddedGraphDocumentStores.has(path);

    this.graphModel.removeNode(path);
    this.nodeMetadataCache.delete(path);
    this.nodeLinkCache.delete(path);
    this.embeddedGraphStates.delete(path);
    this.embeddedGraphDocumentStores.delete(path);
    this.suppressEmbeddedGraphReloadUntil.delete(path);
    this.suppressMutationMetadataUntil.delete(path);
    this.engine.removeNode(path);

    if (!wasRelevant) return;
    if (this.file?.path === path) return;

    if (wasVisible) {
      this.scheduleNoteTruthReconciliation(0);
      await this.writeGraphState("badge-expansion");
      return;
    }

    this.scheduleGraphHydration("vault-delete", 150);
  }

  private async updateGraphRootNodesForRenamedPath(graphFile: TFile, oldPath: string, newFile: TFile): Promise<boolean> {
    try {
      let changed = false;
      await queueGraphDocumentMutation(this.app, graphFile.path, () => this.app.vault.process(graphFile, (content) => {
        const parsed = this.parseFrontmatter(content);
        for (const property of writableRootProperties(parsed.frontmatter, this.graphPropertyKeys, this.defaultRootNodeProperties)) {
          if (!Object.prototype.hasOwnProperty.call(parsed.frontmatter, property)) continue;
          const value = parsed.frontmatter[property];
          const next = renameRootLinkValue(value, {
            oldPath, newPath: newFile.path, sourcePath: graphFile.path,
            resolveLinkpath: (linkpath, sourcePath) => this.app.metadataCache.getFirstLinkpathDest(linkpath, sourcePath)?.path ?? null
          });
          if (JSON.stringify(next) === JSON.stringify(value)) continue;
          parsed.frontmatter[property] = next;
          changed = true;
        }
        if (!changed) return content;
        if (graphFile.path === this.file?.path) {
          this.suppressGraphFileReloadUntil = Date.now() + 1500;
        } else {
          this.suppressEmbeddedGraphReloadUntil.set(graphFile.path, Date.now() + 1500);
        }
        return this.serializeFrontmatter(parsed.frontmatter, parsed.body, {
          hasFrontmatter: parsed.hasFrontmatter, eol: parsed.eol
        });
      }));
      return changed;
    } catch {
      console.error("[GraphView] Failed to update graph root node path after rename:");
      return false;
    }
  }

  private moveMapEntry<T>(map: Map<string, T>, oldPath: string, newPath: string): void {
    const value = map.get(oldPath);
    if (value === undefined) return;
    map.delete(oldPath);
    map.set(newPath, value);
  }

  private shouldSuppressEmbeddedGraphReload(file: TFile): boolean {
    const state = this.embeddedGraphStates.get(file.path);
    return Boolean(state)
      && Date.now() < (this.suppressEmbeddedGraphReloadUntil.get(file.path) ?? 0)
      && !this.haveConfiguredRootNodesChanged(file, (state?.toRuntimeNodeSnapshots() ?? [])
        .filter((snapshot) => snapshot.origin.kind === "root")
        .map((snapshot) => snapshot.path));
  }

  private suppressGraphMutationMetadata(request: {
    target: { path: string };
    sources: Array<{ path: string }>;
    discoveryDirection?: "incoming" | "outgoing" | "both";
  }, result?: { added?: string[]; removed?: string[]; skipped?: string[] } | void): void {
    const changedPaths = [
      ...(result?.added ?? []),
      ...(result?.removed ?? [])
    ].map((path) => String(path ?? "").trim()).filter(Boolean);
    if (changedPaths.length === 0) {
      if ((result?.skipped ?? []).length > 0) {
        console.warn("[GraphView] Badge-drop relationship mutation skipped; graph will remain source-of-truth driven by note YAML.");
      }
      return;
    }
    const until = Date.now() + 2000;
    const mutatedPaths = request.discoveryDirection === "incoming"
      ? changedPaths
      : [request.target?.path];
    for (const path of mutatedPaths) {
      const normalized = String(path ?? "").trim();
      if (normalized) {
        this.suppressMutationMetadataUntil.set(normalized, until);
      }
    }
  }

  private scheduleEmbeddedGraphDocumentRefresh(file: TFile): void {
    const existing = this.embeddedGraphRefreshTimers.get(file.path);
    if (existing !== undefined) {
      window.clearTimeout(existing);
    }
    this.embeddedGraphRefreshTimers.set(file.path, window.setTimeout(() => {
      this.embeddedGraphRefreshTimers.delete(file.path);
      void this.refreshEmbeddedGraphDocument(file);
    }, 250));
  }

  private async refreshEmbeddedGraphDocument(file: TFile, preserveLiveMembershipLayout = false, reconcileCutMembership = false): Promise<void> {
    const instances = this.engine.getEmbeddedGraphInstances(file.path);
    if (instances.length === 0) return;
    const previousState = this.embeddedGraphStates.get(file.path);
    const previousStore = this.embeddedGraphDocumentStores.get(file.path);
    this.embeddedGraphStates.delete(file.path);
    this.embeddedGraphDocumentStores.delete(file.path);

    for (const instance of instances) {
      const currentSnapshots = this.engine.getEmbeddedGraphSnapshotsForInstance(instance.instanceId);
      const definition = await this.loadEmbeddedGraphDefinition(
        file.path,
        instance.ancestry,
        instance.persistenceOwnerPath
      );
      if (!definition) {
        if (previousState) this.embeddedGraphStates.set(file.path, previousState);
        if (previousStore) this.embeddedGraphDocumentStores.set(file.path, previousStore);
        continue;
      }
      const replaced = this.engine.replaceEmbeddedGraphInstance(instance.originNodeId, {
        ...definition,
        ...(currentSnapshots.length > 0
          ? { snapshots: this.mergeConfiguredRootSnapshots(currentSnapshots, definition.snapshots) }
          : {})
      }, preserveLiveMembershipLayout, reconcileCutMembership);
      if (!replaced && previousState) {
        this.embeddedGraphStates.set(file.path, previousState);
        if (previousStore) this.embeddedGraphDocumentStores.set(file.path, previousStore);
      }
    }
  }

  private async handleConnectedBaseFilterModify(file: TFile): Promise<void> {
    if (!this.isConnectedBaseFilterFile(file.path)) {
      return;
    }
    const filterFilesChanged = await this.refreshConnectedBaseFilterFiles();
    if (filterFilesChanged) {
      this.rebuildGraph(this.currentGraphFiles);
    }
  }

  private isConnectedBaseFilterFile(path: string): boolean {
    return this.connectedBaseFilterResult?.baseFiles.some((file) => file.path === path) ?? false;
  }

  private isGraphRelevantFile(file: TFile): boolean {
    const path = file.path;

    if (this.file && path === this.file.path) {
      return true;
    }

    if (this.isFileMode && this.connectedBaseFilterResult?.filterId && file.extension === "md") {
      return true;
    }

    if (this.engine.hasNode(path) || this.engine.hasVisibleNodeForSourcePath(path)) {
      return true;
    }

    if (this.dependencyWatcher && this.dependencyWatcher.isWatched(path)) {
      return true;
    }

    return false;
  }

  private isLinkTypeDefinitionFile(fileOrPath: TFile | string): boolean {
    const path = fileOrPath instanceof TFile
      ? fileOrPath.path
      : String(fileOrPath ?? "").trim();
    if (!path) return false;
    if (this.globalLinkTypeRegistry.getByPath(path)) return true;
    const configuredFolder = String(this.linkTypeFolder ?? "").trim().replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
    if (configuredFolder && (path === configuredFolder || path.startsWith(`${configuredFolder}/`))) {
      return true;
    }
    const file = fileOrPath instanceof TFile
      ? fileOrPath
      : this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) return false;
    return frontmatterMatchesIdentifier(
      this.app.metadataCache.getFileCache(file)?.frontmatter,
      this.noteTypeIdentifiers.linkType, this.app, file.path
    );
  }

  private scheduleMetadataProcessing(file: TFile): void {
    const path = file.path;
    const existing = this.metadataDebounceTimers.get(path);
    if (existing !== undefined) {
      window.clearTimeout(existing);
    }

    const timer = window.setTimeout(() => {
      this.metadataDebounceTimers.delete(path);
      void this.processMetadataChange(file);
    }, this.metadataDebounceDelay);

    this.metadataDebounceTimers.set(path, timer);
  }

  private async processMetadataChange(file: TFile | null): Promise<void> {
    if (!file) return;
    if (!this.initialized) return;
    const isGraphConfigFile = (
      (this.file && file.path === this.file.path)
      || this.isLinkTypeDefinitionFile(file.path)
      || this.fileModeActiveGroupFiles.some(group => group.path === file.path)
      || this.isConnectedBaseFilterFile(file.path)
    );
    if (
      this.isFileMode
      && this.connectedBaseFilterResult?.filterId
      && !isGraphConfigFile
      && file.extension === "md"
    ) {
      const filterFilesChanged = await this.refreshConnectedBaseFilterFiles();
      if (filterFilesChanged) {
        this.rebuildGraph(this.currentGraphFiles);
        return;
      }
      if (!this.engine.hasNode(file.path) && !this.engine.hasVisibleNodeForSourcePath(file.path)) {
        return;
      }
    }
    if (!isGraphConfigFile && !this.engine.hasNode(file.path) && !this.engine.hasVisibleNodeForSourcePath(file.path)) {
      this.pendingMetadataDiffSnapshots.delete(file.path);
      return;
    }
    if (!this.isRelevantMetadataChangeFile(file)) {
      this.pendingMetadataDiffSnapshots.delete(file.path);
      return;
    }

    const events = this.dependencyWatcher.emitGraphEvents(file, this.app.metadataCache);
    for (const event of events) {
      try {
        await this.handleGraphEvent(event);
      } catch {
        if (this.debugEnabled) {
          console.warn("Graph event failed, rebuilding graph");
        }
        this.rebuildGraph();
      }
    }
  }

  private isRelevantMetadataChangeFile(file: TFile): boolean {
    if (this.file && file.path === this.file.path) return true;
    if (this.isLinkTypeDefinitionFile(file.path)) return true;
    if (this.fileModeActiveGroupFiles.some(group => group.path === file.path)) return true;
    if (this.isConnectedBaseFilterFile(file.path)) return true;
    if (this.isFileMode && this.connectedBaseFilterResult?.filterId && file.extension === "md") return true;
    return this.engine.hasNode(file.path) || this.engine.hasVisibleNodeForSourcePath(file.path);
  }

  private async handleGraphEvent(event: GraphEvent, retryRestore = true): Promise<void> {
    switch (event.type) {
      case "NODE_METADATA_CHANGED": {
        const abstractFile = this.app.vault.getAbstractFileByPath(event.path);
        if (!(abstractFile instanceof TFile)) {
          this.graphModel.removeNode(event.path);
          this.nodeMetadataCache.delete(event.path);
          this.pendingMetadataDiffSnapshots.delete(event.path);
          this.engine.removeNode(event.path);
          return;
        }
        if (!this.engine.hasNode(event.path) && !this.engine.hasVisibleNodeForSourcePath(event.path)) {
          this.pendingMetadataDiffSnapshots.delete(event.path);
          return;
        }
        const previousMetadata = this.pendingMetadataDiffSnapshots.get(event.path)
          ?? this.nodeMetadataCache.get(event.path)
          ?? {};
        const previousLinks = this.nodeLinkCache.get(event.path) ?? [];
        const nextLinks = this.extractNodeLinks(abstractFile);
        const linksChanged = JSON.stringify(previousLinks) !== JSON.stringify(nextLinks);
        const nextMetadata = this.readNodeMetadataForGrouping(abstractFile);
        const changedProps = this.diffMetadataPropertyKeys(previousMetadata, nextMetadata);
        const outerVisibleLinksChanged = this.engine.refreshVisibleLinkTypeEdgesForSourcePath(
          event.path,
          changedProps
        );
        const embeddedVisibleLinksChanged = this.engine.refreshEmbeddedVisibleLinkTypeEdgesForSourcePath(
          event.path,
          changedProps
        );
        const isRelevant = changedProps.some(prop =>
          this.activeRelevantProperties.has(prop) || this.activeRelevantProperties.has(prop.toLowerCase())
        ) || linksChanged || outerVisibleLinksChanged || embeddedVisibleLinksChanged;
        this.nodeLinkCache.set(event.path, nextLinks);
        if (!isRelevant) {
          this.nodeMetadataCache.set(event.path, nextMetadata);
          this.pendingMetadataDiffSnapshots.delete(event.path);
          return;
        }
        this.handleRelevantMetadataChange(abstractFile, nextMetadata);
        return;
      }
      case "NODE_REMOVED": {
        this.graphModel.removeNode(event.path);
        this.nodeMetadataCache.delete(event.path);
        this.pendingMetadataDiffSnapshots.delete(event.path);
        this.nodeLinkCache.delete(event.path);
        this.engine.removeNode(event.path);
        return;
      }
      case "LINKTYPE_CHANGED": {
        if (this.graphNotePersistenceEnabled) return this.reloadFromFile(true);
        await this.loadLinkTypeRegistry();
        this.rebuildGraph();
        return;
      }
      case "GROUP_CHANGED": {
        const fm = (this.file ? this.app.metadataCache.getFileCache(this.file)?.frontmatter : {}) as Record<string, unknown> | undefined;
        const rawActiveGroups = this.readActiveGroupsValueWithDefaults(fm ?? {});
        this.loadActiveGroups(rawActiveGroups);
        this.engine.refreshGroupStyles();
        this.updateRelevantProperties();
        this.rebuildGraph();
        return;
      }
      case "BASE_FILTER_CHANGED": {
        const filterFilesChanged = await this.refreshConnectedBaseFilterFiles();
        if (filterFilesChanged) {
          this.rebuildGraph(this.currentGraphFiles);
        }
        return;
      }
      case "GRAPH_FILE_CHANGED": {
        if (!this.file) return;
        if (event.path !== this.file.path) return;
        const file = this.file;
        const store = this.graphDocumentStore;
        if (store) {
          await this.embeddedGraphStateWriteQueue;
          if (file !== this.file || store !== this.graphDocumentStore || this.isClosingOrUnloadingGraphView) return;
          const request = this.ownerRead = {};
          const path = file.path;
          const current = () => this.ownerRead === request && file === this.file && path === file.path
            && store === this.graphDocumentStore && !this.isClosingOrUnloadingGraphView
            && this.app.vault.getAbstractFileByPath(path) === file;
          try {
            const content = await this.app.vault.read(file);
            if (!current() || (this.incompleteExpansionStore !== store && store.matchesExceptViewport(content))) return;
            if (this.isFileMode && this.graphNotePersistenceEnabled && this.graphState) {
              const update = store.expansionUpdate(content);
              if (update) {
                this.incompleteExpansionStore = store;
                try {
                  await this.applySharedExpansions(update);
                  if (current()) this.incompleteExpansionStore = undefined;
                } catch {
                  // Retry once from Markdown, then leave identical content
                  // eligible for the next real delivery.
                  if (current() && retryRestore) await this.handleGraphEvent(event, false);
                  else if (current()) console.warn("Graph expansion restore interrupted");
                }
                return;
              }
            }
          } finally {
            if (this.ownerRead === request) this.ownerRead = undefined;
          }
        } else if (this.shouldSuppressGraphFileReload(file)) return;
        await this.reloadFromFile();
        return;
      }
    }
  }

  private async applySharedExpansions(update: O3GraphState): Promise<void> {
    const file = this.file;
    const previous = this.graphState;
    const selection = this.engine.readGraphTabSelection();
    const camera = this.engine.getViewportSnapshot();
    const desired = new Set(update.listExpandedGraphEntries().map(e => e.sourceNodeId + "::" + e.linkType));
    const retained = new Set<string>();
    const lenses = update.listExpandedEmbeddedGraphs();
    const current = () => file === this.file && update === this.graphState && !this.isClosingOrUnloadingGraphView;
    update.state.viewport = camera;
    this.graphState = update;
    this.isHydratingGraphRuntime = true;
    try {
      for (const old of previous?.listExpandedEmbeddedGraphs() ?? []) {
        const next = lenses.find(e => e.originNodeId === old.originNodeId && e.graphPath === old.graphPath);
        if (JSON.stringify(old) !== JSON.stringify(next)) {
          if (next && old.linkTypeId && this.engine.reconcileLensChildren?.(old.originNodeId, old, next)) continue;
          this.engine.collapseEmbeddedGraph(old.originNodeId, old.graphPath, { preserveFocus: Boolean(next) });
        }
      }
      for (const node of this.engine.getRuntimeNodeSnapshots()) {
        for (const [property, status] of Object.entries(node.badges)) {
          if (status !== "expanded" || !this.engine.hasNode(node.nodeId)) continue;
          const key = node.nodeId + "::" + property;
          if (desired.has(key)) retained.add(key);
          else if (this.engine.isParentExpansionActive(node.nodeId, property)) {
            this.engine.collapseParentLinks(node.nodeId, property);
            this.setExpandedParentVisibility(node.path, property, false);
          } else this.engine.toggleExpansion(node.path, property, { persist: false, sourceNodeId: node.nodeId });
        }
      }
      this.replayPersistedBadgeExpansions(retained);
      await this.restoreEmbeddedGraphExpansions(current, true);
      if (current()) {
        this.engine.restoreGraphTabSelection(selection);
        this.engine.restoreGraphTabLayout({ viewport: camera, pins: [], lenses: [] });
      }
    } finally {
      if (update === this.graphState) this.isHydratingGraphRuntime = false;
    }
  }

  private nonRootMembers(membership: ProjectMembership): TFile[] {
    if (!this.defaultLenses || membership.bases.files.length) return membership.bases.files;
    return membership.files.slice(membership.roots.files.length);
  }

  async refreshDefaultLenses(changed: TFile): Promise<void> {
    if (!this.isFileMode || !this.file || !this.projectMembership || this.graphNotePersistenceEnabled) return;
    const related = this.projectMembership.sources.get(changed.path)?.some(source => source.kind === "lens")
      || changed === this.file || Array.from(this.defaultLenses?.members(this.file) ?? []).some(member => member.file === changed);
    if (related && await this.refreshConnectedBaseFilterFiles()) this.rebuildGraph(this.currentGraphFiles);
  }

  public getProjectMembership(): ProjectMembership | null { return this.projectMembership; }

  private async refreshConnectedBaseFilterFiles(): Promise<boolean> {
    if (!this.isFileMode || !this.file) return false;
    const owner = this.file;
    const ownerPath = owner.path;
    const hydrationToken = this.graphHydrationToken;
    const request = {};
    this.refreshRequest = request;
    const beforeSignature = this.buildFilePathSignature(this.fileModeFilterFiles);
    const beforeRoots = this.buildFilePathSignature(this.fileModeRootFiles);
    const fm = (this.app.metadataCache.getFileCache(owner)?.frontmatter ?? {}) as Record<string, unknown>;
    const connectedBaseFilter = readFrontmatterPropertyByKey(fm, this.graphPropertyKeys, "connectedBaseFilter");
    const membership = await resolveProjectMembership(this.app, owner, fm, this.graphPropertyKeys, this.defaultRootNodeProperties, this.baseViewFilterResolver, undefined, this.defaultLenses, this.noteTypeIdentifiers.graph);
    if (this.file !== owner || owner.path !== ownerPath || request !== this.refreshRequest || hydrationToken !== this.graphHydrationToken || !this.isFileMode || this.isClosingOrUnloadingGraphView) return false;
    this.projectMembership = membership;
    this.fileModeRootFiles = membership.roots.files;
    this.activeRootNodeProperties = membership.roots.propertyNames;
    this.connectedBaseFilterResult = membership.bases;
    this.reportConnectedBaseFilterResult(connectedBaseFilter);
    this.fileModeFilterFiles = this.nonRootMembers(membership);
    this.currentGraphFiles = membership.files;
    this.dependencyWatcher.updateDependencies({
      graphFile: this.file,
      linkTypeFiles: this.globalLinkTypeRegistry.getAll().map((lt) => lt.file),
      groupFiles: this.fileModeActiveGroupFiles,
      baseFilterFiles: this.connectedBaseFilterResult.baseFiles,
      nodeFiles: this.currentGraphFiles,
      linkTypeFolder: this.linkTypeFolder,
      watchedProperties: [
        ...this.getAllRuntimeLinkTypeDefinitions().flatMap((definition) => definition.properties),
        ...this.visibleLinkTypes,
        ...this.groupingRules.map((g) => String(g.property ?? "").trim()),
        this.graphPropertyKeys.rootNodeProperties,
        this.graphPropertyKeys.graphBackgroundColor,
        DEFAULT_GRAPH_PROPERTY_KEYS.rootNodeProperties
      ].filter(Boolean),
      metadataCache: this.app.metadataCache
    });
    const afterSignature = this.buildFilePathSignature(this.fileModeFilterFiles);
    return beforeSignature !== afterSignature || beforeRoots !== this.buildFilePathSignature(this.fileModeRootFiles);
  }

  private buildFilePathSignature(files: TFile[]): string {
    return files
      .map((file) => String(file?.path ?? "").trim())
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b))
      .join("\n");
  }

  private reportConnectedBaseFilterResult(rawValue: unknown): void {
    const result = this.connectedBaseFilterResult;
    if (!result || rawValue === undefined || rawValue === null || rawValue === "") {
      this.lastConnectedBaseFilterMessage = null;
      return;
    }

    const messages = result.results.flatMap((entry) => {
      if (entry.status !== "resolved" && entry.status !== "empty") {
        const prefix = result.results.length > 1 ? `${entry.filterId ?? "Connected Base"}: ` : "";
        return [prefix + (entry.message ?? "Connected Base filter could not be resolved.")];
      }
      if (entry.status === "resolved" && entry.files.length === 0) {
        return [`Connected Base filter resolved "${entry.filterId ?? entry.baseFile?.path ?? "unknown"}" but matched 0 notes.`];
      }
      return [];
    });
    const message = messages.join("\n") || null;

    if (!message) {
      this.lastConnectedBaseFilterMessage = null;
      return;
    }

    const signature = `${result.filterId ?? ""}|${message}`;
    if (signature === this.lastConnectedBaseFilterMessage) return;
    this.lastConnectedBaseFilterMessage = signature;
    console.warn("[GraphView] Connected Base filter issue");
    new Notice(message);
  }

  private async handleNodePositionChanged(path: string, x?: number, y?: number): Promise<void> {
    if (!this.graphState) return;

    const normalizedPath = String(path ?? "").trim();
    if (!normalizedPath) {
      return;
    }

    if (x === undefined || y === undefined) {
      if (!(normalizedPath in this.graphState.state.pinned)) {
        return;
      }
      delete this.graphState.state.pinned[normalizedPath];
      await this.writeGraphState("node-position");
      return;
    }

    const nextX = Number(x);
    const nextY = Number(y);
    if (!Number.isFinite(nextX) || !Number.isFinite(nextY)) {
      return;
    }

    const current = this.graphState.state.pinned[normalizedPath];
    if (current && current.x === nextX && current.y === nextY) {
      return;
    }

    this.graphState.state.pinned[normalizedPath] = { x: nextX, y: nextY };
    await this.writeGraphState("node-position");
  }

  private handleViewportChanged(
    viewport: { x: number; y: number; zoom: number },
    options?: { isFinal?: boolean }
  ): void {
    if (!this.graphState) return;
    if (this.isClosingOrUnloadingGraphView || this.isHydratingGraphRuntime || isGraphNodeCutActive(this.app)) return;
    if (!this.file || !this.graphDocumentStore || !this.canWriteGraphState("viewport")) return;
    const changed = this.updateGraphStateViewport(viewport);
    if (!changed) return;
    const state = this.graphState;
    const camera = state.state.viewport;
    if (!camera) return;
    const source = this.file.path;
    const create = state.loadedFromGraphStateBlock ? undefined : (content: string) =>
      !state.loadedFromGraphStateBlock && frontmatterMatchesIdentifier(
        this.parseFrontmatter(content).frontmatter, this.noteTypeIdentifiers.graph, this.app, source);
    const commit = this.graphDocumentStore.captureNavigation(this.file, camera, create);
    if (!commit) return;
    this.pendingNavigation = async () => {
      if (isGraphNodeCutActive(this.app)) return;
      if (await commit()) state.loadedFromGraphStateBlock = true;
    };
    if (this.viewportPersistTimer !== null) window.clearTimeout(this.viewportPersistTimer);
    if (options?.isFinal) void this.flushPendingViewportStateWrite();
    else this.viewportPersistTimer = window.setTimeout(() => {
      void this.flushPendingViewportStateWrite();
    }, this.viewportPersistDelayMs);
  }

  private updateGraphStateViewport(viewport: { x: number; y: number; zoom: number }): boolean {
    if (!this.graphState) return false;

    const zoom = Number(viewport.zoom);
    const x = Number(viewport.x);
    const y = Number(viewport.y);
    if (!Number.isFinite(zoom) || !Number.isFinite(x) || !Number.isFinite(y)) {
      return false;
    }

    const clampedZoom = Math.max(0.1, Math.min(5, zoom));
    const current = this.graphState.state.viewport;
    if (
      current
      && current.zoom === clampedZoom
      && current.x === x
      && current.y === y
    ) {
      return false;
    }

    this.graphState.state.viewport = {
      zoom: clampedZoom,
      x,
      y
    };
    return true;
  }

  private scheduleNoteTruthReconciliation(delayMs = 250): void {
    if (!this.isFileMode) return;
    if (!this.file || !this.graphState || !this.graphDocumentStore) return;
    if (this.isClosingOrUnloadingGraphView || this.isHydratingGraphRuntime) return;
    if (!this.hasCompletedInitialGraphRuntimeHydration) return;
    if (this.graphTruthReconciliationTimer !== null) {
      window.clearTimeout(this.graphTruthReconciliationTimer);
    }
    this.graphTruthReconciliationTimer = window.setTimeout(() => {
      this.graphTruthReconciliationTimer = null;
      void this.writeGraphState("note-truth-reconciliation");
    }, Math.max(0, delayMs));
  }

  private normalizeLinkTypeMenuSize(raw: unknown): LinkTypeMenuSize {
    const obj = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
    const width = Number(obj.width);
    const height = Number(obj.height);
    return {
      width: Number.isFinite(width) ? Math.max(220, Math.min(900, Math.round(width))) : DEFAULT_LINK_TYPE_MENU_SIZE.width,
      height: Number.isFinite(height) ? Math.max(180, Math.min(900, Math.round(height))) : DEFAULT_LINK_TYPE_MENU_SIZE.height
    };
  }

  private readLinkTypeMenuSizeFromGraphState(state: { linkTypeMenu?: unknown } | null | undefined): LinkTypeMenuSize {
    return this.normalizeLinkTypeMenuSize(state?.linkTypeMenu);
  }

  private handleLinkTypeMenuSizeChanged(size: LinkTypeMenuSize): void {
    const normalized = this.normalizeLinkTypeMenuSize(size);
    this.linkTypeMenuSize = normalized;
    if (!this.graphState) return;

    const current = this.normalizeLinkTypeMenuSize(this.graphState.state.linkTypeMenu);
    if (current.width === normalized.width && current.height === normalized.height) {
      return;
    }

    this.graphState.state.linkTypeMenu = {
      width: normalized.width,
      height: normalized.height
    };
    void this.writeGraphState("link-type-menu");
  }

  private async handleGraphSettingsChanged(settings: GraphSimulationSettings): Promise<void> {
    if (this.isClosingOrUnloadingGraphView) return;
    this.graphSettings = { ...settings };
    this.hasRuntimeGraphSettingsChanges = true;

    if (this.isFileMode && this.graphDocumentStore && this.file && await this.isPersistentGraphNotePath(this.file.path)) {
      try {
        await this.graphDocumentStore.writeSimulationSettings(this.graphSettings, { reason: "graph-settings" });
        if (this.file) {
          this.suppressGraphFileReloadUntil = Date.now() + 1500;
        }
      } catch {
        console.error("Failed to write graph simulation settings:");
      }
      return;
    }

    this.persistGraphSettingsToConfig();
  }

  private async flushPendingViewportStateWrite(): Promise<void> {
    if (this.viewportPersistTimer != null) window.clearTimeout(this.viewportPersistTimer);
    this.viewportPersistTimer = null;
    const commit = this.pendingNavigation;
    this.pendingNavigation = undefined;
    if (commit) {
      this.navigationWrite = commit().catch(error => {
        console.error("Failed to save Graph viewport:");
      });
    }
    await this.navigationWrite;
  }

  async migrateGraphStateToCurrentLayout(): Promise<boolean> {
    if (this.isClosingOrUnloadingGraphView) return false;
    if (!this.engine) {
      return false;
    }
    if ((!this.graphState || !this.graphDocumentStore) && this.file) {
      this.graphDocumentStore = new O3GraphDocumentStore(this.app, this.file, this.graphPropertyKeys);
      this.graphState = await this.graphDocumentStore.readState({ cached: false });
    }
    if (!this.graphState || !this.graphDocumentStore) return false;
    this.graphState.migrateToCurrentLayout(this.engine.getRuntimeNodeSnapshots());
    this.suppressGraphFileReloadUntil = Date.now() + 2000;
    const wrote = await this.graphDocumentStore.writeState(this.graphState, { reason: "manual-migration" });
    if (wrote) {
      this.suppressGraphFileReloadUntil = Date.now() + 1500;
    }
    return wrote;
  }

  async clearGraphData(): Promise<boolean> {
    if (this.isClosingOrUnloadingGraphView) return false;
    if (!this.file) return false;

    const store = this.graphDocumentStore ?? new O3GraphDocumentStore(this.app, this.file, this.graphPropertyKeys);
    store.beginHydration();
    try {
      await store.readState({ cached: false });
    } finally {
      store.endHydration();
    }

    const clearedState = new O3GraphState(this.file);
    clearedState.loadedFromGraphStateBlock = true;
    this.suppressGraphFileReloadUntil = Date.now() + 2000;
    const wrote = await store.writeState(clearedState, { reason: "clear-graph-data" });
    this.graphDocumentStore = store;
    this.graphState = clearedState;
    if (wrote) {
      this.suppressGraphFileReloadUntil = Date.now() + 1500;
    }
    await this.reloadFromFile();
    return wrote;
  }

  getDefaultGraphImageExportPath(): string {
    const basename = this.file?.basename
      ? this.sanitizeExportFileName(this.file.basename)
      : "Graph Export";
    return `Exports/${basename}.png`;
  }

  getGraphImageExportBackgroundColor(): string | null {
    return this.readGraphBackgroundColorFromFrontmatter();
  }

  async exportGraphAsImage(request: GraphImageExportRequest): Promise<string> {
    if (this.isClosingOrUnloadingGraphView) {
      throw new Error("Graph view is closing.");
    }
    const outputPath = this.normalizeExportOutputPath(request.outputPath);
    await this.ensureVaultFolderForPath(outputPath);
    const blob = await this.engine.exportImage({
      area: request.area,
      backgroundColor: request.backgroundColor,
      padding: 48
    });
    const data = await blob.arrayBuffer();
    const existing = this.app.vault.getAbstractFileByPath(outputPath);
    if (existing instanceof TFolder) {
      throw new Error(`Export target is a folder: ${outputPath}`);
    }
    if (existing instanceof TFile) {
      await this.app.vault.modifyBinary(existing, data);
    } else {
      await this.app.vault.createBinary(outputPath, data);
    }
    return outputPath;
  }

  private normalizeExportOutputPath(rawPath: string): string {
    const fallback = this.getDefaultGraphImageExportPath();
    let path = String(rawPath ?? "").trim() || fallback;
    path = path.replace(/\\/g, "/").replace(/^\/+/, "");
    path = path.replace(/\/{2,}/g, "/");
    if (!/\.png$/i.test(path)) {
      path = `${path.replace(/\.[^/.]+$/, "")}.png`;
    }
    return path;
  }

  private async ensureVaultFolderForPath(path: string): Promise<void> {
    const parts = String(path ?? "").split("/").filter(Boolean);
    parts.pop();
    let current = "";
    for (const part of parts) {
      current = current ? `${current}/${part}` : part;
      const existing = this.app.vault.getAbstractFileByPath(current);
      if (existing instanceof TFolder) continue;
      if (existing) {
        throw new Error(`Cannot create export folder because a file already exists at ${current}`);
      }
      await this.app.vault.createFolder(current);
    }
  }

  private sanitizeExportFileName(name: string): string {
    return String(name ?? "Graph Export")
      .replace(/[\\/:*?"<>|]/g, "-")
      .replace(/\s+/g, " ")
      .trim() || "Graph Export";
  }

  private async writeGraphState(reason: O3GraphDocumentWriteReason, badge?: import("./GraphExpansionMerge").GraphEdit["badge"], current?: () => boolean): Promise<void> {
    if (isGraphNodeCutActive(this.app)) return;
    if (this.isClosingOrUnloadingGraphView) return;
    if (this.isHydratingGraphRuntime) return;
    if (!this.graphState || !this.graphDocumentStore) return;
    if (!this.graphNotePersistenceEnabled && reason !== "manual-migration" && reason !== "clear-graph-data") {
      return;
    }
    if (!this.graphState.loadedFromGraphStateBlock && reason === "note-truth-reconciliation") {
      return;
    }
    const store = this.graphDocumentStore;
    const file = this.file;
    // Capture the engine snapshot synchronously. The atomic callback verifies
    // persistence against the current frontmatter even for a first block.
    if (!file || this.graphState.file !== file) return;
    if (!this.canWriteGraphState(reason)) return;
    try {
      if (this.engine) {
        const snapshots = this.engine.getRuntimeNodeSnapshots();
        if (!this.shouldWriteGraphStateSnapshots(snapshots)) {
          return;
        }
        this.graphState.migrateToCurrentLayout(snapshots);
      } else {
        this.graphState.migrateToCurrentLayout();
      }
      this.suppressGraphFileReloadUntil = Date.now() + 2000;
      const wasNewGraphNoteState = !this.graphState.loadedFromGraphStateBlock;
      const wrote = await store.writeState(this.graphState, {
        reason, badge, persistent: text => this.persistentOwner(text), current: () => (!current || current()) && store === this.graphDocumentStore && file === this.file
      });
      if (!wrote && current && this.graphDocumentStore === store && this.file === file) {
        await this.applySharedExpansions(await store.readState({ cached: false }));
        return;
      }
      if (wrote && this.graphDocumentStore === store && this.file === file) {
        this.graphState.loadedFromGraphStateBlock = true;
        this.suppressGraphFileReloadUntil = Date.now() + 1500;
        if (wasNewGraphNoteState && this.graphNotePersistenceEnabled) {
          new Notice("Graph note state block created.");
        }
      }
    } catch {
      if (current && this.graphDocumentStore === store && this.file === file)
        await this.applySharedExpansions(await store.readState({ cached: false }));
      console.error("Failed to write graph state:");
    }
  }

  private canWriteGraphState(reason: O3GraphDocumentWriteReason): boolean {
    if (!this.graphState || !this.graphDocumentStore) return false;
    if (!this.graphNotePersistenceEnabled && reason !== "manual-migration" && reason !== "clear-graph-data") {
      return false;
    }
    if (!this.graphState.loadedFromGraphStateBlock && reason === "note-truth-reconciliation") {
      return false;
    }
    if (reason === "manual-migration") return true;
    if (!this.hasCompletedInitialGraphRuntimeHydration) {
      if (this.debugEnabled) {
        console.warn("[GraphView] Blocked graph-state write before initial runtime hydration completed.");
      }
      return false;
    }
    if (!this.graphState.loadedFromGraphStateBlock && !this.graphNotePersistenceEnabled && reason !== "badge-expansion" && reason !== "lens-state") {
      console.warn("[GraphView] Blocked automatic graph-state write because no readable o3graph block was loaded.");
      return false;
    }
    return true;
  }

  private hasGraphNoteIdentifier(file: TFile): boolean {
    return frontmatterMatchesIdentifier(
      this.app.metadataCache.getFileCache(file)?.frontmatter,
      this.noteTypeIdentifiers.graph, this.app, file.path
    );
  }

  private isActiveGraphViewForPersistence(): boolean {
    return this.app.workspace.getMostRecentLeaf() === this.leaf;
  }

  private shouldWriteGraphStateSnapshots(snapshots: O3GraphRuntimeNodeSnapshot[]): boolean {
    if (!Array.isArray(snapshots)) return false;
    if (snapshots.length > 0) {
      if (this.isFileMode && !this.snapshotsContainConfiguredCoreNodes(snapshots)) {
        return false;
      }
      this.graphStateWriteSkippedForEmptySnapshot = false;
      return true;
    }

    const existingNodeCount = Object.keys(this.graphState?.state.nodes ?? {}).length;
    const configuredRootCount = this.isFileMode
      ? this.fileModeRootFiles.length
      : this.viewStateModel.rootNodes.length;
    const configuredFilterCount = this.isFileMode ? this.fileModeFilterFiles.length : 0;
    const currentGraphFileCount = this.currentGraphFiles.length;

    const riskyEmptyWrite = existingNodeCount > 0
      || configuredRootCount > 0
      || configuredFilterCount > 0
      || currentGraphFileCount > 0;
    if (!riskyEmptyWrite) {
      return true;
    }

    if (!this.graphStateWriteSkippedForEmptySnapshot || this.debugEnabled) {
      console.warn("[GraphView] Skipped empty graph-state write to protect graph note data.");
    }
    this.graphStateWriteSkippedForEmptySnapshot = true;
    return false;
  }

  private snapshotsContainConfiguredCoreNodes(snapshots: O3GraphRuntimeNodeSnapshot[]): boolean {
    const requiredPaths = new Set(
      [...this.fileModeRootFiles, ...this.fileModeFilterFiles]
        .map((file) => String(file.path ?? "").trim())
        .filter(Boolean)
    );
    if (requiredPaths.size === 0) return true;

    const snapshotPaths = new Set(
      snapshots
        .map((snapshot) => String(snapshot.path ?? "").trim())
        .filter(Boolean)
    );
    const missing = Array.from(requiredPaths).filter((path) => !snapshotPaths.has(path));
    if (missing.length === 0) return true;

    console.warn("[GraphView] Skipped graph-state write because runtime snapshots are missing configured core nodes.");
    return false;
  }

  private haveConfiguredRootNodesChanged(file: TFile, currentPaths: string[]): boolean {
    const frontmatter = this.app.metadataCache.getFileCache(file)?.frontmatter ?? {};
    const resolution = this.resolveRootNodeFilesFromGraphFrontmatter(frontmatter, file);
    const nextPaths = new Set(resolution.files.map((root) => root.path));
    const previousPaths = new Set(currentPaths);
    return nextPaths.size !== previousPaths.size
      || Array.from(nextPaths).some((path) => !previousPaths.has(path));
  }

  private shouldSuppressGraphFileReload(file: TFile): boolean {
    if (!this.file) return false;
    if (file.path !== this.file.path) return false;
    return Date.now() < this.suppressGraphFileReloadUntil
      && !this.haveConfiguredRootNodesChanged(file, this.fileModeRootFiles.map((root) => root.path));
  }

  private async switchToMarkdownView(): Promise<void> {
    if (this.graphTabMode && this.graphTabs) {
      this.graphTabs.toggle(this.leaf, "markdown");
      return;
    }
    const target = this.file ?? this.app.workspace.getActiveFile();
    if (!(target instanceof TFile)) {
      new Notice("No file bound to this graph view.");
      return;
    }
    await this.leaf.setViewState({
      type: "markdown",
      state: {
        file: target.path
      },
      active: true
    }, false);
  }

  private handleVaultModify(file: TFile | null): void {
    if (!file) return;
    if (!this.initialized) return;
    if (this.isLinkTypeDefinitionFile(file.path)) {
      if (this.file) {
        void this.reloadFromFile();
      }
      return;
    }
    if (!this.engine.hasNode(file.path)) return;
    if (this.selectedLinkTypes.includes(NONE_LINK_TYPE)) {
      this.handleRelevantMetadataChange(file, this.nodeMetadataCache.get(file.path) ?? this.readNodeMetadataForGrouping(file));
      return;
    }
    this.updateCachedLinkTypes(file.path);
  }

  private updateCachedLinkTypes(filePath: string): void {
    const normalizedPath = String(filePath ?? "").trim();
    if (!normalizedPath) return;
    const abstractFile = this.app.vault.getAbstractFileByPath(normalizedPath);
    if (!(abstractFile instanceof TFile)) return;

    this.nodeMetadataCache.set(normalizedPath, this.readNodeMetadataForGrouping(abstractFile));
    this.engine.updateNode(normalizedPath, this.nodeMetadataCache.get(normalizedPath) ?? {});
    this.debug("updateCachedLinkTypes:visible-node-colors-only", { filePath: normalizedPath });
  }

  private refreshVisibleNodeMetadataForFile(
    file: TFile,
    options: { preserveDiffSnapshot?: boolean } = {}
  ): boolean {
    const normalizedPath = String(file?.path ?? "").trim();
    if (!normalizedPath) return false;
    if (!this.engine.hasNode(normalizedPath) && !this.engine.hasVisibleNodeForSourcePath(normalizedPath)) {
      return false;
    }

    const previousMetadata = this.nodeMetadataCache.get(normalizedPath) ?? {};
    const nextMetadata = this.readNodeMetadataForGrouping(file);
    const changedProperties = this.diffMetadataPropertyKeys(previousMetadata, nextMetadata);
    const changed = changedProperties.length > 0;
    if (options.preserveDiffSnapshot && changed && !this.pendingMetadataDiffSnapshots.has(normalizedPath)) {
      this.pendingMetadataDiffSnapshots.set(normalizedPath, previousMetadata);
    }
    this.nodeMetadataCache.set(normalizedPath, nextMetadata);

    try {
      this.graphModel.updateNodeMetadata(normalizedPath, nextMetadata);
      if (!this.graphModel.getNode(normalizedPath)) {
        this.graphModel.addNode({
          id: normalizedPath,
          path: normalizedPath,
          metadata: nextMetadata
        });
      }
      this.engine.updateNode(normalizedPath, nextMetadata);
    } catch {
      if (this.debugEnabled) {
        console.warn("[GraphView] Failed to refresh visible node metadata");
      }
    }

    return changed;
  }

  private updateRelevantProperties(): void {
    const props = new Set<string>();

    for (const linkType of this.selectedLinkTypes) {
      props.add(String(linkType ?? "").trim());
    }

    for (const definition of this.getAllRuntimeLinkTypeDefinitions()) {
      for (const property of definition.properties) props.add(property);
    }
    for (const selector of this.visibleLinkTypes) props.add(selector);

    for (const expansion of this.expandedParents) {
      for (const linkType of Object.keys(expansion?.linkTypes ?? {})) {
        const normalized = String(linkType ?? "").trim();
        if (normalized) props.add(normalized);
      }
    }

    for (const rule of this.groupingRules) {
      const property = String(rule?.property ?? "").trim();
      if (property) props.add(property);
    }

    props.add(this.graphPropertyKeys.graphIcon);
    props.add(DEFAULT_GRAPH_PROPERTY_KEYS.graphIcon);
    props.add(this.graphPropertyKeys.nodeIndividualSize);
    props.add(DEFAULT_GRAPH_PROPERTY_KEYS.nodeIndividualSize);
    props.add(this.graphPropertyKeys.rootNodeProperties);
    props.add(DEFAULT_GRAPH_PROPERTY_KEYS.rootNodeProperties);
    props.add(this.graphPropertyKeys.graphBackgroundColor);
    props.add(DEFAULT_GRAPH_PROPERTY_KEYS.graphBackgroundColor);

    this.activeRelevantProperties = props;
    this.debug("updateRelevantProperties", {
      count: props.size,
      sample: Array.from(props).slice(0, 20)
    });
  }

  private diffMetadataPropertyKeys(
    previousMetadata: Record<string, unknown>,
    nextMetadata: Record<string, unknown>
  ): string[] {
    const keys = new Set<string>([
      ...Object.keys(previousMetadata ?? {}),
      ...Object.keys(nextMetadata ?? {})
    ]);
    const changed: string[] = [];
    for (const key of keys) {
      const before = previousMetadata?.[key];
      const after = nextMetadata?.[key];
      if (JSON.stringify(before) !== JSON.stringify(after)) {
        changed.push(key);
      }
    }
    return changed;
  }

  private handleRelevantMetadataChange(file: TFile, frontmatter: Record<string, unknown>): void {
    const path = file.path;
    const previousMetadata = this.pendingMetadataDiffSnapshots.get(path)
      ?? this.nodeMetadataCache.get(path)
      ?? {};
    if (JSON.stringify(previousMetadata) === JSON.stringify(frontmatter)) {
      this.pendingMetadataDiffSnapshots.delete(path);
      return;
    }
    const changedProperties = this.diffMetadataPropertyKeys(previousMetadata, frontmatter);
    this.pendingMetadataDiffSnapshots.delete(path);
    this.nodeMetadataCache.set(path, frontmatter);

    try {
      this.graphModel.updateNodeMetadata(path, frontmatter);
      if (!this.graphModel.getNode(path)) {
        this.graphModel.addNode({
          id: path,
          path,
          metadata: frontmatter
        });
      }

      const edges = this.engine.collectSelectedRelationshipEdges(file);
      this.graphModel.updateEdgesForNode(path, edges);

      this.engine.updateNode(path, frontmatter);
      this.engine.updateEdges(path, edges);
      const refreshedVisibleExpansions = this.engine.refreshOuterRelationshipsForSourcePath(
        path,
        changedProperties
      );
      if (!refreshedVisibleExpansions) {
        this.engine.refreshExpandedParentLinksForOrigin(path);
      }

      this.debug("handleRelevantMetadataChange", {
        path,
        edgesCount: edges.length
      });
      this.scheduleNoteTruthReconciliation();
    } catch {
      if (this.debugEnabled) {
        console.warn("Incremental update failed, rebuilding graph");
      }
      this.rebuildGraph();
    }
  }

  private collectFrontmatterLinksByTypeForMetadata(
    file: TFile,
    frontmatter: Record<string, unknown>
  ): Map<string, Set<string>> {
    const byType = new Map<string, Set<string>>();
    const cache = this.app.metadataCache.getFileCache(file);
    const frontmatterLinks = Array.isArray(cache?.frontmatterLinks) ? cache.frontmatterLinks : [];

    if (frontmatterLinks.length > 0) {
      for (const link of frontmatterLinks) {
        const rawKey = String(link.key ?? "").trim();
        const linkText = String(link.link ?? "").trim();
        if (!rawKey || !linkText) continue;
        const target = this.app.metadataCache.getFirstLinkpathDest(linkText, file.path);
        if (!target) continue;
        const baseKey = rawKey.split(/[.[\]]/)[0]?.toLowerCase();
        if (!baseKey) continue;
        if (!byType.has(baseKey)) byType.set(baseKey, new Set<string>());
        byType.get(baseKey)!.add(target.path);
      }
    }

    for (const [key, value] of Object.entries(frontmatter ?? {})) {
      if (key === "position") continue;
      const candidates = extractInternalLinkCandidates(value);
      if (candidates.length === 0) continue;
      const normalizedKey = String(key ?? "").trim().toLowerCase();
      if (!normalizedKey) continue;
      for (const candidate of candidates) {
        const target = this.app.metadataCache.getFirstLinkpathDest(candidate, file.path);
        if (!target) continue;
        if (!byType.has(normalizedKey)) byType.set(normalizedKey, new Set<string>());
        byType.get(normalizedKey)!.add(target.path);
      }
    }

    this.applyActiveLinkTypePropertyAliasesForMetadata(byType);
    return byType;
  }

  private applyActiveLinkTypePropertyAliasesForMetadata(byType: Map<string, Set<string>>): void {
    for (const linkType of this.activeLinkTypes) {
      const primary = String(linkType.property ?? "").trim().toLowerCase();
      const properties = Array.from(new Set([
        primary,
        ...(linkType.properties ?? []).map((item) => String(item ?? "").trim().toLowerCase())
      ].filter(Boolean)));
      if (!primary || properties.length <= 1) continue;
      let primaryTargets = byType.get(primary);
      for (const property of properties) {
        if (property === primary) continue;
        const targets = byType.get(property);
        if (!targets || targets.size === 0) continue;
        if (!primaryTargets) {
          primaryTargets = new Set<string>();
          byType.set(primary, primaryTargets);
        }
        for (const target of targets) {
          primaryTargets.add(target);
        }
      }
    }
  }

  getViewState(): unknown {
    this.syncViewStateModelFromRuntime();
    const boundFilePath = this.file?.path ?? this.filePath ?? null;
    const graphState = {
      file: boundFilePath,
      rootNodes: [...this.viewStateModel.rootNodes],
      activeLinkTypes: [...this.selectedLinkTypes],
      linkTypeConfig: this.cloneLinkTypeConfigState(this.viewStateModel.linkTypeConfig),
      expandedParents: this.expandedParents.map(item => ({ origin: item.origin, linkTypes: { ...item.linkTypes } })),
      graphSettings: {
        ...this.graphSettings,
        layoutId: this.layoutId,
        hideNodesWithoutSelectedLinkTypes: this.hideNodesWithoutSelectedLinkTypes
      }
    };

    // Some hosts expose leaf-style hooks on the view prototype outside the public API.
    const getHostState: unknown = Reflect.get(EditableFileView.prototype, "getViewState", this);
    const hostState: unknown = typeof getHostState === "function" ? getHostState.call(this) : undefined;
    const baseViewState = hostState && typeof hostState === "object" ? hostState : {};
    const inner = "state" in baseViewState ? baseViewState.state : undefined;
    const baseInnerState = inner && typeof inner === "object" ? inner : {};
    const mergedInnerState = {
      ...(boundFilePath ? { file: boundFilePath } : {}),
      ...baseInnerState,
      ...this.serializePresentation(graphState, baseInnerState)
    };
    return {
      ...baseViewState,
      state: {
        ...mergedInnerState,
        ...(this.graphTabMode ? { graphTab: true } : {})
      }
    };
  }

  async setViewState(state: unknown, ...rest: unknown[]): Promise<void> {
    const payload = this.unwrapLeafViewStatePayload(state);
    const setHostState: unknown = Reflect.get(EditableFileView.prototype, "setViewState", this);
    if (typeof setHostState === "function") await setHostState.call(this, state, ...rest);
    this.applyFileBindingFromState(payload);
    this.refreshLeafHeader();

    const cloned = StateManager.cloneState(payload);
    if (this.projectSelection && this.file === this.projectSelection.owner) {
      cloned.activeLinkTypes = this.projectSelection.selected.map(d => d.property);
    }
    this.viewStateModel = cloned;

    this.selectedLinkTypes = this.normalizeStoredLinkTypeArray(cloned.activeLinkTypes ?? []);
    if ((cloned.activeLinkTypes ?? []).length > 0) {
      this.hasRuntimeLinkTypeChanges = true;
    }

    this.linkTypeSemantics = this.buildLinkTypeSemanticsFromConfig(cloned.linkTypeConfig ?? {});
    this.linkTypePhysics = this.buildLinkTypePhysicsFromConfig(cloned.linkTypeConfig ?? {});
    if (Object.keys(cloned.linkTypeConfig ?? {}).length > 0) {
      this.hasRuntimeLinkTypeSemanticChanges = true;
      this.hasRuntimeLinkTypePhysicsChanges = true;
    }

    this.expandedParents = this.normalizeExpandedParentsState(cloned.expandedParents ?? []);

    const nextSettings = cloned.graphSettings ?? {};
    const nextLayoutId = this.normalizeLayoutId(nextSettings.layoutId);
    this.graphSettings = {
      repulsionStrength: Number.isFinite(Number(nextSettings.repulsionStrength))
        ? Number(nextSettings.repulsionStrength)
        : this.graphSettings.repulsionStrength,
      centerStrength: Number.isFinite(Number(nextSettings.centerStrength))
        ? Number(nextSettings.centerStrength)
        : this.graphSettings.centerStrength,
      nodeRadius: Number.isFinite(Number(nextSettings.nodeRadius))
        ? Number(nextSettings.nodeRadius)
        : this.graphSettings.nodeRadius,
      nodeConnectionSizeMultiplier: Number.isFinite(Number(nextSettings.nodeConnectionSizeMultiplier))
        ? Number(nextSettings.nodeConnectionSizeMultiplier)
        : this.graphSettings.nodeConnectionSizeMultiplier,
      nearRestVelocityThreshold: Number.isFinite(Number(nextSettings.nearRestVelocityThreshold))
        ? Number(nextSettings.nearRestVelocityThreshold)
        : this.graphSettings.nearRestVelocityThreshold,
      restVelocityThreshold: Number.isFinite(Number(nextSettings.restVelocityThreshold))
        ? Number(nextSettings.restVelocityThreshold)
        : this.graphSettings.restVelocityThreshold,
      textFadeThreshold: Number.isFinite(Number(nextSettings.textFadeThreshold))
        ? Math.max(0, Math.min(100, Number(nextSettings.textFadeThreshold)))
        : this.graphSettings.textFadeThreshold
    };
    this.layoutId = nextLayoutId;
    if (typeof nextSettings.hideNodesWithoutSelectedLinkTypes === "boolean") {
      this.hideNodesWithoutSelectedLinkTypes = nextSettings.hideNodesWithoutSelectedLinkTypes;
      this.hasRuntimeHideNodesSettingChanges = true;
    }
    if (
      nextSettings.layoutId !== undefined ||
      nextSettings.repulsionStrength !== undefined ||
      nextSettings.centerStrength !== undefined ||
      nextSettings.nodeRadius !== undefined ||
      nextSettings.nodeConnectionSizeMultiplier !== undefined ||
      nextSettings.nearRestVelocityThreshold !== undefined ||
      nextSettings.restVelocityThreshold !== undefined ||
      nextSettings.textFadeThreshold !== undefined
    ) {
      this.hasRuntimeGraphSettingsChanges = true;
    }

    this.updateRelevantProperties();
    if (this.expandedParents.length > 0) {
      this.hasRuntimeExpandedParentChanges = true;
    }

    if (this.initialized) {
      this.engine.setSelectedLinkTypes(this.selectedLinkTypes);
      this.engine.setAllLinkTypeSemantics(this.linkTypeSemantics);
      this.engine.setLinkTypePhysics(this.linkTypePhysics);
      this.engine.refreshGroupStyles();
      this.engine.setSimulationSettings(this.graphSettings);
      this.engine.setLayout(this.layoutId);
      this.engine.setHideNodesWithoutSelectedLinkTypes(this.hideNodesWithoutSelectedLinkTypes);
      this.replayExpandedParents();
      this.onDataUpdated();
    }
  }

  private unwrapLeafViewStatePayload(state: unknown): unknown {
    if (!state || typeof state !== "object") return state;
    const obj = state as Record<string, unknown>;
    if (obj.state && typeof obj.state === "object") {
      return obj.state;
    }
    return state;
  }

  private applyFileBindingFromState(state: unknown): void {
    if (!state || typeof state !== "object") return;
    const obj = state as Record<string, unknown>;
    const filePath = String(obj.file ?? obj.filePath ?? "").trim();
    if (!filePath) return;
    const abstractFile = this.app.vault.getAbstractFileByPath(filePath);
    if (abstractFile instanceof TFile) {
      this.file = abstractFile;
      this.filePath = abstractFile.path;
    }
  }

  private refreshLeafHeader(): void {
    const leaf = this.leaf as unknown as { updateHeader?: () => void };
    if (typeof leaf.updateHeader === "function") {
      leaf.updateHeader();
    }
  }

  private buildNodeLabels(entries: Array<Record<string, unknown>>): Map<string, string> {
    const labels = new Map<string, string>();
    const labelPropId = this.getPropertyId("labelProp");

    for (const entry of entries) {
      const file = entry?.file as TFile | undefined;
      if (!file) continue;

      let label = file.basename ?? file.name;
      if (labelPropId && typeof entry?.getValue === "function") {
        const value = entry.getValue(labelPropId);
        const text = value?.toString?.().trim?.() ?? "";
        if (text.length > 0) {
          label = text;
        }
      }

      labels.set(file.path, label);
    }

    return labels;
  }

  private buildNodeLabelsFromFiles(files: TFile[]): Map<string, string> {
    const labels = new Map<string, string>();
    for (const file of files) {
      labels.set(file.path, file.basename ?? file.name);
    }
    return labels;
  }

  private resolveRootNodeFiles(): TFile[] {
    const files: TFile[] = [];
    const seen = new Set<string>();

    for (const origin of this.viewStateModel.rootNodes ?? []) {
      const normalizedOrigin = String(origin ?? "").trim();
      if (!normalizedOrigin) continue;
      const file = this.app.metadataCache.getFirstLinkpathDest(normalizedOrigin, "");
      if (!(file instanceof TFile)) continue;
      if (seen.has(file.path)) continue;
      seen.add(file.path);
      files.push(file);
    }

    return files;
  }

  private toRootNodeLinkpath(file: TFile): string {
    const path = String(file?.path ?? "").trim();
    if (!path) return "";
    return path.replace(/\.md$/i, "");
  }

  private toRootNodeWikiLink(file: TFile): string {
    const linkpath = this.toRootNodeLinkpath(file);
    return linkpath ? `[[${linkpath}]]` : "";
  }

  private selectBestLinkTypeSource(entries: Array<Record<string, unknown>>): {
    source: string;
    files: TFile[];
    candidateCounts: Record<string, number>;
  } {
    return {
      source: "rootNodes",
      files: this.resolveRootNodeFiles(),
      candidateCounts: {
        rootNodes: this.viewStateModel.rootNodes.length
      }
    };
  }

  private extractFilesFromUnknown(raw: unknown): TFile[] {
    const items = this.toListLike(raw);
    if (!items) return [];
    const out: TFile[] = [];
    const seen = new Set<string>();

    for (const item of items) {
      let maybeFile: unknown = item;
      if (item && typeof item === "object" && "file" in (item as Record<string, unknown>)) {
        maybeFile = (item as Record<string, unknown>).file;
      }

      if (!maybeFile || typeof maybeFile !== "object") continue;
      const path = String((maybeFile as Record<string, unknown>).path ?? "").trim();
      if (!path || seen.has(path)) continue;
      const resolved = this.app.vault.getAbstractFileByPath(path);
      if (!(resolved instanceof TFile)) continue;
      seen.add(path);
      out.push(resolved);
    }

    return out;
  }

  private mergeFilesByPath(...groups: TFile[][]): TFile[] {
    const out: TFile[] = [];
    const seen = new Set<string>();

    for (const group of groups) {
      for (const file of group) {
        const path = String(file?.path ?? "").trim();
        if (!path || seen.has(path)) continue;
        seen.add(path);
        out.push(file);
      }
    }

    return out;
  }

  private toListLike(raw: unknown): unknown[] | null {
    if (raw == null) return null;
    if (Array.isArray(raw)) return raw;

    if (raw instanceof Set) {
      return Array.from(raw.values());
    }
    if (raw instanceof Map) {
      return Array.from(raw.values());
    }

    if (typeof raw === "object") {
      const maybeObj = raw as Record<string, unknown>;

      const toArray = maybeObj.toArray;
      if (typeof toArray === "function") {
        try {
          const arr = (toArray as () => unknown).call(raw);
          if (Array.isArray(arr)) return arr;
        } catch {
          // ignore
        }
      }

      const values = maybeObj.values;
      if (typeof values === "function") {
        try {
          const iterator = (values as () => unknown).call(raw);
          if (iterator && typeof iterator === "object" && Symbol.iterator in (iterator as object)) {
            return Array.from(iterator as Iterable<unknown>);
          }
        } catch {
          // ignore
        }
      }

      if (Symbol.iterator in maybeObj && typeof maybeObj[Symbol.iterator] === "function") {
        try {
          return Array.from(raw as Iterable<unknown>);
        } catch {
          // ignore
        }
      }

      const length = Number((maybeObj as Record<string, unknown>).length);
      if (Number.isFinite(length) && length > 0) {
        const list: unknown[] = [];
        for (let i = 0; i < Math.min(length, 100000); i++) {
          if (!(i in maybeObj)) continue;
          list.push((maybeObj as Record<number, unknown>)[i]);
        }
        if (list.length > 0) return list;
      }
    }

    return null;
  }

  private collectDeepFileArrayCandidates(
    path: string,
    value: unknown,
    out: Map<string, TFile[]>,
    visited: WeakSet<object>,
    depth: number
  ) {
    if (depth > 10) return;
    if (value == null) return;

    const listLike = this.toListLike(value);
    if (listLike) {
      const files = this.extractFilesFromUnknown(listLike);
      if (files.length > 0) {
        out.set(path, files);
      }

      const maxInspect = Math.min(listLike.length, 200);
      for (let i = 0; i < maxInspect; i++) {
        this.collectDeepFileArrayCandidates(`${path}[${i}]`, listLike[i], out, visited, depth + 1);
      }
    }

    if (typeof value !== "object") return;
    if (visited.has(value as object)) return;
    visited.add(value as object);

    for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
      this.collectDeepFileArrayCandidates(`${path}.${key}`, nested, out, visited, depth + 1);
    }
  }

  private getPropertyId(optionKey: string): unknown | null {
    const raw = this.config?.get(optionKey);
    const key = String(raw ?? "").trim();
    if (!key) return null;

    try {
      return parseGraphPropertyId(key);
    } catch {
      return null;
    }
  }

  private readStoredLinkTypes(): string[] {
    const raw = StateManager.cloneState(this.readAllPersistedGraphState()).activeLinkTypes;
    return this.normalizeStoredLinkTypeArray(raw);
  }

  private normalizeStoredLinkTypeArray(raw: unknown): string[] {
    const result = new Set<string>();
    this.collectStringValues(raw, result, new Set<unknown>());
    const list = Array.from(result);
    this.debug("readStoredLinkTypes", {
      result: list
    });
    return list;
  }

  private refreshGroupingMetadataCache(files: TFile[]): void {
    const next = new Map<string, Record<string, unknown>>();
    for (const file of files) next.set(file.path, this.readNodeMetadataForGrouping(file));

    this.nodeMetadataCache = next;
    this.pendingMetadataDiffSnapshots.clear();
  }

  private refreshNodeLinkCache(files: TFile[]): void {
    const next = new Map<string, string[]>();
    for (const file of files) {
      next.set(file.path, this.extractNodeLinks(file));
    }
    this.nodeLinkCache = next;
  }

  private findNearestActiveLinkedVisibleNode(
    activePathRaw: string,
    candidates: ActiveLinkedVisibleNodeCandidate[]
  ): string | null {
    if (!this.nearestActiveLinkedNodeIndicatorEnabled) return null;
    const activePath = String(activePathRaw ?? "").trim();
    if (!activePath || !Array.isArray(candidates) || candidates.length === 0) return null;
    const visibleCandidatesByPath = new Map<string, Array<{ candidate: ActiveLinkedVisibleNodeCandidate; index: number }>>();
    candidates.forEach((candidate, index) => {
      const candidatePath = String(candidate.path ?? "").trim();
      const candidateId = String(candidate.id ?? "").trim();
      if (!candidatePath || !candidateId || candidatePath === activePath) return;
      const list = visibleCandidatesByPath.get(candidatePath) ?? [];
      list.push({ candidate, index });
      visibleCandidatesByPath.set(candidatePath, list);
    });
    if (visibleCandidatesByPath.size === 0) return null;

    const maxHops = Math.max(1, Math.min(32, Math.round(Number(this.nearestActiveLinkedNodeMaxHops) || 8)));
    const maxVisited = Math.max(50, Math.min(10000, Math.round(Number(this.nearestActiveLinkedNodeMaxVisited) || 1000)));
    const visited = new Set<string>([activePath]);
    const queue: Array<{ path: string; depth: number }> = [{ path: activePath, depth: 0 }];
    let cursor = 0;
    let bestDepth = Number.POSITIVE_INFINITY;
    const scored: Array<{ candidate: ActiveLinkedVisibleNodeCandidate; score: number[] }> = [];
    const incomingLinksByTarget = this.buildIncomingLinksByTarget();

    while (cursor < queue.length && visited.size <= maxVisited) {
      const current = queue[cursor++];
      if (current.depth >= bestDepth || current.depth >= maxHops) continue;
      const nextDepth = current.depth + 1;
      const neighbors = this.getLinkedNeighborPaths(current.path, incomingLinksByTarget);
      for (const neighbor of neighbors) {
        if (visited.has(neighbor)) continue;
        visited.add(neighbor);
        const visibleMatches = visibleCandidatesByPath.get(neighbor);
        if (visibleMatches?.length) {
          bestDepth = nextDepth;
          for (const { candidate, index } of visibleMatches) {
            scored.push({
              candidate,
              score: [
                nextDepth,
                candidate.isCore ? 0 : 1,
                Math.max(0, Number(candidate.depth ?? 0)),
                index
              ]
            });
          }
          continue;
        }
        if (nextDepth < maxHops && visited.size < maxVisited) {
          queue.push({ path: neighbor, depth: nextDepth });
        }
      }
    }
    scored.sort((a, b) => {
      for (let i = 0; i < a.score.length; i++) {
        const diff = a.score[i] - b.score[i];
        if (diff !== 0) return diff;
      }
      return 0;
    });
    return scored[0]?.candidate.id ?? null;
  }

  private getLinkedNeighborPaths(pathRaw: string, incomingLinksByTarget: Map<string, string[]>): string[] {
    const path = String(pathRaw ?? "").trim();
    if (!path) return [];
    const out = new Set<string>();
    for (const target of this.getRootNodePropertyNeighborPaths(path)) {
      if (target !== path) out.add(target);
    }
    for (const target of this.getOutgoingLinkPaths(path)) {
      if (target !== path) out.add(target);
    }
    for (const source of incomingLinksByTarget.get(path) ?? []) {
      if (source !== path) out.add(source);
    }
    return Array.from(out);
  }

  private getRootNodePropertyNeighborPaths(pathRaw: string): string[] {
    const path = String(pathRaw ?? "").trim();
    if (!path) return [];
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) return [];
    const cache = this.app.metadataCache.getFileCache(file);
    const frontmatter = (cache?.frontmatter ?? {}) as Record<string, unknown>;
    const propertyNames = this.getRootNodePropertyNamesForFrontmatter(frontmatter);
    if (propertyNames.length === 0) return [];

    const out: string[] = [];
    const seen = new Set<string>();
    const add = (targetPath: string): void => {
      const normalized = String(targetPath ?? "").trim();
      if (!normalized || normalized === path || seen.has(normalized)) return;
      seen.add(normalized);
      out.push(normalized);
    };
    const frontmatterByType = this.collectFrontmatterLinksByTypeForMetadata(file, frontmatter);
    for (const propertyName of propertyNames) {
      const property = String(propertyName ?? "").trim();
      if (!property) continue;
      if (property.toLowerCase() === NONE_LINK_TYPE.toLowerCase()) {
        for (const bodyLink of this.resolveBodyLinkFiles(file)) {
          add(bodyLink.path);
        }
        continue;
      }
      const normalizedProperty = property.toLowerCase();
      for (const targetPath of frontmatterByType.get(normalizedProperty) ?? []) {
        add(targetPath);
      }
    }
    return out;
  }

  private getRootNodePropertyNamesForFrontmatter(frontmatter: Record<string, unknown>): string[] {
    return resolveEffectiveRootProperties(frontmatter, this.graphPropertyKeys, this.defaultRootNodeProperties).propertyNames;
  }

  private getOutgoingLinkPaths(pathRaw: string): string[] {
    const path = String(pathRaw ?? "").trim();
    if (!path) return [];
    const resolvedLinks = (this.app.metadataCache as unknown as { resolvedLinks?: Record<string, Record<string, number>> }).resolvedLinks;
    const resolved = resolvedLinks?.[path];
    if (resolved && typeof resolved === "object") {
      return Object.keys(resolved).filter(Boolean);
    }
    const file = this.app.vault.getAbstractFileByPath(path);
    return file instanceof TFile ? this.getCachedNodeLinks(file) : [];
  }

  private buildIncomingLinksByTarget(): Map<string, string[]> {
    const out = new Map<string, string[]>();
    const resolvedLinks = (this.app.metadataCache as unknown as { resolvedLinks?: Record<string, Record<string, number>> }).resolvedLinks;
    if (!resolvedLinks || typeof resolvedLinks !== "object") return out;
    for (const [source, targets] of Object.entries(resolvedLinks)) {
      if (!source || !targets || typeof targets !== "object") continue;
      for (const target of Object.keys(targets)) {
        if (!target) continue;
        const incoming = out.get(target) ?? [];
        incoming.push(source);
        out.set(target, incoming);
      }
    }
    return out;
  }

  private getCachedNodeLinks(file: TFile): string[] {
    const existing = this.nodeLinkCache.get(file.path);
    if (existing) return existing;
    const links = this.extractNodeLinks(file);
    this.nodeLinkCache.set(file.path, links);
    return links;
  }

  private extractNodeLinks(file: TFile): string[] {
    const cache = this.app.metadataCache.getFileCache(file);
    const links = Array.isArray(cache?.links) ? cache.links : [];
    const frontmatterLinks = Array.isArray(cache?.frontmatterLinks) ? cache.frontmatterLinks : [];
    const out: string[] = [];
    for (const link of links) {
      const target = this.app.metadataCache.getFirstLinkpathDest(link.link, file.path);
      if (!target) continue;
      out.push(target.path);
    }
    for (const link of frontmatterLinks) {
      const linkText = String(link.link ?? "").trim();
      if (!linkText) continue;
      const target = this.app.metadataCache.getFirstLinkpathDest(linkText, file.path);
      if (!target) continue;
      out.push(target.path);
    }
    return out;
  }

  private readNodeMetadataForGrouping(file: TFile): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    const cache = this.app.metadataCache.getFileCache(file);
    const frontmatter = cache?.frontmatter;
    if (frontmatter && typeof frontmatter === "object") {
      for (const [key, value] of Object.entries(frontmatter)) {
        if (key === "position") continue;
        out[key] = value;
      }
    }
    return out;
  }

  private evaluateGrouping(nodePath: string): string | null {
    return this.evaluateGroupingStyle(nodePath)?.color ?? null;
  }

  private evaluateGroupingStyle(nodePath: string): { color?: string; icon?: string; iconSourcePath?: string } | null {
    const normalizedPath = String(nodePath ?? "").trim();
    if (!normalizedPath) return null;
    let metadata = this.nodeMetadataCache.get(normalizedPath);
    if (!metadata) {
      const abstractFile = this.app.vault.getAbstractFileByPath(normalizedPath);
      if (abstractFile instanceof TFile) {
        metadata = this.readNodeMetadataForGrouping(abstractFile);
        this.nodeMetadataCache.set(normalizedPath, metadata);
      }
    }
    if (!metadata) return null;

    return evaluateStyle(this.groupingRules, metadata);
  }

  private readAllPersistedGraphState(): unknown {
    const raw = this.readLocalStorageValue("graphState") ?? this.config?.get("graphState");
    if (raw && typeof raw === "object") {
      return raw;
    }
    return {
      rootNodes: this.readLocalStorageValue("rootNodes") ?? [],
      linkTypeFilter: this.readLocalStorageValue("linkTypeFilter") ?? this.config?.get("linkTypeFilter"),
      linkTypeSemantics: this.readLocalStorageValue("linkTypeSemantics") ?? this.config?.get("linkTypeSemantics"),
      linkTypePhysics: this.readLocalStorageValue("linkTypePhysics") ?? this.config?.get("linkTypePhysics"),
      expandedParents: this.readLocalStorageValue("expandedParents") ?? this.config?.get("expandedParents"),
      graphSettings: this.config?.get("graphSettings"),
      layoutId: this.config?.get("layoutId"),
      repulsionStrength: this.config?.get("repulsionStrength"),
      centerStrength: this.config?.get("centerStrength"),
      nodeRadius: this.config?.get("nodeRadius"),
      nodeConnectionSizeMultiplier: this.config?.get("nodeConnectionSizeMultiplier"),
      nearRestVelocityThreshold: this.config?.get("nearRestVelocityThreshold"),
      restVelocityThreshold: this.config?.get("restVelocityThreshold"),
      textFadeThreshold: this.config?.get("textFadeThreshold"),
      hideNodesWithoutSelectedLinkTypes: this.config?.get("hideNodesWithoutSelectedLinkTypes")
    };
  }

  private buildLinkTypeSemanticsFromConfig(
    config: GraphViewState["linkTypeConfig"]
  ): Record<string, "link" | "parent"> {
    const out: Record<string, "link" | "parent"> = {};
    for (const [type, entry] of Object.entries(config ?? {})) {
      const normalizedType = String(type ?? "").trim();
      if (!normalizedType) continue;
      out[normalizedType] = entry?.semantic === "parent" ? "parent" : "link";
    }
    return out;
  }

  private buildLinkTypePhysicsFromConfig(
    config: GraphViewState["linkTypeConfig"]
  ): Record<string, LinkTypePhysicsConfig> {
    const out: Record<string, LinkTypePhysicsConfig> = {};
    for (const [type, entry] of Object.entries(config ?? {})) {
      const normalizedType = String(type ?? "").trim();
      if (!normalizedType) continue;
      if (!entry?.physics) continue;
      const strength = Number(entry.physics.strength);
      const distance = Number(entry.physics.distance);
      const patch: LinkTypePhysicsConfig = {};
      if (Number.isFinite(strength)) patch.strength = strength;
      if (Number.isFinite(distance)) patch.preferredDistance = distance;
      if (patch.strength !== undefined || patch.preferredDistance !== undefined) {
        out[normalizedType] = patch;
      }
    }
    return out;
  }

  private syncLinkTypeConfigFromLegacyMaps(): void {
    const next = this.cloneLinkTypeConfigState(this.viewStateModel.linkTypeConfig);

    for (const [type, role] of Object.entries(this.linkTypeSemantics)) {
      const normalizedType = String(type ?? "").trim();
      if (!normalizedType) continue;
      next[normalizedType] = {
        ...(next[normalizedType] ?? { semantic: "normal" }),
        semantic: role === "parent" ? "parent" : "normal"
      };
    }

    for (const [type, physics] of Object.entries(this.linkTypePhysics)) {
      const normalizedType = String(type ?? "").trim();
      if (!normalizedType) continue;
      const strength = Number(physics?.strength);
      const distance = Number(physics?.preferredDistance);
      if (!Number.isFinite(strength) && !Number.isFinite(distance)) continue;
      const existing = next[normalizedType] ?? { semantic: "normal" as const };
      next[normalizedType] = {
        ...existing,
        physics: {
          strength: Number.isFinite(strength) ? strength : (existing.physics?.strength ?? 0),
          distance: Number.isFinite(distance) ? distance : (existing.physics?.distance ?? 0)
        }
      };
    }

    this.viewStateModel = {
      ...this.viewStateModel,
      linkTypeConfig: next
    };
  }

  private cloneLinkTypeConfigState(
    config: GraphViewState["linkTypeConfig"]
  ): GraphViewState["linkTypeConfig"] {
    const out: GraphViewState["linkTypeConfig"] = {};
    for (const [type, entry] of Object.entries(config ?? {})) {
      const normalizedType = String(type ?? "").trim();
      if (!normalizedType || !entry) continue;
      out[normalizedType] = {
        semantic: entry.semantic === "parent" ? "parent" : "normal",
        ...(entry.physics ? { physics: { ...entry.physics } } : {})
      };
    }
    return out;
  }

  private syncViewStateModelFromRuntime(): void {
    this.syncLinkTypeConfigFromLegacyMaps();
    this.viewStateModel = {
      ...this.viewStateModel,
      activeLinkTypes: [...this.selectedLinkTypes],
      expandedParents: this.expandedParents.map((e) => ({ origin: e.origin, linkTypes: { ...e.linkTypes } })),
      graphSettings: {
        ...this.graphSettings,
        layoutId: this.layoutId,
        hideNodesWithoutSelectedLinkTypes: this.hideNodesWithoutSelectedLinkTypes
      }
    };
  }

  private normalizeLinkTypeSemanticsRecord(raw: unknown): Record<string, "link" | "parent"> {
    const out: Record<string, "link" | "parent"> = {};
    if (!raw || typeof raw !== "object") {
      return out;
    }

    for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
      const type = String(key ?? "").trim();
      if (!type) continue;
      const role = value === "parent" ? "parent" : "link";
      if (role === "parent") {
        out[type] = role;
      }
    }

    return out;
  }

  private normalizeLinkTypePhysicsRecord(raw: unknown): Record<string, LinkTypePhysicsConfig> {
    const out: Record<string, LinkTypePhysicsConfig> = {};
    if (!raw || typeof raw !== "object") {
      return out;
    }

    for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
      const type = String(key ?? "").trim();
      if (!type) continue;
      if (!value || typeof value !== "object") continue;

      const obj = value as Record<string, unknown>;
      const preferredDistance = Number(obj.preferredDistance);
      const strength = Number(obj.strength);
      const normalized: LinkTypePhysicsConfig = {};
      if (Number.isFinite(preferredDistance)) {
        normalized.preferredDistance = preferredDistance;
      }
      if (Number.isFinite(strength)) {
        normalized.strength = strength;
      }

      if (
        Number.isFinite(normalized.preferredDistance) ||
        Number.isFinite(normalized.strength)
      ) {
        out[type] = normalized;
      }
    }

    return out;
  }

  private normalizeExpandedParentsState(
    raw: unknown
  ): ExpandedNodeState[] {
    if (!Array.isArray(raw)) return [];

    const byOrigin = new Map<string, Record<string, boolean>>();

    for (const item of raw) {
      if (!item || typeof item !== "object") continue;
      const origin = String((item as Record<string, unknown>).origin ?? "").trim();
      if (!origin) continue;

      const obj = item as Record<string, unknown>;
      const current = byOrigin.get(origin) ?? {};

      if ("linkType" in obj) {
        const linkType = String(obj.linkType ?? "").trim();
        if (!linkType) continue;
        const isVisibleRaw = obj.isVisible;
        const isVisible = typeof isVisibleRaw === "boolean" ? isVisibleRaw : true;
        current[linkType] = Boolean(current[linkType]) || isVisible;
        byOrigin.set(origin, current);
        continue;
      }

      const rawLinkTypes = (obj.linkTypes && typeof obj.linkTypes === "object")
        ? (obj.linkTypes as Record<string, unknown>)
        : {};
      for (const [rawType, rawVisible] of Object.entries(rawLinkTypes)) {
        const linkType = String(rawType ?? "").trim();
        if (!linkType) continue;
        current[linkType] = Boolean(current[linkType]) || Boolean(rawVisible);
      }
      if (Object.keys(current).length > 0) {
        byOrigin.set(origin, current);
      }
    }

    return Array.from(byOrigin.entries())
      .map(([origin, linkTypes]) => ({ origin, linkTypes: { ...linkTypes } }))
      .sort((a, b) => a.origin.localeCompare(b.origin));
  }

  private setExpandedParentVisibility(origin: string, linkType: string, isVisible: boolean): void {
    const normalizedOrigin = String(origin ?? "").trim();
    const normalizedLinkType = String(linkType ?? "").trim();
    if (!normalizedOrigin || !normalizedLinkType) return;

    let changed = false;
    const next = this.expandedParents.map((item) => {
      if (item.origin !== normalizedOrigin) return item;
      const currentVisible = Boolean(item.linkTypes?.[normalizedLinkType]);
      if (currentVisible === isVisible) return item;
      changed = true;
      return {
        origin: item.origin,
        linkTypes: {
          ...(item.linkTypes ?? {}),
          [normalizedLinkType]: isVisible
        }
      };
    });

    if (!next.some((item) => item.origin === normalizedOrigin)) {
      next.push({
        origin: normalizedOrigin,
        linkTypes: {
          [normalizedLinkType]: isVisible
        }
      });
      changed = true;
    }

    if (!changed) return;
    this.expandedParents = this.normalizeExpandedParentsState(next);
    this.viewStateModel = { ...this.viewStateModel, expandedParents: this.expandedParents.map((e) => ({ origin: e.origin, linkTypes: { ...e.linkTypes } })) };
    this.updateRelevantProperties();
    this.hasRuntimeExpandedParentChanges = true;
    this.persistStateToLocalStorage();
  }

  private removeExpandedParentMemory(origin: string, linkType: string): void {
    const normalizedOrigin = String(origin ?? "").trim();
    const normalizedLinkType = String(linkType ?? "").trim();
    if (!normalizedOrigin || !normalizedLinkType) return;

    let changed = false;
    const next = this.expandedParents
      .map((item) => {
        if (item.origin !== normalizedOrigin) return item;
        if (!(normalizedLinkType in (item.linkTypes ?? {}))) return item;
        const linkTypes = { ...(item.linkTypes ?? {}) };
        delete linkTypes[normalizedLinkType];
        changed = true;
        return { origin: item.origin, linkTypes };
      })
      .filter((item) => Object.keys(item.linkTypes ?? {}).length > 0);

    if (!changed) return;
    this.expandedParents = this.normalizeExpandedParentsState(next);
    this.viewStateModel = { ...this.viewStateModel, expandedParents: this.expandedParents.map((e) => ({ origin: e.origin, linkTypes: { ...e.linkTypes } })) };
    this.updateRelevantProperties();
    this.hasRuntimeExpandedParentChanges = true;
    this.persistStateToLocalStorage();
  }

  private removeExpandedParentMemoryEntries(entries: Array<{ origin: string; linkType: string }>): void {
    const toRemove = new Set(
      entries.map((item) => `${String(item.origin ?? "").trim()}::${String(item.linkType ?? "").trim()}`)
    );
    if (toRemove.size === 0) return;

    let changed = false;
    const next = this.expandedParents
      .map((item) => {
        const linkTypes: Record<string, boolean> = {};
        for (const [type, visible] of Object.entries(item.linkTypes ?? {})) {
          if (toRemove.has(`${item.origin}::${type}`)) {
            changed = true;
            continue;
          }
          linkTypes[type] = Boolean(visible);
        }
        return { origin: item.origin, linkTypes };
      })
      .filter((item) => Object.keys(item.linkTypes).length > 0);
    if (!changed) return;
    this.expandedParents = this.normalizeExpandedParentsState(next);
    this.viewStateModel = { ...this.viewStateModel, expandedParents: this.expandedParents.map((e) => ({ origin: e.origin, linkTypes: { ...e.linkTypes } })) };
    this.updateRelevantProperties();
    this.hasRuntimeExpandedParentChanges = true;
    this.persistStateToLocalStorage();
  }

  private isExpandedParent(origin: string, linkType: string): boolean {
    const normalizedOrigin = String(origin ?? "").trim();
    const normalizedLinkType = String(linkType ?? "").trim();
    if (!normalizedOrigin || !normalizedLinkType) return false;
    const nodeExpansion = this.expandedParents.find(item => item.origin === normalizedOrigin);
    return Boolean(nodeExpansion?.linkTypes?.[normalizedLinkType]);
  }

  private restoreSubtreeExpansion(origin: string, linkType: string, visited = new Set<string>()): boolean {
    const normalizedOrigin = String(origin ?? "").trim();
    const normalizedLinkType = String(linkType ?? "").trim();
    if (!normalizedOrigin || !normalizedLinkType) return false;

    const key = `${normalizedOrigin}::${normalizedLinkType}`;
    if (visited.has(key)) return true;
    visited.add(key);

    if (!this.engine.hasNode(normalizedOrigin)) {
      // The node can be temporarily hidden when an ancestor expansion is collapsed.
      // Keep persisted subtree memory so it can be restored once the ancestor is expanded again.
      return false;
    }

    const expanded = this.engine.expandParentLinks(normalizedOrigin, normalizedLinkType);
    if (!expanded) {
      // Keep memory on replay failure; explicit user collapse is handled by setExpandedParentVisibility(false).
      return false;
    }

    const childTargets = this.engine.getParentLinkTargets(normalizedOrigin, normalizedLinkType);
    for (const childOrigin of childTargets) {
      const childEntries = this.flattenExpandedParents(this.expandedParents).filter(item =>
        item.origin === childOrigin && item.isVisible
      );
      for (const childEntry of childEntries) {
        this.restoreSubtreeExpansion(childEntry.origin, childEntry.linkType, visited);
      }
    }

    return true;
  }

  private replayExpandedParents(): void {
    if (!this.initialized) return;
    if (this.expandedParents.length === 0) return;

    const next = this.normalizeExpandedParentsState(this.expandedParents);
    const beforeSig = this.buildExpandedParentsSignature(this.expandedParents);
    this.expandedParents = next;
    this.viewStateModel = { ...this.viewStateModel, expandedParents: this.expandedParents.map((e) => ({ origin: e.origin, linkTypes: { ...e.linkTypes } })) };
    this.updateRelevantProperties();

    const visibleEntries = this.flattenExpandedParents(this.expandedParents).filter(item => item.isVisible);
    const visibleSet = new Set(visibleEntries.map(item => `${item.origin}::${item.linkType}`));
    const childOriginSet = new Set<string>(visibleEntries.map(item => item.origin));

    for (const item of visibleEntries) {
      const hasVisibleParentInMemory = this.flattenExpandedParents(this.expandedParents).some(parentEntry => {
        if (!parentEntry.isVisible) return false;
        if (parentEntry.origin === item.origin && parentEntry.linkType === item.linkType) return false;
        const targets = this.engine.getParentLinkTargets(parentEntry.origin, parentEntry.linkType);
        return targets.includes(item.origin);
      });

      if (hasVisibleParentInMemory) continue;
      this.restoreSubtreeExpansion(item.origin, item.linkType);
    }

    // Clean visible entries whose origins no longer exist in the rendered graph and are not reachable as child origins.
    for (const item of visibleEntries) {
      if (this.engine.hasNode(item.origin)) continue;
      if (childOriginSet.has(item.origin)) continue;
      visibleSet.delete(`${item.origin}::${item.linkType}`);
      this.removeExpandedParentMemory(item.origin, item.linkType);
    }

    const afterSig = this.buildExpandedParentsSignature(this.expandedParents);
    if (beforeSig !== afterSig) {
      this.hasRuntimeExpandedParentChanges = true;
      this.persistStateToLocalStorage();
      this.persistExpandedParentsToConfig();
    }
  }

  private replayPersistedBadgeExpansions(alreadyOpen = new Set<string>()): void {
    if (!this.graphState) return;
    const expandedEntries = this.graphState.listExpandedGraphEntries();
    const pending = expandedEntries.map((e) => ({
      sourceNodeId: e.sourceNodeId,
      sourcePath: e.sourcePath,
      linkType: e.linkType,
      id: e.id
    }));

    // Source-driven replay: as parent badges expand, their child sources become visible on later passes.
    let remaining = pending;
    const maxPasses = Math.max(1, pending.length);
    const replayed = new Set<string>();
    for (let pass = 0; pass < maxPasses && remaining.length > 0; pass++) {
      let progressed = false;
      const nextRemaining: typeof pending = [];
      for (const item of remaining) {
        const sourceNodeId = String(item.sourceNodeId ?? "").trim();
        const sourcePath = String(item.sourcePath ?? "").trim();
        const linkType = String(item.linkType ?? "").trim();
        const runtimeSourceNodeId = this.engine.hasNode(sourceNodeId)
          ? sourceNodeId
          : sourceNodeId.startsWith("__o3dup__::") ? undefined : this.engine.uniqueOuterSource(sourcePath);
        if (!runtimeSourceNodeId) {
          nextRemaining.push(item);
          continue;
        }
        const replayKey = `${runtimeSourceNodeId}::${linkType}`;
        if (replayed.has(replayKey) || alreadyOpen.has(replayKey)) continue;
        const activeLinkType = this.activeLinkTypes.find((candidate) =>
          String(candidate.property ?? "").trim().toLowerCase() === linkType.toLowerCase()
        );
        if (activeLinkType?.semantic === "parent") {
          const expanded = this.engine.expandParentLinks(runtimeSourceNodeId, linkType);
          if (!expanded) {
            nextRemaining.push(item);
            continue;
          }
          this.setExpandedParentVisibility(sourcePath, linkType, true);
        } else {
          this.engine.toggleExpansion(sourcePath, linkType, {
            persist: false,
            sourceNodeId: runtimeSourceNodeId
          });
        }
        replayed.add(item.id);
        replayed.add(replayKey);
        progressed = true;
      }
      remaining = nextRemaining;
      if (!progressed) break;
    }
  }

  private collectStringValues(raw: unknown, out: Set<string>, visited: Set<unknown>) {
    if (raw == null) return;
    if (visited.has(raw)) return;
    if (typeof raw === "object") {
      visited.add(raw);
    }

    if (typeof raw === "string") {
      for (const part of raw.split(/[,\n;]+/)) {
        const text = part.trim();
        if (text.length > 0) {
          out.add(text);
        }
      }
      return;
    }

    if (Array.isArray(raw)) {
      for (const item of raw) {
        this.collectStringValues(item, out, visited);
      }
      return;
    }

    if (raw instanceof Set) {
      for (const item of raw.values()) {
        this.collectStringValues(item, out, visited);
      }
      return;
    }

    if (typeof raw === "object") {
      const obj = raw as Record<string, unknown>;

      if (typeof obj.value === "string") {
        const v = obj.value.trim();
        if (v.length > 0) {
          out.add(v);
        }
      }

      for (const [key, value] of Object.entries(obj)) {
        if (typeof value === "boolean" && value) {
          out.add(key);
        }
      }

      if (Array.isArray(obj.selected)) {
        this.collectStringValues(obj.selected, out, visited);
      }
      if (Array.isArray(obj.values)) {
        this.collectStringValues(obj.values, out, visited);
      }
      if (Array.isArray(obj.options)) {
        this.collectStringValues(obj.options, out, visited);
      }
    }
  }

  private flattenExpandedParents(
    expandedParents: ExpandedNodeState[]
  ): Array<{ origin: string; linkType: string; isVisible: boolean }> {
    const out: Array<{ origin: string; linkType: string; isVisible: boolean }> = [];
    for (const entry of expandedParents ?? []) {
      const origin = String(entry?.origin ?? "").trim();
      if (!origin) continue;
      for (const [linkTypeRaw, isVisibleRaw] of Object.entries(entry.linkTypes ?? {})) {
        const linkType = String(linkTypeRaw ?? "").trim();
        if (!linkType) continue;
        out.push({ origin, linkType, isVisible: Boolean(isVisibleRaw) });
      }
    }
    return out;
  }

  private renderError(container: HTMLElement, error: unknown) {
    const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    console.error("[BasesGraphView] runtime error");

    if (!this.errorEl) {
      this.errorEl = container.createDiv();
      setStyle(this.errorEl, "position", "absolute");
      setStyle(this.errorEl, "inset", "8px");
      setStyle(this.errorEl, "zIndex", "10");
      setStyle(this.errorEl, "padding", "10px");
      setStyle(this.errorEl, "border", "1px solid var(--background-modifier-error)");
      setStyle(this.errorEl, "background", "var(--background-primary)");
      setStyle(this.errorEl, "color", "var(--text-error)");
      setStyle(this.errorEl, "fontFamily", "var(--font-monospace)");
      setStyle(this.errorEl, "fontSize", "12px");
      setStyle(this.errorEl, "whiteSpace", "pre-wrap");
      setStyle(this.errorEl, "pointerEvents", "auto");
    }

    this.errorEl.setText(`Graph View error:\n${message}`);
  }

  private normalizeBadgeFarViewThreshold(value: unknown): number {
    const parsed = Number(value);
    return Number.isFinite(parsed)
      ? Math.max(0.1, Math.min(5, parsed))
      : DEFAULT_BADGE_FAR_VIEW_THRESHOLD;
  }

  private hasGraphBadgeFarViewThresholdOverride(): boolean {
    if (!this.file) return false;
    const frontmatter = this.app.metadataCache.getFileCache(this.file)?.frontmatter as Record<string, unknown> | undefined;
    const value = readFrontmatterPropertyByKey(frontmatter, this.graphPropertyKeys, "graphBadgeFarViewThreshold");
    return Number.isFinite(Number(value));
  }

  private readGraphSettingsFromConfig(): GraphSimulationSettings {
    const persistedState = StateManager.cloneState(this.readAllPersistedGraphState());
    const repulsionRaw = this.config?.get("repulsionStrength");
    const gravityRaw = this.config?.get("centerStrength");
    const nodeRadiusRaw = this.config?.get("nodeRadius");
    const nodeConnectionSizeMultiplierRaw = this.config?.get("nodeConnectionSizeMultiplier");
    const nearRestVelocityRaw = this.config?.get("nearRestVelocityThreshold");
    const restVelocityRaw = this.config?.get("restVelocityThreshold");
    const textFadeThresholdRaw = this.config?.get("textFadeThreshold");

    // Backward-compatibility: migrate older object-based key if present.
    const legacyRaw = this.config?.get("graphSettings");
    const legacy = legacyRaw && typeof legacyRaw === "object"
      ? legacyRaw as Record<string, unknown>
      : null;

    const repulsion = Number(
      persistedState.graphSettings?.repulsionStrength
      ?? repulsionRaw
      ?? legacy?.repulsionStrength
      ?? DEFAULT_GRAPH_SETTINGS.repulsionStrength
    );
    const gravity = Number(
      persistedState.graphSettings?.centerStrength
      ?? gravityRaw
      ?? legacy?.centerStrength
      ?? DEFAULT_GRAPH_SETTINGS.centerStrength
    );
    const nodeRadius = Number(
      persistedState.graphSettings?.nodeRadius
      ?? nodeRadiusRaw
      ?? legacy?.nodeRadius
      ?? DEFAULT_GRAPH_SETTINGS.nodeRadius
    );
    const nodeConnectionSizeMultiplier = Number(
      persistedState.graphSettings?.nodeConnectionSizeMultiplier
      ?? nodeConnectionSizeMultiplierRaw
      ?? legacy?.nodeConnectionSizeMultiplier
      ?? DEFAULT_GRAPH_SETTINGS.nodeConnectionSizeMultiplier
    );
    const nearRestVelocityThreshold = Number(
      persistedState.graphSettings?.nearRestVelocityThreshold
      ?? nearRestVelocityRaw
      ?? legacy?.nearRestVelocityThreshold
      ?? DEFAULT_GRAPH_SETTINGS.nearRestVelocityThreshold
    );
    const restVelocityThreshold = Number(
      persistedState.graphSettings?.restVelocityThreshold
      ?? restVelocityRaw
      ?? legacy?.restVelocityThreshold
      ?? DEFAULT_GRAPH_SETTINGS.restVelocityThreshold
    );
    const textFadeThreshold = Number(
      persistedState.graphSettings?.textFadeThreshold
      ?? textFadeThresholdRaw
      ?? legacy?.textFadeThreshold
      ?? DEFAULT_GRAPH_SETTINGS.textFadeThreshold
    );

    return {
      repulsionStrength: Number.isFinite(repulsion) ? repulsion : DEFAULT_GRAPH_SETTINGS.repulsionStrength,
      centerStrength: Number.isFinite(gravity) ? gravity : DEFAULT_GRAPH_SETTINGS.centerStrength,
      nodeRadius: Number.isFinite(nodeRadius) ? nodeRadius : DEFAULT_GRAPH_SETTINGS.nodeRadius,
      nodeConnectionSizeMultiplier: Number.isFinite(nodeConnectionSizeMultiplier)
        ? nodeConnectionSizeMultiplier
        : DEFAULT_GRAPH_SETTINGS.nodeConnectionSizeMultiplier,
      nearRestVelocityThreshold: Number.isFinite(nearRestVelocityThreshold)
        ? nearRestVelocityThreshold
        : DEFAULT_GRAPH_SETTINGS.nearRestVelocityThreshold,
      restVelocityThreshold: Number.isFinite(restVelocityThreshold)
        ? restVelocityThreshold
        : DEFAULT_GRAPH_SETTINGS.restVelocityThreshold,
      textFadeThreshold: Number.isFinite(textFadeThreshold)
        ? Math.max(0, Math.min(100, textFadeThreshold))
        : DEFAULT_GRAPH_SETTINGS.textFadeThreshold
    };
  }

  private readLayoutIdFromConfig(): string {
    const persistedState = StateManager.cloneState(this.readAllPersistedGraphState());
    return this.normalizeLayoutId(persistedState.graphSettings?.layoutId);
  }

  private normalizeLayoutId(layoutId: unknown): string {
    const normalized = String(layoutId ?? "").trim().toLowerCase();
    return normalized || DEFAULT_LAYOUT_ID;
  }

  private getLayoutOptions(): GraphLayoutOption[] {
    return [
      { id: FORCE_GRAPH_LAYOUT_ID, label: "Force layout", enabled: true },
      { id: DIRECTION_GRAPH_LAYOUT_ID, label: "Direction layout", enabled: false }
    ];
  }

  private readNodeDragHoldDurationFromConfig(): number {
    const raw = this.config?.get("nodeDragHoldDurationMs");
    const value = Number(raw);
    if (!Number.isFinite(value)) {
      return Math.max(0, Math.round(this.defaultNodeDragHoldDurationMs));
    }
    return Math.max(0, Math.round(value));
  }

  private readHideNodesWithoutSelectedLinkTypesFromConfig(): boolean {
    const persistedState = StateManager.cloneState(this.readAllPersistedGraphState());
    if (typeof persistedState.graphSettings?.hideNodesWithoutSelectedLinkTypes === "boolean") {
      return persistedState.graphSettings.hideNodesWithoutSelectedLinkTypes;
    }
    const raw = this.config?.get("hideNodesWithoutSelectedLinkTypes");
    if (typeof raw === "boolean") {
      return raw;
    }

    const legacyRaw = this.config?.get("graphSettings");
    if (legacyRaw && typeof legacyRaw === "object") {
      const legacy = legacyRaw as Record<string, unknown>;
      if (typeof legacy.hideNodesWithoutSelectedLinkTypes === "boolean") {
        return legacy.hideNodesWithoutSelectedLinkTypes;
      }
    }

    return false;
  }

  private readNodeLimitFromConfig(): number {
    const resultsLimit = Number(this.config?.get("limit"));
    if (Number.isFinite(resultsLimit)) {
      return Math.max(1, Math.round(resultsLimit));
    }

    const legacyNodeLimit = Number(this.config?.get("nodeLimit"));
    if (Number.isFinite(legacyNodeLimit)) {
      return Math.max(1, Math.round(legacyNodeLimit));
    }

    return Math.max(1, Math.round(this.defaultNodeLimit));
  }

  private migrateLegacyNodeLimitSetting() {
    if (!this.config) return;
    const resultsLimit = Number(this.config.get("limit"));
    if (Number.isFinite(resultsLimit)) return;

    const legacyNodeLimit = Number(this.config.get("nodeLimit"));
    if (!Number.isFinite(legacyNodeLimit)) return;

    this.config.set("limit", Math.max(1, Math.round(legacyNodeLimit)));
  }

  private ensureDefaultResultsLimit() {
    if (!this.config) return;

    const current = Number(this.config.get("limit"));
    const defaultLimit = Math.max(1, Math.round(this.defaultNodeLimit));

    // Only seed the built-in Results limit if the Base View has no explicit value yet.
    if (!Number.isFinite(current)) {
      this.config.set("limit", defaultLimit);
      this.debugSource("ensureDefaultResultsLimit:set", {
        previousLimit: null,
        nextLimit: defaultLimit
      });
    }
  }

  // Keep the destination's raw legacy payload, never a normalized or runtime rule list.
  private serializePresentation(state: Partial<GraphViewState>, previous: unknown) {
    const next: Partial<GraphViewState> = StateManager.serializeState(state);
    delete next.groupingRules;
    if (previous && typeof previous === "object" && "groupingRules" in previous)
      return { ...next, groupingRules: previous.groupingRules };
    return next;
  }

  private persistStateToLocalStorage() {
    const key = this.resolvePersistenceKey();
    this.persistenceKey = key;
    this.syncViewStateModelFromRuntime();

    try {
      saveGraphLocalStorage(this.app, this.storageKey(key, "graphState"), JSON.stringify(this.serializePresentation(this.viewStateModel, this.readLocalStorageValue("graphState"))));

      this.debug("persistStateToLocalStorage", {
        key,
        activeLinkTypes: this.viewStateModel.activeLinkTypes,
        linkTypeConfigKeys: Object.keys(this.viewStateModel.linkTypeConfig ?? {}),
        expandedParentsCount: this.expandedParents.length,
        rootNodesCount: this.viewStateModel.rootNodes.length
      });
    } catch {
      // Ignore vault-scoped storage failures for link-type runtime state.
    }
  }

  private readLocalStorageValue(suffix: string): unknown | null {
    const scopedKey = this.persistenceKey ?? this.resolvePersistenceKey();

    try {
      const raw = loadGraphLocalStorage(this.app, this.storageKey(scopedKey, suffix));
      if (!raw) return null;
      this.debug("readLocalStorageValue:hit", {
        suffix,
        scope: scopedKey
      });
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  private storageKey(scopeKey: string, suffix: string): string {
    return `nosygraph:${scopeKey}:${suffix}`;
  }

  private configStorageKey(): string {
    return this.storageKey(this.resolveViewKey(), "config");
  }

  private loadConfigStore(): void {
    try {
      const raw = loadGraphLocalStorage(this.app, this.configStorageKey());
      if (!raw) {
        this.configData = {};
        return;
      }
      const parsed = JSON.parse(raw);
      this.configData = parsed && typeof parsed === "object"
        ? { ...(parsed as Record<string, unknown>) }
        : {};
    } catch {
      this.configData = {};
    }
  }

  private persistConfigStore(): void {
    try {
      saveGraphLocalStorage(this.app, this.configStorageKey(), JSON.stringify(this.configData));
    } catch {
      // Ignore vault-scoped storage failures for config state.
    }
  }

  private resolvePersistenceKey(): string {
    return this.resolveViewKey();
  }

  private resolveViewKey(): string {
    return BASES_GRAPH_VIEW;
  }

  private persistLinkTypesToConfig(immediate = false) {
    if (!this.config) return;
    this.syncViewStateModelFromRuntime();

    // Writing to base config during active interaction can trigger view refreshes.
    // Keep runtime changes in vault-scoped storage and persist to config only on unload.
    if (!immediate) {
      if (this.linkTypePersistTimer !== null) {
        window.clearTimeout(this.linkTypePersistTimer);
        this.linkTypePersistTimer = null;
      }
      this.debug("persistLinkTypesToConfig:defer-until-unload", {
        signature: this.buildLinkTypeSignature(this.selectedLinkTypes)
      });
      return;
    }

    const signature = this.buildLinkTypeSignature(this.selectedLinkTypes);
    if (signature === this.lastPersistedLinkTypeSignature) {
      this.debug("persistLinkTypesToConfig:skip-unchanged", {
        immediate,
        signature
      });
      return;
    }

    this.config?.set("graphState", this.serializePresentation(this.viewStateModel, this.config?.get("graphState")));
    this.lastPersistedLinkTypeSignature = signature;
    this.debug("persistLinkTypesToConfig:write", {
      immediate,
      signature,
      selectedLinkTypes: this.selectedLinkTypes
    });
  }

  private persistLinkTypeSemanticsToConfig(immediate = false) {
    if (!this.config) return;
    this.syncViewStateModelFromRuntime();

    if (!immediate) {
      return;
    }

    const signature = this.buildLinkTypeConfigSignature(this.viewStateModel.linkTypeConfig);
    if (signature === this.lastPersistedLinkTypeSemanticsSignature) {
      return;
    }

    this.config.set("graphState", this.serializePresentation(this.viewStateModel, this.config?.get("graphState")));
    this.lastPersistedLinkTypeSemanticsSignature = signature;
    this.hasRuntimeLinkTypeSemanticChanges = false;
    this.debug("persistLinkTypeSemanticsToConfig:write", {
      immediate,
      signature,
      linkTypeConfigKeys: Object.keys(this.viewStateModel.linkTypeConfig ?? {})
    });
  }

  private persistLinkTypePhysicsToConfig(immediate = false) {
    if (!this.config) return;
    this.syncViewStateModelFromRuntime();

    if (!immediate) {
      return;
    }

    const signature = this.buildLinkTypeConfigSignature(this.viewStateModel.linkTypeConfig);
    if (signature === this.lastPersistedLinkTypePhysicsSignature) {
      return;
    }

    this.config.set("graphState", this.serializePresentation(this.viewStateModel, this.config?.get("graphState")));
    this.lastPersistedLinkTypePhysicsSignature = signature;
    this.hasRuntimeLinkTypePhysicsChanges = false;
    this.debug("persistLinkTypePhysicsToConfig:write", {
      immediate,
      signature,
      keys: Object.keys(this.viewStateModel.linkTypeConfig ?? {})
    });
  }

  private persistExpandedParentsToConfig(immediate = false) {
    if (!this.config) return;
    this.syncViewStateModelFromRuntime();

    if (!immediate) {
      return;
    }

    const signature = this.buildExpandedParentsSignature(this.expandedParents);
    if (signature === this.lastPersistedExpandedParentsSignature) {
      return;
    }

    this.config.set("graphState", this.serializePresentation(this.viewStateModel, this.config?.get("graphState")));
    this.lastPersistedExpandedParentsSignature = signature;
    this.hasRuntimeExpandedParentChanges = false;
    this.debug("persistExpandedParentsToConfig:write", {
      immediate,
      signature,
      count: this.expandedParents.length
    });
  }

  private persistGraphSettingsToConfig(immediate = false) {
    if (!this.config) return;
    this.syncViewStateModelFromRuntime();

    if (!immediate) {
      // Writing base config during active slider interaction can refresh the view.
      // Keep runtime state and persist only on unload.
      return;
    }

    const graphSignature = this.buildGraphSettingsSignature(this.graphSettings);
    const hideNodesSignature = this.buildHideNodesSignature(this.hideNodesWithoutSelectedLinkTypes);
    if (
      graphSignature === this.lastPersistedGraphSettingsSignature &&
      hideNodesSignature === this.lastPersistedHideNodesSignature
    ) {
      return;
    }

    this.config.set("graphState", this.serializePresentation(this.viewStateModel, this.config?.get("graphState")));
    this.lastPersistedGraphSettingsSignature = graphSignature;
    this.lastPersistedHideNodesSignature = hideNodesSignature;
    this.hasRuntimeGraphSettingsChanges = false;
    this.hasRuntimeHideNodesSettingChanges = false;
    this.debug("persistGraphSettingsToConfig:write", {
      graphSignature,
      hideNodesSignature,
      graphSettings: this.graphSettings,
      hideNodesWithoutSelectedLinkTypes: this.hideNodesWithoutSelectedLinkTypes
    });
  }

  private buildGraphSettingsSignature(settings: GraphSimulationSettings): string {
    return [
      settings.repulsionStrength,
      settings.centerStrength,
      settings.nodeRadius,
      settings.nodeConnectionSizeMultiplier,
      settings.nearRestVelocityThreshold,
      settings.restVelocityThreshold,
      settings.textFadeThreshold,
      this.normalizeLayoutId(this.layoutId)
    ].join("|");
  }

  private buildHideNodesSignature(enabled: boolean): string {
    return enabled ? "1" : "0";
  }

  private buildLinkTypeSignature(types: string[]): string {
    const uniq = new Set<string>();
    for (const type of types) {
      const t = String(type ?? "").trim();
      if (t.length > 0) {
        uniq.add(t);
      }
    }
    return Array.from(uniq).sort((a, b) => a.localeCompare(b)).join("|");
  }

  private buildLinkTypeSemanticsSignature(
    semantics: Record<string, "link" | "parent">
  ): string {
    return Object.entries(this.normalizeLinkTypeSemanticsRecord(semantics))
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([type, role]) => `${type}:${role}`)
      .join("|");
  }

  private buildLinkTypePhysicsSignature(
    physics: Record<string, LinkTypePhysicsConfig>
  ): string {
    return Object.entries(this.normalizeLinkTypePhysicsRecord(physics))
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([type, config]) => [
        type,
        Number.isFinite(config.preferredDistance) ? config.preferredDistance : "",
        Number.isFinite(config.strength) ? config.strength : ""
      ].join(":"))
      .join("|");
  }

  private buildExpandedParentsSignature(
    expandedParents: ExpandedNodeState[]
  ): string {
    return this.flattenExpandedParents(this.normalizeExpandedParentsState(expandedParents))
      .sort((a, b) => `${a.origin}::${a.linkType}`.localeCompare(`${b.origin}::${b.linkType}`))
      .map(item => `${item.origin}::${item.linkType}:${item.isVisible ? "1" : "0"}`)
      .join("|");
  }

  private buildLinkTypeConfigSignature(
    config: GraphViewState["linkTypeConfig"]
  ): string {
    return Object.entries(this.cloneLinkTypeConfigState(config))
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([type, entry]) => [
        type,
        entry.semantic,
        Number.isFinite(Number(entry.physics?.strength)) ? Number(entry.physics?.strength) : "",
        Number.isFinite(Number(entry.physics?.distance)) ? Number(entry.physics?.distance) : ""
      ].join(":"))
      .join("|");
  }

  private tryHydratePersistedState() {
    const key = this.resolvePersistenceKey();
    if (!this.hasHydratedPersistedState && key) {
      this.persistenceKey = key;
    }

    if (this.hasHydratedPersistedState) {
      if (!key && this.persistenceKey) {
        this.debug("tryHydratePersistedState:skip-missing-key", {
          key,
          currentPersistenceKey: this.persistenceKey
        });
        return;
      }
    }

    if (key) {
      this.persistenceKey = key;
    }
    this.debug("tryHydratePersistedState:key-changed", {
      key,
      hasRuntimeLinkTypeChanges: this.hasRuntimeLinkTypeChanges
    });

    const persistedState = StateManager.cloneState(this.readAllPersistedGraphState());
    const persistedSettings = this.readGraphSettingsFromConfig();
    const persistedLayoutId = this.readLayoutIdFromConfig();
    const nodeDragHoldDurationMs = this.readNodeDragHoldDurationFromConfig();
    const hideNodesWithoutSelectedLinkTypes = this.readHideNodesWithoutSelectedLinkTypesFromConfig();
    const nodeLimit = this.readNodeLimitFromConfig();

    if (!this.hasRuntimeLinkTypeChanges) {
      this.selectedLinkTypes = [...persistedState.activeLinkTypes];
      this.viewStateModel = { ...this.viewStateModel, activeLinkTypes: [...this.selectedLinkTypes] };
    }
    if (!this.hasRuntimeLinkTypeSemanticChanges) {
      this.linkTypeSemantics = this.buildLinkTypeSemanticsFromConfig(persistedState.linkTypeConfig);
    }
    if (!this.hasRuntimeLinkTypePhysicsChanges) {
      this.linkTypePhysics = this.buildLinkTypePhysicsFromConfig(persistedState.linkTypeConfig);
    }
    if (!this.hasRuntimeLinkTypeSemanticChanges || !this.hasRuntimeLinkTypePhysicsChanges) {
      this.viewStateModel = {
        ...this.viewStateModel,
        linkTypeConfig: this.cloneLinkTypeConfigState(persistedState.linkTypeConfig)
      };
    }
    if (!this.hasRuntimeExpandedParentChanges) {
      this.expandedParents = this.normalizeExpandedParentsState(persistedState.expandedParents);
      this.viewStateModel = {
        ...this.viewStateModel,
        expandedParents: this.expandedParents.map((e) => ({ origin: e.origin, linkTypes: { ...e.linkTypes } }))
      };
    }
    this.updateRelevantProperties();
    if (!this.hasRuntimeGraphSettingsChanges && !this.isFileMode) {
      this.graphSettings = { ...persistedSettings };
      this.layoutId = this.normalizeLayoutId(persistedLayoutId);
    }

    if (!this.hasRuntimeLinkTypeChanges) {
      this.debug("tryHydratePersistedState:apply-persisted-types", {
        persistedTypes: persistedState.activeLinkTypes
      });
      this.engine.setSelectedLinkTypes(this.selectedLinkTypes);
    } else {
      // Keep interactive state stable when persistence scope changes mid-session.
      this.debug("tryHydratePersistedState:keep-runtime-types", {
        selectedLinkTypes: this.selectedLinkTypes,
        persistedTypes: persistedState.activeLinkTypes
      });
      this.persistStateToLocalStorage();
      this.persistLinkTypesToConfig();
    }
    if (!this.hasRuntimeLinkTypeSemanticChanges) {
      this.engine.setAllLinkTypeSemantics(this.linkTypeSemantics);
    } else {
      this.persistStateToLocalStorage();
      this.persistLinkTypeSemanticsToConfig();
    }
    if (!this.hasRuntimeLinkTypePhysicsChanges) {
      this.engine.setLinkTypePhysics(this.linkTypePhysics);
    } else {
      this.persistStateToLocalStorage();
      this.persistLinkTypePhysicsToConfig();
    }
    if (this.hasRuntimeExpandedParentChanges) {
      this.persistStateToLocalStorage();
      this.persistExpandedParentsToConfig();
    }
    if (!this.hasRuntimeGraphSettingsChanges) {
      this.engine.setSimulationSettings(this.graphSettings);
      this.engine.setLayout(this.layoutId);
    } else {
      // Keep live slider state stable if persistence scope shifts mid-session.
      this.persistGraphSettingsToConfig();
    }
    if (!this.hasRuntimeHideNodesSettingChanges) {
      this.hideNodesWithoutSelectedLinkTypes = hideNodesWithoutSelectedLinkTypes;
      this.engine.setHideNodesWithoutSelectedLinkTypes(this.hideNodesWithoutSelectedLinkTypes);
    } else {
      this.persistGraphSettingsToConfig();
    }
    this.nodeDragHoldDurationMs = nodeDragHoldDurationMs;
    this.nodeLimit = nodeLimit;
    this.engine.setNodeDragHoldDurationMs(this.nodeDragHoldDurationMs);
    this.lastPersistedLinkTypeSemanticsSignature = this.buildLinkTypeConfigSignature(this.viewStateModel.linkTypeConfig);
    this.lastPersistedLinkTypePhysicsSignature = this.buildLinkTypeConfigSignature(this.viewStateModel.linkTypeConfig);
    this.lastPersistedExpandedParentsSignature = this.buildExpandedParentsSignature(this.expandedParents);
    this.lastPersistedGraphSettingsSignature = this.buildGraphSettingsSignature(this.graphSettings);
    this.lastPersistedHideNodesSignature = this.buildHideNodesSignature(this.hideNodesWithoutSelectedLinkTypes);
    this.hasHydratedPersistedState = true;
  }

  private debug(event: string, payload?: Record<string, unknown>) {
    if (!this.debugEnabled) return;
    void event;
    void payload;
  }

  private debugSource(event: string, payload?: Record<string, unknown>) {
    if (!this.sourceDebugEnabled) return;
    void event;
    void payload;
  }
}

/* eslint-enable @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-redundant-type-constituents, @typescript-eslint/no-unnecessary-type-assertion -- Re-enable dynamic-data lint rules after this module. */
