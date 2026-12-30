import { expect, it } from "vitest";
import { forward, type Options, type Task } from "./Forward";
import { boundaryTime, DAY, HOUR, parseWallTime } from "./schedule";

const task = (path: string, start?: number, end?: number, ...deps: [string, number][]): Task =>
  ({ path, start, end, blockers: deps.map(([target, end]) => ({ target, end, sources: ["Blocks / blocks"] })) });
const options: Options = { rule: "resolveConflictsOnly", bars: true, milestones: false, trial: { path: "A", time: 13 } };

it("translates or clamps the chain from saved values, including zero duration", () => {
  const input = [task("C",12,15,["B",12]),task("B",9,12,["A",9]),task("A",8,9)];
  const saved = structuredClone(input);
  const dates = (bars: boolean) => forward(input,{ ...options,bars }).map(r => [r.after.start,r.after.end]);
  expect(dates(false)).toEqual([[13,15],[13,13],[8,13]]);
  expect(dates(true)).toEqual([[16,19],[13,16],[8,13]]);
  expect(input).toEqual(saved);
});

it("keeps signed gaps, reports overlaps, aligns and resets", () => {
  const input = [15,16,18].map(s => task(String(s),s,s,["A",16]));
  const opts = { ...options, trial: { path: "A", time: 17 } };
  const keep = forward(input,{ ...opts,rule:"preserveBuffer" });
  expect(keep.map(r => r.after.end)).toEqual([16,17,19]);
  expect(keep[0].warnings).toContain("Overlap");
  expect(forward(input,{ ...opts,rule:"exactAlignment" }).map(r => r.after.start)).toEqual([17,17,17]);
  expect(forward(input,{ ...options,trial:undefined,rule:"preserveBuffer" }).map(r => r.after.start)).toEqual([15,16,18]);
});

it("switches the controlling source and retains ties", () => {
  const b = task("B",12,14,["A",9],["D",11]);
  expect(forward([b,b],{ ...options,rule:"preserveBuffer" })).toMatchObject([
    { original:["D"],limits:["A"],after:{ start:14 } }
  ]);
  expect(forward([b],{ ...options,trial:{ path:"A",time:11 } })[0].limits).toEqual(["A","D"]);
});

it.each([true,false])("isolates fixed milestones and moves only populated fields, start=%s", start => {
  const input = [task("M",start ? 10 : undefined,start ? undefined : 10,["A",9]),task("C",10,12,["M",10])];
  const fixed = forward(input,options);
  expect(fixed[0].warnings).toContain("Overlap");
  expect(fixed[1].after.start).toBe(10);
  const moved = forward(input,{ ...options,milestones:true });
  expect(moved[0].after).toEqual(start ? { start:13,end:undefined } : { start:undefined,end:13 });
  expect(moved[1].after.start).toBe(13);
});

it("isolates cycles, blank and invalid input, rejects partial joins and keeps midnight bounds", () => {
  const end = boundaryTime(parseWallTime("2026-03-29")!, "end");
  const input = [task("X",1,2,["Y",3]),task("Y",2,3,["X",2]),task("N"),
    { ...task("I",1,2),issue:"Invalid mapping" },task("J",1,2,["I",2],["A",9]),
    task("K",1,2,["J",2]),task("L",end-DAY,end-DAY+HOUR,["External",end])];
  const results = forward(input,options);
  expect(results.slice(0,6).every(r => r.skipped)).toBe(true);
  expect(results[6].after).toEqual({ start:end,end:end+HOUR });
});

it("does not bypass cycles or incomplete bounds with a trial", () => {
  const a = task("A",8,9,["B",12]), b = task("B",9,12,["A",9]);
  expect(forward([a,b],options).every(r => r.skipped)).toBe(true);
  a.blockers = [{ target:"missing",issue:"Missing file",sources:[] }];
  expect(forward([a,b],options).every(r => r.skipped)).toBe(true);
  b.blockers = [{ target:"A",start:14,end:15,sources:[] }];
  expect(forward([b],options)[0].skipped).toBe(true);
});
