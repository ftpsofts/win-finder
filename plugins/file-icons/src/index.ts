import type { PluginManifest, WinFinderPlugin } from '@winfinder/plugin-sdk';
import type { FileEntry } from '@winfinder/shared-types';
import manifestJson from '../manifest.json';
import { getRawIconMapStats, resolveIconName, type ResolveIconOptions } from './resolver';

// Eagerly register all 1,261 real Material Icon Theme SVGs as asset URLs (offline, zero network).
const SVG_MODULES = import.meta.glob('../icons/*.svg', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;

const ICON_URLS = new Map<string, string>();
for (const [filePath, url] of Object.entries(SVG_MODULES)) {
  const fileName = filePath.split('/').pop();
  if (fileName && fileName.endsWith('.svg')) {
    ICON_URLS.set(fileName.slice(0, -4), url);
  }
}

export const fileIconsManifest = manifestJson as PluginManifest;

export const fileIconsPlugin: WinFinderPlugin = {
  onLoad(ctx) {
    const stats = getIconPackStats();
    ctx.log(
      'info',
      `Loaded ${stats.iconCount} SVG icons (${stats.fileExtensions} extensions, ${stats.fileNames} filenames, ${stats.folderNames} folder rules)`,
    );
  },
};

export function resolveFileIconUrl(
  entry: Pick<FileEntry, 'name' | 'kind' | 'extension' | 'mimeHint'>,
  options?: ResolveIconOptions,
): string | null {
  const key = resolveIconName(entry, options);
  if (!key) return null;
  return ICON_URLS.get(key) ?? null;
}

export function getIconPackStats() {
  return {
    iconCount: ICON_URLS.size,
    ...getRawIconMapStats(),
  };
}

export { resolveIconName, type ResolveIconOptions };
