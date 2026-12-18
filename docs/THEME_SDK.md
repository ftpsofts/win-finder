# WinFinder — Theme SDK Specification

> **Status:** LOCKED (Phase 1)  
> **Package:** `@winfinder/theme-sdk` (`packages/theme-sdk`)  
> **Rule:** `apps/winfinder-core` MUST contain zero hardcoded theme styling. Every visual token, layout flag, and animation curve comes from `theme.json` + `--wf-*` CSS variables.

---

## 1. Theme Package Layout

```text
themes/<theme-id>/
├── theme.json          # Required: manifest, layout flags, animation preset, token maps
├── styles.css          # Optional: theme-scoped CSS (only selectors under [data-wf-theme="<id>"])
├── icons/              # Optional: custom SVG icons for sidebar/toolbar/window controls
└── preview.png         # Optional: theme picker thumbnail
```

---

## 2. `theme.json` JSON Schema (Draft 2020-12)

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://ftpsofts.com/schemas/winfinder/theme.v1.json",
  "title": "WinFinder Theme Manifest",
  "type": "object",
  "additionalProperties": false,
  "required": ["id", "name", "version", "apiVersion", "author", "layout", "tokens", "animations"],
  "properties": {
    "id": {
      "type": "string",
      "pattern": "^[a-z0-9][a-z0-9-]{1,63}$",
      "description": "Unique kebab-case identifier."
    },
    "name": { "type": "string", "minLength": 1, "maxLength": 64 },
    "version": {
      "type": "string",
      "pattern": "^(0|[1-9]\\d*)\\.(0|[1-9]\\d*)\\.(0|[1-9]\\d*)(-[0-9A-Za-z.-]+)?$"
    },
    "apiVersion": { "const": "1.0" },
    "author": { "type": "string", "minLength": 1, "maxLength": 128 },
    "description": { "type": "string", "maxLength": 512 },
    "homepage": { "type": "string", "format": "uri" },
    "license": { "type": "string", "default": "Apache-2.0" },
    "supportsModes": {
      "type": "array",
      "items": { "enum": ["light", "dark"] },
      "minItems": 1,
      "uniqueItems": true,
      "default": ["light", "dark"]
    },
    "defaultMode": { "enum": ["light", "dark", "system"], "default": "system" },
    "layout": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "controlsPosition",
        "toolbarStyle",
        "windowCornerRadius",
        "backdropBlur",
        "animationPreset"
      ],
      "properties": {
        "controlsPosition": { "enum": ["left", "right"] },
        "controlsStyle": { "enum": ["traffic-lights", "standard-glyphs", "minimal-dots"], "default": "standard-glyphs" },
        "toolbarStyle": { "enum": ["unified", "compact", "classic"], "default": "unified" },
        "windowCornerRadius": { "type": "string", "pattern": "^\\d+(\\.\\d+)?(px|rem)$" },
        "backdropBlur": { "type": "string", "pattern": "^\\d+(\\.\\d+)?px$" },
        "vibrancyPreference": { "enum": ["mica", "acrylic", "css-only"], "default": "mica" },
        "animationPreset": { "enum": ["tahoe-spring", "crisp", "reduced", "none"] },
        "sidebarDefaultWidth": { "type": "integer", "minimum": 160, "maximum": 420, "default": 224 },
        "tabBarStyle": { "enum": ["integrated-pills", "top-strip", "minimal"], "default": "integrated-pills" },
        "density": { "enum": ["comfortable", "compact"], "default": "comfortable" },
        "showPathBarDefault": { "type": "boolean", "default": true },
        "showStatusBarDefault": { "type": "boolean", "default": true }
      }
    },
    "animations": {
      "type": "object",
      "additionalProperties": false,
      "required": ["preset", "durationFastMs", "durationNormalMs", "easingStandard"],
      "properties": {
        "preset": { "enum": ["tahoe-spring", "crisp", "reduced", "none"] },
        "durationFastMs": { "type": "integer", "minimum": 0, "maximum": 400 },
        "durationNormalMs": { "type": "integer", "minimum": 0, "maximum": 800 },
        "easingStandard": { "type": "string", "minLength": 1 },
        "springStiffness": { "type": "number", "minimum": 50, "maximum": 1000 },
        "springDamping": { "type": "number", "minimum": 5, "maximum": 100 },
        "springMass": { "type": "number", "minimum": 0.2, "maximum": 3 }
      }
    },
    "tokens": {
      "type": "object",
      "additionalProperties": false,
      "required": ["light", "dark"],
      "properties": {
        "light": { "$ref": "#/$defs/tokenMap" },
        "dark": { "$ref": "#/$defs/tokenMap" }
      }
    },
    "windowControls": {
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "closeColor": { "type": "string" },
        "minimizeColor": { "type": "string" },
        "maximizeColor": { "type": "string" },
        "inactiveColor": { "type": "string" },
        "sizePx": { "type": "integer", "minimum": 10, "maximum": 36 },
        "gapPx": { "type": "integer", "minimum": 0, "maximum": 20 }
      }
    },
    "stylesheets": {
      "type": "array",
      "items": { "type": "string", "pattern": "^[a-zA-Z0-9._/-]+\\.css$" },
      "default": []
    }
  },
  "$defs": {
    "tokenMap": {
      "type": "object",
      "patternProperties": {
        "^--wf-[a-z0-9-]+$": { "type": "string", "minLength": 1 }
      },
      "additionalProperties": false
    }
  }
}
```

---

## 3. Complete `--wf-*` CSS Token Contract

Every theme MUST provide values for all required tokens in both `light` and `dark` maps (or the theme validator rejects it and falls back cleanly to the last valid theme).

### 3.1 Surfaces & Glass Layers
| Token | Purpose |
|---|---|
| `--wf-bg-window` | Root translucent window background |
| `--wf-bg-sidebar` | Translucent sidebar fill |
| `--wf-bg-toolbar` | Unified/compact toolbar fill |
| `--wf-bg-content` | Primary file view canvas background |
| `--wf-bg-surface` | Cards, panels, preview inspector |
| `--wf-bg-elevated` | Modals, Quick Look, popovers, context menus |
| `--wf-bg-tab-active` | Active tab pill/strip fill |
| `--wf-bg-tab-hover` | Hovered tab fill |
| `--wf-bg-hover` | Interactive item hover tint |
| `--wf-bg-active` | Pressed/active control tint |
| `--wf-bg-selection` | Selected file row/icon fill |
| `--wf-bg-selection-inactive` | Selected item fill when window is unfocused |
| `--wf-glass-specular` | Specular top/inner highlight gradient for Liquid Glass |
| `--wf-glass-sheen` | Subtle radial/linear glass sheen overlay |
| `--wf-glass-saturate` | Backdrop saturation factor (e.g., `180%`) |

### 3.2 Borders & Dividers
| Token | Purpose |
|---|---|
| `--wf-border-window` | Outer frameless window hairline border |
| `--wf-border-specular` | Inner bright rim border on glass surfaces |
| `--wf-border-subtle` | Row separators, toolbar divider, sidebar edge |
| `--wf-border-strong` | Focused inputs, active modal rim |
| `--wf-focus-ring` | Keyboard focus ring color/outline |

### 3.3 Text & Icons
| Token | Purpose |
|---|---|
| `--wf-text-primary` | Primary labels, file names, headers |
| `--wf-text-secondary` | File sizes, dates, path separators |
| `--wf-text-muted` | Disabled controls, hidden-file subtle text |
| `--wf-text-on-accent` | Text placed over `--wf-accent` |
| `--wf-icon-primary` | Standard toolbar & action icon color |
| `--wf-icon-secondary` | Muted/sidebar category icon color |
| `--wf-icon-folder` | Default folder glyph tint |

### 3.4 Accents, Status & Color Tags
| Token | Purpose |
|---|---|
| `--wf-accent` | Primary accent color |
| `--wf-accent-hover` | Hover shade of primary accent |
| `--wf-accent-soft` | Subtle tinted accent background |
| `--wf-danger` | Destructive action / error color |
| `--wf-warning` | Warning / conflict highlight |
| `--wf-success` | Success / completed transfer indicator |
| `--wf-tag-red`, `--wf-tag-orange`, `--wf-tag-yellow`, `--wf-tag-green`, `--wf-tag-blue`, `--wf-tag-purple`, `--wf-tag-gray` | Finder-style color tag dots |

### 3.5 Window Controls
| Token | Purpose |
|---|---|
| `--wf-control-close` | Close button resting color |
| `--wf-control-minimize` | Minimize button resting color |
| `--wf-control-maximize` | Maximize/zoom button resting color |
| `--wf-control-inactive` | All controls when window is unfocused |
| `--wf-control-glyph` | Hover glyph stroke/fill color |
| `--wf-control-size` | Button size (e.g. `12px`) |
| `--wf-control-gap` | Spacing between control buttons |

### 3.6 Typography, Spacing, Radii & Elevation
| Token | Purpose |
|---|---|
| `--wf-font-sans` | UI font stack |
| `--wf-font-mono` | Code / Quick Look / path editing font stack |
| `--wf-font-size-xs`, `--wf-font-size-sm`, `--wf-font-size-md`, `--wf-font-size-lg` | Type scale |
| `--wf-radius-window` | Outer window corner radius |
| `--wf-radius-panel` | Quick Look / modals / context menus |
| `--wf-radius-control` | Buttons, inputs, search bar |
| `--wf-radius-item` | File rows, icon cards, sidebar items |
| `--wf-radius-pill` | Tabs, tags, badges |
| `--wf-shadow-window` | Outer window drop shadow |
| `--wf-shadow-popover` | Context menu / tooltip elevation |
| `--wf-shadow-modal` | Quick Look / Get Info modal elevation |
| `--wf-blur-backdrop` | Main window blur radius |
| `--wf-blur-popover` | Popover / context menu blur radius |
| `--wf-toolbar-height` | Toolbar height |
| `--wf-pathbar-height` | Path Bar height |
| `--wf-statusbar-height` | Status Bar height |
| `--wf-row-height` | List/Column row height |

---

## 4. Host ↔ Theme DOM Attribute Contract

`winfinder-core` sets the following data attributes on `document.documentElement` (`<html>`):

| Attribute | Possible Values | Description |
|---|---|---|
| `data-wf-theme` | theme `id` | Active theme identifier |
| `data-wf-mode` | `light` \| `dark` | Resolved color mode |
| `data-wf-controls` | `left` \| `right` | Window control alignment |
| `data-wf-controls-style` | `traffic-lights` \| `standard-glyphs` \| `minimal-dots` | Control rendering variant |
| `data-wf-toolbar` | `unified` \| `compact` \| `classic` | Toolbar layout variant |
| `data-wf-tabbar` | `integrated-pills` \| `top-strip` \| `minimal` | Tab bar variant |
| `data-wf-density` | `comfortable` \| `compact` | View spacing density |
| `data-wf-animation` | `tahoe-spring` \| `crisp` \| `reduced` \| `none` | Active motion preset |
| `data-wf-platform` | `win11` \| `win10` \| `linux` | Detected OS chrome tier |
| `data-wf-focused` | `true` \| `false` | Window focus state (greys inactive traffic lights) |
| `data-wf-maximized` | `true` \| `false` | Suppresses rounded corners / outer border when maximized |

---

## 5. Animation Curve Presets

| Preset | Duration (Fast / Normal) | Easing / Spring | Use Case |
|---|---|---|---|
| `tahoe-spring` | `140ms` / `280ms` | Spring `{ stiffness: 420, damping: 34, mass: 0.9 }`, cubic `cubic-bezier(0.22, 1, 0.36, 1)` | Default for `macos-liquid-finder` (Quick Look pop, tab transitions, sidebar collapse) |
| `crisp` | `90ms` / `160ms` | Cubic `cubic-bezier(0.2, 0, 0, 1)` | Minimal / high-efficiency themes |
| `reduced` | `60ms` / `100ms` | Linear opacity fade only | Accessibility / `prefers-reduced-motion` |
| `none` | `0ms` / `0ms` | Instant state swap | Zero-motion mode / deterministic tests |

> **Accessibility Guarantee:** Whenever `window.matchMedia('(prefers-reduced-motion: reduce)').matches` is `true`, the host automatically overrides motion parameters to `reduced` regardless of the theme's declared preset.

---

## 6. Live Hot-Swap & Validation Rules

1. Theme switching validates `theme.json` against the JSON Schema using `validateThemeManifest()` before applying.
2. All `--wf-*` tokens are updated atomically on `:root`, stylesheets are swapped cleanly (`data-wf-theme-stylesheet`), and `data-wf-*` attributes update in a single frame.
3. Invalid themes are rejected with a structured error toast; the previously active theme remains active with zero visual flicker.
4. No application restart, no lost tabs, no lost selection state.
