import { TFile, type App } from "obsidian";

const pathsType = "application/x-o3-graph-node-paths";

export function mayDropNote(transfer: DataTransfer | null) {
  return Array.from(transfer?.types ?? []).some(type =>
    [pathsType, "text/markdown", "text/plain", "text/uri-list", "Files"].includes(type));
}

// DataTransfer is readable only during drop. Reject conflicting representations
// instead of letting a short link or the first entry select a different note.
export function droppedNote(app: App, transfer: DataTransfer | null): TFile | undefined {
  if (!transfer) return;
  const { vault } = app;
  const native = (app as App & { dragManager?: { draggable?: { file?: TFile; files?: TFile[] } } }).dragManager?.draggable;
  let note: TFile | undefined;
  function accept(file: unknown) {
    if (!(file instanceof TFile) || file.extension !== "md" || vault.getAbstractFileByPath(file.path) !== file
      || (note && file !== note)) return false;
    note = file;
    return true;
  }
  try {
    if (native?.files && (native.files.length !== 1 || !accept(native.files[0]))) return;
    if (native?.file && !accept(native.file)) return;
    const raw = transfer.getData(pathsType);
    if (raw) {
      const paths: unknown = JSON.parse(raw);
      if (!Array.isArray(paths) || paths.length !== 1 || typeof paths[0] !== "string"
        || !accept(vault.getAbstractFileByPath(paths[0])) || note?.path !== paths[0]) return;
    }
    const files = Array.from(transfer.files ?? []);
    if (files.length) {
      const base = (vault.adapter as { getBasePath?: () => string }).getBasePath?.().replace(/\\/g, "/");
      const path = (files[0] as File & { path?: string }).path?.replace(/\\/g, "/");
      if (files.length !== 1 || !base || !path?.startsWith(base + "/") || path.includes("/../")
        || !accept(vault.getAbstractFileByPath(path.slice(base.length + 1)))) return;
    }
    for (const type of ["text/markdown", "text/plain", "text/uri-list"]) {
      const value = transfer.getData(type)?.trim();
      if (!value) continue;
      if (/[\r\n]/.test(value)) return;
      const wiki = /^\[\[([^|#[\]]+)(?:\|[^[\]]*)?\]\]$/.exec(value);
      const markdown = /^\[(?:\\.|[^[\]])*\]\(([^()]+)\)$/.exec(value);
      let path: string;
      if (wiki) path = wiki[1];
      else if (markdown) path = decodeURIComponent(markdown[1]);
      else if (value.startsWith("obsidian://open?")) {
        const params = new URL(value).searchParams;
        if (params.get("vault") !== vault.getName() || params.getAll("file").length !== 1) return;
        path = params.get("file") ?? "";
      } else if (type === "text/plain" && /\.md$/i.test(value)) path = value;
      else return;
      if (!path || /[:\\]|^\/|(?:^|\/)\.{1,2}(?:\/|$)/.test(path)) return;
      if (!/\.md$/i.test(path)) path += ".md";
      if (!path.includes("/")) {
        if (note?.name === path || note?.path === path) continue;
        const matches = vault.getMarkdownFiles().filter(f => f.name.toLowerCase() === path.toLowerCase());
        if (matches.length !== 1 || !accept(matches[0])) return;
      } else if (!accept(vault.getAbstractFileByPath(path)) || note?.path !== path) return;
    }
    return note;
  } catch {
    return;
  }
}
