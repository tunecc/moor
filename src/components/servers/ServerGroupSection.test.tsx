// @vitest-environment happy-dom

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { DndContext } from "@dnd-kit/core";
import { ServerGroupSection } from "@/components/servers/ServerGroupSection";
import { LocaleContext } from "@/contexts/LocaleContext";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const noop = vi.fn(async () => undefined);

interface MountOptions {
  isUngrouped?: boolean;
  count?: number;
  collapsed?: boolean;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
  onStartAll?: (() => Promise<void>) | undefined;
  onStopAll?: (() => Promise<void>) | undefined;
  startAllDisabled?: boolean;
  stopAllDisabled?: boolean;
  locale?: "en" | "zh-CN";
  name?: string;
}

const mounted: Array<{ root: ReturnType<typeof createRoot>; container: HTMLDivElement }> = [];

afterEach(() => {
  for (const { root, container } of mounted.splice(0)) {
    act(() => root.unmount());
    container.remove();
  }
});

function mount(options: MountOptions = {}) {
  const onToggleCollapse = vi.fn();
  const onMoveUp = vi.fn();
  const onMoveDown = vi.fn();
  const onStartAll =
    options.onStartAll === undefined ? vi.fn(async () => undefined) : options.onStartAll;
  const onStopAll =
    options.onStopAll === undefined ? vi.fn(async () => undefined) : options.onStopAll;

  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);

  act(() => {
    root.render(
      <LocaleContext.Provider value={options.locale ?? "en"}>
        <DndContext>
          <ServerGroupSection
            id={options.isUngrouped ? "__ungrouped__" : "g1"}
            name={options.name ?? (options.isUngrouped ? "Ungrouped" : "Dev")}
            isUngrouped={options.isUngrouped ?? false}
            count={options.count ?? 0}
            collapsed={options.collapsed ?? false}
            canMoveUp={options.canMoveUp ?? false}
            canMoveDown={options.canMoveDown ?? false}
            onToggleCollapse={onToggleCollapse}
            onRename={noop}
            onDelete={noop}
            onMoveUp={onMoveUp}
            onMoveDown={onMoveDown}
            onStartAll={onStartAll}
            onStopAll={onStopAll}
            startAllDisabled={options.startAllDisabled ?? false}
            stopAllDisabled={options.stopAllDisabled ?? false}
          >
            <div data-testid="content">content</div>
          </ServerGroupSection>
        </DndContext>
      </LocaleContext.Provider>,
    );
  });

  mounted.push({ root, container });
  return { container, onToggleCollapse, onMoveUp, onMoveDown, onStartAll, onStopAll };
}

function getStartAllButton(container: HTMLElement, name = "Dev") {
  return container.querySelector<HTMLButtonElement>(
    `button[aria-label="Start all servers in ${name}"]`,
  );
}

function getStopAllButton(container: HTMLElement, name = "Dev") {
  return container.querySelector<HTMLButtonElement>(
    `button[aria-label="Stop all servers in ${name}"]`,
  );
}

describe("ServerGroupSection group actions", () => {
  it("renders a start all button for a named group", () => {
    const { container } = mount({ count: 2 });
    const button = getStartAllButton(container);
    expect(button).not.toBeNull();
    expect(button?.getAttribute("title")).toBe("Start all servers in Dev");
  });

  it("does not render start all, stop all, move, rename, or delete for Ungrouped", () => {
    const { container } = mount({ isUngrouped: true, count: 2 });
    expect(getStartAllButton(container, "Ungrouped")).toBeNull();
    expect(getStopAllButton(container, "Ungrouped")).toBeNull();
    expect(container.querySelector('button[aria-label^="Move"]')).toBeNull();
    expect(container.querySelector('button[aria-label^="Rename"]')).toBeNull();
    expect(container.querySelector('button[aria-label^="Delete"]')).toBeNull();
  });

  it("renders a stop all button for a named group", () => {
    const { container } = mount({ count: 2 });
    const button = getStopAllButton(container);
    expect(button).not.toBeNull();
    expect(button?.getAttribute("title")).toBe("Stop all servers in Dev");
  });

  it("disables start all when startAllDisabled is true", () => {
    const { container } = mount({ count: 2, startAllDisabled: true });
    expect(getStartAllButton(container)?.disabled).toBe(true);
  });

  it("disables stop all when stopAllDisabled is true", () => {
    const { container } = mount({ count: 2, stopAllDisabled: true });
    expect(getStopAllButton(container)?.disabled).toBe(true);
  });

  it("calls onStartAll once and does not toggle collapse when clicked", async () => {
    const onStartAll = vi.fn(async () => undefined);
    const { container, onToggleCollapse } = mount({ count: 2, onStartAll });
    const button = getStartAllButton(container);
    expect(button).not.toBeNull();

    await act(async () => {
      button?.click();
    });

    expect(onStartAll).toHaveBeenCalledTimes(1);
    expect(onToggleCollapse).not.toHaveBeenCalled();
  });

  it("calls onStopAll once and does not toggle collapse when clicked", async () => {
    const onStopAll = vi.fn(async () => undefined);
    const { container, onToggleCollapse } = mount({ count: 2, onStopAll });
    const button = getStopAllButton(container);
    expect(button).not.toBeNull();

    await act(async () => {
      button?.click();
    });

    expect(onStopAll).toHaveBeenCalledTimes(1);
    expect(onToggleCollapse).not.toHaveBeenCalled();
  });
});

describe("ServerGroupSection header row collapse", () => {
  it("toggles collapse when the header row is clicked", () => {
    const { container, onToggleCollapse } = mount({ count: 2 });
    const header = container.querySelector('[role="button"]') as HTMLDivElement;
    act(() => {
      header.click();
    });
    expect(onToggleCollapse).toHaveBeenCalledTimes(1);
  });

  it("does not toggle collapse when move controls are clicked", () => {
    const { container, onToggleCollapse, onMoveUp, onMoveDown } = mount({
      count: 2,
      canMoveUp: true,
      canMoveDown: true,
    });

    act(() => {
      container.querySelector<HTMLButtonElement>('button[aria-label="Move Dev up"]')?.click();
      container.querySelector<HTMLButtonElement>('button[aria-label="Move Dev down"]')?.click();
    });

    expect(onMoveUp).toHaveBeenCalledTimes(1);
    expect(onMoveDown).toHaveBeenCalledTimes(1);
    expect(onToggleCollapse).not.toHaveBeenCalled();
  });

  it("toggles collapse with Enter and Space on the header row", () => {
    const { container, onToggleCollapse } = mount({ count: 2 });
    const header = container.querySelector('[role="button"]') as HTMLDivElement;

    act(() => {
      header.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      header.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true }));
    });

    expect(onToggleCollapse).toHaveBeenCalledTimes(2);
  });

  it("does not toggle collapse when keyboard events originate from an inner control", () => {
    const { container, onToggleCollapse } = mount({ count: 2 });
    const startAll = getStartAllButton(container);

    act(() => {
      startAll?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });

    expect(onToggleCollapse).not.toHaveBeenCalled();
  });

  it("keeps collapse icon and aria-expanded in sync", () => {
    const collapsed = mount({ count: 2, collapsed: true });
    const header = collapsed.container.querySelector('[role="button"]') as HTMLDivElement;
    expect(header.getAttribute("aria-expanded")).toBe("false");
    expect(collapsed.container.querySelector("svg")).not.toBeNull();

    const expanded = mount({ count: 2, collapsed: false });
    expect(expanded.container.querySelector('[role="button"]')?.getAttribute("aria-expanded")).toBe(
      "true",
    );
  });
});

describe("ServerGroupSection locale", () => {
  const header = (container: HTMLElement) =>
    container.querySelector('[role="button"]') as HTMLDivElement;

  it("labels the group actions in the interface language", () => {
    const { container } = mount({ count: 2, locale: "zh-CN" });
    expect(header(container).getAttribute("aria-label")).toBe("折叠Dev");
    expect(
      container.querySelector('button[title="启动 Dev 中的全部服务器"]')?.getAttribute("title"),
    ).toBe("启动 Dev 中的全部服务器");
    expect(container.querySelector('button[title="停止 Dev 中的全部服务器"]')).not.toBeNull();
    expect(container.querySelector('button[aria-label="重命名Dev"]')).not.toBeNull();
    expect(container.querySelector('button[aria-label="删除Dev"]')).not.toBeNull();
    expect(container.textContent).not.toContain("Start all servers");
  });

  it("uses the translated name for the ungrouped header", () => {
    const { container } = mount({
      isUngrouped: true,
      name: "未分组",
      count: 2,
      collapsed: true,
      locale: "zh-CN",
    });
    expect(header(container).getAttribute("aria-label")).toBe("展开未分组");
    expect(header(container).textContent).toContain("未分组");
  });

  it("shows the empty hint in the interface language", () => {
    const { container } = mount({ count: 0, collapsed: true, locale: "zh-CN" });
    expect(container.textContent).toContain("空分组——把服务器拖到这里。");
  });

  it("translates the delete confirmation for a single server", () => {
    const { container } = mount({ count: 1, locale: "zh-CN" });
    act(() => {
      container.querySelector<HTMLButtonElement>('button[title="删除Dev"]')?.click();
    });
    // 对话框通过 portal 挂在 document.body 下
    expect(document.body.textContent).toContain(
      "删除“Dev”？其中 1 个服务器将移到“未分组”，服务器本身不会被删除。",
    );
    expect(document.body.textContent).toContain("删除分组");
  });

  it("translates the delete confirmation for several servers", () => {
    const { container } = mount({ count: 3, locale: "zh-CN" });
    act(() => {
      container.querySelector<HTMLButtonElement>('button[title="删除Dev"]')?.click();
    });
    expect(document.body.textContent).toContain(
      "删除“Dev”？其中 3 个服务器将移到“未分组”，服务器本身不会被删除。",
    );
  });

  it("translates the rename dialog", () => {
    const { container } = mount({ count: 2, locale: "zh-CN" });
    act(() => {
      container.querySelector<HTMLButtonElement>('button[title="重命名Dev"]')?.click();
    });
    expect(document.body.textContent).toContain("请为“Dev”输入新名称。");
    expect(document.body.querySelector('input[aria-label="分组名称"]')).not.toBeNull();
    expect(document.body.textContent).toContain("保存");
  });
});
