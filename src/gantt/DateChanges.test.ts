import { expect, it, vi } from "vitest";
import type { App, TFile } from "obsidian";
import { dateBinding, movement, moved, proposal, saveDates, type Grip } from "./DateChanges";
import { boundaryTime, DAY, parseWallTime } from "./schedule";
import { timeScale } from "./time-scale";

vi.mock("obsidian", () => ({ parseYaml: JSON.parse }));
const pair = { id: "p", name: "Plan", start: "start", end: "end" };
function setup() {
  const files = ["A", "B"].map(path => ({ path, data: { Start: null, end: null, actual: "other", blocked: "[[X]]" } as Record<string, unknown> }));
  const process = vi.fn(async (file: typeof files[number], fn: (data: typeof file.data) => void) => { fn(file.data); });
  const app = { vault: {
    read: async (file: typeof files[number]) => "---\n" + JSON.stringify(file.data) + "\n---\nBody",
    getAbstractFileByPath: (path: string) => files.find(f => f.path === path)
  }, fileManager: { processFrontMatter: process } } as unknown as App;
  function grip(i: number, side: Grip["side"] = "start"): Grip {
    const file = files[i], binding = dateBinding(file.data, pair, [pair]);
    const date = binding[side].date;
    return { file: file as unknown as TFile, path: file.path, side, occurrence: file.path, binding,
      origin: date ? boundaryTime(date, side) : parseWallTime("2026-03-01")!.time };
  }
  const save = (changes: Parameters<typeof saveDates>[1]) => saveDates(app, changes,
    async () => g => grip(g.path === "A" ? 0 : 1).binding, () => true);
  return { files, process, grip, save };
}

it("V4d round trips blank, marker, bar, milestone and diamond with one mutation per task", async () => {
  const { files, process, grip, save } = setup();
  const start = "2026-03-02T10:15:23";
  await save([{ grip: grip(0), value: start }]);
  await save([{ grip: grip(0, "end"), value: "2026-03-03" }]);
  const group = [grip(0), grip(0, "end")];
  const move = moved(group, group[1], 44, timeScale("Daily"));
  expect(move.map(c => c.value)).toEqual(["2026-03-03T10:15:23", "2026-03-04"]);
  expect(moved(group, group[1], 44, timeScale("Hourly"))[1].value).toBe("2026-03-04T01:00:00");
  await save([...move, { ...move[0], grip: { ...group[0], occurrence: "copy" } }]);
  await save([{ grip: grip(0, "end"), value: move[0].value }]);
  expect(grip(0).origin).toBe(grip(0, "end").origin);
  await save([{ grip: grip(0), value: null }]);
  await save([{ grip: grip(0, "end"), value: null }]);
  await save([{ grip: grip(0), value: null }]);
  expect(process).toHaveBeenCalledTimes(6);
  expect(files[0].data).toEqual({ Start: null, end: null, actual: "other", blocked: "[[X]]" });
});

it("V4d rejects collisions, conflicting copies, reversed pairs and stale batches before writing", async () => {
  const { files, process, grip, save } = setup();
  const group = [grip(0), grip(0, "end"), grip(1)];
  const changes = moved(group, group[0], 88, timeScale("Daily"));
  expect(new Set(changes.map(c => c.value)).size).toBe(1);
  expect(() => proposal([...changes, { grip: group[0], value: "2026-03-04" }])).toThrow(/Conflicting/);
  expect(() => proposal([changes[0], { grip: group[1], value: "2026-03-01" }])).toThrow(/before/);
  expect(dateBinding({ Start: null, start: null }, pair, []).issue).toMatch(/Ambiguous/);
  expect(dateBinding({}, pair, [{ ...pair, id: "other" }]).issue).toMatch(/Shared/);
  files[1].data.end = "2027-01-01";
  await expect(save(changes)).rejects.toThrow(/changed/);
  expect(process).not.toHaveBeenCalled();
});

it("V4d stops after a late conflict and reports exactly the completed file", async () => {
  const { files, process, grip, save } = setup();
  process.mockImplementationOnce(async (file, fn) => fn(file.data))
    .mockImplementationOnce(async (file, fn) => { file.data.end = "2027-01-01"; fn(file.data); });
  await expect(save([0, 1].map(i => ({ grip: grip(i), value: "2026-03-01" })))).rejects.toThrow(/Saved: A\nUnfinished: B/);
  expect(files[0].data.Start).toBe("2026-03-01");
  expect(files[1].data.Start).toBeNull();
  expect(grip(1, "end").origin).toBe(parseWallTime("2027-01-01")!.time + DAY);
});

it("V4d reads back a failed acknowledgement without retrying", async () => {
  const { process, grip, save } = setup();
  process.mockImplementationOnce(async (file, fn) => { fn(file.data); throw Error("Lost acknowledgement"); });
  await expect(save([0, 1].map(i => ({ grip: grip(i), value: "2026-03-01" })))).rejects.toThrow(/Saved: A\nUnfinished: B/);
  expect(process).toHaveBeenCalledOnce();
});

it.each([
  ["Hourly", 300], ["Daily", 3600], ["Weekly", 21600], ["Monthly", DAY],
  ["Quarterly", 7 * DAY], ["Yearly", 31 * DAY]
] as const)("R2g.2 fine steps in both directions at %s", (level, step) => {
  const { files, grip } = setup();
  files[0].data.Start = "2024-01-17T09:30:12";
  const bar = { ...grip(0), wholeBar: true }, scale = timeScale(level);
  for (const sign of [-1, 1]) {
    expect(movement([bar], bar, sign * step * scale.rate, scale).delta).toBe(sign * step);
  }
});

it("R2g.2 compares raw edges, retains only close targets and preserves bar duration", () => {
  const { files, grip } = setup();
  Object.assign(files[0].data, { Start: "2026-03-02T09:15", end: "2026-03-02T12:45" });
  const group = [grip(0), grip(0, "end")].map(g => ({ ...g, wholeBar: true }));
  const scale = timeScale("Daily"), lead = group[0];
  expect(moved(group, lead, 4, scale).map(c => c.value)).toEqual(["2026-03-02T11:15:00", "2026-03-02T14:45:00"]);
  expect(moved(group, lead, 0, scale)).toEqual([]);
  expect(movement(group, lead, -17, scale).snap?.side).toBe("start");
  const hit = movement(group, lead, 21, scale);
  expect(hit.snap?.side).toBe("end");
  expect(movement(group, lead, 21.7, scale, false, hit.snap).snap).toEqual(hit.snap);
  expect(movement(group, lead, 22, scale, false, hit.snap).delta).toBe(DAY / 2);
  expect(movement(group, lead, 21, scale, true, hit.snap)).toEqual({ delta: 41236, label: "Free" });
});

it("R2g.2 clamps calendar months and moves selections from the grabbed inclusive finish", () => {
  const { files, grip } = setup();
  for (const year of ["2023", "2024"]) {
    files[0].data.Start = year + "-01-31T12:00";
    const bar = { ...grip(0), wholeBar: true };
    expect(moved([bar], bar, 9, timeScale("Yearly"))[0].value).toBe(year + "-02-" + (year === "2024" ? "29" : "28") + "T12:00:00");
  }
  files[0].data.Start = "2026-03-01T10:27:15";
  files[0].data.end = "2026-03-02";
  const group = [grip(0), grip(0, "end")];
  expect(moved(group, group[1], 4, timeScale("Daily")).map(c => c.value))
    .toEqual(["2026-03-01T12:27:15", "2026-03-03T02:00:00"]);
  expect(movement(group, group[1], -86, timeScale("Weekly")).snap).toBeUndefined();
});

it.each([
  ["Hourly", "2024-02-29T13:00"], ["Daily", "2024-02-29T00:00"],
  ["Weekly", "2024-03-04T00:00"], ["Monthly", "2024-03-01T00:00"],
  ["Quarterly", "2024-04-01T00:00"], ["Yearly", "2025-01-01T00:00"]
])("R2g.2 captures the real %s boundary from either direction", (level, date) => {
  const { grip } = setup(), scale = timeScale(level), time = parseWallTime(date)!.time;
  for (const sign of [-1, 1]) {
    const lead = { ...grip(0), origin: time - sign * DAY };
    expect(movement([lead], lead, sign * (DAY * scale.rate + 0.3), scale).snap).toEqual({ side: "start", time });
  }
});

it("R2g.2 resolves edge ties by grab and fine half steps by direction", () => {
  const { grip } = setup(), scale = timeScale("Daily");
  const lead = { ...grip(0), wholeBar: true }, end = { ...grip(0, "end"), origin: lead.origin + DAY };
  for (const grab of [0, 22, 44]) {
    expect(movement([lead, end], lead, 44, scale, false, undefined, grab).snap?.side).toBe(grab === 44 ? "end" : "start");
  }
  for (const sign of [-1, 1]) expect(movement([lead], lead, sign * 2.75, scale).delta).toBe(sign * 7200);
});

it("R2g.3 compares raw task and grid distances, retains seconds and uses only the grabbed selection edge", () => {
  const { files, grip } = setup();
  Object.assign(files[0].data, { Start: "2026-03-02T09:15", end: "2026-03-02T12:45" });
  const group = [grip(0), grip(0, "end")].map(g => ({ ...g, wholeBar: true }));
  const scale = timeScale("Daily"), lead = group[0];
  const grid = parseWallTime("2026-03-03")!.time;
  const point = { id: "A", name: "Alpha", side: "end" as const, time: grid - 1217 };
  const dx = (point.time - group[1].origin) * scale.rate;
  const resolve = (x: number, time = point.time) => movement(group, lead, x, scale, false, undefined, 0, [{ ...point, time }]);
  const hit = resolve(dx);
  expect(hit.snap).toMatchObject({ side: "end", task: point });
  expect(hit.label).toContain("Alpha · End · 2026-03-02 23:39:43");
  expect(resolve(dx + 0.8).snap?.task).toBeUndefined();
  expect(resolve(dx, grid).snap?.task?.time).toBe(grid);
  expect(resolve((point.time - lead.origin) * scale.rate).snap?.side).toBe("start");
  expect(movement(group, lead, dx + 1, scale, false, hit.snap, 0, [point]).snap).toEqual(hit.snap);
  expect(movement(group, lead, dx + 1.4, scale, false, hit.snap, 0, [point]).snap?.task).toBeUndefined();
  expect(movement(group, lead, dx, scale, true, hit.snap, 0, [point]).snap).toBeUndefined();
  expect(resolve(0, lead.origin).delta).toBe(0);
  expect(movement(group, { ...lead, wholeBar: false }, dx, scale, false, undefined, 0, [point]).snap?.task).toBeUndefined();
  files[1].data.end = "2026-03-02";
  expect(resolve(dx, grip(1, "end").origin).snap?.task?.time).toBe(grid);
});
