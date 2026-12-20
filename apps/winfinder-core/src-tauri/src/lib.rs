pub mod chrome;
pub mod engine;
pub mod launch;
pub mod pdf_tools;
pub mod plugin_protocol;
pub mod remote_commands;
pub mod shell_menu;
pub mod sidecar;

use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use engine::{
    shared_lru_cache, zip_compress, zip_compress_with_options, zip_extract,
    zip_extract_with_options, zip_inspect, zip_list, zip_test, DebouncedWatcher,
    EnumerationCoordinator, PersistenceStore, ThumbnailLruCache,
};
use launch::LaunchTarget;
use linux_fs_fallback::LinuxFsProvider;
use plugin_protocol::{resolve_plugin_asset, PLUGIN_CSP_HEADER};
use sidecar::{SidecarState, SidecarSupervisor};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, State};
use winfinder_shared_types::{
    AclSummary, ColorTag, ConflictStrategy, DirListing, FileEntry, FsError, FsErrorCode,
    FsProvider, MetadataStore, NativeMenuItem, PdfEncryptOptions, PdfInfo, ReadDirOptions,
    SidecarStatusEvent, SystemInfo, ThumbnailPayload, TrashResult, VirtualFolder, VolumeInfo,
    ZipCompressOptions, ZipEntryInfo, ZipExtractOptions, ZipExtractReport, ZipInspectResult,
    ZipTestReport,
};

pub struct AppState {
    pub provider: Arc<dyn FsProvider>,
    pub coordinator: Arc<EnumerationCoordinator>,
    pub thumb_cache: Arc<ThumbnailLruCache>,
    pub watcher: Arc<DebouncedWatcher>,
    pub persistence: Arc<PersistenceStore>,
    pub plugin_registry: Mutex<HashMap<String, PathBuf>>,
    pub sidecar: Arc<SidecarSupervisor>,
    pub ftp: Arc<winfinder_ftp_client::FtpSessionManager>,
    pub ssh: Arc<winfinder_ssh_client::SshSessionManager>,
    pub initial_launch_target: Mutex<Option<LaunchTarget>>,
    pub ctx_menu_payload: Mutex<Option<serde_json::Value>>,
}

#[tauri::command]
fn wf_take_launch_target(state: State<'_, AppState>) -> Option<LaunchTarget> {
    state
        .initial_launch_target
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .take()
}

#[tauri::command]
async fn wf_get_system_info(state: State<'_, AppState>) -> Result<SystemInfo, FsError> {
    let home = dirs::home_dir()
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_else(|| "/".to_string());
    Ok(SystemInfo {
        app_version: env!("CARGO_PKG_VERSION").to_string(),
        tauri_version: tauri::VERSION.to_string(),
        platform_tier: chrome::detect_platform_tier(),
        os_name: std::env::consts::OS.to_string(),
        arch: std::env::consts::ARCH.to_string(),
        provider_id: state.provider.id().to_string(),
        provider_capabilities: state.provider.capabilities(),
        home_path: home,
    })
}

#[tauri::command]
async fn wf_read_dir(
    state: State<'_, AppState>,
    path: String,
    options: ReadDirOptions,
) -> Result<DirListing, FsError> {
    let cancel = state.coordinator.begin(&options.tab_id, options.request_id);
    let watcher = state.watcher.clone();
    let watch_path = path.clone();
    let res = state
        .provider
        .read_dir(&path, options.clone(), cancel)
        .await;
    state.coordinator.finish(&options.tab_id, options.request_id);
    // Skip watching transient ColumnView/ListView peeks so peeking subfolders never locks them.
    if !options.tab_id.starts_with("col-") && !options.tab_id.starts_with("exp-") {
        let owner = options.tab_id.clone();
        tokio::task::spawn_blocking(move || {
            let _ = watcher.watch_for_owner(&owner, &watch_path);
        });
    }

    let mut listing = res?;
    let meta = state.persistence.get_metadata();
    for entry in &mut listing.entries {
        let key = winfinder_shared_types::normalize_cache_path(&entry.path);
        if let Some(tags) = meta.tags_by_path.get(&key) {
            entry.tags = tags.clone();
        }
    }
    Ok(listing)
}

#[tauri::command]
async fn wf_search_dir(
    state: State<'_, AppState>,
    root: String,
    query: String,
    include_hidden: bool,
    tab_id: String,
    request_id: u64,
) -> Result<Vec<FileEntry>, FsError> {
    let needle = query.trim().to_lowercase();
    if needle.is_empty() {
        return Ok(Vec::new());
    }
    let search_owner = format!("search:{tab_id}");
    let cancel = state.coordinator.begin(&search_owner, request_id);
    let persistence = state.persistence.clone();

    let res = tokio::task::spawn_blocking(move || {
        use walkdir::WalkDir;
        const MAX_RESULTS: usize = 500;
        let mut results = Vec::new();
        let meta = persistence.get_metadata();

        let is_hidden_entry = |entry: &walkdir::DirEntry| -> bool {
            let name = entry.file_name().to_string_lossy();
            if name.starts_with('.') {
                return true;
            }
            #[cfg(windows)]
            {
                use std::os::windows::fs::MetadataExt;
                if let Ok(m) = entry.metadata() {
                    const FILE_ATTRIBUTE_HIDDEN: u32 = 0x2;
                    return (m.file_attributes() & FILE_ATTRIBUTE_HIDDEN) != 0;
                }
            }
            false
        };

        let walker = WalkDir::new(&root)
            .min_depth(1)
            .follow_links(false)
            .into_iter()
            .filter_entry(|e| {
                if e.depth() == 0 {
                    return true;
                }
                include_hidden || !is_hidden_entry(e)
            });

        for item in walker {
            if cancel.is_cancelled() || results.len() >= MAX_RESULTS {
                break;
            }
            let Ok(dir_entry) = item else {
                continue;
            };
            let name = dir_entry.file_name().to_string_lossy().to_lowercase();
            if !name.contains(&needle) {
                continue;
            }
            if let Ok(mut entry) = LinuxFsProvider::build_entry(dir_entry.path()) {
                let key = winfinder_shared_types::normalize_cache_path(&entry.path);
                if let Some(tags) = meta.tags_by_path.get(&key) {
                    entry.tags = tags.clone();
                }
                results.push(entry);
            }
        }
        results
    })
    .await
    .map_err(|e| FsError::io("search", e))?;

    state.coordinator.finish(&search_owner, request_id);
    Ok(res)
}

#[tauri::command]
fn wf_cancel_request(
    state: State<'_, AppState>,
    tab_id: String,
    request_id: Option<u64>,
) -> bool {
    state.coordinator.cancel(&tab_id, request_id)
}

#[tauri::command]
async fn wf_stat(state: State<'_, AppState>, path: String) -> Result<FileEntry, FsError> {
    let mut entry = state.provider.stat(&path).await?;
    let meta = state.persistence.get_metadata();
    let key = winfinder_shared_types::normalize_cache_path(&entry.path);
    if let Some(tags) = meta.tags_by_path.get(&key) {
        entry.tags = tags.clone();
    }
    Ok(entry)
}

#[tauri::command]
async fn wf_list_volumes(state: State<'_, AppState>) -> Result<Vec<VolumeInfo>, FsError> {
    state.provider.list_volumes().await
}

#[tauri::command]
async fn wf_list_virtual_folders(state: State<'_, AppState>) -> Result<Vec<VirtualFolder>, FsError> {
    state.provider.list_virtual_folders().await
}

#[tauri::command]
async fn wf_get_thumbnail(
    state: State<'_, AppState>,
    path: String,
    size_px: u32,
) -> Result<Option<ThumbnailPayload>, FsError> {
    let key = ThumbnailLruCache::make_key(&path, size_px);
    if let Some(hit) = state.thumb_cache.get(&key) {
        return Ok(Some(hit));
    }
    #[cfg(windows)]
    if shell_menu::is_shell_icon_ext(&path) {
        let p = path.clone();
        if let Ok(Some(icon)) =
            tokio::task::spawn_blocking(move || shell_menu::extract_shell_icon(&p, size_px)).await
        {
            state.thumb_cache.insert(key, icon.clone());
            return Ok(Some(icon));
        }
    }
    if let Some(generated) = state.provider.get_thumbnail(&path, size_px).await? {
        state.thumb_cache.insert(key, generated.clone());
        return Ok(Some(generated));
    }
    Ok(None)
}

#[tauri::command]
async fn wf_create_dir(state: State<'_, AppState>, path: String) -> Result<FileEntry, FsError> {
    state.provider.create_dir(&path).await
}

#[tauri::command]
async fn wf_create_file(state: State<'_, AppState>, path: String) -> Result<FileEntry, FsError> {
    state.provider.create_file(&path).await
}

#[tauri::command]
async fn wf_rename(
    state: State<'_, AppState>,
    from: String,
    to: String,
) -> Result<FileEntry, FsError> {
    let released = state.watcher.unwatch_subtree(&from);
    let mut last_res = state.provider.rename(&from, &to).await;
    // notify's Windows unwatch closes ReadDirectoryChangesW handles asynchronously.
    if cfg!(windows) {
        let mut attempts = 0;
        while attempts < 8 {
            match &last_res {
                Err(e) if e.code == FsErrorCode::AccessDenied => {
                    attempts += 1;
                    tokio::time::sleep(Duration::from_millis(20)).await;
                    last_res = state.provider.rename(&from, &to).await;
                }
                _ => break,
            }
        }
    }
    if last_res.is_err() && !released.is_empty() {
        for (owner, path) in released {
            let _ = state.watcher.watch_for_owner(&owner, &path);
        }
    }
    last_res
}

#[tauri::command]
async fn wf_copy(
    state: State<'_, AppState>,
    from: String,
    to: String,
    strategy: ConflictStrategy,
) -> Result<FileEntry, FsError> {
    state.provider.copy(&from, &to, strategy).await
}

#[tauri::command]
async fn wf_move(
    state: State<'_, AppState>,
    from: String,
    to: String,
    strategy: ConflictStrategy,
) -> Result<FileEntry, FsError> {
    let released = state.watcher.unwatch_subtree(&from);
    let res = state.provider.move_item(&from, &to, strategy).await;
    if res.is_err() && !released.is_empty() {
        for (owner, path) in released {
            let _ = state.watcher.watch_for_owner(&owner, &path);
        }
    }
    res
}

#[tauri::command]
async fn wf_trash(state: State<'_, AppState>, paths: Vec<String>) -> Result<TrashResult, FsError> {
    for p in &paths {
        let _ = state.watcher.unwatch_subtree(p);
    }
    state.provider.trash(&paths).await
}

#[tauri::command]
async fn wf_delete_permanent(
    state: State<'_, AppState>,
    paths: Vec<String>,
) -> Result<(), FsError> {
    for p in &paths {
        let _ = state.watcher.unwatch_subtree(p);
    }
    state.provider.delete_permanent(&paths).await
}

#[tauri::command]
async fn wf_restore_trash(
    state: State<'_, AppState>,
    items: Vec<String>,
) -> Result<(), FsError> {
    state.provider.restore_from_trash(&items).await
}

#[tauri::command]
async fn wf_empty_trash(state: State<'_, AppState>) -> Result<(), FsError> {
    state.provider.empty_trash().await
}

#[tauri::command]
async fn wf_open_default(state: State<'_, AppState>, path: String) -> Result<(), FsError> {
    #[cfg(windows)]
    {
        let _ = state;
        return tokio::task::spawn_blocking(move || {
            use std::ffi::OsStr;
            use std::os::windows::ffi::OsStrExt;
            use windows::core::PCWSTR;
            use windows::Win32::Foundation::HWND;
            use windows::Win32::UI::Shell::ShellExecuteW;
            use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

            let file: Vec<u16> = OsStr::new(&path)
                .encode_wide()
                .chain(std::iter::once(0))
                .collect();
            let hinst = unsafe {
                ShellExecuteW(
                    HWND::default(),
                    PCWSTR::null(),
                    PCWSTR(file.as_ptr()),
                    PCWSTR::null(),
                    PCWSTR::null(),
                    SW_SHOWNORMAL,
                )
            };
            if hinst.0 as isize <= 32 {
                return Err(FsError::io(
                    &path,
                    format!(
                        "No default handler available (ShellExecuteW code {})",
                        hinst.0 as isize
                    ),
                ));
            }
            Ok(())
        })
        .await
        .map_err(|e| FsError::io("open", e))?;
    }
    #[cfg(not(windows))]
    {
        state.provider.open_default(&path).await
    }
}

#[tauri::command]
async fn wf_show_properties(
    app: AppHandle,
    state: State<'_, AppState>,
    path: String,
) -> Result<(), FsError> {
    #[cfg(windows)]
    {
        let _ = state;
        let Some(win) = app.get_webview_window("main") else {
            return Err(FsError::io("properties", "Main window not available"));
        };
        let (tx, rx) = tokio::sync::oneshot::channel();
        win.run_on_main_thread(move || {
            let _ = tx.send(shell_menu::show_properties_on_main_thread(&path));
        })
        .map_err(|e| FsError::io("properties", e))?;
        return rx.await.map_err(|e| FsError::io("properties", e))?;
    }
    #[cfg(not(windows))]
    {
        let _ = app;
        state.provider.show_properties(&path).await
    }
}

#[tauri::command]
async fn wf_get_acl_summary(
    state: State<'_, AppState>,
    path: String,
) -> Result<AclSummary, FsError> {
    state.provider.get_acl_summary(&path).await
}

#[tauri::command]
async fn wf_get_native_context_menu(
    state: State<'_, AppState>,
    paths: Vec<String>,
) -> Result<Vec<NativeMenuItem>, FsError> {
    if cfg!(windows) {
        return tokio::task::spawn_blocking(move || shell_menu::get_native_context_menu(&paths))
            .await
            .map_err(|e| FsError::io("context-menu", e));
    }
    state.provider.get_native_context_menu(&paths).await
}

#[tauri::command]
async fn wf_invoke_native_context_menu(
    app: AppHandle,
    state: State<'_, AppState>,
    paths: Vec<String>,
    verb: String,
) -> Result<(), FsError> {
    if cfg!(windows) {
        // Properties dialog is modeless on the calling thread's message loop, so invoke it
        // on WinFinder's main UI thread or Windows closes the dialog when a worker exits.
        #[cfg(windows)]
        if verb == "properties" {
            let Some(win) = app.get_webview_window("main") else {
                return Err(FsError::io("properties", "Main window not available"));
            };
            let first = paths.first().cloned().unwrap_or_default();
            let (tx, rx) = tokio::sync::oneshot::channel();
            win.run_on_main_thread(move || {
                let _ = tx.send(shell_menu::show_properties_on_main_thread(&first));
            })
            .map_err(|e| FsError::io("properties", e))?;
            return rx.await.map_err(|e| FsError::io("properties", e))?;
        }
        let _ = app;
        return tokio::task::spawn_blocking(move || shell_menu::invoke_native_context_menu(&paths, &verb))
            .await
            .map_err(|e| FsError::io("context-menu", e))?;
    }
    let _ = app;
    state.provider.invoke_native_context_menu(&paths, &verb).await
}

#[tauri::command]
async fn wf_read_text_preview(path: String, max_bytes: Option<usize>) -> Result<String, FsError> {
    let limit = max_bytes.unwrap_or(512 * 1024).min(2 * 1024 * 1024);
    tokio::task::spawn_blocking(move || {
        use std::io::Read;
        let mut f = std::fs::File::open(&path).map_err(|e| FsError::from_io_error(&path, e))?;
        let mut buf = vec![0u8; limit];
        let n = f.read(&mut buf).map_err(|e| FsError::from_io_error(&path, e))?;
        buf.truncate(n);
        Ok(String::from_utf8_lossy(&buf).to_string())
    })
    .await
    .map_err(|e| FsError::io("preview", e))?
}

#[tauri::command]
async fn wf_read_binary_base64(path: String, max_bytes: Option<usize>) -> Result<String, FsError> {
    let limit = max_bytes.unwrap_or(16 * 1024 * 1024).min(32 * 1024 * 1024);
    tokio::task::spawn_blocking(move || {
        let meta = std::fs::metadata(&path).map_err(|e| FsError::from_io_error(&path, e))?;
        if meta.len() as usize > limit {
            return Err(FsError::io(&path, "File exceeds preview byte limit"));
        }
        let bytes = std::fs::read(&path).map_err(|e| FsError::from_io_error(&path, e))?;
        Ok(BASE64.encode(bytes))
    })
    .await
    .map_err(|e| FsError::io("binary", e))?
}

#[tauri::command]
async fn wf_zip_list(zip_path: String) -> Result<Vec<ZipEntryInfo>, FsError> {
    tokio::task::spawn_blocking(move || zip_list(&zip_path))
        .await
        .map_err(|e| FsError::io("zip", e))?
}

#[tauri::command]
async fn wf_zip_extract(zip_path: String, dest_dir: String) -> Result<(), FsError> {
    tokio::task::spawn_blocking(move || zip_extract(&zip_path, &dest_dir))
        .await
        .map_err(|e| FsError::io("zip", e))?
}

#[tauri::command]
async fn wf_zip_compress(sources: Vec<String>, output_zip: String) -> Result<(), FsError> {
    tokio::task::spawn_blocking(move || zip_compress(&sources, &output_zip))
        .await
        .map_err(|e| FsError::io("zip", e))?
}

#[tauri::command]
async fn wf_zip_inspect(zip_path: String) -> Result<ZipInspectResult, FsError> {
    tokio::task::spawn_blocking(move || zip_inspect(&zip_path))
        .await
        .map_err(|e| FsError::io("zip", e))?
}

#[tauri::command]
async fn wf_zip_compress_with_options(
    sources: Vec<String>,
    options: ZipCompressOptions,
) -> Result<(), FsError> {
    tokio::task::spawn_blocking(move || zip_compress_with_options(&sources, &options))
        .await
        .map_err(|e| FsError::io("zip", e))?
}

#[tauri::command]
async fn wf_zip_extract_with_options(
    zip_path: String,
    options: ZipExtractOptions,
) -> Result<ZipExtractReport, FsError> {
    tokio::task::spawn_blocking(move || zip_extract_with_options(&zip_path, &options))
        .await
        .map_err(|e| FsError::io("zip", e))?
}

#[tauri::command]
async fn wf_zip_test(
    zip_path: String,
    password: Option<String>,
) -> Result<ZipTestReport, FsError> {
    tokio::task::spawn_blocking(move || zip_test(&zip_path, password.as_deref()))
        .await
        .map_err(|e| FsError::io("zip", e))?
}

#[tauri::command]
async fn wf_pdf_info(path: String) -> Result<PdfInfo, FsError> {
    tokio::task::spawn_blocking(move || pdf_tools::pdf_info(&path))
        .await
        .map_err(|e| FsError::io("pdf", e))?
}

#[tauri::command]
async fn wf_pdf_unlock_base64(path: String, password: String) -> Result<String, FsError> {
    tokio::task::spawn_blocking(move || {
        let bytes = pdf_tools::pdf_decrypt_to_bytes(&path, &password)?;
        Ok(BASE64.encode(bytes))
    })
    .await
    .map_err(|e| FsError::io("pdf", e))?
}

#[tauri::command]
async fn wf_pdf_set_password(options: PdfEncryptOptions) -> Result<String, FsError> {
    tokio::task::spawn_blocking(move || pdf_tools::pdf_set_password(&options))
        .await
        .map_err(|e| FsError::io("pdf", e))?
}

#[tauri::command]
async fn wf_pdf_remove_password(
    path: String,
    password: String,
    output_path: Option<String>,
) -> Result<String, FsError> {
    tokio::task::spawn_blocking(move || {
        pdf_tools::pdf_remove_password(&path, &password, output_path.as_deref())
    })
    .await
    .map_err(|e| FsError::io("pdf", e))?
}

#[tauri::command]
fn wf_get_metadata(state: State<'_, AppState>) -> MetadataStore {
    state.persistence.get_metadata()
}

#[tauri::command]
fn wf_set_tags(
    state: State<'_, AppState>,
    paths: Vec<String>,
    tags: Vec<ColorTag>,
) -> Result<MetadataStore, FsError> {
    state.persistence.update_metadata(|m| {
        for p in paths {
            let key = winfinder_shared_types::normalize_cache_path(&p);
            if tags.is_empty() {
                m.tags_by_path.remove(&key);
            } else {
                m.tags_by_path.insert(key, tags.clone());
            }
        }
    })
}

#[tauri::command]
fn wf_save_settings(
    state: State<'_, AppState>,
    settings: serde_json::Value,
) -> Result<(), FsError> {
    state.persistence.save_json_atomic("settings.json", &settings)
}

#[tauri::command]
fn wf_load_settings(state: State<'_, AppState>) -> Option<serde_json::Value> {
    state.persistence.load_json_file("settings.json")
}

#[tauri::command]
async fn wf_get_sidecar_status(state: State<'_, AppState>) -> Result<SidecarStatusEvent, FsError> {
    let st = state.sidecar.state().await;
    let label = match st {
        SidecarState::Stopped => "stopped",
        SidecarState::Starting => "starting",
        SidecarState::Ready => "ready",
        SidecarState::Restarting => "restarting",
        SidecarState::CircuitOpen => "circuit-open",
    };
    Ok(SidecarStatusEvent {
        plugin_id: state.sidecar.plugin_id().to_string(),
        state: label.to_string(),
        restart_count: 0,
        last_error: None,
    })
}

#[tauri::command]
fn wf_open_ctx_menu(
    app: AppHandle,
    state: State<'_, AppState>,
    payload: serde_json::Value,
    client_x: f64,
    client_y: f64,
    width: f64,
    height: f64,
) -> Result<(), FsError> {
    use tauri::{LogicalSize, PhysicalPosition};
    *state
        .ctx_menu_payload
        .lock()
        .unwrap_or_else(|e| e.into_inner()) = Some(payload.clone());

    let Some(main_win) = app.get_webview_window("main") else {
        return Err(FsError::io("ctx-menu", "Main window not available"));
    };
    let Some(ctx_win) = app.get_webview_window("wf-ctx-menu") else {
        return Err(FsError::io("ctx-menu", "Context menu window not available"));
    };

    let scale = main_win.scale_factor().unwrap_or(1.0);
    let inner = main_win.inner_position().unwrap_or(PhysicalPosition::new(0, 0));
    let pad_left = (12.0 * scale).round() as i32;
    let pad_top = (8.0 * scale).round() as i32;
    let raw_x = inner.x + (client_x * scale).round() as i32;
    let raw_y = inner.y + (client_y * scale).round() as i32;
    let phys_w = (width.max(200.0) * scale).round() as i32;
    let phys_h = (height.max(60.0) * scale).round() as i32;

    // Clamp against the monitor bounds (NOT the main window) so the menu can freely
    // extend outside WinFinder while staying on-screen.
    let (target_x, target_y) = if let Ok(Some(mon)) = main_win.current_monitor() {
        let mp = mon.position();
        let ms = mon.size();
        let left = mp.x;
        let top = mp.y;
        let right = left + ms.width as i32 - 4;
        let bottom = top + ms.height as i32 - 4;
        let x = if raw_x - pad_left + phys_w > right {
            (raw_x + pad_left - phys_w).max(left + 4)
        } else {
            (raw_x - pad_left).clamp(left + 4, (right - phys_w).max(left + 4))
        };
        let y = if raw_y - pad_top + phys_h > bottom {
            (raw_y + pad_top - phys_h).max(top + 4)
        } else {
            (raw_y - pad_top).clamp(top + 4, (bottom - phys_h).max(top + 4))
        };
        (x, y)
    } else {
        (raw_x - pad_left, raw_y - pad_top)
    };

    let _ = ctx_win.set_size(LogicalSize::new(width.max(200.0), height.max(60.0)));
    let _ = ctx_win.set_position(PhysicalPosition::new(target_x, target_y));
    let _ = ctx_win.emit("ctx-menu://open", payload);
    let _ = ctx_win.show();
    let _ = ctx_win.set_focus();
    Ok(())
}

#[tauri::command]
fn wf_update_ctx_menu(
    app: AppHandle,
    state: State<'_, AppState>,
    payload: serde_json::Value,
) -> Result<(), FsError> {
    *state
        .ctx_menu_payload
        .lock()
        .unwrap_or_else(|e| e.into_inner()) = Some(payload.clone());
    if let Some(ctx_win) = app.get_webview_window("wf-ctx-menu") {
        let _ = ctx_win.emit("ctx-menu://open", payload);
    }
    Ok(())
}

#[tauri::command]
fn wf_resize_ctx_menu(app: AppHandle, width: f64, height: f64) -> Result<(), FsError> {
    use tauri::{LogicalSize, PhysicalPosition};
    let Some(ctx_win) = app.get_webview_window("wf-ctx-menu") else {
        return Ok(());
    };
    let scale = ctx_win.scale_factor().unwrap_or(1.0);
    let clamped_w = width.clamp(220.0, 340.0);
    let mut clamped_h = height.clamp(40.0, 820.0);

    let monitor = ctx_win
        .current_monitor()
        .ok()
        .flatten()
        .or_else(|| app.get_webview_window("main").and_then(|w| w.current_monitor().ok().flatten()));
    if let Some(mon) = monitor {
        let mp = mon.position();
        let ms = mon.size();
        let max_mon_h = (ms.height as f64 / scale) - 8.0;
        if clamped_h > max_mon_h {
            clamped_h = max_mon_h.max(120.0);
        }
        let phys_h = (clamped_h * scale).round() as i32;
        if let Ok(pos) = ctx_win.outer_position() {
            let bottom = mp.y + ms.height as i32 - 4;
            if pos.y + phys_h > bottom {
                let new_y = (bottom - phys_h).max(mp.y + 4);
                let _ = ctx_win.set_position(PhysicalPosition::new(pos.x, new_y));
            }
        }
    }
    let _ = ctx_win.set_size(LogicalSize::new(clamped_w, clamped_h));
    Ok(())
}

#[tauri::command]
fn wf_get_ctx_menu_payload(state: State<'_, AppState>) -> Option<serde_json::Value> {
    state
        .ctx_menu_payload
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .clone()
}

#[tauri::command]
fn wf_ctx_menu_select(app: AppHandle, action_id: Option<String>) -> Result<(), FsError> {
    if let Some(ctx_win) = app.get_webview_window("wf-ctx-menu") {
        let _ = ctx_win.hide();
    }
    if let Some(main_win) = app.get_webview_window("main") {
        if let Some(id) = action_id {
            let _ = main_win.emit("ctx-menu://action", id);
        }
        let _ = main_win.set_focus();
    }
    Ok(())
}

#[tauri::command]
fn wf_hide_ctx_menu(app: AppHandle) {
    if let Some(ctx_win) = app.get_webview_window("wf-ctx-menu") {
        if ctx_win.is_visible().unwrap_or(false) {
            let _ = ctx_win.hide();
        }
    }
}

#[tauri::command]
fn wf_start_window_drag(app: AppHandle) {
    let Some(win) = app.get_webview_window("main") else {
        return;
    };
    #[cfg(windows)]
    {
        use std::ffi::c_void;
        use std::sync::atomic::{AtomicBool, Ordering};
        use windows::Win32::Foundation::{HWND, POINT, RECT};
        use windows::Win32::UI::Input::KeyboardAndMouse::{
            GetAsyncKeyState, VK_LBUTTON, VK_RBUTTON,
        };
        use windows::Win32::UI::WindowsAndMessaging::{
            GetCursorPos, GetSystemMetrics, GetWindowRect, IsWindow, IsZoomed, SetWindowPos,
            ShowWindow, SM_SWAPBUTTON, SWP_ASYNCWINDOWPOS, SWP_NOACTIVATE, SWP_NOSIZE,
            SWP_NOZORDER, SW_RESTORE,
        };

        static DRAG_ACTIVE: AtomicBool = AtomicBool::new(false);
        struct DragGuard;
        impl Drop for DragGuard {
            fn drop(&mut self) {
                DRAG_ACTIVE.store(false, Ordering::Release);
            }
        }

        let btn = if unsafe { GetSystemMetrics(SM_SWAPBUTTON) } != 0 {
            VK_RBUTTON
        } else {
            VK_LBUTTON
        };
        let is_down = move || unsafe { (GetAsyncKeyState(btn.0 as i32) as u16) & 0x8000 != 0 };
        if !is_down() {
            return;
        }
        if DRAG_ACTIVE
            .compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
            .is_err()
        {
            return;
        }

        let Ok(raw_hwnd) = win.hwnd() else {
            DRAG_ACTIVE.store(false, Ordering::Release);
            return;
        };
        let hwnd_val = raw_hwnd.0 as isize;
        let hwnd = HWND(hwnd_val as *mut c_void);

        let mut start_cursor = POINT::default();
        let mut rect = RECT::default();
        if unsafe { GetCursorPos(&mut start_cursor) }.is_err()
            || unsafe { GetWindowRect(hwnd, &mut rect) }.is_err()
        {
            DRAG_ACTIVE.store(false, Ordering::Release);
            return;
        }

        // Restore maximized window proportionally under the cursor before tracking.
        let (start_x, start_y) = if unsafe { IsZoomed(hwnd) }.as_bool() {
            let max_w = (rect.right - rect.left).max(1) as f64;
            let ratio = ((start_cursor.x - rect.left) as f64 / max_w).clamp(0.1, 0.9);
            let _ = unsafe { ShowWindow(hwnd, SW_RESTORE) };
            let mut restored = RECT::default();
            if unsafe { GetWindowRect(hwnd, &mut restored) }.is_ok() {
                let rw = (restored.right - restored.left) as f64;
                (
                    start_cursor.x - (rw * ratio).round() as i32,
                    start_cursor.y - 20,
                )
            } else {
                (rect.left, rect.top)
            }
        } else {
            (rect.left, rect.top)
        };

        // Direct cursor-tracking loop avoids WebView2 eating WM_MOUSEMOVE/WM_LBUTTONUP
        // from DefWindowProcW's modal WM_NCLBUTTONDOWN move loop.
        std::thread::spawn(move || {
            let _guard = DragGuard;
            let hwnd = HWND(hwnd_val as *mut c_void);
            let mut last_x = i32::MIN;
            let mut last_y = i32::MIN;
            loop {
                if !is_down() || !unsafe { IsWindow(hwnd) }.as_bool() {
                    break;
                }
                let mut cur = POINT::default();
                if unsafe { GetCursorPos(&mut cur) }.is_err() {
                    break;
                }
                let nx = start_x + (cur.x - start_cursor.x);
                let ny = start_y + (cur.y - start_cursor.y);
                if nx != last_x || ny != last_y {
                    last_x = nx;
                    last_y = ny;
                    let _ = unsafe {
                        SetWindowPos(
                            hwnd,
                            HWND::default(),
                            nx,
                            ny,
                            0,
                            0,
                            SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_ASYNCWINDOWPOS,
                        )
                    };
                }
                std::thread::sleep(Duration::from_millis(8));
            }
        });
    }
    #[cfg(not(windows))]
    {
        let _ = win.start_dragging();
    }
}

#[tauri::command]
fn wf_apply_vibrancy(app: AppHandle, preference: String) {
    if let Some(win) = app.get_webview_window("main") {
        chrome::apply_window_vibrancy(&win, &preference);
    }
}

#[tauri::command]
async fn wf_start_os_drag(app: AppHandle, paths: Vec<String>) -> Result<bool, FsError> {
    if paths.is_empty() {
        return Ok(false);
    }
    #[cfg(windows)]
    {
        let valid_paths: Vec<PathBuf> = paths
            .into_iter()
            .map(PathBuf::from)
            .filter(|p| p.exists())
            .collect();
        if valid_paths.is_empty() {
            return Ok(false);
        }
        let Some(win) = app.get_webview_window("main") else {
            return Err(FsError::io("drag", "Main window not available"));
        };
        let win_for_drag = win.clone();
        let preview_bytes = include_bytes!("../icons/32x32.png").to_vec();
        let _ = win.run_on_main_thread(move || {
            let item = drag::DragItem::Files(valid_paths);
            let image = drag::Image::Raw(preview_bytes);
            let options = drag::Options {
                skip_animatation_on_cancel_or_failure: false,
                mode: drag::DragMode::Copy,
            };
            let _ = drag::start_drag(
                &win_for_drag,
                item,
                image,
                |_result, _cursor_pos| {},
                options,
            );
        });
        Ok(true)
    }
    #[cfg(not(windows))]
    {
        let _ = (app, paths);
        Err(FsError::not_supported("osDragOut"))
    }
}

fn locate_sidecar_binary() -> PathBuf {
    let bin_name = if cfg!(windows) {
        "win32-shell-bridge.exe"
    } else {
        "win32-shell-bridge"
    };
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            let sibling = dir.join(bin_name);
            if sibling.exists() {
                return sibling;
            }
        }
    }
    PathBuf::from(bin_name)
}

fn install_panic_logger(data_root: &std::path::Path) {
    let log_path = data_root.join("crash.log");
    std::panic::set_hook(Box::new(move |info| {
        use std::io::Write;
        if let Some(parent) = log_path.parent() {
            let _ = std::fs::create_dir_all(parent);
        }
        if let Ok(mut f) = std::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(&log_path)
        {
            let _ = writeln!(f, "WinFinder panic: {info}");
        }
    }));
}

pub fn run() {
    let initial_launch_target = launch::parse_launch_target(std::env::args().skip(1));
    if let Some(ref target) = initial_launch_target {
        if launch::try_forward_to_existing(target) {
            return;
        }
    }

    let provider: Arc<dyn FsProvider> = Arc::new(LinuxFsProvider::new());
    let coordinator = Arc::new(EnumerationCoordinator::new());
    let thumb_cache = shared_lru_cache();
    let watcher = Arc::new(DebouncedWatcher::new(75));
    let data_root = dirs::data_local_dir()
        .unwrap_or_else(std::env::temp_dir)
        .join("WinFinder");
    install_panic_logger(&data_root);
    let ftp_manager = Arc::new(winfinder_ftp_client::FtpSessionManager::open(
        data_root.join("connections"),
    ));
    let ssh_manager = Arc::new(winfinder_ssh_client::SshSessionManager::open(
        data_root.join("connections"),
    ));
    let ftp_for_setup = ftp_manager.clone();
    let ssh_for_setup = ssh_manager.clone();
    let persistence = Arc::new(PersistenceStore::open(data_root));
    let sidecar = Arc::new(SidecarSupervisor::new(
        "win32-shell-bridge",
        locate_sidecar_binary(),
    ));

    let watcher_for_setup = watcher.clone();
    let sidecar_for_setup = sidecar.clone();

    tauri::Builder::default()
        .manage(AppState {
            provider,
            coordinator,
            thumb_cache,
            watcher,
            persistence,
            plugin_registry: Mutex::new(HashMap::new()),
            sidecar,
            ftp: ftp_manager,
            ssh: ssh_manager,
            initial_launch_target: Mutex::new(initial_launch_target),
            ctx_menu_payload: Mutex::new(None),
        })
        .register_uri_scheme_protocol("wf-plugin", |ctx, request| {
            let app = ctx.app_handle();
            let state = app.state::<AppState>();
            let uri = request.uri();
            let plugin_id = uri.host().unwrap_or("");
            let asset_path = uri.path().trim_start_matches('/');
            let registry = state
                .plugin_registry
                .lock()
                .unwrap_or_else(|e| e.into_inner());
            match resolve_plugin_asset(&registry, plugin_id, asset_path) {
                Ok((bytes, mime)) => tauri::http::Response::builder()
                    .status(200)
                    .header("Content-Type", mime)
                    .header("Content-Security-Policy", PLUGIN_CSP_HEADER)
                    .header("X-Content-Type-Options", "nosniff")
                    .body(bytes)
                    .unwrap_or_else(|_| {
                        tauri::http::Response::builder()
                            .status(500)
                            .body(Vec::new())
                            .expect("fallback response")
                    }),
                Err((status, msg)) => tauri::http::Response::builder()
                    .status(status)
                    .header("Content-Type", "text/plain; charset=utf-8")
                    .header("X-Content-Type-Options", "nosniff")
                    .body(msg.into_bytes())
                    .unwrap_or_else(|_| {
                        tauri::http::Response::builder()
                            .status(500)
                            .body(Vec::new())
                            .expect("fallback error response")
                    }),
            }
        })
        .setup(move |app| {
            if let Some(win) = app.get_webview_window("main") {
                chrome::apply_window_vibrancy(&win, "acrylic-dark");
            }
            // Pre-create a hidden transparent popup window for the macOS context menu so it
            // opens instantly and can float freely outside the WinFinder main window bounds.
            if let Ok(ctx_win) = tauri::WebviewWindowBuilder::new(
                app,
                "wf-ctx-menu",
                tauri::WebviewUrl::App("index.html?window=context-menu".into()),
            )
            .title("")
            .decorations(false)
            .transparent(true)
            .always_on_top(true)
            .skip_taskbar(true)
            .shadow(false)
            .resizable(false)
            .visible(false)
            .inner_size(264.0, 260.0)
            .build()
            {
                chrome::disable_window_border(&ctx_win);
                let ctx_for_blur = ctx_win.clone();
                ctx_win.on_window_event(move |ev| {
                    if let tauri::WindowEvent::Focused(false) = ev {
                        let _ = ctx_for_blur.hide();
                    }
                });
            }
            let handle = app.handle().clone();
            let ftp_handle = handle.clone();
            let ssh_handle = handle.clone();
            tauri::async_runtime::spawn(async move {
                let h_log = ftp_handle.clone();
                let h_prog = ftp_handle.clone();
                ftp_for_setup
                    .set_sinks(
                        Arc::new(move |ev| {
                            let _ = h_log.emit("ftp://log", ev);
                        }),
                        Arc::new(move |ev| {
                            let _ = h_prog.emit("ftp://progress", ev);
                        }),
                    )
                    .await;
                let s_log = ssh_handle.clone();
                let s_prog = ssh_handle.clone();
                ssh_for_setup
                    .set_sinks(
                        Arc::new(move |ev| {
                            let _ = s_log.emit("ssh://log", ev);
                        }),
                        Arc::new(move |ev| {
                            let _ = s_prog.emit("ssh://progress", ev);
                        }),
                    )
                    .await;
            });
            let rt_handle = tauri::async_runtime::handle();
            let _ = watcher_for_setup.start_on(rt_handle.inner(), move |ev| {
                let _ = handle.emit("fs://changed", ev);
            });
            launch::spawn_launch_listener(app.handle().clone());
            tauri::async_runtime::spawn(async move {
                if sidecar_for_setup.start().await.is_ok() {
                    let _ = sidecar_for_setup
                        .call("wf/ping", serde_json::json!({}), Duration::from_secs(2))
                        .await;
                }
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            wf_get_system_info,
            wf_take_launch_target,
            wf_read_dir,
            wf_search_dir,
            wf_cancel_request,
            wf_stat,
            wf_list_volumes,
            wf_list_virtual_folders,
            wf_get_thumbnail,
            wf_create_dir,
            wf_create_file,
            wf_rename,
            wf_copy,
            wf_move,
            wf_trash,
            wf_delete_permanent,
            wf_restore_trash,
            wf_empty_trash,
            wf_open_default,
            wf_show_properties,
            wf_get_acl_summary,
            wf_get_native_context_menu,
            wf_invoke_native_context_menu,
            wf_read_text_preview,
            wf_read_binary_base64,
            wf_zip_list,
            wf_zip_extract,
            wf_zip_compress,
            wf_zip_inspect,
            wf_zip_compress_with_options,
            wf_zip_extract_with_options,
            wf_zip_test,
            wf_pdf_info,
            wf_pdf_unlock_base64,
            wf_pdf_set_password,
            wf_pdf_remove_password,
            wf_get_metadata,
            wf_set_tags,
            wf_save_settings,
            wf_load_settings,
            wf_get_sidecar_status,
            wf_open_ctx_menu,
            wf_update_ctx_menu,
            wf_resize_ctx_menu,
            wf_get_ctx_menu_payload,
            wf_ctx_menu_select,
            wf_hide_ctx_menu,
            wf_start_window_drag,
            wf_apply_vibrancy,
            wf_start_os_drag,
            remote_commands::wf_ftp_list_profiles,
            remote_commands::wf_ftp_save_profile,
            remote_commands::wf_ftp_delete_profile,
            remote_commands::wf_ftp_connect,
            remote_commands::wf_ftp_disconnect,
            remote_commands::wf_ftp_list_dir,
            remote_commands::wf_ftp_mkdir,
            remote_commands::wf_ftp_rename,
            remote_commands::wf_ftp_delete,
            remote_commands::wf_ftp_chmod,
            remote_commands::wf_ftp_raw_command,
            remote_commands::wf_ftp_read_text,
            remote_commands::wf_ftp_write_text,
            remote_commands::wf_ftp_upload,
            remote_commands::wf_ftp_download,
            remote_commands::wf_ftp_cancel_transfer,
            remote_commands::wf_ftp_compare_dirs,
            remote_commands::wf_ssh_list_profiles,
            remote_commands::wf_ssh_save_profile,
            remote_commands::wf_ssh_delete_profile,
            remote_commands::wf_ssh_import_config,
            remote_commands::wf_ssh_discover_keys,
            remote_commands::wf_ssh_generate_key,
            remote_commands::wf_ssh_trust_host_key,
            remote_commands::wf_ssh_connect,
            remote_commands::wf_ssh_disconnect,
            remote_commands::wf_ssh_list_dir,
            remote_commands::wf_ssh_mkdir,
            remote_commands::wf_ssh_rename,
            remote_commands::wf_ssh_delete,
            remote_commands::wf_ssh_chmod,
            remote_commands::wf_ssh_read_text,
            remote_commands::wf_ssh_write_text,
            remote_commands::wf_ssh_upload,
            remote_commands::wf_ssh_download,
            remote_commands::wf_ssh_cancel_transfer,
            remote_commands::wf_ssh_exec,
            remote_commands::wf_ssh_start_tunnel,
            remote_commands::wf_ssh_stop_tunnel,
            remote_commands::wf_ssh_list_tunnels,
            remote_commands::wf_ssh_compare_dirs,
        ])
        .run(tauri::generate_context!())
        .expect("error while running WinFinder");
}
