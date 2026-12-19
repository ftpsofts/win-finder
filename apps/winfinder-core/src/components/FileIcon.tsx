import React from 'react';
import {
  File,
  FileArchive,
  FileCode2,
  FileImage,
  FileJson,
  FileMusic,
  FileSpreadsheet,
  FileText,
  FileVideo,
  Folder,
  FolderSymlink,
  HardDrive,
} from 'lucide-react';
import type { FileEntry } from '@winfinder/shared-types';
import { resolveFileIconUrl } from '@plugins/file-icons/src/index';
import { useAppStore } from '../stores/useAppStore';
import { resolveColorMode } from '../themes/registry';

interface FileIconProps {
  entry: FileEntry;
  size?: number;
}

export const FileIcon: React.FC<FileIconProps> = ({ entry, size = 18 }) => {
  const fileIconsEnabled = useAppStore((s) =>
    s.plugins.some((p) => p.manifest.id === 'file-icons' && p.enabled),
  );
  const mode = useAppStore((s) => resolveColorMode(s.settings.colorMode, s.activeTheme));

  if (fileIconsEnabled) {
    const iconUrl = resolveFileIconUrl(entry, { mode });
    if (iconUrl) {
      return (
        <img
          src={iconUrl}
          alt=""
          width={size}
          height={size}
          draggable={false}
          style={{
            width: size,
            height: size,
            objectFit: 'contain',
            display: 'block',
            flexShrink: 0,
            pointerEvents: 'none',
          }}
        />
      );
    }
  }
  if (entry.kind === 'virtual') {
    return <HardDrive size={size} style={{ color: 'var(--wf-icon-folder)' }} strokeWidth={1.7} />;
  }
  if (entry.kind === 'directory') {
    return (
      <Folder
        size={size}
        style={{ color: 'var(--wf-icon-folder)', fill: 'var(--wf-icon-folder)', fillOpacity: 0.22 }}
        strokeWidth={1.7}
      />
    );
  }
  if (entry.kind === 'symlink' || entry.kind === 'junction') {
    return <FolderSymlink size={size} style={{ color: 'var(--wf-icon-folder)' }} strokeWidth={1.7} />;
  }
  const ext = entry.extension.toLowerCase();
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp'].includes(ext)) {
    return <FileImage size={size} style={{ color: 'var(--wf-tag-purple)' }} strokeWidth={1.7} />;
  }
  if (['mp4', 'mkv', 'mov', 'webm'].includes(ext)) {
    return <FileVideo size={size} style={{ color: 'var(--wf-tag-red)' }} strokeWidth={1.7} />;
  }
  if (['mp3', 'wav', 'flac', 'ogg'].includes(ext)) {
    return <FileMusic size={size} style={{ color: 'var(--wf-tag-orange)' }} strokeWidth={1.7} />;
  }
  if (['zip', 'tar', 'gz', '7z', 'rar'].includes(ext)) {
    return <FileArchive size={size} style={{ color: 'var(--wf-tag-yellow)' }} strokeWidth={1.7} />;
  }
  if (['json'].includes(ext)) {
    return <FileJson size={size} style={{ color: 'var(--wf-tag-green)' }} strokeWidth={1.7} />;
  }
  if (['csv', 'xlsx', 'xls'].includes(ext)) {
    return <FileSpreadsheet size={size} style={{ color: 'var(--wf-tag-green)' }} strokeWidth={1.7} />;
  }
  if (['ts', 'tsx', 'js', 'jsx', 'rs', 'py', 'toml', 'yaml', 'yml', 'css', 'html'].includes(ext)) {
    return <FileCode2 size={size} style={{ color: 'var(--wf-accent)' }} strokeWidth={1.7} />;
  }
  if (['md', 'txt', 'pdf', 'log', 'wfnote'].includes(ext)) {
    return <FileText size={size} style={{ color: 'var(--wf-icon-primary)' }} strokeWidth={1.7} />;
  }
  return <File size={size} style={{ color: 'var(--wf-icon-secondary)' }} strokeWidth={1.7} />;
};
