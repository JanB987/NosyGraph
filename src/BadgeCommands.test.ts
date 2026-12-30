import { expect, it, vi } from "vitest";
import { badgeCommands, badgeIntent, badgeActivation, revealBadges, type BadgeOccurrence } from "./BadgeCommands";
import type { O3LinkType } from "./O3LinkType";

const basic = { altKey: false, shiftKey: false, ctrlKey: false, metaKey: false };
it.each([
  [{}, "toggle-badge"], [{ shiftKey: true }, "toggle-badge"],
  [{ metaKey: true }, "expand-badge-chain"], [{ ctrlKey: true }, "expand-badge-chain"],
  [{ ctrlKey: true, shiftKey: true }, "toggle-badge"],
  [{ metaKey: true, shiftKey: true }, "toggle-badge"],
  [{ altKey: true, ctrlKey: true, shiftKey: true }, "open-badge-input"]
] as const)("V3f normalizes pointer and keyboard %j", (keys, action) => {
  const event = { ...basic, ...keys, key: " ", preventDefault: vi.fn() };
  expect(badgeIntent(event)).toBe(action);
  expect(badgeActivation(event as unknown as KeyboardEvent)).toBe(action);
  expect(event.preventDefault).toHaveBeenCalledOnce();
  expect(badgeActivation({ ...event, repeat: true } as unknown as KeyboardEvent)).toBeUndefined();
});

it("V3f runs without Graph, validates ancestor identity and never substitutes actions", async () => {
  const files = new Map(["Project.md", "A.md", "B.md", "Parent.md", "Lens.md"].map(path => [path, { path }]));
  const definition = { definitionId: "Lens.md", file: files.get("Lens.md"), semantic: "lens",
    isValid: true, properties: ["in", "alias"], writeProperty: "in", linkDiscoveryDirection: "incoming" } as O3LinkType;
  const row: BadgeOccurrence = { owner: "Project.md", anchor: files.get("A.md")!,
    ancestors: [{ path: "Parent.md", definition }], definitions: [definition] };
  const toggle = vi.fn(), drop = vi.fn(), input = vi.fn();
  const context = { lookup: () => row, file: (path: string) => files.get(path), fresh: () => definition,
    definition, target: { nodeId: "Parent/A", path: "A.md" } };
  const commands = badgeCommands(context, { toggle, input, drop });
  expect(await commands.dispatch("expand-badge-chain")).toBe("unavailable");
  expect(toggle).not.toHaveBeenCalled();
  expect(await commands.dispatch("toggle-badge")).toBe("handled");
  expect(toggle).toHaveBeenCalledOnce();
  expect(await commands.dispatch("open-badge-input")).toBe("handled");
  expect(input).toHaveBeenCalledOnce();
  const source = { nodeId: "B", path: "B.md" };
  expect(await commands.dispatch("toggle-relationship", [source, source])).toBe("handled");
  expect(drop).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
    sources: [source], property: "in", discoveryDirection: "incoming", readProperties: ["in", "alias"]
  }));
  expect(await badgeCommands(context, {}).dispatch("toggle-relationship", [source])).toBe("unavailable");
  const peer = vi.fn(() => true);
  expect(await commands.dispatch("toggle-relationship", [source], peer)).toBe("handled");
  peer.mockReturnValue(false);
  expect(drop.mock.calls[1][0].isCurrent()).toBe(false);
  expect(await commands.dispatch("toggle-relationship", [source], peer)).toBe("stale");
  row.definitions = [definition, definition];
  expect(await commands.dispatch("toggle-badge")).toBe("stale");
  row.definitions = [definition];
  files.set("Parent.md", { path: "Parent.md" });
  expect(drop.mock.calls[0][0].isCurrent()).toBe(false);
  expect(await commands.dispatch("toggle-relationship", [source])).toBe("stale");
  expect(drop).toHaveBeenCalledTimes(2);
  expect(revealBadges(false, true, false)).toBe(false);
  expect(revealBadges(true, false)).toBe(true);
});
