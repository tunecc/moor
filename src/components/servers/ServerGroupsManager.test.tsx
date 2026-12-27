// @vitest-environment happy-dom

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { act, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { LocaleContext } from "@/contexts/LocaleContext";
import { ServerGroupsManager } from "@/components/servers/ServerGroupsManager";
import type { Server, ServerGroup } from "@moor/types";

// 捕获 DndContext 回调，用于在不依赖真实指针几何的前提下验证拖拽事件处理逻辑。
const dnd = vi.hoisted(() => ({ current: null as Record<string, unknown> | null }));
vi.mock("@dnd-kit/core", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@dnd-kit/core")>();
  return {
    ...actual,
    DndContext: (props: ComponentProps<typeof actual.DndContext>) => {
      dnd.current = props as unknown as Record<string, unknown>;
      return <actual.DndContext {...props} />;
    },
    DragOverlay: ({ children }: ComponentProps<typeof actual.DragOverlay>) => (
      <div data-testid="manager-drag-overlay-host">{children}</div>
    ),
  };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const noop = vi.fn(async () => undefined);

const groups: ServerGroup[] = [
  {
    id: "g1",
    name: "Dev",
    sortOrder: 0,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
  },
];

const servers: Server[] = [
  {
    id: "s1",
    name: "Tavily",
    connectionType: "http",
    status: "stopped",
    autoStart: false,
    url: "https://mcp.example/mcp",
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
  },
  {
    id: "s2",
    name: "Filesystem",
    connectionType: "stdio",
    status: "stopped",
    autoStart: false,
    command: "node",
    args: ["fs.js"],
    groupId: "g1",
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
  },
];

const mounted: Array<{ root: ReturnType<typeof createRoot>; container: HTMLDivElement }> = [];

afterEach(() => {
  for (const { root, container } of mounted.splice(0)) {
    act(() => root.unmount());
    container.remove();
  }
});

function mount(
  {
    locale = "en",
    groups: nextGroups = [],
    servers: nextServers = [],
    onCreateGroup = noop,
    onReorderGroups = noop,
    onAssignGroup = noop,
    onReorderServers = noop,
  }: {
    locale?: "en" | "zh-CN";
    groups?: ServerGroup[];
    servers?: Server[];
    onCreateGroup?: (name: string) => Promise<void>;
    onReorderGroups?: (next: ServerGroup[]) => Promise<void>;
    onAssignGroup?: (serverId: string, groupId: string | null) => Promise<void>;
    onReorderServers?: (next: Server[]) => Promise<void>;
  } = {},
  { open = true }: { open?: boolean } = {},
) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);

  act(() => {
    root.render(
      <LocaleContext.Provider value={locale}>
        <ServerGroupsManager
          open={open}
          onOpenChange={noop}
          groups={nextGroups}
          servers={nextServers}
          onCreateGroup={onCreateGroup}
          onRenameGroup={noop}
          onDeleteGroup={noop}
          onReorderGroups={onReorderGroups}
          onAssignGroup={onAssignGroup}
          onReorderServers={onReorderServers}
        />
      </LocaleContext.Provider>,
    );
  });

  mounted.push({ root, container });
  // 对话框通过 portal 挂在 document.body 下
  return document.body;
}

const findButton = (scope: ParentNode, label: string) =>
  [...scope.querySelectorAll("button")].find((button) => button.textContent?.trim() === label);

function fireDnd(name: string, event: unknown) {
  const handler = dnd.current?.[name] as ((event: unknown) => void) | undefined;
  expect(handler, name).toBeDefined();
  act(() => {
    handler?.(event);
  });
}

const otherGroup: ServerGroup = {
  id: "g2",
  name: "Ops",
  sortOrder: 1,
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
};

const chipServer: Server = {
  ...servers[1]!,
  id: "s3",
  name: "Browser",
  groupId: "g1",
};

describe("ServerGroupsManager", () => {
  it("renders nothing while closed", () => {
    const body = mount({ groups, servers }, { open: false });
    expect(body.textContent).not.toContain("Manage Groups");
    expect(body.querySelector('[role="alertdialog"]')).toBeNull();
  });

  it("labels the manager in the interface language", () => {
    const body = mount({ groups, servers, locale: "zh-CN" });
    expect(body.textContent).toContain("管理分组");
    expect(body.textContent).toContain(
      "拖动分组标题可调整分组顺序；拖动服务器可调整组内顺序或在分组间移动。",
    );
    expect(body.textContent).toContain("未分组");
    expect(body.textContent).toContain("完成");
    expect(body.textContent).toContain("添加");
    expect(body.querySelector('input[placeholder="新分组名称"]')).not.toBeNull();
    expect(body.querySelector('button[aria-label="关闭"]')).not.toBeNull();
    expect(body.querySelector('button[aria-label="上移Dev"]')).not.toBeNull();
    expect(body.querySelector('button[aria-label="下移Dev"]')).not.toBeNull();
    expect(body.querySelector('button[aria-label="重命名Dev"]')).not.toBeNull();
    expect(body.querySelector('button[aria-label="删除Dev"]')).not.toBeNull();
    expect(body.textContent).not.toContain("Manage Groups");
  });

  it("renders no visible drag handles; groups and servers drag from their own surface", () => {
    const body = mount({
      groups: [groups[0]!, otherGroup],
      servers: [{ ...chipServer, groupId: "g1" }],
    });
    expect(body.querySelector('button[aria-label^="Drag to reorder"]')).toBeNull();
    expect(body.querySelector('[title="Drag to reorder group"]')).not.toBeNull();
    expect(body.querySelector('[data-server-id="s3"]')).not.toBeNull();
  });

  it("shows the empty hints in the interface language", () => {
    const body = mount({ locale: "zh-CN" });
    expect(body.textContent).toContain("还没有分组。在上方新建一个来整理服务器。");
    expect(body.textContent).toContain("没有未分组的服务器。");
  });

  it("translates a known failure fallback", async () => {
    const onCreateGroup = vi.fn(async () => {
      throw "boom";
    });
    const body = mount({ locale: "zh-CN", onCreateGroup });
    const input = body.querySelector<HTMLInputElement>('input[aria-label="新分组名称"]');
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;

    act(() => {
      setValue?.call(input, "Ops");
      input?.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      findButton(body, "添加")?.click();
    });

    expect(onCreateGroup).toHaveBeenCalledWith("Ops");
    expect(body.textContent).toContain("无法创建分组。");
  });
});

describe("ServerGroupsManager drag interactions", () => {
  it("reorders groups by dragging a header and shows an insertion line", async () => {
    const onReorderGroups = vi.fn<(next: ServerGroup[]) => Promise<void>>(async () => undefined);
    const body = mount({
      locale: "zh-CN",
      groups: [groups[0]!, otherGroup],
      onReorderGroups,
    });

    fireDnd("onDragStart", { active: { id: "group-drag:g1" } });
    fireDnd("onDragOver", {
      active: {
        id: "group-drag:g1",
        rect: { current: { translated: { top: 180, left: 0, width: 500, height: 40 } } },
      },
      activatorEvent: { clientX: 100, clientY: 150 },
      delta: { x: 0, y: 0 },
      over: {
        id: "group:g2",
        rect: { top: 80, left: 0, width: 500, height: 60, bottom: 140, right: 500 },
      },
    });
    expect(
      body
        .querySelector('[data-testid="group-drop-indicator"]')
        ?.getAttribute("data-group-drop-edge"),
    ).toBe("after");
    expect(body.querySelector('[data-testid="group-drag-overlay"]')?.textContent).toContain(
      "松开调整位置",
    );

    fireDnd("onDragEnd", { active: { id: "group-drag:g1" }, over: { id: "group:g2" } });
    await vi.waitFor(() => expect(onReorderGroups).toHaveBeenCalledTimes(1));
    expect(onReorderGroups.mock.calls[0]?.[0]?.map((group) => group.id)).toEqual(["g2", "g1"]);
  });

  it("clears group drag feedback on cancel without saving", () => {
    const onReorderGroups = vi.fn<(next: ServerGroup[]) => Promise<void>>(async () => undefined);
    const body = mount({
      locale: "zh-CN",
      groups: [groups[0]!, otherGroup],
      onReorderGroups,
    });

    fireDnd("onDragStart", { active: { id: "group-drag:g1" } });
    fireDnd("onDragMove", {
      active: {
        id: "group-drag:g1",
        rect: { current: { translated: { top: 180, left: 0, width: 500, height: 40 } } },
      },
      over: {
        id: "group:g2",
        rect: { top: 80, left: 0, width: 500, height: 60, bottom: 140, right: 500 },
      },
    });
    expect(body.querySelector('[data-testid="group-drop-indicator"]')).not.toBeNull();

    fireDnd("onDragCancel", {});
    expect(body.querySelector('[data-testid="group-drop-indicator"]')).toBeNull();
    expect(body.querySelector('[data-testid="group-drag-overlay"]')).toBeNull();
    expect(onReorderGroups).not.toHaveBeenCalled();
  });

  it("reorders servers inside a group with a before/after insertion indicator", async () => {
    const onReorderServers = vi.fn<(next: Server[]) => Promise<void>>(async () => undefined);
    const onAssignGroup = vi.fn<(serverId: string, groupId: string | null) => Promise<void>>(
      async () => undefined,
    );
    const body = mount({
      locale: "zh-CN",
      groups: [groups[0]!],
      servers: [
        { ...servers[1]!, id: "s2", name: "Filesystem", groupId: "g1" },
        { ...servers[1]!, id: "s3", name: "Browser", groupId: "g1" },
      ],
      onReorderServers,
      onAssignGroup,
    });

    fireDnd("onDragStart", { active: { id: "s3" } });
    fireDnd("onDragOver", {
      active: {
        id: "s3",
        rect: { current: { translated: { top: 0, left: 0, width: 100, height: 40 } } },
      },
      over: {
        id: "s2",
        rect: { top: 0, left: 120, width: 100, height: 40, bottom: 40, right: 220 },
      },
    });
    expect(
      body.querySelector('[data-server-id="s2"][data-drop-indicator="before"]'),
    ).not.toBeNull();
    expect(body.querySelector('[data-testid="server-drop-indicator"]')).not.toBeNull();
    expect(body.querySelector('[data-testid="server-drag-overlay"]')?.textContent).toContain(
      "松开调整位置",
    );

    fireDnd("onDragEnd", { active: { id: "s3" }, over: { id: "s2" } });
    await vi.waitFor(() => expect(onReorderServers).toHaveBeenCalledTimes(1));
    const next = onReorderServers.mock.calls[0]?.[0];
    expect(next?.map((server) => server.id)).toEqual(["s3", "s2"]);
    expect(next?.every((server) => server.groupId === "g1")).toBe(true);
    expect(onAssignGroup).not.toHaveBeenCalled();
  });

  it("uses the pointer position to insert after the target when dragging to the right", async () => {
    const onReorderServers = vi.fn<(next: Server[]) => Promise<void>>(async () => undefined);
    const body = mount({
      locale: "zh-CN",
      groups: [groups[0]!],
      servers: [
        { ...servers[1]!, id: "s2", name: "Filesystem", groupId: "g1" },
        { ...servers[1]!, id: "s3", name: "Browser", groupId: "g1" },
      ],
      onReorderServers,
    });

    const active = {
      id: "s2",
      rect: { current: { translated: { top: 0, left: 0, width: 100, height: 40 } } },
    };
    const over = {
      id: "s3",
      rect: { top: 0, left: 120, width: 100, height: 40, bottom: 40, right: 220 },
    };
    fireDnd("onDragStart", { active: { id: "s2" } });
    fireDnd("onDragOver", {
      active,
      over,
      activatorEvent: { clientX: 50, clientY: 20 },
      delta: { x: 400, y: 0 },
    });
    expect(body.querySelector('[data-server-id="s3"][data-drop-indicator="after"]')).not.toBeNull();

    fireDnd("onDragEnd", {
      active: { id: "s2" },
      over,
      activatorEvent: { clientX: 50, clientY: 20 },
      delta: { x: 400, y: 0 },
    });
    await vi.waitFor(() => expect(onReorderServers).toHaveBeenCalledTimes(1));
    const next = onReorderServers.mock.calls[0]?.[0];
    expect(next?.map((server) => server.id)).toEqual(["s3", "s2"]);
  });

  it("moves a server across groups and inserts it at the indicated edge", async () => {
    const onReorderServers = vi.fn<(next: Server[]) => Promise<void>>(async () => undefined);
    const onAssignGroup = vi.fn<(serverId: string, groupId: string | null) => Promise<void>>(
      async () => undefined,
    );
    const body = mount({
      locale: "zh-CN",
      groups: [groups[0]!, otherGroup],
      servers: [
        { ...servers[1]!, id: "s2", name: "Filesystem", groupId: "g1" },
        { ...servers[1]!, id: "s3", name: "Browser", groupId: "g2" },
      ],
      onReorderServers,
      onAssignGroup,
    });

    fireDnd("onDragStart", { active: { id: "s3" } });
    fireDnd("onDragOver", {
      active: {
        id: "s3",
        rect: { current: { translated: { top: 0, left: 0, width: 100, height: 40 } } },
      },
      over: {
        id: "s2",
        rect: { top: 0, left: 120, width: 100, height: 40, bottom: 40, right: 220 },
      },
    });
    expect(
      body.querySelector('[data-server-id="s2"][data-drop-indicator="before"]'),
    ).not.toBeNull();
    expect(body.querySelector('[data-testid="server-drag-overlay"]')?.textContent).toContain(
      "松开以移动到“Dev”",
    );

    fireDnd("onDragEnd", { active: { id: "s3" }, over: { id: "s2" } });
    await vi.waitFor(() => expect(onAssignGroup).toHaveBeenCalledTimes(1));
    expect(onAssignGroup).toHaveBeenCalledWith("s3", "g1");
    await vi.waitFor(() => expect(onReorderServers).toHaveBeenCalledTimes(1));
    const next = onReorderServers.mock.calls[0]?.[0];
    expect(next?.map((server) => server.id)).toEqual(["s3", "s2"]);
    expect(next?.find((server) => server.id === "s3")?.groupId).toBe("g1");
  });

  it("moves a server into an empty group and highlights the drop bucket", async () => {
    const onReorderServers = vi.fn<(next: Server[]) => Promise<void>>(async () => undefined);
    const onAssignGroup = vi.fn<(serverId: string, groupId: string | null) => Promise<void>>(
      async () => undefined,
    );
    const body = mount({
      locale: "zh-CN",
      groups: [groups[0]!, otherGroup],
      servers: [{ ...servers[1]!, id: "s2", name: "Filesystem", groupId: "g1" }],
      onReorderServers,
      onAssignGroup,
    });

    fireDnd("onDragStart", { active: { id: "s2" } });
    fireDnd("onDragOver", {
      active: {
        id: "s2",
        rect: { current: { translated: { top: 200, left: 0, width: 100, height: 40 } } },
      },
      over: {
        id: "group:g2",
        rect: { top: 40, left: 0, width: 400, height: 80, bottom: 120, right: 400 },
      },
    });
    expect(body.querySelector('[data-drop-target="true"]')?.textContent).toContain("Ops");
    expect(body.textContent).toContain("松开即可放到这里");
    expect(body.querySelector('[data-testid="server-drag-overlay"]')?.textContent).toContain(
      "松开以移动到“Ops”",
    );

    fireDnd("onDragEnd", { active: { id: "s2" }, over: { id: "group:g2" } });
    await vi.waitFor(() => expect(onAssignGroup).toHaveBeenCalledTimes(1));
    expect(onAssignGroup).toHaveBeenCalledWith("s2", "g2");
    expect(onReorderServers).not.toHaveBeenCalled();
  });
});
