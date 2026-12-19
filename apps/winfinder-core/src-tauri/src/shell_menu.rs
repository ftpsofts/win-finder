#[cfg(windows)]
use std::collections::{HashMap, HashSet};
#[cfg(windows)]
use std::path::Path;
#[cfg(windows)]
use std::sync::{Mutex, OnceLock};
#[cfg(windows)]
use std::time::{Duration, Instant};
use winfinder_shared_types::{FsError, NativeMenuItem};

#[cfg(windows)]
type VerbCacheEntry = (Instant, Vec<(String, String, String)>);
#[cfg(windows)]
const VERB_CACHE_TTL: Duration = Duration::from_secs(30);

#[cfg(windows)]
fn verb_cache() -> &'static Mutex<HashMap<String, VerbCacheEntry>> {
    static CACHE: OnceLock<Mutex<HashMap<String, VerbCacheEntry>>> = OnceLock::new();
    CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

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

fn parse_reg_value(output: &str) -> Option<String> {
    for line in output.lines() {
        let trimmed = line.trim();
        for kind in ["REG_EXPAND_SZ", "REG_SZ"] {
            if let Some(idx) = trimmed.find(kind) {
                let val = trimmed[idx + kind.len()..].trim();
                // Windows `reg.exe` prints literal "(value not set)" when a default value is empty.
                if !val.is_empty() && !val.eq_ignore_ascii_case("(value not set)") {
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
/// (rejecting empty/missing names, `reg.exe`'s `(value not set)`, unresolved `@dll,-id`
/// MUI strings, and raw `{GUID}`s).
pub fn is_valid_verb_label(raw: &str) -> bool {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.starts_with('@') {
        return false;
    }
    let lower = trimmed.to_ascii_lowercase();
    if matches!(lower.as_str(), "(value not set)" | "(default)" | "(none)") {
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
    let p = Path::new(path);
    let cache_key = if p.is_dir() {
        "__dir__".to_string()
    } else {
        p.extension()
            .and_then(|e| e.to_str())
            .map(|s| format!(".{}", s.to_ascii_lowercase()))
            .unwrap_or_else(|| "__file__".to_string())
    };
    if let Ok(guard) = verb_cache().lock() {
        if let Some((at, items)) = guard.get(&cache_key) {
            if at.elapsed() < VERB_CACHE_TTL {
                return items.clone();
            }
        }
    }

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
                break;
            }
        }
        if out.len() >= 18 {
            break;
        }
    }
    if let Ok(mut guard) = verb_cache().lock() {
        guard.insert(cache_key, (Instant::now(), out.clone()));
    }
    out
}

#[cfg(windows)]
use std::path::PathBuf;

#[cfg(windows)]
fn find_executable(exe_name: &str, extra_paths: &[PathBuf]) -> Option<PathBuf> {
    if let Ok(path_var) = std::env::var("PATH") {
        for dir in std::env::split_paths(&path_var) {
            let candidate = dir.join(exe_name);
            if candidate.is_file() {
                return Some(candidate);
            }
        }
    }
    for candidate in extra_paths {
        if candidate.is_file() {
            return Some(candidate.clone());
        }
    }
    None
}

#[cfg(windows)]
fn installed_terminals() -> Vec<(String, String, PathBuf)> {
    // Returns (verb_id, label, executable_path)
    static CACHE: OnceLock<Vec<(String, String, PathBuf)>> = OnceLock::new();
    CACHE
        .get_or_init(|| {
            let mut list = Vec::new();
            let local_app = std::env::var_os("LOCALAPPDATA").map(PathBuf::from);
            let prog_files = std::env::var_os("ProgramFiles").map(PathBuf::from);
            let prog_files_x86 = std::env::var_os("ProgramFiles(x86)").map(PathBuf::from);

            let mut wt_extra = Vec::new();
            if let Some(ref la) = local_app {
                wt_extra.push(la.join(r"Microsoft\WindowsApps\wt.exe"));
            }
            if let Some(p) = find_executable("wt.exe", &wt_extra) {
                list.push(("term:wt".to_string(), "Open in Windows Terminal".to_string(), p));
            }

            let mut pwsh_extra = Vec::new();
            if let Some(ref pf) = prog_files {
                pwsh_extra.push(pf.join(r"PowerShell\7\pwsh.exe"));
            }
            if let Some(p) = find_executable("pwsh.exe", &pwsh_extra) {
                list.push(("term:pwsh".to_string(), "Open in PowerShell 7".to_string(), p));
            }

            if let Some(p) = find_executable("powershell.exe", &[]) {
                list.push(("term:powershell".to_string(), "Open in PowerShell".to_string(), p));
            }

            if let Some(p) = find_executable("cmd.exe", &[]) {
                list.push(("term:cmd".to_string(), "Open in Command Prompt".to_string(), p));
            }

            let mut git_extra = Vec::new();
            if let Some(ref pf) = prog_files {
                git_extra.push(pf.join(r"Git\git-bash.exe"));
            }
            if let Some(ref pf86) = prog_files_x86 {
                git_extra.push(pf86.join(r"Git\git-bash.exe"));
            }
            if let Some(p) = find_executable("git-bash.exe", &git_extra) {
                list.push(("term:git-bash".to_string(), "Open in Git Bash".to_string(), p));
            }

            if let Some(wsl) = find_executable("wsl.exe", &[]) {
                use std::os::windows::process::CommandExt;
                const CREATE_NO_WINDOW: u32 = 0x0800_0000;
                let has_distro = std::process::Command::new(&wsl)
                    .args(["-l", "-q"])
                    .creation_flags(CREATE_NO_WINDOW)
                    .output()
                    .ok()
                    .filter(|o| o.status.success())
                    .map(|o| {
                        // wsl -l -q outputs UTF-16LE on Windows; strip NUL bytes before trimming.
                        let text = String::from_utf8_lossy(&o.stdout).replace('\0', "");
                        text.lines().any(|l| !l.trim().is_empty())
                    })
                    .unwrap_or(false);
                if has_distro {
                    list.push(("term:wsl".to_string(), "Open in WSL".to_string(), wsl));
                }
            }

            list
        })
        .clone()
}

#[cfg(windows)]
pub fn show_properties_on_main_thread(path: &str) -> Result<(), FsError> {
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    use windows::core::PCWSTR;
    use windows::Win32::Foundation::HWND;
    use windows::Win32::System::Com::{
        CoInitializeEx, COINIT_APARTMENTTHREADED, COINIT_DISABLE_OLE1DDE,
    };
    use windows::Win32::UI::Shell::{ShellExecuteExW, SEE_MASK_INVOKEIDLIST, SHELLEXECUTEINFOW};
    use windows::Win32::UI::WindowsAndMessaging::SW_SHOW;

    let verb: Vec<u16> = OsStr::new("properties")
        .encode_wide()
        .chain(std::iter::once(0))
        .collect();
    let file: Vec<u16> = OsStr::new(path)
        .encode_wide()
        .chain(std::iter::once(0))
        .collect();

    unsafe {
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE);
        let mut info = SHELLEXECUTEINFOW {
            cbSize: std::mem::size_of::<SHELLEXECUTEINFOW>() as u32,
            fMask: SEE_MASK_INVOKEIDLIST,
            hwnd: HWND::default(),
            lpVerb: PCWSTR(verb.as_ptr()),
            lpFile: PCWSTR(file.as_ptr()),
            lpParameters: PCWSTR::null(),
            lpDirectory: PCWSTR::null(),
            nShow: SW_SHOW.0,
            ..Default::default()
        };
        ShellExecuteExW(&mut info)
            .map_err(|e| FsError::io(path, format!("Windows Properties failed: {e}")))?;
    }
    Ok(())
}

#[cfg(windows)]
pub fn get_native_context_menu(paths: &[String]) -> Vec<NativeMenuItem> {
    let Some(first) = paths.first() else {
        return Vec::new();
    };
    let mut items = Vec::new();
    if paths.len() == 1 {
        for (verb_id, label, _exe) in installed_terminals() {
            items.push(NativeMenuItem {
                id: verb_id.clone(),
                verb: verb_id,
                label,
                enabled: true,
                separator: false,
            });
        }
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
        "properties" => show_properties_on_main_thread(first),
        verb if verb.starts_with("term:") => {
            use std::os::windows::process::CommandExt;
            const CREATE_NEW_CONSOLE: u32 = 0x0000_0010;

            let p = Path::new(first);
            let target_dir = if p.is_dir() {
                p.to_path_buf()
            } else {
                p.parent().map(Path::to_path_buf).unwrap_or_else(|| p.to_path_buf())
            };
            let dir_str = target_dir.to_string_lossy().to_string();
            let Some((_, _, exe)) = installed_terminals().into_iter().find(|(id, _, _)| id == verb) else {
                return Err(FsError::not_supported(verb));
            };

            let mut cmd = std::process::Command::new(&exe);
            match verb {
                "term:wt" => {
                    cmd.args(["-d", &dir_str]);
                }
                "term:pwsh" => {
                    cmd.args(["-NoExit", "-WorkingDirectory", &dir_str])
                        .creation_flags(CREATE_NEW_CONSOLE);
                }
                "term:powershell" => {
                    cmd.arg("-NoExit")
                        .current_dir(&target_dir)
                        .creation_flags(CREATE_NEW_CONSOLE);
                }
                "term:cmd" => {
                    cmd.arg("/K")
                        .current_dir(&target_dir)
                        .creation_flags(CREATE_NEW_CONSOLE);
                }
                "term:git-bash" => {
                    cmd.arg(format!("--cd={dir_str}"));
                }
                "term:wsl" => {
                    cmd.args(["--cd", &dir_str])
                        .creation_flags(CREATE_NEW_CONSOLE);
                }
                _ => return Err(FsError::not_supported(verb)),
            }
            cmd.spawn()
                .map_err(|e| FsError::io(dir_str, format!("Failed to open terminal: {e}")))?;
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

pub fn is_shell_icon_ext(path: &str) -> bool {
    std::path::Path::new(path)
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| {
            matches!(
                s.to_ascii_lowercase().as_str(),
                "exe" | "msi" | "lnk" | "scr" | "cpl" | "ico"
            )
        })
        .unwrap_or(false)
}

#[cfg(windows)]
pub fn extract_shell_icon(
    path: &str,
    size_px: u32,
) -> Option<winfinder_shared_types::ThumbnailPayload> {
    use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
    use std::ffi::{c_void, OsStr};
    use std::io::Cursor;
    use std::os::windows::ffi::OsStrExt;
    use windows::core::PCWSTR;
    use windows::Win32::Foundation::{HWND, SIZE};
    use windows::Win32::Graphics::Gdi::{
        DeleteObject, GetDC, GetDIBits, GetObjectW, ReleaseDC, BITMAP, BITMAPINFO,
        BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS,
    };
    use windows::Win32::System::Com::{
        CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED, COINIT_DISABLE_OLE1DDE,
    };
    use windows::Win32::UI::Shell::{
        IShellItemImageFactory, SHCreateItemFromParsingName, SIIGBF_BIGGERSIZEOK, SIIGBF_ICONONLY,
    };

    let clamped = size_px.clamp(32, 256);
    let wide: Vec<u16> = OsStr::new(path)
        .encode_wide()
        .chain(std::iter::once(0))
        .collect();

    unsafe {
        let com_hr = CoInitializeEx(None, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE);
        let should_uninit = com_hr.is_ok();
        let result = (|| -> Option<winfinder_shared_types::ThumbnailPayload> {
            let factory: IShellItemImageFactory =
                SHCreateItemFromParsingName(PCWSTR(wide.as_ptr()), None).ok()?;
            let sz = SIZE {
                cx: clamped as i32,
                cy: clamped as i32,
            };
            let hbmp = factory
                .GetImage(sz, SIIGBF_ICONONLY | SIIGBF_BIGGERSIZEOK)
                .ok()?;

            let rgba_opt = (|| -> Option<(u32, u32, Vec<u8>)> {
                let mut bm = BITMAP::default();
                let got = GetObjectW(
                    hbmp,
                    std::mem::size_of::<BITMAP>() as i32,
                    Some(&mut bm as *mut _ as *mut c_void),
                );
                if got == 0 || bm.bmWidth <= 0 || bm.bmHeight <= 0 {
                    return None;
                }
                let w = bm.bmWidth as u32;
                let h = bm.bmHeight as u32;
                let mut bmi = BITMAPINFO {
                    bmiHeader: BITMAPINFOHEADER {
                        biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                        biWidth: bm.bmWidth,
                        // Negative height requests top-down scanlines.
                        biHeight: -bm.bmHeight,
                        biPlanes: 1,
                        biBitCount: 32,
                        biCompression: BI_RGB.0,
                        ..Default::default()
                    },
                    ..Default::default()
                };
                let mut bgra = vec![0u8; (w * h * 4) as usize];
                let hdc = GetDC(HWND::default());
                let rows = GetDIBits(
                    hdc,
                    hbmp,
                    0,
                    h,
                    Some(bgra.as_mut_ptr() as *mut c_void),
                    &mut bmi,
                    DIB_RGB_COLORS,
                );
                ReleaseDC(HWND::default(), hdc);
                if rows == 0 {
                    return None;
                }

                let has_alpha = bgra.chunks_exact(4).any(|px| px[3] != 0);
                for px in bgra.chunks_exact_mut(4) {
                    let (b, g, r, a) = (px[0], px[1], px[2], px[3]);
                    if !has_alpha {
                        px[0] = r;
                        px[1] = g;
                        px[2] = b;
                        px[3] = 255;
                    } else if a == 0 || a == 255 {
                        px[0] = r;
                        px[1] = g;
                        px[2] = b;
                    } else {
                        let af = a as u32;
                        px[0] = (((r as u32) * 255 + af / 2) / af).min(255) as u8;
                        px[1] = (((g as u32) * 255 + af / 2) / af).min(255) as u8;
                        px[2] = (((b as u32) * 255 + af / 2) / af).min(255) as u8;
                    }
                }
                Some((w, h, bgra))
            })();

            let _ = DeleteObject(hbmp);
            let (w, h, rgba) = rgba_opt?;
            let img = image::RgbaImage::from_raw(w, h, rgba)?;
            let mut png = Cursor::new(Vec::new());
            img.write_to(&mut png, image::ImageFormat::Png).ok()?;
            Some(winfinder_shared_types::ThumbnailPayload {
                path: path.to_string(),
                size_px: clamped,
                mime_type: "image/png".to_string(),
                data_base64: BASE64.encode(png.into_inner()),
                from_cache: false,
            })
        })();
        if should_uninit {
            CoUninitialize();
        }
        result
    }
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
        assert!(!is_valid_verb_label("(value not set)"));
        assert!(!is_valid_verb_label("(Value Not Set)"));
        assert!(!is_valid_verb_label("(default)"));
        assert!(!is_valid_verb_label("@efscore.dll,-101"));
        assert!(!is_valid_verb_label("{86ca1aa0-34aa-4e8b-a509-50c905bae2a2}"));
        assert!(is_valid_verb_label("Open with &Code"));
        assert!(is_valid_verb_label("Edit with Notepad++"));
        assert_eq!(parse_reg_value("    (Default)    REG_SZ    (value not set)"), None);
        assert_eq!(
            parse_reg_value("    MUIVerb    REG_SZ    Open with Code"),
            Some("Open with Code".to_string())
        );
    }
}
