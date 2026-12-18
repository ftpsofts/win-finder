import { describe, expect, it, vi } from 'vitest';
import {
  createCapabilityGuardedContext,
  sanitizePluginAssetPath,
  validatePluginManifest,
  type PluginManifest,
} from './index';
import win32Manifest from '../../../plugins/win32-shell-bridge/manifest.json';

describe('plugin-sdk', () => {
  it('validates the win32-shell-bridge manifest and synthetic UI plugin manifests', () => {
    expect(validatePluginManifest(win32Manifest)).toEqual({ valid: true, errors: [] });
    const uiManifest: PluginManifest = {
      id: 'unit-test-ui-plugin',
      name: 'Unit Test UI Plugin',
      version: '1.0.0',
      apiVersion: '1.0',
      kind: 'ui',
      author: 'Fintech Point Software Solutions',
      entry: 'index.js',
      capabilities: ['fs:read', 'context-menu', 'quicklook'],
    };
    expect(validatePluginManifest(uiManifest)).toEqual({ valid: true, errors: [] });
  });

  it('blocks traversal, backslash, drive letters, and NUL bytes in asset paths', () => {
    expect(sanitizePluginAssetPath('dist/index.js')).toBe('dist/index.js');
    expect(sanitizePluginAssetPath('../secret.js')).toBeNull();
    expect(sanitizePluginAssetPath('a/%2e%2e/b.js')).toBeNull();
    expect(sanitizePluginAssetPath('C:/Windows/win.ini')).toBeNull();
    expect(sanitizePluginAssetPath('a\\b.js')).toBeNull();
    expect(sanitizePluginAssetPath('index.js%00.png')).toBeNull();
  });

  it('enforces capability checks in PluginContext', async () => {
    const notify = vi.fn();
    const readTextFile = vi.fn().mockResolvedValue('ok');
    const stat = vi.fn();
    const setTags = vi.fn();
    const log = vi.fn();

    const ctx = createCapabilityGuardedContext(
      {
        id: 'unit-test-ui-plugin',
        name: 'Unit Test UI Plugin',
        version: '1.0.0',
        apiVersion: '1.0',
        kind: 'ui',
        author: 'Fintech Point Software Solutions',
        entry: 'index.js',
        capabilities: ['fs:read'],
      },
      { notify, readTextFile, stat, setTags, log },
    );

    await expect(ctx.readTextFile('a.txt')).resolves.toBe('ok');
    expect(() => ctx.notify({ title: 'x', body: 'y', level: 'info' })).toThrow(/lacks required capability/);
    expect(() => ctx.setTags(['a'], ['red'])).toThrow(/lacks required capability/);
  });
});
