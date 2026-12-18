use lru::LruCache;
use notify::{Event, RecommendedWatcher, RecursiveMode, Watcher};
use std::collections::{HashMap, HashSet};
use std::io::{Read, Write};
use std::num::NonZeroUsize;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tokio::sync::mpsc;
use tokio_util::sync::CancellationToken;
use walkdir::WalkDir;
use winfinder_shared_types::{
    normalize_cache_path, FsChangeEvent, FsError, MetadataStore, ThumbnailPayload, ZipEntryInfo,
};
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

/// Tracks one active CancellationToken per tab so rapid folder navigation cancels stale listings.
#[derive(Debug, Default)]
pub struct EnumerationCoordinator {
    tokens: Mutex<HashMap<String, (u64, CancellationToken)>>,
}

impl EnumerationCoordinator {
    pub fn new() -> Self {
        Self::default()
    }

    /// Cancels any previous listing for `tab_id` and returns a fresh token for `request_id`.
    pub fn begin(&self, tab_id: &str, request_id: u64) -> CancellationToken {
        let mut map = self.tokens.lock().unwrap_or_else(|e| e.into_inner());
        if let Some((_, prev)) = map.remove(tab_id) {
            prev.cancel();
        }
        let token = CancellationToken::new();
        map.insert(tab_id.to_string(), (request_id, token.clone()));
        token
    }

    /// Explicitly cancels an in-flight request matching `tab_id` (and optional `request_id`).
    pub fn cancel(&self, tab_id: &str, request_id: Option<u64>) -> bool {
        let mut map = self.tokens.lock().unwrap_or_else(|e| e.into_inner());
        match (map.get(tab_id), request_id) {
            (Some((active_id, _)), Some(req)) if *active_id != req => false,
            (Some(_), _) => {
                if let Some((_, tok)) = map.remove(tab_id) {
                    tok.cancel();
                }
                true
            }
            (None, _) => false,
        }
    }

    pub fn finish(&self, tab_id: &str, request_id: u64) {
        let mut map = self.tokens.lock().unwrap_or_else(|e| e.into_inner());
        if matches!(map.get(tab_id), Some((id, _)) if *id == request_id) {
            map.remove(tab_id);
        }
    }
}

/// Cache key uniquely identifying a thumbnail by canonical path, mtime, byte size, and px size.
#[derive(Debug, Clone, Hash, PartialEq, Eq)]
pub struct ThumbCacheKey {
    pub normalized_path: String,
    pub modified_unix_ms: i64,
    pub size_bytes: u64,
    pub size_px: u32,
}

/// Byte-budgeted thread-safe LRU thumbnail cache (default 64 MiB).
pub struct ThumbnailLruCache {
    inner: Mutex<ThumbCacheInner>,
    max_bytes: usize,
}

struct ThumbCacheInner {
    cache: LruCache<ThumbCacheKey, (ThumbnailPayload, usize)>,
    current_bytes: usize,
}

impl ThumbnailLruCache {
    pub fn new(max_bytes: usize) -> Self {
        let cap = NonZeroUsize::new(4096).unwrap_or(NonZeroUsize::MIN);
        Self {
            inner: Mutex::new(ThumbCacheInner {
                cache: LruCache::new(cap),
                current_bytes: 0,
            }),
            max_bytes,
        }
    }

    pub fn get(&self, key: &ThumbCacheKey) -> Option<ThumbnailPayload> {
        let mut inner = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        inner.cache.get(key).map(|(payload, _)| {
            let mut copy = payload.clone();
            copy.from_cache = true;
            copy
        })
    }

    pub fn insert(&self, key: ThumbCacheKey, payload: ThumbnailPayload) {
        let cost = payload.data_base64.len() + payload.path.len() + 64;
        if cost > self.max_bytes {
            return;
        }
        let mut inner = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        if let Some((_, old_cost)) = inner.cache.pop(&key) {
            inner.current_bytes = inner.current_bytes.saturating_sub(old_cost);
        }
        while inner.current_bytes + cost > self.max_bytes {
            if let Some((_, (_, evicted_cost))) = inner.cache.pop_lru() {
                inner.current_bytes = inner.current_bytes.saturating_sub(evicted_cost);
            } else {
                break;
            }
        }
        inner.current_bytes += cost;
        inner.cache.put(key, (payload, cost));
    }

    pub fn make_key(path: &str, size_px: u32) -> ThumbCacheKey {
        let meta = std::fs::metadata(path).ok();
        let size_bytes = meta.as_ref().map(|m| m.len()).unwrap_or(0);
        let modified_unix_ms = meta
            .and_then(|m| m.modified().ok())
            .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
            .map(|d| d.as_millis() as i64)
            .unwrap_or(0);
        ThumbCacheKey {
            normalized_path: normalize_cache_path(path),
            modified_unix_ms,
            size_bytes,
            size_px,
        }
    }

    #[cfg(test)]
    pub fn bytes_used(&self) -> usize {
        self.inner.lock().unwrap_or_else(|e| e.into_inner()).current_bytes
    }
}

/// Debounced filesystem watcher batching OS events within a 50–100ms window (default 75ms).
pub struct DebouncedWatcher {
    watcher: Mutex<Option<RecommendedWatcher>>,
    watched: Mutex<HashMap<PathBuf, usize>>,
    debounce_ms: u64,
}

impl DebouncedWatcher {
    pub fn new(debounce_ms: u64) -> Self {
        Self {
            watcher: Mutex::new(None),
            watched: Mutex::new(HashMap::new()),
            debounce_ms: debounce_ms.clamp(50, 100),
        }
    }

    pub fn start<F>(&self, on_batch: F) -> Result<(), FsError>
    where
        F: Fn(FsChangeEvent) + Send + 'static,
    {
        self.start_on(&tokio::runtime::Handle::current(), on_batch)
    }

    pub fn start_on<F>(&self, handle: &tokio::runtime::Handle, on_batch: F) -> Result<(), FsError>
    where
        F: Fn(FsChangeEvent) + Send + 'static,
    {
        let (tx, mut rx) = mpsc::unbounded_channel::<notify::Result<Event>>();
        let watcher = notify::recommended_watcher(move |res| {
            let _ = tx.send(res);
        })
        .map_err(|e| FsError::io("watcher", e))?;

        *self.watcher.lock().unwrap_or_else(|e| e.into_inner()) = Some(watcher);

        let debounce = Duration::from_millis(self.debounce_ms);
        handle.spawn(async move {
            let mut pending_paths: HashSet<String> = HashSet::new();
            let mut pending_kinds: HashSet<String> = HashSet::new();
            while let Some(first) = rx.recv().await {
                Self::record_event(first, &mut pending_paths, &mut pending_kinds);
                let deadline = tokio::time::sleep(debounce);
                tokio::pin!(deadline);
                loop {
                    tokio::select! {
                        maybe_ev = rx.recv() => {
                            match maybe_ev {
                                Some(ev) => Self::record_event(ev, &mut pending_paths, &mut pending_kinds),
                                None => break,
                            }
                        }
                        _ = &mut deadline => break,
                    }
                }
                if !pending_paths.is_empty() {
                    let affected: Vec<String> = pending_paths.drain().collect();
                    let kinds: Vec<String> = pending_kinds.drain().collect();
                    let parent = Path::new(&affected[0])
                        .parent()
                        .map(|p| p.to_string_lossy().to_string())
                        .unwrap_or_else(|| affected[0].clone());
                    on_batch(FsChangeEvent {
                        path: parent,
                        kinds,
                        affected_paths: affected,
                    });
                }
            }
        });
        Ok(())
    }

    fn record_event(
        ev: notify::Result<Event>,
        paths: &mut HashSet<String>,
        kinds: &mut HashSet<String>,
    ) {
        let Ok(event) = ev else { return };
        let kind_label = match event.kind {
            notify::EventKind::Create(_) => "created",
            notify::EventKind::Modify(_) => "modified",
            notify::EventKind::Remove(_) => "removed",
            _ => "modified",
        };
        kinds.insert(kind_label.to_string());
        for p in event.paths {
            paths.insert(p.to_string_lossy().to_string());
        }
    }

    pub fn watch(&self, path: &str) -> Result<(), FsError> {
        let buf = PathBuf::from(path);
        if !buf.exists() {
            return Err(FsError::not_found(path));
        }
        let mut refs = self.watched.lock().unwrap_or_else(|e| e.into_inner());
        let count = refs.entry(buf.clone()).or_insert(0);
        if *count == 0 {
            if let Some(w) = self.watcher.lock().unwrap_or_else(|e| e.into_inner()).as_mut() {
                w.watch(&buf, RecursiveMode::NonRecursive)
                    .map_err(|e| FsError::io(path, e))?;
            }
        }
        *count += 1;
        Ok(())
    }

    pub fn unwatch(&self, path: &str) {
        let buf = PathBuf::from(path);
        let mut refs = self.watched.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(count) = refs.get_mut(&buf) {
            if *count <= 1 {
                refs.remove(&buf);
                if let Some(w) = self.watcher.lock().unwrap_or_else(|e| e.into_inner()).as_mut() {
                    let _ = w.unwatch(&buf);
                }
            } else {
                *count -= 1;
            }
        }
    }
}

/// Safe ZIP inspection, extraction (with zip-slip protection), and compression.
pub fn zip_list(zip_path: &str) -> Result<Vec<ZipEntryInfo>, FsError> {
    let file = std::fs::File::open(zip_path).map_err(|e| FsError::from_io_error(zip_path, e))?;
    let mut archive = ZipArchive::new(file).map_err(|e| FsError::io(zip_path, e))?;
    let mut entries = Vec::with_capacity(archive.len());
    for i in 0..archive.len() {
        let entry = archive.by_index(i).map_err(|e| FsError::io(zip_path, e))?;
        entries.push(ZipEntryInfo {
            name: entry.name().to_string(),
            size_bytes: entry.size(),
            compressed_bytes: entry.compressed_size(),
            is_dir: entry.is_dir(),
        });
    }
    Ok(entries)
}

pub fn zip_extract(zip_path: &str, dest_dir: &str) -> Result<(), FsError> {
    let file = std::fs::File::open(zip_path).map_err(|e| FsError::from_io_error(zip_path, e))?;
    let mut archive = ZipArchive::new(file).map_err(|e| FsError::io(zip_path, e))?;
    let dest = Path::new(dest_dir);
    std::fs::create_dir_all(dest).map_err(|e| FsError::from_io_error(dest_dir, e))?;
    let canonical_dest =
        std::fs::canonicalize(dest).map_err(|e| FsError::from_io_error(dest_dir, e))?;

    for i in 0..archive.len() {
        let mut entry = archive.by_index(i).map_err(|e| FsError::io(zip_path, e))?;
        let Some(safe_name) = entry.enclosed_name().map(|p| p.to_path_buf()) else {
            return Err(FsError::invalid_path(entry.name(), "Zip-slip path rejected"));
        };
        let out_path = canonical_dest.join(safe_name);
        if entry.is_dir() {
            std::fs::create_dir_all(&out_path)
                .map_err(|e| FsError::from_io_error(out_path.to_string_lossy(), e))?;
        } else {
            if let Some(parent) = out_path.parent() {
                std::fs::create_dir_all(parent)
                    .map_err(|e| FsError::from_io_error(parent.to_string_lossy(), e))?;
            }
            let mut out_file = std::fs::File::create(&out_path)
                .map_err(|e| FsError::from_io_error(out_path.to_string_lossy(), e))?;
            std::io::copy(&mut entry, &mut out_file)
                .map_err(|e| FsError::from_io_error(out_path.to_string_lossy(), e))?;
        }
    }
    Ok(())
}

pub fn zip_compress(sources: &[String], output_zip: &str) -> Result<(), FsError> {
    let out_file =
        std::fs::File::create(output_zip).map_err(|e| FsError::from_io_error(output_zip, e))?;
    let mut writer = ZipWriter::new(out_file);
    let options = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);

    for src in sources {
        let src_path = Path::new(src);
        if !src_path.exists() {
            return Err(FsError::not_found(src));
        }
        if src_path.is_file() {
            let name = src_path
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or("file");
            writer
                .start_file(name, options)
                .map_err(|e| FsError::io(output_zip, e))?;
            let mut f = std::fs::File::open(src_path).map_err(|e| FsError::from_io_error(src, e))?;
            let mut buf = Vec::new();
            f.read_to_end(&mut buf)
                .map_err(|e| FsError::from_io_error(src, e))?;
            writer
                .write_all(&buf)
                .map_err(|e| FsError::io(output_zip, e))?;
        } else {
            let base_parent = src_path.parent().unwrap_or_else(|| Path::new(""));
            for entry in WalkDir::new(src_path).into_iter().filter_map(|e| e.ok()) {
                let p = entry.path();
                let rel = p
                    .strip_prefix(base_parent)
                    .unwrap_or(p)
                    .to_string_lossy()
                    .replace('\\', "/");
                if p.is_dir() {
                    let _ = writer.add_directory(format!("{rel}/"), options);
                } else {
                    writer
                        .start_file(&rel, options)
                        .map_err(|e| FsError::io(output_zip, e))?;
                    let mut f = std::fs::File::open(p)
                        .map_err(|e| FsError::from_io_error(p.to_string_lossy(), e))?;
                    let mut buf = Vec::new();
                    f.read_to_end(&mut buf)
                        .map_err(|e| FsError::from_io_error(p.to_string_lossy(), e))?;
                    writer
                        .write_all(&buf)
                        .map_err(|e| FsError::io(output_zip, e))?;
                }
            }
        }
    }
    writer.finish().map_err(|e| FsError::io(output_zip, e))?;
    Ok(())
}

/// Atomic JSON persistence for settings & local metadata (tags, favorites, recent paths).
pub struct PersistenceStore {
    root: PathBuf,
    metadata: Mutex<MetadataStore>,
}

impl PersistenceStore {
    pub fn open(root: PathBuf) -> Self {
        let _ = std::fs::create_dir_all(&root);
        let meta_path = root.join("metadata.json");
        let metadata = std::fs::read_to_string(&meta_path)
            .ok()
            .and_then(|s| serde_json::from_str::<MetadataStore>(&s).ok())
            .unwrap_or_default();
        Self {
            root,
            metadata: Mutex::new(metadata),
        }
    }

    pub fn load_json_file<T: serde::de::DeserializeOwned>(&self, name: &str) -> Option<T> {
        let raw = std::fs::read_to_string(self.root.join(name)).ok()?;
        serde_json::from_str(&raw).ok()
    }

    pub fn save_json_atomic<T: serde::Serialize>(&self, name: &str, value: &T) -> Result<(), FsError> {
        let _ = std::fs::create_dir_all(&self.root);
        let target = self.root.join(name);
        let tmp = self.root.join(format!("{name}.tmp"));
        let encoded = serde_json::to_string_pretty(value).map_err(|e| FsError::io(name, e))?;
        {
            let mut f = std::fs::File::create(&tmp)
                .map_err(|e| FsError::from_io_error(tmp.to_string_lossy(), e))?;
            f.write_all(encoded.as_bytes())
                .map_err(|e| FsError::from_io_error(tmp.to_string_lossy(), e))?;
            let _ = f.sync_all();
        }
        std::fs::rename(&tmp, &target)
            .map_err(|e| FsError::from_io_error(target.to_string_lossy(), e))?;
        Ok(())
    }

    pub fn get_metadata(&self) -> MetadataStore {
        self.metadata
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .clone()
    }

    pub fn update_metadata<F>(&self, f: F) -> Result<MetadataStore, FsError>
    where
        F: FnOnce(&mut MetadataStore),
    {
        let snapshot = {
            let mut guard = self.metadata.lock().unwrap_or_else(|e| e.into_inner());
            f(&mut guard);
            guard.clone()
        };
        self.save_json_atomic("metadata.json", &snapshot)?;
        Ok(snapshot)
    }
}

pub fn shared_lru_cache() -> Arc<ThumbnailLruCache> {
    Arc::new(ThumbnailLruCache::new(64 * 1024 * 1024))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicUsize, Ordering};
    use tempfile::tempdir;

    #[test]
    fn enumeration_coordinator_cancels_previous_request() {
        let coord = EnumerationCoordinator::new();
        let t1 = coord.begin("tab-1", 1);
        assert!(!t1.is_cancelled());
        let t2 = coord.begin("tab-1", 2);
        assert!(t1.is_cancelled());
        assert!(!t2.is_cancelled());
        assert!(!coord.cancel("tab-1", Some(1)));
        assert!(!t2.is_cancelled());
        assert!(coord.cancel("tab-1", Some(2)));
        assert!(t2.is_cancelled());
    }

    #[test]
    fn lru_cache_evicts_when_budget_exceeded() {
        let cache = ThumbnailLruCache::new(200);
        let mk = |id: &str| ThumbCacheKey {
            normalized_path: id.to_string(),
            modified_unix_ms: 1,
            size_bytes: 10,
            size_px: 64,
        };
        let payload = |id: &str, len: usize| ThumbnailPayload {
            path: id.to_string(),
            size_px: 64,
            mime_type: "image/png".to_string(),
            data_base64: "A".repeat(len),
            from_cache: false,
        };
        cache.insert(mk("a"), payload("a", 50));
        cache.insert(mk("b"), payload("b", 50));
        assert!(cache.bytes_used() <= 200);
        assert!(cache.get(&mk("a")).is_none());
        assert!(cache.get(&mk("b")).unwrap().from_cache);
    }

    #[tokio::test]
    async fn debounced_watcher_batches_burst_writes() {
        let dir = tempdir().unwrap();
        let watcher = DebouncedWatcher::new(75);
        let batches = Arc::new(AtomicUsize::new(0));
        let batches_clone = batches.clone();
        watcher
            .start(move |_ev| {
                batches_clone.fetch_add(1, Ordering::SeqCst);
            })
            .unwrap();
        watcher.watch(dir.path().to_str().unwrap()).unwrap();

        for i in 0..8 {
            std::fs::write(dir.path().join(format!("f{i}.txt")), b"x").unwrap();
        }
        tokio::time::sleep(Duration::from_millis(350)).await;
        let seen = batches.load(Ordering::SeqCst);
        assert!(seen >= 1, "expected at least one debounced event batch");
        assert!(seen <= 4, "expected burst writes to be coalesced, got {seen}");
    }

    #[test]
    fn zip_compress_list_and_extract_roundtrip() {
        let dir = tempdir().unwrap();
        let src = dir.path().join("hello.txt");
        std::fs::write(&src, b"winfinder zip payload").unwrap();
        let archive = dir.path().join("out.zip");
        zip_compress(&[src.to_string_lossy().to_string()], archive.to_str().unwrap()).unwrap();

        let entries = zip_list(archive.to_str().unwrap()).unwrap();
        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0].name, "hello.txt");

        let dest = dir.path().join("extracted");
        zip_extract(archive.to_str().unwrap(), dest.to_str().unwrap()).unwrap();
        assert_eq!(
            std::fs::read_to_string(dest.join("hello.txt")).unwrap(),
            "winfinder zip payload"
        );
    }
}
