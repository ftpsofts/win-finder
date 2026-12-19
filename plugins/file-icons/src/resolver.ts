import type { FileEntry } from '@winfinder/shared-types';
import rawMap from '../data/icon-map.json';
import {
  EXTRA_FILE_EXTENSIONS,
  EXTRA_FILE_NAMES,
  EXTRA_FOLDER_NAMES,
  FOLDER_GUESS_STOPWORDS,
} from './aliases';

interface IconMapData {
  file: string;
  folder: string;
  folderExpanded: string;
  fileExtensions: Record<string, string>;
  fileNames: Record<string, string>;
  folderNames: Record<string, string>;
  folderNamesExpanded: Record<string, string>;
  light: {
    fileExtensions: Record<string, string>;
    fileNames: Record<string, string>;
    folderNames: Record<string, string>;
    folderNamesExpanded: Record<string, string>;
  };
}

const map = rawMap as IconMapData;

export interface ResolveIconOptions {
  mode?: 'light' | 'dark';
  expanded?: boolean;
}

function lookupFolderExact(key: string, mode: 'light' | 'dark', expanded: boolean): string | null {
  if (expanded) {
    if (mode === 'light' && map.light.folderNamesExpanded[key]) {
      return map.light.folderNamesExpanded[key]!;
    }
    if (map.folderNamesExpanded[key]) return map.folderNamesExpanded[key]!;
  }
  if (mode === 'light' && map.light.folderNames[key]) {
    return map.light.folderNames[key]!;
  }
  return map.folderNames[key] ?? EXTRA_FOLDER_NAMES[key] ?? null;
}

function tokenizeFolderName(raw: string): string[] {
  // Split camelCase boundaries, whitespace, dots, dashes, underscores, and slashes.
  const spaced = raw
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[\s._\-/\\()[\]{}]+/g, ' ')
    .trim()
    .toLowerCase();
  if (!spaced) return [];
  return spaced.split(' ').filter((tok) => tok.length >= 2 && !FOLDER_GUESS_STOPWORDS.has(tok) && !/^\d+$/.test(tok));
}

function singularize(token: string): string | null {
  if (token.length > 4 && token.endsWith('ies')) return `${token.slice(0, -3)}y`;
  if (token.length > 3 && token.endsWith('s') && !token.endsWith('ss')) return token.slice(0, -1);
  return null;
}

function resolveFolderIcon(name: string, mode: 'light' | 'dark', expanded: boolean): string {
  const lower = name.trim().toLowerCase();
  const exact = lookupFolderExact(lower, mode, expanded);
  if (exact) return exact;

  // Strip common leading/trailing markers like `.cache`, `_assets`, `01-docs`.
  const stripped = lower
    .replace(/^[._\-\s\d]+/, '')
    .replace(/[._\-\s]+$/, '');
  if (stripped && stripped !== lower) {
    const byStripped = lookupFolderExact(stripped, mode, expanded);
    if (byStripped) return byStripped;
  }

  // Fuzzy guess from meaningful name tokens (preferring the last meaningful noun,
  // e.g. "Wedding Photos" -> "photos", "Client Invoices" -> "invoices").
  const tokens = tokenizeFolderName(name);
  for (let i = tokens.length - 1; i >= 0; i--) {
    const tok = tokens[i]!;
    const hit = lookupFolderExact(tok, mode, expanded);
    if (hit) return hit;
    const sg = singularize(tok);
    if (sg) {
      const sgHit = lookupFolderExact(sg, mode, expanded);
      if (sgHit) return sgHit;
    }
    if (!tok.endsWith('s')) {
      const plHit = lookupFolderExact(`${tok}s`, mode, expanded);
      if (plHit) return plHit;
    }
  }

  return expanded ? map.folderExpanded : map.folder;
}

function resolveFileIcon(name: string, extension: string, mode: 'light' | 'dark'): string {
  const lowerName = name.trim().toLowerCase();

  // 1. Exact filename match (e.g. `package.json`, `Cargo.toml`, `Dockerfile`, `.gitignore`).
  const exactName =
    (mode === 'light' ? map.light.fileNames[lowerName] : undefined) ??
    map.fileNames[lowerName] ??
    EXTRA_FILE_NAMES[lowerName];
  if (exactName) return exactName;

  // 2. Compound extensions from longest to shortest (e.g. `app.test.tsx` -> `test.tsx` -> `tsx`).
  const parts = lowerName.split('.');
  if (parts.length > 1) {
    for (let i = 1; i < parts.length; i++) {
      const ext = parts.slice(i).join('.');
      if (!ext) continue;
      const hit =
        (mode === 'light' ? map.light.fileExtensions[ext] : undefined) ??
        map.fileExtensions[ext] ??
        EXTRA_FILE_EXTENSIONS[ext];
      if (hit) return hit;
    }
  }

  // 3. Explicit `entry.extension` fallback.
  const cleanExt = extension.trim().replace(/^\./, '').toLowerCase();
  if (cleanExt) {
    const hit =
      (mode === 'light' ? map.light.fileExtensions[cleanExt] : undefined) ??
      map.fileExtensions[cleanExt] ??
      EXTRA_FILE_EXTENSIONS[cleanExt];
    if (hit) return hit;
  }

  return map.file;
}

/**
 * Resolves a real icon key from `plugins/file-icons/icons/<key>.svg` for any
 * folder (by exact name, normalized name, or token guess) or file (by exact
 * filename, compound extension, or extension). Returns `null` for virtual drives.
 */
export function resolveIconName(
  entry: Pick<FileEntry, 'name' | 'kind' | 'extension' | 'mimeHint'>,
  options: ResolveIconOptions = {},
): string | null {
  if (entry.kind === 'virtual') return null;
  const mode = options.mode ?? 'dark';
  const expanded = options.expanded ?? false;

  const isFolder =
    entry.kind === 'directory' ||
    entry.kind === 'junction' ||
    (entry.kind === 'symlink' && entry.mimeHint === 'inode/directory');

  if (isFolder) {
    return resolveFolderIcon(entry.name, mode, expanded);
  }
  return resolveFileIcon(entry.name, entry.extension, mode);
}

export function getRawIconMapStats() {
  return {
    fileExtensions: Object.keys(map.fileExtensions).length + Object.keys(EXTRA_FILE_EXTENSIONS).length,
    fileNames: Object.keys(map.fileNames).length + Object.keys(EXTRA_FILE_NAMES).length,
    folderNames: Object.keys(map.folderNames).length + Object.keys(EXTRA_FOLDER_NAMES).length,
  };
}
