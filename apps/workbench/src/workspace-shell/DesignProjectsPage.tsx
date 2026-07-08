import { type PointerEvent, useCallback, useEffect, useRef, useState } from "react";
import {
  FolderOpen,
  Grid2X2,
  List,
  ListChecks,
  Loader2,
  Plus,
  RefreshCw,
  Settings,
  Trash2,
} from "lucide-react";
import { readAppSettings } from "../settings/app-settings-storage";
import { readBlobFileFromStoredDirectory } from "../settings/file-system-provider";
import type { DesignProjectSummary, RecentDesignSummary } from "./workspace-types";

type DesignProjectBusyAction = "new" | "open" | "refresh" | "delete";
type DesignProjectsViewMode = "grid" | "list";

type DesignProjectsPageProps = {
  projects: readonly DesignProjectSummary[];
  recentDesignHistory: readonly RecentDesignSummary[];
  loading: boolean;
  busyAction?: DesignProjectBusyAction;
  searchValue: string;
  onRefresh(): void;
  onCreateBlank(): void;
  onOpenProject(project: DesignProjectSummary): void;
  onDeleteProjects(projects: readonly DesignProjectSummary[]): Promise<void> | void;
  onOpenRecent(summary: RecentDesignSummary): void;
  onOpenSettings(): void;
};

export function DesignProjectsPage({
  projects,
  recentDesignHistory,
  loading,
  busyAction,
  searchValue,
  onRefresh,
  onCreateBlank,
  onOpenProject,
  onDeleteProjects,
  onOpenRecent,
  onOpenSettings,
}: DesignProjectsPageProps) {
  const [viewMode, setViewMode] = useState<DesignProjectsViewMode>("grid");
  const [batchActionsOpen, setBatchActionsOpen] = useState(false);
  const [selectedProjectIds, setSelectedProjectIds] = useState<Set<string>>(() => new Set());
  const [deleteConfirmActive, setDeleteConfirmActive] = useState(false);
  const [timeNow, setTimeNow] = useState(() => Date.now());
  const settings = readAppSettings();
  const hasDesignDirectory = Boolean(
    settings.directories.designFiles.displayPath || settings.storageRoot.displayPath,
  );
  const normalizedQuery = searchValue.trim().toLowerCase();
  const filteredProjects = normalizedQuery
    ? projects.filter((project) =>
        `${project.name} ${project.folderName}`.toLowerCase().includes(normalizedQuery),
      )
    : projects;
  const visibleRecents = [
    ...recentDesignHistory.filter(
      (entry) =>
        !normalizedQuery ||
        `${entry.name} ${entry.folderName ?? ""}`.toLowerCase().includes(normalizedQuery),
    ),
  ]
    .sort((left, right) => timestampOf(right.openedAt) - timestampOf(left.openedAt))
    .slice(0, 5);
  const selectedCount = selectedProjectIds.size;
  const filteredProjectIds = filteredProjects.map(getProjectSelectionId);
  const allFilteredSelected =
    filteredProjectIds.length > 0 && filteredProjectIds.every((id) => selectedProjectIds.has(id));

  useEffect(() => {
    setSelectedProjectIds((current) => {
      const availableIds = new Set(projects.map(getProjectSelectionId));
      const next = new Set([...current].filter((id) => availableIds.has(id)));
      return next.size === current.size ? current : next;
    });
  }, [projects]);

  useEffect(() => {
    setDeleteConfirmActive(false);
  }, [selectedProjectIds]);

  useEffect(() => {
    const timer = window.setInterval(() => setTimeNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const toggleProjectSelection = (project: DesignProjectSummary) => {
    const id = getProjectSelectionId(project);
    setSelectedProjectIds((current) => {
      const next = new Set(current);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const clearSelection = useCallback(() => {
    setSelectedProjectIds(new Set());
  }, []);

  const closeBatchActions = useCallback(() => {
    setBatchActionsOpen(false);
    clearSelection();
    setDeleteConfirmActive(false);
  }, [clearSelection]);

  useEffect(() => {
    if (!batchActionsOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      closeBatchActions();
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [batchActionsOpen, closeBatchActions]);

  const handlePagePointerDown = (event: PointerEvent<HTMLElement>) => {
    if (!batchActionsOpen || event.button !== 0) return;
    if (!(event.target instanceof Element)) return;

    const interactiveArea = event.target.closest(
      [
        "button",
        "a",
        "input",
        "textarea",
        "select",
        "[role='button']",
        ".gtw-design-batch-bar",
        ".gtw-design-section-tools",
        ".gtw-design-project-card",
        ".gtw-design-project-row",
        ".gtw-design-directory-warning",
        ".gtw-design-project-empty",
      ].join(","),
    );
    if (interactiveArea) return;

    closeBatchActions();
  };

  const handleDeleteSelectedProjects = async () => {
    if (selectedCount === 0) return;
    if (!deleteConfirmActive) {
      setDeleteConfirmActive(true);
      return;
    }
    const selectedProjects = projects.filter((project) =>
      selectedProjectIds.has(getProjectSelectionId(project)),
    );
    await onDeleteProjects(selectedProjects);
    clearSelection();
    setDeleteConfirmActive(false);
  };

  return (
    <section
      className="gtw-design-projects-page"
      aria-label="设计项目首页"
      onPointerDown={handlePagePointerDown}
    >
      <div className="gtw-design-projects-hero">
        <div className="gtw-design-projects-heading">
          <h1>设计项目</h1>
        </div>
        <div className="gtw-design-projects-actions" aria-label="设计项目操作">
          <button
            type="button"
            className="gtw-design-action gtw-design-action--primary"
            onClick={onCreateBlank}
            disabled={Boolean(busyAction)}
          >
            {busyAction === "new" ? <Loader2 size={16} /> : <Plus size={16} />}
            <span>新建空画板</span>
          </button>
          <button type="button" className="gtw-design-action" onClick={onOpenSettings}>
            <Settings size={16} />
            <span>设置目录</span>
          </button>
        </div>
      </div>

      {!hasDesignDirectory ? (
        <div className="gtw-design-directory-warning">
          <div>
            <strong>当前还没有设置设计目录</strong>
            <p>到全局设置里选择搞图鸭工作目录后，这里会读取真实设计文件。</p>
          </div>
          <button type="button" className="gtw-design-action" onClick={onOpenSettings}>
            <Settings size={16} />
            <span>设置目录</span>
          </button>
        </div>
      ) : null}

      <section className="gtw-design-project-section" aria-label="设计项目">
        <div className="gtw-design-section-head gtw-design-section-head--actions-only">
          <div className="gtw-design-section-tools" aria-label="项目列表操作">
            <button
              type="button"
              className={`gtw-design-batch-toggle${batchActionsOpen ? " is-active" : ""}`}
              onClick={() => (batchActionsOpen ? closeBatchActions() : setBatchActionsOpen(true))}
              disabled={filteredProjects.length === 0 || Boolean(busyAction)}
              aria-expanded={batchActionsOpen}
            >
              <ListChecks size={15} />
              <span>批量操作</span>
            </button>
            <div className="gtw-design-view-toggle" aria-label="切换项目视图">
              <button
                type="button"
                className={viewMode === "grid" ? "is-active" : ""}
                onClick={() => setViewMode("grid")}
                aria-pressed={viewMode === "grid"}
                title="网格视图"
              >
                <Grid2X2 size={15} />
              </button>
              <button
                type="button"
                className={viewMode === "list" ? "is-active" : ""}
                onClick={() => setViewMode("list")}
                aria-pressed={viewMode === "list"}
                title="列表视图"
              >
                <List size={15} />
              </button>
            </div>
            <button
              type="button"
              className="gtw-design-refresh"
              onClick={onRefresh}
              disabled={loading || Boolean(busyAction)}
            >
              {loading || busyAction === "refresh" ? (
                <Loader2 size={15} />
              ) : (
                <RefreshCw size={15} />
              )}
              <span>刷新</span>
            </button>
          </div>
        </div>

        {batchActionsOpen && filteredProjects.length > 0 ? (
          <div
            className={`gtw-design-batch-bar${selectedCount > 0 ? " gtw-design-batch-bar--active" : ""}`}
          >
            <div className="gtw-design-batch-status">
              <span>
                {selectedCount > 0 ? `已选择 ${selectedCount} 个项目` : "请选择要操作的项目"}
              </span>
            </div>
            <div className="gtw-design-batch-actions">
              <button
                type="button"
                className="gtw-design-light-action"
                onClick={() =>
                  setSelectedProjectIds(
                    allFilteredSelected ? new Set() : new Set(filteredProjectIds),
                  )
                }
                disabled={Boolean(busyAction)}
              >
                {allFilteredSelected ? "取消全选" : "全选"}
              </button>
              <button
                type="button"
                className="gtw-design-danger-action"
                onClick={() => void handleDeleteSelectedProjects()}
                disabled={selectedCount === 0 || Boolean(busyAction)}
              >
                {busyAction === "delete" ? <Loader2 size={14} /> : <Trash2 size={14} />}
                <span>{deleteConfirmActive ? `确认删除 ${selectedCount} 个` : "删除所选"}</span>
              </button>
            </div>
          </div>
        ) : null}

        {loading && projects.length === 0 ? (
          <div className="gtw-design-project-empty">
            <Loader2 size={20} />
            <p>正在读取设计文件...</p>
          </div>
        ) : filteredProjects.length > 0 && viewMode === "grid" ? (
          <div className="gtw-design-project-grid" aria-label="项目网格">
            {filteredProjects.map((project) => (
              <ProjectGridItem
                key={getProjectSelectionId(project)}
                project={project}
                selected={selectedProjectIds.has(getProjectSelectionId(project))}
                disabled={Boolean(busyAction)}
                onOpen={() => onOpenProject(project)}
                onToggleSelection={() => toggleProjectSelection(project)}
                selectionEnabled={batchActionsOpen}
                timeNow={timeNow}
              />
            ))}
          </div>
        ) : filteredProjects.length > 0 ? (
          <div className="gtw-design-project-list" aria-label="项目列表">
            {filteredProjects.map((project) => (
              <ProjectListItem
                key={getProjectSelectionId(project)}
                project={project}
                selected={selectedProjectIds.has(getProjectSelectionId(project))}
                disabled={Boolean(busyAction)}
                onOpen={() => onOpenProject(project)}
                onToggleSelection={() => toggleProjectSelection(project)}
                selectionEnabled={batchActionsOpen}
              />
            ))}
          </div>
        ) : (
          <div className="gtw-design-project-empty">
            <FolderOpen size={24} />
            <h3>{hasDesignDirectory ? "还没有设计文件" : "未连接设计目录"}</h3>
            <p>
              {hasDesignDirectory
                ? "新建空画板并保存到设计目录后，这里会显示真实项目。"
                : "到全局设置里选择搞图鸭工作目录，就能读取设计文件。"}
            </p>
          </div>
        )}
      </section>

      <section className="gtw-design-project-section" aria-label="最近设计项目">
        <div className="gtw-design-section-head">
          <div>
            <h2>最近打开</h2>
          </div>
        </div>
        {visibleRecents.length > 0 ? (
          <div
            className="gtw-design-project-grid gtw-design-project-grid--recent"
            aria-label="最近打开项目"
          >
            {visibleRecents.map((summary) => (
              <RecentProjectCard
                key={`${summary.documentId}:${summary.openedAt}`}
                summary={summary}
                disabled={Boolean(busyAction)}
                onOpen={() => onOpenRecent(summary)}
              />
            ))}
          </div>
        ) : (
          <div className="gtw-design-project-empty gtw-design-project-empty--compact">
            <p>最近打开的项目会出现在这里。</p>
          </div>
        )}
      </section>
    </section>
  );
}

function ProjectGridItem({
  project,
  selected,
  disabled,
  onOpen,
  onToggleSelection,
  selectionEnabled,
  timeNow,
}: {
  project: DesignProjectSummary;
  selected: boolean;
  disabled: boolean;
  onOpen(): void;
  onToggleSelection(): void;
  selectionEnabled: boolean;
  timeNow: number;
}) {
  return (
    <div className={`gtw-design-project-card${selected && selectionEnabled ? " is-selected" : ""}`}>
      {selectionEnabled ? (
        <button
          type="button"
          className="gtw-design-project-select"
          aria-label={selected ? `取消选择 ${project.name}` : `选择 ${project.name}`}
          aria-pressed={selected}
          onClick={onToggleSelection}
          disabled={disabled}
        >
          <span aria-hidden="true" />
        </button>
      ) : null}
      <button
        type="button"
        className="gtw-design-project-open"
        onClick={selectionEnabled ? onToggleSelection : onOpen}
        disabled={disabled}
      >
        <ProjectPreview
          folderName={project.folderName}
          previewRelativePath={project.previewRelativePath}
        />
        <div className="gtw-design-project-card-copy">
          <strong>{project.name}</strong>
          <span>{formatEditedTime(project.updatedAt, timeNow)}</span>
        </div>
      </button>
    </div>
  );
}

function ProjectListItem({
  project,
  selected,
  disabled,
  onOpen,
  onToggleSelection,
  selectionEnabled,
}: {
  project: DesignProjectSummary;
  selected: boolean;
  disabled: boolean;
  onOpen(): void;
  onToggleSelection(): void;
  selectionEnabled: boolean;
}) {
  return (
    <div className={`gtw-design-project-row${selected && selectionEnabled ? " is-selected" : ""}`}>
      {selectionEnabled ? (
        <button
          type="button"
          className="gtw-design-project-select"
          aria-label={selected ? `取消选择 ${project.name}` : `选择 ${project.name}`}
          aria-pressed={selected}
          onClick={onToggleSelection}
          disabled={disabled}
        >
          <span aria-hidden="true" />
        </button>
      ) : null}
      <button
        type="button"
        className="gtw-design-project-row-open"
        onClick={selectionEnabled ? onToggleSelection : onOpen}
        disabled={disabled}
      >
        <ProjectPreview
          folderName={project.folderName}
          previewRelativePath={project.previewRelativePath}
          compact
        />
        <span className="gtw-design-project-row-main">
          <strong>{project.name}</strong>
          <small>{project.folderName}</small>
        </span>
        <span>{formatDateTime(project.updatedAt)}</span>
        <span>文件</span>
      </button>
    </div>
  );
}

function RecentProjectCard({
  summary,
  disabled,
  onOpen,
}: {
  summary: RecentDesignSummary;
  disabled: boolean;
  onOpen(): void;
}) {
  return (
    <div className="gtw-design-project-card">
      <button
        type="button"
        className="gtw-design-project-open"
        onClick={onOpen}
        disabled={disabled}
      >
        <ProjectPreview
          folderName={summary.folderName}
          previewRelativePath={summary.previewRelativePath}
        />
        <div className="gtw-design-project-card-copy">
          <strong>{summary.name}</strong>
          <span>{formatRecentMeta(summary)}</span>
        </div>
      </button>
    </div>
  );
}

function ProjectPreview({
  folderName,
  previewRelativePath,
  compact = false,
}: {
  folderName?: string;
  previewRelativePath?: string;
  compact?: boolean;
}) {
  const [imageUrl, setImageUrl] = useState<string>();
  const objectUrlRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = undefined;
    }
    if (!previewRelativePath) {
      setImageUrl(undefined);
      return;
    }

    let cancelled = false;
    const loadPreview = async () => {
      try {
        const blob = await readBlobFileFromStoredDirectory("designFiles", previewRelativePath);
        if (!blob || cancelled) return;
        const objectUrl = URL.createObjectURL(blob);
        objectUrlRef.current = objectUrl;
        setImageUrl(objectUrl);
      } catch {
        if (!cancelled) setImageUrl(undefined);
      }
    };

    void loadPreview();
    return () => {
      cancelled = true;
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = undefined;
      }
    };
  }, [folderName, previewRelativePath]);

  return (
    <div
      className={`gtw-design-project-preview${compact ? " gtw-design-project-preview--compact" : ""}${imageUrl ? " gtw-design-project-preview--image" : ""}`}
      aria-hidden="true"
    >
      {imageUrl ? <img src={imageUrl} alt="" loading="lazy" /> : null}
    </div>
  );
}

function getProjectSelectionId(project: DesignProjectSummary) {
  return project.documentRelativePath;
}

function formatRecentMeta(summary: RecentDesignSummary) {
  return `${formatDateTime(summary.openedAt)} · ${summary.boardCount} 个画板`;
}

function formatDateTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "刚刚";
  return `${date.getFullYear()}-${`${date.getMonth() + 1}`.padStart(2, "0")}-${`${date.getDate()}`.padStart(2, "0")} ${`${date.getHours()}`.padStart(2, "0")}:${`${date.getMinutes()}`.padStart(2, "0")}`;
}

function formatEditedTime(value: string, now: number) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "刚刚编辑";
  const diffMs = now - date.getTime();
  if (diffMs < 60_000) return "刚刚编辑";
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;
  const month = 30 * day;
  const year = 365 * day;
  if (diffMs < hour) return `${Math.floor(diffMs / minute)} 分钟前编辑`;
  if (diffMs < day) return `${Math.floor(diffMs / hour)} 小时前编辑`;
  if (diffMs < month) return `${Math.floor(diffMs / day)} 天前编辑`;
  if (diffMs < year) return `${Math.floor(diffMs / month)} 个月前编辑`;
  return `${Math.floor(diffMs / year)} 年前编辑`;
}

function timestampOf(value: string) {
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? 0 : time;
}
