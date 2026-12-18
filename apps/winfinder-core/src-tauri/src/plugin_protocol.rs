use percent_encoding::percent_decode_str;
use std::collections::HashMap;
use std::path::{Component, Path, PathBuf};

pub const PLUGIN_CSP_HEADER: &str =
    "default-src 'none'; script-src wf-plugin:; style-src 'unsafe-inline' wf-plugin:; img-src wf-plugin: data:; connect-src 'none'";

/// Validates a plugin ID (`^[a-z0-9][a-z0-9-_]{1,63}$`).
pub fn is_valid_plugin_id(id: &str) -> bool {
    let bytes = id.as_bytes();
    if bytes.len() < 2 || bytes.len() > 64 {
        return false;
    }
    let first = bytes[0];
    if !(first.is_ascii_lowercase() || first.is_ascii_digit()) {
        return false;
    }
    bytes
        .iter()
        .all(|&b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-' || b == b'_')
}

/// Strictly sanitizes a relative asset path requested via `wf-plugin://<id>/<path>`.
pub fn sanitize_plugin_relative_path(raw: &str) -> Option<PathBuf> {
    if raw.is_empty() || raw.contains('\0') || raw.contains('\\') {
        return None;
    }
    let decoded = percent_decode_str(raw).decode_utf8().ok()?;
    let trimmed = decoded.trim_start_matches('/');
    if trimmed.is_empty()
        || trimmed.contains('\0')
        || trimmed.contains('\\')
        || (trimmed.len() >= 2 && trimmed.as_bytes()[1] == b':')
    {
        return None;
    }

    let mut clean = PathBuf::new();
    for segment in trimmed.split('/') {
        if segment.is_empty() || segment == "." || segment == ".." {
            return None;
        }
        let p = Path::new(segment);
        let mut comps = p.components();
        match (comps.next(), comps.next()) {
            (Some(Component::Normal(s)), None) => clean.push(s),
            _ => return None,
        }
    }
    if clean.as_os_str().is_empty() {
        None
    } else {
        Some(clean)
    }
}

pub fn mime_for_allowed_extension(path: &Path) -> Option<&'static str> {
    let ext = path.extension()?.to_str()?.to_ascii_lowercase();
    match ext.as_str() {
        "js" | "mjs" => Some("text/javascript; charset=utf-8"),
        "css" => Some("text/css; charset=utf-8"),
        "json" => Some("application/json; charset=utf-8"),
        "svg" => Some("image/svg+xml"),
        "png" => Some("image/png"),
        "jpg" | "jpeg" => Some("image/jpeg"),
        "webp" => Some("image/webp"),
        "woff2" => Some("font/woff2"),
        _ => None,
    }
}

/// Resolves a `wf-plugin://<plugin_id>/<asset_path>` request against registered plugin roots.
/// Enforces canonical prefix containment to block traversal and symlink escape attacks.
pub fn resolve_plugin_asset(
    registry: &HashMap<String, PathBuf>,
    plugin_id: &str,
    raw_asset_path: &str,
) -> Result<(Vec<u8>, &'static str), (u16, String)> {
    if !is_valid_plugin_id(plugin_id) {
        return Err((400, "Invalid plugin id".to_string()));
    }
    let Some(root) = registry.get(plugin_id) else {
        return Err((404, format!("Plugin not registered: {plugin_id}")));
    };
    let Some(rel) = sanitize_plugin_relative_path(raw_asset_path) else {
        return Err((400, "Rejected unsafe plugin asset path".to_string()));
    };
    let canonical_root =
        std::fs::canonicalize(root).map_err(|e| (500, format!("Plugin root unavailable: {e}")))?;
    let candidate = canonical_root.join(&rel);
    let canonical_candidate =
        std::fs::canonicalize(&candidate).map_err(|_| (404, "Asset not found".to_string()))?;

    if !canonical_candidate.starts_with(&canonical_root) {
        return Err((403, "Path escape blocked".to_string()));
    }
    if !canonical_candidate.is_file() {
        return Err((403, "Directories are not servable".to_string()));
    }
    let Some(mime) = mime_for_allowed_extension(&canonical_candidate) else {
        return Err((415, "Disallowed asset extension".to_string()));
    };
    let bytes =
        std::fs::read(&canonical_candidate).map_err(|e| (500, format!("Read failed: {e}")))?;
    Ok((bytes, mime))
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn sanitizes_and_blocks_traversal_attempts() {
        assert_eq!(
            sanitize_plugin_relative_path("dist/index.js"),
            Some(PathBuf::from("dist").join("index.js"))
        );
        assert!(sanitize_plugin_relative_path("../secret.js").is_none());
        assert!(sanitize_plugin_relative_path("a/%2e%2e/b.js").is_none());
        assert!(sanitize_plugin_relative_path("a\\b.js").is_none());
        assert!(sanitize_plugin_relative_path("C:/Windows/win.ini").is_none());
        assert!(sanitize_plugin_relative_path("index.js%00.png").is_none());
        assert!(sanitize_plugin_relative_path("./index.js").is_none());
    }

    #[test]
    fn resolves_allowed_assets_and_rejects_disallowed_extensions() {
        let dir = tempdir().unwrap();
        std::fs::write(dir.path().join("index.js"), b"export default {};").unwrap();
        std::fs::write(dir.path().join("bad.exe"), b"MZ").unwrap();

        let mut reg = HashMap::new();
        reg.insert("sample-plugin".to_string(), dir.path().to_path_buf());

        let (bytes, mime) = resolve_plugin_asset(&reg, "sample-plugin", "index.js").unwrap();
        assert_eq!(bytes, b"export default {};");
        assert!(mime.starts_with("text/javascript"));

        let err = resolve_plugin_asset(&reg, "sample-plugin", "bad.exe").unwrap_err();
        assert_eq!(err.0, 415);

        let err_trav =
            resolve_plugin_asset(&reg, "sample-plugin", "..%2fsecret.js").unwrap_err();
        assert_eq!(err_trav.0, 400);
    }
}
