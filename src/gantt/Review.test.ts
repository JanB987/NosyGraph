import { expect, it, vi } from "vitest";
import type { App, TFile } from "obsidian";
import { queueGraphDocumentMutation } from "../GraphDocumentMutationQueue";
import { saveReview } from "./ReviewedSave";
import { review } from "./Review";
import { dateBinding } from "./DateChanges";
import { boundaryTime } from "./schedule";

vi.mock("obsidian", () => ({ parseYaml: JSON.parse }));
const pair = { id: "p", name: "Plan", start: "start", end: "end" };
const options = { rule: "resolveConflictsOnly" as const, bars: true, milestones: true };
const t = (time: string) => "2027-01-11T" + time;

function fixture() {
  const files = [{ end: t("11:00") }, { Start: t("09:00"), end: t("12:00") },
    { Start: t("12:00"), end: t("15:00") }].map((data, i) => ({
    data: { ...data, actual: "other", link: "[[X]]" } as Record<string, unknown>,
    stat: { mtime: 1 }, path: "ABC"[i] + ".md", extension: "md"
  }));
  const process = vi.fn(async (file: typeof files[number], edit: (data: typeof file.data) => void) => {
    const data = { ...file.data };
    edit(data);
    file.data = data;
  });
  const app = { vault: {
    read: async (file: typeof files[number]) => "---\n" + JSON.stringify(file.data) + "\n---\nBody",
    getAbstractFileByPath: (path: string) => files.find(f => f.path === path)
  }, fileManager: { processFrontMatter: process } } as unknown as App;
  function build(host?: App) {
    const bindings = files.map(file => ({ path: file.path, file: file as unknown as TFile,
      binding: dateBinding(host?.metadataCache.getFileCache(file as unknown as TFile)?.frontmatter ?? file.data, pair, [pair]) }));
    const tasks = bindings.map(({ path, binding: b }, i) => ({
      path, hidden: i === 1, occurrences: 2, issue: b.issue,
      start: b.start.date && boundaryTime(b.start.date, "start"),
      end: b.end.date && boundaryTime(b.end.date, "end"),
      blockers: i ? [{ target: files[i-1].path, sources: ["wait"], end: 0 }] : []
    }));
    return { schedules: [pair], warnings: [], snapshot: () => tasks, inputsForReview: () => ({ bindings, config: [] }) };
  }
  return { files, app, process, build };
}

it("V4f.4 reviews hidden repeated tasks, clamps starts and excludes simulations", () => {
  const { build, files } = fixture();
  const plan = review(build(), pair, options);
  expect(plan.fields.map(f => f.value)).toEqual(["11:00","14:00","14:00","17:00"].map(t));
  expect(plan.fields[0]).toMatchObject({ hidden: true, key: "Start" });
  expect(review(build(), pair, { ...options, trial: { path: "A.md", time: 0 } }).fields).toEqual([]);
  files[0].data.end = t("13:00");
  expect(review(build(), pair, { ...options, bars: false }).fields.map(f => f.value)).toEqual(Array(3).fill(t("13:00")));
});

it("V4f.4 preserves finish days, single dates and seconds", () => {
  const { build, files } = fixture();
  files[0].data.end = "2027-01-12";
  files[1].data = { end: "2027-01-11" };
  files[2].data = { Start: t("09:00:12") };
  expect(review(build(), pair, options).fields.map(f => f.value)).toEqual(["2027-01-12", "2027-01-13T00:00:00"]);
  expect(review(build(), pair, { ...options, milestones: false }).fields).toEqual([]);
  files[0].data.end = "2027-01-12T10:00:32";
  expect(review(build(), pair, options).fields[0].value).toBe(files[0].data.end);
});

it("V4f.4 saves one hidden file once and rejects stale source or mapping", async () => {
  const { build, files, process, app } = fixture();
  files.pop();
  const plan = review(build(), pair, options);
  files[0].data.end = t("10:00");
  await expect(saveReview(app, plan, async host => build(host))).rejects.toThrow("Preview outdated");
  files[0].data.end = t("11:00");
  await expect(saveReview(app, review(build(), pair, options), async host => ({ ...build(host), schedules: [{ ...pair, end: "actual" }] })))
    .rejects.toThrow("Preview outdated");
  expect(process).not.toHaveBeenCalled();
  await saveReview(app, review(build(), pair, options), async host => build(host));
  expect(process).toHaveBeenCalledTimes(1);
  expect(files[1].data).toEqual({ Start: t("11:00"), end: t("14:00"), actual: "other", link: "[[X]]" });
});

it("V4f.4 serializes tabs, verifies both saves and leaves no further changes", async () => {
  const { build, files, process, app } = fixture();
  const plan = review(build(), pair, options);
  const rebuild = async (host: App) => build(host);
  const saving = saveReview(app, plan, rebuild);
  await expect(saveReview(app, review(build(), pair, options), rebuild)).rejects.toThrow("Another");
  await saving;
  await expect(saveReview(app, plan, rebuild)).rejects.toThrow("outdated");
  expect(process).toHaveBeenCalledTimes(2);
  expect(files[2].data.end).toBe(t("17:00"));
  expect(review(build(), pair, options).fields).toEqual([]);
});

for (const flush of [false, true]) for (const editDate of [false, true]) {
  it("V4f.4 recovers second failure flush=" + flush + " concurrent date=" + editDate, async () => {
    const { build, files, process, app } = fixture();
    const order: string[] = [];
    process.mockImplementation(async (file, edit) => {
      order.push(file.path);
      const data = { ...file.data };
      edit(data);
      if (order.length === 2) {
        if (flush) file.data = data;
        files[1].data.link = "[[User]]";
        if (editDate) files[1].data.end = t("19:00");
        throw Error("offline");
      }
      file.data = data;
    });
    const result = saveReview(app, review(build(), pair, options), async host => build(host));
    await expect(result).rejects.toThrow(editDate ? "Skipped recovery: B.md" : flush ? "Restored: C.md, B.md" : "Restored: B.md");
    expect(order).toEqual(["B.md", "C.md", ...(flush ? ["C.md"] : []), ...(editDate ? [] : ["B.md"])]);
    expect(files[1].data.link).toBe("[[User]]");
    expect(files[1].data.end).toBe(t(editDate ? "19:00" : "12:00"));
    expect(files[2].data.end).toBe(t("15:00"));
  });
}

it("V4f.4 rejects a blocker changed while queued", async () => {
  const { build, files, process, app } = fixture();
  const plan = review(build(), pair, options);
  let release!: () => void;
  const waiting = new Promise<void>(resolve => { release = resolve; });
  const queued = queueGraphDocumentMutation(app, "B.md", async () => {
    await waiting;
    files[0].data.end = t("10:00");
  });
  const saving = saveReview(app, plan, async host => build(host), () => release());
  await expect(saving).rejects.toThrow("Preview outdated");
  await queued;
  expect(process).not.toHaveBeenCalled();
});

it("V4f.4 reopens a collapsed inclusive finish as a timed zero-hour bar", async () => {
  const { build, files, app } = fixture();
  files.pop();
  files[0].data.end = "2027-01-11";
  files[1].data.end = "2027-01-11";
  const plan = review(build(), pair, { ...options, bars: false });
  await saveReview(app, plan, async host => build(host));
  expect(files[1].data.end).toBe("2027-01-12T00:00:00");
  expect(review(build(), pair, options).fields).toEqual([]);
});

import { editPlan } from "./EditPlan";
function interactive() {
  const f = fixture();
  f.files[0].data.end = t("09:00");
  const build = (host?: App) => ({ ...f.build(host), visibleGrip: () => true });
  const change = (side: "start" | "end", value: string | null) => ({
    grip: { ...build().inputsForReview().bindings[0], side, occurrence: "a", origin: 0 }, value
  });
  return { ...f, build, change };
}
const bars = { mode: "bars" as const, exact: false };

it("V4f.5 coordinates hidden changes and rejects competing, stale or invisible edits", async () => {
  const { build, change, files, process, app } = interactive();
  const c = change("end", t("13:00"));
  const plan = editPlan(build(), [c, c], bars);
  expect(plan.fields.map(f => f.value)).toEqual(["13:00","13:00","16:00","16:00","19:00"].map(t));
  expect(plan.description).toContain("1 hidden");
  const rebuild = async (host: App) => build(host);
  await expect(saveReview(app, plan, async () => ({ ...build(), visibleGrip: () => false }))).rejects.toThrow("target");
  files[2].data.end = t("17:00");
  await expect(saveReview(app, editPlan(build(), [c], bars), async () => ({ ...build(), warnings: ["changed"] }))).rejects.toThrow();
  expect(process).not.toHaveBeenCalled();
  files[2].data.end = t("15:00");
  const save = () => saveReview(app, editPlan(build(), [c], bars), rebuild);
  const pending = save();
  await expect(save()).rejects.toThrow("Another");
  await pending;
  expect(process).toHaveBeenCalledTimes(3);
  expect(files.map(f => f.data.end)).toEqual(["13:00","16:00","19:00"].map(t));
});

for (const flush of [false, true]) it("V4f.5 restores created and cleared fields after failure flush=" + flush, async () => {
  const { build, change, files, process, app } = interactive();
  const before = files.map(f => ({ ...f.data }));
  const plan = editPlan(build(), [change("start", t("13:00")), change("end", null)], bars);
  process.mockImplementation(async (file, edit) => {
    const data = { ...file.data };
    edit(data);
    if (process.mock.calls.length === 2) {
      if (flush) file.data = data;
      throw Error("offline");
    }
    file.data = data;
  });
  await expect(saveReview(app, plan, async host => build(host))).rejects.toThrow("offline");
  expect(files.map(f => f.data)).toStrictEqual(before);
});

it("V4f.5 uses saved signed gaps, exact preference, and incoming constraints on direct targets", () => {
  const { build, change, files } = interactive();
  for (const [before, expected] of [["15:00","16:00"],["17:00","18:00"]]) {
    files[0].data.end = t("16:00");
    files[1].data = { Start: t(before), end: t("20:00") };
    const project = build();
    const tasks = project.snapshot();
    tasks[1].blockers[0].end = tasks[0].end!;
    tasks[2].blockers[0].end = tasks[1].end!;
    const p = { ...project, schedules: [{ ...pair, calculationRule: "preserveBuffer" as const, preserveDuration: false }] };
    const c = change("end", t("17:00"));
    const plan = editPlan(p, [c], bars);
    expect(plan.fields[1].value).toBe(t(expected));
    expect(plan.description.includes("B.md · Keep gap · Overlap")).toBe(before === "15:00");
    const exact = editPlan(p, [c], { mode: "schedule", exact: true });
    expect(exact.description).toContain("Move start dates");
    expect(exact.description).toContain("B.md · 2027-01-11T17:00");
    tasks[1].hidden = false;
    const direct = { ...c, grip: { ...c.grip, ...project.inputsForReview().bindings[1], side: "start" as const }, value: t("14:00") };
    expect(editPlan(project, [direct], bars).problem).toContain("A.md · Fixed milestone");
  }
});

for (const change of ["dependency", "replacement", "alias", "date"]) {
  it("P2a stops before the next write after a same-time " + change + " change", async () => {
    const { build, files, process, app } = fixture();
    const project = (host?: App) => {
      const current = build(host);
      const source = files[0] as unknown as TFile;
      const link = host ? host.metadataCache.getFileCache(source)?.frontmatter?.link : files[0].data.link;
      if (link !== "[[X]]") current.snapshot()[1].blockers = [];
      return current;
    };
    const plan = review(project(), pair, options);
    const messages: string[] = [];
    await expect(saveReview(app, plan, async host => project(host), message => {
      messages.push(message);
      if (messages.length !== 2) return;
      if (change === "dependency") files[0].data.link = "";
      if (change === "replacement") files[2] = { ...files[2] };
      if (change === "alias") files[2].data.start = files[2].data.Start;
      if (change === "date") files[2].data.end = t("18:00");
    })).rejects.toThrow("Restored: B.md");
    expect(messages).toEqual(["Saving 1/2 · B.md", "Saving 2/2 · C.md"]);
    expect(process.mock.calls.map(([file]) => file.path)).toEqual(["B.md", "B.md"]);
    expect(files[2].data.end).toBe(t(change === "date" ? "18:00" : "15:00"));
  });
}

it("P2a keeps the reviewed signature and fields when omitting replay text", () => {
  const { build, change } = interactive();
  const plan = editPlan(build(), [change("end", t("13:00"))], bars);
  const verified = plan.replay(build(), true);
  expect(verified.description).toBe("");
  expect(verified.signature).toBe(plan.signature);
  expect(verified.fields).toEqual(plan.fields);
});

it("P2a checks both Schedules sharing one file at mutation time", async () => {
  const { build, change, files, app, process } = interactive();
  const second = { id: "q", name: "Other", start: "from", end: "to" };
  files[0].data.from = t("08:00");
  files[0].data.to = t("09:00");
  const project = (host?: App) => {
    const current = build(host);
    const schedules = [pair, second];
    const inputsForReview = (lane: typeof pair) => ({
      bindings: files.map(file => {
        const target = file as unknown as TFile;
        const data = host?.metadataCache.getFileCache(target)?.frontmatter ?? file.data;
        return { path: file.path, file: target, binding: dateBinding(data, lane, schedules) };
      }), config: []
    });
    return { ...current, schedules, inputsForReview, snapshot: (lane: typeof pair) =>
      lane === pair ? current.snapshot() : [{ path: files[0].path, blockers: [],
        start: inputsForReview(second).bindings[0].binding.start.date!.time,
        end: inputsForReview(second).bindings[0].binding.end.date!.time }] };
  };
  const direct = change("end", t("13:00"));
  const other = { ...direct, grip: { ...direct.grip, ...project().inputsForReview(second).bindings[0] } };
  const plan = editPlan(project(), [direct, other], bars);
  expect(plan.fields.filter(f => f.path === "A.md").map(f => f.key)).toEqual(["end", "to"]);
  process.mockImplementationOnce(async (file, edit) => {
    file.data.from = t("07:00");
    edit(file.data);
  });
  await expect(saveReview(app, plan, async host => project(host))).rejects.toThrow("Preview outdated");
  expect(process).toHaveBeenCalledTimes(1);
  expect(files[0].data).toMatchObject({ end: t("09:00"), from: t("07:00"), to: t("09:00") });
});

it("P2a rejects trial saves before rebuilding", async () => {
  const { build, app } = fixture();
  const trial = review(build(), pair, { ...options, trial: { path: "A.md", time: 0 } });
  const rebuild = vi.fn(async () => build());
  await expect(saveReview(app, trial, rebuild)).rejects.toThrow("outdated");
  expect(rebuild).not.toHaveBeenCalled();
});

function dependent(a = "12:00", c = "10:00", b = "13:00") {
  const f = interactive();
  const project = (host?: App) => {
    const p = f.build(host);
    const [A, C, B] = p.snapshot();
    A.hidden = true;
    C.blockers = [];
    B.blockers = [A, C].map(source => ({ target: source.path, sources: ["wait"], end: source.end! }));
    return p;
  };
  // Fixture paths A, B, C play the roles A, C, B respectively.
  f.files[0].data = { Start: t("09:00"), end: t(a) };
  f.files[1].data = { Start: t("08:00"), end: t(c) };
  f.files[2].data = { Start: t(b), end: t("17:00"), recorded: "untouched" };
  const request = (time = "11:00", index = 2) => ({
    grip: { ...project().inputsForReview().bindings[index], side: "start" as const, occurrence: "x", origin: 0 },
    value: t(time)
  });
  return { ...f, project, request };
}

it("R3c keeps a requested start and only adjusts conflicting finishes", () => {
  const { project, request, process } = dependent();
  const p = project(), c = request();
  const plan = editPlan(p, [c], { ...bars, mode: "starts" });
  expect(plan.problem).toBe("");
  expect(plan.fields.map(f => [f.path, f.key, f.value])).toEqual([
    ["C.md", "Start", t("11:00")], ["A.md", "end", t("11:00")]
  ]);
  expect(editPlan(p, [c], bars).fields.map(f => f.value)).toEqual([t("11:00"), t("08:00"), t("11:00")]);
  expect(process).not.toHaveBeenCalled();
});

it("R3c preserves signed gaps, moves co-latest finishes and honors exact once", () => {
  for (const [start, finish] of [["13:00", "14:00"], ["11:00", "16:00"]]) {
    const { project, request } = dependent("12:00", "12:00", start);
    const p = { ...project(), schedules: [{ ...pair, calculationRule: "preserveBuffer" as const }] };
    const ends = (exact: boolean) => editPlan(p, [request("15:00")], { ...bars, exact })
      .fields.filter(f => f.key === "end").map(f => f.value);
    expect(ends(true)).toEqual([t("15:00"), t("15:00")]);
    expect(ends(false)).toEqual([t(finish), t(finish)]);
  }
});

it("R3c combines shared caps and refuses incompatible exact finishes", () => {
  const { project, request } = dependent();
  const p = project(), [, other, anchor] = p.snapshot();
  other.hidden = false;
  other.blockers = anchor.blockers.slice(0, 1);
  anchor.blockers = other.blockers;
  const changes = [request(), request("09:00", 1)];
  const plan = editPlan(p, changes, bars);
  expect(plan.problem).toBe("");
  expect(plan.fields.filter(f => f.key === "end").map(f => f.value)).toEqual([t("09:00")]);
  expect(editPlan(p, changes, { ...bars, exact: true }).problem).toContain("A.md");
});

it("R3c keeps inclusive finishes and refuses inversion or missing finishes", () => {
  const { files, project, request } = dependent();
  const starts = { ...bars, mode: "starts" as const };
  expect(editPlan(project(), [request("08:00")], starts).problem).toContain("A.md");
  files[0].data = { Start: t("12:00") };
  expect(editPlan(project(), [request()], bars).problem).toContain("A.md");
  files[0].data = { Start: "2027-01-08", end: "2027-01-11" };
  const p = project();
  p.snapshot()[2].blockers.length = 1;
  expect(editPlan(p, [request("00:00")], starts).fields[1].value).toBe("2027-01-10");
});

it("R3c protects upstream neighbors, fixed points and external blockers", () => {
  const { project, request, files } = dependent();
  const p = project();
  p.snapshot()[0].blockers.push({ target: "outside.md", sources: ["wait"], end: p.snapshot()[0].start! });
  expect(editPlan(p, [request()], bars).problem).toContain("outside.md");
  expect(editPlan(p, [request()], { ...bars, mode: "starts" }).problem).toBe("");
  files[0].data = { end: t("12:00") };
  expect(editPlan(project(), [request()], bars).problem).toContain("Fixed milestone");
  const movable = { ...project(), editSettings: { includeMilestones: true } };
  expect(editPlan(movable, [request()], bars).fields[1].value).toBe(t("11:00"));
  const external = project();
  external.snapshot().shift();
  expect(editPlan(external, [request()], bars).problem).toContain("outside this project");
});

it("R3c ignores unchanged starts, clears and end-only edits for upstream movement", () => {
  const { project, request } = dependent();
  const same = request("13:00");
  expect(() => editPlan(project(), [same], bars)).toThrow("No recalculation");
  for (const change of [{ ...same, value: null }, { grip: { ...same.grip, side: "end" as const }, value: t("18:00") }]) {
    expect(editPlan(project(), [change], { ...bars, exact: true }).paths).toEqual(["C.md"]);
  }
});

it("R3c saves the previewed whole bar once, rejects stale blockers and leaves manual review forward-only", async () => {
  const { project, request, files, app, process } = dependent();
  const change = request();
  const grip = { ...change.grip, wholeBar: true };
  const plan = editPlan(project(), [{ grip, value: change.value }, { grip: { ...grip, side: "end" }, value: t("15:00") }], bars);
  expect(plan.description).toContain("1 hidden");
  expect(plan.problem).toBe("");
  files[1].data.end = t("10:30");
  await expect(saveReview(app, plan, async host => project(host))).rejects.toThrow();
  expect(process).not.toHaveBeenCalled();
  files[1].data.end = t("10:00");
  await saveReview(app, plan.replay(project()), async host => project(host));
  expect(files[2].data).toEqual({ Start: t("11:00"), end: t("15:00"), recorded: "untouched" });
  expect(files[0].data).toEqual({ Start: t("08:00"), end: t("11:00") });
  files[0].data.end = t("12:00");
  expect(review(project(), pair, options).paths).toEqual(["C.md"]);
});
