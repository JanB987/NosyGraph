import { expect, it } from "vitest";
import { forward, type Task, type Options } from "./Forward";
import { summarize } from "./Summaries";
import { HOUR } from "./schedule";

function task(path:string,start?:number,end?:number,source?:string,time?:number):Task {
  return { path,start,end,blockers:source ? [{target:source,end:time,sources:[]}] : [] };
}
function group(path:string, children:Task[],source?:string,time?:number):Task {
  const edges=children.map(c=>({path:c.path,sources:["Lens.md / kids"]}));
  return {...task(path,undefined,undefined,source,time),children:edges,
    ...summarize(edges,p=>children.find(c=>c.path===p))};
}
function run(tasks:Task[],opts:Partial<Options>={}) {
  const saved=structuredClone(tasks);
  const results=forward(tasks,{bars:true,milestones:false,rule:"resolveConflictsOnly",...opts});
  expect(tasks).toEqual(saved);
  return Object.fromEntries(results.map(r=>[r.task.path,r]));
}

it("includes fixed points and ignores blank children",()=>{
  expect(group("B",[task("X",8,12),task("Y",10,15),task("M",16),task("F",undefined,7),task("N")]))
    .toMatchObject({start:7,end:16});
});

it("moves starts or whole groups once, then forwards nested ranges",()=>{
  const x=task("X",9,12), y=task("Y",13,16);
  const b=group("B",[x,y],"A",11), p=group("P",[b]);
  const tasks=[task("C",16,17,"P",16),p,b,x,y];
  const starts=run(tasks,{bars:false});
  expect(starts.X.after).toEqual({start:11,end:12});
  expect(starts.Y.after).toEqual({start:13,end:16});
  expect(starts.P.after).toEqual({start:11,end:16});
  const bars=run(tasks);
  expect(bars.X.after).toEqual({start:11,end:14});
  expect(bars.Y.after).toEqual({start:15,end:18});
  expect(bars.C.after.start).toBe(18);
  expect(run(tasks,{trial:{path:"Y",time:20}}).C.after.start).toBe(20);
  expect(run(tasks,{trial:{path:"P",time:25}}).P.simulated).toBeFalsy();
});

it("stops a group at fixed markers and allows independent blockers",()=>{
  const x=task("X",9,12), m=task("M",13,undefined,"X",12), y=task("Y",14,16,"M",13);
  const tasks=[group("B",[x,m,y],"A",11),y,m,x];
  const fixed=run(tasks);
  expect(fixed.M.warnings).toContain("Overlap");
  expect(fixed.B.after).toEqual({start:11,end:16});
  expect(fixed.Y.after.start).toBe(14);
  expect(run(tasks,{milestones:true}).M.after).toEqual({start:15,end:undefined});
  y.blockers.push({target:"External",end:17,sources:[]});
  expect(run(tasks).Y.after.start).toBe(17);
});

it("rejects conflicting shifts atomically without poisoning independent groups",()=>{
  const x={...task("X",9*HOUR,12*HOUR),schedule:"Plan",occurrences:2}, y=task("Y",13*HOUR,14*HOUR);
  const p=group("P",[x,y],"A",11*HOUR), q=group("Q",[x],"D",11*HOUR);
  const z=task("Z",9,10);
  const tasks=[y,task("C",14*HOUR,15*HOUR,"P",14*HOUR),p,q,x,z,group("R",[z],"E",11)];
  expect(run(tasks).X.after.start).toBe(11*HOUR);
  q.blockers[0].end=13*HOUR;
  const r=run(tasks);
  expect(r.X.after.start).toBe(9*HOUR);
  expect(r.Y.after.start).toBe(13*HOUR);
  expect(r.C.skipped).toBe(true);
  expect(r.Z.after.start).toBe(11);
  expect(r.Q.reason).toContain("Conflicting shifts · X · Schedule Plan");
  expect(r.Q.reason).toContain(" → ");
  expect(r.Q.reason).toMatch(/X.*Plan.*2 visible.*P.*Lens.*\+2 h.*Q.*Lens.*\+4 h/);
});

it("blocks combined cycles and preserves signed buffer on an independent group",()=>{
  const x=task("X",9,10,"P",10), z=task("Z",9,10);
  const r=run([group("P",[x]),x,group("Q",[z],"A",11),z],{rule:"preserveBuffer",trial:{path:"A",time:14}});
  expect(r.P.skipped).toBe(true);
  expect(r.P.reason).toMatch(/cycle/i);
  expect(r.Q.gap).toBe(-2);
  expect(r.Z.after.start).toBe(12);
});

it("aligns a group earlier once and detects a parent blocked by its descendant",()=>{
  const x=task("X",9,12), y=task("Y",13,16);
  const b=group("B",[x,y],"A",7);
  const aligned=run([x,b,y],{rule:"exactAlignment"});
  expect(aligned.B.after).toEqual({start:7,end:14});
  b.blockers=[{target:"X",end:12,sources:[]}];
  const cycle=run([b,x,y]);
  expect(cycle.B.reason).toMatch(/cycle/i);
  expect(cycle.X.skipped).toBe(true);
});

it("separates the missing child from its Lens diagnostic", () => {
  expect(summarize([{ path: "A", sources: ["Parts"] }], () => undefined).issue)
    .toContain("A via Parts · Missing child");
});
