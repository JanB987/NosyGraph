import type { BadgeDestination } from "../BadgeCommands";
import { action, blockedShortcut, defaultFreeze, shortcutPopup, mapping, modes, type Action, type EditSettings } from "./EditAction";
import type { EditPlan } from "./EditPlan";
import { Menu, Notice, type Scope } from "obsidian";
import { movement, translate, type Endpoint, type Snap, proposal, sides, type Grip, type Change } from "./DateChanges";
import type { TimeScale } from "./time-scale";
import { dateLines, DateReadout } from "./DateReadout";

type BarTarget = BadgeDestination & { button: HTMLElement; name: string };

interface BarMove {
  linking: boolean;
  targets: { hit(event: PointerEvent): BarTarget | undefined; clear(): void };
  current(): boolean;
  pair: Grip[];
  element: HTMLElement;
  valid: (event: PointerEvent) => boolean;
  redraw: () => void;
}

export interface DateHost {
  scope?: Scope;
  activate(): void;
  active(): boolean;
  settings?(): EditSettings;
  preview?(changes: Change[], choice: Action): EditPlan;
  folded?(path: string, schedule: string): boolean;
  save(changes: Change[], plan?: EditPlan): Promise<void>;
}

function id(g: Grip) {
  return JSON.stringify([g.occurrence, g.binding.mapping, g.side,
    ...(g.project ? [g.project, g.binding.start.raw, g.binding.end.raw] : [])]);
}

function stop(event: Event) {
  event.preventDefault();
  event.stopPropagation();
}

export class DateHandles {
  private selected = new Set<string>();
  private grips = new Map<string, Grip>();
  private buttons = new Map<string, HTMLButtonElement>();
  // One editable grip per occurrence and field, with any number of visible controls.
  private controls = new Map<string, { key: string; button: HTMLButtonElement }>();
  private pending = false;
  private dialog?: HTMLDialogElement;
  private cancel?: () => void;
  private status: HTMLElement;
  private slot: HTMLElement;
  private focus?: string;

  constructor(private sc: HTMLElement, tools: HTMLElement, private host: DateHost,
    private endpoints?: (lead: Grip, group: Grip[]) => Endpoint[], private onGrip?: () => void) {
    // Size the flex item from the configured help even while feedback floats over the lanes.
    this.slot = tools.createSpan("ngt-selection-slot");
    this.status = this.slot.createSpan({ cls: "ngt-selection", attr: { "aria-live": "polite" } });
    const doc = sc.ownerDocument;
    const scope = host.scope;
    if (scope) {
      const handler = scope.register([], "Delete", this.onKey);
      this.unregister = () => scope.unregister(handler);
    }
    doc.addEventListener?.("pointerdown", this.trackFocus, true);
    doc.addEventListener?.("focusin", this.trackFocus, true);
    doc.defaultView?.addEventListener?.("keydown", this.onKey, true);
    doc.defaultView?.addEventListener?.("keyup", this.up, true);
    doc.defaultView?.addEventListener?.("blur", this.blur);
    sc.addEventListener("keydown", this.onKey, true);
    sc.addEventListener("pointerdown", event => {
      if (event.button || this.pending || this.cancel) return;
      const target = event.target as HTMLElement;
      if (!target.closest(".ngt-sheet") || target.closest(".ngt-name,.ngt-header,.ngt-heading,.ngt-fold-summary,.ngt-badges,.ngt-edge-hit,[data-occurrence],button,a")) return;
      if (event.altKey && !target.closest(".ngt-project")) this.begin(event, undefined, undefined, target.closest<HTMLElement>(".ngt-sheet")!);
      else this.select([]);
    });
  }

  private held = new Set<string>();
  layoutChanged?: () => void;
  private redraw?: () => void;
  private choice = (project = !this.movingBar && this.group().some(g => g?.project)): Action => project ? { mode: "edit", exact: false } : action(this.host.settings?.() ?? {}, this.held);
  private blur = () => this.disarm();
  private up = (event: KeyboardEvent) => {
    if (this.held.delete(event.key.toLowerCase())) this.changed();
  };
  private changed() {
    if (this.linking || (this.movingBar && !this.redraw)) return;
    if (this.redraw) this.redraw();
    else {
      try {
        const { mode, exact } = this.choice();
        this.feedback((mode === "schedule" ? "Schedule preference" : modes[mode]) + (exact ? " · Exact alignment" : ""));
      } catch (e) { this.feedback(String(e)); }
    }
  }

  private armed = false;
  private unregister?: () => void;

  private ownsFocus(target: EventTarget | null) {
    return target === this.sc || [...this.controls.values()].some(({ button }) => button === target);
  }

  private workspaceTarget(target: EventTarget | null) {
    const doc = this.sc.ownerDocument;
    return target === doc.body || target === doc || target === doc.documentElement || target === doc.defaultView ||
      target === this.sc.parentElement || target === this.sc.closest(".workspace-leaf-content");
  }

  private trackFocus = (event: Event) => {
    if (event.type === "focusin" && this.workspaceTarget(event.target)) return;
    if (event.type === "pointerdown" && !this.cancel && (event.target as HTMLElement)?.dataset?.moveBar &&
        this.sc.contains(event.target as Node)) return;
    this.armed = this.ownsFocus(event.target);
    if (!this.armed && !this.dialog) this.disarm();
    else if (this.dialog && event.type === "focusin" && !this.dialog.contains(event.target as Node)) this.disarm();
  };

  private feedback(message: string) {
    this.status.textContent = this.selected.size + " selected · " + message;
  }

  private onKey = (event: KeyboardEvent) => {
    const key = event.key?.toLowerCase();
    const settings = mapping(this.host.settings?.() ?? {});
    if ((settings.keys.includes(key) && !settings.problem) || (key && key === settings.free)) {
      const doc = this.sc.ownerDocument;
      // A movement key can precede the first body press in the active pane.
      const eligible = (t: EventTarget | null) => this.ownsFocus(t) || this.workspaceTarget(t);
      if (!this.dialog && !this.pending && this.host.active() && !event.repeat && !event.isComposing &&
          !event.defaultPrevented && !blockedShortcut(event) &&
          (!event.altKey || (this.linking && (this.host.settings?.().freezeGraphKey ?? defaultFreeze) === defaultFreeze)) &&
          eligible(event.target) && eligible(doc.activeElement) && !this.held.has(key) &&
          !shortcutPopup(doc)) {
        this.held.add(key);
        this.changed();
      }
      return;
    }
    const escape = event.key === "Escape";
    if (!escape && event.key !== "Delete" && event.key !== "Del" && event.code !== "Delete") return;
    if (event.isComposing || event.repeat || this.dialog || (!this.selected.size && !this.cancel)) return;
    if (!escape) {
      const focused = this.sc.ownerDocument.activeElement;
      const owner = this.group().find(g => g?.project);
      if (owner && (!this.armed || focused !== this.buttons.get(id(owner)))) return;
      if (!owner && (focused as HTMLElement | null)?.dataset?.project) return;
    }
    if (!escape && (event.ctrlKey || event.metaKey || event.altKey)) return;
    const doc = this.sc.ownerDocument;
    const eligible = (target: EventTarget | null) => this.ownsFocus(target) || (this.armed && this.workspaceTarget(target));
    if (!eligible(event.target) || !eligible(doc.activeElement)) {
      if (!escape && this.armed && this.host.active()) this.feedback("Delete paused · refocus the handle");
      return;
    }
    if (!this.host.active()) {
      if (!escape && this.armed) this.feedback("Delete paused · inactive Gantt pane");
      return;
    }
    if (event.defaultPrevented) {
      if (!escape) this.feedback("Delete handled by another shortcut");
      return;
    }
    if (shortcutPopup(doc)) {
      if (!escape) this.feedback("Delete paused · menu or dialog open");
      return;
    }
    stop(event);
    if (escape) {
      this.held.clear();
      if (this.cancel) this.cancel();
      else this.select([]);
    } else if (this.pending || this.cancel) {
      this.feedback(this.pending ? "Delete paused · saving" : "Delete paused · finish the drag");
    } else {
      this.clearDates();
    }
    return false;
  };

  disarm() {
    this.armed = false;
    this.held.clear();
    this.dialog?.close();
    this.cancel?.();
  }

  reset() {
    this.held.clear();
    this.dialog?.close();
    this.cancel?.();
    this.focus = [...this.controls].find(([, b]) => b.button === this.sc.ownerDocument.activeElement)?.[0];
    this.buttons.clear();
    this.controls.clear();
    this.grips.clear();
  }

  destroy() {
    this.unregister?.();
    const doc = this.sc.ownerDocument;
    doc.removeEventListener?.("pointerdown", this.trackFocus, true);
    doc.removeEventListener?.("focusin", this.trackFocus, true);
    doc.defaultView?.removeEventListener?.("keydown", this.onKey, true);
    doc.defaultView?.removeEventListener?.("keyup", this.up, true);
    doc.defaultView?.removeEventListener?.("blur", this.blur);
    this.sc.removeEventListener("keydown", this.onKey, true);
    this.reset();
  }

  finish() {
    this.select([...this.selected].filter(key => this.grips.has(key)));
    if (this.focus) (this.controls.get(this.focus)?.button ?? this.sc).focus({ preventScroll: true });
  }

  refreshHelp() {
    const help = mapping(this.host.settings?.() ?? {}).description;
    this.slot.dataset.help = help;
    if (!this.selected.size && !this.cancel) this.status.textContent = help;
  }

  private select(keys: string[]) {
    this.selected = new Set(keys);
    for (const { key, button } of this.controls.values()) button.setAttribute("aria-pressed", String(this.selected.has(key)));
    if (!this.selected.size) this.refreshHelp();
    else {
      const populated = this.group().filter(g => g.binding[g.side].date).length;
      this.feedback(populated ? "Del to clear " + populated : "Unset");
    }
  }

  private group() {
    return [...this.selected].map(key => this.grips.get(key)!);
  }

  private toggle(key: string) {
    if (this.grips.get(key)?.project || this.group().some(g => g.project)) return this.select([key]);
    const next = new Set(this.selected);
    if (!next.delete(key)) next.add(key);
    this.select([...next]);
  }

  add(line: HTMLElement, grip: Grip, left: number | undefined, scale: TimeScale, placement = "") {
    const { binding, side } = grip, field = binding[side], key = id(grip);
    if (!binding.issue) {
      grip = this.grips.get(key) ?? grip;
      this.grips.set(key, grip);
    }
    if (left === undefined) return;
    const label = [grip.path, binding.pair.name || "Legacy", side, field.key,
      field.date ? String(field.raw) : field.issue || "Unset", binding.issue].filter(Boolean).join(" · ");
    const button = line.createEl("button", { cls: "ngt-grip", attr: { type: "button", title: label, "aria-label": label } });
    if (grip.project) {
      button.dataset.project = "true";
      button.textContent = (side === "start" ? "Start " : "End ") + String(field.raw).replace("T", " ");
    }
    button.style.left = left + "px";
    button.dataset.side = side;
    button.dataset.filled = String(!!field.date);
    button.disabled = !!binding.issue;
    if (button.disabled) return;
    this.controls.set(JSON.stringify([key, placement]), { key, button });
    this.buttons.set(key, button);
    button.onpointerdown = event => {
      event.stopPropagation();
      if (!event.button && !this.pending && !this.cancel) {
        this.buttons.set(key, button);
        this.begin(event, grip, scale);
      }
    };
    button.onclick = event => {
      stop(event);
      if (!event.detail && !this.pending) {
        if (grip.project) {
          this.host.activate();
          button.focus({ preventScroll: true });
          this.armed = true;
        }
        this.select([key]);
      }
    };
    button.ondragstart = stop;
    button.oncontextmenu = event => {
      stop(event);
      if (this.pending || this.cancel) return;
      this.host.activate();
      button.focus({ preventScroll: true });
      if (!this.selected.has(key)) this.select([key]);
      const count = this.group().filter(g => g.binding[g.side].date).length;
      const menu = new Menu();
      if (grip.project) {
        const valid = () => this.host.active() && this.grips.get(key) === grip && this.selected.has(key) && !this.cancel && !this.dialog && !this.pending;
        menu.addItem(i => i.setTitle("Edit project " + side + "…").onClick(() => { if (valid()) this.edit(grip); }));
        menu.addItem(i => i.setTitle("Clear project " + side).onClick(() => { if (valid()) this.clearDates(); }));
      } else {
        menu.addItem(i => i.setTitle("Set date and time…").onClick(() => this.edit(grip)));
        menu.addItem(i => i.setTitle("Select both handles").onClick(() => {
          if (this.grips.get(key) === grip && this.selected.has(key)) this.select(sides.map(s => id({ ...grip, side: s })));
        }));
        menu.addItem(i => i.setTitle("Clear selected dates (" + count + ")").setDisabled(!count).onClick(() => {
          if (this.grips.get(key) === grip && this.selected.has(key)) this.clearDates(true);
        }));
      }
      if (event.clientX || event.clientY) menu.showAtMouseEvent(event);
      else {
        const rect = button.getBoundingClientRect();
        menu.showAtPosition({ x: rect.left, y: rect.bottom });
      }
    };
    button.onkeydown = event => {
      if (this.pending || this.cancel || event.repeat) return;
      if (grip.project && !this.host.active()) return;
      if (event.key === "Enter" || event.key === " ") {
        stop(event);
        if (event.key === "Enter") this.edit(grip);
        else if (event.ctrlKey || event.metaKey) this.toggle(key);
        else this.select([key]);
      }
    };
  }

  private prompt(title: string, value: string | undefined, changesFor: (text: string) => Change[], initial: Action, project = false) {
    if (this.pending || this.dialog) return;
    const dialog = this.dialog = this.sc.createEl("dialog", { cls: "ngt-editor" });
    dialog.createEl("h4", { text: title });
    const input = value === undefined ? undefined : dialog.createEl("input", { attr: {
      "aria-label": "Local date and optional time", placeholder: "Unset" } });
    if (input) {
      input.value = value ?? "";
      dialog.createEl("p", { text: "YYYY-MM-DD or YYYY-MM-DDTHH:mm[:ss] · local time" });
    }
    const movement = dialog.createEl("select", { attr: { "aria-label": "Movement" } });
    for (const [value, text] of Object.entries({ ...modes, schedule: "Schedule preference" }))
      movement.createEl("option", { text, attr: { value } });
    movement.value = initial.mode;
    const label = dialog.createEl("label", { text: "Exact alignment once " });
    const exact = label.createEl("input", { attr: { type: "checkbox" } });
    exact.checked = initial.exact;
    if (project) { movement.remove(); label.remove(); }
    const error = dialog.createDiv("ngt-warning");
    error.style.setProperty("white-space", "pre-line");
    let displayed: { changes: Change[]; plan?: EditPlan } | undefined;
    const render = () => {
      displayed = undefined;
      try {
        exact.disabled = movement.value === "edit";
        if (exact.disabled) exact.checked = false;
        const changes = changesFor(input?.value.trim().replace(" ", "T") ?? "");
        const plan = this.preview(changes, { mode: movement.value as Action["mode"], exact: exact.checked });
        error.textContent = this.describe(changes, plan);
        displayed = { changes, plan };
      } catch (e) { error.textContent = String(e); }
    };
    if (input) input.oninput = render;
    movement.onchange = exact.onchange = render;
    render();
    const submit = () => {
      if (!displayed || !dialog.open || !this.host.active()) return;
      try {
        this.commit(displayed.changes, displayed.plan);
        dialog.close();
      } catch (e) { error.textContent = String(e); }
    };
    dialog.createEl("button", { text: "Cancel" }).onclick = () => dialog.close();
    dialog.createEl("button", { text: input ? "Apply" : "Clear", cls: input ? "mod-cta" : "mod-warning" }).onclick = submit;
    dialog.onkeydown = e => {
      e.stopPropagation();
      if (input && e.key === "Enter" && !e.isComposing) { e.preventDefault(); submit(); }
    };
    dialog.onclose = () => { this.dialog = undefined; dialog.remove(); };
    this.held.clear();
    dialog.showModal();
    input?.select();
  }

  private edit(grip: Grip) {
    if (this.grips.get(id(grip)) !== grip) return;
    if (grip.project || this.group().some(g => g.project)) this.select([id(grip)]);
    let choice: Action;
    try { choice = this.choice(); } catch (e) { this.feedback(String(e)); return; }
    const field = grip.binding[grip.side];
    this.prompt(grip.path + " · " + (grip.binding.pair.name || "Legacy") + " · " + field.key,
      field.date ? String(field.raw) : "", value => [{ grip, value }], choice, !!grip.project);
  }

  private clearDates(controls = false) {
    const changes = this.group().filter(g => g.binding[g.side].date).map(grip => ({ grip, value: null }));
    const files = proposal(changes);
    const count = [...files.values()].reduce((n, fields) => n + fields.size, 0);
    try {
      const choice = this.choice();
      if (!count) this.feedback("Already unset");
      else if (count > 1 || controls || choice.mode !== "edit")
        this.prompt("Clear " + count + " properties across " + files.size + " task(s)?", undefined, () => changes, choice);
      else this.commit(changes);
    } catch (e) { this.feedback(String(e)); }
  }

  private preview(changes: Change[], choice: Action) {
    if (!proposal(changes).size || changes.some(c => c.grip.project) || choice.mode === "edit") return;
    if (!this.host.preview) throw Error("Preview unavailable");
    return this.host.preview(changes, choice);
  }

  private describe(changes: Change[], plan?: EditPlan) {
    if (!proposal(changes).size) return "No change";
    if (plan) {
      const folded = new Set(plan.fields.flatMap(field => plan.bindings.filter(item => item.path === field.path &&
        [item.binding.start.key, item.binding.end.key].includes(field.key) && this.host.folded?.(field.path, item.binding.pair.id))
        .map(item => JSON.stringify([field.path, item.binding.pair.id]))));
      return plan.description + " · " + folded.size + " folded lanes (presentation only)";
    }
    return ("Edit only · " + new Set(changes.map(c => c.grip.path)).size + " affected · 0 hidden · " + (changes.map(({ grip, value }) =>
      grip.path + " " + grip.binding[grip.side].key + " " + (value ?? "clear")).join(" · ") || "No change"));
  }

  private commit(changes: Change[], plan?: EditPlan) {
    if (plan?.problem) throw Error(plan.problem);
    if (plan && !plan.paths.length) { this.feedback("No change"); return; }
    if (this.pending || !proposal(changes).size) return;
    this.pending = true;
    const clearing = changes.every(change => change.value === null);
    if (clearing) this.feedback("Clearing…");
    void (plan ? this.host.save(changes, plan) : this.host.save(changes)).then(() => {
      if (clearing && this.selected.size) this.feedback("Cleared");
    }, e => {
      if (clearing) this.feedback("Clear failed");
      new Notice(String(e), plan ? 0 : 12000);
    })
      .finally(() => { this.pending = false; });
  }

  movingBar = false;
  draggingGrip = false;

  private linking = false;
  revalidateLink?: () => void;
  switchBar?: (held: boolean) => void;

  moveBar(event: PointerEvent, scale: TimeScale, bar: BarMove) {
    if (this.pending || this.cancel || this.dialog) return;
    this.begin(event, bar.pair[0], scale, undefined, bar);
  }

  private begin(event: PointerEvent, lead?: Grip, scale?: TimeScale, sheet?: HTMLElement, bar?: BarMove) {
    stop(event);
    this.host.activate();
    const sc = this.sc, prior = [...this.selected], key = lead && id(lead);
    const surface = key && !bar ? this.buttons.get(key)! : sc;
    surface.focus({ preventScroll: true });
    this.armed = true;
    if (event.shiftKey && !event.ctrlKey && !event.metaKey && (!event.altKey || bar?.linking)) this.held.add("shift");
    surface.setPointerCapture(event.pointerId);
    this.movingBar = !!bar;
    this.draggingGrip = !!key && !bar;
    if (this.draggingGrip) this.onGrip?.();
    const visuals = bar ? [this.status, bar.element, ...bar.pair.flatMap(g => this.buttons.get(id(g)) ?? [])] : [];
    for (const el of visuals) el.style.setProperty("pointer-events", "none");
    const x = event.clientX + sc.scrollLeft, y = event.clientY + sc.scrollTop;
    const toggle = !lead?.project && (event.ctrlKey || event.metaKey);
    if (!bar && key && !toggle && !this.selected.has(key)) this.select([key]);
    const overlay = sheet?.createSvg("svg", { cls: "ngt-marquee", attr: { "aria-hidden": "true" } });
    const box = overlay?.createSvg("rect", { attr: {
      fill: "rgba(255, 214, 102, 0.12)", stroke: "rgba(255, 214, 102, 0.9)", "stroke-width": 1, "stroke-dasharray": "6 4"
    } });
    let dragged = false;
    let displayed: { changes: Change[]; plan?: EditPlan } | undefined;
    const initialMapping = JSON.stringify(mapping(this.host.settings?.() ?? {}));
    let pointer = event;
    let readout: DateReadout | undefined;
    let displayedDx: number | undefined;
    let retained: Snap | undefined;
    const grab = x - sc.getBoundingClientRect().left - (lead?.gridX ?? 0);
    let points: Endpoint[] | undefined;
    const resolve = (dx: number) => {
      const group = bar?.pair ?? this.group();
      const free = this.held.has(mapping(this.host.settings?.() ?? {}).free);
      if (!free && lead?.gridX !== undefined) points ??= this.endpoints?.(lead, group);
      return movement(group, lead!, dx, scale!, free, retained, grab, points);
    };
    const onScroll = () => { points = undefined; if (dragged && lead && !this.linking) refresh(); };
    let destination: BarTarget | undefined;
    let unhighlight: (() => void) | undefined;
    let ghost: HTMLElement | undefined;
    let blockedAt: PointerEvent | undefined;
    const clearLink = () => {
      unhighlight?.();
      unhighlight = destination = undefined;
      ghost?.remove();
      ghost = undefined;
      bar?.targets.clear();
    };
    const restoreGeometry = () => {
      for (const el of visuals) el.style.removeProperty("translate");
      bar?.redraw();
    };
    const live = () => this.host.active() && (!bar || bar.current()) &&
      initialMapping === JSON.stringify(mapping(this.host.settings?.() ?? {})) &&
      !shortcutPopup(sc.ownerDocument) &&
      !Array.from(sc.ownerDocument.querySelectorAll(".menu .menu-item")).some(el => el.getClientRects().length);
    const linkDistance = (e: PointerEvent) => Math.hypot(e.clientX - event.clientX, e.clientY - event.clientY);
    const finish = (restore: boolean) => {
      sc.removeEventListener("scroll", onScroll);
      readout?.remove();
      this.movingBar = false;
      this.draggingGrip = false;
      this.revalidateLink = undefined;
      this.switchBar = undefined;
      this.linking = false;
      clearLink();
      for (const el of visuals) el.style.removeProperty("pointer-events");
      restoreGeometry();
      this.redraw = undefined;
      if (restore) this.held.clear();
      delete this.status.dataset.preview;
      this.layoutChanged = undefined;
      this.cancel = undefined;
      surface.onpointermove = surface.onlostpointercapture = null;
      surface.removeEventListener("pointerup", release);
      surface.removeEventListener("pointercancel", cancel);
      if (surface.hasPointerCapture(event.pointerId)) surface.releasePointerCapture(event.pointerId);
      overlay?.remove();
      this.select(restore ? prior : [...this.selected]);
      for (const { button: b } of this.controls.values()) b.style.removeProperty("translate");
    };
    const cancel = (e?: PointerEvent) => { if (!e || e.pointerId === event.pointerId) finish(true); };
    const update = (e: PointerEvent) => {
      const dx = e.clientX + sc.scrollLeft - x, dy = e.clientY + sc.scrollTop - y;
      if (bar) {
        this.status.dataset.preview = "true";
        if (!live()) return cancel();
        if (this.linking) {
          retained = undefined;
          readout?.hide();
          this.status.textContent = "Link · Drag to a badge";
          if (!ghost && linkDistance(e) < 5) return;
          ghost ??= sc.ownerDocument.body.createDiv({ cls: "ng-badge-preview", text: "Link " + lead?.path });
          ghost.style.left = e.clientX + 14 + "px";
          ghost.style.top = e.clientY + 14 + "px";
          const next = bar.targets.hit(e);
          if (destination?.button !== next?.button) {
            unhighlight?.();
            destination = next;
            unhighlight = next?.highlight();
          }
          if (destination) this.status.textContent = "Link · Drop to toggle " + destination.name;
          return;
        }
        if (blockedAt && (blockedAt.clientX !== e.clientX || blockedAt.clientY !== e.clientY)) blockedAt = undefined;
        if (blockedAt || !bar.valid(e)) {
          readout?.hide();
          restoreGeometry();
          this.status.textContent = "Move · Return to the original lane away from badges";
          return;
        }
        this.status.textContent = "Move · Drag horizontally";
      }
      if (!dragged && (bar ? Math.abs(dx) : Math.hypot(dx, dy)) < 4) return [];
      dragged = true;
      if (lead && key && scale) {
        if (!bar && !this.selected.has(key)) this.select([key]);
        const group = bar?.pair ?? this.group();
        const { delta, label, snap } = resolve(dx);
        retained = snap;
        const changes = translate(group, delta);
        const plan = this.preview(changes, this.choice(!!lead.project));
        if (plan?.problem) throw Error(plan.problem);
        if (bar) bar.element.style.setProperty("translate", delta * scale.rate + "px");
        const moving = new Set(group.map(id));
        for (const { key, button } of this.controls.values()) {
          if (moving.has(key)) button.style.setProperty("translate", delta * scale.rate + "px");
        }
        bar?.redraw();
        this.status.dataset.preview = "true";
        this.status.textContent = (bar ? "Move · " + (changes.length ? changes.map(c => c.value).join(" – ") + " · " : "") : "") +
          label + " · " + this.describe(changes, plan);
        const data = dateLines(lead, changes, plan, group.length);
        if (!data) return readout?.hide();
        if (data.requested.length) this.status.textContent += "\nRequested · " + data.requested.join(" · ");
        if (!readout) {
          readout = new DateReadout(sc, this.status, lead);
          sc.addEventListener("scroll", onScroll);
        }
        const guide = snap && lead.gridX !== undefined ? lead.gridX + (snap.time - lead.origin) * scale.rate : undefined;
        readout.show(data, pointer, label, guide);
        displayedDx = dx;
        displayed = { changes, plan };
        return changes;
      }
      if (box && sheet) {
        const left = e.clientX - Math.max(0, dx), top = e.clientY - Math.max(0, dy);
        const bounds = sheet.getBoundingClientRect();
        box.setAttribute("x", String(left - bounds.left));
        box.setAttribute("y", String(top - bounds.top));
        box.setAttribute("width", String(Math.abs(dx)));
        box.setAttribute("height", String(Math.abs(dy)));
        this.select([...this.controls.values()].flatMap(({ key: k, button: b }) => {
          if (this.grips.get(k)?.project) return [];
          const r = b.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
          return cx >= left && cx <= left + Math.abs(dx) && cy >= top && cy <= top + Math.abs(dy) ? [k] : [];
        }));
      }
      return [];
    };
    const release = (e: PointerEvent) => {
      if (e.pointerId !== event.pointerId) return;
      stop(e);
      try {
        if (!this.host.active()) throw Error("Gantt pane changed");
        if (bar && scale && lead) {
          const alt = (this.host.settings?.().freezeGraphKey ?? defaultFreeze) === defaultFreeze;
          if (!live() || e.button !== 0 || blockedShortcut(e) || (alt && !!e.altKey !== this.linking)) return cancel();
          if (!this.linking && typeof e.shiftKey === "boolean" && mapping(this.host.settings?.() ?? {}).keys.includes("shift") &&
              e.shiftKey !== this.held.has("shift")) return cancel();
          if (this.linking) {
            const target = destination;
            const hit = target && bar.targets.hit(e);
            if (!target || !hit || hit.button !== target.button || hit.id !== target.id ||
                target.button.isConnected === false || !target.current()) return cancel();
            finish(false);
            target.commit();
            return;
          }
          if (blockedAt || !dragged || !displayed?.changes.length || !bar.valid(e)) return cancel();
        }
        const dx = e.clientX + sc.scrollLeft - x;
        if (!dragged && Math.hypot(dx, e.clientY + sc.scrollTop - y) >= 4) {
          if (lead) return cancel();
          update(e);
        }
        if (dragged && lead) {
          if (!live() || !displayed || dx !== displayedDx || e.clientX !== pointer.clientX) return cancel();
          const shown = displayed.changes;
          points = undefined;
          const result = resolve(dx);
          if (result.snap?.task?.id !== retained?.task?.id || result.snap?.side !== retained?.side ||
              result.snap?.time !== retained?.time) return cancel();
          const final = translate(bar?.pair ?? this.group(), result.delta);
          if (final.length !== shown.length ||
              final.some((c, i) => c.value !== shown[i].value || c.grip !== shown[i].grip)) return cancel();
        }
        finish(false);
        surface.focus({ preventScroll: true });
        this.armed = true;
        if (dragged && displayed) this.commit(displayed.changes, displayed.plan);
        else if (dragged) return;
        else if (lead && key && event.altKey) this.edit(lead);
        else if (key && toggle) this.toggle(key);
        else this.select(key ? [key] : []);
      } catch (error) {
        cancel();
        new Notice(String(error));
      }
    };
    this.layoutChanged = onScroll;
    this.cancel = cancel;
    surface.onlostpointercapture = cancel;
    const refresh = () => {
      displayed = undefined;
      this.redraw = lead ? refresh : undefined;
      try { update(pointer); } catch (error) {
        readout?.hide();
        if (bar) { clearLink(); restoreGeometry(); }
        else for (const { button } of this.controls.values()) button.style.removeProperty("translate");
        this.status.textContent = String(error);
      }
    };
    surface.onpointermove = e => {
      if (e.pointerId !== event.pointerId) return;
      pointer = e;
      refresh();
    };
    surface.addEventListener("pointerup", release);
    surface.addEventListener("pointercancel", cancel);
    if (bar) {
      this.revalidateLink = () => {
        if (!this.linking || !destination) return;
        const hit = bar.targets.hit(pointer);
        if (hit?.button === destination.button && hit.id === destination.id && destination.current()) return;
        blockedAt = pointer;
        unhighlight?.();
        unhighlight = destination = undefined;
        this.status.textContent = "Link · Drag to a badge";
      };
      this.switchBar = held => {
        if (this.linking === held) return;
        if (!held) {
          // Removing the strip must not turn its last position into a valid date drop.
          const hit = sc.ownerDocument.elementFromPoint(pointer.clientX, pointer.clientY);
          if (destination || hit?.closest(".ngt-badges,[data-definition-id]")) blockedAt = pointer;
          clearLink();
        } else restoreGeometry();
        this.linking = held;
        refresh();
      };
      if (bar.linking) this.switchBar(true);
      else this.status.textContent = "Move · Drag horizontally";
    }
  }
}
