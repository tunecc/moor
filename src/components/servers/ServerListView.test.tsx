import { describe, expect, it } from "vite-plus/test";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { DndContext } from "@dnd-kit/core";
import { LocaleContext } from "@/contexts/LocaleContext";
import { ServerListView } from "@/components/servers/ServerListView";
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

function renderList(locale: "en" | "zh-CN") {
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <LocaleContext.Provider value={locale}>
          <DndContext>
            <ServerListView
              servers={[server]}
              serverActions={{}}
              onStart={noop}
              onStop={noop}
              onRemove={noop}
            />
          </DndContext>
        </LocaleContext.Provider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("ServerListView drag handle", () => {
  it("labels the drag handle with the server name", () => {
    expect(renderList("en")).toContain('title="Drag to reorder Tavily"');
  });

  it("follows the interface language", () => {
    expect(renderList("zh-CN")).toContain('title="拖动以调整 Tavily 的顺序"');
  });
});
