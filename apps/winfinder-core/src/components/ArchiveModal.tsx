import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  FolderOpen,
  Lock,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import type {
  ConflictStrategy,
  FileEntry,
  ZipInspectResult,
  ZipMethod,
  ZipTestReport,
} from '@winfinder/shared-types';
import { useAppStore } from '../stores/useAppStore';
import { wfClient } from '../ipc/client';
import { MotionModal } from './MotionModal';
import { formatBytes, joinPath } from '../utils/format';

const LEVEL_PRESETS = [
  { label: 'Store', level: 0 },
  { label: 'Fast', level: 3 },
  { label: 'Normal', level: 6 },
  { label: 'Max', level: 8 },
  { label: 'Ultra', level: 9 },
];

export const ArchiveModal: React.FC = () => {
  const modal = useAppStore((s) => s.archiveModal);
  const setModal = useAppStore((s) => s.setArchiveModal);
  const refresh = useAppStore((s) => s.refresh);
  const pushToast = useAppStore((s) => s.pushToast);

  if (!modal) return null;

  return (
    <MotionModal
      open={Boolean(modal)}
      onClose={() => setModal(null)}
      ariaLabel={modal.mode === 'compress' ? 'Compress to ZIP' : 'Archive Extractor'}
      testId="archive-modal"
      className="wf-glass-panel w-full max-w-2xl p-5 flex flex-col gap-4 max-h-[86vh] overflow-y-auto"
    >
      {modal.mode === 'compress' ? (
        <CompressPane
          entries={modal.entries}
          onClose={() => setModal(null)}
          onDone={async (outPath) => {
            pushToast({ title: 'Archive Created', body: outPath, level: 'info' });
            await refresh();
            setModal(null);
          }}
        />
      ) : (
        <ExtractPane
          entry={modal.entry}
          onClose={() => setModal(null)}
          onDone={async (msg) => {
            pushToast({ title: 'Extraction Complete', body: msg, level: 'info' });
            await refresh();
            setModal(null);
          }}
        />
      )}
    </MotionModal>
  );
};

const CompressPane: React.FC<{
  entries: FileEntry[];
  onClose: () => void;
  onDone: (outPath: string) => Promise<void>;
}> = ({ entries, onClose, onDone }) => {
  const first = entries[0]!;
  const defaultName = entries.length === 1 ? `${first.name}.zip` : 'Archive.zip';
  const [archiveName, setArchiveName] = useState(defaultName);
  const [destDir, setDestDir] = useState(first.parentPath);
  const [method, setMethod] = useState<ZipMethod>('deflate');
  const [level, setLevel] = useState(6);
  const [usePassword, setUsePassword] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [includeRootFolder, setIncludeRootFolder] = useState(true);
  const [excludeText, setExcludeText] = useState('');
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const totalBytes = entries.reduce((sum, e) => sum + e.sizeBytes, 0);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleanName = archiveName.trim();
    if (!cleanName) {
      setError('Archive filename is required.');
      return;
    }
    const finalName = cleanName.toLowerCase().endsWith('.zip') ? cleanName : `${cleanName}.zip`;
    if (usePassword) {
      if (!password) {
        setError('Enter a password or disable password protection.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }
    const outputZip = joinPath(destDir.trim() || first.parentPath, finalName);
    const excludePatterns = excludeText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    setBusy(true);
    try {
      await wfClient.zipCompressWithOptions(
        entries.map((x) => x.path),
        {
          outputZip,
          method,
          level,
          password: usePassword ? password : undefined,
          includeRootFolder,
          excludePatterns,
          comment: comment.trim() || undefined,
        },
      );
      await onDone(outputZip);
    } catch (err: unknown) {
      const msg = (err as { message?: string })?.message ?? String(err);
      setError(msg);
    } finally {
      setBusy(false);
    }
  };

  const inputStyle: React.CSSProperties = {
    background: 'var(--wf-bg-surface)',
    color: 'var(--wf-text-primary)',
    border: '1px solid var(--wf-border-subtle)',
    borderRadius: 'var(--wf-radius-control)',
  };

  return (
    <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-3.5 text-xs">
      <div className="flex items-center justify-between">
        <div>
          <div className="wf-font-display text-[16px] font-semibold">Compress to ZIP</div>
          <div className="text-[11px]" style={{ color: 'var(--wf-text-secondary)' }}>
            {entries.length} item(s) · {formatBytes(totalBytes)} uncompressed
          </div>
        </div>
        <button type="button" onClick={onClose} className="border-none bg-transparent cursor-pointer" style={{ color: 'var(--wf-icon-secondary)' }}>
          <X size={16} />
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="flex flex-col gap-1">
          <span style={{ color: 'var(--wf-text-secondary)' }}>Archive Name</span>
          <input value={archiveName} onChange={(e) => setArchiveName(e.target.value)} className="px-2.5 py-1.5 outline-none" style={inputStyle} />
        </label>
        <label className="flex flex-col gap-1">
          <span style={{ color: 'var(--wf-text-secondary)' }}>Destination Folder</span>
          <input value={destDir} onChange={(e) => setDestDir(e.target.value)} className="px-2.5 py-1.5 outline-none font-mono text-[11px]" style={inputStyle} />
        </label>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="flex flex-col gap-1">
          <span style={{ color: 'var(--wf-text-secondary)' }}>Compression Method</span>
          <select value={method} onChange={(e) => setMethod(e.target.value as ZipMethod)} className="px-2.5 py-1.5 outline-none" style={inputStyle}>
            <option value="deflate">Deflate (Best Compatibility)</option>
            <option value="zstd">Zstd (Fast &amp; Modern)</option>
            <option value="bzip2">BZip2 (High Ratio)</option>
            <option value="store">Store (No Compression / Fastest)</option>
          </select>
        </label>
        <div className="flex flex-col gap-1">
          <div className="flex justify-between">
            <span style={{ color: 'var(--wf-text-secondary)' }}>Compression Level</span>
            <span className="font-mono">{method === 'store' ? 0 : level} / 9</span>
          </div>
          <input
            type="range"
            min={0}
            max={9}
            disabled={method === 'store'}
            value={method === 'store' ? 0 : level}
            onChange={(e) => setLevel(Number(e.target.value))}
          />
          <div className="flex gap-1 flex-wrap">
            {LEVEL_PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                disabled={method === 'store'}
                onClick={() => setLevel(p.level)}
                className="px-2 py-0.5 border-none cursor-pointer text-[11px] disabled:opacity-40"
                style={{
                  background: level === p.level && method !== 'store' ? 'var(--wf-accent)' : 'var(--wf-bg-hover)',
                  color: level === p.level && method !== 'store' ? 'var(--wf-text-on-accent)' : 'var(--wf-text-primary)',
                  borderRadius: 'var(--wf-radius-pill)',
                }}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Password Protect (AES-256) */}
      <div className="p-3 flex flex-col gap-2" style={{ background: 'var(--wf-bg-surface)', border: '1px solid var(--wf-border-subtle)', borderRadius: 'var(--wf-radius-control)' }}>
        <label className="flex items-center gap-2 cursor-pointer font-medium">
          <input type="checkbox" checked={usePassword} onChange={(e) => setUsePassword(e.target.checked)} />
          <Lock size={13} />
          <span>Password Protect (AES-256 Encryption)</span>
        </label>
        {usePassword && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            <input
              type="password"
              placeholder="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="px-2.5 py-1.5 outline-none"
              style={inputStyle}
            />
            <input
              type="password"
              placeholder="Confirm password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="px-2.5 py-1.5 outline-none"
              style={inputStyle}
            />
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="flex flex-col gap-1">
          <span style={{ color: 'var(--wf-text-secondary)' }}>Exclude Patterns (comma-separated)</span>
          <input
            placeholder="e.g. node_modules, .git, *.tmp"
            value={excludeText}
            onChange={(e) => setExcludeText(e.target.value)}
            className="px-2.5 py-1.5 outline-none"
            style={inputStyle}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span style={{ color: 'var(--wf-text-secondary)' }}>Archive Comment (optional)</span>
          <input
            placeholder="Add a note inside the archive"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            className="px-2.5 py-1.5 outline-none"
            style={inputStyle}
          />
        </label>
      </div>

      <label className="flex items-center gap-2 cursor-pointer">
        <input type="checkbox" checked={includeRootFolder} onChange={(e) => setIncludeRootFolder(e.target.checked)} />
        <span>Include top-level folder wrapper inside archive</span>
      </label>

      {error && (
        <div className="p-2 text-[11px]" style={{ color: 'var(--wf-danger)', background: 'var(--wf-bg-surface)', borderRadius: 'var(--wf-radius-control)' }}>
          {error}
        </div>
      )}

      <div className="flex justify-end gap-2 pt-1">
        <button type="button" onClick={onClose} className="px-3 py-1.5 border-none cursor-pointer" style={{ background: 'var(--wf-bg-hover)', color: 'var(--wf-text-primary)', borderRadius: 'var(--wf-radius-control)' }}>
          Cancel
        </button>
        <button
          type="submit"
          disabled={busy}
          className="px-3.5 py-1.5 font-medium border-none cursor-pointer disabled:opacity-50"
          style={{ background: 'var(--wf-accent)', color: 'var(--wf-text-on-accent)', borderRadius: 'var(--wf-radius-control)' }}
        >
          {busy ? 'Compressing…' : 'Create ZIP'}
        </button>
      </div>
    </form>
  );
};

const ExtractPane: React.FC<{
  entry: FileEntry;
  onClose: () => void;
  onDone: (summary: string) => Promise<void>;
}> = ({ entry, onClose, onDone }) => {
  const stem = entry.name.replace(/\.zip$/i, '');
  const subfolderDest = joinPath(entry.parentPath, stem);
  const [inspect, setInspect] = useState<ZipInspectResult | null>(null);
  const [filter, setFilter] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [destMode, setDestMode] = useState<'subfolder' | 'here' | 'custom'>('subfolder');
  const [customDest, setCustomDest] = useState(subfolderDest);
  const [strategy, setStrategy] = useState<ConflictStrategy>('replace');
  const [preservePaths, setPreservePaths] = useState(true);
  const [password, setPassword] = useState('');
  const [testReport, setTestReport] = useState<ZipTestReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
    void wfClient
      .zipInspect(entry.path)
      .then(setInspect)
      .catch((err: unknown) => setError((err as { message?: string })?.message ?? String(err)));
  }, [entry.path]);

  const visibleEntries = useMemo(() => {
    const list = inspect?.entries ?? [];
    const q = filter.trim().toLowerCase();
    return q ? list.filter((x) => x.name.toLowerCase().includes(q)) : list;
  }, [inspect, filter]);

  const targetDir =
    destMode === 'here' ? entry.parentPath : destMode === 'subfolder' ? subfolderDest : customDest.trim() || subfolderDest;

  const toggleAll = () => {
    if (selected.size === visibleEntries.length) setSelected(new Set());
    else setSelected(new Set(visibleEntries.map((x) => x.name)));
  };

  const runTest = async () => {
    setError(null);
    setBusy(true);
    try {
      const report = await wfClient.zipTest(entry.path, password || undefined);
      setTestReport(report);
    } catch (err: unknown) {
      setError((err as { message?: string })?.message ?? String(err));
    } finally {
      setBusy(false);
    }
  };

  const runExtract = async () => {
    setError(null);
    setBusy(true);
    try {
      const report = await wfClient.zipExtractWithOptions(entry.path, {
        destDir: targetDir,
        password: password || undefined,
        selectedEntries: selected.size > 0 ? Array.from(selected) : undefined,
        strategy,
        preservePaths,
      });
      await onDone(
        `Extracted ${report.extractedCount} file(s)` +
          (report.skippedCount ? `, skipped ${report.skippedCount}` : '') +
          (report.renamedCount ? `, renamed ${report.renamedCount}` : '') +
          ` to ${report.destDir}`,
      );
    } catch (err: unknown) {
      setError((err as { message?: string })?.message ?? String(err));
    } finally {
      setBusy(false);
    }
  };

  const inputStyle: React.CSSProperties = {
    background: 'var(--wf-bg-surface)',
    color: 'var(--wf-text-primary)',
    border: '1px solid var(--wf-border-subtle)',
    borderRadius: 'var(--wf-radius-control)',
  };

  const ratio =
    inspect && inspect.totalUncompressed > 0
      ? Math.max(0, Math.round((1 - inspect.totalCompressed / inspect.totalUncompressed) * 100))
      : 0;

  return (
    <div className="flex flex-col gap-3 text-xs">
      <div className="flex items-center justify-between">
        <div className="min-w-0">
          <div className="wf-font-display text-[16px] font-semibold truncate flex items-center gap-2">
            <FolderOpen size={16} />
            <span>{entry.name}</span>
            {inspect?.hasEncrypted && <Lock size={13} style={{ color: 'var(--wf-warning)' }} />}
          </div>
          {inspect && (
            <div className="text-[11px] tabular-nums" style={{ color: 'var(--wf-text-secondary)' }}>
              {inspect.entryCount} entries · {formatBytes(inspect.totalUncompressed)} → {formatBytes(inspect.totalCompressed)} ({ratio}% saved)
              {inspect.comment ? ` · “${inspect.comment}”` : ''}
            </div>
          )}
        </div>
        <button type="button" onClick={onClose} className="border-none bg-transparent cursor-pointer" style={{ color: 'var(--wf-icon-secondary)' }}>
          <X size={16} />
        </button>
      </div>

      {/* Password if archive is encrypted (or user wants to provide one) */}
      {inspect?.hasEncrypted && (
        <div className="flex items-center gap-2 p-2.5" style={{ background: 'var(--wf-bg-surface)', border: '1px solid var(--wf-warning)', borderRadius: 'var(--wf-radius-control)' }}>
          <Lock size={14} style={{ color: 'var(--wf-warning)' }} />
          <input
            type="password"
            placeholder="Archive password required to extract or test"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="flex-1 bg-transparent border-none outline-none text-xs"
            style={{ color: 'var(--wf-text-primary)' }}
          />
        </div>
      )}

      {/* Search + Entries list */}
      <div className="flex items-center gap-2">
        <input
          placeholder="Filter archive entries…"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="flex-1 px-2.5 py-1 outline-none"
          style={inputStyle}
        />
        <button type="button" onClick={toggleAll} className="px-2.5 py-1 border-none cursor-pointer" style={{ background: 'var(--wf-bg-hover)', color: 'var(--wf-text-primary)', borderRadius: 'var(--wf-radius-control)' }}>
          {selected.size === visibleEntries.length && visibleEntries.length > 0 ? 'Clear' : 'Select All'}
        </button>
      </div>

      <div className="max-h-52 overflow-y-auto flex flex-col" style={{ background: 'var(--wf-bg-surface)', border: '1px solid var(--wf-border-subtle)', borderRadius: 'var(--wf-radius-control)' }}>
        {visibleEntries.map((item) => {
          const checked = selected.has(item.name);
          return (
            <label
              key={item.name}
              className="flex items-center gap-2 px-2.5 py-1.5 cursor-pointer text-[11px] hover:opacity-100"
              style={{ borderBottom: '1px solid var(--wf-border-subtle)' }}
            >
              <input
                type="checkbox"
                checked={checked}
                onChange={() => {
                  const next = new Set(selected);
                  if (checked) next.delete(item.name);
                  else next.add(item.name);
                  setSelected(next);
                }}
              />
              {item.encrypted && <Lock size={11} style={{ color: 'var(--wf-warning)' }} />}
              <span className="flex-1 truncate font-mono">{item.name}</span>
              <span className="tabular-nums shrink-0" style={{ color: 'var(--wf-text-muted)' }}>
                {item.isDir ? 'dir' : formatBytes(item.sizeBytes)}
              </span>
              {item.method && (
                <span className="shrink-0 opacity-70" style={{ color: 'var(--wf-text-secondary)' }}>
                  {item.method}
                </span>
              )}
            </label>
          );
        })}
        {visibleEntries.length === 0 && (
          <div className="p-4 text-center" style={{ color: 'var(--wf-text-muted)' }}>
            {inspect ? 'No matching entries' : 'Inspecting archive…'}
          </div>
        )}
      </div>

      {/* Extraction options */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="flex flex-col gap-1">
          <span style={{ color: 'var(--wf-text-secondary)' }}>Extract To</span>
          <div className="flex gap-1">
            {([
              ['subfolder', `Folder`],
              ['here', 'Here'],
              ['custom', 'Custom'],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setDestMode(id)}
                className="px-2.5 py-1 border-none cursor-pointer"
                style={{
                  background: destMode === id ? 'var(--wf-accent)' : 'var(--wf-bg-hover)',
                  color: destMode === id ? 'var(--wf-text-on-accent)' : 'var(--wf-text-primary)',
                  borderRadius: 'var(--wf-radius-control)',
                }}
              >
                {label}
              </button>
            ))}
          </div>
          {destMode === 'custom' && (
            <input value={customDest} onChange={(e) => setCustomDest(e.target.value)} className="mt-1 px-2.5 py-1 outline-none font-mono text-[11px]" style={inputStyle} />
          )}
        </div>

        <label className="flex flex-col gap-1">
          <span style={{ color: 'var(--wf-text-secondary)' }}>If File Exists</span>
          <select value={strategy} onChange={(e) => setStrategy(e.target.value as ConflictStrategy)} className="px-2.5 py-1.5 outline-none" style={inputStyle}>
            <option value="replace">Overwrite (Replace)</option>
            <option value="skip">Skip Existing</option>
            <option value="keepBoth">Rename (Keep Both)</option>
          </select>
        </label>
      </div>

      <label className="flex items-center gap-2 cursor-pointer">
        <input type="checkbox" checked={preservePaths} onChange={(e) => setPreservePaths(e.target.checked)} />
        <span>Preserve folder hierarchy</span>
      </label>

      {testReport && (
        <div
          className="p-2.5 flex items-center gap-2 text-[11px]"
          style={{
            background: 'var(--wf-bg-surface)',
            border: `1px solid ${testReport.failedEntries.length === 0 ? 'var(--wf-success)' : 'var(--wf-danger)'}`,
            borderRadius: 'var(--wf-radius-control)',
          }}
        >
          {testReport.failedEntries.length === 0 ? (
            <>
              <CheckCircle2 size={14} style={{ color: 'var(--wf-success)' }} />
              <span>Integrity OK: all {testReport.okCount}/{testReport.totalEntries} entries verified.</span>
            </>
          ) : (
            <>
              <XCircle size={14} style={{ color: 'var(--wf-danger)' }} />
              <span>
                {testReport.failedEntries.length} failed ({testReport.failedEntries[0]?.error})
              </span>
            </>
          )}
        </div>
      )}

      {error && (
        <div className="p-2 text-[11px]" style={{ color: 'var(--wf-danger)', background: 'var(--wf-bg-surface)', borderRadius: 'var(--wf-radius-control)' }}>
          {error}
        </div>
      )}

      <div className="flex items-center justify-between pt-1">
        <button
          type="button"
          disabled={busy}
          onClick={() => void runTest()}
          className="flex items-center gap-1.5 px-3 py-1.5 border-none cursor-pointer disabled:opacity-50"
          style={{ background: 'var(--wf-bg-hover)', color: 'var(--wf-text-primary)', borderRadius: 'var(--wf-radius-control)' }}
        >
          <ShieldCheck size={13} />
          Test Integrity
        </button>
        <div className="flex gap-2">
          <button type="button" onClick={onClose} className="px-3 py-1.5 border-none cursor-pointer" style={{ background: 'var(--wf-bg-hover)', color: 'var(--wf-text-primary)', borderRadius: 'var(--wf-radius-control)' }}>
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void runExtract()}
            className="px-3.5 py-1.5 font-medium border-none cursor-pointer disabled:opacity-50"
            style={{ background: 'var(--wf-accent)', color: 'var(--wf-text-on-accent)', borderRadius: 'var(--wf-radius-control)' }}
          >
            {busy ? 'Extracting…' : selected.size > 0 ? `Extract Selected (${selected.size})` : 'Extract All'}
          </button>
        </div>
      </div>
    </div>
  );
};
