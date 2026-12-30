# Changelog

## 0.4.2 - Desktop release

- Graph links listed in a project's `visibleLinkTypes` now appear as soon as both notes are present in the same Graph or Lens. This includes Gantt dependencies with `ganttRole: blockedAnd`. You can leave the badges collapsed.
- Drag a node over another node to reveal its badges, then move onto a badge and release to toggle the relationship. This also works inside Graph Lenses. Press Escape to cancel.
- Saving changes to project LinkTypes keeps the visible choices for definitions that remain selected.

See the [upgrade notes](docs/releases/0.4.2.md) if a previous save removed a visible choice.

## 0.4.1 - Desktop release

- Validate Group and Style Rule definitions before creating files. Recheck linked Markdown files when moving tasks between groups.
- Check LinkType property names and legacy project selections before using them.
- Keep badge controls reachable with wide system scrollbars. Preserve milestone labels and row spacing as date handles appear and disappear.
- Restore pointer handling after a bar drag and keep multiline warnings readable. Update the Project options layout when switching tabs.
- Expand source linting and CSS regression tests to cover findings from the Obsidian checker.

## 0.4.0 - Desktop prerelease

- Require Obsidian 1.5.3 or later on desktop. This prerelease excludes mobile.
- Initialize previously unconfigured root defaults from the mapped property and `rootNodes`. Change legacy Freeze **F** to **Alt**. See [how to opt out](docs/upgrade.md#from-published-031).
- Switch between Markdown, Graph and Gantt on the same project note. Open a Graph or Gantt Lens inside either view.
- Choose LinkTypes once per project. In Graph, select a node or hold **B** to reveal badges. In Gantt, badges stay visible on the chosen Schedule.
- Compare Schedules, edit task dates and preview dependency recalculation. Pressing Alt while dragging a date handle keeps the date preview active. Press Escape before dropping to cancel.
- Hover over a compact task label or focus it with the keyboard to read its dates and warnings. Rows grow when badges or handles need extra space.
- Group timeline rows by task, Schedule or linked notes. Reorder headings, drag tasks between groups and undo a group drop.
- **Manual migration required for existing styling.** Move appearance rules from `activeGroups` to `activeStyleRules`. Groups now define Gantt levels. Replace experimental Group Types with Group notes.

Review the [prerelease notes and known limits](docs/releases/0.4.0.md) and [upgrade and rollback guide](docs/upgrade.md) before upgrading from [0.3.1](docs/releases/0.3.1.md).

## 0.3.1 - 2026-11-21

### Fixed

- Keep focus in the source graph when a Graph Tab follows a node selection, including when it restores a previously viewed note.
- Use lookbehind-free clipboard parsing for older WebKit, preserving link recovery and spans in the original pasted text.
- Address Obsidian checker findings in Graph Tab timers, workspace callbacks and session IDs, Cut write ordering, and template path validation. Enforce all seven affected rules in local production lint.

## 0.3.0 - 2026-11-21

### Added

- Graph Tabs can switch between the graph and Obsidian's editable Markdown view in the same tab. A right-side selected-note list switches between multiple selected notes; its resizable width is saved per graph note.
- Link a Graph Tab to one exact source tab, or follow the graph pane last used in Automatic mode. Per-tab mode and source bindings survive workspace restoration; closed sources are reported explicitly.
- Cut selected property-backed nodes through the context menu, Ctrl/Cmd+X, or the Cut command, across graph roots, classic/nested lenses, Lens LinkType viewports, and active property expansions.
- Preview and submit batches of pasted note links in the Alt-click badge input. Respect equivalent properties and relationship direction, skip duplicates, and retry failed additions without repeating successful writes.
- Persist the default-on Also add to graph membership preference in plugin settings and the badge input. Resolve membership from the enclosing graph or Lens source and choose a destination when several properties match.
- Customize LinkType badge icons with registered icon names, emoji, symbols, or short text. Default icons distinguish Lens, Force Based, Direction Based, and Parent badges.
- Create graph notes from an optional Templater template, preserving rendered content and configured graph identifiers.

### Fixed

- Lens LinkType viewports show linked targets without injecting the source node. Lens membership no longer creates ordinary relationship edges or springs; separately enabled ordinary LinkTypes retain their behavior.
- Keep LinkType definitions and their badge/icon identities separate when they share relationship properties.
- Share Copy/Cut link serialization and paste integration across note bodies, properties, and badge inputs. Cut writes the clipboard before removing references, reports partial failures, and refreshes open views and embeds.
- Preserve unrelated property values and note bodies during Cut, and explain skipped body-link-only, filter-only, missing or ambiguous memberships. Reconcile saved graph state so removed members do not return.
- Avoid requesting a Style Settings reparse while its restored view is still deferred.

## 0.2.15 - 2026-10-30

### Fixed

- Renaming or moving a linked note updates links in explicitly configured and
  default root-node properties, including loaded graph-note lenses.
- Preserve wiki aliases, heading fragments, Markdown labels, and scalar/list
  values; match short and relative links in the graph note's source context.
- Update graph-note frontmatter and saved runtime blocks with atomic vault
  operations so graph-state saves preserve concurrent automatic link updates.
- Skip unchanged graph-state writes to avoid unnecessary modify events.
- Bring the most recently opened or used Lens to the foreground. Use the same
  hierarchy-aware order for Lens frames, nodes, labels, coverage, and pointer
  targets so background lenses cannot hide or intercept its nodes.
- Preserve foreground order during background Lens definition refreshes and
  same-graph reloads.

## 0.2.14 - 2026-10-27

### Fixed

- Remove the redundant plugin-name heading from the settings panel to comply
  with the Obsidian checker. Keep the introduction as descriptive text.
- Enable the matching settings-heading lint rule to catch this locally.

## 0.2.13 - 2026-10-27

### Changed

- Organize plugin settings into graph defaults, appearance, linked-note
  navigation, and interaction, with shorter labels and clearer descriptions.
- Place advanced note identifiers and YAML property mappings in collapsible,
  keyboard-accessible sections. Preserve existing saved values.
- Add theme-aware section styling, aligned controls, labeled identifier fields,
  and a stacked layout for narrow settings panels.

- Hide the unused Graph marker, Filters, and Recursive property mappings.
- Move Relationship direction into Legacy compatibility and clarify that it
  provides an arrow-direction fallback, not relationship discovery.
  Existing mappings remain stored for compatibility.

### Fixed

- Adding YAML links to explicitly configured or default root-node properties
  refreshes open graph views and lenses automatically, including shortly after
  a graph-state save.
- Merge newly configured roots into existing and restored Lens snapshots while
  retaining node positions, pinning, and badge expansion state.

## 0.2.12 - 2026-10-21

- Publish the validated plugin-checker fixes under a new version so Obsidian
  can run a fresh release scan after 0.2.11 was already scanned.
- Synchronize manifest, package metadata, compatibility mapping, and release
  documentation. Runtime code is unchanged from the corrected 0.2.11 build.
- Minimum Obsidian version remains 1.5.0. The 0.2.11 fixes passed 551 tests,
  scoped typecheck, production build, and local checks for the reported lint rules.

## 0.2.11 - 2026-10-21

### Added

- Lens LinkTypes (`linkType: lens`) with independent viewports, multiple read
  properties, an optional `writeProperty`, and definition-scoped instance state.
- Multiple connected Bases/views through a YAML list in `connected_base_filter`;
  results are combined without duplicate notes and every Base is watched.
- Apply a Templater template to selected graph nodes using the installed
  Templater plugin.
- Configurable far-view Lens badge and pin thresholds, with per-note overrides.

### Fixed

- Address the automatic plugin review: guard post-1.5 storage APIs with a
  vault-scoped fallback and migration, parse property IDs without the newer
  Bases helper, use DOM helpers, and correct lifecycle/paste/promise handling.
- Replace browser confirmation with an Obsidian Templater confirmation modal,
  remove deprecated slider tooltip calls, and restore the extracted engine's
  missing typed connection-preview dependency.
- Persist inline grouping rules in the graph note, including an explicitly
  empty rule list.
- Save Lens open/closed state from both node badges and the window close button;
  serialize Lens writes and finish pending actions before unloading the note.
- Keep graph-capable Lens targets read-only unless explicitly identified as
  persistent graph notes; store their instance snapshots in the owning graph.
- Preserve full paths and extensions in Base file-property comparisons; support
  unary negation and report unsupported filter syntax.
- Combine global Base filters with view filters using AND, and apply `not`
  lists as none-of groups.
- Match LinkType properties case-insensitively in outgoing and incoming discovery,
  cached metadata, aliases, and visible relationship edges.
- Preserve ordinary badge visibility rules while allowing discoverable Lens
  badges; keep LinkType definition identities and references stable across moves.
- Route graph-node opening according to graph capability, pinned panes, and
  Graph Tab behavior. Preserve configured graph state during promotion.

### Validation and limitations

- Scoped architecture typecheck, production build, and 103-file/551-test suite pass.
- Local lint checks reproduce the reported compatibility and code-safety rules.
- The live composition remains `GraphView -> GraphEngine`. Store runtime and
  replacement physics remain experimental; the separate 0.3 development plugin
  is not included.
- Lens LinkTypes currently support outgoing discovery. The Base evaluator
  supports a documented subset of expressions and reports unsupported syntax;
  use YAML `and`/`or` groups for compound conditions.
- Manual large-vault, nested-Lens, Templater, and clean-install validation remains
  incomplete. NosyGraph remains beta software.

## 0.2.10 - 2026-09-19

### Fixed

- Restored graph relationship lines and badge interactions when LinkType notes
  are explicitly referenced by a graph note outside the configured discovery
  folder.
- Kept badges hidden on unselected nodes during normal graph viewing while
  preserving selected-node, show-all, and drag-target interactions.

### Validation

- The scoped architecture typecheck, production build, and 88-file/403-test
  suite pass.
- The generated `main.js` was synchronized to the enabled `nosygraph` plugin
  folder.

## 0.2.9 — 2026-09-18

### Fixed

- Updated the renderer to use Obsidian DOM helpers, CSS classes, and runtime CSS properties instead of direct inline style assignments.
- Hardened metadata and frontmatter adapters with explicit runtime narrowing and removed unnecessary type assertions.
- Used browser timer APIs in the lifecycle coordinator while retaining a host-neutral test fallback.
- Added paste-event guards and generated a fresh production bundle containing the fixes.

### Validation

- The automated suite passes 83 test files and 385 tests; the scoped architecture typecheck and production build pass.
- This release is intended to be rescanned by the automatic release checker.

## 0.2.8 — 2026-09-18

### Added

- Completed the documented extraction and class-based boundaries for controllers, rendering, persistence, lifecycle handling, Obsidian adapters, and the guarded store runtime.
- Added scoped metadata refresh behavior for large graphs.
- Added architecture and use-case documentation for metadata refresh, badge exploration, persistence, and migration status.

### Fixed

- Persisted badge expansions made inside graph lenses when the owning graph is persistent.
- Preserved child-node badge expansion sources in graph-note rebuilds.
- Kept visible and overlay connections when unrelated node frontmatter changes trigger incremental updates.
- Scoped visible-link refreshes to the changed source note instead of rebuilding the visible-link context for every source.

### Validation and limitations

- The production bundle is generated with `npm run build` and is included as `main.js`.
- The automated suite passes 83 test files and 385 tests; the scoped architecture typecheck passes.
- The plugin remains beta software. Store mode and replacement physics remain guarded/experimental, and interactive Obsidian verification is still required for release workflows involving large graphs, lenses, nested graphs, persistence, and lifecycle changes.
- Use a copied vault or reliable backups before testing graph-note writes.
