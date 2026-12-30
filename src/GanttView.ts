import { LinkTypesModal } from "./LinkTypesModal";
import { chainRequest } from "./gantt/Related";
import { revealTargets, type Request } from "./gantt/Related";
import { editPlan, type EditPlan } from "./gantt/EditPlan";
import { defaultFreeze, shortcutPopup, startsFreeze, startsReveal, type EditSettings } from "./gantt/EditAction";
import { saveReview } from "./gantt/ReviewedSave";
import { presentationFields } from "./gantt/Grouping";
import type { Review } from "./gantt/Review";
import { CalculationPreview, type PreviewProject } from "./gantt/CalculationPreview";
import { droppedNote } from "./gantt/BadgeDrop";
import { ObsidianGraphLinkMutationHandler } from "./ObsidianGraphLinkMutationHandler";
import { badgeCommands, type BadgeContext } from "./BadgeCommands";
import { O3LinkType } from "./O3LinkType";
import { originGrouping } from "./LensScope";
import { normalizeLensReadProperties } from "./link-types/LensLinkTypeDefinition";
import type { GraphBadgeMembershipContext, GraphLinkWriteDescriptor } from "./graph-application/GraphLinkMutation";
import { requestGraphBadgeInput, type GraphBadgeInputIntegration } from "./ObsidianGraphBadgeInputHost";
import { DEFAULT_LINK_TYPE_PROPERTY_KEYS } from "./NoteTypePropertyKeys";
import { EditableFileView, Notice, parseYaml, type TFile, type WorkspaceLeaf } from "obsidian";
import type { DefaultLenses } from "./DefaultLenses";
import { lensRows, type LensSettings, type ProjectRow } from "./gantt/LensRows";
import type { O3GraphState, O3GraphEmbeddedGraphState } from "./O3GraphState";
import { frontmatterMatchesIdentifier, type NoteTypeIdentifier } from "./NoteTypeIdentifier";
import { O3GraphDocumentStore } from "./O3GraphDocumentStore";
import { isNavigationContent, type GanttViewport } from "./O3GraphStateStore";
import { resolveProjectMembership } from "./ProjectMembership";
import { currentObjectDrag, fileLinks } from "./gantt/FileLinks";
import { dateBinding, saveDates, type Resolve } from "./gantt/DateChanges";
import { projectDates, saveBoundary } from "./gantt/ProjectDates";
import { schedules } from "./gantt/Schedules";
import { displayKey, Timeline } from "./gantt/Timeline";

export const GANTT_VIEW = "nosygraph-gantt";

interface Settings extends LensSettings, EditSettings {
  showAllLinkTypeBadgesKey?: string;
  defaultRootNodeProperties: string[];
}

export class GanttView extends EditableFileView {
  private preview?: CalculationPreview;
  private previewProject?: PreviewProject;
  private timeline?: Timeline;
  private store?: O3GraphDocumentStore;
  private state?: O3GraphState;
  private project?: Awaited<ReturnType<typeof lensRows>>;
  private ownerUpdate?: Promise<void>;
  private ownerRevision = 0;
  private generation = 0;
  private revision = 0;
  private writing?: Promise<void>;
  private pending = new Map<string, () => Promise<boolean>>();
  private timer?: number;
  private refreshTimer?: number;

  private occurrences = new Map<string, ProjectRow | undefined>();
  private rows: ProjectRow[] = [];
  private loadedRevision = -1;
  private heldKey?: string;
  private linkDialog?: LinkTypesModal;
  private members: TFile[] = [];
  private inputOpen = false;

  constructor(leaf: WorkspaceLeaf, private settings: () => Settings, private lenses: DefaultLenses, graphType: string,
    private badgeInput?: GraphBadgeInputIntegration) {
    super(leaf);
    const switchTo = (type: string) => {
      if (leaf.view === this && this.file) void leaf.setViewState({ type, state: { file: this.file.path }, active: true }, false);
    };
    this.addAction("calculator", "Recalculate…", () => {
      if (!this.previewProject || this.loadedRevision !== this.revision || this.ownerReading) {
        new Notice("Waiting for the project to refresh.");
        return;
      }
      this.preview?.close();
      this.timeline?.disarmDates();
      const owner = this.file, state = this.state;
      const modal = new CalculationPreview(this.app, this.previewProject, this.settings().includeMilestones === true,
        () => { if (this.preview === modal) this.preview = undefined; }, owner ? plan => { void this.applyReview(owner, state, plan); } : undefined,
        (path, schedule) => this.timeline?.isFolded(path, schedule) ?? false);
      this.preview = modal;
      modal.open();
    });
    this.addAction("document", "Open as Markdown", () => switchTo("markdown"));
    this.addAction("share-2", "Open as NosyGraph", () => switchTo(graphType));
  }

  getViewType() { return GANTT_VIEW; }
  getDisplayText() { return this.file?.basename ?? "Gantt"; }
  getIcon() { return "chart-gantt"; }

  protected async onOpen() {
    await super.onOpen();
    const { workspace, metadataCache, vault } = this.app;
    this.registerReveal();
    const highlight = () => this.timeline?.highlight(workspace.getActiveFile()?.path);
    this.registerEvent(workspace.on("active-leaf-change", leaf => {
      if (leaf !== this.leaf) this.timeline?.disarmDates();
      highlight();
    }));
    this.registerEvent(workspace.on("file-open", highlight));
    this.registerEvent(metadataCache.on("changed", (file, content) => {
      if (file === this.file) {
        // Even a return to the baseline supersedes a pending snapshot.
        if (this.ownerReading || !this.store?.matchesExceptViewport(content)) this.ownerUpdate = this.reconcile();
        return;
      }
      if (isNavigationContent(file, content)) return;
      const definitions = new Set(this.rows.flatMap(row => (row.connections ?? [])
        .flatMap(edge => edge.definition?.file === file ? [edge.definition] : [])));
      if (definitions.size) {
        const settings = this.settings();
        const next = new O3LinkType(file, metadataCache.getFileCache(file)?.frontmatter,
          settings.linkTypePropertyKeys, settings.noteTypeIdentifiers.linkType.property);
        if ([...definitions].every(def => def.canRefreshAppearance(next))) {
          for (const def of definitions) def.refreshAppearance(next);
          this.timeline?.refreshConnectionStyles();
          return;
        }
      }
      this.scheduleRefresh();
    }));
    this.registerEvent(vault.on("modify", file => {
      if (file.path.endsWith(".base")) this.scheduleRefresh();
    }));
    this.registerEvent(vault.on("rename", () => this.scheduleRefresh()));
    this.registerEvent(vault.on("delete", () => this.scheduleRefresh()));
    this.registerEvent(vault.on("create", () => this.scheduleRefresh()));
  }

  refreshShortcuts() {
    if (this.heldKey) this.hideCandidates();
    this.timeline?.disarmDates();
    this.resetFreeze();
    this.timeline?.refreshHelp();
  }

  resetFreeze() {
    this.timeline?.resetFreeze();
  }

  private registerReveal() {
    const { workspace } = this.app;
    const doc = this.contentEl.ownerDocument;
    const active = () => workspace.getActiveViewOfType(GanttView) === this;
    const clearDrag = () => this.timeline?.endDrop();
    this.registerDomEvent(doc, "pointercancel", () => this.resetFreeze(), true);
    this.registerDomEvent(doc, "dragend", clearDrag, true);
    this.registerDomEvent(doc, "drop", clearDrag);
    this.registerDomEvent(doc, "keydown", event => {
      if (this.linkDialog) return;
      if (event.key === "Escape") { clearDrag(); this.resetFreeze(); }
      if (event.ctrlKey || event.metaKey || event.key === "AltGraph") {
        this.timeline?.cancelBar();
        this.timeline?.freeze(false);
      }
      if (!this.timeline || !active() || this.inputOpen || shortcutPopup(doc)
        || doc.activeElement?.closest("input,textarea,select,[contenteditable=true],.cm-editor")) return;
      if (startsFreeze(event, this.settings().freezeGraphKey)) {
        this.timeline.freeze(true);
        return;
      }
      if (!startsReveal(event, this.settings().showAllLinkTypeBadgesKey)) return;
      this.heldKey = event.code || event.key.toLowerCase();
      this.timeline.reveal(true);
    }, true);
    this.registerDomEvent(doc, "keyup", event => {
      if (event.key.toLowerCase() === (this.settings().freezeGraphKey || defaultFreeze)) {
        if (!active() || this.inputOpen || event.isComposing || event.ctrlKey || event.metaKey ||
            shortcutPopup(doc)) this.timeline?.cancelBar();
        this.timeline?.freeze(false);
      }
      if ((event.code || event.key.toLowerCase()) === this.heldKey) this.hideCandidates();
    }, true);
    if (doc.defaultView) this.registerDomEvent(doc.defaultView, "blur", () => { clearDrag(); this.resetFreeze(); this.hideCandidates(); });
    this.registerEvent(workspace.on("active-leaf-change", () => { if (!active()) { this.timeline?.disarmDates(); this.resetFreeze(); this.hideCandidates(); } }));
  }

  async onRename(file: TFile) {
    if (file !== this.file) return;
    this.linkDialog?.close();
    const generation = this.generation;
    await super.onRename(file);
    // Timeline callbacks capture the project path. Retire them on rename.
    if (generation === this.generation && file === this.file && this.timeline) {
      await this.onLoadFile(file);
    }
  }

  async onLoadFile(file: TFile) {
    const ready = this.release();
    const generation = this.generation;
    await ready;
    if (generation !== this.generation || file !== this.file) return;
    const store = new O3GraphDocumentStore(this.app, file, this.settings().graphPropertyKeys);
    try {
      const state = await store.readState({ cached: false });
      if (generation !== this.generation || file !== this.file) return;
      this.store = store;
      this.state = state;
    } catch {
      // A broken Graph block must not hide project members or be overwritten.
      if (generation !== this.generation || file !== this.file) return;
    }
    const path = file.path;
    const current = () => generation === this.generation && this.file === file && file.path === path
      && this.app.vault.getAbstractFileByPath(path) === file;
    const resolve: Resolve = async () => {
      if (!current()) throw Error("Project changed");
      const settings = this.settings();
      const fm = (f: TFile) => this.app.metadataCache.getFileCache(f)?.frontmatter ?? {};
      const membership = await resolveProjectMembership(this.app, file, fm(file), settings.graphPropertyKeys,
        settings.defaultRootNodeProperties, undefined, undefined, this.lenses, settings.noteTypeIdentifiers.graph);
      const project = await lensRows(this.app, file, settings, membership.files, membership);
      const rows = project(this.state, () => undefined);
      return grip => {
        const matches = rows.filter(r => r.occurrence === grip.occurrence && r.file === grip.file);
        if (matches.length !== 1 || !this.rows.some(r => r.file === grip.file && r.occurrence === grip.occurrence)) return;
        const { lanes } = schedules(this.app, file, this.settings());
        const pair = lanes.find(l => l.id === grip.binding.pair.id);
        if (grip.wholeBar && !matches[0].lanes?.some(l => l.schedule === pair?.id && l.binding)) return;
        if (matches[0].lanes?.some(l => l.schedule === pair?.id && l.summary)) return;
        return pair && dateBinding(fm(grip.file), pair, lanes);
      };
    };
    this.timeline = new Timeline(this.contentEl, view => this.navigate(view), fileLinks(this.app, this.leaf, file, GANTT_VIEW), {
      scope: this.app.scope,
      activate: () => {
        const workspace = this.app.workspace;
        if (current() && workspace.getActiveViewOfType(GanttView) !== this)
          workspace.setActiveLeaf(this.leaf, { focus: false });
      },
      active: () => current() && this.app.workspace.getActiveViewOfType(GanttView) === this && !this.inputOpen,
      settings: this.settings,
      folded: (path, schedule) => this.timeline?.isFolded(path, schedule) ?? false,
      preview: (changes, choice) => {
        if (!current() || !this.previewProject || this.loadedRevision !== this.revision || this.ownerReading)
          throw Error("Preview outdated. Wait for refresh.");
        return editPlan(this.previewProject, changes, choice);
      },
      save: async (changes, plan) => {
        if (changes.some(c => c.grip.project)) {
          if (plan || changes.length !== 1) throw Error("Select one project boundary");
          try { await saveBoundary(this.app, file, changes[0], this.settings, current); }
          finally { if (current()) this.scheduleRefresh(); }
          return;
        }
        if (changes.some(c => c.grip.wholeBar) && (this.loadedRevision !== this.revision || this.ownerReading))
          throw Error("Timeline outdated. Wait for refresh.");
        if (plan) {
          if (!current() || this.loadedRevision !== this.revision || this.ownerReading) throw Error("Preview outdated");
          return this.applyReview(file, this.state, plan);
        }
        try { await saveDates(this.app, changes, resolve, current); }
        finally { if (current()) this.scheduleRefresh(); }
      }
    });
    await this.refresh();
  }

  private async applyReview(owner: TFile, state: O3GraphState | undefined, plan: Review | EditPlan) {
    const progress = new Notice("Checking reviewed dates…", 0);
    try {
      const report = await saveReview(this.app, plan, async app => {
        const settings = this.settings();
        const lenses = this.lenses.rebuild(app, settings.noteTypeIdentifiers,
          settings.linkTypePropertyKeys ?? DEFAULT_LINK_TYPE_PROPERTY_KEYS);
        const data = app.metadataCache.getFileCache(owner)?.frontmatter ?? {};
        const membership = await resolveProjectMembership(app, owner, data, settings.graphPropertyKeys,
          settings.defaultRootNodeProperties, undefined, undefined, lenses, settings.noteTypeIdentifiers.graph);
        const project = await lensRows(app, owner, settings, membership.files, membership);
        return project(state, () => undefined);
      }, message => progress.setMessage(message));
      new Notice(report, 10000);
    } catch (error) {
      if ("replay" in plan) throw error;
      new Notice(String(error), 0);
    } finally {
      progress.hide();
      if (this.file === owner) this.scheduleRefresh();
    }
  }

  scheduleRefresh() {
    this.preview?.close();
    if (!this.timeline) return;
    ++this.revision;
    window.clearTimeout(this.refreshTimer);
    this.refreshTimer = window.setTimeout(() => { void this.refresh(); }, 80);
  }

  private async refresh() {
    this.preview?.close();
    const owner = this.file;
    const timeline = this.timeline;
    if (!owner || !timeline) return;
    const path = owner.path;
    const revision = ++this.revision;
    const current = () => this.timeline === timeline && this.revision === revision && this.file === owner
      && owner.path === path && this.app.vault.getAbstractFileByPath(path) === owner;
    const fm = (file: TFile): Record<string, unknown> => this.app.metadataCache.getFileCache(file)?.frontmatter ?? {};
    const settings = this.settings();
    try {
      const membership = await resolveProjectMembership(this.app, owner, fm(owner), settings.graphPropertyKeys,
        settings.defaultRootNodeProperties, undefined, undefined, this.lenses, settings.noteTypeIdentifiers.graph);
      if (!current()) return;
      const project = await lensRows(this.app, owner, settings, membership.files, membership);
      if (!current()) return;
      this.loadedRevision = revision;
      this.members = membership.files;
      this.syncOptions(owner);
      this.project = project;
      this.renderRows();
    } catch (error) {
      if (current()) console.error("Could not load project timeline");
    }
  }

  private renderRows() {
    this.preview?.close();
    if (!this.timeline || !this.project) return;
    const project = this.project;
    const rows = project(this.state, (chain, expanded) => {
      if (project === this.project) void this.toggleLens(chain, expanded);
    });
    this.previewProject = rows;
    this.rows = rows;
    this.occurrences.clear();
    for (const row of rows) {
      this.occurrences.set(row.occurrence, this.occurrences.has(row.occurrence) ? undefined : row);
    }
    const handler = this.badgeInput && new ObsidianGraphLinkMutationHandler(this.app);
    for (const row of rows) {
      for (const edge of row.connections ?? []) {
        if (edge.definition?.ganttRole !== "blockedAnd") continue;
        const linked = this.occurrences.get(edge.source);
        const definition = row.badges?.find(b => b.definition.definitionId === edge.definitionId)?.definition;
        if (!handler || !linked || !definition || linked.path !== edge.linked || row.path !== edge.owner) continue;
        const context = this.badgeContext(row, definition);
        const peer = this.badgeContext(linked, definition);
        if (!context || !peer) continue;
        const ownerGuard = badgeCommands(context, {});
        const otherGuard = badgeCommands(peer, {});
        const remove = handler.connectionRemoval(row.file, linked.file, edge.property,
          () => this.rows === rows && ownerGuard.current() && otherGuard.occurrenceCurrent()
            && context.fresh(definition).ganttRole === "blockedAnd", context.prepareValidation);
        edge.remove = () => {
          void remove().then(ok => {
            new Notice(ok ? "Removed link." : "Link changed or ambiguous. Check the current connection.");
            if (!ok) void this.refresh();
          }).catch(() => new Notice("Could not remove link."));
        };
      }
      for (const badge of row.badges ?? []) {
        const definition = badge.definition;
        if (definition.semantic === "lens" && !badge.toggle) continue;
        const context = this.badgeContext(row, definition);
        if (!context) continue;
        const commands = badgeCommands(context, {
          chain: badge.request ? async () => {
            const current = () => this.rows === rows && commands.current();
            const request = await chainRequest(badge.request!, current);
            if (request?.changed) await this.toggleOrdinary(request, definition, badge.schedule, current, true);
            else if (request?.targets.some(t => !t.file)) new Notice("Unresolved badge targets.");
          } : definition.semantic === "link" ? () => {
            new Notice("No unambiguous source or targets for " + badge.name);
          } : undefined,
          toggle: badge.request ? () => this.toggleOrdinary(badge.request!, definition, badge.schedule,
            () => this.rows === rows && commands.current()) : badge.toggle,
          input: this.badgeInput ? (write, current) => this.openInput(row, definition, write, current, context.prepareValidation) : undefined,
          drop: handler ? async request => {
            const result = await handler.applyBadgeDrop(request);
            if (result.added.length) new Notice("Added " + badge.name + " connection.");
            else if (result.removed.length) new Notice("Removed " + badge.name + " connection.");
            return result;
          } : undefined
        });
        badge.writable = !!handler && commands.writable;
        badge.activate = action => {
          if (this.rows === rows) void commands.dispatch(action);
        };
        if (badge.writable) badge.destination = occurrence => {
          const other = this.occurrences.get(occurrence);
          if (!other || other.path === row.path || this.rows !== rows || this.inputOpen || !commands.current()) return;
          const peer = this.badgeContext(other, definition);
          if (!peer) return;
          const { occurrenceCurrent } = badgeCommands(peer, {});
          const current = () => !this.inputOpen && occurrenceCurrent();
          if (!current()) return;
          return { id: occurrence, current, commit: () => {
            void commands.dispatch("toggle-relationship", [peer.target], current).then(outcome => {
              if (outcome !== "handled") new Notice("Connection not confirmed. Check the notes and current row.");
            });
          } };
        };
        if (badge.writable) badge.drop = transfer => {
          const note = droppedNote(this.app, transfer);
          if (!note || this.rows !== rows || this.inputOpen) {
            new Notice("Drop one current vault note on a different note’s badge.");
            return;
          }
          const current = currentObjectDrag(transfer, note, badge.schedule);
          if (!current()) return;
          void commands.dispatch("toggle-relationship", [{ nodeId: note.path, path: note.path }], current)
            .then(outcome => {
              if (outcome !== "handled") new Notice("Connection not confirmed. Check the notes, relationship and current row.");
            });
        };
      }
    }
    this.timeline.boundaries = this.file ? projectDates(this.app, this.file, this.settings()) : [];
    this.timeline.spacing = rows.spacing;
    this.timeline.update(rows, this.store?.readGanttViewport());
    this.timeline.highlight(this.app.workspace.getActiveFile()?.path);
    const pending = new Map<string, ReturnType<typeof originGrouping>>();
    const inactive = new Set<string>();
    for (const row of rows) {
      const step = row.branch[row.branch.length - 1];
      if (step && row.lensView === "gantt" && !pending.has(step.path))
        pending.set(step.path, originGrouping(this.app, step.file, [...(row.groups?.keys() ?? [])],
          path => inactive.add(step.path + " - inactive Group level " + path + ". Replace it in grouping.")));
    }
    if (pending.size) void Promise.all(rows.map(async row => {
      const step = row.branch[row.branch.length - 1];
      if (step) row.lensRules = await pending.get(step.path);
    })).then(() => {
      if (this.rows === rows && this.timeline && (inactive.size || rows.some(r => r.lensRules?.length))) {
        if (inactive.size) rows.warnings = [...new Set([...(rows.warnings ?? []), ...inactive])];
        this.timeline.update(rows, this.store?.readGanttViewport());
      }
    });
  }

  private badgeContext(row: ProjectRow, definition: O3LinkType): BadgeContext | undefined {
    const owner = this.file, generation = this.generation;
    if (!owner) return;
    const lane = row.badges?.find(b => b.definition === definition)?.schedule;
    const fresh = (d: O3LinkType) => new O3LinkType(d.file, this.app.metadataCache.getFileCache(d.file)?.frontmatter,
      this.settings().linkTypePropertyKeys);
    let initial = true;
    return {
      target: { nodeId: row.occurrence, path: row.path }, definition,
      file: path => this.app.vault.getAbstractFileByPath(path) ?? undefined,
      fresh,
      lookup: () => {
        if (generation !== this.generation || owner !== this.file || this.loadedRevision !== this.revision) return;
        if (!initial) {
          const latest = fresh(definition);
          const active = schedules(this.app, owner, this.settings());
          if (latest.ganttRole !== definition.ganttRole || active.badgeSchedule !== lane
            || active.lanes.length !== row.lanes?.length
            || active.lanes.some((pair, i) => row.lanes?.[i].schedule !== pair.id)) return;
        }
        initial = false;
        const live = this.occurrences.get(row.occurrence);
        if (!live || live.file !== row.file || live.branch.length !== row.branch.length
          || live.branch.some((a, i) => a.file !== row.branch[i].file || this.app.vault.getAbstractFileByPath(a.path) !== a.file)) return;
        return { owner: owner.path, anchor: live.file, ancestors: live.branch,
          definitions: (live.badges ?? []).filter(b => b.definition.semantic !== "lens" || b.toggle).map(b => b.definition) };
      },
      prepareValidation: async () => {
        await this.ownerUpdate;
        if (generation !== this.generation || this.loadedRevision === this.revision) return;
        window.clearTimeout(this.refreshTimer);
        await this.refresh();
      }
    };
  }

  private openInput(row: ProjectRow, definition: O3LinkType, write: GraphLinkWriteDescriptor,
    isCurrent: () => boolean, prepareValidation?: () => Promise<void>) {
    const target = write.target;
    if (this.inputOpen || !this.badgeInput || !this.file) return;
    const owner = this.file, ownerPath = owner.path, generation = this.generation;
    const parent = row.branch[row.branch.length - 1];
    const membership: GraphBadgeMembershipContext = parent ? {
      kind: "lens", ownerPath: parent.file.path, referencePath: row.path, instanceId: row.occurrence,
      definitionId: parent.definition.definitionId,
      readProperties: normalizeLensReadProperties(parent.definition.properties),
      provenance: [...parent.properties], discoveryDirection: parent.definition.linkDiscoveryDirection
    } : { kind: "note", ownerPath, referencePath: row.path };
    if (!isCurrent()) return;
    this.inputOpen = true;
    void requestGraphBadgeInput(this.app, { target, write, membership, isCurrent, prepareValidation }, this.badgeInput, () => {
      const settings = this.settings();
      return { graphPropertyKeys: settings.graphPropertyKeys, defaultRootNodeProperties: settings.defaultRootNodeProperties,
        linkTypePropertyKeys: settings.linkTypePropertyKeys ?? DEFAULT_LINK_TYPE_PROPERTY_KEYS };
    })
      .catch(error => console.error("Could not open badge input"))
      .finally(() => {
        this.inputOpen = false;
        if (generation === this.generation && this.app.workspace.getActiveViewOfType(GanttView) === this)
          this.timeline?.restoreBadgeFocus(displayKey(row.occurrence,
            row.badges?.find(b => b.definition === definition)?.schedule), definition.definitionId);
      });
  }

  private ownerReading = false;

  private async reconcile(retry = true): Promise<void> {
    this.preview?.close();
    const file = this.file, store = this.store;
    if (!file || !store || !this.timeline) return;
    const path = file.path, revision = ++this.ownerRevision;
    const current = () => revision === this.ownerRevision && store === this.store && file === this.file
      && file.path === path && this.app.vault.getAbstractFileByPath(path) === file;
    this.ownerReading = true;
    try {
      let content: string;
      try {
        content = await this.app.vault.read(file);
      } catch {
        if (current() && retry) await this.reconcile(false);
        return;
      }
      if (!current() || store.matchesExceptViewport(content)) return;
      const update = store.expansionUpdate(content);
      if (update) {
        this.state = update;
        this.renderRows();
        return;
      }
      if (this.state?.loadedFromGraphStateBlock && !content.includes("```o3graph")) throw Error("Removed Graph block");
      const next = new O3GraphDocumentStore(this.app, file, this.settings().graphPropertyKeys);
      const state = await next.readState({ cached: false });
      if (!current()) return;
      this.store = next;
      this.state = state;
      this.scheduleRefresh();
    } catch {
      if (!current()) return;
      this.store = undefined;
      this.state = undefined;
      this.pending.clear();
      this.renderRows();
    } finally {
      if (revision === this.ownerRevision) this.ownerReading = false;
    }
  }

  private eligible(identifier: NoteTypeIdentifier) {
    const source = this.file?.path;
    return (content: string) => {
      const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---(\r?\n|$)/);
      return !!match && frontmatterMatchesIdentifier(parseYaml(match[1]) as Record<string, unknown>, identifier, this.app, source);
    };
  }

  private async toggleOrdinary(request: Request, definition: O3LinkType, schedule: string | undefined, current: () => boolean, chain = false) {
    const store = this.store, project = this.project;
    if (!store || !this.file || this.inputOpen || !current()) return;
    const valid = () => store === this.store && current() && request.targets.every(t =>
      !t.file || (t.file.path === t.path && this.app.vault.getAbstractFileByPath(t.path) === t.file));
    try {
      if (chain) {
        const present = new Set(this.rows.map(row => row.path));
        request.targets.sort((a, b) => Number(present.has(a.path)) - Number(present.has(b.path)));
      }
      const result = await store.writeOrdinary(request, valid, this.eligible(this.settings().noteTypeIdentifiers.graph));
      if (store !== this.store) return;
      await this.reconcile();
      if (result !== "changed") {
        new Notice("Badge change was not saved. Check the project and source occurrence.");
        return;
      }
      if (project !== this.project || store !== this.store || this.loadedRevision !== this.revision
        || this.app.workspace.getActiveViewOfType(GanttView) !== this) return;
      const live = this.occurrences.get(request.source)?.badges?.find(b => b.definition === definition);
      if (!live || !!live.expanded === request.expanded) return;
      const reveal = revealTargets(this.rows, request);
      if (!request.expanded && reveal.issues.length) new Notice(reveal.issues.join("\n"));
      this.timeline?.revealRelated(request.expanded ? [] : reveal.matches, request.expanded ? undefined : reveal.focus,
        request.source, schedule, definition.definitionId);
    } catch (error) {
      new Notice("Could not save badge change.");
      console.error("Could not save badge change");
    }
  }

  private async toggleLens(chain: O3GraphEmbeddedGraphState[], expanded: boolean) {
    const store = this.store, file = this.file;
    if (!store || !file || !this.state || this.app.vault.getAbstractFileByPath(file.path) !== file) return;
    const identifier = this.settings().noteTypeIdentifiers.graph;
    if (!frontmatterMatchesIdentifier(this.app.metadataCache.getFileCache(file)?.frontmatter, identifier, this.app, file.path)) {
      if (this.state.changeMembershipLens(chain, expanded)) this.renderRows();
      return;
    }
    try {
      const result = await store.writeMembershipLens(chain, expanded, this.eligible(identifier));
      if (!result || result === "rejected") new Notice("Lens change was not saved. Check the owner and branch.");
    } catch (error) {
      new Notice("Could not save Lens change.");
      console.error("Could not save Lens");
    }
    if (store === this.store) await this.reconcile();
  }

  private navigate(view: Partial<GanttViewport>) {
    const identifier = this.settings().noteTypeIdentifiers.graph;
    if (!this.store || !this.file || !frontmatterMatchesIdentifier(this.app.metadataCache.getFileCache(this.file)?.frontmatter, identifier, this.app, this.file.path)) return;
    const commit = this.store.captureGantt(view, this.eligible(identifier));
    if (!commit) return;
    for (const field of presentationFields(view)) this.pending.set(field, commit);
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => { void this.flush(); }, 200);
  }

  private async flush() {
    window.clearTimeout(this.timer);
    const commits = new Set(this.pending.values());
    this.pending.clear();
    if (commits.size) {
      this.writing = Promise.all([...commits].map(commit => commit())).then(() => {}).catch(error => {
        console.error("Could not save Gantt navigation");
      });
    }
    await this.writing;
  }

  private hideCandidates() {
    this.heldKey = undefined;
    this.timeline?.reveal(false);
  }

  private optionsAction?: { owner: TFile; path: string; button: HTMLElement };

  private projectFile(owner: TFile) {
    return frontmatterMatchesIdentifier(this.app.metadataCache.getFileCache(owner)?.frontmatter,
      this.settings().noteTypeIdentifiers.graph, this.app, owner.path);
  }

  private syncOptions(owner: TFile) {
    const path = owner.path;
    const eligible = this.projectFile(owner);
    if (eligible && this.optionsAction?.owner === owner && this.optionsAction.path === path) return;
    this.clearOptions();
    if (!eligible) return;
    const button = this.addAction("sliders-horizontal", "Project options…", () => {
      if (this.optionsAction?.button === button) this.projectOptions(false);
    });
    this.optionsAction = { owner, path, button };
  }

  projectOptions(checking: boolean): boolean {
    const action = this.optionsAction;
    if (!action) return false;
    const { owner, path } = action;
    const current = () => this.optionsAction === action && this.file === owner && owner.path === path
      && this.leaf.view === this && this.projectFile(owner);
    if (!current()) return false;
    if (checking || this.linkDialog) return true;
    this.hideCandidates();
    this.timeline?.disarmDates();
    this.linkDialog = new LinkTypesModal(this.app, owner, this.settings, () => this.members,
      current, () => { this.linkDialog = undefined; }, undefined, false, {
        read: () => this.timeline?.currentGrouping(),
        apply: rules => this.timeline?.applyGrouping(rules)
      });
    this.linkDialog.open();
    return true;
  }

  private clearOptions() {
    this.optionsAction?.button.remove();
    this.optionsAction = undefined;
    this.linkDialog?.close();
  }

  private release() {
    this.clearOptions();
    this.members = [];
    this.preview?.close();
    this.heldKey = undefined;
    this.ownerUpdate = undefined;
    this.occurrences.clear();
    this.previewProject = undefined;
    this.rows = [];
    ++this.generation;
    ++this.revision;
    window.clearTimeout(this.refreshTimer);
    this.timeline?.destroy();
    this.timeline = undefined;
    this.project = undefined;
    this.state = undefined;
    this.store = undefined;
    return this.flush();
  }

  async onUnloadFile(file: TFile) {
    await this.release();
    await super.onUnloadFile(file);
  }

  protected async onClose() {
    await this.release();
    await super.onClose();
  }
}
