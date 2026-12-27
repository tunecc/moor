import { useMemo, type PointerEvent as ReactPointerEvent } from "react";
import { SortableContext, useSortable } from "@dnd-kit/sortable";
import { ServerCard } from "@/components/servers/ServerCard";
import { cn } from "@/lib/utils";
import type { Server, ServerAction, ServerHealth } from "@moor/types";
import type { DropIndicator } from "@/components/servers/ServerListView";

const insertionOnlyStrategy = () => null;

interface ServerGridViewProps {
  servers: Server[];
  serverActions: Record<string, ServerAction | undefined>;
  /** 运行中服务器的健康快照。紧凑卡片不显示健康徽章,保留它与列表视图相同的入参。 */
  healthFor?: (server: Server) => ServerHealth | undefined;
  dropIndicator?: DropIndicator | null;
  onStart: (id: string) => Promise<void>;
  onStop: (id: string) => Promise<void>;
  onRemove: (id: string) => Promise<void>;
}

function SortableGridServerCard({
  server,
  health,
  action,
  indicator,
  onStart,
  onStop,
  onRemove,
}: {
  server: Server;
  health?: ServerHealth;
  action: ServerAction | undefined;
  indicator?: "before" | "after" | null;
  onStart: (id: string) => Promise<void>;
  onStop: (id: string) => Promise<void>;
  onRemove: (id: string) => Promise<void>;
}) {
  const { listeners, setNodeRef, isDragging } = useSortable({
    id: server.id,
  });

  const handleCardPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement | null;
    if (target?.closest("button, a, input, textarea, select")) return;
    listeners?.onPointerDown?.(event);
  };

  return (
    <div
      ref={setNodeRef}
      onPointerDown={handleCardPointerDown}
      data-server-id={server.id}
      data-drop-indicator={indicator ?? undefined}
      data-dragging={isDragging ? "true" : undefined}
      style={{ zIndex: isDragging ? 10 : undefined }}
      className={cn("relative", isDragging && "cursor-grabbing")}
    >
      {indicator === "before" && (
        <span
          aria-hidden="true"
          data-testid="drop-indicator"
          className="pointer-events-none absolute -left-1.5 top-0 bottom-0 z-30 w-1 rounded-full bg-cursor-orange shadow-[0_0_0_3px_rgba(217,119,87,0.14)]"
        />
      )}
      {indicator === "after" && (
        <span
          aria-hidden="true"
          data-testid="drop-indicator"
          className="pointer-events-none absolute -right-1.5 top-0 bottom-0 z-30 w-1 rounded-full bg-cursor-orange shadow-[0_0_0_3px_rgba(217,119,87,0.14)]"
        />
      )}
      <ServerCard
        server={server}
        health={health}
        action={action}
        variant="compact"
        isSorting={isDragging}
        onStart={onStart}
        onStop={onStop}
        onRemove={onRemove}
      />
    </div>
  );
}

export function ServerGridView({
  servers,
  serverActions,
  healthFor,
  dropIndicator,
  onStart,
  onStop,
  onRemove,
}: ServerGridViewProps) {
  const ids = useMemo(() => servers.map((s) => s.id), [servers]);

  return (
    <SortableContext items={ids} strategy={insertionOnlyStrategy}>
      <div
        className="grid gap-3"
        style={{
          gridTemplateColumns: "repeat(auto-fill, minmax(min(100% / 3 - 8px, 260px), 1fr))",
        }}
      >
        {servers.map((server) => (
          <SortableGridServerCard
            key={server.id}
            server={server}
            health={healthFor?.(server)}
            action={serverActions[server.id]}
            indicator={dropIndicator?.serverId === server.id ? dropIndicator.edge : null}
            onStart={onStart}
            onStop={onStop}
            onRemove={onRemove}
          />
        ))}
      </div>
    </SortableContext>
  );
}
