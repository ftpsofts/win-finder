pub mod chrome;
pub mod engine;
pub mod plugin_protocol;
pub mod sidecar;

use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use engine::{
    shared_lru_cache, zip_compress, zip_extract, zip_list, DebouncedWatcher,
    EnumerationCoordinator, PersistenceStore, ThumbnailLruCache,
};
use linux_fs_fallback::LinuxFsProvider;
use plugin_protocol::{resolve_plugin_asset, PLUGIN_CSP_HEADER};
use sidecar::{SidecarState, SidecarSupervisor};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, State};
use winfinder_shared_types::{
    AclSummary, ColorTag, ConflictStrategy, DirListing, FileEntry, FsError, FsProvider,
    MetadataStore, NativeMenuItem, ReadDirOptions, SidecarStatusEvent, SystemInfo,
    ThumbnailPayload, TrashResult, VirtualFolder, VolumeInfo, ZipEntryInfo,
};

pub struct AppState {
    pub provider: Arc<dyn FsProvider>,
    pub coordinator: Arc<EnumerationCoordinator>,
    pub thumb_cache: Arc<ThumbnailLruCache>,
    pub watcher: Arc<DebouncedWatcher>,
    pub persistence: Arc<PersistenceStore>,
    pub plugin_registry: Mutex<HashMap<String, PathBuf>>,
    pub sidecar: Arc<SidecarSupervisor>,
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
    tokio::task::spawn_blocking(move || {
        let _ = watcher.watch(&watch_path);
    });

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
    state.provider.rename(&from, &to).await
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
    state.provider.move_item(&from, &to, strategy).await
}

#[tauri::command]
async fn wf_trash(state: State<'_, AppState>, paths: Vec<String>) -> Result<TrashResult, FsError> {
    state.provider.trash(&paths).await
}

#[tauri::command]
async fn wf_delete_permanent(
    state: State<'_, AppState>,
    paths: Vec<String>,
) -> Result<(), FsError> {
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
    state.provider.open_default(&path).await
}

#[tauri::command]
async fn wf_show_properties(state: State<'_, AppState>, path: String) -> Result<(), FsError> {
    state.provider.show_properties(&path).await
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
    state.provider.get_native_context_menu(&paths).await
}

#[tauri::command]
async fn wf_invoke_native_context_menu(
    state: State<'_, AppState>,
    paths: Vec<String>,
    verb: String,
) -> Result<(), FsError> {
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
    let provider: Arc<dyn FsProvider> = Arc::new(LinuxFsProvider::new());
    let coordinator = Arc::new(EnumerationCoordinator::new());
    let thumb_cache = shared_lru_cache();
    let watcher = Arc::new(DebouncedWatcher::new(75));
    let data_root = dirs::data_local_dir()
        .unwrap_or_else(std::env::temp_dir)
        .join("WinFinder");
    install_panic_logger(&data_root);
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
                chrome::apply_window_vibrancy(&win, "mica");
            }
            let handle = app.handle().clone();
            let rt_handle = tauri::async_runtime::handle();
            let _ = watcher_for_setup.start_on(rt_handle.inner(), move |ev| {
                let _ = handle.emit("fs://changed", ev);
            });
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
            wf_read_dir,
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
            wf_get_metadata,
            wf_set_tags,
            wf_save_settings,
            wf_load_settings,
            wf_get_sidecar_status,
            wf_apply_vibrancy,
            wf_start_os_drag,
        ])
        .run(tauri::generate_context!())
        .expect("error while running WinFinder");
}
