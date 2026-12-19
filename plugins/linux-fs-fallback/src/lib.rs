use async_trait::async_trait;
use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use image::ImageReader;
use std::io::Cursor;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::{Instant, SystemTime, UNIX_EPOCH};
use tokio_util::sync::CancellationToken;
use winfinder_shared_types::{
    infer_mime_hint, next_keep_both_path, AclEntry, AclSummary, ConflictStrategy, DirListing,
    EntryKind, FileAttributes, FileEntry, FsError, FsProvider, NativeMenuItem,
    ProviderCapabilities, ReadDirOptions, ThumbnailPayload, TrashFailure, TrashResult,
    VirtualFolder, VirtualFolderKind, VolumeInfo, VolumeKind,
};

/// Cross-platform POSIX-first filesystem adapter providing full Ubuntu Linux parity
/// and safe fallback operations when native shell integration is unavailable.
#[derive(Debug, Default)]
pub struct LinuxFsProvider;

impl LinuxFsProvider {
    pub fn new() -> Self {
        Self
    }

    fn system_time_to_ms(time: std::io::Result<SystemTime>) -> Option<i64> {
        time.ok()
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_millis() as i64)
    }

    pub fn build_entry(path: &Path) -> Result<FileEntry, FsError> {
        let symlink_meta = std::fs::symlink_metadata(path)
            .map_err(|e| FsError::from_io_error(path.to_string_lossy(), e))?;
        let is_symlink = symlink_meta.file_type().is_symlink();
        let target_meta = if is_symlink {
            std::fs::metadata(path).ok()
        } else {
            None
        };
        let meta = target_meta.as_ref().unwrap_or(&symlink_meta);

        let kind = if is_symlink {
            EntryKind::Symlink
        } else if meta.is_dir() {
            EntryKind::Directory
        } else {
            EntryKind::File
        };

        let name = path
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_else(|| path.to_string_lossy().to_string());

        let parent_path = path
            .parent()
            .map(|p| p.to_string_lossy().to_string())
            .unwrap_or_default();

        let extension = if matches!(kind, EntryKind::Directory) {
            String::new()
        } else {
            path.extension()
                .and_then(|e| e.to_str())
                .map(|s| s.to_ascii_lowercase())
                .unwrap_or_default()
        };

        let attributes = read_attributes(path, &name, &symlink_meta, is_symlink);
        let mime_hint = infer_mime_hint(&extension, kind);

        let path_str = path.to_string_lossy().to_string();
        Ok(FileEntry {
            id: path_str.clone(),
            name,
            path: path_str,
            parent_path,
            kind,
            extension,
            size_bytes: if meta.is_file() { meta.len() } else { 0 },
            created_unix_ms: Self::system_time_to_ms(meta.created()),
            modified_unix_ms: Self::system_time_to_ms(meta.modified()),
            accessed_unix_ms: Self::system_time_to_ms(meta.accessed()),
            attributes,
            mime_hint,
            tags: Vec::new(),
            child_count_hint: None,
        })
    }

    fn copy_recursive(src: &Path, dst: &Path, strategy: ConflictStrategy) -> Result<PathBuf, FsError> {
        let final_dst = if dst.exists() {
            match strategy {
                ConflictStrategy::Skip => return Ok(dst.to_path_buf()),
                ConflictStrategy::KeepBoth => next_keep_both_path(dst),
                ConflictStrategy::Ask => {
                    return Err(FsError::conflict(
                        src.to_string_lossy(),
                        dst.to_string_lossy(),
                    ));
                }
                ConflictStrategy::Replace => {
                    if dst.is_dir() && !src.is_dir() {
                        std::fs::remove_dir_all(dst)
                            .map_err(|e| FsError::from_io_error(dst.to_string_lossy(), e))?;
                    } else if dst.is_file() && src.is_dir() {
                        std::fs::remove_file(dst)
                            .map_err(|e| FsError::from_io_error(dst.to_string_lossy(), e))?;
                    }
                    dst.to_path_buf()
                }
            }
        } else {
            dst.to_path_buf()
        };

        if src.is_dir() {
            std::fs::create_dir_all(&final_dst)
                .map_err(|e| FsError::from_io_error(final_dst.to_string_lossy(), e))?;
            for entry in std::fs::read_dir(src)
                .map_err(|e| FsError::from_io_error(src.to_string_lossy(), e))?
            {
                let entry = entry.map_err(|e| FsError::from_io_error(src.to_string_lossy(), e))?;
                let child_src = entry.path();
                let child_dst = final_dst.join(entry.file_name());
                Self::copy_recursive(&child_src, &child_dst, ConflictStrategy::Replace)?;
            }
        } else {
            if let Some(parent) = final_dst.parent() {
                std::fs::create_dir_all(parent)
                    .map_err(|e| FsError::from_io_error(parent.to_string_lossy(), e))?;
            }
            std::fs::copy(src, &final_dst)
                .map_err(|e| FsError::from_io_error(final_dst.to_string_lossy(), e))?;
        }
        Ok(final_dst)
    }

    fn trash_dir() -> Option<PathBuf> {
        dirs::data_local_dir().map(|d| d.join("Trash").join("files"))
    }
}

#[cfg(unix)]
fn read_attributes(
    path: &Path,
    name: &str,
    meta: &std::fs::Metadata,
    is_symlink: bool,
) -> FileAttributes {
    use std::os::unix::fs::MetadataExt;
    use std::os::unix::fs::PermissionsExt;
    let mode = meta.permissions().mode();
    let symlink_target = if is_symlink {
        std::fs::read_link(path)
            .ok()
            .map(|p| p.to_string_lossy().to_string())
    } else {
        None
    };
    FileAttributes {
        hidden: name.starts_with('.'),
        system: false,
        read_only: (mode & 0o222) == 0,
        archive: false,
        compressed: false,
        encrypted: false,
        reparse_point: is_symlink,
        symlink_target,
        posix_mode: Some(format!("{:o}", mode & 0o7777)),
        owner: Some(format!("{}:{}", meta.uid(), meta.gid())),
    }
}

#[cfg(not(unix))]
fn read_attributes(
    path: &Path,
    name: &str,
    meta: &std::fs::Metadata,
    is_symlink: bool,
) -> FileAttributes {
    let symlink_target = if is_symlink {
        std::fs::read_link(path)
            .ok()
            .map(|p| p.to_string_lossy().to_string())
    } else {
        None
    };
    let (hidden, system, archive, compressed, encrypted, reparse_point) = {
        #[cfg(windows)]
        {
            use std::os::windows::fs::MetadataExt;
            let attrs = meta.file_attributes();
            const FILE_ATTRIBUTE_HIDDEN: u32 = 0x2;
            const FILE_ATTRIBUTE_SYSTEM: u32 = 0x4;
            const FILE_ATTRIBUTE_ARCHIVE: u32 = 0x20;
            const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x400;
            const FILE_ATTRIBUTE_COMPRESSED: u32 = 0x800;
            const FILE_ATTRIBUTE_ENCRYPTED: u32 = 0x4000;
            (
                (attrs & FILE_ATTRIBUTE_HIDDEN) != 0 || name.starts_with('.'),
                (attrs & FILE_ATTRIBUTE_SYSTEM) != 0,
                (attrs & FILE_ATTRIBUTE_ARCHIVE) != 0,
                (attrs & FILE_ATTRIBUTE_COMPRESSED) != 0,
                (attrs & FILE_ATTRIBUTE_ENCRYPTED) != 0,
                (attrs & FILE_ATTRIBUTE_REPARSE_POINT) != 0 || is_symlink,
            )
        }
        #[cfg(not(windows))]
        {
            (name.starts_with('.'), false, false, false, false, is_symlink)
        }
    };
    FileAttributes {
        hidden,
        system,
        read_only: meta.permissions().readonly(),
        archive,
        compressed,
        encrypted,
        reparse_point,
        symlink_target,
        posix_mode: None,
        owner: None,
    }
}

#[cfg(unix)]
fn query_disk_space(path: &Path) -> (u64, u64) {
    use std::ffi::CString;
    use std::os::unix::ffi::OsStrExt;
    let Ok(c_path) = CString::new(path.as_os_str().as_bytes()) else {
        return (0, 0);
    };
    let mut stat: libc::statvfs = unsafe { std::mem::zeroed() };
    let rc = unsafe { libc::statvfs(c_path.as_ptr(), &mut stat) };
    if rc != 0 {
        return (0, 0);
    }
    let frsize = stat.f_frsize as u64;
    let total = (stat.f_blocks as u64).saturating_mul(frsize);
    let avail = (stat.f_bavail as u64).saturating_mul(frsize);
    (total, avail)
}

#[cfg(not(unix))]
fn query_disk_space(_path: &Path) -> (u64, u64) {
    (0, 0)
}

#[async_trait]
impl FsProvider for LinuxFsProvider {
    fn id(&self) -> &'static str {
        "linux-fs-fallback"
    }

    fn capabilities(&self) -> ProviderCapabilities {
        ProviderCapabilities {
            shell_thumbnails: true,
            native_context_menu: false,
            recycle_bin: true,
            ntfs_acl: false,
            wsl_discovery: false,
            properties_dialog: false,
            named_pipe: false,
        }
    }

    async fn read_dir(
        &self,
        path: &str,
        options: ReadDirOptions,
        cancel: CancellationToken,
    ) -> Result<DirListing, FsError> {
        let started = Instant::now();
        let target = PathBuf::from(path);
        let path_owned = path.to_string();
        let listing = tokio::task::spawn_blocking(move || {
            if cancel.is_cancelled() {
                return Err(FsError::cancelled());
            }
            if !target.exists() {
                return Err(FsError::not_found(path_owned));
            }
            if !target.is_dir() {
                return Err(FsError::invalid_path(path_owned, "Path is not a directory"));
            }

            let read_dir = std::fs::read_dir(&target)
                .map_err(|e| FsError::from_io_error(target.to_string_lossy(), e))?;

            let mut entries: Vec<(bool, String, FileEntry)> = Vec::new();
            for (idx, item) in read_dir.enumerate() {
                if idx % 64 == 0 && cancel.is_cancelled() {
                    return Err(FsError::cancelled());
                }
                let Ok(dir_entry) = item else {
                    continue;
                };
                let entry_path = dir_entry.path();
                let Ok(entry) = Self::build_entry(&entry_path) else {
                    continue;
                };
                if entry.attributes.hidden && !options.include_hidden {
                    continue;
                }
                if entry.attributes.system && !options.include_system {
                    continue;
                }
                let is_dir = matches!(entry.kind, EntryKind::Directory | EntryKind::Junction);
                let sort_key = entry.name.to_ascii_lowercase();
                entries.push((is_dir, sort_key, entry));
            }

            entries.sort_unstable_by(|a, b| b.0.cmp(&a.0).then_with(|| a.1.cmp(&b.1)));
            let entries: Vec<FileEntry> = entries.into_iter().map(|(_, _, e)| e).collect();

            let total_count = entries.len();
            Ok(DirListing {
                path: path_owned,
                request_id: options.request_id,
                tab_id: options.tab_id,
                entries,
                total_count,
                provider_id: "linux-fs-fallback".to_string(),
                elapsed_ms: started.elapsed().as_millis() as u64,
            })
        })
        .await
        .map_err(|e| FsError::io(path, e))??;

        Ok(listing)
    }

    async fn stat(&self, path: &str) -> Result<FileEntry, FsError> {
        let p = PathBuf::from(path);
        tokio::task::spawn_blocking(move || Self::build_entry(&p))
            .await
            .map_err(|e| FsError::io(path, e))?
    }

    async fn list_volumes(&self) -> Result<Vec<VolumeInfo>, FsError> {
        let mut vols = Vec::new();
        #[cfg(unix)]
        {
            let (total, free) = query_disk_space(Path::new("/"));
            vols.push(VolumeInfo {
                id: "root".to_string(),
                name: "File System".to_string(),
                mount_path: "/".to_string(),
                file_system: "POSIX".to_string(),
                kind: VolumeKind::Fixed,
                total_bytes: total,
                free_bytes: free,
                is_read_only: false,
            });
        }
        #[cfg(not(unix))]
        {
            for letter in b'A'..=b'Z' {
                let root = format!("{}:\\", letter as char);
                let p = Path::new(&root);
                if p.exists() {
                    let (total, free) = query_disk_space(p);
                    vols.push(VolumeInfo {
                        id: format!("drive-{}", (letter as char).to_ascii_lowercase()),
                        name: format!("Local Disk ({}:)", letter as char),
                        mount_path: root,
                        file_system: "NTFS".to_string(),
                        kind: VolumeKind::Fixed,
                        total_bytes: total,
                        free_bytes: free,
                        is_read_only: false,
                    });
                }
            }
        }
        Ok(vols)
    }

    async fn list_virtual_folders(&self) -> Result<Vec<VirtualFolder>, FsError> {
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
        if let Some(trash) = Self::trash_dir() {
            folders.push(VirtualFolder {
                id: "recycle-bin".to_string(),
                name: "Trash".to_string(),
                path: trash.to_string_lossy().to_string(),
                kind: VirtualFolderKind::RecycleBin,
                item_count_hint: None,
            });
        }
        Ok(folders)
    }

    async fn get_thumbnail(
        &self,
        path: &str,
        size_px: u32,
    ) -> Result<Option<ThumbnailPayload>, FsError> {
        let p = PathBuf::from(path);
        let path_owned = path.to_string();
        let clamped = size_px.clamp(32, 512);
        tokio::task::spawn_blocking(move || {
            let ext = p
                .extension()
                .and_then(|e| e.to_str())
                .map(|s| s.to_ascii_lowercase())
                .unwrap_or_default();
            if !matches!(ext.as_str(), "png" | "jpg" | "jpeg" | "gif" | "webp" | "bmp") {
                return Ok(None);
            }
            let Ok(reader) = ImageReader::open(&p) else {
                return Ok(None);
            };
            let Ok(img) = reader.decode() else {
                return Ok(None);
            };
            let thumb = img.thumbnail(clamped, clamped);
            let mut buf = Cursor::new(Vec::new());
            if thumb.write_to(&mut buf, image::ImageFormat::Png).is_err() {
                return Ok(None);
            }
            Ok(Some(ThumbnailPayload {
                path: path_owned,
                size_px: clamped,
                mime_type: "image/png".to_string(),
                data_base64: BASE64.encode(buf.into_inner()),
                from_cache: false,
            }))
        })
        .await
        .map_err(|e| FsError::io(path, e))?
    }

    async fn get_native_context_menu(&self, _paths: &[String]) -> Result<Vec<NativeMenuItem>, FsError> {
        Ok(Vec::new())
    }

    async fn invoke_native_context_menu(
        &self,
        _paths: &[String],
        _verb: &str,
    ) -> Result<(), FsError> {
        Err(FsError::not_supported("nativeContextMenu"))
    }

    async fn create_dir(&self, path: &str) -> Result<FileEntry, FsError> {
        let p = PathBuf::from(path);
        tokio::task::spawn_blocking(move || {
            if p.exists() {
                return Err(FsError::already_exists(p.to_string_lossy()));
            }
            std::fs::create_dir(&p)
                .map_err(|e| FsError::from_io_error(p.to_string_lossy(), e))?;
            Self::build_entry(&p)
        })
        .await
        .map_err(|e| FsError::io(path, e))?
    }

    async fn create_file(&self, path: &str) -> Result<FileEntry, FsError> {
        let p = PathBuf::from(path);
        tokio::task::spawn_blocking(move || {
            if p.exists() {
                return Err(FsError::already_exists(p.to_string_lossy()));
            }
            std::fs::write(&p, b"")
                .map_err(|e| FsError::from_io_error(p.to_string_lossy(), e))?;
            Self::build_entry(&p)
        })
        .await
        .map_err(|e| FsError::io(path, e))?
    }

    async fn rename(&self, from: &str, to: &str) -> Result<FileEntry, FsError> {
        let f = PathBuf::from(from);
        let t = PathBuf::from(to);
        tokio::task::spawn_blocking(move || {
            if !f.exists() {
                return Err(FsError::not_found(f.to_string_lossy()));
            }
            if t.exists() && f != t {
                return Err(FsError::already_exists(t.to_string_lossy()));
            }
            std::fs::rename(&f, &t)
                .map_err(|e| FsError::from_io_error(f.to_string_lossy(), e))?;
            Self::build_entry(&t)
        })
        .await
        .map_err(|e| FsError::io(from, e))?
    }

    async fn copy(
        &self,
        from: &str,
        to: &str,
        strategy: ConflictStrategy,
    ) -> Result<FileEntry, FsError> {
        let f = PathBuf::from(from);
        let t = PathBuf::from(to);
        tokio::task::spawn_blocking(move || {
            if !f.exists() {
                return Err(FsError::not_found(f.to_string_lossy()));
            }
            let out = Self::copy_recursive(&f, &t, strategy)?;
            Self::build_entry(&out)
        })
        .await
        .map_err(|e| FsError::io(from, e))?
    }

    async fn move_item(
        &self,
        from: &str,
        to: &str,
        strategy: ConflictStrategy,
    ) -> Result<FileEntry, FsError> {
        let f = PathBuf::from(from);
        let t = PathBuf::from(to);
        tokio::task::spawn_blocking(move || {
            if !f.exists() {
                return Err(FsError::not_found(f.to_string_lossy()));
            }
            let final_dst = if t.exists() {
                match strategy {
                    ConflictStrategy::Skip => return Self::build_entry(&t),
                    ConflictStrategy::KeepBoth => next_keep_both_path(&t),
                    ConflictStrategy::Ask => {
                        return Err(FsError::conflict(
                            f.to_string_lossy(),
                            t.to_string_lossy(),
                        ));
                    }
                    ConflictStrategy::Replace => {
                        if t.is_dir() {
                            std::fs::remove_dir_all(&t)
                                .map_err(|e| FsError::from_io_error(t.to_string_lossy(), e))?;
                        } else {
                            std::fs::remove_file(&t)
                                .map_err(|e| FsError::from_io_error(t.to_string_lossy(), e))?;
                        }
                        t
                    }
                }
            } else {
                t
            };
            if std::fs::rename(&f, &final_dst).is_err() {
                // Cross-filesystem move fallback: copy then remove source.
                Self::copy_recursive(&f, &final_dst, ConflictStrategy::Replace)?;
                if f.is_dir() {
                    std::fs::remove_dir_all(&f)
                        .map_err(|e| FsError::from_io_error(f.to_string_lossy(), e))?;
                } else {
                    std::fs::remove_file(&f)
                        .map_err(|e| FsError::from_io_error(f.to_string_lossy(), e))?;
                }
            }
            Self::build_entry(&final_dst)
        })
        .await
        .map_err(|e| FsError::io(from, e))?
    }

    async fn trash(&self, paths: &[String]) -> Result<TrashResult, FsError> {
        let paths_owned = paths.to_vec();
        tokio::task::spawn_blocking(move || {
            let Some(trash_files) = Self::trash_dir() else {
                return Err(FsError::not_supported("recycleBin"));
            };
            std::fs::create_dir_all(&trash_files)
                .map_err(|e| FsError::from_io_error(trash_files.to_string_lossy(), e))?;

            let mut trashed_paths = Vec::new();
            let mut failed = Vec::new();
            for p in paths_owned {
                let src = PathBuf::from(&p);
                if !src.exists() {
                    failed.push(TrashFailure {
                        path: p.clone(),
                        error: FsError::not_found(p),
                    });
                    continue;
                }
                let fname = src
                    .file_name()
                    .map(|n| n.to_os_string())
                    .unwrap_or_else(|| "item".into());
                let raw_dst = trash_files.join(fname);
                let dst = if raw_dst.exists() {
                    next_keep_both_path(&raw_dst)
                } else {
                    raw_dst
                };
                let res = std::fs::rename(&src, &dst).or_else(|_| {
                    Self::copy_recursive(&src, &dst, ConflictStrategy::Replace)
                        .map_err(|e| std::io::Error::other(e.message))?;
                    if src.is_dir() {
                        std::fs::remove_dir_all(&src)
                    } else {
                        std::fs::remove_file(&src)
                    }
                });
                match res {
                    Ok(()) => trashed_paths.push(p),
                    Err(e) => failed.push(TrashFailure {
                        path: p.clone(),
                        error: FsError::from_io_error(p, e),
                    }),
                }
            }
            Ok(TrashResult {
                trashed_paths,
                failed,
            })
        })
        .await
        .map_err(|e| FsError::io("trash", e))?
    }

    async fn delete_permanent(&self, paths: &[String]) -> Result<(), FsError> {
        let paths_owned = paths.to_vec();
        tokio::task::spawn_blocking(move || {
            for p in paths_owned {
                let target = PathBuf::from(&p);
                if !target.exists() {
                    return Err(FsError::not_found(p));
                }
                if target.is_dir() {
                    std::fs::remove_dir_all(&target)
                        .map_err(|e| FsError::from_io_error(p, e))?;
                } else {
                    std::fs::remove_file(&target)
                        .map_err(|e| FsError::from_io_error(p, e))?;
                }
            }
            Ok(())
        })
        .await
        .map_err(|e| FsError::io("delete", e))?
    }

    async fn restore_from_trash(&self, items: &[String]) -> Result<(), FsError> {
        let Some(trash_files) = Self::trash_dir() else {
            return Err(FsError::not_supported("recycleBin"));
        };
        let restore_root = dirs::home_dir().unwrap_or_else(|| PathBuf::from("."));
        let items_owned = items.to_vec();
        tokio::task::spawn_blocking(move || {
            for item in items_owned {
                let Some(fname) = PathBuf::from(&item).file_name().map(|n| n.to_os_string()) else {
                    continue;
                };
                let src = trash_files.join(&fname);
                if !src.exists() {
                    return Err(FsError::not_found(src.to_string_lossy()));
                }
                let raw_dst = restore_root.join(&fname);
                let dst = if raw_dst.exists() {
                    next_keep_both_path(&raw_dst)
                } else {
                    raw_dst
                };
                std::fs::rename(&src, &dst)
                    .or_else(|_| {
                        Self::copy_recursive(&src, &dst, ConflictStrategy::Replace)
                            .map_err(|e| std::io::Error::other(e.message))?;
                        if src.is_dir() {
                            std::fs::remove_dir_all(&src)
                        } else {
                            std::fs::remove_file(&src)
                        }
                    })
                    .map_err(|e| FsError::from_io_error(src.to_string_lossy(), e))?;
            }
            Ok(())
        })
        .await
        .map_err(|e| FsError::io("restore", e))?
    }

    async fn empty_trash(&self) -> Result<(), FsError> {
        let Some(trash_files) = Self::trash_dir() else {
            return Err(FsError::not_supported("recycleBin"));
        };
        tokio::task::spawn_blocking(move || {
            if !trash_files.exists() {
                return Ok(());
            }
            for entry in std::fs::read_dir(&trash_files)
                .map_err(|e| FsError::from_io_error(trash_files.to_string_lossy(), e))?
            {
                let entry = entry
                    .map_err(|e| FsError::from_io_error(trash_files.to_string_lossy(), e))?;
                let p = entry.path();
                if p.is_dir() {
                    std::fs::remove_dir_all(&p)
                        .map_err(|e| FsError::from_io_error(p.to_string_lossy(), e))?;
                } else {
                    std::fs::remove_file(&p)
                        .map_err(|e| FsError::from_io_error(p.to_string_lossy(), e))?;
                }
            }
            Ok(())
        })
        .await
        .map_err(|e| FsError::io("emptyTrash", e))?
    }

    async fn open_default(&self, path: &str) -> Result<(), FsError> {
        #[cfg(target_os = "linux")]
        {
            Command::new("xdg-open")
                .arg(path)
                .spawn()
                .map_err(|e| FsError::from_io_error(path, e))?;
            Ok(())
        }
        #[cfg(target_os = "windows")]
        {
            Command::new("cmd")
                .args(["/C", "start", "", path])
                .spawn()
                .map_err(|e| FsError::from_io_error(path, e))?;
            Ok(())
        }
        #[cfg(not(any(target_os = "linux", target_os = "windows")))]
        {
            let _ = Command::new("open").arg(path).spawn();
            Ok(())
        }
    }

    async fn show_properties(&self, _path: &str) -> Result<(), FsError> {
        Err(FsError::not_supported("propertiesDialog"))
    }

    async fn get_acl_summary(&self, path: &str) -> Result<AclSummary, FsError> {
        let entry = self.stat(path).await?;
        let mode = entry.attributes.posix_mode.clone().unwrap_or_else(|| {
            if entry.attributes.read_only {
                "read-only".to_string()
            } else {
                "read-write".to_string()
            }
        });
        let owner = entry
            .attributes
            .owner
            .clone()
            .unwrap_or_else(|| "current-user".to_string());
        Ok(AclSummary {
            path: entry.path,
            owner: owner.clone(),
            inherited: false,
            summary_text: format!("Mode {mode} · Owner {owner}"),
            entries: vec![AclEntry {
                principal: owner,
                rights: mode,
                access_type: "allow".to_string(),
                inherited: false,
            }],
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[tokio::test]
    async fn read_dir_filters_hidden_and_respects_cancellation() {
        let dir = tempdir().unwrap();
        let visible = dir.path().join("alpha.txt");
        let hidden = dir.path().join(".secret");
        std::fs::write(&visible, b"hello").unwrap();
        std::fs::write(&hidden, b"hidden").unwrap();

        let provider = LinuxFsProvider::new();
        let opts = ReadDirOptions {
            include_hidden: false,
            include_system: false,
            request_id: 1,
            tab_id: "t1".into(),
        };
        let listing = provider
            .read_dir(
                dir.path().to_str().unwrap(),
                opts.clone(),
                CancellationToken::new(),
            )
            .await
            .unwrap();
        assert_eq!(listing.entries.len(), 1);
        assert_eq!(listing.entries[0].name, "alpha.txt");

        let opts_hidden = ReadDirOptions {
            include_hidden: true,
            ..opts
        };
        let listing_all = provider
            .read_dir(
                dir.path().to_str().unwrap(),
                opts_hidden,
                CancellationToken::new(),
            )
            .await
            .unwrap();
        assert_eq!(listing_all.entries.len(), 2);

        let cancelled = CancellationToken::new();
        cancelled.cancel();
        let err = provider
            .read_dir(
                dir.path().to_str().unwrap(),
                ReadDirOptions {
                    include_hidden: true,
                    include_system: true,
                    request_id: 2,
                    tab_id: "t1".into(),
                },
                cancelled,
            )
            .await
            .unwrap_err();
        assert_eq!(err.code, winfinder_shared_types::FsErrorCode::Cancelled);
    }

    #[tokio::test]
    async fn crud_copy_conflict_rename_and_delete() {
        let dir = tempdir().unwrap();
        let provider = LinuxFsProvider::new();
        let sub = dir.path().join("docs");
        provider.create_dir(sub.to_str().unwrap()).await.unwrap();
        let file = sub.join("note.txt");
        provider.create_file(file.to_str().unwrap()).await.unwrap();

        let copied_ask = provider
            .copy(
                file.to_str().unwrap(),
                file.to_str().unwrap(),
                ConflictStrategy::Ask,
            )
            .await
            .unwrap_err();
        assert_eq!(copied_ask.code, winfinder_shared_types::FsErrorCode::Conflict);

        let copied = provider
            .copy(
                file.to_str().unwrap(),
                file.to_str().unwrap(),
                ConflictStrategy::KeepBoth,
            )
            .await
            .unwrap();
        assert_eq!(copied.name, "note (1).txt");

        let renamed_target = sub.join("final.txt");
        let renamed = provider
            .rename(&copied.path, renamed_target.to_str().unwrap())
            .await
            .unwrap();
        assert_eq!(renamed.name, "final.txt");

        provider
            .delete_permanent(&[renamed.path, file.to_string_lossy().to_string()])
            .await
            .unwrap();
        let after = provider
            .read_dir(
                sub.to_str().unwrap(),
                ReadDirOptions {
                    include_hidden: true,
                    include_system: true,
                    request_id: 3,
                    tab_id: "t1".into(),
                },
                CancellationToken::new(),
            )
            .await
            .unwrap();
        assert_eq!(after.total_count, 0);
    }
}
