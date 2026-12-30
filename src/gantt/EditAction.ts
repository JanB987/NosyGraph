export const modes = { edit: "Edit only", starts: "Move start dates", bars: "Move bars" };
export type Mode = keyof typeof modes;
export interface EditSettings {
  ganttMode?: Mode;
  ganttStartKey?: string;
  ganttBarKey?: string;
  ganttFreeKey?: string;
  ganttExactKey?: string;
  showAllLinkTypeBadgesKey?: string;
  freezeGraphKey?: string;
  freezeKeyOverride?: string;
}
export const defaultFreeze = "alt";

const letters = [..."abcdefghijklmnopqrstuvwxyz"];
const movementKeys = ["shift", ...letters];
export const shortcuts = {
  showAllLinkTypeBadgesKey: { initial: "b", choices: letters },
  freezeGraphKey: { initial: defaultFreeze, choices: [defaultFreeze, ...letters] },
  ganttStartKey: { initial: "r", choices: movementKeys },
  ganttBarKey: { initial: "shift", choices: movementKeys },
  ganttExactKey: { initial: "g", choices: movementKeys },
  ganttFreeKey: { initial: "n", choices: letters }
};
export type Shortcut = keyof typeof shortcuts;
export const shortcutFields = Object.keys(shortcuts) as Shortcut[];

export function keyFor(s: EditSettings, field: Shortcut) {
  return (s[field] ?? shortcuts[field].initial).toLowerCase();
}

export function shortcutError(s: EditSettings, field: Shortcut, key: string) {
  if (!shortcuts[field].choices.includes(key)) return "Unsupported key for this action";
  const conflict = shortcutFields.find(other => other !== field && keyFor(s, other) === key);
  return conflict ? key.toUpperCase() + " already assigned to " + shortcutLabels(s)[conflict] : "";
}

export function shortcutLabels(s: EditSettings) {
  const { first, second } = effectiveModes(s);
  return {
    showAllLinkTypeBadgesKey: "Show badges", freezeGraphKey: "Freeze",
    ganttStartKey: modes[first], ganttBarKey: modes[second],
    ganttExactKey: "Exact alignment", ganttFreeKey: "Free movement"
  };
}

export function startsReveal(e: KeyboardEvent, key = shortcuts.showAllLinkTypeBadgesKey.initial) {
  return !e.defaultPrevented && !e.repeat && !blockedShortcut(e) && !e.altKey && !e.shiftKey
    && e.key.toLowerCase() === key.toLowerCase();
}

export function loadedFreeze(s: EditSettings) {
  const override = String(s.freezeKeyOverride ?? "").trim().toLowerCase();
  const legacy = String(s.freezeGraphKey ?? "").trim().toLowerCase();
  if (/^(alt|[a-z])$/.test(override)) return override;
  return /^[a-z]$/.test(legacy) && legacy !== "f" ? legacy : defaultFreeze;
}

// Obsidian keeps empty overlay containers mounted between popups.
export function shortcutPopup(doc?: Document) {
  return Array.from(doc?.querySelectorAll?.(".menu .menu-item,.modal-container .modal,dialog[open]") ?? [])
    .some(el => el.getClientRects().length && doc?.defaultView?.getComputedStyle?.(el).visibility !== "hidden");
}

export function blockedShortcut(e: MouseEvent | KeyboardEvent) {
  return e.ctrlKey || e.metaKey || e.getModifierState?.("AltGraph")
    || ("isComposing" in e && e.isComposing)
    || !!(e.target as HTMLElement | null)?.closest?.("input,textarea,select,[contenteditable=true],.cm-editor,.modal-container");
}

export function startsFreeze(e: KeyboardEvent, key = defaultFreeze) {
  return !e.defaultPrevented && !e.repeat && !blockedShortcut(e)
    && (!e.altKey || key === defaultFreeze) && e.key.toLowerCase() === key;
}

export interface Action { mode: Mode | "schedule"; exact: boolean }
function effectiveModes(s: EditSettings) {
  const base: Mode = s.ganttMode === "bars" || s.ganttMode === "starts" ? s.ganttMode : "edit";
  const first: Mode = base === "starts" ? "edit" : "starts";
  const second: Mode = base === "bars" ? "edit" : "bars";
  return { base, first, second };
}

export function mapping(s: EditSettings) {
  const keys = [keyFor(s, "ganttStartKey"), keyFor(s, "ganttBarKey"), keyFor(s, "ganttExactKey")];
  const reserved = [keyFor(s, "showAllLinkTypeBadgesKey"), keyFor(s, "freezeGraphKey")];
  const problem = keys.some(k => !movementKeys.includes(k)) ? "Use a letter or Shift. Other controls are reserved."
    : new Set(keys).size < 3 ? "Duplicate Gantt shortcut"
    : reserved[0] === reserved[1] ? "Show badges and Freeze use the same key"
    : keys.some(k => reserved.includes(k)) ? "Shortcut conflicts with Show badges or Freeze" : "";
  const configured = keyFor(s, "ganttFreeKey");
  // A pre-existing N binding wins until Free movement is explicitly reassigned.
  const free = shortcutError(s, "ganttFreeKey", configured) ? "" : configured;
  const hint = free ? "Hold " + free.toUpperCase() + " · Free movement" : "Free movement inactive · remap to an unused letter";
  const { base, first, second } = effectiveModes(s);
  const description = [modes[base], "Hold " + reserved[1].toUpperCase() + " to link · Release to resume moving", keys[0].toUpperCase() + " · " + modes[first],
    keys[1].toUpperCase() + " · " + modes[second], keys[2].toUpperCase() + " · Exact alignment once", hint, problem].filter(Boolean).join(" / ");
  return { keys, configured, free, hint, problem, base, first, second, description } as const;
}
export function action(s: EditSettings, held: Set<string>): Action {
  const { keys, problem, base, first, second } = mapping(s);
  const [a, b, exact] = keys.map(k => held.has(k));
  if (problem && (a || b || exact)) throw Error(problem);
  if (a && b) throw Error("Release one movement key to continue");
  const mode = a ? first : b ? second : base;
  if (mode === "edit" && exact && !a && !b) return { mode: "schedule", exact };
  return { mode, exact: mode !== "edit" && exact };
}
