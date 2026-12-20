pub mod client;
pub mod config_import;
pub mod keys;
pub mod known_hosts;
pub mod types;

pub use client::{SshConnectOutcome, SshLogSink, SshProgressSink, SshSessionManager};
pub use config_import::{import_local_ssh_config, parse_ssh_config};
pub use keys::{discover_local_keys, generate_ed25519_keypair};
pub use known_hosts::{check_known_host, fingerprint_sha256_bytes, trust_host_key, HostKeyCheck};
pub use types::{
    format_unix_mode, join_remote_path, normalize_remote_path, sanitize_ssh_log, SshAuthMode,
    SshCommandResult, SshEntry, SshHostKeyInfo, SshKeyInfo, SshLogEvent, SshProfile,
    SshSessionInfo, SshSyncDiffItem, SshSyncKind, SshTransferConflict, SshTransferDirection,
    SshTransferProgress, SshTransferRequest, SshTransferStatus, SshTunnelInfo,
};
