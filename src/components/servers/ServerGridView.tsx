import { useMemo } from "react";
import { SortableContext, useSortable, rectSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ServerCard } from "@/components/servers/ServerCard";
import { cn } from "@/lib/utils";
import type { Server, ServerAction, ServerHealth } from "@moor/types";

interface ServerGridViewProps {
  servers: Server[];
  serverActions: Record<string, ServerAction | undefined>;
  /** 运行中服务器的健康快照。紧凑卡片不显示健康徽章,保留它与列表视图相同的入参。 */
  healthFor?: (server: Server) => ServerHealth | undefined;
  onStart: (id: string) => Promise<void>;
  onStop: (id: string) => Promise<void>;
  onRemove: (id: string) => Promise<void>;
}

function SortableGridServerCard({
  server,
  health,
  action,
  onStart,
  onStop,
  onRemove,
}: {
  server: Server;
  health?: ServerHealth;
  action: ServerAction | undefined;
  onStart: (id: string) => Promise<void>;
  onStop: (id: string) => Promise<void>;
  onRemove: (id: string) => Promise<void>;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: server.id,
  });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 10 : undefined,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(isDragging && "relative cursor-grabbing")}
      {...attributes}
      {...listeners}
    >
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
  onStart,
  onStop,
  onRemove,
}: ServerGridViewProps) {
  const ids = useMemo(() => servers.map((s) => s.id), [servers]);

  return (
    <SortableContext items={ids} strategy={rectSortingStrategy}>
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
            onStart={onStart}
            onStop={onStop}
            onRemove={onRemove}
          />
        ))}
      </div>
    </SortableContext>
  );
}
