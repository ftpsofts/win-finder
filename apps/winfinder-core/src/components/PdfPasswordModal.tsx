import React, { useEffect, useState } from 'react';
import { Lock, Unlock, X } from 'lucide-react';
import type { PdfInfo } from '@winfinder/shared-types';
import { useAppStore } from '../stores/useAppStore';
import { wfClient } from '../ipc/client';
import { MotionModal } from './MotionModal';
import { joinPath } from '../utils/format';

export const PdfPasswordModal: React.FC = () => {
  const entry = useAppStore((s) => s.pdfPasswordEntry);
  const setEntry = useAppStore((s) => s.setPdfPasswordEntry);
  const refresh = useAppStore((s) => s.refresh);
  const pushToast = useAppStore((s) => s.pushToast);

  const [info, setInfo] = useState<PdfInfo | null>(null);
  const [mode, setMode] = useState<'protect' | 'remove'>('protect');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [ownerPassword, setOwnerPassword] = useState('');
  const [allowPrint, setAllowPrint] = useState(true);
  const [allowCopy, setAllowCopy] = useState(true);
  const [allowModify, setAllowModify] = useState(false);
  const [allowAnnotate, setAllowAnnotate] = useState(true);
  const [saveAsCopy, setSaveAsCopy] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setInfo(null);
    setError(null);
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setOwnerPassword('');
    if (!entry) return;
    void wfClient
      .pdfInfo(entry.path)
      .then((res) => {
        setInfo(res);
        setMode(res.encrypted ? 'remove' : 'protect');
      })
      .catch((err: unknown) => setError((err as { message?: string })?.message ?? String(err)));
  }, [entry]);

  if (!entry) return null;

  const stem = entry.name.replace(/\.pdf$/i, '');
  const copyOut = (suffix: string) => joinPath(entry.parentPath, `${stem}-${suffix}.pdf`);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (mode === 'remove') {
        if (!currentPassword) {
          setError('Enter the current password to unlock this PDF.');
          setBusy(false);
          return;
        }
        const out = await wfClient.pdfRemovePassword(
          entry.path,
          currentPassword,
          saveAsCopy ? copyOut('unlocked') : undefined,
        );
        pushToast({ title: 'PDF Unlocked', body: out, level: 'info' });
      } else {
        if (info?.encrypted && !currentPassword) {
          setError('Enter the current password to change protection.');
          setBusy(false);
          return;
        }
        if (!newPassword) {
          setError('Enter a new password.');
          setBusy(false);
          return;
        }
        if (newPassword !== confirmPassword) {
          setError('Passwords do not match.');
          setBusy(false);
          return;
        }
        const out = await wfClient.pdfSetPassword({
          path: entry.path,
          outputPath: saveAsCopy ? copyOut('protected') : undefined,
          currentPassword: info?.encrypted ? currentPassword : undefined,
          userPassword: newPassword,
          ownerPassword: ownerPassword.trim() || undefined,
          allowPrint,
          allowCopy,
          allowModify,
          allowAnnotate,
        });
        pushToast({ title: 'PDF Password Saved', body: out, level: 'info' });
      }
      await refresh();
      setEntry(null);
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

  return (
    <MotionModal
      open={Boolean(entry)}
      onClose={() => setEntry(null)}
      ariaLabel={`PDF Security: ${entry.name}`}
      testId="pdf-password-modal"
      className="wf-glass-panel w-full max-w-md p-5 flex flex-col gap-3.5"
    >
      <div className="flex items-center justify-between">
        <div className="min-w-0">
          <div className="wf-font-display text-[16px] font-semibold truncate flex items-center gap-2">
            {info?.encrypted ? <Lock size={15} /> : <Unlock size={15} />}
            <span>PDF Password (AES-256)</span>
          </div>
          <div className="text-[11px] truncate" style={{ color: 'var(--wf-text-secondary)' }}>
            {entry.name} {info ? `· PDF ${info.version}${info.encrypted ? ' · Encrypted' : ''}` : ''}
          </div>
        </div>
        <button type="button" onClick={() => setEntry(null)} className="border-none bg-transparent cursor-pointer" style={{ color: 'var(--wf-icon-secondary)' }}>
          <X size={16} />
        </button>
      </div>

      {info?.encrypted && (
        <div className="flex gap-1 text-xs">
          {([
            ['remove', 'Remove Password'],
            ['protect', 'Change Password'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setMode(id)}
              className="flex-1 py-1.5 border-none cursor-pointer"
              style={{
                background: mode === id ? 'var(--wf-accent)' : 'var(--wf-bg-hover)',
                color: mode === id ? 'var(--wf-text-on-accent)' : 'var(--wf-text-primary)',
                borderRadius: 'var(--wf-radius-control)',
              }}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-3 text-xs">
        {info?.encrypted && (
          <label className="flex flex-col gap-1">
            <span style={{ color: 'var(--wf-text-secondary)' }}>Current Password</span>
            <input type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} className="px-2.5 py-1.5 outline-none" style={inputStyle} />
          </label>
        )}

        {mode === 'protect' && (
          <>
            <label className="flex flex-col gap-1">
              <span style={{ color: 'var(--wf-text-secondary)' }}>Open Password (User)</span>
              <input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="px-2.5 py-1.5 outline-none" style={inputStyle} />
            </label>
            <label className="flex flex-col gap-1">
              <span style={{ color: 'var(--wf-text-secondary)' }}>Confirm Password</span>
              <input type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} className="px-2.5 py-1.5 outline-none" style={inputStyle} />
            </label>
            <label className="flex flex-col gap-1">
              <span style={{ color: 'var(--wf-text-secondary)' }}>Owner Password (optional)</span>
              <input type="password" placeholder="Defaults to open password" value={ownerPassword} onChange={(e) => setOwnerPassword(e.target.value)} className="px-2.5 py-1.5 outline-none" style={inputStyle} />
            </label>
            <div className="grid grid-cols-2 gap-1.5 p-2.5" style={{ background: 'var(--wf-bg-surface)', borderRadius: 'var(--wf-radius-control)', border: '1px solid var(--wf-border-subtle)' }}>
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={allowPrint} onChange={(e) => setAllowPrint(e.target.checked)} /> Allow Print</label>
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={allowCopy} onChange={(e) => setAllowCopy(e.target.checked)} /> Allow Copy</label>
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={allowModify} onChange={(e) => setAllowModify(e.target.checked)} /> Allow Modify</label>
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={allowAnnotate} onChange={(e) => setAllowAnnotate(e.target.checked)} /> Allow Annotate</label>
            </div>
          </>
        )}

        <label className="flex items-center gap-2 cursor-pointer">
          <input type="checkbox" checked={saveAsCopy} onChange={(e) => setSaveAsCopy(e.target.checked)} />
          <span>Save as a copy (keep original untouched)</span>
        </label>

        {error && (
          <div className="p-2 text-[11px]" style={{ color: 'var(--wf-danger)', background: 'var(--wf-bg-surface)', borderRadius: 'var(--wf-radius-control)' }}>
            {error}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={() => setEntry(null)} className="px-3 py-1.5 border-none cursor-pointer" style={{ background: 'var(--wf-bg-hover)', color: 'var(--wf-text-primary)', borderRadius: 'var(--wf-radius-control)' }}>
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="px-3.5 py-1.5 font-medium border-none cursor-pointer disabled:opacity-50"
            style={{ background: 'var(--wf-accent)', color: 'var(--wf-text-on-accent)', borderRadius: 'var(--wf-radius-control)' }}
          >
            {busy ? 'Saving…' : mode === 'remove' ? 'Unlock PDF' : 'Set Password'}
          </button>
        </div>
      </form>
    </MotionModal>
  );
};
