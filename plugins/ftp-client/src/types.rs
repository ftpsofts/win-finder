use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum FtpTlsMode {
    Plain,
    Explicit,
    Implicit,
}

impl Default for FtpTlsMode {
    fn default() -> Self {
        Self::Explicit
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum FtpTransferMode {
    Binary,
    Ascii,
    Auto,
}

impl Default for FtpTransferMode {
    fn default() -> Self {
        Self::Auto
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum FtpDataMode {
    Passive,
    ExtendedPassive,
}

impl Default for FtpDataMode {
    fn default() -> Self {
        Self::ExtendedPassive
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum TransferConflict {
    Overwrite,
    Resume,
    Skip,
    Rename,
}

impl Default for TransferConflict {
    fn default() -> Self {
        Self::Overwrite
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FtpProfile {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub group: String,
    pub host: String,
    pub port: u16,
    pub username: String,
    #[serde(default)]
    pub anonymous: bool,
    #[serde(default)]
    pub tls_mode: FtpTlsMode,
    #[serde(default)]
    pub allow_invalid_cert: bool,
    #[serde(default)]
    pub pinned_cert_sha256: Option<String>,
    #[serde(default)]
    pub data_mode: FtpDataMode,
    #[serde(default)]
    pub transfer_mode: FtpTransferMode,
    #[serde(default = "default_remote_path")]
    pub remote_path: String,
    #[serde(default)]
    pub local_path: String,
    #[serde(default = "default_timeout_secs")]
    pub timeout_secs: u64,
    #[serde(default = "default_max_retries")]
    pub max_retries: u32,
    #[serde(default = "default_true")]
    pub atomic_upload: bool,
    #[serde(default = "default_true")]
    pub utf8: bool,
    #[serde(default)]
    pub bookmarks: Vec<String>,
    #[serde(default)]
    pub notes: String,
    #[serde(default)]
    pub has_saved_password: bool,
}

fn default_remote_path() -> String {
    "/".to_string()
}
fn default_timeout_secs() -> u64 {
    20
}
fn default_max_retries() -> u32 {
    3
}
fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FtpEntry {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub is_symlink: bool,
    pub symlink_target: Option<String>,
    pub size_bytes: u64,
    pub modified_unix_ms: Option<i64>,
    pub permissions_octal: Option<String>,
    pub permissions_text: Option<String>,
    pub owner: Option<String>,
    pub group: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FtpSessionInfo {
    pub session_id: String,
    pub profile_id: String,
    pub profile_name: String,
    pub host: String,
    pub port: u16,
    pub username: String,
    pub tls_mode: FtpTlsMode,
    pub current_dir: String,
    pub server_banner: String,
    pub supports_mlsd: bool,
    pub supports_rest: bool,
    pub supports_chmod: bool,
    pub features: Vec<String>,
    pub cert_sha256: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FtpLogEvent {
    pub session_id: String,
    pub timestamp_ms: i64,
    pub direction: String, // "cmd" | "resp" | "info" | "warn" | "error"
    pub message: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum TransferDirection {
    Upload,
    Download,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum TransferStatus {
    Queued,
    Running,
    Completed,
    Failed,
    Cancelled,
    Skipped,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FtpTransferProgress {
    pub task_id: String,
    pub session_id: String,
    pub direction: TransferDirection,
    pub local_path: String,
    pub remote_path: String,
    pub total_bytes: u64,
    pub transferred_bytes: u64,
    pub speed_bps: u64,
    pub status: TransferStatus,
    pub attempt: u32,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum SyncKind {
    OnlyLocal,
    OnlyRemote,
    SizeMismatch,
    LocalNewer,
    RemoteNewer,
    Same,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FtpSyncDiffItem {
    pub rel_path: String,
    pub kind: SyncKind,
    pub local_path: String,
    pub remote_path: String,
    pub local_size: Option<u64>,
    pub remote_size: Option<u64>,
    pub local_modified_ms: Option<i64>,
    pub remote_modified_ms: Option<i64>,
    pub is_dir: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FtpConnectRequest {
    pub profile: FtpProfile,
    pub password: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FtpTransferRequest {
    pub session_id: String,
    pub task_id: String,
    pub local_path: String,
    pub remote_path: String,
    pub conflict: TransferConflict,
    pub recursive: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FtpRawResult {
    pub code: u32,
    pub body: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FtpProfilesFile {
    pub profiles: Vec<FtpProfile>,
    #[serde(default)]
    pub metadata: HashMap<String, String>,
}

/// Mask sensitive credentials before any command or banner hits logs or UI transcripts.
pub fn sanitize_ftp_log(line: &str) -> String {
    let trimmed = line.trim();
    let upper = trimmed.to_ascii_uppercase();
    if upper.starts_with("PASS ") {
        return "PASS ********".to_string();
    }
    if upper.starts_with("ACCT ") {
        return "ACCT ********".to_string();
    }
    trimmed.to_string()
}

pub fn normalize_remote_path(raw: &str) -> String {
    let replaced = raw.replace('\\', "/");
    let mut parts: Vec<&str> = Vec::new();
    for seg in replaced.split('/') {
        if seg.is_empty() || seg == "." {
            continue;
        }
        if seg == ".." {
            parts.pop();
        } else {
            parts.push(seg);
        }
    }
    if parts.is_empty() {
        "/".to_string()
    } else {
        format!("/{}", parts.join("/"))
    }
}

pub fn join_remote_path(dir: &str, name: &str) -> String {
    let clean = name.trim_matches(|c| c == '/' || c == '\\');
    if clean.is_empty() {
        return normalize_remote_path(dir);
    }
    if dir == "/" || dir.is_empty() {
        normalize_remote_path(&format!("/{clean}"))
    } else {
        normalize_remote_path(&format!("{dir}/{clean}"))
    }
}

pub fn is_ascii_extension(path: &str) -> bool {
    let ext = std::path::Path::new(path)
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();
    matches!(
        ext.as_str(),
        "txt" | "md" | "csv" | "tsv" | "xml" | "html" | "htm" | "css" | "js" | "ts" | "json"
            | "yaml" | "yml" | "toml" | "ini" | "cfg" | "conf" | "log" | "sh" | "bat" | "ps1"
            | "php" | "py" | "rb" | "go" | "rs" | "c" | "h" | "cpp" | "java" | "sql" | "svg"
            | "htaccess" | "env"
    )
}
