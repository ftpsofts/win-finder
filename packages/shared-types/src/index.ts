export type EntryKind = 'file' | 'directory' | 'symlink' | 'junction' | 'virtual';

export type PlatformTier = 'win11' | 'win10' | 'linux';

export type ColorTag = 'red' | 'orange' | 'yellow' | 'green' | 'blue' | 'purple' | 'gray';

export type ViewMode = 'icon' | 'list' | 'column' | 'gallery';

export type SortField = 'name' | 'modified' | 'size' | 'kind';

export type SortDirection = 'asc' | 'desc';

export type KeymapPreset = 'windows' | 'macos';

export type ConflictStrategy = 'replace' | 'skip' | 'keepBoth' | 'ask';

export type TransferKind = 'copy' | 'move' | 'trash' | 'delete' | 'compress' | 'extract';

export type TransferStatus =
  | 'queued'
  | 'running'
  | 'paused'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'awaitingConflict';

export interface FileAttributes {
  hidden: boolean;
  system: boolean;
  readOnly: boolean;
  archive: boolean;
  compressed: boolean;
  encrypted: boolean;
  reparsePoint: boolean;
  symlinkTarget?: string;
  posixMode?: string;
  owner?: string;
}

export interface FileEntry {
  id: string;
  name: string;
  path: string;
  parentPath: string;
  kind: EntryKind;
  extension: string;
  sizeBytes: number;
  createdUnixMs: number | null;
  modifiedUnixMs: number | null;
  accessedUnixMs: number | null;
  attributes: FileAttributes;
  mimeHint: string;
  tags: ColorTag[];
  childCountHint?: number;
}

export interface ReadDirOptions {
  includeHidden: boolean;
  includeSystem: boolean;
  requestId: number;
  tabId: string;
}

export interface DirListing {
  path: string;
  requestId: number;
  tabId: string;
  entries: FileEntry[];
  totalCount: number;
  providerId: string;
  elapsedMs: number;
}

export interface VolumeInfo {
  id: string;
  name: string;
  mountPath: string;
  fileSystem: string;
  kind: 'fixed' | 'removable' | 'network' | 'wsl' | 'optical' | 'unknown';
  totalBytes: number;
  freeBytes: number;
  isReadOnly: boolean;
}

export interface VirtualFolder {
  id: string;
  name: string;
  path: string;
  kind: 'thisPc' | 'recycleBin' | 'desktop' | 'downloads' | 'documents' | 'pictures' | 'home' | 'wsl';
  itemCountHint?: number;
}

export interface ThumbnailPayload {
  path: string;
  sizePx: number;
  mimeType: string;
  dataBase64: string;
  fromCache: boolean;
}

export interface AclEntry {
  principal: string;
  rights: string;
  accessType: 'allow' | 'deny';
  inherited: boolean;
}

export interface AclSummary {
  path: string;
  owner: string;
  inherited: boolean;
  summaryText: string;
  entries: AclEntry[];
}

export interface NativeMenuItem {
  id: string;
  verb: string;
  label: string;
  enabled: boolean;
  separator: boolean;
}

export interface ProviderCapabilities {
  shellThumbnails: boolean;
  nativeContextMenu: boolean;
  recycleBin: boolean;
  ntfsAcl: boolean;
  wslDiscovery: boolean;
  propertiesDialog: boolean;
  namedPipe: boolean;
}

export type FsErrorCode =
  | 'notFound'
  | 'alreadyExists'
  | 'accessDenied'
  | 'cancelled'
  | 'invalidPath'
  | 'notSupportedOnPlatform'
  | 'ioError'
  | 'sidecarUnavailable'
  | 'conflict';

export interface FsError {
  code: FsErrorCode;
  message: string;
  path?: string;
  uacRecommended?: boolean;
  restarting?: boolean;
  source?: string;
  destination?: string;
  feature?: string;
  platform?: string;
}

export interface FsChangeEvent {
  path: string;
  kinds: Array<'created' | 'modified' | 'removed' | 'renamed'>;
  affectedPaths: string[];
}

export interface ZipEntryInfo {
  name: string;
  sizeBytes: number;
  compressedBytes: number;
  isDir: boolean;
  encrypted?: boolean;
  method?: string;
  crc32?: number;
  modified?: string;
}

export interface ZipInspectResult {
  path: string;
  comment: string;
  entryCount: number;
  totalUncompressed: number;
  totalCompressed: number;
  hasEncrypted: boolean;
  entries: ZipEntryInfo[];
}

export type ZipMethod = 'store' | 'deflate' | 'bzip2' | 'zstd';

export interface ZipCompressOptions {
  outputZip: string;
  method: ZipMethod;
  level: number;
  password?: string;
  includeRootFolder: boolean;
  excludePatterns: string[];
  comment?: string;
}

export interface ZipExtractOptions {
  destDir: string;
  password?: string;
  selectedEntries?: string[];
  strategy: ConflictStrategy;
  preservePaths: boolean;
}

export interface ZipExtractReport {
  extractedCount: number;
  skippedCount: number;
  renamedCount: number;
  destDir: string;
}

export interface ZipTestFailure {
  name: string;
  error: string;
}

export interface ZipTestReport {
  totalEntries: number;
  okCount: number;
  failedEntries: ZipTestFailure[];
}

export interface PdfInfo {
  path: string;
  encrypted: boolean;
  version: string;
  pageCount?: number;
}

export interface PdfEncryptOptions {
  path: string;
  outputPath?: string;
  currentPassword?: string;
  userPassword: string;
  ownerPassword?: string;
  allowPrint: boolean;
  allowCopy: boolean;
  allowModify: boolean;
  allowAnnotate: boolean;
}

export interface TrashResult {
  trashedPaths: string[];
  failed: Array<{ path: string; error: FsError }>;
}

export interface TransferItem {
  id: string;
  kind: TransferKind;
  sources: string[];
  destination: string;
  totalBytes: number;
  transferredBytes: number;
  bytesPerSecond: number;
  status: TransferStatus;
  currentFile: string;
  error?: string;
}

export interface ConflictPrompt {
  id: string;
  sourcePath: string;
  sourceName: string;
  sourceSizeBytes: number;
  sourceModifiedUnixMs: number | null;
  destinationPath: string;
  destinationSizeBytes: number;
  destinationModifiedUnixMs: number | null;
  remainingCount: number;
}

export interface AppSettings {
  activeThemeId: string;
  colorMode: 'system' | 'light' | 'dark';
  keymapPreset: KeymapPreset;
  showHiddenFiles: boolean;
  showSystemFiles: boolean;
  defaultViewMode: ViewMode;
  iconSize: number;
  sidebarWidth: number;
  sidebarVisible: boolean;
  pathBarVisible: boolean;
  statusBarVisible: boolean;
  disabledPluginIds: string[];
}

export interface FavoriteItem {
  id: string;
  label: string;
  path: string;
  iconHint: string;
}

export interface MetadataStore {
  tagsByPath: Record<string, ColorTag[]>;
  favorites: FavoriteItem[];
  recentPaths: string[];
  columnWidths: Record<string, number>;
}

export interface SystemInfo {
  appVersion: string;
  tauriVersion: string;
  platformTier: PlatformTier;
  osName: string;
  arch: string;
  providerId: string;
  providerCapabilities: ProviderCapabilities;
  homePath: string;
}

export interface SidecarStatusEvent {
  pluginId: string;
  state: 'starting' | 'ready' | 'restarting' | 'circuit-open' | 'stopped';
  restartCount: number;
  lastError?: string;
}

export const COLOR_TAGS: readonly ColorTag[] = [
  'red',
  'orange',
  'yellow',
  'green',
  'blue',
  'purple',
  'gray',
] as const;

export const DEFAULT_APP_SETTINGS: AppSettings = {
  activeThemeId: 'macos-liquid-finder',
  colorMode: 'system',
  keymapPreset: 'windows',
  showHiddenFiles: false,
  showSystemFiles: false,
  defaultViewMode: 'list',
  iconSize: 84,
  sidebarWidth: 224,
  sidebarVisible: true,
  pathBarVisible: true,
  statusBarVisible: true,
  disabledPluginIds: [],
};

export const REPO_METADATA = {
  productName: 'WinFinder',
  publisher: 'Fintech Point Software Solutions',
  license: 'Apache-2.0',
  version: '0.1.3',
  githubUrl: 'https://github.com/fintechpoint/winfinder',
  forgejoUrl: 'https://git.ftpsofts.com/fintechpoint/winfinder',
  websiteUrl: 'https://ftpsofts.com',
  sponsorUrl: 'https://github.com/sponsors/fintechpoint',
} as const;
