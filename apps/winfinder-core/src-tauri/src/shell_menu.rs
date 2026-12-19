use std::collections::HashSet;
use std::path::Path;
use winfinder_shared_types::{FsError, NativeMenuItem};

/// Parses a Windows registry shell command template like
/// `"C:\Program Files\App\app.exe" --flag "%1"` into `(program, args)`.
pub fn parse_shell_command(template: &str, target_path: &str) -> Option<(String, Vec<String>)> {
    let expanded_env = expand_env_vars(template.trim());
    let mut tokens = split_command_line(&expanded_env);
    if tokens.is_empty() {
        return None;
    }
    let program = tokens.remove(0);
    let mut replaced = false;
    let mut args = Vec::with_capacity(tokens.len() + 1);
    for tok in tokens {
        if tok.contains("%1") || tok.contains("%V") || tok.contains("%v") || tok.contains("%L") || tok.contains("%l") {
            replaced = true;
            args.push(
                tok.replace("%1", target_path)
                    .replace("%V", target_path)
                    .replace("%v", target_path)
                    .replace("%L", target_path)
                    .replace("%l", target_path),
            );
        } else if tok == "%*" {
            replaced = true;
            args.push(target_path.to_string());
        } else {
            args.push(tok);
        }
    }
    if !replaced {
        args.push(target_path.to_string());
    }
    Some((program, args))
}

fn split_command_line(s: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut cur = String::new();
    let mut in_quotes = false;
    let mut started = false;

    for ch in s.chars() {
        match ch {
            '"' => {
                in_quotes = !in_quotes;
                started = true;
            }
            c if c.is_whitespace() && !in_quotes => {
                if started {
                    out.push(std::mem::take(&mut cur));
                    started = false;
                }
            }
            c => {
                cur.push(c);
                started = true;
            }
        }
    }
    if started {
        out.push(cur);
    }
    out
}

fn expand_env_vars(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let chars: Vec<char> = input.chars().collect();
    let mut i = 0;
    while i < chars.len() {
        if chars[i] == '%' {
            if let Some(end_rel) = chars[i + 1..].iter().position(|&c| c == '%') {
                let var: String = chars[i + 1..i + 1 + end_rel].iter().collect();
                if var.len() > 1 && var.chars().all(|c| c.is_ascii_alphanumeric() || c == '_') {
                    if let Ok(val) = std::env::var(&var) {
                        out.push_str(&val);
                        i += end_rel + 2;
                        continue;
                    }
                }
            }
        }
        out.push(chars[i]);
        i += 1;
    }
    out
}

#[cfg(windows)]
fn reg_query(args: &[&str]) -> Option<String> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let out = std::process::Command::new("reg")
        .arg("query")
        .args(args)
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .ok()?;
    if !out.status.success() {
        return None;
    }
    Some(String::from_utf8_lossy(&out.stdout).to_string())
}

#[cfg(windows)]
fn reg_default_value(key: &str) -> Option<String> {
    let out = reg_query(&[key, "/ve"])?;
    parse_reg_value(&out)
}

#[cfg(windows)]
fn reg_named_value(key: &str, name: &str) -> Option<String> {
    let out = reg_query(&[key, "/v", name])?;
    parse_reg_value(&out)
}

#[cfg(windows)]
fn parse_reg_value(output: &str) -> Option<String> {
    for line in output.lines() {
        let trimmed = line.trim();
        for kind in ["REG_EXPAND_SZ", "REG_SZ"] {
            if let Some(idx) = trimmed.find(kind) {
                let val = trimmed[idx + kind.len()..].trim();
                if !val.is_empty() {
                    return Some(val.to_string());
                }
            }
        }
    }
    None
}

#[cfg(windows)]
fn shell_roots_for_path(path: &str) -> Vec<String> {
    let p = Path::new(path);
    let mut classes = Vec::new();
    if p.is_dir() {
        classes.push("Directory".to_string());
        classes.push("Folder".to_string());
        classes.push("AllFilesystemObjects".to_string());
    } else {
        if let Some(ext) = p.extension().and_then(|e| e.to_str()) {
            let dot_ext = format!(".{}", ext.to_ascii_lowercase());
            classes.push(dot_ext.clone());
            // Also include ProgID registered for this extension (e.g., `.py` -> `Python.File`).
            for hive in ["HKCU", "HKLM"] {
                let ext_key = format!(r"{hive}\Software\Classes\{dot_ext}");
                if let Some(prog_id) = reg_default_value(&ext_key) {
                    if !prog_id.is_empty() && !classes.contains(&prog_id) {
                        classes.push(prog_id);
                    }
                    break;
                }
            }
        }
        classes.push("*".to_string());
        classes.push("AllFilesystemObjects".to_string());
    }

    let mut roots = Vec::new();
    for cls in classes {
        roots.push(format!(r"HKCU\Software\Classes\{cls}\shell"));
        roots.push(format!(r"HKLM\Software\Classes\{cls}\shell"));
    }
    roots
}

#[cfg(windows)]
fn clean_menu_label(raw: &str) -> String {
    // Strip Windows accelerator ampersands (e.g., "Open with &Code" -> "Open with Code").
    raw.replace('&', "").trim().to_string()
}

/// Returns `true` only when a shell verb has a real, human-readable label set
/// (rejecting empty/missing names, unresolved `@dll,-id` MUI strings, and raw `{GUID}`s).
pub fn is_valid_verb_label(raw: &str) -> bool {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.starts_with('@') {
        return false;
    }
    if trimmed.starts_with('{') && trimmed.ends_with('}') && trimmed.len() >= 10 {
        return false;
    }
    let cleaned = trimmed.replace('&', "");
    !cleaned.trim().is_empty()
}

#[cfg(windows)]
fn discover_verbs(path: &str) -> Vec<(String, String, String)> {
    // Returns (verb_id, label, command_template)
    let mut out = Vec::new();
    let mut seen_labels = HashSet::new();
    let mut seen_keys = HashSet::new();

    for root in shell_roots_for_path(path) {
        let Some(listing) = reg_query(&[&root]) else {
            continue;
        };
        for line in listing.lines() {
            let trimmed = line.trim();
            if !trimmed.starts_with("HKEY_") || trimmed.eq_ignore_ascii_case(&root) {
                continue;
            }
            let Some(verb_name) = trimmed.rsplit('\\').next() else {
                continue;
            };
            let v_lower = verb_name.to_ascii_lowercase();
            // Skip WinFinder-redundant built-ins and system internal verbs.
            if matches!(
                v_lower.as_str(),
                "explore" | "find" | "opennewprocess" | "opennewtab" | "opennewwindow"
                    | "pintohome" | "pintohomescreen" | "updateencryptionsettings"
            ) {
                continue;
            }
            if !seen_keys.insert(v_lower.clone()) {
                continue;
            }
            let cmd_key = format!(r"{trimmed}\command");
            let Some(cmd_template) = reg_default_value(&cmd_key) else {
                continue;
            };
            if cmd_template.trim().is_empty() {
                continue;
            }
            // Skip hidden/disabled verbs.
            if reg_named_value(trimmed, "LegacyDisable").is_some()
                || reg_named_value(trimmed, "ProgrammaticAccessOnly").is_some()
            {
                continue;
            }
            // Only show verbs that explicitly define a real display name/value (no invented fallbacks).
            let Some(raw_label) = reg_named_value(trimmed, "MUIVerb")
                .filter(|s| is_valid_verb_label(s))
                .or_else(|| reg_default_value(trimmed).filter(|s| is_valid_verb_label(s)))
            else {
                continue;
            };
            let label = clean_menu_label(&raw_label);
            if label.is_empty() || !seen_labels.insert(label.to_ascii_lowercase()) {
                continue;
            }
            let encoded_id = format!("reg:{trimmed}");
            out.push((encoded_id, label, cmd_template));
            if out.len() >= 18 {
                return out;
            }
        }
    }
    out
}

#[cfg(windows)]
pub fn get_native_context_menu(paths: &[String]) -> Vec<NativeMenuItem> {
    let Some(first) = paths.first() else {
        return Vec::new();
    };
    let mut items = Vec::new();
    if paths.len() == 1 {
        items.push(NativeMenuItem {
            id: "win32-open-explorer".to_string(),
            verb: "reveal-explorer".to_string(),
            label: "Show in File Explorer".to_string(),
            enabled: true,
            separator: false,
        });
        items.push(NativeMenuItem {
            id: "win32-properties".to_string(),
            verb: "properties".to_string(),
            label: "Windows Properties…".to_string(),
            enabled: true,
            separator: false,
        });
        for (verb_id, label, _cmd) in discover_verbs(first) {
            items.push(NativeMenuItem {
                id: verb_id.clone(),
                verb: verb_id,
                label,
                enabled: true,
                separator: false,
            });
        }
    }
    items
}

#[cfg(not(windows))]
pub fn get_native_context_menu(_paths: &[String]) -> Vec<NativeMenuItem> {
    Vec::new()
}

#[cfg(windows)]
pub fn invoke_native_context_menu(paths: &[String], verb: &str) -> Result<(), FsError> {
    let Some(first) = paths.first() else {
        return Err(FsError::not_found(""));
    };
    match verb {
        "reveal-explorer" => {
            std::process::Command::new("explorer")
                .arg(format!("/select,{first}"))
                .spawn()
                .map_err(|e| FsError::from_io_error(first, e))?;
            Ok(())
        }
        "properties" => {
            let escaped = first.replace('\'', "''");
            let script = format!(
                "(New-Object -ComObject Shell.Application).NameSpace((Split-Path -LiteralPath '{escaped}')).ParseName((Split-Path -Leaf -LiteralPath '{escaped}')).InvokeVerb('properties')"
            );
            use std::os::windows::process::CommandExt;
            const CREATE_NO_WINDOW: u32 = 0x0800_0000;
            std::process::Command::new("powershell")
                .args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", &script])
                .creation_flags(CREATE_NO_WINDOW)
                .spawn()
                .map_err(|e| FsError::from_io_error(first, e))?;
            Ok(())
        }
        other if other.starts_with("reg:") => {
            let reg_key = &other[4..];
            // Only allow invoking shell verb keys under Software\Classes to prevent arbitrary execution.
            let upper = reg_key.to_ascii_uppercase();
            if !(upper.starts_with(r"HKEY_CURRENT_USER\SOFTWARE\CLASSES\")
                || upper.starts_with(r"HKEY_LOCAL_MACHINE\SOFTWARE\CLASSES\"))
                || !upper.contains(r"\SHELL\")
            {
                return Err(FsError::invalid_path(reg_key, "Refused non-shell registry verb"));
            }
            let cmd_key = format!(r"{reg_key}\command");
            let Some(template) = reg_default_value(&cmd_key) else {
                return Err(FsError::not_found(cmd_key));
            };
            let Some((program, args)) = parse_shell_command(&template, first) else {
                return Err(FsError::io(first, "Empty shell verb command"));
            };
            std::process::Command::new(&program)
                .args(&args)
                .spawn()
                .map_err(|e| FsError::io(&program, format!("Failed to launch {program}: {e}")))?;
            Ok(())
        }
        other => Err(FsError::not_supported(other)),
    }
}

#[cfg(not(windows))]
pub fn invoke_native_context_menu(_paths: &[String], verb: &str) -> Result<(), FsError> {
    Err(FsError::not_supported(verb))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_quoted_shell_command_with_placeholders() {
        let (prog, args) = parse_shell_command(
            r#""C:\Program Files\VS Code\Code.exe" --reuse-window "%1""#,
            r"C:\Users\Demo\file.txt",
        )
        .unwrap();
        assert_eq!(prog, r"C:\Program Files\VS Code\Code.exe");
        assert_eq!(args, vec!["--reuse-window", r"C:\Users\Demo\file.txt"]);
    }

    #[test]
    fn appends_target_when_no_placeholder_present() {
        let (prog, args) = parse_shell_command(r#""notepad.exe""#, r"C:\a.txt").unwrap();
        assert_eq!(prog, "notepad.exe");
        assert_eq!(args, vec![r"C:\a.txt"]);
    }

    #[test]
    fn expands_windows_folder_placeholder() {
        let (_, args) = parse_shell_command(r#"wt.exe -d "%V""#, r"C:\Projects").unwrap();
        assert_eq!(args, vec!["-d", r"C:\Projects"]);
    }

    #[test]
    fn filters_missing_mui_and_guid_verb_labels() {
        assert!(!is_valid_verb_label(""));
        assert!(!is_valid_verb_label("   "));
        assert!(!is_valid_verb_label("&"));
        assert!(!is_valid_verb_label("@efscore.dll,-101"));
        assert!(!is_valid_verb_label("{86ca1aa0-34aa-4e8b-a509-50c905bae2a2}"));
        assert!(is_valid_verb_label("Open with &Code"));
        assert!(is_valid_verb_label("Edit with Notepad++"));
    }
}
