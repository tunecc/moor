// @vitest-environment happy-dom

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { LocaleContext } from "@/contexts/LocaleContext";
import { ServerCard, ServerCardError } from "@/components/servers/ServerCard";
import type { Server, ServerHealth } from "@moor/types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const data = vi.hoisted(() => {
  const snapshot: {
    state: string;
    authorizationUrl: string | null;
    errorCode: string | null;
    errorMessage: string | null;
  } = { state: "not_required", authorizationUrl: null, errorCode: null, errorMessage: null };
  const start = vi.fn(async () => "https://as.example/authorize?state=s");
  return { snapshot, start };
});

vi.mock("@/hooks/useServerAuthorization", () => ({
  useServerAuthorization: () => ({
    authorization: data.snapshot,
    start: data.start,
  }),
}));

const useSnapshot = (overrides: Partial<typeof data.snapshot>) => {
  data.snapshot = {
    state: "not_required",
    authorizationUrl: null,
    errorCode: null,
    errorMessage: null,
    ...overrides,
  };
};

const baseServer: Server = {
  id: "s1",
  name: "My Server",
  connectionType: "stdio",
  status: "running",
  autoStart: false,
  command: "node",
  args: ["server.js"],
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
};

const healthy: ServerHealth = {
  serverId: "s1",
  status: "healthy",
  checkedAt: "2026-01-01T00:00:00Z",
  consecutiveFailures: 0,
  errorMessage: null,
};

const server: Server = {
  id: "server-1",
  name: "Tavily",
  connectionType: "http",
  status: "error",
  autoStart: false,
  url: "https://mcp.example/mcp",
  errorMessage: "Authorization required (HTTP 401)\nHTTP request failed: 401 Unauthorized",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const noop = async () => undefined;

const mountedCards: Array<{ root: ReturnType<typeof createRoot>; container: HTMLDivElement }> = [];

afterEach(() => {
  for (const { root, container } of mountedCards.splice(0)) {
    act(() => root.unmount());
    container.remove();
  }
});

function LocationProbe() {
  return <span data-testid="location">{useLocation().pathname}</span>;
}

interface MountOptions {
  withDragHandle?: boolean;
  onRemove?: (id: string) => Promise<void>;
  locale?: "en" | "zh-CN";
}

function mountCard(
  server: Server,
  { withDragHandle = false, onRemove = noop, locale = "en" }: MountOptions = {},
) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(
      // The card's remove flow goes through react-query, so it needs a client.
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={["/servers"]}>
          <LocaleContext.Provider value={locale}>
            <Routes>
              <Route path="/servers" element={<LocationProbe />} />
              <Route path="/servers/:id" element={<LocationProbe />} />
            </Routes>
            <ServerCard
              server={server}
              onStart={noop}
              onStop={noop}
              onRemove={onRemove}
              dragHandle={
                withDragHandle ? (
                  <button type="button" title={`Reorder ${server.name}`}>
                    drag
                  </button>
                ) : undefined
              }
            />
          </LocaleContext.Provider>
        </MemoryRouter>
      </QueryClientProvider>,
    );
  });
  const location = () => container.querySelector('[data-testid="location"]')?.textContent ?? "";
  const click = (el: Element | null) => {
    act(() => {
      el?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    });
  };
  const button = (text: string) =>
    [...container.querySelectorAll("button")].find((candidate) => candidate.textContent === text);
  mountedCards.push({ root, container });
  return { container, root, location, click, button };
}

function renderCard(
  server: Server,
  variant?: "full" | "compact",
  health?: ServerHealth,
  locale: "en" | "zh-CN" = "en",
) {
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <LocaleContext.Provider value={locale}>
          <ServerCard
            server={server}
            health={health}
            variant={variant}
            onStart={noop}
            onStop={noop}
            onRemove={noop}
          />
        </LocaleContext.Provider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function renderError() {
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <LocaleContext.Provider value="en">
          <ServerCardError server={server} />
        </LocaleContext.Provider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("ServerCard status badge", () => {
  it("shows the Running status badge in the full (list) variant", () => {
    const markup = renderCard(baseServer, "full");
    expect(markup).toContain("Running");
  });

  it("hides the Running status badge in the compact (grid) variant", () => {
    const markup = renderCard(baseServer, "compact");
    expect(markup).not.toContain("Stopped");
  });

  it("hides the Stopped status badge in the compact (grid) variant", () => {
    const markup = renderCard({ ...baseServer, status: "stopped" }, "compact");
    expect(markup).not.toContain("Stopped");
  });

  it("still shows the Stopped status badge in the full (list) variant", () => {
    const markup = renderCard({ ...baseServer, status: "stopped" }, "full");
    expect(markup).toContain("Stopped");
  });
});

describe("ServerCard health badge", () => {
  it("shows the health badge next to the status in the full (list) variant", () => {
    const markup = renderCard(baseServer, "full", healthy);
    expect(markup).toContain("Healthy");
  });

  it("hides the health badge in the compact (grid) variant, like the status badge", () => {
    const markup = renderCard(baseServer, "compact", healthy);
    expect(markup).not.toContain("Healthy");
  });

  it("renders no health badge before the first check", () => {
    const markup = renderCard(baseServer, "full", { ...healthy, status: "unknown" });
    expect(markup).not.toContain("Not checked");
  });

  it("reports a failed health check", () => {
    const markup = renderCard(baseServer, "full", {
      ...healthy,
      status: "unhealthy",
      consecutiveFailures: 3,
      errorMessage: "timeout",
    });
    expect(markup).toContain("Health check failed");
  });
});

describe("ServerCard click-to-details", () => {
  it("removes the details icon button", () => {
    const markup = renderCard(baseServer, "full");
    expect(markup).not.toContain("Server details");
    // 详情入口是卡片本身(role="link"),不再是独立的按钮
    const controls = [...markup.matchAll(/<(?:button|a)\s[^>]*>/g)].map(([tag]) => tag);
    expect(controls.some((tag) => tag.includes("Open details"))).toBe(false);
    expect(markup).toContain('aria-label="Open details for My Server"');
  });

  it("renders the card as a keyboard-accessible link target", () => {
    const markup = renderCard(baseServer, "full");
    expect(markup).toContain('role="link"');
    expect(markup).toContain('tabindex="0"');
    expect(markup).toContain("cursor-pointer");
  });

  it("keeps the start/stop and remove buttons", () => {
    const markup = renderCard(baseServer, "full");
    // running server → Stop button
    expect(markup).toContain("Stop server");
    expect(markup).toContain("Remove My Server");
  });

  it("navigates to the server detail page when the card is clicked", () => {
    const { container, location, click } = mountCard(baseServer);
    expect(location()).toBe("/servers");
    click(container.querySelector('[role="link"]'));
    expect(location()).toBe("/servers/s1");
  });

  it("navigates to the detail page on Enter key", () => {
    const { container, location } = mountCard(baseServer);
    act(() => {
      container
        .querySelector('[role="link"]')
        ?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    expect(location()).toBe("/servers/s1");
  });

  it("navigates to the detail page on Space key", () => {
    const { container, location } = mountCard(baseServer);
    act(() => {
      container
        .querySelector('[role="link"]')
        ?.dispatchEvent(
          new KeyboardEvent("keydown", { key: " ", bubbles: true, cancelable: true }),
        );
    });
    expect(location()).toBe("/servers/s1");
  });

  it("does not navigate when the stop button is clicked", () => {
    const { container, location, click } = mountCard(baseServer);
    click(container.querySelector('[title="Stop server"]'));
    expect(location()).toBe("/servers");
  });

  it("does not navigate when Enter is pressed on a control button", () => {
    const { container, location } = mountCard(baseServer);
    act(() => {
      container
        .querySelector('[title="Stop server"]')
        ?.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
        );
    });
    expect(location()).toBe("/servers");
  });

  it("does not navigate during remove confirmation", () => {
    const { container, location, click } = mountCard(baseServer);
    click(container.querySelector('[title="Remove server"]'));
    // 确认行已出现；此时点击卡片不应跳转
    click(container.querySelector('[role="link"]'));
    expect(location()).toBe("/servers");
  });

  it("does not navigate when the drag handle is clicked", () => {
    const { container, location, click } = mountCard(baseServer, { withDragHandle: true });
    click(container.querySelector('[title="Reorder My Server"]'));
    expect(location()).toBe("/servers");
  });
});

describe("ServerCard error actions", () => {
  // 上游把授权、日志等操作放进了错误条;它们位于可点击的卡片内,只能执行自身动作
  it("authorizes without navigating to the detail page", async () => {
    useSnapshot({ state: "required" });
    data.start.mockClear();
    const { location, button } = mountCard(server);
    expect(button("Authorize")).toBeDefined();
    // 授权走 react-query 的 mutation,状态更新经 setTimeout(0) 派发
    await act(async () => {
      button("Authorize")?.dispatchEvent(
        new MouseEvent("click", { bubbles: true, cancelable: true }),
      );
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(data.start).toHaveBeenCalledTimes(1);
    expect(location()).toBe("/servers");
  });

  it("copies the pending authorization link without navigating", async () => {
    useSnapshot({
      state: "authorizing",
      authorizationUrl: "https://as.example/authorize?state=s",
    });
    const { container, location, button } = mountCard(server);
    expect(button("Copy authorization link")).toBeDefined();
    // 复制完成后按钮会更新自身状态
    await act(async () => {
      button("Copy authorization link")?.dispatchEvent(
        new MouseEvent("click", { bubbles: true, cancelable: true }),
      );
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(container.textContent).toContain("Copied");
    expect(location()).toBe("/servers");
  });

  it("opens the log without navigating, with or without an authorization error", () => {
    useSnapshot({ state: "required" });
    const authorization = mountCard(server);
    expect(authorization.button("Open Logs")).toBeDefined();
    authorization.click(authorization.button("Open Logs") ?? null);
    expect(authorization.location()).toBe("/servers");

    useSnapshot({});
    const plain = mountCard({ ...server, errorMessage: "spawn node ENOENT" });
    expect(plain.button("Open Logs")).toBeDefined();
    plain.click(plain.button("Open Logs") ?? null);
    expect(plain.location()).toBe("/servers");
  });

  it("toggles the diagnostic details without navigating", () => {
    useSnapshot({});
    const { container, location, click } = mountCard(server);
    const summary = container.querySelector("summary");
    expect(summary).not.toBeNull();
    click(summary);
    expect(location()).toBe("/servers");
  });

  it("still navigates when the card body is clicked in the error state", () => {
    useSnapshot({ state: "required" });
    const { container, location, click } = mountCard(server);
    click(container.querySelector('[role="link"]'));
    expect(location()).toBe("/servers/server-1");
  });

  it("still navigates through the banner's own details button after a failed authorization", async () => {
    useSnapshot({ state: "required" });
    data.start.mockRejectedValueOnce(new Error("Dynamic client registration was rejected"));
    const { container, location, click, button } = mountCard(server);
    await act(async () => {
      button("Authorize")?.dispatchEvent(
        new MouseEvent("click", { bubbles: true, cancelable: true }),
      );
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(container.textContent).toContain("Dynamic client registration was rejected");
    click(button("Server details") ?? null);
    expect(location()).toBe("/servers/server-1");
  });
});

describe("ServerCard locale", () => {
  const labels = (container: HTMLElement) =>
    [...container.querySelectorAll("button")].map((candidate) => candidate.textContent?.trim());

  it("labels the running card in the interface language", () => {
    const markup = renderCard(baseServer, "full", healthy, "zh-CN");
    expect(markup).toContain("运行中");
    expect(markup).toContain('title="停止服务器"');
    expect(markup).toContain('aria-label="移除 My Server"');
    expect(markup).toContain('aria-label="打开 My Server 的详情"');
    expect(markup).not.toContain("Stop server");
  });

  it("asks for removal confirmation in the interface language", () => {
    const { container, click } = mountCard(baseServer, { locale: "zh-CN" });
    click(container.querySelector('[title="移除服务器"]'));
    expect(container.textContent).toContain("移除“My Server”？此操作无法撤销。");
    expect(labels(container)).toContain("取消");
    expect(labels(container)).toContain("移除");
  });

  it("offers authorization in the interface language", () => {
    useSnapshot({ state: "required" });
    const markup = renderCard(server, "full", undefined, "zh-CN");
    expect(markup).toContain("需要授权");
    expect(markup).toContain(">授权<");
    expect(markup).toContain("打开日志");
    expect(markup).toContain("诊断详情");
    expect(markup).not.toContain(">Authorize<");
  });

  it("hides the authorization entry when the server is no longer in an error state", () => {
    useSnapshot({ state: "required" });
    const markup = renderCard({ ...server, status: "stopped", errorMessage: undefined }, "full");
    expect(markup).not.toContain(">Authorize<");
  });
});

describe("ServerCard remove flow", () => {
  it("withdraws the confirm buttons while a removal is in flight", async () => {
    let finishRemove: (() => void) | undefined;
    const onRemove = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finishRemove = resolve;
        }),
    );
    const { container, click } = mountCard(baseServer, { onRemove });
    const confirmButton = () =>
      [...container.querySelectorAll("button")].find((button) => button.textContent === "Remove");

    click(container.querySelector('[title="Remove server"]'));
    expect(confirmButton()).toBeDefined();
    // 确认后走 react-query 的 mutation:mutationFn 在微任务里执行,
    // pending 状态则由 react-query 经 setTimeout(0) 派发
    await act(async () => {
      confirmButton()?.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(onRemove).toHaveBeenCalledTimes(1);
    // 确认按钮立刻消失,移除期间无法再次提交
    expect(confirmButton()).toBeUndefined();

    await act(async () => {
      finishRemove?.();
    });
  });
});

describe("ServerCard group controls", () => {
  it("does not render any group menu or inline selector", () => {
    const markup = renderToStaticMarkup(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <ServerCard
            server={baseServer}
            variant="full"
            onStart={noop}
            onStop={noop}
            onRemove={noop}
          />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    // 卡片不再有分组选择行、溢出菜单触发器或 FolderInput 图标。
    expect(markup).not.toContain("Move to group");
    expect(markup).not.toContain("FolderInput");
    expect(markup).not.toContain("Move My Server to group");
    expect(markup).not.toContain('role="menu"');
  });

  it("keeps only start/stop and remove buttons in the control area", () => {
    const markup = renderCard(baseServer, "full");
    expect(markup).toContain("Stop server");
    expect(markup).toContain("Remove My Server");
    // 控制区只有这两个按钮(Start 在停止态出现)。
    const stoppedMarkup = renderCard({ ...baseServer, status: "stopped" }, "full");
    expect(stoppedMarkup).toContain("Start server");
    expect(stoppedMarkup).toContain("Remove My Server");
  });
});

describe("ServerCardError", () => {
  it("keeps the raw diagnostic when authorization is not involved", () => {
    useSnapshot({});
    const markup = renderError();
    expect(markup).toContain("Authorization required (HTTP 401)");
    expect(markup).not.toContain(">Authorize<");
  });

  it("offers in-place authorization instead of a bare start failure", () => {
    useSnapshot({ state: "required" });
    const markup = renderError();
    expect(markup).toContain(">Authorization required<");
    expect(markup).toContain(">Authorize<");
  });

  it("shows why authorization failed and still offers a retry", () => {
    useSnapshot({ state: "error", errorMessage: "Dynamic client registration was rejected" });
    const markup = renderError();
    expect(markup).toContain("Dynamic client registration was rejected");
    expect(markup).not.toContain(">Authorization required<");
    expect(markup).toContain(">Authorize<");
  });

  it("offers the pending link while waiting for the browser", () => {
    useSnapshot({
      state: "authorizing",
      authorizationUrl: "https://as.example/authorize?state=s",
    });
    const markup = renderError();
    expect(markup).toContain("Waiting for browser");
    expect(markup).toContain("Copy authorization link");
    expect(markup).not.toContain(">Authorize<");
  });

  it("asks to start the server once the rejected grant has been replaced", () => {
    useSnapshot({ state: "authorized" });
    const markup = renderError();
    expect(markup).toContain("Authorized. Start the server to connect.");
    expect(markup).not.toContain("Authorization required");
  });
});
