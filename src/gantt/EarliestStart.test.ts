import { expect, it } from "vitest";
import { earliestStart } from "./EarliestStart";
import { boundaryTime, parseWallTime } from "./schedule";

const end = (value: string) => boundaryTime(parseWallTime(value)!, "end");
const t = end("2026-06-11T09:00");
const a = { target: "A", sources: ["blocks"], end: end("2026-06-10T12:00") };
const c = { target: "C", sources: ["needs"], end: t };

it("V4e compares saved boundaries, preserves ties and never invents a start", () => {
  expect(earliestStart("B", {}, [])).toBeUndefined();
  expect(earliestStart("B", {}, [a, c])).toMatchObject({ earliest: t, limits: ["C"], warning: false });
  expect(earliestStart("B", { start: t }, [c, { ...a, end: t }])).toMatchObject({ limits: ["C", "A"], warning: false });
  expect(earliestStart("B", { start: t - 3600 }, [a, c])?.text).toContain("Starts 1 h too early");
  expect(earliestStart("B", { end: t - 1 }, [c])?.text).toContain("Finishes 1 s too early");
  expect(earliestStart("B", {}, [{ ...a, end: end("2026-06-10") }])?.text).toContain("2026-06-11 00:00");
});

it("V4e keeps definite conflicts with incomplete inputs as lower bounds", () => {
  const result = earliestStart("B", { start: t - 1, end: t - 1 }, [c, { ...a, end: undefined },
    { target: "D", issue: "Invalid end", sources: ["needs"] }]);
  expect(result).toMatchObject({ earliest: undefined, bound: t, warning: true });
  for (const text of ["Waiting for A", "Lower bound", "too early", "Impossible finish", "Invalid end"]) {
    expect(result?.details).toContain(text);
  }
});
