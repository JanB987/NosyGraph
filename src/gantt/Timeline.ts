import { GroupGestures } from "./GroupGestures";
import { lensPresentation, placedEdges, reorder, groupPresentation, groupSummaries, groupMenu, layoutKey, readFolds, readGrouping, type Folds, type Rule } from "./Grouping";
import { blockedShortcut, defaultFreeze, shortcutPopup } from "./EditAction";
import type { earliestStart } from "./EarliestStart";
import { connectionLayer, type ObjectAnchor, type Connection } from "./Connections";
import { placedRanges } from "./Placement";
import { mayDropNote } from "./BadgeDrop";
import { beginBadgeGesture, type BadgeDestination, badgeActivation, revealBadges } from "../BadgeCommands";
import { getIcon, type TFile } from "obsidian";
import { getLinkTypeBadgeIconKind, renderLinkTypeBadgeIcon } from "../LinkTypeBadgeIcon";
import type { O3LinkType } from "../O3LinkType";
import { DateHandles, type DateHost } from "./DateHandles";
import { sides, type Endpoint, type Grip, type Binding } from "./DateChanges";
// Rendering adapted from NosyGantt 0.26.0 view.ts.
import { boundaryTime, describeTime, FIRST_TIME, invertedRange, isBlankDate, LAST_TIME, localWallTime, parseWallTime } from "./schedule";
import { timeScale, ZOOM_LEVELS } from "./time-scale";
import { TimelineRuler } from "./timeline-ruler";
import { navigateTimelineWindow, normalTimelineRange, scrollLeftFor, timeAt, type TimelineAxis } from "./timeline-window";
import type { GanttViewport } from "../O3GraphStateStore";

import { scheduleValues, type Schedule } from "./Schedules";

export function rowDates(data: Record<string, unknown>, pair?: Schedule) {
  const { dateStart, dateEnd } = pair ? scheduleValues(data, pair) : data;
  const start = parseWallTime(dateStart);
  const end = parseWallTime(dateEnd);
  const reversed = start && end && invertedRange(start, end);
  const issues = [
    !start && !isBlankDate(dateStart) && "Invalid start",
    !end && !isBlankDate(dateEnd) && "Invalid end",
    reversed && "End before start"
  ].filter(Boolean);
  const label = [
    ...issues.map(issue => "⚠ " + String(issue)),
    start && "Start " + String(dateStart).replace("T", " "),
    end && "End " + String(dateEnd).replace("T", " ")
  ].filter(Boolean).join(" · ") || "Undated";
  return { label, warning: !!issues.length, start: reversed ? undefined : start?.time,
    end: !reversed && end ? boundaryTime(end, "end") : undefined };
}

const dimensions = {
  task: [280, 80, 420],
  row: [64, 40, 160],
  heading: [34, 24, 80],
  bar: [16, 8, 40],
  indent: [15, 0, 40],
} as const;

// Distances from the shared bar/marker center. A grip starts 17px above
// the bar and has a 5px focus ring. A scrolling strip includes its scrollbar.
export function rowSpace(bar: number, grips: boolean, side: boolean, over: number, under: number) {
  const half = Math.max(9, bar / 2);
  const above = Math.max(half + (grips ? 23 : 4), side ? 15 : 0) + over + (over && grips ? 1 : 0);
  const below = Math.max(half + 4, side ? 15 : 0) + under;
  return { height: above + below + 1, shift: (above - below) / 2 };
}

function syncGripState(line: HTMLElement) {
  const present = !!line.querySelector?.(".ngt-grip");
  if (present === (line.dataset.hasGrip !== undefined)) return present;
  if (present) line.dataset.hasGrip = "true";
  else delete line.dataset.hasGrip;
  return present;
}

interface Badge {
  schedule?: string;
  definition: O3LinkType;
  name: string;
  request?: import("./Related").Request;
  expanded?: boolean;
  empty?: boolean;
  temporary?: boolean;
  writable?: boolean;
  destination?: (id: string) => Omit<BadgeDestination, "highlight"> | undefined;
  drop?: (transfer: DataTransfer | null) => void;
  activate?: (action: NonNullable<ReturnType<typeof badgeActivation>>) => void;
  toggle?: () => void;
}

export type Row = ReturnType<typeof rowDates> & {
  lensRules?: Rule[];
  nodeStyle?: ReturnType<typeof import("../GroupSelection").evaluateStyle>;
  lensView?: "graph" | "gantt";
  scopedDefinitions?: import("../O3LinkType").O3LinkType[];
  membership?: ReturnType<ReturnType<typeof import("./GroupMembership").groupMembership>["forRow"]>["membership"];
  groupWarning?: string;
  groups?: Map<string, import("./GroupMembership").GroupHeading[]>;
  path: string;
  file?: TFile;
  occurrence?: string;
  lanes?: (ReturnType<typeof rowDates> & { schedule: string; name: string; snapEligible?: boolean; preview?: ReturnType<typeof earliestStart>; summary?: string; explanation?: string; binding?: Binding; ancestorMidpoint?: number })[];
  depth?: number;
  via?: string;
  properties?: string[];
  badges?: Badge[];
  ancestorMidpoint?: number;
  parentOccurrence?: string;
  branch?: import("./LensRows").Branch[];
  connections?: Connection[];
};

export function displayKey(id: string, schedule = "") {
  return schedule ? JSON.stringify([id, schedule]) : id;
}

export function timelineLayout(rows: Row[], now: number, rate: number, spacing = 48, starts = new Map<string, number>()) {
  const edges = rows.flatMap(row => row.connections ?? []);
  const firstSchedule = rows[0]?.lanes?.[0]?.schedule ?? "";
  const columns = (rows[0]?.lanes ?? [undefined]).map((lane, i) => {
    const schedule = lane?.schedule ?? "";
    const members = rows.map(row => ({ ...row, ...row.lanes?.[i],
      badges: row.badges?.filter(b => (b.schedule ?? firstSchedule) === schedule) }));
    const links = edges.filter(e => (e.schedule ?? firstSchedule) === schedule);
    const dependencies = links.filter(edge => edge.definition?.ganttRole === "blockedAnd");
    const ranges = placedRanges(members.map(row => ({ ...row, connections: undefined })), dependencies, starts.get(schedule) ?? now, rate, spacing);
    return { members, ranges, edges: links.map(e => ({ ...e,
      source: displayKey(e.source, schedule), dependent: displayKey(e.dependent, schedule) })) };
  });
  return { edges: columns.flatMap(c => c.edges),
    lines: rows.flatMap((source, index) => columns.map((c, i) => ({
      source, row: c.members[index], range: c.ranges[index], first: i === 0, lane: c.members[index].lanes?.[i]
    }))) };
}

// Group headings and folds interrupt a run even when adjacent lanes share a source.
export function lensSegments(entries: ReturnType<typeof groupPresentation>["entries"]) {
  const segments = new Map<typeof entries[number], {
    key: string; occurrence: string; first: boolean; last: boolean; elbow: boolean; origin: string; context: string;
  }>();
  let previous: ReturnType<typeof segments.get>;
  for (const entry of entries) {
    const row = "line" in entry ? entry.line.row : entry.heading.by === "Task" ? entry.heading.members[0].row : undefined;
    const branch = row?.branch;
    const step = branch?.[branch.length - 1];
    if (!row?.parentOccurrence || !row.occurrence || !branch || !step) {
      previous = undefined;
      continue;
    }
    const key = JSON.stringify([row.parentOccurrence, step.definition.definitionId]);
    const joined = previous?.key === key && !("heading" in entry && entry.collapsed);
    if (joined && previous) previous.last = false;
    const segment = {
      key, occurrence: row.occurrence, first: !joined, last: true,
      elbow: !joined || previous?.occurrence !== row.occurrence,
      origin: step.file.basename + " › " + row.via,
      context: branch.map(b => b.path + " › " + b.definition.definitionId).join(" → ")
    };
    segments.set(entry, segment);
    previous = "heading" in entry && entry.collapsed ? undefined : segment;
  }
  return segments;
}

export class Timeline {
  private references: { line: HTMLElement; lane: NonNullable<Row["lanes"]>[number]; path: string; occurrence: string }[] = [];
  private sticky?: HTMLElement;

  private endpoints(lead: Grip, group: Grip[]) {
    const sc = this.scroll, rect = sc.getBoundingClientRect();
    const header = this.sticky?.getBoundingClientRect();
    const top = header ? header.top + header.height : rect.top;
    const schedule = lead.binding.pair.id;
    const excluded = new Set(group.filter(g => g.binding.pair.id === schedule).map(g => g.path));
    const found = new Map<string, Endpoint>();
    for (const { line, lane, path, occurrence } of this.references) {
      if (lane.schedule !== schedule || excluded.has(path) || !lane.snapEligible || lane.summary ||
          lane.warning || line.isConnected === false) continue;
      const box = line.getBoundingClientRect();
      if (!box.height || box.top + box.height <= top || box.top >= rect.top + sc.clientHeight) continue;
      for (const side of sides) {
        const time = lane[side];
        if (time === undefined) continue;
        const left = lead.gridX! + (time - lead.origin) * this.axis!.scale.rate - sc.scrollLeft;
        if (left < this.labelWidth || left >= sc.clientWidth) continue;
        const key = JSON.stringify([schedule, path, side, time]);
        if (!found.has(key)) found.set(key, { id: JSON.stringify([key, occurrence]),
          name: path.replace(/\.md$/i, ""), side, time });
      }
    }
    return [...found.values()].sort((a, b) => a.time - b.time);
  }

  private handles?: DateHandles;
  private axis?: TimelineAxis;
  private ruler?: TimelineRuler;
  private initial?: Partial<GanttViewport>;
  spacing = 48;
  boundaries: ReturnType<typeof import("./ProjectDates").projectDates> = [];
  private projectStarts() {
    const starts = new Map<string, number>();
    for (const { binding } of this.boundaries) {
      if (!binding.issue && binding.start.date) starts.set(binding.pair.id, binding.start.date.time);
    }
    return starts;
  }
  private grouping?: Rule[];

  currentGrouping() { return this.grouping?.map(rule => ({ ...rule })); }

  applyGrouping(rules: Rule[]) {
    this.grouping = readGrouping(rules);
    this.renderMenu(this.grouping);
    this.update(this.rows);
  }
  private localFolds = new Set<string>();
  private folds: Folds = {};
  private disclosures = new Map<string, HTMLButtonElement>();
  private headingLinks = new Map<string, HTMLAnchorElement>();
  private containing = new Map<string, string>();
  private folded = new Set<string>();

  isFolded(path: string, schedule: string) { return this.folded.has(JSON.stringify([path, schedule])); }

  private changeFolds(collapse: boolean, key?: string) {
    this.handles?.disarm();
    const layout = layoutKey(this.activeRules());
    const choices = new Set(this.folds[layout] ?? []);
    if (key) {
      if (choices.has(key)) choices.delete(key); else choices.add(key);
    } else if (collapse) {
      const { lines } = timelineLayout(this.rows, localWallTime(), this.axis?.scale.rate ?? 1, this.spacing, this.projectStarts());
      for (const group of lensPresentation(lines, this.activeRules(), choices).tree) choices.add(group.key);
    } else choices.clear();
    this.folds[layout] = [...choices].sort();
    const button = key ? this.disclosures.get(key) : undefined;
    const offset = button?.parentElement?.parentElement?.offsetTop;
    const previousTop = this.scroll.scrollTop;
    this.update(this.rows);
    if (key) {
      const next = this.disclosures.get(key);
      if (offset !== undefined && next?.parentElement?.parentElement) {
        this.scroll.scrollTop = next.parentElement.parentElement.offsetTop - offset + previousTop;
        if (this.position) this.position.top = this.scroll.scrollTop;
        this.measure();
        this.draw();
      }
      next?.focus({ preventScroll: true });
    }
    this.save({ folds: { [layout]: [...choices].sort() } });
  }
  private renderMenu: (rules: Rule[]) => void;
  private position?: GanttViewport;
  private redrawConnections?: () => void;
  refreshConnectionStyles() { this.redrawConnections?.(); }
  private geometryChanged = false;
  private rows: Row[] & { groupLevels?: import("./GroupMembership").GroupLevel[] } = [];
  private displayCopies = new Map<string, string[]>();

  private activeRules() {
    return (this.grouping ?? []).filter(r => !r.by.startsWith("Group:") ||
      this.rows.groupLevels?.some(t => "Group:" + t.id === r.by));
  }
  private readonly scroll: HTMLElement;
  private readonly zoom: HTMLSelectElement;
  private gestures?: GroupGestures;
  private retained = new Map<string, import("./Grouping").Group[]>();
  private readonly observer: ResizeObserver;
  private labels = new Map<string, { line: HTMLElement; path: string; original: string }>();
  private links = new Map<string, HTMLAnchorElement>();
  private buttons = new Map<string, HTMLElement>();
  private placements = new Map<string, (left: number, width: number) => void>();
  private readonly warning: HTMLElement;
  private readonly linkHint: HTMLElement;
  private readonly detail: HTMLElement;
  private readonly groupHint: HTMLElement;
  private left = 0;
  private top = 0;
  private active?: string;
  private intentUntil = 0;
  private selectedCards = new Set<string>();
  private graphCards = new Map<string, () => void>();
  private revealed = false;
  private dropReveal = false;
  private hovered?: HTMLElement;
  private rails: (() => void)[] = [];
  private resizePending = false;
  private movedAt?: string;
  private pointer?: string;
  private dragging = false;

  constructor(private root: HTMLElement, private save: (view: Partial<GanttViewport>) => void,
    private bindLink?: (anchor: HTMLElement, file: TFile, current: () => boolean, dragOnly?: boolean) => void, private dates?: DateHost) {
    root.empty();
    root.addClass("ngt");
    const tools = root.createDiv("ngt-tools");
    this.zoom = tools.createEl("select", { attr: { "aria-label": "Timeline zoom" } });
    for (const level of ZOOM_LEVELS) this.zoom.createEl("option", { text: level });
    this.zoom.onchange = () => this.navigate(this.zoom.value);
    tools.createEl("button", { text: "Today" }).onclick = () => this.navigate(this.zoom.value, localWallTime());
    this.renderMenu = groupMenu(tools, grouping => {
      this.handles?.disarm();
      this.grouping = grouping;
      this.update(this.rows);
      this.save({ grouping });
    }, collapse => this.changeFolds(collapse), () => this.rows.groupLevels ?? []);
    this.warning = tools.createDiv("ngt-warning");
    this.detail = tools.createDiv("ngt-detail");
    this.linkHint = tools.createDiv("ngt-link-hint");
    if (dates) this.gestures = new GroupGestures(root, tools, this.detail, () => this.handles?.disarm(),
      e => (dates.settings?.().freezeGraphKey ?? defaultFreeze) === defaultFreeze ? e.altKey : this.frozen);
    const sc = this.scroll = root.createDiv("ngt-scroll");
    sc.tabIndex = 0;
    if (dates) this.handles = new DateHandles(sc, tools, dates, (lead, group) => this.endpoints(lead, group),
      () => this.freeze(false));
    sc.ondragenter = sc.ondragover = event => {
      if (this.cancelLink || !mayDropNote(event.dataTransfer)) return;
      this.pointer = this.point(event);
      if (!this.dropReveal) {
        this.dropReveal = true;
        if (!this.revealed) {
          this.movedAt = this.point(event);
          this.redrawRails();
        }
      }
      if (this.hovered && !this.hovered.contains(event.target as Node)) this.hover();
    };
    sc.ondragleave = event => {
      // Revealing badges replaces rail children. A leave from a retired child
      // does not mean the pointer left the timeline.
      if (event.target && !sc.contains(event.target as Node)) return;
      if (!sc.contains(event.relatedTarget as Node | null)) this.endDrop();
    };
    sc.ondragend = () => this.endDrop();
    sc.ondrop = () => this.endDrop();
    sc.setAttribute("aria-label", "Project timeline");
    const arm = () => { this.intentUntil = Date.now() + 700; };
    sc.onkeydown = event => {
      if ((event.target as HTMLElement | null)?.tagName === "A") return;
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "PageUp", "PageDown", "Home", "End", " "].includes(event.key)) arm();
    };
    sc.onpointerdown = () => { this.dragging = true; arm(); };
    sc.onpointerleave = sc.onpointercancel = sc.onpointerup = () => {
      if (this.dragging) arm();
      this.dragging = false;
    };
    sc.addEventListener("wheel", event => {
      if (!(event.ctrlKey || event.metaKey)) { arm(); return; }
      event.preventDefault();
      const level = ZOOM_LEVELS[this.zoom.selectedIndex + Math.sign(event.deltaY)];
      if (!level || !this.axis) return;
      const offset = Math.max(0, event.clientX - sc.getBoundingClientRect().left - this.labelWidth);
      const time = timeAt(this.axis, sc.scrollLeft, offset);
      this.navigate(level, time + (this.width / 2 - offset) / timeScale(level).rate);
    }, { passive: false });
    sc.onscroll = () => {
      if (!this.axis || (this.top === sc.scrollTop && this.left === sc.scrollLeft)) return;
      const horizontal = this.left !== sc.scrollLeft;
      const vertical = this.top !== sc.scrollTop;
      this.measure();
      if (horizontal) this.draw();
      if (this.dropReveal) {
        this.hover();
        this.movedAt = this.pointer;
        return;
      }
      if (!this.dragging && Date.now() > this.intentUntil) return;
      this.intentUntil = Date.now() + 350;
      this.position = { zoom: this.axis.scale.level, top: this.top, time: timeAt(this.axis, this.left, this.width / 2) };
      this.save({ ...(horizontal && { time: this.position.time }), ...(vertical && { top: this.top }) });
      if (this.left < 20 || sc.scrollWidth - sc.clientWidth - this.left < 20) this.render();
    };
    this.observer = new ResizeObserver(() => {
      if (this.disposed || !sc.clientWidth || this.measureLayout().key === this.sizeKey) return;
      if (this.dropReveal) this.resizePending = true;
      else this.update(this.rows);
    });
    this.observer.observe(sc);
    // Keep probes outside the rebuilt sheet. One observer batches simultaneous slider changes.
    const probes = root.createDiv("ngt-probes");
    for (const [key, [fallback]] of Object.entries(dimensions)) {
      const probe = probes.createDiv();
      probe.style.width = 'var(--nosygraph-gantt-' + key + ', ' + fallback + 'px)';
      this.observer.observe(probe);
    }
    // Keep wrapping warnings outside the toolbar so focus cannot resize the timeline.
    this.groupHint = root.createDiv("ngt-group-hint");
  }

  private frozen = false;
  private cancelLink?: ReturnType<typeof beginBadgeGesture>;
  private localRows = new WeakMap<HTMLElement, Row>();
  private targets = new WeakMap<HTMLElement, Badge>();

  freeze(held: boolean) {
    if (held && this.handles?.draggingGrip) return;
    this.handles?.switchBar?.(held);
    if (!held && !this.frozen && !this.linkHint.textContent) return;
    this.frozen = held;
    this.scroll.classList.toggle("ngt-freeze", held);
    if (!this.cancelLink) this.linkHint.textContent = held ? "Drag to link" : "";
  }

  refreshHelp() { this.handles?.refreshHelp(); }

  cancelBar() { if (this.handles?.movingBar) this.handles.disarm(); }

  resetFreeze() {
    this.cancelBar();
    this.cancelBadgeGesture?.();
    this.cancelLink?.();
    this.freeze(false);
  }

  private startLink(event: PointerEvent, element: HTMLElement, occurrence: string, schedule?: string) {
    const doc = element.ownerDocument;
    const key = this.dates?.settings?.().freezeGraphKey ?? defaultFreeze;
    if (event.button !== 0 || event.defaultPrevented || blockedShortcut(event) || shortcutPopup(doc)
      || !(key === defaultFreeze ? event.altKey : this.frozen)) return;
    this.dates?.activate();
    if (!this.dates?.active()) return;
    this.cancelLink?.();
    this.cancelBadgeGesture?.();
    const nativeDrag = element.draggable;
    element.draggable = false;
    this.linkHint.textContent = "Drag to link";
    const targets = this.localTargets(element, occurrence, schedule);
    this.cancelLink = beginBadgeGesture(event, element, "Link " + element.dataset.path, targets.hit, () => {}, () => {
      targets.clear();
      element.draggable = nativeDrag;
      this.cancelLink = undefined;
      this.linkHint.textContent = this.frozen ? "Drag to link" : "";
    });
  }

  private clearLocal?: () => void;

  private localTargets(element: HTMLElement, occurrence: string, schedule?: string) {
    const doc = element.ownerDocument;
    let previous: HTMLElement | null = null;
    let strip: HTMLElement | undefined;
    const clear = () => {
      if (strip) for (const child of Array.from(strip.children)) this.targets.delete(child as HTMLElement);
      strip?.remove();
      strip = undefined;
      previous = null;
      if (this.clearLocal === clear) this.clearLocal = undefined;
    };
    const hitTarget = (e: PointerEvent) => {
      if (!this.dates?.active() || shortcutPopup(doc)) return;
      let hit = doc.elementFromPoint(e.clientX, e.clientY);
      const line = hit?.closest<HTMLElement>(".ngt-lane,.ngt-row") ?? null;
      if (line !== previous) {
        clear();
        this.clearLocal = clear;
        previous = line;
        const row = line && this.localRows.get(line);
        if (line && row?.badges?.some(b => b.temporary && b.destination) && !this.revealed) {
          for (const badge of row.badges ?? []) {
            if (badge.schedule !== schedule || !badge.destination?.(occurrence)) continue;
            if (!strip) {
              strip = line.createDiv("ngt-badges ngt-local-links");
              const bounds = line.getBoundingClientRect();
              const view = this.scroll.getBoundingClientRect();
              strip.style.left = Math.max(0, Math.min(e.clientX - 40, view.right - 210) - bounds.left) + "px";
              strip.style.maxWidth = Math.max(100, view.right - bounds.left - parseFloat(strip.style.left) - 6) + "px";
            }
            const item = strip.createSpan({ text: badge.name, attr: { title: badge.definition.properties.join(", ") } });
            item.dataset.definitionId = badge.definition.definitionId;
            this.targets.set(item, badge);
          }
        }
        // A new local strip can appear directly under a stationary pointer on Freeze.
        if (strip && element.dataset.moveBar) hit = doc.elementFromPoint(e.clientX, e.clientY);
      }
      const button = hit?.closest<HTMLElement>("[data-definition-id]");
      const badge = button && this.targets.get(button);
      if (!line || !button || !badge || badge.schedule !== schedule) return;
      const dest = badge.destination?.(occurrence);
      if (!dest) return;
      return { ...dest, button, name: badge.name, id: JSON.stringify([this.localRows.get(line)?.occurrence, badge.definition.definitionId]),
        highlight: () => {
          button.addClass("ngt-drop-target");
          return () => button.removeClass("ngt-drop-target");
        } };
    };
    return { hit: hitTarget, clear };
  }

  private cancelBadgeGesture?: ReturnType<typeof beginBadgeGesture>;
  private anchors = new Map<string, ObjectAnchor>();
  private cardTargets = new WeakMap<Element, ObjectAnchor>();

  disarmDates() { this.handles?.disarm(); }

  destroy() {
    this.disposed = true;
    this.gestures?.destroy();
    this.retained.clear();
    this.resetFreeze();
    this.handles?.destroy();
    this.cancelBadgeGesture?.();
    this.feedback.clear();
    this.anchors.clear();
    this.hover();
    this.buttons.clear();
    this.dropReveal = false;
    this.graphCards.clear();
    this.selectedCards.clear();
    this.rails = [];
    this.links.clear();
    this.observer.disconnect();
    this.scroll.onscroll = null;
    this.root.empty();
  }

  update(rows: Row[], restored?: unknown) {
    // Anchor the first surviving visible occurrence, including a partial row.
    const sc = this.scroll;
    const ids = new Set(rows.flatMap(row => row.lanes?.map(l => displayKey(row.occurrence ?? row.path, l.schedule))
      ?? [row.occurrence ?? row.path]));
    let anchor: { id: string; offset: number } | undefined;
    for (const [id, { line, original }] of this.labels) {
      const offset = line.offsetTop - sc.scrollTop;
      if (sc.scrollTop > 0 && ids.has(original) && offset + line.offsetHeight > 62 && offset < sc.clientHeight) {
        anchor = { id, offset };
        break;
      }
    }
    const levelsChanged = this.rows.groupLevels !== (rows as typeof this.rows).groupLevels;
    this.rows = rows;
    const saved = restored as Partial<GanttViewport> | undefined;
    if (!this.grouping) {
      this.folds = readFolds(saved?.folds);
      this.grouping = readGrouping(saved?.grouping);
      this.renderMenu(this.grouping);
      this.initial = saved;
    } else if (levelsChanged) this.renderMenu(this.grouping);
    this.render(anchor);
  }

  reveal(value: boolean) {
    if (this.revealed === value) return;
    this.revealed = value;
    this.refreshGraphCards();
    if (this.dropReveal) return;
    this.clearLocal?.();
    this.redrawRails();
    this.handles?.revalidateLink?.();
    this.cancelLink?.revalidate();
    this.cancelBadgeGesture?.revalidate();
  }

  private point(event: DragEvent) {
    return event.clientX + "," + event.clientY;
  }

  private hover(el?: HTMLElement) {
    this.hovered?.removeClass("ngt-drop-target");
    this.hovered = el;
    el?.addClass("ngt-drop-target");
    this.detail.textContent = el ? "Drop to toggle this connection" : "";
  }

  endDrop() {
    if (!this.dropReveal) return;
    this.hover();
    this.movedAt = this.pointer = undefined;
    this.dropReveal = false;
    if (this.resizePending) {
      this.resizePending = false;
      this.update(this.rows);
    } else this.redrawRails();
  }

  private redrawRails() {
    const focused = [...this.buttons].find(([, el]) => el === this.scroll.ownerDocument.activeElement)?.[0];
    for (const draw of this.rails) draw();
    if (this.geometryChanged) {
      this.draw(false);
      this.handles?.layoutChanged?.();
    }
    if (focused && !this.buttons.has(focused)) this.scroll.focus({ preventScroll: true });
  }

  revealRelated(matches: string[], focus: string | undefined, source: string, schedule: string | undefined, id: string) {
    const first = (occurrence: string) => {
      const row = this.rows.find(r => r.occurrence === occurrence);
      const target = row?.lanes?.find(lane => lane.schedule === schedule) ?? row?.lanes?.[0];
      const key = displayKey(occurrence, target?.schedule);
      return this.displayCopies.get(key)?.[0] ?? key;
    };
    for (const occurrence of matches) {
      const key = first(occurrence);
      const line = this.labels.get(key)?.line ?? this.disclosures.get(this.containing.get(key) ?? "")?.parentElement?.parentElement;
      line?.addClass("ngt-related-match");
      window.setTimeout(() => line?.removeClass("ngt-related-match"), 1600);
    }
    if (!focus) return this.restoreBadgeFocus(displayKey(source, schedule), id);
    const key = first(focus);
    const disclosure = this.disclosures.get(this.containing.get(key) ?? "");
    const line = this.labels.get(key)?.line ?? disclosure?.parentElement?.parentElement;
    if (!line) return;
    (this.links.get(key) ?? disclosure ?? line).focus({ preventScroll: true });
    const sc = this.scroll;
    const top = line.offsetTop, bottom = top + line.offsetHeight;
    const next = top < sc.scrollTop + 62 ? Math.max(0, top - 62)
      : Math.max(sc.scrollTop, bottom - sc.clientHeight);
    if (next !== sc.scrollTop && this.position) {
      sc.scrollTop = next;
      this.measure();
      this.draw();
      this.position.top = sc.scrollTop;
      this.save({ top: sc.scrollTop });
    }
  }

  restoreBadgeFocus(occurrence: string, id: string) {
    const copies = this.displayCopies.get(occurrence) ?? [occurrence];
    const focused = copies.find(key => this.buttons.get(JSON.stringify([key, id])) === this.scroll.ownerDocument.activeElement);
    (this.buttons.get(JSON.stringify([focused ?? copies[0], id])) ?? this.scroll).focus({ preventScroll: true });
  }

  highlight(path?: string) {
    this.active = path;
    for (const item of this.labels.values()) {
      if (item.path === path) item.line.addClass("ngt-active");
      else item.line.removeClass("ngt-active");
    }
  }

  private feedback = new Map<string, HTMLElement>();
  private labelWidth = 0;
  private sizeKey = "";
  private disposed = false;

  private measureLayout() {
    const sc = this.scroll;
    const style = sc.ownerDocument.defaultView?.getComputedStyle?.(this.root);
    const read = (key: keyof typeof dimensions) => {
      const [fallback, min, max] = dimensions[key];
      const raw = style?.getPropertyValue?.("--nosygraph-gantt-" + key).trim();
      const value = raw && /^\d+(?:\.\d+)?px$/.test(raw) ? Number(raw.slice(0, -2)) : NaN;
      return Number.isFinite(value) ? Math.max(min, Math.min(max, Math.round(value))) : fallback;
    };
    const width = Math.min(read("task"), Math.floor(sc.clientWidth * 0.44));
    const sizes = { row: read("row"), heading: read("heading"), bar: read("bar"), indent: read("indent") };
    const key = JSON.stringify([sc.clientWidth, sc.clientHeight, width, sizes]);
    return { key, width, sizes };
  }
  private get width() { return Math.max(1, this.scroll.clientWidth - this.labelWidth); }

  private navigate(zoom: string, time = this.position?.time) {
    if (time === undefined || !this.axis) return;
    const previous = this.position;
    this.position = { zoom, time: Math.max(FIRST_TIME, Math.min(LAST_TIME, time)), top: this.scroll.scrollTop };
    this.render();
    this.save({ ...(previous?.zoom !== zoom && { zoom }), ...(previous?.time !== this.position.time && { time: this.position.time }) });
  }

  private measure() {
    this.left = this.scroll.scrollLeft;
    this.top = this.scroll.scrollTop;
  }

  private draw(includeRuler = true) {
    const width = this.width;
    const sc = this.scroll;
    const anchor = sc.scrollTop && !this.handles?.draggingGrip && !this.handles?.movingBar
      ? [...this.labels.values()].find(({ line }) => line.offsetTop + line.offsetHeight > sc.scrollTop + 62)?.line
      : undefined;
    const offset = anchor?.offsetTop;
    for (const place of this.placements.values()) place(this.left, width);
    if (this.geometryChanged) {
      if (anchor && offset !== undefined) {
        sc.scrollTop += anchor.offsetTop - offset;
        this.top = sc.scrollTop;
      }
      this.redrawConnections?.();
    }
    this.geometryChanged = false;
    if (includeRuler && this.axis) this.ruler?.draw(this.axis.scale, this.axis.start, this.axis.end, this.left, this.width);
  }

  private refreshGraphCards() {
    for (const draw of this.graphCards.values()) draw();
  }

  private bindGraphCard(card: HTMLElement, node: Row, id: string) {
    const controls = new Map<string, HTMLElement>();
    const draw = () => {
      const selected = this.selectedCards.has(id);
      card.style.borderColor = selected ? "var(--interactive-accent)" : "";
      if (selected || this.revealed) {
        for (const badge of node.badges ?? []) {
          const key = badge.definition.definitionId;
          if (!controls.has(key)) controls.set(key, this.addBadge(card, badge, id, node.path));
        }
      } else {
        for (const [key, el] of controls) {
          if (this.hovered === el) this.hover();
          if (el === card.ownerDocument.activeElement) card.focus({ preventScroll: true });
          this.targets.delete(el);
          this.buttons.delete(JSON.stringify([id, key]));
          el.remove();
        }
        controls.clear();
      }
    };
    card.tabIndex = 0;
    card.title = "Select card to show badges. Shift-click to toggle selection.";
    card.onclick = event => {
      if (event.target !== card) return;
      const toggle = event.shiftKey || event.ctrlKey || event.metaKey;
      if (!toggle) this.selectedCards.clear();
      if (!toggle || !this.selectedCards.delete(id)) this.selectedCards.add(id);
      this.refreshGraphCards();
    };
    card.onkeydown = event => {
      if (event.target !== card || (event.key !== "Enter" && event.key !== " ")) return;
      event.preventDefault();
      card.click();
    };
    this.graphCards.set(id, draw);
    draw();
  }

  private addBadge(group: HTMLElement, badge: Badge, occurrence: string, path: string) {
    const { definition: def, name, toggle, expanded, empty } = badge;
    const lens = def.semantic === "lens";
    const expandable = lens || !!badge.request;
    const title = [name + " on " + path, def.linkDiscoveryDirection, def.properties.join(", "), def.definitionId,
      badge.writable && "Alt+click or Alt+Enter to add a connection", empty && "No members", lens && !toggle && "No unique Lens occurrence"].filter(Boolean).join(" · ");
    const attr = { title, "aria-label": title };
    const el = expandable
      ? group.createEl("button", { attr: { ...attr, "aria-expanded": String(expanded), type: "button" } })
      : group.createSpan({ attr: { ...attr, role: badge.writable ? "button" : "img", tabindex: "0" } });
    el.dataset.definitionId = def.definitionId;
    renderLinkTypeBadgeIcon(el.createSpan(), getLinkTypeBadgeIconKind(def), def.linkTypeIcon, getIcon);
    el.createSpan({ text: (expandable ? expanded ? "▾ " : "▸ " : "") + name + (empty ? " (empty)" : "") });
    el.onfocus = () => {
      this.detail.textContent = title;
      if (el.offsetLeft < group.scrollLeft) group.scrollLeft = el.offsetLeft;
      else if (el.offsetLeft + el.offsetWidth > group.scrollLeft + group.clientWidth)
        group.scrollLeft = el.offsetLeft + el.offsetWidth - group.clientWidth;
    };
    el.onblur = () => { this.detail.textContent = ""; };
    let pointerHandled = false;
    el.onpointerdown = event => {
      event.stopPropagation();
      const action = badgeActivation(event);
      if (!action || !badge.destination) return;
      pointerHandled = true;
      this.cancelBadgeGesture?.();
      this.cancelBadgeGesture = beginBadgeGesture(event, el, name, e => {
        const target = el.ownerDocument.elementFromPoint(e.clientX, e.clientY);
        const anchor = target && (this.cardTargets.get(target) ?? this.anchors.get(target.getAttribute("data-occurrence") ?? ""));
        if (!anchor || anchor.element !== target || anchor.schedule !== badge.schedule) return;
        const destination = badge.destination?.(anchor.occurrence);
        if (!destination) return;
        return { ...destination, highlight: () => {
          anchor.element.addClass("ng-badge-target");
          return () => anchor.element.removeClass("ng-badge-target");
        } };
      }, () => badge.activate?.(action), () => { this.cancelBadgeGesture = undefined; });
    };
    el.onkeydown = event => {
      event.stopPropagation();
      const action = badgeActivation(event);
      if (action) badge.activate?.(action);
    };
    if (lens) (el as HTMLButtonElement).disabled = !toggle;
    el.onclick = event => {
      event.stopPropagation();
      if (pointerHandled && event.detail) return;
      const action = badgeActivation(event);
      if (action) badge.activate?.(action);
    };
    const key = JSON.stringify([occurrence, def.definitionId]);
    this.targets.set(el, badge);
    this.buttons.set(key, el);
    if (badge.drop) {
      el.ondragover = event => {
        if (!this.dropReveal || !mayDropNote(event.dataTransfer) || this.buttons.get(key) !== el
          || this.movedAt === this.point(event)) return;
        this.pointer = this.point(event);
        this.movedAt = undefined;
        event.preventDefault();
        event.stopPropagation();
        if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
        this.hover(el);
      };
      el.ondragleave = event => {
        if (this.hovered === el && !el.contains(event.relatedTarget as Node | null)) this.hover();
      };
      el.ondrop = event => {
        event.preventDefault();
        event.stopPropagation();
        const doc = el.ownerDocument;
        const accepted = this.hovered === el && this.buttons.get(key) === el
          && (!doc.elementFromPoint || el.contains(doc.elementFromPoint(event.clientX, event.clientY)));
        this.hover();
        if (accepted) badge.drop?.(event.dataTransfer);
        this.endDrop();
        if (!accepted) this.detail.textContent = "Move over the highlighted badge before releasing.";
      };
    }
    return el;
  }

  private placeMixedBadges(id: string, groupFor: (side: string, members: Badge[]) => HTMLElement, badges: Badge[], row: Row,
    from: number, to: number, afterRange: boolean, line: HTMLElement, rail: HTMLElement, bar: number) {
    const groups = ["over", "under", "left", "right", ""].flatMap(side => {
      const members = badges.filter(b => (b.definition.badgePosition ?? "") === side);
      if (!members.length) return [];
      const el = groupFor(side, members);
      return [{ side, el, size: members.length * 96 - 4 }];
    });
    const caption = (row.start === undefined) !== (row.end === undefined) ? 56 : 0;
    this.placements.set(id, (left, width) => {
      const inset = Math.min(6, width / 10);
      const limit = width - inset;
      const clamp = (x: number) => Math.max(inset, Math.min(limit, x));
      const offRight = afterRange || from - left >= width;
      const start = offRight ? limit : clamp(from - left);
      const end = offRight ? limit : clamp(to - left + caption);
      const center = (start + end) / 2;
      const upper: typeof groups = [], lower: typeof groups = [];
      const grips = syncGripState(line);
      const clearance = grips ? 23 : 8;
      let before = start - clearance, after = end + clearance;
      const outside = afterRange || from - left >= width || to + caption <= left;
      if (outside) {
        if (offRight) before = limit;
        else after = inset;
      }
      const put = (group: typeof groups[number], x: number, top: string, span: number, height = 25) => {
        group.el.style.height = height + "px";
        group.el.style.left = x + "px";
        group.el.style.top = top;
        group.el.style.width = span + "px";
      };
      for (const group of groups) {
        const { side, size } = group;
        if (side === "over") upper.push(group);
        else if (side === "under") lower.push(group);
        else if ((side === "left" || (!side && after + size > limit)) && before - size >= inset) {
          put(group, before - size, "calc(var(--center-y) - 12.5px)", size);
          before -= size + 4;
        } else if (side !== "left" && after + size <= limit) {
          put(group, after, "calc(var(--center-y) - 12.5px)", size);
          after += size + 4;
        } else {
          const lane = upper.length && !lower.length ? upper : lower;
          if (side === "left") lane.unshift(group);
          else lane.push(group);
        }
      }
      // Keep side groups attached. When the entire row falls back to one
      // lane the rail itself scrolls, so focus and drag ownership survive pan.
      let sharedOffset: number | undefined;
      const fit = (lane: typeof groups, above: boolean) => {
        if (!lane.length) return 0;
        const gap = Math.min(4, width / 12);
        const total = lane.reduce((sum, group) => sum + group.size + gap, -gap);
        const crowded = total > limit - inset;
        const shared = crowded && lane.length === groups.length && lane.length > 1;
        const height = crowded ? 42 : 25; // 25px controls plus a 17px system scrollbar.
        const top = above
          ? "calc(var(--center-y) - var(--half) - " + ((grips ? 24 : 4) + height) + "px)"
          : "calc(var(--center-y) + var(--half) + 4px)";
        if (shared) {
          const half = Math.max(9, bar / 2);
          sharedOffset = above ? -half - (grips ? 24 : 4) - height / 2 : half + 4 + height / 2;
        }
        const available = limit - inset - gap * (lane.length - 1);
        let x = Math.max(inset, Math.min(limit - total, center - total / 2));
        for (const group of lane) {
          const span = shared || !crowded ? group.size : Math.min(group.size, available / lane.length);
          put(group, x, shared ? "0px" : top, span, height);
          x += span + gap;
        }
        return height + 4;
      };
      const over = fit(upper, true), under = fit(lower, false);
      const side = upper.length + lower.length < groups.length;
      const space = rowSpace(bar, grips, side, over, under);
      if (sharedOffset !== undefined) {
        const entering = !rail.style.transform;
        rail.addClass("ngt-scroll-strip");
        if (entering) {
          const focused = rail.ownerDocument.activeElement;
          const group = groups.find(g => focused && g.el.contains(focused));
          if (group && focused) {
            const index = Array.from(group.el.children).indexOf(focused);
            rail.scrollLeft = Math.max(0, parseFloat(group.el.style.left) + index * 96 - inset);
          }
        }
        rail.style.transform = "translateY(" + (space.shift + sharedOffset) + "px)";
      } else if (rail.style.transform) {
        rail.removeClass("ngt-scroll-strip");
        rail.style.removeProperty("transform");
        rail.scrollLeft = 0;
      }
      const minHeight = "max(var(--ngt-row), " + space.height + "px)";
      const shift = space.shift + "px";
      if (line.style.minHeight !== minHeight || line.dataset.centerShift !== shift) {
        line.style.minHeight = minHeight;
        line.dataset.centerShift = shift;
        line.style.setProperty("--center-y", "calc(50% + " + shift + ")");
        this.geometryChanged = true;
      }
    });
  }

  private render(rowAnchor?: { id: string; offset: number }) {
    this.cancelLink?.();
    this.cancelBadgeGesture?.();
    const sc = this.scroll;
    if (!sc.clientWidth) return;
    const layout = this.measureLayout();
    this.sizeKey = layout.key;
    this.labelWidth = layout.width;
    const focusedDisclosure = [...this.disclosures].find(([, el]) => el === sc.ownerDocument.activeElement)?.[0];
    const focusedHeadingLink = [...this.headingLinks].find(([, el]) => el === sc.ownerDocument.activeElement)?.[0];
    this.disclosures.clear();
    this.headingLinks.clear();
    this.containing.clear();
    this.folded.clear();
    const focusedFeedback = [...this.feedback].find(([, el]) => el === sc.ownerDocument.activeElement)?.[0];
    this.feedback.clear();
    const focusedLink = [...this.links].find(([, el]) => el === sc.ownerDocument.activeElement)?.[0];
    this.links.clear();
    const focused = [...this.buttons].find(([, el]) => el === sc.ownerDocument.activeElement)?.[0];
    this.buttons.clear();
    this.detail.textContent = "";
    this.groupHint.textContent = "";
    this.placements.clear();
    this.graphCards.clear();
    this.rails = [];
    if (this.dropReveal) this.movedAt = this.pointer;
    this.hover();
    this.redrawConnections = undefined;
    this.references = [];
    this.handles?.reset();
    sc.empty();
    this.labels.clear();
    this.axis = undefined;
    this.zoom.disabled = !this.rows.length && !this.boundaries.length;
    const warnings = (this.rows as Row[] & { warnings?: string[] }).warnings;
    const active = this.activeRules();
    const inactive = (this.grouping ?? []).filter(rule => !active.includes(rule))
      .map(rule => "Inactive Group level " + rule.by.slice(6) + ". Activate it in Project options or replace it in Grouping.");
    this.warning.title = this.warning.textContent = [...inactive, ...(warnings ?? []), ...this.boundaries.flatMap(({ binding: b }) => b.issue ? [(b.pair.name || "Default") + " · " + b.issue] : [])].join(" · ");
    if (this.zoom.disabled) {
      this.selectedCards.clear();
      this.handles?.finish();
      sc.createEl("p", { text: "No top-level project members." });
      return;
    }
    const now = localWallTime();
    const scale = timeScale(this.position?.zoom ?? this.initial?.zoom);
    this.zoom.value = scale.level;
    const { lines, edges } = timelineLayout(this.rows, now, scale.rate, this.spacing, this.projectStarts());
    const times = lines.flatMap(({ row }) => [row.start, row.end]).filter((n): n is number => n !== undefined);
    for (const { binding } of this.boundaries) {
      if (binding.issue) continue;
      for (const side of sides) {
        const date = binding[side].date;
        if (date) times.push(boundaryTime(date, side));
      }
    }
    const first = times.length ? times.reduce((a,b) => Math.min(a,b)) : now;
    const last = times.reduce((a,b) => Math.max(a,b), first);
    const width = this.width;
    const offset = width / 2;
    const { time, top } = this.initial ?? {};
    this.position ??= {
      zoom: scale.level,
      time: typeof time === "number" && time >= FIRST_TIME && time <= LAST_TIME
        ? time : Math.min((first + last) / 2, first + offset * 0.7 / scale.rate),
      top: typeof top === "number" && Number.isFinite(top) && top >= 0 ? top : 0
    };
    const anchor = { time: this.position.time, offset };
    const ranges = lines.map(l => l.range);
    const leftmost = ranges.reduce((x, r) => Math.min(x, r?.start ?? x), first);
    const rightmost = ranges.reduce((x, r) => Math.max(x, r?.end ?? x), last);
    const preferred = normalTimelineRange({
      start: Math.min(leftmost, anchor.time - width / scale.rate),
      end: Math.max(rightmost, anchor.time + width / scale.rate)
    }, scale, width);
    const { start, end } = navigateTimelineWindow(preferred, anchor, scale, width);
    this.axis = { start, end, scale };
    const x = (time: number) => (time - start) * scale.rate;
    const labelWidth = this.labelWidth;
    const sheet = sc.createDiv("ngt-sheet");
    this.gestures?.reset(this.rows[0]?.membership?.owner.path);
    this.gestures?.bind(sheet);
    sheet.style.setProperty("--ngt-label", labelWidth + "px");
    for (const [key, value] of Object.entries(layout.sizes)) sheet.style.setProperty("--ngt-" + key, value + "px");
    sheet.style.width = labelWidth + x(end) + "px";
    const header = this.sticky = sheet.createDiv("ngt-header");
    header.createDiv({ cls: "ngt-name", text: "Members (" + this.rows.filter(row => !row.depth).length + ")" });
    const grid = sheet.createDiv("ngt-grid");
    this.ruler = new TimelineRuler(header.createDiv("ngt-axis"), grid);
    if (now >= start && now < end) sheet.createDiv("ngt-now").style.left = labelWidth + x(now) + "px";
    // Strips scroll with rows. Only the 62px ruler obscures the viewport.
    for (const { binding, file, project } of this.boundaries) {
      const strip = sheet.createDiv("ngt-project");
      const name = strip.createDiv("ngt-name");
      name.title = binding.pair.name || "Default";
      name.createDiv({ text: name.title });
      if (binding.issue || (!binding.start.date && !binding.end.date)) {
        const hint = binding.issue || "Properties · " + binding.start.key + " / " + binding.end.key;
        name.createDiv({ text: hint });
        name.title += " · " + hint;
        continue;
      }
      for (const side of sides) {
        const date = binding[side].date;
        if (!date) continue;
        const origin = boundaryTime(date, side);
        if (origin < start || origin > end) continue;
        const gridX = labelWidth + x(origin);
        const guide = sheet.createDiv("ngt-project-guide");
        guide.dataset.side = side;
        guide.style.left = gridX + "px";
        this.handles?.add(strip, { binding, file, path: file.path, project, side, origin, gridX,
          occurrence: "project:" + file.path }, gridX, scale);
      }
      syncGripState(strip);
    }
    if (!this.rows.length) sheet.createDiv({ cls: "ngt-project-empty", text: "No top-level project members." });
    const anchors = this.anchors;
    anchors.clear();
    this.cardTargets = new WeakMap();
    const rules = this.activeRules();
    const presentation = lensPresentation(lines, rules, new Set(this.folds[layoutKey(rules)] ?? []), this.localFolds, this.retained);
    this.displayCopies.clear();
    const groupPaths = new Map<string, string[]>();
    const siblings = new Map<string, typeof presentation.tree>();
    const index = (list: typeof presentation.tree) => {
      for (const heading of list) {
        siblings.set(heading.key, list);
        index(heading.children);
      }
    };
    index(presentation.tree);
    let dragged: string | undefined;
    const visible = new Set<string>();
    for (const member of lines) {
      const id = displayKey(member.row.occurrence ?? member.row.path, member.lane?.schedule);
      const container = presentation.hidden.get(presentation.id(member));
      const target = JSON.stringify([member.row.path, member.lane?.schedule ?? ""]);
      if (container) { this.containing.set(id, container); this.folded.add(target); }
      else visible.add(target);
    }
    for (const target of visible) this.folded.delete(target);
    const segments = lensSegments(presentation.entries);
    for (const entry of presentation.entries) {
      const segment = segments.get(entry);
      const decorate = (host: HTMLElement, sticky: HTMLElement, inset = 10) => {
        if (!segment) return;
        host.dataset.lensRun = (segment.first ? "start " : "") + (segment.last ? "end" : "");
        sticky.style.setProperty("--ngt-guide", Math.max(6, inset - 5) + "px");
        sticky.dataset.lensGuide = segment.elbow ? "branch" : "lane";
        sticky.title = [sticky.title, segment.context].filter(Boolean).join("\n");
      };
      const origin = (name: HTMLElement, row: Row) => {
        if (segment) {
          name.addClass("ngt-child-task");
          name.createSpan({ cls: "ngt-origin", text: segment.origin + " › " });
        } else if (row.via) name.createSpan({ text: row.via + " › " });
      };
      if ("heading" in entry) {
        const { heading, collapsed } = entry;
        const member = heading.members[0];
        const section = sheet.createDiv({ cls: "ngt-heading", attr: {
          role: "heading", "aria-level": String(heading.depth + 2), "data-group": heading.key
        } });
        this.gestures?.register(section, heading.key, heading.by === "Task" ? member?.row : undefined);
        const peers = siblings.get(heading.key) ?? [];
        if (peers.length > 1) {
          section.draggable = true;
          section.ondragstart = event => {
            if ((event.target as HTMLElement).closest("a")) return;
            dragged = heading.key;
            event.dataTransfer?.setData("application/x-nosygraph-heading", heading.key);
            event.stopPropagation();
          };
          section.ondragend = () => { dragged = undefined; };
          section.ondragover = event => {
            if (!dragged || siblings.get(dragged) !== peers) return;
            event.preventDefault();
            event.stopPropagation();
          };
          section.ondrop = event => {
            if (!dragged) return;
            event.preventDefault();
            event.stopPropagation();
            const grouping = reorder(this.grouping ?? [], peers, dragged, heading.key);
            dragged = undefined;
            if (!grouping || this.disclosures.get(heading.key) !== disclosure) return;
            this.handles?.disarm();
            this.applyGrouping(grouping);
            this.save({ grouping });
          };
        }
        const caption = section.createDiv("ngt-caption");
        if (heading.depth) caption.style.paddingLeft = Math.min(labelWidth / 3, 10 + heading.depth * layout.sizes.indent) + "px";
        if (heading.depth) caption.addClass("ngt-inner");
        const disclosure = caption.createEl("button", { cls: "ngt-disclosure", text: collapsed ? "▸" : "▾", attr: {
          type: "button", "aria-label": (collapsed ? "Expand " : "Collapse ") + heading.by + " " + heading.text,
          "aria-expanded": String(!collapsed)
        } });
        this.disclosures.set(heading.key, disclosure);
        disclosure.onclick = event => {
          event.stopPropagation();
          const legacy = presentation.legacyKeys.get(heading.key);
          if (peers.length || legacy) this.changeFolds(!collapsed, legacy ?? heading.key);
          else {
            if (collapsed) this.localFolds.delete(heading.key);
            else this.localFolds.add(heading.key);
            this.handles?.disarm();
            this.update(this.rows);
            this.disclosures.get(heading.key)?.focus({ preventScroll: true });
          }
        };
        const name = caption.createDiv();
        if (heading.by === "Task") {
          const { row } = member;
          caption.style.paddingLeft = Math.min(labelWidth / 3, 10 + ((row.depth ?? 0) + heading.depth) * layout.sizes.indent) + "px";
          decorate(section, caption, parseFloat(caption.style.paddingLeft));
          origin(name, row);
          if (row.file && this.bindLink) {
            const link = name.createEl("a", { cls: "internal-link", text: row.path.replace(/\.md$/i, ""),
              attr: { href: "#", "data-href": row.file.path, draggable: "true" } });
            if (segment) link.setAttribute("aria-label", row.path + " · " + segment.context);
            this.headingLinks.set(heading.key, link);
            this.bindLink(link, row.file, () => this.headingLinks.get(heading.key) === link);
          } else name.createSpan({ text: heading.text });
        } else if (heading.group) {
          name.textContent = heading.text;
          name.title = heading.group.id;
          if (heading.group.missing) name.addClass("is-unresolved");
          if (heading.group.color) name.style.color = heading.group.color;
        } else { name.textContent = heading.text; name.title = member.lane?.schedule ?? heading.text; }
        caption.createSpan({ cls: "ngt-group-count", text: String(heading.members.length),
          attr: { "aria-label": heading.members.length + " descendant lanes" } });
        if (collapsed) for (const summary of groupSummaries(heading.members)) {
          const summaryRow = sheet.createDiv("ngt-fold-summary");
          const label = summaryRow.createDiv("ngt-summary-label");
          const times = summary.start === undefined ? "Undated / unavailable" : describeTime(summary.start) +
            (summary.end === summary.start ? " · Point" : " – " + describeTime(summary.end!));
          const description = summary.name + " · " + times + (summary.undated ? " · " + summary.undated + " undated / unavailable" : "") +
            (summary.warnings.length ? " · ⚠ " + [...new Set(summary.warnings)].join(" · ") : "") + " · Read only";
          label.textContent = summary.name + (summary.warnings.length ? " ⚠" : "") + (summary.start === undefined ? " · Undated / unavailable" : "");
          label.title = description;
          summaryRow.setAttribute("role", "img");
          summaryRow.setAttribute("aria-label", description);
          summaryRow.title = description;
          if (summary.start !== undefined && summary.end !== undefined && summary.end >= start && summary.start <= end) {
            const point = summary.start === summary.end;
            const mark = summaryRow.createDiv(point ? "ngt-summary-point" : "ngt-summary-range");
            mark.style.left = labelWidth + x(Math.max(start, summary.start)) + "px";
            if (!point) mark.style.width = Math.max(2, x(Math.min(end, summary.end)) - x(Math.max(start, summary.start))) + "px";
          }
        }
        continue;
      }
      const { row, lane, range } = entry.line;
      const graph = presentation.graphs.get(entry);
      if (graph) {
        const host = sheet.createDiv("ng-lens-graph");
        const nodes = graph.filter(l => l.first).map(l => l.source);
        host.createEl("strong", { text: (row.branch?.[row.branch.length - 1]?.file.basename ?? "") + " › " + row.via });
        const stage = host.createDiv();
        stage.onclick = event => {
          if (event.target !== stage && event.target !== svg) return;
          this.selectedCards.clear();
          this.refreshGraphCards();
        };
        const radius = nodes.length < 2 ? 0 : Math.max(100, nodes.length * 29);
        stage.style.width = 2 * radius + 180 + "px";
        stage.style.height = 2 * radius + 86 + "px";
        const points = nodes.map((_, i) => ({ x: radius + 90 + radius * Math.cos(i * 2 * Math.PI / nodes.length),
          y: radius + 43 + radius * Math.sin(i * 2 * Math.PI / nodes.length) }));
        const svg = stage.createSvg("svg", { attr: { width: "100%", height: "100%" } });
        nodes.forEach((node, i) => {
          for (const edge of node.connections ?? []) {
            const from = points[nodes.findIndex(n => n.occurrence === edge.source)];
            if (from) svg.createSvg("line", { attr: { x1: from.x, y1: from.y, x2: points[i].x, y2: points[i].y,
              stroke: edge.color ?? "var(--text-muted)", "stroke-width": edge.thickness ?? 2 } });
          }
          const card = stage.createDiv();
          card.style.left = points[i].x + "px";
          card.style.top = points[i].y + "px";
          const link = card.createEl("a", { text: node.file?.basename ?? node.path, cls: "internal-link" });
          if (node.nodeStyle?.color) link.style.color = node.nodeStyle.color;
          if (node.nodeStyle?.icon) link.textContent = node.nodeStyle.icon + " " + link.textContent;
          if (node.file) this.bindLink?.(link, node.file, () => host.isConnected);
          const occurrence = node.occurrence ?? node.path;
          const schedule = node.badges?.[0]?.schedule;
          const id = JSON.stringify([displayKey(occurrence, schedule), entry.line.placement, i]);
          this.cardTargets.set(card, { occurrence, schedule, path: node.path, element: card });
          this.bindGraphCard(card, node, id);
        });
      }
      if (row.lensView === "graph") continue;
      const line = sheet.createDiv("ngt-row");
      if ((row.lanes?.length ?? 0) > 1) line.addClass("ngt-multi");
      const occurrence = row.occurrence ?? row.path;
      const original = displayKey(occurrence, lane?.schedule);
      const id = entry.line.placement ? JSON.stringify([original, entry.line.placement]) : original;
      if (entry.line.placement) {
        this.gestures?.register(line, entry.line.placement, row);
        const path = JSON.parse(entry.line.placement) as string[];
        groupPaths.set(id, path.filter((_,i) => i % 2 && path[i-1].startsWith("Group:")));
      }
      const copies = this.displayCopies.get(original) ?? [];
      copies.push(id);
      this.displayCopies.set(original, copies);
      this.localRows.set(line, row);
      this.labels.set(id, { line, path: row.path, original });
      const label = line.createDiv("ngt-name");
      label.title = row.path + "\n" + row.label;
      if (row.depth) {
        label.title += "\n" + row.via + " · " + row.properties?.join(", ");
      }
      const name = label.createDiv();
      name.style.paddingLeft = Math.min(labelWidth / 3, 10 + (row.depth ?? 0) * layout.sizes.indent) + "px";
      decorate(line, label, parseFloat(name.style.paddingLeft));
      if (lane?.binding) label.title += "\n" + [lane.binding.start.key, lane.binding.end.key].filter(Boolean).join(" → ");
      if (lane?.summary) label.title += "\nDerived from children (read only)\n" + (lane.explanation ?? lane.summary);
      if (lane?.name) label.title = lane.name + "\n" + label.title;
      if (row.groupWarning) label.title += "\n" + row.groupWarning;
      if (lane?.preview) label.title += "\n" + lane.preview.details;
      const waiting = lane?.summary && row.start === undefined && row.end === undefined;
      if (waiting && !row.label.includes("Waiting for children")) label.title += "\nWaiting for children";
      if (row.warning || row.groupWarning || lane?.preview?.warning || waiting) {
        const status = name.createSpan({ cls: "ngt-warning", text: waiting ? "⌛ " : "⚠ " });
        status.setAttribute("aria-hidden", "true");
        if (row.groupWarning) status.addClass("is-unresolved");
      }
      origin(name, row);
      const text = row.path.replace(/\.md$/i, "");
      let control: HTMLElement;
      if (row.file && this.bindLink) {
        const link = name.createEl("a", { cls: "internal-link", text,
          attr: { href: "#", "data-href": row.file.path, draggable: "true" } });
        this.links.set(id, link);
        this.bindLink(link, row.file, () => this.links.get(id) === link);
        control = link;
      } else {
        control = name.createSpan({ text });
        control.tabIndex = 0;
        this.feedback.set(id, control);
      }
      control.title = label.title;
      control.setAttribute("aria-label", label.title);
      control.onfocus = () => {
        const bounds = this.root.getBoundingClientRect();
        this.groupHint.classList.toggle("is-above", control.getBoundingClientRect().top > bounds.top + bounds.height / 2);
        this.groupHint.textContent = label.title;
        this.groupHint.scrollTop = 0;
      };
      control.onblur = () => { this.groupHint.textContent = ""; };

      const visible = range && range.end >= start && range.start <= end;
      const node = range?.kind === "node";
      const from = visible ? x(Math.max(start, range.start)) - (node ? 8 : 0) : -Infinity;
      const to = visible ? Math.max(from + (node ? 16 : 4), x(Math.min(end, range.end))) : -Infinity;
      const afterRange = !!range && range.start > end;
      if (row.badges?.length) {
        const rail = line.createDiv("ngt-badge-rail");
        // Keep surviving controls attached so focus and pointer ownership survive reveal.
        const groups = new Map<string, HTMLElement>();
        const controls = new Map<Badge, HTMLElement>();
        const groupFor = (side: string, members: Badge[]) => {
          const group = groups.get(side) ?? rail.createDiv("ngt-badges");
          groups.set(side, group);
          for (const [index, badge] of members.entries()) {
            if (controls.has(badge)) continue;
            const el = this.addBadge(group, badge, id, row.path);
            controls.set(badge, el);
            if (group.children[index] !== el) group.insertBefore(el, group.children[index]);
          }
          return group;
        };
        const drawRail = () => {
          syncGripState(line);
          const badges = entry.line.source.badges?.filter(b =>
            (b.schedule ?? entry.line.source.lanes?.[0]?.schedule ?? "") === (lane?.schedule ?? "") &&
            (!b.temporary || revealBadges(this.revealed, this.dropReveal, !!b.drop)));
          if ((badges?.length ?? 0) === controls.size && badges?.every(b => controls.has(b))) return;
          this.geometryChanged = true;
          this.placements.delete(id);
          line.style.removeProperty("min-height");
          line.style.removeProperty("--center-y");
          delete line.dataset.centerShift;
          rail.removeClass("ngt-scroll-strip");
          rail.style.removeProperty("transform");
          rail.scrollLeft = 0;
          for (const [badge, el] of controls) {
            if (badges?.includes(badge)) continue;
            this.targets.delete(el);
            this.buttons.delete(JSON.stringify([id, badge.definition.definitionId]));
            controls.delete(badge);
            el.remove();
          }
          for (const [side, group] of groups) {
            if (group.children.length) continue;
            group.remove();
            groups.delete(side);
          }
          if (!badges?.length) return;
          rail.style.width = width + "px";
          this.placeMixedBadges(id, groupFor, badges, row, from, to, afterRange, line, rail, layout.sizes.bar);
        };
        this.rails.push(drawRail);
        drawRail();
      }
      if (visible) {
        if (lane && !node && lane.snapEligible) this.references.push({ line, lane, path: row.path, occurrence });
        const zero = range.kind === "bar" && range.start === range.end;
        const element = line.createDiv({ cls: node ? "ngt-undated-node" : range.kind === "marker" ? "ngt-marker" : "ngt-bar" });
        if (range.kind === "marker") element.createSpan({ cls: "ngt-marker-caption", text: range.side === "start" ? "Start" : "Finish" });
        element.title = label.title;
        if (lane?.summary) {
          element.dataset.summary = waiting ? "waiting" : "true";
          element.setAttribute("aria-label", element.title);
        }
        if (range.kind === "marker" || zero) {
          const name = zero ? (lane?.summary ? "Point summary" : "Zero-hour bar") : range.side === "start" ? "Start milestone" : "Finish milestone";
          element.title += "\n" + name + " at " + describeTime(range.start);
          element.setAttribute("aria-label", element.title);
          if (range.kind === "marker" && range.side) element.dataset.milestone = range.side;
          if (zero) element.dataset.zero = "true";
        }
        element.dataset.occurrence = id;
        element.dataset.path = row.path;
        element.dataset.schedule = lane?.schedule ?? "";
        const binding = lane?.binding;
        const schedule = lane?.schedule;
        const file = row.file;
        const current = () => this.labels.get(id)?.line === line && line.isConnected !== false;
        const pair = range.kind === "bar" && file && this.handles && !lane?.summary && binding &&
          !binding.issue && binding.start.date && binding.end.date && binding.start.key.toLowerCase() !== binding.end.key.toLowerCase()
          ? sides.map(side => ({ file, path: row.path, occurrence, binding, side, wholeBar: true, gridX: labelWidth + x(range[side]), origin: range[side] })) : undefined;
        if (pair) element.dataset.moveBar = "true";
        if (file && this.bindLink) this.bindLink(element, file, current, true);
        if (file && (pair || this.bindLink)) {
          const nativePress = element.onpointerdown;
          element.onpointerdown = event => {
            if (this.handles?.movingBar || this.cancelLink) return;
            if (!pair) {
              this.startLink(event, element, occurrence, schedule);
              if (!this.cancelLink) nativePress?.call(element, event);
              return;
            }
            if (!current() || event.button || event.defaultPrevented || blockedShortcut(event) ||
                shortcutPopup(element.ownerDocument)) return;
            this.cancelBadgeGesture?.();
            const key = this.dates?.settings?.().freezeGraphKey ?? defaultFreeze;
            this.handles?.moveBar(event, scale, {
              pair, element, linking: key === defaultFreeze ? event.altKey : this.frozen,
              targets: this.localTargets(element, occurrence, schedule),
              current: () => current() && lane?.schedule === schedule && lane?.binding === binding && file.path === row.path,
              valid: e => {
                const hit = element.ownerDocument.elementFromPoint(e.clientX, e.clientY);
                return hit?.closest(".ngt-lane,.ngt-row") === line &&
                  !hit.closest(".ngt-name,.ngt-badges,.ngt-edge-hit,[data-definition-id],button,a");
              },
              redraw: () => this.redrawConnections?.()
            });
          };
          element.title += pair ? "\nDrag to move · Hold Freeze to link · Release Freeze to resume moving" : "\nDrag onto another note’s badge to toggle a connection";
        }
        element.style.left = labelWidth + from + (node ? 8 : zero ? -2 : 0) + "px";
        if (range.kind === "bar") element.style.width = to - from + "px";
        anchors.set(id, { occurrence, schedule: lane?.schedule, path: row.path, element });
      }
      if (range && lane?.binding && row.file && this.handles) {
        const narrow = x(range.end) - x(range.start) < 20;
        for (const side of sides) {
          const time = range[side];
          const shift = narrow ? (side === "start" ? -10 : 10) : 0;
          const left = time < start || time > end ? undefined : labelWidth + x(time) + shift;
          this.handles.add(line, { path: row.path, file: row.file, occurrence, side,
            gridX: labelWidth + x(time), origin: Math.round(time), binding: lane.binding }, left, scale, id);
        }
      }
      syncGripState(line);
    }
    if (edges.length) {
      const placed = placedEdges(edges, this.displayCopies, groupPaths);
      this.redrawConnections = connectionLayer(sheet, labelWidth, anchors, placed);
      this.geometryChanged = true;
    }
    this.highlight(this.active);
    sc.scrollLeft = scrollLeftFor(this.axis, anchor);
    this.measure();
    this.draw();
    const line = rowAnchor && this.labels.get(rowAnchor.id)?.line;
    sc.scrollTop = line && rowAnchor ? line.offsetTop - rowAnchor.offset : this.position.top;
    this.position.top = sc.scrollTop;
    this.measure();
    this.handles?.finish();
    if (focusedDisclosure) (this.disclosures.get(focusedDisclosure) ?? sc).focus({ preventScroll: true });
    else if (focusedHeadingLink) (this.headingLinks.get(focusedHeadingLink) ?? sc).focus({ preventScroll: true });
    else if (focusedFeedback) (this.feedback.get(focusedFeedback) ?? sc).focus({ preventScroll: true });
    else if (focusedLink) (this.links.get(focusedLink) ?? sc).focus({ preventScroll: true });
    else if (focused) (this.buttons.get(focused) ?? sc).focus({ preventScroll: true });
    for (const id of this.selectedCards) if (!this.graphCards.has(id)) this.selectedCards.delete(id);
  }
}
