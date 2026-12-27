// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { act, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { LocaleContext } from "@/contexts/LocaleContext";
import { Servers } from "@/pages/Servers";
import type { Server, ServerGroup } from "@moor/types";

const mocks = vi.hoisted(() => ({
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
}));
vi.mock("sonner", () => ({
  toast: { error: mocks.toastError, success: mocks.toastSuccess },
}));

// 捕获 DndContext 回调,用于在不依赖真实指针几何的前提下验证拖拽事件处理逻辑。
const dnd = vi.hoisted(() => ({ current: null as Record<string, unknown> | null }));
vi.mock("@dnd-kit/core", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@dnd-kit/core")>();
  return {
    ...actual,
    DndContext: (props: ComponentProps<typeof actual.DndContext>) => {
      dnd.current = props as unknown as Record<string, unknown>;
      return <actual.DndContext {...props} />;
    },
    // 真实 DragOverlay 依赖 DndContext 内部 active 状态；测试直接触发回调时用宿主容器
    // 渲染页面传入的预览子节点，以验证预览内容与清理逻辑。
    DragOverlay: ({ children }: ComponentProps<typeof actual.DragOverlay>) => (
      <div data-testid="drag-overlay-host">{children}</div>
    ),
  };
});

// 页面只负责把各 hook 的数据组织成界面;这里固定 hook 的返回,只验证页面自身的文案与交互。
const data = vi.hoisted(() => ({
  servers: [] as Server[],
  groups: [] as ServerGroup[],
  createGroup: vi.fn(async () => undefined),
  renameGroup: vi.fn(async () => undefined),
  deleteGroup: vi.fn(async () => undefined),
  reorderGroups: vi.fn<(groups: ServerGroup[]) => Promise<void>>(async () => undefined),
  updateServer: vi.fn(async (..._args: unknown[]) => undefined),
  startServer: vi.fn(async (..._args: unknown[]) => undefined),
  stopServer: vi.fn(async (..._args: unknown[]) => undefined),
  removeServer: vi.fn(async (..._args: unknown[]) => undefined),
  reorderServers: vi.fn<(servers: Server[]) => Promise<void>>(async () => undefined),
}));

vi.mock("@/hooks/useServerHealth", () => ({ useServerHealth: () => ({ snapshots: [] }) }));
vi.mock("@/hooks/useServers", () => ({
  useServers: () => ({
    servers: data.servers,
    loading: false,
    serverActions: {},
    startServer: data.startServer,
    stopServer: data.stopServer,
    removeServer: data.removeServer,
    reorderServers: data.reorderServers,
    addServer: async () => undefined,
    updateServer: data.updateServer,
    refresh: async () => undefined,
  }),
}));
vi.mock("@/hooks/useServerGroups", () => ({
  UNGROUPED_ID: "__ungrouped__",
  useServerGroups: () => ({
    groups: data.groups,
    loading: false,
    createError: null,
    renameError: null,
    createGroup: data.createGroup,
    renameGroup: data.renameGroup,
    deleteGroup: data.deleteGroup,
    reorderGroups: data.reorderGroups,
  }),
}));
vi.mock("@/hooks/useCollapsedGroups", () => ({
  useCollapsedGroups: () => ({ isCollapsed: () => false, toggle: () => undefined }),
}));
vi.mock("@/hooks/useConfigImport", () => ({
  useConfigImport: () => ({ scan: () => undefined }),
}));
vi.mock("@/hooks/useServerViewPreferences", () => ({
  useServerViewPreferences: () => ({ viewMode: "list", setViewMode: () => undefined }),
}));
const panel = vi.hoisted(() => ({ open: false }));
vi.mock("./servers/AddServerPanel", () => ({
  AddServerPanel: ({ open }: { open: boolean }) => {
    panel.open = open;
    return open ? <div data-testid="add-server-panel-stub" /> : null;
  },
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const server: Server = {
  id: "s1",
  name: "Tavily",
  connectionType: "http",
  status: "stopped",
  autoStart: false,
  url: "https://mcp.example/mcp",
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
};

const ungroupedServer: Server = {
  id: "s2",
  name: "Other",
  connectionType: "stdio",
  status: "running",
  autoStart: false,
  command: "node",
  args: ["server.js"],
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
};

const group: ServerGroup = {
  id: "g1",
  name: "Ops",
  sortOrder: 0,
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
};

const mounted: Array<{ root: ReturnType<typeof createRoot>; container: HTMLDivElement }> = [];

beforeEach(() => {
  vi.clearAllMocks();
  data.createGroup.mockReset().mockResolvedValue(undefined);
  data.renameGroup.mockReset().mockResolvedValue(undefined);
  data.deleteGroup.mockReset().mockResolvedValue(undefined);
  data.reorderGroups.mockReset().mockResolvedValue(undefined);
  data.updateServer.mockReset().mockResolvedValue(undefined);
  data.startServer.mockReset().mockResolvedValue(undefined);
  data.stopServer.mockReset().mockResolvedValue(undefined);
  data.removeServer.mockReset().mockResolvedValue(undefined);
  data.reorderServers.mockReset().mockResolvedValue(undefined);
  dnd.current = null;
  panel.open = false;
});

afterEach(() => {
  for (const { root, container } of mounted.splice(0)) {
    act(() => root.unmount());
    container.remove();
  }
  data.servers = [];
  data.groups = [];
  document.body.innerHTML = "";
});

function mount() {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <LocaleContext.Provider value="zh-CN">
            <Servers />
          </LocaleContext.Provider>
        </MemoryRouter>
      </QueryClientProvider>,
    );
  });
  mounted.push({ root, container });
  const button = (text: string, rootNode: ParentNode = container) =>
    [...rootNode.querySelectorAll<HTMLButtonElement>("button")].find(
      (candidate) => candidate.textContent?.trim() === text,
    );
  return { container, button };
}

const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;

function search(container: HTMLElement, value: string) {
  const input = container.querySelector<HTMLInputElement>('input[aria-label="搜索服务器"]');
  act(() => {
    setValue?.call(input, value);
    input?.dispatchEvent(new Event("input", { bubbles: true }));
  });
  return input;
}

function filterButtons(container: HTMLElement) {
  return [...container.querySelectorAll<HTMLButtonElement>('[aria-label="按分组筛选"] button')];
}

function filterChip(container: HTMLElement, name: string) {
  return filterButtons(container).find((candidate) =>
    candidate.textContent?.trim().startsWith(name),
  );
}

describe("Servers page locale", () => {
  it("labels the page actions without refresh or standalone import buttons", () => {
    data.servers = [server];
    const { container, button } = mount();
    expect(container.textContent).toContain("未分组");
    expect(container.querySelector('[role="button"][aria-label="折叠未分组"]')).not.toBeNull();
    for (const label of ["新建分组", "管理分组", "添加服务器"]) {
      expect(button(label), label).toBeDefined();
    }
    expect(button("刷新")).toBeUndefined();
    expect(button("导入")).toBeUndefined();
    expect(button("导入 JSON")).toBeUndefined();
    expect(button("扫描配置")).toBeUndefined();
    expect(container.textContent).not.toContain("Add Group");

    act(() => {
      button("添加服务器")?.click();
    });
    expect(panel.open).toBe(true);
    expect(container.querySelector('[data-testid="add-server-panel-stub"]')).not.toBeNull();
  });

  it("opens the unified add panel from the empty state and renders no selection controls", () => {
    data.servers = [];
    const { container } = mount();
    expect(container.querySelector('[role="checkbox"]')).toBeNull();
    expect(container.querySelector('[data-testid="bulk-action-bar"]')).toBeNull();
    const emptyCta = [...container.querySelectorAll<HTMLButtonElement>("button")].find(
      (candidate) => candidate.textContent?.includes("添加第一个服务器"),
    );
    expect(emptyCta).toBeDefined();
    act(() => {
      emptyCta?.click();
    });
    expect(panel.open).toBe(true);
  });

  it("creates a group through the naming dialog", async () => {
    data.servers = [server];
    const { button } = mount();
    act(() => {
      button("新建分组")?.click();
    });
    expect(document.body.textContent).toContain("请输入新分组的名称。");
    const createButton = () =>
      [...document.body.querySelectorAll<HTMLButtonElement>("button")].find(
        (candidate) => candidate.textContent?.trim() === "创建",
      );
    expect(createButton()?.disabled).toBe(true);
    expect(data.createGroup).not.toHaveBeenCalled();

    const input = document.body.querySelector<HTMLInputElement>('input[aria-label="分组名称"]');
    expect(input).not.toBeNull();
    act(() => {
      setValue?.call(input, "  运维  ");
      input?.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      createButton()?.click();
    });
    expect(data.createGroup).toHaveBeenCalledWith("运维");
  });

  it("keeps the create dialog open and shows an inline error when creation fails", async () => {
    data.servers = [server];
    data.createGroup.mockRejectedValueOnce(new Error("Unable to create group"));
    const { button } = mount();
    act(() => {
      button("新建分组")?.click();
    });
    const input = document.body.querySelector<HTMLInputElement>('input[aria-label="分组名称"]');
    act(() => {
      setValue?.call(input, "运维");
      input?.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const createButton = [...document.body.querySelectorAll<HTMLButtonElement>("button")].find(
      (candidate) => candidate.textContent?.trim() === "创建",
    );
    await act(async () => {
      createButton?.click();
    });
    expect(document.body.querySelector('[role="alert"]')?.textContent).toBe("无法创建分组。");
    expect(document.body.querySelector('input[aria-label="分组名称"]')).not.toBeNull();
    expect(mocks.toastError).toHaveBeenCalledWith("无法创建分组。");
  });

  it("shows the empty-group hint in the interface language", () => {
    data.servers = [server];
    data.groups = [group];
    const { container } = mount();
    expect(container.textContent).toContain("这个分组里还没有服务器——把服务器拖到这里。");
  });

  it("reports an empty search in the interface language and clears it", () => {
    data.servers = [server];
    const { container, button } = mount();
    const input = search(container, "zzz");
    expect(container.textContent).toContain("没有匹配“zzz”的服务器");
    expect(button("清除搜索")).toBeDefined();

    act(() => {
      button("清除搜索")?.click();
    });
    expect(container.textContent).not.toContain("没有匹配");
    expect(input?.value).toBe("");
    expect(container.textContent).toContain("Tavily");
  });
});

describe("Servers page group filter bar", () => {
  it("shows all / named / ungrouped chips with search-aware counts and filters visible partitions", () => {
    data.groups = [group];
    data.servers = [{ ...server, groupId: "g1" }, ungroupedServer];
    const { container, button } = mount();

    expect(filterButtons(container).map((item) => item.textContent?.trim())).toEqual([
      "全部2",
      "Ops1",
      "未分组1",
    ]);
    expect(filterChip(container, "全部")?.getAttribute("aria-pressed")).toBe("true");

    act(() => {
      filterChip(container, "Ops")?.click();
    });
    expect(filterChip(container, "Ops")?.getAttribute("aria-pressed")).toBe("true");
    expect(container.textContent).toContain("Tavily");
    expect(container.textContent).not.toContain("Other");

    search(container, "Tavily");
    expect(filterButtons(container).map((item) => item.textContent?.trim())).toEqual([
      "全部1",
      "Ops1",
      "未分组0",
    ]);

    act(() => {
      filterChip(container, "未分组")?.click();
    });
    expect(container.textContent).toContain("当前分组没有匹配“Tavily”的服务器");
    act(() => {
      button("清除搜索")?.click();
    });
    expect(container.textContent).toContain("Other");
    expect(container.textContent).not.toContain("Tavily");
    expect(filterChip(container, "未分组")?.getAttribute("aria-pressed")).toBe("true");
  });

  it("restores all partitions when switching back to All", () => {
    data.groups = [group];
    data.servers = [{ ...server, groupId: "g1" }, ungroupedServer];
    const { container } = mount();

    act(() => {
      filterChip(container, "Ops")?.click();
    });
    expect(container.textContent).not.toContain("Other");

    act(() => {
      filterChip(container, "全部")?.click();
    });
    expect(container.textContent).toContain("Other");
    expect(container.textContent).toContain("Tavily");
  });
});

describe("Servers page drag and drop handlers", () => {
  const secondGroup: ServerGroup = {
    id: "g2",
    name: "Dev",
    sortOrder: 1,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
  };

  function fireDnd(name: string, event: unknown) {
    const handler = dnd.current?.[name] as ((event: unknown) => void) | undefined;
    expect(handler, name).toBeDefined();
    act(() => {
      handler?.(event);
    });
  }

  it("does not render group reorder drag handles on the servers page", () => {
    data.groups = [group, secondGroup];
    data.servers = [server];
    const { container } = mount();
    expect(container.querySelector('button[aria-label="拖动排序 Ops"]')).toBeNull();
    expect(container.querySelector('button[aria-label="拖动排序 Dev"]')).toBeNull();
    expect(data.reorderGroups).not.toHaveBeenCalled();
  });

  it("moves a server to a partition when dropped on the group area", async () => {
    data.groups = [group];
    data.servers = [server];
    mount();

    fireDnd("onDragEnd", { active: { id: "s1" }, over: { id: "group:g1" } });
    await vi.waitFor(() => expect(data.updateServer).toHaveBeenCalledTimes(1));
    expect(data.updateServer).toHaveBeenCalledWith({ id: "s1", updates: { groupId: "g1" } });
    expect(data.reorderServers).not.toHaveBeenCalled();
  });

  it("moves a server to the hovered server's group without reordering when order is unchanged", async () => {
    data.groups = [group, secondGroup];
    data.servers = [{ ...server, groupId: "g2" }, ungroupedServer];
    mount();

    fireDnd("onDragEnd", { active: { id: "s2" }, over: { id: "s1" } });
    await vi.waitFor(() => expect(data.updateServer).toHaveBeenCalledTimes(1));
    expect(data.updateServer).toHaveBeenCalledWith({ id: "s2", updates: { groupId: "g2" } });
    expect(data.reorderServers).not.toHaveBeenCalled();
  });

  it("moves a server across groups and inserts it at the indicated edge", async () => {
    data.groups = [group, secondGroup];
    data.servers = [{ ...server, groupId: "g2" }, ungroupedServer];
    const { container } = mount();

    fireDnd("onDragStart", { active: { id: "s2" } });
    fireDnd("onDragOver", {
      active: {
        id: "s2",
        rect: { current: { translated: { top: 0, left: 0, width: 100, height: 40 } } },
      },
      over: {
        id: "s1",
        rect: { top: 60, left: 0, width: 100, height: 40, bottom: 100, right: 100 },
      },
    });
    expect(container.querySelector('[data-drop-indicator="before"]')).not.toBeNull();
    expect(container.querySelector('[data-drop-target="true"]')).not.toBeNull();

    fireDnd("onDragEnd", { active: { id: "s2" }, over: { id: "s1" } });
    await vi.waitFor(() => expect(data.updateServer).toHaveBeenCalledTimes(1));
    expect(data.updateServer).toHaveBeenCalledWith({ id: "s2", updates: { groupId: "g2" } });
    await vi.waitFor(() => expect(data.reorderServers).toHaveBeenCalledTimes(1));
    const next = data.reorderServers.mock.calls[0]?.[0];
    expect(next?.map((item) => item.id)).toEqual(["s2", "s1"]);
    expect(next?.find((item) => item.id === "s2")?.groupId).toBe("g2");
  });

  it("updates the insertion edge while moving inside the same target card", () => {
    data.servers = [server, ungroupedServer];
    const { container } = mount();

    fireDnd("onDragStart", { active: { id: "s1" } });
    fireDnd("onDragOver", {
      active: {
        id: "s1",
        rect: { current: { translated: { top: 0, left: 0, width: 100, height: 40 } } },
      },
      over: {
        id: "s2",
        rect: { top: 60, left: 0, width: 100, height: 40, bottom: 100, right: 100 },
      },
    });
    expect(container.querySelector('[data-drop-indicator="before"]')).not.toBeNull();

    fireDnd("onDragMove", {
      active: {
        id: "s1",
        rect: { current: { translated: { top: 90, left: 0, width: 100, height: 40 } } },
      },
      over: {
        id: "s2",
        rect: { top: 60, left: 0, width: 100, height: 40, bottom: 100, right: 100 },
      },
    });
    expect(container.querySelector('[data-drop-indicator="after"]')).not.toBeNull();
    expect(container.querySelector('[data-drop-indicator="before"]')).toBeNull();

    fireDnd("onDragCancel", {});
  });

  it("reorders servers inside the same group without assigning a group", async () => {
    data.servers = [server, ungroupedServer];
    mount();

    fireDnd("onDragEnd", { active: { id: "s1" }, over: { id: "s2" } });
    await vi.waitFor(() => expect(data.reorderServers).toHaveBeenCalledTimes(1));
    const next = data.reorderServers.mock.calls[0]?.[0];
    expect(next?.map((item) => item.id)).toEqual(["s2", "s1"]);
    expect(data.updateServer).not.toHaveBeenCalled();
  });

  it("shows a destination hint while hovering another group and clears it on cancel without mutating", () => {
    data.groups = [group];
    data.servers = [server];
    const { container } = mount();

    fireDnd("onDragStart", { active: { id: "s1" } });
    fireDnd("onDragOver", { active: { id: "s1" }, over: { id: "group:g1" } });
    expect(container.querySelector('[data-drop-target="true"]')).not.toBeNull();
    expect(container.textContent).toContain("松开以移动到“Ops”");
    expect(container.querySelector('[data-testid="server-drag-overlay"]')?.textContent).toContain(
      "松开以移动到“Ops”",
    );

    fireDnd("onDragCancel", {});
    expect(container.querySelector('[data-drop-target="true"]')).toBeNull();
    expect(container.textContent).not.toContain("松开以移动到“Ops”");
    expect(data.updateServer).not.toHaveBeenCalled();
    expect(data.reorderServers).not.toHaveBeenCalled();
  });

  it("shows a same-group insertion indicator while dragging over another server", () => {
    data.servers = [server, ungroupedServer];
    const { container } = mount();

    fireDnd("onDragStart", { active: { id: "s1" } });
    fireDnd("onDragOver", {
      active: {
        id: "s1",
        rect: { current: { translated: { top: 0, left: 0, width: 100, height: 40 } } },
      },
      over: {
        id: "s2",
        rect: { top: 60, left: 0, width: 100, height: 40, bottom: 100, right: 100 },
      },
    });
    expect(container.querySelector('[data-testid="drop-indicator"]')).not.toBeNull();
    expect(container.querySelector('[data-drop-indicator="before"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="server-drag-overlay"]')?.textContent).toContain(
      "松开调整位置",
    );

    fireDnd("onDragCancel", {});
    expect(container.querySelector('[data-testid="drop-indicator"]')).toBeNull();
    expect(container.querySelector('[data-testid="server-drag-overlay"]')).toBeNull();
  });

  it("reports an error toast when moving a server fails", async () => {
    data.groups = [group];
    data.servers = [server];
    data.updateServer.mockRejectedValueOnce(new Error("boom"));
    mount();

    fireDnd("onDragEnd", { active: { id: "s1" }, over: { id: "group:g1" } });
    await vi.waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith("boom"));
  });

  it("renders a non-interactive drag preview while dragging and removes it after cancel or drop", () => {
    data.servers = [server];
    const { container } = mount();

    fireDnd("onDragStart", { active: { id: "s1" } });
    const preview = container.querySelector('[data-testid="server-drag-overlay"]');
    expect(preview).not.toBeNull();
    expect(preview?.className).toContain("pointer-events-none");
    expect(preview?.textContent).toContain("Tavily");
    expect(preview?.textContent).toContain("http");

    fireDnd("onDragCancel", {});
    expect(container.querySelector('[data-testid="server-drag-overlay"]')).toBeNull();

    fireDnd("onDragStart", { active: { id: "s1" } });
    expect(container.querySelector('[data-testid="server-drag-overlay"]')).not.toBeNull();
    fireDnd("onDragEnd", { active: { id: "s1" }, over: { id: "s1" } });
    expect(container.querySelector('[data-testid="server-drag-overlay"]')).toBeNull();
  });
});
