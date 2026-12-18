import React, { useEffect, useState } from 'react';
import { Shield, X } from 'lucide-react';
import { COLOR_TAGS, type AclSummary, type ZipEntryInfo } from '@winfinder/shared-types';
import { useAppStore } from '../stores/useAppStore';
import { wfClient } from '../ipc/client';
import { FileIcon } from './FileIcon';
import { formatBytes, formatDate, isFolderKind } from '../utils/format';

export const GetInfoModal: React.FC = () => {
  const entry = useAppStore((s) => s.getInfoEntry);
  const setEntry = useAppStore((s) => s.setGetInfoEntry);
  const setTagsForPaths = useAppStore((s) => s.setTagsForPaths);

  const [acl, setAcl] = useState<AclSummary | null>(null);
  const [zipEntries, setZipEntries] = useState<ZipEntryInfo[]>([]);

  useEffect(() => {
    setAcl(null);
    setZipEntries([]);
    if (!entry) return;
    void wfClient.getAclSummary(entry.path).then(setAcl).catch(() => {});
    if (entry.extension === 'zip') {
      void wfClient.zipList(entry.path).then(setZipEntries).catch(() => {});
    }
  }, [entry]);

  if (!entry) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.3)' }} onClick={() => setEntry(null)}>
      <div
        role="dialog"
        aria-label={`Get Info: ${entry.name}`}
        data-testid="get-info-modal"
        onClick={(e) => e.stopPropagation()}
        className="wf-glass-panel w-full max-w-md p-5 flex flex-col gap-4 max-h-[82vh] overflow-y-auto"
        style={{ boxShadow: 'var(--wf-shadow-modal)' }}
      >
        <div className="flex items-center gap-3">
          <FileIcon entry={entry} size={36} />
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold truncate">{entry.name}</div>
            <div className="text-xs" style={{ color: 'var(--wf-text-secondary)' }}>
              {isFolderKind(entry.kind) ? 'Folder' : formatBytes(entry.sizeBytes)}
            </div>
          </div>
          <button type="button" onClick={() => setEntry(null)} className="border-none bg-transparent cursor-pointer" style={{ color: 'var(--wf-icon-secondary)' }}>
            <X size={16} />
          </button>
        </div>

        {/* Tags */}
        <div className="flex items-center gap-2">
          <span className="text-xs" style={{ color: 'var(--wf-text-muted)' }}>Tags:</span>
          {COLOR_TAGS.map((tag) => {
            const active = entry.tags.includes(tag);
            return (
              <button
                key={tag}
                type="button"
                onClick={() => {
                  const next = active ? entry.tags.filter((t) => t !== tag) : [...entry.tags, tag];
                  void setTagsForPaths([entry.path], next);
                  setEntry({ ...entry, tags: next });
                }}
                className="w-4 h-4 rounded-full cursor-pointer"
                style={{
                  background: `var(--wf-tag-${tag})`,
                  border: active ? '2px solid var(--wf-text-primary)' : '1px solid transparent',
                }}
              />
            );
          })}
        </div>

        {/* General */}
        <div className="p-3 text-xs flex flex-col gap-1.5" style={{ background: 'var(--wf-bg-surface)', borderRadius: 'var(--wf-radius-control)' }}>
          <div className="flex justify-between gap-2">
            <span style={{ color: 'var(--wf-text-muted)' }}>Location</span>
            <span className="truncate font-mono text-[11px]">{entry.parentPath}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span style={{ color: 'var(--wf-text-muted)' }}>Created</span>
            <span>{formatDate(entry.createdUnixMs)}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span style={{ color: 'var(--wf-text-muted)' }}>Modified</span>
            <span>{formatDate(entry.modifiedUnixMs)}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span style={{ color: 'var(--wf-text-muted)' }}>Attributes</span>
            <span>
              {[
                entry.attributes.hidden && 'Hidden',
                entry.attributes.system && 'System',
                entry.attributes.readOnly && 'Read-Only',
                entry.attributes.compressed && 'Compressed',
                entry.attributes.reparsePoint && 'Symlink/Junction',
              ]
                .filter(Boolean)
                .join(', ') || 'Standard'}
            </span>
          </div>
        </div>

        {/* ACL Summary */}
        {acl && (
          <div className="p-3 text-xs flex flex-col gap-1.5" style={{ background: 'var(--wf-bg-surface)', borderRadius: 'var(--wf-radius-control)' }}>
            <div className="flex items-center gap-1.5 font-semibold">
              <Shield size={13} style={{ color: 'var(--wf-accent)' }} />
              Permissions &amp; ACL
            </div>
            <div style={{ color: 'var(--wf-text-secondary)' }}>{acl.summaryText}</div>
          </div>
        )}

        {/* ZIP Contents */}
        {zipEntries.length > 0 && (
          <div className="p-3 text-xs flex flex-col gap-1" style={{ background: 'var(--wf-bg-surface)', borderRadius: 'var(--wf-radius-control)' }}>
            <div className="font-semibold mb-1">Archive Contents ({zipEntries.length})</div>
            {zipEntries.slice(0, 10).map((z) => (
              <div key={z.name} className="flex justify-between gap-2 font-mono text-[11px]">
                <span className="truncate">{z.name}</span>
                <span style={{ color: 'var(--wf-text-muted)' }}>{formatBytes(z.sizeBytes)}</span>
              </div>
            ))}
          </div>
        )}

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => void wfClient.showProperties(entry.path)}
            className="px-3 py-1.5 text-xs border-none cursor-pointer"
            style={{
              background: 'var(--wf-bg-hover)',
              color: 'var(--wf-text-primary)',
              borderRadius: 'var(--wf-radius-control)',
            }}
          >
            Native Properties…
          </button>
        </div>
      </div>
    </div>
  );
};
