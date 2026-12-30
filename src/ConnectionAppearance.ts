import { optionalAliases, type LinkTypePropertyKeys } from "./NoteTypePropertyKeys";

export const fields = {
  linkLineColor: "Color (#RGB or #RRGGBB)",
  linkLineThickness: "Thickness (0.25–16)",
  linkLineTransparency: "Transparency (0–90%)",
  linkLineType: "Line type",
  linkArrowheadSize: "Arrowhead size (25–300%)"
};
export type Field = keyof typeof fields;
export const names = Object.keys(fields) as Field[];
export type Draft = Partial<Record<Field, string>>;
export interface Appearance {
  linkLineColor?: string;
  linkLineThickness?: number;
  linkLineTransparency?: number;
  linkLineType?: string;
  linkArrowheadSize?: number;
}

function parse(name: Field, raw: unknown) {
  const value = typeof raw === "string" ? raw.trim() : typeof raw === "number" ? String(raw) : "";
  if (name === "linkLineColor") return /^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(value) ? value : undefined;
  if (name === "linkLineType") return ["solid", "dashed", "dotted"].includes(value) ? value : undefined;
  const [min, max] = name === "linkLineThickness" ? [0.25, 16] : name === "linkLineTransparency" ? [0, 90] : [25, 300];
  return /^(?:\d+\.?\d*|\.\d+)$/.test(value) && +value >= min && +value <= max ? +value : undefined;
}

export function inspectAppearance(fm: Record<string, unknown>, keys: LinkTypePropertyKeys, id: string, changes?: Draft) {
  const draft: Draft = {};
  const values: Appearance = {};
  const issues: string[] = [];
  for (const name of names) {
    const aliases = optionalAliases(keys, id, name);
    const matches = Object.keys(fm).filter(k => aliases.has(k.trim().toLowerCase()));
    if (!aliases.size || matches.length > 1 || !keys[name].trim()) {
      issues.push("Conflicting keys for " + name);
      continue;
    }
    const key = matches[0] ?? keys[name];
    const input = changes?.[name];
    if (input !== undefined && typeof input !== "string") {
      issues.push("Check " + fields[name]);
      continue;
    }
    const edit = input?.trim();
    if (edit === "") {
      delete fm[key];
      continue;
    }
    if (edit === undefined && !matches.length) continue;
    const raw = edit ?? fm[key];
    const value = parse(name, raw);
    if (value === undefined) {
      issues.push("Check " + key + " · " + fields[name]);
      continue;
    }
    draft[name] = String(value);
    Object.assign(values, { [name]: value });
    if (edit !== undefined) fm[key] = value;
  }
  return { draft, values, issues };
}

export function resolveAppearance(a: Appearance & { color?: string }) {
  const color = a.linkLineColor ?? a.color;
  const thickness = a.linkLineThickness;
  return {
    color: color && /^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(color) ? color : undefined,
    thickness: thickness && thickness > 0 ? Math.min(16, Math.max(.25, thickness)) : undefined,
    opacity: a.linkLineTransparency === undefined ? undefined : 1 - a.linkLineTransparency / 100,
    dash: a.linkLineType === "dashed" ? [7, 4] : a.linkLineType === "dotted" ? [1, 4] : a.linkLineType ? [] : undefined,
    head: (a.linkArrowheadSize ?? 100) / 100
  };
}

export function preview(cell: HTMLElement, a: Appearance & { color?: string }, pointer: string) {
  const { color = "currentColor", thickness = 1, opacity = 1, dash, head } = resolveAppearance(a);
  cell.empty();
  const svg = cell.createSvg("svg", { attr: { viewBox: "0 0 84 32", width: 84, height: 32, opacity,
    role: "img", "aria-label": [pointer === "none" ? "Undirected" : pointer, color, thickness + "px",
      a.linkLineType ?? "default line", (a.linkLineTransparency ?? 0) + "% transparent", head * 100 + "% head"].join(", ") } });
  svg.createSvg("path", { attr: { d: "M4 16H80", stroke: color, "stroke-width": thickness,
    "stroke-dasharray": dash?.join(" ") || "none" } });
  const incoming = pointer === "incoming";
  if (pointer !== "none") svg.createSvg("path", { attr: { fill: color,
    d: "M" + (incoming ? 2 : 82) + " 16 l" + (incoming ? 8 : -8) * head + " " + -5 * head + " v" + 10 * head + " Z" } });
}
