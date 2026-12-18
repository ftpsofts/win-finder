import { describe, expect, it, vi } from 'vitest';
import {
  createCapabilityGuardedContext,
  sanitizePluginAssetPath,
  validatePluginManifest,
  type PluginManifest,
} from './index';
import sampleManifest from '../../../plugins/sample-hello-plugin/manifest.json';
import win32Manifest from '../../../plugins/win32-shell-bridge/manifest.json';

describe('plugin-sdk', () => {
  it('validates both reference plugin manifests', () => {
    expect(validatePluginManifest(sampleManifest)).toEqual({ valid: true, errors: [] });
    expect(validatePluginManifest(win32Manifest)).toEqual({ valid: true, errors: [] });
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
        ...(sampleManifest as PluginManifest),
        capabilities: ['fs:read'],
      },
      { notify, readTextFile, stat, setTags, log },
    );

    await expect(ctx.readTextFile('a.txt')).resolves.toBe('ok');
    expect(() => ctx.notify({ title: 'x', body: 'y', level: 'info' })).toThrow(/lacks required capability/);
    expect(() => ctx.setTags(['a'], ['red'])).toThrow(/lacks required capability/);
  });
});
