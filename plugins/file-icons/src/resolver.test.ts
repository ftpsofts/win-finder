import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { validatePluginManifest } from '@winfinder/plugin-sdk';
import manifest from '../manifest.json';
import rawMap from '../data/icon-map.json';
import { EXTRA_FILE_EXTENSIONS, EXTRA_FILE_NAMES, EXTRA_FOLDER_NAMES } from './aliases';
import { resolveIconName } from './resolver';

const ICONS_DIR = path.resolve(__dirname, '../icons');
const AVAILABLE_ICONS = new Set(
  fs
    .readdirSync(ICONS_DIR)
    .filter((f) => f.endsWith('.svg'))
    .map((f) => f.slice(0, -4)),
);

const file = (name: string, ext = '') => ({
  name,
  kind: 'file' as const,
  extension: ext || (name.includes('.') ? name.split('.').pop() ?? '' : ''),
  mimeHint: 'application/octet-stream',
});

const dir = (name: string) => ({
  name,
  kind: 'directory' as const,
  extension: '',
  mimeHint: 'inode/directory',
});

describe('file-icons plugin', () => {
  it('has a valid WinFinder plugin manifest', () => {
    expect(validatePluginManifest(manifest)).toEqual({ valid: true, errors: [] });
  });

  it('bundles a huge verified collection of real SVG icons', () => {
    expect(AVAILABLE_ICONS.size).toBeGreaterThanOrEqual(1200);

    const missing: string[] = [];
    const checkRecord = (label: string, rec: Record<string, string>) => {
      for (const [key, icon] of Object.entries(rec)) {
        if (!AVAILABLE_ICONS.has(icon)) missing.push(`${label}:${key}->${icon}`);
      }
    };

    checkRecord('extraExt', EXTRA_FILE_EXTENSIONS);
    checkRecord('extraFile', EXTRA_FILE_NAMES);
    checkRecord('extraFolder', EXTRA_FOLDER_NAMES);
    checkRecord('ext', rawMap.fileExtensions);
    checkRecord('file', rawMap.fileNames);
    checkRecord('folder', rawMap.folderNames);
    checkRecord('folderExpanded', rawMap.folderNamesExpanded);
    expect(missing).toEqual([]);
  });

  it('resolves real icons for code, docs, archives, media, binaries, and exact filenames', () => {
    expect(resolveIconName(file('app.ts'))).toBe('typescript');
    expect(resolveIconName(file('Widget.tsx'))).toBe('react_ts');
    expect(resolveIconName(file('Widget.test.tsx'))).toBe('test-jsx');
    expect(resolveIconName(file('types.d.ts'))).toBe('typescript-def');
    expect(resolveIconName(file('main.rs'))).toBe('rust');
    expect(resolveIconName(file('script.py'))).toBe('python');
    expect(resolveIconName(file('server.go'))).toBe('go');
    expect(resolveIconName(file('Cargo.toml'))).toBe('toml');
    expect(resolveIconName(file('Cargo.toml'), { mode: 'light' })).toBe('toml_light');
    expect(resolveIconName(file('package.json'))).toBe('nodejs');
    expect(resolveIconName(file('Dockerfile'))).toBe('docker');
    expect(resolveIconName(file('.gitignore'))).toBe('git');
    expect(resolveIconName(file('README.md'))).toBe('readme');
    expect(resolveIconName(file('report.pdf'))).toBe('pdf');
    expect(resolveIconName(file('budget.xlsx'))).toBe('table');
    expect(resolveIconName(file('letter.docx'))).toBe('word');
    expect(resolveIconName(file('deck.pptx'))).toBe('powerpoint');
    expect(resolveIconName(file('backup.zip'))).toBe('zip');
    expect(resolveIconName(file('backup.7z'))).toBe('zip');
    expect(resolveIconName(file('data.tar.gz'))).toBe('zip');
    expect(resolveIconName(file('photo.png'))).toBe('image');
    expect(resolveIconName(file('clip.mp4'))).toBe('video');
    expect(resolveIconName(file('song.flac'))).toBe('audio');
    expect(resolveIconName(file('setup.exe'))).toBe('exe');
    expect(resolveIconName(file('installer.msi'))).toBe('exe');
    expect(resolveIconName(file('notes.wfnote'))).toBe('markdown');
    expect(resolveIconName(file('model.gguf'))).toBe('onnx');
    expect(resolveIconName(file('unknown.xyz123'))).toBe('file');
  });

  it('resolves exact and guessed icons for known and human-named folders', () => {
    expect(resolveIconName(dir('src'))).toBe('folder-src');
    expect(resolveIconName(dir('components'))).toBe('folder-components');
    expect(resolveIconName(dir('node_modules'))).toBe('folder-node');
    expect(resolveIconName(dir('.git'))).toBe('folder-git');
    expect(resolveIconName(dir('Downloads'))).toBe('folder-download');
    expect(resolveIconName(dir('Desktop'))).toBe('folder-desktop');
    expect(resolveIconName(dir('Documents'))).toBe('folder-docs');
    expect(resolveIconName(dir('Pictures'))).toBe('folder-images');
    expect(resolveIconName(dir('Music'))).toBe('folder-audio');
    expect(resolveIconName(dir('Videos'))).toBe('folder-video');
    expect(resolveIconName(dir('OneDrive'))).toBe('folder-shared');
    expect(resolveIconName(dir('Screenshots'))).toBe('folder-images');
    expect(resolveIconName(dir('Backups'))).toBe('folder-backup');
    // Smart token guessing on natural-language folder names:
    expect(resolveIconName(dir('Wedding Photos 2026'))).toBe('folder-images');
    expect(resolveIconName(dir('Family Vacation Videos'))).toBe('folder-video');
    expect(resolveIconName(dir('Client Invoices'))).toBe('folder-pdf');
    expect(resolveIconName(dir('Game Saves'))).toBe('folder-console');
    expect(resolveIconName(dir('01-docs'))).toBe('folder-docs');
    expect(resolveIconName(dir('zzzz-unmatched-name'))).toBe('folder');
  });

  it('supports light mode overrides and returns null for virtual drives', () => {
    expect(resolveIconName({ name: 'This PC', kind: 'virtual', extension: '', mimeHint: 'inode/directory' })).toBeNull();
    const dark = resolveIconName(file('Cargo.toml'), { mode: 'dark' });
    const light = resolveIconName(file('Cargo.toml'), { mode: 'light' });
    expect(dark).toBeTruthy();
    expect(light).toBeTruthy();
  });
});
