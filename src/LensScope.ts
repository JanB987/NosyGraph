import type { App, TFile } from "obsidian";
import type { O3LinkType } from "./O3LinkType";
import { readGrouping } from "./gantt/Grouping";

export function lensScope(app: App, lens: O3LinkType, all: O3LinkType[]) {
  if (!lens.lensLinkTypes) return;
  const paths = new Set(lens.lensLinkTypes.map(ref => {
    const path = ref.replace(/^\[\[|\]\]$/g, "").split("|")[0];
    return app.metadataCache.getFirstLinkpathDest(path, lens.definitionId)?.path ?? path;
  }));
  return all.filter(d => paths.has(d.definitionId) && d.isValid && d.isSupportedLinkType);
}

export async function originGrouping(app: App, file: TFile, ids: string[], inactive?: (path: string) => void) {
  try {
    const content = await app.vault.cachedRead(file);
    const match = /^```o3graph[ \t]*\r?\n([\s\S]*?)^```[ \t]*\r?$/m.exec(content);
    if (match) {
      const data = JSON.parse(match[1]) as { version?: number; ganttViewport?: { grouping?: unknown } };
      if (data.version === 2) return readGrouping(data.ganttViewport?.grouping)
        .filter(rule => {
          if (!rule.by.startsWith("Group:") || ids.includes(rule.by.slice(6))) return true;
          inactive?.(rule.by.slice(6));
          return false;
        });
    }
  } catch { /* Missing or malformed state leaves the Lens ungrouped. */ }
  return [];
}
