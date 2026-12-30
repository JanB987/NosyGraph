import type { Row } from "./Timeline";
import { applyDrop, planDrop, type Operation } from "./GroupDrop";

type Target = { path: string[]; scope: string; row?: Row };
function target(raw: string, row?: Row): Target {
  const parts = JSON.parse(raw) as string[];
  const lens = parts.lastIndexOf("Lens");
  const prefix = lens < 0 ? [] : parts.slice(0, lens + 2);
  const local = parts.slice(prefix.length);
  const path = local.length === 1 ? JSON.parse(local[0]) as string[] : local;
  return { path, scope: JSON.stringify(prefix), row };
}

export class GroupGestures {
  private history: Operation[] = [];
  private undo: HTMLButtonElement;
  private busy = false;
  private cancel?: () => void;
  private targets = new Map<HTMLElement, Target>();
  private project?: string;

  constructor(private root: HTMLElement, tools: HTMLElement, private status: HTMLElement,
    private disarm: () => void, private freeze: (e: PointerEvent) => boolean) {
    this.undo = tools.createEl("button", { text: "Undo group drop" });
    this.undo.hidden = true;
    this.undo.onclick = () => this.revert();
    root.addEventListener("keydown", this.key, true);
  }

  private key = (e: KeyboardEvent) => {
    if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== "z" || !this.history.length ||
      (e.target as HTMLElement).closest("input,textarea,select,[contenteditable],.cm-editor")) return;
    e.preventDefault();
    e.stopPropagation();
    this.revert();
  };

  private revert() {
    const op = this.history.at(-1);
    if (op) void this.commit(op, true);
  }

  private async commit(op: Operation, undo = false) {
    if (this.busy || !op.edits.length) return;
    this.busy = this.undo.disabled = true;
    const project = this.project;
    try {
      await applyDrop(op, undo);
      if (project !== this.project) return;
      if (undo) this.history.pop();
      else this.history.push(op);
      this.undo.hidden = !this.history.length;
      this.status.textContent = undo ? "Group drop undone" : "Membership updated";
      this.root.querySelector<HTMLElement>(".ngt-scroll")?.focus({ preventScroll: true });
    } catch (error) { this.status.textContent = String(error); }
    finally { this.busy = this.undo.disabled = false; }
  }

  destroy() {
    this.cancel?.();
    this.root.removeEventListener("keydown", this.key, true);
    this.history = [];
    this.project = undefined;
    this.targets.clear();
  }

  register(element: HTMLElement, raw: string, row?: Row) {
    this.targets.set(element, target(raw, row));
  }

  reset(project?: string) {
    this.cancel?.();
    this.targets.clear();
    if (project && this.project !== project) {
      this.project = project;
      this.history = [];
      this.undo.hidden = true;
    }
  }

  bind(sheet: HTMLElement) {
    const win = sheet.ownerDocument.defaultView!;
    const start = (e: PointerEvent | DragEvent, native: boolean) => {
      const el = e.target as HTMLElement;
      if (this.busy || (native ? !el.closest("a.internal-link") : e.button || !el.closest(".ngt-bar") ||
        el.closest("button,.ngt-badges") || this.freeze(e as PointerEvent))) return;
      const line = el.closest<HTMLElement>(".ngt-row,.ngt-heading");
      const source = line && this.targets.get(line);
      const row = source?.row;
      if (!source || !row?.membership?.linked.size || !source.path.some(k => k.startsWith("Group:"))) return;
      this.cancel?.();
      const zones: HTMLElement[] = [];
      const hint = this.root.createDiv("ngt-drop-hint");
      hint.hidden = true;
      let active = native;
      let moved = native;
      let preview: { key: string; operation: Operation } | undefined;
      const clear = () => {
        for (const node of this.targets.keys()) node.classList.remove("ngt-drop-target");
        hint.hidden = true;
        preview = undefined;
      };
      const stop = () => {
        clear();
        hint.remove();
        for (const node of zones) { this.targets.delete(node); node.remove(); }
        win.removeEventListener("pointermove", move, true);
        win.removeEventListener("pointerup", release, true);
        win.removeEventListener("pointercancel", stop);
        win.removeEventListener("dragover", move, true);
        win.removeEventListener("drop", release, true);
        win.removeEventListener("dragend", stop, true);
        win.removeEventListener("blur", stop);
        win.removeEventListener("keydown", escape, true);
        this.cancel = undefined;
      };
      const escape = (event: KeyboardEvent) => { if (event.key === "Escape") stop(); };
      const show = () => {
        for (let i = 0; i < source.path.length; i += 2) {
          const key = source.path[i];
          if (!key.startsWith("Group:") || !row.membership?.linked.has(key.slice(6))) continue;
          const path = [...source.path.slice(0,i+1), "unassigned"];
          if ([...this.targets.values()].some(t => t.scope === source.scope && JSON.stringify(t.path) === JSON.stringify(path))) continue;
          const zone = this.root.createDiv({ cls: "ngt-clear-zone", text: "Unassigned · " + key.slice(6,-3) });
          zone.style.bottom = (8 + 40 * zones.length) + "px";
          this.targets.set(zone, { scope: source.scope, path });
          zones.push(zone);
        }
      };
      const hit = (event: MouseEvent) => {
        const node = sheet.ownerDocument.elementFromPoint(event.clientX,event.clientY);
        if (!node || node.closest(".ngt-badges,[data-definition-id]")) return;
        const dest = this.targets.get(node.closest<HTMLElement>(".ngt-row,.ngt-heading,.ngt-clear-zone")!);
        if (!dest || dest.scope !== source.scope) return;
        let end = dest.path.length - 2;
        while (end >= 0 && !dest.path[end].startsWith("Group:")) end -= 2;
        if (end < 0) return;
        const path = dest.path.slice(0,end+2);
        if (path.every((v,i) => source.path[i] === v)) return;
        return path;
      };
      const move = (event: MouseEvent) => {
        if (!native && (event as PointerEvent).pointerId !== (e as PointerEvent).pointerId) return;
        if (!moved && Math.hypot(event.clientX-e.clientX,event.clientY-e.clientY) < 5) return;
        if (!moved) { moved = true; show(); }
        clear();
        if (!native && !active && this.freeze(event as PointerEvent)) return stop();
        const path = hit(event);
        if (!path) return;
        if (!active) {
          active = true;
          this.disarm();
        }
        event.preventDefault();
        event.stopPropagation();
        const add = event.ctrlKey || event.metaKey;
        try {
          const op = planDrop(row, source.path, path, add);
          preview = { key: JSON.stringify([path,add]), operation: op };
          for (const [node, t] of this.targets) if (t.scope === source.scope && path.every((v,i) => t.path[i] === v))
            node.classList.add("ngt-drop-target");
          hint.hidden = false;
          hint.textContent = (add ? "Add " : "Move ") + path.filter((_,i) => i%2).join(" › ") + " · " + op.label;
        } catch (error) { hint.hidden = false; hint.textContent = String(error); }
      };
      const release = (event: MouseEvent) => {
        if (!native && (event as PointerEvent).pointerId !== (e as PointerEvent).pointerId) return;
        const path = active && hit(event);
        const add = event.ctrlKey || event.metaKey;
        const valid = path && preview?.key === JSON.stringify([path,add]) && sheet.isConnected && preview.operation;
        stop();
        if (!valid || !path) return;
        event.preventDefault();
        event.stopPropagation();
        void this.commit(valid);
      };
      this.cancel = stop;
      win.addEventListener("blur", stop);
      win.addEventListener("keydown", escape, true);
      if (native) {
        show();
        win.addEventListener("dragover", move, true);
        win.addEventListener("drop", release, true);
        win.addEventListener("dragend", stop, true);
      } else {
        win.addEventListener("pointermove", move, true);
        win.addEventListener("pointerup", release, true);
        win.addEventListener("pointercancel", stop);
      }
    };
    sheet.addEventListener("pointerdown", e => start(e,false), true);
    sheet.addEventListener("dragstart", e => start(e,true), true);
  }
}
