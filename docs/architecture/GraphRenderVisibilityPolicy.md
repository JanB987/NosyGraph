# GraphRenderVisibilityPolicy

## Purpose

`GraphRenderVisibilityPolicy` is the host-neutral presentation boundary used by the live `GraphEngine` for relationship-line and badge visibility decisions.

Current implementation: [`src/graph-application/GraphRenderVisibilityPolicy.ts`](../../src/graph-application/GraphRenderVisibilityPolicy.ts)

It deliberately does not discover notes, mutate expansion ownership, read Obsidian metadata, or access canvas and DOM objects.

## Relationship-line contract

An ordinary active LinkType relationship is renderable when:

- the LinkType is selected and permits discovery;
- it is neither parent-semantic nor duplicate-node based; and
- both endpoint notes already belong to the visible graph.

This decision remains valid when persistent graph-note mode disables global LinkType node discovery. The discovery guard controls whether another note enters the graph; it must not suppress the line between two nodes already present. Parent and duplicate-node relationships remain owned by their specialized render paths.

The policy also calculates a minimum one-screen-pixel relationship width after zoom and embedded scaling. Highlighted edges retain their stronger minimum width.

## Badge contract

Graph shows ordinary, parent and Lens badges for selected instances or while the active view holds Show all badges. Marquee selection and dragged sources suppress them. Hover, drop proximity, relationship presence and saved expansion state never grant visibility. Release, blur and deactivation restore selection-only display.

Project definitions remain available independently of selection, including empty targets. Removing a control removes its hit region and leaves Lens membership and expansion intact. Graph cards in Gantt use local occurrence selection and the same reveal shortcut. Gantt rows in either host keep their own rail behavior.

## Runtime status

The policy is live through `GraphView -> GraphEngine`. It is a presentation extraction only and does not change runtime ownership: the legacy engine still owns live nodes, edges, badges, persistence, and drawing.
