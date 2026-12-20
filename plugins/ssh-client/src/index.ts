import type { PluginManifest, WinFinderPlugin } from '@winfinder/plugin-sdk';
import manifestJson from '../manifest.json';

export const sshClientManifest = manifestJson as PluginManifest;

export interface SshPluginHandlers {
  onOpenPanel?: (options?: { tab?: 'hosts' | 'browser' | 'terminal' | 'tunnels' | 'keys'; localPaths?: string[] }) => void;
}

let handlers: SshPluginHandlers = {};

export function registerSshPluginHandlers(next: SshPluginHandlers) {
  handlers = next;
}

export const sshClientPlugin: WinFinderPlugin = {
  onLoad(ctx) {
    ctx.log('info', 'SSH / SFTP plugin loaded');
  },
  getContextMenuItems(entries) {
    if (entries.length === 0) return [];
    const items = [
      {
        id: 'ssh.upload-selected',
        label: 'Upload via SSH / SFTP…',
      },
    ];
    if (entries.length === 1) {
      items.push({
        id: 'ssh.open-terminal',
        label: 'Open SSH Terminal',
      });
    }
    return items;
  },
  onCommand(commandId, entries, ctx) {
    if (commandId === 'ssh.upload-selected') {
      const paths = entries.map((e) => e.path);
      if (handlers.onOpenPanel) {
        handlers.onOpenPanel({ tab: 'browser', localPaths: paths });
      } else {
        ctx.notify({
          title: 'SSH / SFTP',
          body: 'Open the SSH panel from the sidebar to upload selected items.',
          level: 'info',
        });
      }
    } else if (commandId === 'ssh.open-terminal') {
      if (handlers.onOpenPanel) {
        handlers.onOpenPanel({ tab: 'terminal' });
      } else {
        ctx.notify({
          title: 'SSH Terminal',
          body: 'Open the SSH panel from the sidebar to run remote commands.',
          level: 'info',
        });
      }
    }
  },
};
