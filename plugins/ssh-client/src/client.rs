use crate::config_import::import_local_ssh_config;
use crate::known_hosts::{
    check_known_host, default_known_hosts_path, fingerprint_sha256_bytes, trust_host_key,
    HostKeyCheck,
};
use crate::types::{
    format_unix_mode, join_remote_path, normalize_remote_path, sanitize_ssh_log, SshAuthMode,
    SshCommandResult, SshEntry, SshHostKeyInfo, SshLogEvent, SshProfile, SshProfilesFile,
    SshSessionInfo, SshSyncDiffItem, SshSyncKind, SshTransferConflict, SshTransferDirection,
    SshTransferProgress, SshTransferRequest, SshTransferStatus, SshTunnelInfo,
};
use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use chrono::Utc;
use russh::client::{self, Handle};
use russh::keys::ssh_key::PublicKey;
use russh::keys::{load_secret_key, PrivateKeyWithHashAlg, PublicKeyOrCertificate};
use russh::{ChannelMsg, Disconnect};
use russh_sftp::client::SftpSession;
use russh_sftp::protocol::{FileAttributes, OpenFlags};
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, HashMap};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};
use tokio::io::{AsyncReadExt, AsyncSeekExt, AsyncWriteExt};
use tokio::net::TcpListener;
use tokio::sync::{Mutex, RwLock};
use tokio_util::sync::CancellationToken;
use walkdir::WalkDir;
use zeroize::Zeroizing;

pub type SshLogSink = Arc<dyn Fn(SshLogEvent) + Send + Sync>;
pub type SshProgressSink = Arc<dyn Fn(SshTransferProgress) + Send + Sync>;

struct VerifyHandler {
    host: String,
    port: u16,
    known_hosts_path: PathBuf,
    strict_host_key: bool,
    seen_key: Arc<Mutex<Option<SshHostKeyInfo>>>,
}

impl client::Handler for VerifyHandler {
    type Error = russh::Error;

    async fn check_server_key(
        &mut self,
        server_public_key: &PublicKeyOrCertificate,
    ) -> Result<bool, Self::Error> {
        let pub_key: PublicKey = match server_public_key {
            PublicKeyOrCertificate::PublicKey { key, .. } => key.clone(),
            PublicKeyOrCertificate::Certificate(cert) => cert.public_key().clone().into(),
        };
        let openssh = pub_key.to_openssh().unwrap_or_default();
        let mut parts = openssh.split_whitespace();
        let algorithm = parts.next().unwrap_or("unknown").to_string();
        let key_blob_b64 = parts.next().unwrap_or("").to_string();
        let raw_bytes = BASE64.decode(&key_blob_b64).unwrap_or_default();
        let fingerprint_sha256 = fingerprint_sha256_bytes(&raw_bytes);

        let check = check_known_host(
            &self.known_hosts_path,
            &self.host,
            self.port,
            &algorithm,
            &key_blob_b64,
        );
        match check {
            HostKeyCheck::Match => {
                *self.seen_key.lock().await = Some(SshHostKeyInfo {
                    host: self.host.clone(),
                    port: self.port,
                    algorithm,
                    fingerprint_sha256,
                    public_key_base64: key_blob_b64,
                    status: "match".to_string(),
                    previous_fingerprint: None,
                });
                Ok(true)
            }
            HostKeyCheck::Unknown => {
                *self.seen_key.lock().await = Some(SshHostKeyInfo {
                    host: self.host.clone(),
                    port: self.port,
                    algorithm: algorithm.clone(),
                    fingerprint_sha256: fingerprint_sha256.clone(),
                    public_key_base64: key_blob_b64.clone(),
                    status: "unknown".to_string(),
                    previous_fingerprint: None,
                });
                if self.strict_host_key {
                    Ok(false)
                } else {
                    let _ = trust_host_key(
                        &self.known_hosts_path,
                        &self.host,
                        self.port,
                        &algorithm,
                        &key_blob_b64,
                    );
                    Ok(true)
                }
            }
            HostKeyCheck::Mismatch {
                previous_fingerprint,
            } => {
                // Hard block on host-key mismatch to protect against MITM attacks.
                *self.seen_key.lock().await = Some(SshHostKeyInfo {
                    host: self.host.clone(),
                    port: self.port,
                    algorithm,
                    fingerprint_sha256,
                    public_key_base64: key_blob_b64,
                    status: "mismatch".to_string(),
                    previous_fingerprint: Some(previous_fingerprint),
                });
                Ok(false)
            }
        }
    }
}

struct TunnelRuntime {
    info: SshTunnelInfo,
    cancel: CancellationToken,
    connections: Arc<AtomicU64>,
}

struct SshSession {
    id: String,
    profile: SshProfile,
    handle: Arc<Mutex<Handle<VerifyHandler>>>,
    sftp: Arc<SftpSession>,
    current_dir: RwLock<String>,
    cancel_tokens: Mutex<HashMap<String, CancellationToken>>,
    tunnels: Mutex<HashMap<String, TunnelRuntime>>,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum SshConnectOutcome {
    Connected(SshSessionInfo),
    HostKeyVerificationRequired(SshHostKeyInfo),
}

pub struct SshSessionManager {
    data_dir: PathBuf,
    profiles: RwLock<Vec<SshProfile>>,
    sessions: RwLock<HashMap<String, Arc<SshSession>>>,
    next_session: AtomicU64,
    next_tunnel: AtomicU64,
    log_sink: RwLock<Option<SshLogSink>>,
    progress_sink: RwLock<Option<SshProgressSink>>,
}

impl SshSessionManager {
    pub fn open(data_dir: PathBuf) -> Self {
        let profiles = Self::load_profiles_from(&data_dir);
        Self {
            data_dir,
            profiles: RwLock::new(profiles),
            sessions: RwLock::new(HashMap::new()),
            next_session: AtomicU64::new(1),
            next_tunnel: AtomicU64::new(1),
            log_sink: RwLock::new(None),
            progress_sink: RwLock::new(None),
        }
    }

    pub async fn set_sinks(&self, log: SshLogSink, progress: SshProgressSink) {
        *self.log_sink.write().await = Some(log);
        *self.progress_sink.write().await = Some(progress);
    }

    fn profiles_path(data_dir: &Path) -> PathBuf {
        data_dir.join("ssh_profiles.json")
    }

    fn load_profiles_from(data_dir: &Path) -> Vec<SshProfile> {
        let Ok(raw) = std::fs::read_to_string(Self::profiles_path(data_dir)) else {
            return Vec::new();
        };
        serde_json::from_str::<SshProfilesFile>(&raw)
            .map(|f| f.profiles)
            .unwrap_or_default()
    }

    fn save_profiles_to(data_dir: &Path, profiles: &[SshProfile]) -> Result<(), String> {
        std::fs::create_dir_all(data_dir).map_err(|e| format!("Failed to create dir: {e}"))?;
        let path = Self::profiles_path(data_dir);
        let tmp = data_dir.join("ssh_profiles.json.tmp");
        let file = SshProfilesFile {
            profiles: profiles.to_vec(),
            metadata: HashMap::new(),
        };
        let json = serde_json::to_vec_pretty(&file).map_err(|e| e.to_string())?;
        std::fs::write(&tmp, json).map_err(|e| format!("Failed to write temp profiles: {e}"))?;
        std::fs::rename(&tmp, &path).map_err(|e| format!("Failed to commit profiles: {e}"))?;
        Ok(())
    }

    async fn emit_log(&self, session_id: &str, direction: &str, msg: impl Into<String>) {
        if let Some(sink) = self.log_sink.read().await.as_ref() {
            sink(SshLogEvent {
                session_id: session_id.to_string(),
                timestamp_ms: Utc::now().timestamp_millis(),
                direction: direction.to_string(),
                message: sanitize_ssh_log(&msg.into()),
            });
        }
    }

    async fn emit_progress(&self, prog: SshTransferProgress) {
        if let Some(sink) = self.progress_sink.read().await.as_ref() {
            sink(prog);
        }
    }

    pub async fn list_profiles(&self) -> Vec<SshProfile> {
        self.profiles.read().await.clone()
    }

    pub async fn save_profile(&self, mut profile: SshProfile) -> Result<SshProfile, String> {
        if profile.host.trim().is_empty() {
            return Err("Host cannot be empty".to_string());
        }
        if profile.port == 0 {
            profile.port = 22;
        }
        if profile.id.trim().is_empty() {
            profile.id = format!("ssh-{}", Utc::now().timestamp_millis());
        }
        profile.host = profile.host.trim().to_string();
        profile.name = if profile.name.trim().is_empty() {
            profile.host.clone()
        } else {
            profile.name.trim().to_string()
        };
        profile.remote_path = normalize_remote_path(&profile.remote_path);
        profile.timeout_secs = profile.timeout_secs.clamp(5, 180);
        profile.keepalive_secs = profile.keepalive_secs.clamp(0, 300);

        let mut list = self.profiles.write().await;
        if let Some(idx) = list.iter().position(|p| p.id == profile.id) {
            list[idx] = profile.clone();
        } else {
            list.push(profile.clone());
        }
        Self::save_profiles_to(&self.data_dir, &list)?;
        Ok(profile)
    }

    pub async fn delete_profile(&self, profile_id: &str) -> Result<(), String> {
        let mut list = self.profiles.write().await;
        list.retain(|p| p.id != profile_id);
        Self::save_profiles_to(&self.data_dir, &list)?;
        Ok(())
    }

    pub async fn import_ssh_config(&self) -> Result<Vec<SshProfile>, String> {
        let discovered = import_local_ssh_config();
        let mut list = self.profiles.write().await;
        let mut added = Vec::new();
        for p in discovered {
            if !list.iter().any(|x| x.id == p.id || (x.host == p.host && x.port == p.port && x.username == p.username)) {
                list.push(p.clone());
                added.push(p);
            }
        }
        if !added.is_empty() {
            Self::save_profiles_to(&self.data_dir, &list)?;
        }
        Ok(list.clone())
    }

    pub fn trust_host_key(
        &self,
        host: &str,
        port: u16,
        algorithm: &str,
        public_key_base64: &str,
    ) -> Result<(), String> {
        let file = default_known_hosts_path(&self.data_dir);
        trust_host_key(&file, host, port, algorithm, public_key_base64)
    }

    pub async fn connect(
        &self,
        profile: SshProfile,
        password: Option<String>,
        passphrase: Option<String>,
    ) -> Result<SshConnectOutcome, String> {
        let session_id = format!("sshsess-{}", self.next_session.fetch_add(1, Ordering::Relaxed));
        let host = profile.host.trim().to_string();
        let port = if profile.port == 0 { 22 } else { profile.port };
        let timeout = Duration::from_secs(profile.timeout_secs.clamp(5, 180));
        let keepalive = if profile.keepalive_secs > 0 {
            Some(Duration::from_secs(profile.keepalive_secs))
        } else {
            None
        };

        self.emit_log(&session_id, "info", format!("Connecting to {host}:{port}…"))
            .await;

        let config = Arc::new(client::Config {
            inactivity_timeout: Some(Duration::from_secs(3600)),
            keepalive_interval: keepalive,
            keepalive_max: 3,
            ..Default::default()
        });

        let seen_key = Arc::new(Mutex::new(None));
        let handler = VerifyHandler {
            host: host.clone(),
            port,
            known_hosts_path: default_known_hosts_path(&self.data_dir),
            strict_host_key: profile.strict_host_key,
            seen_key: seen_key.clone(),
        };

        let connect_res = tokio::time::timeout(
            timeout,
            client::connect(config, (host.as_str(), port), handler),
        )
        .await;

        let mut handle = match connect_res {
            Ok(Ok(h)) => h,
            Ok(Err(e)) => {
                if let Some(info) = seen_key.lock().await.clone() {
                    if info.status == "unknown" || info.status == "mismatch" {
                        return Ok(SshConnectOutcome::HostKeyVerificationRequired(info));
                    }
                }
                return Err(format!("SSH connect failed for {host}:{port}: {e}"));
            }
            Err(_) => {
                return Err(format!("SSH connection timed out after {}s", timeout.as_secs()));
            }
        };

        let key_info = seen_key.lock().await.clone();
        let user = profile.username.trim().to_string();
        let pw = Zeroizing::new(password.unwrap_or_default());
        let pp = Zeroizing::new(passphrase.unwrap_or_default());

        let auth_used = match profile.auth_mode {
            SshAuthMode::PrivateKey => {
                let key_path = profile
                    .private_key_path
                    .as_deref()
                    .filter(|s| !s.trim().is_empty())
                    .ok_or_else(|| "Private key path is required for key authentication".to_string())?;
                let pass_opt = if pp.is_empty() { None } else { Some(pp.as_str()) };
                let priv_key = load_secret_key(key_path, pass_opt)
                    .map_err(|e| format!("Failed to load private key {key_path}: {e}"))?;
                let hash_alg = handle
                    .best_supported_rsa_hash()
                    .await
                    .ok()
                    .flatten()
                    .flatten();
                let auth_res = handle
                    .authenticate_publickey(&user, PrivateKeyWithHashAlg::new(Arc::new(priv_key), hash_alg))
                    .await
                    .map_err(|e| format!("Public key auth failed: {e}"))?;
                if !auth_res.success() {
                    return Err("SSH public key rejected by server".to_string());
                }
                "publickey".to_string()
            }
            SshAuthMode::Password => {
                let auth_res = handle
                    .authenticate_password(&user, pw.as_str())
                    .await
                    .map_err(|e| format!("Password auth failed: {e}"))?;
                if !auth_res.success() {
                    return Err("SSH password rejected by server".to_string());
                }
                "password".to_string()
            }
        };

        self.emit_log(&session_id, "info", format!("Authenticated as {user} ({auth_used})"))
            .await;

        let channel = handle
            .channel_open_session()
            .await
            .map_err(|e| format!("Failed to open SFTP channel: {e}"))?;
        channel
            .request_subsystem(true, "sftp")
            .await
            .map_err(|e| format!("Failed to start SFTP subsystem: {e}"))?;
        let sftp = SftpSession::new(channel.into_stream())
            .await
            .map_err(|e| format!("SFTP init failed: {e}"))?;
        sftp.set_timeout(profile.timeout_secs.clamp(5, 180));
        let sftp = Arc::new(sftp);

        let home_dir = sftp.canonicalize(".").await.unwrap_or_else(|_| "/".to_string());
        let initial_dir = normalize_remote_path(&profile.remote_path);
        let current_dir = if initial_dir != "/" && sftp.try_exists(&initial_dir).await.unwrap_or(false) {
            initial_dir
        } else {
            home_dir.clone()
        };

        let info = SshSessionInfo {
            session_id: session_id.clone(),
            profile_id: profile.id.clone(),
            profile_name: profile.name.clone(),
            host,
            port,
            username: user,
            current_dir: current_dir.clone(),
            home_dir,
            host_key_fingerprint: key_info
                .as_ref()
                .map(|k| k.fingerprint_sha256.clone())
                .unwrap_or_default(),
            host_key_algorithm: key_info
                .as_ref()
                .map(|k| k.algorithm.clone())
                .unwrap_or_default(),
            auth_used,
        };

        let session = Arc::new(SshSession {
            id: session_id.clone(),
            profile,
            handle: Arc::new(Mutex::new(handle)),
            sftp,
            current_dir: RwLock::new(current_dir),
            cancel_tokens: Mutex::new(HashMap::new()),
            tunnels: Mutex::new(HashMap::new()),
        });
        self.sessions.write().await.insert(session_id, session);
        Ok(SshConnectOutcome::Connected(info))
    }

    pub async fn disconnect(&self, session_id: &str) -> Result<(), String> {
        let Some(session) = self.sessions.write().await.remove(session_id) else {
            return Ok(());
        };
        for tok in session.cancel_tokens.lock().await.values() {
            tok.cancel();
        }
        for (_, tun) in session.tunnels.lock().await.drain() {
            tun.cancel.cancel();
        }
        let _ = session.sftp.close().await;
        let _ = session
            .handle
            .lock()
            .await
            .disconnect(Disconnect::ByApplication, "Closed by WinFinder", "en")
            .await;
        self.emit_log(session_id, "info", "Disconnected").await;
        Ok(())
    }

    async fn get_session(&self, session_id: &str) -> Result<Arc<SshSession>, String> {
        self.sessions
            .read()
            .await
            .get(session_id)
            .cloned()
            .ok_or_else(|| "SSH session is not connected".to_string())
    }

    pub async fn list_dir(&self, session_id: &str, path: &str) -> Result<Vec<SshEntry>, String> {
        let session = self.get_session(session_id).await?;
        let norm = normalize_remote_path(path);
        let entries = session
            .sftp
            .read_dir(&norm)
            .await
            .map_err(|e| format!("SFTP readdir failed for {norm}: {e}"))?;

        let mut out = Vec::new();
        for e in entries {
            let name = e.file_name();
            if name == "." || name == ".." {
                continue;
            }
            let full_path = join_remote_path(&norm, &name);
            let meta = e.metadata();
            let is_symlink = meta.is_symlink();
            let is_dir = if is_symlink {
                session
                    .sftp
                    .metadata(&full_path)
                    .await
                    .map(|m| m.is_dir())
                    .unwrap_or(false)
            } else {
                meta.is_dir()
            };
            let symlink_target = if is_symlink {
                session.sftp.read_link(&full_path).await.ok()
            } else {
                None
            };
            let (permissions_octal, permissions_text) = meta
                .permissions
                .map(|m| {
                    let (o, t) = format_unix_mode(m);
                    (Some(o), Some(t))
                })
                .unwrap_or((None, None));
            let modified_unix_ms = meta.mtime.map(|s| (s as i64) * 1000);
            out.push(SshEntry {
                name,
                path: full_path,
                is_dir,
                is_symlink,
                symlink_target,
                size_bytes: if is_dir { 0 } else { meta.size.unwrap_or(0) },
                modified_unix_ms,
                permissions_octal,
                permissions_text,
                uid: meta.uid,
                gid: meta.gid,
            });
        }
        out.sort_by(|a, b| {
            b.is_dir
                .cmp(&a.is_dir)
                .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
        });
        *session.current_dir.write().await = norm;
        Ok(out)
    }

    pub async fn mkdir(&self, session_id: &str, path: &str) -> Result<(), String> {
        let session = self.get_session(session_id).await?;
        let norm = normalize_remote_path(path);
        Self::mkdir_recursive(&session.sftp, &norm).await
    }

    async fn mkdir_recursive(sftp: &SftpSession, path: &str) -> Result<(), String> {
        let norm = normalize_remote_path(path);
        if norm == "/" {
            return Ok(());
        }
        let mut acc = String::new();
        for seg in norm.split('/').filter(|s| !s.is_empty()) {
            acc.push('/');
            acc.push_str(seg);
            if !sftp.try_exists(&acc).await.unwrap_or(false) {
                if let Err(e) = sftp.create_dir(&acc).await {
                    if !sftp.try_exists(&acc).await.unwrap_or(false) {
                        return Err(format!("Failed to create {acc}: {e}"));
                    }
                }
            }
        }
        Ok(())
    }

    pub async fn rename(&self, session_id: &str, from: &str, to: &str) -> Result<(), String> {
        let session = self.get_session(session_id).await?;
        session
            .sftp
            .rename(normalize_remote_path(from), normalize_remote_path(to))
            .await
            .map_err(|e| format!("Rename failed: {e}"))
    }

    pub async fn delete_path(&self, session_id: &str, path: &str, is_dir: bool) -> Result<(), String> {
        let session = self.get_session(session_id).await?;
        let norm = normalize_remote_path(path);
        if !is_dir {
            return session
                .sftp
                .remove_file(&norm)
                .await
                .map_err(|e| format!("Delete failed for {norm}: {e}"));
        }
        let mut stack = vec![(norm, false)];
        while let Some((cur, expanded)) = stack.pop() {
            if expanded {
                session
                    .sftp
                    .remove_dir(&cur)
                    .await
                    .map_err(|e| format!("Failed to remove dir {cur}: {e}"))?;
                continue;
            }
            let children = self.list_dir(session_id, &cur).await?;
            stack.push((cur, true));
            for c in children {
                if c.is_dir && !c.is_symlink {
                    stack.push((c.path, false));
                } else {
                    session
                        .sftp
                        .remove_file(&c.path)
                        .await
                        .map_err(|e| format!("Failed to remove {}: {e}", c.path))?;
                }
            }
        }
        Ok(())
    }

    pub async fn chmod(&self, session_id: &str, path: &str, octal: &str) -> Result<(), String> {
        let session = self.get_session(session_id).await?;
        let clean = octal.trim();
        let mode = u32::from_str_radix(clean, 8)
            .map_err(|_| "Invalid octal permissions (use e.g. 644 or 0755)".to_string())?;
        let norm = normalize_remote_path(path);
        let mut attrs = FileAttributes::empty();
        attrs.permissions = Some(mode & 0o7777);
        session
            .sftp
            .set_metadata(&norm, attrs)
            .await
            .map_err(|e| format!("chmod failed for {norm}: {e}"))
    }

    pub async fn read_text(&self, session_id: &str, remote_path: &str, max_bytes: usize) -> Result<String, String> {
        let session = self.get_session(session_id).await?;
        let norm = normalize_remote_path(remote_path);
        let mut f = session
            .sftp
            .open(&norm)
            .await
            .map_err(|e| format!("Failed to open {norm}: {e}"))?;
        let mut buf = Vec::new();
        let mut chunk = [0u8; 8192];
        loop {
            let n = f.read(&mut chunk).await.map_err(|e| e.to_string())?;
            if n == 0 {
                break;
            }
            let take = n.min(max_bytes.saturating_sub(buf.len()));
            buf.extend_from_slice(&chunk[..take]);
            if buf.len() >= max_bytes {
                break;
            }
        }
        Ok(String::from_utf8_lossy(&buf).to_string())
    }

    pub async fn write_text(&self, session_id: &str, remote_path: &str, content: &str) -> Result<(), String> {
        let session = self.get_session(session_id).await?;
        let norm = normalize_remote_path(remote_path);
        session
            .sftp
            .write(&norm, content.as_bytes())
            .await
            .map_err(|e| format!("Failed to write {norm}: {e}"))
    }

    pub async fn cancel_transfer(&self, session_id: &str, task_id: &str) {
        if let Ok(session) = self.get_session(session_id).await {
            if let Some(tok) = session.cancel_tokens.lock().await.get(task_id) {
                tok.cancel();
            }
        }
    }

    pub async fn upload(&self, req: SshTransferRequest) -> Result<(), String> {
        let session = self.get_session(&req.session_id).await?;
        let local = PathBuf::from(&req.local_path);
        if !local.exists() {
            return Err(format!("Local path not found: {}", local.display()));
        }
        if local.is_dir() && req.recursive {
            for item in WalkDir::new(&local).into_iter().filter_map(|e| e.ok()) {
                let p = item.path();
                let rel = p
                    .strip_prefix(&local)
                    .unwrap_or(p)
                    .to_string_lossy()
                    .replace('\\', "/");
                let rtarget = if rel.is_empty() {
                    normalize_remote_path(&req.remote_path)
                } else {
                    join_remote_path(&req.remote_path, &rel)
                };
                if p.is_dir() {
                    Self::mkdir_recursive(&session.sftp, &rtarget).await?;
                } else {
                    let sub = SshTransferRequest {
                        session_id: req.session_id.clone(),
                        task_id: format!("{}:{}", req.task_id, rel),
                        local_path: p.to_string_lossy().to_string(),
                        remote_path: rtarget,
                        conflict: req.conflict,
                        recursive: false,
                        verify_sha256: req.verify_sha256,
                    };
                    self.upload_single_file(&session, &sub).await?;
                }
            }
            return Ok(());
        }
        self.upload_single_file(&session, &req).await
    }

    async fn upload_single_file(
        &self,
        session: &Arc<SshSession>,
        req: &SshTransferRequest,
    ) -> Result<(), String> {
        let token = CancellationToken::new();
        session
            .cancel_tokens
            .lock()
            .await
            .insert(req.task_id.clone(), token.clone());
        let local_path = PathBuf::from(&req.local_path);
        let total_bytes = tokio::fs::metadata(&local_path)
            .await
            .map_err(|e| e.to_string())?
            .len();

        let mut target_remote = normalize_remote_path(&req.remote_path);
        if let Some((parent, _)) = target_remote.rsplit_once('/') {
            if !parent.is_empty() {
                Self::mkdir_recursive(&session.sftp, parent).await?;
            }
        }

        let existing_size = session
            .sftp
            .metadata(&target_remote)
            .await
            .ok()
            .and_then(|m| m.size);
        let mut offset = 0u64;
        match (req.conflict, existing_size) {
            (SshTransferConflict::Skip, Some(_)) => {
                session.cancel_tokens.lock().await.remove(&req.task_id);
                self.emit_progress(SshTransferProgress {
                    task_id: req.task_id.clone(),
                    session_id: session.id.clone(),
                    direction: SshTransferDirection::Upload,
                    local_path: req.local_path.clone(),
                    remote_path: target_remote,
                    total_bytes,
                    transferred_bytes: total_bytes,
                    speed_bps: 0,
                    status: SshTransferStatus::Skipped,
                    attempt: 1,
                    sha256_verified: None,
                    error: None,
                })
                .await;
                return Ok(());
            }
            (SshTransferConflict::Resume, Some(rsz)) if rsz < total_bytes => {
                offset = rsz;
            }
            (SshTransferConflict::Rename, Some(_)) => {
                let ts = Utc::now().format("%Y%m%d%H%M%S");
                target_remote = format!("{target_remote}.{ts}");
            }
            _ => {}
        }

        let use_atomic = session.profile.atomic_upload && offset == 0;
        let upload_dest = if use_atomic {
            format!("{target_remote}.wfpart.{}", Utc::now().timestamp_millis())
        } else {
            target_remote.clone()
        };

        let mut local_file = tokio::fs::File::open(&local_path)
            .await
            .map_err(|e| format!("Failed to open local file: {e}"))?;
        if offset > 0 {
            local_file
                .seek(std::io::SeekFrom::Start(offset))
                .await
                .map_err(|e| e.to_string())?;
        }

        let mut remote_file = if offset > 0 {
            let mut rf = session
                .sftp
                .open_with_flags(&upload_dest, OpenFlags::WRITE | OpenFlags::CREATE)
                .await
                .map_err(|e| format!("SFTP open failed: {e}"))?;
            rf.seek(std::io::SeekFrom::Start(offset))
                .await
                .map_err(|e| e.to_string())?;
            rf
        } else {
            session
                .sftp
                .open_with_flags(
                    &upload_dest,
                    OpenFlags::WRITE | OpenFlags::CREATE | OpenFlags::TRUNCATE,
                )
                .await
                .map_err(|e| format!("SFTP create failed: {e}"))?
        };

        let mut buf = vec![0u8; 64 * 1024];
        let mut sent = offset;
        let started = Instant::now();
        let mut last_emit = Instant::now();
        let mut hasher = (req.verify_sha256 || session.profile.verify_sha256)
            .then(Sha256::new);

        loop {
            if token.is_cancelled() {
                drop(remote_file);
                if use_atomic {
                    let _ = session.sftp.remove_file(&upload_dest).await;
                }
                session.cancel_tokens.lock().await.remove(&req.task_id);
                return Err("Upload cancelled".to_string());
            }
            let n = local_file.read(&mut buf).await.map_err(|e| e.to_string())?;
            if n == 0 {
                break;
            }
            if let Some(ref mut h) = hasher {
                h.update(&buf[..n]);
            }
            remote_file
                .write_all(&buf[..n])
                .await
                .map_err(|e| format!("SFTP write failed: {e}"))?;
            sent += n as u64;
            if last_emit.elapsed() >= Duration::from_millis(120) {
                let secs = started.elapsed().as_secs_f64().max(0.001);
                self.emit_progress(SshTransferProgress {
                    task_id: req.task_id.clone(),
                    session_id: session.id.clone(),
                    direction: SshTransferDirection::Upload,
                    local_path: req.local_path.clone(),
                    remote_path: target_remote.clone(),
                    total_bytes,
                    transferred_bytes: sent,
                    speed_bps: ((sent - offset) as f64 / secs) as u64,
                    status: SshTransferStatus::Running,
                    attempt: 1,
                    sha256_verified: None,
                    error: None,
                })
                .await;
                last_emit = Instant::now();
            }
        }
        remote_file.flush().await.map_err(|e| e.to_string())?;
        drop(remote_file);

        if use_atomic {
            if session.sftp.rename(&upload_dest, &target_remote).await.is_err() {
                let _ = session.sftp.remove_file(&target_remote).await;
                session
                    .sftp
                    .rename(&upload_dest, &target_remote)
                    .await
                    .map_err(|e| format!("Atomic rename failed: {e}"))?;
            }
        }

        let mut sha256_verified = None;
        if let Some(h) = hasher {
            if offset == 0 {
                let local_hex = h
                    .finalize()
                    .iter()
                    .map(|b| format!("{b:02x}"))
                    .collect::<String>();
                if let Ok(cmd_res) = self
                    .exec_command(
                        &session.id,
                        &format!("sha256sum '{}'", target_remote.replace('\'', "'\\''")),
                        30,
                    )
                    .await
                {
                    if let Some(remote_hex) = cmd_res.stdout.split_whitespace().next() {
                        sha256_verified = Some(remote_hex.eq_ignore_ascii_case(&local_hex));
                    }
                }
            }
        }

        session.cancel_tokens.lock().await.remove(&req.task_id);
        let secs = started.elapsed().as_secs_f64().max(0.001);
        self.emit_progress(SshTransferProgress {
            task_id: req.task_id.clone(),
            session_id: session.id.clone(),
            direction: SshTransferDirection::Upload,
            local_path: req.local_path.clone(),
            remote_path: target_remote,
            total_bytes,
            transferred_bytes: total_bytes,
            speed_bps: ((sent.saturating_sub(offset)) as f64 / secs) as u64,
            status: SshTransferStatus::Completed,
            attempt: 1,
            sha256_verified,
            error: None,
        })
        .await;
        Ok(())
    }

    pub async fn download(&self, req: SshTransferRequest) -> Result<(), String> {
        let session = self.get_session(&req.session_id).await?;
        let norm_remote = normalize_remote_path(&req.remote_path);
        if req.recursive {
            let mut queue = vec![(norm_remote, PathBuf::from(&req.local_path))];
            while let Some((rdir, ldir)) = queue.pop() {
                tokio::fs::create_dir_all(&ldir)
                    .await
                    .map_err(|e| e.to_string())?;
                let items = self.list_dir(&session.id, &rdir).await?;
                for it in items {
                    let local_target = ldir.join(&it.name);
                    if it.is_dir {
                        queue.push((it.path, local_target));
                    } else {
                        let sub = SshTransferRequest {
                            session_id: req.session_id.clone(),
                            task_id: format!("{}:{}", req.task_id, it.path),
                            local_path: local_target.to_string_lossy().to_string(),
                            remote_path: it.path,
                            conflict: req.conflict,
                            recursive: false,
                            verify_sha256: req.verify_sha256,
                        };
                        self.download_single_file(&session, &sub).await?;
                    }
                }
            }
            return Ok(());
        }
        self.download_single_file(&session, &req).await
    }

    async fn download_single_file(
        &self,
        session: &Arc<SshSession>,
        req: &SshTransferRequest,
    ) -> Result<(), String> {
        let token = CancellationToken::new();
        session
            .cancel_tokens
            .lock()
            .await
            .insert(req.task_id.clone(), token.clone());
        let remote = normalize_remote_path(&req.remote_path);
        let mut local_path = PathBuf::from(&req.local_path);
        if let Some(parent) = local_path.parent() {
            tokio::fs::create_dir_all(parent)
                .await
                .map_err(|e| e.to_string())?;
        }

        let total_bytes = session
            .sftp
            .metadata(&remote)
            .await
            .map_err(|e| format!("SFTP stat failed for {remote}: {e}"))?
            .size
            .unwrap_or(0);

        let local_existing = tokio::fs::metadata(&local_path).await.ok().map(|m| m.len());
        let mut offset = 0u64;
        match (req.conflict, local_existing) {
            (SshTransferConflict::Skip, Some(_)) => {
                session.cancel_tokens.lock().await.remove(&req.task_id);
                self.emit_progress(SshTransferProgress {
                    task_id: req.task_id.clone(),
                    session_id: session.id.clone(),
                    direction: SshTransferDirection::Download,
                    local_path: req.local_path.clone(),
                    remote_path: remote,
                    total_bytes,
                    transferred_bytes: total_bytes,
                    speed_bps: 0,
                    status: SshTransferStatus::Skipped,
                    attempt: 1,
                    sha256_verified: None,
                    error: None,
                })
                .await;
                return Ok(());
            }
            (SshTransferConflict::Resume, Some(lsz)) if lsz > 0 && lsz < total_bytes => {
                offset = lsz;
            }
            (SshTransferConflict::Rename, Some(_)) => {
                let ts = Utc::now().format("%Y%m%d%H%M%S");
                let name = local_path
                    .file_name()
                    .map(|n| format!("{}.{ts}", n.to_string_lossy()))
                    .unwrap_or_else(|| format!("download.{ts}"));
                local_path.set_file_name(name);
            }
            _ => {}
        }

        let mut remote_file = session
            .sftp
            .open(&remote)
            .await
            .map_err(|e| format!("SFTP open failed: {e}"))?;
        if offset > 0 {
            remote_file
                .seek(std::io::SeekFrom::Start(offset))
                .await
                .map_err(|e| e.to_string())?;
        }

        let mut local_file = if offset > 0 {
            tokio::fs::OpenOptions::new()
                .append(true)
                .open(&local_path)
                .await
                .map_err(|e| e.to_string())?
        } else {
            tokio::fs::File::create(&local_path)
                .await
                .map_err(|e| e.to_string())?
        };

        let mut buf = vec![0u8; 64 * 1024];
        let mut got = offset;
        let started = Instant::now();
        let mut last_emit = Instant::now();

        loop {
            if token.is_cancelled() {
                session.cancel_tokens.lock().await.remove(&req.task_id);
                return Err("Download cancelled".to_string());
            }
            let n = remote_file.read(&mut buf).await.map_err(|e| e.to_string())?;
            if n == 0 {
                break;
            }
            local_file
                .write_all(&buf[..n])
                .await
                .map_err(|e| e.to_string())?;
            got += n as u64;
            if last_emit.elapsed() >= Duration::from_millis(120) {
                let secs = started.elapsed().as_secs_f64().max(0.001);
                self.emit_progress(SshTransferProgress {
                    task_id: req.task_id.clone(),
                    session_id: session.id.clone(),
                    direction: SshTransferDirection::Download,
                    local_path: local_path.to_string_lossy().to_string(),
                    remote_path: remote.clone(),
                    total_bytes: total_bytes.max(got),
                    transferred_bytes: got,
                    speed_bps: ((got - offset) as f64 / secs) as u64,
                    status: SshTransferStatus::Running,
                    attempt: 1,
                    sha256_verified: None,
                    error: None,
                })
                .await;
                last_emit = Instant::now();
            }
        }
        local_file.flush().await.map_err(|e| e.to_string())?;
        session.cancel_tokens.lock().await.remove(&req.task_id);

        let secs = started.elapsed().as_secs_f64().max(0.001);
        self.emit_progress(SshTransferProgress {
            task_id: req.task_id.clone(),
            session_id: session.id.clone(),
            direction: SshTransferDirection::Download,
            local_path: local_path.to_string_lossy().to_string(),
            remote_path: remote,
            total_bytes: total_bytes.max(got),
            transferred_bytes: got,
            speed_bps: ((got.saturating_sub(offset)) as f64 / secs) as u64,
            status: SshTransferStatus::Completed,
            attempt: 1,
            sha256_verified: None,
            error: None,
        })
        .await;
        Ok(())
    }

    pub async fn exec_command(
        &self,
        session_id: &str,
        command: &str,
        timeout_secs: u64,
    ) -> Result<SshCommandResult, String> {
        let session = self.get_session(session_id).await?;
        let trimmed = command.trim();
        if trimmed.is_empty() {
            return Err("Command cannot be empty".to_string());
        }
        self.emit_log(session_id, "cmd", trimmed.to_string()).await;

        let started = Instant::now();
        let mut channel = {
            let handle = session.handle.lock().await;
            handle
                .channel_open_session()
                .await
                .map_err(|e| format!("Failed to open exec channel: {e}"))?
        };
        channel
            .exec(true, trimmed)
            .await
            .map_err(|e| format!("Exec failed: {e}"))?;

        let mut stdout = Vec::new();
        let mut stderr = Vec::new();
        let mut exit_code = None;
        let mut timed_out = false;
        let deadline = Duration::from_secs(timeout_secs.clamp(1, 300));

        let read_fut = async {
            while let Some(msg) = channel.wait().await {
                match msg {
                    ChannelMsg::Data { data } => {
                        if stdout.len() < 1024 * 1024 {
                            stdout.extend_from_slice(&data);
                        }
                    }
                    ChannelMsg::ExtendedData { data, ext: 1 } => {
                        if stderr.len() < 1024 * 1024 {
                            stderr.extend_from_slice(&data);
                        }
                    }
                    ChannelMsg::ExitStatus { exit_status } => {
                        exit_code = Some(exit_status as i32);
                    }
                    ChannelMsg::Eof | ChannelMsg::Close => break,
                    _ => {}
                }
            }
        };

        if tokio::time::timeout(deadline, read_fut).await.is_err() {
            timed_out = true;
            let _ = channel.close().await;
        }

        let duration_ms = started.elapsed().as_millis() as u64;
        Ok(SshCommandResult {
            command: trimmed.to_string(),
            exit_code,
            stdout: String::from_utf8_lossy(&stdout).to_string(),
            stderr: String::from_utf8_lossy(&stderr).to_string(),
            duration_ms,
            timed_out,
        })
    }

    pub async fn start_local_tunnel(
        &self,
        session_id: &str,
        local_host: &str,
        local_port: u16,
        remote_host: &str,
        remote_port: u16,
    ) -> Result<SshTunnelInfo, String> {
        let session = self.get_session(session_id).await?;
        let bind_addr = format!("{}:{local_port}", local_host.trim());
        let listener = TcpListener::bind(&bind_addr)
            .await
            .map_err(|e| format!("Failed to bind local port {bind_addr}: {e}"))?;
        let actual_port = listener.local_addr().map_err(|e| e.to_string())?.port();
        let tunnel_id = format!("tun-{}", self.next_tunnel.fetch_add(1, Ordering::Relaxed));
        let cancel = CancellationToken::new();
        let connections = Arc::new(AtomicU64::new(0));

        let info = SshTunnelInfo {
            tunnel_id: tunnel_id.clone(),
            session_id: session_id.to_string(),
            local_host: local_host.trim().to_string(),
            local_port: actual_port,
            remote_host: remote_host.trim().to_string(),
            remote_port,
            active_connections: 0,
        };

        let runtime = TunnelRuntime {
            info: info.clone(),
            cancel: cancel.clone(),
            connections: connections.clone(),
        };
        session.tunnels.lock().await.insert(tunnel_id.clone(), runtime);

        let handle = session.handle.clone();
        let rhost = remote_host.trim().to_string();
        tokio::spawn(async move {
            loop {
                tokio::select! {
                    _ = cancel.cancelled() => break,
                    accepted = listener.accept() => {
                        let Ok((mut tcp, peer)) = accepted else { break; };
                        let handle_clone = handle.clone();
                        let rhost_clone = rhost.clone();
                        let conns_clone = connections.clone();
                        conns_clone.fetch_add(1, Ordering::Relaxed);
                        tokio::spawn(async move {
                            let chan_res = {
                                let h = handle_clone.lock().await;
                                h.channel_open_direct_tcpip(
                                    rhost_clone,
                                    remote_port as u32,
                                    peer.ip().to_string(),
                                    peer.port() as u32,
                                )
                                .await
                            };
                            if let Ok(chan) = chan_res {
                                let mut stream = chan.into_stream();
                                let _ = tokio::io::copy_bidirectional(&mut tcp, &mut stream).await;
                            }
                            conns_clone.fetch_sub(1, Ordering::Relaxed);
                        });
                    }
                }
            }
        });

        self.emit_log(
            session_id,
            "info",
            format!("Tunnel active: {local_host}:{actual_port} -> {remote_host}:{remote_port}"),
        )
        .await;
        Ok(info)
    }

    pub async fn stop_tunnel(&self, session_id: &str, tunnel_id: &str) -> Result<(), String> {
        let session = self.get_session(session_id).await?;
        if let Some(tun) = session.tunnels.lock().await.remove(tunnel_id) {
            tun.cancel.cancel();
        }
        Ok(())
    }

    pub async fn list_tunnels(&self, session_id: &str) -> Result<Vec<SshTunnelInfo>, String> {
        let session = self.get_session(session_id).await?;
        let guard = session.tunnels.lock().await;
        Ok(guard
            .values()
            .map(|t| {
                let mut i = t.info.clone();
                i.active_connections = t.connections.load(Ordering::Relaxed);
                i
            })
            .collect())
    }

    pub async fn compare_dirs(
        &self,
        session_id: &str,
        local_dir: &str,
        remote_dir: &str,
    ) -> Result<Vec<SshSyncDiffItem>, String> {
        let remote_norm = normalize_remote_path(remote_dir);
        let remote_entries = self.list_dir(session_id, &remote_norm).await?;
        let local_root = PathBuf::from(local_dir);

        let mut local_map: BTreeMap<String, (u64, Option<i64>, bool)> = BTreeMap::new();
        if let Ok(mut rd) = tokio::fs::read_dir(&local_root).await {
            while let Ok(Some(entry)) = rd.next_entry().await {
                let name = entry.file_name().to_string_lossy().to_string();
                let Ok(meta) = entry.metadata().await else {
                    continue;
                };
                let mtime = meta
                    .modified()
                    .ok()
                    .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                    .map(|d| d.as_millis() as i64);
                let is_dir = meta.is_dir();
                local_map.insert(name, (if is_dir { 0 } else { meta.len() }, mtime, is_dir));
            }
        }

        let mut remote_map: BTreeMap<String, SshEntry> = BTreeMap::new();
        for e in remote_entries {
            remote_map.insert(e.name.clone(), e);
        }

        let mut keys: Vec<String> = local_map.keys().chain(remote_map.keys()).cloned().collect();
        keys.sort();
        keys.dedup();

        let mut diffs = Vec::new();
        for name in keys {
            let loc = local_map.get(&name);
            let rem = remote_map.get(&name);
            let lpath = local_root.join(&name).to_string_lossy().to_string();
            let rpath = join_remote_path(&remote_norm, &name);
            match (loc, rem) {
                (Some((lsz, lm, ldir)), None) => diffs.push(SshSyncDiffItem {
                    rel_path: name,
                    kind: SshSyncKind::OnlyLocal,
                    local_path: lpath,
                    remote_path: rpath,
                    local_size: Some(*lsz),
                    remote_size: None,
                    local_modified_ms: *lm,
                    remote_modified_ms: None,
                    is_dir: *ldir,
                }),
                (None, Some(r)) => diffs.push(SshSyncDiffItem {
                    rel_path: name,
                    kind: SshSyncKind::OnlyRemote,
                    local_path: lpath,
                    remote_path: r.path.clone(),
                    local_size: None,
                    remote_size: Some(r.size_bytes),
                    local_modified_ms: None,
                    remote_modified_ms: r.modified_unix_ms,
                    is_dir: r.is_dir,
                }),
                (Some((lsz, lm, ldir)), Some(r)) => {
                    let kind = if *ldir && r.is_dir {
                        SshSyncKind::Same
                    } else if *lsz != r.size_bytes {
                        SshSyncKind::SizeMismatch
                    } else if let (Some(lt), Some(rt)) = (lm, r.modified_unix_ms) {
                        if *lt > rt + 2000 {
                            SshSyncKind::LocalNewer
                        } else if rt > *lt + 2000 {
                            SshSyncKind::RemoteNewer
                        } else {
                            SshSyncKind::Same
                        }
                    } else {
                        SshSyncKind::Same
                    };
                    diffs.push(SshSyncDiffItem {
                        rel_path: name,
                        kind,
                        local_path: lpath,
                        remote_path: r.path.clone(),
                        local_size: Some(*lsz),
                        remote_size: Some(r.size_bytes),
                        local_modified_ms: *lm,
                        remote_modified_ms: r.modified_unix_ms,
                        is_dir: *ldir || r.is_dir,
                    });
                }
                (None, None) => {}
            }
        }
        Ok(diffs)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn formats_unix_modes_and_normalizes_paths() {
        assert_eq!(format_unix_mode(0o040755), ("0755".to_string(), "drwxr-xr-x".to_string()));
        assert_eq!(format_unix_mode(0o100644), ("0644".to_string(), "-rw-r--r--".to_string()));
        assert_eq!(format_unix_mode(0o120777), ("0777".to_string(), "lrwxrwxrwx".to_string()));
        assert_eq!(normalize_remote_path("/srv/app/../www/./"), "/srv/www");
    }

    #[test]
    fn redacts_sensitive_ssh_logs() {
        assert_eq!(sanitize_ssh_log("Enter passphrase for key"), "[redacted sensitive prompt]");
        assert_eq!(sanitize_ssh_log("sudo password: secret"), "[redacted sensitive prompt]");
        assert_eq!(sanitize_ssh_log("ls -la"), "ls -la");
    }
}
