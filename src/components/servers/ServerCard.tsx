import { HealthBadge } from "./ServerHealth";
import type { ServerHealth } from "@moor/types";
import { useTranslation } from "@/contexts/LocaleContext";
import { useState, type KeyboardEvent, type ReactNode } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { ErrorBanner } from "@/components/shared/ErrorBanner";
import { OpenLogButton } from "@/components/servers/OpenLogButton";
import { useServerAuthorization } from "@/hooks/useServerAuthorization";
import {
  AuthorizationButton,
  AuthorizationLinkButton,
  authorizationNotice,
} from "@/components/servers/ServerAuthorization";
import { AlertTriangle, Loader2, Play, Square, Terminal, Trash2, Zap } from "lucide-react";
import { useNavigate } from "react-router-dom";
import type { Server } from "@moor/types";
import {
  requiresAuthorization,
  resolveDisplayStatus,
  type ServerAction,
} from "@/lib/server-status";
import { useLockedMutation } from "@/hooks/useLockedMutation";
import { cn, getErrorMessage } from "@/lib/utils";

type RemoveFeedback =
  | { kind: "confirm"; message: string }
  | { kind: "removing"; message: string }
  | { kind: "error"; message: string }
  | null;

function getRemoveFeedback({
  serverName,
  confirmingRemove,
  isRemoving,
  removeError,
}: {
  serverName: string;
  confirmingRemove: boolean;
  isRemoving: boolean;
  removeError: string | null;
}): RemoveFeedback {
  if (isRemoving) return { kind: "removing", message: `Removing ${serverName}...` };
  if (removeError) return { kind: "error", message: removeError };
  if (confirmingRemove)
    return { kind: "confirm", message: `Remove "${serverName}"? This cannot be undone.` };
  return null;
}

interface ServerCardProps {
  server: Server;
  health?: ServerHealth;
  action?: ServerAction;
  variant?: "full" | "compact";
  dragHandle?: ReactNode;
  isSorting?: boolean;
  selected?: boolean;
  onSelectedChange?: (selected: boolean) => void;
  onStart: (id: string) => Promise<void>;
  onStop: (id: string) => Promise<void>;
  onRemove: (id: string) => Promise<void>;
}

function SelectionCheckbox({
  serverName,
  selected,
  onSelectedChange,
  compact = false,
}: {
  serverName: string;
  selected: boolean;
  onSelectedChange?: (selected: boolean) => void;
  compact?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <span
      className="flex shrink-0 items-center"
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <Checkbox
        checked={selected}
        onCheckedChange={(checked) => onSelectedChange?.(checked === true)}
        aria-label={t("Select {name}", { name: serverName })}
        className={compact ? "h-4 w-4" : undefined}
      />
    </span>
  );
}

function getCommandPreview(server: Server): string {
  return server.connectionType === "stdio"
    ? `${server.command || ""} ${(server.args || []).join(" ")}`.trim()
    : server.url || "";
}

function ServerAvatar({
  isRunning,
  isError,
  compact = false,
}: {
  isRunning: boolean;
  isError: boolean;
  compact?: boolean;
}) {
  return (
    <div
      className={cn(
        "rounded-xl flex items-center justify-center shrink-0 transition-colors duration-200",
        compact ? "h-8 w-8" : "h-10 w-10",
        isRunning
          ? "bg-success-muted/10 text-success-muted border border-success-muted/20"
          : isError
            ? "bg-error-warm/10 text-error-warm border border-error-warm/20"
            : "bg-surface-300 text-[var(--fg-35)] border border-[var(--fg-08)]",
      )}
    >
      <Terminal className={compact ? "h-4 w-4" : "h-[18px] w-[18px]"} />
    </div>
  );
}

function ServerIdentity({
  server,
  health,
  commandPreview,
  displayStatus,
  compact = false,
}: {
  server: Server;
  health?: ServerHealth;
  commandPreview: string;
  displayStatus: string;
  compact?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <div className="min-w-0 flex-1">
      <div className="flex items-center gap-2 mb-0.5">
        <span className="font-headline text-sm font-medium text-cursor-dark truncate">
          {server.name}
        </span>
        {server.autoStart && (
          <span title={t("Auto Start")} className="inline-flex shrink-0">
            <Zap className="h-3 w-3 text-gold" />
          </span>
        )}
        {!compact && <StatusBadge status={displayStatus} />}
        {!compact && health && health.status !== "unknown" && <HealthBadge snapshot={health} />}
      </div>
      {commandPreview && (
        <p
          className={cn(
            "font-mono text-[var(--fg-40)] truncate",
            compact ? "text-[10px]" : "text-[11px]",
          )}
        >
          {commandPreview}
        </p>
      )}
    </div>
  );
}

function LifecycleButton({
  serverId,
  isRunning,
  isStarting,
  isStopping,
  isBusy,
  onStart,
  onStop,
}: {
  serverId: string;
  isRunning: boolean;
  isStarting: boolean;
  isStopping: boolean;
  isBusy: boolean;
  onStart: (id: string) => Promise<void>;
  onStop: (id: string) => Promise<void>;
}) {
  const { t } = useTranslation();
  if (isRunning) {
    return (
      <Button
        variant="ghost"
        size="icon"
        className="text-[var(--fg-45)] hover:text-error-warm hover:bg-error-warm/10 active:bg-error-warm/20 transition-all duration-150"
        disabled={isBusy}
        onClick={() => void onStop(serverId)}
        title={isStopping ? t("Stopping server") : t("Stop server")}
      >
        {isStopping ? <Loader2 className="h-4 w-4 animate-spin" /> : <Square className="h-4 w-4" />}
      </Button>
    );
  }

  return (
    <Button
      variant="ghost"
      size="icon"
      className="text-[var(--fg-45)] hover:text-success-muted hover:bg-success-muted/10 active:bg-success-muted/20 transition-all duration-150"
      disabled={isBusy}
      onClick={() => void onStart(serverId)}
      title={isStarting ? t("Starting server") : t("Start server")}
    >
      {isStarting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
    </Button>
  );
}

function ServerControls({
  server,
  isStarting,
  isStopping,
  isBusy,
  isRemoving,
  onStart,
  onStop,
  onRequestRemove,
}: {
  server: Server;
  isStarting: boolean;
  isStopping: boolean;
  isBusy: boolean;
  isRemoving: boolean;
  onStart: (id: string) => Promise<void>;
  onStop: (id: string) => Promise<void>;
  onRequestRemove: () => void;
}) {
  const { t } = useTranslation();
  const controlsDisabled = isBusy || isRemoving;

  return (
    <div
      className="flex items-center gap-1 shrink-0 bg-surface-300/50 rounded-lg p-1"
      onClick={(e) => e.stopPropagation()}
      // 阻止容器捕获键盘事件冒泡到卡片(避免触发卡片 Enter/Space 跳转)。
      onKeyDown={(e) => e.stopPropagation()}
    >
      <LifecycleButton
        serverId={server.id}
        isRunning={server.status === "running"}
        isStarting={isStarting}
        isStopping={isStopping}
        isBusy={controlsDisabled}
        onStart={onStart}
        onStop={onStop}
      />
      <Button
        variant="ghost"
        size="icon"
        className="text-[var(--fg-45)] hover:text-error-warm hover:bg-error-warm/10 active:bg-error-warm/20 transition-all duration-150"
        disabled={controlsDisabled}
        onClick={onRequestRemove}
        title={t("Remove server")}
        aria-label={t("Remove {name}", { name: server.name })}
      >
        {isRemoving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
      </Button>
    </div>
  );
}

function RemoveFeedbackRow({
  feedback,
  serverName,
  onCancel,
  onConfirm,
}: {
  feedback: NonNullable<RemoveFeedback>;
  serverName: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const { t } = useTranslation();
  const isError = feedback.kind === "error";
  const isRemoving = feedback.kind === "removing";

  return (
    <div
      className={cn(
        "mt-3 flex items-center justify-between gap-3 rounded-lg border px-3 py-2 animate-fade-in",
        isError ? "border-error-warm/15 bg-error-warm/8" : "border-gold/15 bg-gold/8",
      )}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex min-w-0 items-center gap-2">
        {isRemoving ? (
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-gold" />
        ) : (
          <AlertTriangle
            className={cn("h-3.5 w-3.5 shrink-0", isError ? "text-error-warm" : "text-gold")}
          />
        )}
        <div
          className={cn(
            "truncate font-body text-xs",
            isError ? "text-error-warm" : "text-[var(--fg-55)]",
          )}
          title={feedback.message}
        >
          {isError ? (
            <ErrorBanner message={feedback.message} />
          ) : (
            t(isRemoving ? "Removing {name}..." : 'Remove "{name}"? This cannot be undone.', {
              name: serverName,
            })
          )}
        </div>
      </div>
      {feedback.kind === "confirm" && (
        <div className="flex shrink-0 items-center gap-1.5">
          <Button variant="ghost" size="sm" onClick={onCancel}>
            {t("Cancel")}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="text-error-warm hover:bg-error-warm/10 hover:text-error-warm"
            onClick={onConfirm}
          >
            {t("Remove")}
          </Button>
        </div>
      )}
      {feedback.kind === "error" && (
        <Button variant="ghost" size="sm" onClick={onCancel}>
          {t("Dismiss")}
        </Button>
      )}
    </div>
  );
}

// 授权类故障给出就地可操作的入口，其余错误保持原始诊断展示。
export function ServerCardError({ server }: { server: Server }) {
  const { t, text } = useTranslation();
  const navigate = useNavigate();
  const { authorization, start } = useServerAuthorization(server.id);
  const state = authorization?.state;
  const [failure, setFailure] = useState<string | null>(null);
  const mutation = useLockedMutation(
    async () => {
      await start(authorization?.clientId ?? undefined);
    },
    {
      onMutate: () => setFailure(null),
      onError: (error) => setFailure(getErrorMessage(error)),
    },
  );
  if (state === "authorized" && requiresAuthorization(server.errorMessage)) {
    return <ErrorBanner message="Authorized. Start the server to connect." className="mt-3" />;
  }
  if (state !== "required" && state !== "authorizing" && state !== "error") {
    return (
      <ErrorBanner
        message={server.errorMessage ?? ""}
        variant="mono"
        className="mt-3"
        action={<OpenLogButton serverId={server.id} />}
      />
    );
  }
  const waiting = state === "authorizing";
  return (
    <ErrorBanner
      message={failure ? failure : authorizationNotice(state, authorization, text)}
      className="mt-3"
      action={
        <div className="flex gap-2">
          {failure ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate(`/servers/${encodeURIComponent(server.id)}`)}
            >
              {t("Server details")}
            </Button>
          ) : waiting ? (
            <AuthorizationLinkButton url={authorization?.authorizationUrl} />
          ) : (
            <AuthorizationButton
              state={state}
              pending={mutation.pending}
              onClick={() => void mutation.mutate()}
            />
          )}
          <OpenLogButton serverId={server.id} />
        </div>
      }
    />
  );
}

export function ServerCard({
  server,
  health,
  action,
  variant = "full",
  dragHandle,
  isSorting,
  selected = false,
  onSelectedChange,
  onStart,
  onStop,
  onRemove,
}: ServerCardProps) {
  const isCompact = variant === "compact";
  const { t } = useTranslation();
  const [confirmingRemove, setConfirmingRemove] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const navigate = useNavigate();
  const removeMutation = useLockedMutation(async (serverId: string) => {
    try {
      await onRemove(serverId);
      setConfirmingRemove(false);
    } catch (err) {
      setRemoveError(getErrorMessage(err, "Unable to remove server"));
    }
  });
  const isRemoving = removeMutation.pending;
  const isRunning = server.status === "running";
  const isError = server.status === "error";
  // 合成规则唯一权威在 server-status 模块；isRunning/isError 直读持久态（按钮形态依赖真实 status）
  const { isStarting, isStopping, status: displayStatus } = resolveDisplayStatus(server, action);
  const commandPreview = getCommandPreview(server);
  const removeFeedback = getRemoveFeedback({
    serverName: server.name,
    confirmingRemove,
    isRemoving,
    removeError,
  });

  const navigationBlocked = removeFeedback !== null;

  const handleCardClick = () => {
    if (navigationBlocked) return;
    navigate(`/servers/${server.id}`);
  };

  // Only handle card-level keys when the card itself is focused; inner controls own their key events.
  const handleCardKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return; // inner controls handle their own keys
    if (navigationBlocked) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      navigate(`/servers/${server.id}`);
    }
  };

  const handleRemove = () => void removeMutation.mutate(server.id);
  const clearRemoveFeedback = () => {
    setConfirmingRemove(false);
    setRemoveError(null);
  };

  return (
    <Card
      role="link"
      tabIndex={0}
      aria-label={t("Open details for {name}", { name: server.name })}
      onClick={handleCardClick}
      onKeyDown={handleCardKeyDown}
      data-selected={selected ? "true" : undefined}
      data-sorting={isSorting ? "true" : undefined}
      className={cn(
        "group cursor-pointer transition-all duration-200 hover:shadow-[rgba(0,0,0,0.04)_0px_12px_40px,rgba(0,0,0,0.02)_0px_0px_16px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cursor-orange/60",
        !isCompact &&
          isSorting &&
          "opacity-40 shadow-[rgba(0,0,0,0.08)_0px_18px_44px] ring-1 ring-cursor-orange/20",
        isSorting && isCompact && "opacity-40 ring-1 ring-cursor-orange/20",
        isRunning && !isStopping && "bg-success-muted/[0.02] border-success-muted/10",
        isError && "bg-error-warm/[0.02] border-error-warm/10",
        isStarting && "bg-gold/[0.02] border-gold/10",
        isStopping && "bg-gold/[0.02] border-gold/10",
        selected && "border-cursor-orange/40 bg-cursor-orange/[0.03] ring-1 ring-cursor-orange/30",
      )}
    >
      <CardContent className={isCompact ? "p-3" : "p-4"}>
        <div>
          <div className={cn("flex items-center justify-between", isCompact ? "gap-2" : "gap-3")}>
            <div className={cn("flex items-center min-w-0 flex-1", isCompact ? "gap-2" : "gap-3")}>
              <SelectionCheckbox
                serverName={server.name}
                selected={selected}
                onSelectedChange={onSelectedChange}
                compact={isCompact}
              />
              {dragHandle && (
                <span onClick={(e) => e.stopPropagation()} className="shrink-0">
                  {dragHandle}
                </span>
              )}
              <ServerAvatar isRunning={isRunning} isError={isError} compact={isCompact} />
              <ServerIdentity
                server={server}
                health={health}
                commandPreview={commandPreview}
                displayStatus={displayStatus}
                compact={isCompact}
              />
            </div>
            <ServerControls
              server={server}
              isStarting={isStarting}
              isStopping={isStopping}
              isBusy={isStarting || isStopping}
              isRemoving={isRemoving}
              onStart={onStart}
              onStop={onStop}
              onRequestRemove={() => {
                setConfirmingRemove(true);
                setRemoveError(null);
              }}
            />
          </div>
          {removeFeedback && (
            <RemoveFeedbackRow
              feedback={removeFeedback}
              serverName={server.name}
              onCancel={clearRemoveFeedback}
              onConfirm={() => void handleRemove()}
            />
          )}
          {isError && server.errorMessage && (
            // 错误条里的操作(授权、复制授权链接、打开日志、诊断详情)只执行自身动作,不触发整卡跳转
            <div onClick={(e) => e.stopPropagation()}>
              <ServerCardError server={server} />
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
