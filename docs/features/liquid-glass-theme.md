# Liquid Glass Theme and Custom Themes

[Back to README](../../README.md)

The default translucent appearance is not hardcoded into WinFinder. It lives inside `themes/macos-liquid-finder` as a standalone theme package, and the core UI reads only `--wf-*` design tokens.

```mermaid
flowchart LR
    Theme["themes/macos-liquid-finder<br/>theme.json + styles.css"]
    SDK["packages/theme-sdk<br/>validator + token loader"]
    Core["apps/winfinder-core<br/>uses only --wf-* tokens"]
    OS["Platform backdrop<br/>Win 11 Acrylic · Win 10 blur · Linux CSS"]

    Theme --> SDK --> Core --> OS
```

## What You Get Out of the Box

- **Light, dark, and system modes** switch cleanly without restarting.
- **Native window backdrops:** Windows 11 uses DWM Acrylic, Windows 10 uses a lighter translucent blur to avoid drag lag, and Ubuntu Linux falls back to CSS `backdrop-filter`.
- **Consistent surfaces:** Sidebar, toolbar, tabs, modals, and the floating context menu all pull from the same token set.
- **Reduced motion respected:** If your OS asks for reduced motion, interface animations tone down automatically.
- **Native theme lint guard:** `npm run lint:no-hardcoded-theme` checks `apps/winfinder-core/src` to make sure theme-specific colors and curves never leak into core code.

## Switching Appearance

1. Click the gear icon in the toolbar to open **Settings**.
2. Choose **Light**, **Dark**, or **System** under Appearance.
3. Pick a registered theme under **Theme**.

## Building Your Own Theme

Read [`docs/THEME_SDK.md`](../THEME_SDK.md) for the full token list and validate your manifest against `packages/theme-sdk/schema/theme.v1.json`.

A theme controls:

- Color tokens for light and dark modes (surfaces, borders, text roles, accent, tags).
- Window control position (`left` or `right`) and style (`traffic-lights` or `standard-glyphs`).
- Spacing, corner radii, blur strength, and animation presets.
