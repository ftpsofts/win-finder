/// <reference types="vite/client" />

declare module '@plugins/sample-hello-plugin/index.js' {
  import type { WinFinderPlugin } from '@winfinder/plugin-sdk';
  const plugin: WinFinderPlugin;
  export default plugin;
}
