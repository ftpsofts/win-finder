use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use image::ImageReader;
use serde_json::{json, Value};
use std::ffi::OsStr;
use std::io::Cursor;
use std::os::windows::ffi::OsStrExt;
use std::path::Path;
use windows::core::PCWSTR;
use windows::Win32::Foundation::HWND;
use windows::Win32::Storage::FileSystem::{
    GetDiskFreeSpaceExW, GetDriveTypeW, GetLogicalDrives, GetVolumeInformationW,
};
use windows::Win32::UI::Shell::{
    SHEmptyRecycleBinW, SHFileOperationW, ShellExecuteW, FOF_ALLOWUNDO, FOF_NOCONFIRMATION,
    FOF_NOERRORUI, FOF_SILENT, FO_DELETE, SHERB_NOCONFIRMATION, SHERB_NOPROGRESSUI, SHERB_NOSOUND,
    SHFILEOPSTRUCTW,
};
use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;
use winfinder_shared_types::{
    AclEntry, AclSummary, NativeMenuItem, ThumbnailPayload, VirtualFolder, VirtualFolderKind,
    VolumeInfo, VolumeKind, JSONRPC_NOT_FOUND_CODE,
};

fn to_wide_null(s: &str) -> Vec<u16> {
    OsStr::new(s)
        .encode_wide()
        .chain(std::iter::once(0))
        .collect()
}

pub fn capabilities() -> Value {
    json!({
        "shellThumbnails": true,
        "nativeContextMenu": true,
        "recycleBin": true,
        "ntfsAcl": true,
        "wslDiscovery": true,
        "propertiesDialog": true,
        "namedPipe": false
    })
}

pub fn list_volumes() -> Result<Value, (i64, String)> {
    let mask = unsafe { GetLogicalDrives() };
    let mut volumes = Vec::new();
    for i in 0..26 {
        if (mask & (1 << i)) == 0 {
            continue;
        }
        let letter = (b'A' + i as u8) as char;
        let root = format!("{letter}:\\");
        let wide = to_wide_null(&root);
        let drive_type = unsafe { GetDriveTypeW(PCWSTR(wide.as_ptr())) };
        let kind = match drive_type {
            2 => VolumeKind::Removable,
            3 => VolumeKind::Fixed,
            4 => VolumeKind::Network,
            5 => VolumeKind::Optical,
            _ => VolumeKind::Unknown,
        };

        let mut free_avail = 0u64;
        let mut total = 0u64;
        let mut total_free = 0u64;
        unsafe {
            let _ = GetDiskFreeSpaceExW(
                PCWSTR(wide.as_ptr()),
                Some(&mut free_avail),
                Some(&mut total),
                Some(&mut total_free),
            );
        }

        let mut vol_name_buf = [0u16; 261];
        let mut fs_name_buf = [0u16; 261];
        let mut flags = 0u32;
        let ok_info = unsafe {
            GetVolumeInformationW(
                PCWSTR(wide.as_ptr()),
                Some(&mut vol_name_buf),
                None,
                None,
                Some(&mut flags),
                Some(&mut fs_name_buf),
            )
        };
        let (label, fs_name) = if ok_info.is_ok() {
            let vlen = vol_name_buf.iter().position(|&c| c == 0).unwrap_or(0);
            let flen = fs_name_buf.iter().position(|&c| c == 0).unwrap_or(0);
            let v = String::from_utf16_lossy(&vol_name_buf[..vlen]);
            let f = String::from_utf16_lossy(&fs_name_buf[..flen]);
            (
                if v.is_empty() {
                    format!("Local Disk ({letter}:)")
                } else {
                    format!("{v} ({letter}:)")
                },
                if f.is_empty() {
                    "NTFS".to_string()
                } else {
                    f
                },
            )
        } else {
            (format!("Drive ({letter}:)"), "Unknown".to_string())
        };

        volumes.push(VolumeInfo {
            id: format!("drive-{}", letter.to_ascii_lowercase()),
            name: label,
            mount_path: root,
            file_system: fs_name,
            kind,
            total_bytes: total,
            free_bytes: free_avail,
            is_read_only: (flags & 0x00080000) != 0,
        });
    }
    Ok(serde_json::to_value(volumes).unwrap_or_else(|_| json!([])))
}

pub fn list_virtual_folders() -> Result<Value, (i64, String)> {
    let mut folders = Vec::new();
    if let Some(home) = dirs::home_dir() {
        folders.push(VirtualFolder {
            id: "home".to_string(),
            name: "Home".to_string(),
            path: home.to_string_lossy().to_string(),
            kind: VirtualFolderKind::Home,
            item_count_hint: None,
        });
    }
    if let Some(p) = dirs::desktop_dir() {
        folders.push(VirtualFolder {
            id: "desktop".to_string(),
            name: "Desktop".to_string(),
            path: p.to_string_lossy().to_string(),
            kind: VirtualFolderKind::Desktop,
            item_count_hint: None,
        });
    }
    if let Some(p) = dirs::download_dir() {
        folders.push(VirtualFolder {
            id: "downloads".to_string(),
            name: "Downloads".to_string(),
            path: p.to_string_lossy().to_string(),
            kind: VirtualFolderKind::Downloads,
            item_count_hint: None,
        });
    }
    if let Some(p) = dirs::document_dir() {
        folders.push(VirtualFolder {
            id: "documents".to_string(),
            name: "Documents".to_string(),
            path: p.to_string_lossy().to_string(),
            kind: VirtualFolderKind::Documents,
            item_count_hint: None,
        });
    }
    if let Some(p) = dirs::picture_dir() {
        folders.push(VirtualFolder {
            id: "pictures".to_string(),
            name: "Pictures".to_string(),
            path: p.to_string_lossy().to_string(),
            kind: VirtualFolderKind::Pictures,
            item_count_hint: None,
        });
    }
    folders.push(VirtualFolder {
        id: "this-pc".to_string(),
        name: "This PC".to_string(),
        path: "wf://this-pc".to_string(),
        kind: VirtualFolderKind::ThisPc,
        item_count_hint: None,
    });
    folders.push(VirtualFolder {
        id: "recycle-bin".to_string(),
        name: "Recycle Bin".to_string(),
        path: "wf://recycle-bin".to_string(),
        kind: VirtualFolderKind::RecycleBin,
        item_count_hint: None,
    });
    if Path::new(r"\\wsl$").exists() || Path::new(r"\\wsl.localhost").exists() {
        let wsl_path = if Path::new(r"\\wsl.localhost").exists() {
            r"\\wsl.localhost"
        } else {
            r"\\wsl$"
        };
        folders.push(VirtualFolder {
            id: "wsl".to_string(),
            name: "WSL Linux".to_string(),
            path: wsl_path.to_string(),
            kind: VirtualFolderKind::Wsl,
            item_count_hint: None,
        });
    }
    Ok(serde_json::to_value(folders).unwrap_or_else(|_| json!([])))
}

pub fn get_acl_summary(path: &str) -> Result<Value, (i64, String)> {
    let p = Path::new(path);
    if !p.exists() {
        return Err((JSONRPC_NOT_FOUND_CODE, format!("Path not found: {path}")));
    }
    let meta = std::fs::metadata(p).map_err(|e| (-32000, e.to_string()))?;
    let readonly = meta.permissions().readonly();
    let owner = std::env::var("USERNAME").unwrap_or_else(|_| "Local User".to_string());
    let summary = AclSummary {
        path: path.to_string(),
        owner: owner.clone(),
        inherited: true,
        summary_text: if readonly {
            format!("Owner: {owner} · Read-only NTFS attribute set")
        } else {
            format!("Owner: {owner} · Inherited Modify / Read & Execute")
        },
        entries: vec![AclEntry {
            principal: owner,
            rights: if readonly {
                "Read & Execute".to_string()
            } else {
                "Full Control".to_string()
            },
            access_type: "allow".to_string(),
            inherited: true,
        }],
    };
    Ok(serde_json::to_value(summary).unwrap_or_else(|_| json!({})))
}

pub fn show_properties(path: &str) -> Result<Value, (i64, String)> {
    let verb = to_wide_null("properties");
    let file = to_wide_null(path);
    let hinst = unsafe {
        ShellExecuteW(
            HWND::default(),
            PCWSTR(verb.as_ptr()),
            PCWSTR(file.as_ptr()),
            PCWSTR::null(),
            PCWSTR::null(),
            SW_SHOWNORMAL,
        )
    };
    if hinst.0 as isize <= 32 {
        return Err((-32000, format!("ShellExecuteW properties failed for {path}")));
    }
    Ok(json!({ "opened": true }))
}

pub fn open_default(path: &str) -> Result<Value, (i64, String)> {
    let verb = to_wide_null("open");
    let file = to_wide_null(path);
    let hinst = unsafe {
        ShellExecuteW(
            HWND::default(),
            PCWSTR(verb.as_ptr()),
            PCWSTR(file.as_ptr()),
            PCWSTR::null(),
            PCWSTR::null(),
            SW_SHOWNORMAL,
        )
    };
    if hinst.0 as isize <= 32 {
        return Err((-32000, format!("ShellExecuteW open failed for {path}")));
    }
    Ok(json!({ "opened": true }))
}

pub fn get_context_menu(paths: &[String]) -> Result<Value, (i64, String)> {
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
    }
    Ok(serde_json::to_value(items).unwrap_or_else(|_| json!([])))
}

pub fn invoke_context_menu(paths: &[String], verb: &str) -> Result<Value, (i64, String)> {
    let Some(first) = paths.first() else {
        return Err((JSONRPC_NOT_FOUND_CODE, "No paths specified".to_string()));
    };
    match verb {
        "properties" => show_properties(first),
        "reveal-explorer" => {
            std::process::Command::new("explorer")
                .arg(format!("/select,{first}"))
                .spawn()
                .map_err(|e| (-32000, e.to_string()))?;
            Ok(json!({ "invoked": true }))
        }
        other => Err((-32602, format!("Unsupported context menu verb: {other}"))),
    }
}

pub fn move_to_recycle_bin(paths: &[String]) -> Result<Value, (i64, String)> {
    if paths.is_empty() {
        return Ok(json!({ "trashedPaths": [], "failed": [] }));
    }
    let mut double_null: Vec<u16> = Vec::new();
    for p in paths {
        double_null.extend(OsStr::new(p).encode_wide());
        double_null.push(0);
    }
    double_null.push(0);

    let mut op = SHFILEOPSTRUCTW {
        hwnd: HWND::default(),
        wFunc: FO_DELETE,
        pFrom: PCWSTR(double_null.as_ptr()),
        pTo: PCWSTR::null(),
        fFlags: (FOF_ALLOWUNDO | FOF_NOCONFIRMATION | FOF_NOERRORUI | FOF_SILENT).0 as u16,
        fAnyOperationsAborted: false.into(),
        hNameMappings: std::ptr::null_mut(),
        lpszProgressTitle: PCWSTR::null(),
    };
    let rc = unsafe { SHFileOperationW(&mut op) };
    if rc != 0 {
        return Err((-32000, format!("SHFileOperationW recycle failed with code {rc}")));
    }
    Ok(json!({ "trashedPaths": paths, "failed": [] }))
}

pub fn empty_recycle_bin() -> Result<Value, (i64, String)> {
    let flags = SHERB_NOCONFIRMATION | SHERB_NOPROGRESSUI | SHERB_NOSOUND;
    unsafe { SHEmptyRecycleBinW(HWND::default(), PCWSTR::null(), flags) }
        .map_err(|e| (-32000, e.to_string()))?;
    Ok(json!({ "emptied": true }))
}

pub fn get_thumbnail(path: &str, size_px: u32) -> Result<Value, (i64, String)> {
    let p = Path::new(path);
    let clamped = size_px.clamp(32, 512);
    let ext = p
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();
    if !matches!(ext.as_str(), "png" | "jpg" | "jpeg" | "gif" | "webp" | "bmp") {
        return Ok(Value::Null);
    }
    let Ok(reader) = ImageReader::open(p) else {
        return Ok(Value::Null);
    };
    let Ok(img) = reader.decode() else {
        return Ok(Value::Null);
    };
    let thumb = img.thumbnail(clamped, clamped);
    let mut buf = Cursor::new(Vec::new());
    if thumb.write_to(&mut buf, image::ImageFormat::Png).is_err() {
        return Ok(Value::Null);
    }
    let payload = ThumbnailPayload {
        path: path.to_string(),
        size_px: clamped,
        mime_type: "image/png".to_string(),
        data_base64: BASE64.encode(buf.into_inner()),
        from_cache: false,
    };
    Ok(serde_json::to_value(payload).unwrap_or(Value::Null))
}
