import type { EntryKind, FileEntry, SortDirection, SortField } from '@winfinder/shared-types';

export function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const val = bytes / Math.pow(1024, idx);
  return idx === 0 ? `${bytes} B` : `${val.toFixed(val >= 100 ? 0 : 1)} ${units[idx]}`;
}

export function formatDate(unixMs: number | null): string {
  if (unixMs === null) return '—';
  const d = new Date(unixMs);
  return d.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }) + ' ' + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

export function isFolderKind(kind: EntryKind): boolean {
  return kind === 'directory' || kind === 'junction' || kind === 'virtual';
}

export function isPathInTrash(
  path: string,
  virtualFolders: ReadonlyArray<{ kind: string; path: string }>,
): boolean {
  const trash = virtualFolders.find((v) => v.kind === 'recycleBin');
  if (!trash || !path) return false;
  const norm = (s: string) => s.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
  const p = norm(path);
  const t = norm(trash.path);
  return p === t || p.startsWith(`${t}/`);
}

const MEDIA_EXTENSIONS = new Set([
  'png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'ico', 'avif',
  'mp4', 'm4v', 'webm', 'mov', 'mkv', 'avi',
  'mp3', 'wav', 'ogg', 'flac', 'm4a', 'aac',
]);

export function isMediaFile(entry: FileEntry): boolean {
  if (isFolderKind(entry.kind)) return false;
  if (MEDIA_EXTENSIONS.has(entry.extension.toLowerCase())) return true;
  return (
    entry.mimeHint.startsWith('image/') ||
    entry.mimeHint.startsWith('video/') ||
    entry.mimeHint.startsWith('audio/')
  );
}

export function detectSeparator(path: string): string {
  return path.includes('\\') ? '\\' : '/';
}

export function joinPath(base: string, name: string): string {
  if (base.startsWith('wf://')) return `${base}/${name}`;
  const sep = detectSeparator(base);
  const cleaned = base.endsWith(sep) ? base : `${base}${sep}`;
  return `${cleaned}${name}`;
}

export function parentPath(path: string): string {
  if (!path || path === '/' || path === 'wf://this-pc') return path;
  if (/^[a-zA-Z]:\\?$/.test(path)) return 'wf://this-pc';
  const sep = detectSeparator(path);
  const trimmed = path.endsWith(sep) && path.length > 1 ? path.slice(0, -1) : path;
  const idx = trimmed.lastIndexOf(sep);
  if (idx <= 0) return sep === '\\' ? `${trimmed.slice(0, 2)}\\` : '/';
  const parent = trimmed.slice(0, idx);
  if (/^[a-zA-Z]:$/.test(parent)) return `${parent}\\`;
  return parent;
}

export function basename(path: string): string {
  if (path === 'wf://this-pc') return 'This PC';
  if (path === 'wf://recycle-bin') return 'Recycle Bin';
  if (path === '/') return '/';
  const sep = detectSeparator(path);
  const trimmed = path.endsWith(sep) && path.length > 1 ? path.slice(0, -1) : path;
  const idx = trimmed.lastIndexOf(sep);
  return idx >= 0 ? trimmed.slice(idx + 1) : trimmed;
}

export function splitBreadcrumbs(path: string): Array<{ label: string; path: string }> {
  if (path === 'wf://this-pc') return [{ label: 'This PC', path }];
  if (path === 'wf://recycle-bin') return [{ label: 'Recycle Bin', path }];
  const sep = detectSeparator(path);
  if (sep === '\\') {
    const parts = path.split('\\').filter(Boolean);
    const crumbs: Array<{ label: string; path: string }> = [];
    let acc = '';
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i] ?? '';
      acc = i === 0 ? `${part}\\` : `${acc}${acc.endsWith('\\') ? '' : '\\'}${part}`;
      crumbs.push({ label: part, path: acc });
    }
    return crumbs;
  }
  const parts = path.split('/').filter(Boolean);
  const crumbs: Array<{ label: string; path: string }> = [{ label: '/', path: '/' }];
  let acc = '';
  for (const part of parts) {
    acc = `${acc}/${part}`;
    crumbs.push({ label: part, path: acc });
  }
  return crumbs;
}

export function sortEntries(
  entries: FileEntry[],
  field: SortField,
  direction: SortDirection,
): FileEntry[] {
  const factor = direction === 'asc' ? 1 : -1;
  return [...entries].sort((a, b) => {
    const aDir = isFolderKind(a.kind);
    const bDir = isFolderKind(b.kind);
    if (aDir !== bDir) return aDir ? -1 : 1;

    switch (field) {
      case 'size':
        return (a.sizeBytes - b.sizeBytes) * factor || a.name.localeCompare(b.name, undefined, { numeric: true });
      case 'modified':
        return ((a.modifiedUnixMs ?? 0) - (b.modifiedUnixMs ?? 0)) * factor;
      case 'kind':
        return (a.extension || a.kind).localeCompare(b.extension || b.kind) * factor || a.name.localeCompare(b.name, undefined, { numeric: true });
      case 'name':
      default:
        return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }) * factor;
    }
  });
}

export function renameSelectionRange(filename: string, isDir: boolean): [number, number] {
  if (isDir) return [0, filename.length];
  const dot = filename.lastIndexOf('.');
  if (dot <= 0) return [0, filename.length];
  return [0, dot];
}

export type BatchRenameMode = 'replace' | 'add' | 'format';

export interface BatchRenameOptions {
  mode: BatchRenameMode;
  findText: string;
  replaceText: string;
  addText: string;
  addPosition: 'prefix' | 'suffix';
  formatTemplate: string;
  startIndex: number;
}

export function computeBatchRename(
  entries: FileEntry[],
  opts: BatchRenameOptions,
): Array<{ entry: FileEntry; nextName: string }> {
  return entries.map((entry, idx) => {
    const isDir = isFolderKind(entry.kind);
    const dot = isDir ? -1 : entry.name.lastIndexOf('.');
    const stem = dot > 0 ? entry.name.slice(0, dot) : entry.name;
    const ext = dot > 0 ? entry.name.slice(dot) : '';

    let nextName = entry.name;
    if (opts.mode === 'replace') {
      if (opts.findText) {
        nextName = entry.name.split(opts.findText).join(opts.replaceText);
      }
    } else if (opts.mode === 'add') {
      nextName =
        opts.addPosition === 'prefix'
          ? `${opts.addText}${entry.name}`
          : `${stem}${opts.addText}${ext}`;
    } else if (opts.mode === 'format') {
      const seq = String(opts.startIndex + idx).padStart(3, '0');
      const base = opts.formatTemplate.replace(/\{n\}/g, seq).replace(/\{name\}/g, stem);
      nextName = `${base}${ext}`;
    }
    return { entry, nextName: nextName.trim() || entry.name };
  });
}

export function nextKeepBothName(existingNames: Set<string>, desired: string): string {
  if (!existingNames.has(desired)) return desired;
  const dot = desired.lastIndexOf('.');
  const stem = dot > 0 ? desired.slice(0, dot) : desired;
  const ext = dot > 0 ? desired.slice(dot) : '';
  for (let i = 1; i < 10_000; i++) {
    const candidate = `${stem} (${i})${ext}`;
    if (!existingNames.has(candidate)) return candidate;
  }
  return `${stem} (copy)${ext}`;
}

export const ICON_SIZE_MIN = 56;
export const ICON_SIZE_MAX = 160;

export function computeWheelIconSize(
  current: number,
  deltaY: number,
  deltaMode: number,
  min = ICON_SIZE_MIN,
  max = ICON_SIZE_MAX,
): number {
  const pxDelta = deltaMode === 1 ? deltaY * 16 : deltaMode === 2 ? deltaY * 120 : deltaY;
  return Math.max(min, Math.min(max, current - pxDelta * 0.12));
}
