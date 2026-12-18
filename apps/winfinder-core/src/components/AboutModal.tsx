import React from 'react';
import { Copy, ExternalLink, Heart, X } from 'lucide-react';
import { REPO_METADATA } from '@winfinder/shared-types';
import { useAppStore } from '../stores/useAppStore';

export const AboutModal: React.FC = () => {
  const open = useAppStore((s) => s.aboutOpen);
  const setOpen = useAppStore((s) => s.setAboutOpen);
  const systemInfo = useAppStore((s) => s.systemInfo);
  const activeTheme = useAppStore((s) => s.activeTheme);
  const plugins = useAppStore((s) => s.plugins);
  const pushToast = useAppStore((s) => s.pushToast);

  if (!open) return null;

  const diagnostics = [
    `App: ${REPO_METADATA.productName} v${REPO_METADATA.version}`,
    `Publisher: ${REPO_METADATA.publisher}`,
    `License: ${REPO_METADATA.license}`,
    `Platform: ${systemInfo?.osName ?? 'unknown'} (${systemInfo?.arch ?? ''}) / ${systemInfo?.platformTier ?? ''}`,
    `Provider: ${systemInfo?.providerId ?? 'unknown'}`,
    `Active Theme: ${activeTheme.id} v${activeTheme.version}`,
    `Loaded Plugins: ${plugins.filter((p) => p.enabled).length}`,
  ].join('\n');

  const copyDiagnostics = () => {
    void navigator.clipboard?.writeText(diagnostics);
    pushToast({ title: 'Diagnostics Copied', body: 'System summary copied to clipboard.', level: 'info' });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.34)' }} onClick={() => setOpen(false)}>
      <div
        role="dialog"
        aria-label="About WinFinder"
        data-testid="about-modal"
        onClick={(e) => e.stopPropagation()}
        className="wf-glass-panel w-full max-w-md p-6 flex flex-col gap-4"
        style={{ boxShadow: 'var(--wf-shadow-modal)' }}
      >
        <div className="flex items-start justify-between">
          <div>
            <div className="text-lg font-bold tracking-tight">{REPO_METADATA.productName}</div>
            <div className="text-xs" style={{ color: 'var(--wf-text-secondary)' }}>
              Version {REPO_METADATA.version} · {REPO_METADATA.license}
            </div>
            <div className="text-xs mt-0.5 font-medium" style={{ color: 'var(--wf-accent)' }}>
              © 2026 {REPO_METADATA.publisher}
            </div>
          </div>
          <button type="button" onClick={() => setOpen(false)} className="border-none bg-transparent cursor-pointer" style={{ color: 'var(--wf-icon-secondary)' }}>
            <X size={16} />
          </button>
        </div>

        <p className="text-xs leading-relaxed m-0" style={{ color: 'var(--wf-text-secondary)' }}>
          Open-source Windows File Manager delivering full NTFS and shell power inside a swappable,
          high-refresh Liquid Glass UI. Dual-hosted on GitHub and Forgejo.
        </p>

        <div className="grid grid-cols-2 gap-2 text-xs">
          <a
            href={REPO_METADATA.githubUrl}
            target="_blank"
            rel="noreferrer"
            className="flex items-center justify-center gap-1.5 py-2 px-3 no-underline font-medium"
            style={{
              background: 'var(--wf-bg-hover)',
              color: 'var(--wf-text-primary)',
              borderRadius: 'var(--wf-radius-control)',
            }}
          >
            <ExternalLink size={12} /> GitHub
          </a>
          <a
            href={REPO_METADATA.forgejoUrl}
            target="_blank"
            rel="noreferrer"
            className="flex items-center justify-center gap-1.5 py-2 px-3 no-underline font-medium"
            style={{
              background: 'var(--wf-bg-hover)',
              color: 'var(--wf-text-primary)',
              borderRadius: 'var(--wf-radius-control)',
            }}
          >
            <ExternalLink size={12} /> git.ftpsofts.com
          </a>
        </div>

        <pre
          className="text-[11px] p-3 m-0 whitespace-pre-wrap"
          style={{
            background: 'var(--wf-bg-surface)',
            border: '1px solid var(--wf-border-subtle)',
            borderRadius: 'var(--wf-radius-control)',
            fontFamily: 'var(--wf-font-mono)',
            color: 'var(--wf-text-secondary)',
          }}
        >
          {diagnostics}
        </pre>

        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={copyDiagnostics}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs border-none cursor-pointer"
            style={{
              background: 'var(--wf-bg-hover)',
              color: 'var(--wf-text-primary)',
              borderRadius: 'var(--wf-radius-control)',
            }}
          >
            <Copy size={12} /> Copy Diagnostics
          </button>
          <a
            href={REPO_METADATA.sponsorUrl}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs no-underline font-medium"
            style={{
              background: 'var(--wf-accent)',
              color: 'var(--wf-text-on-accent)',
              borderRadius: 'var(--wf-radius-control)',
            }}
          >
            <Heart size={12} /> Sponsor
          </a>
        </div>
      </div>
    </div>
  );
};
