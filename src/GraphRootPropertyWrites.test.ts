import * as rootHost from "./ObsidianGraphRootPropertyMutationHandler";
import { describe, it, expect, vi } from "vitest";
import { TFile } from "obsidian";

vi.mock("obsidian", () => {
  class Component {
    cleanups: Array<() => void> = [];
    register(cleanup: () => void) { this.cleanups.push(cleanup); }
  }
  return {
    parseYaml: JSON.parse, Component, TFile: class { }, TFolder: class { }, Modal: class { }, Notice: class { }, MarkdownView: class { },
    EditableFileView: class {}, FileView: class { constructor(leaf: object) { Object.assign(this, leaf); } },
    Plugin: class { constructor(readonly app: unknown) { } },
    MarkdownRenderChild: class extends Component { constructor(readonly containerEl: unknown) { super(); } },
    FuzzySuggestModal: class { }, PluginSettingTab: class { }, Setting: class { }, Menu: class { }
  };
});
import BasesGraphPlugin from "./main";

import { ObsidianGraphRootInputHandler } from "./ObsidianGraphRootInputHandler";
import { BasesGraphView } from "./GraphView";
import { DEFAULT_GRAPH_PROPERTY_KEYS } from "./GraphPropertyKeys";
import { ObsidianGraphRootPropertyMutationHandler } from "./ObsidianGraphRootPropertyMutationHandler";
import { queueGraphDocumentMutation } from "./GraphDocumentMutationQueue";

function setup(fm: Record<string, unknown> = { rootNodeProperties: ["parts"] }) {
  const makeFile = (path: string) => {
    const basename = path.split("/").pop()!.replace(/\.md$/, "");
    return Object.assign(new TFile(), {
      path,
      extension: "md",
      basename,
      name: basename + ".md",
    });
  };

  const owner = makeFile("D/G.md");
  const a = makeFile("D/A.md");
  const b = makeFile("D/B.md");
  const files = new Map<string, TFile>([
    [owner.path, owner],
    [a.path, a],
    [b.path, b],
  ]);

  const write = vi.fn(async (file: TFile, cb: (fm: Record<string, unknown>) => void) => {
    cb(fm);
  });

  const app: any = {
    vault: {
      getAbstractFileByPath: vi.fn((path: string) => files.get(path) ?? null),
    },
    metadataCache: {
      getFirstLinkpathDest: vi.fn((linkpath: string) => {
        for (const f of files.values()) {
          if (f.path === linkpath || f.basename === linkpath) return f;
        }
        return null;
      }),
    },
    fileManager: {
      processFrontMatter: write,
    },
  };

  const view: any = Object.assign(Object.create(BasesGraphView.prototype), {
    app,
    file: owner,
    isFileMode: true,
    graphPropertyKeys: DEFAULT_GRAPH_PROPERTY_KEYS,
    defaultRootNodeProperties: ["parts", "subTasks"],
    readGraphFrontmatterFromDisk: vi.fn(async () => fm),
    reloadFromFile: vi.fn(async () => {}),
    offerRootConfiguration: vi.fn(),
    engine: {
      getEmbeddedGraphPathAtClientPosition: () => null,
    },
  });

  const drop = (...targets: TFile[]) =>
    view.onGraphDrop({
      preventDefault: vi.fn(),
      dataTransfer: {
        getData: (type: string) =>
          type === "application/x-o3-graph-node-paths"
            ? JSON.stringify(targets.map((t) => t.path))
            : "",
      },
    });

  return { view, app, fm, owner, a, b, files, drop, write };
}

it("adds root node from input without clobbering other fields", async () => {
  const { fm, view, owner } = setup({
    rootNodeProperties: ["parts"],
    Parts: null,
    other: "keep",
  });
  view.rootInputEl = { value: "A" };
  await view.addRootNodeFromInput();
  expect(fm).toEqual({
    rootNodeProperties: ["parts"],
    Parts: ["[[D/A]]"],
    other: "keep",
  });
});

it("preserves alias when appending via drop and reloads once", async () => {
  const { fm, view, owner, app, a, b, drop } = setup({
    rootNodeProperties: ["parts"],
    parts: "[[./A|alias]]",
  });
  await drop(a);
  await drop(a, b, b, owner);
  expect(fm.parts).toEqual(["[[./A|alias]]", "[[D/B]]"]);
  expect(view.reloadFromFile).toHaveBeenCalledTimes(1);
});

it("asks for property selection once per batch and handles cancel", async () => {
  const { fm, view, owner, a, b, drop } = setup({});
  const spy = vi
    .spyOn(
      (ObsidianGraphRootPropertyMutationHandler as any).prototype,
      "requestPropertySelection"
    )
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce("subTasks");
  try {
    await drop(a, b);
    expect(fm).toEqual({});
    expect(view.reloadFromFile).not.toHaveBeenCalled();

    await drop(a, b);
    expect(spy).toHaveBeenCalledTimes(2);
    expect(spy).toHaveBeenCalledWith(["parts", "subTasks"], owner);
    expect(fm.subTasks).toEqual(["[[D/A]]", "[[D/B]]"]);
    expect(view.reloadFromFile).toHaveBeenCalledTimes(1);
  } finally {
    spy.mockRestore();
  }
});

it.each([
  [{ rootNodeProperties: [], connected_base_filter: true }],
  [{ rootNodeProperties: ["none-type links"] }],
  [{ rootNodeProperties: ["parts"], parts: {} }],
  [{ rootNodeProperties: ["parts"], parts: ["[[D/A]]"], Parts: ["[[D/A]]"] }],
])("offers root configuration when properties are ambiguous %#", async (initial) => {
  const { fm, view, a, drop } = setup(initial);
  const before = structuredClone(fm);
  await drop(a);
  expect(view.offerRootConfiguration).toHaveBeenCalled();
  expect(fm).toEqual(before);
  expect(view.reloadFromFile).not.toHaveBeenCalled();
});

it("handles concurrent additions without losing saved layout", async () => {
  const {fm,view,app,owner,a,b,drop,write}=setup();
  let releaseFirstWrite!: () => void;
  const firstWriteStarted = new Promise<void>((r) => { releaseFirstWrite = r; });
  write.mockImplementationOnce(async (file, cb) => {
    queueGraphDocumentMutation(app, owner.path, async () => { fm.layout = "saved"; });
    releaseFirstWrite();
    cb(fm);
  });
  const first = drop(a);
  await firstWriteStarted;
  const second = drop(b);
  await Promise.all([first, second]);
  expect(fm.parts).toEqual(["[[D/A]]", "[[D/B]]"]);
  expect(fm.layout).toBe("saved");
  expect(view.reloadFromFile).toHaveBeenCalledTimes(2);
});

it("rejects failed drop without reload then succeeds on retry", async () => {
  const {fm,view,a,drop,write}=setup();
  write.mockRejectedValueOnce(new Error("write failed"));
  await expect(drop(a)).rejects.toThrow("write failed");
  expect(view.reloadFromFile).not.toHaveBeenCalled();
  expect(fm.parts).toBeUndefined();
  await drop(a);
  expect(fm.parts).toEqual(["[[D/A]]"]);
  expect(view.reloadFromFile).toHaveBeenCalledTimes(1);
});

it.each(["owner", "target", "property"])(
  "ignores stale write when %s changes",
  async (change) => {
    const {fm,view,owner,a,files,drop,write}=setup();
    write.mockImplementationOnce(async (file, cb) => {
      if (change === "property") {
        fm.rootNodeProperties = ["other"];
      } else {
        const original = change === "owner" ? owner : a;
        files.set(original.path, Object.assign(new TFile(), original));
      }
      cb(fm);
    });
    await drop(a);
    expect(fm.parts).toBeUndefined();
    expect(fm.other).toBeUndefined();
    expect(view.reloadFromFile).not.toHaveBeenCalled();
  }
);

it("ignores non-md root files", async () => {
  const { view, a, owner, write } = setup();
  await view.addRootFiles([owner, Object.assign(new TFile(), { path: "X.png", extension: "png" })]);
  expect(write).not.toHaveBeenCalled();
  expect(view.reloadFromFile).not.toHaveBeenCalled();
});

it("resolves root file via requestRootFile and populates parts", async () => {
  const { view, a, fm } = setup();
  const spy = vi
    .spyOn(ObsidianGraphRootInputHandler.prototype, "requestRootFile")
    .mockResolvedValue(a);
  try {
    await view.requestRootNodeInput();
    expect(fm.parts).toEqual(["[[D/A]]"]);
    expect(view.reloadFromFile).toHaveBeenCalledTimes(1);
  } finally {
    spy.mockRestore();
  }
});
describe("embed file drops", () => {
  it("classic view: drops files onto owner, dedupes, ignores self, refreshes once", async () => {
    const { view, owner, a, b, fm, write, drop } = setup();
    view.engine.getEmbeddedGraphPathAtClientPosition = () => a.path;
    view.refreshEmbeddedGraphDocument = vi.fn();
    await drop(a, b, owner);
    await drop(b);
    expect(write.mock.calls[0][0]).toBe(a);
    expect(view.refreshEmbeddedGraphDocument).toHaveBeenCalledTimes(1);
    expect(fm.parts).toEqual(["[[D/B]]", "[[D/G]]"]);
  });

  it("markdown child: requestRootNodeInput adds root, dropRoots adds dropped files", async () => {
    const { app, owner, a, b, fm } = setup();
    const plugin: any = Object.assign(Object.create(BasesGraphPlugin.prototype), {
      app,
      settings: {
        graphPropertyKeys: DEFAULT_GRAPH_PROPERTY_KEYS,
        defaultRootNodeProperties: ["parts"]
      },
      getBadgeInputIntegration: () => null,
      renderedGraphEmbeds: new Set()
    });
    const child = plugin.createRenderedGraphEmbed({}, owner);
    child.engine = { getEmbeddedGraphPathAtClientPosition: () => null };
    app.vault.read = async () => "---\n" + JSON.stringify(fm) + "\n---\nbody";
    child.refreshRootMembership = vi.fn();
    const spy = vi
      .spyOn(ObsidianGraphRootInputHandler.prototype, "requestRootFile")
      .mockResolvedValue(a);
    try {
      await child.requestRootNodeInput();
    } finally {
      spy.mockRestore();
    }
    const event = {
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
      dataTransfer: {
        getData: (type: string) =>
          type === "application/x-o3-graph-node-paths"
            ? JSON.stringify([a.path, b.path])
            : ""
      }
    };
    await child.dropRoots(event);
    expect(fm.parts).toEqual(["[[D/A]]", "[[D/B]]"]);
    expect(child.refreshRootMembership).toHaveBeenCalledTimes(2);
  });
});

it("cancels without write or reload and removes only selected link on retry", async () => {
  const { view, owner, a, fm, write } = setup({ parts: ["[[./A|one]]", "[[D/B|keep]]"], subTasks: "[[D/A]]", other: 42 });
  const spy = vi.spyOn(ObsidianGraphRootPropertyMutationHandler.prototype as any, "requestPropertySelection").mockResolvedValueOnce(null).mockResolvedValueOnce("parts");
  try {
    view.refreshEmbeddedGraphDocument = vi.fn();
    await view.removeEmbeddedRootNode(owner.path, a.path);
    expect(write).not.toHaveBeenCalled();
    expect(view.refreshEmbeddedGraphDocument).not.toHaveBeenCalled();
    view.refreshEmbeddedGraphDocument = vi.fn();
    await view.removeEmbeddedRootNode(owner.path, a.path);
    expect(write).toHaveBeenCalledTimes(1);
    expect(fm.parts).toEqual(["[[D/B|keep]]"]);
    expect(fm.subTasks).toEqual("[[D/A]]");
    expect(fm.other).toEqual(42);
    expect(view.refreshEmbeddedGraphDocument).toHaveBeenCalled();
  } finally {
    spy.mockRestore();
  }
});
it.each([
  { parts: "see [[D/A]] now" },
  { parts: ["[[D/A]]", "[[D/A]]"] },
  { rootNodeProperties: [], parts: "[[D/A]]", connected_base_filter: "x" },
  { rootNodeProperties: ["None-type links"], body: "[[D/A]]" }
])("does not change or refresh for %j", async (initial) => {
  const { view, owner, a, fm, write } = setup(initial);
  view.refreshEmbeddedGraphDocument = vi.fn();
  await view.removeEmbeddedRootNode(owner.path, a.path);
  expect(write).not.toHaveBeenCalled();
  expect(view.refreshEmbeddedGraphDocument).not.toHaveBeenCalled();
  expect(fm).toEqual(initial);
});
it("does not alter parts when callback changes rootNodeProperties", async () => {
  const { view, owner, a, fm, write } = setup({ parts: "[[D/A]]" });
  write.mockImplementationOnce(async (_file, cb) => { fm.rootNodeProperties = ["other"]; cb(fm); });
  await view.removeEmbeddedRootNode(owner.path, a.path);
  expect(fm.parts).toEqual("[[D/A]]");
  expect(fm.rootNodeProperties).toEqual(["other"]);
});
it("updates root list toggles none type and retries after write rejection", async () => {
  const { view, fm, write } = setup({});
  await view.updateRootNodePropertyList("parts", false);
  expect(fm.rootNodeProperties).toEqual(["subTasks"]);
  await view.updateRootNodePropertyList("subTasks", false);
  expect(fm.rootNodeProperties).toEqual([]);
  await view.updateRootNodePropertyList("None-type links", true);
  expect(fm.rootNodeProperties).toEqual(["None-type links"]);
  const second = setup({ RootNodeProperties: ["parts"] });
  second.write.mockRejectedValueOnce(new Error("busy"));
  await expect(second.view.updateRootNodePropertyList("parts", false)).rejects.toThrow("busy");
  second.write.mockImplementationOnce(async (_file, cb) => { second.fm.RootNodeProperties = ["parts", "later"]; cb(second.fm); });
  await second.view.updateRootNodePropertyList("parts", false);
  expect(second.fm).toEqual({ RootNodeProperties: ["later"] });
});

it("keeps concurrent rootNodeProperties additions when removing an embedded root node", async () => {
  const { view, app, owner, a, b, fm, write, drop } = setup({ rootNodeProperties: ["parts"], parts: ["[[D/A]]", "[[D/B|alias]]"] });
  view.refreshEmbeddedGraphDocument = vi.fn();
  write.mockImplementationOnce(async (_file, cb) => {
    fm.parts = ["[[D/A]]", "[[D/B|alias]]", "[[Added]]"];
    cb(fm);
  });
  await view.removeEmbeddedRootNode(owner.path, a.path);
  expect(fm.parts).toEqual(["[[D/B|alias]]", "[[Added]]"]);
});

it("does not write or refresh for an empty classic embed and cancels configuration", async () => {
  const { view, a, b, write, drop } = setup({ rootNodeProperties: [] });
  view.engine.getEmbeddedGraphPathAtClientPosition = () => a.path;
  view.refreshEmbeddedGraphDocument = vi.fn();
  const spy = vi
    .spyOn(rootHost, "offerRootConfiguration")
    .mockImplementation(() => { });
  try {
    await drop(b);
    expect(spy).toHaveBeenCalledWith(view.app, a, "rootNodeProperties");
    expect(write).not.toHaveBeenCalled();
    expect(view.refreshEmbeddedGraphDocument).not.toHaveBeenCalled();
  } finally {
    spy.mockRestore();
  }
});

it("writes the classic root input part and refreshes once", async () => {
  const { view, a, b, write } = setup();
  view.refreshEmbeddedGraphDocument = vi.fn();
  const spy = vi
    .spyOn(ObsidianGraphRootInputHandler.prototype, "requestRootFile")
    .mockResolvedValue(b);
  try {
    await view.requestRootNodeInput(a.path);
    expect(write.mock.calls[0][0]).toBe(a);
    expect(view.refreshEmbeddedGraphDocument).toHaveBeenCalledTimes(1);
  } finally {
    spy.mockRestore();
  }
});
