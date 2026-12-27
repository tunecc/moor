import { SortableContext, useSortable } from "@dnd-kit/sortable";
import { ServerCard } from "@/components/servers/ServerCard";
import { getServerIds } from "@/lib/server-list";
import { cn } from "@/lib/utils";
import type { PointerEvent as ReactPointerEvent } from "react";
import type { Server, ServerAction, ServerHealth } from "@moor/types";

// 服务器列表统一使用插入线反馈落点，不使用 sortable 位移，避免跨组时只在一部分分组里跳动。
const insertionOnlyStrategy = () => null;

export interface DropIndicator {
  serverId: string;
  edge: "before" | "after";
}

interface ServerListViewProps {
  /** 该分区内用于排序与渲染的 server 列表。 */
  servers: Server[];
  serverActions: Record<string, ServerAction | undefined>;
  /** 运行中服务器的健康快照;未运行或没有快照时为 undefined。 */
  healthFor?: (server: Server) => ServerHealth | undefined;
  dropIndicator?: DropIndicator | null;
  onStart: (id: string) => Promise<void>;
  onStop: (id: string) => Promise<void>;
  onRemove: (id: string) => Promise<void>;
}

function SortableServerCard({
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

  // 整张卡片按住即可拖动；按钮、链接、输入框自身不触发拖拽。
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
          className="pointer-events-none absolute -top-1.5 left-0 right-0 z-30 flex h-1 items-center"
        >
          <span className="h-1 w-full rounded-full bg-cursor-orange shadow-[0_0_0_3px_rgba(217,119,87,0.14)]" />
          <span className="absolute -left-1.5 h-2.5 w-2.5 rounded-full bg-cursor-orange ring-2 ring-surface-100" />
        </span>
      )}
      {indicator === "after" && (
        <span
          aria-hidden="true"
          data-testid="drop-indicator"
          className="pointer-events-none absolute -bottom-1.5 left-0 right-0 z-30 flex h-1 items-center"
        >
          <span className="h-1 w-full rounded-full bg-cursor-orange shadow-[0_0_0_3px_rgba(217,119,87,0.14)]" />
          <span className="absolute -left-1.5 h-2.5 w-2.5 rounded-full bg-cursor-orange ring-2 ring-surface-100" />
        </span>
      )}
      <ServerCard
        server={server}
        health={health}
        action={action}
        isSorting={isDragging}
        onStart={onStart}
        onStop={onStop}
        onRemove={onRemove}
      />
    </div>
  );
}

export function ServerListView({
  servers,
  serverActions,
  healthFor,
  dropIndicator,
  onStart,
  onStop,
  onRemove,
}: ServerListViewProps) {
  return (
    <SortableContext items={getServerIds(servers)} strategy={insertionOnlyStrategy}>
      <div className="space-y-2">
        {servers.map((server) => (
          <SortableServerCard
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
