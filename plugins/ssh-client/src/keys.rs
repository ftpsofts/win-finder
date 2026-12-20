use crate::types::SshKeyInfo;
use russh::keys::ssh_key::{Algorithm, LineEnding, PrivateKey, PublicKey};
use std::path::Path;

/// Discovers local SSH private keys inside `~/.ssh` and extracts public key metadata/fingerprints.
pub fn discover_local_keys() -> Vec<SshKeyInfo> {
    let Some(home) = dirs::home_dir() else {
        return Vec::new();
    };
    let ssh_dir = home.join(".ssh");
    let Ok(rd) = std::fs::read_dir(&ssh_dir) else {
        return Vec::new();
    };

    let skip_names = [
        "config",
        "known_hosts",
        "known_hosts.old",
        "authorized_keys",
        "environment",
    ];

    let mut keys = Vec::new();
    for entry in rd.filter_map(|e| e.ok()) {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let name = entry.file_name().to_string_lossy().to_string();
        if name.ends_with(".pub") || skip_names.contains(&name.as_str()) {
            continue;
        }
        let Ok(head) = std::fs::read_to_string(&path) else {
            continue;
        };
        if !head.contains("PRIVATE KEY-----") {
            continue;
        }

        let pub_path = Path::new(&format!("{}.pub", path.to_string_lossy())).to_path_buf();
        let (public_path, key_type, fingerprint_sha256, public_key_openssh) =
            if pub_path.exists() {
                if let Ok(pub_text) = std::fs::read_to_string(&pub_path) {
                    let trimmed = pub_text.trim().to_string();
                    if let Ok(pk) = PublicKey::from_openssh(&trimmed) {
                        (
                            Some(pub_path.to_string_lossy().to_string()),
                            pk.algorithm().to_string(),
                            Some(pk.fingerprint(russh::keys::HashAlg::Sha256).to_string()),
                            Some(trimmed),
                        )
                    } else {
                        (
                            Some(pub_path.to_string_lossy().to_string()),
                            trimmed.split_whitespace().next().unwrap_or("unknown").to_string(),
                            None,
                            Some(trimmed),
                        )
                    }
                } else {
                    (None, "unknown".to_string(), None, None)
                }
            } else {
                (None, "private-key".to_string(), None, None)
            };

        keys.push(SshKeyInfo {
            name,
            private_path: path.to_string_lossy().to_string(),
            public_path,
            key_type,
            fingerprint_sha256,
            public_key_openssh,
        });
    }
    keys.sort_by(|a, b| a.name.cmp(&b.name));
    keys
}

/// Generates a new OpenSSH Ed25519 keypair in `~/.ssh/<name>` (with optional passphrase).
pub fn generate_ed25519_keypair(
    name: &str,
    comment: &str,
    passphrase: Option<&str>,
) -> Result<SshKeyInfo, String> {
    let clean_name = name.trim().replace(['/', '\\', ' '], "_");
    if clean_name.is_empty() || clean_name.contains("..") {
        return Err("Invalid key filename".to_string());
    }
    let home = dirs::home_dir().ok_or_else(|| "Home directory not found".to_string())?;
    let ssh_dir = home.join(".ssh");
    std::fs::create_dir_all(&ssh_dir).map_err(|e| format!("Failed to create ~/.ssh: {e}"))?;

    let priv_path = ssh_dir.join(&clean_name);
    let pub_path = ssh_dir.join(format!("{clean_name}.pub"));
    if priv_path.exists() || pub_path.exists() {
        return Err(format!("Key already exists: {}", priv_path.display()));
    }

    let mut rng = rand::rng();
    let mut key = PrivateKey::random(&mut rng, Algorithm::Ed25519)
        .map_err(|e| format!("Key generation failed: {e}"))?;
    if !comment.trim().is_empty() {
        key.set_comment(comment.trim());
    }
    if let Some(pw) = passphrase.filter(|s| !s.is_empty()) {
        key = key
            .encrypt(&mut rng, pw)
            .map_err(|e| format!("Key encryption failed: {e}"))?;
    }

    let priv_pem = key
        .to_openssh(LineEnding::LF)
        .map_err(|e| format!("Failed to encode private key: {e}"))?;
    let pub_str = key
        .public_key()
        .to_openssh()
        .map_err(|e| format!("Failed to encode public key: {e}"))?;

    std::fs::write(&priv_path, priv_pem.as_bytes())
        .map_err(|e| format!("Failed to write private key: {e}"))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(&priv_path, std::fs::Permissions::from_mode(0o600));
    }
    std::fs::write(&pub_path, format!("{pub_str}\n"))
        .map_err(|e| format!("Failed to write public key: {e}"))?;

    Ok(SshKeyInfo {
        name: clean_name,
        private_path: priv_path.to_string_lossy().to_string(),
        public_path: Some(pub_path.to_string_lossy().to_string()),
        key_type: key.public_key().algorithm().to_string(),
        fingerprint_sha256: Some(
            key.public_key()
                .fingerprint(russh::keys::HashAlg::Sha256)
                .to_string(),
        ),
        public_key_openssh: Some(pub_str),
    })
}
