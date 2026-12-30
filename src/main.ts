import { updateGroupIndex } from "./gantt/GroupMembership";
import { LinkTypesModal } from "./LinkTypesModal";
import { resolveProjectMembership } from "./ProjectMembership";
import { defaultFreeze, loadedFreeze, mapping, modes, shortcuts, shortcutFields, shortcutError, shortcutLabels, keyFor, type Shortcut, type EditSettings, type Mode } from "./gantt/EditAction";
import { isNavigationContent } from "./O3GraphStateStore";
import { GanttView, GANTT_VIEW } from "./GanttView";
import { GraphRootDrop } from "./GraphRootDrop";
import { ObsidianGraphNodeCutHost, isGraphNodeCutHolder, type GraphCutChange } from "./ObsidianGraphNodeCutHost";
import type { GraphNodeCutSelection } from "./graph-application/GraphNodeCutService";
import { resolveEffectiveRootProperties, writableRootProperties } from "./GraphRootPropertyResolver";
import { reconcileRootSnapshots } from "./GraphRootSnapshotReconciliation";
import { resolveVisibleRelationshipDefinitions, resolveVisibleRelationshipSelector } from "./graph-application/GraphRelationshipEdgePolicy";
import { isBadgeMembershipWriteActive } from "./GraphDocumentMutationQueue";
import { resolveGraphPropertyFiles } from "./ObsidianGraphNoteLinkPaste";
/* eslint-disable @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-redundant-type-constituents, @typescript-eslint/no-unnecessary-type-assertion -- NosyGraph parses Obsidian frontmatter, Bases data, and persisted graph JSON whose shapes are validated at runtime. */
import { App, MarkdownView, MarkdownRenderChild, Notice, parseYaml, stringifyYaml, Plugin, PluginSettingTab, Setting, TFile, TFolder, WorkspaceLeaf, type Editor, type MarkdownFileInfo, type MenuItem, type SettingDefinitionItem } from "obsidian";
import { BASES_GRAPH_VIEW, BasesGraphView } from "./GraphView";
import { GRAPH_TAB_MARKDOWN_VIEW, GraphTabMarkdownView } from "./GraphTabMarkdownView";
import { readGraphTabPanelWidths, renameGraphTabPanelWidths } from "./graph-application/GraphTabPanelWidths";
import { ObsidianGraphTabController } from "./ObsidianGraphTabController";
import { DefaultLenses, normalizeDefaultLenses } from "./DefaultLenses";
import { isObsidianGraphCapable } from "./ObsidianGraphCapability";
import { GraphEngine, type EmbeddedGraphDefinition, type GraphLineStyle } from "./GraphEngine";
import { O3GraphState, type O3GraphRuntimeNodeSnapshot, type O3GraphRuntimeState } from "./O3GraphState";
import { O3GraphStateStore } from "./O3GraphStateStore";
import { O3LinkType } from "./O3LinkType";
import { requestGraphBadgeInput, type GraphBadgeInputIntegration } from "./ObsidianGraphBadgeInputHost";
import { GraphNodeClipboardState } from "./GraphNodeClipboard";
import type { GraphBadgeBatchCommitted, GraphBadgeMembershipResult } from "./graph-application/GraphLinkMutation";
import { BadgeMembershipPreference, BADGE_MEMBERSHIP_DESCRIPTION, BADGE_MEMBERSHIP_LABEL, normalizeBadgeMembershipPreference } from "./graph-application/BadgeMembershipPreference";
import { ObsidianGraphLinkMutationHandler } from "./ObsidianGraphLinkMutationHandler";
import { ObsidianGraphNodeOpenHandler } from "./ObsidianGraphNodeOpenHandler";
import { ObsidianGraphRootInputHandler } from "./ObsidianGraphRootInputHandler";
import { offerRootConfiguration, ObsidianGraphRootPropertyMutationHandler } from "./ObsidianGraphRootPropertyMutationHandler";
import { ExportGraphImageModal } from "./ExportGraphImageModal";
import { ObsidianTemplaterAdapter } from "./ObsidianTemplaterAdapter";
import { ConfirmTemplaterBatchModal } from "./ConfirmTemplaterBatchModal";
import { TemplaterBatchService, type TemplaterBatchTarget } from "./TemplaterBatchService";
import { setStyle } from "./domStyle";
import { loadGraphLocalStorage, requestStyleSettingsReparse } from "./ObsidianCompatibility";
import {
  DEFAULT_GRAPH_PROPERTY_KEYS,
  type GraphPropertyKeys,
  normalizeGraphPropertyKeys,
  hasFrontmatterProperty,
  readFrontmatterProperty,
  readFrontmatterPropertyByKey
} from "./GraphPropertyKeys";
import {
  DEFAULT_NOTE_TYPE_IDENTIFIERS,
  type NoteTypeIdentifier,
  type NoteTypeIdentifierSettings,
  frontmatterMatchesIdentifier,
  identifierFrontmatterValue, identifierYaml, validIdentifier, identifierMode, tagIdentifier,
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
import { NONE_LINK_TYPE } from "./linkResolver";

function splitSettingListTextPreservingWikiLinks(textRaw: string): string[] {
  const text = String(textRaw ?? "").trim();
  if (!text) return [];
  const out: string[] = [];
  const wikiLinkPattern = /\[\[[^\]]+\]\]/g;
  let cursor = 0;
  const addPlain = (plain: string): void => {
    for (const part of plain.split(/[\s,;]+/).map((value) => value.trim()).filter(Boolean)) {
      out.push(part);
    }
  };
  for (const match of text.matchAll(wikiLinkPattern)) {
    const index = match.index ?? 0;
    addPlain(text.slice(cursor, index));
    out.push(match[0]);
    cursor = index + match[0].length;
  }
  addPlain(text.slice(cursor));
  return out;
}

function normalizeFolderPath(raw: unknown): string {
  return String(raw ?? "").trim().replace(/\/{2,}/g, "/").replace(/^\/+|\/+$/g, "");
}

interface BasesGraphPluginSettings extends EditSettings {
  defaultNodeDragHoldDurationMs: number;
  defaultNodeLimit: number;
  defaultSourceLimit: number;
  defaultRootNodeProperties: string[];
  rootDefaultsInitialized: boolean;
  defaultActiveStyleRules: string[];
  defaultLenses: string[];
  includeMilestones?: boolean;
  defaultGanttSchedules?: string[];
  defaultVisibleLinkTypes: string[];
  defaultAutoExpandDroppedLinkTypes: boolean;
  badgeInputAddToMembership: boolean;
  defaultBadgeFarViewThreshold: number;
  graphNoteTemplatePath: string;
  graphTabPanelWidths: Record<string, number>;
  groupFolder: string;
  styleRuleFolder: string;
  groupTypeAssignmentKey: string;
  linkTypeFolder: string;
  rootNodeRingColor: string;
  activeNodeRingColor: string;
  nearestActiveLinkedNodeIndicatorEnabled: boolean;
  nearestActiveLinkedNodeIndicatorColor: string;
  nearestActiveLinkedNodeIndicatorOpacityPercent: number;
  nearestActiveLinkedNodeMaxHops: number;
  nearestActiveLinkedNodeMaxVisited: number;
  showAllLinkTypeBadgesKey: string;
  freezeGraphKey: string;
  subnodeOpacityPercent: number;
  iconOpacityPercent: number;
  graphPropertyKeys: GraphPropertyKeys;
  noteTypeIdentifiers: NoteTypeIdentifierSettings;
  linkTypePropertyKeys: LinkTypePropertyKeys;
  groupPropertyKeys: GroupPropertyKeys;
}

const DEFAULT_SETTINGS: BasesGraphPluginSettings = {
  defaultNodeDragHoldDurationMs: 180,
  defaultNodeLimit: 200,
  defaultSourceLimit: 5000,
  defaultRootNodeProperties: ["rootNodes"], rootDefaultsInitialized: true,
  defaultActiveStyleRules: [],
  defaultLenses: [],
  defaultVisibleLinkTypes: [],
  defaultAutoExpandDroppedLinkTypes: true,
  badgeInputAddToMembership: true,
  defaultBadgeFarViewThreshold: 0.55,
  graphNoteTemplatePath: "",
  graphTabPanelWidths: {},
  groupFolder: "",
  styleRuleFolder: "",
  groupTypeAssignmentKey: "assignmentProperty",
  linkTypeFolder: "O3/LinkTypes",
  rootNodeRingColor: "#6eaaff",
  activeNodeRingColor: "#ff6b6b",
  nearestActiveLinkedNodeIndicatorEnabled: true,
  nearestActiveLinkedNodeIndicatorColor: "#7aa2ff",
  nearestActiveLinkedNodeIndicatorOpacityPercent: 45,
  nearestActiveLinkedNodeMaxHops: 8,
  nearestActiveLinkedNodeMaxVisited: 1000,
  showAllLinkTypeBadgesKey: shortcuts.showAllLinkTypeBadgesKey.initial,
  freezeGraphKey: defaultFreeze,
  subnodeOpacityPercent: 78,
  iconOpacityPercent: 100,
  graphPropertyKeys: { ...DEFAULT_GRAPH_PROPERTY_KEYS },
  noteTypeIdentifiers: normalizeNoteTypeIdentifiers(DEFAULT_NOTE_TYPE_IDENTIFIERS),
  linkTypePropertyKeys: normalizeLinkTypePropertyKeys(DEFAULT_LINK_TYPE_PROPERTY_KEYS),
  groupPropertyKeys: normalizeGroupPropertyKeys(DEFAULT_GROUP_PROPERTY_KEYS)
};

export default class BasesGraphPlugin extends Plugin {
  settings: BasesGraphPluginSettings = { ...DEFAULT_SETTINGS };
  private storedSettings: Record<string, unknown> = {};
  private settingsWriteQueue: Promise<void> = Promise.resolve();
  readonly badgeMembershipPreference = new BadgeMembershipPreference(
    () => this.settings.badgeInputAddToMembership,
    (value) => this.queueSettingsWrite(value)
  );
  private markdownOptions = new Map<WorkspaceLeaf, { current(): boolean; close(): void }>();
  private markdownGraphSwitchActions = new Map<WorkspaceLeaf, { remove(): void; matches(): boolean }>();
  private graphNodeClipboard = new GraphNodeClipboardState();
  private renderedGraphEmbeds = new Set<O3GraphEmbedRenderChild>();
  private nodeCutHost = new ObsidianGraphNodeCutHost(
    this.app,
    () => this.settings,
    () => [...this.app.workspace.getLeavesOfType(BASES_GRAPH_VIEW)
      .flatMap(leaf => leaf.view instanceof BasesGraphView ? [leaf.view] : []), ...this.renderedGraphEmbeds],
    (paths, text) => this.graphNodeClipboard.remember(paths, text)
  );
  private lastGraphCapableFilePath = "";
  private defaultLenses = new DefaultLenses(this.app);
  private graphTabs = new ObsidianGraphTabController(this.app, file => this.isGraphCapableFile(file));
  private lastGraphTabSourceLeaf: WorkspaceLeaf | null = null;

  async onload() {
    await this.loadPluginSettings();
    this.configureDefaultLenses();
    this.addSettingTab(new BasesGraphSettingTab(this.app, this));
    this.triggerStyleSettingsReparse();

    this.registerHoverLinkSource(GANTT_VIEW, { display: "NosyGraph Gantt", defaultMod: true });
    this.registerView(GANTT_VIEW, leaf => new GanttView(leaf, () => this.settings, this.defaultLenses, BASES_GRAPH_VIEW, this.getBadgeInputIntegration()));
    this.registerView(
      BASES_GRAPH_VIEW,
      (leaf: WorkspaceLeaf) =>
        new BasesGraphView(
          leaf,
          this.settings.defaultNodeDragHoldDurationMs,
          this.settings.defaultNodeLimit,
          this.settings.defaultSourceLimit,
          this.settings.defaultRootNodeProperties,
          this.settings.defaultActiveStyleRules,
          this.settings.defaultVisibleLinkTypes,
          this.settings.defaultAutoExpandDroppedLinkTypes,
          this.settings.linkTypeFolder,
          this.settings.rootNodeRingColor,
          this.settings.activeNodeRingColor,
          this.settings.nearestActiveLinkedNodeIndicatorEnabled,
          this.settings.nearestActiveLinkedNodeIndicatorColor,
          this.settings.nearestActiveLinkedNodeIndicatorOpacityPercent,
          this.settings.nearestActiveLinkedNodeMaxHops,
          this.settings.nearestActiveLinkedNodeMaxVisited,
          this.settings.showAllLinkTypeBadgesKey,
          this.settings.freezeGraphKey,
          this.settings.subnodeOpacityPercent,
          this.settings.iconOpacityPercent,
          this.settings.graphPropertyKeys,
          this.settings.noteTypeIdentifiers,
          this.settings.linkTypePropertyKeys,
          this.settings.groupPropertyKeys,
          (paths, clipboardText) => this.graphNodeClipboard.remember(paths, clipboardText),
          (graphLeaf, path) => this.openGraphTabNodeInMarkdown(graphLeaf, path),
          this.settings.defaultBadgeFarViewThreshold,
          this.getBadgeInputIntegration(),
          this.nodeCutHost,
          this.graphTabs,
          this.defaultLenses,
          () => this.settings.defaultGanttSchedules,
          () => ({ groupFolder: this.settings.groupFolder, styleRuleFolder: this.settings.styleRuleFolder,
            groupTypeAssignmentKey: this.settings.groupTypeAssignmentKey })
        )
    );
    this.registerView(GRAPH_TAB_MARKDOWN_VIEW, leaf => new GraphTabMarkdownView(leaf, this.graphTabs, {
      read: path => {
        const width = this.settings.graphTabPanelWidths[path];
        return typeof width === "number" ? width : undefined;
      },
      save: (path, width) => this.saveGraphTabPanelWidth(path, width)
    }));
    this.registerDomEvent(document, "focusin", () => this.nodeCutHost.trackFocus(document.activeElement));
    this.registerEvent(this.app.workspace.on("editor-paste", (event, editor, info) => {
      if (event.defaultPrevented) return;
      if (this.handleGraphNodeLinksFrontmatterPaste(event, editor, info)) {
        event.preventDefault();
      }
    }));
    this.registerEvent(this.app.vault.on("rename", (file, oldPath) => {
      updateGroupIndex(this.app);
      this.graphTabs.rename(oldPath, file.path);
      void this.rekeyFileSettings(oldPath, file.path);
      if (!(file instanceof TFile)) return;
      this.refreshMarkdownHeaders();
      void this.reconcileRenamedLinkTypeReference(file, oldPath);
    }));
    this.registerDomEvent(document, "paste", (event) => {
      this.handleGraphNodeLinksPropertiesPaste(event);
    }, { capture: true });
    this.addCommand({
      id: "project-options",
      name: "Project options…",
      checkCallback: checking => {
        const workspace = this.app.workspace;
        const view = workspace.getActiveViewOfType(BasesGraphView) ?? workspace.getActiveViewOfType(GanttView)
          ?? workspace.getActiveViewOfType(MarkdownView);
        return this.projectOptions(view?.leaf ?? null, checking);
      }
    });

    this.addCommand({
      id: "open-graph",
      name: "Open Graph",
      callback: async () => {
        const leaf = this.app.workspace.getMostRecentLeaf();
        const file = this.resolveActiveFileForLeaf(leaf);
        if (!leaf || !file) {
          new Notice("No active file to open as graph.");
          return;
        }
        await this.openFileInGraphView(file, leaf);
      }
    });

    this.addCommand({
      id: "open-graph-tab",
      name: "Open Graph Tab",
      callback: async () => {
        await this.openGraphTab();
      }
    });

    this.addCommand({
      id: "create-new-graph-note",
      name: "Create new graph note",
      callback: async () => {
        await this.createNewGraphNoteFromTemplate();
      }
    });

    this.addCommand({
      id: "migrate-current-graph-note-data",
      name: "Migrate current graph note data",
      callback: async () => {
        const view = this.findActiveGraphView();
        if (!view) {
          new Notice("Open a graph note in graph view before migrating graph data.");
          return;
        }
        const wrote = await view.migrateGraphStateToCurrentLayout();
        new Notice(wrote ? "Graph data migrated." : "Graph data already current or unavailable.");
      }
    });

    this.addCommand({
      id: "clear-current-graph-data",
      name: "Clear Graph Data",
      callback: async () => {
        const view = this.findActiveGraphView();
        if (!view) {
          new Notice("Open a graph note in graph view before clearing graph data.");
          return;
        }
        const wrote = await view.clearGraphData();
        new Notice(wrote ? "Graph data cleared and rebuilt from frontmatter." : "Graph data could not be cleared.");
      }
    });

    this.addCommand({
      id: "export-current-graph-as-image",
      name: "Export Graph as Image",
      checkCallback: (checking: boolean) => {
        const view = this.findActiveGraphView();
        if (!view) return false;
        if (!checking) {
          new ExportGraphImageModal(this.app, {
            defaultOutputPath: view.getDefaultGraphImageExportPath(),
            defaultBackgroundColor: view.getGraphImageExportBackgroundColor(),
            onSubmit: async (request) => {
              try {
                const path = await view.exportGraphAsImage(request);
                new Notice(`Graph image exported to ${path}`);
              } catch (error) {
                console.error("Failed to export graph image:");
                new Notice(`Graph image export failed: ${String(error instanceof Error ? error.message : error)}`);
              }
            }
          }).open();
        }
        return true;
      }
    });

    this.addCommand({
      id: "cut-selected-graph-nodes-from-focused-graph",
      name: "Cut selected graph nodes",
      checkCallback: (checking: boolean) => {
        const surface = this.nodeCutHost.focusedSurface(document.activeElement);
        if (!surface) return false;
        if (!this.nodeCutHost.canCut(surface)) return false;
        if (!checking) void this.nodeCutHost.cut(surface);
        return true;
      }
    });

    this.addCommand({
      id: "copy-selected-graph-node-links-from-focused-graph",
      name: "Copy selected graph node links",
      checkCallback: (checking: boolean) => {
        const surface = this.nodeCutHost.focusedSurface(document.activeElement);
        if (!surface) return false;
        if (!checking) void surface.copySelectedNodeLinksToClipboard();
        return true;
      }
    });

    this.addCommand({
      id: "apply-templater-to-selected-graph-nodes",
      name: "Apply template to selected nodes",
      checkCallback: (checking: boolean) => {
        const view = this.findFocusedGraphView() ?? this.findActiveGraphView();
        const refs = view && typeof (view as { getSelectedGraphNodeRefs?: unknown }).getSelectedGraphNodeRefs === "function"
          ? view.getSelectedGraphNodeRefs()
          : [];
        const selectedCount = view && typeof (view as { getSelectedGraphNodeCount?: unknown }).getSelectedGraphNodeCount === "function"
          ? view.getSelectedGraphNodeCount()
          : refs.length;
        if (!view || selectedCount === 0) return false;
        if (!checking) {
          void this.applyTemplaterToSelectedNodes(refs);
        }
        return true;
      }
    });

    this.addCommand({
      id: "select-all-graph-nodes-from-focused-graph",
      name: "Select all graph nodes",
      checkCallback: (checking: boolean) => {
        const view = this.findFocusedGraphView();
        if (!view) return false;
        if (!checking) {
          const count = view.selectAllGraphNodes();
          new Notice(count === 1 ? "Selected 1 graph node." : `Selected ${count} graph nodes.`);
        }
        return true;
      }
    });

    this.addCommand({
      id: "open-current-file-as-graph",
      name: "Open current file as graph (current tab)",
      callback: async () => {
        const leaf = this.app.workspace.getMostRecentLeaf();
        const file = this.resolveActiveFileForLeaf(leaf);
        if (!leaf || !file) {
          new Notice("No active file to open as graph.");
          return;
        }
        await this.openFileInGraphView(file, leaf);
      }
    });

    this.addCommand({
      id: "open-current-file-as-markdown",
      name: "Open current file as markdown (current tab)",
      callback: async () => {
        const leaf = this.app.workspace.getMostRecentLeaf();
        const file = this.resolveActiveFileForLeaf(leaf);
        if (!leaf || !file) {
          new Notice("No active file to open as markdown.");
          return;
        }
        await this.openFileInMarkdownView(file, leaf);
      }
    });

    this.addCommand({
      id: "toggle-graph-markdown-view",
      name: "Toggle graph/markdown view (current tab)",
      callback: async () => {
        const leaf = this.app.workspace.getMostRecentLeaf();
        if (leaf && this.isGraphTabLeaf(leaf)) {
          this.graphTabs.toggle(leaf);
          return;
        }
        const file = this.resolveActiveFileForLeaf(leaf);
        if (!leaf || !file) {
          new Notice("No active file to toggle view.");
          return;
        }
        if (leaf.view.getViewType() === BASES_GRAPH_VIEW) {
          await this.openFileInMarkdownView(file, leaf);
          return;
        }
        await this.openFileInGraphView(file, leaf);
      }
    });

    this.registerEvent(this.app.workspace.on("active-leaf-change", (leaf) => {
      this.rememberGraphTabSourceLeaf(leaf ?? null);
      this.syncMarkdownGraphSwitchAction(leaf ?? null);
      this.graphTabs.observeActiveNote(leaf ?? null);
    }));

    this.registerEvent(this.app.workspace.on("file-open", (file) => {
      const leaf = this.app.workspace.getMostRecentLeaf();
      this.rememberGraphTabSourceLeaf(leaf);
      this.syncMarkdownGraphSwitchAction(leaf);
      if (file) this.graphTabs.observeActiveNote(leaf, file.path);
      else this.graphTabs.refresh();
    }));
    this.registerEvent(this.app.workspace.on("layout-change", () => {
      this.graphTabs.refresh();
      this.refreshMarkdownHeaders();
    }));
    this.registerEvent(this.app.vault.on("delete", (file) => {
      updateGroupIndex(this.app);
      this.refreshMarkdownHeaders();
      if (this.settings.defaultLenses.length && file instanceof TFile && file.extension === "md") {
        this.applyGraphCapableNoteDefaultsToOpenViews();
      } else this.graphTabs.refresh();
    }));
    this.registerEvent(this.app.metadataCache.on("resolved", () => this.graphTabs.refresh()));
    this.app.workspace.onLayoutReady(() => {
      this.refreshMarkdownHeaders();
      if (this.settings.defaultLenses.length) this.applyGraphCapableNoteDefaultsToOpenViews();
      else this.graphTabs.refresh();
    });

    this.registerEvent(this.app.metadataCache.on("changed", (file, content) => {
      updateGroupIndex(this.app, file);
      if (isNavigationContent(file, content)) return;
      if (this.settings.defaultLenses.length && file instanceof TFile) {
        if (this.defaultLenses.matchesReference(file)) this.applyGraphCapableNoteDefaultsToOpenViews();
        else {
          this.defaultLenses.update(file);
          for (const leaf of this.app.workspace.getLeavesOfType(BASES_GRAPH_VIEW)) {
            if (leaf.view instanceof BasesGraphView) void leaf.view.refreshDefaultLenses(file);
          }
        }
      }
      this.graphTabs.refresh();
      for (const leaf of this.app.workspace.getLeavesOfType("markdown")) {
        if (this.readLeafViewFile(leaf) === file) this.syncMarkdownGraphSwitchAction(leaf);
      }
    }));

    this.registerEvent(this.app.workspace.on("file-menu", (menu, file, _source, sourceLeaf) => {
      if (!(file instanceof TFile)) return;
      if (file.extension !== "md") return;
      if (sourceLeaf && this.isGraphTabLeaf(sourceLeaf)) return;
      menu.addItem((item: MenuItem) => {
        item
          .setTitle("Open as NosyGraph")
          .setIcon("share-2")
          .onClick(async () => {
            if (!await this.isGraphFile(file)) {
              new Notice("This note is not recognized as a NosyGraph-capable note.");
              return;
            }
            const leaf = sourceLeaf ?? this.resolveCurrentLeafForFile(file);
            await this.openFileInGraphView(file, leaf);
          });
      });
    }));

    this.registerMarkdownPostProcessor(async (el, ctx) => {
      const sourcePath = String(ctx.sourcePath ?? "").trim();
      if (!sourcePath) return;
      const sourceFile = this.app.vault.getAbstractFileByPath(sourcePath);
      if (!(sourceFile instanceof TFile)) return;
      const isGraphTarget = await this.isGraphEmbedTargetFile(sourceFile);
      if (!isGraphTarget) return;

      const embedContent = el.closest(".markdown-embed-content");
      if (!this.isHTMLElement(embedContent)) return;
      if (!this.isGraphViewEmbedRequest(embedContent)) return;
      if (embedContent.dataset.o3GraphEmbedMounted === "1") return;
      embedContent.dataset.o3GraphEmbedMounted = "1";

      ctx.addChild(this.createRenderedGraphEmbed(embedContent, sourceFile));
    });
  }

  private createRenderedGraphEmbed(container: HTMLElement, sourceFile: TFile): O3GraphEmbedRenderChild {
    const child = new O3GraphEmbedRenderChild(
      container, this.app, sourceFile, this.settings,
      this.getBadgeInputIntegration(), this.nodeCutHost, this.graphTabs
    );
    this.renderedGraphEmbeds.add(child);
    child.register(() => { this.renderedGraphEmbeds.delete(child); });
    return child;
  }

  private handleGraphNodeLinksFrontmatterPaste(
    event: ClipboardEvent,
    editor: Editor,
    info: MarkdownFileInfo
  ): boolean {
    if (event.defaultPrevented) return false;
    const paths = this.graphNodeClipboard.match(event.clipboardData?.getData("text/plain") ?? "");
    if (!paths) return false;
    if (!this.isEditorSelectionInsideFrontmatter(editor)) return false;

    const destinationPath = info.file?.path ?? "";
    const yamlLinks = paths.map((path) => {
      const file = this.app.vault.getAbstractFileByPath(path);
      const link = file instanceof TFile
        ? this.app.fileManager.generateMarkdownLink(file, destinationPath)
        : `[[${path.replace(/\.md$/i, "")}]]`;
      return `- "${link.replace(/\\/g, "\\\\").replace(/"/g, "\\\"")}"`;
    });
    if (yamlLinks.length === 0) return false;

    editor.replaceSelection(this.formatFrontmatterLinkPaste(editor, yamlLinks), "paste");
    return true;
  }

  private handleGraphNodeLinksPropertiesPaste(event: ClipboardEvent): void {
    if (event.defaultPrevented) return;
    const paths = this.graphNodeClipboard.match(event.clipboardData?.getData("text/plain") ?? "");
    if (!paths) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    const propertyElement = target.closest<HTMLElement>(".metadata-property[data-property-key]");
    const property = String(propertyElement?.dataset.propertyKey ?? "").trim();
    if (!property || !target.closest(".metadata-property-value")) return;
    const destinationFile = this.app.workspace.getActiveFile();
    if (!(destinationFile instanceof TFile)) return;

    const sources = paths.map((path) => ({ nodeId: path, path }));
    if (target.instanceOf(HTMLElement)) target.blur();
    event.preventDefault();
    event.stopImmediatePropagation();
    void new ObsidianGraphLinkMutationHandler(this.app).applyBadgeLinkAdd({
      target: { nodeId: destinationFile.path, path: destinationFile.path },
      sources,
      property,
      discoveryDirection: "outgoing"
    }).then((result) => {
      const added = result.added.length;
      if (added > 0) {
        this.refreshGraphViewsAfterFrontmatterMutation(destinationFile.path);
        new Notice(added === 1 ? "Added graph node link to property." : `Added ${added} graph node links to property.`);
      } else if (result.skipped.length > 0) {
        new Notice("Selected graph node links are already present in this property.");
      }
    }).catch((error) => {
      console.error("Failed to paste graph node links into property:");
      new Notice("Failed to add graph node links to property.");
    });
  }

  private refreshGraphViewsAfterFrontmatterMutation(filePath: string): void {
    for (const leaf of this.app.workspace.getLeavesOfType(BASES_GRAPH_VIEW)) {
      const view = leaf.view as BasesGraphView;
      if (typeof view.refreshAfterExternalFrontmatterMutation === "function") {
        view.refreshAfterExternalFrontmatterMutation(filePath);
      }
    }
  }

  private refreshAfterBadgeClipboardBatch: GraphBadgeBatchCommitted = (write, result) => {
    const views = this.app.workspace.getLeavesOfType(BASES_GRAPH_VIEW).map((leaf) => leaf.view as BasesGraphView);
    for (const host of [...views, ...this.renderedGraphEmbeds]) {
      try {
        host.refreshAfterBadgeClipboardBatch(write, result);
      } catch (error) {
        console.error("[NosyGraph] Failed to refresh a graph after adding badge links:");
      }
    }
  };

  private getBadgeInputIntegration(): GraphBadgeInputIntegration {
    return {
      matchClipboard: this.graphNodeClipboard.match,
      preference: this.badgeMembershipPreference,
      onBatchCommitted: this.refreshAfterBadgeClipboardBatch,
      onMembershipCommitted: (result) => {
        const views = this.app.workspace.getLeavesOfType(BASES_GRAPH_VIEW).map((leaf) => leaf.view as BasesGraphView);
        for (const host of [...views, ...this.renderedGraphEmbeds]) {
          void host.refreshAfterBadgeMembership(result).catch((error) => {
            console.error("[NosyGraph] Failed to refresh graph membership:");
          });
        }
      }
    };
  }

  private formatFrontmatterLinkPaste(editor: Editor, yamlLinks: string[]): string {
    const cursor = editor.getCursor("from");
    const lineBeforeCursor = editor.getLine(cursor.line).slice(0, cursor.ch);
    if (/^\s*[^#][^:]*:\s*$/.test(lineBeforeCursor)) {
      return `\n${yamlLinks.join("\n")}`;
    }
    const indentation = lineBeforeCursor.trim().length === 0
      ? lineBeforeCursor.match(/^\s*/)?.[0] ?? ""
      : "";
    return yamlLinks.join(`\n${indentation}`);
  }

  private isEditorSelectionInsideFrontmatter(editor: Editor): boolean {
    if (editor.lineCount() < 2 || editor.getLine(0).replace(/^\uFEFF/, "").trim() !== "---") return false;
    let closingFenceLine = -1;
    for (let line = 1; line < editor.lineCount(); line++) {
      const value = editor.getLine(line).trim();
      if (value === "---" || value === "...") {
        closingFenceLine = line;
        break;
      }
    }
    if (closingFenceLine < 1) return false;
    const from = editor.getCursor("from").line;
    const to = editor.getCursor("to").line;
    return from > 0 && from <= closingFenceLine && to > 0 && to <= closingFenceLine;
  }

  private isGraphViewEmbedRequest(embedContent: HTMLElement): boolean {
    const embed = embedContent.closest(".markdown-embed");
    if (!this.isHTMLElement(embed)) return false;

    const candidates: string[] = [];
    const add = (value: unknown): void => {
      const text = String(value ?? "").trim();
      if (text) candidates.push(text);
    };

    add(embed.getAttribute("src"));
    add(embed.getAttribute("data-src"));
    add(embed.getAttribute("data-href"));
    add(embed.dataset?.src);
    add(embed.dataset?.href);

    for (const link of Array.from(embed.querySelectorAll("a.internal-link, .markdown-embed-link"))) {
      if (!this.isHTMLElement(link)) continue;
      add(link.getAttribute("href"));
      add(link.getAttribute("data-href"));
      add(link.getAttribute("aria-label"));
      add(link.getAttribute("title"));
      add(link.dataset?.href);
    }

    return candidates.some((candidate) => this.hasGraphViewSubpath(candidate));
  }

  private hasGraphViewSubpath(valueRaw: string): boolean {
    const value = String(valueRaw ?? "").trim();
    if (!value) return false;
    const marker = value.match(/#([^|\]\n\r]*)/);
    if (!marker) return false;
    const subpath = decodeURIComponent(String(marker[1] ?? ""))
      .trim()
      .replace(/^#+/, "")
      .toLowerCase()
      .replace(/[\s_-]+/g, "");
    return subpath === "graphview" || subpath === "o3graph" || subpath === "o3graphview";
  }

  private isHTMLElement(value: unknown): value is HTMLElement {
    if (!value || typeof value !== "object") return false;
    const ownerDocument = "ownerDocument" in value
      ? (value as { ownerDocument?: Document | null }).ownerDocument
      : null;
    const ownerWindow = ownerDocument?.defaultView ?? window;
    return value instanceof ownerWindow.HTMLElement;
  }

  private isMouseEvent(value: unknown, contextEl: HTMLElement): value is MouseEvent {
    const ownerWindow = contextEl.ownerDocument.defaultView ?? window;
    return value instanceof ownerWindow.MouseEvent;
  }

  private triggerStyleSettingsReparse(): void {
    const trigger = () => requestStyleSettingsReparse(this.app.workspace);
    this.app.workspace.onLayoutReady(() => {
      trigger();
      window.setTimeout(trigger, 250);
      window.setTimeout(trigger, 1000);
    });
  }

  private findActiveGraphView(): BasesGraphView | null {
    const recentView = this.app.workspace.getMostRecentLeaf()?.view;
    if (recentView instanceof BasesGraphView) {
      return recentView;
    }
    if (
      recentView
      && typeof (recentView as { getViewType?: unknown }).getViewType === "function"
      && recentView.getViewType() === BASES_GRAPH_VIEW
      && typeof (recentView as { migrateGraphStateToCurrentLayout?: unknown }).migrateGraphStateToCurrentLayout === "function"
    ) {
      return recentView as BasesGraphView;
    }
    for (const leaf of this.app.workspace.getLeavesOfType(BASES_GRAPH_VIEW)) {
      const view = leaf.view;
      if (view instanceof BasesGraphView) {
        return view;
      }
      if (typeof (view as { migrateGraphStateToCurrentLayout?: unknown }).migrateGraphStateToCurrentLayout === "function") {
        return view as BasesGraphView;
      }
    }
    return null;
  }

  private findFocusedGraphView(): BasesGraphView | null {
    const recentView = this.app.workspace.getMostRecentLeaf()?.view;
    if (recentView instanceof BasesGraphView) {
      return recentView;
    }
    if (
      recentView
      && typeof (recentView as { getViewType?: unknown }).getViewType === "function"
      && recentView.getViewType() === BASES_GRAPH_VIEW
      && typeof (recentView as { copySelectedNodeLinksToClipboard?: unknown }).copySelectedNodeLinksToClipboard === "function"
    ) {
      return recentView as BasesGraphView;
    }
    return null;
  }

  private async applyTemplaterToSelectedNodes(
    refs: Array<{ nodeId: string; path: string }>
  ): Promise<void> {
    const adapter = new ObsidianTemplaterAdapter(this.app);
    if (!adapter.isAvailable()) {
      adapter.showUnavailableNotice();
      return;
    }
    if (refs.length > 1 && !await ConfirmTemplaterBatchModal.ask(this.app, refs.length)) {
      return;
    }
    if (refs.length === 0) {
      new Notice("The selected graph node could not be resolved to a vault note.");
      return;
    }

    const targets: TemplaterBatchTarget[] = [];
    const missing: string[] = [];
    for (const ref of [...refs].sort((a, b) => a.path.localeCompare(b.path) || a.nodeId.localeCompare(b.nodeId))) {
      const file = this.app.vault.getAbstractFileByPath(ref.path);
      if (!(file instanceof TFile) || file.extension.toLowerCase() !== "md") {
        missing.push(ref.path);
        continue;
      }
      targets.push({ nodeId: ref.nodeId, path: file.path });
    }
    if (missing.length > 0) {
      new Notice(`Skipped ${missing.length} unresolved or non-Markdown selected node${missing.length === 1 ? "" : "s"}.`);
    }
    if (targets.length === 0) {
      new Notice("No selected graph nodes resolve to Markdown notes.");
      return;
    }

    const template = await adapter.chooseTemplate();
    if (!template) {
      new Notice("No Templater template was selected.");
      return;
    }
    const batch = await new TemplaterBatchService().execute(
      targets,
      async (target) => {
        const file = this.app.vault.getAbstractFileByPath(target.path);
        if (!(file instanceof TFile)) throw new Error(`Target note no longer exists: ${target.path}`);
        await adapter.applyTemplate(template, file);
      },
      async (target) => {
        this.refreshGraphViewsAfterFrontmatterMutation(target.path);
      }
    );
    if (batch.failed) {
      const detail = batch.failed.error instanceof Error ? batch.failed.error.message : String(batch.failed.error);
      new Notice(`Template stopped after ${batch.succeeded.length} note${batch.succeeded.length === 1 ? "" : "s"}; failed for ${batch.failed.target.path}: ${detail}`);
      console.error("Templater batch failed:");
      return;
    }
    new Notice(`Applied template to ${batch.succeeded.length} selected note${batch.succeeded.length === 1 ? "" : "s"}.`);
  }

  onunload(): void {
    this.graphTabs.dispose();
    for (const action of this.markdownGraphSwitchActions.values()) {
      action.remove();
    }
    this.markdownGraphSwitchActions.clear();
    for (const session of this.markdownOptions.values()) session.close();
  }

  private async loadPluginSettings() {
    const raw = await this.loadData();
    // Keep unrecognized top-level settings across queued writes, without exposing them as runtime options.
    this.storedSettings = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
    const merged = { ...DEFAULT_SETTINGS, ...(raw ?? {}) };
    this.settings.ganttMode = mapping({ ganttMode: merged.ganttMode }).base;
    for (const key of ["ganttStartKey", "ganttBarKey", "ganttExactKey", "ganttFreeKey"] as const)
      this.settings[key] = typeof merged[key] === "string" ? merged[key].toLowerCase() : undefined;
    this.settings.includeMilestones = merged.includeMilestones;
    this.settings.defaultGanttSchedules = merged.defaultGanttSchedules;
    const n = Number(merged.defaultNodeDragHoldDurationMs);
    this.settings.defaultNodeDragHoldDurationMs = Number.isFinite(n)
      ? Math.max(0, Math.round(n))
      : DEFAULT_SETTINGS.defaultNodeDragHoldDurationMs;
    const limit = Number(merged.defaultNodeLimit);
    this.settings.defaultNodeLimit = Number.isFinite(limit)
      ? Math.max(1, Math.round(limit))
      : DEFAULT_SETTINGS.defaultNodeLimit;
    const sourceLimit = Number(merged.defaultSourceLimit);
    this.settings.defaultSourceLimit = Number.isFinite(sourceLimit)
      ? Math.max(1, Math.round(sourceLimit))
      : DEFAULT_SETTINGS.defaultSourceLimit;
    this.settings.defaultActiveStyleRules = this.normalizeSettingStringArray(merged.defaultActiveStyleRules);
    this.settings.defaultLenses = normalizeDefaultLenses(merged.defaultLenses);
    this.settings.defaultVisibleLinkTypes = this.normalizeVisibleLinkTypeSettingArray(merged.defaultVisibleLinkTypes);
    this.settings.defaultAutoExpandDroppedLinkTypes = merged.defaultAutoExpandDroppedLinkTypes !== false;
    this.settings.badgeInputAddToMembership = normalizeBadgeMembershipPreference(merged.badgeInputAddToMembership);
    const defaultBadgeFarViewThreshold = Number(merged.defaultBadgeFarViewThreshold);
    this.settings.defaultBadgeFarViewThreshold = Number.isFinite(defaultBadgeFarViewThreshold)
      ? Math.max(0.1, Math.min(5, defaultBadgeFarViewThreshold))
      : DEFAULT_SETTINGS.defaultBadgeFarViewThreshold;
    this.settings.graphNoteTemplatePath = normalizeGraphNoteTemplatePath(merged.graphNoteTemplatePath);
    this.settings.graphTabPanelWidths = readGraphTabPanelWidths(merged.graphTabPanelWidths);
    this.settings.groupFolder = normalizeFolderPath(merged.groupFolder);
    this.settings.styleRuleFolder = normalizeFolderPath(merged.styleRuleFolder);
    this.settings.groupTypeAssignmentKey = String(merged.groupTypeAssignmentKey ?? "").trim() || DEFAULT_SETTINGS.groupTypeAssignmentKey;
    const linkTypeFolder = normalizeFolderPath(merged.linkTypeFolder);
    this.settings.linkTypeFolder = linkTypeFolder || DEFAULT_SETTINGS.linkTypeFolder;
    const rootNodeRingColor = String(merged.rootNodeRingColor ?? "").trim();
    this.settings.rootNodeRingColor = rootNodeRingColor || DEFAULT_SETTINGS.rootNodeRingColor;
    const activeNodeRingColor = String(merged.activeNodeRingColor ?? "").trim();
    this.settings.activeNodeRingColor = activeNodeRingColor || DEFAULT_SETTINGS.activeNodeRingColor;
    this.settings.nearestActiveLinkedNodeIndicatorEnabled = merged.nearestActiveLinkedNodeIndicatorEnabled !== false;
    const nearestActiveLinkedNodeIndicatorColor = String(merged.nearestActiveLinkedNodeIndicatorColor ?? "").trim();
    this.settings.nearestActiveLinkedNodeIndicatorColor = nearestActiveLinkedNodeIndicatorColor || DEFAULT_SETTINGS.nearestActiveLinkedNodeIndicatorColor;
    const nearestActiveLinkedNodeIndicatorOpacityPercent = Number(merged.nearestActiveLinkedNodeIndicatorOpacityPercent);
    this.settings.nearestActiveLinkedNodeIndicatorOpacityPercent = Number.isFinite(nearestActiveLinkedNodeIndicatorOpacityPercent)
      ? Math.max(0, Math.min(100, Math.round(nearestActiveLinkedNodeIndicatorOpacityPercent)))
      : DEFAULT_SETTINGS.nearestActiveLinkedNodeIndicatorOpacityPercent;
    const nearestActiveLinkedNodeMaxHops = Number(merged.nearestActiveLinkedNodeMaxHops);
    this.settings.nearestActiveLinkedNodeMaxHops = Number.isFinite(nearestActiveLinkedNodeMaxHops)
      ? Math.max(1, Math.min(32, Math.round(nearestActiveLinkedNodeMaxHops)))
      : DEFAULT_SETTINGS.nearestActiveLinkedNodeMaxHops;
    const nearestActiveLinkedNodeMaxVisited = Number(merged.nearestActiveLinkedNodeMaxVisited);
    this.settings.nearestActiveLinkedNodeMaxVisited = Number.isFinite(nearestActiveLinkedNodeMaxVisited)
      ? Math.max(50, Math.min(10000, Math.round(nearestActiveLinkedNodeMaxVisited)))
      : DEFAULT_SETTINGS.nearestActiveLinkedNodeMaxVisited;
    const showAllLinkTypeBadgesKey = String(merged.showAllLinkTypeBadgesKey ?? "").trim().toLowerCase();
    this.settings.showAllLinkTypeBadgesKey = showAllLinkTypeBadgesKey || DEFAULT_SETTINGS.showAllLinkTypeBadgesKey;
    this.settings.freezeGraphKey = loadedFreeze(merged);
    this.settings.freezeKeyOverride = merged.freezeKeyOverride ? this.settings.freezeGraphKey : undefined;
    const conflict = mapping(this.settings).problem;
    if (conflict) new Notice(conflict);
    const subnodeOpacityPercent = Number(merged.subnodeOpacityPercent);
    this.settings.subnodeOpacityPercent = Number.isFinite(subnodeOpacityPercent)
      ? Math.max(0, Math.min(100, Math.round(subnodeOpacityPercent)))
      : DEFAULT_SETTINGS.subnodeOpacityPercent;
    const iconOpacityPercent = Number(merged.iconOpacityPercent);
    this.settings.iconOpacityPercent = Number.isFinite(iconOpacityPercent)
      ? Math.max(0, Math.min(100, Math.round(iconOpacityPercent)))
      : DEFAULT_SETTINGS.iconOpacityPercent;
    this.settings.graphPropertyKeys = normalizeGraphPropertyKeys(merged.graphPropertyKeys);
    const normalizedRootProperties = this.normalizeRootNodePropertySettingArray(raw?.defaultRootNodeProperties);
    let defaultRootNodeProperties = normalizedRootProperties;
    if (defaultRootNodeProperties.length === 0 && raw?.rootDefaultsInitialized !== true) {
      const fallbackProperties = [this.settings.graphPropertyKeys.rootNodes, "rootNodes"];
      const dedupedFallback: string[] = [];
      const seenFallback = new Set<string>();
      for (const property of fallbackProperties) {
        const key = property.toLowerCase();
        if (!seenFallback.has(key)) {
          seenFallback.add(key);
          dedupedFallback.push(property);
        }
      }
      defaultRootNodeProperties = dedupedFallback;
    }
    this.settings.defaultRootNodeProperties = defaultRootNodeProperties;
    this.settings.rootDefaultsInitialized = true;
    this.settings.noteTypeIdentifiers = normalizeNoteTypeIdentifiers(raw?.noteTypeIdentifiers, raw == null);
    this.settings.linkTypePropertyKeys = normalizeLinkTypePropertyKeys(merged.linkTypePropertyKeys);
    this.settings.groupPropertyKeys = normalizeGroupPropertyKeys(merged.groupPropertyKeys);
  }

  async savePluginSettings() {
    await this.queueSettingsWrite();
  }

  private async saveGraphTabPanelWidth(path: string, width: number): Promise<void> {
    this.settings.graphTabPanelWidths = { ...this.settings.graphTabPanelWidths, [path]: width };
    await this.savePluginSettings();
  }

  private async rekeyFileSettings(oldPath: string, newPath: string): Promise<void> {
    const previous = this.settings.graphTabPanelWidths;
    const widths = renameGraphTabPanelWidths(previous, oldPath, newPath);
    const template = this.settings.graphNoteTemplatePath;
    const templateMoved = template === oldPath || template.startsWith(`${oldPath}/`);
    if (!templateMoved && widths === previous) return;
    if (templateMoved) this.settings.graphNoteTemplatePath = newPath + template.slice(oldPath.length);
    this.settings.graphTabPanelWidths = widths;
    await this.savePluginSettings();
  }

  private queueSettingsWrite(membership?: boolean): Promise<void> {
    const pending = this.settingsWriteQueue.catch(() => undefined).then(async () => {
      const value = membership ?? this.settings.badgeInputAddToMembership;
      const stored = { ...this.storedSettings, ...this.settings, badgeInputAddToMembership: value };
      for (const key of ["graphPropertyKeys", "groupPropertyKeys", "noteTypeIdentifiers"] as const) {
        const previous = this.storedSettings[key];
        if (previous && typeof previous === "object") Object.assign(stored, { [key]: { ...previous, ...this.settings[key] } });
      }
      await this.saveData(stored);
      this.settings.badgeInputAddToMembership = value;
    });
    this.settingsWriteQueue = pending;
    return pending;
  }

  normalizeSettingStringArray(raw: unknown): string[] {
    const values = typeof raw === "string"
      ? raw.split(/[\n,]+/)
      : Array.isArray(raw)
        ? raw
        : [];
    const out: string[] = [];
    const seen = new Set<string>();
    for (const item of values) {
      const value = String(item ?? "").trim();
      const normalized = value.toLowerCase();
      if (!value || seen.has(normalized)) continue;
      seen.add(normalized);
      out.push(value);
    }
    return out;
  }

  normalizeRootNodePropertySettingArray(raw: unknown): string[] {
    const values = Array.isArray(raw) ? raw : typeof raw === "string" ? [raw] : [];
    const result: string[] = [];
    const seen = new Set<string>();
    for (const value of values) {
      if (typeof value !== "string") continue;
      const tokens = value.match(/none-type links|[^\s,;]+/gi) ?? [];
      for (const token of tokens) {
        const key = token.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          result.push(token);
        }
      }
    }
    return result;
  }

  normalizeVisibleLinkTypeSettingArray(raw: unknown): string[] {
    const rawValues = typeof raw === "string"
      ? [raw]
      : Array.isArray(raw)
        ? raw
        : [];
    const values = rawValues.flatMap((item) => splitSettingListTextPreservingWikiLinks(String(item ?? "")));
    const out: string[] = [];
    const seen = new Set<string>();
    for (const item of values) {
      const value = String(item ?? "").trim();
      const normalized = value.toLowerCase();
      if (!value || seen.has(normalized)) continue;
      seen.add(normalized);
      out.push(value);
    }
    return out;
  }

  private configureDefaultLenses(): void {
    this.defaultLenses.configure(this.settings.defaultLenses, ref => this.extractConfiguredLinkpath(ref),
      this.settings.noteTypeIdentifiers, this.settings.linkTypePropertyKeys);
  }

  refreshGanttViews(): void {
    for (const leaf of this.app.workspace.getLeavesOfType(GANTT_VIEW)) {
      if (leaf.view instanceof GanttView) leaf.view.scheduleRefresh();
    }
  }

  applyGraphCapableNoteDefaultsToOpenViews(): void {
    this.configureDefaultLenses();
    this.refreshGanttViews();
    this.graphTabs.refresh();
    for (const leaf of this.app.workspace.getLeavesOfType(BASES_GRAPH_VIEW)) {
      const view = leaf.view;
      if (view instanceof BasesGraphView) {
        view.setGraphCapableNoteDefaults(
          this.settings.defaultRootNodeProperties,
          this.settings.defaultActiveStyleRules,
          this.settings.defaultVisibleLinkTypes
        );
      }
    }
  }

  applyDefaultAutoExpandDroppedLinkTypesToOpenViews(): void {
    const enabled = this.settings.defaultAutoExpandDroppedLinkTypes;
    for (const leaf of this.app.workspace.getLeavesOfType(BASES_GRAPH_VIEW)) {
      const view = leaf.view;
      if (view instanceof BasesGraphView) {
        view.setDefaultAutoExpandDroppedLinkTypes(enabled);
      }
    }
  }

  applyRootNodeRingColorToOpenViews(): void {
    const color = this.settings.rootNodeRingColor;
    for (const leaf of this.app.workspace.getLeavesOfType(BASES_GRAPH_VIEW)) {
      const view = leaf.view;
      if (view instanceof BasesGraphView) {
        view.setRootNodeRingColor(color);
      }
    }
  }

  applyActiveNodeRingColorToOpenViews(): void {
    const color = this.settings.activeNodeRingColor;
    for (const leaf of this.app.workspace.getLeavesOfType(BASES_GRAPH_VIEW)) {
      const view = leaf.view;
      if (view instanceof BasesGraphView) {
        view.setActiveNodeRingColor(color);
      }
    }
  }

  applyNearestActiveLinkedNodeIndicatorToOpenViews(): void {
    const settings = {
      enabled: this.settings.nearestActiveLinkedNodeIndicatorEnabled,
      color: this.settings.nearestActiveLinkedNodeIndicatorColor,
      opacityPercent: this.settings.nearestActiveLinkedNodeIndicatorOpacityPercent,
      maxHops: this.settings.nearestActiveLinkedNodeMaxHops,
      maxVisited: this.settings.nearestActiveLinkedNodeMaxVisited
    };
    for (const leaf of this.app.workspace.getLeavesOfType(BASES_GRAPH_VIEW)) {
      const view = leaf.view;
      if (view instanceof BasesGraphView) {
        view.setNearestActiveLinkedNodeIndicator(settings);
      }
    }
  }

  refreshGanttShortcuts(): void {
    for (const leaf of this.app.workspace.getLeavesOfType(GANTT_VIEW)) {
      if (leaf.view instanceof GanttView) leaf.view.refreshShortcuts();
    }
  }

  applyShowAllLinkTypeBadgesKeyToOpenViews(): void {
    this.refreshGanttShortcuts();
    const key = this.settings.showAllLinkTypeBadgesKey;
    for (const leaf of this.app.workspace.getLeavesOfType(BASES_GRAPH_VIEW)) {
      const view = leaf.view;
      if (view instanceof BasesGraphView) {
        view.setShowAllLinkTypeBadgesKey(key);
      }
    }
  }

  applyFreezeGraphKeyToOpenViews(): void {
    this.refreshGanttShortcuts();
    const key = this.settings.freezeGraphKey;
    for (const leaf of this.app.workspace.getLeavesOfType(BASES_GRAPH_VIEW)) {
      const view = leaf.view;
      if (view instanceof BasesGraphView) {
        view.setFreezeGraphKey(key);
      }
    }
  }

  applyGraphPropertyKeysToOpenViews(): void {
    this.refreshGanttViews();
    const keys = this.settings.graphPropertyKeys;
    for (const leaf of this.app.workspace.getLeavesOfType(BASES_GRAPH_VIEW)) {
      const view = leaf.view;
      if (view instanceof BasesGraphView) {
        view.setGraphPropertyKeys(keys);
      }
    }
  }

  applyNoteTypeIdentifiersToOpenViews(): void {
    this.refreshMarkdownHeaders();
    this.refreshGanttViews();
    this.configureDefaultLenses();
    const identifiers = this.settings.noteTypeIdentifiers;
    for (const leaf of this.app.workspace.getLeavesOfType(BASES_GRAPH_VIEW)) {
      const view = leaf.view;
      if (view instanceof BasesGraphView) {
        view.setNoteTypeIdentifiers(identifiers);
      }
    }
  }

  applyNoteTypePropertyKeysToOpenViews(): void {
    this.refreshGanttViews();
    this.configureDefaultLenses();
    const linkTypeKeys = this.settings.linkTypePropertyKeys;
    const groupKeys = this.settings.groupPropertyKeys;
    for (const leaf of this.app.workspace.getLeavesOfType(BASES_GRAPH_VIEW)) {
      const view = leaf.view;
      if (view instanceof BasesGraphView) {
        view.setNoteTypePropertyKeys(linkTypeKeys, groupKeys);
      }
    }
  }

  applySubnodeOpacityToOpenViews(): void {
    const opacity = this.settings.subnodeOpacityPercent;
    for (const leaf of this.app.workspace.getLeavesOfType(BASES_GRAPH_VIEW)) {
      const view = leaf.view;
      if (view instanceof BasesGraphView) {
        view.setSubnodeOpacityPercent(opacity);
      }
    }
  }

  applyIconOpacityToOpenViews(): void {
    const opacity = this.settings.iconOpacityPercent;
    for (const leaf of this.app.workspace.getLeavesOfType(BASES_GRAPH_VIEW)) {
      const view = leaf.view;
      if (view instanceof BasesGraphView) {
        view.setIconOpacityPercent(opacity);
      }
    }
  }

  private isValidVaultFolderPath(path: string): boolean {
    if (!path) return false;
    if (path.includes("\\")) return false;
    if (path.includes(":")) return false;
    if (/[<>|"?*]/.test(path)) return false;
    if (path.startsWith(".") || path.includes("/.") || path.includes("../")) return false;
    return true;
  }

  async updateLinkTypeFolder(rawPath: string): Promise<boolean> {
    const normalized = normalizeFolderPath(rawPath);
    if (!this.isValidVaultFolderPath(normalized)) {
      return false;
    }
    if (normalized === this.settings.linkTypeFolder) {
      return true;
    }
    this.settings.linkTypeFolder = normalized;
    await this.savePluginSettings();
    return true;
  }

  private resolveLeafFile(leaf: WorkspaceLeaf | null): TFile | null {
    if (!leaf) return null;
    const viewFile = this.readLeafViewFile(leaf);
    if (viewFile instanceof TFile) {
      return viewFile;
    }
    const state = this.readLeafState(leaf);
    const path = String(state?.file ?? state?.filePath ?? "").trim();
    if (!path) return null;
    const abstractFile = this.app.vault.getAbstractFileByPath(path);
    return abstractFile instanceof TFile ? abstractFile : null;
  }

  private resolveActiveFileForLeaf(leaf: WorkspaceLeaf | null): TFile | null {
    const leafFile = this.resolveLeafFile(leaf);
    if (leafFile instanceof TFile) {
      return leafFile;
    }
    const activeFile = this.app.workspace.getActiveFile();
    return activeFile instanceof TFile ? activeFile : null;
  }

  private readLeafViewFile(leaf: WorkspaceLeaf): TFile | null {
    const view = leaf.view as unknown as { file?: unknown; getFile?: () => unknown };
    if (typeof view?.getFile === "function") {
      const file = view.getFile();
      if (file instanceof TFile) return file;
    }
    if (view?.file instanceof TFile) {
      return view.file;
    }
    return null;
  }

  private readLeafState(leaf: WorkspaceLeaf): Record<string, unknown> | null {
    const view = leaf.view as unknown as { getState?: () => unknown };
    if (typeof view?.getState !== "function") return null;
    const raw = view.getState();
    if (!raw || typeof raw !== "object") return null;
    return raw as Record<string, unknown>;
  }

  private async openFileInGraphView(file: TFile, leaf: WorkspaceLeaf): Promise<boolean> {
    if (this.isGraphTabLeaf(leaf)) {
      this.graphTabs.toggle(leaf, "graph");
      return true;
    }
    try {
      this.app.workspace.setActiveLeaf(leaf, { focus: true });
      await leaf.setViewState({
        type: BASES_GRAPH_VIEW,
        state: { file: file.path },
        active: true
      }, false);
      return true;
    } catch (error) {
      console.error("[BasesGraphPlugin] Failed to open graph view:");
      new Notice("Failed to open NosyGraph view. See console for details.");
      return false;
    }
  }

  private async openGraphTab(): Promise<void> {
    const sourceLeaf = this.app.workspace.getMostRecentLeaf();
    const root = sourceLeaf && this.isGraphTabLeaf(sourceLeaf) ? this.graphTabs.graphSourcePath(sourceLeaf) : null;
    const activeFile = root ? this.app.vault.getAbstractFileByPath(root) : this.resolveActiveFileForLeaf(sourceLeaf);
    const sourceFile = activeFile instanceof TFile && activeFile.extension === "md"
      ? activeFile
      : this.resolveLastGraphCapableFile();
    if (!(sourceFile instanceof TFile)) {
      new Notice("Open a Markdown note before creating a Graph Tab.");
      return;
    }

    this.lastGraphCapableFilePath = sourceFile.path;
    const leaf = this.app.workspace.getLeaf("tab");
    await leaf.setViewState({
      type: BASES_GRAPH_VIEW,
      state: {
        file: sourceFile.path,
        graphTab: true
      },
      active: true
    }, false);
    this.app.workspace.setActiveLeaf(leaf, { focus: true });
  }

  private resolveLastGraphCapableFile(): TFile | null {
    const file = this.app.vault.getAbstractFileByPath(this.lastGraphCapableFilePath);
    return file instanceof TFile && file.extension === "md" ? file : null;
  }

  private rememberGraphTabSourceLeaf(leaf: WorkspaceLeaf | null): void {
    if (!leaf || this.isGraphTabLeaf(leaf)) return;
    const file = this.resolveLeafFile(leaf);
    if (file instanceof TFile && file.extension === "md") {
      this.lastGraphTabSourceLeaf = leaf;
      if (this.isGraphCapableFile(file)) this.lastGraphCapableFilePath = file.path;
    }
  }

  private isGraphCapableFile(file: TFile): boolean {
    return isObsidianGraphCapable(this.app, file, this.app.metadataCache.getFileCache(file)?.frontmatter ?? {},
      this.settings.graphPropertyKeys, this.settings.defaultRootNodeProperties, this.settings.noteTypeIdentifiers.graph, this.defaultLenses);
  }

  private async openGraphTabNodeInMarkdown(graphLeaf: WorkspaceLeaf, pathRaw: string): Promise<void> {
    const path = String(pathRaw ?? "").trim();
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile) || file.extension !== "md") return;

    const graphGroup = this.readLeafGroup(graphLeaf);
    const candidates: WorkspaceLeaf[] = [];
    this.app.workspace.iterateAllLeaves((leaf) => {
      if (leaf === graphLeaf || this.isGraphTabLeaf(leaf)) return;
      if (leaf.view.getViewType() !== "markdown") return;
      if (graphGroup && this.readLeafGroup(leaf) !== graphGroup) return;
      candidates.push(leaf);
    });

    const remembered = this.lastGraphTabSourceLeaf;
    const targetLeaf = remembered && candidates.includes(remembered)
      ? remembered
      : candidates[0] ?? this.app.workspace.getLeaf("tab");
    await targetLeaf.setViewState({
      type: "markdown",
      state: { file: file.path },
      active: true
    }, true);
    this.lastGraphTabSourceLeaf = targetLeaf;
    this.app.workspace.setActiveLeaf(targetLeaf, { focus: true });
  }

  private isGraphTabLeaf(leaf: WorkspaceLeaf): boolean {
    return this.graphTabs.isGraphTab(leaf);
  }

  private readLeafGroup(leaf: WorkspaceLeaf): string {
    return this.graphTabs.sourceGroup(leaf);
  }

  private async openFileInMarkdownView(file: TFile, leaf: WorkspaceLeaf): Promise<void> {
    if (this.isGraphTabLeaf(leaf)) {
      this.graphTabs.toggle(leaf, "markdown");
      return;
    }
    await leaf.setViewState({
      type: "markdown",
      state: { file: file.path },
      active: true
    }, false);
  }

  private async createNewGraphNoteFromTemplate(): Promise<void> {
    const folderPath = this.resolvePreferredNewNoteFolderPath();
    const filePath = this.buildUniqueNotePath(folderPath, "Graph Note");
    const reserved = Object.entries(this.settings.graphPropertyKeys ?? {}).filter(([k]) => k !== "graphMarker").map(([, v]) => v);
    if (!validIdentifier(this.settings.noteTypeIdentifiers.graph, this.app, reserved)) {
      new Notice("Resolve the Graph identifier conflict in Note identifiers.");
      return;
    }
    if (this.settings.graphNoteTemplatePath) {
      await this.createGraphNoteWithCustomTemplate(folderPath, filePath);
      return;
    }
    const content = [
      "---",
      identifierYaml(this.settings.noteTypeIdentifiers.graph, this.app),
      ...(this.settings.defaultRootNodeProperties?.some(name => name.toLowerCase() === this.settings.graphPropertyKeys.rootNodes.toLowerCase()) ? [this.settings.graphPropertyKeys.rootNodes + ": []"] : []),
      `${this.settings.graphPropertyKeys.visibleLinkTypeLineStyle}: dashed`,
      `${this.settings.graphPropertyKeys.discoveredLinkLineStyle}: normal`,
      `${this.settings.graphPropertyKeys.autoExpandDroppedLinkTypes}: ${this.settings.defaultAutoExpandDroppedLinkTypes ? "true" : "false"}`,
      `${this.settings.graphPropertyKeys.graphForceGravity}: 0`,
      `${this.settings.graphPropertyKeys.graphForceRepellent}: 4000`,
      `${this.settings.graphPropertyKeys.graphNodeSize}: 6`,
      `${this.settings.graphPropertyKeys.graphNodeConnectionSizeMultiplier}: 1`,
      `${this.settings.graphPropertyKeys.graphVelocityNearRestThreshold}: 0.08`,
      `${this.settings.graphPropertyKeys.graphVelocityRestThreshold}: 0.015`,
      `${this.settings.graphPropertyKeys.showNodeIcons}: true`,
      "---",
      "",
      "# Graph Note",
      ""
    ].join("\n");

    try {
      const file = await this.app.vault.create(filePath, content);
      const leaf = this.resolveCurrentLeafForFile(file);
      if (await this.openFileInGraphView(file, leaf)) new Notice(`Created graph note: ${file.basename}`);
      else new Notice(`Graph note created but could not be opened: ${file.path}`);
    } catch (error) {
      console.error("[BasesGraphPlugin] Failed to create graph note:");
      new Notice("Failed to create graph note.");
    }
  }

  private async createGraphNoteWithCustomTemplate(folderPath: string, filePath: string): Promise<void> {
    const templatePath = this.settings.graphNoteTemplatePath;
    const template = this.app.vault.getAbstractFileByPath(templatePath);
    if (!(template instanceof TFile)) {
      new Notice(`Graph note template not found: ${templatePath}. Choose another template in NosyGraph settings.`);
      return;
    }
    if (template.extension.toLowerCase() !== "md") {
      new Notice(`Graph note template must be a Markdown file: ${templatePath}`);
      return;
    }
    const adapter = new ObsidianTemplaterAdapter(this.app);
    if (!adapter.canCreateNote()) {
      new Notice("Install and enable a compatible Templater plugin to create graph notes from a template.");
      return;
    }
    const folder = folderPath ? this.app.vault.getAbstractFileByPath(folderPath) : this.app.vault.getRoot();
    if (!(folder instanceof TFolder)) {
      new Notice(`Graph note destination folder not found: ${folderPath}`);
      return;
    }
    let file: TFile | undefined;
    try {
      const filename = filePath.slice(filePath.lastIndexOf("/") + 1).replace(/\.md$/i, "");
      file = await adapter.createNote(template, folder, filename);
      if (!(file instanceof TFile)) {
        new Notice("Templater did not create a graph note. Check Templater's messages and template.");
        return;
      }
      const identifier = this.settings.noteTypeIdentifiers.graph;
      let conflict = false;
      await this.app.vault.process(file, (content) => {
        const match = /^---\r?\n([\s\S]*?)^---(?:\r?\n|$)/m.exec(content);
        if (match && match.index !== 0) throw new Error("Frontmatter must start at the beginning of the template.");
        if (!match && /^---(?:\r?\n|$)/.test(content)) throw new Error("Unclosed frontmatter in rendered template.");
        const parsed: unknown = match && match[1].trim() ? parseYaml(match[1]) : {};
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Invalid frontmatter in rendered template.");
        const fm = parsed as Record<string, unknown>;
        const key = Object.keys(fm).find((name) => name.trim().toLowerCase() === identifier.property.trim().toLowerCase());
        if (key !== undefined) {
          if (frontmatterMatchesIdentifier(fm, identifier, this.app, file?.path)) return content;
          const addition = identifierFrontmatterValue(identifier, this.app);
          const previous = fm[key];
          const entries = Array.isArray(previous) ? previous : previous == null ? [] : [previous];
          if (match && Array.isArray(addition) && entries.every(item => typeof item === "string")
            && Object.keys(fm).filter(k => k.toLowerCase() === key.toLowerCase()).length === 1) {
            fm[key] = [...entries, ...addition];
            return "---\n" + stringifyYaml(fm).trimEnd() + "\n---\n" + content.slice(match[0].length);
          }
          conflict = true;
          return content;
        }
        const property = identifierYaml(identifier, this.app) + "\n";
        if (match) {
          const firstLine = content.indexOf("\n") + 1;
          return content.slice(0, firstLine) + property + content.slice(firstLine);
        }
        return `---\n${property}---\n${content}`;
      });
      const leaf = this.resolveCurrentLeafForFile(file);
      if (conflict) {
        await this.openFileInMarkdownView(file, leaf);
        new Notice(`Graph identifier conflicts in ${file.path}. Fix the template property or the graph identifier in NosyGraph settings.`);
        return;
      }
      if (await this.openFileInGraphView(file, leaf)) new Notice(`Created graph note: ${file.basename}`);
      else new Notice(`Graph note created but could not be opened: ${file.path}`);
    } catch (error) {
      console.error("[BasesGraphPlugin] Failed to create graph note from template:");
      new Notice(file ? `Graph note created at ${file.path}, but could not be processed or opened. See console.` : "Templater failed to create the graph note. See console.");
    }
  }

  private resolvePreferredNewNoteFolderPath(): string {
    const activeFile = this.app.workspace.getActiveFile();
    const folder = activeFile?.parent;
    if (folder instanceof TFolder) {
      return folder.path;
    }
    return "";
  }

  private buildUniqueNotePath(folderPath: string, baseName: string): string {
    const folder = String(folderPath ?? "").trim().replace(/^\/+|\/+$/g, "");
    const safeBaseName = String(baseName ?? "").trim() || "Graph Note";
    let index = 0;
    while (index < 10000) {
      const suffix = index === 0 ? "" : ` ${index + 1}`;
      const fileName = `${safeBaseName}${suffix}.md`;
      const candidate = folder ? `${folder}/${fileName}` : fileName;
      const existing = this.app.vault.getAbstractFileByPath(candidate);
      if (!existing) {
        return candidate;
      }
      index += 1;
    }
    return `${folder ? `${folder}/` : ""}${safeBaseName} ${Date.now()}.md`;
  }

  private async isGraphEmbedTargetFile(file: TFile): Promise<boolean> {
    if (await this.isGraphFile(file)) return true;
    try {
      const content = await this.app.vault.cachedRead(file);
      return /```o3graph[\s\S]*?```/im.test(content);
    } catch {
      return false;
    }
  }

  private isRecognizedGraphFile(file: TFile): boolean {
    return file.extension === "md";
  }

  private async isGraphFile(file: TFile): Promise<boolean> {
    if (file.extension === "md") return true;
    if (this.isRecognizedGraphFile(file)) return true;
    try {
      const content = await this.app.vault.cachedRead(file);
      if (/```o3graph[\s\S]*?```/im.test(content)) return true;
      return this.isGraphCapableFrontmatter(this.parseFrontmatterFromContent(content), file);
    } catch (error) {
      console.warn("[BasesGraphPlugin] Failed to inspect graph note:");
      return false;
    }
  }

  private parseFrontmatterFromContent(content: string): Record<string, unknown> {
    const match = String(content ?? "").match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
    if (!match) return {};
    try {
      const parsed = parseYaml(match[1] ?? "");
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? parsed as Record<string, unknown>
        : {};
    } catch {
      return {};
    }
  }

  private refreshMarkdownHeaders() {
    const leaves = new Set(this.app.workspace.getLeavesOfType("markdown"));
    for (const [leaf, actions] of this.markdownGraphSwitchActions) {
      if (leaves.has(leaf)) continue;
      actions.remove();
      this.markdownGraphSwitchActions.delete(leaf);
    }
    for (const [leaf, session] of this.markdownOptions) {
      if (!leaves.has(leaf)) session.close();
    }
    for (const leaf of leaves) this.syncMarkdownGraphSwitchAction(leaf);
  }

  private markdownProject(leaf: WorkspaceLeaf, file: TFile): boolean {
    return leaf.view.getViewType() === "markdown" && !this.isGraphTabLeaf(leaf)
      && this.readLeafViewFile(leaf) === file && file.extension === "md"
      && this.app.vault.getAbstractFileByPath(file.path) === file
      && frontmatterMatchesIdentifier(this.app.metadataCache.getFileCache(file)?.frontmatter,
        this.settings.noteTypeIdentifiers.graph, this.app, file.path);
  }

  private projectOptions(leaf: WorkspaceLeaf | null, checking: boolean): boolean {
    if (!leaf) return false;
    const view = leaf.view;
    if (view instanceof BasesGraphView || view instanceof GanttView) return view.projectOptions(checking);
    const file = this.readLeafViewFile(leaf);
    if (!(file instanceof TFile) || !this.markdownProject(leaf, file)) return false;
    const previous = this.markdownOptions.get(leaf);
    if (checking || previous?.current()) return true;
    previous?.close();
    const path = file.path;
    let dialog: LinkTypesModal | undefined;
    const current = (): boolean => this.markdownOptions.get(leaf) === session && leaf.view === view
      && file.path === path && this.app.vault.getAbstractFileByPath(path) === file
      && this.app.workspace.getLeavesOfType("markdown").includes(leaf) && this.markdownProject(leaf, file);
    const release = () => {
      if (this.markdownOptions.get(leaf) === session) this.markdownOptions.delete(leaf);
    };
    const session = { current, close: () => { release(); dialog?.close(); } };
    this.markdownOptions.set(leaf, session);
    const settings = this.settings;
    const fm = this.app.metadataCache.getFileCache(file)?.frontmatter ?? {};
    void resolveProjectMembership(this.app, file, fm, settings.graphPropertyKeys,
      settings.defaultRootNodeProperties, undefined, undefined, this.defaultLenses, settings.noteTypeIdentifiers.graph)
      .then(({ files }) => {
        if (!current()) return release();
        dialog = new LinkTypesModal(this.app, file, () => this.settings, () => files, current, release);
        dialog.open();
      }).catch((error: unknown) => {
        if (current()) new Notice("Could not open project options. " + String(error));
        release();
      });
    return true;
  }

  private syncMarkdownGraphSwitchAction(leaf: WorkspaceLeaf | null): void {
    if (!leaf) return;

    const session = this.markdownOptions.get(leaf);
    if (session && !session.current()) session.close();
    const previous = this.markdownGraphSwitchActions.get(leaf);
    if (previous?.matches()) return;
    if (previous) {
      previous.remove();
      this.markdownGraphSwitchActions.delete(leaf);
    }

    if (leaf.view.getViewType() !== "markdown" || this.isGraphTabLeaf(leaf)) return;

    const file = this.resolveLeafFile(leaf);
    if (!(file instanceof TFile)) return;
    if (file.extension !== "md") return;

    const view = leaf.view as unknown as {
      addAction?: (icon: string, title: string, callback: () => void) => HTMLElement;
    };
    if (typeof view.addAction !== "function") return;

    const openGraphAction = async (targetLeaf: WorkspaceLeaf): Promise<void> => {
      if (await this.isGraphFile(file) && leaf.view === view && this.resolveLeafFile(leaf) === file) {
        await this.openFileInGraphView(file, targetLeaf);
      }
    };
    let suppressPrimaryGraphActionUntil = 0;
    const suppressPrimaryGraphAction = (): void => {
      suppressPrimaryGraphActionUntil = Date.now() + 750;
    };
    const actionEl = view.addAction("share-2", "Open as NosyGraph", () => {
      if (Date.now() < suppressPrimaryGraphActionUntil) return;
      void openGraphAction(leaf);
    });
    actionEl.addEventListener("click", (event) => {
      if (!this.isMouseEvent(event, actionEl)) return;
      if (!this.shouldOpenGraphActionInNewTab(event)) return;
      suppressPrimaryGraphAction();
      event.preventDefault();
      event.stopImmediatePropagation();
      void openGraphAction(this.app.workspace.getLeaf("tab"));
    }, true);
    actionEl.addEventListener("auxclick", (event) => {
      if (event.button !== 1) return;
      suppressPrimaryGraphAction();
      event.preventDefault();
      event.stopImmediatePropagation();
      void openGraphAction(this.app.workspace.getLeaf("tab"));
    });
    actionEl.addEventListener("mousedown", (event) => {
      if (event.button !== 1) return;
      suppressPrimaryGraphAction();
      event.preventDefault();
      event.stopImmediatePropagation();
    });
    const gantt = view.addAction("chart-gantt", "Open as Gantt", () => {
      if (leaf.view === view && this.resolveLeafFile(leaf) === file && !this.isGraphTabLeaf(leaf)) {
        void leaf.setViewState({ type: GANTT_VIEW, state: { file: file.path }, active: true }, false);
      }
    });
    const path = file.path;
    const options = this.markdownProject(leaf, file)
      ? view.addAction("sliders-horizontal", "Project options…", () => {
        if (this.markdownGraphSwitchActions.get(leaf) === actions && leaf.view === view
          && file.path === path && this.readLeafViewFile(leaf) === file) this.projectOptions(leaf, false);
      }) : undefined;
    const actions = {
      matches: () => leaf.view === view && leaf.view.getViewType() === "markdown" && !this.isGraphTabLeaf(leaf)
        && this.readLeafViewFile(leaf) === file && file.path === path && file.extension === "md"
        && Boolean(options) === this.markdownProject(leaf, file),
      remove: () => { actionEl.remove(); gantt.remove(); options?.remove(); }
    };
    this.markdownGraphSwitchActions.set(leaf, actions);

    void this.isGraphFile(file).then((recognized) => {
      if (recognized) return;
      if (this.markdownGraphSwitchActions.get(leaf) !== actions) return;
      actions.remove();
      this.markdownGraphSwitchActions.delete(leaf);
    });
  }

  private isGraphCapableFrontmatter(frontmatter: Record<string, unknown>, file: TFile): boolean {
    return frontmatterMatchesIdentifier(frontmatter, this.settings.noteTypeIdentifiers.graph, this.app, file.path)
      || hasFrontmatterProperty(frontmatter, this.settings.graphPropertyKeys, "rootNodeProperties");
  }

  private resolveCurrentLeafForFile(file: TFile): WorkspaceLeaf {
    const recent = this.app.workspace.getMostRecentLeaf();
    if (recent && this.resolveLeafFile(recent)?.path === file.path) {
      return recent;
    }

    for (const leaf of this.app.workspace.getLeavesOfType("markdown")) {
      if (this.resolveLeafFile(leaf)?.path === file.path) {
        return leaf;
      }
    }

    for (const leaf of this.app.workspace.getLeavesOfType(BASES_GRAPH_VIEW)) {
      if (this.resolveLeafFile(leaf)?.path === file.path) {
        return leaf;
      }
    }

    return recent ?? this.app.workspace.getLeaf(false);
  }

  private shouldOpenGraphActionInNewTab(event: MouseEvent): boolean {
    return event.button === 1 || event.ctrlKey || event.metaKey;
  }

  applyDefaultBadgeFarViewThresholdToOpenViews(): void {
    const threshold = this.settings.defaultBadgeFarViewThreshold;
    for (const leaf of this.app.workspace.getLeavesOfType(BASES_GRAPH_VIEW)) {
      const view = leaf.view;
      if (view instanceof BasesGraphView) {
        view.setDefaultBadgeFarViewThreshold(threshold);
      }
    }
  }

  private async reconcileRenamedLinkTypeReference(file: TFile, oldPath: string): Promise<void> {
    const cache = this.app.metadataCache.getFileCache(file);
    const configuredFolder = normalizeFolderPath(this.settings.linkTypeFolder);
    const inConfiguredFolder = normalizeFolderPath(oldPath).startsWith(`${configuredFolder}/`)
      || normalizeFolderPath(file.path).startsWith(`${configuredFolder}/`);
    const isLinkType = inConfiguredFolder || frontmatterMatchesIdentifier(
      cache?.frontmatter,
      this.settings.noteTypeIdentifiers.linkType, this.app, file.path
    );
    const lensReference = this.defaultLenses.referencesFile(oldPath);
    if (!isLinkType && !lensReference) {
      if (this.settings.defaultLenses.length && file.extension === "md") this.applyGraphCapableNoteDefaultsToOpenViews();
      return;
    }

    const oldNormalized = String(oldPath ?? "").trim().replace(/\\/g, "/").replace(/\.md$/i, "");
    const oldBasename = oldNormalized.split("/").pop()?.toLowerCase() ?? "";
    const replacement = this.app.fileManager.generateMarkdownLink(file, "");
    let changed = false;
    if (lensReference) {
      this.settings.defaultLenses = this.defaultLenses.renamed(this.settings.defaultLenses, oldPath, replacement);
      changed = true;
    }
    const nextVisible = this.settings.defaultVisibleLinkTypes.map((value) => {
      const raw = String(value ?? "").trim();
      const linkpath = this.extractConfiguredLinkpath(raw).toLowerCase();
      const normalizedLinkpath = linkpath.replace(/^\//, "").replace(/\.md$/i, "");
      if (!normalizedLinkpath || (
        normalizedLinkpath !== oldNormalized.toLowerCase()
        && normalizedLinkpath !== oldBasename
      )) {
        return value;
      }
      changed = true;
      return replacement;
    });
    if (changed) this.settings.defaultVisibleLinkTypes = nextVisible;
    if (this.settings.defaultLenses.length) this.applyGraphCapableNoteDefaultsToOpenViews();
    if (!changed) return;
    await this.savePluginSettings();
  }

  private extractConfiguredLinkpath(rawValue: string): string {
    const raw = String(rawValue ?? "").trim();
    const wikiMatch = raw.match(/^\[\[([^|\]#]+)(?:#[^|\]]+)?(?:\|[^\]]+)?\]\]$/);
    const markdownMatch = raw.match(/^\[[^\]]*\]\(([^)#]+)(?:#[^)]*)?\)$/);
    const linkpath = String(wikiMatch?.[1] ?? markdownMatch?.[1] ?? raw).trim().replace(/^<|>$/g, "");
    try {
      return decodeURIComponent(linkpath);
    } catch {
      return linkpath;
    }
  }
}

class O3GraphEmbedRenderChild extends MarkdownRenderChild {
  private engine: GraphEngine | null = null;
  private hostEl: HTMLDivElement | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private graphFilesForRender: TFile[] = [];
  private labelsForRender = new Map<string, string>();
  private visibleLinkTypesForRender: string[] = [];
  private visibleLinkTypeDefinitionsForRender: O3LinkType[] = [];
  private activeEdgeDefinitionsForRender: O3LinkType[] = [];
  private overlayEdgeDefinitionsForRender: O3LinkType[] = [];
  private knownEdgeDefinitionsForRender: O3LinkType[] = [];
  private visibleLinkTypeLineStyleForRender: GraphLineStyle = "dashed";
  private discoveredLinkLineStyleForRender: GraphLineStyle = "normal";
  private runtimeStateForRender: O3GraphRuntimeState | null = null;
  private graphStateModel: O3GraphState | null = null;
  private graphStateStore: O3GraphStateStore | null = null;
  private suppressGraphFileReloadUntil = 0;
  private viewportPersistTimer: number | null = null;
  private readonly graphTabSurface = Symbol();
  private stopGraphTabSubscription?: () => void;
  private graphTabSelectionTimer?: number;

  constructor(
    containerEl: HTMLElement,
    private appRef: App,
    private graphFile: TFile,
    private settings: BasesGraphPluginSettings,
    private badgeInput: GraphBadgeInputIntegration,
    private nodeCutHost: ObsidianGraphNodeCutHost,
    private graphTabs: ObsidianGraphTabController
  ) {
    super(containerEl);
  }

  onload(): void {
    this.registerEvent(this.appRef.metadataCache.on("changed", (file) => {
      const engine = this.engine;
      if (!engine || isGraphNodeCutHolder(this.appRef, file.path)) return;
      const frontmatter = this.readFrontmatter(file);
      const isLinkType = frontmatterMatchesIdentifier(frontmatter, this.settings.noteTypeIdentifiers.linkType, this.appRef, file.path);
      if (isLinkType || this.knownEdgeDefinitionsForRender.some(({ definitionId }) => definitionId === file.path)) {
        if (isLinkType && engine.refreshLinkTypeBadgeIcon(new O3LinkType(file, frontmatter, this.settings.linkTypePropertyKeys))) return;
        this.refreshEmbedLinkTypeConfiguration(engine);
        return;
      }
      engine.reconcileBadgeClipboardMetadata(file);
      engine.refreshOpenLensDefinitionsForSourcePath(file.path);
      engine.refreshMetadataRelationshipEdges(file);
    }));
    this.registerEvent(this.appRef.vault.on("rename", (file, oldPath) => {
      if (this.engine && this.knownEdgeDefinitionsForRender.some(({ definitionId }) => definitionId === oldPath)) {
        this.refreshEmbedLinkTypeConfiguration(this.engine);
      }
    }));
    this.registerEvent(this.appRef.vault.on("delete", (file) => {
      if (this.engine && this.knownEdgeDefinitionsForRender.some(({ definitionId }) => definitionId === file.path)) {
        this.refreshEmbedLinkTypeConfiguration(this.engine);
      }
    }));
    this.registerEvent(this.appRef.vault.on("modify", (file) => {
      if (!(file instanceof TFile)) return;
      if (file.path !== this.graphFile.path) return;
      if (Date.now() < this.suppressGraphFileReloadUntil || isBadgeMembershipWriteActive(this.appRef, file.path) || isGraphNodeCutHolder(this.appRef, file.path)) return;
      void this.mountAsync();
    }));
    void this.mountAsync();
  }

  onunload(): void {
    this.stopGraphTabObservation();
    this.graphTabs.removeEmbed(this.graphTabSurface);
    if (this.viewportPersistTimer !== null) {
      window.clearTimeout(this.viewportPersistTimer);
      this.viewportPersistTimer = null;
    }
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.engine?.destroy();
    this.engine = null;
    this.hostEl = null;
  }

  refreshAfterBadgeClipboardBatch: GraphBadgeBatchCommitted = (write, result) => {
    this.engine?.refreshAfterBadgeClipboardBatch(write, result);
  };

  async refreshAfterBadgeMembership(result: GraphBadgeMembershipResult): Promise<void> {
    const { destination } = result;
    const engine = this.engine;
    if (!engine || !destination) return;
    if (destination.lensDefinitionId) {
      engine.refreshAfterEnclosingLensMembership(destination, result.changedFilePaths);
      return;
    }
    for (const path of result.changedFilePaths) {
      const isGraphFile = path === this.graphFile.path;
      const instances = engine.getEmbeddedGraphInstances(path);
      if (!isGraphFile && !instances.length) continue;
      const owner = this.appRef.vault.getAbstractFileByPath(path);
      if (!(owner instanceof TFile)) continue;
      if (isGraphFile) this.suppressGraphFileReloadUntil = Date.now() + 500;
      const content = await this.appRef.vault.read(owner);
      if (engine !== this.engine || this.appRef.vault.getAbstractFileByPath(path) !== owner) return;
      const yaml = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(content)?.[1];
      const parsed: unknown = yaml ? parseYaml(yaml) : undefined;
      const frontmatter = parsed && typeof parsed === "object" ? { ...parsed } : {};
      await this.refreshRootMembership(engine, owner, frontmatter);
    }
  }

  private async refreshRootMembership(engine: GraphEngine, owner: TFile, frontmatter: Record<string, unknown>, reconcileCutMembership = false): Promise<void> {
    const path = owner.path;
    if (path === this.graphFile.path) {
      this.suppressGraphFileReloadUntil = Date.now() + 2000;
      const model = this.graphStateModel ?? new O3GraphState(owner);
      model.migrateToCurrentLayout(engine.getRuntimeNodeSnapshots());
      model.state.viewport = engine.getViewportSnapshot();
      this.graphStateModel = model;
      this.runtimeStateForRender = model.state;
      this.updateEmbedGraph(engine, frontmatter, this.readPersistedGraphViewState());
    }
    for (const instance of engine.getEmbeddedGraphInstances(path)) {
      const definition = await this.loadEmbeddedGraphDefinition(path, instance.ancestry, frontmatter);
      if (engine !== this.engine) return;
      if (!definition || !engine.getEmbeddedGraphInstances(path).some(({ instanceId }) => instanceId === instance.instanceId)) continue;
      const snapshots = engine.getEmbeddedGraphSnapshotsForInstance(instance.instanceId);
      engine.replaceEmbeddedGraphInstance(instance.originNodeId, {
        ...definition, snapshots: reconcileRootSnapshots(snapshots, definition.snapshots)
      }, true, reconcileCutMembership);
    }
  }

  getCutSource(): TFile | null {
    return this.engine ? this.graphFile : null;
  }

  private stopGraphTabObservation(): void {
    this.stopGraphTabSubscription?.();
    this.stopGraphTabSubscription = undefined;
    if (this.graphTabSelectionTimer !== undefined) window.clearTimeout(this.graphTabSelectionTimer);
    this.graphTabSelectionTimer = undefined;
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

  isCutNoteVisible(path: string): boolean {
    return this.engine?.hasVisibleNodeForSourcePath(path) ?? false;
  }

  async copySelectedNodeLinksToClipboard(): Promise<void> {
    await this.nodeCutHost.copy(this, this.engine?.getSelectedNodePaths() ?? []);
  }

  async refreshAfterCut(changes: readonly GraphCutChange[]): Promise<void> {
    const engine = this.engine;
    if (!engine) return;
    engine.reconcileAfterPropertyCut(changes);
    for (const { file, frontmatter, rootMembership, properties } of changes) {
      if (this.engine !== engine) return;
      if (file !== this.graphFile && !engine.getEmbeddedGraphInstances(file.path).length) continue;
      const config = resolveEffectiveRootProperties(frontmatter, this.settings.graphPropertyKeys, this.settings.defaultRootNodeProperties);
      if (!rootMembership && !config.propertyKeys.some(key => properties.has(key.trim().toLowerCase()))) continue;
      await this.refreshRootMembership(engine, file, frontmatter, true);
    }
    engine.removeStaleCutSelection();
  }

  private async mountAsync(): Promise<void> {
    this.stopGraphTabObservation();
    if (this.viewportPersistTimer !== null) {
      window.clearTimeout(this.viewportPersistTimer);
      this.viewportPersistTimer = null;
    }
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.engine?.destroy();
    this.engine = null;

    this.containerEl.empty();

    const host = this.containerEl.createDiv({ cls: "o3-graph-transclusion" });
    setStyle(host, "position", "relative");
    setStyle(host, "display", "block");
    setStyle(host, "width", "100%");
    setStyle(host, "minWidth", "280px");
    setStyle(host, "height", "420px");
    setStyle(host, "minHeight", "320px");
    setStyle(host, "border", "1px solid var(--background-modifier-border)");
    setStyle(host, "borderRadius", "8px");
    setStyle(host, "overflow", "hidden");
    setStyle(host, "background", "var(--background-secondary)");
    this.hostEl = host;

    this.graphStateModel = await this.readGraphStateModelForEmbed();
    this.runtimeStateForRender = this.graphStateModel?.state ?? null;
    const persisted = this.readPersistedGraphViewState();
    const persistedGraphSettings = this.readPersistedGraphSettings(persisted);

    const initialSettings = {
      repulsionStrength: persistedGraphSettings.repulsionStrength,
      centerStrength: persistedGraphSettings.centerStrength,
      nodeRadius: persistedGraphSettings.nodeRadius,
      nodeConnectionSizeMultiplier: persistedGraphSettings.nodeConnectionSizeMultiplier,
      nearRestVelocityThreshold: persistedGraphSettings.nearRestVelocityThreshold,
      restVelocityThreshold: persistedGraphSettings.restVelocityThreshold,
      textFadeThreshold: persistedGraphSettings.textFadeThreshold
    };
    const engine = new GraphEngine(host, this.appRef, {
      initialSettings,
      initialLayoutId: persistedGraphSettings.layoutId,
      nodeDragHoldDurationMs: this.settings.defaultNodeDragHoldDurationMs,
      disableDefaultLinkTypeList: false,
      initialRootNodeRingColor: this.settings.rootNodeRingColor,
      initialActiveNodeRingColor: this.settings.activeNodeRingColor,
      initialShowAllLinkTypeBadgesKey: this.settings.showAllLinkTypeBadgesKey,
      initialFreezeGraphKey: this.settings.freezeGraphKey,
      initialSubnodeOpacityPercent: this.settings.subnodeOpacityPercent,
      initialIconOpacityPercent: this.settings.iconOpacityPercent,
      graphPropertyKeys: this.settings.graphPropertyKeys,
      linkTypePropertyKeys: this.settings.linkTypePropertyKeys,
      initialLinkTypeMenuSize: this.runtimeStateForRender?.linkTypeMenu,
      onLinkTypeMenuSizeChange: (size) => {
        this.handleLinkTypeMenuSizeChanged(size);
      },
      onSettingsChange: (settings) => {
        void this.handleSimulationSettingsChanged(settings);
      },
      onGraphLinkBadgeDrop: (request) => {
        return new ObsidianGraphLinkMutationHandler(this.appRef).applyBadgeDrop(request);
      },
      shouldAutoExpandDroppedLinkTypes: () => this.shouldAutoExpandDroppedLinkTypes(),
      getMembershipOwnerPath: () => this.graphFile.path,
      onCutSelectedNodes: selection => this.nodeCutHost.cut(this, selection),
      canCutSelectedNodes: selection => this.nodeCutHost.canCut(this, selection),
      onCopySelectedNodeLinks: () => this.copySelectedNodeLinksToClipboard(),
      onGraphLinkInputRequested: (request) => requestGraphBadgeInput(this.appRef, request, this.badgeInput, () => this.settings),
      onNodeOpen: (request) => {
        return new ObsidianGraphNodeOpenHandler(this.appRef).openNode(request);
      },
      onEmbeddedRootRemoveRequested: payload => this.removeEmbeddedRootNode(payload.ownerGraphPath, payload.sourcePath),
      onAddRootNodeRequested: (context) => {
        return this.requestRootNodeInput(context?.ownerPath ?? null);
      },
      isGraphNote: (path) => this.isLensExpandablePath(path),
      onEmbeddedGraphExpansionRequested: (payload) => {
        if (payload.linkTypeId) {
          return this.engine?.getLensEmbeddedGraphDefinition(
            payload.originNodeId,
            payload.linkTypeId,
            payload.ancestry
          ) ?? null;
        }
        return this.loadEmbeddedGraphDefinition(payload.graphPath, payload.ancestry);
      },
      onBadgeExpansionToggled: (sourceNodeId, sourcePath, linkType, expanded, _expansionId, parentExpansionId) => {
        if (!this.graphStateModel) return;
        const changed = this.graphStateModel.setExpansionStatus(
          sourceNodeId,
          sourcePath,
          linkType,
          expanded,
          parentExpansionId
        );
        if (!changed) return;
      }
    });
    this.engine = engine;
    host.addEventListener("dragover", event => {
      if (event.defaultPrevented || engine !== this.engine) return;
      const drop = new GraphRootDrop(this.appRef, this.graphFile);
      if (!drop.canAcceptGraphDrop(event.dataTransfer)) return;
      event.preventDefault();
    });
    host.addEventListener("drop", event => {
      if (event.defaultPrevented || engine !== this.engine) return;
      void this.dropRoots(event);
    });
    engine.init();
    const publishSelection = this.graphTabs.embedPublisher(this.graphTabSurface, this.containerEl);
    const publish = (interacted = false) => publishSelection(this.graphFile.path, engine.readGraphTabSelection(), interacted);
    this.stopGraphTabSubscription = engine.observeGraphTab(() => publish(true), () => {
      if (this.graphTabSelectionTimer !== undefined) return;
      this.graphTabSelectionTimer = window.setTimeout(() => {
        this.graphTabSelectionTimer = undefined;
        publish();
      }, 32);
    });
    engine.onNodePositionChanged = (path, x, y) => {
      void this.handleNodePositionChanged(path, x, y);
    };
    engine.onViewportChanged = (viewport, options) => {
      this.handleViewportChanged(viewport, options);
    };

    this.resizeObserver = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (!rect) return;
      engine.handleResize(rect.width, rect.height, { reheat: false });
    });
    this.resizeObserver.observe(host);

    this.updateEmbedGraph(engine, this.readFrontmatter(this.graphFile), persisted);
    publish();
    this.ensureInitialEmbedViewport(0);
  }

  private updateEmbedGraph(engine: GraphEngine, fm: Record<string, unknown>, persisted: Record<string, unknown>): void {
    const rootsFromFrontmatter = this.resolveRootNodeFilesFromGraphFrontmatter(fm);
    const graphFiles = rootsFromFrontmatter.slice(0, Math.max(1, Math.round(this.settings.defaultSourceLimit)));

    const activeLinkTypes = this.resolveActiveLinkTypesFromFrontmatter(fm);
    const overlayLinkTypes = this.resolveActiveLinkTypesFromFrontmatter(fm, "activeOverlayLinkTypes");
    const activePropertiesFromDefinitions = activeLinkTypes
      .map((lt) => String(lt.property ?? "").trim().toLowerCase())
      .filter(Boolean);
    const { selectors: visibleLinkTypes, definitions: visibleLinkTypeDefinitions, registry } =
      this.resolveVisibleLinkTypeConfiguration(fm, activeLinkTypes, this.graphFile.path, overlayLinkTypes);
    this.visibleLinkTypesForRender = visibleLinkTypes;
    this.visibleLinkTypeDefinitionsForRender = visibleLinkTypeDefinitions;
    this.activeEdgeDefinitionsForRender = activeLinkTypes;
    this.overlayEdgeDefinitionsForRender = overlayLinkTypes;
    this.knownEdgeDefinitionsForRender = registry;
    const visibleLinkTypeLineStyle = this.readGraphLineStyle(fm, "visibleLinkTypeLineStyle", "dashed");
    const discoveredLinkLineStyle = this.readGraphLineStyle(fm, "discoveredLinkLineStyle", "normal");
    const showNodeIcons = this.readGraphBoolean(fm, "showNodeIcons", true);
    this.visibleLinkTypeLineStyleForRender = visibleLinkTypeLineStyle;
    this.discoveredLinkLineStyleForRender = discoveredLinkLineStyle;
    const persistedSelectedTypes = this.normalizeStringArray(persisted.activeLinkTypes);
    const selectedTypes = activePropertiesFromDefinitions.length > 0
      ? activePropertiesFromDefinitions
      : persistedSelectedTypes;

    const labels = new Map<string, string>();
    for (const file of graphFiles) {
      labels.set(file.path, file.basename ?? file.name);
    }
    this.graphFilesForRender = [...graphFiles];
    this.labelsForRender = new Map(labels);
    engine.setActiveLinkTypes(activeLinkTypes);
    engine.setSelectedLinkTypes(selectedTypes);
    engine.setHideNodesWithoutSelectedLinkTypes(this.readPersistedGraphSettings(persisted).hideNodesWithoutSelectedLinkTypes);
    engine.updateGraph(graphFiles, {
      labels,
      linkTypeSourceFiles: graphFiles,
      nodeLimit: Math.max(1, Math.round(this.settings.defaultNodeLimit)),
      visibleLinkTypes,
      visibleLinkTypeDefinitions,
      edgeLinkTypeDefinitions: activeLinkTypes,
      knownLinkTypeDefinitions: registry,
      overlayLinkTypes: overlayLinkTypes.map(({ definitionId }) => definitionId),
      overlayLinkTypeDefinitions: overlayLinkTypes,
      visibleLinkTypeLineStyle,
      discoveredLinkLineStyle,
      showNodeIcons,
      disableLinkTypeDiscovery: false,
      graphState: this.runtimeStateForRender,
      debugMeta: {
        graphEmbed: true,
        graphNote: this.graphFile.path
      }
    });
    this.replayPersistedBadgeExpansions();

  }

  private refreshEmbedLinkTypeConfiguration(engine: GraphEngine): void {
    this.updateEmbedGraph(engine, this.readFrontmatter(this.graphFile), this.readPersistedGraphViewState());
    engine.refreshOpenLensDefinitions();
  }

  private resolveActiveLinkTypesFromFrontmatter(
    frontmatter: Record<string, unknown>,
    key: "activeLinkTypes" | "activeOverlayLinkTypes" = "activeLinkTypes",
    ownerPath = this.graphFile.path
  ): O3LinkType[] {
    const files = this.resolveFilesFromGraphValue(
      readFrontmatterPropertyByKey(frontmatter, this.settings.graphPropertyKeys, key) ?? [], ownerPath
    );
    const out: O3LinkType[] = [];
    for (const file of files) {
      const fm = this.readFrontmatter(file);
      if (!frontmatterMatchesIdentifier(fm, this.settings.noteTypeIdentifiers.linkType, this.appRef, file.path)) continue;
      out.push(new O3LinkType(file, fm, this.settings.linkTypePropertyKeys));
    }
    return out;
  }

  private resolveVisibleLinkTypeConfiguration(
    frontmatter: Record<string, unknown>, active: O3LinkType[], ownerPath: string, overlays: O3LinkType[] = []
  ): { selectors: string[]; definitions: O3LinkType[]; registry: O3LinkType[] } {
    const entries = this.normalizeStringArray(
      hasFrontmatterProperty(frontmatter, this.settings.graphPropertyKeys, "visibleLinkTypes")
        ? readFrontmatterPropertyByKey(frontmatter, this.settings.graphPropertyKeys, "visibleLinkTypes") ?? []
        : this.settings.defaultVisibleLinkTypes,
      false
    );
    const byPath = new Map([...this.collectLinkTypeDefinitions(), ...active, ...overlays].map((definition) => [definition.definitionId, definition]));
    const resolveReference = (path: string): string | undefined => {
      const file = this.appRef.metadataCache.getFirstLinkpathDest(path, ownerPath);
      if (!(file instanceof TFile)) return undefined;
      if (!byPath.has(file.path)) {
        const fm = this.readFrontmatter(file);
        if (frontmatterMatchesIdentifier(fm, this.settings.noteTypeIdentifiers.linkType, this.appRef, file.path)) {
          byPath.set(file.path, new O3LinkType(file, fm, this.settings.linkTypePropertyKeys));
        }
      }
      return file.path;
    };
    const selectors = entries.map((entry) => resolveVisibleRelationshipSelector(entry, [...byPath.values()], resolveReference));
    const registry = [...byPath.values()];
    return { selectors, definitions: resolveVisibleRelationshipDefinitions(selectors, registry, active), registry };
  }

  private collectLinkTypeDefinitions(): O3LinkType[] {
    const configuredFolder = normalizeFolderPath(this.settings.linkTypeFolder);
    const files = this.appRef.vault
      .getMarkdownFiles()
      .filter((file) => !configuredFolder || file.path.startsWith(`${configuredFolder}/`) || file.path === configuredFolder);
    const out: O3LinkType[] = [];
    for (const file of files) {
      const fm = this.readFrontmatter(file);
      if (!frontmatterMatchesIdentifier(fm, this.settings.noteTypeIdentifiers.linkType, this.appRef, file.path)) continue;
      out.push(new O3LinkType(file, fm, this.settings.linkTypePropertyKeys));
    }
    return out;
  }

  private resolveRootNodeFilesFromGraphFrontmatter(frontmatter: Record<string, unknown>): TFile[] {
    return this.resolveRootNodeFilesForFile(this.graphFile, frontmatter);
  }

  private resolveBodyLinkFiles(sourceFile: TFile): TFile[] {
    const cache = this.appRef.metadataCache.getFileCache(sourceFile);
    const links = Array.isArray(cache?.links) ? cache.links : [];
    const files: TFile[] = [];
    const seen = new Set<string>();
    for (const link of links) {
      const linkText = String(link.link ?? "").trim();
      if (!linkText) continue;
      const file = this.appRef.metadataCache.getFirstLinkpathDest(linkText, sourceFile.path);
      if (!(file instanceof TFile) || seen.has(file.path)) continue;
      seen.add(file.path);
      files.push(file);
    }
    return files;
  }

  private isLensExpandablePath(pathRaw: string): boolean {
    const path = String(pathRaw ?? "").trim();
    if (!path) return false;
    const file = this.appRef.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) return false;
    const frontmatter = this.readFrontmatter(file);
    if (frontmatterMatchesIdentifier(frontmatter, this.settings.noteTypeIdentifiers.graph, this.appRef, file.path)) return true;
    if (resolveEffectiveRootProperties(frontmatter, this.settings.graphPropertyKeys, this.settings.defaultRootNodeProperties).authoritative) return true;

    const hasConfiguredProperties = hasFrontmatterProperty(frontmatter, this.settings.graphPropertyKeys, "rootNodeProperties");
    const propertyNames = hasConfiguredProperties
      ? this.collectRootNodePropertyNames(
          readFrontmatterPropertyByKey(frontmatter, this.settings.graphPropertyKeys, "rootNodeProperties")
        )
      : this.settings.defaultRootNodeProperties
          .map((property) => String(property ?? "").trim())
          .filter(Boolean);
    if (propertyNames.length === 0) return false;

    for (const propertyName of propertyNames) {
      const property = String(propertyName ?? "").trim();
      if (!property) continue;
      if (property.toLowerCase() === NONE_LINK_TYPE.toLowerCase()) {
        if (this.resolveBodyLinkFiles(file).length > 0) return true;
        continue;
      }
      if (this.resolveFilesFromGraphValue(readFrontmatterProperty(frontmatter, property)).length > 0) {
        return true;
      }
    }
    return false;
  }

  private async loadEmbeddedGraphDefinition(
    graphPathRaw: string,
    ancestryRaw: string[],
    membershipFrontmatter?: Record<string, unknown>
  ): Promise<EmbeddedGraphDefinition | null> {
    const graphPath = String(graphPathRaw ?? "").trim();
    const ancestry = Array.from(new Set(
      [
        ...(ancestryRaw ?? []),
        this.graphFile.path
      ].map((path) => String(path ?? "").trim()).filter(Boolean)
    ));
    if (!graphPath || ancestry.includes(graphPath)) return null;
    const file = this.appRef.vault.getAbstractFileByPath(graphPath);
    if (!(file instanceof TFile)) return null;
    const frontmatter = membershipFrontmatter ?? this.readFrontmatter(file);
    if (!membershipFrontmatter && !this.isLensExpandablePath(file.path)) return null;

    const store = new O3GraphStateStore(this.appRef, file, this.settings.graphPropertyKeys);
    const state = await store.read();
    const colorRaw = readFrontmatterPropertyByKey(frontmatter, this.settings.graphPropertyKeys, "graphContainerColor");
    const forceRaw = Number(readFrontmatterPropertyByKey(frontmatter, this.settings.graphPropertyKeys, "graphContainerLinkForce"));
    const activeLinkTypes = this.resolveActiveLinkTypesFromFrontmatter(frontmatter, "activeLinkTypes", file.path);
    const { selectors: visibleLinkTypes, definitions: visibleLinkTypeDefinitions } =
      this.resolveVisibleLinkTypeConfiguration(frontmatter, activeLinkTypes, file.path);
    let snapshots = state.toRuntimeNodeSnapshots();
    const roots = this.resolveRootNodeFilesForFile(file, frontmatter);
    const configured = roots.map((root, index) => ({
      nodeId: root.path,
      path: root.path,
      x: (index % 4) * 100,
      y: Math.floor(index / 4) * 100,
      pinned: false,
      origin: { kind: "root" as const },
      badges: {}
    }));
    snapshots = reconcileRootSnapshots(snapshots, configured);
    return {
      graphPath,
      color: String(colorRaw ?? "").trim() || "#6e96dc",
      colorSource: String(colorRaw ?? "").trim() ? "explicit" : "default",
      linkForce: Number.isFinite(forceRaw) ? Math.max(0, Math.min(1, forceRaw)) : 0.015,
      snapshots,
      ancestry,
      linkTypes: activeLinkTypes,
      visibleLinkTypes,
      visibleLinkTypeDefinitions,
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

  private resolveRootNodeFilesForFile(file: TFile, frontmatter: Record<string, unknown>): TFile[] {
    const roots = resolveEffectiveRootProperties(frontmatter, this.settings.graphPropertyKeys, this.settings.defaultRootNodeProperties);
    const files = roots.propertyKeys.flatMap((property) => resolveGraphPropertyFiles(this.appRef, frontmatter[property], file.path));
    if (roots.propertyNames.some((property) => property.toLowerCase() === NONE_LINK_TYPE.toLowerCase())) {
      files.push(...this.resolveBodyLinkFiles(file));
    }
    return [...new Map(files.map((candidate) => [candidate.path, candidate])).values()];
  }

  private async requestRootNodeInput(ownerPath?: string | null): Promise<void> {
    const contextPath = String(ownerPath ?? "").trim();
    const ownerFile = this.appRef.vault.getAbstractFileByPath(contextPath || this.graphFile.path);
    if (!(ownerFile instanceof TFile)) return;
    const file = await new ObsidianGraphRootInputHandler(this.appRef).requestRootFile(ownerFile.path);
    if (!(file instanceof TFile)) return;
    await this.addEmbedFiles(ownerFile, [file]);
  }

  private async readRootFrontmatter(owner: TFile): Promise<Record<string, unknown>> {
    const text = await this.appRef.vault.read(owner);
    const normalized = text.replace(/\r\n/g, "\n");
    if (!normalized.startsWith("---\n")) return {};
    const match = normalized.match(/^---\n([\s\S]*?)^---(?:\n|$)/m);
    if (!match) {
      if (/^---\n/.test(normalized)) throw new Error("Unclosed YAML frontmatter in " + owner.path);
      return {};
    }
    const parsed = parseYaml(match[1]);
    if (parsed === null || parsed === undefined) return {};
    if (typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Frontmatter in " + owner.path + " is not an object");
    return parsed as Record<string, unknown>;
  }

  private async removeEmbeddedRootNode(graphPathRaw: string, sourcePathRaw: string): Promise<void> {
    const owner = this.appRef.vault.getAbstractFileByPath(graphPathRaw);
    if (!(owner instanceof TFile)) return;
    const target = this.appRef.vault.getAbstractFileByPath(sourcePathRaw);
    if (!(target instanceof TFile)) return;
    const engine = this.engine;
    if (!engine) return;
    const changed = await new ObsidianGraphRootPropertyMutationHandler(this.appRef).removeRoot(owner, target, () => this.readRootFrontmatter(owner), fm => writableRootProperties(fm, this.settings.graphPropertyKeys, this.settings.defaultRootNodeProperties), () => engine === this.engine);
    if (changed && engine === this.engine) {
      const fm = await this.readRootFrontmatter(owner);
      if (engine === this.engine) await this.refreshRootMembership(engine, owner, fm, true);
    }
  }

  private async addEmbedFiles(owner: TFile, files: TFile[]): Promise<void> {
    const engine = this.engine;
    if (!engine) return;
    const read = () => this.readRootFrontmatter(owner);
    const count = await new ObsidianGraphRootPropertyMutationHandler(this.appRef).addTopLevel(
      owner,
      files,
      read,
      fm => writableRootProperties(fm, this.settings.graphPropertyKeys, this.settings.defaultRootNodeProperties),
      file => "[[" + file.path.replace(/\.md$/, "") + "]]",
      () => offerRootConfiguration(this.appRef, owner, this.settings.graphPropertyKeys.rootNodeProperties),
      () => engine === this.engine
    );
    if (count > 0) {
      const fm = await this.readRootFrontmatter(owner);
      if (engine === this.engine && this.appRef.vault.getAbstractFileByPath(owner.path) === owner) {
        await this.refreshRootMembership(engine, owner, fm);
      }
    }
  }

  private async dropRoots(event: DragEvent): Promise<void> {
    if (!this.engine) return;
    const path = this.engine.getEmbeddedGraphPathAtClientPosition(event.clientX, event.clientY) || this.graphFile.path;
    const abstract = this.appRef.vault.getAbstractFileByPath(path);
    if (!(abstract instanceof TFile)) return;
    const owner = abstract;
    const files = new GraphRootDrop(this.appRef, owner).resolveDroppedRootFiles(event.dataTransfer);
    if (!files.length) return;
    event.preventDefault();
    event.stopPropagation();
    await this.addEmbedFiles(owner, files);
  }

  private collectRootNodePropertyNames(raw: unknown): string[] {
    const out: string[] = [];
    const seen = new Set<string>();
    const add = (value: unknown): void => {
      if (value == null) return;
      if (Array.isArray(value)) {
        for (const item of value) add(item);
        return;
      }
      const text = String(value ?? "").trim();
      const parts = text.split(/[\s,;]+/).map((part) => part.trim()).filter(Boolean);
      for (const part of parts.length > 0 ? parts : [text]) {
        const normalized = part.toLowerCase();
        if (!part || seen.has(normalized)) continue;
        seen.add(normalized);
        out.push(part);
      }
    };
    add(raw);
    return out;
  }

  private resolveFilesFromGraphValue(raw: unknown, ownerPath = this.graphFile.path): TFile[] {
    const rawValues: string[] = [];
    if (typeof raw === "string") {
      rawValues.push(...raw.split(",").map((v) => v.trim()).filter(Boolean));
    } else if (Array.isArray(raw)) {
      for (const item of raw) {
        if (typeof item !== "string") continue;
        const value = item.trim();
        if (!value) continue;
        rawValues.push(value);
      }
    }

    const out: TFile[] = [];
    const seen = new Set<string>();
    for (const value of rawValues) {
      const match = value.match(/^\[\[([^|\]]+)/);
      const linkPath = (match ? match[1] : value).trim();
      if (!linkPath) continue;
      const file = this.appRef.metadataCache.getFirstLinkpathDest(linkPath, ownerPath);
      if (!(file instanceof TFile)) continue;
      if (seen.has(file.path)) continue;
      seen.add(file.path);
      out.push(file);
    }
    return out;
  }

  private normalizeStringArray(raw: unknown, lowerCase = true): string[] {
    const values = typeof raw === "string"
      ? splitSettingListTextPreservingWikiLinks(raw)
      : Array.isArray(raw)
        ? raw.flatMap((item) => splitSettingListTextPreservingWikiLinks(String(item ?? "")))
        : [];
    const out: string[] = [];
    const seen = new Set<string>();
    for (const item of values) {
      const trimmed = String(item ?? "").trim();
      const value = lowerCase ? trimmed.toLowerCase() : trimmed;
      if (!value || seen.has(value)) continue;
      seen.add(value);
      out.push(value);
    }
    return out;
  }

  private readGraphLineStyle(
    frontmatter: Record<string, unknown>,
    key: "visibleLinkTypeLineStyle" | "discoveredLinkLineStyle",
    fallback: GraphLineStyle
  ): GraphLineStyle {
    const raw = readFrontmatterPropertyByKey(frontmatter, this.settings.graphPropertyKeys, key);
    const normalized = String(raw ?? "").trim().toLowerCase();
    if (["dash", "dashed"].includes(normalized)) return "dashed";
    if (["normal", "solid", "line"].includes(normalized)) return "normal";
    return fallback;
  }

  private readGraphBoolean(
    frontmatter: Record<string, unknown>,
    key: "showNodeIcons",
    fallback: boolean
  ): boolean {
    const raw = readFrontmatterPropertyByKey(frontmatter, this.settings.graphPropertyKeys, key);
    if (raw === undefined || raw === null || raw === "") return fallback;
    if (typeof raw === "boolean") return raw;
    if (typeof raw === "number") return raw !== 0;
    const normalized = String(raw).trim().toLowerCase();
    if (!normalized) return fallback;
    return !["false", "no", "off", "0"].includes(normalized);
  }

  private shouldAutoExpandDroppedLinkTypes(): boolean {
    const frontmatter = this.readFrontmatter(this.graphFile);
    const raw = readFrontmatterPropertyByKey(
      frontmatter,
      this.settings.graphPropertyKeys,
      "autoExpandDroppedLinkTypes"
    );
    if (raw === undefined || raw === null || raw === "") {
      return this.settings.defaultAutoExpandDroppedLinkTypes;
    }
    if (typeof raw === "boolean") return raw;
    if (typeof raw === "number") return raw !== 0;
    const normalized = String(raw).trim().toLowerCase();
    if (!normalized) return this.settings.defaultAutoExpandDroppedLinkTypes;
    return !["false", "no", "off", "0"].includes(normalized);
  }

  private readPersistedGraphViewState(): Record<string, unknown> {
    const scopeKey = BASES_GRAPH_VIEW;
    const storageKey = `nosygraph:${scopeKey}:graphState`;
    try {
      const raw = loadGraphLocalStorage(this.appRef, storageKey);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object"
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }

  private readPersistedGraphSettings(rawState: Record<string, unknown>): {
    repulsionStrength: number;
    centerStrength: number;
    nodeRadius: number;
    nodeConnectionSizeMultiplier: number;
    nearRestVelocityThreshold: number;
    restVelocityThreshold: number;
    textFadeThreshold: number;
    layoutId: string;
    hideNodesWithoutSelectedLinkTypes: boolean;
  } {
    const graphSettings = (
      rawState?.graphSettings && typeof rawState.graphSettings === "object"
        ? (rawState.graphSettings as Record<string, unknown>)
        : {}
    );

    const repulsionStrength = Number(graphSettings.repulsionStrength);
    const centerStrength = Number(graphSettings.centerStrength);
    const nodeRadius = Number(graphSettings.nodeRadius);
    const nodeConnectionSizeMultiplier = Number(graphSettings.nodeConnectionSizeMultiplier);
    const nearRestVelocityThreshold = Number(graphSettings.nearRestVelocityThreshold);
    const restVelocityThreshold = Number(graphSettings.restVelocityThreshold);
    const textFadeThreshold = Number(graphSettings.textFadeThreshold);
    const layoutId = String(graphSettings.layoutId ?? "force").trim().toLowerCase() || "force";
    const hideNodesWithoutSelectedLinkTypes = graphSettings.hideNodesWithoutSelectedLinkTypes === true;

    const defaults = {
      repulsionStrength: Number.isFinite(repulsionStrength) ? repulsionStrength : 4000,
      centerStrength: Number.isFinite(centerStrength) ? centerStrength : 0,
      nodeRadius: Number.isFinite(nodeRadius) ? nodeRadius : 6,
      nodeConnectionSizeMultiplier: Number.isFinite(nodeConnectionSizeMultiplier) ? nodeConnectionSizeMultiplier : 1,
      nearRestVelocityThreshold: Number.isFinite(nearRestVelocityThreshold) ? nearRestVelocityThreshold : 0.08,
      restVelocityThreshold: Number.isFinite(restVelocityThreshold) ? restVelocityThreshold : 0.015,
      textFadeThreshold: Number.isFinite(textFadeThreshold) ? Math.max(0, Math.min(100, textFadeThreshold)) : 97
    };

    const graphNoteSettings = this.graphStateStore?.readSimulationSettings(defaults) ?? defaults;
    return {
      repulsionStrength: graphNoteSettings.repulsionStrength,
      centerStrength: graphNoteSettings.centerStrength,
      nodeRadius: graphNoteSettings.nodeRadius,
      nodeConnectionSizeMultiplier: graphNoteSettings.nodeConnectionSizeMultiplier,
      nearRestVelocityThreshold: graphNoteSettings.nearRestVelocityThreshold,
      restVelocityThreshold: graphNoteSettings.restVelocityThreshold,
      textFadeThreshold: graphNoteSettings.textFadeThreshold,
      layoutId,
      hideNodesWithoutSelectedLinkTypes
    };
  }

  private async handleSimulationSettingsChanged(settings: {
    repulsionStrength: number;
    centerStrength: number;
    nodeRadius: number;
    nodeConnectionSizeMultiplier: number;
    nearRestVelocityThreshold: number;
    restVelocityThreshold: number;
    textFadeThreshold: number;
  }): Promise<void> {
    void settings;
    // Embedded graph renders are read-only. Persisting from markdown transclusions
    // can overwrite graph notes during startup before roots/filters are hydrated.
  }

  private ensureInitialEmbedViewport(attempt: number): void {
    if (!this.engine || !this.hostEl) return;
    const rect = this.hostEl.getBoundingClientRect();
    const width = Math.round(rect.width);
    const height = Math.round(rect.height);
    if (width < 40 || height < 40) {
      if (attempt >= 20) return;
      window.setTimeout(() => this.ensureInitialEmbedViewport(attempt + 1), 60);
      return;
    }

    this.engine.handleResize(width, height, { reheat: false });
    if (!this.runtimeStateForRender?.viewport) {
      this.engine.centerViewportOnGravityCenter({ zoom: 1, emit: false });
    }
    this.engine.reheatSimulation(0.2, "graph embed initial fit");
    const nodeCount = this.engine.getNodeCount();

    if (nodeCount === 0 && this.graphFilesForRender.length > 0) {
      // Fallback: render base files without selected-type filtering to guarantee visible roots.
      this.engine.setSelectedLinkTypes([]);
      this.engine.updateGraph(this.graphFilesForRender, {
        labels: this.labelsForRender,
        linkTypeSourceFiles: this.graphFilesForRender,
        nodeLimit: Math.max(1, Math.round(this.settings.defaultNodeLimit)),
        visibleLinkTypes: this.visibleLinkTypesForRender,
        visibleLinkTypeDefinitions: this.visibleLinkTypeDefinitionsForRender,
        edgeLinkTypeDefinitions: this.activeEdgeDefinitionsForRender,
        knownLinkTypeDefinitions: this.knownEdgeDefinitionsForRender,
        overlayLinkTypes: this.overlayEdgeDefinitionsForRender.map(({ definitionId }) => definitionId),
        overlayLinkTypeDefinitions: this.overlayEdgeDefinitionsForRender,
        visibleLinkTypeLineStyle: this.visibleLinkTypeLineStyleForRender,
        discoveredLinkLineStyle: this.discoveredLinkLineStyleForRender,
        showNodeIcons: this.readGraphBoolean(this.readFrontmatter(this.graphFile), "showNodeIcons", true),
        disableLinkTypeDiscovery: false,
        graphState: this.runtimeStateForRender,
        debugMeta: {
          graphEmbed: true,
          graphNote: this.graphFile.path,
          fallback: "empty-node-retry"
        }
      });
      this.replayPersistedBadgeExpansions();
      if (!this.runtimeStateForRender?.viewport) {
        this.engine.centerViewportOnGravityCenter({ zoom: 1, emit: false });
      }
      this.engine.reheatSimulation(0.2, "graph embed fallback fit");
    }
  }

  private async readGraphRuntimeStateForEmbed(): Promise<O3GraphRuntimeState | null> {
    const model = await this.readGraphStateModelForEmbed();
    return model?.state ?? null;
  }

  private async readGraphStateModelForEmbed(): Promise<O3GraphState | null> {
    try {
      this.graphStateStore = new O3GraphStateStore(this.appRef, this.graphFile, this.settings.graphPropertyKeys);
      return await this.graphStateStore.read();
    } catch {
      return null;
    }
  }

  private async handleNodePositionChanged(path: string, x?: number, y?: number): Promise<void> {
    void path;
    void x;
    void y;
    // Embedded graph renders are read-only.
  }

  private handleViewportChanged(
    viewport: { x: number; y: number; zoom: number },
    options?: { isFinal?: boolean }
  ): void {
    void viewport;
    void options;
    // Embedded graph renders are read-only.
  }

  private handleLinkTypeMenuSizeChanged(size: { width: number; height: number }): void {
    void size;
    // Embedded graph renders are read-only.
  }

  private scheduleViewportStateWrite(immediate = false): void {
    if (this.viewportPersistTimer !== null) {
      window.clearTimeout(this.viewportPersistTimer);
      this.viewportPersistTimer = null;
    }
    if (immediate) {
      void this.writeGraphState();
      return;
    }
    this.viewportPersistTimer = window.setTimeout(() => {
      this.viewportPersistTimer = null;
      void this.writeGraphState();
    }, 250);
  }

  private async writeGraphState(): Promise<void> {
    // Embedded graph renders are intentionally read-only. The canonical writer is
    // the dedicated graph view, where startup and core-node resolution can be
    // guarded more reliably.
  }

  private shouldWriteGraphStateSnapshots(snapshots: O3GraphRuntimeNodeSnapshot[]): boolean {
    if (!Array.isArray(snapshots)) return false;
    const existingNodeCount = Object.keys(this.graphStateModel?.state.nodes ?? {}).length;
    if (snapshots.length === 0) {
      if (existingNodeCount > 0 || this.graphFilesForRender.length > 0) {
        console.warn("[GraphEmbed] Skipped empty graph-state write to protect graph note data.");
        return false;
      }
      return true;
    }

    const requiredPaths = new Set(
      this.graphFilesForRender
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
    console.warn("[GraphEmbed] Skipped graph-state write because runtime snapshots are missing configured graph files.");
    return false;
  }

  private replayPersistedBadgeExpansions(): void {
    if (!this.engine) return;
    if (!this.graphStateModel) return;
    const expandedEntries = this.graphStateModel.listExpandedGraphEntries();
    const pending = expandedEntries
      .map((e) => ({
        id: String(e.id ?? "").trim(),
        sourceNodeId: String(e.sourceNodeId ?? "").trim(),
        sourcePath: String(e.sourcePath ?? "").trim(),
        linkType: String(e.linkType ?? "").trim().toLowerCase(),
        parentId: this.graphStateModel?.getExpansionParentId(String(e.id ?? "").trim()) ?? null
      }))
      .filter((e) => e.id && e.sourceNodeId && e.sourcePath && e.linkType);
    if (pending.length === 0) return;

    let remaining = pending;
    const maxPasses = Math.max(1, pending.length);
    const replayed = new Set<string>();
    for (let pass = 0; pass < maxPasses && remaining.length > 0; pass++) {
      let progressed = false;
      const nextRemaining: typeof pending = [];
      for (const item of remaining) {
        if (!this.engine.hasNode(item.sourceNodeId)) {
          nextRemaining.push(item);
          continue;
        }
        if (item.parentId && !replayed.has(item.parentId)) {
          nextRemaining.push(item);
          continue;
        }
        this.engine.toggleExpansion(item.sourcePath, item.linkType, {
          persist: false,
          sourceNodeId: item.sourceNodeId
        });
        replayed.add(item.id);
        progressed = true;
      }
      remaining = nextRemaining;
      if (!progressed) break;
    }
  }

  private readFrontmatter(file: TFile): Record<string, unknown> {
    const cache = this.appRef.metadataCache.getFileCache(file);
    const fm = cache?.frontmatter;
    if (!fm || typeof fm !== "object") return {};
    return fm as Record<string, unknown>;
  }
}

export class BasesGraphSettingTab extends PluginSettingTab {
  private unsubscribeMembershipPreference?: () => void;
  constructor(app: App, private plugin: BasesGraphPlugin) {
    super(app, plugin);
  }

  getSettingDefinitions(): SettingDefinitionItem[] {
    return [];
  }

  hide(): void {
    this.unsubscribeMembershipPreference?.();
    this.unsubscribeMembershipPreference = undefined;
  }

  display(): void {
    this.unsubscribeMembershipPreference?.();
    const { containerEl } = this;
    containerEl.empty();
    containerEl.addClass("nosygraph-settings");
    containerEl.createEl("p", {
      text: "These settings apply across this vault. Use Project options for one project’s active LinkTypes, Groups, Style Rules and Schedules. Changes save automatically except note identifiers, which require Preview and Apply.",
      cls: "setting-item-description nosygraph-settings-intro"
    });

    const defaultsEl = this.addSettingsSection(containerEl, "General and defaults",
      "Projects inherit defaults until they provide their own values. Clear the template to use the built-in graph note. Custom templates require Templater.");
    const templateSetting = new Setting(defaultsEl)
      .setName("Graph note template")
      .setDesc(this.plugin.settings.graphNoteTemplatePath || "No template selected")
      .addButton((button) => button.setButtonText("Choose Markdown file").onClick(async () => {
        const file = await new ObsidianTemplaterAdapter(this.app).chooseVaultTemplate();
        if (!file) return;
        this.plugin.settings.graphNoteTemplatePath = normalizeGraphNoteTemplatePath(file.path);
        await this.plugin.savePluginSettings();
        templateSetting.setDesc(this.plugin.settings.graphNoteTemplatePath || "No template selected");
      }))
      .addButton((button) => button.setButtonText("Clear").onClick(async () => {
        this.plugin.settings.graphNoteTemplatePath = "";
        await this.plugin.savePluginSettings();
        templateSetting.setDesc(this.plugin.settings.graphNoteTemplatePath || "No template selected");
      }));

    new Setting(defaultsEl)
      .setName("LinkType folder")
      .setDesc("Vault folder containing your LinkType definition notes.")
      .addText((text) => {
        text
          .setPlaceholder(DEFAULT_SETTINGS.linkTypeFolder)
          .setValue(this.plugin.settings.linkTypeFolder)
          .onChange(async (value) => {
            const accepted = await this.plugin.updateLinkTypeFolder(value);
            if (!accepted) {
              new Notice("Invalid LinkType folder path.");
              text.setValue(this.plugin.settings.linkTypeFolder);
            }
          });
      });

    for (const key of ["groupFolder", "styleRuleFolder"] as const) new Setting(defaultsEl).setName(key === "groupFolder" ? "Group folder" : "Style Rule folder")
      .setDesc("Default destination for new definitions. Leave blank for the vault root. Existing definitions are available vault-wide.")
      .addText(text => text.setValue(this.plugin.settings[key]).onChange(async value => {
        this.plugin.settings[key] = normalizeFolderPath(value);
        await this.plugin.savePluginSettings();
      }));

    this.addDefaultStringListSetting(
      defaultsEl,
      "Root node properties",
      "Links in these YAML properties become root nodes. A note’s rootNodeProperties takes precedence. Use None-type links to include body links.",
      "defaultRootNodeProperties"
    );
    this.addDefaultStringListSetting(
      defaultsEl,
      "Default Style Rules",
      "Ordered Style Rule links for projects without an explicit selection. An empty project list disables inheritance.",
      "defaultActiveStyleRules"
    );
    this.addDefaultStringListSetting(
      defaultsEl,
      "Default Lenses",
      "One Lens note link or path per line. Adds direct members to ordinary notes with inherited roots. Select project LinkTypes in Project options.",
      "defaultLenses"
    );
    this.addDefaultStringListSetting(
      defaultsEl,
      "Default LinkTypes (legacy Visible list)",
      "Enter LinkType links, paths, keys or properties for standalone Graph views. Projects use only their Active LinkTypes and legacy Visible or Overlay lists.",
      "defaultVisibleLinkTypes"
    );
    new Setting(defaultsEl)
      .setName(BADGE_MEMBERSHIP_LABEL)
      .setDesc(BADGE_MEMBERSHIP_DESCRIPTION)
      .addToggle((toggle) => {
        const preference = this.plugin.badgeMembershipPreference;
        toggle.setValue(preference.get().value).onChange((value) => {
          void preference.set(value).catch((error) => {
            console.error("[NosyGraph] Failed to save the membership preference:");
            new Notice("Could not save the graph membership preference.");
          });
        });
        this.unsubscribeMembershipPreference = preference.subscribe(({ value }) => {
          if (toggle.getValue() !== value) toggle.setValue(value);
        });
      });
    new Setting(defaultsEl)
      .setName("Expand badges after a drop")
      .setDesc("Expand or refresh a badge when a note is dropped onto it. A note can override this with autoExpandDroppedLinkTypes.")
      .addToggle((toggle) => {
        toggle
          .setValue(this.plugin.settings.defaultAutoExpandDroppedLinkTypes)
          .onChange(async (value) => {
            this.plugin.settings.defaultAutoExpandDroppedLinkTypes = Boolean(value);
            this.plugin.applyDefaultAutoExpandDroppedLinkTypesToOpenViews();
            await this.plugin.savePluginSettings();
          });
      });

    const identifiersEl = this.addAdvancedSettingsSection(defaultsEl, "Note identifiers",
      "Edit one YAML property per note type. Preview counts cached Markdown notes. Apply changes recognition and future creation without editing notes.");
    this.addNoteTypeIdentifierSetting(identifiersEl, "Graph notes", "Notes that should open as NosyGraph graph notes.", "graph");
    this.addNoteTypeIdentifierSetting(identifiersEl, "LinkType notes", "Notes that define graph link types.", "linkType");
    this.addNoteTypeIdentifierSetting(identifiersEl, "Schedule notes", "Reusable Gantt date pairs.", "schedule");
    this.addNoteTypeIdentifierSetting(identifiersEl, "Group notes", "Linked Gantt grouping levels.", "group");
    this.addNoteTypeIdentifierSetting(identifiersEl, "Style Rule notes", "Graph node conditions.", "styleRule");


    const interactionEl = this.addSettingsSection(containerEl, "Interaction and shortcuts", "Mouse and keyboard settings for Graph and Gantt.");
    new Setting(interactionEl)
      .setName("Drag hold duration (ms)").setClass("nosygraph-settings-number")
      .setDesc("How long to hold a node before drag lock engages. Use 0 for no delay.")
      .addText((text) => {
        text
          .setPlaceholder("180")
          .setValue(String(this.plugin.settings.defaultNodeDragHoldDurationMs))
          .onChange(async (value) => {
            const parsed = Number(value);
            this.plugin.settings.defaultNodeDragHoldDurationMs = Number.isFinite(parsed)
              ? Math.max(0, Math.round(parsed))
              : DEFAULT_SETTINGS.defaultNodeDragHoldDurationMs;
            await this.plugin.savePluginSettings();
          });
      });

    this.addShortcuts(interactionEl);

    const graphEl = this.addSettingsSection(containerEl, "Graph",
      "Set node appearance and navigation here. Edit matching rules and styles in Style Rule notes and shared connection styles in LinkType definitions.");
    const appearanceEl = this.addAdvancedSettingsSection(graphEl, "Appearance", "Colors and visibility across graphs.");
    new Setting(appearanceEl)
      .setName("Root node ring color")
      .setDesc("Color of the circle around root nodes in graph view.")
      .addColorPicker((picker) => {
        picker
          .setValue(this.plugin.settings.rootNodeRingColor)
          .onChange(async (value) => {
            const next = String(value ?? "").trim();
            this.plugin.settings.rootNodeRingColor = next || DEFAULT_SETTINGS.rootNodeRingColor;
            this.plugin.applyRootNodeRingColorToOpenViews();
            await this.plugin.savePluginSettings();
          });
      });

    new Setting(appearanceEl)
      .setName("Active node ring color")
      .setDesc("Color of the outer indicator around the graph node whose note is currently active.")
      .addColorPicker((picker) => {
        picker
          .setValue(this.plugin.settings.activeNodeRingColor)
          .onChange(async (value) => {
            const next = String(value ?? "").trim();
            this.plugin.settings.activeNodeRingColor = next || DEFAULT_SETTINGS.activeNodeRingColor;
            this.plugin.applyActiveNodeRingColorToOpenViews();
            await this.plugin.savePluginSettings();
          });
      });

    new Setting(appearanceEl)
      .setName("Expanded node opacity")
      .setDesc("Opacity for nodes created by badge expansion. 100% is fully opaque.")
      .addSlider((slider) => {
        slider
          .setLimits(0, 100, 1)
          .setValue(this.plugin.settings.subnodeOpacityPercent)
          .onChange(async (value) => {
            this.plugin.settings.subnodeOpacityPercent = Math.max(0, Math.min(100, Math.round(Number(value))));
            this.plugin.applySubnodeOpacityToOpenViews();
            await this.plugin.savePluginSettings();
          });
      });

    new Setting(appearanceEl)
      .setName("Icon opacity")
      .setDesc("Opacity for graph node icons. The node's rule-colored backing disc remains opaque.")
      .addSlider((slider) => {
        slider
          .setLimits(0, 100, 1)
          .setValue(this.plugin.settings.iconOpacityPercent)
          .onChange(async (value) => {
            this.plugin.settings.iconOpacityPercent = Math.max(0, Math.min(100, Math.round(Number(value))));
            this.plugin.applyIconOpacityToOpenViews();
            await this.plugin.savePluginSettings();
          });
      });

    new Setting(appearanceEl)
      .setName("Compact badges below zoom")
      .setDesc("Below this zoom level, badges show initials and pins become smaller. Each graph can override this threshold.")
      .addSlider((slider) => {
        slider
          .setLimits(0.1, 5, 0.05)
          .setValue(this.plugin.settings.defaultBadgeFarViewThreshold)
          .onChange(async (value) => {
            this.plugin.settings.defaultBadgeFarViewThreshold = Math.max(0.1, Math.min(5, Number(value)));
            this.plugin.applyDefaultBadgeFarViewThresholdToOpenViews();
            await this.plugin.savePluginSettings();
          });
      });

    const navigationEl = this.addAdvancedSettingsSection(graphEl, "Linked-note indicator", "When the active note is outside the graph, highlight the closest visible note connected to it.");
    new Setting(navigationEl)
      .setName("Show linked-note indicator")
      .setDesc("Mark the nearest visible note linked to the active note.")
      .addToggle((toggle) => {
        toggle
          .setValue(this.plugin.settings.nearestActiveLinkedNodeIndicatorEnabled)
          .onChange(async (value) => {
            this.plugin.settings.nearestActiveLinkedNodeIndicatorEnabled = Boolean(value);
            this.plugin.applyNearestActiveLinkedNodeIndicatorToOpenViews();
            await this.plugin.savePluginSettings();
          });
      });

    new Setting(navigationEl)
      .setName("Indicator color")
      .setDesc("Color of the linked-note marker.")
      .addColorPicker((picker) => {
        picker
          .setValue(this.plugin.settings.nearestActiveLinkedNodeIndicatorColor)
          .onChange(async (value) => {
            const next = String(value ?? "").trim();
            this.plugin.settings.nearestActiveLinkedNodeIndicatorColor = next || DEFAULT_SETTINGS.nearestActiveLinkedNodeIndicatorColor;
            this.plugin.applyNearestActiveLinkedNodeIndicatorToOpenViews();
            await this.plugin.savePluginSettings();
          });
      });

    new Setting(navigationEl)
      .setName("Indicator opacity")
      .setDesc("Visibility of the linked-note marker. 100% is fully opaque.")
      .addSlider((slider) => {
        slider
          .setLimits(0, 100, 1)
          .setValue(this.plugin.settings.nearestActiveLinkedNodeIndicatorOpacityPercent)
          .onChange(async (value) => {
            this.plugin.settings.nearestActiveLinkedNodeIndicatorOpacityPercent = Math.max(0, Math.min(100, Math.round(Number(value))));
            this.plugin.applyNearestActiveLinkedNodeIndicatorToOpenViews();
            await this.plugin.savePluginSettings();
          });
      });

    new Setting(navigationEl)
      .setName("Maximum link distance").setClass("nosygraph-settings-number")
      .setDesc("How many links to follow when searching. Range: 1–32.")
      .addText((text) => {
        text
          .setPlaceholder(String(DEFAULT_SETTINGS.nearestActiveLinkedNodeMaxHops))
          .setValue(String(this.plugin.settings.nearestActiveLinkedNodeMaxHops))
          .onChange(async (value) => {
            const n = Number(value);
            this.plugin.settings.nearestActiveLinkedNodeMaxHops = Number.isFinite(n)
              ? Math.max(1, Math.min(32, Math.round(n)))
              : DEFAULT_SETTINGS.nearestActiveLinkedNodeMaxHops;
            this.plugin.applyNearestActiveLinkedNodeIndicatorToOpenViews();
            await this.plugin.savePluginSettings();
          });
      });

    new Setting(navigationEl)
      .setName("Search limit (notes)").setClass("nosygraph-settings-number")
      .setDesc("Maximum notes checked per search. Lower values reduce work in large vaults. Range: 50–10,000.")
      .addText((text) => {
        text
          .setPlaceholder(String(DEFAULT_SETTINGS.nearestActiveLinkedNodeMaxVisited))
          .setValue(String(this.plugin.settings.nearestActiveLinkedNodeMaxVisited))
          .onChange(async (value) => {
            const n = Number(value);
            this.plugin.settings.nearestActiveLinkedNodeMaxVisited = Number.isFinite(n)
              ? Math.max(50, Math.min(10000, Math.round(n)))
              : DEFAULT_SETTINGS.nearestActiveLinkedNodeMaxVisited;
            this.plugin.applyNearestActiveLinkedNodeIndicatorToOpenViews();
            await this.plugin.savePluginSettings();
          });
      });

    const ganttEl = this.addSettingsSection(containerEl, "Gantt",
      "Use Project options to choose and order Schedules. Edit date properties in the shared Schedule definition and dependency roles in LinkType definitions. Edit dates on the timeline.");
    new Setting(ganttEl).setName("Include milestones in recalculation")
      .setDesc("Include milestone dates when recalculating dependencies. Off by default.")
      .addToggle(toggle => toggle.setValue(this.plugin.settings.includeMilestones === true)
        .onChange(async value => {
          this.plugin.settings.includeMilestones = value;
          this.plugin.refreshGanttViews();
          await this.plugin.savePluginSettings();
        }));

    const defaults = this.plugin.settings.defaultGanttSchedules;
    new Setting(ganttEl).setName("Default Gantt schedules").setClass("nosygraph-settings-list")
      .setDesc("One vault path per line, in display order. Leave blank for dateStart/dateEnd or enter [] for no mappings.")
      .addTextArea(text => text.setValue(Array.isArray(defaults) ? defaults.join("\n") || "[]" : "")
        .onChange(async value => {
          this.plugin.settings.defaultGanttSchedules = !value.trim() ? undefined : value.trim() === "[]" ? []
            : value.split("\n").map(line => line.trim()).filter(Boolean);
          this.plugin.applyGraphCapableNoteDefaultsToOpenViews();
          await this.plugin.savePluginSettings();
        }));

    const advancedEl = this.addSettingsSection(containerEl, "Advanced property mappings",
      "These fields name YAML properties. Clear a field to restore its default name. Default names remain readable. Changing a mapping leaves existing notes untouched.");
    const graphPropertiesEl = this.addAdvancedSettingsSection(advancedEl, "Graph property names", "Map graph and node settings to your YAML property names. Default names remain readable; new writes use your mappings.");
    this.addGraphPropertySetting(graphPropertiesEl, "Root nodes", "Graph-note list of root node links.", "rootNodes");
    this.addGraphPropertySetting(graphPropertiesEl, "Root node properties", "Graph-note list of property names whose linked notes become root nodes.", "rootNodeProperties");
    this.addGraphPropertySetting(graphPropertiesEl, "Active LinkTypes", "Project activation list, including links previously called Expansion.", "activeLinkTypes");
    this.addGraphPropertySetting(graphPropertiesEl, "Gantt schedules", "Ordered project Schedule links.", "ganttSchedules");
    this.addGraphPropertySetting(graphPropertiesEl, "Undated node spacing", "Project Gantt spacing.", "ganttNodeSpacing");
    this.addGraphPropertySetting(graphPropertiesEl, "Badge Schedule", "Preferred project Schedule link.", "ganttBadgeSchedule");
    this.addGraphPropertySetting(graphPropertiesEl, "Discovered link line style", "Graph-note property whose value controls discovered/active link edges: dashed or normal.", "discoveredLinkLineStyle");
    this.addGraphPropertySetting(graphPropertiesEl, "Auto-expand dropped LinkTypes", "Graph-note boolean that controls whether dropping a node onto a badge automatically expands that badge after the YAML mutation.", "autoExpandDroppedLinkTypes");
    this.addGraphPropertySetting(graphPropertiesEl, "Style Rules", "Graph node appearance.", "activeStyleRules");
    this.addGraphPropertySetting(graphPropertiesEl, "Groups", "Graph-note list of active group notes.", "activeGroups");
    this.addGraphPropertySetting(graphPropertiesEl, "Connected Base filters", "Graph-note Base view link or list of links. Matching notes from all connected views are combined.", "connectedBaseFilter");
    this.addGraphPropertySetting(graphPropertiesEl, "Gravity", "Graph-note force gravity setting.", "graphForceGravity");
    this.addGraphPropertySetting(graphPropertiesEl, "Repellent", "Graph-note force repellent setting.", "graphForceRepellent");
    this.addGraphPropertySetting(graphPropertiesEl, "Default node size", "Graph-note default node radius setting.", "graphNodeSize");
    this.addGraphPropertySetting(graphPropertiesEl, "Connection size multiplier", "Graph-note node size multiplier per connection.", "graphNodeConnectionSizeMultiplier");
    this.addGraphPropertySetting(graphPropertiesEl, "Near-rest velocity", "Graph-note velocity threshold for slow frame cadence.", "graphVelocityNearRestThreshold");
    this.addGraphPropertySetting(graphPropertiesEl, "Rest velocity", "Graph-note velocity threshold for resting frame cadence.", "graphVelocityRestThreshold");
    this.addGraphPropertySetting(graphPropertiesEl, "Text fade threshold", "Graph-note node-label visibility threshold.", "graphTextFadeThreshold");
    this.addGraphPropertySetting(graphPropertiesEl, "Graph background color", "Graph-note canvas background color property, such as #F7AA34.", "graphBackgroundColor");
    this.addGraphPropertySetting(graphPropertiesEl, "Layout", "Graph-note layout property.", "graphLayout");
    this.addGraphPropertySetting(graphPropertiesEl, "Embedded container color", "Graph-note color used when this graph is embedded in another graph.", "graphContainerColor");
    this.addGraphPropertySetting(graphPropertiesEl, "Embedded container force", "Graph-note centering force used when this graph is embedded in another graph.", "graphContainerLinkForce");
    this.addGraphPropertySetting(graphPropertiesEl, "Show node icons", "Graph-note boolean that controls whether node and Style Rule icons/images are rendered.", "showNodeIcons");
    this.addGraphPropertySetting(graphPropertiesEl, "Individual node size", "Node-note property that overrides a single node size.", "nodeIndividualSize");
    this.addGraphPropertySetting(graphPropertiesEl, "Node icon", "Node-note property that stores an emoji/text icon or image link/path.", "graphIcon");

    const linkPropertiesEl = this.addAdvancedSettingsSection(advancedEl, "LinkType property names", "Map the YAML properties used by LinkType definitions. Default names remain readable; new writes use your mappings.");
    this.addLinkTypePropertySetting(linkPropertiesEl, "Label", "Display label/key of the LinkType.", "key");
    this.addLinkTypePropertySetting(linkPropertiesEl, "Linked property", "YAML property or property list this LinkType reads on regular notes.", "property");
    this.addLinkTypePropertySetting(linkPropertiesEl, "Write property", "Lens property for relationship changes. Defaults to the first read property.", "writeProperty");
    this.addLinkTypePropertySetting(linkPropertiesEl, "Link type", "Force Based, Direction Based or Lens. Existing Parent definitions remain readable. New Parent creation is retired.", "linkType");
    this.addLinkTypePropertySetting(linkPropertiesEl, "Derive parent dates from children", "Lens summary opt-in.", "deriveParentDates");
    this.addLinkTypePropertySetting(linkPropertiesEl, "Discovery direction", "Outgoing reads links on this note. Incoming finds notes pointing here. Both reads in both directions.", "linkDiscoveryDirection");
    this.addLinkTypePropertySetting(linkPropertiesEl, "Arrow direction", "Pointer direction used by rendered link arrows.", "pointerDirection");
    this.addLinkTypePropertySetting(linkPropertiesEl, "Badge color", "Primary color used for the LinkType badge.", "color");
    this.addLinkTypePropertySetting(linkPropertiesEl, "Gantt role", "Optional relationship role in Gantt.", "ganttRole");
    this.addLinkTypePropertySetting(linkPropertiesEl, "Badge position", "Preferred side for Graph and Gantt badges.", "badgePosition");
    this.addLinkTypePropertySetting(linkPropertiesEl, "Badge icon", "Optional registered icon name, emoji, or short text shown on this LinkType's badges.", "linkTypeIcon");
    this.addLinkTypePropertySetting(linkPropertiesEl, "Line color", "Rendered link line color.", "linkLineColor");
    this.addLinkTypePropertySetting(linkPropertiesEl, "Transparency", "Percent transparent.", "linkLineTransparency");
    this.addLinkTypePropertySetting(linkPropertiesEl, "Line type", "Solid, dashed or dotted.", "linkLineType");
    this.addLinkTypePropertySetting(linkPropertiesEl, "Arrowhead size", "Percent of normal size.", "linkArrowheadSize");
    this.addLinkTypePropertySetting(linkPropertiesEl, "Line thickness", "Rendered link line thickness.", "linkLineThickness");
    this.addLinkTypePropertySetting(linkPropertiesEl, "Link force", "Force-based link strength.", "linkForce");
    this.addLinkTypePropertySetting(linkPropertiesEl, "Link distance", "Force-based target link distance.", "linkDistance");
    this.addLinkTypePropertySetting(linkPropertiesEl, "Direction axis", "Direction-based preferred axis direction.", "linkDirection");
    this.addLinkTypePropertySetting(linkPropertiesEl, "Y axis weight", "Direction-based Y axis weight.", "linkYAxis");
    this.addLinkTypePropertySetting(linkPropertiesEl, "X axis weight", "Direction-based X axis weight.", "linkXAxis");
    this.addLinkTypePropertySetting(linkPropertiesEl, "Discovery", "Whether this LinkType can discover linked notes.", "linkDiscovery");
    this.addLinkTypePropertySetting(linkPropertiesEl, "Duplicate nodes", "Whether this LinkType creates duplicate expansion nodes.", "linkDuplicateNodes");

    new Setting(advancedEl).setName("Group assignment property key")
      .setDesc("Property on Group notes listing one or more task link properties.")
      .addText(text => {
        text.setPlaceholder(DEFAULT_SETTINGS.groupTypeAssignmentKey).setValue(this.plugin.settings.groupTypeAssignmentKey);
        const input = text.inputEl;
        input.onchange = () => {
          const key = input.value.trim() || DEFAULT_SETTINGS.groupTypeAssignmentKey;
          const { noteTypeIdentifiers, linkTypePropertyKeys } = this.plugin.settings;
          if ([noteTypeIdentifiers.group.property, linkTypePropertyKeys.linkDiscoveryDirection, "linkDiscoveryDirection"]
            .some(name => name.toLowerCase() === key.toLowerCase())) {
            input.value = this.plugin.settings.groupTypeAssignmentKey;
            new Notice("Choose distinct assignment, discovery and identifier keys.");
            return;
          }
          input.value = this.plugin.settings.groupTypeAssignmentKey = key;
          this.plugin.refreshGanttViews();
          for (const leaf of this.app.workspace.getLeavesOfType(BASES_GRAPH_VIEW))
            if (leaf.view instanceof BasesGraphView) leaf.view.refreshGanttLenses();
          void this.plugin.savePluginSettings();
        };
      });
    const groupPropertiesEl = this.addAdvancedSettingsSection(advancedEl, "Style Rule property names", "Map the YAML properties used by Style Rules. Default names remain readable.");
    this.addGroupPropertySetting(groupPropertiesEl, "Condition property", "YAML property evaluated by the Style Rule.", "property");
    this.addGroupPropertySetting(groupPropertiesEl, "Operator", "Style Rule matching operator, such as equals, contains, or exists.", "operator");
    this.addGroupPropertySetting(groupPropertiesEl, "Value", "Style Rule matching value.", "value");
    this.addGroupPropertySetting(groupPropertiesEl, "Color", "Style Rule color applied to matching nodes.", "color");
    this.addGroupPropertySetting(groupPropertiesEl, "Icon", "Style Rule icon property used for matching graph nodes.", "icon");

    const legacyEl = this.addAdvancedSettingsSection(advancedEl, "Compatibility · Overlay, Visible and direction", "Older project and LinkType notes can still use these fields. Manage active LinkTypes together in Project options.");
    this.addGraphPropertySetting(legacyEl, "Overlay LinkTypes", "Older activation list read alongside Active LinkTypes.", "activeOverlayLinkTypes");
    this.addGraphPropertySetting(legacyEl, "Visible LinkTypes", "Older project selectors read as part of LinkType activation.", "visibleLinkTypes");
    this.addGraphPropertySetting(legacyEl, "Visible LinkType line style", "Older line style for connections between visible nodes.", "visibleLinkTypeLineStyle");
    this.addLinkTypePropertySetting(legacyEl, "Legacy relationship direction", "YAML property used as a fallback for arrow direction when a LinkType has no explicit Arrow direction property. It does not control relationship discovery.", "direction");

  }

  private addShortcuts(parent: HTMLElement) {
    const edit = this.plugin.settings;
    const update: (() => void)[] = [];
    const refresh = () => update.forEach(render => render());
    new Setting(parent).setName("Default Gantt edit behavior")
      .setDesc("Drag a date handle or bar body. Hold one movement key to switch modes, then release to restore the default.")
      .addDropdown(d => d.addOptions(modes).setValue(mapping(edit).base).onChange(async value => {
        edit.ganttMode = value as Mode;
        refresh();
        this.plugin.refreshGanttShortcuts();
        await this.plugin.savePluginSettings();
      }));
    const effects: Record<Shortcut, string> = {
      showAllLinkTypeBadgesKey: "Reveal all available badges in the active view.",
      freezeGraphKey: "Pause Graph motion or drag a Gantt object to a badge. Release to resume movement.",
      ganttStartKey: "", ganttBarKey: "",
      ganttExactKey: "Align successors once using the movement mode or Schedule defaults.",
      ganttFreeKey: "Bypass endpoint grid snapping and fine steps. Dependency alignment stays separate."
    };
    const movement = { edit: "Change only the edited dates.", starts: "Move successor starts and adjust direct blocker finishes when a task start changes.", bars: "Move whole successor bars and adjust direct blocker finishes when a task start changes." };
    const wrap = parent.createDiv({ cls: "nosygraph-shortcuts" });
    const table = wrap.createEl("table", { attr: { "aria-label": "Hold shortcuts", role: "table" } });
    const header = table.createEl("thead").createEl("tr");
    for (const text of ["Action", "Hold", "View", "Effect", "Default"]) header.createEl("th", { text });
    const body = table.createEl("tbody");
    for (const field of shortcutFields) {
      const row = body.createEl("tr", { attr: { role: "row" } });
      const title = row.createEl("th", { attr: { scope: "row", role: "rowheader" } });
      const select = row.createEl("td", { attr: { role: "cell" } }).createEl("select", { cls: "dropdown" });
      const { initial, choices } = shortcuts[field];
      const current = keyFor(edit, field);
      if (!choices.includes(current)) select.createEl("option", { value: current, text: current || "Unset" }).disabled = true;
      for (const key of choices) select.createEl("option", { value: key, text: key.toUpperCase() });
      row.createEl("td", { attr: { role: "cell" }, text: field.startsWith("gantt") ? "Gantt" : "Graph + Gantt" });
      const effect = row.createEl("td", { attr: { role: "cell" } });
      const reset = row.createEl("td", { attr: { role: "cell" } }).createEl("button", { text: "Reset " + initial.toUpperCase() });
      update.push(() => {
        const name = shortcutLabels(edit)[field];
        const value = keyFor(edit, field);
        const { first, second } = mapping(edit);
        title.setText(name);
        select.setAttribute("aria-label", name);
        select.value = value;
        reset.disabled = value === initial;
        reset.setAttribute("aria-label", "Reset " + name + " to " + initial.toUpperCase());
        const text = field === "ganttStartKey" ? movement[first] : field === "ganttBarKey" ? movement[second] : effects[field];
        effect.setText(text);
        const error = shortcutError(edit, field, value);
        if (error && (field === "ganttFreeKey" || value !== keyFor(edit, "ganttFreeKey") || mapping(edit).problem))
          effect.createDiv({ cls: "mod-warning", text: (field === "ganttFreeKey" ? "Inactive. " : "") + error });
      });
      const assign = (value: string) => {
        const error = shortcutError(edit, field, value);
        if (error) {
          select.value = keyFor(edit, field);
          new Notice(error);
          return;
        }
        edit[field] = value;
        if (field === "freezeGraphKey") {
          edit.freezeKeyOverride = value;
          this.plugin.applyFreezeGraphKeyToOpenViews();
        } else if (field === "showAllLinkTypeBadgesKey") this.plugin.applyShowAllLinkTypeBadgesKeyToOpenViews();
        else this.plugin.refreshGanttShortcuts();
        refresh();
        void this.plugin.savePluginSettings();
      };
      select.onchange = () => assign(select.value);
      reset.onclick = () => assign(initial);
    }
    refresh();
    const help = parent.createDiv({ cls: "setting-item-description" });
    help.createEl("p", { text: "Hold keys in the active view outside editors and dialogs. Esc cancels Gantt date and badge drags. Switching panes or leaving the window clears held actions." });
    help.createEl("p", { text: "Fixed gestures remain available after remapping. Alt-drag empty Graph space to select. Alt-click a date handle or badge for input." });
    help.createEl("p", { text: "Assign commands such as Open Graph and Project options in Obsidian Settings → Hotkeys. Check there for conflicts with these hold keys." });
  }

  private addSettingsSection(parent: HTMLElement, name: string, description: string): HTMLElement {
    const section = parent.createDiv({ cls: "nosygraph-settings-section" });
    new Setting(section).setName(name).setDesc(description).setHeading();
    return section;
  }

  private addAdvancedSettingsSection(parent: HTMLElement, name: string, description: string): HTMLElement {
    const details = parent.createEl("details", { cls: "nosygraph-settings-disclosure" });
    details.createEl("summary", { text: name });
    const content = details.createDiv({ cls: "nosygraph-settings-disclosure-content" });
    content.createEl("p", { text: description, cls: "setting-item-description" });
    return content;
  }

  private addGraphPropertySetting(
    containerEl: HTMLElement,
    name: string,
    desc: string,
    key: keyof GraphPropertyKeys
  ): void {
    new Setting(containerEl)
      .setName(name)
      .setDesc(desc)
      .addText((text) => {
        text
          .setPlaceholder(DEFAULT_GRAPH_PROPERTY_KEYS[key])
          .setValue(this.plugin.settings.graphPropertyKeys[key])
          .onChange(async (value) => {
            const next = String(value ?? "").trim();
            this.plugin.settings.graphPropertyKeys = normalizeGraphPropertyKeys({
              ...this.plugin.settings.graphPropertyKeys,
              [key]: next || DEFAULT_GRAPH_PROPERTY_KEYS[key]
            });
            this.plugin.applyGraphPropertyKeysToOpenViews();
            await this.plugin.savePluginSettings();
          });
      });
  }

  private addDefaultStringListSetting(
    containerEl: HTMLElement,
    name: string,
    desc: string,
    key: "defaultLenses" | "defaultRootNodeProperties" | "defaultActiveStyleRules" | "defaultVisibleLinkTypes"
  ): void {
    new Setting(containerEl)
      .setName(name).setClass("nosygraph-settings-list")
      .setDesc(desc)
      .addTextArea((text) => {
        text
          .setPlaceholder(key === "defaultLenses" ? "[[Parts]]\n[[Children]]" : key === "defaultActiveStyleRules"
            ? "One value per line or comma-separated"
            : "Separate plain values with spaces, commas, semicolons, or new lines")
          .setValue(this.plugin.settings[key].join("\n"))
          .onChange(async (value) => {
            this.plugin.settings[key] = key === "defaultLenses" ? normalizeDefaultLenses(value) : key === "defaultRootNodeProperties"
              ? this.plugin.normalizeRootNodePropertySettingArray(value)
              : key === "defaultVisibleLinkTypes"
                ? this.plugin.normalizeVisibleLinkTypeSettingArray(value)
              : this.plugin.normalizeSettingStringArray(value);
            this.plugin.applyGraphCapableNoteDefaultsToOpenViews();
            await this.plugin.savePluginSettings();
          });
        text.inputEl.rows = 3;
        setStyle(text.inputEl, "width", "100%");
      });
  }

  private addLinkTypePropertySetting(
    containerEl: HTMLElement,
    name: string,
    desc: string,
    key: keyof LinkTypePropertyKeys
  ): void {
    new Setting(containerEl)
      .setName(name)
      .setDesc(desc)
      .addText((text) => {
        text
          .setPlaceholder(DEFAULT_LINK_TYPE_PROPERTY_KEYS[key])
          .setValue(this.plugin.settings.linkTypePropertyKeys[key])
          .onChange(async (value) => {
            const next = String(value ?? "").trim();
            this.plugin.settings.linkTypePropertyKeys = normalizeLinkTypePropertyKeys({
              ...this.plugin.settings.linkTypePropertyKeys,
              [key]: next || DEFAULT_LINK_TYPE_PROPERTY_KEYS[key]
            });
            this.plugin.applyNoteTypePropertyKeysToOpenViews();
            await this.plugin.savePluginSettings();
          });
      });
  }

  private addGroupPropertySetting(
    containerEl: HTMLElement,
    name: string,
    desc: string,
    key: keyof GroupPropertyKeys
  ): void {
    new Setting(containerEl)
      .setName(name)
      .setDesc(desc)
      .addText((text) => {
        text
          .setPlaceholder(DEFAULT_GROUP_PROPERTY_KEYS[key])
          .setValue(this.plugin.settings.groupPropertyKeys[key])
          .onChange(async (value) => {
            const next = String(value ?? "").trim();
            this.plugin.settings.groupPropertyKeys = normalizeGroupPropertyKeys({
              ...this.plugin.settings.groupPropertyKeys,
              [key]: next || DEFAULT_GROUP_PROPERTY_KEYS[key]
            });
            this.plugin.applyNoteTypePropertyKeysToOpenViews();
            await this.plugin.savePluginSettings();
          });
      });
  }

  private addNoteTypeIdentifierSetting(
    containerEl: HTMLElement,
    name: string,
    desc: string,
    key: keyof NoteTypeIdentifierSettings
  ): void {
    const settings = this.plugin.settings;
    const initial = settings.noteTypeIdentifiers[key];
    let mode = identifierMode(initial);
    const section = containerEl.createDiv();
    const status = section.createEl("p", { cls: "setting-item-description" });
    let example = identifierYaml(initial, this.app);
    let preview: NoteTypeIdentifierSettings | undefined;
    const invalidate = () => {
      preview = undefined;
      status.textContent = "Preview changes before applying.";
    };
    const row = new Setting(section).setName(name).setDesc(desc);
    const editor = section.createEl("textarea", { attr: { "aria-label": name + " YAML", rows: "2" } });
    setStyle(editor, "width", "100%");
    editor.value = example;
    editor.oninput = () => { example = editor.value; invalidate(); };
    row.addDropdown(menu => menu.addOption("tag", "Tag").addOption("link", "Note link")
      .addOption("custom", "Custom value").setValue(mode).onChange(value => {
        mode = value === "tag" || value === "link" ? value : "custom";
        const preset: NoteTypeIdentifier = mode === identifierMode(initial) ? initial : mode === "tag"
          ? tagIdentifier(key) : mode === "link" ? { mode, property: "type", value: "[[" + name.replace(/ notes$/, "") + "]]" }
            : DEFAULT_NOTE_TYPE_IDENTIFIERS[key];
        editor.value = example = identifierYaml(preset, this.app);
        invalidate();
      }));
    let baseline = settings.noteTypeIdentifiers;
    row.addButton(button => button.setButtonText("Preview").onClick(() => {
      invalidate();
      try {
        const parsed: unknown = parseYaml(example);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed) || Object.keys(parsed).length !== 1) throw Error();
        const [property, raw] = Object.entries(parsed)[0];
        const scalar: unknown = Array.isArray(raw) && raw.length === 1 ? raw[0] : raw;
        if (typeof scalar !== "string" && typeof scalar !== "boolean" && typeof scalar !== "number") throw Error();
        const draft = { mode, property: property.trim(), value: String(scalar).trim() };
        baseline = settings.noteTypeIdentifiers;
        const next = normalizeNoteTypeIdentifiers({ ...baseline, [key]: draft });
        const reserved = key === "schedule" ? ["startProperty", "endProperty"] : key === "graph"
          ? Object.entries(settings.graphPropertyKeys).filter(([field]) => field !== "graphMarker").map(([, v]) => v)
          : key === "group" ? [settings.groupTypeAssignmentKey, "assignmentProperty", settings.linkTypePropertyKeys.linkDiscoveryDirection, "linkDiscoveryDirection"]
          : Object.values(key === "styleRule" ? settings.groupPropertyKeys : settings.linkTypePropertyKeys);
        if (!draft.property || !draft.value || !validIdentifier(next[key], this.app, reserved)) throw Error();
        let gained = 0, lost = 0, kept = 0;
        for (const file of this.app.vault.getMarkdownFiles()) {
          const fm = this.app.metadataCache.getFileCache(file)?.frontmatter;
          const before = frontmatterMatchesIdentifier(fm, baseline[key], this.app, file.path);
          const after = frontmatterMatchesIdentifier(fm, next[key], this.app, file.path);
          if (before && after) kept++;
          else if (before) lost++;
          else if (after) gained++;
        }
        status.textContent = kept + " retained, " + gained + " gained, " + lost + " lost.";
        editor.value = example = identifierYaml(next[key], this.app);
        preview = next;
      } catch {
        status.textContent = "Check the YAML, identifier collisions and link target. Use one value or a one-item list.";
      }
    }));
    row.addButton(button => button.setButtonText("Apply").onClick(async () => {
      if (!preview || baseline !== settings.noteTypeIdentifiers) return invalidate();
      settings.noteTypeIdentifiers = preview;
      preview = undefined;
      try {
        await this.plugin.savePluginSettings();
      } catch {
        settings.noteTypeIdentifiers = baseline;
        status.textContent = "Could not save identifiers. Preview and try again.";
        return;
      }
      this.plugin.applyNoteTypeIdentifiersToOpenViews();
      status.textContent = "Applied. No notes changed.";
    }));
  }
}
/* eslint-enable @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-redundant-type-constituents, @typescript-eslint/no-unnecessary-type-assertion -- Re-enable dynamic-data lint rules after this module. */

export function normalizeGraphNoteTemplatePath(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const path = raw.trim().replace(/\\/g, "/").replace(/^\/+|\/+$/g, "").replace(/\/{2,}/g, "/");
  if (/^[a-z]:/i.test(path) || path.split("/").some((part) => part === "." || part === "..")) return "";
  for (let index = 0; index < path.length; index++) {
    if (path.charCodeAt(index) < 0x20) return "";
  }
  return path;
}
