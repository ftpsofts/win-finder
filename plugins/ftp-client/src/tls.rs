use rustls::client::danger::{HandshakeSignatureValid, ServerCertVerified, ServerCertVerifier};
use rustls::pki_types::{CertificateDer, ServerName, UnixTime};
use rustls::{ClientConfig, DigitallySignedStruct, Error as TlsError, RootCertStore, SignatureScheme};
use sha2::{Digest, Sha256};
use std::sync::{Arc, Mutex};

pub fn cert_sha256_hex(cert: &CertificateDer<'_>) -> String {
    let digest = Sha256::digest(cert.as_ref());
    digest
        .iter()
        .map(|b| format!("{b:02X}"))
        .collect::<Vec<_>>()
        .join(":")
}

#[allow(deprecated)]
fn ring_provider() -> rustls::crypto::CryptoProvider {
    rustls::crypto::ring::default_provider()
}

/// Verifier that captures the leaf certificate SHA-256 fingerprint and enforces
/// either an explicit pinned fingerprint or an explicit user opt-in for self-signed certs.
#[derive(Debug)]
struct PinOrAllowVerifier {
    pinned_sha256: Option<String>,
    allow_invalid: bool,
    seen_sha256: Arc<Mutex<Option<String>>>,
}

impl ServerCertVerifier for PinOrAllowVerifier {
    fn verify_server_cert(
        &self,
        end_entity: &CertificateDer<'_>,
        _intermediates: &[CertificateDer<'_>],
        _server_name: &ServerName<'_>,
        _ocsp_response: &[u8],
        _now: UnixTime,
    ) -> Result<ServerCertVerified, TlsError> {
        let fp = cert_sha256_hex(end_entity);
        *self.seen_sha256.lock().unwrap_or_else(|e| e.into_inner()) = Some(fp.clone());
        if let Some(expected) = &self.pinned_sha256 {
            let norm = |s: &str| s.replace([':', ' ', '-'], "").to_ascii_uppercase();
            if norm(expected) != norm(&fp) {
                return Err(TlsError::General(format!(
                    "FTPS certificate fingerprint mismatch (got {fp})"
                )));
            }
            return Ok(ServerCertVerified::assertion());
        }
        if self.allow_invalid {
            return Ok(ServerCertVerified::assertion());
        }
        Err(TlsError::General("TLS certificate verification required".to_string()))
    }

    fn verify_tls12_signature(
        &self,
        message: &[u8],
        cert: &CertificateDer<'_>,
        dss: &DigitallySignedStruct,
    ) -> Result<HandshakeSignatureValid, TlsError> {
        rustls::crypto::verify_tls12_signature(
            message,
            cert,
            dss,
            &ring_provider().signature_verification_algorithms,
        )
    }

    fn verify_tls13_signature(
        &self,
        message: &[u8],
        cert: &CertificateDer<'_>,
        dss: &DigitallySignedStruct,
    ) -> Result<HandshakeSignatureValid, TlsError> {
        rustls::crypto::verify_tls13_signature(
            message,
            cert,
            dss,
            &ring_provider().signature_verification_algorithms,
        )
    }

    fn supported_verify_schemes(&self) -> Vec<SignatureScheme> {
        ring_provider()
            .signature_verification_algorithms
            .supported_schemes()
    }
}

/// Builds a pure-Rust `rustls::ClientConfig` combining OS native roots and Mozilla CA roots,
/// or using certificate pinning / opt-in self-signed verification when explicitly configured.
pub fn build_tls_config(
    allow_invalid_cert: bool,
    pinned_sha256: Option<String>,
) -> (Arc<ClientConfig>, Arc<Mutex<Option<String>>>) {
    let seen = Arc::new(Mutex::new(None));
    let provider = Arc::new(ring_provider());

    if pinned_sha256.is_some() || allow_invalid_cert {
        let verifier = Arc::new(PinOrAllowVerifier {
            pinned_sha256,
            allow_invalid: allow_invalid_cert,
            seen_sha256: seen.clone(),
        });
        let cfg = ClientConfig::builder_with_provider(provider)
            .with_safe_default_protocol_versions()
            .expect("ring supports TLS 1.2/1.3")
            .dangerous()
            .with_custom_certificate_verifier(verifier)
            .with_no_client_auth();
        return (Arc::new(cfg), seen);
    }

    let mut roots = RootCertStore::empty();
    roots.extend(webpki_roots::TLS_SERVER_ROOTS.iter().cloned());
    let native = rustls_native_certs::load_native_certs();
    for cert in native.certs {
        let _ = roots.add(cert);
    }
    let cfg = ClientConfig::builder_with_provider(provider)
        .with_safe_default_protocol_versions()
        .expect("ring supports TLS 1.2/1.3")
        .with_root_certificates(roots)
        .with_no_client_auth();
    (Arc::new(cfg), seen)
}
