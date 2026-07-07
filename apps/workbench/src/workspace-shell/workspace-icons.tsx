import {
  ArrowRight,
  Bell,
  FolderClosed,
  LayoutDashboard,
  PanelLeftClose,
  PanelLeftOpen,
  PencilRuler,
  Play,
  Search,
  Settings,
  Sparkles,
  type LucideProps,
} from 'lucide-react';

export type WorkspaceIconProps = LucideProps;

export const WorkspaceHomeIcon = LayoutDashboard;
export const WorkspaceAiStudioIcon = Sparkles;
export const WorkspaceResourcesIcon = FolderClosed;
export const WorkspaceEditorIcon = PencilRuler;
export const WorkspaceMessagesIcon = Bell;
export const WorkspaceSettingsIcon = Settings;
export const WorkspaceSearchIcon = Search;
export const WorkspacePlayIcon = Play;
export const WorkspaceArrowRightIcon = ArrowRight;
export const WorkspaceSidebarCollapseIcon = PanelLeftClose;
export const WorkspaceSidebarExpandIcon = PanelLeftOpen;
