import { Modal, type App } from "obsidian";
import type { Task } from "./Forward";
import { review, type PreviewProject, type Review } from "./Review";
export type { PreviewProject } from "./Review";
import { describeTime, formatWallTime, HOUR, parseWallTime, scheduleEvent } from "./schedule";

function delta(value: number) {
  const magnitude = Math.abs(value);
  return (value > 0 ? "+" : value < 0 ? "−" : "") +
    (magnitude % HOUR === 0 ? magnitude / HOUR + " h" :
      magnitude % 60 === 0 ? magnitude / 60 + " min" : magnitude + " s");
}

function dates({ start, end }: Pick<Task, "start" | "end">) {
  const time = (t: number) => describeTime(t).replace(/:00$/, "");
  if (start === undefined) return end === undefined ? "Undated" : "Finish " + time(end);
  return end === undefined ? "Start " + time(start) : time(start) + " – " + time(end);
}

const rules = { resolveConflictsOnly: "Resolve conflicts only", preserveBuffer: "Preserve existing buffer",
  exactAlignment: "Exact alignment" };

export class CalculationPreview extends Modal {
  constructor(app: App, private project: PreviewProject, private milestones: boolean, private done: () => void, private apply?: (plan: Review) => void,
    private folded: (path: string, schedule: string) => boolean = () => false) {
    super(app);
  }

  private active = false;

  onClose() {
    this.active = false;
    this.contentEl.empty();
    this.done();
  }

  onOpen() {
    this.active = true;
    this.titleEl.setText("Recalculate…");
    const root = this.contentEl;
    root.createEl("p", { text: "Review changes · " + (this.milestones ? "Milestones included" : "Milestones fixed") +
      " · Date-only finishes appear at the following midnight." });
    for (const warning of this.project.warnings) root.createDiv({ text: "⚠ " + warning });
    const pairs = this.project.schedules.filter(p => p.start && p.end);
    if (!pairs.length) {
      root.createDiv({ text: "No active Schedule mappings." });
      return;
    }
    const label = (parent: HTMLElement, text: string) => parent.createDiv().createEl("label", { text: text + " " });
    const lane = label(root, "Schedule").createEl("select");
    const option = (select: HTMLSelectElement, value: string, text: string) =>
      select.createEl("option", { text, attr: { value } });
    pairs.forEach(p => option(lane, p.id, p.name || "dateStart / dateEnd"));
    const panel = root.createDiv();
    root.createEl("button", { text: "Cancel" }).onclick = () => this.close();

    let current: Review | undefined;
    const load = () => {
      panel.empty();
      const pair = pairs.find(p => p.id === lane.value) ?? pairs[0];
      const tasks = this.project.snapshot(pair);
      const movement = label(panel, "Movement").createEl("select");
      option(movement, "", "Schedule default · " + (pair.preserveDuration === false ? "Move start dates" : "Move bars"));
      option(movement, "bars", "Move bars");
      option(movement, "starts", "Move start dates");
      const exact = label(panel, "Exact alignment override").createEl("input", { type: "checkbox" });
      const source = label(panel, "Simulate blocker finish or milestone").createEl("select");
      option(source, "", "None");
      const starts = new Map<string, number>();
      const sources = new Map<string, number>();
      for (const t of tasks) {
        for (const b of t.blockers) if (!b.issue && b.end !== undefined) {
          sources.set(b.target, b.end);
          if (b.start !== undefined) starts.set(b.target, b.start);
        }
      }
      const children = new Set(tasks.flatMap(t => t.children?.map(c => c.path) ?? []));
      for (const task of tasks) {
        if (task.children?.length) sources.delete(task.path);
        else if (!task.issue && children.has(task.path)) {
          const event = scheduleEvent(task);
          if (event?.supply !== undefined) sources.set(task.path, event.supply);
          if (event?.kind === "bar") starts.set(task.path, event.receive);
        }
      }
      for (const [path, time] of sources) option(source, path, path + " · " + describeTime(time));
      const input = label(panel, "Trial time").createEl("input", { type: "datetime-local", attr: { step: "1" } });
      const clear = panel.createEl("button", { text: "Clear" });
      const output = panel.createDiv({ attr: { "aria-live": "polite" } });
      const render = () => {
        current = undefined;
        output.empty();
        const rule = exact.checked ? "exactAlignment" : pair.calculationRule ?? "resolveConflictsOnly";
        const bars = movement.value ? movement.value === "bars" : pair.preserveDuration !== false;
        const saved = sources.get(source.value);
        const time = parseWallTime(input.value)?.time;
        const task = tasks.find(t => t.path === source.value);
        if (saved !== undefined && (time === undefined || time < (starts.get(source.value) ?? -Infinity))) {
          output.createDiv({ text: "Enter a valid trial time at or after the bar start." });
          return;
        }
        const trial = saved !== undefined && time !== undefined ? { path: source.value, time } : undefined;
        const plan = review(this.project, pair, { bars, rule, milestones: this.milestones, trial }, tasks);
        const { results, fields, paths } = plan;
        const changed = results.filter(r => !r.task.children?.length && !r.simulated && (r.after.start !== r.task.start || r.after.end !== r.task.end));
        output.createEl("p", { text: [rules[rule], bars ? "Move bars" : "Move start dates",
          changed.length ? changed.length + (changed.length === 1 ? " dependent change" : " dependent changes") : "No dependent changes",
          tasks.filter(t => t.hidden).length + " hidden tasks",
          new Set(changed.filter(r => this.folded(r.task.path, pair.id)).map(r => r.task.path)).size + " affected folded lanes (presentation only)",
          results.filter(r => r.skipped || r.warnings.length).length + " with warnings or skipped"].join(" · ") });
        if (trial && saved !== undefined && !task) output.createDiv({ text: "Simulated external source · " + trial.path +
          " · " + describeTime(saved) + " → " + describeTime(trial.time) + " (" + delta(trial.time - saved) + ")" });
        if (trial) output.createDiv({ text: "Simulation only. Clear the trial source to review saved dates." });
        else {
          output.createEl("strong", { text: fields.length ? "Reviewed fields" : "No changed fields" });
          for (const f of fields) output.createDiv({ text: f.path + (f.hidden ? " (hidden)" : "") + (this.folded(f.path, pair.id) ? " (folded)" : "") +
            " / " + f.key + " : " + f.before + " → " + f.value + " · " + f.reason });
          if (plan.problem) output.createDiv({ text: plan.problem });
          if (fields.length) output.createDiv({ text: "Multi-file saves are not atomic. Check the recovery report if interrupted." });
        }
        const hidden = new Set(fields.filter(f => f.hidden).map(f => f.path)).size;
        const count = (n: number, label: string) => n + " " + label + (n === 1 ? "" : "s");
        const apply = output.createEl("button", { text: "Apply changes · " + count(paths.length, "file") +
          " · " + count(fields.length, "field") + " · " + count(hidden, "hidden file") });
        apply.disabled = !!trial || !fields.length || !!plan.problem || !this.apply;
        apply.onclick = () => {
          if (!this.active || apply.disabled || !this.apply || current !== plan) return;
          apply.disabled = true;
          this.close();
          this.apply(plan);
        };
        current = plan;
        output.createEl("h4", { text: "Calculation details, summaries and warnings" });
        for (const r of results) {
          const before = scheduleEvent(r.task)?.receive, after = scheduleEvent(r.after)?.receive;
          const shift = r.simulated && trial && saved !== undefined ? trial.time - saved :
            before !== undefined && after !== undefined ? after - before : 0;
          const row = output.createEl("section");
          row.createEl("strong", { text: (r.task.children?.length ? "Summary · " : "") + r.task.path + (r.task.hidden ? " · hidden" : "") +
            (this.folded(r.task.path, pair.id) ? " · folded (presentation only)" : "") + " · " + r.reason });
          row.createDiv({ text: dates(r.task) + (shift || r.after.end !== r.task.end ? " → " + dates(r.after) + (shift ? " (" + delta(shift) + ")" : "") : " · unchanged") });
          if (r.limits.length) {
            const old = r.original.join(", "), next = r.limits.join(", ");
            row.createDiv({ text: "Set by " + (old === next ? next : old + " → " + next) + " · saved gap " + delta(r.gap ?? 0) });
          }
          for (const warning of r.warnings) row.createDiv({ text: "⚠ " + warning });
          if (r.task.blockers.length) {
            const details = row.createEl("details");
            details.createEl("summary", { text: "Blockers" });
            for (const b of r.task.blockers) details.createDiv({ text: b.target + " via " + b.sources.join(", ") });
          }
        }
      };
      const resetTime = () => {
        const saved = sources.get(source.value);
        input.disabled = saved === undefined;
        input.value = saved === undefined ? "" : formatWallTime(saved);
        render();
      };
      clear.onclick = () => { source.value = ""; resetTime(); };
      source.onchange = resetTime;
      movement.onchange = exact.onchange = input.oninput = render;
      resetTime();
    };
    lane.onchange = load;
    load();
  }
}
