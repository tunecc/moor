import { useTranslation } from "@/contexts/LocaleContext";
import { useCallback, useEffect, useMemo, useState } from "react";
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
import { PageHeader } from "@/components/shared/PageHeader";
import { PageLoading } from "@/components/shared/PageLoading";
import { ServersToolbar } from "@/components/servers/ServersToolbar";
import { ServerListView, type DropIndicator } from "@/components/servers/ServerListView";
import { ServerGridView } from "@/components/servers/ServerGridView";
import { ServerGroupSection, GROUP_ORDER_PREFIX } from "@/components/servers/ServerGroupSection";
import { ServerGroupsManager } from "@/components/servers/ServerGroupsManager";
import { useServers } from "@/hooks/useServers";
import { useServerGroups, UNGROUPED_ID } from "@/hooks/useServerGroups";
import { useCollapsedGroups } from "@/hooks/useCollapsedGroups";
import { useConfigImport } from "@/hooks/useConfigImport";
import { useServerViewPreferences } from "@/hooks/useServerViewPreferences";
import { useServerHealth } from "@/hooks/useServerHealth";
import { filterServersByName } from "@/lib/server-list";
import {
  ALL_SERVERS_FILTER,
  filterPartitionsByGroup,
  getGroupFilterOptions,
  getReorderedGroups,
  getReorderedPartitionServers,
  getStartableServerIds,
  getStoppableServerIds,
  partitionServersByGroup,
} from "@/lib/server-groups";
import {
  closestCenter,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { GripVertical, Plus, Search } from "lucide-react";
import { cn, getErrorMessage } from "@/lib/utils";
import { toast } from "sonner";
import { AddServerPanel } from "./servers/AddServerPanel";
import type { Server, ServerGroup } from "@moor/types";

// 自定义碰撞检测:优先匹配分区级 `group:<id>` droppable,修复跨组拖拽落点不稳定。
//
// closestCenter 只按几何中心距离选唯一目标,父级 GroupDropArea 与子级 server sortable
// 共存时子级常胜出,导致从 Ungrouped 拖到分组时落点识别时灵时不灵。这里改为:
// 1) 拖动分组标题栏(`group-order:` 前缀)时只在可排序分组之间做 closestCenter;
// 2) 拖动服务器时,光标在某个 server sortable 项矩形内 → 优先返回它们(同组重排/
//    跨组落到服务器);
// 3) 否则看光标是否落在 `group:` 前缀的分区级 droppable 内 → 优先返回它(分区头/
//    卡片间空白/空组/折叠分区);
// 4) 都不命中 → 回退 closestCenter(排除 group-order 容器);
// 5) 光标坐标缺失(键盘操作等)→ 直接 closestCenter。
const GROUP_PREFIX = "group:";

const groupAwareCollision: CollisionDetection = (args) => {
  const activeId = String(args.active.id);
  if (activeId.startsWith(GROUP_ORDER_PREFIX)) {
    const groupContainers = args.droppableContainers.filter((container) =>
      String(container.id).startsWith(GROUP_ORDER_PREFIX),
    );
    return closestCenter({ ...args, droppableContainers: groupContainers });
  }

  const droppableContainers = args.droppableContainers.filter(
    (container) => !String(container.id).startsWith(GROUP_ORDER_PREFIX),
  );
  const serverArgs = { ...args, droppableContainers };
  const { pointerCoordinates, droppableRects } = serverArgs;
  if (!pointerCoordinates) {
    return closestCenter(serverArgs);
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
    if (!rect) continue;
    if (!inRect(rect)) continue;
    const cx = (rect.left + rect.right) / 2;
    const cy = (rect.top + rect.bottom) / 2;
    const value = Math.hypot(pointerCoordinates.x - cx, pointerCoordinates.y - cy);
    if (id.startsWith(GROUP_PREFIX)) {
      groupCollisions.push({ id, value });
    } else {
      serverCollisions.push({ id, value });
    }
  }

  const toCollisions = (collisions: { id: string; value: number }[]) =>
    collisions.map((collision) => ({
      id: collision.id,
      data: {
        droppableContainer: droppableContainers.find((d) => d.id === collision.id),
        value: collision.value,
      },
    }));

  if (serverCollisions.length > 0) {
    serverCollisions.sort((a, b) => a.value - b.value);
    return toCollisions(serverCollisions);
  }
  if (groupCollisions.length > 0) {
    groupCollisions.sort((a, b) => a.value - b.value);
    return toCollisions(groupCollisions);
  }
  return closestCenter(serverArgs);
};

export function Servers() {
  const { snapshots } = useServerHealth();
  const { t, text } = useTranslation();
  const healthFor = useCallback(
    (server: Server) =>
      server.status === "running"
        ? snapshots.find((snapshot) => snapshot.serverId === server.id)
        : undefined,
    [snapshots],
  );
  const {
    servers,
    loading,
    startServer,
    stopServer,
    removeServer,
    reorderServers,
    addServer,
    serverActions,
    updateServer,
  } = useServers();
  const {
    groups,
    loading: groupsLoading,
    createGroup,
    renameGroup,
    deleteGroup,
    reorderGroups,
  } = useServerGroups();
  const { isCollapsed, toggle: toggleCollapsed } = useCollapsedGroups();
  const { viewMode, setViewMode } = useServerViewPreferences();
  const importState = useConfigImport();

  const [showAddPanel, setShowAddPanel] = useState(false);
  const [showGroupsManager, setShowGroupsManager] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeGroupFilter, setActiveGroupFilter] = useState(ALL_SERVERS_FILTER);
  const [activeDragId, setActiveDragId] = useState<string | null>(null);
  const [dropTargetPartition, setDropTargetPartition] = useState<string | null>(null);
  const [dropIndicator, setDropIndicator] = useState<DropIndicator | null>(null);
  const [groupDragTargetId, setGroupDragTargetId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [newGroupName, setNewGroupName] = useState("");
  const [createBusy, setCreateBusy] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const filteredServers = useMemo(
    () => filterServersByName(servers, searchQuery),
    [servers, searchQuery],
  );
  const partitions = useMemo(
    () => partitionServersByGroup(filteredServers, groups),
    [filteredServers, groups],
  );
  const allPartitions = useMemo(() => partitionServersByGroup(servers, groups), [servers, groups]);
  const groupFilters = useMemo(
    () =>
      getGroupFilterOptions(filteredServers, servers, groups, {
        all: t("All"),
        ungrouped: t("Ungrouped"),
      }),
    [filteredServers, servers, groups, t],
  );
  const visiblePartitions = useMemo(
    () => filterPartitionsByGroup(partitions, activeGroupFilter),
    [partitions, activeGroupFilter],
  );

  const showToolbar = !loading && servers.length > 0;
  const hasSearch = searchQuery.trim().length > 0;
  const showSearchEmpty = showToolbar && filteredServers.length === 0 && hasSearch;
  const activePartition =
    activeGroupFilter === ALL_SERVERS_FILTER
      ? null
      : partitions.find((partition) => partition.id === activeGroupFilter);
  const showFilteredEmpty =
    showToolbar &&
    !showSearchEmpty &&
    activeGroupFilter !== ALL_SERVERS_FILTER &&
    hasSearch &&
    (activePartition?.servers.length ?? 0) === 0;

  const activeDragServer = useMemo(
    () => (activeDragId ? servers.find((server) => server.id === activeDragId) : undefined),
    [activeDragId, servers],
  );

  // 分组被删除或未分组清空时，重置悬浮的筛选条件。
  useEffect(() => {
    if (activeGroupFilter === ALL_SERVERS_FILTER) return;
    if (activeGroupFilter === UNGROUPED_ID) {
      if (!servers.some((server) => !server.groupId)) setActiveGroupFilter(ALL_SERVERS_FILTER);
      return;
    }
    if (!groups.some((group) => group.id === activeGroupFilter)) {
      setActiveGroupFilter(ALL_SERVERS_FILTER);
    }
  }, [servers, groups, activeGroupFilter]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const handleAdd = useCallback(
    async (config: Parameters<typeof addServer>[0]) => {
      await addServer(config);
    },
    [addServer],
  );

  const handleCreateGroup = useCallback(
    async (name: string) => {
      try {
        await createGroup(name);
      } catch (err) {
        const message = text(getErrorMessage(err, t("Unable to create group")));
        toast.error(message);
        throw err;
      }
    },
    [createGroup, t, text],
  );

  const handleRenameGroup = useCallback(
    async (id: string, name: string) => {
      try {
        await renameGroup({ id, name });
      } catch (err) {
        const message = text(getErrorMessage(err, t("Unable to rename group")));
        toast.error(message);
        throw err;
      }
    },
    [renameGroup, t, text],
  );

  const handleDeleteGroup = useCallback(
    async (id: string) => {
      try {
        await deleteGroup(id);
      } catch (err) {
        const message = text(getErrorMessage(err, t("Unable to delete group")));
        toast.error(message);
        throw err;
      }
    },
    [deleteGroup, t, text],
  );

  const handleReorderGroups = useCallback(
    async (next: ServerGroup[]) => {
      try {
        await reorderGroups(next);
      } catch (err) {
        const message = text(getErrorMessage(err, t("Unable to reorder groups")));
        toast.error(message);
        throw err;
      }
    },
    [reorderGroups, t, text],
  );

  const openCreateGroup = () => {
    setNewGroupName("");
    setCreateError(null);
    setCreateOpen(true);
  };

  const submitCreateGroup = async () => {
    const name = newGroupName.trim();
    if (!name || createBusy) return;
    setCreateBusy(true);
    setCreateError(null);
    try {
      await handleCreateGroup(name);
      setCreateOpen(false);
      setNewGroupName("");
    } catch (err) {
      setCreateError(text(getErrorMessage(err, t("Unable to create group"))));
    } finally {
      setCreateBusy(false);
    }
  };

  const handleAssignGroup = useCallback(
    async (serverId: string, groupId: string | null) => {
      await updateServer({ id: serverId, updates: { groupId } });
    },
    [updateServer],
  );

  const assignGroupWithToast = useCallback(
    async (serverId: string, groupId: string | null) => {
      try {
        await handleAssignGroup(serverId, groupId);
      } catch (err) {
        toast.error(text(getErrorMessage(err, t("Unable to move server"))));
        throw err;
      }
    },
    [handleAssignGroup, t, text],
  );

  const handleStartAll = useCallback(
    async (partitionServers: Server[]) => {
      const startableIds = getStartableServerIds(partitionServers);
      await Promise.all(startableIds.map((id) => startServer(id)));
    },
    [startServer],
  );

  const handleStopAll = useCallback(
    async (partitionServers: Server[]) => {
      const stoppableIds = getStoppableServerIds(partitionServers);
      await Promise.all(stoppableIds.map((id) => stopServer(id)));
    },
    [stopServer],
  );

  const groupOf = useCallback((server: Server | undefined): string => {
    if (!server) return UNGROUPED_ID;
    return server.groupId ?? UNGROUPED_ID;
  }, []);

  const resetDragState = useCallback(() => {
    setActiveDragId(null);
    setDropTargetPartition(null);
    setDropIndicator(null);
    setGroupDragTargetId(null);
  }, []);

  const handleDragStart = useCallback((event: DragStartEvent) => {
    setActiveDragId(String(event.active.id));
    setDropTargetPartition(null);
    setDropIndicator(null);
    setGroupDragTargetId(null);
  }, []);

  const handleDragOver = useCallback(
    (event: DragOverEvent) => {
      const activeId = String(event.active.id);
      const overId = event.over?.id ? String(event.over.id) : null;
      if (!overId) {
        setDropTargetPartition(null);
        setDropIndicator(null);
        setGroupDragTargetId(null);
        return;
      }

      if (activeId.startsWith(GROUP_ORDER_PREFIX)) {
        setGroupDragTargetId(
          overId.startsWith(GROUP_ORDER_PREFIX) && overId !== activeId
            ? overId.slice(GROUP_ORDER_PREFIX.length)
            : null,
        );
        setDropTargetPartition(null);
        setDropIndicator(null);
        return;
      }

      const activeServer = servers.find((server) => server.id === activeId);
      if (!activeServer) return;
      const activePartitionId = groupOf(activeServer);

      let targetPartition: string | null = null;
      let indicator: DropIndicator | null = null;

      if (overId.startsWith(GROUP_PREFIX)) {
        targetPartition = overId.slice(GROUP_PREFIX.length);
      } else if (overId !== activeId) {
        const overServer = servers.find((server) => server.id === overId);
        if (overServer) {
          const overPartitionId = groupOf(overServer);
          if (overPartitionId !== activePartitionId) {
            targetPartition = overPartitionId;
          } else {
            const activeRect = event.active.rect.current.translated;
            const overRect = event.over?.rect;
            if (activeRect && overRect) {
              const edge: "before" | "after" =
                viewMode === "list"
                  ? activeRect.top + activeRect.height / 2 < overRect.top + overRect.height / 2
                    ? "before"
                    : "after"
                  : activeRect.left + activeRect.width / 2 < overRect.left + overRect.width / 2
                    ? "before"
                    : "after";
              indicator = { serverId: overId, edge };
            }
          }
        }
      }

      setDropTargetPartition(
        targetPartition && targetPartition !== activePartitionId ? targetPartition : null,
      );
      setDropIndicator(indicator);
    },
    [servers, groupOf, viewMode],
  );

  const handleDragEnd = useCallback(
    async (event: DragEndEvent) => {
      const activeId = String(event.active.id);
      const overId = event.over?.id ? String(event.over.id) : null;
      resetDragState();
      if (!overId || activeId === overId) return;

      if (activeId.startsWith(GROUP_ORDER_PREFIX)) {
        if (!overId.startsWith(GROUP_ORDER_PREFIX)) return;
        const activeGroupId = activeId.slice(GROUP_ORDER_PREFIX.length);
        const overGroupId = overId.slice(GROUP_ORDER_PREFIX.length);
        const next = getReorderedGroups(groups, activeGroupId, overGroupId);
        if (next === groups) return;
        try {
          await handleReorderGroups(next);
        } catch {
          // HandleReorderGroups 已展示本地化错误 toast。
        }
        return;
      }

      const activeServer = servers.find((server) => server.id === activeId);
      if (!activeServer) return;

      if (overId.startsWith(GROUP_PREFIX)) {
        const targetPartitionId = overId.slice(GROUP_PREFIX.length);
        const targetGroupId = targetPartitionId === UNGROUPED_ID ? null : targetPartitionId;
        if ((activeServer.groupId ?? null) === targetGroupId) return;
        try {
          await handleAssignGroup(activeId, targetGroupId);
        } catch (err) {
          toast.error(text(getErrorMessage(err, t("Unable to move server"))));
        }
        return;
      }

      const overServer = servers.find((server) => server.id === overId);
      if (!overServer) return;
      const activeGroup = groupOf(activeServer);
      const overGroup = groupOf(overServer);

      if (activeGroup !== overGroup) {
        const targetGroupId = overGroup === UNGROUPED_ID ? null : overGroup;
        if ((activeServer.groupId ?? null) === targetGroupId) return;
        try {
          await handleAssignGroup(activeId, targetGroupId);
        } catch (err) {
          toast.error(text(getErrorMessage(err, t("Unable to move server"))));
        }
        return;
      }

      const next = getReorderedPartitionServers(servers, activeGroup, activeId, overId);
      if (next === servers) return;
      try {
        await reorderServers(next);
      } catch (err) {
        toast.error(text(getErrorMessage(err, t("Unable to save server order"))));
      }
    },
    [
      groups,
      servers,
      resetDragState,
      handleReorderGroups,
      handleAssignGroup,
      groupOf,
      reorderServers,
      t,
      text,
    ],
  );

  const openAddPanel = () => setShowAddPanel(true);

  return (
    <div className="space-y-6 animate-fade-in-up">
      <PageHeader
        title={t("Servers")}
        subtitle={t("Manage and configure your MCP servers")}
        action={
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={openCreateGroup} disabled={groupsLoading}>
              <Plus className="h-4 w-4 mr-2" /> {t("Add Group")}
            </Button>
            <Button
              variant="outline"
              onClick={() => setShowGroupsManager(true)}
              aria-label={t("Manage groups")}
            >
              {t("Manage Groups")}
            </Button>
            <Button onClick={openAddPanel}>
              <Plus className="h-4 w-4 mr-2" />
              {t("Add Server")}
            </Button>
          </div>
        }
      />

      <ServerGroupsManager
        open={showGroupsManager}
        onOpenChange={setShowGroupsManager}
        groups={groups}
        servers={servers}
        onCreateGroup={handleCreateGroup}
        onRenameGroup={handleRenameGroup}
        onDeleteGroup={handleDeleteGroup}
        onReorderGroups={handleReorderGroups}
        onAssignGroup={assignGroupWithToast}
      />

      <AddServerPanel
        state={importState}
        open={showAddPanel}
        onClose={() => setShowAddPanel(false)}
        onAddManual={handleAdd}
      />

      {/* New group dialog */}
      <AlertDialog
        open={createOpen}
        onOpenChange={(next) => {
          if (createBusy) return;
          setCreateOpen(next);
          if (!next) setCreateError(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("New Group")}</AlertDialogTitle>
            <AlertDialogDescription>{t("Enter a name for the new group.")}</AlertDialogDescription>
          </AlertDialogHeader>
          <Input
            value={newGroupName}
            onChange={(event) => setNewGroupName(event.target.value)}
            autoFocus
            placeholder={t("e.g., Dev tools")}
            aria-label={t("Group name")}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                void submitCreateGroup();
              }
            }}
          />
          {createError && (
            <p role="alert" className="font-body text-xs text-error-warm">
              {createError}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={createBusy}>{t("Cancel")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={createBusy || !newGroupName.trim()}
              onClick={(event) => {
                event.preventDefault();
                void submitCreateGroup();
              }}
            >
              {createBusy ? t("Creating...") : t("Create")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Server List */}
      <div className="space-y-3">
        {loading ? (
          <PageLoading message={t("Loading servers...")} />
        ) : servers.length === 0 ? (
          <button
            onClick={openAddPanel}
            className={cn(
              "w-full py-10 rounded-xl border-2 border-dashed border-[var(--fg-12)]",
              "text-[var(--fg-40)] hover:text-cursor-orange hover:border-cursor-orange/30 hover:bg-cursor-orange/[0.02]",
              "transition-all duration-200 flex flex-col items-center justify-center gap-3 cursor-pointer",
            )}
          >
            <div className="h-12 w-12 rounded-full bg-surface-300 flex items-center justify-center">
              <Plus className="h-5 w-5" />
            </div>
            <div className="text-center">
              <p className="font-headline text-sm font-medium">{t("Add Your First Server")}</p>
              <p className="font-body text-xs text-[var(--fg-40)] mt-1">
                {t("Or scan existing configs to import")}
              </p>
            </div>
          </button>
        ) : (
          <>
            <ServersToolbar
              searchQuery={searchQuery}
              onSearchQueryChange={setSearchQuery}
              viewMode={viewMode}
              onViewModeChange={setViewMode}
              groupFilters={groupFilters}
              activeGroupFilter={activeGroupFilter}
              onGroupFilterChange={setActiveGroupFilter}
            />

            {showSearchEmpty ? (
              <div className="py-10 text-center">
                <Search className="mx-auto mb-3 h-8 w-8 text-[var(--fg-15)]" />
                <p className="font-body text-sm text-[var(--fg-35)]">
                  {t("No servers match “{query}”", { query: searchQuery.trim() })}
                </p>
                <Button variant="outline" className="mt-4" onClick={() => setSearchQuery("")}>
                  {t("Clear search")}
                </Button>
              </div>
            ) : showFilteredEmpty ? (
              <div className="py-10 text-center">
                <p className="font-body text-sm text-[var(--fg-35)]">
                  {t("No servers in this group match “{query}”", {
                    query: searchQuery.trim(),
                  })}
                </p>
                <Button variant="outline" className="mt-4" onClick={() => setSearchQuery("")}>
                  {t("Clear search")}
                </Button>
              </div>
            ) : visiblePartitions.length === 0 ? (
              <div className="py-10 text-center">
                <p className="font-body text-sm text-[var(--fg-35)]">
                  {t("No groups yet. Create one below to organize your servers.")}
                </p>
              </div>
            ) : (
              <DndContext
                sensors={sensors}
                collisionDetection={groupAwareCollision}
                onDragStart={handleDragStart}
                onDragOver={handleDragOver}
                onDragEnd={(event) => void handleDragEnd(event)}
                onDragCancel={resetDragState}
                autoScroll
              >
                <SortableContext
                  items={groups.map((group) => `${GROUP_ORDER_PREFIX}${group.id}`)}
                  strategy={verticalListSortingStrategy}
                >
                  <div className="space-y-4">
                    {visiblePartitions.map((partition) => {
                      const fullPartition = allPartitions.find((item) => item.id === partition.id);
                      const scopeServers = fullPartition?.servers ?? partition.servers;
                      return (
                        <ServerGroupSection
                          key={partition.id}
                          id={partition.id}
                          name={partition.isUngrouped ? t("Ungrouped") : partition.name}
                          isUngrouped={partition.isUngrouped}
                          count={partition.servers.length}
                          collapsed={isCollapsed(partition.id)}
                          onToggleCollapse={() => toggleCollapsed(partition.id)}
                          isDropTarget={dropTargetPartition === partition.id}
                          isGroupDragTarget={
                            !partition.isUngrouped && groupDragTargetId === partition.id
                          }
                          onRename={(name) => handleRenameGroup(partition.id, name)}
                          onDelete={() => handleDeleteGroup(partition.id)}
                          onStartAll={
                            partition.isUngrouped
                              ? undefined
                              : () => void handleStartAll(scopeServers)
                          }
                          onStopAll={
                            partition.isUngrouped
                              ? undefined
                              : () => void handleStopAll(scopeServers)
                          }
                          startAllDisabled={
                            partition.isUngrouped
                              ? true
                              : getStartableServerIds(scopeServers).length === 0
                          }
                          stopAllDisabled={
                            partition.isUngrouped
                              ? true
                              : getStoppableServerIds(scopeServers).length === 0
                          }
                        >
                          {partition.servers.length === 0 ? (
                            <p className="px-2 py-3 font-body text-xs text-[var(--fg-35)]">
                              {t("No servers in this group — drag one here.")}
                            </p>
                          ) : viewMode === "list" ? (
                            <ServerListView
                              servers={partition.servers}
                              serverActions={serverActions}
                              healthFor={healthFor}
                              dropIndicator={dropIndicator}
                              onStart={startServer}
                              onStop={stopServer}
                              onRemove={removeServer}
                            />
                          ) : (
                            <ServerGridView
                              servers={partition.servers}
                              serverActions={serverActions}
                              healthFor={healthFor}
                              dropIndicator={dropIndicator}
                              onStart={startServer}
                              onStop={stopServer}
                              onRemove={removeServer}
                            />
                          )}
                        </ServerGroupSection>
                      );
                    })}
                  </div>
                </SortableContext>
                <DragOverlay dropAnimation={null}>
                  {activeDragServer ? (
                    <div
                      data-testid="server-drag-overlay"
                      className="pointer-events-none flex w-[320px] items-center gap-2 rounded-xl border border-cursor-orange/40 bg-surface-100 px-3 py-2.5 shadow-xl"
                    >
                      <GripVertical className="h-4 w-4 shrink-0 text-[var(--fg-30)]" />
                      <span className="truncate font-headline text-sm font-medium text-cursor-dark">
                        {activeDragServer.name}
                      </span>
                      <span className="ml-auto shrink-0 font-mono text-[10px] uppercase text-[var(--fg-45)]">
                        {activeDragServer.connectionType}
                      </span>
                    </div>
                  ) : null}
                </DragOverlay>
              </DndContext>
            )}
          </>
        )}
      </div>
    </div>
  );
}
