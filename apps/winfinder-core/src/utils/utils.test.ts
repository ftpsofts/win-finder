import { describe, expect, it } from 'vitest';
import type { FileEntry } from '@winfinder/shared-types';
import {
  computeBatchRename,
  computeWheelIconSize,
  isMediaFile,
  isPathInTrash,
  nextKeepBothName,
  renameSelectionRange,
  sortEntries,
} from './format';
import { matchKeyAction } from './keymap';

function makeFakeEntry(i: number): FileEntry {
  return {
    id: `f-${i}`,
    name: `file-${String(50000 - i).padStart(5, '0')}.txt`,
    path: `C:\\bench\\file-${i}.txt`,
    parentPath: 'C:\\bench',
    kind: i % 50 === 0 ? 'directory' : 'file',
    extension: i % 50 === 0 ? '' : 'txt',
    sizeBytes: (i * 97) % 1_000_000,
    createdUnixMs: 1_700_000_000_000,
    modifiedUnixMs: 1_700_000_000_000 + i,
    accessedUnixMs: 1_700_000_000_000 + i,
    attributes: {
      hidden: false,
      system: false,
      readOnly: false,
      archive: true,
      compressed: false,
      encrypted: false,
      reparsePoint: false,
    },
    mimeHint: 'text/plain',
    tags: [],
  };
}

describe('format & keymap utilities', () => {
  it('computes extension-preserving rename ranges', () => {
    expect(renameSelectionRange('report.final.pdf', false)).toEqual([0, 12]);
    expect(renameSelectionRange('MyFolder', true)).toEqual([0, 8]);
    expect(renameSelectionRange('.gitignore', false)).toEqual([0, 10]);
  });

  it('computes batch rename modes cleanly', () => {
    const sample = [makeFakeEntry(1), makeFakeEntry(2)];
    sample[0]!.name = 'photo_old.png';
    sample[0]!.extension = 'png';
    sample[0]!.kind = 'file';
    sample[1]!.name = 'banner_old.png';
    sample[1]!.extension = 'png';
    sample[1]!.kind = 'file';

    const replaced = computeBatchRename(sample, {
      mode: 'replace',
      findText: '_old',
      replaceText: '_new',
      addText: '',
      addPosition: 'prefix',
      formatTemplate: '',
      startIndex: 1,
    });
    expect(replaced.map((x) => x.nextName)).toEqual(['photo_new.png', 'banner_new.png']);

    const formatted = computeBatchRename(sample, {
      mode: 'format',
      findText: '',
      replaceText: '',
      addText: '',
      addPosition: 'prefix',
      formatTemplate: 'shot-{n}',
      startIndex: 10,
    });
    expect(formatted.map((x) => x.nextName)).toEqual(['shot-010.png', 'shot-011.png']);
  });

  it('generates collision-free keep-both names', () => {
    const existing = new Set(['notes.txt', 'notes (1).txt']);
    expect(nextKeepBothName(existing, 'notes.txt')).toBe('notes (2).txt');
  });

  it('sorts 50,000 synthetic items keeping folders first', () => {
    const items = Array.from({ length: 50_000 }, (_, i) => makeFakeEntry(i));
    const sorted = sortEntries(items, 'name', 'asc');
    expect(sorted.length).toBe(50_000);
    expect(sorted[0]!.kind).toBe('directory');
    expect(sorted[sorted.length - 1]!.kind).toBe('file');
  });

  it('detects paths inside Trash across slashes, casing, and subfolders', () => {
    const vfolders = [{ kind: 'recycleBin', path: 'C:\\Users\\Demo\\AppData\\Local\\Trash\\files\\' }];
    expect(isPathInTrash('c:/users/demo/appdata/local/trash/files', vfolders)).toBe(true);
    expect(isPathInTrash('C:\\Users\\Demo\\AppData\\Local\\Trash\\files\\OldFolder', vfolders)).toBe(true);
    expect(isPathInTrash('C:\\Users\\Demo\\AppData\\Local\\Trash\\files2', vfolders)).toBe(false);
    expect(isPathInTrash('C:\\Users\\Demo\\Desktop', vfolders)).toBe(false);
  });

  it('detects media files for 1-click Quick Look', () => {
    const img = { ...makeFakeEntry(1), extension: 'png', kind: 'file' as const, mimeHint: 'image/png' };
    const vid = { ...makeFakeEntry(2), extension: 'mp4', kind: 'file' as const, mimeHint: 'video/mp4' };
    const aud = { ...makeFakeEntry(3), extension: 'flac', kind: 'file' as const, mimeHint: 'audio/flac' };
    const txt = { ...makeFakeEntry(4), extension: 'txt', kind: 'file' as const, mimeHint: 'text/plain' };
    const dir = { ...makeFakeEntry(5), extension: '', kind: 'directory' as const, mimeHint: 'inode/directory' };
    expect(isMediaFile(img)).toBe(true);
    expect(isMediaFile(vid)).toBe(true);
    expect(isMediaFile(aud)).toBe(true);
    expect(isMediaFile(txt)).toBe(false);
    expect(isMediaFile(dir)).toBe(false);
  });

  it('matches Windows-native vs macOS keymap presets and yields to text inputs', () => {
    const enterWin = new KeyboardEvent('keydown', { key: 'Enter' });
    expect(matchKeyAction(enterWin, 'windows')).toBe('open');
    expect(matchKeyAction(enterWin, 'macos')).toBe('rename');

    const f2Win = new KeyboardEvent('keydown', { key: 'F2' });
    expect(matchKeyAction(f2Win, 'windows')).toBe('rename');

    const cmdO = new KeyboardEvent('keydown', { key: 'o', metaKey: true });
    expect(matchKeyAction(cmdO, 'macos')).toBe('open');

    const input = document.createElement('input');
    const spaceInInput = new KeyboardEvent('keydown', { key: ' ' });
    Object.defineProperty(spaceInInput, 'target', { value: input });
    expect(matchKeyAction(spaceInInput, 'windows')).toBeNull();
  });

  it('scales icon size smoothly across wheel delta modes and clamps bounds', () => {
    expect(computeWheelIconSize(96, -100, 0)).toBe(108);
    expect(computeWheelIconSize(96, 100, 0)).toBe(84);
    expect(computeWheelIconSize(96, -3, 1)).toBeCloseTo(101.76);
    expect(computeWheelIconSize(158, -200, 0)).toBe(160);
    expect(computeWheelIconSize(58, 200, 0)).toBe(56);
  });

  it('maps F5 and Ctrl/Cmd+R to refresh current directory instead of reloading the app', () => {
    expect(matchKeyAction(new KeyboardEvent('keydown', { key: 'F5' }), 'windows')).toBe('refresh');
    expect(matchKeyAction(new KeyboardEvent('keydown', { key: 'F5' }), 'macos')).toBe('refresh');
    expect(matchKeyAction(new KeyboardEvent('keydown', { key: 'r', ctrlKey: true }), 'windows')).toBe('refresh');
    expect(matchKeyAction(new KeyboardEvent('keydown', { key: 'r', metaKey: true }), 'macos')).toBe('refresh');
  });
});
