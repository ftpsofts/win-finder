export type ControlsPosition = 'left' | 'right';
export type ControlsStyle = 'traffic-lights' | 'standard-glyphs' | 'minimal-dots';
export type ToolbarStyle = 'unified' | 'compact' | 'classic';
export type VibrancyPreference = 'mica' | 'acrylic' | 'css-only';
export type AnimationPreset = 'tahoe-spring' | 'crisp' | 'reduced' | 'none';
export type TabBarStyle = 'integrated-pills' | 'top-strip' | 'minimal';
export type Density = 'comfortable' | 'compact';
export type ColorMode = 'light' | 'dark';

export type WfTokenMap = Record<`--wf-${string}`, string>;

export interface ThemeLayoutFlags {
  controlsPosition: ControlsPosition;
  controlsStyle?: ControlsStyle;
  toolbarStyle: ToolbarStyle;
  windowCornerRadius: string;
  backdropBlur: string;
  vibrancyPreference?: VibrancyPreference;
  animationPreset: AnimationPreset;
  sidebarDefaultWidth?: number;
  tabBarStyle?: TabBarStyle;
  density?: Density;
  showPathBarDefault?: boolean;
  showStatusBarDefault?: boolean;
}

export interface ThemeAnimations {
  preset: AnimationPreset;
  durationFastMs: number;
  durationNormalMs: number;
  easingStandard: string;
  springStiffness?: number;
  springDamping?: number;
  springMass?: number;
}

export interface ThemeWindowControls {
  closeColor?: string;
  minimizeColor?: string;
  maximizeColor?: string;
  inactiveColor?: string;
  sizePx?: number;
  gapPx?: number;
}

export interface ThemeManifest {
  id: string;
  name: string;
  version: string;
  apiVersion: '1.0';
  author: string;
  description?: string;
  homepage?: string;
  license?: string;
  supportsModes?: ColorMode[];
  defaultMode?: ColorMode | 'system';
  layout: ThemeLayoutFlags;
  animations: ThemeAnimations;
  tokens: {
    light: WfTokenMap;
    dark: WfTokenMap;
  };
  windowControls?: ThemeWindowControls;
  stylesheets?: string[];
}

export interface ThemeValidationResult {
  valid: boolean;
  errors: string[];
}

export interface ResolvedAnimationConfig {
  preset: AnimationPreset;
  durationFastMs: number;
  durationNormalMs: number;
  easingStandard: string;
  spring: { stiffness: number; damping: number; mass: number };
}

export const REQUIRED_THEME_TOKENS: readonly `--wf-${string}`[] = [
  '--wf-bg-window',
  '--wf-bg-sidebar',
  '--wf-bg-toolbar',
  '--wf-bg-content',
  '--wf-bg-surface',
  '--wf-bg-elevated',
  '--wf-bg-tab-active',
  '--wf-bg-tab-hover',
  '--wf-bg-hover',
  '--wf-bg-active',
  '--wf-bg-selection',
  '--wf-bg-selection-inactive',
  '--wf-glass-specular',
  '--wf-glass-sheen',
  '--wf-glass-saturate',
  '--wf-border-window',
  '--wf-border-specular',
  '--wf-border-subtle',
  '--wf-border-strong',
  '--wf-focus-ring',
  '--wf-text-primary',
  '--wf-text-secondary',
  '--wf-text-muted',
  '--wf-text-on-accent',
  '--wf-icon-primary',
  '--wf-icon-secondary',
  '--wf-icon-folder',
  '--wf-accent',
  '--wf-accent-hover',
  '--wf-accent-soft',
  '--wf-danger',
  '--wf-warning',
  '--wf-success',
  '--wf-tag-red',
  '--wf-tag-orange',
  '--wf-tag-yellow',
  '--wf-tag-green',
  '--wf-tag-blue',
  '--wf-tag-purple',
  '--wf-tag-gray',
  '--wf-control-close',
  '--wf-control-minimize',
  '--wf-control-maximize',
  '--wf-control-inactive',
  '--wf-control-glyph',
  '--wf-control-size',
  '--wf-control-gap',
  '--wf-font-sans',
  '--wf-font-mono',
  '--wf-font-size-xs',
  '--wf-font-size-sm',
  '--wf-font-size-md',
  '--wf-font-size-lg',
  '--wf-radius-window',
  '--wf-radius-panel',
  '--wf-radius-control',
  '--wf-radius-item',
  '--wf-radius-pill',
  '--wf-shadow-window',
  '--wf-shadow-popover',
  '--wf-shadow-modal',
  '--wf-blur-backdrop',
  '--wf-blur-popover',
  '--wf-toolbar-height',
  '--wf-pathbar-height',
  '--wf-statusbar-height',
  '--wf-row-height',
] as const;

const ID_RE = /^[a-z0-9][a-z0-9-]{1,63}$/;
const SEMVER_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(-[0-9A-Za-z.-]+)?$/;
const RADIUS_RE = /^\d+(\.\d+)?(px|rem)$/;
const BLUR_RE = /^\d+(\.\d+)?px$/;
const TOKEN_KEY_RE = /^--wf-[a-z0-9-]+$/;

const CONTROLS_POSITIONS = new Set<string>(['left', 'right']);
const TOOLBAR_STYLES = new Set<string>(['unified', 'compact', 'classic']);
const ANIM_PRESETS = new Set<string>(['tahoe-spring', 'crisp', 'reduced', 'none']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function validateThemeManifest(input: unknown): ThemeValidationResult {
  const errors: string[] = [];
  if (!isRecord(input)) {
    return { valid: false, errors: ['Theme manifest must be a JSON object'] };
  }

  if (typeof input.id !== 'string' || !ID_RE.test(input.id)) {
    errors.push('id must match ^[a-z0-9][a-z0-9-]{1,63}$');
  }
  if (typeof input.name !== 'string' || input.name.trim().length === 0 || input.name.length > 64) {
    errors.push('name must be a non-empty string up to 64 characters');
  }
  if (typeof input.version !== 'string' || !SEMVER_RE.test(input.version)) {
    errors.push('version must be a valid SemVer string');
  }
  if (input.apiVersion !== '1.0') {
    errors.push('apiVersion must be "1.0"');
  }
  if (typeof input.author !== 'string' || input.author.trim().length === 0) {
    errors.push('author must be a non-empty string');
  }

  if (!isRecord(input.layout)) {
    errors.push('layout object is required');
  } else {
    if (typeof input.layout.controlsPosition !== 'string' || !CONTROLS_POSITIONS.has(input.layout.controlsPosition)) {
      errors.push('layout.controlsPosition must be "left" or "right"');
    }
    if (typeof input.layout.toolbarStyle !== 'string' || !TOOLBAR_STYLES.has(input.layout.toolbarStyle)) {
      errors.push('layout.toolbarStyle must be "unified", "compact", or "classic"');
    }
    if (typeof input.layout.windowCornerRadius !== 'string' || !RADIUS_RE.test(input.layout.windowCornerRadius)) {
      errors.push('layout.windowCornerRadius must be a px or rem length');
    }
    if (typeof input.layout.backdropBlur !== 'string' || !BLUR_RE.test(input.layout.backdropBlur)) {
      errors.push('layout.backdropBlur must be a px length');
    }
    if (typeof input.layout.animationPreset !== 'string' || !ANIM_PRESETS.has(input.layout.animationPreset)) {
      errors.push('layout.animationPreset must be "tahoe-spring", "crisp", "reduced", or "none"');
    }
  }

  if (!isRecord(input.animations)) {
    errors.push('animations object is required');
  } else {
    if (typeof input.animations.preset !== 'string' || !ANIM_PRESETS.has(input.animations.preset)) {
      errors.push('animations.preset is invalid');
    }
    if (typeof input.animations.durationFastMs !== 'number' || input.animations.durationFastMs < 0 || input.animations.durationFastMs > 400) {
      errors.push('animations.durationFastMs must be between 0 and 400');
    }
    if (typeof input.animations.durationNormalMs !== 'number' || input.animations.durationNormalMs < 0 || input.animations.durationNormalMs > 800) {
      errors.push('animations.durationNormalMs must be between 0 and 800');
    }
    if (typeof input.animations.easingStandard !== 'string' || input.animations.easingStandard.trim().length === 0) {
      errors.push('animations.easingStandard must be a non-empty string');
    }
  }

  if (!isRecord(input.tokens)) {
    errors.push('tokens object with light and dark maps is required');
  } else {
    for (const mode of ['light', 'dark'] as const) {
      const map = input.tokens[mode];
      if (!isRecord(map)) {
        errors.push(`tokens.${mode} must be an object`);
        continue;
      }
      for (const [k, v] of Object.entries(map)) {
        if (!TOKEN_KEY_RE.test(k)) {
          errors.push(`tokens.${mode} contains invalid token key "${k}"`);
        }
        if (typeof v !== 'string' || v.trim().length === 0) {
          errors.push(`tokens.${mode}.${k} must be a non-empty string`);
        }
      }
      for (const required of REQUIRED_THEME_TOKENS) {
        if (!(required in map)) {
          errors.push(`tokens.${mode} is missing required token "${required}"`);
        }
      }
    }
  }

  if (input.stylesheets !== undefined) {
    if (!Array.isArray(input.stylesheets)) {
      errors.push('stylesheets must be an array of relative CSS paths');
    } else {
      for (const s of input.stylesheets) {
        if (typeof s !== 'string' || !/^[a-zA-Z0-9._/-]+\.css$/.test(s) || s.includes('..') || s.startsWith('/')) {
          errors.push(`Invalid stylesheet path: "${String(s)}"`);
        }
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

export function resolveAnimationConfig(
  theme: ThemeManifest,
  prefersReducedMotion: boolean,
): ResolvedAnimationConfig {
  if (prefersReducedMotion || theme.animations.preset === 'reduced') {
    return {
      preset: 'reduced',
      durationFastMs: 60,
      durationNormalMs: 100,
      easingStandard: 'linear',
      spring: { stiffness: 700, damping: 55, mass: 0.8 },
    };
  }
  if (theme.animations.preset === 'none') {
    return {
      preset: 'none',
      durationFastMs: 0,
      durationNormalMs: 0,
      easingStandard: 'linear',
      spring: { stiffness: 1000, damping: 100, mass: 0.5 },
    };
  }
  return {
    preset: theme.animations.preset,
    durationFastMs: theme.animations.durationFastMs,
    durationNormalMs: theme.animations.durationNormalMs,
    easingStandard: theme.animations.easingStandard,
    spring: {
      stiffness: theme.animations.springStiffness ?? 420,
      damping: theme.animations.springDamping ?? 34,
      mass: theme.animations.springMass ?? 0.9,
    },
  };
}

const APPLIED_KEYS_ATTR = 'data-wf-applied-tokens';

export function applyThemeToDocument(
  root: HTMLElement,
  theme: ThemeManifest,
  mode: ColorMode,
  options?: {
    platformTier?: 'win11' | 'win10' | 'linux';
    focused?: boolean;
    maximized?: boolean;
    prefersReducedMotion?: boolean;
  },
): void {
  const validation = validateThemeManifest(theme);
  if (!validation.valid) {
    throw new Error(`Cannot apply invalid theme "${theme?.id ?? 'unknown'}": ${validation.errors.join('; ')}`);
  }

  // Remove previously applied custom tokens so themes cannot leak stale variables.
  const prevKeysRaw = root.getAttribute(APPLIED_KEYS_ATTR);
  if (prevKeysRaw) {
    for (const key of prevKeysRaw.split(',')) {
      if (key) root.style.removeProperty(key);
    }
  }

  const tokenMap = theme.tokens[mode];
  const appliedKeys: string[] = [];
  for (const [key, value] of Object.entries(tokenMap)) {
    root.style.setProperty(key, value);
    appliedKeys.push(key);
  }

  const anim = resolveAnimationConfig(theme, options?.prefersReducedMotion ?? false);
  root.style.setProperty('--wf-duration-fast', `${anim.durationFastMs}ms`);
  root.style.setProperty('--wf-duration-normal', `${anim.durationNormalMs}ms`);
  root.style.setProperty('--wf-easing-standard', anim.easingStandard);
  appliedKeys.push('--wf-duration-fast', '--wf-duration-normal', '--wf-easing-standard');

  root.setAttribute(APPLIED_KEYS_ATTR, appliedKeys.join(','));
  root.setAttribute('data-wf-theme', theme.id);
  root.setAttribute('data-wf-mode', mode);
  root.setAttribute('data-wf-controls', theme.layout.controlsPosition);
  root.setAttribute('data-wf-controls-style', theme.layout.controlsStyle ?? 'standard-glyphs');
  root.setAttribute('data-wf-toolbar', theme.layout.toolbarStyle);
  root.setAttribute('data-wf-tabbar', theme.layout.tabBarStyle ?? 'integrated-pills');
  root.setAttribute('data-wf-density', theme.layout.density ?? 'comfortable');
  root.setAttribute('data-wf-animation', anim.preset);
  if (options?.platformTier) {
    root.setAttribute('data-wf-platform', options.platformTier);
  }
  if (options?.focused !== undefined) {
    root.setAttribute('data-wf-focused', String(options.focused));
  }
  if (options?.maximized !== undefined) {
    root.setAttribute('data-wf-maximized', String(options.maximized));
  }
}
