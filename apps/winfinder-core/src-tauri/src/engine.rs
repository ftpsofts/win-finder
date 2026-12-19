use lru::LruCache;
use notify::{Event, RecommendedWatcher, RecursiveMode, Watcher};
use std::collections::{HashMap, HashSet};
use std::io::Write;
use std::num::NonZeroUsize;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tokio::sync::mpsc;
use tokio_util::sync::CancellationToken;
use walkdir::WalkDir;
use winfinder_shared_types::{
    next_keep_both_path, normalize_cache_path, ConflictStrategy, FsChangeEvent, FsError,
    MetadataStore, ThumbnailPayload, ZipCompressOptions, ZipEntryInfo, ZipExtractOptions,
    ZipExtractReport, ZipInspectResult, ZipTestFailure, ZipTestReport,
};
use zip::write::SimpleFileOptions;
use zip::{AesMode, CompressionMethod, ZipArchive, ZipWriter};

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
    by_owner: Mutex<HashMap<String, PathBuf>>,
    debounce_ms: u64,
}

fn is_same_or_descendant(candidate: &Path, root: &Path) -> bool {
    let raw_r = root.to_string_lossy();
    let raw_c = candidate.to_string_lossy();
    let c_norm = normalize_cache_path(&raw_c);
    let r_norm = normalize_cache_path(&raw_r);
    let c = c_norm.trim_end_matches('/');
    let r = r_norm.trim_end_matches('/');
    if r.is_empty() {
        return r_norm.starts_with('/') && c_norm.starts_with('/');
    }
    if c == r {
        return true;
    }
    c.strip_prefix(r).is_some_and(|rest| rest.starts_with('/'))
}

impl DebouncedWatcher {
    pub fn new(debounce_ms: u64) -> Self {
        Self {
            watcher: Mutex::new(None),
            watched: Mutex::new(HashMap::new()),
            by_owner: Mutex::new(HashMap::new()),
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

    /// Replaces the directory watch owned by `owner` (e.g., a tab ID) so visited
    /// folders are released on navigation instead of keeping OS handles open forever.
    pub fn watch_for_owner(&self, owner: &str, path: &str) -> Result<(), FsError> {
        let next = PathBuf::from(path);
        if !next.exists() {
            return Err(FsError::not_found(path));
        }
        let prev = {
            let mut owners = self.by_owner.lock().unwrap_or_else(|e| e.into_inner());
            if let Some(existing) = owners.get(owner) {
                if normalize_cache_path(&existing.to_string_lossy())
                    == normalize_cache_path(path)
                {
                    return Ok(());
                }
            }
            owners.insert(owner.to_string(), next)
        };
        if let Some(old_path) = prev {
            self.unwatch(&old_path.to_string_lossy());
        }
        if let Err(e) = self.watch(path) {
            self.by_owner
                .lock()
                .unwrap_or_else(|e| e.into_inner())
                .remove(owner);
            return Err(e);
        }
        Ok(())
    }

    /// Releases every watch at or below `root` so Windows allows renaming, moving,
    /// or deleting the directory. Returns the removed `(owner, path)` entries.
    pub fn unwatch_subtree(&self, root: &str) -> Vec<(String, String)> {
        let root_path = Path::new(root);
        let removed_owners: Vec<(String, String)> = {
            let mut owners = self.by_owner.lock().unwrap_or_else(|e| e.into_inner());
            let keys: Vec<String> = owners
                .iter()
                .filter(|(_, p)| is_same_or_descendant(p, root_path))
                .map(|(k, _)| k.clone())
                .collect();
            keys.into_iter()
                .filter_map(|k| {
                    owners
                        .remove(&k)
                        .map(|p| (k, p.to_string_lossy().to_string()))
                })
                .collect()
        };

        let mut refs = self.watched.lock().unwrap_or_else(|e| e.into_inner());
        let paths_to_drop: Vec<PathBuf> = refs
            .keys()
            .filter(|p| is_same_or_descendant(p, root_path))
            .cloned()
            .collect();
        if !paths_to_drop.is_empty() {
            if let Some(w) = self.watcher.lock().unwrap_or_else(|e| e.into_inner()).as_mut() {
                for p in &paths_to_drop {
                    refs.remove(p);
                    let _ = w.unwatch(p);
                }
            } else {
                for p in &paths_to_drop {
                    refs.remove(p);
                }
            }
        }
        removed_owners
    }
}

/// Full-featured ZIP inspection, extraction (password, selective, conflict policy, flatten,
/// zip-slip protection), integrity testing, and compression (Store/Deflate/BZip2/Zstd, levels,
/// AES-256 password encryption, exclusions, comments).
pub fn zip_inspect(zip_path: &str) -> Result<ZipInspectResult, FsError> {
    let file = std::fs::File::open(zip_path).map_err(|e| FsError::from_io_error(zip_path, e))?;
    let mut archive = ZipArchive::new(file).map_err(|e| FsError::io(zip_path, e))?;
    let comment = String::from_utf8_lossy(archive.comment()).to_string();
    let mut entries = Vec::with_capacity(archive.len());
    let mut total_uncompressed = 0u64;
    let mut total_compressed = 0u64;
    let mut has_encrypted = false;

    for i in 0..archive.len() {
        let entry = archive.by_index_raw(i).map_err(|e| FsError::io(zip_path, e))?;
        let encrypted = entry.encrypted();
        if encrypted {
            has_encrypted = true;
        }
        total_uncompressed = total_uncompressed.saturating_add(entry.size());
        total_compressed = total_compressed.saturating_add(entry.compressed_size());
        let modified = entry.last_modified().map(|dt| {
            format!(
                "{:04}-{:02}-{:02} {:02}:{:02}",
                dt.year(),
                dt.month(),
                dt.day(),
                dt.hour(),
                dt.minute()
            )
        });
        entries.push(ZipEntryInfo {
            name: entry.name().to_string(),
            size_bytes: entry.size(),
            compressed_bytes: entry.compressed_size(),
            is_dir: entry.is_dir(),
            encrypted,
            method: format!("{:?}", entry.compression()),
            crc32: entry.crc32(),
            modified,
        });
    }

    let entry_count = entries.len();
    Ok(ZipInspectResult {
        path: zip_path.to_string(),
        comment,
        entry_count,
        total_uncompressed,
        total_compressed,
        has_encrypted,
        entries,
    })
}

pub fn zip_list(zip_path: &str) -> Result<Vec<ZipEntryInfo>, FsError> {
    Ok(zip_inspect(zip_path)?.entries)
}

fn map_zip_read_err(zip_path: &str, err: zip::result::ZipError) -> FsError {
    match err {
        zip::result::ZipError::InvalidPassword => {
            FsError::access_denied(zip_path, "Wrong password for encrypted archive", false)
        }
        other => FsError::io(zip_path, other),
    }
}

pub fn zip_extract_with_options(
    zip_path: &str,
    options: &ZipExtractOptions,
) -> Result<ZipExtractReport, FsError> {
    let file = std::fs::File::open(zip_path).map_err(|e| FsError::from_io_error(zip_path, e))?;
    let mut archive = ZipArchive::new(file).map_err(|e| FsError::io(zip_path, e))?;
    let dest = Path::new(&options.dest_dir);
    std::fs::create_dir_all(dest).map_err(|e| FsError::from_io_error(&options.dest_dir, e))?;
    let canonical_dest =
        std::fs::canonicalize(dest).map_err(|e| FsError::from_io_error(&options.dest_dir, e))?;

    let selected: Option<HashSet<&str>> = options
        .selected_entries
        .as_ref()
        .filter(|list| !list.is_empty())
        .map(|list| list.iter().map(|s| s.as_str()).collect());
    let pw_bytes = options
        .password
        .as_deref()
        .filter(|s| !s.is_empty())
        .map(|s| s.as_bytes());

    let mut extracted_count = 0usize;
    let mut skipped_count = 0usize;
    let mut renamed_count = 0usize;

    for i in 0..archive.len() {
        let mut entry = match pw_bytes {
            Some(pw) => archive.by_index_decrypt(i, pw),
            None => archive.by_index(i),
        }
        .map_err(|e| map_zip_read_err(zip_path, e))?;

        let entry_name = entry.name().to_string();
        if let Some(ref set) = selected {
            if !set.contains(entry_name.as_str()) {
                continue;
            }
        }

        let Some(safe_name) = entry.enclosed_name().map(|p| p.to_path_buf()) else {
            return Err(FsError::invalid_path(&entry_name, "Zip-slip path rejected"));
        };

        if entry.is_dir() {
            if options.preserve_paths {
                let out_path = canonical_dest.join(safe_name);
                std::fs::create_dir_all(&out_path)
                    .map_err(|e| FsError::from_io_error(out_path.to_string_lossy(), e))?;
            }
            continue;
        }

        let raw_out = if options.preserve_paths {
            canonical_dest.join(safe_name)
        } else {
            let Some(fname) = safe_name.file_name() else {
                continue;
            };
            canonical_dest.join(fname)
        };

        let out_path = if raw_out.exists() {
            match options.strategy {
                ConflictStrategy::Skip => {
                    skipped_count += 1;
                    continue;
                }
                ConflictStrategy::KeepBoth => {
                    renamed_count += 1;
                    next_keep_both_path(&raw_out)
                }
                ConflictStrategy::Ask | ConflictStrategy::Replace => raw_out,
            }
        } else {
            raw_out
        };

        if let Some(parent) = out_path.parent() {
            std::fs::create_dir_all(parent)
                .map_err(|e| FsError::from_io_error(parent.to_string_lossy(), e))?;
        }
        let mut out_file = std::fs::File::create(&out_path)
            .map_err(|e| FsError::from_io_error(out_path.to_string_lossy(), e))?;
        std::io::copy(&mut entry, &mut out_file)
            .map_err(|e| FsError::from_io_error(out_path.to_string_lossy(), e))?;
        extracted_count += 1;
    }

    Ok(ZipExtractReport {
        extracted_count,
        skipped_count,
        renamed_count,
        dest_dir: options.dest_dir.clone(),
    })
}

pub fn zip_extract(zip_path: &str, dest_dir: &str) -> Result<(), FsError> {
    zip_extract_with_options(
        zip_path,
        &ZipExtractOptions {
            dest_dir: dest_dir.to_string(),
            password: None,
            selected_entries: None,
            strategy: ConflictStrategy::Replace,
            preserve_paths: true,
        },
    )?;
    Ok(())
}

pub fn zip_test(zip_path: &str, password: Option<&str>) -> Result<ZipTestReport, FsError> {
    let file = std::fs::File::open(zip_path).map_err(|e| FsError::from_io_error(zip_path, e))?;
    let mut archive = ZipArchive::new(file).map_err(|e| FsError::io(zip_path, e))?;
    let pw_bytes = password.filter(|s| !s.is_empty()).map(|s| s.as_bytes());
    let total_entries = archive.len();
    let mut ok_count = 0usize;
    let mut failed_entries = Vec::new();

    for i in 0..total_entries {
        let opened = match pw_bytes {
            Some(pw) => archive.by_index_decrypt(i, pw),
            None => archive.by_index(i),
        };
        match opened {
            Ok(mut entry) => {
                let name = entry.name().to_string();
                if entry.is_dir() {
                    ok_count += 1;
                    continue;
                }
                match std::io::copy(&mut entry, &mut std::io::sink()) {
                    Ok(_) => ok_count += 1,
                    Err(e) => failed_entries.push(ZipTestFailure {
                        name,
                        error: e.to_string(),
                    }),
                }
            }
            Err(e) => {
                let err_msg = match e {
                    zip::result::ZipError::InvalidPassword => "Wrong or missing password".to_string(),
                    other => other.to_string(),
                };
                failed_entries.push(ZipTestFailure {
                    name: format!("entry #{i}"),
                    error: err_msg,
                });
            }
        }
    }

    Ok(ZipTestReport {
        total_entries,
        ok_count,
        failed_entries,
    })
}

fn should_exclude_path(rel: &str, patterns: &[String]) -> bool {
    if patterns.is_empty() {
        return false;
    }
    let rel_lower = rel.to_ascii_lowercase();
    let base = rel_lower.rsplit('/').next().unwrap_or(&rel_lower);
    for raw in patterns {
        let pat = raw.trim().to_ascii_lowercase();
        if pat.is_empty() {
            continue;
        }
        if let Some(ext_pat) = pat.strip_prefix("*.") {
            if base.ends_with(&format!(".{ext_pat}")) {
                return true;
            }
        } else if base == pat
            || rel_lower.split('/').any(|seg| seg == pat)
            || rel_lower.contains(&pat)
        {
            return true;
        }
    }
    false
}

pub fn zip_compress_with_options(
    sources: &[String],
    opts: &ZipCompressOptions,
) -> Result<(), FsError> {
    let output_zip = &opts.output_zip;
    let out_file =
        std::fs::File::create(output_zip).map_err(|e| FsError::from_io_error(output_zip, e))?;
    let mut writer = ZipWriter::new(out_file);

    let level = opts.level.clamp(0, 9);
    let method = match opts.method.to_ascii_lowercase().as_str() {
        "store" | "stored" | "none" => CompressionMethod::Stored,
        "bzip2" | "bz2" => CompressionMethod::Bzip2,
        "zstd" => CompressionMethod::Zstd,
        _ => {
            if level == 0 {
                CompressionMethod::Stored
            } else {
                CompressionMethod::Deflated
            }
        }
    };
    let zstd_level = (level * 2).clamp(1, 19);
    let effective_level = match method {
        CompressionMethod::Stored => None,
        CompressionMethod::Zstd => Some(zstd_level),
        _ => Some(level),
    };

    let mut options = SimpleFileOptions::default()
        .compression_method(method)
        .compression_level(effective_level);
    if let Some(pw) = opts.password.as_deref().filter(|s| !s.is_empty()) {
        options = options.with_aes_encryption(AesMode::Aes256, pw);
    }
    if let Some(comment) = opts.comment.as_deref().filter(|s| !s.is_empty()) {
        writer.set_comment(comment);
    }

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
            if should_exclude_path(name, &opts.exclude_patterns) {
                continue;
            }
            writer
                .start_file(name, options)
                .map_err(|e| FsError::io(output_zip, e))?;
            let mut f = std::fs::File::open(src_path).map_err(|e| FsError::from_io_error(src, e))?;
            std::io::copy(&mut f, &mut writer).map_err(|e| FsError::io(output_zip, e))?;
        } else {
            let strip_base = if opts.include_root_folder {
                src_path.parent().unwrap_or_else(|| Path::new(""))
            } else {
                src_path
            };
            for entry in WalkDir::new(src_path).into_iter().filter_map(|e| e.ok()) {
                let p = entry.path();
                if p == strip_base {
                    continue;
                }
                let rel = p
                    .strip_prefix(strip_base)
                    .unwrap_or(p)
                    .to_string_lossy()
                    .replace('\\', "/");
                if rel.is_empty() || should_exclude_path(&rel, &opts.exclude_patterns) {
                    continue;
                }
                if p.is_dir() {
                    let _ = writer.add_directory(format!("{rel}/"), options);
                } else {
                    writer
                        .start_file(&rel, options)
                        .map_err(|e| FsError::io(output_zip, e))?;
                    let mut f = std::fs::File::open(p)
                        .map_err(|e| FsError::from_io_error(p.to_string_lossy(), e))?;
                    std::io::copy(&mut f, &mut writer).map_err(|e| FsError::io(output_zip, e))?;
                }
            }
        }
    }
    writer.finish().map_err(|e| FsError::io(output_zip, e))?;
    Ok(())
}

pub fn zip_compress(sources: &[String], output_zip: &str) -> Result<(), FsError> {
    zip_compress_with_options(
        sources,
        &ZipCompressOptions {
            output_zip: output_zip.to_string(),
            method: "deflate".to_string(),
            level: 6,
            password: None,
            include_root_folder: true,
            exclude_patterns: Vec::new(),
            comment: None,
        },
    )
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

    #[test]
    fn zip_encrypted_selective_test_and_methods_roundtrip() {
        let dir = tempdir().unwrap();
        let src_dir = dir.path().join("proj");
        std::fs::create_dir_all(src_dir.join("node_modules")).unwrap();
        std::fs::write(src_dir.join("a.txt"), b"alpha content ".repeat(50)).unwrap();
        std::fs::write(src_dir.join("b.txt"), b"beta content").unwrap();
        std::fs::write(src_dir.join("node_modules").join("skip.js"), b"ignored").unwrap();

        let archive = dir.path().join("secret.zip");
        zip_compress_with_options(
            &[src_dir.to_string_lossy().to_string()],
            &ZipCompressOptions {
                output_zip: archive.to_string_lossy().to_string(),
                method: "zstd".to_string(),
                level: 7,
                password: Some("hunter2".to_string()),
                include_root_folder: false,
                exclude_patterns: vec!["node_modules".to_string()],
                comment: Some("WinFinder test".to_string()),
            },
        )
        .unwrap();

        let info = zip_inspect(archive.to_str().unwrap()).unwrap();
        assert!(info.has_encrypted);
        assert_eq!(info.comment, "WinFinder test");
        assert!(info.entries.iter().any(|e| e.name == "a.txt"));
        assert!(!info.entries.iter().any(|e| e.name.contains("node_modules")));

        // Wrong password fails integrity test cleanly.
        let bad_test = zip_test(archive.to_str().unwrap(), Some("wrong")).unwrap();
        assert!(!bad_test.failed_entries.is_empty());

        let good_test = zip_test(archive.to_str().unwrap(), Some("hunter2")).unwrap();
        assert!(good_test.failed_entries.is_empty());
        assert_eq!(good_test.ok_count, info.entry_count);

        // Selective extraction into destination folder.
        let dest = dir.path().join("out");
        let report = zip_extract_with_options(
            archive.to_str().unwrap(),
            &ZipExtractOptions {
                dest_dir: dest.to_string_lossy().to_string(),
                password: Some("hunter2".to_string()),
                selected_entries: Some(vec!["b.txt".to_string()]),
                strategy: ConflictStrategy::Replace,
                preserve_paths: true,
            },
        )
        .unwrap();
        assert_eq!(report.extracted_count, 1);
        assert!(dest.join("b.txt").exists());
        assert!(!dest.join("a.txt").exists());

        // KeepBoth strategy renames instead of overwriting.
        let r2 = zip_extract_with_options(
            archive.to_str().unwrap(),
            &ZipExtractOptions {
                dest_dir: dest.to_string_lossy().to_string(),
                password: Some("hunter2".to_string()),
                selected_entries: Some(vec!["b.txt".to_string()]),
                strategy: ConflictStrategy::KeepBoth,
                preserve_paths: true,
            },
        )
        .unwrap();
        assert_eq!(r2.renamed_count, 1);
        assert!(dest.join("b (1).txt").exists());
    }

    #[tokio::test]
    async fn watcher_releases_handle_on_navigate_and_subtree_unwatch() {
        let root = tempdir().unwrap();
        let folder_a = root.path().join("folder_a");
        let folder_a_child = folder_a.join("child");
        let folder_ab = root.path().join("folder_ab");
        std::fs::create_dir_all(&folder_a_child).unwrap();
        std::fs::create_dir_all(&folder_ab).unwrap();

        let watcher = DebouncedWatcher::new(75);
        watcher.start(|_ev| {}).unwrap();

        // Visiting folder_a and refreshing it must not inflate refcounts or leak handles.
        watcher
            .watch_for_owner("tab-1", folder_a.to_str().unwrap())
            .unwrap();
        watcher
            .watch_for_owner("tab-1", folder_a.to_str().unwrap())
            .unwrap();
        assert_eq!(
            watcher.watched.lock().unwrap().get(&folder_a).copied(),
            Some(1)
        );

        // Navigating away releases folder_a.
        watcher
            .watch_for_owner("tab-1", root.path().to_str().unwrap())
            .unwrap();
        assert!(!watcher.watched.lock().unwrap().contains_key(&folder_a));

        // Watching a nested folder and sibling prefix folder, then unwatching folder_a subtree.
        watcher
            .watch_for_owner("tab-2", folder_a_child.to_str().unwrap())
            .unwrap();
        watcher
            .watch_for_owner("tab-3", folder_ab.to_str().unwrap())
            .unwrap();
        let removed = watcher.unwatch_subtree(folder_a.to_str().unwrap());
        assert_eq!(removed.len(), 1);
        assert_eq!(removed[0].0, "tab-2");
        assert!(!watcher.watched.lock().unwrap().contains_key(&folder_a_child));
        // Sibling prefix `folder_ab` must stay watched.
        assert!(watcher.watched.lock().unwrap().contains_key(&folder_ab));

        // On Windows, notify closes the ReadDirectoryChangesW handle asynchronously; verify rename succeeds.
        let renamed = root.path().join("folder_a_renamed");
        let mut last_err = None;
        for _ in 0..10 {
            match std::fs::rename(&folder_a, &renamed) {
                Ok(()) => {
                    last_err = None;
                    break;
                }
                Err(e) => {
                    last_err = Some(e);
                    tokio::time::sleep(Duration::from_millis(20)).await;
                }
            }
        }
        assert!(last_err.is_none(), "rename failed: {last_err:?}");
        assert!(renamed.exists());
    }
}
