import { positionFields, positionNumber } from "./graph-domain/GraphPhysicsSettings";
import { inspectAppearance, type Draft } from "./ConnectionAppearance";
import { isMap, parseDocument } from "yaml";
import { header } from "./ProjectSelectionSave";
import { optionalAliases, badgePositionAliases, ganttRoleAliases } from "./NoteTypePropertyKeys";
import { type App, TFile, parseYaml, stringifyYaml } from "obsidian";
import { type NoteTypeIdentifierSettings, identifierYaml, validIdentifier } from "./NoteTypeIdentifier";
import { DEFAULT_LINK_TYPE_PROPERTY_KEYS, type LinkTypePropertyKeys } from "./NoteTypePropertyKeys";
import type { CreateLinkTypePayload } from "./CreateLinkTypeModal";
import { type O3LinkType } from "./O3LinkType";

function positionEdits(payload: CreateLinkTypePayload) {
  return positionFields.flatMap(key => {
    const raw = payload[key];
    if (raw === undefined) return [];
    const value = positionNumber(raw);
    if (raw !== null && String(raw).trim() && value === undefined) throw new Error(`Invalid number for ${key}.`);
    return [{ key, value }];
  });
}

export function editorValues(linkType: O3LinkType) {
  return {
    initialAppearance: linkType,
    initialProperty: linkType.property,
    initialProperties: linkType.properties,
    initialDerive: linkType.deriveParentDates,
    initialGanttRole: linkType.ganttRole,
    initialBadgePosition: linkType.badgePosition,
    lensView: linkType.lensView, lensLinkTypes: linkType.lensLinkTypes,
    initialWriteProperty: linkType.writeProperty,
    initialLabel: String(linkType.key ?? "").trim(),
    initialLinkType: linkType.semantic === "lens"
          ? "lens" as const
        : linkType.linkType === "Direction Based"
          ? "Direction Based" as const
          : "Force Based" as const,
    initialDirection: String(linkType.direction ?? "").trim().toLowerCase() as "incoming" | "outgoing" | "both",
    initialLinkDiscoveryDirection: linkType.linkDiscoveryDirection,
    initialRecursive: Boolean(linkType.recursive),
    initialLinkDiscovery: linkType.linkDiscovery !== false,
    initialLinkDuplicateNodes: linkType.linkDuplicateNodes === true,
    initialLinkForce: linkType.positionInputs?.linkForce,
    initialLinkDistance: linkType.positionInputs?.linkDistance,
    initialLinkDirection: String(linkType.linkDirection ?? "right"),
    initialLinkYAxis: linkType.positionInputs?.linkYAxis,
    initialLinkXAxis: linkType.positionInputs?.linkXAxis,
  };
}

export function linkProperties(app: App, files: TFile[]): Set<string> {
  const props = new Set<string>();

  for (const file of files) {
    const cache = app.metadataCache.getFileCache(file);
    const frontmatter = cache?.frontmatter;
    if (!frontmatter || typeof frontmatter !== "object") continue;

    for (const [rawKey, rawValue] of Object.entries(frontmatter)) {
      const key = String(rawKey ?? "").trim().toLowerCase();
      if (!key || key === "position") continue;
      if (
        (typeof rawValue === "string" && rawValue.includes("[[")) ||
        (Array.isArray(rawValue) &&
          rawValue.some(
            (v) => typeof v === "string" && v.includes("[[")
          ))
      ) {
        props.add(key);
      }
    }
  }

  return props;
}

export class LinkTypeDefinitions {
  constructor(private app: App, private linkTypeFolder: string,
    private noteTypeIdentifiers: NoteTypeIdentifierSettings,
    private linkTypePropertyKeys: LinkTypePropertyKeys,
    private current: () => boolean) {}

  private validMapping() {
    const keys = this.linkTypePropertyKeys;
    if (!keys || typeof keys !== "object" || Object.keys(DEFAULT_LINK_TYPE_PROPERTY_KEYS).some(k => !Object.prototype.hasOwnProperty.call(keys, k))) return false;
    const names: unknown[] = Object.values(keys);
    return names.every((name): name is string => typeof name === "string" && !!name.trim()) &&
      validIdentifier(this.noteTypeIdentifiers.linkType, this.app, names);
  }

  private check() {
    if (!this.current()) throw new Error("Editor or project changed. Reopen LinkTypes.");
  }

  path(label: string) {
    return (this.linkTypeFolder ? this.linkTypeFolder + "/" : "") + "LinkType - " + label.trim() + ".md";
  }

  private applyAppearance(fm: Record<string, unknown>, changes?: Draft) {
    if (!changes) return;
    const { issues } = inspectAppearance(fm, this.linkTypePropertyKeys,
      this.noteTypeIdentifiers.linkType.property, changes);
    if (issues.length) throw new Error(issues.join(" · "));
  }

  async create(payload: CreateLinkTypePayload) {
    this.check();
    if (!this.validMapping()) {
      throw new Error("Resolve the LinkType identifier conflict in Note identifiers.");
    }
    const derive = optionalAliases(this.linkTypePropertyKeys, this.noteTypeIdentifiers?.linkType.property ?? "o3LinkType", "deriveParentDates");
    if (payload.deriveParentDates !== undefined && !derive.size) {
      throw new Error("Choose a unique deriveParentDates property key.");
    }
    const roles = ganttRoleAliases(this.linkTypePropertyKeys, this.noteTypeIdentifiers?.linkType.property);
    if (payload.ganttRole !== undefined && !roles.size) {
      throw new Error("Choose a unique Gantt role key in LinkType settings.");
    }
    const aliases = badgePositionAliases(this.linkTypePropertyKeys, this.noteTypeIdentifiers?.linkType.property);
    if (!aliases.size) {
      throw new Error("Badge position conflicts with another LinkType property. Choose a unique key.");
    }
    const canonical = String(payload.property ?? "").trim().toLowerCase();
    const properties = Array.from(new Set((payload.properties ?? [canonical])
      .map((property) => String(property ?? "").trim().toLowerCase())
      .filter(Boolean)));
    const normalizedLabel = String(payload.label ?? "").trim();
    const linkTypeMode = payload.linkType === "Direction Based"
      ? "Direction Based"
      : payload.linkType === "lens"
        ? "lens"
        : "Force Based";
    const writeProperty = String(payload.writeProperty ?? properties[0] ?? "").trim().toLowerCase();
    const direction = payload.direction === "incoming" || payload.direction === "both"
      ? payload.direction
      : "outgoing";
    const linkDiscoveryDirection = payload.linkDiscoveryDirection === "incoming" || payload.linkDiscoveryDirection === "both"
      ? payload.linkDiscoveryDirection
      : "outgoing";
    const recursive = Boolean(payload.recursive);
    const linkDuplicateNodes = payload.linkDuplicateNodes === true;
    const linkDiscovery = linkDuplicateNodes ? false : (payload.linkDiscovery === false ? false : true);
    const linkDirectionRaw = String(payload.linkDirection ?? "right").trim().toLowerCase();
    const linkDirection = (
      linkDirectionRaw === "left" || linkDirectionRaw === "up" || linkDirectionRaw === "down"
    ) ? linkDirectionRaw : "right";
    if (!canonical || !normalizedLabel || properties.length === 0) {
      throw new Error("LinkType property and label are required.");
    }
    if (linkTypeMode === "lens" && (!writeProperty || !properties.includes(writeProperty))) {
      throw new Error("Lens write property must be one of its read properties.");
    }
    const edits = positionEdits(payload);

    if (/[\\/#|[\]\r\n]/.test(normalizedLabel)) throw new Error("Choose a label without path or link delimiters.");
    const filePath = this.path(normalizedLabel);
    const existingFile = this.app.vault.getAbstractFileByPath(filePath);
    if (!existingFile) {
      const scalar = (value: string) => /^[a-zA-Z_][a-zA-Z_0-9 -]*$/.test(value) && !/^(?:true|false|null|yes|no|on|off)$/i.test(value)
        ? value : JSON.stringify(value);
      const propertyLines = linkTypeMode === "lens"
        ? [
            `${this.linkTypePropertyKeys.property}:`,
            ...properties.map((property) => `  - ${scalar(property)}`),
            ...(payload.lensView ? ["lensView: " + payload.lensView] : []),
            ...(payload.lensLinkTypes ? ["lensLinkTypes: " + JSON.stringify(payload.lensLinkTypes)] : []),
            `${this.linkTypePropertyKeys.writeProperty}: ${scalar(writeProperty)}`
          ]
        : [`${this.linkTypePropertyKeys.property}: ${scalar(canonical)}`];
      const style: Record<string, unknown> = {};
      this.applyAppearance(style, payload.appearance);
      const content = [
        "---",
        identifierYaml(this.noteTypeIdentifiers.linkType, this.app),
        `${this.linkTypePropertyKeys.key}: ${scalar(normalizedLabel)}`,
        ...propertyLines,
        ...Object.entries(style).map(([key, value]) => JSON.stringify(key) + ": " + JSON.stringify(value)),
        ...(payload.ganttRole ? [`${this.linkTypePropertyKeys.ganttRole}: ${payload.ganttRole}`] : []),
        ...(payload.badgePosition ? [`${this.linkTypePropertyKeys.badgePosition}: ${payload.badgePosition}`] : []),
        `${this.linkTypePropertyKeys.linkType}: ${linkTypeMode}`,
        ...(linkTypeMode === "lens"
          ? [`${this.linkTypePropertyKeys.linkDiscoveryDirection}: ${linkDiscoveryDirection}`,
            ...(payload.deriveParentDates ? [`${this.linkTypePropertyKeys.deriveParentDates}: true`] : [])]
          : [
              `${this.linkTypePropertyKeys.direction}: ${direction}`,
              `${this.linkTypePropertyKeys.linkDiscoveryDirection}: ${linkDiscoveryDirection}`,
              `${this.linkTypePropertyKeys.recursive}: ${recursive ? "true" : "false"}`,
              `${this.linkTypePropertyKeys.linkDiscovery}: ${linkDiscovery ? "true" : "false"}`,
              `${this.linkTypePropertyKeys.linkDuplicateNodes}: ${linkDuplicateNodes ? "true" : "false"}`
            ]),
        ...(linkTypeMode === "Direction Based" ? [`${this.linkTypePropertyKeys.linkDirection}: ${linkDirection}`] : []),
        ...edits.flatMap(({ key, value }) => value === undefined ? [] : [`${this.linkTypePropertyKeys[key]}: ${value}`]),
        "---",
        ""
      ].join("\n");

      await this.ensureLinkTypeFolderExists();
      this.check();
      await this.app.vault.create(filePath, content);
      return filePath;
    }
    throw new Error("LinkType file already exists.");
  }

  private async ensureLinkTypeFolderExists(): Promise<void> {
    const normalized = String(this.linkTypeFolder ?? "")
      .trim()
      .replace(/\\/g, "/")
      .replace(/\/{2,}/g, "/")
      .replace(/^\/+|\/+$/g, "");
    if (!normalized) return;

    const segments = normalized.split("/").filter(Boolean);
    let currentPath = "";
    for (const segment of segments) {
      currentPath = currentPath ? `${currentPath}/${segment}` : segment;
      const existing = this.app.vault.getAbstractFileByPath(currentPath);
      if (!existing) {
        try {
          this.check();
          await this.app.vault.createFolder(currentPath);
        } catch (error) {
          const message = String(
            error && typeof error === "object" && "message" in error
              ? (error as { message?: unknown }).message
              : ""
          ).toLowerCase();
          if (message.includes("already exists")) {
            continue;
          }
          throw error;
        }
      }
    }
  }

  async update(linkType: O3LinkType, payload: CreateLinkTypePayload, original?: string): Promise<void> {
    this.check();
    if (!this.validMapping()) {
      throw new Error("Resolve the LinkType identifier conflict in Note identifiers.");
    }
    const derive = optionalAliases(this.linkTypePropertyKeys, this.noteTypeIdentifiers?.linkType.property ?? "o3LinkType", "deriveParentDates");
    if (payload.deriveParentDates !== undefined && !derive.size) {
      throw new Error("Choose a unique deriveParentDates property key.");
    }
    const roles = ganttRoleAliases(this.linkTypePropertyKeys, this.noteTypeIdentifiers?.linkType.property);
    if (payload.ganttRole !== undefined && !roles.size) {
      throw new Error("Choose a unique Gantt role key in LinkType settings.");
    }
    const aliases = badgePositionAliases(this.linkTypePropertyKeys, this.noteTypeIdentifiers?.linkType.property);
    if (!aliases.size) {
      throw new Error("Badge position conflicts with another LinkType property. Choose a unique key.");
    }
    const canonical = String(payload.property ?? "").trim().toLowerCase();
    const properties = Array.from(new Set((payload.properties ?? [canonical])
      .map((property) => String(property ?? "").trim().toLowerCase())
      .filter(Boolean)));
    const normalizedLabel = String(payload.label ?? "").trim();
    const linkTypeMode = payload.linkType === "Direction Based"
      ? "Direction Based"
      : payload.linkType === "lens"
        ? "lens"
        : "Force Based";
    const preservingLegacyParent = linkType.semantic === "parent"
      && String(linkType.rawLinkType ?? "").trim().toLowerCase() === "parent"
      && linkTypeMode === "Force Based";
    const writeProperty = String(payload.writeProperty ?? properties[0] ?? "").trim().toLowerCase();
    const direction = payload.direction === "incoming" || payload.direction === "both"
      ? payload.direction
      : "outgoing";
    const linkDiscoveryDirection = payload.linkDiscoveryDirection === "incoming" || payload.linkDiscoveryDirection === "both"
      ? payload.linkDiscoveryDirection
      : "outgoing";
    const recursive = Boolean(payload.recursive);
    const linkDuplicateNodes = payload.linkDuplicateNodes === true;
    const linkDiscovery = linkDuplicateNodes ? false : (payload.linkDiscovery === false ? false : true);
    const linkDirectionRaw = String(payload.linkDirection ?? "right").trim().toLowerCase();
    const linkDirection = (
      linkDirectionRaw === "left" || linkDirectionRaw === "up" || linkDirectionRaw === "down"
    ) ? linkDirectionRaw : "right";
    if (!canonical || !normalizedLabel || properties.length === 0) {
      throw new Error("LinkType property and label are required.");
    }
    if (linkTypeMode === "lens" && (!writeProperty || !properties.includes(writeProperty))) {
      throw new Error("Lens write property must be one of its read properties.");
    }
    const edits = positionEdits(payload);

    const filePath = String(linkType.file?.path ?? "").trim();
    if (!filePath) {
      throw new Error("LinkType file not found.");
    }

    const abstractFile = this.app.vault.getAbstractFileByPath(filePath);
    if (!(abstractFile instanceof TFile)) {
      throw new Error("LinkType file not found.");
    }

    const content = await this.app.vault.read(abstractFile);
    this.check();
    if (original !== undefined && (abstractFile !== linkType.file || original !== content))
      throw new Error("Definition changed. Reopen LinkTypes.");
    const { frontmatter, body, eol, hasFrontmatter } = this.parseFrontmatter(content);
    if (original !== undefined && !hasFrontmatter) throw new Error("Check definition frontmatter.");
    const before = { ...frontmatter };
    for (const { key, value } of edits) {
      const mapped = this.linkTypePropertyKeys[key] || DEFAULT_LINK_TYPE_PROPERTY_KEYS[key];
      const fallback = DEFAULT_LINK_TYPE_PROPERTY_KEYS[key];
      const names = Object.keys(frontmatter);
      const target = [mapped, fallback].find(name => names.includes(name))
        ?? names.find(name => [mapped, fallback].some(alias => alias.toLowerCase() === name.trim().toLowerCase()))
        ?? mapped;
      if (value === undefined) delete frontmatter[target];
      else frontmatter[target] = value;
    }
    this.applyAppearance(frontmatter, payload.appearance);
    if (linkTypeMode === "lens" && payload.deriveParentDates !== undefined) {
      for (const key of Object.keys(frontmatter)) {
        if (derive.has(key.trim().toLowerCase())) delete frontmatter[key];
      }
      this.writeLinkTypeFrontmatterProperty(frontmatter, "deriveParentDates", payload.deriveParentDates);
    }
    if (payload.ganttRole !== undefined) {
      for (const key of Object.keys(frontmatter)) {
        if (roles.has(key.trim().toLowerCase())) delete frontmatter[key];
      }
      if (payload.ganttRole) this.writeLinkTypeFrontmatterProperty(frontmatter, "ganttRole", payload.ganttRole);
    }
    if (payload.badgePosition !== undefined) {
      for (const key of Object.keys(frontmatter)) {
        if (aliases.has(key.trim().toLowerCase())) delete frontmatter[key];
      }
      if (payload.badgePosition) this.writeLinkTypeFrontmatterProperty(frontmatter, "badgePosition", payload.badgePosition);
    }
    if (!payload.positionOnly) {
      this.writeLinkTypeFrontmatterProperty(frontmatter, "key", normalizedLabel);
      this.writeLinkTypeFrontmatterProperty(frontmatter, "property", linkTypeMode === "lens" ? properties : canonical);
      if (linkTypeMode === "lens") {
        this.writeLinkTypeFrontmatterProperty(frontmatter, "writeProperty", writeProperty);
        for (const key of ["lensView", "lensLinkTypes"] as const) {
          if (payload[key] === undefined) delete frontmatter[key];
          else frontmatter[key] = payload[key];
        }
        this.deleteLinkTypeFrontmatterProperty(frontmatter, "properties");
      } else {
        this.deleteLinkTypeFrontmatterProperty(frontmatter, "writeProperty");
        this.deleteLinkTypeFrontmatterProperty(frontmatter, "properties");
      }
      this.writeLinkTypeFrontmatterProperty(frontmatter, "linkType", preservingLegacyParent ? "parent" : linkTypeMode);
      if (linkTypeMode === "lens") {
        this.writeLinkTypeFrontmatterProperty(frontmatter, "linkDiscoveryDirection", linkDiscoveryDirection);
        this.deleteLinkTypeFrontmatterProperty(frontmatter, "recursive");
        this.deleteLinkTypeFrontmatterProperty(frontmatter, "linkDiscovery");
        this.deleteLinkTypeFrontmatterProperty(frontmatter, "linkDuplicateNodes");
        this.deleteLinkTypeFrontmatterProperty(frontmatter, "linkDirection");
      } else {
        this.writeLinkTypeFrontmatterProperty(frontmatter, "direction", direction);
        this.writeLinkTypeFrontmatterProperty(frontmatter, "linkDiscoveryDirection", linkDiscoveryDirection);
        this.writeLinkTypeFrontmatterProperty(frontmatter, "recursive", recursive);
        this.writeLinkTypeFrontmatterProperty(frontmatter, "linkDiscovery", linkDiscovery);
        this.writeLinkTypeFrontmatterProperty(frontmatter, "linkDuplicateNodes", linkDuplicateNodes);
      }
      if (linkTypeMode === "Direction Based") {
        this.writeLinkTypeFrontmatterProperty(frontmatter, "linkDirection", linkDirection);
      }
    }

    const updatedContent = original === undefined
      ? ["---", stringifyYaml(frontmatter).trimEnd(), "---", body].join(eol)
      : this.patchDefinition(content, before, frontmatter);

    this.check();
    if (original === undefined) await this.app.vault.modify(abstractFile, updatedContent);
    else await this.app.vault.process(abstractFile, latest => {
      this.check();
      if (latest !== original || abstractFile.path !== filePath || this.app.vault.getAbstractFileByPath(filePath) !== abstractFile)
        throw new Error("Definition changed. Reopen LinkTypes.");
      return updatedContent;
    });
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
    const parsed: unknown = parseYaml(frontmatterBody);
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

  // Keep the original delimiters, Markdown and untouched YAML nodes, including comments.
  private patchDefinition(content: string, before: Record<string, unknown>, after: Record<string, unknown>) {
    const { yaml, start, eol } = header(content);
    const doc = parseDocument(yaml);
    if (!isMap(doc.contents) || doc.errors.length)
      throw new Error("Check the definition frontmatter before saving.");
    for (const key of Object.keys(before)) if (!(key in after)) doc.delete(key);
    for (const [key, value] of Object.entries(after)) {
      if (before[key] !== value) doc.set(key, value);
    }
    return content.slice(0, start) + doc.toString({ lineWidth: 0 }).replace(/\n/g, eol)
      + content.slice(start + yaml.length);
  }
}
