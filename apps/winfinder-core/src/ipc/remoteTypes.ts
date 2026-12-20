export type FtpTlsMode = 'plain' | 'explicit' | 'implicit';
export type FtpTransferMode = 'binary' | 'ascii' | 'auto';
export type FtpDataMode = 'passive' | 'extendedPassive';
export type RemoteTransferConflict = 'overwrite' | 'resume' | 'skip' | 'rename';
export type SyncKind = 'onlyLocal' | 'onlyRemote' | 'sizeMismatch' | 'localNewer' | 'remoteNewer' | 'same';

export interface FtpProfile {
  id: string;
  name: string;
  group: string;
  host: string;
  port: number;
  username: string;
  anonymous: boolean;
  tlsMode: FtpTlsMode;
  allowInvalidCert: boolean;
  pinnedCertSha256?: string | null;
  dataMode: FtpDataMode;
  transferMode: FtpTransferMode;
  remotePath: string;
  localPath: string;
  timeoutSecs: number;
  maxRetries: number;
  atomicUpload: boolean;
  utf8: boolean;
  bookmarks: string[];
  notes: string;
  hasSavedPassword?: boolean;
}

export interface FtpEntry {
  name: string;
  path: string;
  isDir: boolean;
  isSymlink: boolean;
  symlinkTarget?: string | null;
  sizeBytes: number;
  modifiedUnixMs?: number | null;
  permissionsOctal?: string | null;
  permissionsText?: string | null;
  owner?: string | null;
  group?: string | null;
}

export interface FtpSessionInfo {
  sessionId: string;
  profileId: string;
  profileName: string;
  host: string;
  port: number;
  username: string;
  tlsMode: FtpTlsMode;
  currentDir: string;
  serverBanner: string;
  supportsMlsd: boolean;
  supportsRest: boolean;
  supportsChmod: boolean;
  features: string[];
  certSha256?: string | null;
}

export interface RemoteLogEvent {
  sessionId: string;
  timestampMs: number;
  direction: string;
  message: string;
}

export interface RemoteTransferProgress {
  taskId: string;
  sessionId: string;
  direction: 'upload' | 'download';
  localPath: string;
  remotePath: string;
  totalBytes: number;
  transferredBytes: number;
  speedBps: number;
  status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled' | 'skipped';
  attempt: number;
  sha256Verified?: boolean | null;
  error?: string | null;
}

export interface RemoteSyncDiffItem {
  relPath: string;
  kind: SyncKind;
  localPath: string;
  remotePath: string;
  localSize?: number | null;
  remoteSize?: number | null;
  localModifiedMs?: number | null;
  remoteModifiedMs?: number | null;
  isDir: boolean;
}

export interface FtpRawResult {
  code: number;
  body: string;
}

export type SshAuthMode = 'password' | 'privateKey';

export interface SshProfile {
  id: string;
  name: string;
  group: string;
  host: string;
  port: number;
  username: string;
  authMode: SshAuthMode;
  privateKeyPath?: string | null;
  remotePath: string;
  localPath: string;
  timeoutSecs: number;
  keepaliveSecs: number;
  maxRetries: number;
  atomicUpload: boolean;
  strictHostKey: boolean;
  verifySha256: boolean;
  bookmarks: string[];
  notes: string;
}

export interface SshEntry {
  name: string;
  path: string;
  isDir: boolean;
  isSymlink: boolean;
  symlinkTarget?: string | null;
  sizeBytes: number;
  modifiedUnixMs?: number | null;
  permissionsOctal?: string | null;
  permissionsText?: string | null;
  uid?: number | null;
  gid?: number | null;
}

export interface SshSessionInfo {
  sessionId: string;
  profileId: string;
  profileName: string;
  host: string;
  port: number;
  username: string;
  currentDir: string;
  homeDir: string;
  hostKeyFingerprint: string;
  hostKeyAlgorithm: string;
  authUsed: string;
}

export interface SshHostKeyInfo {
  host: string;
  port: number;
  algorithm: string;
  fingerprintSha256: string;
  publicKeyBase64: string;
  status: 'unknown' | 'mismatch';
  previousFingerprint?: string | null;
}

export type SshConnectOutcome =
  | { connected: SshSessionInfo }
  | { hostKeyVerificationRequired: SshHostKeyInfo };

export interface SshCommandResult {
  command: string;
  exitCode?: number | null;
  stdout: string;
  stderr: string;
  durationMs: number;
  timedOut: boolean;
}

export interface SshTunnelInfo {
  tunnelId: string;
  sessionId: string;
  localHost: string;
  localPort: number;
  remoteHost: string;
  remotePort: number;
  activeConnections: number;
}

export interface SshKeyInfo {
  name: string;
  privatePath: string;
  publicPath?: string | null;
  keyType: string;
  fingerprintSha256?: string | null;
  publicKeyOpenssh?: string | null;
}
