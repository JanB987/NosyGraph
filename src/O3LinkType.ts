import { positionFields, positionNumber, type PositionField } from "./graph-domain/GraphPhysicsSettings";
import { names, inspectAppearance, type Draft } from "./ConnectionAppearance";
import { optionalAliases, badgePositionAliases, ganttRoleAliases } from "./NoteTypePropertyKeys";
/* eslint-disable @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-redundant-type-constituents, @typescript-eslint/no-unnecessary-type-assertion -- NosyGraph parses Obsidian frontmatter, Bases data, and persisted graph JSON whose shapes are validated at runtime. */
import { TFile } from "obsidian";
import { normalizeLinkTypeBadgeIcon } from "./LinkTypeBadgeIcon";
import {
  DEFAULT_LINK_TYPE_PROPERTY_KEYS,
  type LinkTypePropertyKeys,
  normalizeLinkTypePropertyKeys,
  readConfiguredProperty
} from "./NoteTypePropertyKeys";

export function explicitPosition(type: O3LinkType, key: PositionField) {
  return type.positionInputs ? positionNumber(type.positionInputs[key]) : positionNumber(type[key]);
}

export class O3LinkType {
  file: TFile;
  /** Canonical runtime identity; never serialized as the user's LinkType link. */
  definitionId: string;
  key: string;
  property: string;
  properties: string[];
  lensView?: "graph" | "gantt";
  lensLinkTypes?: string[];
  writeProperty: string;
  semantic: "link" | "parent" | "lens";
  /** Canonical supported mode or the original unknown frontmatter value. */
  linkType: string;
  rawLinkType: string;
  isSupportedLinkType: boolean;
  isValid: boolean;
  validationErrors: string[];
  direction: "incoming" | "outgoing" | "both" | "none";
  linkDiscoveryDirection: "incoming" | "outgoing" | "both";
  pointerDirection: "incoming" | "outgoing" | "none";
  color?: string;
  deriveParentDates: boolean;
  ganttRole?: "blockedAnd";
  badgePosition?: BadgePosition;
  linkTypeIcon?: string;
  #badgeIconSource: unknown;
  #withoutAppearance?: string;
  #frontmatterWithoutBadgeIcon: string | undefined;
  appearanceDraft?: Draft;
  appearanceIssues?: string[];
  linkLineTransparency?: number;
  linkLineType?: string;
  linkArrowheadSize?: number;
  linkLineColor?: string;
  linkLineThickness?: number;
  recursive: boolean;
  readonly positionInputs: Partial<Record<PositionField, string>> = {};
  linkForce: number;
  linkDistance: number;
  linkDirection: string;
  linkYAxis: number;
  linkXAxis: number;
  linkDiscovery: boolean;
  linkDuplicateNodes: boolean;

  constructor(file: TFile, fm: unknown, propertyKeys: Partial<LinkTypePropertyKeys> = DEFAULT_LINK_TYPE_PROPERTY_KEYS, identifier?: string) {
    const keys = normalizeLinkTypePropertyKeys(propertyKeys);
    const read = (key: keyof LinkTypePropertyKeys): unknown =>
      readConfiguredProperty(fm, keys, DEFAULT_LINK_TYPE_PROPERTY_KEYS, key);
    this.file = file;
    const lens = fm as { lensView?: unknown; lensLinkTypes?: unknown } | null;
    if (lens?.lensView === "graph" || lens?.lensView === "gantt") this.lensView = lens.lensView;
    if (Array.isArray(lens?.lensLinkTypes)) this.lensLinkTypes = lens.lensLinkTypes.filter((id): id is string => typeof id === "string");
    this.definitionId = String(file.path ?? "").trim();
    if (badgePositionAliases(keys).size) this.badgePosition = normalizeBadgePosition(read("badgePosition"));
    const role = read("ganttRole");
    if (ganttRoleAliases(keys).size && typeof role === "string" && role.trim() === "blockedAnd") this.ganttRole = "blockedAnd";
    this.#badgeIconSource = read("linkTypeIcon");
    this.linkTypeIcon = normalizeLinkTypeBadgeIcon(this.#badgeIconSource);
    this.#withoutAppearance = metadataSignature(fm, new Set(["position",
      ...names.flatMap(name => [...optionalAliases(keys, identifier ?? "o3LinkType", name)])]));
    this.#frontmatterWithoutBadgeIcon = frontmatterWithoutBadgeIcon(fm, keys);
    this.key = String(read("key") ?? file.basename).trim();
    this.properties = O3LinkType.normalizeProperties(read("property"), read("properties"));
    const explicitWriteProperty = String(read("writeProperty") ?? "").trim().toLowerCase();
    this.validationErrors = [];
    this.writeProperty = explicitWriteProperty || this.properties[0] || "";
    if (explicitWriteProperty && !this.properties.includes(explicitWriteProperty)) {
      this.validationErrors.push("writeProperty must be one of the configured read properties.");
    }
    if (this.properties.length === 0) {
      this.validationErrors.push("At least one LinkType read property is required.");
    }
    this.isValid = this.validationErrors.length === 0;
    this.property = this.resolveBadgeIdentity(file, this.key, this.properties);
    const linkTypeRaw = String(read("linkType") ?? "").trim();
    const normalizedLinkType = linkTypeRaw.toLowerCase();
    this.rawLinkType = linkTypeRaw;
    this.semantic = normalizedLinkType === "parent"
      ? "parent"
      : normalizedLinkType === "lens"
        ? "lens"
        : "link";
    const derive = optionalAliases(keys, identifier ?? "o3LinkType", "deriveParentDates");
    this.deriveParentDates = this.semantic === "lens" && !!fm && typeof fm === "object"
      && Object.keys(fm).filter(k => derive.has(k.trim().toLowerCase())).length === 1
      && read("deriveParentDates") === true;
    this.linkType = normalizedLinkType === "direction based"
      ? "Direction Based"
      : normalizedLinkType === "force based" || !linkTypeRaw
        ? "Force Based"
        : normalizedLinkType === "lens"
          ? "lens"
          : normalizedLinkType === "parent"
            ? "Force Based"
            : linkTypeRaw;
    this.isSupportedLinkType = this.linkType === "Force Based"
      || this.linkType === "Direction Based"
      || this.linkType === "lens"
      || normalizedLinkType === "parent";
    const direction = String(read("direction") ?? "outgoing").trim().toLowerCase();
    this.direction = direction === "incoming" || direction === "both" || direction === "none" ? direction : "outgoing";
    const linkDiscoveryDirection = String(read("linkDiscoveryDirection") ?? "outgoing").trim().toLowerCase();
    this.linkDiscoveryDirection = linkDiscoveryDirection === "incoming" || linkDiscoveryDirection === "both"
      ? linkDiscoveryDirection
      : "outgoing";
    const pointerDirection = String(read("pointerDirection") ?? read("direction") ?? "outgoing").trim().toLowerCase();
    this.pointerDirection = pointerDirection === "incoming" || pointerDirection === "none" ? pointerDirection : "outgoing";
    this.color = String(read("color") ?? "").trim() || undefined;
    this.linkLineColor = String(read("linkLineColor") ?? read("color") ?? "").trim() || undefined;
    const linkLineThickness = Number(read("linkLineThickness"));
    this.linkLineThickness = Number.isFinite(linkLineThickness) && linkLineThickness > 0
      ? linkLineThickness
      : undefined;
    const appearance = inspectAppearance((fm ?? {}) as Record<string, unknown>, keys, identifier ?? "o3LinkType");
    this.appearanceDraft = appearance.draft;
    this.appearanceIssues = appearance.issues;
    Object.assign(this, appearance.values);
    this.recursive = read("recursive") === true;
    for (const key of positionFields) {
      const raw = read(key);
      if (raw != null && String(raw).trim()) {
        this.positionInputs[key] = typeof raw === "number" || typeof raw === "string" ? String(raw) : "Invalid";
      }
    }
    const linkForce = positionNumber(read("linkForce"));
    const linkDistance = positionNumber(read("linkDistance"));
    this.linkForce = linkForce ?? 0.01;
    this.linkDistance = linkDistance ?? 120;
    this.linkDirection = String(read("linkDirection") ?? "outgoing").trim().toLowerCase() || "outgoing";
    const linkYAxis = positionNumber(read("linkYAxis"));
    const linkXAxis = positionNumber(read("linkXAxis"));
    this.linkYAxis = linkYAxis ?? 1;
    this.linkXAxis = linkXAxis ?? 0;
    this.linkDuplicateNodes = read("linkDuplicateNodes") === true;
    this.linkDiscovery = this.linkDuplicateNodes ? false : (read("linkDiscovery") === false ? false : true);
  }

  canRefreshAppearance(next: O3LinkType) {
    return this.file === next.file && this.#withoutAppearance !== undefined
      && this.#withoutAppearance === next.#withoutAppearance;
  }

  refreshAppearance(next: O3LinkType) {
    for (const name of names) Object.assign(this, { [name]: next[name] });
    this.appearanceDraft = next.appearanceDraft;
    this.appearanceIssues = next.appearanceIssues;
    this.#frontmatterWithoutBadgeIcon = next.#frontmatterWithoutBadgeIcon;
  }

  hasSameDefinitionExceptBadgeIcon(other: O3LinkType): boolean {
    return this.definitionId === other.definitionId
      && this.#frontmatterWithoutBadgeIcon !== undefined
      && this.#frontmatterWithoutBadgeIcon === other.#frontmatterWithoutBadgeIcon;
  }

  applyBadgeIconFrom(other: O3LinkType): boolean {
    const changed = !Object.is(this.#badgeIconSource, other.#badgeIconSource);
    this.#badgeIconSource = other.#badgeIconSource;
    this.linkTypeIcon = other.linkTypeIcon;
    return changed;
  }

  private static normalizeProperties(rawProperty: unknown, rawAdditionalProperties: unknown): string[] {
    const out: string[] = [];
    const seen = new Set<string>();
    const add = (value: unknown): void => {
      const property = String(value ?? "").trim().toLowerCase();
      if (!property || seen.has(property)) return;
      seen.add(property);
      out.push(property);
    };

    if (Array.isArray(rawProperty)) {
      for (const item of rawProperty) {
        add(item);
      }
    } else if (typeof rawProperty === "string") {
      for (const item of rawProperty.split(",")) {
        add(item);
      }
    } else {
      add(rawProperty);
    }

    if (Array.isArray(rawAdditionalProperties)) {
      for (const item of rawAdditionalProperties) {
        add(item);
      }
    } else if (typeof rawAdditionalProperties === "string") {
      for (const item of rawAdditionalProperties.split(",")) {
        add(item);
      }
    } else {
      add(rawAdditionalProperties);
    }

    return out;
  }

  private resolveBadgeIdentity(file: TFile, key: string, properties: string[]): string {
    if (properties.length <= 1) return properties[0] ?? "";

    const keyIdentity = O3LinkType.normalizeIdentity(key);
    const fileIdentity = O3LinkType.normalizeIdentity(file.basename);
    const matchingKeyProperty = properties.find((property) => O3LinkType.normalizeIdentity(property) === keyIdentity);
    if (matchingKeyProperty) return matchingKeyProperty;
    const matchingFileProperty = properties.find((property) => O3LinkType.normalizeIdentity(property) === fileIdentity);
    if (matchingFileProperty) return matchingFileProperty;
    return keyIdentity || fileIdentity || (properties[0] ?? "");
  }

  private static normalizeIdentity(raw: unknown): string {
    return String(raw ?? "")
      .trim()
      .toLowerCase()
      .replace(/\s+/g, "_");
  }
}

function frontmatterWithoutBadgeIcon(frontmatter: unknown, keys: LinkTypePropertyKeys): string | undefined {
  if (!frontmatter || typeof frontmatter !== "object") return undefined;
  const omittedKeys = new Set(["position", ...badgePositionAliases(keys), keys.linkTypeIcon.toLowerCase(), DEFAULT_LINK_TYPE_PROPERTY_KEYS.linkTypeIcon.toLowerCase()]);
  return metadataSignature(frontmatter, omittedKeys);
}

function metadataSignature(frontmatter: unknown, omittedKeys: Set<string>) {
  if (!frontmatter || typeof frontmatter !== "object") return undefined;
  const properties = Object.keys(frontmatter)
    .filter((key) => !omittedKeys.has(key.trim().toLowerCase()))
    .sort()
    .map((key) => [key, Reflect.get(frontmatter, key)]);
  try {
    return JSON.stringify(properties);
  } catch {
    // Fall back to the normal definition reload if metadata cannot be compared.
    return undefined;
  }
}
/* eslint-enable @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-redundant-type-constituents, @typescript-eslint/no-unnecessary-type-assertion -- Re-enable dynamic-data lint rules after this module. */

export type BadgePosition = "left" | "right" | "over" | "under";

export function normalizeBadgePosition(value: unknown): BadgePosition | undefined {
  const side = typeof value === "string" ? value.trim().toLowerCase() : "";
  return side === "left" || side === "right" || side === "over" || side === "under" ? side : undefined;
}
