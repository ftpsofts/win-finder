use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use sha2::{Digest, Sha256};
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum HostKeyCheck {
    Match,
    Unknown,
    Mismatch { previous_fingerprint: String },
}

pub fn fingerprint_sha256_bytes(key_blob: &[u8]) -> String {
    let hash = Sha256::digest(key_blob);
    let b64 = base64::engine::general_purpose::STANDARD_NO_PAD.encode(hash);
    format!("SHA256:{b64}")
}

pub fn host_entry_label(host: &str, port: u16) -> String {
    if port == 22 {
        host.to_ascii_lowercase()
    } else {
        format!("[{}]:{port}", host.to_ascii_lowercase())
    }
}

pub fn default_known_hosts_path(data_dir: &Path) -> PathBuf {
    data_dir.join("known_hosts")
}

/// Checks a host key against both WinFinder's managed `known_hosts` and the user's `~/.ssh/known_hosts`.
pub fn check_known_host(
    managed_file: &Path,
    host: &str,
    port: u16,
    algorithm: &str,
    key_blob_base64: &str,
) -> HostKeyCheck {
    let target = host_entry_label(host, port);
    let mut files = vec![managed_file.to_path_buf()];
    if let Some(home) = dirs::home_dir() {
        files.push(home.join(".ssh").join("known_hosts"));
    }

    let mut matched_host_other_key: Option<String> = None;

    for file in files {
        let Ok(content) = std::fs::read_to_string(&file) else {
            continue;
        };
        for line in content.lines() {
            let trimmed = line.trim();
            if trimmed.is_empty() || trimmed.starts_with('#') {
                continue;
            }
            let parts: Vec<&str> = trimmed.split_whitespace().collect();
            if parts.len() < 3 {
                continue;
            }
            let hosts_col = parts[0];
            let algo_col = parts[1];
            let key_col = parts[2];

            // Skip hashed OpenSSH |1| entries during exact lookup (cannot invert without salt match).
            let matches_host = hosts_col
                .split(',')
                .any(|h| h.eq_ignore_ascii_case(&target) || (port == 22 && h.eq_ignore_ascii_case(host)));
            if !matches_host {
                continue;
            }

            if key_col == key_blob_base64 && algo_col == algorithm {
                return HostKeyCheck::Match;
            }
            if matched_host_other_key.is_none() {
                let fp = BASE64
                    .decode(key_col)
                    .map(|b| fingerprint_sha256_bytes(&b))
                    .unwrap_or_else(|_| "unknown".to_string());
                matched_host_other_key = Some(fp);
            }
        }
    }

    if let Some(previous_fingerprint) = matched_host_other_key {
        HostKeyCheck::Mismatch {
            previous_fingerprint,
        }
    } else {
        HostKeyCheck::Unknown
    }
}

/// Appends or replaces an entry in WinFinder's managed `known_hosts` file atomically.
pub fn trust_host_key(
    managed_file: &Path,
    host: &str,
    port: u16,
    algorithm: &str,
    key_blob_base64: &str,
) -> Result<(), String> {
    if let Some(parent) = managed_file.parent() {
        std::fs::create_dir_all(parent).map_err(|e| format!("Failed to create dir: {e}"))?;
    }
    let target = host_entry_label(host, port);
    let existing = std::fs::read_to_string(managed_file).unwrap_or_default();
    let mut lines: Vec<String> = existing
        .lines()
        .filter(|line| {
            let parts: Vec<&str> = line.split_whitespace().collect();
            if parts.len() < 3 {
                return true;
            }
            !parts[0].split(',').any(|h| h.eq_ignore_ascii_case(&target))
        })
        .map(|s| s.to_string())
        .collect();
    lines.push(format!("{target} {algorithm} {key_blob_base64}"));

    let tmp = managed_file.with_extension("tmp");
    std::fs::write(&tmp, format!("{}\n", lines.join("\n")))
        .map_err(|e| format!("Failed to write known_hosts: {e}"))?;
    std::fs::rename(&tmp, managed_file)
        .map_err(|e| format!("Failed to commit known_hosts: {e}"))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tofu_match_and_mismatch_detection() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("known_hosts");
        let k1 = BASE64.encode(b"fake-host-key-1");
        let k2 = BASE64.encode(b"fake-host-key-2");

        assert_eq!(
            check_known_host(&file, "example.test", 22, "ssh-ed25519", &k1),
            HostKeyCheck::Unknown
        );
        trust_host_key(&file, "example.test", 22, "ssh-ed25519", &k1).unwrap();
        assert_eq!(
            check_known_host(&file, "example.test", 22, "ssh-ed25519", &k1),
            HostKeyCheck::Match
        );
        assert!(matches!(
            check_known_host(&file, "example.test", 22, "ssh-ed25519", &k2),
            HostKeyCheck::Mismatch { .. }
        ));
        assert_eq!(
            check_known_host(&file, "example.test", 2222, "ssh-ed25519", &k1),
            HostKeyCheck::Unknown
        );
    }
}
