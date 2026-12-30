import { evaluateStyle, loadStyleRules, readStyleSelection } from "../GroupSelection";
import { lensScope } from "../LensScope";
import { groupMembership } from "./GroupMembership";
import { descendants, collapseRequest, relatedRows, type Request } from "./Related";
import { resolveRelationshipEdgeCandidates } from "../graph-application/GraphRelationshipEdgePolicy";
import { summaries, type Child } from "./Summaries";
import { isBlankDate, describeTime, scheduleEvent } from "./schedule";
import { type App, TFile } from "obsidian";
import { type GraphPropertyKeys } from "../GraphPropertyKeys";
import { lensRuntimeGraphPath, resolveLensTargets } from "../GraphLenses";
import { resolveProjectSelection } from "../ProjectSelection";
import { ObsidianGraphLinkResolver } from "../graph-application/ObsidianGraphLinkResolver";
import { earliestStart, type Blocker } from "./EarliestStart";
import { extractInternalLinkCandidates } from "../linkResolver";
import { LinkTypeRegistry } from "../LinkTypeRegistry";
import type { NoteTypeIdentifierSettings } from "../NoteTypeIdentifier";
import type { LinkTypePropertyKeys } from "../NoteTypePropertyKeys";
import type { O3GraphEmbeddedGraphState as Entry, O3GraphState } from "../O3GraphState";
import type { O3LinkType } from "../O3LinkType";
import { scheduleValues, schedules, type Schedule } from "./Schedules";
import { projectConnections } from "./Connections";
import { dateBinding } from "./DateChanges";
import { type Row, rowDates } from "./Timeline";

export interface Branch {
  path: string;
  file: TFile;
  definition: O3LinkType;
  properties: string[];
}

export type ProjectRow = Row & { occurrence: string; file: TFile; branch: Branch[] };

export interface LensSettings {
  defaultBadgeFarViewThreshold?: number;
  graphPropertyKeys: GraphPropertyKeys;
  noteTypeIdentifiers: NoteTypeIdentifierSettings;
  linkTypeFolder?: string;
  linkTypePropertyKeys?: LinkTypePropertyKeys;
  includeMilestones?: boolean;
  defaultLenses?: string[];
  defaultRootNodeProperties?: readonly string[];
  defaultActiveStyleRules?: string[];
  groupFolder?: string;
  styleRuleFolder?: string;
  groupTypeAssignmentKey?: string;
  groupPropertyKeys?: import("../NoteTypePropertyKeys").GroupPropertyKeys;
  defaultGanttSchedules?: string[];
  defaultVisibleLinkTypes?: string[];
}

export async function lensRows(app: App, owner: TFile, settings: LensSettings, files: TFile[],
  membership?: import("../ProjectMembership").ProjectMembership) {
  const fm = (file: TFile) => app.metadataCache.getFileCache(file)?.frontmatter ?? {};
  const selection = schedules(app, owner, settings);
  const keys = settings.graphPropertyKeys;
  const registry = new LinkTypeRegistry(app, settings.linkTypeFolder ?? "", settings.noteTypeIdentifiers, settings.linkTypePropertyKeys);
  await registry.load();
  const { badges } = await resolveProjectSelection(app, owner, fm(owner), keys,
    registry);
  const cache = new Map<string, ReturnType<typeof resolveLensTargets>>();
  const directions = new Map(badges.flatMap(lens => lens.properties.map(property =>
    [property, lens.linkDiscoveryDirection] as const)));
  const resolver = new ObsidianGraphLinkResolver(app, {
    isFile: (value): value is TFile => value instanceof TFile,
    getLabels: () => new Map(), getExpansionPropertyAliases: () => new Map(), getDiscoveryDirections: () => directions
  });

  const groups = groupMembership(app, owner, settings, resolver);
  const participants = badges.filter(d => d.ganttRole === "blockedAnd"
    && d.isValid && d.isSupportedLinkType);

  const lenses = badges.filter(d => d.semantic === "lens" && d.isValid && d.isSupportedLinkType);
  const edges = new Map<string, Child[]>();
  const members = new Map(files.map(file => [file.path, file]));
  let collected = false;
  function collect() {
    if (collected) return;
    collected = true;
    for (const file of members.values()) {
      const children = new Map<string, Child>();
      for (const lens of lenses) {
        const key = JSON.stringify([file.path, lens.definitionId]);
        const found = cache.get(key) ?? resolveLensTargets(resolver, file, lens);
        cache.set(key, found);
        const add = (path: string, property: string, issue?: string) => {
          const child: Child = children.get(path) ?? { path, sources: [], issue };
          const source = lens.definitionId + " / " + property;
          if (!child.sources.includes(source)) child.sources.push(source);
          children.set(path, child);
        };
        for (const { target, properties } of found) {
          if (target.file && !members.has(target.path)) members.set(target.path, target.file);
          if (lens.deriveParentDates) for (const property of properties)
            add(target.path, property, target.file?.extension === "md" ? undefined : "Invalid child");
        }
        // Display discovery filters missing targets and self-links.
        if (!lens.deriveParentDates) continue;
        for (const [property, value] of Object.entries(fm(file))) {
          if (!lens.properties.includes(property.trim().toLowerCase())) continue;
          for (const item of Array.isArray(value) ? value : [value]) {
            if (item == null || item === "") continue;
            const refs = extractInternalLinkCandidates(item);
            if (!refs.length && lens.linkDiscoveryDirection !== "incoming") add(property, property, "Invalid child link");
            for (const ref of refs) {
              const target = resolver.resolveGraphLinkTarget(ref, file.path);
              if (target?.path === file.path) add(file.path, property);
              else if (!target?.file && lens.linkDiscoveryDirection !== "incoming") add(ref, property, "Missing child");
            }
          }
        }
      }
      if (children.size) edges.set(file.path, [...children.values()]);
    }
  }
  if (lenses.some(lens => lens.deriveParentDates)) collect();
  const ranges = new Map(selection.lanes.filter(pair => pair.start && pair.end).map(pair => [pair.id, summaries(edges, path => {
    const file = members.get(path);
    if (!file) return;
    const data = fm(file);
    return { ...rowDates(data, pair), issue: dateBinding(data, pair, selection.lanes).issue };
  })]));

  const explanations = new Map<string, string>();
  function explain(path: string, pair: Schedule, data: Record<string, unknown>) {
    const key = JSON.stringify([path, pair.id]);
    const cached = explanations.get(key);
    if (cached) return cached;
    const fields = (values: Record<string, unknown>) => {
      const { dateStart, dateEnd } = scheduleValues(values, pair);
      const show = (value: unknown) => isBlankDate(value) ? "missing" : String(value);
      return pair.start + " = " + show(dateStart) + " · " + pair.end + " = " + show(dateEnd);
    };
    const lines = [pair.name + " · " + pair.start + " → " + pair.end];
    for (const child of edges.get(path) ?? []) {
      const file = members.get(child.path);
      const derived = ranges.get(pair.id)?.get(child.path);
      const origin = child.path + " via " + child.sources.join(", ") + " · ";
      if (child.issue || !file) lines.push(origin + (child.issue || "Missing child"));
      else if (derived) lines.push(origin + (derived.issue || (derived.start === undefined || derived.end === undefined
        ? "Waiting for children" : describeTime(derived.start) + " – " + describeTime(derived.end))));
      else {
        const values = fm(file);
        lines.push(origin + fields(values) + " · " + rowDates(values, pair).label);
      }
    }
    const saved = scheduleValues(data, pair);
    if (!isBlankDate(saved.dateStart) || !isBlankDate(saved.dateEnd)) lines.push("Saved parent (unused) · " + fields(data));
    const text = lines.join("\n");
    explanations.set(key, text);
    return text;
  }

  // Discovery can point either way. Only references stored on this owner constrain it.
  function inputs(owner: TFile, data: Record<string, unknown>, pair: Schedule) {
    const facts = new Map<string, Blocker>();
    if (!pair.end || !pair.start) return [];
    for (const def of participants) {
      for (const [property, value] of Object.entries(data)) {
        if (!def.properties.includes(property.trim().toLowerCase())) continue;
        const source = def.definitionId + " / " + property;
        for (const item of Array.isArray(value) ? value : [value]) {
          if (item == null || (typeof item === "string" && !item.trim())) continue;
          const refs = typeof item === "string" ? extractInternalLinkCandidates(item) : [];
          if (!refs.length) facts.set(source, { target: property, sources: [source], issue: "Invalid link in " + property });
          for (const ref of refs) {
            const file = resolver.resolveGraphLinkTarget(ref, owner.path)?.file;
            const target = file instanceof TFile ? file.path : ref;
            const key = ref.split("#")[0].replace(/\.md$/i, "") + ".md";
            const local = owner.path.slice(0, owner.path.lastIndexOf("/") + 1) + key;
            let issue: string | undefined;
            if (!(file instanceof TFile)) issue = "Waiting for " + ref + " (missing note)";
            else if (file.extension !== "md") issue = "Invalid blocker " + target;
            else if (!key.startsWith(".") && key !== target && local !== target
              && app.metadataCache.fileToLinktext?.(file, owner.path, true)?.includes("/")) issue = "Ambiguous blocker " + ref;
            else if (target === owner.path) issue = "Invalid self-reference " + target;
            const id = issue ?? target;
            const prior = facts.get(id);
            if (prior) {
              if (!prior.sources.includes(source)) prior.sources.push(source);
              continue;
            }
            const fact: Blocker = { target, sources: [source], issue };
            if (!issue && file instanceof TFile) {
              const summary = ranges.get(pair.id)?.get(target);
              if (summary) {
                fact.start = summary.start;
                fact.end = summary.end;
                if (summary.issue || summary.end === undefined) fact.issue = target + " · " + (summary.issue || "Waiting for children");
                facts.set(id, fact);
                continue;
              }
              const data = fm(file);
              const dates = rowDates(data, pair);
              const { issue } = dateBinding(data, pair, selection.lanes);
              if (issue) fact.issue = target + " · " + issue;
              else {
                if (dates.end !== undefined) fact.start = dates.start;
                fact.end = scheduleEvent(dates)?.supply;
                if (fact.end === undefined) fact.issue = "Waiting for " + target + " · " + pair.end;
              }
            }
            facts.set(id, fact);
          }
        }
      }
    }
    return [...facts.values()];
  }

  const ordinaryCache = new Map<string, ReturnType<typeof resolveLensTargets>>();
  const unique = new Set(badges.filter(d => {
    const matches = resolveRelationshipEdgeCandidates([d.property], badges);
    return d.semantic === "link" && d.isValid && d.isSupportedLinkType
      && matches.length === 1 && matches[0].definition === d;
  }));
  return (state: O3GraphState | undefined, toggle: (chain: Entry[], expanded: boolean) => void) => {
    const lookup = state?.membershipLenses();
    const roots = state?.toRuntimeNodeSnapshots();
    const rows: ProjectRow[] = [];
    const requests: Request[] = [];
    const scopes = new Map<string, Map<string, boolean>>();
    const previews = new Map<string, ReturnType<typeof earliestStart>>();
    const styles = new Map<string, ReturnType<typeof loadStyleRules>>();
    const groupSources = new Map<string, ReturnType<typeof groupMembership>>();
    function visit(file: TFile, parents: Entry[], branch: Branch[], via?: string, properties?: string[], parent?: ProjectRow, relatedDepth?: number) {
      const path = file.path;
      const data = fm(file);
      const parentOccurrence = parent?.occurrence;
      const lanes = selection.lanes.map((pair, i) => {
        const above = parent?.lanes?.[i];
        const midpoint = above?.start !== undefined && above.end !== undefined
          ? (above.start + above.end) / 2 : above?.ancestorMidpoint;
        const summary = ranges.get(pair.id)?.get(path);
        const saved = summary ? { start: summary.start, end: summary.end, warning: !!summary.issue,
          label: "Summary · " + (summary.issue ? "Provisional · " : "") +
            (summary.start === undefined || summary.end === undefined ? "Waiting for children"
              : describeTime(summary.start) + " – " + describeTime(summary.end)) +
            (summary.issue ? " · " + summary.issue : "") } : rowDates(data, pair);
        const key = JSON.stringify([path, pair.id]);
        if (!relatedDepth && participants.length && !previews.has(key)) {
          previews.set(key, earliestStart(path, saved, inputs(file, data, pair)));
        }
        const binding = summary ? undefined : dateBinding(data, pair, selection.lanes);
        return { ...saved, explanation: summary && explain(path, pair, data), snapEligible: !!binding && !binding.issue, summary: summary && edges.get(path)?.map(c => c.path + " via " + c.sources.join(", ")).join("\n"),
          preview: previews.get(key), binding: relatedDepth ? undefined : binding, schedule: pair.id, name: pair.name, ancestorMidpoint: midpoint };
      });
      const step = branch[branch.length - 1];
      const scopedDefinitions = step ? lensScope(app, step.definition, registry.getAll()) ?? parent?.scopedDefinitions : undefined;
      const lensView = step?.definition.lensView ?? parent?.lensView ?? "gantt";
      let sourceGroups = groups;
      if (step) {
        sourceGroups = groupSources.get(step.path) ?? groupMembership(app, step.file, settings, resolver);
        groupSources.set(step.path, sourceGroups);
      }
      const row: ProjectRow = { ...sourceGroups.forRow(file), scopedDefinitions, lensView, file, branch, path, ...lanes[0], lanes, parentOccurrence, depth: parents.length, via, properties,
        occurrence: JSON.stringify([...parents.map(p => [p.originNodeId, p.linkTypeId]), path]), badges: [] };
      if (step && lensView === "graph") {
        const appearance = styles.get(step.path) ?? loadStyleRules(app, step.path,
          readStyleSelection(fm(step.file), keys, settings.defaultActiveStyleRules), settings);
        styles.set(step.path, appearance);
        row.nodeStyle = evaluateStyle(appearance.rules, data);
      }
      if (relatedDepth) {
        row.depth = relatedDepth;
        row.occurrence = JSON.stringify(["related", path]);
      }
      rows.push(row);
      const source = !relatedDepth && state?.ordinarySource(parents, path, lookup, roots);
      const scopeKey = JSON.stringify(parents);
      const members = scopes.get(scopeKey) ?? new Map<string, boolean>();
      if (source) {
        scopes.set(scopeKey, members);
        members.set(path, !parents.length && !!membership && !membership.roots.files.includes(file));
      }
      for (const lens of badges) {
        const id = lens.definitionId;
        const schedule = selection.badgeSchedule;
        const name = lens.key || lens.file.basename;
        const targets = () => {
          const key = JSON.stringify([path, id]);
          let found = cache.get(key);
          if (!found) {
            found = resolveLensTargets(resolver, file, lens);
            cache.set(key, found);
          }
          return found;
        };
        if (lens.semantic !== "lens") {
          const key = JSON.stringify([path, id]);
          const found = ordinaryCache.get(key) ?? resolveLensTargets(resolver, file, lens, true);
          ordinaryCache.set(key, found);
          if (!relatedDepth) cache.set(key, found.filter(t => !t.target.missing));
          const property = lens.property.trim().toLowerCase();
          const expanded = source && source.node?.badges[property] === "expanded";
          const request = source && unique.has(lens) && (found.length || expanded) ? {
            source: row.occurrence, path, property, name, expanded: !!expanded, chain: parents,
            targets: found.map(({ target, properties }) => ({ path: target.path, file: target.file, properties })),
            filter: !parents.length && !!membership && !membership.roots.files.includes(file)
          } : undefined;
          if (request && source) {
            const scoped: Request = { ...request, scope: { file, resolver, definition: lens, members,
              nodes: source.parent ? source.parent.snapshots ?? [] : roots ?? [] } };
            requests.push(scoped);
            row.badges?.push({ schedule, definition: lens, name, request: scoped, expanded: scoped.expanded });
            continue;
          }
          row.badges?.push({ schedule, definition: lens, name, request, expanded: request?.expanded });
          continue;
        }
        if (relatedDepth) {
          // A related occurrence has no unique Lens chain to persist.
          row.badges?.push({ schedule, definition: lens, name });
          continue;
        }
        const chain = [...parents, { originNodeId: path, graphPath: lensRuntimeGraphPath(id), linkTypeId: id, expanded: true }];
        const expanded = lookup?.(chain);
        const children = expanded ? targets()
          .filter(({ target }) => target.file && !chain.some(p => p.originNodeId === target.path)) : [];
        row.badges?.push({ schedule, definition: lens, name, expanded: !!expanded, empty: !!expanded && !children.length,
          toggle: expanded === undefined ? undefined : () => toggle(chain, !expanded) });
        for (const { target, properties } of children) if (target.file) visit(target.file, chain,
          [...branch, { file, path, definition: lens, properties }], name, properties, row);
      }
    }
    for (const file of files) visit(file, [], []);
    const native = rows.slice();
    for (const row of native) for (const badge of row.badges ?? []) {
      if (badge.request?.expanded) badge.request = collapseRequest(badge.request, requests);
    }
    const additions = relatedRows(native, requests.flatMap(r => [r, ...descendants(r)]));
    rows.length = 0;
    for (const row of native) {
      rows.push(row);
      for (const { request, file, properties } of additions) if (request.source === row.occurrence)
        visit(file, [], [], "Related via " + request.name, properties, undefined, (row.depth ?? 0) + 1);
    }
    projectConnections(rows, [...new Set([...badges, ...rows.flatMap(r => r.scopedDefinitions ?? [])])], (row, def, property, direction) => {
      const key = JSON.stringify([row.path, def.definitionId]);
      const cached = cache.get(key);
      if (cached && def.linkDiscoveryDirection === direction) {
        return cached.filter(t => t.properties.includes(property)).map(t => t.target.path);
      }
      return resolver.resolveLinkedTargets(row.file, { property, linkDiscoveryDirection: direction },
        { includePropertyAliases: false }).filter(t => !t.missing).map(t => t.path);
    });
    const byOccurrence = new Map(rows.map(r => [r.occurrence, r]));
    for (const row of rows) if (row.connections) row.connections = row.connections.filter(edge =>
      [row, byOccurrence.get(edge.source)].every(r => r && (r.scopedDefinitions ?? badges).some(d => d.definitionId === edge.definitionId)));
    function snapshot(pair: Schedule) {
      const visiblePaths = new Set(native.map(row => row.path));
      collect();
      const counts = new Map<string, number>();
      for (const row of native) counts.set(row.path, (counts.get(row.path) ?? 0) + 1);
      return [...members.values()].map(file => {
        const data = fm(file);
        const summary = ranges.get(pair.id)?.get(file.path);
        const { start, end } = summary ?? rowDates(data, pair);
        return { path: file.path, hidden: !visiblePaths.has(file.path), start, end,
          children: edges.get(file.path), schedule: pair.id, occurrences: counts.get(file.path) ?? 0,
          issue: summary ? summary.issue : dateBinding(data, pair, selection.lanes).issue, blockers: inputs(file, data, pair) };
      });
    }
    function inputsForReview(pair: Schedule, tasks: ReturnType<typeof snapshot>) {
      const paths = new Set([...members.keys(), owner.path, ...(membership?.bases.baseFiles.map(f => f.path) ?? []), ...selection.lanes.map(l => l.id),
        ...badges.map(b => b.file.path), ...tasks.flatMap(t => t.blockers.map(b => b.target))]);
      const identities = [...paths].flatMap(path => {
        const file = members.get(path) ?? (path && app.vault.getAbstractFileByPath(path));
        return file instanceof TFile ? [{ path, file }] : [];
      });
      const bindings = identities.map(({ path, file }) => ({ path, file, binding: dateBinding(fm(file), pair, selection.lanes) }));
      const config = [owner.path, settings.defaultLenses, settings.defaultRootNodeProperties,
        membership && [...membership.sources], membership?.roots.propertyNames, membership?.roots.rawValues,
        membership?.bases.results.map(r => [r.baseFile?.path, r.baseFile?.stat?.mtime, r.viewName, r.filterId, r.status]), settings.graphPropertyKeys, settings.noteTypeIdentifiers,
        settings.linkTypePropertyKeys, settings.defaultVisibleLinkTypes, settings.defaultGanttSchedules,
        settings.includeMilestones, settings.linkTypeFolder, files.map(f => f.path), [...cache].map(([key, found]) =>
        [key, found.map(t => [t.target.path, t.properties])]), badges.map(b =>
        [b.definitionId, b.properties, b.linkDiscoveryDirection, b.semantic, b.deriveParentDates,
          b.ganttRole, b.isValid, b.isSupportedLinkType])];
      return { bindings, config };
    }
    return Object.assign(rows, {
      visibleGrip: (grip: import("./DateChanges").Grip) => {
        const matches = native.filter(r => r.file === grip.file && r.occurrence === grip.occurrence);
        return matches.length === 1 && !matches[0].lanes?.some(l => l.schedule === grip.binding.pair.id && l.summary);
      },
      groupLevels: groups.levels, editSettings: settings,
      inputsForReview, snapshot, spacing: selection.spacing, schedules: selection.lanes, warnings: [...selection.warnings] });
  };
}
