import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowUp,
  ArrowUpFromLine,
  Copy,
  Download,
  File as FileIconLucide,
  Folder,
  FolderPlus,
  KeyRound,
  Network,
  Pencil,
  PlugZap,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Trash2,
  Unplug,
  X,
} from 'lucide-react';
import { useAppStore } from '../stores/useAppStore';
import { sshApi } from '../ipc/remoteClient';
import type {
  RemoteLogEvent,
  RemoteSyncDiffItem,
  RemoteTransferConflict,
  RemoteTransferProgress,
  SshAuthMode,
  SshCommandResult,
  SshEntry,
  SshHostKeyInfo,
  SshKeyInfo,
  SshProfile,
  SshSessionInfo,
  SshTunnelInfo,
} from '../ipc/remoteTypes';
import { formatBytes, joinPath } from '../utils/format';
import { MotionModal } from './MotionModal';
import { MacButton, MacSegmentedControl, MacSwitch } from './MacControls';
import { PluginErrorBoundary } from './PluginErrorBoundary';

type SshTab = 'hosts' | 'browser' | 'terminal' | 'tunnels' | 'keys';

function emptySshProfile(localPath: string): SshProfile {
  return {
    id: '',
    name: '',
    group: '',
    host: '',
    port: 22,
    username: '',
    authMode: 'privateKey',
    privateKeyPath: null,
    remotePath: '/',
    localPath,
    timeoutSecs: 20,
    keepaliveSecs: 30,
    maxRetries: 3,
    atomicUpload: true,
    strictHostKey: true,
    verifySha256: false,
    bookmarks: [],
    notes: '',
  };
}

function remoteParent(p: string): string {
  const clean = p.replace(/\/+$/, '');
  if (!clean || clean === '/') return '/';
  const idx = clean.lastIndexOf('/');
  return idx <= 0 ? '/' : clean.slice(0, idx);
}

function remoteJoin(dir: string, name: string): string {
  return dir === '/' ? `/${name}` : `${dir.replace(/\/+$/, '')}/${name}`;
}

export const SshPanelModal: React.FC = () => {
  const panel = useAppStore((s) => s.sshPanel);
  const setSshPanel = useAppStore((s) => s.setSshPanel);
  const activeTabPath = useAppStore(
    (s) => (s.tabs.find((t) => t.id === s.activeTabId) ?? s.tabs[0])?.path ?? '',
  );
  const localEntries = useAppStore((s) => s.entries);
  const pushToast = useAppStore((s) => s.pushToast);

  const [tab, setTab] = useState<SshTab>('hosts');
  const [profiles, setProfiles] = useState<SshProfile[]>([]);
  const [editing, setEditing] = useState<SshProfile>(() => emptySshProfile(activeTabPath));
  const [password, setPassword] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [filter, setFilter] = useState('');
  const [connecting, setConnecting] = useState(false);

  const [hostKeyPrompt, setHostKeyPrompt] = useState<SshHostKeyInfo | null>(null);
  const [session, setSession] = useState<SshSessionInfo | null>(null);
  const [remotePath, setRemotePath] = useState('/');
  const [remoteEntries, setRemoteEntries] = useState<SshEntry[]>([]);
  const [loadingDir, setLoadingDir] = useState(false);
  const [conflict, setConflict] = useState<RemoteTransferConflict>('overwrite');
  const [verifySha, setVerifySha] = useState(false);

  const [keys, setKeys] = useState<SshKeyInfo[]>([]);
  const [newKeyName, setNewKeyName] = useState('id_ed25519_winfinder');
  const [newKeyComment, setNewKeyComment] = useState('');
  const [newKeyPass, setNewKeyPass] = useState('');

  const [cmdInput, setCmdInput] = useState('');
  const [cmdHistory, setCmdHistory] = useState<string[]>([]);
  const [histIdx, setHistIdx] = useState(-1);
  const [cmdOutputs, setCmdOutputs] = useState<SshCommandResult[]>([]);
  const [execBusy, setExecBusy] = useState(false);

  const [tunnels, setTunnels] = useState<SshTunnelInfo[]>([]);
  const [tunLocalPort, setTunLocalPort] = useState(8080);
  const [tunRemoteHost, setTunRemoteHost] = useState('127.0.0.1');
  const [tunRemotePort, setTunRemotePort] = useState(80);

  const [logs, setLogs] = useState<RemoteLogEvent[]>([]);
  const [transfers, setTransfers] = useState<Map<string, RemoteTransferProgress>>(new Map());
  const [syncDiffs, setSyncDiffs] = useState<RemoteSyncDiffItem[]>([]);
  const [textEdit, setTextEdit] = useState<{ path: string; content: string } | null>(null);

  useEffect(() => {
    if (!panel.open) return;
    void sshApi.listProfiles().then(setProfiles).catch(() => {});
    void sshApi.discoverKeys().then(setKeys).catch(() => {});
    if (panel.initialTab && session) {
      setTab(panel.initialTab);
    }
  }, [panel.open]);

  useEffect(() => {
    let unLog: (() => void) | null = null;
    let unProg: (() => void) | null = null;
    void sshApi.onLog((ev) => setLogs((prev) => [...prev.slice(-299), ev])).then((f) => (unLog = f));
    void sshApi
      .onProgress((ev) =>
        setTransfers((prev) => {
          const next = new Map(prev);
          next.set(ev.taskId, ev);
          return next;
        }),
      )
      .then((f) => (unProg = f));
    return () => {
      unLog?.();
      unProg?.();
    };
  }, []);

  const filteredProfiles = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return profiles;
    return profiles.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.host.toLowerCase().includes(q) ||
        p.group.toLowerCase().includes(q),
    );
  }, [profiles, filter]);

  const loadRemote = async (sid: string, dir: string) => {
    setLoadingDir(true);
    try {
      const list = await sshApi.listDir(sid, dir);
      setRemotePath(dir);
      setRemoteEntries(list);
    } catch (err) {
      pushToast({ title: 'SFTP List Failed', body: String(err), level: 'error' });
    } finally {
      setLoadingDir(false);
    }
  };

  const handleSaveProfile = async () => {
    try {
      const saved = await sshApi.saveProfile({ ...editing, localPath: editing.localPath || activeTabPath });
      setEditing(saved);
      setProfiles(await sshApi.listProfiles());
      pushToast({ title: 'SSH Host Saved', body: saved.name, level: 'info' });
    } catch (err) {
      pushToast({ title: 'Save Failed', body: String(err), level: 'error' });
    }
  };

  const handleImportConfig = async () => {
    try {
      const updated = await sshApi.importConfig();
      setProfiles(updated);
      pushToast({ title: 'Imported ~/.ssh/config', body: `${updated.length} host profile(s) available`, level: 'info' });
    } catch (err) {
      pushToast({ title: 'Import Failed', body: String(err), level: 'error' });
    }
  };

  const handleConnect = async (prof: SshProfile) => {
    setConnecting(true);
    setHostKeyPrompt(null);
    try {
      if (session) await sshApi.disconnect(session.sessionId);
      const outcome = await sshApi.connect(prof, password, passphrase);
      if ('hostKeyVerificationRequired' in outcome) {
        setHostKeyPrompt(outcome.hostKeyVerificationRequired);
        return;
      }
      const info = outcome.connected;
      setSession(info);
      setRemotePath(info.currentDir);
      setTunnels(await sshApi.listTunnels(info.sessionId));
      setTab(panel.initialTab ?? 'browser');
      await loadRemote(info.sessionId, info.currentDir);
      pushToast({
        title: 'SSH Connected',
        body: `${info.username}@${info.host}:${info.port} (${info.authUsed})`,
        level: 'info',
      });
    } catch (err) {
      pushToast({ title: 'SSH Connect Failed', body: String(err), level: 'error' });
    } finally {
      setConnecting(false);
    }
  };

  const handleTrustAndConnect = async () => {
    if (!hostKeyPrompt) return;
    try {
      await sshApi.trustHostKey(
        hostKeyPrompt.host,
        hostKeyPrompt.port,
        hostKeyPrompt.algorithm,
        hostKeyPrompt.publicKeyBase64,
      );
      setHostKeyPrompt(null);
      await handleConnect(editing);
    } catch (err) {
      pushToast({ title: 'Trust Key Failed', body: String(err), level: 'error' });
    }
  };

  const handleDisconnect = async () => {
    if (!session) return;
    await sshApi.disconnect(session.sessionId);
    setSession(null);
    setRemoteEntries([]);
    setTunnels([]);
    setSyncDiffs([]);
    setTab('hosts');
  };

  const handleUpload = async (localPath: string, name: string, recursive: boolean) => {
    if (!session) return;
    const taskId = `sup-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    try {
      await sshApi.upload(
        session.sessionId,
        taskId,
        localPath,
        remoteJoin(remotePath, name),
        conflict,
        recursive,
        verifySha,
      );
      await loadRemote(session.sessionId, remotePath);
      pushToast({ title: 'SFTP Upload Complete', body: name, level: 'info' });
    } catch (err) {
      pushToast({ title: 'Upload Failed', body: String(err), level: 'error' });
    }
  };

  const handleDownload = async (entry: SshEntry) => {
    if (!session) return;
    const taskId = `sdn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    try {
      await sshApi.download(
        session.sessionId,
        taskId,
        joinPath(activeTabPath, entry.name),
        entry.path,
        conflict,
        entry.isDir,
        verifySha,
      );
      pushToast({ title: 'SFTP Download Complete', body: entry.name, level: 'info' });
    } catch (err) {
      pushToast({ title: 'Download Failed', body: String(err), level: 'error' });
    }
  };

  const runExec = async (cmd: string) => {
    if (!session || !cmd.trim()) return;
    setExecBusy(true);
    setCmdHistory((h) => [cmd, ...h.filter((x) => x !== cmd).slice(0, 49)]);
    setHistIdx(-1);
    setCmdInput('');
    try {
      const res = await sshApi.exec(session.sessionId, cmd, 30);
      setCmdOutputs((prev) => [...prev.slice(-39), res]);
    } catch (err) {
      pushToast({ title: 'Command Failed', body: String(err), level: 'error' });
    } finally {
      setExecBusy(false);
    }
  };

  const transferList = Array.from(transfers.values()).reverse();

  return (
    <MotionModal
      open={panel.open}
      onClose={() => setSshPanel({ open: false })}
      testId="ssh-panel-modal"
      ariaLabel="SSH / SFTP Client"
      className="wf-glass-panel w-[1000px] max-w-[96vw] h-[740px] max-h-[92vh] flex flex-col overflow-hidden"
    >
      <div className="flex items-center justify-between gap-3 px-4 py-3 shrink-0" style={{ borderBottom: '1px solid var(--wf-border-subtle)' }}>
        <div className="flex items-center gap-2.5 min-w-0">
          <Terminal size={17} style={{ color: 'var(--wf-accent)' }} />
          <span className="wf-font-display text-[15px] font-semibold">SSH / SFTP Client</span>
          {session && (
            <span
              className="text-[11.5px] px-2 py-0.5 rounded-full truncate"
              style={{ background: 'var(--wf-accent-soft)', color: 'var(--wf-accent)' }}
            >
              {session.username}@{session.host}:{session.port}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <MacSegmentedControl<SshTab>
            layoutId="wf-ssh-tabs"
            value={tab}
            onChange={setTab}
            options={[
              { value: 'hosts', label: 'Hosts' },
              { value: 'browser', label: 'SFTP' },
              { value: 'terminal', label: 'Terminal' },
              { value: 'tunnels', label: 'Tunnels' },
              { value: 'keys', label: 'Keys' },
            ]}
          />
          {session && (
            <MacButton variant="danger" onClick={() => void handleDisconnect()} className="py-1 px-2.5 text-[12px]">
              <Unplug size={13} /> Disconnect
            </MacButton>
          )}
          <button
            type="button"
            aria-label="Close SSH Panel"
            onClick={() => setSshPanel({ open: false })}
            className="wf-hover-btn p-1.5 rounded border-none bg-transparent cursor-pointer"
            style={{ color: 'var(--wf-icon-secondary)' }}
          >
            <X size={15} />
          </button>
        </div>
      </div>
      <div className="flex-1 flex flex-col gap-3 p-4 min-h-0 overflow-hidden">
        <PluginErrorBoundary pluginId="ssh-client">
        {/* Host Key Verification Banner */}
        {hostKeyPrompt && (
          <div
            className="wf-mac-group p-3.5 flex flex-col gap-2 shrink-0 text-[12.5px]"
            style={{
              borderColor: hostKeyPrompt.status === 'mismatch' ? 'var(--wf-danger)' : 'var(--wf-warning)',
            }}
          >
            <div className="flex items-center gap-2 font-semibold" style={{ color: hostKeyPrompt.status === 'mismatch' ? 'var(--wf-danger)' : 'var(--wf-warning)' }}>
              <ShieldAlert size={16} />
              {hostKeyPrompt.status === 'mismatch'
                ? 'HOST KEY MISMATCH — POSSIBLE MITM ATTACK'
                : 'Unknown Host Key — Verify Fingerprint'}
            </div>
            <div className="wf-font-mono text-[11.5px] break-all">
              {hostKeyPrompt.host}:{hostKeyPrompt.port} ({hostKeyPrompt.algorithm})<br />
              Fingerprint: {hostKeyPrompt.fingerprintSha256}
              {hostKeyPrompt.previousFingerprint && (
                <>
                  <br />
                  Previous: {hostKeyPrompt.previousFingerprint}
                </>
              )}
            </div>
            <div className="flex justify-end gap-2">
              <MacButton onClick={() => setHostKeyPrompt(null)}>Cancel</MacButton>
              {hostKeyPrompt.status === 'unknown' && (
                <MacButton variant="primary" onClick={() => void handleTrustAndConnect()}>
                  <ShieldCheck size={13} /> Trust & Connect
                </MacButton>
              )}
            </div>
          </div>
        )}

        {tab === 'hosts' && (
          <div className="flex flex-1 gap-4 min-h-0 overflow-hidden">
            <div className="w-64 shrink-0 flex flex-col gap-2 min-h-0">
              <div className="flex gap-1.5">
                <input
                  className="wf-mac-input flex-1 min-w-0 text-[12px]"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                  placeholder="Search hosts…"
                />
                <MacButton
                  title="New Host"
                  className="px-2"
                  onClick={() => {
                    setEditing(emptySshProfile(activeTabPath));
                    setPassword('');
                    setPassphrase('');
                  }}
                >
                  <Plus size={14} />
                </MacButton>
              </div>
              <MacButton className="w-full py-1 text-[11.5px]" onClick={() => void handleImportConfig()}>
                <Download size={12} /> Import ~/.ssh/config
              </MacButton>
              <div className="wf-mac-group flex-1 overflow-y-auto">
                {filteredProfiles.length === 0 ? (
                  <div className="p-4 text-[12px]" style={{ color: 'var(--wf-text-muted)' }}>
                    No saved SSH hosts yet.
                  </div>
                ) : (
                  filteredProfiles.map((p) => (
                    <div
                      key={p.id}
                      onClick={() => setEditing(p)}
                      className="wf-mac-row cursor-pointer text-[12.5px]"
                      style={{ background: editing.id === p.id ? 'var(--wf-accent-soft)' : 'transparent' }}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="font-medium truncate">{p.name}</div>
                        <div className="text-[11px] truncate" style={{ color: 'var(--wf-text-muted)' }}>
                          {p.username || '?'}@{p.host}:{p.port}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={async (e) => {
                          e.stopPropagation();
                          await sshApi.deleteProfile(p.id);
                          setProfiles(await sshApi.listProfiles());
                        }}
                        className="wf-hover-btn p-1 rounded border-none bg-transparent cursor-pointer"
                        style={{ color: 'var(--wf-danger)' }}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto flex flex-col gap-3 pr-1">
              <div className="wf-mac-group p-3.5 grid grid-cols-2 gap-3 text-[12.5px]">
                <label className="flex flex-col gap-1">
                  <span style={{ color: 'var(--wf-text-secondary)' }}>Profile Name</span>
                  <input className="wf-mac-input" value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} placeholder="Prod Server" />
                </label>
                <label className="flex flex-col gap-1">
                  <span style={{ color: 'var(--wf-text-secondary)' }}>Group</span>
                  <input className="wf-mac-input" value={editing.group} onChange={(e) => setEditing({ ...editing, group: e.target.value })} placeholder="Servers" />
                </label>
                <label className="flex flex-col gap-1">
                  <span style={{ color: 'var(--wf-text-secondary)' }}>Host</span>
                  <input className="wf-mac-input" value={editing.host} onChange={(e) => setEditing({ ...editing, host: e.target.value })} placeholder="192.168.1.10" />
                </label>
                <label className="flex flex-col gap-1">
                  <span style={{ color: 'var(--wf-text-secondary)' }}>Port</span>
                  <input className="wf-mac-input" type="number" value={editing.port} onChange={(e) => setEditing({ ...editing, port: Number(e.target.value) || 22 })} />
                </label>
                <label className="flex flex-col gap-1">
                  <span style={{ color: 'var(--wf-text-secondary)' }}>Username</span>
                  <input className="wf-mac-input" value={editing.username} onChange={(e) => setEditing({ ...editing, username: e.target.value })} placeholder="ubuntu" />
                </label>
                <label className="flex flex-col gap-1">
                  <span style={{ color: 'var(--wf-text-secondary)' }}>Authentication</span>
                  <select className="wf-mac-select" value={editing.authMode} onChange={(e) => setEditing({ ...editing, authMode: e.target.value as SshAuthMode })}>
                    <option value="privateKey">Private Key (Ed25519 / RSA)</option>
                    <option value="password">Password</option>
                  </select>
                </label>
                {editing.authMode === 'privateKey' ? (
                  <>
                    <label className="flex flex-col gap-1">
                      <span style={{ color: 'var(--wf-text-secondary)' }}>Private Key File</span>
                      <select
                        className="wf-mac-select"
                        value={editing.privateKeyPath ?? ''}
                        onChange={(e) => setEditing({ ...editing, privateKeyPath: e.target.value || null })}
                      >
                        <option value="">Select discovered key…</option>
                        {keys.map((k) => (
                          <option key={k.privatePath} value={k.privatePath}>
                            {k.name} ({k.keyType})
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="flex flex-col gap-1">
                      <span style={{ color: 'var(--wf-text-secondary)' }}>Key Passphrase (optional)</span>
                      <input className="wf-mac-input" type="password" value={passphrase} onChange={(e) => setPassphrase(e.target.value)} placeholder="Session only" />
                    </label>
                  </>
                ) : (
                  <label className="col-span-2 flex flex-col gap-1">
                    <span style={{ color: 'var(--wf-text-secondary)' }}>Password (session only)</span>
                    <input className="wf-mac-input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Never written to disk" />
                  </label>
                )}
                <label className="col-span-2 flex flex-col gap-1">
                  <span style={{ color: 'var(--wf-text-secondary)' }}>Remote Start Path</span>
                  <input className="wf-mac-input" value={editing.remotePath} onChange={(e) => setEditing({ ...editing, remotePath: e.target.value })} placeholder="/var/www" />
                </label>
              </div>

              <div className="wf-mac-group text-[12.5px]">
                <div className="wf-mac-row">
                  <span>Strict Host Key Verification (known_hosts SHA-256)</span>
                  <MacSwitch checked={editing.strictHostKey} onChange={(v) => setEditing({ ...editing, strictHostKey: v })} />
                </div>
                <div className="wf-mac-row">
                  <span>Atomic SFTP Upload (.wfpart temp file + rename)</span>
                  <MacSwitch checked={editing.atomicUpload} onChange={(v) => setEditing({ ...editing, atomicUpload: v })} />
                </div>
                <div className="wf-mac-row">
                  <span>Verify SHA-256 Checksum After Upload</span>
                  <MacSwitch checked={editing.verifySha256} onChange={(v) => setEditing({ ...editing, verifySha256: v })} />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 mt-auto">
                <MacButton onClick={() => void handleSaveProfile()}>
                  <KeyRound size={13} /> Save Host
                </MacButton>
                <MacButton
                  variant="primary"
                  disabled={connecting || !editing.host.trim()}
                  onClick={() => void handleConnect(editing)}
                >
                  <PlugZap size={13} /> {connecting ? 'Connecting…' : 'Connect'}
                </MacButton>
              </div>
            </div>
          </div>
        )}

        {tab === 'browser' && (
          <div className="flex flex-1 flex-col gap-2.5 min-h-0 overflow-hidden">
            {!session ? (
              <div className="flex-1 flex flex-col items-center justify-center gap-3 text-[13px]" style={{ color: 'var(--wf-text-muted)' }}>
                <Terminal size={32} strokeWidth={1.3} />
                <span>Connect to an SSH host in the Hosts tab to browse via SFTP.</span>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between gap-2 text-[12px]">
                  <div className="flex items-center gap-3">
                    <label className="flex items-center gap-1.5">
                      <span style={{ color: 'var(--wf-text-secondary)' }}>Conflict:</span>
                      <select
                        className="wf-mac-select py-1 text-[12px]"
                        value={conflict}
                        onChange={(e) => setConflict(e.target.value as RemoteTransferConflict)}
                      >
                        <option value="overwrite">Overwrite</option>
                        <option value="resume">Resume</option>
                        <option value="skip">Skip</option>
                        <option value="rename">Keep Both</option>
                      </select>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input type="checkbox" checked={verifySha} onChange={(e) => setVerifySha(e.target.checked)} />
                      <span>Verify SHA-256</span>
                    </label>
                  </div>
                  <MacButton
                    className="py-1 px-2.5 text-[11.5px]"
                    onClick={async () => {
                      const diffs = await sshApi.compareDirs(session.sessionId, activeTabPath, remotePath);
                      setSyncDiffs(diffs);
                    }}
                  >
                    <RefreshCw size={12} /> Compare Local ↔ Remote
                  </MacButton>
                </div>

                {panel.localPaths && panel.localPaths.length > 0 && (
                  <div className="flex items-center justify-between px-3 py-2 text-[12px]" style={{ background: 'var(--wf-accent-soft)', borderRadius: 'var(--wf-radius-control)' }}>
                    <span>{panel.localPaths.length} item(s) selected from WinFinder</span>
                    <MacButton
                      variant="primary"
                      className="py-1 px-2.5 text-[11.5px]"
                      onClick={async () => {
                        for (const p of panel.localPaths ?? []) {
                          const name = p.split(/[\\/]/).pop() ?? 'item';
                          await handleUpload(p, name, true);
                        }
                        setSshPanel({ open: true, initialTab: 'browser' });
                      }}
                    >
                      <ArrowUpFromLine size={12} /> Upload to {remotePath}
                    </MacButton>
                  </div>
                )}

                <div className="flex-1 grid grid-cols-2 gap-3 min-h-0 overflow-hidden">
                  {/* Local */}
                  <div className="wf-mac-group flex flex-col min-h-0">
                    <div className="px-3 py-2 text-[12px] font-semibold truncate" style={{ borderBottom: '1px solid var(--wf-border-subtle)' }}>
                      Local: {activeTabPath}
                    </div>
                    <div className="flex-1 overflow-y-auto">
                      {localEntries.map((entry) => (
                        <div key={entry.path} className="wf-mac-row py-1.5 text-[12.5px]">
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            {entry.kind === 'directory' ? <Folder size={14} /> : <FileIconLucide size={14} />}
                            <span className="truncate">{entry.name}</span>
                          </div>
                          <span className="text-[11px] tabular-nums" style={{ color: 'var(--wf-text-muted)' }}>
                            {entry.kind === 'directory' ? 'DIR' : formatBytes(entry.sizeBytes)}
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleUpload(entry.path, entry.name, entry.kind === 'directory')}
                            className="wf-hover-btn p-1 rounded border-none bg-transparent cursor-pointer"
                            style={{ color: 'var(--wf-accent)' }}
                            title="Upload via SFTP"
                          >
                            <ArrowUpFromLine size={13} />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Remote SFTP */}
                  <div className="wf-mac-group flex flex-col min-h-0">
                    <div className="px-2.5 py-1.5 flex items-center gap-1.5" style={{ borderBottom: '1px solid var(--wf-border-subtle)' }}>
                      <button
                        type="button"
                        onClick={() => void loadRemote(session.sessionId, remoteParent(remotePath))}
                        className="wf-hover-btn p-1 rounded border-none bg-transparent cursor-pointer"
                      >
                        <ArrowUp size={13} />
                      </button>
                      <input
                        className="wf-mac-input flex-1 min-w-0 py-0.5 text-[12px] wf-font-mono"
                        value={remotePath}
                        onChange={(e) => setRemotePath(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void loadRemote(session.sessionId, remotePath);
                        }}
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          const name = window.prompt('New remote folder:');
                          if (!name?.trim()) return;
                          await sshApi.mkdir(session.sessionId, remoteJoin(remotePath, name.trim()));
                          await loadRemote(session.sessionId, remotePath);
                        }}
                        className="wf-hover-btn p-1 rounded border-none bg-transparent cursor-pointer"
                      >
                        <FolderPlus size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => void loadRemote(session.sessionId, remotePath)}
                        className="wf-hover-btn p-1 rounded border-none bg-transparent cursor-pointer"
                      >
                        <RefreshCw size={13} />
                      </button>
                    </div>
                    <div className="flex-1 overflow-y-auto">
                      {loadingDir ? (
                        <div className="p-4 text-[12px]" style={{ color: 'var(--wf-text-muted)' }}>Loading…</div>
                      ) : (
                        remoteEntries.map((entry) => (
                          <div
                            key={entry.path}
                            onDoubleClick={() => {
                              if (entry.isDir) void loadRemote(session.sessionId, entry.path);
                            }}
                            className="wf-mac-row py-1.5 text-[12.5px]"
                          >
                            <div className="flex items-center gap-2 min-w-0 flex-1">
                              {entry.isDir ? <Folder size={14} /> : <FileIconLucide size={14} />}
                              <span className="truncate">{entry.name}{entry.symlinkTarget ? ` → ${entry.symlinkTarget}` : ''}</span>
                            </div>
                            <span className="text-[11px] wf-font-mono" style={{ color: 'var(--wf-text-muted)' }}>
                              {entry.permissionsOctal ?? ''}
                            </span>
                            <span className="text-[11px] tabular-nums" style={{ color: 'var(--wf-text-muted)' }}>
                              {entry.isDir ? 'DIR' : formatBytes(entry.sizeBytes)}
                            </span>
                            <div className="flex items-center gap-0.5">
                              {!entry.isDir && (
                                <button
                                  type="button"
                                  title="Edit file"
                                  onClick={async () => {
                                    const content = await sshApi.readText(session.sessionId, entry.path);
                                    setTextEdit({ path: entry.path, content });
                                  }}
                                  className="wf-hover-btn p-1 rounded border-none bg-transparent cursor-pointer"
                                >
                                  <Pencil size={12} />
                                </button>
                              )}
                              <button
                                type="button"
                                title="Download"
                                onClick={() => void handleDownload(entry)}
                                className="wf-hover-btn p-1 rounded border-none bg-transparent cursor-pointer"
                                style={{ color: 'var(--wf-accent)' }}
                              >
                                <ArrowDownToLine size={12} />
                              </button>
                              <button
                                type="button"
                                title="Chmod"
                                onClick={async () => {
                                  const octal = window.prompt(`Octal mode for ${entry.name}:`, entry.permissionsOctal ?? '0644');
                                  if (!octal) return;
                                  await sshApi.chmod(session.sessionId, entry.path, octal);
                                  await loadRemote(session.sessionId, remotePath);
                                }}
                                className="wf-hover-btn p-1 rounded border-none bg-transparent cursor-pointer text-[10px] wf-font-mono"
                              >
                                #
                              </button>
                              <button
                                type="button"
                                title="Delete"
                                onClick={async () => {
                                  if (!window.confirm(`Delete remote "${entry.name}"?`)) return;
                                  await sshApi.deletePath(session.sessionId, entry.path, entry.isDir);
                                  await loadRemote(session.sessionId, remotePath);
                                }}
                                className="wf-hover-btn p-1 rounded border-none bg-transparent cursor-pointer"
                                style={{ color: 'var(--wf-danger)' }}
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>

                {textEdit && (
                  <div className="wf-mac-group p-3 flex flex-col gap-2">
                    <div className="flex items-center justify-between text-[12px]">
                      <span className="wf-font-mono truncate">Editing: {textEdit.path}</span>
                      <div className="flex gap-1.5">
                        <MacButton className="py-0.5 px-2 text-[11.5px]" onClick={() => setTextEdit(null)}>Cancel</MacButton>
                        <MacButton
                          variant="primary"
                          className="py-0.5 px-2 text-[11.5px]"
                          onClick={async () => {
                            await sshApi.writeText(session.sessionId, textEdit.path, textEdit.content);
                            setTextEdit(null);
                            await loadRemote(session.sessionId, remotePath);
                          }}
                        >
                          Save
                        </MacButton>
                      </div>
                    </div>
                    <textarea
                      className="wf-mac-input wf-font-mono text-[11.5px] h-24 resize-none"
                      value={textEdit.content}
                      onChange={(e) => setTextEdit({ ...textEdit, content: e.target.value })}
                    />
                  </div>
                )}

                {syncDiffs.length > 0 && (
                  <div className="wf-mac-group max-h-32 overflow-y-auto text-[11.5px]">
                    <div className="px-3 py-1 font-semibold flex justify-between" style={{ borderBottom: '1px solid var(--wf-border-subtle)' }}>
                      <span>Directory Diff ({syncDiffs.filter((d) => d.kind !== 'same').length} differences)</span>
                      <button type="button" onClick={() => setSyncDiffs([])} className="border-none bg-transparent cursor-pointer" style={{ color: 'var(--wf-text-muted)' }}>Close</button>
                    </div>
                    {syncDiffs.filter((d) => d.kind !== 'same').map((d) => (
                      <div key={d.relPath} className="wf-mac-row py-1">
                        <span className="truncate flex-1">{d.relPath}</span>
                        <span className="wf-font-mono" style={{ color: 'var(--wf-accent)' }}>{d.kind}</span>
                      </div>
                    ))}
                  </div>
                )}

                {transferList.length > 0 && (
                  <div className="wf-mac-group max-h-28 overflow-y-auto text-[11.5px]">
                    {transferList.slice(0, 5).map((t) => {
                      const pct = t.totalBytes > 0 ? Math.min(100, Math.round((t.transferredBytes / t.totalBytes) * 100)) : 0;
                      return (
                        <div key={t.taskId} className="wf-mac-row py-1 gap-2">
                          <span className="truncate flex-1">{t.direction === 'upload' ? '↑' : '↓'} {t.remotePath}</span>
                          <span>{pct}% · {t.status}{t.sha256Verified === true ? ' · SHA256 ✓' : t.sha256Verified === false ? ' · SHA256 ✗' : ''}</span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {tab === 'terminal' && (
          <div className="flex flex-1 flex-col gap-2.5 min-h-0">
            {!session ? (
              <div className="flex-1 flex items-center justify-center text-[13px]" style={{ color: 'var(--wf-text-muted)' }}>
                Connect to an SSH host to run remote commands.
              </div>
            ) : (
              <>
                <div className="flex flex-wrap gap-1.5">
                  {['uname -a', 'df -h', 'free -h', 'uptime', 'ls -la', 'pwd'].map((preset) => (
                    <MacButton key={preset} className="py-1 px-2.5 text-[11.5px] wf-font-mono" onClick={() => void runExec(preset)}>
                      {preset}
                    </MacButton>
                  ))}
                </div>
                <div className="wf-mac-group flex-1 overflow-y-auto p-3 wf-font-mono text-[12px] flex flex-col gap-3">
                  {cmdOutputs.length === 0 && logs.length === 0 && (
                    <div style={{ color: 'var(--wf-text-muted)' }}>Ready. Enter a command below to execute on {session.host}.</div>
                  )}
                  {cmdOutputs.map((out, i) => (
                    <div key={i} className="flex flex-col gap-1">
                      <div className="flex items-center justify-between" style={{ color: 'var(--wf-accent)' }}>
                        <span>$ {out.command}</span>
                        <span className="text-[10.5px]" style={{ color: out.exitCode === 0 ? 'var(--wf-success)' : 'var(--wf-danger)' }}>
                          exit {out.exitCode ?? '?'} · {out.durationMs}ms{out.timedOut ? ' (timeout)' : ''}
                        </span>
                      </div>
                      {out.stdout && <pre className="m-0 whitespace-pre-wrap break-all">{out.stdout}</pre>}
                      {out.stderr && <pre className="m-0 whitespace-pre-wrap break-all" style={{ color: 'var(--wf-danger)' }}>{out.stderr}</pre>}
                    </div>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input
                    className="wf-mac-input flex-1 wf-font-mono text-[12.5px]"
                    value={cmdInput}
                    onChange={(e) => setCmdInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void runExec(cmdInput);
                      else if (e.key === 'ArrowUp' && cmdHistory.length > 0) {
                        const next = Math.min(histIdx + 1, cmdHistory.length - 1);
                        setHistIdx(next);
                        setCmdInput(cmdHistory[next] ?? '');
                      } else if (e.key === 'ArrowDown') {
                        const next = Math.max(histIdx - 1, -1);
                        setHistIdx(next);
                        setCmdInput(next >= 0 ? (cmdHistory[next] ?? '') : '');
                      }
                    }}
                    placeholder="Enter remote shell command…"
                  />
                  <MacButton variant="primary" disabled={execBusy || !cmdInput.trim()} onClick={() => void runExec(cmdInput)}>
                    {execBusy ? 'Running…' : 'Run'}
                  </MacButton>
                </div>
              </>
            )}
          </div>
        )}

        {tab === 'tunnels' && (
          <div className="flex flex-1 flex-col gap-3 min-h-0">
            {!session ? (
              <div className="flex-1 flex items-center justify-center text-[13px]" style={{ color: 'var(--wf-text-muted)' }}>
                Connect to an SSH host to create local port forwards (-L).
              </div>
            ) : (
              <>
                <div className="wf-mac-group p-3.5 flex items-end gap-2.5 text-[12px]">
                  <label className="flex flex-col gap-1 w-28">
                    <span style={{ color: 'var(--wf-text-secondary)' }}>Local Port</span>
                    <input className="wf-mac-input" type="number" value={tunLocalPort} onChange={(e) => setTunLocalPort(Number(e.target.value) || 0)} />
                  </label>
                  <label className="flex flex-col gap-1 flex-1">
                    <span style={{ color: 'var(--wf-text-secondary)' }}>Remote Host</span>
                    <input className="wf-mac-input" value={tunRemoteHost} onChange={(e) => setTunRemoteHost(e.target.value)} />
                  </label>
                  <label className="flex flex-col gap-1 w-28">
                    <span style={{ color: 'var(--wf-text-secondary)' }}>Remote Port</span>
                    <input className="wf-mac-input" type="number" value={tunRemotePort} onChange={(e) => setTunRemotePort(Number(e.target.value) || 0)} />
                  </label>
                  <MacButton
                    variant="primary"
                    onClick={async () => {
                      try {
                        await sshApi.startTunnel(session.sessionId, '127.0.0.1', tunLocalPort, tunRemoteHost, tunRemotePort);
                        setTunnels(await sshApi.listTunnels(session.sessionId));
                        pushToast({ title: 'Tunnel Active', body: `127.0.0.1:${tunLocalPort} → ${tunRemoteHost}:${tunRemotePort}`, level: 'info' });
                      } catch (err) {
                        pushToast({ title: 'Tunnel Failed', body: String(err), level: 'error' });
                      }
                    }}
                  >
                    <Network size={13} /> Start Forward
                  </MacButton>
                </div>
                <div className="wf-mac-group flex-1 overflow-y-auto">
                  {tunnels.length === 0 ? (
                    <div className="p-4 text-[12px]" style={{ color: 'var(--wf-text-muted)' }}>No active port forwards.</div>
                  ) : (
                    tunnels.map((t) => (
                      <div key={t.tunnelId} className="wf-mac-row text-[12.5px]">
                        <span className="wf-font-mono">
                          {t.localHost}:{t.localPort} → {t.remoteHost}:{t.remotePort}
                        </span>
                        <MacButton
                          variant="danger"
                          className="py-1 px-2.5 text-[11.5px]"
                          onClick={async () => {
                            await sshApi.stopTunnel(session.sessionId, t.tunnelId);
                            setTunnels(await sshApi.listTunnels(session.sessionId));
                          }}
                        >
                          Stop
                        </MacButton>
                      </div>
                    ))
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {tab === 'keys' && (
          <div className="flex flex-1 flex-col gap-3 min-h-0">
            <div className="wf-mac-group p-3.5 flex items-end gap-2.5 text-[12px]">
              <label className="flex flex-col gap-1 flex-1">
                <span style={{ color: 'var(--wf-text-secondary)' }}>New Ed25519 Key Name</span>
                <input className="wf-mac-input" value={newKeyName} onChange={(e) => setNewKeyName(e.target.value)} />
              </label>
              <label className="flex flex-col gap-1 flex-1">
                <span style={{ color: 'var(--wf-text-secondary)' }}>Comment</span>
                <input className="wf-mac-input" value={newKeyComment} onChange={(e) => setNewKeyComment(e.target.value)} placeholder="you@device" />
              </label>
              <label className="flex flex-col gap-1 w-44">
                <span style={{ color: 'var(--wf-text-secondary)' }}>Passphrase (optional)</span>
                <input className="wf-mac-input" type="password" value={newKeyPass} onChange={(e) => setNewKeyPass(e.target.value)} />
              </label>
              <MacButton
                variant="primary"
                onClick={async () => {
                  try {
                    await sshApi.generateKey(newKeyName, newKeyComment, newKeyPass || undefined);
                    setNewKeyPass('');
                    setKeys(await sshApi.discoverKeys());
                    pushToast({ title: 'Keypair Created', body: `~/.ssh/${newKeyName}`, level: 'info' });
                  } catch (err) {
                    pushToast({ title: 'Keygen Failed', body: String(err), level: 'error' });
                  }
                }}
              >
                <KeyRound size={13} /> Generate
              </MacButton>
            </div>

            <div className="wf-mac-group flex-1 overflow-y-auto">
              {keys.length === 0 ? (
                <div className="p-4 text-[12px]" style={{ color: 'var(--wf-text-muted)' }}>No SSH keys discovered in ~/.ssh.</div>
              ) : (
                keys.map((k) => (
                  <div key={k.privatePath} className="wf-mac-row text-[12.5px]">
                    <div className="min-w-0 flex-1">
                      <div className="font-medium truncate">{k.name} <span className="text-[11px] wf-font-mono" style={{ color: 'var(--wf-text-muted)' }}>({k.keyType})</span></div>
                      <div className="text-[11px] wf-font-mono truncate" style={{ color: 'var(--wf-text-muted)' }}>
                        {k.fingerprintSha256 ?? k.privatePath}
                      </div>
                    </div>
                    {k.publicKeyOpenssh && (
                      <MacButton
                        className="py-1 px-2 text-[11.5px]"
                        onClick={() => {
                          void navigator.clipboard.writeText(k.publicKeyOpenssh ?? '');
                          pushToast({ title: 'Copied Public Key', body: k.name, level: 'info' });
                        }}
                      >
                        <Copy size={12} /> Copy .pub
                      </MacButton>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        )}
        </PluginErrorBoundary>
      </div>
    </MotionModal>
  );
};
