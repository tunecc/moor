// @vitest-environment happy-dom

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { LocaleContext } from "@/contexts/LocaleContext";
import { Servers } from "@/pages/Servers";
import type { Server, ServerGroup } from "@moor/types";

// 页面只负责把各 hook 的数据组织成界面;这里固定 hook 的返回,只验证页面自身的文案与交互。
const data = vi.hoisted(() => ({
  servers: [] as Server[],
  groups: [] as ServerGroup[],
  createGroup: vi.fn(async () => undefined),
}));

vi.mock("@/hooks/useServerHealth", () => ({ useServerHealth: () => ({ snapshots: [] }) }));
vi.mock("@/hooks/useServers", () => ({
  useServers: () => ({
    servers: data.servers,
    loading: false,
    serverActions: {},
    startServer: async () => undefined,
    stopServer: async () => undefined,
    removeServer: async () => undefined,
    reorderServers: async () => undefined,
    addServer: async () => undefined,
    updateServer: async () => undefined,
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
    renameGroup: async () => undefined,
    deleteGroup: async () => undefined,
    reorderGroups: async () => undefined,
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
vi.mock("./servers/ConfigImportPanel", () => ({ ConfigImportPanel: () => null }));
vi.mock("./servers/AddServerForm", () => ({ AddServerForm: () => null }));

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

const group: ServerGroup = {
  id: "g1",
  name: "Ops",
  sortOrder: 0,
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
};

const mounted: Array<{ root: ReturnType<typeof createRoot>; container: HTMLDivElement }> = [];

afterEach(() => {
  for (const { root, container } of mounted.splice(0)) {
    act(() => root.unmount());
    container.remove();
  }
  data.servers = [];
  data.groups = [];
  data.createGroup.mockClear();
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
  const button = (text: string) =>
    [...container.querySelectorAll("button")].find(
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

describe("Servers page locale", () => {
  it("labels the page and its actions in the interface language", () => {
    data.servers = [server];
    const { container, button } = mount();
    expect(container.textContent).toContain("未分组");
    expect(container.querySelector('[role="button"][aria-label="折叠未分组"]')).not.toBeNull();
    for (const label of ["新建分组", "管理分组", "添加服务器", "刷新", "导入 JSON", "扫描配置"]) {
      expect(button(label), label).toBeDefined();
    }
    expect(container.textContent).not.toContain("Add Group");
  });

  it("creates the default group with a localized name", () => {
    data.servers = [server];
    const { button } = mount();
    act(() => {
      button("新建分组")?.click();
    });
    expect(data.createGroup).toHaveBeenCalledWith("新建分组");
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
