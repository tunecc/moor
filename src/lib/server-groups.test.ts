import { describe, expect, it } from "vite-plus/test";
import {
  ALL_SERVERS_FILTER,
  filterPartitionsByGroup,
  getGroupFilterOptions,
  getMovedServerOrder,
  getReorderedGroups,
  getReorderedPartitionServers,
  getStartableServerIds,
  getStoppableServerIds,
  partitionServersByGroup,
} from "@/lib/server-groups";
import { UNGROUPED_ID } from "@/hooks/useServerGroups";
import type { Server, ServerGroup } from "@moor/types";

function makeServer(id: string, groupId?: string | null): Server {
  return {
    id,
    name: id,
    connectionType: "stdio",
    status: "stopped",
    autoStart: false,
    command: "node",
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    groupId: groupId ?? null,
  };
}

function makeGroup(id: string, name: string, sortOrder: number): ServerGroup {
  return {
    id,
    name,
    sortOrder,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
  };
}

describe("partitionServersByGroup", () => {
  it("orders named groups in the given order and keeps ungrouped last", () => {
    // hook 返回的 groups 已按 sortOrder 排序;partition 直接按给定顺序。
    const groups = [makeGroup("g2", "Ops", 1), makeGroup("g1", "Dev", 5)];
    const servers = [
      makeServer("a", "g1"),
      makeServer("b", null),
      makeServer("c", "g2"),
      makeServer("d", "g1"),
    ];
    const partitions = partitionServersByGroup(servers, groups);
    expect(partitions.map((p) => p.name)).toEqual(["Ops", "Dev", "Ungrouped"]);
    expect(partitions[0].servers.map((s) => s.id)).toEqual(["c"]);
    expect(partitions[1].servers.map((s) => s.id)).toEqual(["a", "d"]);
    expect(partitions[2].isUngrouped).toBe(true);
    expect(partitions[2].servers.map((s) => s.id)).toEqual(["b"]);
  });

  it("keeps empty named groups so they can render an empty state", () => {
    const groups = [makeGroup("g1", "Dev", 0), makeGroup("g2", "Ops", 1)];
    const partitions = partitionServersByGroup([], groups);
    expect(partitions.map((p) => p.name)).toEqual(["Dev", "Ops"]);
    expect(partitions.every((p) => p.servers.length === 0)).toBe(true);
  });

  it("omits the ungrouped partition when no server is ungrouped", () => {
    const groups = [makeGroup("g1", "Dev", 0)];
    const servers = [makeServer("a", "g1")];
    const partitions = partitionServersByGroup(servers, groups);
    expect(partitions.map((p) => p.id)).toEqual(["g1"]);
    expect(partitions.some((p) => p.id === UNGROUPED_ID)).toBe(false);
  });

  it("moving a server between groups reflects in a single partition", () => {
    const groups = [makeGroup("g1", "Dev", 0), makeGroup("g2", "Ops", 1)];
    const servers = [makeServer("a", "g1")];
    const before = partitionServersByGroup(servers, groups);
    expect(before[0].servers.map((s) => s.id)).toEqual(["a"]);
    const moved = partitionServersByGroup([makeServer("a", "g2")], groups);
    expect(moved[1].servers.map((s) => s.id)).toEqual(["a"]);
    expect(moved[0].servers).toHaveLength(0);
  });
});

describe("getStartableServerIds", () => {
  it("returns only stopped and error servers", () => {
    const servers = [
      { ...makeServer("a"), status: "stopped" as const },
      { ...makeServer("b"), status: "error" as const },
      { ...makeServer("c"), status: "running" as const },
      { ...makeServer("d"), status: "starting" as const },
    ];
    expect(getStartableServerIds(servers)).toEqual(["a", "b"]);
  });

  it("returns an empty array when no server is startable", () => {
    const servers = [
      { ...makeServer("a"), status: "running" as const },
      { ...makeServer("b"), status: "starting" as const },
    ];
    expect(getStartableServerIds(servers)).toEqual([]);
  });
});

describe("getStoppableServerIds", () => {
  it("returns only running and starting servers", () => {
    const servers = [
      { ...makeServer("a"), status: "running" as const },
      { ...makeServer("b"), status: "starting" as const },
      { ...makeServer("c"), status: "stopped" as const },
      { ...makeServer("d"), status: "error" as const },
    ];
    expect(getStoppableServerIds(servers)).toEqual(["a", "b"]);
  });

  it("returns an empty array when no server is stoppable", () => {
    const servers = [
      { ...makeServer("a"), status: "stopped" as const },
      { ...makeServer("b"), status: "error" as const },
    ];
    expect(getStoppableServerIds(servers)).toEqual([]);
  });
});

describe("getReorderedGroups", () => {
  it("reorders by id", () => {
    const groups = [makeGroup("g1", "A", 0), makeGroup("g2", "B", 1), makeGroup("g3", "C", 2)];
    const next = getReorderedGroups(groups, "g3", "g1");
    expect(next.map((g) => g.id)).toEqual(["g3", "g1", "g2"]);
  });

  it("returns the same array when overId is null", () => {
    const groups = [makeGroup("g1", "A", 0)];
    expect(getReorderedGroups(groups, "g1", null)).toBe(groups);
  });

  it("returns the same array for the original position", () => {
    const groups = [makeGroup("g1", "A", 0), makeGroup("g2", "B", 1)];
    expect(getReorderedGroups(groups, "g1", "g1")).toBe(groups);
  });
});

describe("getGroupFilterOptions and filterPartitionsByGroup", () => {
  const labels = { all: "All", ungrouped: "Ungrouped" };

  it("builds all / named / ungrouped chips with counts over filtered servers", () => {
    const groups = [makeGroup("g1", "Dev", 0), makeGroup("g2", "Ops", 1)];
    const allServers = [makeServer("a", "g1"), makeServer("b", null), makeServer("c", "g2")];
    const filteredServers = [allServers[0]!, allServers[1]!];
    const options = getGroupFilterOptions(filteredServers, allServers, groups, labels);
    expect(options).toEqual([
      { id: ALL_SERVERS_FILTER, name: "All", count: 2, isUngrouped: false },
      { id: "g1", name: "Dev", count: 1, isUngrouped: false },
      { id: "g2", name: "Ops", count: 0, isUngrouped: false },
      { id: UNGROUPED_ID, name: "Ungrouped", count: 1, isUngrouped: true },
    ]);
  });

  it("omits the ungrouped chip when no server is ungrouped and keeps zero count when search hides them", () => {
    const groups = [makeGroup("g1", "Dev", 0)];
    const noUngrouped = getGroupFilterOptions(
      [makeServer("a", "g1")],
      [makeServer("a", "g1")],
      groups,
      labels,
    );
    expect(noUngrouped.some((option) => option.isUngrouped)).toBe(false);

    const hidden = getGroupFilterOptions(
      [makeServer("a", "g1")],
      [makeServer("a", "g1"), makeServer("b", null)],
      groups,
      labels,
    );
    expect(hidden.find((option) => option.isUngrouped)?.count).toBe(0);
  });

  it("filters partitions by the active group or returns all", () => {
    const partitions = partitionServersByGroup(
      [makeServer("a", "g1"), makeServer("b", null)],
      [makeGroup("g1", "Dev", 0)],
    );
    expect(filterPartitionsByGroup(partitions, ALL_SERVERS_FILTER)).toBe(partitions);
    expect(filterPartitionsByGroup(partitions, "g1").map((p) => p.id)).toEqual(["g1"]);
    expect(filterPartitionsByGroup(partitions, UNGROUPED_ID).map((p) => p.id)).toEqual([
      UNGROUPED_ID,
    ]);
    expect(filterPartitionsByGroup(partitions, "missing")).toEqual([]);
  });
});

describe("getReorderedPartitionServers", () => {
  it("reorders inside a partition while keeping servers outside untouched", () => {
    const allServers = [
      makeServer("a", "g1"),
      makeServer("x", "g2"),
      makeServer("b", "g1"),
      makeServer("u", null),
      makeServer("c", "g1"),
    ];
    const next = getReorderedPartitionServers(allServers, "g1", "c", "a");
    expect(next.map((s) => s.id)).toEqual(["c", "a", "b", "x", "u"]);
    // 分区外服务器的相对顺序不变
    expect(next.filter((s) => s.groupId === "g2").map((s) => s.id)).toEqual(["x"]);
    expect(next.filter((s) => !s.groupId).map((s) => s.id)).toEqual(["u"]);
  });

  it("reorders the ungrouped partition and distinguishes same-group vs cross-group", () => {
    const allServers = [makeServer("u1", null), makeServer("u2", null), makeServer("g", "g1")];
    const next = getReorderedPartitionServers(allServers, UNGROUPED_ID, "u1", "u2");
    expect(next.map((s) => s.id)).toEqual(["u2", "u1", "g"]);
  });

  it("returns the original array for no-op or cross-partition calls", () => {
    const allServers = [makeServer("a", "g1"), makeServer("b", "g2")];
    expect(getReorderedPartitionServers(allServers, "g1", "a", "a")).toBe(allServers);
    expect(getReorderedPartitionServers(allServers, "g1", "a", null)).toBe(allServers);
    expect(getReorderedPartitionServers(allServers, "g1", "a", "b")).toBe(allServers);
  });
});

describe("getMovedServerOrder", () => {
  it("inserts a server before or after the hovered server within the same group", () => {
    const allServers = [makeServer("a", "g1"), makeServer("b", "g1"), makeServer("c", "g1")];
    expect(
      getMovedServerOrder(allServers, "c", "g1", { serverId: "a", edge: "before" }).map(
        (s) => s.id,
      ),
    ).toEqual(["c", "a", "b"]);
    expect(
      getMovedServerOrder(allServers, "a", "g1", { serverId: "b", edge: "after" }).map((s) => s.id),
    ).toEqual(["b", "a", "c"]);
    expect(
      getMovedServerOrder(allServers, "c", "g1", { serverId: "b", edge: "after" }).map((s) => s.id),
    ).toEqual(["a", "b", "c"]);
  });

  it("moves across groups and inserts at the exact edge while keeping other groups' order", () => {
    const allServers = [
      makeServer("a", "g1"),
      makeServer("b", "g2"),
      makeServer("c", "g1"),
      makeServer("d", "g2"),
    ];
    const next = getMovedServerOrder(allServers, "c", "g2", { serverId: "b", edge: "before" });
    expect(next.map((s) => s.id)).toEqual(["a", "c", "b", "d"]);
    expect(next.find((s) => s.id === "c")?.groupId).toBe("g2");
    expect(
      getMovedServerOrder(allServers, "a", "g2", { serverId: "d", edge: "after" }).map((s) => s.id),
    ).toEqual(["b", "c", "d", "a"]);
  });

  it("appends to the end of the target group when dropped on the group area", () => {
    const allServers = [
      makeServer("a", "g1"),
      makeServer("b", "g2"),
      makeServer("c", "g1"),
      makeServer("d", "g2"),
    ];
    const next = getMovedServerOrder(allServers, "a", "g2", null);
    expect(next.map((s) => s.id)).toEqual(["b", "c", "d", "a"]);
    expect(next.find((s) => s.id === "a")?.groupId).toBe("g2");
  });

  it("returns the same array for a no-op reorder", () => {
    const allServers = [makeServer("a", "g1"), makeServer("b", "g1")];
    expect(getMovedServerOrder(allServers, "a", "g1", { serverId: "b", edge: "before" })).toBe(
      allServers,
    );
  });
});
