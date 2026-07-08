import type { LucideIcon } from 'lucide-react';

export type WorkspacePageKey = 'login' | 'home' | 'ai-studio' | 'resources' | 'editor' | 'settings';

export type WorkspaceThemeMode = 'light' | 'dark' | 'auto';

export type WorkspaceResolvedTheme = 'light' | 'dark';

export interface WorkspaceEntryCard {
  key: 'ai-studio' | 'start-design';
  title: string;
  description: string;
  meta: string;
  accent: 'orange' | 'soft';
}

export interface WorkspaceTaskCard {
  key: 'ai-studio' | 'start-design';
  title: string;
  scenario: string;
  description: string;
  accent: 'lilac' | 'blue' | 'orange' | 'slate';
}

export interface TemplatePreviewItem {
  id: string;
  title: string;
  subtitle: string;
  tag: string;
  palette: string;
  aspectRatio: string;
  tone?: 'warm' | 'cool' | 'soft';
}

export interface ResourceCategory {
  id: string;
  label: string;
  count: number;
}

export interface ResourcePrimaryCategory {
  id: string;
  label: string;
}

export interface ResourceFilterOption {
  id: string;
  label: string;
}

export interface ResourceGalleryItem {
  id: string;
  title: string;
  subtitle: string;
  tag: string;
  palette: string;
  aspectRatio: string;
  tone?: 'warm' | 'cool' | 'soft';
  image?: GalleryCardImage;
}

export interface GalleryCardItem {
  id: string;
  title: string;
  subtitle: string;
  tag: string;
  palette: string;
  aspectRatio: string;
  tone?: 'warm' | 'cool' | 'soft';
  image?: GalleryCardImage;
}

export type GalleryCardImage =
  | {
      kind: 'remote-template-preview';
      remoteDirPath: string;
      previewPath: string;
    }
  | {
      kind: 'remote-logo-preview';
      relativePath: string;
    }
  | {
      kind: 'local-design-preview';
      previewRelativePath: string;
    };

export interface RecentDesignSummary {
  documentId: string;
  name: string;
  updatedAt: string;
  boardCount: number;
  assetCount: number;
  openedAt: string;
  folderName?: string;
  previewRelativePath?: string;
}

export interface DesignProjectSummary {
  folderName: string;
  documentId: string;
  name: string;
  updatedAt: string;
  boardCount: number;
  assetCount: number;
  previewRelativePath?: string;
  documentRelativePath: string;
  absolutePath?: string;
}

export interface WorkspaceNavItem {
  key: WorkspacePageKey | 'ai-studio';
  label: string;
  icon: LucideIcon;
}
