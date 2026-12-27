// @vitest-environment happy-dom

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { DndContext } from "@dnd-kit/core";
import { SortableContext } from "@dnd-kit/sortable";
import { GROUP_ORDER_PREFIX, ServerGroupSection } from "@/components/servers/ServerGroupSection";
import { LocaleContext } from "@/contexts/LocaleContext";
import type { SelectionState } from "@/lib/server-groups";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const noop = vi.fn(async () => undefined);

interface MountOptions {
  isUngrouped?: boolean;
  count?: number;
  collapsed?: boolean;
  onStartAll?: (() => Promise<void>) | undefined;
  onStopAll?: (() => Promise<void>) | undefined;
  startAllDisabled?: boolean;
  stopAllDisabled?: boolean;
  selectionState?: SelectionState;
  selectionDisabled?: boolean;
  isDropTarget?: boolean;
  isGroupDragTarget?: boolean;
  onRename?: (name: string) => Promise<void>;
  onDelete?: () => Promise<void>;
  locale?: "en" | "zh-CN";
  name?: string;
}

const mounted: Array<{ root: ReturnType<typeof createRoot>; container: HTMLDivElement }> = [];

afterEach(() => {
  for (const { root, container } of mounted.splice(0)) {
    act(() => root.unmount());
    container.remove();
  }
  document.body.innerHTML = "";
});

function mount(options: MountOptions = {}) {
  const id = options.isUngrouped ? "__ungrouped__" : "g1";
  const onToggleCollapse = vi.fn();
  const onToggleSelectAll = vi.fn();
  const onRename = options.onRename ?? noop;
  const onDelete = options.onDelete ?? noop;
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
          <SortableContext items={[`${GROUP_ORDER_PREFIX}${id}`]}>
            <ServerGroupSection
              id={id}
              name={options.name ?? (options.isUngrouped ? "Ungrouped" : "Dev")}
              isUngrouped={options.isUngrouped ?? false}
              count={options.count ?? 0}
              collapsed={options.collapsed ?? false}
              onToggleCollapse={onToggleCollapse}
              onRename={onRename}
              onDelete={onDelete}
              onStartAll={onStartAll}
              onStopAll={onStopAll}
              startAllDisabled={options.startAllDisabled ?? false}
              stopAllDisabled={options.stopAllDisabled ?? false}
              selectionState={options.selectionState ?? "none"}
              selectionDisabled={options.selectionDisabled ?? false}
              onToggleSelectAll={onToggleSelectAll}
              isDropTarget={options.isDropTarget ?? false}
              isGroupDragTarget={options.isGroupDragTarget ?? false}
            >
              <div data-testid="content">content</div>
            </ServerGroupSection>
          </SortableContext>
        </DndContext>
      </LocaleContext.Provider>,
    );
  });

  mounted.push({ root, container });
  return {
    container,
    onToggleCollapse,
    onToggleSelectAll,
    onRename,
    onDelete,
    onStartAll,
    onStopAll,
  };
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

function getCollapseHeader(container: HTMLElement, name = "Dev") {
  return container.querySelector<HTMLElement>(
    `[role="button"][aria-label="Collapse ${name}"], [role="button"][aria-label="Expand ${name}"]`,
  );
}

function openMenu(container: HTMLElement, name = "Dev") {
  const button = container.querySelector<HTMLButtonElement>(
    `button[aria-label="More actions for ${name}"], button[aria-label="更多操作 ${name}"]`,
  );
  expect(button).not.toBeNull();
  act(() => {
    button?.click();
  });
}

function clickMenuItem(label: string) {
  const item = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
    (candidate) => candidate.textContent?.trim() === label,
  );
  expect(item, label).toBeDefined();
  act(() => {
    item?.click();
  });
}

const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;

describe("ServerGroupSection group actions", () => {
  it("renders start all, stop all and a drag handle for a named group", () => {
    const { container } = mount({ count: 2 });
    const start = getStartAllButton(container);
    expect(start).not.toBeNull();
    expect(start?.getAttribute("title")).toBe("Start all servers in Dev");
    expect(getStopAllButton(container)?.getAttribute("title")).toBe("Stop all servers in Dev");
    expect(container.querySelector('button[aria-label="Drag to reorder Dev"]')).not.toBeNull();
    expect(container.querySelector('button[aria-label="More actions for Dev"]')).not.toBeNull();
  });

  it("does not render group controls or drag handle for Ungrouped", () => {
    const { container } = mount({ isUngrouped: true, count: 2 });
    expect(getStartAllButton(container, "Ungrouped")).toBeNull();
    expect(getStopAllButton(container, "Ungrouped")).toBeNull();
    expect(container.querySelector('button[aria-label^="Drag to reorder"]')).toBeNull();
    expect(container.querySelector('button[aria-label^="More actions"]')).toBeNull();
    expect(container.querySelector('[role="menu"]')).toBeNull();
  });

  it("disables start all / stop all when requested", () => {
    const { container } = mount({ count: 2, startAllDisabled: true, stopAllDisabled: true });
    expect(getStartAllButton(container)?.disabled).toBe(true);
    expect(getStopAllButton(container)?.disabled).toBe(true);
  });

  it("calls onStartAll once without toggling collapse", async () => {
    const onStartAll = vi.fn(async () => undefined);
    const { container, onToggleCollapse } = mount({ count: 2, onStartAll });
    await act(async () => {
      getStartAllButton(container)?.click();
    });
    expect(onStartAll).toHaveBeenCalledTimes(1);
    expect(onToggleCollapse).not.toHaveBeenCalled();
  });

  it("calls onStopAll once without toggling collapse", async () => {
    const onStopAll = vi.fn(async () => undefined);
    const { container, onToggleCollapse } = mount({ count: 2, onStopAll });
    await act(async () => {
      getStopAllButton(container)?.click();
    });
    expect(onStopAll).toHaveBeenCalledTimes(1);
    expect(onToggleCollapse).not.toHaveBeenCalled();
  });
});

describe("ServerGroupSection selection checkbox", () => {
  it("toggles group selection without collapsing", () => {
    const { container, onToggleSelectAll, onToggleCollapse } = mount({ count: 2 });
    const checkbox = container.querySelector<HTMLElement>(
      '[role="checkbox"][aria-label="Select all servers in Dev"]',
    );
    expect(checkbox).not.toBeNull();
    expect(checkbox?.getAttribute("aria-checked")).toBe("false");
    act(() => {
      checkbox?.click();
    });
    expect(onToggleSelectAll).toHaveBeenCalledWith(true);
    expect(onToggleCollapse).not.toHaveBeenCalled();
  });

  it("reflects all / some selection states", () => {
    const all = mount({ count: 2, selectionState: "all" });
    expect(
      all.container
        .querySelector('[role="checkbox"][aria-label="Select all servers in Dev"]')
        ?.getAttribute("aria-checked"),
    ).toBe("true");

    const some = mount({ count: 2, selectionState: "some" });
    expect(
      some.container
        .querySelector('[role="checkbox"][aria-label="Select all servers in Dev"]')
        ?.getAttribute("aria-checked"),
    ).toBe("mixed");
  });

  it("disables group selection when there are no matching servers", () => {
    const { container } = mount({ count: 0, selectionDisabled: true });
    const checkbox = container.querySelector<HTMLButtonElement>(
      '[role="checkbox"][aria-label="Select all servers in Dev"]',
    );
    expect(checkbox?.disabled).toBe(true);
  });
});

describe("ServerGroupSection header row collapse", () => {
  it("toggles collapse when the collapse region is clicked", () => {
    const { container, onToggleCollapse } = mount({ count: 2 });
    const header = getCollapseHeader(container);
    expect(header).not.toBeNull();
    act(() => {
      header?.click();
    });
    expect(onToggleCollapse).toHaveBeenCalledTimes(1);
  });

  it("does not toggle collapse when header controls are activated", () => {
    const { container, onToggleCollapse } = mount({ count: 2 });
    act(() => {
      getStartAllButton(container)?.click();
      getStopAllButton(container)?.click();
      container
        .querySelector<HTMLButtonElement>('button[aria-label="Drag to reorder Dev"]')
        ?.click();
      container
        .querySelector<HTMLElement>('[role="checkbox"][aria-label="Select all servers in Dev"]')
        ?.click();
      container
        .querySelector<HTMLButtonElement>('button[aria-label="More actions for Dev"]')
        ?.click();
    });
    expect(onToggleCollapse).not.toHaveBeenCalled();
  });

  it("toggles collapse with Enter and Space on the collapse region", () => {
    const { container, onToggleCollapse } = mount({ count: 2 });
    const header = getCollapseHeader(container) as HTMLElement;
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
    const header = getCollapseHeader(collapsed.container) as HTMLElement;
    expect(header.getAttribute("aria-expanded")).toBe("false");
    expect(collapsed.container.querySelector("svg")).not.toBeNull();
    expect(collapsed.container.querySelector('[data-testid="content"]')).toBeNull();

    const expanded = mount({ count: 2, collapsed: false });
    expect(getCollapseHeader(expanded.container)?.getAttribute("aria-expanded")).toBe("true");
    expect(expanded.container.querySelector('[data-testid="content"]')).not.toBeNull();
  });
});

describe("ServerGroupSection drag target feedback", () => {
  it("highlights the partition and shows a destination hint when it is a drop target", () => {
    const { container } = mount({ count: 2, isDropTarget: true });
    const header = container.querySelector('[data-group-header="g1"]');
    expect(container.querySelector('[data-drop-target="true"]')).not.toBeNull();
    expect(header?.getAttribute("data-group-drag-target")).toBeNull();
    expect(container.textContent).toContain("Release to move to “Dev”");
  });

  it("highlights the group header when it is the group reorder target", () => {
    const { container } = mount({ count: 2, isGroupDragTarget: true });
    expect(
      container.querySelector('[data-group-header="g1"]')?.getAttribute("data-group-drag-target"),
    ).toBe("true");
  });
});

describe("ServerGroupSection group menu dialogs", () => {
  it("opens rename from the more menu and submits the trimmed name", async () => {
    const onRename = vi.fn(async () => undefined);
    const { container } = mount({ count: 2, onRename });
    openMenu(container);
    expect(document.body.querySelector('[role="menu"]')).not.toBeNull();
    clickMenuItem("Rename");

    expect(document.body.textContent).toContain("Rename group");
    const input = document.body.querySelector<HTMLInputElement>('input[aria-label="Group name"]');
    expect(input).not.toBeNull();
    act(() => {
      setValue?.call(input, "  Ops  ");
      input?.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const save = [...document.body.querySelectorAll<HTMLButtonElement>("button")].find(
      (button) => button.textContent?.trim() === "Save",
    );
    await act(async () => {
      save?.click();
    });
    expect(onRename).toHaveBeenCalledWith("Ops");
  });

  it("shows an inline error and stays open when rename fails", async () => {
    const onRename = vi.fn(async () => {
      throw new Error("Unable to rename group");
    });
    const { container } = mount({ count: 2, onRename });
    openMenu(container);
    clickMenuItem("Rename");
    const input = document.body.querySelector<HTMLInputElement>('input[aria-label="Group name"]');
    act(() => {
      setValue?.call(input, "Ops");
      input?.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const save = [...document.body.querySelectorAll<HTMLButtonElement>("button")].find(
      (button) => button.textContent?.trim() === "Save",
    );
    await act(async () => {
      save?.click();
    });
    expect(document.body.querySelector('[role="alert"]')?.textContent).toBe(
      "Unable to rename group",
    );
  });

  it("opens delete confirmation from the menu and calls onDelete", async () => {
    const onDelete = vi.fn(async () => undefined);
    const { container } = mount({ count: 1, onDelete });
    openMenu(container);
    clickMenuItem("Delete");
    expect(document.body.textContent).toContain("Delete group");
    const confirm = [...document.body.querySelectorAll<HTMLButtonElement>("button")].find(
      (button) => button.textContent?.trim() === "Delete",
    );
    await act(async () => {
      confirm?.click();
    });
    expect(onDelete).toHaveBeenCalledTimes(1);
  });
});

describe("ServerGroupSection locale", () => {
  const header = (container: HTMLElement) =>
    container.querySelector<HTMLElement>(
      '[role="button"][aria-label^="折叠"], [role="button"][aria-label^="展开"]',
    );

  it("labels the group actions in the interface language", () => {
    const { container } = mount({ count: 2, locale: "zh-CN" });
    expect(header(container)?.getAttribute("aria-label")).toBe("折叠Dev");
    expect(
      container.querySelector('button[title="启动 Dev 中的全部服务器"]')?.getAttribute("title"),
    ).toBe("启动 Dev 中的全部服务器");
    expect(container.querySelector('button[title="停止 Dev 中的全部服务器"]')).not.toBeNull();
    expect(container.querySelector('button[aria-label="拖动排序 Dev"]')).not.toBeNull();
    expect(container.querySelector('button[aria-label="更多操作 Dev"]')).not.toBeNull();
    expect(
      container.querySelector('[role="checkbox"][aria-label="选择 Dev 中全部服务器"]'),
    ).not.toBeNull();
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
    expect(header(container)?.getAttribute("aria-label")).toBe("展开未分组");
    expect(header(container)?.textContent).toContain("未分组");
    expect(
      container.querySelector('[role="checkbox"][aria-label="选择 未分组 中全部服务器"]'),
    ).not.toBeNull();
  });

  it("shows the empty hint and target hint in the interface language", () => {
    const { container } = mount({ count: 0, collapsed: true, locale: "zh-CN" });
    expect(container.textContent).toContain("空分组——把服务器拖到这里。");

    const target = mount({ count: 2, isDropTarget: true, locale: "zh-CN" });
    expect(target.container.textContent).toContain("松开以移动到“Dev”");
  });

  it("translates the delete confirmation for a single server", () => {
    const { container } = mount({ count: 1, locale: "zh-CN" });
    openMenu(container, "Dev");
    clickMenuItem("删除");
    expect(document.body.textContent).toContain(
      "删除“Dev”？其中 1 个服务器将移到“未分组”，服务器本身不会被删除。",
    );
    expect(document.body.textContent).toContain("删除分组");
  });

  it("translates the delete confirmation for several servers", () => {
    const { container } = mount({ count: 3, locale: "zh-CN" });
    openMenu(container, "Dev");
    clickMenuItem("删除");
    expect(document.body.textContent).toContain(
      "删除“Dev”？其中 3 个服务器将移到“未分组”，服务器本身不会被删除。",
    );
  });

  it("translates the rename dialog", () => {
    const { container } = mount({ count: 2, locale: "zh-CN" });
    openMenu(container, "Dev");
    clickMenuItem("重命名");
    expect(document.body.textContent).toContain("请为“Dev”输入新名称。");
    expect(document.body.querySelector('input[aria-label="分组名称"]')).not.toBeNull();
    expect(document.body.textContent).toContain("保存");
  });
});
