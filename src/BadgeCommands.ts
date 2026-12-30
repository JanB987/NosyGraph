import type { O3LinkType } from "./O3LinkType";
import { getBadgeLinkWriteDescriptor } from "./BadgeLinkWrite";
import type { GraphLinkBadgeDropMutationRequest, GraphLinkBadgeDropMutationResult,
  GraphLinkMutationNodeRef, GraphLinkWriteDescriptor } from "./graph-application/GraphLinkMutation";

export interface Modifiers {
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
}

export function badgeIntent(keys: Modifiers) {
  if (keys.altKey) return "open-badge-input";
  if ((keys.ctrlKey || keys.metaKey) && !keys.shiftKey) return "expand-badge-chain";
  return "toggle-badge";
}

export function revealBadges(held: boolean, dragging: boolean, candidate = true) {
  return held || (dragging && candidate);
}

export function badgeActivation(event: KeyboardEvent | MouseEvent) {
  if ("key" in event) {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault(); // suppress native button click, including Space on keyup
    if (event.repeat || event.isComposing) return;
  } else if (event.button) return;
  return badgeIntent(event);
}

type Note = { path: string };
export interface BadgeOccurrence {
  owner?: string;
  anchor: Note;
  ancestors: { path: string; instance?: string; definition?: O3LinkType; properties?: string[] }[];
  definitions: readonly O3LinkType[];
}

export interface BadgeContext {
  target: GraphLinkMutationNodeRef;
  definition: O3LinkType;
  lookup(this: void): BadgeOccurrence | undefined;
  file(this: void, path: string): Note | undefined;
  fresh(this: void, definition: O3LinkType): O3LinkType;
  prepareValidation?(this: void): Promise<void>;
}

export type BadgeOutcome = "handled" | "stale" | "unavailable" | "failed";
type Activation = ReturnType<typeof badgeIntent>;
type Effect = () => void | Promise<void>;
export interface BadgeCapabilities {
  toggle?: Effect;
  chain?: Effect;
  input?(write: GraphLinkWriteDescriptor, current: () => boolean): void | Promise<void>;
  drop?(request: GraphLinkBadgeDropMutationRequest): Promise<GraphLinkBadgeDropMutationResult | void>;
}

export function resolveBadgeDefinition<T extends { definitionId?: unknown }>(
  definitions: readonly T[], id: string, legacy?: (value: T) => string
) {
  const exact = definitions.filter(d => String(d.definitionId ?? "").trim() === id);
  const matches = exact.length || !legacy ? exact : definitions.filter(d => legacy(d) === id);
  return matches.length === 1 ? matches[0] : undefined;
}

function signature(d: O3LinkType) {
  return JSON.stringify([d.definitionId, d.semantic, d.linkDiscoveryDirection, d.writeProperty, d.property, d.linkDuplicateNodes,
    [...(d.properties ?? [])].sort(), d.isValid]);
}

// Capture immutable paths and object identities, never a row index or a display label.
export function badgeCommands(context: BadgeContext, capabilities: BadgeCapabilities) {
  const { target, definition, file, lookup, fresh } = context;
  const id = definition.definitionId;
  const write = getBadgeLinkWriteDescriptor(target, definition);
  const initial = lookup();
  const identity = (row: BadgeOccurrence) => JSON.stringify([row.owner, row.anchor.path,
    row.ancestors.map(a => [a.path, a.instance, a.properties, a.definition && signature(a.definition)])]);
  const key = initial && identity(initial);
  const paths = initial ? [initial.owner, target.path, ...initial.ancestors.map(a => a.path)]
    .filter((p): p is string => !!p) : [];
  const files = paths.map(file);
  const expected = signature(definition);
  const valid = (d: O3LinkType, original: O3LinkType, shape: string) =>
    !!d.definitionId && d.isValid !== false && d.file === original.file && signature(d) === shape
    && (!d.file || (file(d.definitionId) === d.file && signature(fresh(d)) === shape));
  const occurrenceCurrent = (row = lookup()) => {
    if (!initial || !row || row.anchor !== initial.anchor || row.anchor.path !== target.path
      || file(target.path) !== row.anchor || identity(row) !== key
      || paths.some((p, i) => !files[i] || files[i]?.path !== p || file(p) !== files[i])) return false;
    return row.ancestors.every((a, i) => !a.definition || valid(a.definition,
      initial.ancestors[i].definition!, signature(a.definition)));
  };
  const current = () => {
    const row = lookup();
    if (!row || !occurrenceCurrent(row)) return false;
    const match = resolveBadgeDefinition(row.definitions, id);
    return !!match && valid(match, definition, expected);
  };
  async function dispatch(action: Activation | "toggle-relationship" | "add-lens-member", sources: readonly GraphLinkMutationNodeRef[] = [],
    otherCurrent: () => boolean = () => true): Promise<BadgeOutcome> {
    try {
      if (!current()) return "stale";
      if (action === "toggle-relationship" || action === "add-lens-member") {
        if (!write || !capabilities.drop) return "unavailable";
        const unique = [...new Map(sources.filter(s => s.path !== target.path).map(s => [s.path, s])).values()];
        const notes = unique.map(s => file(s.path));
        const isCurrent = () => current() && otherCurrent() && unique.every((s, i) =>
          notes[i]?.path === s.path && file(s.path) === notes[i] && /\.md$/i.test(s.path));
        if (!unique.length || !isCurrent()) return "stale";
        const result = await capabilities.drop({ ...write, sources: unique, isCurrent,
          ...(action === "add-lens-member" ? { lensBody: true as const } : {}),
          prepareValidation: context.prepareValidation });
        if (result?.skipped.length) return isCurrent() ? "failed" : "stale";
      } else if (action === "open-badge-input") {
        if (!write || !capabilities.input) return "unavailable";
        await capabilities.input(write, current);
      } else {
        const run = action === "expand-badge-chain" ? capabilities.chain : capabilities.toggle;
        if (!run) return "unavailable";
        await run();
      }
      return "handled";
    } catch (error) {
      console.error("Badge command failed");
      return "failed";
    }
  }
  return { dispatch, writable: !!write && !!initial, current, occurrenceCurrent };
}

export interface BadgeDestination {
  id: string;
  current(): boolean;
  commit(): void;
  highlight(): () => void;
}

// Own a single pointer sequence. Remember the hovered occurrence through release,
// even when another file replaces it under a stationary pointer.
export function beginBadgeGesture(start: PointerEvent, element: HTMLElement, label: string,
  hit: (event: PointerEvent) => BadgeDestination | undefined,
  click: () => void, finish: () => void) {
  const doc = element.ownerDocument;
  const controller = new AbortController();
  const options = { capture: true, signal: controller.signal };
  let preview: HTMLElement | undefined;
  let destination: BadgeDestination | undefined;
  let clear: (() => void) | undefined;
  const cancel = () => {
    if (controller.signal.aborted) return;
    controller.abort();
    clear?.();
    preview?.remove();
    finish();
  };
  let pointer = start;
  const moved = (e: PointerEvent) => Math.hypot(e.clientX - start.clientX, e.clientY - start.clientY) >= 5;
  doc.addEventListener("pointermove", e => {
    if (e.pointerId !== start.pointerId) return;
    if (!element.isConnected) return cancel();
    if (!preview && !moved(e)) return;
    preview ??= doc.body.createDiv({ cls: "ng-badge-preview", text: label });
    preview.style.left = e.clientX + 14 + "px";
    preview.style.top = e.clientY + 14 + "px";
    pointer = e;
    const next = hit(e);
    if (next?.id !== destination?.id) {
      clear?.();
      destination = next;
      clear = next?.highlight();
    }
  }, options);
  doc.addEventListener("pointerup", e => {
    if (e.pointerId !== start.pointerId) return;
    const live = element.isConnected && e.button === 0;
    const drop = live && destination && hit(e)?.id === destination.id && destination.current();
    cancel();
    if (drop) destination?.commit();
    else if (live && !preview && !moved(e)) click();
  }, options);
  doc.addEventListener("keydown", e => {
    if (e.key === "Escape") cancel();
    else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      e.stopPropagation();
    }
  }, options);
  doc.addEventListener("pointercancel", cancel, options);
  element.addEventListener("dragstart", e => { e.preventDefault(); cancel(); }, options);
  doc.defaultView?.addEventListener("blur", cancel, options);
  start.preventDefault();
  start.stopPropagation();
  return Object.assign(cancel, {
    revalidate() {
      if (!element.isConnected) return cancel();
      if (destination && (!destination.current() || hit(pointer)?.id !== destination.id)) {
        clear?.();
        clear = destination = undefined;
      }
    }
  });
}
