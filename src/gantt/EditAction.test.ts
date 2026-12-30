import { expect, it } from "vitest";
import { action, mapping, shortcutFields, shortcutError, shortcutLabels, shortcuts, keyFor, startsReveal, type Mode } from "./EditAction";

it("swaps defaults, protects explicit edits and resolves exact once", () => {
  for (const ganttMode of ["edit", "starts", "bars"] as Mode[]) {
    const resolve = (...keys: string[]) => action({ ganttMode }, new Set(keys));
    expect([resolve().mode, resolve("r").mode, resolve("shift").mode]).toEqual(
      [ganttMode, ganttMode === "starts" ? "edit" : "starts", ganttMode === "bars" ? "edit" : "bars"]);
    expect(resolve("g")).toEqual({ mode: ganttMode === "edit" ? "schedule" : ganttMode, exact: true });
    for (const key of ["shift", "r"]) expect(resolve(key, "g").exact).toBe(resolve(key).mode !== "edit");
    expect(() => resolve("shift", "r")).toThrow("Release one");
  }
  for (const ganttBarKey of ["b", "r", "Delete", "f"]) expect(mapping({ ganttBarKey, freezeGraphKey: "f" }).problem).toBeTruthy();
  expect(action({ ganttStartKey: "x" }, new Set(["x"])).mode).toBe("starts");
});

it("R2g.2 keeps existing keys active and isolates free movement from calculation", () => {
  expect(mapping({}).free).toBe("n");
  for (const key of ["ganttStartKey", "ganttBarKey", "ganttExactKey", "freezeGraphKey", "showAllLinkTypeBadgesKey"]) {
    const legacy = { [key]: "n" };
    expect(mapping(legacy)).toMatchObject({ problem: "", free: "" });
    expect(mapping({ ...legacy, ganttFreeKey: "X" }).free).toBe("x");
    expect(mapping({ [key]: "x", ganttFreeKey: "x" }).free).toBe("");
  }
  expect(action({ ganttStartKey: "n" }, new Set(["n"])).mode).toBe("starts");
  expect(action({}, new Set(["n", "shift", "g"]))).toEqual({ mode: "bars", exact: true });
});

it("R5a validates edits and resets in both directions without changing saved choices", () => {
  for (const field of shortcutFields) {
    for (const other of shortcutFields) {
      if (field === other) continue;
      const saved = { [other]: "x" };
      expect(shortcutError(saved, field, "x")).toBeTruthy();
      expect(shortcutError(saved, field, "y")).toBe("");
      expect(keyFor(saved, other)).toBe("x");
      expect(shortcutError({}, field, shortcuts[other].initial)).toBeTruthy();
    }
    for (const key of ["", "control", "meta", "altgraph", "ctrl+x", "delete", "escape"])
      expect(shortcutError({}, field, key)).toBeTruthy();
    expect(shortcutError({}, field, shortcuts[field].initial)).toBe("");
  }
  expect(shortcutLabels({ ganttMode: "starts" }).ganttStartKey).toBe("Edit only");
  expect(shortcutLabels({ ganttMode: "bars" }).ganttBarKey).toBe("Edit only");
});

it("R5a ignores intercepted and repeated badge keys", () => {
  expect(startsReveal({ key: "K" } as KeyboardEvent, "k")).toBe(true);
  for (const event of [{ repeat: true }, { defaultPrevented: true }, { isComposing: true }, { ctrlKey: true },
    { metaKey: true }, { altKey: true }, { shiftKey: true }, { target: { closest: () => true } }])
    expect(startsReveal({ key: "b", ...event } as unknown as KeyboardEvent)).toBe(false);
});
