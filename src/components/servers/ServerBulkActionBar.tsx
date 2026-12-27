import { useEffect, useRef, useState } from "react";
import { ChevronDown, Play, Square, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTranslation } from "@/contexts/LocaleContext";
import { cn } from "@/lib/utils";
import type { ServerGroup } from "@moor/types";

interface ServerBulkActionBarProps {
  selectedCount: number;
  groups: ServerGroup[];
  canStart: boolean;
  canStop: boolean;
  pending?: boolean;
  onMoveToGroup: (groupId: string | null) => void | Promise<void>;
  onStart: () => void | Promise<void>;
  onStop: () => void | Promise<void>;
  onDelete: () => void;
  onClearSelection: () => void;
}

export function ServerBulkActionBar({
  selectedCount,
  groups,
  canStart,
  canStop,
  pending = false,
  onMoveToGroup,
  onStart,
  onStop,
  onDelete,
  onClearSelection,
}: ServerBulkActionBarProps) {
  const { t } = useTranslation();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen]);

  const chooseDestination = (groupId: string | null) => {
    setMenuOpen(false);
    void onMoveToGroup(groupId);
  };

  return (
    <div
      data-testid="bulk-action-bar"
      className="flex flex-wrap items-center gap-2 rounded-lg border border-cursor-orange/25 bg-cursor-orange/[0.04] px-3 py-2"
    >
      <span className="font-body text-xs font-medium text-cursor-dark">
        {t("{count} servers selected", { count: selectedCount })}
      </span>
      <div className="relative ml-auto flex flex-wrap items-center gap-1.5" ref={menuRef}>
        <Button
          variant="outline"
          size="sm"
          disabled={pending}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          className="h-8 gap-1.5"
          onClick={() => setMenuOpen((open) => !open)}
        >
          {t("Move to group")}
          <ChevronDown className="h-3.5 w-3.5" />
        </Button>
        {menuOpen && (
          <div
            role="menu"
            aria-label={t("Move to group")}
            className="absolute right-0 top-full z-30 mt-1 min-w-[160px] rounded-lg border border-[var(--fg-10)] bg-surface-100 p-1 shadow-lg"
          >
            {groups.map((group) => (
              <button
                key={group.id}
                type="button"
                role="menuitem"
                className="flex w-full items-center rounded-md px-2.5 py-2 text-left font-body text-xs text-cursor-dark hover:bg-[var(--fg-06)]"
                onClick={() => chooseDestination(group.id)}
              >
                {group.name}
              </button>
            ))}
            <button
              type="button"
              role="menuitem"
              className="flex w-full items-center rounded-md px-2.5 py-2 text-left font-body text-xs text-cursor-dark hover:bg-[var(--fg-06)]"
              onClick={() => chooseDestination(null)}
            >
              {t("Ungrouped")}
            </button>
          </div>
        )}
        <Button
          variant="outline"
          size="sm"
          className="h-8 gap-1.5 text-success-muted hover:text-success-muted"
          disabled={pending || !canStart}
          onClick={() => void onStart()}
        >
          <Play className="h-3.5 w-3.5" />
          {t("Start")}
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="h-8 gap-1.5 text-error-warm hover:text-error-warm"
          disabled={pending || !canStop}
          onClick={() => void onStop()}
        >
          <Square className="h-3.5 w-3.5" />
          {t("Stop")}
        </Button>
        <Button
          variant="outline"
          size="sm"
          className={cn("h-8 gap-1.5 text-error-warm hover:text-error-warm")}
          disabled={pending}
          onClick={onDelete}
        >
          <Trash2 className="h-3.5 w-3.5" />
          {t("Delete")}
        </Button>
        <Button variant="ghost" size="sm" className="h-8 gap-1.5" onClick={onClearSelection}>
          <X className="h-3.5 w-3.5" />
          {t("Clear selection")}
        </Button>
      </div>
    </div>
  );
}
