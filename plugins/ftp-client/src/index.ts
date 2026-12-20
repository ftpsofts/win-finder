import type { PluginManifest, WinFinderPlugin } from '@winfinder/plugin-sdk';
import manifestJson from '../manifest.json';

export const ftpClientManifest = manifestJson as PluginManifest;

export interface FtpPluginHandlers {
  onOpenPanel?: (initialLocalPaths?: string[]) => void;
}

let handlers: FtpPluginHandlers = {};

export function registerFtpPluginHandlers(next: FtpPluginHandlers) {
  handlers = next;
}

export const ftpClientPlugin: WinFinderPlugin = {
  onLoad(ctx) {
    ctx.log('info', 'FTP / FTPS plugin loaded');
  },
  getContextMenuItems(entries) {
    if (entries.length === 0) return [];
    return [
      {
        id: 'ftp.upload-selected',
        label: 'Upload via FTP / FTPS…',
      },
    ];
  },
  onCommand(commandId, entries, ctx) {
    if (commandId === 'ftp.upload-selected') {
      const paths = entries.map((e) => e.path);
      if (handlers.onOpenPanel) {
        handlers.onOpenPanel(paths);
      } else {
        ctx.notify({
          title: 'FTP / FTPS',
          body: 'Open the FTP panel from the sidebar to upload selected items.',
          level: 'info',
        });
      }
    }
  },
};
