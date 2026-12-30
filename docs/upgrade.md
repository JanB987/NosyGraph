# Upgrading to NosyGraph 0.4.2

[0.4.2](releases/0.4.2.md) is a desktop release. This guide covers upgrades from 0.4.1, 0.4.0 and [0.3.1](releases/0.3.1.md). Keep the two sets of plugin files in separately labelled folders outside your vault. If you have a fresh installation, start with the [three-note project](../README.md#quick-start).

**Upgrading from 0.3.1 requires manual migration if you used Groups for styling.** [Move those definitions and selections to Style Rules](#from-published-031) before using Gantt Groups. For the 0.4.0 baseline, automated tests on Windows with Obsidian 1.16.2 covered a fresh installation, an upgrade from published 0.3.1 and recovery from backup in disposable vaults.

**Desktop only, Obsidian 1.5.3 or later.** Stay on 0.3.1 if you need mobile access to NosyGraph.

## From 0.4.1

Back up your vault and update the plugin. For manual installation, close Obsidian and replace `main.js`, `manifest.json` and `styles.css` together using [0.4.2](https://github.com/JanB987/NosyGraph/releases/tag/0.4.2). Keep your existing `data.json`. No migration is required.

Open a Graph Lens with two linked members. Their connection should appear without expanding badges if the project lists the LinkType in `visibleLinkTypes`. If a previous save removed that entry, add it back to the project note.

## From 0.4.0

Back up your vault and close Obsidian. Replace all three plugin files together using the [0.4.2 release](https://github.com/JanB987/NosyGraph/releases/tag/0.4.2). Keep your existing `data.json`. Reopen the vault and check the version in Community plugins. This patch adds no migration. If you have already moved your styling to Style Rules, keep those selections.

## Before opening the build

1. Close Obsidian. Copy the entire vault, including hidden configuration, attachments and all plugin folders, to a safe location outside the vault. Check the copy contains your project notes, their `o3graph` blocks, and any existing `.obsidian/plugins/nosygraph/data.json`. Keep that backup untouched.
2. Make a separate working copy with sync disabled. Inventory the identifiers, mapped property names, default lists and definition paths used by one small project. Record its visible roots, relationships, colors and icons.
3. In the working copy only, replace `main.js`, `manifest.json` and `styles.css` together under `.obsidian/plugins/nosygraph/` using the [same build](../README.md#basic-setup). Preserve existing settings. Reopen the copy and check the plugin is enabled.
4. Inspect **Settings → NosyGraph → General and defaults → Note identifiers** before changing notes. Compare the configured YAML with the table below. **Preview** counts retained, gained and lost matches. **Apply** changes recognition across the vault. It does not convert your notes. Keep each definition identifiable as a single kind.

| Kind | Fresh installation | Fallback for an existing settings file without a saved identifier for this kind |
| --- | --- | --- |
| Graph | `tags: [object/graph]` | `o3Graph: true` |
| LinkType | `tags: [object/linktype]` | `o3LinkType: true` |
| Schedule | `tags: [object/schedule]` | `o3Schedule: true` |
| Style Rule | `tags: [object/stylerule]` | `type: graphStyleRule` |
| Group | `tags: [object/group]` | `type: graphGroup` |

Saved settings take precedence. For a configured **Note link** use a quoted link to the intended note, for example `type: "[[Definitions/Style Rule]]"`. Preserve unrelated tags and properties. A note you create through Project options uses your current identifier.

## From published 0.3.1

Check two settings after loading 0.4.2.

- **Root node properties** under defaults. An empty list without `rootDefaultsInitialized: true` gains the mapped root property and `rootNodes`, with duplicates removed. For example, mapping `rootNodes` to `members` enables both `members` and `rootNodes`. Clear the defaults after upgrading to opt out. An initialized empty list stays empty.
- **Freeze** under shortcuts. Legacy **F** becomes **Alt**. Other saved letters and explicit overrides take precedence over the new default. Select **F** again to keep using it.

**The meaning of `activeGroups` changed.** In 0.3.1 a Group could style Graph nodes. In this build a Group defines a linked Gantt level. Move styling manually before adding linked Groups. Check templates, graph-capable notes and shared defaults as well as persistent projects.

1. Identify old appearance definitions by their matching fields. Give each the configured **Style Rule** identifier, removing its former Group marker. Retain the path and the matching and appearance fields, typically `property`, `operator`, `value`, `color` and `groupIcon`. If one definition also served a grouping purpose, split it into two notes and keep the path needed by saved grouping layouts.
2. Move only appearance links from each project's old `activeGroups` into `activeStyleRules`, preserving priority. Merge with any existing Style Rules. Remove those appearance links from `activeGroups`. Do this in Markdown if old references prevent saving Project options. Review any custom key mappings first.
3. Re-enter old `defaultActiveGroups` appearance links in **Default Style Rules** (`defaultActiveStyleRules`, initially empty). A retained old setting does not activate the rules. Check each graph that inherits them. The first matching color and first matching icon win independently.

**Preserve projects that opted out of default colors and icons.** If a project used `activeGroups: []` in 0.3.1 to suppress inherited styling, set `activeStyleRules: []` on that project before enabling Default Style Rules. Leaving only `activeGroups: []` lets the new default styles appear. If the old property was omitted and the project should continue inheriting styles, omit `activeStyleRules` too. Keep any deliberate Style Rule selections you already made.

For example, with the existing-settings fallbacks above, change the marker on `Rules/Ready.md` from `type: graphGroup` to the following Style Rule. Keep the note body.

```yaml
---
type: graphStyleRule
property: status
operator: equals
value: ready
color: "#F7AA34"
groupIcon: "★"
---
```

In the project replace the old styling entry `activeGroups: ["[[Rules/Ready]]"]` with `activeStyleRules: ["[[Rules/Ready]]"]`. In Graph, check a note containing `status: ready` and one without it. If you only use Graph, continue with [checking selections](#check-inherited-selections).

## From experimental Group Types

Inspect the actual definitions. A filename such as “Group Type” has no special effect. The obsolete `activeGroupTypes` list does not supply levels. If you also used the old styling list, migrate that first.

1. Keep each linked definition at its existing path where possible. Replace the experimental marker (for example `type: graphGroupType`) with the configured Group identifier. Check the assignment key mapping, including any custom `groupTypeAssignmentKey`, and the discovery direction.
2. Use one Group per level. For example, with existing-settings fallbacks, put the following in `Rules/Phase.md`. Make a second note `Rules/Section.md` with `assignmentProperty: section`. A list such as `assignmentProperty: [phase, stage]` combines properties within **one** level.

```yaml
---
type: graphGroup
assignmentProperty: phase
LinkDiscoveryDirection: outgoing
---
```

3. Activate the two notes in **Project options → Groups** or set `activeGroups: ["[[Rules/Phase]]", "[[Rules/Section]]"]`. Save, then choose Phase followed by Section in Gantt grouping. Re-select any inactive saved level. Retire the obsolete list after checking the result.
4. For outgoing discovery, task properties link to heading notes, for example `phase: ["[[Design]]", "[[Build]]"]`. For incoming discovery, heading notes link to tasks through the named property. `both` reads either direction. Inspect the actual owners of the links before editing. A Group drop can update heading notes as well as tasks.

Check [multiple assignments, Unassigned and Undo group drop](../README.md#phase-then-section). A drag to Unassigned clears all assignments for that level. Undo can refuse a stale operation after another edit.

## From standalone NosyGantt

Keep the standalone plugin, settings and original project intact as a reference. Disable it in the working copy while comparing edits. Do not copy its plugin data into NosyGraph. Rebuild one project manually.

1. Create a NosyGraph project with the configured Graph marker. Use `rootNodes`, mapped root properties or a supported `connected_base_filter` to include the same task notes. Compare the resulting paths with your original list.
2. Map each existing pair of date fields through a Schedule's `startProperty` and `endProperty`. Select and order the Schedules for the project. Verify date-only and timed tasks before dragging. Leave original task field names in place.
3. Create and activate a LinkType with `ganttRole: blockedAnd` for a property where the dependent links to its blockers. Verify the direction on a known pair. Configure Lens membership separately. Inspect the [working examples](../README.md#schedule-and-dependency) before recalculating.
4. Recreate any linked groups and timeline preferences you use. Compare row counts by unique note path as well as by visible placement. Multiple Schedules, Lenses and group memberships can repeat a task.

## Check inherited selections

| Project property | Omitted | Explicit `[]` |
| --- | --- | --- |
| `activeLinkTypes` | Only legacy Visible and Overlay entries | Only legacy Visible and Overlay entries |
| `activeStyleRules` | Inherit Default Style Rules | Suppress inherited styling |
| `activeGroups` | No linked Group levels | No linked Group levels |
| `ganttSchedules` | Inherit Default Gantt schedules | No mappings |

Leave **Default Gantt schedules** blank for the built-in `dateStart` and `dateEnd` pair, or enter `[]` to disable mappings by default. Check missing or invalid Schedule references if you see **No mappings**.

Under **Project options → LinkTypes**, review `visibleLinkTypes` and `activeOverlayLinkTypes` alongside `activeLinkTypes`. Saving a changed selection writes `activeLinkTypes` and keeps visible references for the definitions you retain. **Remove project selection** followed by **Save project changes** removes all three lists. With no entries, the project has no badges. If you relied on plugin defaults, select the desired definitions explicitly in each project.

Check a [Lens](../README.md#lenses-and-embedded-graphs) after upgrading. Its opening LinkType supplies members. Project LinkTypes supply badges throughout the project, even when a Lens or member defines its own list. Standalone Graphs retain separate defaults and Lens overrides. Select a Graph node or hold **B** (default) to see available badges. Gantt task badges stay visible on their designated Schedule.

## Verify and roll back

Switch between Markdown, Graph and Gantt. Save a small project change, reopen Obsidian, and compare the project body, roots, pinned positions, Lens membership, task dates and styles with the backup. Try a single date edit in **Edit only** mode and inspect the changed files. Confirm a shared definition edit in a second project if applicable. Keep the original vault untouched until these checks pass.

To roll back, close Obsidian, save any new work separately and reopen the untouched original vault. If the original was changed, restore the complete backup to a separate location, including the matching plugin files and settings. Verify it before resuming sync. Replacing only the plugin files leaves changed notes and project state in place.

See the [changelog](../CHANGELOG.md) and [release checks](releases/next-release-guide.md).
