import { describe, expect, it, vi } from "vitest";
import { TFile, getIcon } from "obsidian";
import { GraphEngine } from "./GraphEngine";
import { GraphRenderVisibilityPolicy } from "./graph-application/GraphRenderVisibilityPolicy";
import { BasesGraphView } from "./GraphView";
import { O3LinkType } from "./O3LinkType";
import { normalizeLinkTypePropertyKeys } from "./NoteTypePropertyKeys";
import { O3NodeBadge, resolveO3NodeBadgeIntent } from "./O3NodeBadge";

vi.mock("obsidian", () => ({
  TFile: class {},
  TFolder: class {},
  EditableFileView: class {}, FileView: class {},
  Modal: class {},
  Component: class {},
  Menu: class {},
  Notice: class {},
  parseYaml: (text: string) => JSON.parse(text),
  stringifyYaml: (value: unknown) => JSON.stringify(value),
  getIcon: (name: string) => ["scan-search", "telescope", "x"].includes(name) ? { svg: name } : null
}));

const base = {
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false
};

describe("O3NodeBadge modifier characterization", () => {
  it("toggles for an ordinary click and Ctrl/Cmd+Shift", () => {
    expect(resolveO3NodeBadgeIntent(base)).toBe("toggle-badge");
    expect(resolveO3NodeBadgeIntent({ ...base, ctrlKey: true, shiftKey: true }))
      .toBe("toggle-badge");
    expect(resolveO3NodeBadgeIntent({ ...base, metaKey: true, shiftKey: true }))
      .toBe("toggle-badge");
  });

  it("opens link input for Alt with any other modifier", () => {
    expect(resolveO3NodeBadgeIntent({ ...base, altKey: true }))
      .toBe("open-badge-input");
    expect(resolveO3NodeBadgeIntent({
      ...base,
      altKey: true,
      ctrlKey: true,
      metaKey: true,
      shiftKey: true
    })).toBe("open-badge-input");
  });

  it("expands a chain for Ctrl or Cmd without Shift", () => {
    expect(resolveO3NodeBadgeIntent({ ...base, ctrlKey: true }))
      .toBe("expand-badge-chain");
    expect(resolveO3NodeBadgeIntent({ ...base, metaKey: true }))
      .toBe("expand-badge-chain");
  });

  it("gives Alt precedence over Ctrl/Cmd chain expansion", () => {
    expect(resolveO3NodeBadgeIntent({ ...base, altKey: true, ctrlKey: true }))
      .toBe("open-badge-input");
    expect(resolveO3NodeBadgeIntent({ ...base, altKey: true, metaKey: true }))
      .toBe("open-badge-input");
  });
});

class BadgeElement {
  readonly remove = vi.fn();
  readonly dataset: Record<string, string> = {};
  readonly attributes = new Map<string, string>();
  readonly css = new Map<string, string>();
  readonly classes = new Set<string>();
  readonly children: unknown[] = [];
  readonly listeners = new Map<string, (event: MouseEvent) => void>();
  readonly style = { setProperty: (key: string, value: string) => this.css.set(key, value) };
  readonly classList = {
    add: (name: string) => this.classes.add(name),
    remove: (name: string) => this.classes.delete(name),
    contains: (name: string) => this.classes.has(name),
    toggle: (name: string, enabled: boolean) => enabled ? this.classes.add(name) : this.classes.delete(name)
  };
  title = "";
  private text = "";

  get textContent() { return this.text; }
  set textContent(text: string) {
    this.replaceChildren();
    this.text = text;
  }
  replaceChildren(...children: unknown[]) {
    this.text = "";
    this.children.splice(0, this.children.length, ...children);
  }
  setAttribute(name: string, value: string) { this.attributes.set(name, value); }
  addClass(name: string) { this.classList.add(name); }
  addEventListener(name: string, listener: (event: MouseEvent) => void) { this.listeners.set(name, listener); }
  appendChild(child: BadgeElement) { this.children.push(child); return child; }
  cloneNode() {
    const copy = new BadgeElement();
    for (const name of this.classes) copy.addClass(name);
    copy.textContent = this.textContent;
    return copy;
  }
  createDiv() { return this.createSpan(); }
  createSpan(options: { cls?: string | string[]; text?: string } = {}) {
    const span = new BadgeElement();
    for (const name of Array.isArray(options.cls) ? options.cls : [options.cls]) {
      if (name) span.addClass(name);
    }
    if (options.text) span.textContent = options.text;
    this.children.push(span);
    return span;
  }
  querySelector(selector: string) {
    return this.children.find((child): child is BadgeElement =>
      child instanceof BadgeElement && child.classes.has(selector.slice(1))
    );
  }
}

function lensFile(name: string): TFile {
  return Object.assign(new TFile(), { path: `LinkTypes/${name}.md`, basename: name, extension: "md" });
}

function lensDefinition(file: TFile, linkTypeIcon?: string): O3LinkType {
  return new O3LinkType(file, { property: "parts", linkType: "lens", linkTypeIcon });
}

it("keeps the lens styling and modifier intents when an override renders as SVG", () => {
  const anchor = new BadgeElement();
  const onIntent = vi.fn();
  new O3NodeBadge(anchor as unknown as HTMLElement, lensDefinition(lensFile("Scope"), "telescope"), onIntent, getIcon)
    .render();
  const badge = anchor.querySelector(".o3-node-badge")!;
  const icon = badge.querySelector(".o3-node-badge-icon")!;
  expect(icon.children).toEqual([{ svg: "telescope" }]);
  expect(icon.attributes.get("aria-hidden")).toBe("true");
  expect(badge.classes.has("o3-node-badge--lens")).toBe(true);
  expect(badge.querySelector(".o3-node-badge-label")?.textContent).toBe("Scope");
  const event = { ...base, preventDefault: vi.fn(), stopPropagation: vi.fn() };
  badge.listeners.get("mousedown")?.(event as unknown as MouseEvent);
  badge.listeners.get("mousedown")?.({ ...event, altKey: true } as unknown as MouseEvent);
  expect(onIntent.mock.calls.map(([intent]) => intent)).toEqual(["toggle-badge", "open-badge-input"]);
});

it("refreshes root and nested badges by definition ID without rebuilding either graph", () => {
  const scopeFile = lensFile("Scope");
  const scope = lensDefinition(scopeFile, "telescope");
  const nestedScope = lensDefinition(scopeFile, "telescope");
  const other = lensDefinition(lensFile("Other"), "★");
  const owner = { id: "A.md", sourcePath: "A.md" };
  const nested = { id: "instance::A.md", sourcePath: "A.md", embeddedInstanceId: "nested" };
  const lens = { linkTypes: [nestedScope, other], viewZoom: 0.75, left: 42 };
  const rootBadge = new BadgeElement();
  const nestedBadge = new BadgeElement();
  const otherBadge = new BadgeElement();
  const placements = new Map([[owner.id, { x: 7, y: 3 }]]);
  const pendingInput = new Map([[owner.id, { query: "pending" }]]);
  const engine = Object.assign(Object.create(GraphEngine.prototype), {
    activeNodeBadgeLinkTypes: [other, scope],
    visibleNodeBadgeLinkTypes: [],
    embeddedGraphContainers: new Map([["nested", lens]]),
    nodeMap: new Map([[owner.id, owner], [nested.id, nested]]),
    graphStore: { isNodeSelected: () => true },
    activeLinkTypeVisualByProperty: new Map(),
    badgeOverlay: { querySelectorAll: () => [rootBadge, nestedBadge, otherBadge] },
    hasBadgeYamlLinks: (_path: string, linkType: string) => linkType === scope.definitionId,
    getSourcePathForNodeId: () => "A.md",
    isParentExpansionActive: (_nodeId: string, linkType: string) => linkType === scope.definitionId,
    directionLockedNodeTargets: placements,
    pendingBadgeClipboardRefreshes: pendingInput,
    directionLayoutDirty: false,
    camera: { x: 25, y: 30, zoom: 0.5 },
    badgeFarViewThreshold: 0.75,
    requestRender: vi.fn(),
    reheatSimulation: vi.fn()
  });

  engine.setBadgeButtonVisualState(rootBadge, owner.id, scope.definitionId);
  engine.setBadgeButtonVisualState(nestedBadge, nested.id, scope.definitionId);
  engine.setBadgeButtonVisualState(otherBadge, nested.id, other.definitionId);
  const rootIcon = rootBadge.querySelector(".o3-node-badge-icon")!;
  const nestedIcon = nestedBadge.querySelector(".o3-node-badge-icon")!;
  const otherIcon = otherBadge.querySelector(".o3-node-badge-icon")!;
  expect(rootIcon.children).toEqual([{ svg: "telescope" }]);
  expect(nestedIcon.children).toEqual([{ svg: "telescope" }]);
  expect(nestedIcon.children[0]).not.toBe(rootIcon.children[0]);
  expect(otherIcon.textContent).toBe("★");
  expect(otherBadge.dataset.o3BadgePopulated).toBe("false");
  expect(otherBadge.classes.has("o3-node-badge--empty")).toBe(true);
  expect(otherBadge.querySelector(".o3-node-badge-label")?.textContent).toMatch(/^\+ /);

  const label = nestedBadge.querySelector(".o3-node-badge-label")?.textContent;
  const title = nestedBadge.title;
  const markup = "<svg onload='hello'>a very long text value</svg>";
  expect(engine.refreshLinkTypeBadgeIcon(lensDefinition(scopeFile, `text:${markup}`))).toBe(true);
  expect(scope.linkTypeIcon).toBe(`text:${markup}`);
  expect(nestedScope.linkTypeIcon).toBe(scope.linkTypeIcon);
  expect(rootIcon.textContent).toBe(markup);
  expect(rootIcon.children).toHaveLength(0);
  expect(nestedIcon.textContent).toBe(markup);
  expect(nestedIcon.css.get("max-width")).toBe("12px");
  expect(nestedIcon.css.get("overflow")).toBe("hidden");
  expect(nestedIcon.css.get("white-space")).toBe("nowrap");
  expect(otherIcon.textContent).toBe("★");
  expect(nestedBadge.querySelector(".o3-node-badge-label")?.textContent).toBe(label);
  expect(nestedBadge.title).toBe(title);
  expect(nestedBadge.dataset.o3BadgeCompact).toBe("true");
  expect(nestedBadge.classes.has("o3-node-badge--lens")).toBe(true);
  expect(nestedBadge.classes.has("o3-node-badge--expanded")).toBe(true);

  expect(engine.refreshLinkTypeBadgeIcon(lensDefinition(scopeFile, "x"))).toBe(true);
  expect(nestedIcon.children).toEqual([{ svg: "x" }]);
  expect(nestedIcon.textContent).toBe("");
  expect(nestedIcon.css.get("max-width")).toBe("");
  expect(engine.refreshLinkTypeBadgeIcon(lensDefinition(scopeFile))).toBe(true);
  expect(rootIcon.children).toEqual([{ svg: "scan-search" }]);
  const restoredIcon = rootIcon.children[0];
  expect(engine.refreshLinkTypeBadgeIcon(lensDefinition(scopeFile, " "))).toBe(true);
  expect(rootIcon.children[0]).toBe(restoredIcon);
  expect(engine.embeddedGraphContainers.get("nested")).toBe(lens);
  expect(engine.camera).toEqual({ x: 25, y: 30, zoom: 0.5 });
  expect(engine.directionLockedNodeTargets).toBe(placements);
  expect(placements.has(owner.id)).toBe(true);
  expect(engine.pendingBadgeClipboardRefreshes).toBe(pendingInput);
  expect(engine.directionLayoutDirty).toBe(false);
  expect(engine.requestRender).not.toHaveBeenCalled();
  expect(engine.reheatSimulation).not.toHaveBeenCalled();
});

it("lets a mixed metadata edit proceed through the normal definition reload", () => {
  const file = lensFile("Scope");
  const initial = new O3LinkType(file, {
    property: "parts", linkType: "lens", linkTypeIcon: "telescope", parts: ["[[Old note]]"]
  });
  const next = new O3LinkType(file, {
    property: "parts", linkType: "lens", linkTypeIcon: "★", parts: ["[[New note]]"]
  });
  const engine = Object.assign(Object.create(GraphEngine.prototype), {
    activeNodeBadgeLinkTypes: [initial],
    visibleNodeBadgeLinkTypes: [],
    embeddedGraphContainers: new Map()
  });

  expect(engine.refreshLinkTypeBadgeIcon(next)).toBe(false);
  expect(initial.linkTypeIcon).toBe("★");
});

it.each([
  { propertyKey: "linkTypeIcon", value: "👩🏽‍🔬", mappedKey: undefined },
  { propertyKey: "BADGEGLYPH", value: "telescoppe", mappedKey: "badgeGlyph" }
])("preserves $propertyKey when saving an unrelated field through the modal", async ({ propertyKey, value, mappedKey }) => {
  const file = lensFile("Scope");
  const keys = normalizeLinkTypePropertyKeys({ linkTypeIcon: mappedKey });
  const frontmatter = { property: "parts", linkType: "lens", [propertyKey]: value };
  let markdown = `---\n${JSON.stringify(frontmatter)}\n---\nKeep the body.`;
  const reloadFromFile = vi.fn(async () => {});
  const view = Object.assign(Object.create(BasesGraphView.prototype), {
    noteTypeIdentifiers: (await import("./NoteTypeIdentifier")).DEFAULT_NOTE_TYPE_IDENTIFIERS,
    linkTypePropertyKeys: keys,
    loadLinkTypeRegistry: async () => {},
    reloadFromFile,
    app: {
      vault: {
        getAbstractFileByPath: () => file,
        read: async () => markdown,
        modify: async (_file: TFile, content: string) => { markdown = content; }
      }
    }
  });
  await view.updateExistingLinkType(new O3LinkType(file, frontmatter, keys), {
    property: "parts", label: "Renamed scope", linkType: "lens"
  });

  const updated = JSON.parse(markdown.split("\n")[1]);
  expect(updated).toMatchObject({ key: "Renamed scope", [propertyKey]: value });
  expect(new O3LinkType(file, updated, keys).linkTypeIcon).toBe(value);
  expect(markdown).toContain("Keep the body.");
  expect(reloadFromFile).toHaveBeenCalledTimes(1);
});

it("keeps configured badges around the source node when a Lens opens or moves", () => {
  const file = lensFile("A");
  const node = { id: "A", sourcePath: file.path, x: 400, y: 300 };
  const frame = { origin: node.id, linkTypes: [], left: 620, top: 200, right: 860, bottom: 400 };
  const defs = ["", "under", "under", "left"].map((side, i) =>
    new O3LinkType(lensFile(String(i)), { property: "parts", linkType: "lens", "badge position": side }));
  const anchors: BadgeElement[] = [];
  const executeBadge = vi.fn();
  const engine = Object.assign(Object.create(GraphEngine.prototype), {
    app: { vault: { getAbstractFileByPath: () => file } }, nodes: [node], nodeMap: new Map([[node.id, node]]),
    activeNodeBadgeLinkTypes: defs, visibleNodeBadgeLinkTypes: [],
    embeddedGraphContainers: new Map(), camera: { x: 0, y: 0, zoom: 0.5 }, badgeFarViewThreshold: 0.75,
    canvas: { width: 500, height: 400, getBoundingClientRect: () => ({ left: 10, top: 20 }) },
    getRenderedNodeRadius: () => 20, getGraphLensBounds: () => frame,
    badgeOverlay: { querySelectorAll: () => [], appendChild: (el: BadgeElement) => anchors.push(el) },
    createElement: () => new BadgeElement(), menuOptions: { projectBadges: () => defs },
    graphStore: { isNodeSelected: () => true }, renderVisibilityPolicy: new GraphRenderVisibilityPolicy(),
    hasBadgeYamlLinksForLinkType: () => false, setNodeBadgeVisualState: vi.fn(),
    graphController: { executeBadge }, requestRender: vi.fn()
  });
  Object.assign(BadgeElement.prototype, { offsetWidth: 40, offsetHeight: 16 });
  try {
    engine.renderBadges();
    const positions = () => anchors.map(a => [a.css.get("left"), a.css.get("top")]);
    const closed = positions();
    engine.showAllLinkTypeBadgesHeld = true;
    engine.renderBadges();
    engine.showAllLinkTypeBadgesHeld = false;
    expect(anchors).toHaveLength(4);
    engine.embeddedGraphContainers.set("lens", frame);
    engine.renderBadges();
    expect(positions()).toEqual(closed);
    expect(engine.isClientPointInNodeBadgeRevealZone("A", 210, 170)).toBe(true);
    expect(engine.isClientPointInNodeBadgeRevealZone("A", 440, 120)).toBe(false);
    frame.top += 100;
    frame.right += 60;
    engine.renderBadges();
    expect(positions()).toEqual(closed);
    expect(anchors).toHaveLength(4);
    const pos = (i: number, key: string) => parseFloat(anchors[i].css.get(key)!);
    expect(pos(1, "top")).toBe(164);
    expect(pos(2, "left") - pos(1, "left")).toBe(44);
    expect(pos(3, "left")).toBe(146);
    expect(pos(0, "left")).toBe(214);
    const changed = new O3LinkType(defs[1].file, { property: "parts", linkType: "lens", "badge position": "over", linkTypeIcon: "x" });
    expect(engine.refreshLinkTypeBadgeIcon(changed)).toBe(true);
    expect(engine.requestRender).toHaveBeenCalledOnce();
    engine.renderBadges();
    const key = engine.badgeKey("A", changed.definitionId);
    const live = engine.retainedBadges.get(key);
    expect(live.anchor).toBe(anchors[1]);
    expect(parseFloat(live.anchor.css.get("top"))).toBe(120);
    const badge = live.badgeEl;
    expect(badge).toBe(anchors[1].querySelector(".o3-node-badge"));
    expect(badge.dataset.o3BadgeCompact).toBe("true");
    badge.listeners.get("mousedown")!({ ...base, altKey: true, preventDefault: vi.fn(), stopPropagation: vi.fn() } as unknown as MouseEvent);
    expect(executeBadge).toHaveBeenCalledExactlyOnceWith({ type: "open-badge-input", badgeId: engine.badgeKey("A", defs[1].definitionId) });
  } finally {
    Reflect.deleteProperty(BadgeElement.prototype, "offsetWidth");
    Reflect.deleteProperty(BadgeElement.prototype, "offsetHeight");
  }
});

it("V4b defers eligible press, ignores compatibility mouse and keeps keyboard actions", () => {
  const anchor = new BadgeElement(), intent = vi.fn();
  let release!: () => void;
  new O3NodeBadge(anchor as unknown as HTMLElement, lensDefinition(lensFile("Scope")), intent, getIcon,
    (_, __, click) => { release = click; return true; }).render();
  const badge = anchor.querySelector(".o3-node-badge")!;
  const event = { ...base, altKey: true, button: 0, preventDefault: vi.fn(), stopPropagation: vi.fn() };
  badge.listeners.get("pointerdown")!(event as unknown as MouseEvent);
  badge.listeners.get("mousedown")!(event as unknown as MouseEvent);
  expect(intent).not.toHaveBeenCalled();
  release();
  badge.listeners.get("keydown")!({ ...event, key: "Enter", altKey: false, ctrlKey: true } as unknown as MouseEvent);
  expect(intent.mock.calls.map(([action]) => action)).toEqual(["open-badge-input", "expand-badge-chain"]);
});

it("renders each project definition once per selected occurrence and clears released controls", () => {
  const file = lensFile("Shared");
  const defs = ["lens", "Parent", "Force Based"].map((linkType, i) =>
    new O3LinkType(lensFile(String(i)), { property: "p" + i, linkType }));
  const selected = new Set<string>();
  const nodes = ["root", "nested"].map(id => ({
    id, sourcePath: file.path, x: 100, y: 120, embeddedInstanceId: id === "nested" ? "lens" : undefined
  }));
  const lens = { origin: "root", memberIds: new Set(["nested"]) };
  const engine = Object.assign(Object.create(GraphEngine.prototype), {
    app: { vault: { getAbstractFileByPath: () => file } }, nodes, nodeMap: new Map(nodes.map(n => [n.id, n])),
    menuOptions: { projectBadges: () => [...defs, defs[0]] }, embeddedGraphContainers: new Map([["lens", lens]]),
    graphStore: { isNodeSelected: (id: string) => selected.has(id) },
    renderVisibilityPolicy: new GraphRenderVisibilityPolicy(), camera: { x: 0, y: 0, zoom: 1 },
    getRenderedNodeCenter: (node: unknown) => node, getRenderedNodeRadius: () => 10,
    badgeOverlay: { appendChild: vi.fn() }, createElement: () => new BadgeElement(),
    hasBadgeYamlLinksForLinkType: () => false, setNodeBadgeVisualState: vi.fn(),
    requestRender: vi.fn(), dragPointerClient: { x: 0, y: 0 }, showAllLinkTypeBadgesKey: "j"
  });
  const check = (...ids: string[]) => {
    engine.renderBadges();
    expect([...engine.retainedBadges.keys()]).toEqual(ids.flatMap(id =>
      defs.map(d => engine.badgeKey(id, d.definitionId))));
    expect(engine.embeddedGraphContainers.get("lens")).toBe(lens);
  };
  check();
  selected.add("nested");
  check("nested");
  selected.add("root");
  check("root", "nested");
  selected.clear();
  const old = [...engine.retainedBadges.values()];
  check();
  for (const entry of old) expect(entry.anchor.remove).toHaveBeenCalledOnce();
  selected.add("root");
  engine.onContainerKeyDown({ ...base, key: "b" });
  check("root");
  const key = { ...base, key: "j" };
  engine.onContainerKeyDown(key);
  check("root", "nested");
  engine.isDraggingNode = true;
  engine.draggedNode = nodes[0];
  engine.draggedNodeOriginPositions = new Map([["root", {}]]);
  engine.dragBadgeRevealNodeId = "nested";
  check("nested");
  const target = [...engine.retainedBadges.values()][0].badgeEl;
  engine.isHTMLElement = () => false;
  engine.findNearestBadgeElementAtClientPosition = () => target;
  vi.stubGlobal("document", { elementFromPoint: () => null });
  try {
    expect(engine.findBadgeDropTargetAtClientPosition(0, 0, "root")?.nodeId).toBe("nested");
    engine.onContainerKeyUp(key);
    check("nested");
    expect(engine.findBadgeDropTargetAtClientPosition(0, 0, "root")?.nodeId).toBe("nested");
    engine.dragBadgeRevealNodeId = null;
    expect(engine.findBadgeDropTargetAtClientPosition(0, 0, "root")).toBeNull();
    check();
  } finally {
    vi.unstubAllGlobals();
  }
  engine.isDraggingNode = false;
  engine.onContainerKeyDown(key);
  check("root", "nested");
  engine.releaseShortcuts();
  check("root");
});

it.each([false, true])("batches badge layout across occurrences (configured %s)", configured => {
  const file = lensFile("Shared");
  const defs = [0, 1].map(i => new O3LinkType(lensFile(String(i)), {
    property: "parts", linkType: "lens", "badge position": configured ? "left" : ""
  }));
  const events: string[] = [];
  const anchors: BadgeElement[] = [];
  const owner = { left: 0, right: 800, top: 0, bottom: 600 };
  const engine = Object.assign(Object.create(GraphEngine.prototype), {
    app: { vault: { getAbstractFileByPath: () => file } },
    nodes: ["a", "b"].map(id => ({ id, sourcePath: file.path, embeddedInstanceId: id === "b" ? "b" : undefined })),
    canvas: { width: 400, height: 300 },
    camera: { x: 0, y: 0, zoom: 0.5 }, badgeFarViewThreshold: 0.75,
    getRenderedNodeCenter: () => ({ x: 400, y: 300 }), getRenderedNodeRadius: () => 20,
    getExpandedEmbeddedContainerForOrigin: () => ({ left: 500, top: 400, right: 700, bottom: 500 }),
    getEmbeddedClipContainerForNode: (node: { embeddedInstanceId?: string }) => node.embeddedInstanceId ? owner : null,
    getGraphLensBounds: (frame: typeof owner) => frame, renderVisibilityPolicy: new GraphRenderVisibilityPolicy(),
    graphStore: { isNodeSelected: () => false }, showAllLinkTypeBadgesHeld: true,
    focusGraphLens: vi.fn(), graphController: { executeBadge: vi.fn() },
    getBadgeLinkTypesForNode: () => defs, hasBadgeYamlLinksForLinkType: () => true,
    createElement: () => new BadgeElement(),
    badgeOverlay: { querySelectorAll: () => [], appendChild(el: BadgeElement) {
      events.push("insert");
      anchors.push(el);
      const write = el.style.setProperty;
      el.style.setProperty = (key, value) => {
        if (key === "left" || key === "top") events.push("place");
        return write(key, value);
      };
    } },
    setNodeBadgeVisualState(el: BadgeElement) {
      events.push("style");
      if ("offsetWidth" in el) return;
      const i = anchors.length;
      Object.defineProperties(el, {
        offsetWidth: { get() { events.push("read"); return i * 10; } },
        offsetHeight: { get() { events.push("read"); return 14 + i; } }
      });
    }
  });
  engine.renderBadges();
  expect(events).toEqual([...Array(4).fill(["insert", "style"]).flat(), ...Array(8).fill("read"), ...Array(8).fill("place")]);
  const left = anchors.map(a => Number.parseFloat(a.css.get("left")!));
  if (configured) expect(left).toEqual([152, 166, 112, 146]);
  else expect([left[0], left[2]]).toEqual([214, 214]);
  const badge = anchors[2].querySelector(".o3-node-badge")!;
  const icon = badge.querySelector(".o3-node-badge-icon")!;
  expect(icon).toBeDefined();
  expect(icon).not.toBe(anchors[0].querySelector(".o3-node-badge")!.querySelector(".o3-node-badge-icon"));
  badge.listeners.get("mousedown")!({ ...base, altKey: true, preventDefault: vi.fn(), stopPropagation: vi.fn() } as unknown as MouseEvent);
  expect(engine.focusGraphLens).toHaveBeenCalledExactlyOnceWith(owner);
  expect(engine.graphController.executeBadge).toHaveBeenCalledExactlyOnceWith({
    type: "open-badge-input", badgeId: engine.badgeKey("b", defs[0].definitionId)
  });
  const replacement = { ...engine.nodes[1] };
  engine.nodes[1] = replacement;
  const updated = new O3LinkType(defs[0].file, { property: "updated", linkType: "lens" });
  defs[0] = updated;
  engine.camera.x = 6;
  engine.renderBadges();
  expect(anchors).toHaveLength(4);
  expect(engine.retainedBadges.get(engine.badgeKey("b", updated.definitionId)).badgeEl).toBe(badge);
  engine.startBadgeGesture = vi.fn(() => true);
  const event = { ...base, button: 0, preventDefault: vi.fn() } as unknown as MouseEvent;
  badge.listeners.get("pointerdown")!(event);
  expect(engine.startBadgeGesture).toHaveBeenCalledExactlyOnceWith(replacement, updated, event, badge, expect.any(Function));
  expect(engine.startBadgeGesture.mock.calls[0][0]).toBe(replacement);
  engine.cancelBadgeGesture = vi.fn();
  engine.renderBadges();
  expect(anchors).toHaveLength(4);
  if (configured) {
    engine.cancelBadgeGesture = undefined;
    owner.right = 100;
    engine.canvas.width = 50;
    engine.renderBadges();
    for (const anchor of anchors) expect(anchor.remove).toHaveBeenCalledOnce();
    expect(engine.retainedBadges.size).toBe(0);
    engine.renderBadges();
    expect(anchors).toHaveLength(4);
  } else {
    engine.cancelBadgeGesture = undefined;
    engine.nodes = [replacement];
    engine.renderBadges();
    expect(engine.retainedBadges.size).toBe(2);
    expect(anchors[0].remove).toHaveBeenCalledOnce();
    expect(anchors[2].remove).not.toHaveBeenCalled();
    engine.nodes = [];
    engine.renderBadges();
    expect(engine.retainedBadges.size).toBe(0);
    badge.listeners.get("keydown")!({ ...base, key: "Enter", preventDefault: vi.fn(), stopPropagation: vi.fn() } as unknown as MouseEvent);
    expect(engine.graphController.executeBadge).toHaveBeenCalledOnce();
  }
});

it("updates retained labels, population and expansion only when presentation changes", () => {
  const anchor = new BadgeElement();
  const definition = lensDefinition(lensFile("Parts"));
  const badge = new O3NodeBadge(anchor as unknown as HTMLElement, definition, vi.fn(), getIcon).render();
  const label = badge.querySelector(".o3-node-badge-label")! as unknown as BadgeElement;
  const writes = vi.spyOn(label, "textContent", "set");
  const engine = Object.assign(Object.create(GraphEngine.prototype), {
    camera: { zoom: 1 }, badgeFarViewThreshold: 0.75, isBadgeExpanded: () => false,
    getBadgeBaseColor: () => "#123456", getBadgeTextColor: () => "#fff"
  });
  const draw = (hasYamlLinks: boolean) =>
    engine.setNodeBadgeVisualState(badge, "a", "parts", "New Parts", { definition, hasYamlLinks });
  draw(false);
  draw(false);
  expect(writes).toHaveBeenCalledOnce();
  expect(label.textContent).toBe("+ New Parts");
  expect(badge.dataset.o3BadgePopulated).toBe("false");
  engine.camera.zoom = 0.5;
  engine.isBadgeExpanded = () => true;
  draw(true);
  expect(label.textContent).toBe("- NP");
  expect(badge.dataset.o3BadgePopulated).toBe("true");
  expect(badge.dataset.o3ExpansionState).toBe("expanded");
});
