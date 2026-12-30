import { sides, type Change, type Grip } from "./DateChanges";
import type { EditPlan } from "./EditPlan";
import { describeTime, invertedRange, parseWallTime, type EndpointDate } from "./schedule";

function label(date?: EndpointDate) {
  if (!date) return "Unset";
  const text = describeTime(date.time);
  return date.dateOnly ? text.slice(0, 10) + " · All day" : date.time % 60 ? text : text.slice(0, 16);
}

export function dateLines(lead: Grip, changes: Change[], plan?: EditPlan, count = changes.length) {
  if (plan?.problem) return;
  const { binding, path } = lead;
  const requested: string[] = [];
  const dates = sides.map(side => {
    const saved = binding[side];
    const direct = changes.find(({ grip }) => grip.path === path && grip.binding.mapping === binding.mapping &&
      grip.binding[grip.side].key === saved.key);
    // Calculation may revert a direct edit and omit that property from the final writes.
    const field = plan ? plan.fields.find(f => f.path === path && f.key === saved.key) : direct;
    const date = field ? parseWallTime(field.value) : saved.date;
    const intent = direct ? parseWallTime(direct.value) : saved.date;
    if (label(intent) !== label(date)) requested.push((side === "start" ? "Start " : "End ") + label(intent));
    return date;
  });
  const [start, end] = dates;
  if (start && end && invertedRange(start, end)) return;
  const notes = [];
  if (requested.length) notes.push("Adjusted");
  if (!changes.length || (plan && !plan.paths.length)) notes.push("No change");
  if (!lead.wholeBar && count > 1) notes.push(count + " handles");
  return { title: (lead.file.basename || path) + " · " + (binding.pair.name || "Legacy"),
    lines: ["Start  " + label(start), "End  " + label(end) + (end?.dateOnly ? " (inclusive)" : "")],
    note: notes.join(" · "), requested };
}

export function placeAxis(pointer: number, min: number, max: number, size: number) {
  const near = pointer + 14 + size <= max ? pointer + 14 : pointer - 14 - size;
  return Math.max(min, Math.min(near, max - size));
}

export class DateReadout {
  private guide?: HTMLElement;
  private box: HTMLElement;
  private rows: HTMLElement[];
  private header: HTMLElement | null;
  constructor(private sc: HTMLElement, private status: HTMLElement, lead: Grip) {
    this.header = sc.querySelector(".ngt-header .ngt-name");
    this.box = sc.ownerDocument.body.createDiv({ cls: "ngt-date-readout", attr: { "aria-hidden": "true" } });
    this.rows = [this.box.createDiv({ cls: "ngt-date-title" }),
      ...sides.map(side => this.box.createDiv({ cls: lead.wholeBar || lead.side === side ? "ngt-date-moving" : "" })),
      this.box.createDiv({ cls: "ngt-date-note" })];
  }

  show(data: NonNullable<ReturnType<typeof dateLines>>, pointer: PointerEvent, label: string, gridX?: number) {
    if (gridX !== undefined) {
      this.guide ??= this.sc.ownerDocument.body.createDiv({ cls: "ngt-grid-guide", attr: { "aria-hidden": "true" } });
      const rect = this.sc.getBoundingClientRect(), left = rect.left + gridX - this.sc.scrollLeft;
      this.guide.hidden = left < (this.header?.getBoundingClientRect().right ?? rect.left) || left >= rect.left + this.sc.clientWidth;
      this.guide.style.left = left + "px";
      this.guide.style.top = rect.top + "px";
      this.guide.style.height = this.sc.clientHeight + "px";
    } else if (this.guide) this.guide.hidden = true;
    [data.title, ...data.lines, [data.note, label].filter(Boolean).join(" · ")].forEach((text, i) => {
      if (this.rows[i].textContent !== text) this.rows[i].textContent = text;
    });
    this.box.hidden = false;
    this.place(pointer);
  }

  place(pointer: PointerEvent) {
    if (this.box.hidden) return;
    const pane = this.sc.getBoundingClientRect(), corner = this.header?.getBoundingClientRect();
    const right = pane.left + this.sc.clientWidth, bottom = pane.top + this.sc.clientHeight;
    const left = Math.max(pane.left, Math.min(corner?.right ?? pane.left, right - 160));
    const top = Math.max(pane.top, corner?.bottom ?? pane.top);
    const style = this.box.style;
    const width = Math.max(0, right - left) + "px";
    if (style.maxWidth !== width) style.maxWidth = width;
    const rect = this.box.getBoundingClientRect(), status = this.status.getBoundingClientRect();
    const x = placeAxis(pointer.clientX, left, right, rect.width);
    const avoid = x + rect.width > status.left && status.bottom + rect.height <= bottom;
    style.left = x + "px";
    style.top = placeAxis(pointer.clientY, avoid ? Math.max(top, status.bottom) : top, bottom, rect.height) + "px";
  }

  hide() { this.box.hidden = true; if (this.guide) this.guide.hidden = true; }
  remove() { this.box.remove(); this.guide?.remove(); }
}
