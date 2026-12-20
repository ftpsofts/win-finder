use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum SshAuthMode {
    Password,
    PrivateKey,
}

impl Default for SshAuthMode {
    fn default() -> Self {
        Self::PrivateKey
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum SshTransferConflict {
    Overwrite,
    Resume,
    Skip,
    Rename,
}

impl Default for SshTransferConflict {
    fn default() -> Self {
        Self::Overwrite
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SshProfile {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub group: String,
    pub host: String,
    #[serde(default = "default_ssh_port")]
    pub port: u16,
    pub username: String,
    #[serde(default)]
    pub auth_mode: SshAuthMode,
    #[serde(default)]
    pub private_key_path: Option<String>,
    #[serde(default = "default_remote_path")]
    pub remote_path: String,
    #[serde(default)]
    pub local_path: String,
    #[serde(default = "default_timeout_secs")]
    pub timeout_secs: u64,
    #[serde(default = "default_keepalive_secs")]
    pub keepalive_secs: u64,
    #[serde(default = "default_max_retries")]
    pub max_retries: u32,
    #[serde(default = "default_true")]
    pub atomic_upload: bool,
    #[serde(default = "default_true")]
    pub strict_host_key: bool,
    #[serde(default)]
    pub verify_sha256: bool,
    #[serde(default)]
    pub bookmarks: Vec<String>,
    #[serde(default)]
    pub notes: String,
}

fn default_ssh_port() -> u16 {
    22
}
fn default_remote_path() -> String {
    "/".to_string()
}
fn default_timeout_secs() -> u64 {
    20
}
fn default_keepalive_secs() -> u64 {
    30
}
fn default_max_retries() -> u32 {
    3
}
fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SshEntry {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub is_symlink: bool,
    pub symlink_target: Option<String>,
    pub size_bytes: u64,
    pub modified_unix_ms: Option<i64>,
    pub permissions_octal: Option<String>,
    pub permissions_text: Option<String>,
    pub uid: Option<u32>,
    pub gid: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SshSessionInfo {
    pub session_id: String,
    pub profile_id: String,
    pub profile_name: String,
    pub host: String,
    pub port: u16,
    pub username: String,
    pub current_dir: String,
    pub home_dir: String,
    pub host_key_fingerprint: String,
    pub host_key_algorithm: String,
    pub auth_used: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SshHostKeyInfo {
    pub host: String,
    pub port: u16,
    pub algorithm: String,
    pub fingerprint_sha256: String,
    pub public_key_base64: String,
    pub status: String, // "unknown" | "mismatch"
    pub previous_fingerprint: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SshCommandResult {
    pub command: String,
    pub exit_code: Option<i32>,
    pub stdout: String,
    pub stderr: String,
    pub duration_ms: u64,
    pub timed_out: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SshTunnelInfo {
    pub tunnel_id: String,
    pub session_id: String,
    pub local_host: String,
    pub local_port: u16,
    pub remote_host: String,
    pub remote_port: u16,
    pub active_connections: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SshKeyInfo {
    pub name: String,
    pub private_path: String,
    pub public_path: Option<String>,
    pub key_type: String,
    pub fingerprint_sha256: Option<String>,
    pub public_key_openssh: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SshLogEvent {
    pub session_id: String,
    pub timestamp_ms: i64,
    pub direction: String,
    pub message: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum SshTransferDirection {
    Upload,
    Download,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum SshTransferStatus {
    Running,
    Completed,
    Failed,
    Cancelled,
    Skipped,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SshTransferProgress {
    pub task_id: String,
    pub session_id: String,
    pub direction: SshTransferDirection,
    pub local_path: String,
    pub remote_path: String,
    pub total_bytes: u64,
    pub transferred_bytes: u64,
    pub speed_bps: u64,
    pub status: SshTransferStatus,
    pub attempt: u32,
    pub sha256_verified: Option<bool>,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum SshSyncKind {
    OnlyLocal,
    OnlyRemote,
    SizeMismatch,
    LocalNewer,
    RemoteNewer,
    Same,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SshSyncDiffItem {
    pub rel_path: String,
    pub kind: SshSyncKind,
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
pub struct SshTransferRequest {
    pub session_id: String,
    pub task_id: String,
    pub local_path: String,
    pub remote_path: String,
    pub conflict: SshTransferConflict,
    pub recursive: bool,
    #[serde(default)]
    pub verify_sha256: bool,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SshProfilesFile {
    pub profiles: Vec<SshProfile>,
    #[serde(default)]
    pub metadata: HashMap<String, String>,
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

pub fn format_unix_mode(mode: u32) -> (String, String) {
    let perm = mode & 0o7777;
    let lead = match mode & 0o170000 {
        0o040000 => 'd',
        0o120000 => 'l',
        _ => '-',
    };
    let bit = |mask: u32, ch: char| if perm & mask != 0 { ch } else { '-' };
    let text = format!(
        "{}{}{}{}{}{}{}{}{}{}",
        lead,
        bit(0o400, 'r'),
        bit(0o200, 'w'),
        bit(0o100, 'x'),
        bit(0o040, 'r'),
        bit(0o020, 'w'),
        bit(0o010, 'x'),
        bit(0o004, 'r'),
        bit(0o002, 'w'),
        bit(0o001, 'x'),
    );
    (format!("{perm:04o}"), text)
}

pub fn sanitize_ssh_log(msg: &str) -> String {
    let lower = msg.to_ascii_lowercase();
    if lower.contains("passphrase") || lower.contains("password:") {
        return "[redacted sensitive prompt]".to_string();
    }
    msg.trim().to_string()
}
