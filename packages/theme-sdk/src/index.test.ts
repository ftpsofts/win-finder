import { describe, expect, it } from 'vitest';
import {
  applyThemeToDocument,
  resolveAnimationConfig,
  validateThemeManifest,
  type ThemeManifest,
} from './index';
import macosTheme from '../../../themes/macos-liquid-finder/theme.json';
import minimalTheme from '../../../themes/minimal-test-theme/theme.json';

describe('theme-sdk', () => {
  it('validates both bundled themes cleanly', () => {
    expect(validateThemeManifest(macosTheme)).toEqual({ valid: true, errors: [] });
    expect(validateThemeManifest(minimalTheme)).toEqual({ valid: true, errors: [] });
  });

  it('rejects manifests with invalid id or missing required tokens', () => {
    const bad = { id: 'BAD ID', name: 'x', version: '1.0.0', apiVersion: '1.0', author: 'a', layout: {}, animations: {}, tokens: { light: {}, dark: {} } };
    const res = validateThemeManifest(bad);
    expect(res.valid).toBe(false);
    expect(res.errors.length).toBeGreaterThan(3);
  });

  it('applies tokens and flips data attributes atomically during hot-swap', () => {
    const root = document.createElement('div');
    applyThemeToDocument(root, macosTheme as ThemeManifest, 'dark', {
      platformTier: 'win11',
      focused: true,
      maximized: false,
    });
    expect(root.getAttribute('data-wf-theme')).toBe('macos-liquid-finder');
    expect(root.getAttribute('data-wf-controls')).toBe('left');
    expect(root.getAttribute('data-wf-controls-style')).toBe('traffic-lights');
    expect(root.style.getPropertyValue('--wf-accent')).toBe('#0A84FF');

    applyThemeToDocument(root, minimalTheme as ThemeManifest, 'light', {
      platformTier: 'win10',
      focused: false,
      maximized: true,
    });
    expect(root.getAttribute('data-wf-theme')).toBe('minimal-test-theme');
    expect(root.getAttribute('data-wf-controls')).toBe('right');
    expect(root.getAttribute('data-wf-focused')).toBe('false');
    expect(root.style.getPropertyValue('--wf-accent')).toBe('#0D9488');
  });

  it('overrides animation preset when prefers-reduced-motion is enabled', () => {
    const anim = resolveAnimationConfig(macosTheme as ThemeManifest, true);
    expect(anim.preset).toBe('reduced');
    expect(anim.durationNormalMs).toBeLessThanOrEqual(100);
  });
});
