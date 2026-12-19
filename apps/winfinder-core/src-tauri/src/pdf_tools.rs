use lopdf::encryption::crypt_filters::{Aes256CryptFilter, CryptFilter};
use lopdf::encryption::{EncryptionState, EncryptionVersion, Permissions};
use lopdf::Document;
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use winfinder_shared_types::{FsError, PdfEncryptOptions, PdfInfo};

fn map_pdf_err(path: &str, err: impl std::fmt::Display) -> FsError {
    let msg = err.to_string();
    let lower = msg.to_ascii_lowercase();
    if lower.contains("password") || lower.contains("decrypt") || lower.contains("auth") {
        return FsError::access_denied(path, format!("Incorrect password or encrypted PDF: {msg}"), false);
    }
    FsError::io(path, format!("PDF error: {msg}"))
}

fn normalize_for_save(doc: &mut Document) {
    doc.reference_table.cross_reference_type = lopdf::xref::XrefType::CrossReferenceTable;
    for key in [b"Type".as_slice(), b"W", b"Index", b"Filter", b"Length", b"Prev"] {
        doc.trailer.remove(key);
    }
    doc.objects.retain(|_, obj| {
        obj.type_name()
            .map(|n| ![b"ObjStm".as_slice(), b"XRef".as_slice()].contains(&n))
            .unwrap_or(true)
    });
}

fn write_pdf_atomic(doc: &mut Document, target: &Path) -> Result<(), FsError> {
    normalize_for_save(doc);
    let target_str = target.to_string_lossy().to_string();
    if let Some(parent) = target.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    let tmp: PathBuf = target.with_extension("pdf.wftmp");
    doc.save(&tmp).map_err(|e| FsError::io(&target_str, e))?;
    if target.exists() {
        let _ = std::fs::remove_file(target);
    }
    std::fs::rename(&tmp, target).map_err(|e| {
        let _ = std::fs::remove_file(&tmp);
        FsError::from_io_error(&target_str, e)
    })
}

pub fn pdf_info(path: &str) -> Result<PdfInfo, FsError> {
    let doc = Document::load(path).map_err(|e| map_pdf_err(path, e))?;
    let encrypted = doc.is_encrypted();
    let page_count = if encrypted {
        None
    } else {
        Some(doc.get_pages().len())
    };
    Ok(PdfInfo {
        path: path.to_string(),
        encrypted,
        version: doc.version,
        page_count,
    })
}

pub fn pdf_decrypt_to_bytes(path: &str, password: &str) -> Result<Vec<u8>, FsError> {
    let mut doc = Document::load_with_password(path, password)
        .map_err(|e| map_pdf_err(path, format!("Wrong password: {e}")))?;
    if doc.is_encrypted() {
        doc.decrypt(password)
            .map_err(|e| map_pdf_err(path, format!("Wrong password: {e}")))?;
    }
    normalize_for_save(&mut doc);
    let mut out = Vec::new();
    doc.save_to(&mut out).map_err(|e| map_pdf_err(path, e))?;
    Ok(out)
}

pub fn pdf_remove_password(
    path: &str,
    password: &str,
    output_path: Option<&str>,
) -> Result<String, FsError> {
    let mut doc = Document::load_with_password(path, password)
        .map_err(|e| map_pdf_err(path, format!("Wrong password: {e}")))?;
    if doc.is_encrypted() {
        doc.decrypt(password)
            .map_err(|e| map_pdf_err(path, format!("Wrong password: {e}")))?;
    }
    let dest = output_path
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(path);
    write_pdf_atomic(&mut doc, Path::new(dest))?;
    Ok(dest.to_string())
}

pub fn pdf_set_password(options: &PdfEncryptOptions) -> Result<String, FsError> {
    if options.user_password.is_empty()
        && options.owner_password.as_deref().unwrap_or("").is_empty()
    {
        return Err(FsError::invalid_path(
            &options.path,
            "Please enter a password",
        ));
    }

    let mut doc = if let Some(cur) = options.current_password.as_deref().filter(|s| !s.is_empty()) {
        let mut d = Document::load_with_password(&options.path, cur)
            .map_err(|e| map_pdf_err(&options.path, format!("Wrong current password: {e}")))?;
        if d.is_encrypted() {
            d.decrypt(cur)
                .map_err(|e| map_pdf_err(&options.path, format!("Wrong current password: {e}")))?;
        }
        d
    } else {
        let d = Document::load(&options.path).map_err(|e| map_pdf_err(&options.path, e))?;
        if d.is_encrypted() {
            return Err(FsError::access_denied(
                &options.path,
                "Current password is required to change encryption",
                false,
            ));
        }
        d
    };

    let mut perms = Permissions::COPYABLE_FOR_ACCESSIBILITY;
    if options.allow_print {
        perms |= Permissions::PRINTABLE | Permissions::PRINTABLE_IN_HIGH_QUALITY;
    }
    if options.allow_copy {
        perms |= Permissions::COPYABLE;
    }
    if options.allow_modify {
        perms |= Permissions::MODIFIABLE | Permissions::ASSEMBLABLE;
    }
    if options.allow_annotate {
        perms |= Permissions::ANNOTABLE | Permissions::FILLABLE;
    }

    let owner_pw = options
        .owner_password
        .as_deref()
        .filter(|s| !s.is_empty())
        .unwrap_or(&options.user_password);

    let mut file_key = [0u8; 32];
    getrandom::getrandom(&mut file_key).map_err(|e| FsError::io(&options.path, e))?;

    let crypt_filters: BTreeMap<Vec<u8>, Arc<dyn CryptFilter>> =
        BTreeMap::from([(b"StdCF".to_vec(), Arc::new(Aes256CryptFilter) as Arc<dyn CryptFilter>)]);

    let state = EncryptionState::try_from(EncryptionVersion::V5 {
        encrypt_metadata: true,
        crypt_filters,
        file_encryption_key: &file_key,
        stream_filter: b"StdCF".to_vec(),
        string_filter: b"StdCF".to_vec(),
        owner_password: owner_pw,
        user_password: &options.user_password,
        permissions: perms,
    })
    .map_err(|e| map_pdf_err(&options.path, e))?;

    // PDF 2.0 AES-256 (V5/R6) requires version >= 1.7 / 2.0.
    doc.version = "2.0".to_string();
    doc.encrypt(&state)
        .map_err(|e| map_pdf_err(&options.path, e))?;

    let dest = options
        .output_path
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(&options.path);
    write_pdf_atomic(&mut doc, Path::new(dest))?;
    Ok(dest.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use lopdf::{dictionary, Object, Stream};

    fn make_sample_pdf(path: &Path) {
        let mut doc = Document::with_version("1.5");
        let pages_id = doc.new_object_id();
        let content_id = doc.add_object(Stream::new(dictionary! {}, b"BT ET".to_vec()));
        let page_id = doc.add_object(dictionary! {
            "Type" => "Page",
            "Parent" => pages_id,
            "MediaBox" => vec![0.into(), 0.into(), 612.into(), 792.into()],
            "Contents" => content_id,
        });
        let pages = dictionary! {
            "Type" => "Pages",
            "Kids" => vec![page_id.into()],
            "Count" => 1,
        };
        doc.objects.insert(pages_id, Object::Dictionary(pages));
        let catalog_id = doc.add_object(dictionary! {
            "Type" => "Catalog",
            "Pages" => pages_id,
        });
        doc.trailer.set("Root", catalog_id);
        doc.save(path).unwrap();
    }

    #[test]
    fn pdf_encrypt_decrypt_and_remove_password_roundtrip() {
        let dir = tempfile::tempdir().unwrap();
        let src = dir.path().join("sample.pdf");
        let locked = dir.path().join("locked.pdf");
        let unlocked = dir.path().join("unlocked.pdf");
        make_sample_pdf(&src);

        let info = pdf_info(src.to_str().unwrap()).unwrap();
        assert!(!info.encrypted);
        assert_eq!(info.page_count, Some(1));

        pdf_set_password(&PdfEncryptOptions {
            path: src.to_string_lossy().to_string(),
            output_path: Some(locked.to_string_lossy().to_string()),
            current_password: None,
            user_password: "secret".to_string(),
            owner_password: None,
            allow_print: true,
            allow_copy: false,
            allow_modify: false,
            allow_annotate: false,
        })
        .unwrap();

        let locked_info = pdf_info(locked.to_str().unwrap()).unwrap();
        assert!(locked_info.encrypted);

        assert!(pdf_decrypt_to_bytes(locked.to_str().unwrap(), "wrong").is_err());
        let bytes = pdf_decrypt_to_bytes(locked.to_str().unwrap(), "secret").unwrap();
        assert!(bytes.starts_with(b"%PDF-"));

        pdf_remove_password(
            locked.to_str().unwrap(),
            "secret",
            Some(unlocked.to_str().unwrap()),
        )
        .unwrap();
        let unlocked_info = pdf_info(unlocked.to_str().unwrap()).unwrap();
        assert!(!unlocked_info.encrypted);
        assert_eq!(unlocked_info.page_count, Some(1));
    }
}
