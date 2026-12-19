import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { COLOR_TAGS, type NativeMenuItem } from '@winfinder/shared-types';
import { useAppStore } from '../stores/useAppStore';
import { isTauriRuntime, wfClient, type CtxMenuItemPayload } from '../ipc/client';
import { gatherPluginMenuItems, runPluginCommand, type MergedPluginMenuItem } from '../plugins/pluginHost';
import { resolveColorMode } from '../themes/registry';
import { isPathInTrash } from '../utils/format';

function isValidActionLabel(raw: string | undefined): boolean {
  const l = raw?.trim().toLowerCase() ?? '';
  return l.length > 0 && l !== '(value not set)' && l !== '(default)' && l !== '(none)';
}

export const ContextMenu: React.FC = () => {
  const menu = useAppStore((s) => s.contextMenu);
  const activeTabPath = useAppStore(
    (s) => (s.tabs.find((t) => t.id === s.activeTabId) ?? s.tabs[0])?.path ?? '',
  );
  const activeTheme = useAppStore((s) => s.activeTheme);
  const colorMode = useAppStore((s) => s.settings.colorMode);
  const plugins = useAppStore((s) => s.plugins);
  const clipboard = useAppStore((s) => s.clipboard);
  const virtualFolders = useAppStore((s) => s.virtualFolders);
  const entryCount = useAppStore((s) => s.entries.length);
  const inTrash = isPathInTrash(activeTabPath, virtualFolders);

  const close = useAppStore((s) => s.closeContextMenu);
  const openEntry = useAppStore((s) => s.openEntry);
  const setQuickLookEntry = useAppStore((s) => s.setQuickLookEntry);
  const setGetInfoEntry = useAppStore((s) => s.setGetInfoEntry);
  const startRename = useAppStore((s) => s.startRename);
  const setBatchRenameOpen = useAppStore((s) => s.setBatchRenameOpen);
  const setArchiveModal = useAppStore((s) => s.setArchiveModal);
  const setPdfPasswordEntry = useAppStore((s) => s.setPdfPasswordEntry);
  const copyToClipboard = useAppStore((s) => s.copyToClipboard);
  const pasteIntoCurrent = useAppStore((s) => s.pasteIntoCurrent);
  const trashSelected = useAppStore((s) => s.trashSelected);
  const restoreFromTrash = useAppStore((s) => s.restoreFromTrash);
  const deletePermanentSelected = useAppStore((s) => s.deletePermanentSelected);
  const emptyTrash = useAppStore((s) => s.emptyTrash);
  const createNewFolder = useAppStore((s) => s.createNewFolder);
  const createNewFile = useAppStore((s) => s.createNewFile);
  const setTagsForPaths = useAppStore((s) => s.setTagsForPaths);
  const refresh = useAppStore((s) => s.refresh);
  const pushToast = useAppStore((s) => s.pushToast);

  const [pluginItems, setPluginItems] = useState<MergedPluginMenuItem[]>([]);
  const [nativeItems, setNativeItems] = useState<NativeMenuItem[]>([]);
  const actionsRef = useRef<Map<string, () => void>>(new Map());
  const floatingOpenRef = useRef(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number; origin: string }>({
    left: 8,
    top: 8,
    origin: 'top left',
  });

  // Listen for clicks returned from the floating `wf-ctx-menu` OS window,
  // and close it immediately on any pointer click inside the main window.
  useEffect(() => {
    if (!isTauriRuntime()) return;
    let unlisten: (() => void) | null = null;
    void wfClient
      .onCtxMenuAction((actionId) => {
        floatingOpenRef.current = false;
        const fn = actionsRef.current.get(actionId);
        actionsRef.current.clear();
        fn?.();
      })
      .then((fn) => {
        unlisten = fn;
      });
    const onPointerDown = () => {
      if (!floatingOpenRef.current) return;
      floatingOpenRef.current = false;
      void wfClient.hideCtxMenu();
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    return () => {
      unlisten?.();
      window.removeEventListener('pointerdown', onPointerDown, true);
    };
  }, []);

  // Build & open floating popup immediately in Tauri; stream async 3rd-party items in right after.
  useEffect(() => {
    if (!menu.open) {
      setPluginItems([]);
      setNativeItems([]);
      return;
    }

    let cancelled = false;
    const first = menu.entries[0];
    const paths = menu.entries.map((e) => e.path);

    const buildPayload = (
      pList: MergedPluginMenuItem[],
      nList: NativeMenuItem[],
    ) => {
      const actionMap = new Map<string, () => void>();
      const items: CtxMenuItemPayload[] = [];
      let seq = 0;

      const addItem = (label: string, fn: () => void, danger = false, disabled = false) => {
        if (!isValidActionLabel(label)) return;
        const id = `act-${seq++}`;
        actionMap.set(id, fn);
        items.push({ kind: 'item', id, label, danger, disabled });
      };
      const addSep = () => {
        if (items.length > 0 && items[items.length - 1]?.kind !== 'sep') {
          items.push({ kind: 'sep', id: `sep-${seq++}` });
        }
      };

      if (inTrash) {
        if (menu.isBackground) {
          addItem('Empty Trash', () => void emptyTrash(), true, entryCount === 0);
          addSep();
          addItem('Refresh', () => void refresh());
        } else {
          if (first && menu.entries.length === 1) addItem('Rename', () => startRename(first.path));
          addItem('Copy', () => copyToClipboard('copy', paths));
          addItem('Cut', () => copyToClipboard('cut', paths));
          addSep();
          addItem('Restore', () => void restoreFromTrash(paths));
          addItem('Delete Permanently', () => void deletePermanentSelected(paths), true);
        }
      } else if (menu.isBackground) {
        addItem('New Folder', () => void createNewFolder());
        addItem('New Text File', () => void createNewFile());
        addItem('Paste', () => void pasteIntoCurrent(), false, !clipboard);
        if (nList.length > 0) {
          addSep();
          for (const item of nList) {
            addItem(item.label, () => {
              void wfClient.invokeNativeContextMenu([activeTabPath], item.verb).catch((err: unknown) => {
                pushToast({
                  title: 'Action Failed',
                  body: (err as { message?: string })?.message ?? String(err),
                  level: 'error',
                });
              });
            });
          }
        }
        addSep();
        addItem('Refresh', () => void refresh());
      } else {
        if (first) {
          addItem('Open', () => openEntry(first));
          addItem('Quick Look', () => setQuickLookEntry(first));
          addItem('Get Info', () => setGetInfoEntry(first));
        }
        if (first && menu.entries.length === 1 && first.extension === 'zip') {
          const stem = first.name.replace(/\.zip$/i, '');
          addSep();
          addItem('Open Archive / Extract…', () => setArchiveModal({ mode: 'extract', entry: first }));
          addItem('Extract Here', () => {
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
          });
          addItem(`Extract to "${stem}\\"`, () => {
            const destDir = `${first.parentPath}\\${stem}`;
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
          void wfClient
            .zipCompress(paths, outZip)
            .then(() => {
              pushToast({ title: 'Archive Created', body: outZip, level: 'info' });
              void refresh();
            })
            .catch((err: unknown) => {
              pushToast({ title: 'Compress Failed', body: String(err), level: 'error' });
            });
        });

        addSep();
        const tagPrefix = 'tag:';
        const clearId = 'tag-clear';
        for (const tag of COLOR_TAGS) {
          actionMap.set(`${tagPrefix}${tag}`, () => void setTagsForPaths(paths, [tag]));
        }
        actionMap.set(clearId, () => void setTagsForPaths(paths, []));
        items.push({ kind: 'tags', idPrefix: tagPrefix, clearId });

        if (pList.length > 0) {
          addSep();
          for (const item of pList) {
            addItem(item.label, () => {
              void runPluginCommand(plugins, item.pluginId, item.id, menu.entries);
            });
          }
        }
        if (nList.length > 0) {
          addSep();
          for (const item of nList) {
            addItem(item.label, () => {
              void wfClient.invokeNativeContextMenu(paths, item.verb).catch((err: unknown) => {
                pushToast({
                  title: 'Action Failed',
                  body: (err as { message?: string })?.message ?? String(err),
                  level: 'error',
                });
              });
            });
          }
        }
        addSep();
        addItem('Move to Trash', () => void trashSelected(paths), true);
      }

      const mode = resolveColorMode(colorMode, activeTheme);
      const estHeight = items.reduce(
        (acc, it) => acc + (it.kind === 'sep' ? 9 : it.kind === 'tags' ? 30 : 28),
        34,
      );
      return {
        actionMap,
        payload: { themeId: activeTheme.id, mode, items },
        width: 264,
        height: Math.min(760, estHeight),
      };
    };

    if (isTauriRuntime()) {
      const initial = buildPayload([], []);
      actionsRef.current = initial.actionMap;
      floatingOpenRef.current = true;
      close();
      void wfClient.openCtxMenu(initial.payload, menu.x, menu.y, initial.width, initial.height);

      const loadExtras = async () => {
        if (inTrash) return;
        if (menu.isBackground) {
          if (!activeTabPath) return;
          const nItems = await wfClient.getNativeContextMenu([activeTabPath]).catch(() => []);
          if (cancelled) return;
          const termItems = nItems.filter((x) => x.verb.startsWith('term:') && isValidActionLabel(x.label));
          if (termItems.length > 0) {
            const next = buildPayload([], termItems);
            actionsRef.current = next.actionMap;
            void wfClient.updateCtxMenu(next.payload);
          }
          return;
        }
        if (menu.entries.length === 0) return;
        const [pRaw, nRaw] = await Promise.all([
          gatherPluginMenuItems(plugins, menu.entries),
          wfClient.getNativeContextMenu(paths).catch(() => []),
        ]);
        if (cancelled) return;
        const pValid = pRaw.filter((x) => isValidActionLabel(x.label));
        const nValid = nRaw.filter((x) => isValidActionLabel(x.label));
        if (pValid.length > 0 || nValid.length > 0) {
          const next = buildPayload(pValid, nValid);
          actionsRef.current = next.actionMap;
          void wfClient.updateCtxMenu(next.payload);
        }
      };
      void loadExtras();
      return () => {
        cancelled = true;
      };
    }

    // Non-Tauri browser/test fallback
    if (menu.isBackground || inTrash) {
      setPluginItems([]);
      setNativeItems([]);
      return;
    }
    void gatherPluginMenuItems(plugins, menu.entries).then((items) => {
      if (!cancelled) setPluginItems(items.filter((x) => isValidActionLabel(x.label)));
    });
    void wfClient
      .getNativeContextMenu(paths)
      .then((items) => {
        if (!cancelled) setNativeItems(items.filter((x) => isValidActionLabel(x.label)));
      })
      .catch(() => {
        if (!cancelled) setNativeItems([]);
      });
    return () => {
      cancelled = true;
    };
  }, [menu]);

  useLayoutEffect(() => {
    if (!menu.open || isTauriRuntime() || !menuRef.current) return;
    const el = menuRef.current;
    const updatePosition = () => {
      const rect = el.getBoundingClientRect();
      const margin = 8;
      const flipY = menu.y + rect.height > window.innerHeight - margin && menu.y - rect.height > margin;
      const flipX = menu.x + rect.width > window.innerWidth - margin && menu.x - rect.width > margin;
      const rawTop = flipY ? menu.y - rect.height : menu.y;
      const rawLeft = flipX ? menu.x - rect.width : menu.x;
      setPos({
        left: Math.max(margin, Math.min(rawLeft, window.innerWidth - rect.width - margin)),
        top: Math.max(margin, Math.min(rawTop, window.innerHeight - rect.height - margin)),
        origin: `${flipY ? 'bottom' : 'top'} ${flipX ? 'right' : 'left'}`,
      });
    };
    updatePosition();
    const obs = new ResizeObserver(updatePosition);
    obs.observe(el);
    return () => obs.disconnect();
  }, [menu.open, menu.x, menu.y, pluginItems.length, nativeItems.length]);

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
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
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
        {inTrash ? (
          menu.isBackground ? (
            <>
              {rowBtn('Empty Trash', () => void emptyTrash(), true, entryCount === 0)}
              {divider('d-bg')}
              {rowBtn('Refresh', () => void refresh())}
            </>
          ) : (
            <>
              {first && menu.entries.length === 1 && rowBtn('Rename', () => startRename(first.path))}
              {rowBtn('Copy', () => copyToClipboard('copy', paths))}
              {rowBtn('Cut', () => copyToClipboard('cut', paths))}
              {divider('d-trash')}
              {rowBtn('Restore', () => void restoreFromTrash(paths))}
              {rowBtn('Delete Permanently', () => void deletePermanentSelected(paths), true)}
            </>
          )
        ) : menu.isBackground ? (
          <>
            {rowBtn('New Folder', () => void createNewFolder())}
            {rowBtn('New Text File', () => void createNewFile())}
            {rowBtn('Paste', () => void pasteIntoCurrent(), false, !clipboard)}
            {divider('d-bg')}
            {rowBtn('Refresh', () => void refresh())}
          </>
        ) : (
          <>
            {first && rowBtn('Open', () => openEntry(first))}
            {first && rowBtn('Quick Look', () => setQuickLookEntry(first))}
            {first && rowBtn('Get Info', () => setGetInfoEntry(first))}
            {divider('d-1')}
            {first && menu.entries.length === 1 && rowBtn('Rename', () => startRename(first.path))}
            {menu.entries.length > 1 && rowBtn('Batch Rename…', () => setBatchRenameOpen(true))}
            {rowBtn('Copy', () => copyToClipboard('copy', paths))}
            {rowBtn('Cut', () => copyToClipboard('cut', paths))}
            {rowBtn('Compress to ZIP…', () => setArchiveModal({ mode: 'compress', entries: menu.entries }))}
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
