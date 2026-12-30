# NosyGraph

Open one Obsidian project as Markdown, Graph or Gantt. Explore relationships in Graph, then switch to Gantt to schedule the same notes. Dates and links live in Markdown properties.

**[0.4.2](docs/releases/0.4.2.md) is a desktop release.** It requires **Obsidian 1.5.3 or later**. Mobile users should stay on [0.3.1](docs/releases/0.3.1.md). If you use Groups for Graph styling, [back up your vault and migrate those rules manually](docs/upgrade.md#from-published-031) before using Gantt Groups.

[Quick start](#quick-start) · [Project options](#project-options) · [Gantt](#gantt) · [Graph features](#features) · [Property reference](#note-types) · [Changelog](CHANGELOG.md) · [Release checks](docs/releases/next-release-guide.md)

![Seven tasks grouped by Phase and Section with five dependency arrows](docs/images/nosygraph-gantt.png)

This April timeline groups seven tasks by phase and section. Follow the arrows from Research to Release to see which tasks depend on earlier work. The quick start below uses two January tasks. All four screenshots use NosyGraph's renderers with synthetic data in an offline test host.

## Quick start

[Install the development build](#basic-setup) in a copied or empty vault. These examples use **fresh installation** identifiers. If you already have NosyGraph settings, compare the YAML with **Settings → NosyGraph → General and defaults → Note identifiers** first. Each block goes at the top of its own Markdown file in source mode.

### Add to vault

Create a folder named `Demo`. Add the two tasks and the project below. For the [grouping example](#phase-then-section), also create three empty heading notes in `Demo` called `Design.md`, `Build.md` and `Hardware.md`.

**Demo/Prototype.md**

```yaml
---
dateStart: "2027-01-04"
dateEnd: "2027-01-06"
phase: ["[[Demo/Design]]", "[[Demo/Build]]"]
section: ["[[Demo/Hardware]]"]
status: ready
---
```

**Demo/Review.md**

```yaml
---
dateStart: "2027-01-07"
dateEnd: "2027-01-08"
blocked_and: ["[[Demo/Prototype]]"]
section: ["[[Demo/Hardware]]"]
---
```

**Demo/Launch.md**

```yaml
---
tags: [object/graph]
rootNodes: ["[[Demo/Prototype]]", "[[Demo/Review]]"]
---
```

Open Launch in a regular project tab. The separate, selection-following Graph Tab supports Graph and Markdown only. Use **Open as NosyGraph** to see two roots, then **Open as Gantt** to see two bars. Navigate to January 2027 if needed. Use **Open as Markdown** to inspect the project. Launch has no project badges yet. Follow [Schedule and dependency](#schedule-and-dependency) to activate the link from Review to Prototype, then [Phase then Section](#phase-then-section) to group the tasks.

## Project options

Open **Project options…** on Launch. Use **LinkTypes**, **Groups**, **Style Rules** and **Schedules** to select shared definitions. **Graph** controls layout and forces. **Gantt** controls grouping, undated node spacing and the Schedule used for badges. Finish with **Save project changes**. Cancel discards pending project choices. Creating or saving a shared definition writes its own note immediately and can affect every project using it.

### Project LinkTypes

**Project options → LinkTypes** sets the available badges for the whole project, including nested Lenses. NosyGraph combines `activeLinkTypes` with older `visibleLinkTypes` and `activeOverlayLinkTypes` lists. Saving a changed selection writes `activeLinkTypes` and keeps visible references for retained choices. Graph links in `visibleLinkTypes`, including those with `ganttRole: blockedAnd`, keep their lines between existing nodes in the project Graph and its Graph Lenses, even with badges hidden. To clear all three lists, choose **Remove project selection** and **Save project changes**. With no entries, the project has no badges. Plugin defaults apply separately to [standalone Graphs](#graph-capable-note).

Vault-wide settings generally save automatically. For identifiers choose **Tag**, **Note link** or **Custom value**, review **Preview**, then **Apply**. Changing recognition rules does not rewrite existing notes.

## Gantt

### Schedule and dependency

With no project or vault Schedule selection, Gantt reads `dateStart` and `dateEnd`. Two valid dates make a bar, one makes a marker and neither makes an undated node. Use `YYYY-MM-DD` or local time such as `2027-01-04T09:30` without a time zone. Check warnings for malformed dates.

Create **Demo/Plan.md** to name this mapping. For another timeline lane, create a second Schedule with distinct task properties such as `actualStart` and `actualEnd`. Selecting a mapping leaves existing task values in place.

```yaml
---
tags: [object/schedule]
startProperty: dateStart
endProperty: dateEnd
calculationRule: resolveConflictsOnly
preserveDuration: true
---
```

Create the default LinkType folder `O3/LinkTypes` if needed and add **O3/LinkTypes/Dependencies.md** there. Review owns the link to Prototype, its blocker. The `blockedAnd` role gives that link scheduling meaning. With multiple blockers the dependent waits for all of them.

```yaml
---
tags: [object/linktype]
key: Dependencies
linkType: Force Based
property: blocked_and
LinkDiscoveryDirection: outgoing
ganttRole: blockedAnd
---
```

Select Plan and Dependencies in Launch's Project options and save. Check the connection between Prototype and Review. Select and order Schedules to compare lanes. By default badges use the first active Schedule. **Recalculate…** can change related dates. Review the affected notes before applying. **Include milestones in recalculation** is off by default. Schedule rules also support `preserveBuffer` and `exactAlignment`.

### Phase then Section

Create **Demo/By phase.md** and **Demo/By section.md** respectively.

```yaml
---
tags: [object/group]
assignmentProperty: phase
LinkDiscoveryDirection: outgoing
---
```

```yaml
---
tags: [object/group]
assignmentProperty: section
LinkDiscoveryDirection: outgoing
---
```

Activate both under **Groups** in Project options. Under **Gantt**, set the grouping levels to **By phase** followed by **By section** and save. Equivalent definition selections in Launch's existing frontmatter are shown below. The level order is set separately in Grouping.

```yaml
activeLinkTypes: ["[[O3/LinkTypes/Dependencies]]"]
ganttSchedules: ["[[Demo/Plan]]"]
activeGroups: ["[[Demo/By phase]]", "[[Demo/By section]]"]
```

- Prototype appears under both **Design → Hardware** and **Build → Hardware**. Both rows edit one note. Multiple links at both levels produce each matching combination.
- Review appears under **Unassigned → Hardware**. Missing assignments stay visible. A broken link can instead show a missing target.
- A Lens can span phases. Its members stay inside the Lens under its source and can have their own grouping. A member also included as a project root has its own outer placement. Changing a phase leaves Lens membership alone when those properties are separate.

Drag a task link or bar to another heading in the same scope. Read the preview before dropping. A normal drop moves the displayed assignment, **Ctrl/Cmd** adds another and **Unassigned** clears **all** assignments at that level. A nested destination can change multiple levels. Try moving Review to Design, inspect its `phase` link, then use **Undo group drop** in that timeline. This undo applies to group drops only. If the underlying notes changed, refresh and check them before retrying.

### Reading the timeline

Hover over a task link or focus it with **Tab** to read its dates, Schedule and blocker details. A ⚠ marks a warning. A ⌛ marks a summary waiting for child dates.

If you use the Style Settings plugin, try **NosyGraph → Gantt → Minimum row height** at 64 px. A short bar can fit its badges beside it. When a long bar fills the pane, the same badges may move above or below it and the row grows to keep the handles usable. **Minimum group heading height** controls the headings separately.

### Editing and hold keys

Drag horizontally on a bar to shift it or use an endpoint to resize it. Alt-click a date handle for input. **Esc** cancels a date or badge drag. Edits write task properties and can affect several notes. With the default **Edit only** mode, a drag changes only the edited dates.

| Hold key | Default effect |
| --- | --- |
| B | Show badges on unselected Graph nodes, including inside Graph Lenses. Gantt task badges stay visible. |
| Alt | Freeze Graph motion. In Gantt, hold before or during a bar drag to link. White date handles keep editing dates. |
| R | Move successor starts. |
| Shift | Move whole successor bars. |
| G | Request exact alignment for this edit. |
| N | Bypass endpoint snapping and fine steps. Dependency alignment remains separate. |

The two successor modes can also adjust direct blocker finishes when a start changes. Use one movement key at a time. Changing the default mode changes which key temporarily selects Edit only. Check **Settings → NosyGraph** for the current bindings. Hold keys apply outside editors and dialogs. Assign commands separately in Obsidian's Hotkeys settings.

## Graph screenshots

![Launch selected with Tasks, References and Owner badges](docs/images/nosygraph-linktype-badges.png)

### Expandable Graph Lenses

![A Lens on Launch showing Design, Prototype, Build and Review](docs/images/nosygraph-lenses-overview.png)

### Nested Lenses And Graph Navigation

![A second Lens opened from Review showing Testing, Feedback and Sign-off](docs/images/nosygraph-nested-lenses.png)

## Features

### Graph Notes

- Create persistent graph notes that store runtime graph state in an `o3graph` code block.
- Add root nodes through graph-note frontmatter.
- Persist visible node instances, node positions, pinned state, viewport, badge expansion state, embedded graph lenses, and UI state.
- Migrate older graph-note JSON layouts to the current state layout.
- Clear graph runtime data and rebuild it from graph-note frontmatter.
- Configure graph-note property keys in plugin settings to fit existing vault conventions.
- Choose a Markdown template under **Graph note template → Template file** to create new graph notes through Templater. Leave it empty to use the built-in graph note without Templater. Template output is preserved. A missing graph identifier is added, while a conflicting identifier opens in Markdown for correction.

### Graph-Capable Notes

- Open regular notes as graph views when they contain configured root-node properties.
- Use default root properties and Style Rules without writing them into the note. Standalone Graphs can also use the default Visible list.
- Override defaults per note through frontmatter.
- Explicitly render graph transclusions only when using a graph-view subpath such as `![[Some Note#graphview]]`.

### Graph Tabs

- Run **Open Graph Tab**, then use the upper-right mode button to switch between the graph and Obsidian’s Markdown editor in the same tab.
- Markdown supports normal note editing, properties, and reading mode. With one selected node, it shows that note. When the selection is empty, it shows the graph source note. Select multiple notes to show the **Selected notes** list. Entries use their full paths, and opening an entry leaves the graph root and selection in place.
- Drag the divider beside **Selected notes** to resize the list. NosyGraph saves the width for each graph note and restores it when you reopen that graph.
- Use the chain button to link to a specific open tab. Linked Graph Tabs follow only that tab’s note and graph selection, including when it is inactive. Selecting nodes in other tabs does not redirect them. If the source closes, use the chain button to relink or return to **Automatic**.
- Automatic mode follows the graph pane you last used, including rendered graph embeds, and keeps the normal active-note following rules. Each Graph Tab saves its own mode and source binding with the workspace.

### LinkTypes

- Define LinkType notes that describe how relationship properties should be read and rendered.
- Expand LinkType badges to add linked notes to the graph.
- Support LinkTypes with one property or multiple equivalent properties.
- Define `linkType: lens` LinkTypes with multiple read properties and an optional
  `writeProperty`, keeping each viewport independent. A Lens uses its linked targets as members. Ordinary lines and springs require a separately enabled ordinary LinkType, which can read the same property.
- Support outgoing, incoming, and bidirectional link discovery.
- Support LinkTypes that create duplicate nodes where duplicate visual contexts are required.
- Configure LinkType colors, badge colors, line colors, line thickness, arrow direction, link force, link distance, and duplicate behavior.
- Choose [project LinkTypes](#project-linktypes) once for Graph, Gantt and their Lenses.
- Configure visible and discovered link styles as normal or dashed.
- Set `linkTypeIcon` to an Obsidian/Lucide icon name, emoji, or short text. Default icons distinguish Lens, Force Based, Direction Based, and Parent badges. See [badge icon examples](#linktype-badge-icons).

### Relationship Editing

- Add relationships by dragging a node onto another node's LinkType badge.
- Alt-click a LinkType badge to search for or create a single note, or paste note links to preview a batch. The preview shows full paths, skipped links, and the write property. Use **Enter** or **Add** to submit the eligible notes, **Remove** or **Clear** to edit the batch, or **Escape** to cancel before writing.
- Batch paste supports graph Copy/Cut links, wiki and Markdown note links, and links copied from property lists. Incoming badges write a link to the clicked note in each pasted note's configured property. Outgoing and both-direction badges write in the clicked note. A batch skips relationships already present in an equivalent property.
- **Also add to graph membership** is On by default and saves immediately from the badge input or plugin settings. It applies to search, note creation, and pasted batches. The modal shows the property that already lists the clicked note and asks you to pick one when several match.
- Inside a Lens LinkType, membership belongs to the enclosing Lens source note. If a badge link saves and membership fails, retry membership from the same modal.
- Mutate source note YAML as the source of truth, then refresh graph state from the changed note.
- Apply a Templater template to selected graph nodes with **Apply template to
  selected nodes** when the Templater plugin is enabled.
- Respect Obsidian link format settings where possible.
- Configure whether dropped LinkTypes auto-expand after the relationship is added.
- Render unresolved or missing-file links as translucent graph nodes until the target file exists.

### Lenses And Embedded Graphs

In a Lens LinkType, **Lens view** defaults to **Same as host**. Choose **Graph** or **Gantt** to force that view inside either host. For example, set a Tasks Lens to Gantt to see the schedule inside a Graph.

The opening Lens determines membership. The [project selection](#project-linktypes) determines which badges are available, even when a member has its own settings or the Lens defines `lensLinkTypes`. Each supported, valid LinkType appears once per node or task, even without targets.

**Graph** shows badges on selected nodes. Hold **B** (the default badge shortcut) to reveal them across the active view, including nested Graph Lenses and unselected drop targets. During a node drag, hover over a target to reveal its badges without the shortcut. Move onto a badge and release to toggle the relationship. Escape cancels the drag.

In a Graph Lens inside Gantt, click the card background to select, Shift-click to toggle additional cards, or click empty space to clear. The title opens the note. **Gantt task rows** keep badges visible on the designated **Badge Schedule** without selection or a held key.

In **standalone Graphs**, under **LinkTypes inside Lens**, enter note paths separated by ` | `, use `*` to inherit or clear the field to hide all.

- Expand graph-note nodes and graph-capable notes into graph lenses.
- Open nested lenses from nodes inside lenses.
- A Lens LinkType badge opens the notes linked under its configured read properties, without inserting the source node into the Lens. Lens membership keeps its viewport connector and does not create ordinary node-to-node edges or springs. Enable a separate Force Based or Direction Based LinkType when those edges are wanted.
- Move, resize, maximize, restore, close, and fit lens content.
- Pan and zoom inside a lens independently from the parent graph.
- Persist lens position, size, maximize state, and viewport state in graph notes.
- Keep lens interactions layer-aware so background lenses do not receive foreground cursor or resize behavior.
- Clip lens indicators and lens contents to the visible lens viewport.
- Preserve embedded graph state independently from the parent graph.

### Containers

- Use parent-type LinkTypes to render semantic parent containers instead of ordinary link lines.
- Keep child nodes inside parent containers.
- Support nested and overlapping containers.
- Repel containers and nodes on the same hierarchy where appropriate.
- Render container colors from LinkType or Style Rule configuration.

### Groups and Style Rules

- Activate Group notes through `activeGroups` to make linked levels available in Gantt.
- Choose the levels in Gantt grouping. Each Group names one or more task link properties and one discovery direction.
- Activate Style Rule notes through `activeStyleRules` for Graph appearance.
- The first matching color and first matching icon win independently.
- An absent selection inherits `defaultActiveStyleRules`, initially empty. Use `activeStyleRules: []` to suppress inheritance.
- Configure active node indicator color, root node ring color, nearest visible linked node indicator, subnode opacity, icon opacity, and graph background color.

### Node Rendering

- Render default circular nodes.
- Render text or emoji node icons from a configured note property.
- Render image-based node icons, including PNG-style image files.
- Render Style Rule icons from Style Rule notes.
- Set node size globally, by number of connections, or per individual node.
- Keep selected node labels visible even above the normal text fade threshold.

### Interaction

- Click and shift-click to select nodes.
- Alt-drag to select multiple nodes.
- Drag selected nodes to reposition them.
- Drag pinned nodes to reposition them.
- Right-click nodes, containers, and graph objects for context actions.
- Open nodes with double click.
- Open nodes in a new tab from the context menu.
- Copy selected graph node links with `Ctrl+C` / `Cmd+C` when a graph view is focused.
- Cut selected nodes with **Cut node / Cut nodes** beside Copy in the context menu, `Ctrl+X` / `Cmd+X` on the focused canvas, or the **Cut selected graph nodes** command. Cut unlinks each selected instance from the properties that introduce it, including graph roots, classic and nested lenses, Lens LinkType viewports, and active property badge expansions. Incoming expansions remove the reverse reference while copying the selected note’s link. Body-link-only and filter-only nodes are skipped with an explanation. Editable fields retain native text cutting.
- Paste copied or cut links into note bodies, source frontmatter, or property widgets using the existing paste integration. Paste can be repeated. Cut publishes and registers the eligible links before removing references. A partial-failure notice identifies failed owner updates or runtime refreshes, and the clipboard retains the original eligible links for recovery.
- Cutting the last root leaves an empty property array and keeps the graph usable. Referenced note files, unrelated property values, and note bodies are preserved. Ambiguous compound property values are skipped.
- Select all nodes across the focused graph and its open lenses with `Ctrl+A` / `Cmd+A`. In Markdown mode, native editor shortcuts continue to act on text.
- Configure separate hotkeys for showing all LinkType badges and freezing the graph.
- Lock graph containers/lenses so dragging inside them pans the viewport instead of moving the object.

### Obsidian Bases Integration

- Connect a graph note to one or more Obsidian Bases views through `connected_base_filter`.
- Add notes returned by the linked Base view as filter/core graph nodes.
- Refresh graph nodes when supported Base filter results or relevant note properties change.

### Export

- Export the current graph view as a PNG image from Obsidian's command palette.
- Export the current viewport or fit exported bounds to graph content.
- Export with graph-note background, transparent background, or custom background.
- Save exports to a vault-relative path.
- Export canvas-rendered graph objects only. DOM overlays such as badges, pin buttons, lens buttons, hover UI, and context menus are intentionally excluded.

### Performance And Safety

- Reduce unnecessary graph recalculation by slowing frame cadence near rest and at rest.
- Configure near-rest and rest velocity thresholds per graph.
- Watch relevant files and properties instead of refreshing the whole vault whenever possible.
- Suppress watcher reloads during graph-document writes.
- Block unsafe graph-state writes that would overwrite populated graph data with empty snapshots.

## Basic Setup

Install the plugin into the `.obsidian/plugins/nosygraph/` folder inside an Obsidian vault.

Copy these three files into the folder.

```text
main.js
manifest.json
styles.css
```

Use all three files from the same build. Enable NosyGraph under **Settings → Community plugins**. For local development from source, build first and copy the resulting files to that folder.

```bash
npm install
npm run build
```

## Privacy And Permissions

NosyGraph works locally inside Obsidian and does not make network requests.

The plugin may enumerate Markdown files in the vault to resolve graph roots, graph capable notes, incoming links, discovered link types, connected Base view results, and missing-file relationships. This is needed because graph membership can depend on links and frontmatter relationships across multiple notes.

Gantt also reads task dates, group membership and dependencies. Edits can write project state, shared definitions and linked notes. Templates run through the optional Templater plugin. Review template commands and use trusted templates.

Clipboard access is used for explicit Copy and Cut actions in the graph view and for text supplied by a paste event. The badge input reads pasted text when you paste into it. NosyGraph does not read clipboard content for background processing.

## Note Types

NosyGraph is built around Markdown notes with configurable frontmatter conventions. The property names below are the current defaults. Many identifying and graph-note property keys can be changed in the plugin settings so the plugin can fit an existing vault.

### Graph Note

A graph note is a persistent graph view. It defines the graph's roots and active behavior in frontmatter, and stores runtime view state in an `o3graph` code block.

| Property | Values | Description |
| --- | --- | --- |
| `tags` | `[object/graph]` | Fresh-install graph identifier. Older settings can use `o3Graph: true`. Configure its property and value under Note identifiers in plugin settings. |
| `rootNodes` | List of wiki links | Notes that are added as core/root nodes. |
| `rootNodeProperties` | List of property names | Linked notes under these properties are resolved as root nodes. |
| `activeLinkTypes` | List of LinkType note links | Project selection for Graph, Gantt and nested Lenses. Omitted or empty means no badges unless legacy lists supply entries. |
| `activeOverlayLinkTypes` | List of LinkType note links | Legacy Overlay selection. Review together with active and Visible lists. |
| `visibleLinkTypes` | List of LinkType note links, keys, or properties | Keeps Graph connections visible between existing members, including Gantt dependencies. |
| `ganttSchedules` | Ordered Schedule links | Omit to inherit. An explicit `[]` yields No mappings. |
| `activeGroups` | Group links | Available Gantt levels. Omitted and `[]` both supply no linked levels. Retain the paths of definitions referenced by saved layouts. |
| `activeStyleRules` | Style Rule links | Graph color and icon priority, highest first. |
| `activeFilters` | List | Unused legacy field. Use connected Base filters for filtering. |
| `connected_base_filter` | Wiki link to `.base#View`, or a list of links | Combines notes returned by all linked Bases views as filter/core nodes, deduplicated by note path. |
| `autoExpandDroppedLinkTypes` | `true` or `false` | Controls whether dropping a node onto a LinkType badge also expands/refreshes that badge after the YAML mutation. If missing, the plugin default applies. |
| `visibleLinkTypeLineStyle` | `dashed` or `normal` | Line style for Visible edges in standalone Graphs. |
| `discoveredLinkLineStyle` | `dashed` or `normal` | Line style for discovered/expanded LinkType edges. |
| `showNodeIcons` | `true` or `false` | Controls whether icon/image node rendering is enabled in this graph. |
| `graph_background_color` | CSS color | Canvas background color for this graph view, for example `"#F7AA34"`. |
| `graphForce_Gravity` | Number | Global gravity strength for the graph. |
| `graphForce_Repellent` | Number | Global node/container repulsion strength. |
| `graphNode_Size` | Number | Default rendered node size. |
| `graphNode_ConnectionSizeMultiplier` | Number | Optional size multiplier based on connection count. |
| `graphVelocity_NearRestThreshold` | Number | Velocity threshold below which the graph slows frame cadence. |
| `graphVelocity_RestThreshold` | Number | Velocity threshold below which the graph is treated as resting. |
| `graphText_FadeThreshold` | Number | Zoom threshold controlling label/title fade behavior. |
| `layoutId` | Layout identifier | Optional graph layout selector when multiple layouts are supported. |
| `graphContainer_Color` | CSS color | Embedded graph/lens container color. If missing, Style Rule color inheritance may apply. |
| `graphContainer_LinkForce` | Number | Force pulling embedded graph/lens nodes toward their local center. |
| `o3graph` code block | JSON | Runtime state: visible node instances, positions, pins, badges, lenses, viewport, and UI state. Relationship truth remains in regular notes. |

### Graph-Capable Note

A graph-capable note is a regular note that can be opened as a temporary graph view or expanded as a lens because it has linked notes under configured root-node properties. When opened on its own as a temporary Graph, the note can use **Default LinkTypes (legacy Visible list)** if it omits `visibleLinkTypes`. Inside a project, [project LinkTypes](#project-linktypes) take precedence.

| Property | Values | Description |
| --- | --- | --- |
| `rootNodeProperties` | List of property names | Properties whose linked values become the graph-capable note's root nodes. |
| Any listed root property | Wiki link or list of wiki links | The linked notes shown when the graph-capable note is opened as a graph or lens. |
| `visibleLinkTypes` | List | Legacy note-level Visible selection. |
| `activeStyleRules` | List | Optional note-level override for Style Rule styling. |
| `o3graph` code block | JSON | Optional runtime state for graph-capable note views/lenses where supported. |

### LinkType Note / Link Note

A LinkType note defines a reusable relationship type. It tells NosyGraph which YAML property or properties to read, how relationships are discovered, and how the resulting edge or parent container is rendered.

| Property | Values | Description |
| --- | --- | --- |
| `tags` | `[object/linktype]` | Fresh-install LinkType identifier. Older settings can use `o3LinkType: true`. |
| `key` | Text | User-facing label shown in badges, menus, and debug output. Falls back to the file name if missing. |
| `property` | Property name or list | YAML property/properties read for this LinkType. All listed properties are treated as equivalent read properties. The first listed property is the default write target for mutations. |
| `LinkDiscoveryDirection` | `outgoing`, `incoming`, or `both` | Controls whether expansion reads links from the current note, searches for notes that link to the current note, or both. |
| `direction` | `outgoing`, `incoming`, or `both` | Legacy arrow-direction fallback when PointerDirection is absent. Relationship reads use LinkDiscoveryDirection. |
| `linkType` | `Force Based`, `Direction Based`, `lens` or `parent` | Choose ordinary edges, Lens membership or parent containers. |
| `ganttRole` | `blockedAnd` | On a dependency LinkType, the dependent links to its blockers. |
| `lensView` | `graph` or `gantt` | Omit to follow the host view. |
| `lensLinkTypes` | List of LinkType references | Standalone Graphs inherit when omitted and hide badges for `[]`. Project badges always follow the project selection. |
| `linkDuplicateNodes` | `true` or `false` | Allows duplicate visual node instances for semantic contexts when true. |
| `recursive` | `true` or `false` | Saved for compatibility. It has no effect on expansion. |
| `linkForce` | Number | Link-specific force strength. |
| `linkDistance` | Number | Preferred link distance. |
| `PointerDirection` | `outgoing`, `incoming`, or `none` | Visual arrow direction. |
| `linkLineColor` | CSS/hex color | Edge and badge color. Badge label text is chosen for contrast. |
| `linkLineThickness` | Number | Edge thickness. Arrow size scales with thickness. |
| `color` | CSS/hex color | Fallback badge/link color when `linkLineColor` is missing. |

### Group and Style Rule notes

Use `tags: [object/group]` on a fresh install and set `assignmentProperty: section` or `assignmentProperty: [section, phase]`. Set `LinkDiscoveryDirection` to `outgoing`, `incoming` or `both`. Ordinary note links supply the headings. Only explicitly named properties participate.

Use `tags: [object/stylerule]` for a fresh Style Rule. Use the actual identifiers and property names from settings. Update old notes, project references and defaults manually. Saving either shared definition affects all projects using it.

| Property | Values | Description |
| --- | --- | --- |
| `tags` | `[object/stylerule]` | A vault configured for note links might use `type: "[[graphStyleRule]]"` instead. |
| `property` | Property name | Frontmatter property checked on candidate notes. |
| `operator` | `contains`, `equals`, or `exists` | Matching rule. |
| `value` | Text, wiki link, or list value | Target value for `contains` or `equals`. Not required for `exists`. |
| `color` | CSS/hex color | Node color, ring color, and inherited lens/container color where applicable. |
| `groupIcon` | Text, emoji, symbol, Excalidraw file reference, or supported image reference | Node body icon/image for matching nodes. Node color remains visible as a ring where possible. |

### Regular Node Note

Regular notes are the source of truth for graph relationships. Graph interactions should mutate these notes first. Graph notes then reconcile their runtime state from Obsidian metadata and note frontmatter.

| Property | Values | Description |
| --- | --- | --- |
| Relationship properties | Wiki link or list of wiki links | Any property referenced by a LinkType, for example `parts`, `blocked_and`, `parents`, `project`, or `deliverables`. |
| Configured node icon property | Text, emoji, symbol, or image link/path | Optional node icon/image property. The default key may be `graphIcon`, but users can remap it, for example to `icon`. |
| Configured individual node size property | Number | Optional per-note node size override. |
| Style Rule properties | Any | Properties such as `status`, `type`, `project`, or `context` that active Style Rule notes use for styling. |

### Base View

Obsidian Bases files are not NosyGraph note types, but graph notes can reference them through `connected_base_filter`.

| Property or reference | Values | Description |
| --- | --- | --- |
| `connected_base_filter` | `[[Some Base.base#View Name]]`, or a list of such links | Resolves every linked view and combines matching notes as filter/core graph nodes. |

This example connects two views.

```yaml
connected_base_filter:
  - "[[Projects.base#Graphs]]"
  - "[[Tasks.base#waiting]]"
```

The graph shows the union of their results. A note matching both views appears
once. Multiple views of the same Base are supported, as is the original single
link syntax. Each view keeps its own global/view filters and result limit.
Edits to any connected Base refresh the graph. An unresolved or unsupported
connection produces a diagnostic while other connections continue to supply
their matching notes.

### Embedded Graph Note

An embedded graph note is a normal graph note used as a node inside another graph. Expanding its lens renders the embedded graph's current visible state while keeping the embedded graph's state owned by the embedded graph note.

| Property | Values | Description |
| --- | --- | --- |
| Graph note properties | See Graph Note | The embedded graph note keeps its own roots, visible state, lenses, and runtime JSON. |
| `graphContainer_Color` | CSS color | Optional embedded lens/container color. If empty, the parent graph's matching Style Rule color can be inherited. |
| `graphContainer_LinkForce` | Number | Local centering force for nodes inside the embedded graph/lens. |

## Graph Note Example

```yaml
---
tags: [object/graph]
rootNodes:
  - "[[Project A]]"
activeLinkTypes:
  - "[[System/LinkTypes/LinkType - Parts]]"
  - "[[System/LinkTypes/LinkType - Blocked By]]"
activeStyleRules:
  - "[[System/Styles/Tasks]]"
graph_background_color: "#101820"
graphForce_Gravity: 0.02
graphForce_Repellent: 500
graphNode_Size: 20
graphVelocity_NearRestThreshold: 0.08
graphVelocity_RestThreshold: 0.015
---
```

Graph notes store their runtime data in an `o3graph` code block. Regular relationship data should remain in the linked notes themselves. Graph-note JSON is for view state and references.

## Graph-Capable Note Example

```yaml
---
rootNodeProperties:
  - parts
  - deliverables
parts:
  - "[[Part A]]"
  - "[[Part B]]"
visibleLinkTypes:
  - "[[LinkType - blocked_by]]"
---
```

A note with configured root-node properties can be opened directly in graph view even if it is not a persistent graph note.

## LinkType Example

```yaml
---
tags: [object/linktype]
key: Parts
property: parts
direction: outgoing
LinkDiscoveryDirection: outgoing
linkDuplicateNodes: false
linkForce: 0.5
linkDistance: 120
PointerDirection: outgoing
linkLineColor: "#00aaff"
linkLineThickness: 2
---
```

A LinkType can read several properties.

```yaml
property:
  - parts
  - blocked_and
```

All listed properties are treated as equivalent read properties for that LinkType.

### LinkType badge icons

Set `linkTypeIcon` in the LinkType note to use a registered Obsidian/Lucide icon, an emoji or symbol, or short literal text. The setting works with every LinkType mode.

```yaml
tags: [object/linktype]
key: Project scope
linkType: lens
property:
  - parts
  - deliverables
writeProperty: parts
linkTypeIcon: telescope
```

You can replace `telescope` with `"🔭"`, `"★"`, or `"text:ABC"`. Quote symbol and text values in YAML, especially `"#"`, `"*"`, and `":"`. Registered names take precedence over bare symbols. Use `"text:x"` for a literal x or `"text:7"` for the numeral. Choose a short symbol or abbreviation because the badge clips text to the icon slot.

Missing, blank, or unrecognized values use the mode's default. Removing the property restores that default.

| LinkType mode | Default icon |
| --- | --- |
| Lens | `scan-search` |
| Force Based | `zap` |
| Direction Based | `arrow-right` |
| Parent | `git-branch` |

Map a custom frontmatter key under **LinkType property names → Badge icon** in plugin settings. Each definition uses its own glyph, including lenses that share a read property.

## Style Rule example

```yaml
---
tags: [object/stylerule]
property: status
operator: equals
value: ready
color: "#F7AA34"
groupIcon: "tool"
---
```

Save this as `Demo/Ready.md` and select it in **Style Rules** on Launch (`activeStyleRules: ["[[Demo/Ready]]"]`). Check the appearance of Prototype in Graph. Style Rules can overlap. The first matching color and icon are chosen independently in `activeStyleRules` order.

## Known Risks

- Keep backups of project, definition and task notes. A group edit or scheduling action can change several files. Check each affected file after a partial failure.
- Earlier builds could empty an open graph note on Obsidian reload. Safeguards now block unsafe empty state writes. Test reopening with a copied vault.
- Embedded graphs and lenses are powerful but still newer functionality. Test complex nested lens workflows on copied vaults before relying on them.
- Very large graphs can still become visually dense or computationally heavy. Use filters, LinkTypes and lenses to keep graph views focused.

## Authorship And Development

NosyGraph was created by Jan Bergholz with the help of AI-assisted software development tools. Jan Bergholz managed and directed the development, defined the desired behavior, tested the plugin in real vault workflows, and made the product and design decisions. The implementation was developed iteratively with AI assistance.

The plugin manifest uses the id `nosygraph`, the name `NosyGraph`, and Jan Bergholz as author.

## Release Status

See the [0.4.2 release notes](docs/releases/0.4.2.md), [changelog](CHANGELOG.md) and [release checklist](docs/releases/next-release-guide.md). The 0.4.0 baseline passed automated Windows checks on Obsidian 1.5.3 and 1.16.2.

The following checks are planned before submission to the Obsidian Community Plugins directory.

- opening graph notes while Obsidian starts,
- reloading Obsidian with graph notes open,
- moving and renaming linked files,
- graph note migration,
- relationship edits through badges and input fields,
- embedded and nested lenses,
- connected Bases filters,
- large graph export,
- fresh-vault installation.

## License

NosyGraph is released under the MIT License. See `LICENSE` for the full license text.

## Graph note templates

In NosyGraph settings, choose a Markdown file under **Graph note template** to use it with **Create new graph note**. The picker includes the entire vault. The file does not need to be in Templater's template folder. Install and enable a compatible Templater plugin for a selected template. Clear the selection to use NosyGraph's built-in graph note without Templater. The new note is created in the active note's folder, or in the vault root when no note is active.

The template supplies the complete note, and Templater commands (including prompts, rename, and move) run before the graph opens. NosyGraph adds the configured graph identifier if it is absent. A matching property is preserved. If the property conflicts, the note opens in Markdown so you can fix the template or graph identifier setting. A missing template or Templater does not fall back to built-in content.
