import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { COLOR_TAGS, type NativeMenuItem } from '@winfinder/shared-types';
import { useAppStore } from '../stores/useAppStore';
import { wfClient } from '../ipc/client';
import { gatherPluginMenuItems, runPluginCommand, type MergedPluginMenuItem } from '../plugins/pluginHost';
import { isFolderKind } from '../utils/format';

export const ContextMenu: React.FC = () => {
  const menu = useAppStore((s) => s.contextMenu);
  const activeTabPath = useAppStore(
    (s) => (s.tabs.find((t) => t.id === s.activeTabId) ?? s.tabs[0])?.path ?? '',
  );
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
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number; origin: string }>({
    left: 8,
    top: 8,
    origin: 'top left',
  });

  // Load plugin & 3rd-party Windows actions asynchronously so the macOS menu opens instantly.
  useEffect(() => {
    if (!menu.open) {
      setPluginItems([]);
      setNativeItems([]);
      return;
    }
    let cancelled = false;
    if (menu.isBackground) {
      setPluginItems([]);
      if (activeTabPath) {
        void wfClient
          .getNativeContextMenu([activeTabPath])
          .then((items) => {
            if (!cancelled) {
              setNativeItems(items.filter((x) => x.verb.startsWith('term:')));
            }
          })
          .catch(() => {
            if (!cancelled) setNativeItems([]);
          });
      }
      return () => {
        cancelled = true;
      };
    }
    if (menu.entries.length === 0) {
      setPluginItems([]);
      setNativeItems([]);
      return;
    }
    const paths = menu.entries.map((e) => e.path);
    void gatherPluginMenuItems(plugins, menu.entries).then((items) => {
      if (!cancelled) setPluginItems(items.filter((x) => x.label && x.label.trim().length > 0));
    });
    void wfClient
      .getNativeContextMenu(paths)
      .then((items) => {
        if (!cancelled) {
          setNativeItems(
            items.filter((x) => {
              const l = x.label?.trim().toLowerCase() ?? '';
              return l.length > 0 && l !== '(value not set)' && l !== '(default)' && l !== '(none)';
            }),
          );
        }
      })
      .catch(() => {
        if (!cancelled) setNativeItems([]);
      });
    return () => {
      cancelled = true;
    };
  }, [menu, plugins, activeTabPath]);

  // Smart auto-flip & viewport clamping so the menu never clips even as 3rd-party items load in.
  useLayoutEffect(() => {
    if (!menu.open || !menuRef.current) return;
    const el = menuRef.current;
    const updatePosition = () => {
      const rect = el.getBoundingClientRect();
      const margin = 8;
      const flipY = menu.y + rect.height > window.innerHeight - margin && menu.y - rect.height > margin;
      const flipX = menu.x + rect.width > window.innerWidth - margin && menu.x - rect.width > margin;
      const rawTop = flipY ? menu.y - rect.height : menu.y;
      const rawLeft = flipX ? menu.x - rect.width : menu.x;
      const top = Math.max(margin, Math.min(rawTop, window.innerHeight - rect.height - margin));
      const left = Math.max(margin, Math.min(rawLeft, window.innerWidth - rect.width - margin));
      setPos({
        left,
        top,
        origin: `${flipY ? 'bottom' : 'top'} ${flipX ? 'right' : 'left'}`,
      });
    };
    updatePosition();
    const obs = new ResizeObserver(updatePosition);
    obs.observe(el);
    return () => obs.disconnect();
  }, [menu.open, menu.x, menu.y, pluginItems.length, nativeItems.length]);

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
      className="wf-mac-menu-item w-full text-left border-none bg-transparent cursor-pointer disabled:opacity-40"
      style={{
        color: danger ? 'var(--wf-danger)' : 'var(--wf-text-primary)',
      }}
    >
      <span className="truncate">{label}</span>
    </button>
  );

  const divider = (k: string) => <div key={k} className="wf-mac-menu-sep" />;

  return (
    <div
      className="fixed inset-0 z-50"
      onClick={close}
      onContextMenu={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <motion.div
        ref={menuRef}
        role="menu"
        data-testid="context-menu"
        initial={{ opacity: 0, scale: 0.94 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.11, ease: [0.22, 1, 0.36, 1] }}
        onClick={(e) => e.stopPropagation()}
        className="wf-mac-menu fixed w-[238px] max-h-[calc(100vh-16px)] overflow-y-auto"
        style={{
          left: pos.left,
          top: pos.top,
          transformOrigin: pos.origin,
        }}
      >
        {menu.isBackground ? (
          <>
            {rowBtn('New Folder', () => void createNewFolder())}
            {rowBtn('New Text File', () => void createNewFile())}
            {rowBtn('Paste', () => void pasteIntoCurrent(), false, !clipboard)}
            {nativeItems.length > 0 && (
              <>
                {divider('d-bg-term')}
                {nativeItems.map((item) =>
                  rowBtn(item.label, () => {
                    void wfClient.invokeNativeContextMenu([activeTabPath], item.verb).catch((err: unknown) => {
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
            {divider('d-bg')}
            {rowBtn('Refresh', () => void refresh())}
          </>
        ) : (
          <>
            {first &&
              rowBtn('Open', () => {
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
                      pushToast({ title: 'Extract Failed', body: (err as { message?: string })?.message ?? String(err), level: 'error' });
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
                      pushToast({ title: 'Extract Failed', body: (err as { message?: string })?.message ?? String(err), level: 'error' });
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
              void wfClient
                .zipCompress(paths, outZip)
                .then(() => {
                  pushToast({ title: 'Archive Created', body: outZip, level: 'info' });
                  void refresh();
                })
                .catch((err: unknown) => {
                  pushToast({ title: 'Compress Failed', body: String(err), level: 'error' });
                });
            })}
            {divider('d-tags')}
            <div className="px-2.5 py-1.5 flex items-center gap-1.5">
              <span className="text-[11px] mr-1" style={{ color: 'var(--wf-text-muted)' }}>
                Tags
              </span>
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
                className="text-[10.5px] border-none bg-transparent cursor-pointer ml-auto"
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
