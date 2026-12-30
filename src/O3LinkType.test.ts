import type { TFile } from "obsidian";
import { describe, expect, it } from "vitest";
import { O3LinkType } from "./O3LinkType";
import { normalizeLinkTypePropertyKeys } from "./NoteTypePropertyKeys";

function file(path: string): TFile {
  const name = path.split("/").pop() ?? path;
  return {
    path,
    name,
    basename: name.replace(/\.md$/i, "")
  } as TFile;
}

describe("O3LinkType baseline characterization", () => {
  it("parses a Force Based definition without changing its link semantics", () => {
    const definition = new O3LinkType(file("LinkTypes/Client.md"), {
      key: "Client",
      property: "client",
      linkType: "Force Based",
      LinkDiscoveryDirection: "outgoing",
      linkForce: 0.03,
      linkDistance: 180
    });

    expect(definition.key).toBe("Client");
    expect(definition.definitionId).toBe("LinkTypes/Client.md");
    expect(definition.property).toBe("client");
    expect(definition.properties).toEqual(["client"]);
    expect(definition.writeProperty).toBe("client");
    expect(definition.linkType).toBe("Force Based");
    expect(definition.semantic).toBe("link");
    expect(definition.linkDiscoveryDirection).toBe("outgoing");
    expect(definition.linkForce).toBe(0.03);
    expect(definition.linkDistance).toBe(180);
  });

  it("keeps Direction Based layout distinct from relationship discovery direction", () => {
    const definition = new O3LinkType(file("LinkTypes/Children.md"), {
      key: "Children",
      property: "parents",
      linkType: "Direction Based",
      LinkDiscoveryDirection: "incoming",
      linkDirection: "down",
      linkXAxis: 40,
      linkYAxis: 160
    });

    expect(definition.linkType).toBe("Direction Based");
    expect(definition.semantic).toBe("link");
    expect(definition.linkDiscoveryDirection).toBe("incoming");
    expect(definition.linkDirection).toBe("down");
    expect(definition.linkXAxis).toBe(40);
    expect(definition.linkYAxis).toBe(160);
  });

  it("characterizes parent as a semantic mode over the force-layout fallback", () => {
    const definition = new O3LinkType(file("LinkTypes/Parent.md"), {
      key: "Parent",
      property: "parents",
      linkType: "parent"
    });

    expect(definition.semantic).toBe("parent");
    expect(definition.linkType).toBe("Force Based");
  });

  it("reads every configured property and uses the first one as the write target", () => {
    const definition = new O3LinkType(file("LinkTypes/Scope.md"), {
      key: "Scope",
      property: ["Parts", "Deliverables", "parts"],
      properties: ["Milestones", "deliverables"]
    });

    expect(definition.properties).toEqual([
      "parts",
      "deliverables",
      "milestones"
    ]);
    expect(definition.writeProperty).toBe("parts");
    expect(definition.property).toBe("scope");
  });

  it("parses Lens as a distinct mode with an explicit write property", () => {
    const definition = new O3LinkType(file("LinkTypes/Scope lens.md"), {
      key: "Scope lens",
      property: ["parts", "deliverables"],
      linkType: "lens",
      writeProperty: "deliverables"
    });

    expect(definition.linkType).toBe("lens");
    expect(definition.semantic).toBe("lens");
    expect(definition.properties).toEqual(["parts", "deliverables"]);
    expect(definition.writeProperty).toBe("deliverables");
    expect(definition.isSupportedLinkType).toBe(true);
  });

  it("preserves unknown linkType values instead of rewriting them as Force Based", () => {
    const definition = new O3LinkType(file("LinkTypes/Unknown.md"), {
      key: "Unknown",
      property: "related",
      linkType: "Experimental Layout"
    });

    expect(definition.linkType).toBe("Experimental Layout");
    expect(definition.rawLinkType).toBe("Experimental Layout");
    expect(definition.isSupportedLinkType).toBe(false);
    expect(definition.semantic).toBe("link");
  });

  it("reports an invalid explicit write property", () => {
    const definition = new O3LinkType(file("LinkTypes/Invalid.md"), {
      property: ["parts", "deliverables"],
      linkType: "lens",
      writeProperty: "status"
    });

    expect(definition.writeProperty).toBe("status");
    expect(definition.isValid).toBe(false);
    expect(definition.validationErrors).toEqual([
      "writeProperty must be one of the configured read properties."
    ]);
  });
});

describe("O3LinkType badge icon frontmatter", () => {
  const lens = { property: ["parts", "deliverables"], linkType: "lens", writeProperty: "deliverables" };

  it("defaults the property mapping and reads case-insensitive aliases without changing the payload", () => {
    expect(normalizeLinkTypePropertyKeys({ property: "relations" }).linkTypeIcon).toBe("linkTypeIcon");
    const note = file("LinkTypes/Scope.md");
    const keys = { linkTypeIcon: " BadgeGlyph " };
    expect(new O3LinkType(note, { ...lens, BADGEGLYPH: "  text:ABC  " }, keys).linkTypeIcon).toBe("text:ABC");
    expect(new O3LinkType(note, { ...lens, LiNkTyPeIcOn: "👩🏽‍🔬" }, keys).linkTypeIcon).toBe("👩🏽‍🔬");
  });

  it.each([undefined, null, 7, true, ["telescope"], { icon: "telescope" }, "  "]
    .map((linkTypeIcon) => ({ linkTypeIcon })))(
    "ignores unsupported YAML value $linkTypeIcon without invalidating the definition", ({ linkTypeIcon }) => {
      const definition = new O3LinkType(file("LinkTypes/Scope.md"), { ...lens, linkTypeIcon });
      expect(definition.linkTypeIcon).toBeUndefined();
      expect(definition.isValid).toBe(true);
      expect(definition.validationErrors).toEqual([]);
      expect(definition.writeProperty).toBe("deliverables");
    }
  );

  it("retains the requested ID for host validation", () => {
    const definition = new O3LinkType(file("LinkTypes/Scope.md"), { ...lens, linkTypeIcon: "telescoppe" });
    expect(definition.linkTypeIcon).toBe("telescoppe");
    expect(definition.isValid).toBe(true);
  });
});

it("V3e reads mapped and default badge positions safely", () => {
  for (const side of ["over", "under", "left", "right"]) {
    const fm = { "badge position": " " + side.toUpperCase(), placement: "right" };
    expect(new O3LinkType(file("A.md"), fm).badgePosition).toBe(side);
    expect(new O3LinkType(file("A.md"), fm, { badgePosition: "placement" }).badgePosition).toBe("right");
  }
  for (const raw of ["", ["under"], 1, "other", null]) {
    expect(new O3LinkType(file("A.md"), { "badge position": raw }).badgePosition).toBeUndefined();
  }
  expect(new O3LinkType(file("A.md"), { property: "left" }, { badgePosition: "Property" }).badgePosition).toBeUndefined();
});
