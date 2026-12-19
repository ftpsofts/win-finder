import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { COLOR_TAGS, type NativeMenuItem } from '@winfinder/shared-types';
import { useAppStore } from '../stores/useAppStore';
import { isTauriRuntime, wfClient, type PopupMenuItemDto } from '../ipc/client';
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
  const actionsRef = useRef<Map<string, () => void>>(new Map());
  const domMenuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: 8, top: 8 });

  // Subscribe once to native OS popup menu click events (Tauri mode).
  useEffect(() => {
    if (!isTauriRuntime()) return;
    let unlisten: (() => void) | null = null;
    void wfClient.onContextMenuSelect((id) => {
      const fn = actionsRef.current.get(id);
      if (fn) {
        actionsRef.current.clear();
        fn();
      }
    }).then((fn) => {
      unlisten = fn;
    });
    return () => {
      unlisten?.();
    };
  }, []);

  useEffect(() => {
    if (!menu.open) {
      setPluginItems([]);
      setNativeItems([]);
      return;
    }

    let cancelled = false;
    const first = menu.entries[0];
    const paths = menu.entries.map((e) => e.path);

    const buildAndShowNative = async () => {
      const pItems =
        !menu.isBackground && menu.entries.length > 0
          ? await gatherPluginMenuItems(plugins, menu.entries)
          : [];
      const nItems =
        !menu.isBackground && menu.entries.length > 0
          ? await wfClient.getNativeContextMenu(paths).catch(() => [])
          : [];
      if (cancelled) return;

      if (!isTauriRuntime()) {
        setPluginItems(pItems);
        setNativeItems(nItems);
        return;
      }

      const actionMap = new Map<string, () => void>();
      const dto: PopupMenuItemDto[] = [];
      let seq = 0;
      const addItem = (label: string, fn: () => void, enabled = true, target = dto) => {
        if (!label.trim()) return;
        const id = `wf-ctx-${seq++}`;
        actionMap.set(id, fn);
        target.push({ id, label, enabled });
      };
      const addSep = () => {
        if (dto.length > 0 && !dto[dto.length - 1]?.separator) {
          dto.push({ id: `wf-sep-${seq++}`, label: '', separator: true });
        }
      };

      if (menu.isBackground) {
        addItem('New Folder', () => void createNewFolder());
        addItem('New Text File', () => void createNewFile());
        addItem('Paste', () => void pasteIntoCurrent(), Boolean(clipboard));
        addSep();
        addItem('Refresh', () => void refresh());
      } else {
        if (first) {
          addItem('Open', () => {
            if (isFolderKind(first.kind)) void navigate(first.path);
            else if (first.extension === 'zip') setArchiveModal({ mode: 'extract', entry: first });
            else void wfClient.openDefault(first.path);
          });
          addItem('Quick Look', () => setQuickLookEntry(first));
          addItem('Get Info', () => setGetInfoEntry(first));
        }

        if (first && menu.entries.length === 1 && first.extension === 'zip') {
          const stem = first.name.replace(/\.zip$/i, '');
          addSep();
          addItem('Open Archive / Extract…', () => setArchiveModal({ mode: 'extract', entry: first }));
          addItem('Extract Here', () => {
            void wfClient
              .zipExtractWithOptions(first.path, { destDir: first.parentPath, strategy: 'replace', preservePaths: true })
              .then((r) => {
                pushToast({ title: 'Extracted Here', body: `${r.extractedCount} file(s) extracted`, level: 'info' });
                void refresh();
              })
              .catch((err: unknown) => {
                pushToast({ title: 'Extract Failed', body: (err as { message?: string })?.message ?? String(err), level: 'error' });
                setArchiveModal({ mode: 'extract', entry: first });
              });
          });
          addItem(`Extract to "${stem}\\"`, () => {
            const destDir = `${first.parentPath}\\${stem}`;
            void wfClient
              .zipExtractWithOptions(first.path, { destDir, strategy: 'replace', preservePaths: true })
              .then((r) => {
                pushToast({ title: 'Extraction Complete', body: `${r.extractedCount} file(s) → ${destDir}`, level: 'info' });
                void refresh();
              })
              .catch((err: unknown) => {
                pushToast({ title: 'Extract Failed', body: (err as { message?: string })?.message ?? String(err), level: 'error' });
                setArchiveModal({ mode: 'extract', entry: first });
              });
          });
        }

        if (first && menu.entries.length === 1 && first.extension === 'pdf') {
          addSep();
          addItem('PDF Password / Security…', () => setPdfPasswordEntry(first));
        }

        addSep();
        if (first && menu.entries.length === 1) addItem('Rename', () => startRename(first.path));
        if (menu.entries.length > 1) addItem('Batch Rename…', () => setBatchRenameOpen(true));
        addItem('Copy', () => copyToClipboard('copy', paths));
        addItem('Cut', () => copyToClipboard('cut', paths));
        addItem('Compress to ZIP…', () => setArchiveModal({ mode: 'compress', entries: menu.entries }));
        addItem('Quick Compress (.zip)', () => {
          if (!first) return;
          const outZip = `${first.parentPath}\\${menu.entries.length === 1 ? first.name : 'Archive'}.zip`;
          void wfClient.zipCompress(paths, outZip).then(() => {
            pushToast({ title: 'Archive Created', body: outZip, level: 'info' });
            void refresh();
          }).catch((err: unknown) => {
            pushToast({ title: 'Compress Failed', body: String(err), level: 'error' });
          });
        });

        // Native submenu for color tags
        const tagChildren: PopupMenuItemDto[] = [];
        for (const tag of COLOR_TAGS) {
          addItem(
            tag.charAt(0).toUpperCase() + tag.slice(1),
            () => void setTagsForPaths(paths, [tag]),
            true,
            tagChildren,
          );
        }
        tagChildren.push({ id: `wf-sep-${seq++}`, label: '', separator: true });
        addItem('Clear Tags', () => void setTagsForPaths(paths, []), true, tagChildren);
        dto.push({ id: `wf-sub-${seq++}`, label: 'Tags', enabled: true, children: tagChildren });

        const validPluginItems = pItems.filter((x) => x.label && x.label.trim().length > 0);
        if (validPluginItems.length > 0) {
          addSep();
          for (const item of validPluginItems) {
            addItem(item.label, () => {
              void runPluginCommand(plugins, item.pluginId, item.id, menu.entries);
            });
          }
        }

        const validNativeItems = nItems.filter((x) => x.label && x.label.trim().length > 0);
        if (validNativeItems.length > 0) {
          addSep();
          for (const item of validNativeItems) {
            addItem(item.label, () => {
              void wfClient.invokeNativeContextMenu(paths, item.verb).catch((err: unknown) => {
                pushToast({
                  title: 'Action Failed',
                  body: (err as { message?: string })?.message ?? String(err),
                  level: 'error',
                });
              });
            }, item.enabled);
          }
        }

        addSep();
        addItem('Move to Trash', () => void trashSelected(paths));
      }

      actionsRef.current = actionMap;
      close();
      // Native Win32 popup menu can extend freely outside the WinFinder window bounds.
      await wfClient.showNativePopupMenu(dto, menu.x, menu.y).catch((err: unknown) => {
        pushToast({ title: 'Menu Failed', body: String(err), level: 'error' });
      });
    };

    void buildAndShowNative();
    return () => {
      cancelled = true;
    };
  }, [menu]);

  // Dynamic viewport clamping for the non-Tauri browser fallback menu.
  useLayoutEffect(() => {
    if (!menu.open || isTauriRuntime() || !domMenuRef.current) return;
    const rect = domMenuRef.current.getBoundingClientRect();
    const left = Math.max(8, Math.min(menu.x, window.innerWidth - rect.width - 8));
    const top = Math.max(8, Math.min(menu.y, window.innerHeight - rect.height - 8));
    setPos({ left, top });
  }, [menu, pluginItems, nativeItems]);

  // In Tauri mode we use the native OS popup menu so nothing is ever clipped by the window.
  if (!menu.open || isTauriRuntime()) return null;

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

  return (
    <div className="fixed inset-0 z-50" onClick={close} onContextMenu={(e) => { e.preventDefault(); close(); }}>
      <motion.div
        ref={domMenuRef}
        role="menu"
        data-testid="context-menu"
        initial={{ opacity: 0, scale: 0.95, y: -4 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 520, damping: 36 }}
        onClick={(e) => e.stopPropagation()}
        className="wf-glass-panel fixed w-60 max-h-[82vh] overflow-y-auto p-1.5 flex flex-col origin-top-left"
        style={{ left: pos.left, top: pos.top }}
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
            {pluginItems.filter((x) => x.label.trim()).length > 0 && (
              <>
                {divider('d-plugins')}
                {pluginItems
                  .filter((x) => x.label.trim())
                  .map((item) =>
                    rowBtn(item.label, () => {
                      void runPluginCommand(plugins, item.pluginId, item.id, menu.entries);
                    }),
                  )}
              </>
            )}
            {nativeItems.filter((x) => x.label.trim()).length > 0 && (
              <>
                {divider('d-native')}
                {nativeItems
                  .filter((x) => x.label.trim())
                  .map((item) =>
                    rowBtn(item.label, () => {
                      void wfClient.invokeNativeContextMenu(paths, item.verb);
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
