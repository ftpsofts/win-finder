import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ExternalLink, Lock, Unlock, X } from 'lucide-react';
import type { QuickLookPreviewDescriptor } from '@winfinder/plugin-sdk';
import { useAppStore } from '../stores/useAppStore';
import { wfClient } from '../ipc/client';
import { resolvePluginQuickLook } from '../plugins/pluginHost';
import { PluginErrorBoundary } from './PluginErrorBoundary';
import { FileIcon } from './FileIcon';
import { formatBytes, formatDate, isFolderKind } from '../utils/format';

const TEXT_EXTS = new Set([
  'txt', 'md', 'markdown', 'json', 'ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs',
  'rs', 'py', 'toml', 'yaml', 'yml', 'css', 'html', 'xml', 'csv', 'ini', 'log', 'cfg',
]);
const VIDEO_EXTS = new Set(['mp4', 'm4v', 'webm', 'mov']);
const AUDIO_EXTS = new Set(['mp3', 'wav', 'ogg', 'flac']);

export const QuickLookModal: React.FC = () => {
  const entry = useAppStore((s) => s.quickLookEntry);
  const plugins = useAppStore((s) => s.plugins);
  const activeTheme = useAppStore((s) => s.activeTheme);
  const setQuickLookEntry = useAppStore((s) => s.setQuickLookEntry);
  const setPdfPasswordEntry = useAppStore((s) => s.setPdfPasswordEntry);

  const [textContent, setTextContent] = useState<string | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [mediaUrl, setMediaUrl] = useState<{ kind: 'video' | 'audio' | 'pdf'; url: string } | null>(null);
  const [pdfLocked, setPdfLocked] = useState(false);
  const [pdfPassword, setPdfPassword] = useState('');
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [pluginPreview, setPluginPreview] = useState<{
    pluginId: string;
    pluginName: string;
    descriptor: QuickLookPreviewDescriptor;
  } | null>(null);

  useEffect(() => {
    setTextContent(null);
    setImageUrl(null);
    setMediaUrl(null);
    setPdfLocked(false);
    setPdfPassword('');
    setPdfError(null);
    setPluginPreview(null);
    if (!entry) return;

    let cancelled = false;
    void (async () => {
      const fromPlugin = await resolvePluginQuickLook(plugins, entry);
      if (cancelled) return;
      if (fromPlugin) {
        setPluginPreview(fromPlugin);
        return;
      }
      if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp'].includes(entry.extension)) {
        const thumb = await wfClient.getThumbnail(entry.path, 512).catch(() => null);
        if (!cancelled && thumb) {
          setImageUrl(`data:${thumb.mimeType};base64,${thumb.dataBase64}`);
        }
      } else if (VIDEO_EXTS.has(entry.extension)) {
        const b64 = await wfClient.readBinaryBase64(entry.path, 24 * 1024 * 1024).catch(() => '');
        if (!cancelled && b64) setMediaUrl({ kind: 'video', url: `data:${entry.mimeHint};base64,${b64}` });
      } else if (AUDIO_EXTS.has(entry.extension)) {
        const b64 = await wfClient.readBinaryBase64(entry.path, 16 * 1024 * 1024).catch(() => '');
        if (!cancelled && b64) setMediaUrl({ kind: 'audio', url: `data:${entry.mimeHint};base64,${b64}` });
      } else if (entry.extension === 'pdf') {
        const info = await wfClient.pdfInfo(entry.path).catch(() => null);
        if (cancelled) return;
        if (info?.encrypted) {
          setPdfLocked(true);
          return;
        }
        const b64 = await wfClient.readBinaryBase64(entry.path, 16 * 1024 * 1024).catch(() => '');
        if (!cancelled && b64) setMediaUrl({ kind: 'pdf', url: `data:application/pdf;base64,${b64}` });
      } else if (TEXT_EXTS.has(entry.extension)) {
        const txt = await wfClient.readTextPreview(entry.path, 256 * 1024).catch(() => null);
        if (!cancelled && txt !== null) setTextContent(txt);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [entry, plugins]);

  const unlockPdf = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!entry) return;
    setPdfError(null);
    try {
      const b64 = await wfClient.pdfUnlockBase64(entry.path, pdfPassword);
      setPdfLocked(false);
      setMediaUrl({ kind: 'pdf', url: `data:application/pdf;base64,${b64}` });
    } catch (err: unknown) {
      setPdfError((err as { message?: string })?.message ?? 'Incorrect password');
    }
  };

  return (
    <AnimatePresence>
      {entry && (
        <motion.div
          key="ql-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: activeTheme.animations.durationFastMs / 1000 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-8"
          style={{ background: 'rgba(0, 0, 0, 0.28)' }}
          onClick={() => setQuickLookEntry(null)}
        >
          <motion.div
            role="dialog"
            aria-label={`Quick Look: ${entry.name}`}
            data-testid="quicklook-modal"
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{
              type: 'spring',
              stiffness: activeTheme.animations.springStiffness ?? 420,
              damping: activeTheme.animations.springDamping ?? 34,
              mass: activeTheme.animations.springMass ?? 0.9,
            }}
            onClick={(e) => e.stopPropagation()}
            className="wf-glass-panel w-full max-w-3xl max-h-[82vh] flex flex-col overflow-hidden"
            style={{ boxShadow: 'var(--wf-shadow-modal)' }}
          >
            {/* Header */}
            <div
              className="flex items-center justify-between px-4 py-2.5 shrink-0"
              style={{ borderBottom: '1px solid var(--wf-border-subtle)' }}
            >
              <div className="flex items-center gap-2 min-w-0">
                <FileIcon entry={entry} size={18} />
                <span className="wf-font-display text-[15px] font-semibold truncate">{entry.name}</span>
                {pluginPreview && (
                  <span
                    className="text-[10px] px-1.5 py-0.5 font-medium"
                    style={{
                      background: 'var(--wf-accent-soft)',
                      color: 'var(--wf-accent)',
                      borderRadius: 'var(--wf-radius-pill)',
                    }}
                  >
                    {pluginPreview.descriptor.badge ?? pluginPreview.pluginName}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                {entry.extension === 'pdf' && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = entry;
                      setQuickLookEntry(null);
                      setPdfPasswordEntry(target);
                    }}
                    className="flex items-center gap-1 px-2.5 py-1 text-xs border-none cursor-pointer"
                    style={{
                      background: 'var(--wf-bg-hover)',
                      color: 'var(--wf-text-primary)',
                      borderRadius: 'var(--wf-radius-control)',
                    }}
                  >
                    {pdfLocked ? <Unlock size={12} /> : <Lock size={12} />}
                    {pdfLocked ? 'Unlock / Remove Password' : 'Password'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void wfClient.openDefault(entry.path)}
                  className="flex items-center gap-1 px-2.5 py-1 text-xs border-none cursor-pointer"
                  style={{
                    background: 'var(--wf-bg-hover)',
                    color: 'var(--wf-text-primary)',
                    borderRadius: 'var(--wf-radius-control)',
                  }}
                >
                  <ExternalLink size={12} />
                  Open
                </button>
                <button
                  type="button"
                  aria-label="Close Quick Look"
                  onClick={() => setQuickLookEntry(null)}
                  className="p-1 border-none bg-transparent cursor-pointer"
                  style={{ color: 'var(--wf-icon-secondary)' }}
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-auto p-5 min-h-[260px]">
              {pluginPreview ? (
                <PluginErrorBoundary pluginId={pluginPreview.pluginId}>
                  {pluginPreview.descriptor.kind === 'kv' ? (
                    <div className="flex flex-col gap-3 text-xs">
                      {pluginPreview.descriptor.subtitle && (
                        <div style={{ color: 'var(--wf-text-secondary)' }}>
                          {pluginPreview.descriptor.subtitle}
                        </div>
                      )}
                      {pluginPreview.descriptor.rows.map((r) => (
                        <div
                          key={r.key}
                          className="p-2.5 flex flex-col gap-1"
                          style={{
                            background: 'var(--wf-bg-surface)',
                            borderRadius: 'var(--wf-radius-control)',
                            border: '1px solid var(--wf-border-subtle)',
                          }}
                        >
                          <div className="text-[10px] uppercase font-semibold" style={{ color: 'var(--wf-text-muted)' }}>
                            {r.key}
                          </div>
                          <div className="whitespace-pre-wrap break-all">{r.value}</div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <pre className="text-xs whitespace-pre-wrap m-0" style={{ fontFamily: 'var(--wf-font-mono)' }}>
                      {pluginPreview.descriptor.body}
                    </pre>
                  )}
                </PluginErrorBoundary>
              ) : imageUrl ? (
                <div className="flex items-center justify-center h-full">
                  <img src={imageUrl} alt={entry.name} className="max-h-[60vh] max-w-full rounded object-contain" />
                </div>
              ) : mediaUrl?.kind === 'video' ? (
                <video src={mediaUrl.url} controls className="w-full max-h-[60vh] rounded" />
              ) : mediaUrl?.kind === 'audio' ? (
                <div className="flex flex-col items-center justify-center gap-4 py-10">
                  <FileIcon entry={entry} size={64} />
                  <audio src={mediaUrl.url} controls className="w-full max-w-md" />
                </div>
              ) : pdfLocked ? (
                <form
                  onSubmit={(e) => void unlockPdf(e)}
                  className="flex flex-col items-center justify-center gap-3 py-12 max-w-sm mx-auto text-xs"
                >
                  <Lock size={40} style={{ color: 'var(--wf-warning)' }} />
                  <div className="text-sm font-semibold">This PDF is password protected</div>
                  <div className="text-center" style={{ color: 'var(--wf-text-secondary)' }}>
                    Enter the password to preview it here, or click Unlock / Remove Password above.
                  </div>
                  <div className="flex gap-2 w-full">
                    <input
                      type="password"
                      autoFocus
                      placeholder="PDF password"
                      value={pdfPassword}
                      onChange={(e) => setPdfPassword(e.target.value)}
                      className="flex-1 px-3 py-1.5 outline-none"
                      style={{
                        background: 'var(--wf-bg-surface)',
                        color: 'var(--wf-text-primary)',
                        border: '1px solid var(--wf-border-subtle)',
                        borderRadius: 'var(--wf-radius-control)',
                      }}
                    />
                    <button
                      type="submit"
                      className="px-3.5 py-1.5 font-medium border-none cursor-pointer"
                      style={{
                        background: 'var(--wf-accent)',
                        color: 'var(--wf-text-on-accent)',
                        borderRadius: 'var(--wf-radius-control)',
                      }}
                    >
                      Unlock
                    </button>
                  </div>
                  {pdfError && <div style={{ color: 'var(--wf-danger)' }}>{pdfError}</div>}
                </form>
              ) : mediaUrl?.kind === 'pdf' ? (
                <iframe src={mediaUrl.url} title={entry.name} className="w-full h-[60vh] border-0 rounded" />
              ) : textContent !== null ? (
                <pre
                  className="wf-font-mono text-[13px] whitespace-pre-wrap m-0 leading-relaxed"
                  style={{ color: 'var(--wf-text-primary)' }}
                >
                  {textContent}
                </pre>
              ) : (
                <div className="flex flex-col items-center justify-center h-full gap-3 py-8 text-xs">
                  <FileIcon entry={entry} size={84} />
                  <div className="text-base font-semibold">{entry.name}</div>
                  <div style={{ color: 'var(--wf-text-secondary)' }}>
                    {isFolderKind(entry.kind) ? 'Folder' : `${formatBytes(entry.sizeBytes)} · ${entry.mimeHint}`}
                  </div>
                  <div style={{ color: 'var(--wf-text-muted)' }}>
                    Modified {formatDate(entry.modifiedUnixMs)}
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
