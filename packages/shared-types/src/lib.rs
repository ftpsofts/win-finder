use async_trait::async_trait;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use tokio_util::sync::CancellationToken;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum EntryKind {
    File,
    Directory,
    Symlink,
    Junction,
    Virtual,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum PlatformTier {
    Win11,
    Win10,
    Linux,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ColorTag {
    Red,
    Orange,
    Yellow,
    Green,
    Blue,
    Purple,
    Gray,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ConflictStrategy {
    Replace,
    Skip,
    KeepBoth,
    Ask,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileAttributes {
    pub hidden: bool,
    pub system: bool,
    pub read_only: bool,
    pub archive: bool,
    pub compressed: bool,
    pub encrypted: bool,
    pub reparse_point: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub symlink_target: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub posix_mode: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub owner: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileEntry {
    pub id: String,
    pub name: String,
    pub path: String,
    pub parent_path: String,
    pub kind: EntryKind,
    pub extension: String,
    pub size_bytes: u64,
    pub created_unix_ms: Option<i64>,
    pub modified_unix_ms: Option<i64>,
    pub accessed_unix_ms: Option<i64>,
    pub attributes: FileAttributes,
    pub mime_hint: String,
    pub tags: Vec<ColorTag>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub child_count_hint: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReadDirOptions {
    pub include_hidden: bool,
    pub include_system: bool,
    pub request_id: u64,
    pub tab_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DirListing {
    pub path: String,
    pub request_id: u64,
    pub tab_id: String,
    pub entries: Vec<FileEntry>,
    pub total_count: usize,
    pub provider_id: String,
    pub elapsed_ms: u64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum VolumeKind {
    Fixed,
    Removable,
    Network,
    Wsl,
    Optical,
    Unknown,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VolumeInfo {
    pub id: String,
    pub name: String,
    pub mount_path: String,
    pub file_system: String,
    pub kind: VolumeKind,
    pub total_bytes: u64,
    pub free_bytes: u64,
    pub is_read_only: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum VirtualFolderKind {
    ThisPc,
    RecycleBin,
    Desktop,
    Downloads,
    Documents,
    Pictures,
    Home,
    Wsl,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VirtualFolder {
    pub id: String,
    pub name: String,
    pub path: String,
    pub kind: VirtualFolderKind,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub item_count_hint: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ThumbnailPayload {
    pub path: String,
    pub size_px: u32,
    pub mime_type: String,
    pub data_base64: String,
    pub from_cache: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AclEntry {
    pub principal: String,
    pub rights: String,
    pub access_type: String,
    pub inherited: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AclSummary {
    pub path: String,
    pub owner: String,
    pub inherited: boolean_compat::Bool,
    pub summary_text: String,
    pub entries: Vec<AclEntry>,
}

mod boolean_compat {
    pub type Bool = bool;
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeMenuItem {
    pub id: String,
    pub verb: String,
    pub label: String,
    pub enabled: bool,
    pub separator: bool,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderCapabilities {
    pub shell_thumbnails: bool,
    pub native_context_menu: bool,
    pub recycle_bin: bool,
    pub ntfs_acl: bool,
    pub wsl_discovery: bool,
    pub properties_dialog: bool,
    pub named_pipe: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum FsErrorCode {
    NotFound,
    AlreadyExists,
    AccessDenied,
    Cancelled,
    InvalidPath,
    NotSupportedOnPlatform,
    IoError,
    SidecarUnavailable,
    Conflict,
}

#[derive(Debug, Clone, Serialize, Deserialize, thiserror::Error)]
#[error("{message}")]
#[serde(rename_all = "camelCase")]
pub struct FsError {
    pub code: FsErrorCode,
    pub message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub path: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub uac_recommended: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub restarting: Option<bool>,
    #[serde(rename = "source", skip_serializing_if = "Option::is_none")]
    pub source_path: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub destination: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub feature: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub platform: Option<String>,
}

impl FsError {
    pub fn not_found(path: impl Into<String>) -> Self {
        let p = path.into();
        Self {
            code: FsErrorCode::NotFound,
            message: format!("Path not found: {p}"),
            path: Some(p),
            uac_recommended: None,
            restarting: None,
            source_path: None,
            destination: None,
            feature: None,
            platform: None,
        }
    }

    pub fn already_exists(path: impl Into<String>) -> Self {
        let p = path.into();
        Self {
            code: FsErrorCode::AlreadyExists,
            message: format!("Already exists: {p}"),
            path: Some(p),
            uac_recommended: None,
            restarting: None,
            source_path: None,
            destination: None,
            feature: None,
            platform: None,
        }
    }

    pub fn access_denied(path: impl Into<String>, detail: impl Into<String>, uac: bool) -> Self {
        let p = path.into();
        Self {
            code: FsErrorCode::AccessDenied,
            message: detail.into(),
            path: Some(p),
            uac_recommended: Some(uac),
            restarting: None,
            source_path: None,
            destination: None,
            feature: None,
            platform: None,
        }
    }

    pub fn cancelled() -> Self {
        Self {
            code: FsErrorCode::Cancelled,
            message: "Operation cancelled".to_string(),
            path: None,
            uac_recommended: None,
            restarting: None,
            source_path: None,
            destination: None,
            feature: None,
            platform: None,
        }
    }

    pub fn invalid_path(path: impl Into<String>, reason: impl Into<String>) -> Self {
        let p = path.into();
        let r = reason.into();
        Self {
            code: FsErrorCode::InvalidPath,
            message: format!("Invalid path '{p}': {r}"),
            path: Some(p),
            uac_recommended: None,
            restarting: None,
            source_path: None,
            destination: None,
            feature: None,
            platform: None,
        }
    }

    pub fn not_supported(feature: impl Into<String>) -> Self {
        let f = feature.into();
        let plat = std::env::consts::OS.to_string();
        Self {
            code: FsErrorCode::NotSupportedOnPlatform,
            message: format!("Feature '{f}' is not supported on platform '{plat}'"),
            path: None,
            uac_recommended: None,
            restarting: None,
            source_path: None,
            destination: None,
            feature: Some(f),
            platform: Some(plat),
        }
    }

    pub fn io(path: impl Into<String>, err: impl std::fmt::Display) -> Self {
        let p = path.into();
        Self {
            code: FsErrorCode::IoError,
            message: err.to_string(),
            path: Some(p),
            uac_recommended: None,
            restarting: None,
            source_path: None,
            destination: None,
            feature: None,
            platform: None,
        }
    }

    pub fn sidecar_unavailable(reason: impl Into<String>, restarting: bool) -> Self {
        Self {
            code: FsErrorCode::SidecarUnavailable,
            message: reason.into(),
            path: None,
            uac_recommended: None,
            restarting: Some(restarting),
            source_path: None,
            destination: None,
            feature: None,
            platform: None,
        }
    }

    pub fn conflict(source: impl Into<String>, destination: impl Into<String>) -> Self {
        let s = source.into();
        let d = destination.into();
        Self {
            code: FsErrorCode::Conflict,
            message: format!("Destination already exists: {d}"),
            path: Some(d.clone()),
            uac_recommended: None,
            restarting: None,
            source_path: Some(s),
            destination: Some(d),
            feature: None,
            platform: None,
        }
    }

    pub fn from_io_error(path: impl Into<String>, err: std::io::Error) -> Self {
        let p = path.into();
        match err.kind() {
            std::io::ErrorKind::NotFound => Self::not_found(p),
            std::io::ErrorKind::AlreadyExists => Self::already_exists(p),
            std::io::ErrorKind::PermissionDenied => {
                Self::access_denied(p, err.to_string(), cfg!(windows))
            }
            _ => Self::io(p, err),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FsChangeEvent {
    pub path: String,
    pub kinds: Vec<String>,
    pub affected_paths: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrashResult {
    pub trashed_paths: Vec<String>,
    pub failed: Vec<TrashFailure>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrashFailure {
    pub path: String,
    pub error: FsError,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ZipEntryInfo {
    pub name: String,
    pub size_bytes: u64,
    pub compressed_bytes: u64,
    pub is_dir: bool,
    #[serde(default)]
    pub encrypted: bool,
    #[serde(default)]
    pub method: String,
    #[serde(default)]
    pub crc32: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub modified: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ZipInspectResult {
    pub path: String,
    pub comment: String,
    pub entry_count: usize,
    pub total_uncompressed: u64,
    pub total_compressed: u64,
    pub has_encrypted: bool,
    pub entries: Vec<ZipEntryInfo>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ZipCompressOptions {
    pub output_zip: String,
    /// "store" | "deflate" | "bzip2" | "zstd"
    #[serde(default = "default_zip_method")]
    pub method: String,
    /// 0 (store) .. 9 (maximum)
    #[serde(default = "default_zip_level")]
    pub level: i64,
    #[serde(default)]
    pub password: Option<String>,
    #[serde(default = "default_true")]
    pub include_root_folder: bool,
    #[serde(default)]
    pub exclude_patterns: Vec<String>,
    #[serde(default)]
    pub comment: Option<String>,
}

fn default_zip_method() -> String {
    "deflate".to_string()
}
fn default_zip_level() -> i64 {
    6
}
fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ZipExtractOptions {
    pub dest_dir: String,
    #[serde(default)]
    pub password: Option<String>,
    #[serde(default)]
    pub selected_entries: Option<Vec<String>>,
    #[serde(default = "default_zip_conflict")]
    pub strategy: ConflictStrategy,
    #[serde(default = "default_true")]
    pub preserve_paths: bool,
}

fn default_zip_conflict() -> ConflictStrategy {
    ConflictStrategy::Replace
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ZipExtractReport {
    pub extracted_count: usize,
    pub skipped_count: usize,
    pub renamed_count: usize,
    pub dest_dir: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ZipTestFailure {
    pub name: String,
    pub error: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ZipTestReport {
    pub total_entries: usize,
    pub ok_count: usize,
    pub failed_entries: Vec<ZipTestFailure>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PdfInfo {
    pub path: String,
    pub encrypted: bool,
    pub version: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub page_count: Option<usize>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PdfEncryptOptions {
    pub path: String,
    #[serde(default)]
    pub output_path: Option<String>,
    #[serde(default)]
    pub current_password: Option<String>,
    pub user_password: String,
    #[serde(default)]
    pub owner_password: Option<String>,
    #[serde(default = "default_true")]
    pub allow_print: bool,
    #[serde(default = "default_true")]
    pub allow_copy: bool,
    #[serde(default = "default_true")]
    pub allow_modify: bool,
    #[serde(default = "default_true")]
    pub allow_annotate: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemInfo {
    pub app_version: String,
    pub tauri_version: String,
    pub platform_tier: PlatformTier,
    pub os_name: String,
    pub arch: String,
    pub provider_id: String,
    pub provider_capabilities: ProviderCapabilities,
    pub home_path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SidecarStatusEvent {
    pub plugin_id: String,
    pub state: String,
    pub restart_count: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub last_error: Option<String>,
}

/// JSON-RPC 2.0 request envelope used by native sidecar plugins.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct JsonRpcRequest {
    pub jsonrpc: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub id: Option<u64>,
    pub method: String,
    #[serde(default)]
    pub params: serde_json::Value,
}

/// JSON-RPC 2.0 response envelope returned by native sidecar plugins.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct JsonRpcResponse {
    pub jsonrpc: String,
    pub id: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub result: Option<serde_json::Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<JsonRpcError>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct JsonRpcError {
    pub code: i64,
    pub message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub data: Option<serde_json::Value>,
}

pub const JSONRPC_NOT_SUPPORTED_CODE: i64 = -32010;
pub const JSONRPC_ACCESS_DENIED_CODE: i64 = -32020;
pub const JSONRPC_NOT_FOUND_CODE: i64 = -32030;
pub const JSONRPC_PROTOCOL_VERSION: &str = "1.0";
pub const MAX_SIDECAR_FRAME_BYTES: usize = 16 * 1024 * 1024;

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MetadataStore {
    pub tags_by_path: HashMap<String, Vec<ColorTag>>,
    pub favorites: Vec<FavoriteItem>,
    pub recent_paths: Vec<String>,
    pub column_widths: HashMap<String, u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FavoriteItem {
    pub id: String,
    pub label: String,
    pub path: String,
    pub icon_hint: String,
}

/// Core filesystem provider trait implemented by platform adapters.
#[async_trait]
pub trait FsProvider: Send + Sync {
    fn id(&self) -> &'static str;
    fn capabilities(&self) -> ProviderCapabilities;

    async fn read_dir(
        &self,
        path: &str,
        options: ReadDirOptions,
        cancel: CancellationToken,
    ) -> Result<DirListing, FsError>;

    async fn stat(&self, path: &str) -> Result<FileEntry, FsError>;
    async fn list_volumes(&self) -> Result<Vec<VolumeInfo>, FsError>;
    async fn list_virtual_folders(&self) -> Result<Vec<VirtualFolder>, FsError>;
    async fn get_thumbnail(&self, path: &str, size_px: u32) -> Result<Option<ThumbnailPayload>, FsError>;
    async fn get_native_context_menu(&self, paths: &[String]) -> Result<Vec<NativeMenuItem>, FsError>;
    async fn invoke_native_context_menu(&self, paths: &[String], verb: &str) -> Result<(), FsError>;

    async fn create_dir(&self, path: &str) -> Result<FileEntry, FsError>;
    async fn create_file(&self, path: &str) -> Result<FileEntry, FsError>;
    async fn rename(&self, from: &str, to: &str) -> Result<FileEntry, FsError>;
    async fn copy(&self, from: &str, to: &str, strategy: ConflictStrategy) -> Result<FileEntry, FsError>;
    async fn move_item(&self, from: &str, to: &str, strategy: ConflictStrategy) -> Result<FileEntry, FsError>;
    async fn trash(&self, paths: &[String]) -> Result<TrashResult, FsError>;
    async fn delete_permanent(&self, paths: &[String]) -> Result<(), FsError>;
    async fn restore_from_trash(&self, items: &[String]) -> Result<(), FsError>;
    async fn empty_trash(&self) -> Result<(), FsError>;

    async fn open_default(&self, path: &str) -> Result<(), FsError>;
    async fn show_properties(&self, path: &str) -> Result<(), FsError>;
    async fn get_acl_summary(&self, path: &str) -> Result<AclSummary, FsError>;
}

/// Infer a lightweight MIME hint from a filename extension.
pub fn infer_mime_hint(ext: &str, kind: EntryKind) -> String {
    if matches!(kind, EntryKind::Directory | EntryKind::Junction | EntryKind::Virtual) {
        return "inode/directory".to_string();
    }
    match ext.to_ascii_lowercase().as_str() {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "svg" => "image/svg+xml",
        "bmp" => "image/bmp",
        "ico" => "image/x-icon",
        "mp4" | "m4v" => "video/mp4",
        "webm" => "video/webm",
        "mov" => "video/quicktime",
        "mp3" => "audio/mpeg",
        "wav" => "audio/wav",
        "ogg" => "audio/ogg",
        "flac" => "audio/flac",
        "pdf" => "application/pdf",
        "json" => "application/json",
        "md" | "markdown" => "text/markdown",
        "txt" | "log" | "csv" => "text/plain",
        "html" | "htm" => "text/html",
        "css" => "text/css",
        "js" | "mjs" | "cjs" => "text/javascript",
        "ts" | "tsx" => "text/typescript",
        "jsx" => "text/jsx",
        "rs" => "text/x-rust",
        "py" => "text/x-python",
        "toml" | "yaml" | "yml" | "ini" | "cfg" => "text/x-config",
        "xml" => "application/xml",
        "zip" => "application/zip",
        "tar" => "application/x-tar",
        "gz" => "application/gzip",
        "7z" => "application/x-7z-compressed",
        "exe" | "msi" => "application/x-msdownload",
        _ => "application/octet-stream",
    }
    .to_string()
}

/// Normalize path separators for consistent map/cache lookups.
pub fn normalize_cache_path(path: &str) -> String {
    let normalized = path.replace('\\', "/");
    if cfg!(windows) {
        normalized.to_ascii_lowercase()
    } else {
        normalized
    }
}

/// Compute a collision-free "name (1).ext" destination path.
pub fn next_keep_both_path(dest: &std::path::Path) -> std::path::PathBuf {
    let parent = dest.parent().unwrap_or_else(|| std::path::Path::new("."));
    let stem = dest
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("item");
    let ext = dest.extension().and_then(|e| e.to_str());
    for i in 1..10_000 {
        let candidate_name = match ext {
            Some(e) if !e.is_empty() => format!("{stem} ({i}).{e}"),
            _ => format!("{stem} ({i})"),
        };
        let candidate = parent.join(candidate_name);
        if !candidate.exists() {
            return candidate;
        }
    }
    parent.join(format!("{stem} (copy)"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mime_hint_handles_directories_and_extensions() {
        assert_eq!(infer_mime_hint("", EntryKind::Directory), "inode/directory");
        assert_eq!(infer_mime_hint("RS", EntryKind::File), "text/x-rust");
        assert_eq!(infer_mime_hint("png", EntryKind::File), "image/png");
        assert_eq!(infer_mime_hint("unknownext", EntryKind::File), "application/octet-stream");
    }

    #[test]
    fn fs_error_serializes_camel_case() {
        let err = FsError::access_denied("C:\\System", "denied", true);
        let val = serde_json::to_value(&err).unwrap();
        assert_eq!(val["code"], "accessDenied");
        assert_eq!(val["uacRecommended"], true);
    }

    #[test]
    fn keep_both_path_generates_unique_name() {
        let tmp = std::env::temp_dir().join(format!("wf_kb_{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&tmp);
        std::fs::create_dir_all(&tmp).unwrap();
        let target = tmp.join("report.txt");
        std::fs::write(&target, b"a").unwrap();
        let first = next_keep_both_path(&target);
        assert_eq!(first.file_name().unwrap().to_str().unwrap(), "report (1).txt");
        std::fs::write(&first, b"b").unwrap();
        let second = next_keep_both_path(&target);
        assert_eq!(second.file_name().unwrap().to_str().unwrap(), "report (2).txt");
        let _ = std::fs::remove_dir_all(&tmp);
    }
}
