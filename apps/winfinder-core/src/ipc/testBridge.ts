import type {
  AclSummary,
  ColorTag,
  ConflictStrategy,
  DirListing,
  FileEntry,
  FsError,
  MetadataStore,
  NativeMenuItem,
  ReadDirOptions,
  SystemInfo,
  TrashResult,
  VirtualFolder,
  VolumeInfo,
  ZipEntryInfo,
} from '@winfinder/shared-types';
import { basename, joinPath, nextKeepBothName, parentPath } from '../utils/format';

interface MockNode {
  entry: FileEntry;
  textContent?: string;
  imageDataUrl?: string;
  zipEntries?: ZipEntryInfo[];
}

const SAMPLE_SVG_DATA =
  'data:image/svg+xml;base64,' +
  btoa(
    `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400">
      <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#0A84FF"/><stop offset="100%" stop-color="#5E5CE6"/></linearGradient></defs>
      <rect width="640" height="400" fill="url(#g)"/>
      <circle cx="480" cy="120" r="88" fill="rgba(255,255,255,0.2)"/>
      <rect x="48" y="260" width="544" height="92" rx="18" fill="rgba(255,255,255,0.22)" stroke="rgba(255,255,255,0.45)"/>
      <text x="80" y="316" font-family="system-ui,sans-serif" font-size="28" fill="#ffffff" font-weight="600">WinFinder Liquid Glass Preview</text>
    </svg>`,
  );

function makeEntry(
  path: string,
  kind: FileEntry['kind'],
  sizeBytes: number,
  opts?: Partial<FileEntry['attributes']> & { ext?: string; mime?: string; tags?: ColorTag[] },
): FileEntry {
  const name = basename(path);
  const dot = kind === 'directory' ? -1 : name.lastIndexOf('.');
  const ext = opts?.ext ?? (dot > 0 ? name.slice(dot + 1).toLowerCase() : '');
  return {
    id: path,
    name,
    path,
    parentPath: parentPath(path),
    kind,
    extension: ext,
    sizeBytes,
    createdUnixMs: Date.UTC(2026, 2, 10, 9, 30),
    modifiedUnixMs: Date.UTC(2026, 11, 18, 14, 15),
    accessedUnixMs: Date.UTC(2026, 11, 18, 16, 0),
    attributes: {
      hidden: opts?.hidden ?? name.startsWith('.'),
      system: opts?.system ?? false,
      readOnly: opts?.readOnly ?? false,
      archive: opts?.archive ?? kind === 'file',
      compressed: opts?.compressed ?? false,
      encrypted: opts?.encrypted ?? false,
      reparsePoint: opts?.reparsePoint ?? (kind === 'symlink' || kind === 'junction'),
      symlinkTarget: opts?.symlinkTarget,
      posixMode: opts?.posixMode ?? (kind === 'directory' ? '755' : '644'),
      owner: opts?.owner ?? 'user',
    },
    mimeHint:
      opts?.mime ??
      (kind === 'directory'
        ? 'inode/directory'
        : ext === 'png' || ext === 'svg'
          ? 'image/svg+xml'
          : ext === 'md'
            ? 'text/markdown'
            : ext === 'json'
              ? 'application/json'
              : ext === 'ts' || ext === 'tsx' || ext === 'rs'
                ? 'text/typescript'
                : ext === 'zip'
                  ? 'application/zip'
                  : ext === 'pdf'
                    ? 'application/pdf'
                    : 'text/plain'),
    tags: opts?.tags ?? [],
  };
}

export class InMemoryTestBridge {
  private nodes = new Map<string, MockNode>();
  private trashBin = new Map<string, MockNode>();
  private metadata: MetadataStore = {
    tagsByPath: {},
    favorites: [
      { id: 'fav-home', label: 'Home', path: 'C:\\Users\\Demo', iconHint: 'home' },
      { id: 'fav-desktop', label: 'Desktop', path: 'C:\\Users\\Demo\\Desktop', iconHint: 'monitor' },
      { id: 'fav-downloads', label: 'Downloads', path: 'C:\\Users\\Demo\\Downloads', iconHint: 'download' },
      { id: 'fav-documents', label: 'Documents', path: 'C:\\Users\\Demo\\Documents', iconHint: 'file-text' },
      { id: 'fav-projects', label: 'Projects', path: 'C:\\Users\\Demo\\Projects', iconHint: 'folder-code' },
    ],
    recentPaths: [],
    columnWidths: {},
  };
  private settings: Record<string, unknown> | null = null;
  private activeRequests = new Map<string, number>();

  constructor() {
    this.seed();
  }

  private put(node: MockNode) {
    this.nodes.set(node.entry.path, node);
  }

  private seed() {
    const home = 'C:\\Users\\Demo';
    this.put({ entry: makeEntry('C:\\', 'directory', 0) });
    this.put({ entry: makeEntry('C:\\Users', 'directory', 0) });
    this.put({ entry: makeEntry(home, 'directory', 0) });
    this.put({ entry: makeEntry(`${home}\\Desktop`, 'directory', 0) });
    this.put({ entry: makeEntry(`${home}\\Downloads`, 'directory', 0) });
    this.put({ entry: makeEntry(`${home}\\Documents`, 'directory', 0) });
    this.put({ entry: makeEntry(`${home}\\Pictures`, 'directory', 0) });
    this.put({ entry: makeEntry(`${home}\\Projects`, 'directory', 0) });
    this.put({ entry: makeEntry(`${home}\\Projects\\winfinder`, 'directory', 0) });

    this.put({
      entry: makeEntry(`${home}\\README.md`, 'file', 2148, { tags: ['blue'] }),
      textContent: `# WinFinder\n\nProduction-grade Windows File Manager by **Fintech Point Software Solutions**.\n\n- Swappable Theme SDK (\`macos-liquid-finder\` / \`minimal-test-theme\`)\n- Decoupled \`win32-shell-bridge\` sidecar plugin\n- 60–120fps virtualized views\n`,
    });
    this.put({
      entry: makeEntry(`${home}\\architecture.json`, 'file', 1024, { tags: ['green'] }),
      textContent: JSON.stringify(
        {
          product: 'WinFinder',
          publisher: 'Fintech Point Software Solutions',
          license: 'Apache-2.0',
          platforms: ['win11', 'win10', 'linux'],
          views: ['icon', 'list', 'column', 'gallery'],
        },
        null,
        2,
      ),
    });
    this.put({
      entry: makeEntry(`${home}\\sample.wfnote`, 'file', 420, { ext: 'wfnote', tags: ['purple'] }),
      textContent: 'Hello from a custom .wfnote file!\nRendered by plugins/sample-hello-plugin in Quick Look.',
    });
    this.put({
      entry: makeEntry(`${home}\\liquid-glass.svg`, 'file', 48920, { ext: 'svg' }),
      imageDataUrl: SAMPLE_SVG_DATA,
    });
    this.put({
      entry: makeEntry(`${home}\\release-bundle.zip`, 'file', 142_800, { ext: 'zip' }),
      zipEntries: [
        { name: 'winfinder.exe', sizeBytes: 4_200_000, compressedBytes: 1_900_000, isDir: false },
        { name: 'plugins/win32-shell-bridge.exe', sizeBytes: 1_200_000, compressedBytes: 510_000, isDir: false },
        { name: 'themes/macos-liquid-finder/theme.json', sizeBytes: 8_420, compressedBytes: 2_310, isDir: false },
      ],
    });
    this.put({
      entry: makeEntry(`${home}\\.hidden-config`, 'file', 312, { hidden: true }),
      textContent: 'hidden_mode=true\nspecular=liquid-glass',
    });
    this.put({
      entry: makeEntry(`${home}\\desktop.ini`, 'file', 194, { hidden: true, system: true }),
      textContent: '[.ShellClassInfo]\nLocalizedResourceName=@%SystemRoot%\\system32\\shell32.dll,-21790',
    });
    this.put({
      entry: makeEntry(`${home}\\Documents\\Roadmap.md`, 'file', 1840, { tags: ['orange'] }),
      textContent: '# WinFinder Roadmap\n\n1. M1 Core Engine\n2. M2 Liquid Glass Theme\n3. M3 4 Virtualized Views\n4. M4 File Ops & Shell\n5. M5 Plugins & CI\n',
    });
    this.put({
      entry: makeEntry(`${home}\\Documents\\Budget-2026.csv`, 'file', 940),
      textContent: 'Quarter,Target,Status\nQ1,100%,Complete\nQ2,100%,Complete\nQ3,100%,Planned\n',
    });
    this.put({
      entry: makeEntry(`${home}\\Downloads\\installer-notes.txt`, 'file', 610),
      textContent: 'Download verified via SHA-256. Apache-2.0 licensed.',
    });
    this.put({
      entry: makeEntry(`${home}\\Pictures\\Hero-Glass.svg`, 'file', 64200, { ext: 'svg' }),
      imageDataUrl: SAMPLE_SVG_DATA,
    });
    this.put({
      entry: makeEntry(`${home}\\Desktop\\QuickStart.md`, 'file', 780),
      textContent: '# Quick Start\n\nPress **Space** for Quick Look, **F2** (or Enter in macOS preset) to rename, and **Ctrl+Shift+.** to toggle hidden files.',
    });
    this.put({
      entry: makeEntry(`${home}\\Projects\\winfinder\\Cargo.toml`, 'file', 820, { ext: 'toml' }),
      textContent: '[workspace]\nmembers = ["packages/shared-types", "plugins/linux-fs-fallback", "plugins/win32-shell-bridge", "apps/winfinder-core/src-tauri"]',
    });
    this.put({
      entry: makeEntry(`${home}\\Projects\\winfinder\\engine.ts`, 'file', 1520, { ext: 'ts' }),
      textContent: 'export async function enumerate(path: string, signal: AbortSignal) {\n  if (signal.aborted) throw new Error("cancelled");\n  return { path, items: [] };\n}\n',
    });
  }

  getSystemInfo(): SystemInfo {
    return {
      appVersion: '0.1.0',
      tauriVersion: '2.x (test-bridge)',
      platformTier: 'win11',
      osName: 'windows',
      arch: 'x64',
      providerId: 'win32-shell-bridge (test-bridge)',
      providerCapabilities: {
        shellThumbnails: true,
        nativeContextMenu: true,
        recycleBin: true,
        ntfsAcl: true,
        wslDiscovery: true,
        propertiesDialog: true,
        namedPipe: false,
      },
      homePath: 'C:\\Users\\Demo',
    };
  }

  async readDir(path: string, options: ReadDirOptions): Promise<DirListing> {
    this.activeRequests.set(options.tabId, options.requestId);
    const start = performance.now();

    if (path === 'wf://this-pc') {
      const vols = this.listVolumes();
      const entries = vols.map((v) =>
        makeEntry(v.mountPath, 'virtual', v.totalBytes, { mime: 'inode/directory' }),
      );
      return {
        path,
        requestId: options.requestId,
        tabId: options.tabId,
        entries: entries.map((e, i) => ({ ...e, name: vols[i]?.name ?? e.name })),
        totalCount: entries.length,
        providerId: 'test-bridge',
        elapsedMs: Math.round(performance.now() - start),
      };
    }

    if (path === 'wf://recycle-bin') {
      const entries = Array.from(this.trashBin.values()).map((n) => n.entry);
      return {
        path,
        requestId: options.requestId,
        tabId: options.tabId,
        entries,
        totalCount: entries.length,
        providerId: 'test-bridge',
        elapsedMs: Math.round(performance.now() - start),
      };
    }

    if (this.activeRequests.get(options.tabId) !== options.requestId) {
      throw { code: 'cancelled', message: 'Operation cancelled' } satisfies FsError;
    }

    const entries: FileEntry[] = [];
    for (const node of this.nodes.values()) {
      if (node.entry.parentPath !== path) continue;
      if (node.entry.attributes.hidden && !options.includeHidden) continue;
      if (node.entry.attributes.system && !options.includeSystem) continue;
      const tags = this.metadata.tagsByPath[node.entry.path.toLowerCase()] ?? node.entry.tags;
      entries.push({ ...node.entry, tags });
    }
    return {
      path,
      requestId: options.requestId,
      tabId: options.tabId,
      entries,
      totalCount: entries.length,
      providerId: 'test-bridge',
      elapsedMs: Math.round(performance.now() - start),
    };
  }

  cancelRequest(tabId: string, requestId?: number): boolean {
    if (requestId === undefined || this.activeRequests.get(tabId) === requestId) {
      this.activeRequests.delete(tabId);
      return true;
    }
    return false;
  }

  stat(path: string): FileEntry {
    const node = this.nodes.get(path);
    if (!node) throw { code: 'notFound', message: `Not found: ${path}`, path } satisfies FsError;
    return node.entry;
  }

  listVolumes(): VolumeInfo[] {
    return [
      {
        id: 'drive-c',
        name: 'Local Disk (C:)',
        mountPath: 'C:\\',
        fileSystem: 'NTFS',
        kind: 'fixed',
        totalBytes: 512_000_000_000,
        freeBytes: 248_600_000_000,
        isReadOnly: false,
      },
      {
        id: 'wsl-ubuntu',
        name: 'WSL Ubuntu',
        mountPath: 'C:\\Users\\Demo\\Projects',
        fileSystem: 'ext4',
        kind: 'wsl',
        totalBytes: 256_000_000_000,
        freeBytes: 184_200_000_000,
        isReadOnly: false,
      },
    ];
  }

  listVirtualFolders(): VirtualFolder[] {
    return [
      { id: 'this-pc', name: 'This PC', path: 'wf://this-pc', kind: 'thisPc' },
      { id: 'recycle-bin', name: 'Recycle Bin', path: 'wf://recycle-bin', kind: 'recycleBin', itemCountHint: this.trashBin.size },
      { id: 'desktop', name: 'Desktop', path: 'C:\\Users\\Demo\\Desktop', kind: 'desktop' },
      { id: 'downloads', name: 'Downloads', path: 'C:\\Users\\Demo\\Downloads', kind: 'downloads' },
      { id: 'documents', name: 'Documents', path: 'C:\\Users\\Demo\\Documents', kind: 'documents' },
      { id: 'pictures', name: 'Pictures', path: 'C:\\Users\\Demo\\Pictures', kind: 'pictures' },
    ];
  }

  createDir(path: string): FileEntry {
    if (this.nodes.has(path)) {
      throw { code: 'alreadyExists', message: `Already exists: ${path}`, path } satisfies FsError;
    }
    const entry = makeEntry(path, 'directory', 0);
    this.put({ entry });
    return entry;
  }

  createFile(path: string): FileEntry {
    if (this.nodes.has(path)) {
      throw { code: 'alreadyExists', message: `Already exists: ${path}`, path } satisfies FsError;
    }
    const entry = makeEntry(path, 'file', 0);
    this.put({ entry, textContent: '' });
    return entry;
  }

  rename(from: string, to: string): FileEntry {
    const node = this.nodes.get(from);
    if (!node) throw { code: 'notFound', message: `Not found: ${from}`, path: from } satisfies FsError;
    if (this.nodes.has(to) && from !== to) {
      throw { code: 'alreadyExists', message: `Already exists: ${to}`, path: to } satisfies FsError;
    }
    const updated = { ...node.entry, id: to, path: to, name: basename(to), parentPath: parentPath(to) };
    this.nodes.delete(from);
    this.nodes.set(to, { ...node, entry: updated });
    // Update children when renaming a directory
    const prefix = from.endsWith('\\') ? from : `${from}\\`;
    for (const [k, v] of Array.from(this.nodes.entries())) {
      if (k.startsWith(prefix)) {
        const nextChildPath = `${to}${k.slice(from.length)}`;
        this.nodes.delete(k);
        this.nodes.set(nextChildPath, {
          ...v,
          entry: { ...v.entry, id: nextChildPath, path: nextChildPath, parentPath: parentPath(nextChildPath) },
        });
      }
    }
    return updated;
  }

  copy(from: string, to: string, strategy: ConflictStrategy): FileEntry {
    const node = this.nodes.get(from);
    if (!node) throw { code: 'notFound', message: `Not found: ${from}`, path: from } satisfies FsError;
    let finalDest = to;
    if (this.nodes.has(to)) {
      if (strategy === 'skip') return this.nodes.get(to)!.entry;
      if (strategy === 'ask') {
        throw { code: 'conflict', message: `Destination exists: ${to}`, source: from, destination: to } satisfies FsError;
      }
      if (strategy === 'keepBoth') {
        const parent = parentPath(to);
        const siblings = new Set(Array.from(this.nodes.values()).filter((n) => n.entry.parentPath === parent).map((n) => n.entry.name));
        finalDest = joinPath(parent, nextKeepBothName(siblings, basename(to)));
      }
    }
    const entry = {
      ...node.entry,
      id: finalDest,
      path: finalDest,
      name: basename(finalDest),
      parentPath: parentPath(finalDest),
      modifiedUnixMs: Date.now(),
    };
    this.nodes.set(finalDest, { ...node, entry });
    return entry;
  }

  move(from: string, to: string, strategy: ConflictStrategy): FileEntry {
    if (this.nodes.has(to) && from !== to) {
      if (strategy === 'skip') return this.nodes.get(to)!.entry;
      if (strategy === 'ask') {
        throw { code: 'conflict', message: `Destination exists: ${to}`, source: from, destination: to } satisfies FsError;
      }
      if (strategy === 'keepBoth') {
        const parent = parentPath(to);
        const siblings = new Set(Array.from(this.nodes.values()).filter((n) => n.entry.parentPath === parent).map((n) => n.entry.name));
        const finalDest = joinPath(parent, nextKeepBothName(siblings, basename(to)));
        return this.rename(from, finalDest);
      }
      this.nodes.delete(to);
    }
    return this.rename(from, to);
  }

  trash(paths: string[]): TrashResult {
    const trashedPaths: string[] = [];
    for (const p of paths) {
      const node = this.nodes.get(p);
      if (node) {
        this.nodes.delete(p);
        this.trashBin.set(p, node);
        trashedPaths.push(p);
      }
    }
    return { trashedPaths, failed: [] };
  }

  deletePermanent(paths: string[]): void {
    for (const p of paths) {
      this.nodes.delete(p);
      this.trashBin.delete(p);
    }
  }

  restoreTrash(paths: string[]): void {
    for (const p of paths) {
      const node = this.trashBin.get(p);
      if (node) {
        this.trashBin.delete(p);
        this.nodes.set(p, node);
      }
    }
  }

  emptyTrash(): void {
    this.trashBin.clear();
  }

  readTextPreview(path: string): string {
    return this.nodes.get(path)?.textContent ?? `Preview unavailable for ${basename(path)}`;
  }

  getImageDataUrl(path: string): string | null {
    return this.nodes.get(path)?.imageDataUrl ?? null;
  }

  getZipList(path: string): ZipEntryInfo[] {
    return this.nodes.get(path)?.zipEntries ?? [];
  }

  getAclSummary(path: string): AclSummary {
    return {
      path,
      owner: 'DEMO-PC\\Demo',
      inherited: true,
      summaryText: 'Owner: DEMO-PC\\Demo · Inherited Full Control',
      entries: [
        { principal: 'DEMO-PC\\Demo', rights: 'Full Control', accessType: 'allow', inherited: true },
        { principal: 'SYSTEM', rights: 'Full Control', accessType: 'allow', inherited: true },
        { principal: 'Administrators', rights: 'Full Control', accessType: 'allow', inherited: true },
      ],
    };
  }

  getNativeContextMenu(paths: string[]): NativeMenuItem[] {
    if (paths.length !== 1) return [];
    return [
      { id: 'win32-open-explorer', verb: 'reveal-explorer', label: 'Show in File Explorer', enabled: true, separator: false },
      { id: 'win32-properties', verb: 'properties', label: 'Windows Properties…', enabled: true, separator: false },
    ];
  }

  getMetadata(): MetadataStore {
    return this.metadata;
  }

  setTags(paths: string[], tags: ColorTag[]): MetadataStore {
    for (const p of paths) {
      const key = p.toLowerCase();
      if (tags.length === 0) {
        delete this.metadata.tagsByPath[key];
      } else {
        this.metadata.tagsByPath[key] = [...tags];
      }
    }
    return { ...this.metadata };
  }

  saveSettings(settings: Record<string, unknown>) {
    this.settings = settings;
  }

  loadSettings(): Record<string, unknown> | null {
    return this.settings;
  }
}

export const testBridge = new InMemoryTestBridge();
