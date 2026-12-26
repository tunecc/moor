import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Button } from "@/components/ui/button";
import { ServerCard } from "@/components/servers/ServerCard";
import { useTranslation } from "@/contexts/LocaleContext";
import { getServerIds } from "@/lib/server-list";
import { cn } from "@/lib/utils";
import { GripVertical } from "lucide-react";
import type { Server, ServerAction, ServerHealth } from "@moor/types";

interface ServerListViewProps {
  /** 该分区内用于排序与渲染的 server 列表。 */
  servers: Server[];
  serverActions: Record<string, ServerAction | undefined>;
  /** 运行中服务器的健康快照;未运行或没有快照时为 undefined。 */
  healthFor?: (server: Server) => ServerHealth | undefined;
  onStart: (id: string) => Promise<void>;
  onStop: (id: string) => Promise<void>;
  onRemove: (id: string) => Promise<void>;
}

function SortableServerCard({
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
  const { t } = useTranslation();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: server.id,
  });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 10 : undefined,
  };
  const reorderLabel = t("Drag to reorder {name}", { name: server.name });

  return (
    <div ref={setNodeRef} style={style} className={cn(isDragging && "relative")}>
      <ServerCard
        server={server}
        health={health}
        action={action}
        isSorting={isDragging}
        dragHandle={
          <Button
            variant="ghost"
            size="icon"
            className="shrink-0 cursor-grab text-[var(--fg-30)] hover:text-cursor-dark active:cursor-grabbing"
            title={reorderLabel}
            aria-label={reorderLabel}
            {...attributes}
            {...listeners}
          >
            <GripVertical className="h-[18px] w-[18px]" />
          </Button>
        }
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
  onStart,
  onStop,
  onRemove,
}: ServerListViewProps) {
  return (
    <SortableContext items={getServerIds(servers)} strategy={verticalListSortingStrategy}>
      <div className="space-y-2">
        {servers.map((server) => (
          <SortableServerCard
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
