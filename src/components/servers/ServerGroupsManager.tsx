import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import {
  closestCenter,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragMoveEvent,
  type DragOverEvent,
  type DragStartEvent,
  type DropAnimation,
} from "@dnd-kit/core";
import { SortableContext, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Button } from "@/components/ui/button";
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
import { ArrowDown, ArrowUp, Plus, Pencil, Trash2, X } from "lucide-react";
import { cn, getErrorMessage } from "@/lib/utils";
import { useTranslation } from "@/contexts/LocaleContext";
import { UNGROUPED_ID } from "@/hooks/useServerGroups";
import {
  getMovedServerOrder,
  getReorderedGroups,
  type DropEdge,
  type ServerDropTarget,
} from "@/lib/server-groups";
import type { Server, ServerGroup } from "@moor/types";

interface ServerGroupsManagerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  groups: ServerGroup[];
  servers: Server[];
  onCreateGroup: (name: string) => Promise<void>;
  onRenameGroup: (id: string, name: string) => Promise<void>;
  onDeleteGroup: (id: string) => Promise<void>;
  onReorderGroups: (next: ServerGroup[]) => Promise<void>;
  onAssignGroup: (serverId: string, groupId: string | null) => Promise<void>;
  onReorderServers: (next: Server[]) => Promise<void>;
}

const GROUP_DRAG_PREFIX = "group-drag:";
const GROUP_DROP_PREFIX = "group:";

// 拖拽时只用插入线提示落点，不使用 sortable 位移，避免跨组时列表跳动。
const insertionOnlyStrategy = () => null;

// 松手时在当前位置淡出，而不是飞回起点。
const dragDropAnimation: DropAnimation = {
  duration: 150,
  easing: "cubic-bezier(0.2, 0, 0, 1)",
  keyframes: ({ transform }) => {
    const base = CSS.Transform.toString(transform.initial) ?? "translate3d(0, 0, 0)";
    return [
      { opacity: 1, transform: base },
      { opacity: 0, transform: `${base} scale(0.97)` },
    ];
  },
};

function getPointerPoint(
  event: DragMoveEvent | DragOverEvent | DragEndEvent,
): { x: number; y: number } | null {
  const activator = event.activatorEvent;
  if (activator && "clientX" in activator && "clientY" in activator) {
    const source = activator as { clientX: number; clientY: number };
    return { x: source.clientX + event.delta.x, y: source.clientY + event.delta.y };
  }
  return null;
}

// 优先用当前指针位置判断落点边，避免祖先容器 transform 导致 active rect 偏移。
function getServerDropEdge(
  event: DragMoveEvent | DragOverEvent | DragEndEvent,
  overId: string,
): DropEdge {
  if (String(event.over?.id ?? "") !== overId) return "after";
  const overRect = event.over?.rect;
  if (!overRect) return "after";
  const pointer = getPointerPoint(event);
  if (pointer) {
    return pointer.x < overRect.left + overRect.width / 2 ? "before" : "after";
  }
  const activeRect = event.active.rect?.current?.translated;
  if (!activeRect) return "after";
  return activeRect.left + activeRect.width / 2 < overRect.left + overRect.width / 2
    ? "before"
    : "after";
}

function getGroupDropEdge(
  event: DragMoveEvent | DragOverEvent | DragEndEvent,
  overId: string,
): DropEdge {
  if (String(event.over?.id ?? "") !== overId) return "after";
  const overRect = event.over?.rect;
  if (!overRect) return "after";
  const pointer = getPointerPoint(event);
  if (pointer) {
    return pointer.y < overRect.top + overRect.height / 2 ? "before" : "after";
  }
  const activeRect = event.active.rect?.current?.translated;
  if (!activeRect) return "after";
  return activeRect.top + activeRect.height / 2 < overRect.top + overRect.height / 2
    ? "before"
    : "after";
}

function getReorderedGroupsByDrop(
  groups: ServerGroup[],
  activeId: string,
  overId: string,
  edge: DropEdge,
): ServerGroup[] {
  const active = groups.find((group) => group.id === activeId);
  if (!active || activeId === overId) return groups;
  const withoutActive = groups.filter((group) => group.id !== activeId);
  const overIndex = withoutActive.findIndex((group) => group.id === overId);
  if (overIndex < 0) return groups;
  const insertIndex = overIndex + (edge === "after" ? 1 : 0);
  const next = [
    ...withoutActive.slice(0, insertIndex),
    active,
    ...withoutActive.slice(insertIndex),
  ];
  return next.every((group, index) => group.id === groups[index]?.id) ? groups : next;
}

// 管理器内同时支持拖拽排序分组与服务器：
// - 分组拖拽只命中其他具名分组的 bucket，按指针所在卡片优先。
// - 服务器拖拽优先命中指针所在的服务器标签，其次才是分组 bucket。
const managerCollision: CollisionDetection = (args) => {
  const activeId = String(args.active.id);
  const { droppableContainers, droppableRects, pointerCoordinates } = args;
  const toCollisions = (collisions: { id: string; value: number }[]) =>
    collisions.map((collision) => ({
      id: collision.id,
      data: {
        droppableContainer: droppableContainers.find((d) => d.id === collision.id),
        value: collision.value,
      },
    }));

  if (activeId.startsWith(GROUP_DRAG_PREFIX)) {
    const draggedGroupId = activeId.slice(GROUP_DRAG_PREFIX.length);
    const activeRect = args.collisionRect;
    const point = pointerCoordinates ?? {
      x: (activeRect.left + activeRect.right) / 2,
      y: (activeRect.top + activeRect.bottom) / 2,
    };
    const candidates: { id: string; value: number }[] = [];
    for (const container of droppableContainers) {
      const id = String(container.id);
      if (!id.startsWith(GROUP_DROP_PREFIX)) continue;
      const targetId = id.slice(GROUP_DROP_PREFIX.length);
      if (targetId === UNGROUPED_ID || targetId === draggedGroupId) continue;
      const rect = droppableRects.get(container.id);
      if (!rect) continue;
      const cx = (rect.left + rect.right) / 2;
      const cy = (rect.top + rect.bottom) / 2;
      const inside =
        point.x >= rect.left &&
        point.x <= rect.right &&
        point.y >= rect.top &&
        point.y <= rect.bottom;
      candidates.push({
        id,
        value: (inside ? 0 : 100000) + Math.hypot(point.x - cx, point.y - cy),
      });
    }
    return toCollisions(candidates.sort((a, b) => a.value - b.value));
  }

  if (!pointerCoordinates) {
    return closestCenter(args);
  }

  const inRect = (rect: { top: number; bottom: number; left: number; right: number }) =>
    pointerCoordinates.y >= rect.top &&
    pointerCoordinates.y <= rect.bottom &&
    pointerCoordinates.x >= rect.left &&
    pointerCoordinates.x <= rect.right;

  const serverCollisions: { id: string; value: number }[] = [];
  const groupCollisions: { id: string; value: number }[] = [];
  for (const container of droppableContainers) {
    const id = String(container.id);
    const rect = droppableRects.get(container.id);
    if (!rect || !inRect(rect)) continue;
    const cx = (rect.left + rect.right) / 2;
    const cy = (rect.top + rect.bottom) / 2;
    const value = Math.hypot(pointerCoordinates.x - cx, pointerCoordinates.y - cy);
    if (id.startsWith(GROUP_DROP_PREFIX)) {
      groupCollisions.push({ id, value });
    } else {
      serverCollisions.push({ id, value });
    }
  }
  if (serverCollisions.length > 0) {
    return toCollisions(serverCollisions.sort((a, b) => a.value - b.value));
  }
  if (groupCollisions.length > 0) {
    return toCollisions(groupCollisions.sort((a, b) => a.value - b.value));
  }
  return closestCenter(args);
};

/**
 * 按分组归类 server。Ungrouped 用 UNGROUPED_ID 作为 key。
 */
function partitionServers(servers: Server[]): Map<string, Server[]> {
  const map = new Map<string, Server[]>();
  for (const s of servers) {
    const key = s.groupId ?? UNGROUPED_ID;
    const list = map.get(key) ?? [];
    list.push(s);
    map.set(key, list);
  }
  return map;
}

function GroupDropLine({ edge }: { edge: DropEdge }) {
  return (
    <span
      aria-hidden="true"
      data-testid="group-drop-indicator"
      data-group-drop-edge={edge}
      className={cn(
        "pointer-events-none absolute left-0 right-0 z-30 flex h-1 items-center",
        edge === "before" ? "-top-1.5" : "-bottom-1.5",
      )}
    >
      <span className="h-1 w-full rounded-full bg-cursor-orange shadow-[0_0_0_3px_rgba(217,119,87,0.14)]" />
      <span className="absolute -left-1.5 h-2.5 w-2.5 rounded-full bg-cursor-orange ring-2 ring-surface-100" />
    </span>
  );
}

/**
 * 一个分组区域:列出组内 server,并作为 droppable 落点。
 * droppableId 形如 `group:<id>`(具名组)或 `group:__ungrouped__`。
 */
function GroupBucket({
  droppableId,
  name,
  count,
  isUngrouped,
  canMoveUp,
  canMoveDown,
  onMoveUp,
  onMoveDown,
  onRename,
  onDelete,
  isDropTarget = false,
  groupDropEdge = null,
  isGroupDragging = false,
  headerRef,
  onHeaderPointerDown,
  headerDragTitle,
  children,
}: {
  droppableId: string;
  name: string;
  count: number;
  isUngrouped: boolean;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  onRename?: () => void;
  onDelete?: () => void;
  isDropTarget?: boolean;
  groupDropEdge?: DropEdge | null;
  isGroupDragging?: boolean;
  headerRef?: (node: HTMLDivElement | null) => void;
  onHeaderPointerDown?: (event: ReactPointerEvent<HTMLDivElement>) => void;
  headerDragTitle?: string;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const { setNodeRef, isOver } = useDroppable({ id: droppableId });
  const moveUpLabel = t("Move {name} up", { name });
  const moveDownLabel = t("Move {name} down", { name });
  const renameLabel = t("Rename {name}", { name });
  const deleteLabel = t("Delete {name}", { name });
  const highlighted = isDropTarget || (isOver && !groupDropEdge && !isGroupDragging);
  return (
    <div
      ref={setNodeRef}
      data-drop-target={isDropTarget ? "true" : undefined}
      className={cn(
        "relative flex flex-col rounded-lg border transition-colors",
        isGroupDragging && "opacity-40",
        highlighted
          ? "border-cursor-orange/40 bg-cursor-orange/[0.04]"
          : "border-[var(--fg-08)] bg-surface-200/40",
      )}
    >
      {groupDropEdge === "before" && <GroupDropLine edge="before" />}
      {groupDropEdge === "after" && <GroupDropLine edge="after" />}
      <div
        ref={headerRef}
        onPointerDown={onHeaderPointerDown}
        className={cn(
          "flex items-center gap-1 rounded-t-lg px-3 py-2",
          onHeaderPointerDown && "cursor-grab select-none active:cursor-grabbing",
        )}
      >
        <span
          title={headerDragTitle}
          className="font-headline text-sm font-medium text-cursor-dark truncate"
        >
          {name}
        </span>
        <span className="text-xs text-[var(--fg-40)] tabular-nums">{count}</span>
        {!isUngrouped && onMoveUp && onMoveDown && onRename && onDelete ? (
          <div className="ml-auto flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon"
              className="h-9 w-9"
              disabled={!canMoveUp}
              onClick={onMoveUp}
              aria-label={moveUpLabel}
              title={moveUpLabel}
            >
              <ArrowUp className="h-[18px] w-[18px]" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-9 w-9"
              disabled={!canMoveDown}
              onClick={onMoveDown}
              aria-label={moveDownLabel}
              title={moveDownLabel}
            >
              <ArrowDown className="h-[18px] w-[18px]" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-9 w-9"
              onClick={onRename}
              aria-label={renameLabel}
              title={renameLabel}
            >
              <Pencil className="h-[18px] w-[18px]" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-9 w-9 text-[var(--fg-45)] hover:text-error-warm hover:bg-error-warm/10"
              onClick={onDelete}
              aria-label={deleteLabel}
              title={deleteLabel}
            >
              <Trash2 className="h-[18px] w-[18px]" />
            </Button>
          </div>
        ) : null}
      </div>
      <div className="px-2 pb-2 max-h-64 overflow-auto">
        {count === 0 ? (
          <p className="px-1 py-2 font-body text-xs text-[var(--fg-35)]">
            {isDropTarget
              ? t("Release to drop here")
              : isUngrouped
                ? t("No ungrouped servers.")
                : t("Empty — drag a server here.")}
          </p>
        ) : (
          children
        )}
      </div>
    </div>
  );
}

export function ServerGroupsManager({
  open,
  onOpenChange,
  groups,
  servers,
  onCreateGroup,
  onRenameGroup,
  onDeleteGroup,
  onReorderGroups,
  onAssignGroup,
  onReorderServers,
}: ServerGroupsManagerProps) {
  const { t, text } = useTranslation();
  const [createValue, setCreateValue] = useState("");
  const [createBusy, setCreateBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeGroupId, setActiveGroupId] = useState<string | null>(null);
  const [activeServerId, setActiveServerId] = useState<string | null>(null);
  const [overlayWidth, setOverlayWidth] = useState<number | null>(null);
  const [groupDrop, setGroupDrop] = useState<{ groupId: string; edge: DropEdge } | null>(null);
  const [serverDrop, setServerDrop] = useState<ServerDropTarget | null>(null);
  const [dropTargetPartition, setDropTargetPartition] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor),
  );

  const byGroup = useMemo(() => partitionServers(servers), [servers]);

  const resetDragState = useCallback(() => {
    setActiveGroupId(null);
    setActiveServerId(null);
    setOverlayWidth(null);
    setGroupDrop(null);
    setServerDrop(null);
    setDropTargetPartition(null);
  }, []);

  useEffect(() => {
    if (!open) resetDragState();
  }, [open, resetDragState]);

  const activeGroup = activeGroupId
    ? groups.find((group) => group.id === activeGroupId)
    : undefined;
  const activeServer = activeServerId
    ? servers.find((server) => server.id === activeServerId)
    : undefined;
  const activeGroupCount = activeGroup ? (byGroup.get(activeGroup.id)?.length ?? 0) : 0;
  const dropTargetPartitionName = useMemo(() => {
    if (!dropTargetPartition) return null;
    if (dropTargetPartition === UNGROUPED_ID) return t("Ungrouped");
    return groups.find((group) => group.id === dropTargetPartition)?.name ?? null;
  }, [dropTargetPartition, groups, t]);
  const serverOverlayHint = dropTargetPartitionName
    ? t("Release to move to “{name}”", { name: dropTargetPartitionName })
    : serverDrop
      ? t("Release to reposition")
      : null;
  const groupOverlayHint = groupDrop ? t("Release to reposition") : null;

  const handleCreate = async () => {
    const name = createValue.trim();
    if (!name) return;
    setCreateBusy(true);
    setError(null);
    try {
      await onCreateGroup(name);
      setCreateValue("");
    } catch (err) {
      setError(getErrorMessage(err, "Unable to create group"));
    } finally {
      setCreateBusy(false);
    }
  };

  const applyGroupOrder = useCallback(
    (next: ServerGroup[]) => {
      if (next === groups) return;
      void onReorderGroups(next).catch((err) => {
        setError(getErrorMessage(err, "Unable to reorder groups"));
      });
    },
    [groups, onReorderGroups],
  );

  const handleMove = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= groups.length) return;
    const active = groups[index];
    const over = groups[target];
    if (!active || !over) return;
    applyGroupOrder(getReorderedGroups(groups, active.id, over.id));
  };

  const handleDragStart = (event: DragStartEvent) => {
    const activeId = String(event.active.id);
    const initialRect = event.active.rect?.current?.initial;
    setOverlayWidth(initialRect?.width ? Math.round(initialRect.width) : null);
    setGroupDrop(null);
    setServerDrop(null);
    setDropTargetPartition(null);
    setError(null);
    if (activeId.startsWith(GROUP_DRAG_PREFIX)) {
      setActiveGroupId(activeId.slice(GROUP_DRAG_PREFIX.length));
      setActiveServerId(null);
    } else {
      setActiveServerId(activeId);
      setActiveGroupId(null);
    }
  };

  const updateDropState = (event: DragMoveEvent | DragOverEvent) => {
    const draggedId = String(event.active.id);
    const overId = event.over?.id ? String(event.over.id) : null;
    if (!overId) {
      setGroupDrop(null);
      setServerDrop(null);
      setDropTargetPartition(null);
      return;
    }

    if (draggedId.startsWith(GROUP_DRAG_PREFIX)) {
      const draggedGroupId = draggedId.slice(GROUP_DRAG_PREFIX.length);
      setServerDrop(null);
      setDropTargetPartition(null);
      if (!overId.startsWith(GROUP_DROP_PREFIX)) {
        setGroupDrop(null);
        return;
      }
      const overGroupId = overId.slice(GROUP_DROP_PREFIX.length);
      if (overGroupId === UNGROUPED_ID || overGroupId === draggedGroupId) {
        setGroupDrop(null);
        return;
      }
      const edge = getGroupDropEdge(event, overId);
      setGroupDrop((prev) =>
        prev?.groupId === overGroupId && prev.edge === edge ? prev : { groupId: overGroupId, edge },
      );
      return;
    }

    setGroupDrop(null);
    const activeServer = servers.find((server) => server.id === draggedId);
    if (!activeServer) return;
    const activePartitionId = activeServer.groupId ?? UNGROUPED_ID;
    let targetPartition: string | null = null;
    let indicator: ServerDropTarget | null = null;

    if (overId.startsWith(GROUP_DROP_PREFIX)) {
      const overPartitionId = overId.slice(GROUP_DROP_PREFIX.length);
      if (overPartitionId !== activePartitionId) targetPartition = overPartitionId;
    } else if (overId !== draggedId) {
      const overServer = servers.find((server) => server.id === overId);
      if (overServer) {
        const overPartitionId = overServer.groupId ?? UNGROUPED_ID;
        if (overPartitionId !== activePartitionId) targetPartition = overPartitionId;
        indicator = { serverId: overId, edge: getServerDropEdge(event, overId) };
      }
    }

    setDropTargetPartition((prev) => (prev === targetPartition ? prev : targetPartition));
    setServerDrop((prev) =>
      prev?.serverId === indicator?.serverId && prev?.edge === indicator?.edge ? prev : indicator,
    );
  };

  const hasServerOrderChanged = (nextServers: Server[]) =>
    nextServers.some((server, index) => server.id !== servers[index]?.id);

  const handleDragEnd = async (event: DragEndEvent) => {
    const activeId = String(event.active.id);
    const overId = event.over?.id ? String(event.over.id) : null;
    const groupDropAtEnd = groupDrop;
    const serverDropAtEnd = serverDrop;
    resetDragState();
    if (!overId || activeId === overId) return;

    if (activeId.startsWith(GROUP_DRAG_PREFIX)) {
      const draggedGroupId = activeId.slice(GROUP_DRAG_PREFIX.length);
      if (!overId.startsWith(GROUP_DROP_PREFIX)) return;
      const overGroupId = overId.slice(GROUP_DROP_PREFIX.length);
      if (overGroupId === UNGROUPED_ID || overGroupId === draggedGroupId) return;
      const edge =
        groupDropAtEnd?.groupId === overGroupId
          ? groupDropAtEnd.edge
          : getGroupDropEdge(event, overId);
      applyGroupOrder(getReorderedGroupsByDrop(groups, draggedGroupId, overGroupId, edge));
      return;
    }

    const activeServer = servers.find((server) => server.id === activeId);
    if (!activeServer) return;
    const activePartitionId = activeServer.groupId ?? UNGROUPED_ID;

    if (overId.startsWith(GROUP_DROP_PREFIX)) {
      const targetPartitionId = overId.slice(GROUP_DROP_PREFIX.length);
      if (targetPartitionId === activePartitionId) return;
      const targetGroupId = targetPartitionId === UNGROUPED_ID ? null : targetPartitionId;
      const hasOtherTargetServers = servers.some(
        (server) =>
          server.id !== activeId && (server.groupId ?? UNGROUPED_ID) === targetPartitionId,
      );
      const nextServers = hasOtherTargetServers
        ? getMovedServerOrder(servers, activeId, targetGroupId, null)
        : servers;
      try {
        await onAssignGroup(activeId, targetGroupId);
      } catch (err) {
        setError(getErrorMessage(err, "Unable to move server"));
        return;
      }
      if (nextServers !== servers && hasServerOrderChanged(nextServers)) {
        try {
          await onReorderServers(nextServers);
        } catch (err) {
          setError(getErrorMessage(err, "Unable to save server order"));
        }
      }
      return;
    }

    const overServer = servers.find((server) => server.id === overId);
    if (!overServer) return;
    const targetPartitionId = overServer.groupId ?? UNGROUPED_ID;
    const targetGroupId = targetPartitionId === UNGROUPED_ID ? null : targetPartitionId;
    const edge =
      serverDropAtEnd?.serverId === overId
        ? serverDropAtEnd.edge
        : getServerDropEdge(event, overId);
    const overInfo: ServerDropTarget = { serverId: overId, edge };
    const groupChanged = (activeServer.groupId ?? null) !== targetGroupId;
    const nextServers = getMovedServerOrder(servers, activeId, targetGroupId, overInfo);
    if (!groupChanged && nextServers === servers) return;

    if (groupChanged) {
      try {
        await onAssignGroup(activeId, targetGroupId);
      } catch (err) {
        setError(getErrorMessage(err, "Unable to move server"));
        return;
      }
    }
    if (nextServers !== servers && hasServerOrderChanged(nextServers)) {
      try {
        await onReorderServers(nextServers);
      } catch (err) {
        setError(getErrorMessage(err, "Unable to save server order"));
      }
    }
  };

  if (!open) return null;

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent className="max-w-4xl">
        <AlertDialogHeader>
          <div className="flex items-center justify-between">
            <AlertDialogTitle>{t("Manage Groups")}</AlertDialogTitle>
            <Button
              variant="ghost"
              size="icon"
              className="h-9 w-9"
              onClick={() => onOpenChange(false)}
              aria-label={t("Close")}
            >
              <X className="h-5 w-5" />
            </Button>
          </div>
          <AlertDialogDescription>
            {t(
              "Drag a group header to reorder groups. Drag servers to reorder or move them between groups.",
            )}
          </AlertDialogDescription>
        </AlertDialogHeader>

        <div className="space-y-3 max-h-[60vh] overflow-auto">
          {/* Create */}
          <div className="flex items-center gap-2">
            <Input
              value={createValue}
              onChange={(e) => setCreateValue(e.target.value)}
              placeholder={t("New group name")}
              className="h-9"
              aria-label={t("New group name")}
              onKeyDown={(e) => {
                if (e.key === "Enter") void handleCreate();
              }}
              disabled={createBusy}
            />
            <Button
              onClick={() => void handleCreate()}
              disabled={createBusy || !createValue.trim()}
            >
              <Plus className="h-4 w-4 mr-1" /> {t("Add")}
            </Button>
          </div>

          {error && <p className="font-body text-xs text-error-warm">{text(error)}</p>}

          <DndContext
            sensors={sensors}
            collisionDetection={managerCollision}
            onDragStart={handleDragStart}
            onDragOver={updateDropState}
            onDragMove={updateDropState}
            onDragEnd={(event) => void handleDragEnd(event)}
            onDragCancel={resetDragState}
            autoScroll
          >
            {groups.length === 0 ? (
              <p className="py-4 text-center font-body text-sm text-[var(--fg-40)]">
                {t("No groups yet. Create one above to organize your servers.")}
              </p>
            ) : (
              <div className="space-y-2">
                {groups.map((group, index) => (
                  <ManagerGroupRow
                    key={group.id}
                    group={group}
                    servers={byGroup.get(group.id) ?? []}
                    canMoveUp={index > 0}
                    canMoveDown={index < groups.length - 1}
                    onMoveUp={() => handleMove(index, -1)}
                    onMoveDown={() => handleMove(index, 1)}
                    isDropTarget={dropTargetPartition === group.id}
                    groupDropEdge={groupDrop?.groupId === group.id ? groupDrop.edge : null}
                    serverDropIndicator={serverDrop}
                    onRename={async (name) => {
                      try {
                        await onRenameGroup(group.id, name);
                      } catch (err) {
                        setError(getErrorMessage(err, "Unable to rename group"));
                        throw err;
                      }
                    }}
                    onDelete={async () => {
                      try {
                        await onDeleteGroup(group.id);
                      } catch (err) {
                        setError(getErrorMessage(err, "Unable to delete group"));
                        throw err;
                      }
                    }}
                  />
                ))}
              </div>
            )}

            {/* Ungrouped 落点 */}
            <GroupBucket
              droppableId={`${GROUP_DROP_PREFIX}${UNGROUPED_ID}`}
              name={t("Ungrouped")}
              count={byGroup.get(UNGROUPED_ID)?.length ?? 0}
              isUngrouped
              isDropTarget={dropTargetPartition === UNGROUPED_ID}
            >
              <SortableContext
                items={(byGroup.get(UNGROUPED_ID) ?? []).map((server) => server.id)}
                strategy={insertionOnlyStrategy}
              >
                <div
                  className="grid gap-2"
                  style={{
                    gridTemplateColumns:
                      "repeat(auto-fit, minmax(min(100% / 3 - 4px, 140px), 1fr))",
                  }}
                >
                  {(byGroup.get(UNGROUPED_ID) ?? []).map((server) => (
                    <DraggableServerChip
                      key={server.id}
                      server={server}
                      indicator={serverDrop?.serverId === server.id ? serverDrop.edge : null}
                    />
                  ))}
                </div>
              </SortableContext>
            </GroupBucket>

            {createPortal(
              <DragOverlay dropAnimation={dragDropAnimation}>
                {activeGroup ? (
                  <div
                    data-testid="group-drag-overlay"
                    style={{ width: overlayWidth ?? 320 }}
                    className="pointer-events-none cursor-grabbing overflow-hidden rounded-lg border border-cursor-orange/50 bg-surface-100 shadow-[rgba(0,0,0,0.16)_0px_18px_40px] ring-1 ring-cursor-orange/15"
                  >
                    <div className="flex items-center gap-2 px-3 py-2">
                      <span className="font-headline text-sm font-medium text-cursor-dark truncate">
                        {activeGroup.name}
                      </span>
                      <span className="text-xs text-[var(--fg-40)] tabular-nums">
                        {activeGroupCount}
                      </span>
                    </div>
                    {groupOverlayHint && (
                      <div
                        data-testid="group-drag-hint"
                        className="flex items-center gap-1.5 border-t border-cursor-orange/15 bg-cursor-orange/[0.06] px-3 py-1.5 font-body text-xs font-medium text-cursor-orange"
                      >
                        <span
                          aria-hidden="true"
                          className="h-1.5 w-1.5 shrink-0 rounded-full bg-cursor-orange"
                        />
                        {groupOverlayHint}
                      </div>
                    )}
                  </div>
                ) : activeServer ? (
                  <div
                    data-testid="server-drag-overlay"
                    style={{ width: overlayWidth ?? 160 }}
                    className="pointer-events-none cursor-grabbing overflow-hidden rounded-md border border-cursor-orange/50 bg-surface-100 shadow-[rgba(0,0,0,0.16)_0px_12px_28px] ring-1 ring-cursor-orange/15"
                  >
                    <div className="flex items-center gap-2 px-2.5 py-2">
                      <span className="font-body text-xs font-medium text-cursor-dark truncate">
                        {activeServer.name}
                      </span>
                    </div>
                    {serverOverlayHint && (
                      <div
                        data-testid="server-drag-hint"
                        className="flex items-center gap-1.5 border-t border-cursor-orange/15 bg-cursor-orange/[0.06] px-2.5 py-1.5 font-body text-xs font-medium text-cursor-orange"
                      >
                        <span
                          aria-hidden="true"
                          className="h-1.5 w-1.5 shrink-0 rounded-full bg-cursor-orange"
                        />
                        {serverOverlayHint}
                      </div>
                    )}
                  </div>
                ) : null}
              </DragOverlay>,
              document.body,
            )}
          </DndContext>
        </div>

        <AlertDialogFooter>
          <AlertDialogAction onClick={() => onOpenChange(false)}>{t("Done")}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function DraggableServerChip({
  server,
  indicator = null,
}: {
  server: Server;
  indicator?: DropEdge | null;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useSortable({ id: server.id });
  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      data-server-id={server.id}
      data-drop-indicator={indicator ?? undefined}
      className={cn(
        "relative flex min-w-0 touch-none select-none items-center rounded-md border border-[var(--fg-08)] bg-surface-100 px-2.5 py-2 cursor-grab active:cursor-grabbing transition-colors hover:border-cursor-orange/25 hover:bg-surface-300/40",
        isDragging && "opacity-35 ring-1 ring-cursor-orange/20",
      )}
    >
      {indicator === "before" && (
        <span
          aria-hidden="true"
          data-testid="server-drop-indicator"
          className="pointer-events-none absolute -left-1.5 top-0 bottom-0 z-20 w-1 rounded-full bg-cursor-orange shadow-[0_0_0_3px_rgba(217,119,87,0.14)]"
        />
      )}
      {indicator === "after" && (
        <span
          aria-hidden="true"
          data-testid="server-drop-indicator"
          className="pointer-events-none absolute -right-1.5 top-0 bottom-0 z-20 w-1 rounded-full bg-cursor-orange shadow-[0_0_0_3px_rgba(217,119,87,0.14)]"
        />
      )}
      <span className="font-body text-xs text-cursor-dark truncate min-w-0">{server.name}</span>
    </div>
  );
}

interface ManagerGroupRowProps {
  group: ServerGroup;
  servers: Server[];
  canMoveUp: boolean;
  canMoveDown: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
  isDropTarget: boolean;
  groupDropEdge: DropEdge | null;
  serverDropIndicator: ServerDropTarget | null;
  onRename: (name: string) => Promise<void>;
  onDelete: () => Promise<void>;
}

function ManagerGroupRow({
  group,
  servers,
  canMoveUp,
  canMoveDown,
  onMoveUp,
  onMoveDown,
  isDropTarget,
  groupDropEdge,
  serverDropIndicator,
  onRename,
  onDelete,
}: ManagerGroupRowProps) {
  const { t } = useTranslation();
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameValue, setRenameValue] = useState(group.name);
  const [renameBusy, setRenameBusy] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const { listeners, setNodeRef, isDragging } = useDraggable({
    id: `${GROUP_DRAG_PREFIX}${group.id}`,
    data: { type: "group" },
  });

  const handleHeaderPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement | null;
    if (target?.closest("button, input, a, textarea, select")) return;
    listeners?.onPointerDown?.(event);
  };

  const startRename = () => {
    setRenameValue(group.name);
    setRenameOpen(true);
  };

  const confirmRename = async () => {
    const name = renameValue.trim();
    if (!name || name === group.name) {
      setRenameOpen(false);
      return;
    }
    setRenameBusy(true);
    try {
      await onRename(name);
      setRenameOpen(false);
    } finally {
      setRenameBusy(false);
    }
  };

  const confirmDelete = async () => {
    setDeleteBusy(true);
    try {
      await onDelete();
      setDeleteOpen(false);
    } finally {
      setDeleteBusy(false);
    }
  };

  return (
    <>
      <GroupBucket
        droppableId={`${GROUP_DROP_PREFIX}${group.id}`}
        name={group.name}
        count={servers.length}
        isUngrouped={false}
        canMoveUp={canMoveUp}
        canMoveDown={canMoveDown}
        onMoveUp={onMoveUp}
        onMoveDown={onMoveDown}
        onRename={startRename}
        onDelete={() => setDeleteOpen(true)}
        isDropTarget={isDropTarget}
        groupDropEdge={groupDropEdge}
        isGroupDragging={isDragging}
        headerRef={setNodeRef}
        onHeaderPointerDown={handleHeaderPointerDown}
        headerDragTitle={t("Drag to reorder group")}
      >
        <SortableContext
          items={servers.map((server) => server.id)}
          strategy={insertionOnlyStrategy}
        >
          <div
            className="grid gap-2"
            style={{
              gridTemplateColumns: "repeat(auto-fit, minmax(min(100% / 3 - 4px, 140px), 1fr))",
            }}
          >
            {servers.map((server) => (
              <DraggableServerChip
                key={server.id}
                server={server}
                indicator={
                  serverDropIndicator?.serverId === server.id ? serverDropIndicator.edge : null
                }
              />
            ))}
          </div>
        </SortableContext>
      </GroupBucket>

      {/* Rename dialog */}
      <AlertDialog open={renameOpen} onOpenChange={setRenameOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("Rename group")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("Enter a new name for “{name}”.", { name: group.name })}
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
              {servers.length === 1
                ? t(
                    "Delete “{name}”? Its {count} server will move to Ungrouped. The servers themselves are not deleted.",
                    { name: group.name, count: servers.length },
                  )
                : t(
                    "Delete “{name}”? Its {count} servers will move to Ungrouped. The servers themselves are not deleted.",
                    { name: group.name, count: servers.length },
                  )}
            </AlertDialogDescription>
          </AlertDialogHeader>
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
    </>
  );
}
