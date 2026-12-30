import { type App, TFile } from "obsidian";

export class GraphRootDrop {
  constructor(private readonly app: App, private readonly file: TFile | null) {}

  canAcceptGraphDrop(dataTransfer: DataTransfer | null): boolean {
    if (!dataTransfer) return false;
    const types = Array.from(dataTransfer.types ?? []);
    return types.some((type) => [
      "application/x-o3-graph-node-paths",
      "text/markdown",
      "text/plain",
      "text/html",
      "Files"
    ].includes(type));
  }

  resolveDroppedRootFiles(dataTransfer: DataTransfer | null): TFile[] {
    if (!dataTransfer) return [];
    const candidates: string[] = [];

    const graphPaths = dataTransfer.getData("application/x-o3-graph-node-paths");
    if (graphPaths) {
      try {
        const parsed: unknown = JSON.parse(graphPaths);
        if (Array.isArray(parsed)) {
          candidates.push(...parsed.map((value) => String(value ?? "")));
        }
      } catch {
        candidates.push(graphPaths);
      }
    }

    for (const type of ["text/markdown", "text/plain", "text/html", "text/uri-list"]) {
      const text = dataTransfer.getData(type);
      if (text) {
        candidates.push(...this.extractRootCandidatesFromDroppedText(text));
      }
    }

    for (const file of Array.from(dataTransfer.files ?? [])) {
      const candidate = file as File & { path?: string; webkitRelativePath?: string };
      candidates.push(candidate.path ?? candidate.webkitRelativePath ?? file.name);
    }

    const files: TFile[] = [];
    const seen = new Set<string>();
    for (const candidate of candidates) {
      const file = this.resolveDroppedRootCandidate(candidate);
      if (!(file instanceof TFile) || file.extension !== "md" || seen.has(file.path)) continue;
      seen.add(file.path);
      files.push(file);
    }
    return files;
  }

  private extractRootCandidatesFromDroppedText(text: string): string[] {
    const candidates: string[] = [];
    const raw = String(text ?? "");

    const wikiLinkRegex = /\[\[([^\]|#]+)(?:#[^\]|]+)?(?:\|[^\]]+)?\]\]/g;
    for (const match of raw.matchAll(wikiLinkRegex)) {
      candidates.push(match[1]);
    }

    const markdownLinkRegex = /\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
    for (const match of raw.matchAll(markdownLinkRegex)) {
      candidates.push(match[1]);
    }

    const hrefRegex = /href=["']([^"']+)["']/g;
    for (const match of raw.matchAll(hrefRegex)) {
      candidates.push(match[1]);
    }

    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (trimmed) {
        candidates.push(trimmed);
      }
    }

    return candidates;
  }

  private resolveDroppedRootCandidate(rawCandidate: string): TFile | null {
    let candidate = String(rawCandidate ?? "").trim();
    if (!candidate) return null;

    candidate = candidate
      .replace(/^["']|["']$/g, "")
      .replace(/^obsidian:\/\/open\?/i, "");

    if (candidate.includes("vault=") || candidate.includes("file=")) {
      const params = new URLSearchParams(candidate);
      candidate = params.get("file") ?? params.get("path") ?? candidate;
    }

    try {
      candidate = decodeURIComponent(candidate);
    } catch {
      // Keep the raw candidate when it is not URI-encoded.
    }

    candidate = candidate
      .replace(/^file:\/\//i, "")
      .replace(/^\/+/, "")
      .replace(/\\/g, "/")
      .replace(/^<|>$/g, "");

    if (candidate.startsWith("[[") && candidate.endsWith("]]")) {
      candidate = candidate.slice(2, -2);
    }
    candidate = candidate.split("|")[0].split("#")[0].trim();
    if (!candidate) return null;

    const directPaths = [
      candidate,
      candidate.endsWith(".md") ? candidate : `${candidate}.md`
    ];
    for (const path of directPaths) {
      const abstractFile = this.app.vault.getAbstractFileByPath(path);
      if (abstractFile instanceof TFile) return abstractFile;
    }

    const sourcePath = this.file?.path ?? "";
    const linked = this.app.metadataCache.getFirstLinkpathDest(candidate.replace(/\.md$/i, ""), sourcePath);
    if (linked instanceof TFile) return linked;

    const lowerBase = candidate.replace(/\.md$/i, "").split("/").pop()?.toLowerCase();
    if (!lowerBase) return null;
    const matches = this.app.vault.getMarkdownFiles().filter((file) => file.basename.toLowerCase() === lowerBase);
    return matches.length === 1 ? matches[0] : null;
  }
}
