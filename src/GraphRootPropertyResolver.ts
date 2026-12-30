import { type GraphPropertyKeys, hasFrontmatterProperty, readFrontmatterPropertyByKey } from "./GraphPropertyKeys";

export function resolveEffectiveRootProperties(frontmatter: Record<string, unknown>, keys: GraphPropertyKeys, defaults: readonly string[]) {
  const explicit = hasFrontmatterProperty(frontmatter, keys, "rootNodeProperties");
  const raw = explicit ? readFrontmatterPropertyByKey(frontmatter, keys, "rootNodeProperties") : defaults;
  const propertyNames: string[] = [];
  const collect = (value: unknown): void => {
    if (Array.isArray(value)) {
      value.forEach(collect);
      return;
    }
    if (value && typeof value === "object") {
      const record = value as Record<string, unknown>;
      collect(record.property ?? record.name ?? record.key ?? record.value ?? record.path ?? record.link);
      return;
    }
    const text = String(value ?? "").trim();
    const parts = text.match(/none-type links|[^\s,;]+/gi) ?? [];
    for (const part of parts) {
      if (part && !propertyNames.some(name => name.toLowerCase() === part.toLowerCase())) propertyNames.push(part);
    }
  };
  collect(raw);
  const names = new Set(propertyNames.map(name => name.toLowerCase()));
  const propertyKeys = Object.keys(frontmatter).filter(key => names.has(key.trim().toLowerCase()) && key.trim().toLowerCase() !== "none-type links");
  return { propertyNames, propertyKeys, authoritative: explicit || propertyKeys.length > 0 };
}

export function writableRootProperties(frontmatter: Record<string, unknown>, keys: GraphPropertyKeys, defaults: readonly string[]): string[] {
  const resolved = resolveEffectiveRootProperties(frontmatter, keys, defaults);
  const candidates = resolved.propertyNames;
  const skipped = new Set<string>([
    "none-type links",
    "rootnodeproperties",
    "connected_base_filter",
    keys.rootNodeProperties.trim().toLowerCase(),
    keys.connectedBaseFilter.trim().toLowerCase(),
    "__proto__",
    "prototype",
    "constructor"
  ]);
  const existingKeys = Object.keys(frontmatter);
  const emitted = new Set<string>();
  const result: string[] = [];
  for (const candidate of candidates) {
    const normalized = candidate.trim().toLowerCase();
    if (normalized.length === 0 || skipped.has(normalized) || emitted.has(normalized)) {
      continue;
    }
    const matches = existingKeys.filter((key) => key.trim().toLowerCase() === normalized);
    if (matches.length > 1) {
      continue;
    }
    if (matches.length === 0) {
      emitted.add(normalized);
      result.push(candidate.trim());
      continue;
    }
    const existingKey = matches[0];
    const value = frontmatter[existingKey];
    const valid =
      value === null ||
      typeof value === "string" ||
      (Array.isArray(value) && value.every((entry): entry is string => typeof entry === "string"));
    if (valid) {
      emitted.add(normalized);
      result.push(existingKey);
    }
  }
  return result;
}
