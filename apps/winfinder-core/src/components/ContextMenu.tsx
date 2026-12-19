import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { COLOR_TAGS, type NativeMenuItem } from '@winfinder/shared-types';
import { useAppStore } from '../stores/useAppStore';
import { wfClient } from '../ipc/client';
import { gatherPluginMenuItems, runPluginCommand, type MergedPluginMenuItem } from '../plugins/pluginHost';
import { isFolderKind } from '../utils/format';

export const ContextMenu: React.FC = () => {
  const menu = useAppStore((s) => s.contextMenu);
  const plugins = useAppStore((s) => s.plugins);
  const clipboard = useAppStore((s) => s.clipboard);

  const close = useAppStore((s) => s.closeContextMenu);
  const navigate = useAppStore((s) => s.navigate);
  const setQuickLookEntry = useAppStore((s) => s.setQuickLookEntry);
  const setGetInfoEntry = useAppStore((s) => s.setGetInfoEntry);
  const startRename = useAppStore((s) => s.startRename);
  const setBatchRenameOpen = useAppStore((s) => s.setBatchRenameOpen);
  const setArchiveModal = useAppStore((s) => s.setArchiveModal);
  const setPdfPasswordEntry = useAppStore((s) => s.setPdfPasswordEntry);
  const copyToClipboard = useAppStore((s) => s.copyToClipboard);
  const pasteIntoCurrent = useAppStore((s) => s.pasteIntoCurrent);
  const trashSelected = useAppStore((s) => s.trashSelected);
  const createNewFolder = useAppStore((s) => s.createNewFolder);
  const createNewFile = useAppStore((s) => s.createNewFile);
  const setTagsForPaths = useAppStore((s) => s.setTagsForPaths);
  const refresh = useAppStore((s) => s.refresh);
  const pushToast = useAppStore((s) => s.pushToast);

  const [pluginItems, setPluginItems] = useState<MergedPluginMenuItem[]>([]);
  const [nativeItems, setNativeItems] = useState<NativeMenuItem[]>([]);

  useEffect(() => {
    if (!menu.open || menu.isBackground || menu.entries.length === 0) {
      setPluginItems([]);
      setNativeItems([]);
      return;
    }
    const paths = menu.entries.map((e) => e.path);
    void gatherPluginMenuItems(plugins, menu.entries).then(setPluginItems);
    void wfClient.getNativeContextMenu(paths).then(setNativeItems).catch(() => setNativeItems([]));
  }, [menu, plugins]);

  if (!menu.open) return null;

  const first = menu.entries[0];
  const paths = menu.entries.map((e) => e.path);

  const rowBtn = (label: string, onClick: () => void, danger = false, disabled = false) => (
    <button
      key={label}
      type="button"
      disabled={disabled}
      onClick={() => {
        close();
        onClick();
      }}
      className="w-full text-left px-3 py-1.5 text-[13px] font-medium border-none bg-transparent cursor-pointer rounded hover:opacity-100 disabled:opacity-40 transition-colors"
      style={{
        color: danger ? 'var(--wf-danger)' : 'var(--wf-text-primary)',
        borderRadius: 'calc(var(--wf-radius-item) - 2px)',
      }}
      onMouseEnter={(e) => {
        if (!disabled) e.currentTarget.style.background = 'var(--wf-bg-selection)';
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.background = 'transparent';
      }}
    >
      {label}
    </button>
  );

  const divider = (k: string) => (
    <div key={k} className="my-1 h-px" style={{ background: 'var(--wf-border-subtle)' }} />
  );

  const left = Math.min(menu.x, window.innerWidth - 250);
  const top = Math.min(menu.y, window.innerHeight - 340);

  return (
    <div className="fixed inset-0 z-50" onClick={close} onContextMenu={(e) => { e.preventDefault(); close(); }}>
      <motion.div
        role="menu"
        data-testid="context-menu"
        initial={{ opacity: 0, scale: 0.95, y: -4 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 520, damping: 36 }}
        onClick={(e) => e.stopPropagation()}
        className="wf-glass-panel fixed w-60 max-h-[82vh] overflow-y-auto p-1.5 flex flex-col origin-top-left"
        style={{ left: Math.max(8, left), top: Math.max(8, top) }}
      >
        {menu.isBackground ? (
          <>
            {rowBtn('New Folder', () => void createNewFolder())}
            {rowBtn('New Text File', () => void createNewFile())}
            {rowBtn('Paste', () => void pasteIntoCurrent(), false, !clipboard)}
            {divider('d-bg')}
            {rowBtn('Refresh', () => void refresh())}
          </>
        ) : (
          <>
            {first && rowBtn('Open', () => {
              if (isFolderKind(first.kind)) void navigate(first.path);
              else if (first.extension === 'zip') setArchiveModal({ mode: 'extract', entry: first });
              else void wfClient.openDefault(first.path);
            })}
            {first && rowBtn('Quick Look', () => setQuickLookEntry(first))}
            {first && rowBtn('Get Info', () => setGetInfoEntry(first))}
            {first && menu.entries.length === 1 && first.extension === 'zip' && (
              <>
                {divider('d-zip')}
                {rowBtn('Open Archive / Extract…', () => setArchiveModal({ mode: 'extract', entry: first }))}
                {rowBtn('Extract Here', () => {
                  void wfClient
                    .zipExtractWithOptions(first.path, {
                      destDir: first.parentPath,
                      strategy: 'replace',
                      preservePaths: true,
                    })
                    .then((r) => {
                      pushToast({ title: 'Extracted Here', body: `${r.extractedCount} file(s) extracted`, level: 'info' });
                      void refresh();
                    })
                    .catch((err: unknown) => {
                      const msg = (err as { message?: string })?.message ?? String(err);
                      pushToast({ title: 'Extract Failed', body: msg, level: 'error' });
                      setArchiveModal({ mode: 'extract', entry: first });
                    });
                })}
                {rowBtn(`Extract to "${first.name.replace(/\.zip$/i, '')}\\"`, () => {
                  const destDir = `${first.parentPath}\\${first.name.replace(/\.zip$/i, '')}`;
                  void wfClient
                    .zipExtractWithOptions(first.path, {
                      destDir,
                      strategy: 'replace',
                      preservePaths: true,
                    })
                    .then((r) => {
                      pushToast({ title: 'Extraction Complete', body: `${r.extractedCount} file(s) → ${destDir}`, level: 'info' });
                      void refresh();
                    })
                    .catch((err: unknown) => {
                      const msg = (err as { message?: string })?.message ?? String(err);
                      pushToast({ title: 'Extract Failed', body: msg, level: 'error' });
                      setArchiveModal({ mode: 'extract', entry: first });
                    });
                })}
              </>
            )}
            {first && menu.entries.length === 1 && first.extension === 'pdf' && (
              <>
                {divider('d-pdf')}
                {rowBtn('PDF Password / Security…', () => setPdfPasswordEntry(first))}
              </>
            )}
            {divider('d-1')}
            {first && menu.entries.length === 1 && rowBtn('Rename', () => startRename(first.path))}
            {menu.entries.length > 1 && rowBtn('Batch Rename…', () => setBatchRenameOpen(true))}
            {rowBtn('Copy', () => copyToClipboard('copy', paths))}
            {rowBtn('Cut', () => copyToClipboard('cut', paths))}
            {rowBtn('Compress to ZIP…', () => setArchiveModal({ mode: 'compress', entries: menu.entries }))}
            {rowBtn('Quick Compress (.zip)', () => {
              if (!first) return;
              const outZip = `${first.parentPath}\\${menu.entries.length === 1 ? first.name : 'Archive'}.zip`;
              void wfClient.zipCompress(paths, outZip).then(() => {
                pushToast({ title: 'Archive Created', body: outZip, level: 'info' });
                void refresh();
              }).catch((err: unknown) => {
                pushToast({ title: 'Compress Failed', body: String(err), level: 'error' });
              });
            })}
            {divider('d-tags')}
            <div className="px-3 py-1 flex items-center gap-1.5">
              <span className="text-[10px] mr-1" style={{ color: 'var(--wf-text-muted)' }}>Tags</span>
              {COLOR_TAGS.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  title={`Tag: ${tag}`}
                  aria-label={`Tag ${tag}`}
                  onClick={() => {
                    close();
                    void setTagsForPaths(paths, [tag]);
                  }}
                  className="w-3.5 h-3.5 rounded-full border-none cursor-pointer transition-transform hover:scale-125"
                  style={{ background: `var(--wf-tag-${tag})` }}
                />
              ))}
              <button
                type="button"
                title="Clear tags"
                onClick={() => {
                  close();
                  void setTagsForPaths(paths, []);
                }}
                className="text-[10px] border-none bg-transparent cursor-pointer ml-auto"
                style={{ color: 'var(--wf-text-muted)' }}
              >
                Clear
              </button>
            </div>

            {pluginItems.length > 0 && (
              <>
                {divider('d-plugins')}
                {pluginItems.map((item) =>
                  rowBtn(item.label, () => {
                    void runPluginCommand(plugins, item.pluginId, item.id, menu.entries);
                  }),
                )}
              </>
            )}

            {nativeItems.length > 0 && (
              <>
                {divider('d-native')}
                {nativeItems.map((item) =>
                  rowBtn(item.label, () => {
                    void wfClient.invokeNativeContextMenu(paths, item.verb).catch((err: unknown) => {
                      pushToast({
                        title: 'Action Failed',
                        body: (err as { message?: string })?.message ?? String(err),
                        level: 'error',
                      });
                    });
                  }),
                )}
              </>
            )}

            {divider('d-del')}
            {rowBtn('Move to Trash', () => void trashSelected(paths), true)}
          </>
        )}
      </motion.div>
    </div>
  );
};
