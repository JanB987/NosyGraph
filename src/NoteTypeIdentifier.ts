import type { App } from "obsidian";

export interface NoteTypeIdentifier {
  mode?: "tag" | "link" | "custom";
  property: string;
  value: string;
}

export interface NoteTypeIdentifierSettings {
  graph: NoteTypeIdentifier;
  schedule: NoteTypeIdentifier;
  linkType: NoteTypeIdentifier;
  styleRule: NoteTypeIdentifier;
  group: NoteTypeIdentifier;
}

export const DEFAULT_NOTE_TYPE_IDENTIFIERS: NoteTypeIdentifierSettings = {
  graph: { property: "o3Graph", value: "true" },
  schedule: { property: "o3Schedule", value: "true" },
  linkType: { property: "o3LinkType", value: "true" },
  styleRule: { property: "type", value: "graphStyleRule" },
  group: { property: "type", value: "graphGroup" }
};

export const identifierKinds = Object.keys(DEFAULT_NOTE_TYPE_IDENTIFIERS) as (keyof NoteTypeIdentifierSettings)[];

export function tagIdentifier(kind: keyof NoteTypeIdentifierSettings): NoteTypeIdentifier {
  return { mode: "tag", property: "tags", value: "object/" + kind.toLowerCase() };
}

const fold = (s: string) => s.trim().toLowerCase();
const tag = (s: string) => fold(s).replace(/^#/, "");
const peers = new WeakMap<NoteTypeIdentifier, NoteTypeIdentifier[]>();

export function normalizeNoteTypeIdentifiers(raw: unknown, fresh = false): NoteTypeIdentifierSettings {
  const source = raw && typeof raw === "object" ? raw as Partial<NoteTypeIdentifierSettings> : {};
  const result = { ...DEFAULT_NOTE_TYPE_IDENTIFIERS };
  for (const kind of identifierKinds) {
    const saved = source[kind];
    const fallback = fresh ? tagIdentifier(kind) : DEFAULT_NOTE_TYPE_IDENTIFIERS[kind];
    const mode = saved?.mode ?? fallback.mode;
    result[kind] = {
      property: String(saved?.property ?? "").trim() || fallback.property,
      value: String(saved?.value ?? "").trim() || fallback.value,
      ...(mode === "link" || mode === "tag" || mode === "custom" ? { mode } : {})
    };
  }
  for (const id of Object.values(result)) peers.set(id, Object.values(result).filter(other => other !== id));
  return result;
}

function linkPath(value: string) {
  const wiki = /^\[\[([^|#[\]]+)(?:\|[^[\]]*)?\]\]$/.exec(value.trim());
  if (wiki) return wiki[1].trim();
  const markdown = /^\[[^[\]]*\]\(([^#()]+)\)$/.exec(value.trim());
  if (markdown) {
    try { return decodeURIComponent(markdown[1]); } catch { return ""; }
  }
  return "";
}

export function identifierMode(id: NoteTypeIdentifier) {
  return id.mode ?? (linkPath(id.value) ? "link" : fold(id.property) === "tags" ? "tag" : "custom");
}

// Absolute-link preferences can produce a qualified suggestion even when
// the basename is unique. Share the fallback index within a discovery pass.
const suffixes = new WeakMap<App, Map<string, string | null>>();
function uniqueSuffix(app: App | undefined, full: string, expected: string) {
  if (!app?.vault?.getMarkdownFiles) return false;
  let index = suffixes.get(app);
  if (!index) {
    index = new Map();
    for (const file of app.vault.getMarkdownFiles()) {
      let key = fold(file.path);
      while (key) {
        index.set(key, index.has(key) ? null : file.path);
        const slash = key.indexOf("/");
        if (slash < 0) break;
        key = key.slice(slash + 1);
      }
    }
    suffixes.set(app, index);
    queueMicrotask(() => suffixes.delete(app));
  }
  return index.get(fold(full)) === expected;
}

function target(path: string, app?: App, source = "") {
  const cache = app?.metadataCache;
  const file = cache?.getFirstLinkpathDest?.(path, source);
  if (!file) return undefined;
  const full = path.replace(/\.md$/i, "") + ".md";
  const local = source.slice(0, source.lastIndexOf("/") + 1) + full;
  if (file.extension !== "md") return null;
  if (fold(local) !== fold(file.path) && fold(full) !== fold(file.path) && !path.startsWith(".")) {
    const suggested = cache?.fileToLinktext?.(file, source, true);
    if (suggested?.includes("/") && !uniqueSuffix(app, full, file.path)) return null;
  }
  return file.path;
}

function matches(value: unknown, id: NoteTypeIdentifier, app?: App, source = "") {
  if (typeof value !== "string" && typeof value !== "boolean" && typeof value !== "number") return false;
  const text = String(value).trim();
  const mode = identifierMode(id);
  if (mode === "tag") return !!tag(id.value) && tag(text) === tag(id.value);
  const actual = linkPath(text);
  // Older plain values also identified an entire wiki target (never its alias).
  if (mode === "custom" && (!actual || id.mode)) return fold(text) === fold(id.value);
  const expected = mode === "link" ? linkPath(id.value) : id.value;
  if (!actual || !expected) return false;
  const wanted = target(expected, app);
  const found = target(actual, app, source);
  if (wanted === null || found === null) return false;
  if (wanted || found) return wanted === found;
  // Preserve explicitly configured unresolved wiki literals on upgrades.
  return !id.mode && fold(expected) === fold(actual);
}

export function identifierConflict(id: NoteTypeIdentifier, app?: App) {
  return peers.get(id)?.some(other => fold(other.property) === fold(id.property)
    && (matches(id.value, other, app) || matches(other.value, id, app))) ?? false;
}

export function frontmatterMatchesIdentifier(
  fm: Record<string, unknown> | null | undefined, id: NoteTypeIdentifier, app?: App, source = ""
): boolean {
  if (!fm || !id?.property?.trim() || !id.value?.trim()) return false;
  const keys = Object.keys(fm).filter(k => fold(k) === fold(id.property));
  if (keys.length !== 1) return false;
  const value = fm[keys[0]];
  return (Array.isArray(value) ? value : [value]).some(item => matches(item, id, app, source))
    && !identifierConflict(id, app);
}

export function identifierFrontmatterValue(id: NoteTypeIdentifier, app?: App): string | boolean | string[] {
  const value = id.value.trim();
  if (identifierMode(id) === "tag") return [value.replace(/^#/, "")];
  if (identifierMode(id) === "link") {
    const file = app && target(linkPath(value), app);
    // Qualify newly created links so moving the template to another folder
    // cannot redirect a short name to a different local note.
    if (file && !/[#|[\]]/.test(file)) return ["[[" + file.replace(/\.md$/i, "") + "]]"];
    return [value];
  }
  if (fold(value) === "true" || fold(value) === "false") return fold(value) === "true";
  return value;
}

export function identifierYaml(id: NoteTypeIdentifier, app?: App) {
  const key = /^[a-zA-Z_][\w -]*$/.test(id.property) ? id.property : JSON.stringify(id.property);
  return key + ": " + JSON.stringify(identifierFrontmatterValue(id, app));
}

export function validIdentifier(id: NoteTypeIdentifier, app: App, reserved: string[] = []) {
  if (!id.property.trim() || !id.value.trim() || ["position", "__proto__", "constructor", "prototype", ...reserved]
    .some(key => fold(key) === fold(id.property)) || identifierConflict(id, app)) return false;
  if (identifierMode(id) === "tag") return /^#?[\p{L}\p{M}\p{N}_-]+(?:\/[\p{L}\p{M}\p{N}_-]+)*$/u.test(id.value) && !/^#?\d+$/.test(id.value);
  if (identifierMode(id) !== "link") return true;
  const path = linkPath(id.value);
  const resolved = path && target(path, app);
  return !!path && (resolved === undefined ? !id.mode : !!resolved);
}
