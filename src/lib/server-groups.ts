import type { Server, ServerGroup } from "@moor/types";
import { UNGROUPED_ID } from "@/hooks/useServerGroups";
import { getReorderedServers } from "@/lib/server-list";

export const ALL_SERVERS_FILTER = "all";

export interface ServerGroupPartition {
  id: string;
  name: string;
  isUngrouped: boolean;
  servers: Server[];
}

export interface ServerGroupFilterOption {
  id: string;
  name: string;
  count: number;
  isUngrouped: boolean;
}

/**
 * 把扁平 server 列表按 group_id 归入分组分区。具名分组按 serverGroup.sortOrder
 * 升序,未分组(Ungrouped)恒在最后。空分组仍保留(展示空状态)。
 */
export function partitionServersByGroup(
  servers: Server[],
  groups: ServerGroup[],
): ServerGroupPartition[] {
  const byGroup = new Map<string, Server[]>();
  for (const server of servers) {
    const key = server.groupId ?? UNGROUPED_ID;
    const list = byGroup.get(key) ?? [];
    list.push(server);
    byGroup.set(key, list);
  }

  const partitions: ServerGroupPartition[] = groups.map((group) => ({
    id: group.id,
    name: group.name,
    isUngrouped: false,
    servers: byGroup.get(group.id) ?? [],
  }));

  // 只有实际存在未分组 server 时才追加 Ungrouped 分区;空时不显示。
  const ungrouped = byGroup.get(UNGROUPED_ID) ?? [];
  if (ungrouped.length > 0) {
    partitions.push({
      id: UNGROUPED_ID,
      name: "Ungrouped",
      isUngrouped: true,
      servers: ungrouped,
    });
  }

  return partitions;
}

/** 返回分区内可一键启动(stopped/error)的 server id;running/starting 不重复触发。 */
export function getStartableServerIds(servers: Server[]): string[] {
  return servers
    .filter((server) => server.status === "stopped" || server.status === "error")
    .map((server) => server.id);
}

/** 返回分区内可一键停止(running/starting)的 server id;stopped/error 不重复触发。 */
export function getStoppableServerIds(servers: Server[]): string[] {
  return servers
    .filter((server) => server.status === "running" || server.status === "starting")
    .map((server) => server.id);
}

export function getReorderedGroups<T extends { id: string }>(
  groups: T[],
  activeId: string,
  overId: string | null | undefined,
): T[] {
  if (!overId || activeId === overId) return groups;
  const oldIndex = groups.findIndex((g) => g.id === activeId);
  const newIndex = groups.findIndex((g) => g.id === overId);
  if (oldIndex < 0 || newIndex < 0) return groups;
  const next = [...groups];
  const [moved] = next.splice(oldIndex, 1);
  if (!moved) return groups;
  next.splice(newIndex, 0, moved);
  return next;
}

/**
 * 统计筛选条各分组在当前搜索后的服务器数量。具名分组始终出现；
 * 未分组仅在整体存在未分组服务器时出现（数量可为 0）。
 */
export function getGroupFilterOptions(
  filteredServers: Server[],
  allServers: Server[],
  groups: ServerGroup[],
  labels: { all: string; ungrouped: string },
): ServerGroupFilterOption[] {
  const counts = new Map<string, number>();
  for (const server of filteredServers) {
    const key = server.groupId ?? UNGROUPED_ID;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const options: ServerGroupFilterOption[] = [
    {
      id: ALL_SERVERS_FILTER,
      name: labels.all,
      count: filteredServers.length,
      isUngrouped: false,
    },
    ...groups.map((group) => ({
      id: group.id,
      name: group.name,
      count: counts.get(group.id) ?? 0,
      isUngrouped: false,
    })),
  ];
  if (allServers.some((server) => !server.groupId)) {
    options.push({
      id: UNGROUPED_ID,
      name: labels.ungrouped,
      count: counts.get(UNGROUPED_ID) ?? 0,
      isUngrouped: true,
    });
  }
  return options;
}

/** 筛选条过滤：all 返回全部分区，否则只返回对应分区（若不存在返回空数组）。 */
export function filterPartitionsByGroup(
  partitions: ServerGroupPartition[],
  activeFilter: string,
): ServerGroupPartition[] {
  if (activeFilter === ALL_SERVERS_FILTER) return partitions;
  const match = partitions.find((partition) => partition.id === activeFilter);
  return match ? [match] : [];
}

/**
 * 在完整 servers 列表中重排某个分区内的服务器：保持分区内新顺序，
 * 分区外服务器的相对顺序不变。若 active/over 不在同一分区或未变化，返回原数组。
 */
export function getReorderedPartitionServers(
  allServers: Server[],
  partitionId: string,
  activeId: string,
  overId: string | null | undefined,
): Server[] {
  if (!overId || activeId === overId) return allServers;
  const scopeKey = partitionId === UNGROUPED_ID ? null : partitionId;
  const scope = allServers.filter((server) => (server.groupId ?? null) === scopeKey);
  const reordered = getReorderedServers(scope, activeId, overId);
  if (reordered === scope) return allServers;
  const scopeIds = new Set(reordered.map((server) => server.id));
  const result: Server[] = [];
  let pushed = false;
  for (const server of allServers) {
    if (scopeIds.has(server.id)) {
      if (!pushed) {
        result.push(...reordered);
        pushed = true;
      }
    } else {
      result.push(server);
    }
  }
  if (!pushed) result.push(...reordered);
  return result;
}

export type DropEdge = "before" | "after";

export interface ServerDropTarget {
  serverId: string;
  edge: DropEdge;
}

/**
 * 将 active 服务器移动到目标分组，并精确插入到 over 服务器的 before/after 位置。
 * over 为空时追加到目标分组末尾。若分组和顺序都未变化，返回原数组引用。
 */
export function getMovedServerOrder(
  allServers: Server[],
  activeId: string,
  targetGroupId: string | null,
  over: ServerDropTarget | null,
): Server[] {
  const active = allServers.find((server) => server.id === activeId);
  if (!active) return allServers;
  const groupChanged = (active.groupId ?? null) !== targetGroupId;
  const movedServer = groupChanged ? { ...active, groupId: targetGroupId } : active;
  const withoutActive = allServers.filter((server) => server.id !== activeId);

  let insertIndex: number;
  if (over && over.serverId !== activeId) {
    const overIndex = withoutActive.findIndex((server) => server.id === over.serverId);
    if (overIndex < 0) return allServers;
    insertIndex = overIndex + (over.edge === "after" ? 1 : 0);
  } else {
    let lastTargetIndex = -1;
    withoutActive.forEach((server, index) => {
      if ((server.groupId ?? null) === targetGroupId) lastTargetIndex = index;
    });
    insertIndex = lastTargetIndex < 0 ? withoutActive.length : lastTargetIndex + 1;
  }

  const next = [
    ...withoutActive.slice(0, insertIndex),
    movedServer,
    ...withoutActive.slice(insertIndex),
  ];
  const unchanged =
    !groupChanged && next.every((server, index) => server.id === allServers[index]?.id);
  return unchanged ? allServers : next;
}
