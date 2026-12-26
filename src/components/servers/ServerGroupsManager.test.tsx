// @vitest-environment happy-dom

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { LocaleContext } from "@/contexts/LocaleContext";
import { ServerGroupsManager } from "@/components/servers/ServerGroupsManager";
import type { Server, ServerGroup } from "@moor/types";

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
  }: {
    locale?: "en" | "zh-CN";
    groups?: ServerGroup[];
    servers?: Server[];
    onCreateGroup?: (name: string) => Promise<void>;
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
          onReorderGroups={noop}
          onAssignGroup={noop}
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
      "创建、重命名、排序或删除分组。在分组之间拖动服务器即可移动。",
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
