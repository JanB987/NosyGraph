import { type App, TFile } from "obsidian";
import { DEFAULT_NOTE_TYPE_IDENTIFIERS, frontmatterMatchesIdentifier } from "../NoteTypeIdentifier";
import type { LensSettings } from "./LensRows";

export interface Schedule {
  calculationRule?: import("./Forward").Rule;
  preserveDuration?: boolean;
  id: string;
  name: string;
  start?: string;
  end?: string;
}

const conflict = Symbol("ambiguous");

function field(fm: Record<string, unknown>, key: string) {
  const matches = Object.keys(fm).filter(k => k.toLowerCase() === key.toLowerCase());
  return matches.length > 1 ? conflict : matches.length ? fm[matches[0]] : undefined;
}

export function scheduleResolver(app: App, settings: LensSettings, read?: (file: TFile) => Record<string, unknown>) {
  const warnings = new Set<string>();
  const fm = (f: TFile): Record<string, unknown> => read?.(f) ?? app.metadataCache.getFileCache(f)?.frontmatter ?? {};
  const identifier = settings.noteTypeIdentifiers.schedule ?? DEFAULT_NOTE_TYPE_IDENTIFIERS.schedule;
  function reference(raw: unknown, from?: TFile, strict = false) {
    const text = typeof raw === "string" ? raw.trim() : "";
    const wiki = /^\[\[([^#[\]|]+)(?:\|[^[\]]*)?\]\]$/.exec(text);
    const md = /^\[[^[\]]*\]\(([^#()]+)\)$/.exec(text);
    let path = wiki?.[1]?.trim() ?? (from ? "" : text);
    if (md) {
      try { path = decodeURIComponent(md[1]); } catch { path = ""; }
    }
    const full = path.replace(/\.md$/i, "") + ".md";
    const file = path && (from ? app.metadataCache.getFirstLinkpathDest(path, from.path)
      : app.vault.getAbstractFileByPath(full));
    const local = from && from.path.slice(0, from.path.lastIndexOf("/") + 1) + full;
    if (!(file instanceof TFile) || file.extension !== "md" || (!from && file.path !== full)
      || (from && !path.startsWith(".") && full !== file.path && local !== file.path
        && app.metadataCache.fileToLinktext?.(file, from.path, true)?.includes("/"))) {
      warnings.add((from?.path ?? "Defaults") + " - missing or ambiguous Schedule " + (text || "link"));
      return;
    }
    if (strict && from && !path.startsWith(".") && full !== file.path) {
      if (path.includes("/") || path.endsWith(".md")) return;
      const matches = app.vault.getFiles().filter(f => f.extension === "md" && f.basename.toLowerCase() === path.toLowerCase());
      if (matches.length !== 1 || matches[0] !== file) return;
    }
    return file;
  }
  function resolve(raw: unknown, from?: TFile): Schedule | undefined {
    const file = reference(raw, from);
    if (!file) return;
    const data = fm(file);
    const start = field(data, "startProperty"), end = field(data, "endProperty");
    if (!frontmatterMatchesIdentifier(data, identifier, app, file.path)) {
      warnings.add(file.path + " - invalid " + identifier.property);
      return;
    }
    if (typeof start !== "string" || typeof end !== "string" || !start.trim() || !end.trim()
      || start.trim().toLowerCase() === end.trim().toLowerCase()) {
      warnings.add(file.path + " - expected distinct startProperty and endProperty names");
      return;
    }
    const rule = field(data, "calculationRule"), duration = field(data, "preserveDuration");
    const calculationRule = rule === "preserveBuffer" || rule === "exactAlignment" ? rule : "resolveConflictsOnly";
    if (rule !== undefined && rule !== calculationRule) warnings.add(file.path + " - unknown or ambiguous calculationRule, resolving conflicts only");
    if (duration !== undefined && typeof duration !== "boolean") warnings.add(file.path + " - invalid or ambiguous preserveDuration, moving bars");
    return { calculationRule, preserveDuration: duration !== false, id: file.path, name: file.basename, start: start.trim(), end: end.trim() };
  }
  return { resolve, reference, warnings, fm };
}

export function preferences(app: App, owner: TFile, settings: LensSettings, data: Record<string, unknown>) {
  const read = (key: "ganttNodeSpacing" | "ganttBadgeSchedule") => {
    const mapped = field(data, settings.graphPropertyKeys[key] || key);
    return mapped === undefined ? field(data, key) : mapped;
  };
  const raw = read("ganttBadgeSchedule");
  const spacing = read("ganttNodeSpacing");
  const preferred = raw === undefined ? undefined : scheduleResolver(app, settings).reference(raw, owner, true)?.path;
  return { raw, preferred, spacing: spacing === "compact" ? 32 : spacing === "wide" ? 72 : 48 };
}

export function schedules(app: App, owner: TFile, settings: LensSettings, read?: (file: TFile) => Record<string, unknown>) {
  const { resolve, warnings, fm } = scheduleResolver(app, settings, read);
  const key = settings.graphPropertyKeys.ganttSchedules ?? "ganttSchedules";
  const data = fm(owner);
  const configured = field(data, key);
  const override = configured === undefined ? field(data, "ganttSchedules") : configured;

  const selection = override === undefined ? settings.defaultGanttSchedules : override;
  const active = new Map<string, Schedule>();
  if (selection === undefined) active.set("", { id: "", name: "", start: "dateStart", end: "dateEnd" });
  else for (const raw of Array.isArray(selection) ? selection : [selection]) {
    const pair = resolve(raw, override === undefined ? undefined : owner);
    if (pair && !active.has(pair.id)) active.set(pair.id, pair);
  }
  if (!active.size) active.set("none", { id: "none", name: "No mappings" });
  const pairs = [...active.values()];
  const lanes = pairs.map(pair => pairs.some(p => p !== pair && p.name.toLowerCase() === pair.name.toLowerCase())
    ? { ...pair, name: pair.id } : pair);
  const { preferred, raw, spacing } = preferences(app, owner, settings, data);
  const selected = lanes.find(l => l.id === preferred);
  if (!selected && raw !== undefined) warnings.add("Badge Schedule unavailable. Using First active.");
  return { lanes, warnings, spacing, badgeSchedule: (selected ?? lanes[0]).id };
}

export function scheduleValues(data: Record<string, unknown>, pair: Schedule) {
  if (!pair.start || !pair.end) return {};
  const read = (key: string) => field(data, key);
  const dateStart = read(pair.start), dateEnd = read(pair.end);
  return { dateStart: dateStart === conflict ? "Ambiguous" : dateStart,
    dateEnd: dateEnd === conflict ? "Ambiguous" : dateEnd };
}
