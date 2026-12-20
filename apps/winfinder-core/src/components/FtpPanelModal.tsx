import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowUp,
  ArrowUpFromLine,
  File as FileIconLucide,
  Folder,
  FolderPlus,
  KeyRound,
  Pencil,
  PlugZap,
  Plus,
  RefreshCw,
  Server,
  Shield,
  Terminal,
  Trash2,
  Unplug,
  X,
} from 'lucide-react';
import { useAppStore } from '../stores/useAppStore';
import { ftpApi } from '../ipc/remoteClient';
import type {
  FtpDataMode,
  FtpEntry,
  FtpProfile,
  FtpSessionInfo,
  FtpTlsMode,
  FtpTransferMode,
  RemoteLogEvent,
  RemoteSyncDiffItem,
  RemoteTransferConflict,
  RemoteTransferProgress,
} from '../ipc/remoteTypes';
import { formatBytes, joinPath } from '../utils/format';
import { MotionModal } from './MotionModal';
import { MacButton, MacSegmentedControl, MacSwitch } from './MacControls';
import { PluginErrorBoundary } from './PluginErrorBoundary';

type FtpTab = 'sites' | 'browser' | 'sync' | 'queue';

function emptyFtpProfile(localPath: string): FtpProfile {
  return {
    id: '',
    name: '',
    group: '',
    host: '',
    port: 21,
    username: '',
    anonymous: false,
    tlsMode: 'explicit',
    allowInvalidCert: false,
    pinnedCertSha256: null,
    dataMode: 'extendedPassive',
    transferMode: 'auto',
    remotePath: '/',
    localPath,
    timeoutSecs: 20,
    maxRetries: 3,
    atomicUpload: true,
    utf8: true,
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

export const FtpPanelModal: React.FC = () => {
  const panel = useAppStore((s) => s.ftpPanel);
  const setFtpPanel = useAppStore((s) => s.setFtpPanel);
  const activeTabPath = useAppStore(
    (s) => (s.tabs.find((t) => t.id === s.activeTabId) ?? s.tabs[0])?.path ?? '',
  );
  const localEntries = useAppStore((s) => s.entries);
  const pushToast = useAppStore((s) => s.pushToast);

  const [tab, setTab] = useState<FtpTab>('sites');
  const [profiles, setProfiles] = useState<FtpProfile[]>([]);
  const [editing, setEditing] = useState<FtpProfile>(() => emptyFtpProfile(activeTabPath));
  const [password, setPassword] = useState('');
  const [siteFilter, setSiteFilter] = useState('');
  const [connecting, setConnecting] = useState(false);

  const [session, setSession] = useState<FtpSessionInfo | null>(null);
  const [remotePath, setRemotePath] = useState('/');
  const [remoteEntries, setRemoteEntries] = useState<FtpEntry[]>([]);
  const [loadingDir, setLoadingDir] = useState(false);
  const [conflict, setConflict] = useState<RemoteTransferConflict>('overwrite');
  const [rawCmd, setRawCmd] = useState('');
  const [logs, setLogs] = useState<RemoteLogEvent[]>([]);
  const [transfers, setTransfers] = useState<Map<string, RemoteTransferProgress>>(new Map());
  const [syncDiffs, setSyncDiffs] = useState<RemoteSyncDiffItem[]>([]);
  const [syncLoading, setSyncLoading] = useState(false);
  const [textEdit, setTextEdit] = useState<{ path: string; content: string } | null>(null);

  useEffect(() => {
    if (!panel.open) return;
    void ftpApi.listProfiles().then(setProfiles).catch(() => {});
    if (panel.localPaths && panel.localPaths.length > 0 && session) {
      setTab('browser');
    }
  }, [panel.open]);

  useEffect(() => {
    let unLog: (() => void) | null = null;
    let unProg: (() => void) | null = null;
    void ftpApi.onLog((ev) => setLogs((prev) => [...prev.slice(-299), ev])).then((f) => (unLog = f));
    void ftpApi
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
    const q = siteFilter.trim().toLowerCase();
    if (!q) return profiles;
    return profiles.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.host.toLowerCase().includes(q) ||
        p.group.toLowerCase().includes(q),
    );
  }, [profiles, siteFilter]);

  const loadRemote = async (sid: string, dir: string) => {
    setLoadingDir(true);
    try {
      const items = await ftpApi.listDir(sid, dir);
      setRemotePath(dir);
      setRemoteEntries(items);
    } catch (err) {
      pushToast({ title: 'FTP List Failed', body: String(err), level: 'error' });
    } finally {
      setLoadingDir(false);
    }
  };

  const handleSaveProfile = async () => {
    try {
      const saved = await ftpApi.saveProfile({ ...editing, localPath: editing.localPath || activeTabPath });
      setEditing(saved);
      setProfiles(await ftpApi.listProfiles());
      pushToast({ title: 'Site Saved', body: saved.name, level: 'info' });
    } catch (err) {
      pushToast({ title: 'Save Failed', body: String(err), level: 'error' });
    }
  };

  const handleDeleteProfile = async (id: string) => {
    try {
      await ftpApi.deleteProfile(id);
      setProfiles(await ftpApi.listProfiles());
      if (editing.id === id) setEditing(emptyFtpProfile(activeTabPath));
    } catch (err) {
      pushToast({ title: 'Delete Failed', body: String(err), level: 'error' });
    }
  };

  const handleConnect = async (prof: FtpProfile) => {
    setConnecting(true);
    try {
      if (session) await ftpApi.disconnect(session.sessionId);
      const info = await ftpApi.connect(prof, password);
      setSession(info);
      setRemotePath(info.currentDir);
      setTab('browser');
      await loadRemote(info.sessionId, info.currentDir);
      pushToast({
        title: 'FTP Connected',
        body: `${info.username}@${info.host}:${info.port}${info.certSha256 ? ' (TLS)' : ''}`,
        level: 'info',
      });
    } catch (err) {
      pushToast({ title: 'FTP Connect Failed', body: String(err), level: 'error' });
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnect = async () => {
    if (!session) return;
    await ftpApi.disconnect(session.sessionId);
    setSession(null);
    setRemoteEntries([]);
    setSyncDiffs([]);
    setTab('sites');
  };

  const handleUpload = async (localPath: string, name: string, recursive: boolean) => {
    if (!session) return;
    const taskId = `up-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const target = remoteJoin(remotePath, name);
    try {
      await ftpApi.upload(session.sessionId, taskId, localPath, target, conflict, recursive);
      await loadRemote(session.sessionId, remotePath);
      pushToast({ title: 'Upload Complete', body: name, level: 'info' });
    } catch (err) {
      pushToast({ title: 'Upload Failed', body: String(err), level: 'error' });
    }
  };

  const handleDownload = async (entry: FtpEntry) => {
    if (!session) return;
    const taskId = `dn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const localTarget = joinPath(activeTabPath, entry.name);
    try {
      await ftpApi.download(session.sessionId, taskId, localTarget, entry.path, conflict, entry.isDir);
      pushToast({ title: 'Download Complete', body: entry.name, level: 'info' });
    } catch (err) {
      pushToast({ title: 'Download Failed', body: String(err), level: 'error' });
    }
  };

  const handleSyncCompare = async () => {
    if (!session) return;
    setSyncLoading(true);
    try {
      const diffs = await ftpApi.compareDirs(session.sessionId, activeTabPath, remotePath);
      setSyncDiffs(diffs);
    } catch (err) {
      pushToast({ title: 'Compare Failed', body: String(err), level: 'error' });
    } finally {
      setSyncLoading(false);
    }
  };

  const handleRawSubmit = async () => {
    if (!session || !rawCmd.trim()) return;
    const cmd = rawCmd.trim();
    setRawCmd('');
    try {
      await ftpApi.rawCommand(session.sessionId, cmd);
    } catch (err) {
      pushToast({ title: 'Command Failed', body: String(err), level: 'error' });
    }
  };

  const transferList = Array.from(transfers.values()).reverse();

  return (
    <MotionModal
      open={panel.open}
      onClose={() => setFtpPanel({ open: false })}
      testId="ftp-panel-modal"
      ariaLabel="FTP / FTPS Client"
      className="wf-glass-panel w-[980px] max-w-[96vw] h-[720px] max-h-[92vh] flex flex-col overflow-hidden"
    >
      <div className="flex items-center justify-between gap-3 px-4 py-3 shrink-0" style={{ borderBottom: '1px solid var(--wf-border-subtle)' }}>
        <div className="flex items-center gap-2.5 min-w-0">
          <Server size={17} style={{ color: 'var(--wf-accent)' }} />
          <span className="wf-font-display text-[15px] font-semibold">FTP / FTPS Client</span>
          {session && (
            <span
              className="text-[11.5px] px-2 py-0.5 rounded-full truncate"
              style={{ background: 'var(--wf-accent-soft)', color: 'var(--wf-accent)' }}
            >
              {session.username}@{session.host}:{session.port} ({session.tlsMode.toUpperCase()})
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <MacSegmentedControl<FtpTab>
            layoutId="wf-ftp-tabs"
            value={tab}
            onChange={setTab}
            options={[
              { value: 'sites', label: 'Sites' },
              { value: 'browser', label: 'Browser' },
              { value: 'sync', label: 'Sync' },
              { value: 'queue', label: `Queue (${transferList.length})` },
            ]}
          />
          {session && (
            <MacButton variant="danger" onClick={() => void handleDisconnect()} className="py-1 px-2.5 text-[12px]">
              <Unplug size={13} /> Disconnect
            </MacButton>
          )}
          <button
            type="button"
            aria-label="Close FTP Panel"
            onClick={() => setFtpPanel({ open: false })}
            className="wf-hover-btn p-1.5 rounded border-none bg-transparent cursor-pointer"
            style={{ color: 'var(--wf-icon-secondary)' }}
          >
            <X size={15} />
          </button>
        </div>
      </div>
      <div className="flex-1 flex flex-col gap-3 p-4 min-h-0 overflow-hidden">
        <PluginErrorBoundary pluginId="ftp-client">
        {tab === 'sites' && (
          <div className="flex flex-1 gap-4 min-h-0 overflow-hidden">
            {/* Saved Sites List */}
            <div className="w-64 shrink-0 flex flex-col gap-2 min-h-0">
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={siteFilter}
                  onChange={(e) => setSiteFilter(e.target.value)}
                  placeholder="Search sites…"
                  className="wf-mac-input flex-1 min-w-0 text-[12px]"
                />
                <MacButton
                  onClick={() => {
                    setEditing(emptyFtpProfile(activeTabPath));
                    setPassword('');
                  }}
                  title="New Site"
                  className="px-2"
                >
                  <Plus size={14} />
                </MacButton>
              </div>
              <div className="wf-mac-group flex-1 overflow-y-auto">
                {filteredProfiles.length === 0 ? (
                  <div className="p-4 text-[12px]" style={{ color: 'var(--wf-text-muted)' }}>
                    No saved FTP sites yet.
                  </div>
                ) : (
                  filteredProfiles.map((p) => (
                    <div
                      key={p.id}
                      onClick={() => setEditing(p)}
                      className="wf-mac-row cursor-pointer text-[12.5px]"
                      style={{
                        background: editing.id === p.id ? 'var(--wf-accent-soft)' : 'transparent',
                      }}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="font-medium truncate">{p.name}</div>
                        <div className="text-[11px] truncate" style={{ color: 'var(--wf-text-muted)' }}>
                          {p.tlsMode.toUpperCase()} · {p.host}:{p.port}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleDeleteProfile(p.id);
                        }}
                        className="wf-hover-btn p-1 rounded border-none bg-transparent cursor-pointer"
                        style={{ color: 'var(--wf-danger)' }}
                        title="Delete site"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Site Editor */}
            <div className="flex-1 overflow-y-auto flex flex-col gap-3 pr-1">
              <div className="wf-mac-group p-3.5 grid grid-cols-2 gap-3 text-[12.5px]">
                <label className="flex flex-col gap-1">
                  <span style={{ color: 'var(--wf-text-secondary)' }}>Profile Name</span>
                  <input
                    className="wf-mac-input"
                    value={editing.name}
                    onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                    placeholder="Production Web"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span style={{ color: 'var(--wf-text-secondary)' }}>Group</span>
                  <input
                    className="wf-mac-input"
                    value={editing.group}
                    onChange={(e) => setEditing({ ...editing, group: e.target.value })}
                    placeholder="Work"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span style={{ color: 'var(--wf-text-secondary)' }}>Host</span>
                  <input
                    className="wf-mac-input"
                    value={editing.host}
                    onChange={(e) => setEditing({ ...editing, host: e.target.value })}
                    placeholder="ftp.example.com"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span style={{ color: 'var(--wf-text-secondary)' }}>Port</span>
                  <input
                    className="wf-mac-input"
                    type="number"
                    value={editing.port}
                    onChange={(e) => setEditing({ ...editing, port: Number(e.target.value) || 21 })}
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span style={{ color: 'var(--wf-text-secondary)' }}>TLS Encryption</span>
                  <select
                    className="wf-mac-select"
                    value={editing.tlsMode}
                    onChange={(e) => {
                      const mode = e.target.value as FtpTlsMode;
                      const defaultPort = mode === 'implicit' ? 990 : 21;
                      setEditing({
                        ...editing,
                        tlsMode: mode,
                        port: editing.port === 21 || editing.port === 990 ? defaultPort : editing.port,
                      });
                    }}
                  >
                    <option value="explicit">Explicit FTPS (AUTH TLS)</option>
                    <option value="implicit">Implicit FTPS (Port 990)</option>
                    <option value="plain">Plain FTP (Insecure)</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1">
                  <span style={{ color: 'var(--wf-text-secondary)' }}>Data Mode</span>
                  <select
                    className="wf-mac-select"
                    value={editing.dataMode}
                    onChange={(e) => setEditing({ ...editing, dataMode: e.target.value as FtpDataMode })}
                  >
                    <option value="extendedPassive">Extended Passive (EPSV)</option>
                    <option value="passive">Passive (PASV)</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1">
                  <span style={{ color: 'var(--wf-text-secondary)' }}>Username</span>
                  <input
                    className="wf-mac-input"
                    disabled={editing.anonymous}
                    value={editing.username}
                    onChange={(e) => setEditing({ ...editing, username: e.target.value })}
                    placeholder="deploy"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span style={{ color: 'var(--wf-text-secondary)' }}>Password (session only)</span>
                  <input
                    className="wf-mac-input"
                    type="password"
                    disabled={editing.anonymous}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Never written to disk"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span style={{ color: 'var(--wf-text-secondary)' }}>Transfer Type</span>
                  <select
                    className="wf-mac-select"
                    value={editing.transferMode}
                    onChange={(e) => setEditing({ ...editing, transferMode: e.target.value as FtpTransferMode })}
                  >
                    <option value="auto">Auto (ASCII/Binary)</option>
                    <option value="binary">Binary</option>
                    <option value="ascii">ASCII</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1">
                  <span style={{ color: 'var(--wf-text-secondary)' }}>Remote Start Path</span>
                  <input
                    className="wf-mac-input"
                    value={editing.remotePath}
                    onChange={(e) => setEditing({ ...editing, remotePath: e.target.value })}
                    placeholder="/public_html"
                  />
                </label>
                <label className="col-span-2 flex flex-col gap-1">
                  <span style={{ color: 'var(--wf-text-secondary)' }}>Pinned TLS Cert SHA-256 (optional)</span>
                  <input
                    className="wf-mac-input wf-font-mono text-[11.5px]"
                    value={editing.pinnedCertSha256 ?? ''}
                    onChange={(e) => setEditing({ ...editing, pinnedCertSha256: e.target.value.trim() || null })}
                    placeholder="AA:BB:CC:… (leave empty to use system + Mozilla CA roots)"
                  />
                </label>
              </div>

              <div className="wf-mac-group text-[12.5px]">
                <div className="wf-mac-row">
                  <span>Anonymous Login</span>
                  <MacSwitch checked={editing.anonymous} onChange={(v) => setEditing({ ...editing, anonymous: v })} />
                </div>
                <div className="wf-mac-row">
                  <span>Atomic Upload (.wfpart temp file + rename)</span>
                  <MacSwitch checked={editing.atomicUpload} onChange={(v) => setEditing({ ...editing, atomicUpload: v })} />
                </div>
                <div className="wf-mac-row">
                  <span className="flex items-center gap-1.5">
                    <Shield size={13} /> Allow Self-Signed / Unverified TLS Certificate
                  </span>
                  <MacSwitch checked={editing.allowInvalidCert} onChange={(v) => setEditing({ ...editing, allowInvalidCert: v })} />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 mt-auto">
                <MacButton onClick={() => void handleSaveProfile()}>
                  <KeyRound size={13} /> Save Site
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
                <Server size={32} strokeWidth={1.3} />
                <span>Connect to an FTP / FTPS site in the Sites tab to browse files.</span>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between gap-2 text-[12px]">
                  <div className="flex items-center gap-1.5">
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
                  </div>
                  <div className="text-[11px] wf-font-mono truncate" style={{ color: 'var(--wf-text-muted)' }}>
                    MLSD: {session.supportsMlsd ? 'yes' : 'no'} · REST: {session.supportsRest ? 'yes' : 'no'} · Atomic: {session.tlsMode !== 'plain' ? 'TLS' : 'Plain'}
                  </div>
                </div>

                {panel.localPaths && panel.localPaths.length > 0 && (
                  <div
                    className="flex items-center justify-between gap-2 px-3 py-2 text-[12px]"
                    style={{
                      background: 'var(--wf-accent-soft)',
                      borderRadius: 'var(--wf-radius-control)',
                    }}
                  >
                    <span>{panel.localPaths.length} item(s) queued from WinFinder selection</span>
                    <div className="flex gap-1.5">
                      <MacButton
                        variant="primary"
                        className="py-1 px-2.5 text-[11.5px]"
                        onClick={async () => {
                          for (const p of panel.localPaths ?? []) {
                            const name = p.split(/[\\/]/).pop() ?? 'item';
                            await handleUpload(p, name, true);
                          }
                          setFtpPanel({ open: true });
                        }}
                      >
                        <ArrowUpFromLine size={12} /> Upload to {remotePath}
                      </MacButton>
                    </div>
                  </div>
                )}

                <div className="flex-1 grid grid-cols-2 gap-3 min-h-0 overflow-hidden">
                  {/* Local Pane */}
                  <div className="wf-mac-group flex flex-col min-h-0">
                    <div className="px-3 py-2 text-[12px] font-semibold flex items-center justify-between" style={{ borderBottom: '1px solid var(--wf-border-subtle)' }}>
                      <span className="truncate">Local: {activeTabPath}</span>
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
                            title="Upload to remote"
                            onClick={() => void handleUpload(entry.path, entry.name, entry.kind === 'directory')}
                            className="wf-hover-btn p-1 rounded border-none bg-transparent cursor-pointer"
                            style={{ color: 'var(--wf-accent)' }}
                          >
                            <ArrowUpFromLine size={13} />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Remote Pane */}
                  <div className="wf-mac-group flex flex-col min-h-0">
                    <div className="px-2.5 py-1.5 flex items-center gap-1.5" style={{ borderBottom: '1px solid var(--wf-border-subtle)' }}>
                      <button
                        type="button"
                        onClick={() => void loadRemote(session.sessionId, remoteParent(remotePath))}
                        className="wf-hover-btn p-1 rounded border-none bg-transparent cursor-pointer"
                        title="Parent folder"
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
                          const name = window.prompt('New remote folder name:');
                          if (!name?.trim()) return;
                          await ftpApi.mkdir(session.sessionId, remoteJoin(remotePath, name.trim()));
                          await loadRemote(session.sessionId, remotePath);
                        }}
                        className="wf-hover-btn p-1 rounded border-none bg-transparent cursor-pointer"
                        title="New Folder"
                      >
                        <FolderPlus size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => void loadRemote(session.sessionId, remotePath)}
                        className="wf-hover-btn p-1 rounded border-none bg-transparent cursor-pointer"
                        title="Refresh"
                      >
                        <RefreshCw size={13} />
                      </button>
                    </div>
                    <div className="flex-1 overflow-y-auto">
                      {loadingDir ? (
                        <div className="p-4 text-[12px]" style={{ color: 'var(--wf-text-muted)' }}>
                          Loading remote directory…
                        </div>
                      ) : remoteEntries.length === 0 ? (
                        <div className="p-4 text-[12px]" style={{ color: 'var(--wf-text-muted)' }}>
                          Empty directory
                        </div>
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
                              <span className="truncate">{entry.name}</span>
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
                                  title="Edit text file"
                                  onClick={async () => {
                                    const content = await ftpApi.readText(session.sessionId, entry.path);
                                    setTextEdit({ path: entry.path, content });
                                  }}
                                  className="wf-hover-btn p-1 rounded border-none bg-transparent cursor-pointer"
                                >
                                  <Pencil size={12} />
                                </button>
                              )}
                              <button
                                type="button"
                                title="Download to current folder"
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
                                  const octal = window.prompt(`Octal permissions for ${entry.name}:`, entry.permissionsOctal ?? '0644');
                                  if (!octal) return;
                                  await ftpApi.chmod(session.sessionId, entry.path, octal);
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
                                  await ftpApi.deletePath(session.sessionId, entry.path, entry.isDir);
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
                        <MacButton className="py-0.5 px-2 text-[11.5px]" onClick={() => setTextEdit(null)}>
                          Cancel
                        </MacButton>
                        <MacButton
                          variant="primary"
                          className="py-0.5 px-2 text-[11.5px]"
                          onClick={async () => {
                            await ftpApi.writeText(session.sessionId, textEdit.path, textEdit.content);
                            setTextEdit(null);
                            await loadRemote(session.sessionId, remotePath);
                            pushToast({ title: 'Saved Remote File', body: textEdit.path, level: 'info' });
                          }}
                        >
                          Save
                        </MacButton>
                      </div>
                    </div>
                    <textarea
                      className="wf-mac-input wf-font-mono text-[11.5px] h-28 resize-none"
                      value={textEdit.content}
                      onChange={(e) => setTextEdit({ ...textEdit, content: e.target.value })}
                    />
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {tab === 'sync' && (
          <div className="flex flex-1 flex-col gap-3 min-h-0">
            <div className="flex items-center justify-between">
              <div className="text-[12px]" style={{ color: 'var(--wf-text-secondary)' }}>
                Compare <code>{activeTabPath}</code> ↔ <code>{remotePath}</code>
              </div>
              <MacButton variant="primary" disabled={!session || syncLoading} onClick={() => void handleSyncCompare()}>
                <RefreshCw size={13} /> {syncLoading ? 'Comparing…' : 'Compare Now'}
              </MacButton>
            </div>
            <div className="wf-mac-group flex-1 overflow-y-auto">
              {syncDiffs.length === 0 ? (
                <div className="p-4 text-[12px]" style={{ color: 'var(--wf-text-muted)' }}>
                  Click Compare Now while connected to inspect local vs remote differences.
                </div>
              ) : (
                syncDiffs.map((d) => (
                  <div key={d.relPath} className="wf-mac-row text-[12.5px]">
                    <span className="truncate flex-1 font-medium">{d.relPath}</span>
                    <span
                      className="text-[11px] px-2 py-0.5 rounded-full"
                      style={{
                        background: d.kind === 'same' ? 'var(--wf-bg-hover)' : 'var(--wf-accent-soft)',
                        color: d.kind === 'same' ? 'var(--wf-text-muted)' : 'var(--wf-accent)',
                      }}
                    >
                      {d.kind}
                    </span>
                    {session && d.kind !== 'same' && !d.isDir && (
                      <div className="flex gap-1">
                        {d.localSize !== null && d.localSize !== undefined && (
                          <MacButton
                            className="py-0.5 px-2 text-[11px]"
                            onClick={() => void handleUpload(d.localPath, d.relPath, false)}
                          >
                            Upload
                          </MacButton>
                        )}
                        {d.remoteSize !== null && d.remoteSize !== undefined && (
                          <MacButton
                            className="py-0.5 px-2 text-[11px]"
                            onClick={() =>
                              void ftpApi.download(
                                session.sessionId,
                                `sync-${Date.now()}`,
                                d.localPath,
                                d.remotePath,
                                'overwrite',
                                false,
                              )
                            }
                          >
                            Download
                          </MacButton>
                        )}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {tab === 'queue' && (
          <div className="flex flex-1 flex-col gap-3 min-h-0">
            <div className="wf-mac-group flex-1 overflow-y-auto">
              <div className="px-3 py-2 text-[12px] font-semibold flex justify-between" style={{ borderBottom: '1px solid var(--wf-border-subtle)' }}>
                <span>Transfer Queue</span>
                <button
                  type="button"
                  onClick={() => setTransfers(new Map())}
                  className="text-[11px] border-none bg-transparent cursor-pointer"
                  style={{ color: 'var(--wf-text-muted)' }}
                >
                  Clear
                </button>
              </div>
              {transferList.length === 0 ? (
                <div className="p-4 text-[12px]" style={{ color: 'var(--wf-text-muted)' }}>
                  No transfers yet.
                </div>
              ) : (
                transferList.map((t) => {
                  const pct = t.totalBytes > 0 ? Math.min(100, Math.round((t.transferredBytes / t.totalBytes) * 100)) : 0;
                  return (
                    <div key={t.taskId} className="wf-mac-row flex-col items-stretch gap-1 text-[12px]">
                      <div className="flex justify-between gap-2">
                        <span className="truncate font-medium">
                          {t.direction === 'upload' ? '↑' : '↓'} {t.remotePath}
                        </span>
                        <span style={{ color: 'var(--wf-text-muted)' }}>
                          {t.status} · {pct}% · {formatBytes(t.speedBps)}/s
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full overflow-hidden" style={{ background: 'var(--wf-border-subtle)' }}>
                        <div className="h-full" style={{ width: `${pct}%`, background: t.status === 'failed' ? 'var(--wf-danger)' : 'var(--wf-accent)' }} />
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="wf-mac-group h-48 flex flex-col">
              <div className="px-3 py-1.5 text-[12px] font-semibold flex items-center gap-1.5" style={{ borderBottom: '1px solid var(--wf-border-subtle)' }}>
                <Terminal size={13} /> Raw Command & Sanitized Transcript
              </div>
              <div className="flex-1 overflow-y-auto px-3 py-2 wf-font-mono text-[11px] flex flex-col gap-0.5">
                {logs.map((l, i) => (
                  <div key={i} style={{ color: l.direction === 'error' ? 'var(--wf-danger)' : l.direction === 'cmd' ? 'var(--wf-accent)' : 'var(--wf-text-secondary)' }}>
                    [{l.direction.toUpperCase()}] {l.message}
                  </div>
                ))}
              </div>
              <div className="p-2 flex gap-2" style={{ borderTop: '1px solid var(--wf-border-subtle)' }}>
                <input
                  className="wf-mac-input flex-1 wf-font-mono text-[11.5px]"
                  disabled={!session}
                  value={rawCmd}
                  onChange={(e) => setRawCmd(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleRawSubmit();
                  }}
                  placeholder="Enter raw FTP command (e.g. SYST, STAT, FEAT)…"
                />
                <MacButton disabled={!session} onClick={() => void handleRawSubmit()}>
                  Send
                </MacButton>
              </div>
            </div>
          </div>
        )}
        </PluginErrorBoundary>
      </div>
    </MotionModal>
  );
};
