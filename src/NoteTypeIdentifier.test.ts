import { describe, expect, it } from "vitest";
import type { App } from "obsidian";
import { frontmatterMatchesIdentifier as match, identifierFrontmatterValue, identifierKinds,
  normalizeNoteTypeIdentifiers as normalize, validIdentifier } from "./NoteTypeIdentifier";

describe("V4c.2 shared identifiers", () => {
  it("round trips all fresh tags and preserves partial upgrades", () => {
    const fresh = normalize(null, true);
    for (const kind of identifierKinds) {
      const id = normalize(JSON.parse(JSON.stringify(fresh)))[kind];
      expect(match({ tags: identifierFrontmatterValue(id) }, id)).toBe(true);
      expect(match({ Tags: "#" + id.value.toUpperCase() }, id)).toBe(true);
      expect(match({ tags: [id.value + "/child", { name: id.value }, "other " + id.value] }, id)).toBe(false);
      expect(match({ tags: id.value, Tags: id.value }, id)).toBe(false);
    }
    const ids = normalize({ graph: { property: "Kind", value: "Map" } });
    expect(match({ kind: ["other", "MAP"] }, ids.graph)).toBe(true);
    expect(match({ kind: "map drawing" }, ids.graph)).toBe(false);
    expect(match({ type: "graphGroup" }, ids.group)).toBe(true);
    expect(match({ o3LinkType: [false, true] }, ids.linkType)).toBe(true);
    expect(match({ o3Schedule: "untrue" }, ids.schedule)).toBe(false);
    expect(match(Object.create({ Kind: "Map" }), ids.graph)).toBe(false);
  });

  it("uses resolved targets and source folders, rejecting aliases as names and collisions", () => {
    const app = { metadataCache: {
      getFirstLinkpathDest: (path: string, from: string) => {
        if (path === "Missing") return null;
        const folder = from.startsWith("Other/") ? "Other/" : "Types/";
        return { path: (path.includes("/") ? path : folder + path).replace(/\.md$/, "") + ".md", extension: "md" };
      },
      fileToLinktext: (file: { path: string }) => file.path
    } } as unknown as App;
    const id = { mode: "link" as const, property: "type", value: "[[Types/Graph]]" };
    expect(match({ type: ["[[Graph|alias]]"] }, id, app, "Types/X.md")).toBe(true);
    expect(match({ type: "[[Graph]]" }, id, app, "Other/X.md")).toBe(false);
    expect(match({ type: "[[Graph]]" }, id, app, "Else/X.md")).toBe(false);
    expect(match({ type: "[[Other/X|Graph]]" }, id, app)).toBe(false);
    expect(match({ type: "[Alias](Types/Graph.md)" }, id, app)).toBe(true);
    expect(validIdentifier({ ...id, value: "[[Missing]]" }, app)).toBe(false);
    const duplicate = normalize({ graph: id, group: { ...id, value: "[[Types/Graph|group]]" } });
    expect(match({ type: id.value }, duplicate.graph, app)).toBe(false);
    expect(validIdentifier(duplicate.group, app)).toBe(false);
  });
});
