import { useMemo } from "react";
import { SortableContext, useSortable, rectSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Button } from "@/components/ui/button";
import { ServerCard } from "@/components/servers/ServerCard";
import { useTranslation } from "@/contexts/LocaleContext";
import { GripVertical } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Server, ServerAction, ServerHealth } from "@moor/types";
import type { DropIndicator } from "@/components/servers/ServerListView";

interface ServerGridViewProps {
  servers: Server[];
  serverActions: Record<string, ServerAction | undefined>;
  /** 运行中服务器的健康快照。紧凑卡片不显示健康徽章,保留它与列表视图相同的入参。 */
  healthFor?: (server: Server) => ServerHealth | undefined;
  selectedIds?: ReadonlySet<string>;
  onSelectedChange?: (id: string, selected: boolean) => void;
  dropIndicator?: DropIndicator | null;
  onStart: (id: string) => Promise<void>;
  onStop: (id: string) => Promise<void>;
  onRemove: (id: string) => Promise<void>;
}

function SortableGridServerCard({
  server,
  health,
  action,
  selected,
  onSelectedChange,
  indicator,
  onStart,
  onStop,
  onRemove,
}: {
  server: Server;
  health?: ServerHealth;
  action: ServerAction | undefined;
  selected: boolean;
  onSelectedChange?: (id: string, selected: boolean) => void;
  indicator?: "before" | "after" | null;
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
    <div
      ref={setNodeRef}
      style={style}
      data-server-id={server.id}
      data-drop-indicator={indicator ?? undefined}
      className={cn("relative", isDragging && "relative")}
    >
      {indicator === "before" && (
        <span
          aria-hidden="true"
          data-testid="drop-indicator"
          className="pointer-events-none absolute -left-1 top-0 bottom-0 z-20 w-0.5 rounded-full bg-cursor-orange"
        />
      )}
      {indicator === "after" && (
        <span
          aria-hidden="true"
          data-testid="drop-indicator"
          className="pointer-events-none absolute -right-1 top-0 bottom-0 z-20 w-0.5 rounded-full bg-cursor-orange"
        />
      )}
      <ServerCard
        server={server}
        health={health}
        action={action}
        variant="compact"
        selected={selected}
        onSelectedChange={(checked) => onSelectedChange?.(server.id, checked)}
        isSorting={isDragging}
        dragHandle={
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7 shrink-0 cursor-grab text-[var(--fg-30)] hover:text-cursor-dark active:cursor-grabbing"
            title={reorderLabel}
            aria-label={reorderLabel}
            {...attributes}
            {...listeners}
          >
            <GripVertical className="h-4 w-4" />
          </Button>
        }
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
  selectedIds,
  onSelectedChange,
  dropIndicator,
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
            selected={selectedIds?.has(server.id) ?? false}
            onSelectedChange={onSelectedChange}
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
