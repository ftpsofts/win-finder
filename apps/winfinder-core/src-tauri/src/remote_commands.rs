use crate::AppState;
use tauri::State;
use winfinder_ftp_client::{
    FtpEntry, FtpProfile, FtpRawResult, FtpSessionInfo, FtpSyncDiffItem, FtpTransferRequest,
    TransferConflict,
};
use winfinder_ssh_client::{
    discover_local_keys, generate_ed25519_keypair, SshCommandResult, SshConnectOutcome, SshEntry,
    SshKeyInfo, SshProfile, SshSyncDiffItem, SshTransferConflict, SshTransferRequest, SshTunnelInfo,
};

// ---------------- FTP / FTPS ----------------

#[tauri::command]
pub async fn wf_ftp_list_profiles(state: State<'_, AppState>) -> Result<Vec<FtpProfile>, String> {
    Ok(state.ftp.list_profiles().await)
}

#[tauri::command]
pub async fn wf_ftp_save_profile(
    state: State<'_, AppState>,
    profile: FtpProfile,
) -> Result<FtpProfile, String> {
    state.ftp.save_profile(profile).await
}

#[tauri::command]
pub async fn wf_ftp_delete_profile(
    state: State<'_, AppState>,
    profile_id: String,
) -> Result<(), String> {
    state.ftp.delete_profile(&profile_id).await
}

#[tauri::command]
pub async fn wf_ftp_connect(
    state: State<'_, AppState>,
    profile: FtpProfile,
    password: Option<String>,
) -> Result<FtpSessionInfo, String> {
    state.ftp.connect(profile, password).await
}

#[tauri::command]
pub async fn wf_ftp_disconnect(
    state: State<'_, AppState>,
    session_id: String,
) -> Result<(), String> {
    state.ftp.disconnect(&session_id).await
}

#[tauri::command]
pub async fn wf_ftp_list_dir(
    state: State<'_, AppState>,
    session_id: String,
    path: String,
) -> Result<Vec<FtpEntry>, String> {
    state.ftp.list_dir(&session_id, &path).await
}

#[tauri::command]
pub async fn wf_ftp_mkdir(
    state: State<'_, AppState>,
    session_id: String,
    path: String,
) -> Result<(), String> {
    state.ftp.mkdir(&session_id, &path).await
}

#[tauri::command]
pub async fn wf_ftp_rename(
    state: State<'_, AppState>,
    session_id: String,
    from: String,
    to: String,
) -> Result<(), String> {
    state.ftp.rename(&session_id, &from, &to).await
}

#[tauri::command]
pub async fn wf_ftp_delete(
    state: State<'_, AppState>,
    session_id: String,
    path: String,
    is_dir: bool,
) -> Result<(), String> {
    state.ftp.delete_path(&session_id, &path, is_dir).await
}

#[tauri::command]
pub async fn wf_ftp_chmod(
    state: State<'_, AppState>,
    session_id: String,
    path: String,
    octal: String,
) -> Result<(), String> {
    state.ftp.chmod(&session_id, &path, &octal).await
}

#[tauri::command]
pub async fn wf_ftp_raw_command(
    state: State<'_, AppState>,
    session_id: String,
    command: String,
) -> Result<FtpRawResult, String> {
    state.ftp.raw_command(&session_id, &command).await
}

#[tauri::command]
pub async fn wf_ftp_read_text(
    state: State<'_, AppState>,
    session_id: String,
    remote_path: String,
    max_bytes: usize,
) -> Result<String, String> {
    state
        .ftp
        .read_text(&session_id, &remote_path, max_bytes.min(2 * 1024 * 1024))
        .await
}

#[tauri::command]
pub async fn wf_ftp_write_text(
    state: State<'_, AppState>,
    session_id: String,
    remote_path: String,
    content: String,
) -> Result<(), String> {
    state.ftp.write_text(&session_id, &remote_path, &content).await
}

#[tauri::command]
pub async fn wf_ftp_upload(
    state: State<'_, AppState>,
    session_id: String,
    task_id: String,
    local_path: String,
    remote_path: String,
    conflict: TransferConflict,
    recursive: bool,
) -> Result<(), String> {
    state
        .ftp
        .upload(FtpTransferRequest {
            session_id,
            task_id,
            local_path,
            remote_path,
            conflict,
            recursive,
        })
        .await
}

#[tauri::command]
pub async fn wf_ftp_download(
    state: State<'_, AppState>,
    session_id: String,
    task_id: String,
    local_path: String,
    remote_path: String,
    conflict: TransferConflict,
    recursive: bool,
) -> Result<(), String> {
    state
        .ftp
        .download(FtpTransferRequest {
            session_id,
            task_id,
            local_path,
            remote_path,
            conflict,
            recursive,
        })
        .await
}

#[tauri::command]
pub async fn wf_ftp_cancel_transfer(
    state: State<'_, AppState>,
    session_id: String,
    task_id: String,
) -> Result<(), String> {
    state.ftp.cancel_transfer(&session_id, &task_id).await;
    Ok(())
}

#[tauri::command]
pub async fn wf_ftp_compare_dirs(
    state: State<'_, AppState>,
    session_id: String,
    local_dir: String,
    remote_dir: String,
) -> Result<Vec<FtpSyncDiffItem>, String> {
    state.ftp.compare_dirs(&session_id, &local_dir, &remote_dir).await
}

// ---------------- SSH / SFTP ----------------

#[tauri::command]
pub async fn wf_ssh_list_profiles(state: State<'_, AppState>) -> Result<Vec<SshProfile>, String> {
    Ok(state.ssh.list_profiles().await)
}

#[tauri::command]
pub async fn wf_ssh_save_profile(
    state: State<'_, AppState>,
    profile: SshProfile,
) -> Result<SshProfile, String> {
    state.ssh.save_profile(profile).await
}

#[tauri::command]
pub async fn wf_ssh_delete_profile(
    state: State<'_, AppState>,
    profile_id: String,
) -> Result<(), String> {
    state.ssh.delete_profile(&profile_id).await
}

#[tauri::command]
pub async fn wf_ssh_import_config(state: State<'_, AppState>) -> Result<Vec<SshProfile>, String> {
    state.ssh.import_ssh_config().await
}

#[tauri::command]
pub async fn wf_ssh_discover_keys() -> Result<Vec<SshKeyInfo>, String> {
    tokio::task::spawn_blocking(discover_local_keys)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn wf_ssh_generate_key(
    name: String,
    comment: String,
    passphrase: Option<String>,
) -> Result<SshKeyInfo, String> {
    tokio::task::spawn_blocking(move || {
        generate_ed25519_keypair(&name, &comment, passphrase.as_deref())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn wf_ssh_trust_host_key(
    state: State<'_, AppState>,
    host: String,
    port: u16,
    algorithm: String,
    public_key_base64: String,
) -> Result<(), String> {
    state
        .ssh
        .trust_host_key(&host, port, &algorithm, &public_key_base64)
}

#[tauri::command]
pub async fn wf_ssh_connect(
    state: State<'_, AppState>,
    profile: SshProfile,
    password: Option<String>,
    passphrase: Option<String>,
) -> Result<SshConnectOutcome, String> {
    state.ssh.connect(profile, password, passphrase).await
}

#[tauri::command]
pub async fn wf_ssh_disconnect(
    state: State<'_, AppState>,
    session_id: String,
) -> Result<(), String> {
    state.ssh.disconnect(&session_id).await
}

#[tauri::command]
pub async fn wf_ssh_list_dir(
    state: State<'_, AppState>,
    session_id: String,
    path: String,
) -> Result<Vec<SshEntry>, String> {
    state.ssh.list_dir(&session_id, &path).await
}

#[tauri::command]
pub async fn wf_ssh_mkdir(
    state: State<'_, AppState>,
    session_id: String,
    path: String,
) -> Result<(), String> {
    state.ssh.mkdir(&session_id, &path).await
}

#[tauri::command]
pub async fn wf_ssh_rename(
    state: State<'_, AppState>,
    session_id: String,
    from: String,
    to: String,
) -> Result<(), String> {
    state.ssh.rename(&session_id, &from, &to).await
}

#[tauri::command]
pub async fn wf_ssh_delete(
    state: State<'_, AppState>,
    session_id: String,
    path: String,
    is_dir: bool,
) -> Result<(), String> {
    state.ssh.delete_path(&session_id, &path, is_dir).await
}

#[tauri::command]
pub async fn wf_ssh_chmod(
    state: State<'_, AppState>,
    session_id: String,
    path: String,
    octal: String,
) -> Result<(), String> {
    state.ssh.chmod(&session_id, &path, &octal).await
}

#[tauri::command]
pub async fn wf_ssh_read_text(
    state: State<'_, AppState>,
    session_id: String,
    remote_path: String,
    max_bytes: usize,
) -> Result<String, String> {
    state
        .ssh
        .read_text(&session_id, &remote_path, max_bytes.min(2 * 1024 * 1024))
        .await
}

#[tauri::command]
pub async fn wf_ssh_write_text(
    state: State<'_, AppState>,
    session_id: String,
    remote_path: String,
    content: String,
) -> Result<(), String> {
    state.ssh.write_text(&session_id, &remote_path, &content).await
}

#[tauri::command]
pub async fn wf_ssh_upload(
    state: State<'_, AppState>,
    session_id: String,
    task_id: String,
    local_path: String,
    remote_path: String,
    conflict: SshTransferConflict,
    recursive: bool,
    verify_sha256: bool,
) -> Result<(), String> {
    state
        .ssh
        .upload(SshTransferRequest {
            session_id,
            task_id,
            local_path,
            remote_path,
            conflict,
            recursive,
            verify_sha256,
        })
        .await
}

#[tauri::command]
pub async fn wf_ssh_download(
    state: State<'_, AppState>,
    session_id: String,
    task_id: String,
    local_path: String,
    remote_path: String,
    conflict: SshTransferConflict,
    recursive: bool,
    verify_sha256: bool,
) -> Result<(), String> {
    state
        .ssh
        .download(SshTransferRequest {
            session_id,
            task_id,
            local_path,
            remote_path,
            conflict,
            recursive,
            verify_sha256,
        })
        .await
}

#[tauri::command]
pub async fn wf_ssh_cancel_transfer(
    state: State<'_, AppState>,
    session_id: String,
    task_id: String,
) -> Result<(), String> {
    state.ssh.cancel_transfer(&session_id, &task_id).await;
    Ok(())
}

#[tauri::command]
pub async fn wf_ssh_exec(
    state: State<'_, AppState>,
    session_id: String,
    command: String,
    timeout_secs: u64,
) -> Result<SshCommandResult, String> {
    state.ssh.exec_command(&session_id, &command, timeout_secs).await
}

#[tauri::command]
pub async fn wf_ssh_start_tunnel(
    state: State<'_, AppState>,
    session_id: String,
    local_host: String,
    local_port: u16,
    remote_host: String,
    remote_port: u16,
) -> Result<SshTunnelInfo, String> {
    state
        .ssh
        .start_local_tunnel(&session_id, &local_host, local_port, &remote_host, remote_port)
        .await
}

#[tauri::command]
pub async fn wf_ssh_stop_tunnel(
    state: State<'_, AppState>,
    session_id: String,
    tunnel_id: String,
) -> Result<(), String> {
    state.ssh.stop_tunnel(&session_id, &tunnel_id).await
}

#[tauri::command]
pub async fn wf_ssh_list_tunnels(
    state: State<'_, AppState>,
    session_id: String,
) -> Result<Vec<SshTunnelInfo>, String> {
    state.ssh.list_tunnels(&session_id).await
}

#[tauri::command]
pub async fn wf_ssh_compare_dirs(
    state: State<'_, AppState>,
    session_id: String,
    local_dir: String,
    remote_dir: String,
) -> Result<Vec<SshSyncDiffItem>, String> {
    state.ssh.compare_dirs(&session_id, &local_dir, &remote_dir).await
}
