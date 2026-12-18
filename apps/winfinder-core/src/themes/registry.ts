import {
  applyThemeToDocument,
  validateThemeManifest,
  type ColorMode,
  type ThemeManifest,
} from '@winfinder/theme-sdk';
import type { PlatformTier } from '@winfinder/shared-types';
import macosThemeJson from '@themes/macos-liquid-finder/theme.json';
import minimalThemeJson from '@themes/minimal-test-theme/theme.json';
import '@themes/macos-liquid-finder/styles.css';
import '@themes/minimal-test-theme/styles.css';

const RAW_THEMES: unknown[] = [macosThemeJson, minimalThemeJson];

export function loadRegisteredThemes(): ThemeManifest[] {
  const valid: ThemeManifest[] = [];
  for (const raw of RAW_THEMES) {
    const check = validateThemeManifest(raw);
    if (check.valid) {
      valid.push(raw as ThemeManifest);
    }
  }
  return valid;
}

export function resolveColorMode(
  setting: 'system' | 'light' | 'dark',
  theme: ThemeManifest,
): ColorMode {
  if (setting === 'light' || setting === 'dark') return setting;
  const target = theme.defaultMode && theme.defaultMode !== 'system' ? theme.defaultMode : null;
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return target ?? 'dark';
}

export function applyActiveTheme(
  theme: ThemeManifest,
  mode: ColorMode,
  platformTier: PlatformTier,
  focused: boolean,
  maximized: boolean,
): void {
  const prefersReduced =
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false;
  applyThemeToDocument(document.documentElement, theme, mode, {
    platformTier,
    focused,
    maximized,
    prefersReducedMotion: prefersReduced,
  });
}
