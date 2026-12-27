import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useDroppable } from "@dnd-kit/core";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  ChevronDown,
  ChevronRight,
  GripVertical,
  Loader2,
  MoreHorizontal,
  Pencil,
  Play,
  Square,
  Trash2,
} from "lucide-react";
import { cn, getErrorMessage } from "@/lib/utils";
import { useTranslation } from "@/contexts/LocaleContext";
import type { ServerGroup } from "@moor/types";
import type { SelectionState } from "@/lib/server-groups";

export const GROUP_ORDER_PREFIX = "group-order:";

interface ServerGroupSectionProps {
  id: string;
  name: string;
  isUngrouped: boolean;
  count: number;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onRename: (name: string) => Promise<void>;
  onDelete: () => Promise<void>;
  onStartAll?: () => Promise<void> | void;
  onStopAll?: () => Promise<void> | void;
  startAllDisabled?: boolean;
  stopAllDisabled?: boolean;
  selectionState?: SelectionState;
  selectionDisabled?: boolean;
  onToggleSelectAll?: (selected: boolean) => void;
  isDropTarget?: boolean;
  isGroupDragTarget?: boolean;
  children: ReactNode;
}

/**
 * 整个分区的可落点区域:作为跨组拖拽的目标。
 * droppableId 形如 `group:<id>`(具名组)或 `group:__ungrouped__`。
 *
 * `GroupDropArea` 包裹整段分区(分区头 + 内容/空态/折叠态),其矩形覆盖整个分区,
 * 由外层自定义碰撞检测在光标进入该矩形(且不在任何 server sortable 上)时命中,
 * 实现稳定的跨组移动。
 */
function GroupDropArea({
  droppableId,
  highlighted,
  hint,
  children,
}: {
  droppableId: string;
  highlighted: boolean;
  hint: string;
  children: ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: droppableId });
  const active = highlighted || isOver;
  return (
    <div
      ref={setNodeRef}
      data-drop-target={active ? "true" : undefined}
      className={cn(
        "rounded-lg transition-colors",
        active ? "bg-cursor-orange/[0.04] ring-1 ring-cursor-orange/30" : "bg-transparent",
      )}
    >
      {active && (
        <div
          role="status"
          className="mb-1 flex items-center gap-2 rounded-md border border-cursor-orange/30 bg-cursor-orange/10 px-3 py-1.5 font-body text-xs text-cursor-dark"
        >
          {hint}
        </div>
      )}
      {children}
    </div>
  );
}

export function ServerGroupSection({
  id,
  name,
  isUngrouped,
  count,
  collapsed,
  onToggleCollapse,
  onRename,
  onDelete,
  onStartAll,
  onStopAll,
  startAllDisabled = false,
  stopAllDisabled = false,
  selectionState = "none",
  selectionDisabled = false,
  onToggleSelectAll,
  isDropTarget = false,
  isGroupDragTarget = false,
  children,
}: ServerGroupSectionProps) {
  const { t, text } = useTranslation();
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameValue, setRenameValue] = useState(name);
  const [renameBusy, setRenameBusy] = useState(false);
  const [renameError, setRenameError] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [startAllBusy, setStartAllBusy] = useState(false);
  const [stopAllBusy, setStopAllBusy] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const {
    attributes: groupAttributes,
    listeners: groupListeners,
    setNodeRef: setSortableRef,
    transform: groupTransform,
    transition: groupTransition,
    isDragging: isGroupDragging,
  } = useSortable({ id: `${GROUP_ORDER_PREFIX}${id}`, disabled: isUngrouped });

  const dragGroupLabel = t("Drag to reorder {name}", { name });

  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen]);

  const startRename = () => {
    setMenuOpen(false);
    setRenameValue(name);
    setRenameError(null);
    setRenameOpen(true);
  };

  const confirmRename = async () => {
    if (!renameValue.trim() || renameValue.trim() === name) {
      setRenameOpen(false);
      return;
    }
    setRenameBusy(true);
    setRenameError(null);
    try {
      await onRename(renameValue.trim());
      setRenameOpen(false);
    } catch (err) {
      setRenameError(text(getErrorMessage(err, t("Unable to rename group"))));
    } finally {
      setRenameBusy(false);
    }
  };

  const confirmDelete = async () => {
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await onDelete();
      setDeleteOpen(false);
    } catch (err) {
      setDeleteError(text(getErrorMessage(err, t("Unable to delete group"))));
    } finally {
      setDeleteBusy(false);
    }
  };

  const handleStartAll = async () => {
    if (!onStartAll) return;
    setStartAllBusy(true);
    try {
      await onStartAll();
    } finally {
      setStartAllBusy(false);
    }
  };

  const handleStopAll = async () => {
    if (!onStopAll) return;
    setStopAllBusy(true);
    try {
      await onStopAll();
    } finally {
      setStopAllBusy(false);
    }
  };

  const handleCollapseKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onToggleCollapse();
    }
  };

  const selectAllChecked =
    selectionState === "all" ? true : selectionState === "some" ? "indeterminate" : false;

  return (
    <section
      ref={setSortableRef}
      style={{
        transform: CSS.Transform.toString(groupTransform),
        transition: groupTransition,
        zIndex: isGroupDragging ? 10 : undefined,
      }}
      className={cn("space-y-2", isGroupDragging && "relative opacity-70")}
      data-group-id={id}
      data-group-dragging={isGroupDragging ? "true" : undefined}
    >
      <GroupDropArea
        droppableId={`group:${id}`}
        highlighted={isDropTarget}
        hint={t("Release to move to “{name}”", { name })}
      >
        <div
          data-group-header={id}
          data-group-drag-target={isGroupDragTarget ? "true" : undefined}
          className={cn(
            "flex items-center gap-1.5 rounded-lg border border-[var(--fg-08)] bg-surface-200/40 px-2 py-2 select-none",
            isGroupDragTarget && "border-cursor-orange/40 ring-1 ring-cursor-orange/30",
          )}
        >
          {!isUngrouped && (
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 shrink-0 cursor-grab text-[var(--fg-35)] hover:text-cursor-dark active:cursor-grabbing"
              title={dragGroupLabel}
              aria-label={dragGroupLabel}
              {...groupAttributes}
              {...groupListeners}
            >
              <GripVertical className="h-4 w-4" />
            </Button>
          )}
          <span
            className="flex shrink-0 items-center"
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => event.stopPropagation()}
          >
            <Checkbox
              checked={selectAllChecked}
              disabled={selectionDisabled}
              onCheckedChange={(checked) => onToggleSelectAll?.(checked === true)}
              aria-label={t("Select all servers in {name}", { name })}
            />
          </span>
          <div
            role="button"
            tabIndex={0}
            onClick={onToggleCollapse}
            onKeyDown={handleCollapseKeyDown}
            aria-expanded={!collapsed}
            aria-label={t(collapsed ? "Expand {name}" : "Collapse {name}", { name })}
            className="flex min-w-0 flex-1 cursor-pointer items-center gap-2"
          >
            <span className="shrink-0 text-[var(--fg-40)]" aria-hidden="true">
              {collapsed ? (
                <ChevronRight className="h-4 w-4" />
              ) : (
                <ChevronDown className="h-4 w-4" />
              )}
            </span>
            <span className="font-headline text-sm font-medium text-cursor-dark truncate">
              {name}
            </span>
            <span className="text-xs text-[var(--fg-40)] tabular-nums">{count}</span>
          </div>

          {!isUngrouped && (
            <div className="ml-auto flex shrink-0 items-center gap-1">
              {onStartAll && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-[var(--fg-45)] hover:text-success-muted hover:bg-success-muted/10"
                  disabled={startAllBusy || startAllDisabled}
                  onClick={() => void handleStartAll()}
                  title={t("Start all servers in {name}", { name })}
                  aria-label={t("Start all servers in {name}", { name })}
                >
                  {startAllBusy ? (
                    <Loader2 className="h-[18px] w-[18px] animate-spin" />
                  ) : (
                    <Play className="h-[18px] w-[18px]" />
                  )}
                </Button>
              )}
              {onStopAll && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-[var(--fg-45)] hover:text-error-warm hover:bg-error-warm/10"
                  disabled={stopAllBusy || stopAllDisabled}
                  onClick={() => void handleStopAll()}
                  title={t("Stop all servers in {name}", { name })}
                  aria-label={t("Stop all servers in {name}", { name })}
                >
                  {stopAllBusy ? (
                    <Loader2 className="h-[18px] w-[18px] animate-spin" />
                  ) : (
                    <Square className="h-[18px] w-[18px]" />
                  )}
                </Button>
              )}
              <div className="relative" ref={menuRef}>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8"
                  aria-label={t("More actions for {name}", { name })}
                  title={t("More actions for {name}", { name })}
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  onClick={() => setMenuOpen((open) => !open)}
                >
                  <MoreHorizontal className="h-[18px] w-[18px]" />
                </Button>
                {menuOpen && (
                  <div
                    role="menu"
                    aria-label={t("Group actions for {name}", { name })}
                    className="absolute right-0 top-full z-30 mt-1 min-w-[140px] rounded-lg border border-[var(--fg-10)] bg-surface-100 p-1 shadow-lg"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left font-body text-xs text-cursor-dark hover:bg-[var(--fg-06)]"
                      onClick={startRename}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      {t("Rename")}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left font-body text-xs text-error-warm hover:bg-error-warm/10"
                      onClick={() => {
                        setMenuOpen(false);
                        setDeleteError(null);
                        setDeleteOpen(true);
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      {t("Delete")}
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {collapsed ? (
          count === 0 ? (
            <p className="mt-2 px-3 py-2 font-body text-xs text-[var(--fg-35)]">
              {t("Empty group — drag a server here.")}
            </p>
          ) : null
        ) : (
          <div className="mt-2 pl-1">{children}</div>
        )}
      </GroupDropArea>

      {/* Rename dialog */}
      <AlertDialog open={renameOpen} onOpenChange={setRenameOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("Rename group")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("Enter a new name for “{name}”.", { name })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Input
            value={renameValue}
            onChange={(e) => setRenameValue(e.target.value)}
            autoFocus
            onKeyDown={(e) => {
              if (e.key === "Enter") void confirmRename();
            }}
            aria-label={t("Group name")}
          />
          {renameError && (
            <p role="alert" className="font-body text-xs text-error-warm">
              {renameError}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={renameBusy}>{t("Cancel")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={renameBusy || !renameValue.trim()}
              onClick={(e) => {
                e.preventDefault();
                void confirmRename();
              }}
            >
              {renameBusy ? t("Saving...") : t("Save")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete dialog */}
      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("Delete group")}</AlertDialogTitle>
            <AlertDialogDescription>
              {count === 1
                ? t(
                    "Delete “{name}”? Its {count} server will move to Ungrouped. The servers themselves are not deleted.",
                    { name, count },
                  )
                : t(
                    "Delete “{name}”? Its {count} servers will move to Ungrouped. The servers themselves are not deleted.",
                    { name, count },
                  )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {deleteError && (
            <p role="alert" className="font-body text-xs text-error-warm">
              {deleteError}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteBusy}>{t("Cancel")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleteBusy}
              className="bg-error-warm text-surface-200 hover:bg-error-warm/90"
              onClick={(e) => {
                e.preventDefault();
                void confirmDelete();
              }}
            >
              {deleteBusy ? t("Deleting...") : t("Delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

export type { ServerGroup };
