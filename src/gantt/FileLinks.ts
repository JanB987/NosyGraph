import { Keymap, Menu, type App, type TFile, type WorkspaceLeaf } from "obsidian";

const laneType = "application/x-nosygraph-lane";
let activeObject: { token: string; schedule: string; file: TFile; current: () => boolean } | undefined;
let serial = 0;

// The native note payload stays usable outside Gantt. Inside Gantt a retired
// object must not become a neutral file drag after a refresh.
export function currentObjectDrag(transfer: DataTransfer | null, file: TFile, schedule?: string) {
  const token = transfer?.getData(laneType);
  if (!token) return () => true;
  const source = activeObject;
  return () => !!source && source.token === token && source.file === file
    && source.schedule === schedule && source.current();
}

interface FileDragHost {
  dragManager?: {
    dragFile?: (event: DragEvent, file: TFile) => unknown;
    onDragStart?: (event: DragEvent, data: unknown) => void;
  };
}

function dragFile(app: App, event: DragEvent, file: TFile) {
  const transfer = event.dataTransfer;
  if (!transfer) return event.preventDefault();
  transfer.clearData();
  // A drop can land in a different folder. Keep the host format but qualify short links.
  const generated = app.fileManager.generateMarkdownLink(file, "");
  const path = file.path.replace(/\.md$/i, "");
  const link = generated.startsWith("[[") && !/[#|[\]^]/.test(path)
    ? "[[" + path + "]]"
    : "[" + file.basename.replace(/([[\]])/g, "\\$1") + "](" +
      file.path.split("/").map(part => encodeURIComponent(part).replace(/\(/g, "%28").replace(/\)/g, "%29")).join("/") + ")";
  try {
    const manager = (app as App & FileDragHost).dragManager;
    if (manager?.onDragStart) {
      const data = manager.dragFile?.(event, file);
      if (data != null) manager.onDragStart(event, data);
    }
  } catch {
    // The optional native manager may be unavailable on this host.
  }
  // Native drag setup can replace the payload or restrict the allowed operation.
  // Publish one consistent note identity after it has finished.
  transfer.clearData("text/uri-list");
  transfer.effectAllowed = "copyMove";
  transfer.setData("application/x-o3-graph-node-paths", JSON.stringify([file.path]));
  transfer.setData("text/plain", link);
  transfer.setData("text/markdown", link);
}

export function fileLinks(app: App, leaf: WorkspaceLeaf, owner: TFile, source: string) {
  return (anchor: HTMLElement, file: TFile, current: () => boolean, dragOnly = false) => {
    const { workspace, vault } = app;
    const live = () => current() && vault.getAbstractFileByPath(file.path) === file
      && vault.getAbstractFileByPath(owner.path) === owner;
    let dragged = false;
    anchor.onpointerdown = event => {
      dragged = false;
      event.stopPropagation();
    };
    anchor.draggable = !anchor.dataset.moveBar;
    anchor.ondragstart = event => {
      event.stopPropagation();
      dragged = true;
      if (event.defaultPrevented || !anchor.draggable || !live()) return event.preventDefault();
      dragFile(app, event, file);
      if (dragOnly && event.dataTransfer) {
        const token = String(++serial);
        activeObject = { token, schedule: anchor.dataset.schedule ?? "", file, current: live };
        event.dataTransfer.setData(laneType, token);
        anchor.ondragend = () => {
          if (activeObject?.token === token) activeObject = undefined;
        };
      }
    };
    if (dragOnly) return;
    anchor.onkeydown = event => {
      if (event.key === "Enter") dragged = false; // Native anchor activation emits click.
    };
    const open = (event: MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (dragged || !live()) return;
      void workspace.getLeaf(Keymap.isModEvent(event) || event.button === 1).openFile(file);
    };
    anchor.onclick = event => { if (event.button === 0) open(event); };
    anchor.onauxclick = event => { if (event.button === 1) open(event); };
    anchor.oncontextmenu = event => {
      event.preventDefault();
      event.stopPropagation();
      if (!live()) return;
      const menu = new Menu();
      if (workspace.handleLinkContextMenu(menu, file.path, owner.path, leaf)) menu.showAtMouseEvent(event);
    };
    anchor.onmouseover = event => {
      event.stopPropagation();
      if (live()) workspace.trigger("hover-link", {
        event, source, hoverParent: leaf, targetEl: anchor, linktext: file.path, sourcePath: owner.path
      });
    };
  };
}
