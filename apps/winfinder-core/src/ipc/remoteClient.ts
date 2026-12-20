import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { isTauriRuntime } from './client';
import type {
  FtpEntry,
  FtpProfile,
  FtpRawResult,
  FtpSessionInfo,
  RemoteLogEvent,
  RemoteSyncDiffItem,
  RemoteTransferConflict,
  RemoteTransferProgress,
  SshCommandResult,
  SshConnectOutcome,
  SshEntry,
  SshKeyInfo,
  SshProfile,
  SshTunnelInfo,
} from './remoteTypes';

function requireTauri(): void {
  if (!isTauriRuntime()) {
    throw new Error('Remote FTP/SSH connections require the WinFinder desktop runtime.');
  }
}

export const ftpApi = {
  async listProfiles(): Promise<FtpProfile[]> {
    if (!isTauriRuntime()) return [];
    return invoke<FtpProfile[]>('wf_ftp_list_profiles');
  },
  async saveProfile(profile: FtpProfile): Promise<FtpProfile> {
    requireTauri();
    return invoke<FtpProfile>('wf_ftp_save_profile', { profile });
  },
  async deleteProfile(profileId: string): Promise<void> {
    requireTauri();
    return invoke<void>('wf_ftp_delete_profile', { profileId });
  },
  async connect(profile: FtpProfile, password?: string): Promise<FtpSessionInfo> {
    requireTauri();
    return invoke<FtpSessionInfo>('wf_ftp_connect', { profile, password: password ?? null });
  },
  async disconnect(sessionId: string): Promise<void> {
    if (!isTauriRuntime()) return;
    return invoke<void>('wf_ftp_disconnect', { sessionId });
  },
  async listDir(sessionId: string, path: string): Promise<FtpEntry[]> {
    requireTauri();
    return invoke<FtpEntry[]>('wf_ftp_list_dir', { sessionId, path });
  },
  async mkdir(sessionId: string, path: string): Promise<void> {
    requireTauri();
    return invoke<void>('wf_ftp_mkdir', { sessionId, path });
  },
  async rename(sessionId: string, from: string, to: string): Promise<void> {
    requireTauri();
    return invoke<void>('wf_ftp_rename', { sessionId, from, to });
  },
  async deletePath(sessionId: string, path: string, isDir: boolean): Promise<void> {
    requireTauri();
    return invoke<void>('wf_ftp_delete', { sessionId, path, isDir });
  },
  async chmod(sessionId: string, path: string, octal: string): Promise<void> {
    requireTauri();
    return invoke<void>('wf_ftp_chmod', { sessionId, path, octal });
  },
  async rawCommand(sessionId: string, command: string): Promise<FtpRawResult> {
    requireTauri();
    return invoke<FtpRawResult>('wf_ftp_raw_command', { sessionId, command });
  },
  async readText(sessionId: string, remotePath: string, maxBytes = 256 * 1024): Promise<string> {
    requireTauri();
    return invoke<string>('wf_ftp_read_text', { sessionId, remotePath, maxBytes });
  },
  async writeText(sessionId: string, remotePath: string, content: string): Promise<void> {
    requireTauri();
    return invoke<void>('wf_ftp_write_text', { sessionId, remotePath, content });
  },
  async upload(
    sessionId: string,
    taskId: string,
    localPath: string,
    remotePath: string,
    conflict: RemoteTransferConflict,
    recursive: boolean,
  ): Promise<void> {
    requireTauri();
    return invoke<void>('wf_ftp_upload', {
      sessionId,
      taskId,
      localPath,
      remotePath,
      conflict,
      recursive,
    });
  },
  async download(
    sessionId: string,
    taskId: string,
    localPath: string,
    remotePath: string,
    conflict: RemoteTransferConflict,
    recursive: boolean,
  ): Promise<void> {
    requireTauri();
    return invoke<void>('wf_ftp_download', {
      sessionId,
      taskId,
      localPath,
      remotePath,
      conflict,
      recursive,
    });
  },
  async cancelTransfer(sessionId: string, taskId: string): Promise<void> {
    if (!isTauriRuntime()) return;
    return invoke<void>('wf_ftp_cancel_transfer', { sessionId, taskId });
  },
  async compareDirs(sessionId: string, localDir: string, remoteDir: string): Promise<RemoteSyncDiffItem[]> {
    requireTauri();
    return invoke<RemoteSyncDiffItem[]>('wf_ftp_compare_dirs', { sessionId, localDir, remoteDir });
  },
  async onLog(handler: (ev: RemoteLogEvent) => void): Promise<() => void> {
    if (!isTauriRuntime()) return () => {};
    return listen<RemoteLogEvent>('ftp://log', (e) => handler(e.payload));
  },
  async onProgress(handler: (ev: RemoteTransferProgress) => void): Promise<() => void> {
    if (!isTauriRuntime()) return () => {};
    return listen<RemoteTransferProgress>('ftp://progress', (e) => handler(e.payload));
  },
};

export const sshApi = {
  async listProfiles(): Promise<SshProfile[]> {
    if (!isTauriRuntime()) return [];
    return invoke<SshProfile[]>('wf_ssh_list_profiles');
  },
  async saveProfile(profile: SshProfile): Promise<SshProfile> {
    requireTauri();
    return invoke<SshProfile>('wf_ssh_save_profile', { profile });
  },
  async deleteProfile(profileId: string): Promise<void> {
    requireTauri();
    return invoke<void>('wf_ssh_delete_profile', { profileId });
  },
  async importConfig(): Promise<SshProfile[]> {
    requireTauri();
    return invoke<SshProfile[]>('wf_ssh_import_config');
  },
  async discoverKeys(): Promise<SshKeyInfo[]> {
    if (!isTauriRuntime()) return [];
    return invoke<SshKeyInfo[]>('wf_ssh_discover_keys');
  },
  async generateKey(name: string, comment: string, passphrase?: string): Promise<SshKeyInfo> {
    requireTauri();
    return invoke<SshKeyInfo>('wf_ssh_generate_key', { name, comment, passphrase: passphrase ?? null });
  },
  async trustHostKey(host: string, port: number, algorithm: string, publicKeyBase64: string): Promise<void> {
    requireTauri();
    return invoke<void>('wf_ssh_trust_host_key', { host, port, algorithm, publicKeyBase64 });
  },
  async connect(profile: SshProfile, password?: string, passphrase?: string): Promise<SshConnectOutcome> {
    requireTauri();
    return invoke<SshConnectOutcome>('wf_ssh_connect', {
      profile,
      password: password ?? null,
      passphrase: passphrase ?? null,
    });
  },
  async disconnect(sessionId: string): Promise<void> {
    if (!isTauriRuntime()) return;
    return invoke<void>('wf_ssh_disconnect', { sessionId });
  },
  async listDir(sessionId: string, path: string): Promise<SshEntry[]> {
    requireTauri();
    return invoke<SshEntry[]>('wf_ssh_list_dir', { sessionId, path });
  },
  async mkdir(sessionId: string, path: string): Promise<void> {
    requireTauri();
    return invoke<void>('wf_ssh_mkdir', { sessionId, path });
  },
  async rename(sessionId: string, from: string, to: string): Promise<void> {
    requireTauri();
    return invoke<void>('wf_ssh_rename', { sessionId, from, to });
  },
  async deletePath(sessionId: string, path: string, isDir: boolean): Promise<void> {
    requireTauri();
    return invoke<void>('wf_ssh_delete', { sessionId, path, isDir });
  },
  async chmod(sessionId: string, path: string, octal: string): Promise<void> {
    requireTauri();
    return invoke<void>('wf_ssh_chmod', { sessionId, path, octal });
  },
  async readText(sessionId: string, remotePath: string, maxBytes = 256 * 1024): Promise<string> {
    requireTauri();
    return invoke<string>('wf_ssh_read_text', { sessionId, remotePath, maxBytes });
  },
  async writeText(sessionId: string, remotePath: string, content: string): Promise<void> {
    requireTauri();
    return invoke<void>('wf_ssh_write_text', { sessionId, remotePath, content });
  },
  async upload(
    sessionId: string,
    taskId: string,
    localPath: string,
    remotePath: string,
    conflict: RemoteTransferConflict,
    recursive: boolean,
    verifySha256: boolean,
  ): Promise<void> {
    requireTauri();
    return invoke<void>('wf_ssh_upload', {
      sessionId,
      taskId,
      localPath,
      remotePath,
      conflict,
      recursive,
      verifySha256,
    });
  },
  async download(
    sessionId: string,
    taskId: string,
    localPath: string,
    remotePath: string,
    conflict: RemoteTransferConflict,
    recursive: boolean,
    verifySha256: boolean,
  ): Promise<void> {
    requireTauri();
    return invoke<void>('wf_ssh_download', {
      sessionId,
      taskId,
      localPath,
      remotePath,
      conflict,
      recursive,
      verifySha256,
    });
  },
  async cancelTransfer(sessionId: string, taskId: string): Promise<void> {
    if (!isTauriRuntime()) return;
    return invoke<void>('wf_ssh_cancel_transfer', { sessionId, taskId });
  },
  async exec(sessionId: string, command: string, timeoutSecs = 30): Promise<SshCommandResult> {
    requireTauri();
    return invoke<SshCommandResult>('wf_ssh_exec', { sessionId, command, timeoutSecs });
  },
  async startTunnel(
    sessionId: string,
    localHost: string,
    localPort: number,
    remoteHost: string,
    remotePort: number,
  ): Promise<SshTunnelInfo> {
    requireTauri();
    return invoke<SshTunnelInfo>('wf_ssh_start_tunnel', {
      sessionId,
      localHost,
      localPort,
      remoteHost,
      remotePort,
    });
  },
  async stopTunnel(sessionId: string, tunnelId: string): Promise<void> {
    requireTauri();
    return invoke<void>('wf_ssh_stop_tunnel', { sessionId, tunnelId });
  },
  async listTunnels(sessionId: string): Promise<SshTunnelInfo[]> {
    requireTauri();
    return invoke<SshTunnelInfo[]>('wf_ssh_list_tunnels', { sessionId });
  },
  async compareDirs(sessionId: string, localDir: string, remoteDir: string): Promise<RemoteSyncDiffItem[]> {
    requireTauri();
    return invoke<RemoteSyncDiffItem[]>('wf_ssh_compare_dirs', { sessionId, localDir, remoteDir });
  },
  async onLog(handler: (ev: RemoteLogEvent) => void): Promise<() => void> {
    if (!isTauriRuntime()) return () => {};
    return listen<RemoteLogEvent>('ssh://log', (e) => handler(e.payload));
  },
  async onProgress(handler: (ev: RemoteTransferProgress) => void): Promise<() => void> {
    if (!isTauriRuntime()) return () => {};
    return listen<RemoteTransferProgress>('ssh://progress', (e) => handler(e.payload));
  },
};
