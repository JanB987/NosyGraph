import type { App, TFile } from "obsidian";
import type { BadgeDestination, badgeIntent } from "../BadgeCommands";
import type { O3LinkType } from "../O3LinkType";
import { originGrouping } from "../LensScope";
import { groupMembership } from "./GroupMembership";
import type { LensSettings } from "./LensRows";
import { schedules } from "./Schedules";
import { rowDates, Timeline } from "./Timeline";

// The Graph owns expansion and persistence. The embedded timeline has no edit host.
export function renderGraphLensGantt(parent: HTMLElement, app: App, origin: TFile, settings: LensSettings,
  files: TFile[], definitions: O3LinkType[], activate: (file: TFile, definition: O3LinkType, action: ReturnType<typeof badgeIntent>) => void,
  destination: (file: TFile, definition: O3LinkType) =>
    ((occurrence: string) => Omit<BadgeDestination, "highlight"> | undefined) | undefined) {
  const host = parent.createDiv("ng-lens-gantt");
  for (const event of ["pointerdown", "mousedown", "click", "dblclick", "wheel", "keydown", "dragover", "drop"])
    host.addEventListener(event, e => e.stopPropagation());
  let live = true;
  const timeline = new Timeline(host, () => {}, (anchor, file, current) => {
    anchor.onclick = event => {
      event.preventDefault();
      if (live && current()) void app.workspace.openLinkText(file.path, origin.path, true);
    };
  });
  const groups = groupMembership(app, origin, settings);
  const { lanes, spacing, badgeSchedule } = schedules(app, origin, settings);
  const rows = files.map(file => {
    const data = app.metadataCache.getFileCache(file)?.frontmatter ?? {};
    const dates = lanes.map(pair => ({ ...rowDates(data, pair), schedule: pair.id, name: pair.name }));
    const badges = definitions.map(definition => {
      const hit = destination(file, definition);
      const run = (action: ReturnType<typeof badgeIntent>) => { if (live) activate(file, definition, action); };
      return { definition, name: definition.key || definition.file.basename, schedule: badgeSchedule, destination: hit, writable: !!hit,
        toggle: definition.semantic === "lens" ? () => run("toggle-badge") : undefined, activate: run };
    });
    return { ...dates[0], file, path: file.path, occurrence: file.path, ...groups.forRow(file), lanes: dates, badges };
  });
  timeline.spacing = spacing;
  const warnings: string[] = [];
  void originGrouping(app, origin, groups.levels.map(t => t.id),
    path => warnings.push("Inactive Group level " + path + ". Replace it in grouping.")).then(grouping => {
    if (live) timeline.update(Object.assign(rows, { groupLevels: groups.levels, warnings }), { grouping });
  });
  return { host, destroy() { live = false; timeline.destroy(); host.remove(); } };
}
