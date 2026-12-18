use serde_json::{json, Value};
use std::collections::{HashMap, VecDeque};
use std::path::PathBuf;
use std::process::Stdio;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::process::{Child, ChildStdin, Command};
use tokio::sync::{oneshot, Mutex};
use winfinder_shared_types::{FsError, JsonRpcRequest, JsonRpcResponse, JSONRPC_PROTOCOL_VERSION};

pub const BACKOFF_DELAYS_MS: [u64; 5] = [250, 500, 1000, 2000, 4000];
pub const CIRCUIT_WINDOW: Duration = Duration::from_secs(30);
pub const CIRCUIT_MAX_CRASHES: usize = 5;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SidecarState {
    Stopped,
    Starting,
    Ready,
    Restarting,
    CircuitOpen,
}

/// Pure circuit-breaker state machine (unit-testable independently of child processes).
#[derive(Debug)]
pub struct CrashTracker {
    crashes: VecDeque<Instant>,
    pub state: SidecarState,
}

impl Default for CrashTracker {
    fn default() -> Self {
        Self {
            crashes: VecDeque::new(),
            state: SidecarState::Stopped,
        }
    }
}

impl CrashTracker {
    pub fn record_crash(&mut self, now: Instant) -> Option<Duration> {
        while let Some(&oldest) = self.crashes.front() {
            if now.duration_since(oldest) > CIRCUIT_WINDOW {
                self.crashes.pop_front();
            } else {
                break;
            }
        }
        self.crashes.push_back(now);
        if self.crashes.len() >= CIRCUIT_MAX_CRASHES {
            self.state = SidecarState::CircuitOpen;
            None
        } else {
            self.state = SidecarState::Restarting;
            let idx = (self.crashes.len() - 1).min(BACKOFF_DELAYS_MS.len() - 1);
            Some(Duration::from_millis(BACKOFF_DELAYS_MS[idx]))
        }
    }

    pub fn mark_healthy(&mut self) {
        self.crashes.clear();
        self.state = SidecarState::Ready;
    }

    pub fn reset(&mut self) {
        self.crashes.clear();
        self.state = SidecarState::Stopped;
    }
}

/// Supervises a native JSON-RPC 2.0 sidecar executable (e.g., `win32-shell-bridge`).
pub struct SidecarSupervisor {
    plugin_id: String,
    executable: PathBuf,
    next_id: AtomicU64,
    stdin: Mutex<Option<ChildStdin>>,
    child: Mutex<Option<Child>>,
    pending: Arc<Mutex<HashMap<u64, oneshot::Sender<Result<Value, FsError>>>>>,
    tracker: Mutex<CrashTracker>,
}

impl SidecarSupervisor {
    pub fn new(plugin_id: impl Into<String>, executable: PathBuf) -> Self {
        Self {
            plugin_id: plugin_id.into(),
            executable,
            next_id: AtomicU64::new(1),
            stdin: Mutex::new(None),
            child: Mutex::new(None),
            pending: Arc::new(Mutex::new(HashMap::new())),
            tracker: Mutex::new(CrashTracker::default()),
        }
    }

    pub async fn start(&self) -> Result<(), FsError> {
        if !self.executable.exists() {
            return Err(FsError::sidecar_unavailable(
                format!("Sidecar binary not found: {}", self.executable.display()),
                false,
            ));
        }

        let mut cmd = Command::new(&self.executable);
        cmd.stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .kill_on_drop(true);

        let mut child = cmd.spawn().map_err(|e| {
            FsError::sidecar_unavailable(
                format!("Failed to spawn {}: {e}", self.plugin_id),
                false,
            )
        })?;

        let stdin = child.stdin.take().ok_or_else(|| {
            FsError::sidecar_unavailable("Failed to open sidecar stdin pipe", false)
        })?;
        let stdout = child.stdout.take().ok_or_else(|| {
            FsError::sidecar_unavailable("Failed to open sidecar stdout pipe", false)
        })?;

        *self.stdin.lock().await = Some(stdin);
        *self.child.lock().await = Some(child);

        let pending_map = self.pending.clone();
        tokio::spawn(async move {
            let mut lines = BufReader::new(stdout).lines();
            while let Ok(Some(line)) = lines.next_line().await {
                if let Ok(resp) = serde_json::from_str::<JsonRpcResponse>(&line) {
                    if let Some(id) = resp.id {
                        if let Some(tx) = pending_map.lock().await.remove(&id) {
                            if let Some(err) = resp.error {
                                let _ = tx.send(Err(FsError::io("sidecar", err.message)));
                            } else {
                                let _ = tx.send(Ok(resp.result.unwrap_or(Value::Null)));
                            }
                        }
                    }
                }
            }
            // Sidecar exited: fail all in-flight calls immediately so no promise hangs.
            let mut map = pending_map.lock().await;
            for (_, tx) in map.drain() {
                let _ = tx.send(Err(FsError::sidecar_unavailable(
                    "Sidecar exited unexpectedly",
                    true,
                )));
            }
        });

        let init = self
            .call(
                "wf/initialize",
                json!({
                    "protocolVersion": JSONRPC_PROTOCOL_VERSION,
                    "hostVersion": env!("CARGO_PKG_VERSION"),
                }),
                Duration::from_secs(5),
            )
            .await?;

        if init.get("protocolVersion").and_then(|v| v.as_str()) != Some(JSONRPC_PROTOCOL_VERSION) {
            return Err(FsError::sidecar_unavailable(
                "Sidecar protocol version mismatch",
                false,
            ));
        }
        self.tracker.lock().await.mark_healthy();
        Ok(())
    }

    pub async fn call(
        &self,
        method: &str,
        params: Value,
        timeout: Duration,
    ) -> Result<Value, FsError> {
        let id = self.next_id.fetch_add(1, Ordering::Relaxed);
        let req = JsonRpcRequest {
            jsonrpc: "2.0".to_string(),
            id: Some(id),
            method: method.to_string(),
            params,
        };
        let encoded = serde_json::to_string(&req).map_err(|e| FsError::io("jsonrpc", e))?;

        let (tx, rx) = oneshot::channel();
        self.pending.lock().await.insert(id, tx);

        let write_result = {
            let mut guard = self.stdin.lock().await;
            if let Some(stdin) = guard.as_mut() {
                let mut line = encoded;
                line.push('\n');
                stdin.write_all(line.as_bytes()).await
            } else {
                Err(std::io::Error::new(
                    std::io::ErrorKind::NotConnected,
                    "Sidecar stdin not connected",
                ))
            }
        };

        if let Err(e) = write_result {
            self.pending.lock().await.remove(&id);
            return Err(FsError::sidecar_unavailable(e.to_string(), true));
        }
        if let Some(stdin) = self.stdin.lock().await.as_mut() {
            let _ = stdin.flush().await;
        }

        match tokio::time::timeout(timeout, rx).await {
            Ok(Ok(res)) => res,
            Ok(Err(_)) => Err(FsError::sidecar_unavailable("Response channel closed", true)),
            Err(_) => {
                self.pending.lock().await.remove(&id);
                Err(FsError::sidecar_unavailable(
                    format!("Request '{method}' timed out"),
                    true,
                ))
            }
        }
    }

    pub fn plugin_id(&self) -> &str {
        &self.plugin_id
    }

    pub async fn state(&self) -> SidecarState {
        self.tracker.lock().await.state
    }

    pub async fn shutdown(&self) {
        let _ = self
            .call("wf/shutdown", json!({}), Duration::from_millis(800))
            .await;
        if let Some(mut child) = self.child.lock().await.take() {
            let _ = tokio::time::timeout(Duration::from_millis(800), child.wait()).await;
            let _ = child.kill().await;
        }
        *self.stdin.lock().await = None;
        self.tracker.lock().await.reset();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn crash_tracker_backoff_and_circuit_breaker() {
        let mut tracker = CrashTracker::default();
        let t0 = Instant::now();
        assert_eq!(tracker.record_crash(t0), Some(Duration::from_millis(250)));
        assert_eq!(
            tracker.record_crash(t0 + Duration::from_secs(1)),
            Some(Duration::from_millis(500))
        );
        assert_eq!(
            tracker.record_crash(t0 + Duration::from_secs(2)),
            Some(Duration::from_millis(1000))
        );
        assert_eq!(
            tracker.record_crash(t0 + Duration::from_secs(3)),
            Some(Duration::from_millis(2000))
        );
        assert_eq!(tracker.record_crash(t0 + Duration::from_secs(4)), None);
        assert_eq!(tracker.state, SidecarState::CircuitOpen);

        tracker.mark_healthy();
        assert_eq!(tracker.state, SidecarState::Ready);
        assert_eq!(
            tracker.record_crash(t0 + Duration::from_secs(5)),
            Some(Duration::from_millis(250))
        );
    }
}
