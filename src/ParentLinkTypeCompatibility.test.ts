import { describe, expect, it, vi } from "vitest";
import { TFile, type App } from "obsidian";

vi.mock("obsidian", () => ({
  TFile: class {}, TFolder: class {}, Component: class {}, Menu: class {},
  Modal: class {}, FileView: class {}, Notice: class {}
}));

import { GraphEngine } from "./GraphEngine";
import { O3LinkType } from "./O3LinkType";
import { DEFAULT_LINK_TYPE_PROPERTY_KEYS } from "./NoteTypePropertyKeys";

function file(name: string): TFile {
  const basename = name.split("/").pop()!;
  return Object.assign(new TFile(), {
    path: `${name}.md`, name: `${basename}.md`, basename, extension: "md"
  });
}

describe("legacy Parent LinkType compatibility", () => {
  it.each(["outgoing", "incoming"] as const)(
    "keeps Force Based presentation, Parent semantics, and %s parent-container parity",
    (direction) => {
      const atlas = file("Atlas");
      const bolt = file("Bolt");
      const cog = file("Cog");
      const definitionFile = file("Types/Parent");
      const files = new Map([atlas, bolt, cog, definitionFile].map((item) => [item.path, item]));
      const frontmatter = new Map<string, Record<string, unknown>>([
        [atlas.path, { parents: ["[[Bolt]]", "[[Cog]]"], assemblies: ["[[Bolt]]"] }],
        [bolt.path, { Parents: ["[[Atlas]]"], assemblies: ["[[Atlas]]"] }],
        [cog.path, { parents: ["[[Atlas|Main]]"], unrelated: ["[[Atlas]]"] }],
        [definitionFile.path, {}]
      ]);
      const app = {
        vault: {
          getMarkdownFiles: () => [atlas, bolt, cog],
          getAbstractFileByPath: (path: string) => files.get(path) ?? null
        },
        metadataCache: {
          getFileCache: (item: TFile) => ({ frontmatter: frontmatter.get(item.path) ?? {} }),
          getFirstLinkpathDest: (candidate: string) => [atlas, bolt, cog].find(
            (item) => item.path === candidate || item.path === `${candidate}.md` || item.basename === candidate
          ) ?? null
        }
      } as unknown as App;
      const engine = new GraphEngine({} as HTMLElement, app, {
        initialSettings: {
          repulsionStrength: 1, centerStrength: 1, nodeRadius: 6, nodeConnectionSizeMultiplier: 0,
          nearRestVelocityThreshold: 0.05, restVelocityThreshold: 0.02, textFadeThreshold: 0.5
        }
      });
      Object.assign(engine, {
        canvas: { width: 800, height: 600, getBoundingClientRect: () => ({ left: 0, top: 0 }) },
        startSimulation: vi.fn(), renderBadges: vi.fn(), updateMenuCounter: vi.fn(),
        freezeExistingNodesForTopologyUpdate: vi.fn(), centerViewportOnGravityCenter: vi.fn(),
        reheatSimulation: vi.fn()
      });
      const legacyParent = new O3LinkType(definitionFile, {
        key: "Parents",
        property: ["parents", "assemblies"],
        writeProperty: "parents",
        linkType: "parent",
        [DEFAULT_LINK_TYPE_PROPERTY_KEYS.linkDiscoveryDirection]: direction
      }, DEFAULT_LINK_TYPE_PROPERTY_KEYS);

      expect(legacyParent).toMatchObject({
        linkType: "Force Based",
        rawLinkType: "parent",
        semantic: "parent",
        linkDiscoveryDirection: direction,
        properties: ["parents", "assemblies"],
        isSupportedLinkType: true
      });
      engine.setActiveLinkTypes([legacyParent]);
      engine.setSelectedLinkTypes(["parents"]);
      engine.updateGraph([atlas, bolt, cog], {});

      expect(engine.expandParentLinks(atlas.path, "parents")).toBe(true);
      expect(engine["edges"].filter(({ relationship }) => relationship === "parent").map(
        ({ from, to, definitionId }) => ({ from, to, definitionId })
      ).sort((left, right) => left.to.localeCompare(right.to))).toEqual([
        { from: atlas.path, to: bolt.path, definitionId: definitionFile.path },
        { from: atlas.path, to: cog.path, definitionId: definitionFile.path }
      ]);
      engine["syncParentContainers"]();
      const containers = [...engine["parentContainers"].values()];
      expect(containers).toHaveLength(1);
      expect(containers[0]?.origin).toBe(atlas.path);
      expect([...(containers[0]?.memberIds ?? [])].sort()).toEqual([bolt.path, cog.path]);

      engine.collapseParentLinks(atlas.path, "parents");
      engine["syncParentContainers"]();
      expect(engine["edges"].filter(({ relationship }) => relationship === "parent")).toEqual([]);
      expect(engine["parentContainers"].size).toBe(0);
    }
  );
});
