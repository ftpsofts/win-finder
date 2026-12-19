use percent_encoding::percent_decode_str;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use tauri::AppHandle;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LaunchTarget {
    pub dir: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub select_path: Option<String>,
}

/// Parses folder-open and file-select CLI arguments used by Windows Explorer
/// and 3rd-party apps (e.g. `/select,<path>`, `--select <path>`, `file://...`,
/// `/e,<path>`, `/root,<path>`, or a bare file/folder path).
pub fn parse_launch_target<I, S>(args: I) -> Option<LaunchTarget>
where
    I: IntoIterator<Item = S>,
    S: AsRef<str>,
{
    let raw_args: Vec<String> = args.into_iter().map(|s| s.as_ref().to_string()).collect();
    let mut select_mode = false;
    let mut candidate: Option<String> = None;

    let mut i = 0;
    while i < raw_args.len() {
        let arg = raw_args[i].trim();
        i += 1;
        if arg.is_empty() {
            continue;
        }

        let lower = arg.to_ascii_lowercase();

        if let Some(rest) = strip_prefix_ci(arg, "/select,") {
            select_mode = true;
            if !rest.is_empty() {
                candidate = Some(rest.to_string());
                break;
            }
            if let Some(next) = raw_args.get(i) {
                candidate = Some(next.clone());
                break;
            }
            continue;
        }
        if lower == "/select" || lower == "--select" {
            select_mode = true;
            if let Some(next) = raw_args.get(i) {
                candidate = Some(next.clone());
                break;
            }
            continue;
        }
        if let Some(rest) = strip_prefix_ci(arg, "--select=") {
            select_mode = true;
            if !rest.is_empty() {
                candidate = Some(rest.to_string());
                break;
            }
            continue;
        }

        // Ignore common Explorer navigation switches while extracting their path payload.
        if let Some(rest) = strip_prefix_ci(arg, "/root,")
            .or_else(|| strip_prefix_ci(arg, "/e,"))
            .or_else(|| strip_prefix_ci(arg, "/n,"))
        {
            if !rest.is_empty() {
                candidate = Some(rest.to_string());
            }
            continue;
        }
        if matches!(
            lower.as_str(),
            "/e" | "/n" | "/separate" | "/open" | "/nouaccheck"
        ) || lower.starts_with("/idlist,")
        {
            continue;
        }

        // Skip unrelated flags (e.g. Tauri/WebView flags).
        if arg.starts_with("--") {
            continue;
        }

        candidate = Some(arg.to_string());
        break;
    }

    let raw_target = candidate?;
    let cleaned = normalize_raw_target(&raw_target)?;
    Some(resolve_target(&cleaned, select_mode))
}

fn strip_prefix_ci<'a>(s: &'a str, prefix: &str) -> Option<&'a str> {
    if s.len() >= prefix.len() && s[..prefix.len()].eq_ignore_ascii_case(prefix) {
        Some(&s[prefix.len()..])
    } else {
        None
    }
}

fn normalize_raw_target(raw: &str) -> Option<String> {
    let trimmed = raw.trim().trim_matches('"');
    if trimmed.is_empty() {
        return None;
    }
    let decoded = if strip_prefix_ci(trimmed, "file://").is_some() {
        decode_file_uri(trimmed)?
    } else {
        trimmed.to_string()
    };

    let stripped = decoded
        .strip_prefix(r"\\?\UNC\")
        .map(|rest| format!(r"\\{rest}"))
        .or_else(|| decoded.strip_prefix(r"\\?\").map(|s| s.to_string()))
        .unwrap_or(decoded);

    let normalized = if cfg!(windows) {
        let mut s = stripped.replace('/', "\\");
        // Trim trailing backslash except on drive roots like `C:\` or `\\server\share\`.
        while s.len() > 3 && s.ends_with('\\') {
            s.pop();
        }
        s
    } else {
        let mut s = stripped;
        while s.len() > 1 && s.ends_with('/') {
            s.pop();
        }
        s
    };

    if normalized.is_empty() {
        return None;
    }

    let path = PathBuf::from(&normalized);
    if path.is_relative() {
        if let Ok(cwd) = std::env::current_dir() {
            return Some(cwd.join(path).to_string_lossy().to_string());
        }
    }
    Some(normalized)
}

fn decode_file_uri(uri: &str) -> Option<String> {
    let after_scheme = strip_prefix_ci(uri, "file://")?;
    let decoded = percent_decode_str(after_scheme).decode_utf8_lossy().to_string();
    let without_host = if let Some(rest) = decoded.strip_prefix('/') {
        rest.to_string()
    } else if let Some(rest) = strip_prefix_ci(&decoded, "localhost/") {
        rest.to_string()
    } else if cfg!(windows) {
        // file://server/share/path -> \\server\share\path
        return Some(format!(r"\\{}", decoded.replace('/', "\\")));
    } else {
        format!("/{decoded}")
    };

    // On Windows, `file:///C:/dir` strips down to `C:/dir`.
    if cfg!(windows) {
        Some(without_host.replace('/', "\\"))
    } else if without_host.starts_with('/') {
        Some(without_host)
    } else {
        Some(format!("/{without_host}"))
    }
}

fn resolve_target(path_str: &str, select_mode: bool) -> LaunchTarget {
    let p = Path::new(path_str);
    let is_file = p.is_file();
    let should_select = select_mode || is_file;

    if should_select {
        if let Some(parent) = p.parent() {
            let parent_str = parent.to_string_lossy().to_string();
            if !parent_str.is_empty() && parent != p {
                return LaunchTarget {
                    dir: parent_str,
                    select_path: Some(path_str.to_string()),
                };
            }
        }
    }

    LaunchTarget {
        dir: path_str.to_string(),
        select_path: None,
    }
}

#[cfg(windows)]
fn pipe_name() -> String {
    let user = std::env::var("USERNAME")
        .unwrap_or_else(|_| "default".to_string())
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .collect::<String>();
    format!(r"\\.\pipe\winfinder-open-target-{user}")
}

/// Forwards a launch target to an already-running WinFinder instance if one is listening.
/// Returns `true` when delivered so the secondary process can exit immediately.
#[cfg(windows)]
pub fn try_forward_to_existing(target: &LaunchTarget) -> bool {
    use std::io::Write;
    let Ok(mut payload) = serde_json::to_string(target) else {
        return false;
    };
    payload.push('\n');
    let name = pipe_name();

    for attempt in 0..3 {
        match std::fs::OpenOptions::new().write(true).open(&name) {
            Ok(mut pipe) => {
                if pipe.write_all(payload.as_bytes()).is_ok() {
                    let _ = pipe.flush();
                    return true;
                }
                return false;
            }
            // ERROR_PIPE_BUSY: server is between accept iterations; retry briefly.
            Err(e) if e.raw_os_error() == Some(231) && attempt < 2 => {
                std::thread::sleep(std::time::Duration::from_millis(20));
            }
            Err(_) => return false,
        }
    }
    false
}

#[cfg(not(windows))]
pub fn try_forward_to_existing(_target: &LaunchTarget) -> bool {
    false
}

/// Starts a per-user Windows named-pipe listener that receives open/select requests
/// from subsequent WinFinder invocations, focuses the window, and emits `app://open-target`.
#[cfg(windows)]
pub fn spawn_launch_listener(app: AppHandle) {
    use tauri::{Emitter, Manager};
    use tokio::io::{AsyncBufReadExt, BufReader};
    use tokio::net::windows::named_pipe::ServerOptions;

    let name = pipe_name();
    tauri::async_runtime::spawn(async move {
        let Ok(mut server) = ServerOptions::new()
            .first_pipe_instance(true)
            .create(&name)
        else {
            return;
        };

        loop {
            if server.connect().await.is_err() {
                break;
            }
            let connected = server;
            server = match ServerOptions::new().create(&name) {
                Ok(next) => next,
                Err(_) => break,
            };

            let app_handle = app.clone();
            tokio::spawn(async move {
                let mut line = String::new();
                let mut reader = BufReader::new(connected);
                if reader.read_line(&mut line).await.is_ok() {
                    if let Ok(target) = serde_json::from_str::<LaunchTarget>(line.trim()) {
                        if let Some(win) = app_handle.get_webview_window("main") {
                            let _ = win.unminimize();
                            let _ = win.show();
                            let _ = win.set_focus();
                        }
                        let _ = app_handle.emit("app://open-target", target);
                    }
                }
            });
        }
    });
}

#[cfg(not(windows))]
pub fn spawn_launch_listener(_app: AppHandle) {}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_explorer_select_comma_flag() {
        let (input, dir, sel) = if cfg!(windows) {
            (r"/select,C:\Users\Demo\report.pdf", r"C:\Users\Demo", r"C:\Users\Demo\report.pdf")
        } else {
            ("/select,/home/demo/report.pdf", "/home/demo", "/home/demo/report.pdf")
        };
        let target = parse_launch_target([input]).unwrap();
        assert_eq!(target.dir, dir);
        assert_eq!(target.select_path.as_deref(), Some(sel));
    }

    #[test]
    fn parses_explorer_select_split_args_and_prefix_flags() {
        let (arg, dir, sel) = if cfg!(windows) {
            (r"C:\My Folder\notes.txt", r"C:\My Folder", r"C:\My Folder\notes.txt")
        } else {
            ("/home/My Folder/notes.txt", "/home/My Folder", "/home/My Folder/notes.txt")
        };
        let target = parse_launch_target(["/e", "/select,", arg]).unwrap();
        assert_eq!(target.dir, dir);
        assert_eq!(target.select_path.as_deref(), Some(sel));
    }

    #[test]
    fn parses_double_dash_select_flag() {
        let (arg1, arg2, arg2_val, dir, sel1, sel2) = if cfg!(windows) {
            (
                r"--select=C:\Temp\a.txt",
                "--select",
                r"C:\Temp\b.txt",
                r"C:\Temp",
                r"C:\Temp\a.txt",
                r"C:\Temp\b.txt",
            )
        } else {
            (
                "--select=/tmp/a.txt",
                "--select",
                "/tmp/b.txt",
                "/tmp",
                "/tmp/a.txt",
                "/tmp/b.txt",
            )
        };
        let target = parse_launch_target([arg1]).unwrap();
        assert_eq!(target.dir, dir);
        assert_eq!(target.select_path.as_deref(), Some(sel1));

        let target2 = parse_launch_target([arg2, arg2_val]).unwrap();
        assert_eq!(target2.dir, dir);
        assert_eq!(target2.select_path.as_deref(), Some(sel2));
    }

    #[test]
    fn parses_existing_file_and_dir_without_select_flag() {
        let tmp = tempfile::tempdir().unwrap();
        let dir_path = tmp.path().to_string_lossy().to_string();
        let file_path = tmp.path().join("hello.txt");
        std::fs::write(&file_path, b"hi").unwrap();

        let dir_target = parse_launch_target([&dir_path]).unwrap();
        assert_eq!(dir_target.dir, dir_path);
        assert_eq!(dir_target.select_path, None);

        let file_str = file_path.to_string_lossy().to_string();
        let file_target = parse_launch_target([&file_str]).unwrap();
        assert_eq!(file_target.dir, dir_path);
        assert_eq!(file_target.select_path.as_deref(), Some(file_str.as_str()));
    }

    #[test]
    fn parses_file_uri_with_percent_encoding() {
        let target = parse_launch_target(["/select,file:///C:/My%20Docs/a%20b.txt"]).unwrap();
        if cfg!(windows) {
            assert_eq!(target.dir, r"C:\My Docs");
            assert_eq!(target.select_path.as_deref(), Some(r"C:\My Docs\a b.txt"));
        } else {
            assert_eq!(target.dir, "/C:/My Docs");
            assert_eq!(target.select_path.as_deref(), Some("/C:/My Docs/a b.txt"));
        }
    }

    #[test]
    fn ignores_empty_and_unrelated_flags() {
        assert_eq!(parse_launch_target(Vec::<String>::new()), None);
        assert_eq!(parse_launch_target(["/e", "/n", "--some-flag"]), None);
    }
}
