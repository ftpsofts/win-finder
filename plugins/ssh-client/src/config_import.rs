use crate::types::{SshAuthMode, SshProfile};
use std::path::Path;

/// Parses an OpenSSH `~/.ssh/config` file into `SshProfile` entries (skipping wildcard hosts).
pub fn parse_ssh_config(content: &str, home_dir: Option<&Path>) -> Vec<SshProfile> {
    let mut profiles = Vec::new();
    let mut current: Option<(Vec<String>, SshProfile)> = None;

    let flush = |cur: Option<(Vec<String>, SshProfile)>, out: &mut Vec<SshProfile>| {
        if let Some((aliases, p)) = cur {
            for alias in aliases {
                if alias.contains('*') || alias.contains('?') || alias.starts_with('!') {
                    continue;
                }
                let mut cloned = p.clone();
                cloned.id = format!("sshcfg-{}", alias.to_ascii_lowercase().replace(' ', "-"));
                cloned.name = alias.clone();
                if cloned.host.is_empty() {
                    cloned.host = alias;
                }
                out.push(cloned);
            }
        }
    };

    for raw_line in content.lines() {
        let line = raw_line.split('#').next().unwrap_or("").trim();
        if line.is_empty() {
            continue;
        }
        let Some((key, val)) = line
            .split_once(char::is_whitespace)
            .or_else(|| line.split_once('='))
        else {
            continue;
        };
        let key_lc = key.trim().to_ascii_lowercase();
        let val = val.trim().trim_matches('"');

        if key_lc == "host" {
            flush(current.take(), &mut profiles);
            let aliases: Vec<String> = val.split_whitespace().map(|s| s.to_string()).collect();
            current = Some((
                aliases,
                SshProfile {
                    id: String::new(),
                    name: String::new(),
                    group: "SSH Config".to_string(),
                    host: String::new(),
                    port: 22,
                    username: String::new(),
                    auth_mode: SshAuthMode::PrivateKey,
                    private_key_path: None,
                    remote_path: "/".to_string(),
                    local_path: String::new(),
                    timeout_secs: 20,
                    keepalive_secs: 30,
                    max_retries: 3,
                    atomic_upload: true,
                    strict_host_key: true,
                    verify_sha256: false,
                    bookmarks: Vec::new(),
                    notes: String::new(),
                },
            ));
            continue;
        }

        if let Some((_, ref mut p)) = current {
            match key_lc.as_str() {
                "hostname" => p.host = val.to_string(),
                "user" => p.username = val.to_string(),
                "port" => {
                    if let Ok(port) = val.parse::<u16>() {
                        p.port = port;
                    }
                }
                "identityfile" => {
                    let expanded = if let (Some(rest), Some(home)) = (val.strip_prefix("~/"), home_dir) {
                        home.join(rest).to_string_lossy().to_string()
                    } else {
                        val.to_string()
                    };
                    p.private_key_path = Some(expanded);
                    p.auth_mode = SshAuthMode::PrivateKey;
                }
                "proxyjump" => {
                    p.notes = format!("ProxyJump: {val}");
                }
                _ => {}
            }
        }
    }
    flush(current.take(), &mut profiles);
    profiles
}

pub fn import_local_ssh_config() -> Vec<SshProfile> {
    let Some(home) = dirs::home_dir() else {
        return Vec::new();
    };
    let path = home.join(".ssh").join("config");
    let Ok(content) = std::fs::read_to_string(&path) else {
        return Vec::new();
    };
    parse_ssh_config(&content, Some(&home))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_ssh_config_entries_and_skips_wildcards() {
        let cfg = r#"
Host *
    ServerAliveInterval 60

Host prod-web
    HostName 10.0.0.12
    User deploy
    Port 2222
    IdentityFile ~/.ssh/id_ed25519
"#;
        let out = parse_ssh_config(cfg, Some(Path::new("/home/dev")));
        assert_eq!(out.len(), 1);
        assert_eq!(out[0].name, "prod-web");
        assert_eq!(out[0].host, "10.0.0.12");
        assert_eq!(out[0].username, "deploy");
        assert_eq!(out[0].port, 2222);
        assert!(out[0].private_key_path.as_deref().unwrap().contains("id_ed25519"));
    }
}
