import { describe, expect, it, vi } from "vitest";

vi.mock("obsidian", () => {
  class TFile {}
  return { TFile };
});

import { TFile } from "obsidian";
import { ObsidianGraphLinkMutationHandler } from "./ObsidianGraphLinkMutationHandler";

function file(path: string): TFile {
  const name = path.slice(path.lastIndexOf("/") + 1);
  return Object.assign(new TFile(), { path, name, basename: name.replace(/\.md$/i, ""), extension: "md" });
}

function appFixture(frontmatter: Record<string, unknown>) {
  const parent = file("Parent.md");
  const child = file("Child.md");
  const files = new Map([[parent.path, parent], [child.path, child]]);
  return {
    parent,
    child,
    files,
    app: {
      vault: {
        getAbstractFileByPath: (path: string) => files.get(path) ?? null
      },
      metadataCache: {
        getFirstLinkpathDest: (candidate: string) => candidate === "Child" ? child
          : candidate === "Parent" ? parent : undefined
      },
      fileManager: {
        generateMarkdownLink: (target: TFile) => `[[${target.basename}]]`,
        processFrontMatter: async (_target: TFile, callback: (value: Record<string, unknown>) => void) => {
          callback(frontmatter);
        }
      }
    }
  };
}

describe("ObsidianGraphLinkMutationHandler Lens mutations", () => {
  it("removes a Lens target from every matching read property", async () => {
    const frontmatter: Record<string, unknown> = {
      status: ["[[Child]]"],
      tags: ["[[Child]]"]
    };
    const fixture = appFixture(frontmatter);
    const handler = new ObsidianGraphLinkMutationHandler(fixture.app as never);

    const result = await handler.applyBadgeDrop({
      target: { nodeId: "Parent.md", path: "Parent.md" },
      sources: [{ nodeId: "Child.md", path: "Child.md" }],
      property: "status",
      readProperties: ["status", "tags"],
      semantic: "lens",
      discoveryDirection: "outgoing"
    });

    expect(result).toEqual({ added: [], removed: ["Child.md"], skipped: [] });
    expect(frontmatter.status).toBeUndefined();
    expect(frontmatter.tags).toBeUndefined();
  });

  it("adds a new Lens target through its write property when no read property matches", async () => {
    const frontmatter: Record<string, unknown> = { tags: ["[[Other]]"] };
    const fixture = appFixture(frontmatter);
    const handler = new ObsidianGraphLinkMutationHandler(fixture.app as never);

    const result = await handler.applyBadgeDrop({
      target: { nodeId: "Parent.md", path: "Parent.md" },
      sources: [{ nodeId: "Child.md", path: "Child.md" }],
      property: "status",
      readProperties: ["status", "tags"],
      semantic: "lens",
      discoveryDirection: "outgoing"
    });

    expect(result).toEqual({ added: ["Child.md"], removed: [], skipped: [] });
    expect(frontmatter.status).toEqual(["[[Child]]"]);
  });

  it("removes an incoming Lens relationship from every matching read property on the member", async () => {
    const frontmatter: Record<string, unknown> = {
      Parents: ["[[Parent|Main]]", "[[Other]]"],
      assemblies: ["[[Parent]]"],
      unrelated: ["[[Parent]]"]
    };
    const fixture = appFixture(frontmatter);
    const handler = new ObsidianGraphLinkMutationHandler(fixture.app as never);

    const result = await handler.applyBadgeDrop({
      target: { nodeId: "Parent.md", path: "Parent.md" },
      sources: [{ nodeId: "Child.md", path: "Child.md" }],
      property: "parents",
      readProperties: ["parents", "assemblies"],
      semantic: "lens",
      discoveryDirection: "incoming"
    });

    expect(result).toEqual({ added: [], removed: ["Child.md"], skipped: [] });
    expect(frontmatter).toEqual({
      Parents: ["[[Other]]"],
      unrelated: ["[[Parent]]"]
    });
  });

  it("changes only the selected incoming relationship for a property-specific toggle", async () => {
    const frontmatter: Record<string, unknown> = {
      Parents: ["[[Parent]]"],
      assemblies: ["[[Parent]]"],
      unrelated: ["[[Parent]]"]
    };
    const fixture = appFixture(frontmatter);
    const handler = new ObsidianGraphLinkMutationHandler(fixture.app as never);

    const result = await handler.applyBadgeDrop({
      target: { nodeId: "Parent.md", path: "Parent.md" },
      sources: [{ nodeId: "Child.md", path: "Child.md" }],
      property: "parents",
      readProperties: ["parents", "assemblies"],
      discoveryDirection: "incoming"
    });

    expect(result).toEqual({ added: [], removed: ["Child.md"], skipped: [] });
    expect(frontmatter).toEqual({
      assemblies: ["[[Parent]]"],
      unrelated: ["[[Parent]]"]
    });
  });

  it("adds a missing incoming Lens relationship on the member and leaves existing add-only data unchanged", async () => {
    const existing: Record<string, unknown> = {
      Parents: ["[[Parent|Main assembly]]", "[[Other]]"],
      assemblies: ["[[Parent]]"],
      unrelated: ["[[Parent]]"]
    };
    const fixture = appFixture(existing);
    const handler = new ObsidianGraphLinkMutationHandler(fixture.app as never);
    const request = {
      target: { nodeId: "Parent.md", path: "Parent.md" },
      sources: [{ nodeId: "Child.md", path: "Child.md" }],
      property: "parents",
      readProperties: ["parents", "assemblies"],
      semantic: "lens",
      discoveryDirection: "incoming"
    } as const;
    await expect(handler.applyBadgeLinkAdd(request)).resolves.toMatchObject({
      added: [], alreadyPresent: ["Child.md"], changedFilePaths: [], skipped: ["Child.md"]
    });
    expect(existing).toEqual({
      Parents: ["[[Parent|Main assembly]]", "[[Other]]"],
      assemblies: ["[[Parent]]"],
      unrelated: ["[[Parent]]"]
    });

    const empty: Record<string, unknown> = {};
    const second = appFixture(empty);
    const toggled = await new ObsidianGraphLinkMutationHandler(second.app as never).applyBadgeDrop(request);
    expect(toggled).toEqual({ added: ["Child.md"], removed: [], skipped: [] });
    expect(empty).toEqual({ parents: ["[[Parent]]"] });
  });

  it("declines an undecided both-direction write without touching either file", async () => {
    const frontmatter: Record<string, unknown> = { Parents: ["[[Parent]]"] };
    const fixture = appFixture(frontmatter);
    const handler = new ObsidianGraphLinkMutationHandler(fixture.app as never);
    const request = {
      target: { nodeId: "Parent.md", path: "Parent.md" },
      sources: [{ nodeId: "Child.md", path: "Child.md" }],
      property: "parents",
      readProperties: ["parents", "assemblies"],
      semantic: "lens",
      discoveryDirection: "both"
    } as const;

    await expect(handler.applyBadgeDrop(request)).resolves.toMatchObject({
      added: [], removed: [], skipped: ["Child.md"]
    });
    await expect(handler.applyBadgeLinkAdd({ ...request, origin: "clipboard-batch" })).resolves.toMatchObject({
      added: [], removed: [], skipped: ["Child.md"], changedFilePaths: []
    });
    expect(frontmatter).toEqual({ Parents: ["[[Parent]]"] });
  });
});

describe("add-only badge link mutations", () => {
  it.each(["link", "parent", "lens"] as const)("uses the actual write property and equivalent read properties for %s", async (semantic) => {
    const frontmatter = { RELATED: 12, Legacy: ["untouched", "[[Child#Section|Alias]]"], unrelated: "value" };
    const f = appFixture(frontmatter);
    const added = file("Extra, (2).md");
    f.files.set(added.path, added);
    const write = vi.spyOn(f.app.fileManager, "processFrontMatter");
    const handler = new ObsidianGraphLinkMutationHandler(f.app as never);
    const request = {
      target: { nodeId: "two", path: f.parent.path },
      sources: [f.child, added, f.parent, added].map(({ path }) => ({ nodeId: path, path })),
      property: "related", readProperties: ["legacy", "related"],
      discoveryDirection: semantic === "lens" ? "outgoing" : "both",
      definitionId: "Definitions/Label, not a YAML key.md", semantic, origin: "clipboard-batch"
    } as const;
    const result = await handler.applyBadgeLinkAdd(request);
    expect(write).toHaveBeenCalledOnce();
    expect(result).toMatchObject({
      added: [added.path], alreadyPresent: [f.child.path], removed: [], skipped: [f.parent.path, f.child.path],
      changedFilePaths: [f.parent.path], failed: []
    });
    expect(frontmatter).toEqual({ RELATED: [12, "[[Extra, (2)]]"], Legacy: ["untouched", "[[Child#Section|Alias]]"], unrelated: "value" });
    f.app.metadataCache.getFirstLinkpathDest = (candidate) => f.files.get(`${candidate}.md`);
    const repeated = await handler.applyBadgeLinkAdd(request);
    expect(repeated).toMatchObject({ added: [], removed: [], alreadyPresent: [f.child.path, added.path], changedFilePaths: [] });
    expect(frontmatter.RELATED).toEqual([12, "[[Extra, (2)]]"]);
  });

  it("reads inside each incoming write, keeps concurrent edits and isolates a rejected file", async () => {
    const f = appFixture({});
    const good = file("Folder/A.md"), failed = file("Folder/B.md"), duplicate = file("Folder/C.md");
    for (const entry of [good, failed, duplicate]) f.files.set(entry.path, entry);
    const frontmatterByPath = new Map<string, Record<string, unknown>>([
      [good.path, { Related: ["value", false] }], [duplicate.path, { Legacy: "[Parent](../Parent.md#Heading)" }]
    ]);
    const generate = vi.spyOn(f.app.fileManager, "generateMarkdownLink").mockReturnValue("[Parent](../Parent.md)");
    const process = vi.spyOn(f.app.fileManager, "processFrontMatter").mockImplementation(async (target, callback) => {
      if (target === failed) throw new Error("Read-only");
      const current = frontmatterByPath.get(target.path)!;
      if (target === good) (current.Related as unknown[]).push("concurrent edit");
      callback(current);
    });
    const result = await new ObsidianGraphLinkMutationHandler(f.app as never).applyBadgeLinkAdd({
      target: { nodeId: "parent", path: f.parent.path },
      sources: [good, failed, duplicate].map(({ path }) => ({ nodeId: path, path })),
      property: "related", readProperties: ["legacy"], discoveryDirection: "incoming", origin: "clipboard-batch"
    });
    expect(process.mock.calls.map(([target]) => target.path)).toEqual([good.path, failed.path, duplicate.path]);
    expect(generate).toHaveBeenCalledExactlyOnceWith(f.parent, good.path);
    expect(frontmatterByPath.get(good.path)).toEqual({ Related: ["value", false, "concurrent edit", "[Parent](../Parent.md)"] });
    expect(frontmatterByPath.get(duplicate.path)).toEqual({ Legacy: "[Parent](../Parent.md#Heading)" });
    expect(result).toMatchObject({
      added: [good.path], alreadyPresent: [duplicate.path], changedFilePaths: [good.path],
      failed: [{ path: failed.path, filePath: failed.path, reason: "Read-only" }]
    });
  });

  it("shares encoded path matching with property paste and badge drag/drop", async () => {
    const target = file("A #one%20(2).md");
    const reference = "[A](./A%20%23one%2520(2).md#Heading)";
    const frontmatter = { RELATED: [0, reference, { preserve: true }] };
    const f = appFixture(frontmatter);
    f.files.set(target.path, target);
    const handler = new ObsidianGraphLinkMutationHandler(f.app as never);
    const request = {
      target: { nodeId: f.parent.path, path: f.parent.path }, sources: [{ nodeId: target.path, path: target.path }],
      property: "related", discoveryDirection: "outgoing"
    } as const;
    await expect(handler.applyBadgeLinkAdd(request)).resolves.toMatchObject({ added: [], skipped: [target.path] });
    expect(frontmatter.RELATED).toEqual([0, reference, { preserve: true }]);
    await expect(handler.applyBadgeDrop(request)).resolves.toMatchObject({ removed: [target.path] });
    expect(frontmatter.RELATED).toEqual([0, { preserve: true }]);
  });
});

function incomingLensFixture(frontmatterByPath: Record<string, Record<string, unknown>>) {
  const docs = structuredClone(frontmatterByPath);
  const files = new Map(Object.keys(docs).map((path) => [path, file(path)]));
  const app = {
    vault: {
      getAbstractFileByPath: (path: string) => files.get(path) ?? null
    },
    metadataCache: {
      getFirstLinkpathDest: (candidate: string, sourcePath: string) => {
        let path = candidate.trim().split("|")[0]?.split("#")[0]?.trim() ?? "";
        if (path.startsWith("./") || path.startsWith("../")) {
          const parts = sourcePath.split("/").slice(0, -1);
          for (const part of path.split("/")) {
            if (!part || part === ".") continue;
            if (part === "..") parts.pop();
            else parts.push(part);
          }
          path = parts.join("/");
        }
        try { path = decodeURIComponent(path); } catch { /* Keep literal path. */ }
        return files.get(path) ?? files.get(`${path}.md`) ?? null;
      }
    },
    fileManager: {
      generateMarkdownLink: (target: TFile) => `[[${target.basename}]]`,
      processFrontMatter: async (target: TFile, callback: (value: Record<string, unknown>) => void) => {
        callback(docs[target.path]!);
      }
    }
  };
  return { app, docs, files };
}

describe("Lens mutation data protection", () => {
  const incomingLens = {
    target: { nodeId: "Atlas.md", path: "Atlas.md" },
    sources: [{ nodeId: "Bolt.md", path: "Bolt.md" }],
    property: "parents", readProperties: ["parents", "assemblies"],
    semantic: "lens" as const, discoveryDirection: "incoming" as const
  };

  it.each([
    ["scalar", { parents: "[[Atlas]] and [[Other]]" }],
    ["list", { parents: ["[[Atlas]] and [[Other]]"] }]
  ])("declines an ambiguous incoming Lens %s without removing Other or text", async (_form, bolt) => {
    const f = incomingLensFixture({ "Atlas.md": {}, "Bolt.md": bolt, "Other.md": {} });
    const before = structuredClone(f.docs["Bolt.md"]);
    const result = await new ObsidianGraphLinkMutationHandler(f.app as never).applyBadgeDrop(incomingLens);
    expect(f.docs["Bolt.md"]).toEqual(before);
    expect(result.removed).toEqual([]);
    expect(result.skipped).toContain("Bolt.md");
  });

  it("validates every incoming Lens property before removing any clean match", async () => {
    const f = incomingLensFixture({
      "Atlas.md": {},
      "Bolt.md": {
        parents: ["[[Atlas]]"],
        assemblies: ["[[Atlas]] and [[Other]]"]
      },
      "Other.md": {}
    });
    const before = structuredClone(f.docs["Bolt.md"]);
    const result = await new ObsidianGraphLinkMutationHandler(f.app as never).applyBadgeDrop(incomingLens);
    expect(f.docs["Bolt.md"]).toEqual(before);
    expect(result.removed).toEqual([]);
    expect(result.skipped).toContain("Bolt.md");
  });

  it("declines case-colliding keys for incoming Lens add and toggle but respects one remapped key", async () => {
    const collidedToggle = incomingLensFixture({
      "Atlas.md": {},
      "Bolt.md": { parents: ["[[Atlas]]"], Parents: ["[[Other]]"] },
      "Other.md": {}
    });
    const toggleBefore = structuredClone(collidedToggle.docs["Bolt.md"]);
    const toggle = await new ObsidianGraphLinkMutationHandler(collidedToggle.app as never)
      .applyBadgeDrop(incomingLens);
    expect(collidedToggle.docs["Bolt.md"]).toEqual(toggleBefore);
    expect(toggle.removed).toEqual([]);
    expect(toggle.skipped).toContain("Bolt.md");

    const collidedAdd = incomingLensFixture({
      "Atlas.md": {},
      "Bolt.md": { parents: ["[[Other]]"], Parents: ["[[Keep]]"] },
      "Other.md": {}
    });
    const addBefore = structuredClone(collidedAdd.docs["Bolt.md"]);
    const add = await new ObsidianGraphLinkMutationHandler(collidedAdd.app as never)
      .applyBadgeLinkAdd({ ...incomingLens, origin: "clipboard-batch" });
    expect(collidedAdd.docs["Bolt.md"]).toEqual(addBefore);
    expect(add.added).toEqual([]);
    expect(add.skipped).toContain("Bolt.md");

    const remapped = incomingLensFixture({
      "Atlas.md": {},
      "Bolt.md": { Parents: ["[[Other]]"] },
      "Other.md": {}
    });
    const remappedBefore = structuredClone(remapped.docs["Bolt.md"]);
    const remappedAdd = await new ObsidianGraphLinkMutationHandler(remapped.app as never)
      .applyBadgeLinkAdd({ ...incomingLens, origin: "clipboard-batch" });
    expect(remappedAdd).toMatchObject({ added: ["Bolt.md"], changedFilePaths: ["Bolt.md"] });
    expect(remapped.docs["Bolt.md"]).toEqual({ Parents: ["[[Other]]", "[[Atlas]]"] });
    expect(remapped.docs["Atlas.md"]).toEqual({});

    const cleanToggle = incomingLensFixture({
      "Atlas.md": {},
      "Bolt.md": { Parents: ["[[Atlas|Main]]", "[[Other]]"], assemblies: ["[[Atlas]]"] },
      "Other.md": {}
    });
    const cleanBefore = structuredClone(cleanToggle.docs["Atlas.md"]);
    const toggled = await new ObsidianGraphLinkMutationHandler(cleanToggle.app as never)
      .applyBadgeDrop(incomingLens);
    expect(toggled).toEqual({ added: [], removed: ["Bolt.md"], skipped: [] });
    expect(cleanToggle.docs["Bolt.md"]).toEqual({ Parents: ["[[Other]]"] });
    expect(cleanToggle.docs["Atlas.md"]).toEqual(cleanBefore);
    expect(remappedBefore).toEqual({ Parents: ["[[Other]]"] });
  });

  it("keeps the control add-only relationship already present through another read property", async () => {
    const f = incomingLensFixture({
      "Atlas.md": {},
      "Bolt.md": { Parents: ["[[Atlas|Main]]", "[[Other]]"], assemblies: ["[[Atlas]]"] },
      "Other.md": {}
    });
    const before = structuredClone(f.docs["Bolt.md"]);
    const result = await new ObsidianGraphLinkMutationHandler(f.app as never)
      .applyBadgeLinkAdd({ ...incomingLens, origin: "clipboard-batch" });
    expect(result).toMatchObject({ added: [], alreadyPresent: ["Bolt.md"], changedFilePaths: [] });
    expect(f.docs["Bolt.md"]).toEqual(before);
  });

  it("applies the same ambiguity protection to outgoing Lens toggles", async () => {
    const f = incomingLensFixture({
      "Atlas.md": {
        parents: ["[[Bolt]]"],
        assemblies: ["[[Bolt]] and [[Other]]"]
      },
      "Bolt.md": {},
      "Other.md": {}
    });
    const before = structuredClone(f.docs["Atlas.md"]);
    const result = await new ObsidianGraphLinkMutationHandler(f.app as never).applyBadgeDrop({
      target: { nodeId: "Atlas.md", path: "Atlas.md" },
      sources: [{ nodeId: "Bolt.md", path: "Bolt.md" }],
      property: "parents", readProperties: ["parents", "assemblies"],
      semantic: "lens", discoveryDirection: "outgoing"
    });
    expect(f.docs["Atlas.md"]).toEqual(before);
    expect(result.removed).toEqual([]);
    expect(result.skipped).toContain("Bolt.md");
  });

  it("declines outgoing Lens add on case-colliding owner keys", async () => {
    const f = incomingLensFixture({
      "Atlas.md": { parents: ["[[Other]]"], Parents: ["[[Keep]]"] },
      "Bolt.md": {},
      "Other.md": {}
    });
    const before = structuredClone(f.docs["Atlas.md"]);
    const result = await new ObsidianGraphLinkMutationHandler(f.app as never).applyBadgeLinkAdd({
      target: { nodeId: "Atlas.md", path: "Atlas.md" },
      sources: [{ nodeId: "Bolt.md", path: "Bolt.md" }],
      property: "parents", readProperties: ["parents", "assemblies"],
      semantic: "lens", discoveryDirection: "outgoing", origin: "clipboard-batch"
    });
    expect(f.docs["Atlas.md"]).toEqual(before);
    expect(result.added).toEqual([]);
    expect(result.skipped).toContain("Bolt.md");
  });
});

describe("both-direction policy stays scoped to Lens definitions", () => {
  it.each(["applyBadgeDrop", "applyBadgeLinkAdd"] as const)(
    "restores the G3 outgoing write for an ordinary both-direction LinkType via %s",
    async (method) => {
      const f = incomingLensFixture({ "Atlas.md": {}, "Bolt.md": {} });
      const request = {
        target: { nodeId: "Atlas.md", path: "Atlas.md" },
        sources: [{ nodeId: "Bolt.md", path: "Bolt.md" }],
        property: "parents", semantic: "link" as const, discoveryDirection: "both" as const,
        ...(method === "applyBadgeLinkAdd" ? { origin: "clipboard-batch" as const } : {})
      };
      const result = await new ObsidianGraphLinkMutationHandler(f.app as never)[method](request);
      expect(result.added).toEqual(["Bolt.md"]);
      expect(f.docs["Atlas.md"]).toEqual({ parents: ["[[Bolt]]"] });
      expect(f.docs["Bolt.md"]).toEqual({});
    }
  );
});
