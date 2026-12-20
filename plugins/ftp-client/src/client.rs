use crate::parser::{parse_list_line, parse_mlsd_line};
use crate::tls::build_tls_config;
use crate::types::{
    is_ascii_extension, join_remote_path, normalize_remote_path, sanitize_ftp_log, FtpDataMode,
    FtpEntry, FtpLogEvent, FtpProfile, FtpProfilesFile, FtpRawResult, FtpSessionInfo,
    FtpSyncDiffItem, FtpTlsMode, FtpTransferMode, FtpTransferProgress, FtpTransferRequest,
    SyncKind, TransferConflict, TransferDirection, TransferStatus,
};
use chrono::Utc;
use std::collections::{BTreeMap, HashMap};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};
use suppaftp::tokio::{AsyncRustlsConnector, AsyncRustlsFtpStream};
use suppaftp::types::{FileType, Mode};
use suppaftp::Status;
use tokio_rustls::TlsConnector;
use tokio::io::{AsyncReadExt, AsyncSeekExt, AsyncWriteExt};
use tokio::sync::{Mutex, RwLock};
use tokio_util::sync::CancellationToken;
use walkdir::WalkDir;
use zeroize::Zeroizing;

pub type FtpLogSink = Arc<dyn Fn(FtpLogEvent) + Send + Sync>;
pub type FtpProgressSink = Arc<dyn Fn(FtpTransferProgress) + Send + Sync>;

struct FtpSession {
    id: String,
    profile: FtpProfile,
    password: Zeroizing<String>,
    stream: Mutex<AsyncRustlsFtpStream>,
    supports_mlsd: bool,
    supports_rest: bool,
    current_dir: RwLock<String>,
    cancel_tokens: Mutex<HashMap<String, CancellationToken>>,
}

pub struct FtpSessionManager {
    data_dir: PathBuf,
    profiles: RwLock<Vec<FtpProfile>>,
    sessions: RwLock<HashMap<String, Arc<FtpSession>>>,
    next_session: AtomicU64,
    log_sink: RwLock<Option<FtpLogSink>>,
    progress_sink: RwLock<Option<FtpProgressSink>>,
}

impl FtpSessionManager {
    pub fn open(data_dir: PathBuf) -> Self {
        let profiles = Self::load_profiles_from(&data_dir);
        Self {
            data_dir,
            profiles: RwLock::new(profiles),
            sessions: RwLock::new(HashMap::new()),
            next_session: AtomicU64::new(1),
            log_sink: RwLock::new(None),
            progress_sink: RwLock::new(None),
        }
    }

    pub async fn set_sinks(&self, log: FtpLogSink, progress: FtpProgressSink) {
        *self.log_sink.write().await = Some(log);
        *self.progress_sink.write().await = Some(progress);
    }

    fn profiles_path(data_dir: &Path) -> PathBuf {
        data_dir.join("ftp_profiles.json")
    }

    fn load_profiles_from(data_dir: &Path) -> Vec<FtpProfile> {
        let path = Self::profiles_path(data_dir);
        let Ok(raw) = std::fs::read_to_string(path) else {
            return Vec::new();
        };
        serde_json::from_str::<FtpProfilesFile>(&raw)
            .map(|f| f.profiles)
            .unwrap_or_default()
    }

    fn save_profiles_to(data_dir: &Path, profiles: &[FtpProfile]) -> Result<(), String> {
        std::fs::create_dir_all(data_dir).map_err(|e| format!("Failed to create data dir: {e}"))?;
        let path = Self::profiles_path(data_dir);
        let tmp = data_dir.join("ftp_profiles.json.tmp");
        let file = FtpProfilesFile {
            profiles: profiles.to_vec(),
            metadata: HashMap::new(),
        };
        let json = serde_json::to_vec_pretty(&file).map_err(|e| e.to_string())?;
        std::fs::write(&tmp, json).map_err(|e| format!("Failed to write temp profiles: {e}"))?;
        std::fs::rename(&tmp, &path).map_err(|e| format!("Failed to commit profiles: {e}"))?;
        Ok(())
    }

    async fn emit_log(&self, session_id: &str, direction: &str, message: impl Into<String>) {
        let msg = sanitize_ftp_log(&message.into());
        if let Some(sink) = self.log_sink.read().await.as_ref() {
            sink(FtpLogEvent {
                session_id: session_id.to_string(),
                timestamp_ms: Utc::now().timestamp_millis(),
                direction: direction.to_string(),
                message: msg,
            });
        }
    }

    async fn emit_progress(&self, prog: FtpTransferProgress) {
        if let Some(sink) = self.progress_sink.read().await.as_ref() {
            sink(prog);
        }
    }

    pub async fn list_profiles(&self) -> Vec<FtpProfile> {
        self.profiles.read().await.clone()
    }

    pub async fn save_profile(&self, mut profile: FtpProfile) -> Result<FtpProfile, String> {
        if profile.host.trim().is_empty() {
            return Err("Host cannot be empty".to_string());
        }
        if profile.port == 0 {
            profile.port = match profile.tls_mode {
                FtpTlsMode::Implicit => 990,
                _ => 21,
            };
        }
        if profile.id.trim().is_empty() {
            profile.id = format!("ftp-{}", Utc::now().timestamp_millis());
        }
        profile.host = profile.host.trim().to_string();
        profile.name = if profile.name.trim().is_empty() {
            profile.host.clone()
        } else {
            profile.name.trim().to_string()
        };
        profile.remote_path = normalize_remote_path(&profile.remote_path);
        profile.timeout_secs = profile.timeout_secs.clamp(5, 180);
        profile.max_retries = profile.max_retries.min(10);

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

    async fn open_stream(
        profile: &FtpProfile,
        password: &str,
        session_id: &str,
        log_sink: Option<FtpLogSink>,
    ) -> Result<(AsyncRustlsFtpStream, FtpSessionInfo), String> {
        let log = |dir: &str, msg: String| {
            if let Some(sink) = &log_sink {
                sink(FtpLogEvent {
                    session_id: session_id.to_string(),
                    timestamp_ms: Utc::now().timestamp_millis(),
                    direction: dir.to_string(),
                    message: sanitize_ftp_log(&msg),
                });
            }
        };

        let host = profile.host.trim();
        let port = if profile.port == 0 {
            match profile.tls_mode {
                FtpTlsMode::Implicit => 990,
                _ => 21,
            }
        } else {
            profile.port
        };
        let addr_str = format!("{host}:{port}");
        let timeout = Duration::from_secs(profile.timeout_secs.clamp(5, 180));

        log("info", format!("Connecting to {addr_str} ({:?})…", profile.tls_mode));
        let (tls_cfg, seen_fp) =
            build_tls_config(profile.allow_invalid_cert, profile.pinned_cert_sha256.clone());

        let mut stream = match profile.tls_mode {
            FtpTlsMode::Plain => {
                let tcp = tokio::time::timeout(timeout, tokio::net::TcpStream::connect(&addr_str))
                    .await
                    .map_err(|_| format!("Connection timed out after {}s", timeout.as_secs()))?
                    .map_err(|e| format!("TCP connect failed for {addr_str}: {e}"))?;
                tokio::time::timeout(timeout, AsyncRustlsFtpStream::connect_with_stream(tcp))
                    .await
                    .map_err(|_| "FTP greeting timed out".to_string())?
                    .map_err(|e| format!("FTP connect failed: {e}"))?
            }
            FtpTlsMode::Explicit => {
                let tcp = tokio::time::timeout(timeout, tokio::net::TcpStream::connect(&addr_str))
                    .await
                    .map_err(|_| format!("Connection timed out after {}s", timeout.as_secs()))?
                    .map_err(|e| format!("TCP connect failed for {addr_str}: {e}"))?;
                let plain = tokio::time::timeout(timeout, AsyncRustlsFtpStream::connect_with_stream(tcp))
                    .await
                    .map_err(|_| "FTP greeting timed out".to_string())?
                    .map_err(|e| format!("FTP connect failed: {e}"))?;
                log("cmd", "AUTH TLS".to_string());
                let connector = AsyncRustlsConnector::from(TlsConnector::from(tls_cfg));
                tokio::time::timeout(timeout, plain.into_secure(connector, host))
                    .await
                    .map_err(|_| "FTPS explicit TLS handshake timed out".to_string())?
                    .map_err(|e| format!("FTPS explicit TLS handshake failed: {e}"))?
            }
            FtpTlsMode::Implicit => {
                let connector = AsyncRustlsConnector::from(TlsConnector::from(tls_cfg));
                tokio::time::timeout(
                    timeout,
                    AsyncRustlsFtpStream::connect_secure_implicit(&addr_str, connector, host),
                )
                .await
                .map_err(|_| "FTPS implicit TLS connect timed out".to_string())?
                .map_err(|e| format!("FTPS implicit TLS connect failed: {e}"))?
            }
        };

        // Enable NAT workaround so behind-router PASV replies work transparently.
        stream.set_passive_nat_workaround(true);
        stream.set_mode(match profile.data_mode {
            FtpDataMode::Passive => Mode::Passive,
            FtpDataMode::ExtendedPassive => Mode::ExtendedPassive,
        });

        let banner = stream.get_welcome_msg().unwrap_or("").trim().to_string();
        if !banner.is_empty() {
            log("resp", banner.clone());
        }

        let user = if profile.anonymous {
            "anonymous"
        } else {
            profile.username.trim()
        };
        let pass = if profile.anonymous {
            "anonymous@winfinder.local"
        } else {
            password
        };

        log("cmd", format!("USER {user}"));
        log("cmd", "PASS ********".to_string());
        tokio::time::timeout(timeout, stream.login(user, pass))
            .await
            .map_err(|_| "Login timed out".to_string())?
            .map_err(|e| format!("Authentication failed: {e}"))?;
        log("resp", "230 Login successful".to_string());

        // Set UTF-8 if requested and supported.
        let mut features = Vec::new();
        if let Ok(Ok(feat_map)) = tokio::time::timeout(Duration::from_secs(6), stream.feat()).await {
            for (k, v) in feat_map {
                features.push(match v {
                    Some(val) if !val.is_empty() => format!("{k} {val}"),
                    _ => k,
                });
            }
        }
        let has_feat = |needle: &str| {
            features
                .iter()
                .any(|f| f.to_ascii_uppercase().contains(needle))
        };
        let supports_mlsd = has_feat("MLSD") || has_feat("MLST");
        let supports_rest = has_feat("REST");
        let supports_chmod = has_feat("CHMOD");

        if profile.utf8 && has_feat("UTF8") {
            let _ = tokio::time::timeout(
                Duration::from_secs(5),
                stream.custom_command("OPTS UTF8 ON", &[Status::CommandOk, Status::BadArguments]),
            )
            .await;
        }

        let start_type = match profile.transfer_mode {
            FtpTransferMode::Ascii => FileType::Ascii(suppaftp::types::FormatControl::Default),
            FtpTransferMode::Binary | FtpTransferMode::Auto => FileType::Binary,
        };
        let _ = stream.transfer_type(start_type).await;

        let initial_dir = normalize_remote_path(&profile.remote_path);
        let current_dir = if initial_dir != "/" {
            if stream.cwd(&initial_dir).await.is_ok() {
                initial_dir
            } else {
                stream.pwd().await.unwrap_or_else(|_| "/".to_string())
            }
        } else {
            stream.pwd().await.unwrap_or_else(|_| "/".to_string())
        };
        let current_dir = normalize_remote_path(&current_dir);
        let cert_sha256 = seen_fp.lock().unwrap_or_else(|e| e.into_inner()).clone();

        let info = FtpSessionInfo {
            session_id: session_id.to_string(),
            profile_id: profile.id.clone(),
            profile_name: profile.name.clone(),
            host: profile.host.clone(),
            port,
            username: user.to_string(),
            tls_mode: profile.tls_mode,
            current_dir: current_dir.clone(),
            server_banner: banner,
            supports_mlsd,
            supports_rest,
            supports_chmod,
            features,
            cert_sha256,
        };
        Ok((stream, info))
    }

    pub async fn connect(
        &self,
        profile: FtpProfile,
        password: Option<String>,
    ) -> Result<FtpSessionInfo, String> {
        let session_id = format!("ftpsess-{}", self.next_session.fetch_add(1, Ordering::Relaxed));
        let pass = Zeroizing::new(password.unwrap_or_default());
        let log_sink = self.log_sink.read().await.clone();

        let (stream, info) = Self::open_stream(&profile, &pass, &session_id, log_sink).await?;
        let session = Arc::new(FtpSession {
            id: session_id.clone(),
            profile,
            password: pass,
            stream: Mutex::new(stream),
            supports_mlsd: info.supports_mlsd,
            supports_rest: info.supports_rest,
            current_dir: RwLock::new(info.current_dir.clone()),
            cancel_tokens: Mutex::new(HashMap::new()),
        });
        self.sessions.write().await.insert(session_id, session);
        Ok(info)
    }

    pub async fn disconnect(&self, session_id: &str) -> Result<(), String> {
        let Some(session) = self.sessions.write().await.remove(session_id) else {
            return Ok(());
        };
        for tok in session.cancel_tokens.lock().await.values() {
            tok.cancel();
        }
        let mut s = session.stream.lock().await;
        let _ = tokio::time::timeout(Duration::from_secs(4), s.quit()).await;
        self.emit_log(session_id, "info", "Disconnected").await;
        Ok(())
    }

    async fn get_session(&self, session_id: &str) -> Result<Arc<FtpSession>, String> {
        self.sessions
            .read()
            .await
            .get(session_id)
            .cloned()
            .ok_or_else(|| "FTP session is not connected".to_string())
    }

    async fn reconnect_session(&self, session: &Arc<FtpSession>) -> Result<(), String> {
        let log_sink = self.log_sink.read().await.clone();
        self.emit_log(&session.id, "warn", "Reconnecting to FTP server…")
            .await;
        let (new_stream, _info) =
            Self::open_stream(&session.profile, &session.password, &session.id, log_sink).await?;
        let cwd = session.current_dir.read().await.clone();
        let mut guard = session.stream.lock().await;
        *guard = new_stream;
        let _ = guard.cwd(&cwd).await;
        self.emit_log(&session.id, "info", "Reconnected successfully")
            .await;
        Ok(())
    }

    pub async fn list_dir(&self, session_id: &str, path: &str) -> Result<Vec<FtpEntry>, String> {
        let session = self.get_session(session_id).await?;
        let norm = normalize_remote_path(path);
        let timeout = Duration::from_secs(session.profile.timeout_secs.clamp(5, 180));

        let mut last_err = String::new();
        for attempt in 0..=1 {
            if attempt > 0 {
                self.reconnect_session(&session).await?;
            }
            let res: Result<Vec<FtpEntry>, String> = async {
                let mut stream = session.stream.lock().await;
                self.emit_log(session_id, "cmd", format!("CWD {norm}")).await;
                tokio::time::timeout(timeout, stream.cwd(&norm))
                    .await
                    .map_err(|_| "CWD timed out".to_string())?
                    .map_err(|e| format!("Failed to open {norm}: {e}"))?;

                let entries = if session.supports_mlsd {
                    self.emit_log(session_id, "cmd", "MLSD").await;
                    match tokio::time::timeout(timeout, stream.mlsd(None)).await {
                        Ok(Ok(lines)) => lines
                            .iter()
                            .filter_map(|l| parse_mlsd_line(&norm, l))
                            .collect::<Vec<_>>(),
                        _ => {
                            self.emit_log(session_id, "cmd", "LIST").await;
                            let lines = tokio::time::timeout(timeout, stream.list(None))
                                .await
                                .map_err(|_| "LIST timed out".to_string())?
                                .map_err(|e| format!("LIST failed: {e}"))?;
                            lines
                                .iter()
                                .filter_map(|l| parse_list_line(&norm, l))
                                .collect::<Vec<_>>()
                        }
                    }
                } else {
                    self.emit_log(session_id, "cmd", "LIST").await;
                    let lines = tokio::time::timeout(timeout, stream.list(None))
                        .await
                        .map_err(|_| "LIST timed out".to_string())?
                        .map_err(|e| format!("LIST failed: {e}"))?;
                    lines
                        .iter()
                        .filter_map(|l| parse_list_line(&norm, l))
                        .collect::<Vec<_>>()
                };
                Ok(entries)
            }
            .await;

            match res {
                Ok(mut entries) => {
                    *session.current_dir.write().await = norm;
                    entries.sort_by(|a, b| {
                        b.is_dir
                            .cmp(&a.is_dir)
                            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
                    });
                    return Ok(entries);
                }
                Err(e) => {
                    last_err = e;
                }
            }
        }
        Err(last_err)
    }

    pub async fn mkdir(&self, session_id: &str, path: &str) -> Result<(), String> {
        let session = self.get_session(session_id).await?;
        let norm = normalize_remote_path(path);
        self.emit_log(session_id, "cmd", format!("MKD {norm}")).await;
        let mut stream = session.stream.lock().await;
        Self::mkdir_recursive_locked(&mut stream, &norm).await
    }

    async fn mkdir_recursive_locked(
        stream: &mut AsyncRustlsFtpStream,
        path: &str,
    ) -> Result<(), String> {
        let norm = normalize_remote_path(path);
        if norm == "/" {
            return Ok(());
        }
        let mut acc = String::new();
        for seg in norm.split('/').filter(|s| !s.is_empty()) {
            acc.push('/');
            acc.push_str(seg);
            if stream.mkdir(&acc).await.is_err() {
                // Directory might already exist; verify via CWD.
                if stream.cwd(&acc).await.is_err() {
                    return Err(format!("Failed to create remote directory {acc}"));
                }
            }
        }
        Ok(())
    }

    pub async fn rename(&self, session_id: &str, from: &str, to: &str) -> Result<(), String> {
        let session = self.get_session(session_id).await?;
        let f = normalize_remote_path(from);
        let t = normalize_remote_path(to);
        self.emit_log(session_id, "cmd", format!("RNFR {f} -> RNTO {t}"))
            .await;
        let mut stream = session.stream.lock().await;
        stream
            .rename(&f, &t)
            .await
            .map_err(|e| format!("Rename failed: {e}"))
    }

    pub async fn delete_path(
        &self,
        session_id: &str,
        path: &str,
        is_dir: bool,
    ) -> Result<(), String> {
        let session = self.get_session(session_id).await?;
        let norm = normalize_remote_path(path);
        if !is_dir {
            self.emit_log(session_id, "cmd", format!("DELE {norm}")).await;
            let mut stream = session.stream.lock().await;
            return stream
                .rm(&norm)
                .await
                .map_err(|e| format!("Delete failed for {norm}: {e}"));
        }
        self.delete_dir_recursive(&session, &norm).await
    }

    async fn delete_dir_recursive(&self, session: &Arc<FtpSession>, dir: &str) -> Result<(), String> {
        let mut stack: Vec<(String, bool)> = vec![(dir.to_string(), false)];
        while let Some((cur, expanded)) = stack.pop() {
            if expanded {
                self.emit_log(&session.id, "cmd", format!("RMD {cur}")).await;
                let mut stream = session.stream.lock().await;
                stream
                    .rmdir(&cur)
                    .await
                    .map_err(|e| format!("Failed to remove directory {cur}: {e}"))?;
                continue;
            }
            let children = self.list_dir(&session.id, &cur).await?;
            stack.push((cur, true));
            for child in children {
                if child.is_dir {
                    stack.push((child.path, false));
                } else {
                    self.emit_log(&session.id, "cmd", format!("DELE {}", child.path))
                        .await;
                    let mut stream = session.stream.lock().await;
                    stream
                        .rm(&child.path)
                        .await
                        .map_err(|e| format!("Failed to delete {}: {e}", child.path))?;
                }
            }
        }
        Ok(())
    }

    pub async fn chmod(&self, session_id: &str, path: &str, octal: &str) -> Result<(), String> {
        let session = self.get_session(session_id).await?;
        let clean = octal.trim();
        if clean.len() < 3 || clean.len() > 4 || !clean.chars().all(|c| ('0'..='7').contains(&c)) {
            return Err("Invalid octal permissions (use e.g. 644 or 0755)".to_string());
        }
        let norm = normalize_remote_path(path);
        let cmd = format!("CHMOD {clean} {norm}");
        self.emit_log(session_id, "cmd", format!("SITE {cmd}")).await;
        let mut stream = session.stream.lock().await;
        let resp = stream
            .site(cmd)
            .await
            .map_err(|e| format!("SITE CHMOD failed: {e}"))?;
        self.emit_log(
            session_id,
            "resp",
            format!("{} {}", resp.status.code(), String::from_utf8_lossy(&resp.body)),
        )
        .await;
        Ok(())
    }

    pub async fn raw_command(&self, session_id: &str, command: &str) -> Result<FtpRawResult, String> {
        let session = self.get_session(session_id).await?;
        let trimmed = command.trim();
        if trimmed.is_empty() {
            return Err("Command cannot be empty".to_string());
        }
        self.emit_log(session_id, "cmd", trimmed.to_string()).await;
        let mut stream = session.stream.lock().await;
        let expected = [
            Status::CommandOk,
            Status::Help,
            Status::System,
            Status::File,
            Status::Directory,
            Status::PathCreated,
            Status::ClosingDataConnection,
            Status::RequestedFileActionOk,
            Status::CommandNotImplemented,
        ];
        let resp = stream
            .custom_command(trimmed, &expected)
            .await
            .map_err(|e| format!("Command failed: {e}"))?;
        let body = String::from_utf8_lossy(&resp.body).trim().to_string();
        let code = resp.status.code();
        self.emit_log(session_id, "resp", format!("{code} {body}"))
            .await;
        Ok(FtpRawResult { code, body })
    }

    pub async fn read_text(&self, session_id: &str, remote_path: &str, max_bytes: usize) -> Result<String, String> {
        let session = self.get_session(session_id).await?;
        let norm = normalize_remote_path(remote_path);
        let mut stream = session.stream.lock().await;
        let _ = stream.transfer_type(FileType::Binary).await;
        let mut data = stream
            .retr_as_stream(&norm)
            .await
            .map_err(|e| format!("Failed to read {norm}: {e}"))?;
        let mut buf = Vec::new();
        let mut chunk = [0u8; 8192];
        loop {
            let n = data.read(&mut chunk).await.map_err(|e| e.to_string())?;
            if n == 0 {
                break;
            }
            let take = n.min(max_bytes.saturating_sub(buf.len()));
            buf.extend_from_slice(&chunk[..take]);
            if buf.len() >= max_bytes {
                let _ = stream.abort(data).await;
                return Ok(String::from_utf8_lossy(&buf).to_string());
            }
        }
        data.finish().await.map_err(|e| e.to_string())?;
        Ok(String::from_utf8_lossy(&buf).to_string())
    }

    pub async fn write_text(&self, session_id: &str, remote_path: &str, content: &str) -> Result<(), String> {
        let session = self.get_session(session_id).await?;
        let norm = normalize_remote_path(remote_path);
        let mut stream = session.stream.lock().await;
        let _ = stream.transfer_type(FileType::Binary).await;
        let mut data = stream
            .put_with_stream(&norm)
            .await
            .map_err(|e| format!("Failed to write {norm}: {e}"))?;
        data.write_all(content.as_bytes())
            .await
            .map_err(|e| e.to_string())?;
        data.finish().await.map_err(|e| e.to_string())?;
        Ok(())
    }

    pub async fn cancel_transfer(&self, session_id: &str, task_id: &str) {
        if let Ok(session) = self.get_session(session_id).await {
            if let Some(tok) = session.cancel_tokens.lock().await.get(task_id) {
                tok.cancel();
            }
        }
    }

    pub async fn upload(&self, req: FtpTransferRequest) -> Result<(), String> {
        let session = self.get_session(&req.session_id).await?;
        let local = PathBuf::from(&req.local_path);
        if !local.exists() {
            return Err(format!("Local path does not exist: {}", local.display()));
        }
        if local.is_dir() && req.recursive {
            let base = local.clone();
            for item in WalkDir::new(&base).into_iter().filter_map(|e| e.ok()) {
                let p = item.path();
                let rel = p
                    .strip_prefix(&base)
                    .unwrap_or(p)
                    .to_string_lossy()
                    .replace('\\', "/");
                let remote_target = if rel.is_empty() {
                    normalize_remote_path(&req.remote_path)
                } else {
                    join_remote_path(&req.remote_path, &rel)
                };
                if p.is_dir() {
                    self.mkdir(&session.id, &remote_target).await?;
                } else {
                    let sub_req = FtpTransferRequest {
                        session_id: req.session_id.clone(),
                        task_id: format!("{}:{}", req.task_id, rel),
                        local_path: p.to_string_lossy().to_string(),
                        remote_path: remote_target,
                        conflict: req.conflict,
                        recursive: false,
                    };
                    self.upload_single_file(&session, &sub_req).await?;
                }
            }
            return Ok(());
        }
        self.upload_single_file(&session, &req).await
    }

    async fn upload_single_file(
        &self,
        session: &Arc<FtpSession>,
        req: &FtpTransferRequest,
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
            .map_err(|e| format!("Cannot stat {}: {e}", local_path.display()))?
            .len();

        let max_attempts = session.profile.max_retries.max(1);
        let mut last_err = String::new();
        for attempt in 1..=max_attempts {
            if token.is_cancelled() {
                session.cancel_tokens.lock().await.remove(&req.task_id);
                self.emit_progress(FtpTransferProgress {
                    task_id: req.task_id.clone(),
                    session_id: session.id.clone(),
                    direction: TransferDirection::Upload,
                    local_path: req.local_path.clone(),
                    remote_path: req.remote_path.clone(),
                    total_bytes,
                    transferred_bytes: 0,
                    speed_bps: 0,
                    status: TransferStatus::Cancelled,
                    attempt,
                    error: None,
                })
                .await;
                return Err("Upload cancelled".to_string());
            }
            if attempt > 1 {
                let backoff = Duration::from_millis(400 * (1u64 << (attempt - 2).min(4)));
                tokio::time::sleep(backoff).await;
                let _ = self.reconnect_session(session).await;
            }
            match self
                .try_upload_once(session, req, total_bytes, attempt, &token)
                .await
            {
                Ok(()) => {
                    session.cancel_tokens.lock().await.remove(&req.task_id);
                    return Ok(());
                }
                Err(e) if token.is_cancelled() => {
                    session.cancel_tokens.lock().await.remove(&req.task_id);
                    return Err(e);
                }
                Err(e) => {
                    last_err = e;
                }
            }
        }
        session.cancel_tokens.lock().await.remove(&req.task_id);
        self.emit_progress(FtpTransferProgress {
            task_id: req.task_id.clone(),
            session_id: session.id.clone(),
            direction: TransferDirection::Upload,
            local_path: req.local_path.clone(),
            remote_path: req.remote_path.clone(),
            total_bytes,
            transferred_bytes: 0,
            speed_bps: 0,
            status: TransferStatus::Failed,
            attempt: max_attempts,
            error: Some(last_err.clone()),
        })
        .await;
        Err(last_err)
    }

    async fn try_upload_once(
        &self,
        session: &Arc<FtpSession>,
        req: &FtpTransferRequest,
        total_bytes: u64,
        attempt: u32,
        token: &CancellationToken,
    ) -> Result<(), String> {
        let mut target_remote = normalize_remote_path(&req.remote_path);
        let parent = target_remote
            .rsplit_once('/')
            .map(|(p, _)| if p.is_empty() { "/" } else { p })
            .unwrap_or("/");

        let mut stream = session.stream.lock().await;
        if parent != "/" {
            let _ = Self::mkdir_recursive_locked(&mut stream, parent).await;
        }

        let mut offset = 0u64;
        let existing_size = stream.size(&target_remote).await.ok().map(|s| s as u64);
        match (req.conflict, existing_size) {
            (TransferConflict::Skip, Some(_)) => {
                self.emit_progress(FtpTransferProgress {
                    task_id: req.task_id.clone(),
                    session_id: session.id.clone(),
                    direction: TransferDirection::Upload,
                    local_path: req.local_path.clone(),
                    remote_path: target_remote,
                    total_bytes,
                    transferred_bytes: total_bytes,
                    speed_bps: 0,
                    status: TransferStatus::Skipped,
                    attempt,
                    error: None,
                })
                .await;
                return Ok(());
            }
            (TransferConflict::Resume, Some(rem_sz)) if rem_sz < total_bytes && session.supports_rest => {
                offset = rem_sz;
            }
            (TransferConflict::Rename, Some(_)) => {
                let ts = Utc::now().format("%Y%m%d%H%M%S");
                target_remote = format!("{target_remote}.{ts}");
            }
            _ => {}
        }

        let file_type = match session.profile.transfer_mode {
            FtpTransferMode::Ascii => FileType::Ascii(suppaftp::types::FormatControl::Default),
            FtpTransferMode::Binary => FileType::Binary,
            FtpTransferMode::Auto => {
                if offset == 0 && is_ascii_extension(&req.local_path) {
                    FileType::Ascii(suppaftp::types::FormatControl::Default)
                } else {
                    FileType::Binary
                }
            }
        };
        let _ = stream.transfer_type(file_type).await;

        let use_atomic = session.profile.atomic_upload && offset == 0;
        let upload_dest = if use_atomic {
            format!("{target_remote}.wfpart.{}", Utc::now().timestamp_millis())
        } else {
            target_remote.clone()
        };

        let mut file = tokio::fs::File::open(&req.local_path)
            .await
            .map_err(|e| format!("Failed to open local file: {e}"))?;
        if offset > 0 {
            file.seek(std::io::SeekFrom::Start(offset))
                .await
                .map_err(|e| e.to_string())?;
        }

        let mut data_stream = if offset > 0 {
            stream
                .append_with_stream(&upload_dest)
                .await
                .map_err(|e| format!("APPE failed: {e}"))?
        } else {
            stream
                .put_with_stream(&upload_dest)
                .await
                .map_err(|e| format!("STOR failed: {e}"))?
        };

        let mut buf = vec![0u8; 64 * 1024];
        let mut sent = offset;
        let started = Instant::now();
        let mut last_emit = Instant::now();

        loop {
            if token.is_cancelled() {
                let _ = stream.abort(data_stream).await;
                if use_atomic {
                    let _ = stream.rm(&upload_dest).await;
                }
                return Err("Upload cancelled".to_string());
            }
            let n = file.read(&mut buf).await.map_err(|e| e.to_string())?;
            if n == 0 {
                break;
            }
            data_stream
                .write_all(&buf[..n])
                .await
                .map_err(|e| format!("Upload stream write failed: {e}"))?;
            sent += n as u64;
            if last_emit.elapsed() >= Duration::from_millis(120) {
                let secs = started.elapsed().as_secs_f64().max(0.001);
                let speed = ((sent - offset) as f64 / secs) as u64;
                self.emit_progress(FtpTransferProgress {
                    task_id: req.task_id.clone(),
                    session_id: session.id.clone(),
                    direction: TransferDirection::Upload,
                    local_path: req.local_path.clone(),
                    remote_path: target_remote.clone(),
                    total_bytes,
                    transferred_bytes: sent,
                    speed_bps: speed,
                    status: TransferStatus::Running,
                    attempt,
                    error: None,
                })
                .await;
                last_emit = Instant::now();
            }
        }

        data_stream
            .finish()
            .await
            .map_err(|e| format!("Upload finalize failed: {e}"))?;

        if use_atomic {
            if stream.rename(&upload_dest, &target_remote).await.is_err() {
                let _ = stream.rm(&target_remote).await;
                stream
                    .rename(&upload_dest, &target_remote)
                    .await
                    .map_err(|e| format!("Atomic rename failed: {e}"))?;
            }
        }

        let secs = started.elapsed().as_secs_f64().max(0.001);
        self.emit_progress(FtpTransferProgress {
            task_id: req.task_id.clone(),
            session_id: session.id.clone(),
            direction: TransferDirection::Upload,
            local_path: req.local_path.clone(),
            remote_path: target_remote,
            total_bytes,
            transferred_bytes: total_bytes,
            speed_bps: ((sent.saturating_sub(offset)) as f64 / secs) as u64,
            status: TransferStatus::Completed,
            attempt,
            error: None,
        })
        .await;
        Ok(())
    }

    pub async fn download(&self, req: FtpTransferRequest) -> Result<(), String> {
        let session = self.get_session(&req.session_id).await?;
        let norm_remote = normalize_remote_path(&req.remote_path);
        if req.recursive {
            let mut queue = vec![(norm_remote.clone(), PathBuf::from(&req.local_path))];
            while let Some((rdir, ldir)) = queue.pop() {
                tokio::fs::create_dir_all(&ldir)
                    .await
                    .map_err(|e| format!("Failed to create {}: {e}", ldir.display()))?;
                let items = self.list_dir(&session.id, &rdir).await?;
                for it in items {
                    let local_target = ldir.join(&it.name);
                    if it.is_dir {
                        queue.push((it.path, local_target));
                    } else {
                        let sub = FtpTransferRequest {
                            session_id: req.session_id.clone(),
                            task_id: format!("{}:{}", req.task_id, it.path),
                            local_path: local_target.to_string_lossy().to_string(),
                            remote_path: it.path,
                            conflict: req.conflict,
                            recursive: false,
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
        session: &Arc<FtpSession>,
        req: &FtpTransferRequest,
    ) -> Result<(), String> {
        let token = CancellationToken::new();
        session
            .cancel_tokens
            .lock()
            .await
            .insert(req.task_id.clone(), token.clone());
        let max_attempts = session.profile.max_retries.max(1);
        let mut last_err = String::new();
        for attempt in 1..=max_attempts {
            if token.is_cancelled() {
                session.cancel_tokens.lock().await.remove(&req.task_id);
                return Err("Download cancelled".to_string());
            }
            if attempt > 1 {
                let backoff = Duration::from_millis(400 * (1u64 << (attempt - 2).min(4)));
                tokio::time::sleep(backoff).await;
                let _ = self.reconnect_session(session).await;
            }
            match self.try_download_once(session, req, attempt, &token).await {
                Ok(()) => {
                    session.cancel_tokens.lock().await.remove(&req.task_id);
                    return Ok(());
                }
                Err(e) if token.is_cancelled() => {
                    session.cancel_tokens.lock().await.remove(&req.task_id);
                    return Err(e);
                }
                Err(e) => {
                    last_err = e;
                }
            }
        }
        session.cancel_tokens.lock().await.remove(&req.task_id);
        self.emit_progress(FtpTransferProgress {
            task_id: req.task_id.clone(),
            session_id: session.id.clone(),
            direction: TransferDirection::Download,
            local_path: req.local_path.clone(),
            remote_path: req.remote_path.clone(),
            total_bytes: 0,
            transferred_bytes: 0,
            speed_bps: 0,
            status: TransferStatus::Failed,
            attempt: max_attempts,
            error: Some(last_err.clone()),
        })
        .await;
        Err(last_err)
    }

    async fn try_download_once(
        &self,
        session: &Arc<FtpSession>,
        req: &FtpTransferRequest,
        attempt: u32,
        token: &CancellationToken,
    ) -> Result<(), String> {
        let remote = normalize_remote_path(&req.remote_path);
        let mut local_path = PathBuf::from(&req.local_path);
        if let Some(parent) = local_path.parent() {
            tokio::fs::create_dir_all(parent)
                .await
                .map_err(|e| e.to_string())?;
        }

        let mut stream = session.stream.lock().await;
        let _ = stream.transfer_type(FileType::Binary).await;
        let total_bytes = stream.size(&remote).await.ok().map(|s| s as u64).unwrap_or(0);

        let local_existing = tokio::fs::metadata(&local_path).await.ok().map(|m| m.len());
        let mut offset = 0u64;
        match (req.conflict, local_existing) {
            (TransferConflict::Skip, Some(_)) => {
                self.emit_progress(FtpTransferProgress {
                    task_id: req.task_id.clone(),
                    session_id: session.id.clone(),
                    direction: TransferDirection::Download,
                    local_path: req.local_path.clone(),
                    remote_path: remote,
                    total_bytes,
                    transferred_bytes: total_bytes,
                    speed_bps: 0,
                    status: TransferStatus::Skipped,
                    attempt,
                    error: None,
                })
                .await;
                return Ok(());
            }
            (TransferConflict::Resume, Some(loc_sz))
                if loc_sz > 0 && (total_bytes == 0 || loc_sz < total_bytes) && session.supports_rest =>
            {
                offset = loc_sz;
            }
            (TransferConflict::Rename, Some(_)) => {
                let ts = Utc::now().format("%Y%m%d%H%M%S");
                let name = local_path
                    .file_name()
                    .map(|n| format!("{}.{ts}", n.to_string_lossy()))
                    .unwrap_or_else(|| format!("download.{ts}"));
                local_path.set_file_name(name);
            }
            _ => {}
        }

        let mut file = if offset > 0 {
            let f = tokio::fs::OpenOptions::new()
                .append(true)
                .open(&local_path)
                .await
                .map_err(|e| e.to_string())?;
            stream
                .resume_transfer(offset as usize)
                .await
                .map_err(|e| format!("REST failed: {e}"))?;
            f
        } else {
            tokio::fs::File::create(&local_path)
                .await
                .map_err(|e| e.to_string())?
        };

        let mut data_stream = stream
            .retr_as_stream(&remote)
            .await
            .map_err(|e| format!("RETR failed: {e}"))?;

        let mut buf = vec![0u8; 64 * 1024];
        let mut got = offset;
        let started = Instant::now();
        let mut last_emit = Instant::now();

        loop {
            if token.is_cancelled() {
                let _ = stream.abort(data_stream).await;
                return Err("Download cancelled".to_string());
            }
            let n = data_stream
                .read(&mut buf)
                .await
                .map_err(|e| format!("Download read failed: {e}"))?;
            if n == 0 {
                break;
            }
            file.write_all(&buf[..n])
                .await
                .map_err(|e| format!("Local write failed: {e}"))?;
            got += n as u64;
            if last_emit.elapsed() >= Duration::from_millis(120) {
                let secs = started.elapsed().as_secs_f64().max(0.001);
                let speed = ((got - offset) as f64 / secs) as u64;
                self.emit_progress(FtpTransferProgress {
                    task_id: req.task_id.clone(),
                    session_id: session.id.clone(),
                    direction: TransferDirection::Download,
                    local_path: local_path.to_string_lossy().to_string(),
                    remote_path: remote.clone(),
                    total_bytes: total_bytes.max(got),
                    transferred_bytes: got,
                    speed_bps: speed,
                    status: TransferStatus::Running,
                    attempt,
                    error: None,
                })
                .await;
                last_emit = Instant::now();
            }
        }

        file.flush().await.map_err(|e| e.to_string())?;
        data_stream
            .finish()
            .await
            .map_err(|e| format!("Download finalize failed: {e}"))?;

        let secs = started.elapsed().as_secs_f64().max(0.001);
        self.emit_progress(FtpTransferProgress {
            task_id: req.task_id.clone(),
            session_id: session.id.clone(),
            direction: TransferDirection::Download,
            local_path: local_path.to_string_lossy().to_string(),
            remote_path: remote,
            total_bytes: total_bytes.max(got),
            transferred_bytes: got,
            speed_bps: ((got.saturating_sub(offset)) as f64 / secs) as u64,
            status: TransferStatus::Completed,
            attempt,
            error: None,
        })
        .await;
        Ok(())
    }

    pub async fn compare_dirs(
        &self,
        session_id: &str,
        local_dir: &str,
        remote_dir: &str,
    ) -> Result<Vec<FtpSyncDiffItem>, String> {
        let remote_norm = normalize_remote_path(remote_dir);
        let remote_entries = self.list_dir(session_id, &remote_norm).await?;
        let local_root = PathBuf::from(local_dir);

        let mut local_map: BTreeMap<String, (PathBuf, u64, Option<i64>, bool)> = BTreeMap::new();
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
                local_map.insert(name, (entry.path(), if is_dir { 0 } else { meta.len() }, mtime, is_dir));
            }
        }

        let mut remote_map: BTreeMap<String, FtpEntry> = BTreeMap::new();
        for e in remote_entries {
            remote_map.insert(e.name.clone(), e);
        }

        let mut keys: Vec<String> = local_map
            .keys()
            .chain(remote_map.keys())
            .cloned()
            .collect();
        keys.sort();
        keys.dedup();

        let mut diffs = Vec::new();
        for name in keys {
            let loc = local_map.get(&name);
            let rem = remote_map.get(&name);
            let lpath = local_root.join(&name).to_string_lossy().to_string();
            let rpath = join_remote_path(&remote_norm, &name);
            match (loc, rem) {
                (Some((_, lsz, lm, ldir)), None) => diffs.push(FtpSyncDiffItem {
                    rel_path: name,
                    kind: SyncKind::OnlyLocal,
                    local_path: lpath,
                    remote_path: rpath,
                    local_size: Some(*lsz),
                    remote_size: None,
                    local_modified_ms: *lm,
                    remote_modified_ms: None,
                    is_dir: *ldir,
                }),
                (None, Some(r)) => diffs.push(FtpSyncDiffItem {
                    rel_path: name,
                    kind: SyncKind::OnlyRemote,
                    local_path: lpath,
                    remote_path: r.path.clone(),
                    local_size: None,
                    remote_size: Some(r.size_bytes),
                    local_modified_ms: None,
                    remote_modified_ms: r.modified_unix_ms,
                    is_dir: r.is_dir,
                }),
                (Some((_, lsz, lm, ldir)), Some(r)) => {
                    let kind = if *ldir && r.is_dir {
                        SyncKind::Same
                    } else if *lsz != r.size_bytes {
                        SyncKind::SizeMismatch
                    } else if let (Some(lt), Some(rt)) = (lm, r.modified_unix_ms) {
                        if *lt > rt + 2000 {
                            SyncKind::LocalNewer
                        } else if rt > *lt + 2000 {
                            SyncKind::RemoteNewer
                        } else {
                            SyncKind::Same
                        }
                    } else {
                        SyncKind::Same
                    };
                    diffs.push(FtpSyncDiffItem {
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
    fn sanitizes_pass_and_acct_commands() {
        assert_eq!(sanitize_ftp_log("PASS supersecret123"), "PASS ********");
        assert_eq!(sanitize_ftp_log("pass abc"), "PASS ********");
        assert_eq!(sanitize_ftp_log("ACCT myacct"), "ACCT ********");
        assert_eq!(sanitize_ftp_log("USER deploy"), "USER deploy");
    }

    #[test]
    fn normalizes_and_joins_remote_paths() {
        assert_eq!(normalize_remote_path("/a/b/../c/./"), "/a/c");
        assert_eq!(normalize_remote_path("\\var\\www\\"), "/var/www");
        assert_eq!(join_remote_path("/var/www", "index.html"), "/var/www/index.html");
        assert_eq!(join_remote_path("/", "pub"), "/pub");
    }

    #[test]
    fn detects_ascii_extensions() {
        assert!(is_ascii_extension("index.html"));
        assert!(is_ascii_extension("C:\\app\\config.json"));
        assert!(!is_ascii_extension("archive.zip"));
        assert!(!is_ascii_extension("photo.png"));
    }
}
