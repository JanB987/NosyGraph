import { inspectMembershipReference } from "./GraphRootMembership";
import { queueGraphDocumentMutation } from "./GraphDocumentMutationQueue";
/* eslint-disable @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-redundant-type-constituents, @typescript-eslint/no-unnecessary-type-assertion -- NosyGraph parses Obsidian frontmatter, Bases data, and persisted graph JSON whose shapes are validated at runtime. */
import { Modal, TFile, type App } from "obsidian";
import { resolveWikiLinkArray } from "./linkResolver";
import { setStyle } from "./domStyle";
import type { GraphBadgeMembershipDestination, GraphBadgeMembershipItem, GraphBadgeMembershipResult } from "./graph-application/GraphLinkMutation";
import { getGraphMarkdownFile, graphPropertyContainsNote } from "./ObsidianGraphNoteLinkPaste";

export interface GraphRootPropertyMutationRequest {
  ownerPath: string;
  files: TFile[];
  propertyNames: string[];
}

export interface GraphRootPropertyMutationResult {
  added: number;
  property: string | null;
}

export class ObsidianGraphRootPropertyMutationHandler {
  constructor(private readonly app: App) {}

  async removeRoot(owner: TFile, target: TFile, read: () => Promise<Record<string, unknown>>, destinations: (fm: Record<string, unknown>) => string[], current: () => boolean): Promise<boolean> {
    const ownerPath = owner.path;
    const targetPath = target.path;
    const valid = () =>
      current() &&
      ownerPath !== targetPath &&
      owner.path === ownerPath &&
      target.path === targetPath &&
      getGraphMarkdownFile(this.app, ownerPath) === owner &&
      getGraphMarkdownFile(this.app, targetPath) === target;
    if (!valid()) return false;
    const findSingle = (value: unknown) => {
      const items: unknown[] = Array.isArray(value) ? value : [value];
      const matches = items.filter((item) =>
        graphPropertyContainsNote(this.app, item, targetPath, ownerPath),
      );
      if (matches.length !== 1 || typeof matches[0] !== "string") return null;
      const item = matches[0];
      const ref = inspectMembershipReference(item, targetPath, () => targetPath);
      if (!ref.matches || ref.ambiguous) return null;
      return { item, remaining: items.filter((x) => x !== item) };
    };
    const fm = await read();
    const matches = new Map<string, { item: string; remaining: unknown[] }>();
    for (const key of destinations(fm)) {
      const found = findSingle(fm[key]);
      if (found) matches.set(key, found);
    }
    const choices = Array.from(matches.keys());
    if (!choices.length || !valid()) return false;
    const exactKey =
      choices.length > 1
        ? await this.requestPropertySelection(choices, owner)
        : choices[0];
    const trimmed = choices.find(key => key.trim() === exactKey?.trim());
    if (!trimmed) return false;
    const selectedItem = matches.get(trimmed)?.item;
    if (selectedItem === undefined) return false;
    return queueGraphDocumentMutation(this.app, ownerPath, async () => {
      if (!valid()) return false;
      let changed = false;
      await this.app.fileManager.processFrontMatter(
        owner,
        (latest: Record<string, unknown>) => {
          if (!valid() || !destinations(latest).includes(trimmed)) return;
          const found = findSingle(latest[trimmed]);
          if (!found || found.item !== selectedItem) return;
          latest[trimmed] = found.remaining;
          changed = true;
        },
      );
      return changed;
    });
  }

  async addTopLevel(owner: TFile, files: TFile[], read: () => Promise<Record<string, unknown>>, destinations: (fm: Record<string, unknown>) => string[], format: (file: TFile) => string, configure: () => void, current: () => boolean): Promise<number> {
    const ownerPath = owner.path;
    const targets = new Map<string, TFile>();
    for (const file of files) {
      if (file === owner || file.extension !== "md" || targets.has(file.path)) continue;
      targets.set(file.path, file);
    }
    const valid = () =>
      current() &&
      owner.path === ownerPath &&
      getGraphMarkdownFile(this.app, ownerPath) === owner &&
      Array.from(targets.entries()).every(([path, file]) =>
        file.path === path && getGraphMarkdownFile(this.app, path) === file
      );
    if (targets.size === 0 || !valid()) return 0;
    const choices = destinations(await read());
    if (!valid()) return 0;
    if (choices.length === 0) {
      configure();
      return 0;
    }
    let exactKey: string;
    if (choices.length === 1) {
      exactKey = choices[0];
    } else {
      const selection = await this.requestPropertySelection(choices, owner);
      if (selection === null || !valid()) return 0;
      const trimmed = selection.trim();
      const match = choices.find((choice) => choice === trimmed) ?? choices.find((choice) => choice.trim() === trimmed);
      if (match === undefined) return 0;
      exactKey = match;
    }
    return queueGraphDocumentMutation(this.app, ownerPath, async () => {
      if (!valid()) return 0;
      let count = 0;
      await this.app.fileManager.processFrontMatter(owner, (fm: Record<string, unknown>) => {
        if (!valid() || !destinations(fm).includes(exactKey)) return;
        const additions: string[] = [];
        for (const [targetPath, file] of targets) {
          if (graphPropertyContainsNote(this.app, fm[exactKey], targetPath, ownerPath)) continue;
          const value = format(file);
          if (value) additions.push(value);
        }
        if (additions.length === 0) return;
        const existing = fm[exactKey];
        const base = Array.isArray(existing)
          ? existing.filter((value): value is string => typeof value === "string")
          : typeof existing === "string" && existing.length > 0
            ? [existing]
            : [];
        fm[exactKey] = [...base, ...additions];
        count = additions.length;
      });
      return count;
    });
  }

  async addFiles(request: GraphRootPropertyMutationRequest): Promise<GraphRootPropertyMutationResult> {
    const ownerFile = this.resolveFile(request.ownerPath);
    const files = this.normalizeFiles(request.files, ownerFile?.path ?? "");
    const propertyNames = this.normalizeProperties(request.propertyNames);
    if (!(ownerFile instanceof TFile) || files.length === 0 || propertyNames.length === 0) {
      return { added: 0, property: null };
    }

    const property = propertyNames.length === 1
      ? propertyNames[0]
      : await this.requestPropertySelection(propertyNames, ownerFile);
    if (!property) return { added: 0, property: null };

    const added = await this.addFilesToProperty(ownerFile, files, property);
    return { added, property };
  }

  async appendBadgeMembership(
    destination: GraphBadgeMembershipDestination,
    owner: TFile,
    reference: TFile,
    entries: readonly { path: string; file: TFile }[],
    propertyIsCurrent: (frontmatter: Record<string, unknown>) => boolean
  ): Promise<GraphBadgeMembershipResult> {
    if (destination.direction === "incoming") {
      return this.appendIncomingBadgeMembership(destination, owner, reference, entries, propertyIsCurrent);
    }
    const { ownerPath, referencePath, property } = destination;
    const notes = [...new Map(entries.map((entry) => [entry.path, entry])).values()];
    const stale = (): GraphBadgeMembershipItem[] => notes.map(({ path }) => ({
      path, status: "stale", reason: "The selected membership property or its parent changed. Review the destination before retrying."
    }));
    const identitiesMatch = () => getGraphMarkdownFile(this.app, ownerPath) === owner
      && getGraphMarkdownFile(this.app, referencePath) === reference;
    return queueGraphDocumentMutation(this.app, ownerPath, async () => {
      if (!identitiesMatch()) return { destination, items: stale(), changedFilePaths: [] };
      let items: GraphBadgeMembershipItem[] = [];
      await this.app.fileManager.processFrontMatter(owner, (frontmatter) => {
        items = [];
        if (!identitiesMatch() || !propertyIsCurrent(frontmatter)
          || !graphPropertyContainsNote(this.app, frontmatter[property], referencePath, ownerPath)) {
          items = stale();
          return;
        }
        const existing: unknown = frontmatter[property];
        const references: string[] = [];
        for (const { path, file } of notes) {
          if (path === ownerPath) {
            items.push({ path, status: "unavailable", reason: "A graph owner cannot be added as its own member." });
          } else if (getGraphMarkdownFile(this.app, path) !== file) {
            items.push({ path, status: "stale", reason: "The selected note changed or was deleted." });
          } else if (graphPropertyContainsNote(this.app, existing, path, ownerPath)) {
            items.push({ path, status: "already-present" });
          } else {
            references.push(this.app.fileManager.generateMarkdownLink(file, ownerPath));
            items.push({ path, status: "added" });
          }
        }
        if (references.length) {
          frontmatter[property] = [...(Array.isArray(existing) ? existing : [existing]), ...references];
        }
      });
      return { destination, items, changedFilePaths: items.some(({ status }) => status === "added") ? [ownerPath] : [] };
    }, "badge-membership");
  }

  private async appendIncomingBadgeMembership(
    destination: GraphBadgeMembershipDestination,
    owner: TFile,
    reference: TFile,
    entries: readonly { path: string; file: TFile }[],
    propertyIsCurrent: (frontmatter: Record<string, unknown>) => boolean
  ): Promise<GraphBadgeMembershipResult> {
    const { ownerPath, referencePath, property } = destination;
    const notes = [...new Map(entries.map((entry) => [entry.path, entry])).values()];
    const stale = (reason = "The enclosing Lens membership or its source changed. Review the destination before retrying."):
      GraphBadgeMembershipItem[] => notes.map(({ path }) => ({ path, status: "stale", reason }));
    const identitiesMatch = () => getGraphMarkdownFile(this.app, ownerPath) === owner
      && getGraphMarkdownFile(this.app, referencePath) === reference;
    const referenceIsCurrent = () => {
      if (!identitiesMatch()) return false;
      const frontmatter = this.app.metadataCache.getFileCache(reference)?.frontmatter;
      return !!frontmatter && propertyIsCurrent(frontmatter)
        && graphPropertyContainsNote(this.app, frontmatter[property], ownerPath, referencePath);
    };
    if (!referenceIsCurrent()) return { destination, items: stale(), changedFilePaths: [] };
    const items: GraphBadgeMembershipItem[] = [];
    const changedFilePaths: string[] = [];
    for (const { path, file } of notes) {
      if (path === ownerPath) {
        items.push({ path, status: "unavailable", reason: "A graph owner cannot be added as its own member." });
        continue;
      }
      if (getGraphMarkdownFile(this.app, path) !== file) {
        items.push({ path, status: "stale", reason: "The selected note changed or was deleted." });
        continue;
      }
      let item: GraphBadgeMembershipItem | undefined;
      try {
        await queueGraphDocumentMutation(this.app, path, async () => {
          if (!referenceIsCurrent() || getGraphMarkdownFile(this.app, path) !== file) {
            item = { path, status: "stale", reason: "The enclosing Lens membership or this note changed." };
            return;
          }
          await this.app.fileManager.processFrontMatter(file, (frontmatter) => {
            if (!referenceIsCurrent() || getGraphMarkdownFile(this.app, path) !== file) {
              item = { path, status: "stale", reason: "The enclosing Lens membership or this note changed." };
              return;
            }
            const propertyKey = this.findFrontmatterPropertyKey(frontmatter, property) ?? property;
            if (graphPropertyContainsNote(this.app, frontmatter[propertyKey], ownerPath, path)) {
              item = { path, status: "already-present" };
              return;
            }
            const existing = frontmatter[propertyKey];
            const values = Array.isArray(existing) ? existing
              : existing === undefined || existing === null || existing === "" ? [] : [existing];
            frontmatter[propertyKey] = [
              ...values,
              this.app.fileManager.generateMarkdownLink(owner, path)
            ];
            item = { path, status: "added" };
          });
        });
      } catch (error) {
        item = {
          path, status: "failed",
          reason: error instanceof Error ? error.message : String(error)
        };
      }
      if (!item) item = { path, status: "stale", reason: "The selected note changed or was deleted." };
      items.push(item);
      if (item.status === "added") changedFilePaths.push(path);
    }
    return { destination, items, changedFilePaths };
  }

  private async requestPropertySelection(propertyNames: string[], ownerFile: TFile): Promise<string | null> {
    return new Promise((resolve) => {
      const modal = new RootPropertySelectionModal(
        this.app,
        propertyNames,
        ownerFile,
        (property) => resolve(property),
        () => resolve(null)
      );
      modal.open();
    });
  }

  private async addFilesToProperty(ownerFile: TFile, files: TFile[], property: string): Promise<number> {
    let added = 0;
    await this.app.fileManager.processFrontMatter(ownerFile, (frontmatter) => {
      const propertyKey = this.findFrontmatterPropertyKey(frontmatter, property) ?? property;
      const existingPaths = new Set(resolveWikiLinkArray(this.app, frontmatter[propertyKey]).map((file) => file.path));
      const current = this.normalizeFrontmatterStringArray(frontmatter[propertyKey]);
      const next = [...current];
      for (const file of files) {
        if (existingPaths.has(file.path)) continue;
        existingPaths.add(file.path);
        next.push(this.app.fileManager.generateMarkdownLink(file, ownerFile.path));
        added += 1;
      }
      if (added > 0) {
        frontmatter[propertyKey] = next;
      }
    });
    return added;
  }

  private normalizeFiles(files: TFile[], ownerPath: string): TFile[] {
    const seen = new Set<string>();
    const out: TFile[] = [];
    for (const file of files) {
      if (!(file instanceof TFile) || file.extension !== "md" || file.path === ownerPath || seen.has(file.path)) continue;
      seen.add(file.path);
      out.push(file);
    }
    return out;
  }

  private normalizeProperties(properties: string[]): string[] {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const raw of properties ?? []) {
      const value = String(raw ?? "").trim();
      const normalized = value.toLowerCase();
      if (!value || normalized === "none-type links" || seen.has(normalized)) continue;
      seen.add(normalized);
      out.push(value);
    }
    return out;
  }

  private normalizeFrontmatterStringArray(value: unknown): string[] {
    if (!Array.isArray(value)) {
      const single = String(value ?? "").trim();
      return single ? [single] : [];
    }
    return value
      .map((item) => String(item ?? "").trim())
      .filter(Boolean);
  }

  private findFrontmatterPropertyKey(frontmatter: Record<string, unknown>, property: string): string | null {
    const normalizedProperty = this.normalizeProperty(property);
    return Object.keys(frontmatter).find((key) => this.normalizeProperty(key) === normalizedProperty) ?? null;
  }

  private resolveFile(path: string): TFile | null {
    const file = this.app.vault.getAbstractFileByPath(String(path ?? "").trim());
    return file instanceof TFile ? file : null;
  }

  private normalizeProperty(property: string): string {
    return String(property ?? "").trim().toLowerCase();
  }
}

class RootPropertySelectionModal extends Modal {
  private selectedIndex = 0;
  private completed = false;

  constructor(
    app: App,
    private readonly propertyNames: string[],
    private readonly ownerFile: TFile,
    private readonly onSelect: (property: string) => void,
    private readonly onCancel: () => void
  ) {
    super(app);
  }

  onOpen(): void {
    this.contentEl.empty();
    this.modalEl.addClass("o3-graph-root-property-modal");
    this.contentEl.createEl("h3", { text: "Choose root property" });
    const note = this.contentEl.createDiv({ text: this.ownerFile.basename });
    setStyle(note, "color", "var(--text-muted)");
    setStyle(note, "marginBottom", "8px");
    this.renderItems();
    this.scope.register([], "ArrowDown", (event) => {
      event.preventDefault();
      this.selectedIndex = Math.min(this.selectedIndex + 1, this.propertyNames.length - 1);
      this.renderItems();
    });
    this.scope.register([], "ArrowUp", (event) => {
      event.preventDefault();
      this.selectedIndex = Math.max(this.selectedIndex - 1, 0);
      this.renderItems();
    });
    this.scope.register([], "Enter", (event) => {
      event.preventDefault();
      this.choose(this.propertyNames[this.selectedIndex]);
    });
  }

  onClose(): void {
    this.contentEl.empty();
    if (!this.completed) this.onCancel();
  }

  private renderItems(): void {
    const existing = this.contentEl.querySelector(".o3-graph-root-property-list");
    existing?.remove();
    const list = this.contentEl.createDiv({ cls: "o3-graph-root-property-list" });
    for (let index = 0; index < this.propertyNames.length; index++) {
      const property = this.propertyNames[index];
      const row = list.createDiv({ text: property });
      setStyle(row, "padding", "6px 8px");
      setStyle(row, "borderRadius", "6px");
      setStyle(row, "cursor", "pointer");
      setStyle(row, "background", index === this.selectedIndex ? "var(--background-modifier-hover)" : "");
      row.addEventListener("mouseenter", () => {
        this.selectedIndex = index;
        this.renderItems();
      });
      row.addEventListener("mousedown", (event) => {
        event.preventDefault();
        this.choose(property);
      });
    }
  }

  private choose(property: string | undefined): void {
    const normalized = String(property ?? "").trim();
    if (!normalized) return;
    this.completed = true;
    this.onSelect(normalized);
    this.close();
  }
}
/* eslint-enable @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-redundant-type-constituents, @typescript-eslint/no-unnecessary-type-assertion -- Re-enable dynamic-data lint rules after this module. */

export function offerRootConfiguration(app: App, owner: TFile, field: string): void {
  const modal = new Modal(app);
  modal.setTitle("Configure root properties");
  modal.contentEl.createEl("p", {
    text: `No writable property named "${field}" exists in ${owner.path}. Edit that field in the Markdown file, then retry. No member was added.`
  });
  const capturedPath = owner.path;
  const cancelButton = modal.contentEl.createEl("button", { text: "Cancel" });
  cancelButton.addEventListener("click", () => {
    modal.close();
  });
  const openButton = modal.contentEl.createEl("button", { text: "Open in Markdown" });
  openButton.addEventListener("click", () => {
    modal.close();
    if (app.vault.getAbstractFileByPath(capturedPath) === owner && owner.path === capturedPath) {
      void app.workspace.getLeaf("tab").setViewState({
        type: "markdown",
        active: true,
        state: { file: capturedPath }
      });
    }
  });
  modal.open();
}
