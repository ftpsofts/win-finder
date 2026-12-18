use serde_json::{json, Value};
use std::io::{self, BufRead, Write};
use winfinder_shared_types::{
    JsonRpcError, JsonRpcRequest, JsonRpcResponse, JSONRPC_NOT_FOUND_CODE, JSONRPC_PROTOCOL_VERSION,
};
#[cfg(not(windows))]
use winfinder_shared_types::JSONRPC_NOT_SUPPORTED_CODE;

#[cfg(windows)]
mod win32_impl;

#[cfg(not(windows))]
mod unix_stub;

pub fn handle_request(req: &JsonRpcRequest) -> JsonRpcResponse {
    let ok = |result: Value| JsonRpcResponse {
        jsonrpc: "2.0".to_string(),
        id: req.id,
        result: Some(result),
        error: None,
    };
    let err = |code: i64, message: String| JsonRpcResponse {
        jsonrpc: "2.0".to_string(),
        id: req.id,
        result: None,
        error: Some(JsonRpcError {
            code,
            message,
            data: None,
        }),
    };

    match req.method.as_str() {
        "wf/initialize" => ok(json!({
            "pluginId": "win32-shell-bridge",
            "version": env!("CARGO_PKG_VERSION"),
            "platform": std::env::consts::OS,
            "protocolVersion": JSONRPC_PROTOCOL_VERSION,
            "capabilities": platform_capabilities()
        })),
        "wf/ping" => ok(json!({ "pong": true, "platform": std::env::consts::OS })),
        "wf/cancel" => ok(json!({ "cancelled": true })),
        "wf/shutdown" => ok(json!({ "shuttingDown": true })),
        "fs/volumes" => match dispatch_volumes() {
            Ok(v) => ok(v),
            Err((code, msg)) => err(code, msg),
        },
        "fs/virtualFolders" => match dispatch_virtual_folders() {
            Ok(v) => ok(v),
            Err((code, msg)) => err(code, msg),
        },
        "fs/getAclSummary" => {
            let path = req.params.get("path").and_then(|v| v.as_str()).unwrap_or("");
            match dispatch_acl_summary(path) {
                Ok(v) => ok(v),
                Err((code, msg)) => err(code, msg),
            }
        }
        "shell/showProperties" => {
            let path = req.params.get("path").and_then(|v| v.as_str()).unwrap_or("");
            match dispatch_show_properties(path) {
                Ok(v) => ok(v),
                Err((code, msg)) => err(code, msg),
            }
        }
        "shell/openDefault" => {
            let path = req.params.get("path").and_then(|v| v.as_str()).unwrap_or("");
            match dispatch_open_default(path) {
                Ok(v) => ok(v),
                Err((code, msg)) => err(code, msg),
            }
        }
        "shell/getContextMenu" => {
            let paths = extract_paths(&req.params);
            match dispatch_context_menu(&paths) {
                Ok(v) => ok(v),
                Err((code, msg)) => err(code, msg),
            }
        }
        "shell/invokeContextMenu" => {
            let paths = extract_paths(&req.params);
            let verb = req.params.get("verb").and_then(|v| v.as_str()).unwrap_or("");
            match dispatch_invoke_context_menu(&paths, verb) {
                Ok(v) => ok(v),
                Err((code, msg)) => err(code, msg),
            }
        }
        "shell/trash" => {
            let paths = extract_paths(&req.params);
            match dispatch_trash(&paths) {
                Ok(v) => ok(v),
                Err((code, msg)) => err(code, msg),
            }
        }
        "shell/emptyTrash" => match dispatch_empty_trash() {
            Ok(v) => ok(v),
            Err((code, msg)) => err(code, msg),
        },
        "shell/getThumbnail" => {
            let path = req.params.get("path").and_then(|v| v.as_str()).unwrap_or("");
            let size_px = req
                .params
                .get("sizePx")
                .and_then(|v| v.as_u64())
                .unwrap_or(128) as u32;
            match dispatch_thumbnail(path, size_px) {
                Ok(v) => ok(v),
                Err((code, msg)) => err(code, msg),
            }
        }
        other => err(
            -32601,
            format!("Method not found: {other}"),
        ),
    }
}

fn extract_paths(params: &Value) -> Vec<String> {
    params
        .get("paths")
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|x| x.as_str().map(|s| s.to_string()))
                .collect()
        })
        .unwrap_or_default()
}

fn platform_capabilities() -> Value {
    #[cfg(windows)]
    {
        win32_impl::capabilities()
    }
    #[cfg(not(windows))]
    {
        unix_stub::capabilities()
    }
}

fn dispatch_volumes() -> Result<Value, (i64, String)> {
    #[cfg(windows)]
    {
        win32_impl::list_volumes()
    }
    #[cfg(not(windows))]
    {
        Err((
            JSONRPC_NOT_SUPPORTED_CODE,
            "win32-shell-bridge fs/volumes is Windows-only; use linux-fs-fallback".to_string(),
        ))
    }
}

fn dispatch_virtual_folders() -> Result<Value, (i64, String)> {
    #[cfg(windows)]
    {
        win32_impl::list_virtual_folders()
    }
    #[cfg(not(windows))]
    {
        Err((
            JSONRPC_NOT_SUPPORTED_CODE,
            "win32-shell-bridge fs/virtualFolders is Windows-only".to_string(),
        ))
    }
}

fn dispatch_acl_summary(path: &str) -> Result<Value, (i64, String)> {
    if path.is_empty() {
        return Err((JSONRPC_NOT_FOUND_CODE, "path is required".to_string()));
    }
    #[cfg(windows)]
    {
        win32_impl::get_acl_summary(path)
    }
    #[cfg(not(windows))]
    {
        Err((
            JSONRPC_NOT_SUPPORTED_CODE,
            "NTFS ACL summary is only supported on Windows".to_string(),
        ))
    }
}

fn dispatch_show_properties(path: &str) -> Result<Value, (i64, String)> {
    if path.is_empty() {
        return Err((JSONRPC_NOT_FOUND_CODE, "path is required".to_string()));
    }
    #[cfg(windows)]
    {
        win32_impl::show_properties(path)
    }
    #[cfg(not(windows))]
    {
        Err((
            JSONRPC_NOT_SUPPORTED_CODE,
            "Native properties dialog is only supported on Windows".to_string(),
        ))
    }
}

fn dispatch_open_default(path: &str) -> Result<Value, (i64, String)> {
    if path.is_empty() {
        return Err((JSONRPC_NOT_FOUND_CODE, "path is required".to_string()));
    }
    #[cfg(windows)]
    {
        win32_impl::open_default(path)
    }
    #[cfg(not(windows))]
    {
        Err((
            JSONRPC_NOT_SUPPORTED_CODE,
            "Win32 ShellExecute open is only supported on Windows".to_string(),
        ))
    }
}

fn dispatch_context_menu(paths: &[String]) -> Result<Value, (i64, String)> {
    #[cfg(windows)]
    {
        win32_impl::get_context_menu(paths)
    }
    #[cfg(not(windows))]
    {
        let _ = paths;
        Err((
            JSONRPC_NOT_SUPPORTED_CODE,
            "IContextMenu is only supported on Windows".to_string(),
        ))
    }
}

fn dispatch_invoke_context_menu(paths: &[String], verb: &str) -> Result<Value, (i64, String)> {
    #[cfg(windows)]
    {
        win32_impl::invoke_context_menu(paths, verb)
    }
    #[cfg(not(windows))]
    {
        let _ = (paths, verb);
        Err((
            JSONRPC_NOT_SUPPORTED_CODE,
            "IContextMenu invocation is only supported on Windows".to_string(),
        ))
    }
}

fn dispatch_trash(paths: &[String]) -> Result<Value, (i64, String)> {
    #[cfg(windows)]
    {
        win32_impl::move_to_recycle_bin(paths)
    }
    #[cfg(not(windows))]
    {
        let _ = paths;
        Err((
            JSONRPC_NOT_SUPPORTED_CODE,
            "Windows Recycle Bin is only supported on Windows".to_string(),
        ))
    }
}

fn dispatch_empty_trash() -> Result<Value, (i64, String)> {
    #[cfg(windows)]
    {
        win32_impl::empty_recycle_bin()
    }
    #[cfg(not(windows))]
    {
        Err((
            JSONRPC_NOT_SUPPORTED_CODE,
            "Windows Recycle Bin is only supported on Windows".to_string(),
        ))
    }
}

fn dispatch_thumbnail(path: &str, size_px: u32) -> Result<Value, (i64, String)> {
    #[cfg(windows)]
    {
        win32_impl::get_thumbnail(path, size_px)
    }
    #[cfg(not(windows))]
    {
        let _ = (path, size_px);
        Err((
            JSONRPC_NOT_SUPPORTED_CODE,
            "IShellItemImageFactory thumbnails are only supported on Windows".to_string(),
        ))
    }
}

fn main() {
    let stdin = io::stdin();
    let stdout = io::stdout();
    let mut writer = io::BufWriter::new(stdout.lock());

    for line_result in stdin.lock().lines() {
        let Ok(line) = line_result else {
            break;
        };
        if line.trim().is_empty() {
            continue;
        }
        let response = match serde_json::from_str::<JsonRpcRequest>(&line) {
            Ok(req) => {
                let is_shutdown = req.method == "wf/shutdown";
                let resp = handle_request(&req);
                let encoded = serde_json::to_string(&resp).unwrap_or_else(|e| {
                    format!(r#"{{"jsonrpc":"2.0","id":null,"error":{{"code":-32603,"message":"{e}"}}}}"#)
                });
                let _ = writeln!(writer, "{encoded}");
                let _ = writer.flush();
                if is_shutdown {
                    break;
                }
                continue;
            }
            Err(e) => JsonRpcResponse {
                jsonrpc: "2.0".to_string(),
                id: None,
                result: None,
                error: Some(JsonRpcError {
                    code: -32700,
                    message: format!("Parse error: {e}"),
                    data: None,
                }),
            },
        };
        let encoded = serde_json::to_string(&response).unwrap_or_default();
        let _ = writeln!(writer, "{encoded}");
        let _ = writer.flush();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn initialize_and_ping_roundtrip() {
        let init_req = JsonRpcRequest {
            jsonrpc: "2.0".into(),
            id: Some(1),
            method: "wf/initialize".into(),
            params: json!({}),
        };
        let resp = handle_request(&init_req);
        assert!(resp.error.is_none());
        let res = resp.result.unwrap();
        assert_eq!(res["pluginId"], "win32-shell-bridge");
        assert_eq!(res["protocolVersion"], JSONRPC_PROTOCOL_VERSION);

        let ping_req = JsonRpcRequest {
            jsonrpc: "2.0".into(),
            id: Some(2),
            method: "wf/ping".into(),
            params: json!({}),
        };
        let ping_resp = handle_request(&ping_req);
        assert_eq!(ping_resp.result.unwrap()["pong"], true);
    }

    #[test]
    fn unknown_method_returns_method_not_found() {
        let req = JsonRpcRequest {
            jsonrpc: "2.0".into(),
            id: Some(9),
            method: "nope/unknown".into(),
            params: json!({}),
        };
        let resp = handle_request(&req);
        assert_eq!(resp.error.unwrap().code, -32601);
    }
}
