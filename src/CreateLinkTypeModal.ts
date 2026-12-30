import { positionNumber, type PositionField } from "./graph-domain/GraphPhysicsSettings";
import { fields, names, preview, inspectAppearance, type Draft } from "./ConnectionAppearance";
import { DEFAULT_LINK_TYPE_PROPERTY_KEYS } from "./NoteTypePropertyKeys";
import type { O3LinkType } from "./O3LinkType";
import { normalizeBadgePosition, type BadgePosition } from "./O3LinkType";
/* eslint-disable @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-redundant-type-constituents, @typescript-eslint/no-unnecessary-type-assertion -- NosyGraph parses Obsidian frontmatter, Bases data, and persisted graph JSON whose shapes are validated at runtime. */
import { App, Modal, Setting } from "obsidian";

export type LinkTypeMode = "Force Based" | "Direction Based" | "parent" | "lens";

export interface CreateLinkTypePayload {
  property: string;
  properties?: string[];
  badgePosition?: BadgePosition | "";
  ganttRole?: "blockedAnd" | "";
  appearance?: Draft;
  positionOnly?: boolean;
  lensView?: "graph" | "gantt";
  lensLinkTypes?: string[];
  writeProperty?: string;
  label: string;
  linkType: LinkTypeMode;
  direction: "incoming" | "outgoing" | "both";
  linkDiscoveryDirection: "incoming" | "outgoing" | "both";
  recursive: boolean;
  deriveParentDates?: boolean;
  linkDiscovery: boolean;
  linkDuplicateNodes: boolean;
  linkForce?: number | null;
  linkDistance?: number | null;
  linkDirection?: string;
  linkYAxis?: number | null;
  linkXAxis?: number | null;
}

export class CreateLinkTypeModal extends Modal {
  private propertyValue: string;
  private propertyValues: string[];
  private badgePosition: BadgePosition | "" = "";
  private role: "blockedAnd" | "" = "";
  private roleChanged = false;
  private positionChanged = false;
  private initialAppearance?: O3LinkType;
  private changes: Draft = {};
  private focusAppearance = false;
  private otherChanged = false;
  private lensView?: "graph" | "gantt";
  private lensLinkTypes?: string[];
  private writePropertyValue: string;
  private readonly propertyOptions: string[];
  private pending = false;
  private closed = false;
  private context?: { path: (label: string) => string; done: () => void };
  private readonly onSubmit: (payload: CreateLinkTypePayload) => void | Promise<void>;
  private labelValue: string;
  private linkTypeValue: LinkTypeMode = "Force Based";
  private directionValue: "incoming" | "outgoing" | "both" = "outgoing";
  private linkDiscoveryDirectionValue: "incoming" | "outgoing" | "both" = "outgoing";
  private recursiveValue = false;
  private deriveChanged = false;
  private derive = false;
  private linkDiscoveryValue = true;
  private linkDuplicateNodesValue = false;
  private readonly positionDraft: Partial<Record<PositionField, string>> = {};
  private readonly editedPosition = new Set<PositionField>();
  private linkDirectionValue = "right";
  private readonly titleText: string;
  private readonly submitText: string;
  private readonly openFileLabel: string;
  private readonly onOpenFile: (() => void) | null;

  constructor(
    app: App,
    options: {
      propertyOptions: string[];
      initialProperty?: string;
      initialProperties?: string[];
      initialGanttRole?: "blockedAnd";
      initialBadgePosition?: BadgePosition;
  lensView?: "graph" | "gantt";
  lensLinkTypes?: string[];
      initialWriteProperty?: string;
      initialLabel?: string;
      initialLinkType?: LinkTypeMode;
      initialDirection?: "incoming" | "outgoing" | "both";
      initialLinkDiscoveryDirection?: "incoming" | "outgoing" | "both";
      initialRecursive?: boolean;
      initialDerive?: boolean;
      initialLinkDiscovery?: boolean;
      initialLinkDuplicateNodes?: boolean;
      initialLinkForce?: number | string;
      initialLinkDistance?: number | string;
      initialLinkDirection?: string;
      initialLinkYAxis?: number | string;
      initialLinkXAxis?: number | string;
      title?: string;
      submitLabel?: string;
      openFileLabel?: string;
      onOpenFile?: () => void;
      initialAppearance?: O3LinkType;
      focusAppearance?: boolean;
      shared?: { path: (label: string) => string; done: () => void };
      onSubmit: (payload: CreateLinkTypePayload) => void | Promise<void>;
    }
  ) {
    super(app);
    this.propertyOptions = Array.from(
      new Set(
        (options.propertyOptions ?? [])
          .map((item) => String(item ?? "").trim().toLowerCase())
          .filter(Boolean)
      )
    ).sort((a, b) => a.localeCompare(b));
    const preferred = String(options.initialProperty ?? "").trim().toLowerCase();
    this.propertyValue = this.propertyOptions.includes(preferred)
      ? preferred
      : (this.propertyOptions[0] ?? "");
    const initialProperties = (options.initialProperties ?? [])
      .map((item) => String(item ?? "").trim().toLowerCase())
      .filter((item) => this.propertyOptions.includes(item));
    this.propertyValues = Array.from(new Set(initialProperties.length > 0
      ? initialProperties
      : (this.propertyValue ? [this.propertyValue] : [])));
    this.propertyValue = this.propertyValues[0] ?? this.propertyValue;
    this.lensView = options.lensView;
    this.lensLinkTypes = options.lensLinkTypes;
    const preferredWriteProperty = String(options.initialWriteProperty ?? "").trim().toLowerCase();
    this.writePropertyValue = this.propertyValues.includes(preferredWriteProperty)
      ? preferredWriteProperty
      : (this.propertyValues[0] ?? "");
    this.onSubmit = options.onSubmit;
    this.context = options.shared;
    this.initialAppearance = options.initialAppearance;
    this.focusAppearance = !!options.focusAppearance;
    this.labelValue = String(options.initialLabel ?? "").trim() || this.suggestLabel(this.propertyValue);
    this.linkTypeValue = options.initialLinkType === "Direction Based"
      ? "Direction Based"
      : options.initialLinkType === "lens"
        ? "lens"
        : "Force Based";
    this.directionValue = options.initialDirection === "incoming" || options.initialDirection === "both"
      ? options.initialDirection
      : "outgoing";
    this.linkDiscoveryDirectionValue = options.initialLinkDiscoveryDirection === "incoming"
      || options.initialLinkDiscoveryDirection === "both"
      ? options.initialLinkDiscoveryDirection
      : "outgoing";
    this.role = options.initialGanttRole ?? "";
    this.badgePosition = options.initialBadgePosition ?? "";
    this.recursiveValue = Boolean(options.initialRecursive);
    this.derive = options.initialDerive === true;
    this.linkDiscoveryValue = options.initialLinkDiscovery === false ? false : true;
    this.linkDuplicateNodesValue = Boolean(options.initialLinkDuplicateNodes);
    if (this.linkDuplicateNodesValue) {
      this.linkDiscoveryValue = false;
    }
    this.positionDraft.linkForce = String(options.initialLinkForce ?? "");
    this.positionDraft.linkDistance = String(options.initialLinkDistance ?? "");
    this.positionDraft.linkXAxis = String(options.initialLinkXAxis ?? "");
    this.positionDraft.linkYAxis = String(options.initialLinkYAxis ?? "");
    this.linkDirectionValue = String(options.initialLinkDirection ?? "right").trim().toLowerCase() || "right";

    this.titleText = String(options.title ?? "").trim() || "Create LinkType";
    this.submitText = String(options.submitLabel ?? "").trim() || "Create";
    this.openFileLabel = String(options.openFileLabel ?? "").trim();
    this.onOpenFile = typeof options.onOpenFile === "function" ? options.onOpenFile : null;
  }

  onClose(): void {
    this.closed = true;
    this.context?.done();
  }

  onOpen(): void {
    this.render();
  }

  private renderAppearance(host: HTMLElement) {
    const initial = this.initialAppearance;
    const section = host.createEl("details");
    section.open = this.focusAppearance || !!initial?.appearanceIssues?.length || !!Object.keys(this.changes).length;
    section.createEl("summary", { text: "Appearance" });
    section.createEl("small", { text: "Leave blank to inherit. Clearing a value removes that setting." });
    const sample = section.createDiv();
    const warning = section.createDiv({ attr: { role: "status" } });
    const redraw = () => {
      const result = inspectAppearance({}, DEFAULT_LINK_TYPE_PROPERTY_KEYS, "o3LinkType",
        { ...initial?.appearanceDraft, ...this.changes });
      warning.textContent = [...initial?.appearanceIssues ?? [], ...result.issues].join(" · ");
      const pointer = initial?.pointerDirection ?? (this.directionValue === "incoming" ? "incoming" : "outgoing");
      preview(sample, { color: initial?.color, ...result.values }, pointer);
    };
    for (const name of names) {
      const setting = new Setting(section).setName(fields[name]);
      const value = this.changes[name] ?? initial?.appearanceDraft?.[name] ?? "";
      const change = (next: string) => {
        this.changes[name] = next;
        redraw();
      };
      if (name === "linkLineType") setting.addDropdown(input => input.addOption("", "Inherit")
        .addOption("solid", "Solid").addOption("dashed", "Dashed").addOption("dotted", "Dotted")
        .setValue(value).onChange(change));
      else setting.addText(input => {
        input.setPlaceholder("Inherit").setValue(value).onChange(change);
        if (this.focusAppearance && name === "linkLineColor") {
          this.focusAppearance = false;
          window.setTimeout(() => { if (!this.closed) input.inputEl.focus(); }, 0);
        }
      });
    }
    redraw();
    return redraw;
  }

  private render(): void {
    const { contentEl } = this;
    contentEl.empty();
    this.setTitle(this.titleText);
    const scope = this.context && contentEl.createDiv({ cls: "ng-link-scope" });
    const describe = () => {
      if (scope && this.context) scope.textContent = "Shared across projects. Saving this definition survives project Cancel. "
        + this.context.path(this.labelValue);
    };
    describe();
    const error = contentEl.createDiv({ attr: { role: "alert" } });
    const redraw = this.context && this.linkTypeValue !== "lens" ? this.renderAppearance(contentEl) : undefined;
    new Setting(contentEl).setName("Gantt role").setDesc("Blocked And applies to every active Schedule on the next recalculating edit.").addDropdown(dropdown => {
      dropdown.addOption("", "None").addOption("blockedAnd", "Blocked And")
        .setValue(this.role).onChange(value => {
          this.role = value === "blockedAnd" ? value : "";
          this.roleChanged = true;
        });
    });
    new Setting(contentEl).setName("Badge position").addDropdown(dropdown => {
      dropdown.addOption("", "Automatic").addOption("left", "Left").addOption("right", "Right")
        .addOption("over", "Over").addOption("under", "Under")
        .setValue(this.badgePosition).onChange(value => {
          this.badgePosition = normalizeBadgePosition(value) ?? "";
          this.positionChanged = true;
        });
    });

    if (this.onOpenFile) {
      new Setting(contentEl)
        .setName("LinkType Note")
        .setDesc("Open the LinkType markdown note")
        .addButton((button) => {
          button
            .setButtonText(this.openFileLabel || "Open File")
            .onClick(() => { if (!this.pending && !this.closed) this.onOpenFile?.(); });
        });
    }

    if (this.linkTypeValue === "lens") {
      new Setting(contentEl).setName("Derive parent dates from children")
        .addToggle(toggle => toggle.setValue(this.derive).onChange(value => { this.derive = value; this.deriveChanged = true; }));
      const propertySetting = new Setting(contentEl)
        .setName("Properties")
        .setDesc("Select one or more properties read by this Lens");
      const propertyList = propertySetting.controlEl.createDiv({ cls: "nosygraph-linktype-property-list" });
      for (const property of this.propertyOptions) {
        const label = propertyList.createEl("label", { cls: "nosygraph-linktype-property-option" });
        const checkbox = label.createEl("input", { type: "checkbox" });
        checkbox.checked = this.propertyValues.includes(property);
        checkbox.addEventListener("change", () => {
          this.otherChanged = true;
          if (checkbox.checked) {
            this.propertyValues = Array.from(new Set([...this.propertyValues, property]));
          } else {
            this.propertyValues = this.propertyValues.filter((item) => item !== property);
          }
          this.propertyValue = this.propertyValues[0] ?? "";
          if (!this.propertyValues.includes(this.writePropertyValue)) {
            this.writePropertyValue = this.propertyValue;
          }
          this.render();
        });
        label.createSpan({ text: property });
      }

      new Setting(contentEl).setName("Lens view").addDropdown(d => d
        .addOption("inherit", "Same as host").addOption("graph", "Graph").addOption("gantt", "Gantt")
        .setValue(this.lensView ?? "inherit").onChange(value => {
          this.otherChanged = true;
          this.lensView = value === "graph" || value === "gantt" ? value : undefined;
        }));
      new Setting(contentEl).setName("LinkTypes inside Lens")
        .setDesc("Separate paths with |. In standalone Graphs use * to inherit or leave empty to hide all. Projects always show every active project badge.")
        .addText(t => t.setValue(this.lensLinkTypes?.join(" | ") ?? "*").onChange(value => {
          this.otherChanged = true;
          this.lensLinkTypes = value.trim() === "*" ? undefined : value.split(/\s+\|\s+/).map(s => s.trim()).filter(Boolean);
        }));
      new Setting(contentEl)
        .setName("Write property")
        .setDesc("Property receiving Lens additions and removals")
        .addDropdown((dropdown) => {
          for (const property of this.propertyValues) {
            dropdown.addOption(property, property);
          }
          dropdown
            .setValue(this.writePropertyValue)
            .setDisabled(this.propertyValues.length === 0)
            .onChange((value) => {
              this.otherChanged = true;
              this.writePropertyValue = String(value ?? "").trim().toLowerCase();
            });
        });
    } else {
      new Setting(contentEl)
        .setName("Property")
        .setDesc("Select a property from nodes in the current graph")
        .addDropdown((dropdown) => {
          for (const property of this.propertyOptions) {
            dropdown.addOption(property, property);
          }
          dropdown
            .setValue(this.propertyValue)
            .onChange((value) => {
              this.otherChanged = true;
              this.propertyValue = String(value ?? "").trim().toLowerCase();
              this.propertyValues = this.propertyValue ? [this.propertyValue] : [];
              if (!this.labelValue) {
                this.labelValue = this.suggestLabel(this.propertyValue);
                describe();
              }
            });
        });
    }

    new Setting(contentEl)
      .setName("Label")
      .setDesc("Display label for the LinkType")
      .addText((text) => {
        text
          .setPlaceholder("Label")
          .setValue(this.labelValue)
          .onChange((value) => {
            this.otherChanged = true;
            this.labelValue = String(value ?? "").trim();
            describe();
          });
      });

    new Setting(contentEl)
      .setName("Link Type")
      .setDesc("Layout behavior for this LinkType")
      .addDropdown((dropdown) => {
        dropdown.addOption("Force Based", "Force Based");
        dropdown.addOption("Direction Based", "Direction Based");
        dropdown.addOption("lens", "Lens");
        dropdown
          .setValue(this.linkTypeValue)
          .onChange((value) => {
            this.otherChanged = true;
            const next = value === "Direction Based"
              ? "Direction Based"
              : value === "lens"
                ? "lens"
                : "Force Based";
            if (next === this.linkTypeValue) return;
            this.linkTypeValue = next;
            this.render();
          });
      });

    if (this.linkTypeValue !== "lens") {
      new Setting(contentEl)
        .setName("Direction")
        .setDesc("How links should be interpreted")
        .addDropdown((dropdown) => {
          dropdown.addOption("outgoing", "outgoing");
          dropdown.addOption("incoming", "incoming");
          dropdown.addOption("both", "both");
          dropdown
            .setValue(this.directionValue)
            .onChange((value) => {
              this.otherChanged = true;
              this.directionValue = value === "incoming" || value === "both" ? value : "outgoing";
              redraw?.();
            });
        });
    }

    new Setting(contentEl)
      .setName("Discovery Direction")
      .setDesc("Outgoing reads links on the current note; incoming finds notes that point to it; both reads both")
      .addDropdown((dropdown) => {
        dropdown.addOption("outgoing", "outgoing");
        dropdown.addOption("incoming", "incoming");
        dropdown.addOption("both", "both");
        dropdown
          .setValue(this.linkDiscoveryDirectionValue)
          .onChange((value) => {
            this.otherChanged = true;
            this.linkDiscoveryDirectionValue = value === "incoming" || value === "both"
              ? value
              : "outgoing";
          });
      });

    if (this.linkTypeValue !== "lens") {
      new Setting(contentEl)
        .setName("Recursive")
        .setDesc("Follow links recursively")
        .addToggle((toggle) => {
          toggle
            .setValue(this.recursiveValue)
            .onChange((value) => {
              this.otherChanged = true;
              this.recursiveValue = Boolean(value);
            });
        });

      new Setting(contentEl)
        .setName("Link Discovery")
        .setDesc("Auto-connect visible nodes for this LinkType")
        .addToggle((toggle) => {
          toggle.setDisabled(this.linkDuplicateNodesValue);
          toggle
            .setValue(this.linkDiscoveryValue)
            .onChange((value) => {
              this.otherChanged = true;
              this.linkDiscoveryValue = Boolean(value);
            });
        });

      new Setting(contentEl)
        .setName("Duplicate Nodes")
        .setDesc("Create a separate child node for each parent edge")
        .addToggle((toggle) => {
          toggle
            .setValue(this.linkDuplicateNodesValue)
            .onChange((value) => {
              this.otherChanged = true;
              this.linkDuplicateNodesValue = Boolean(value);
              if (this.linkDuplicateNodesValue) {
                this.linkDiscoveryValue = false;
              }
              this.render();
            });
        });
    }

    if (this.linkTypeValue === "Force Based") {
      new Setting(contentEl)
        .setName("Link Force")
        .setDesc("Spring force strength for this link type")
        .addText((text) => {
          text
            .setPlaceholder("0.01")
            .setValue(this.positionDraft.linkForce ?? "")
            .onChange((value) => {
              this.editedPosition.add("linkForce");
              this.positionDraft.linkForce = value;
            });
          text.inputEl.inputMode = "decimal";
        });

      new Setting(contentEl)
        .setName("Link Distance")
        .setDesc("Preferred distance for this link type")
        .addText((text) => {
          text
            .setPlaceholder("120")
            .setValue(this.positionDraft.linkDistance ?? "")
            .onChange((value) => {
              this.editedPosition.add("linkDistance");
              this.positionDraft.linkDistance = value;
            });
          text.inputEl.inputMode = "decimal";
        });
    } else if (this.linkTypeValue === "Direction Based") {
      new Setting(contentEl)
        .setName("Link Direction")
        .setDesc("Direction behavior for direction-based links")
        .addDropdown((dropdown) => {
          dropdown.addOption("right", "right");
          dropdown.addOption("left", "left");
          dropdown.addOption("down", "down");
          dropdown.addOption("up", "up");
          dropdown
            .setValue(this.linkDirectionValue)
            .onChange((value) => {
              this.otherChanged = true;
              const normalized = String(value ?? "").trim().toLowerCase();
              this.linkDirectionValue = (
                normalized === "left" || normalized === "up" || normalized === "down"
              ) ? normalized : "right";
            });
        });

      new Setting(contentEl)
        .setName("Link Y Axis")
        .setDesc("Y-axis influence factor")
        .addText((text) => {
          text
            .setPlaceholder("1")
            .setValue(this.positionDraft.linkYAxis ?? "")
            .onChange((value) => {
              this.editedPosition.add("linkYAxis");
              this.positionDraft.linkYAxis = value;
            });
          text.inputEl.inputMode = "decimal";
        });

      new Setting(contentEl)
        .setName("Link X Axis")
        .setDesc("X-axis influence factor")
        .addText((text) => {
          text
            .setPlaceholder("120")
            .setValue(this.positionDraft.linkXAxis ?? "")
            .onChange((value) => {
              this.editedPosition.add("linkXAxis");
              this.positionDraft.linkXAxis = value;
            });
          text.inputEl.inputMode = "decimal";
        });
    }

    new Setting(contentEl)
      .addButton((button) => {
        button
          .setButtonText(this.submitText)
          .setCta()
          .onClick(() => {
            if (this.pending || this.closed) return;
            if (error) error.textContent = "Check the label, properties and write property.";
            const property = String(this.propertyValue ?? "").trim().toLowerCase();
            const properties = this.linkTypeValue === "lens"
              ? Array.from(new Set(this.propertyValues.map((item) => String(item ?? "").trim().toLowerCase()).filter(Boolean)))
              : (property ? [property] : []);
            const writeProperty = this.linkTypeValue === "lens"
              ? String(this.writePropertyValue ?? "").trim().toLowerCase()
              : "";
            const label = String(this.labelValue ?? "").trim();
            if (!property || !label || properties.length === 0) return;
            if (properties.some((item) => !this.propertyOptions.includes(item))) return;
            if (this.linkTypeValue === "lens" && (!writeProperty || !properties.includes(writeProperty))) return;

            const payload: CreateLinkTypePayload = {
              ...(this.context && this.linkTypeValue !== "lens"
                ? { appearance: this.changes, positionOnly: !this.otherChanged } : {}),
              ...(this.deriveChanged && this.linkTypeValue === "lens"
                ? { deriveParentDates: this.derive, positionOnly: !this.otherChanged } : {}),
              ...(this.roleChanged ? { ganttRole: this.role, positionOnly: !this.otherChanged } : {}),
              ...(this.positionChanged ? { badgePosition: this.badgePosition, positionOnly: !this.otherChanged } : {}),
              property,
              ...(this.linkTypeValue === "lens" ? { properties, writeProperty, lensView: this.lensView, lensLinkTypes: this.lensLinkTypes } : {}),
              label,
              linkType: this.linkTypeValue,
              direction: this.linkTypeValue === "lens" ? "outgoing" : this.directionValue,
              linkDiscoveryDirection: this.linkDiscoveryDirectionValue,
              recursive: this.linkTypeValue === "lens" ? false : this.recursiveValue,
              linkDiscovery: this.linkTypeValue === "lens"
                ? false
                : (this.linkDuplicateNodesValue ? false : this.linkDiscoveryValue),
              linkDuplicateNodes: this.linkTypeValue === "lens" ? false : this.linkDuplicateNodesValue
            };
            if (this.linkTypeValue === "Direction Based") payload.linkDirection = this.linkDirectionValue;
            try {
              Object.assign(payload, this.positionChanges());
            } catch (reason) {
              error.textContent = reason instanceof Error ? reason.message : "Invalid position";
              return;
            }
            const result = this.onSubmit(payload);
            if (!this.context || !result) {
              this.close();
              return;
            }
            this.pending = true;
            if (error) error.textContent = "Saving definition...";
            button.setDisabled(true);
            void Promise.resolve(result).then(() => {
              if (!this.closed) this.close();
            }, reason => {
              if (this.closed) return;
              this.pending = false;
              button.setDisabled(false);
              if (error) error.textContent = reason instanceof Error ? reason.message : "Definition save failed.";
            });
          });
      })
      .addButton((button) => {
        button
          .setButtonText("Cancel")
          .onClick(() => this.close());
      });
  }

  private positionChanges() {
    const changes: Partial<Record<PositionField, number | null>> = {};
    for (const key of this.editedPosition) {
      const force = key === "linkForce" || key === "linkDistance";
      if (this.linkTypeValue !== (force ? "Force Based" : "Direction Based")) continue;
      const raw = this.positionDraft[key]?.trim();
      const value = positionNumber(raw);
      if (raw && value === undefined) throw new Error(`Invalid number for ${key}.`);
      changes[key] = value ?? null;
    }
    return changes;
  }

  private suggestLabel(property: string): string {
    if (!property) return "LinkType";
    return property.charAt(0).toUpperCase() + property.slice(1);
  }
}
/* eslint-enable @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-redundant-type-constituents, @typescript-eslint/no-unnecessary-type-assertion -- Re-enable dynamic-data lint rules after this module. */
