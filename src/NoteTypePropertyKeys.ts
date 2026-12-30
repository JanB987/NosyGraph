export interface LinkTypePropertyKeys {
  key: string;
  property: string;
  properties: string;
  writeProperty: string;
  linkType: string;
  direction: string;
  linkDiscoveryDirection: string;
  pointerDirection: string;
  color: string;
  ganttRole: string;
  badgePosition: string;
  linkTypeIcon: string;
  linkLineColor: string;
  linkLineThickness: string;
  linkLineTransparency: string;
  linkLineType: string;
  linkArrowheadSize: string;
  recursive: string;
  linkForce: string;
  linkDistance: string;
  linkDirection: string;
  linkYAxis: string;
  linkXAxis: string;
  deriveParentDates: string;
  linkDiscovery: string;
  linkDuplicateNodes: string;
}

export interface GroupPropertyKeys {
  property: string;
  operator: string;
  value: string;
  color: string;
  icon: string;
}

export const DEFAULT_LINK_TYPE_PROPERTY_KEYS: LinkTypePropertyKeys = {
  key: "key",
  property: "property",
  properties: "properties",
  writeProperty: "writeProperty",
  linkType: "linkType",
  direction: "direction",
  linkDiscoveryDirection: "LinkDiscoveryDirection",
  pointerDirection: "PointerDirection",
  color: "color",
  ganttRole: "ganttRole",
  badgePosition: "badge position",
  linkTypeIcon: "linkTypeIcon",
  linkLineColor: "linkLineColor",
  linkLineThickness: "linkLineThickness",
  linkLineTransparency: "linkLineTransparency",
  linkLineType: "linkLineType",
  linkArrowheadSize: "linkArrowheadSize",
  recursive: "recursive",
  linkForce: "linkForce",
  linkDistance: "linkDistance",
  linkDirection: "linkDirection",
  linkYAxis: "linkYAxis",
  linkXAxis: "linkXAxis",
  deriveParentDates: "deriveParentDates",
  linkDiscovery: "linkDiscovery",
  linkDuplicateNodes: "linkDuplicateNodes"
};

export const DEFAULT_GROUP_PROPERTY_KEYS: GroupPropertyKeys = {
  property: "property",
  operator: "operator",
  value: "value",
  color: "color",
  icon: "groupIcon"
};

export function normalizeLinkTypePropertyKeys(raw: unknown): LinkTypePropertyKeys {
  const keys = normalizeKeys(raw, DEFAULT_LINK_TYPE_PROPERTY_KEYS);
  // Preserve retired mappings verbatim across unrelated settings saves.
  if (isRecord(raw)) for (const name of ["useForScheduling", "ganttSchedule"]) {
    if (Object.prototype.hasOwnProperty.call(raw, name)) Reflect.set(keys, name, raw[name]);
  }
  return keys;
}

export function normalizeGroupPropertyKeys(raw: unknown): GroupPropertyKeys {
  return normalizeKeys(raw, DEFAULT_GROUP_PROPERTY_KEYS);
}

export function readConfiguredProperty<T extends object>(
  frontmatter: unknown,
  keys: T,
  defaults: T,
  key: keyof T
): unknown {
  if (!isRecord(frontmatter)) return undefined;
  const record = frontmatter;
  const candidates = [keys[key], defaults[key]]
    .map((value) => String(value ?? "").trim())
    .filter(Boolean);
  for (const candidate of candidates) {
    if (Object.prototype.hasOwnProperty.call(frontmatter, candidate)) {
      return record[candidate];
    }
  }
  const normalized = new Set(candidates.map((value) => value.toLowerCase()));
  for (const [property, value] of Object.entries(record)) {
    if (normalized.has(String(property ?? "").trim().toLowerCase())) {
      return value;
    }
  }
  return undefined;
}

function normalizeKeys<T extends object>(raw: unknown, defaults: T): T {
  const source = isRecord(raw) ? raw : {};
  const out = { ...defaults };
  for (const key of Object.keys(defaults)) {
    const value = String(source[key] ?? "").trim();
    if (value) {
      Reflect.set(out, key, value);
    }
  }
  return out;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function badgePositionAliases(keys: LinkTypePropertyKeys, identifier = "o3LinkType"): Set<string> {
  return optionalAliases(keys, identifier, "badgePosition");
}

export function ganttRoleAliases(keys: LinkTypePropertyKeys, identifier = "o3LinkType") {
  return optionalAliases(keys, identifier, "ganttRole");
}

export function optionalAliases(keys: LinkTypePropertyKeys, identifier: string, name: import("./ConnectionAppearance").Field | "deriveParentDates" | "badgePosition" | "ganttRole"): Set<string> {
  const aliases = new Set([keys[name], DEFAULT_LINK_TYPE_PROPERTY_KEYS[name]].map(k => k.trim().toLowerCase()));
  const reserved = [identifier, "position", "tags", "aliases", "cssclasses",
    ...[keys, DEFAULT_LINK_TYPE_PROPERTY_KEYS].flatMap(mapping =>
      Object.entries(mapping).filter(([field]) => field !== name).map(([, value]) => String(value)))];
  if (reserved.some(key => aliases.has(key.trim().toLowerCase()))) return new Set();
  return aliases;
}
