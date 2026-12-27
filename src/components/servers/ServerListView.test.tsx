import { describe, expect, it } from "vite-plus/test";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { DndContext } from "@dnd-kit/core";
import { LocaleContext } from "@/contexts/LocaleContext";
import { ServerListView } from "@/components/servers/ServerListView";
import { ServerGridView } from "@/components/servers/ServerGridView";
import type { Server } from "@moor/types";

const noop = async () => undefined;

const server: Server = {
  id: "s1",
  name: "Tavily",
  connectionType: "http",
  status: "running",
  autoStart: false,
  url: "https://mcp.example/mcp",
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
};

function renderWithProviders(markup: ReactNode, locale: "en" | "zh-CN") {
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <LocaleContext.Provider value={locale}>
          <DndContext>{markup}</DndContext>
        </LocaleContext.Provider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function renderList(locale: "en" | "zh-CN") {
  return renderWithProviders(
    <ServerListView
      servers={[server]}
      serverActions={{}}
      onStart={noop}
      onStop={noop}
      onRemove={noop}
    />,
    locale,
  );
}

describe("ServerListView dragging", () => {
  it("renders no visible drag handle; the whole card is draggable", () => {
    const en = renderList("en");
    expect(en).not.toContain("Drag to reorder");
    expect(en).toContain('aria-label="Open details for Tavily"');
    expect(renderList("zh-CN")).not.toContain("拖动排序");
  });

  it("does not render a selection checkbox or move menu on server cards", () => {
    const html = renderList("en");
    expect(html).not.toContain('role="checkbox"');
    expect(html).not.toContain('aria-label="Select Tavily"');
    expect(html).not.toContain("Move to group");
  });

  it("renders a same-group drop indicator at the requested edge", () => {
    const html = renderWithProviders(
      <ServerListView
        servers={[server]}
        serverActions={{}}
        dropIndicator={{ serverId: "s1", edge: "after" }}
        onStart={noop}
        onStop={noop}
        onRemove={noop}
      />,
      "en",
    );
    expect(html).not.toContain('data-selected="true"');
    expect(html).toContain('data-drop-indicator="after"');
    expect(html).toContain('data-testid="drop-indicator"');
  });
});

describe("ServerGridView dragging", () => {
  it("renders compact cards without a visible drag handle or selection checkbox", () => {
    const html = renderWithProviders(
      <ServerGridView
        servers={[server]}
        serverActions={{}}
        onStart={noop}
        onStop={noop}
        onRemove={noop}
      />,
      "zh-CN",
    );
    expect(html).not.toContain("拖动排序");
    expect(html).not.toContain('aria-label="选择 Tavily"');
    expect(html).toContain('aria-label="打开 Tavily 的详情"');
  });

  it("renders the grid drop indicator for the target server", () => {
    const html = renderWithProviders(
      <ServerGridView
        servers={[server]}
        serverActions={{}}
        dropIndicator={{ serverId: "s1", edge: "before" }}
        onStart={noop}
        onStop={noop}
        onRemove={noop}
      />,
      "en",
    );
    expect(html).toContain('data-drop-indicator="before"');
    expect(html).toContain('data-testid="drop-indicator"');
  });
});
