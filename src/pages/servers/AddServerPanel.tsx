import { ErrorBanner } from "@/components/shared/ErrorBanner";
import { UnsavedChangesDialog } from "@/components/shared/UnsavedChangesDialog";
import { useTranslation } from "@/contexts/LocaleContext";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
} from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  AlertTriangle,
  Check,
  FileJson,
  Loader2,
  RefreshCw,
  Search,
  Upload,
  WandSparkles,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import type { useConfigImport } from "@/hooks/useConfigImport";
import { AddServerForm, type AddServerFormProps } from "./AddServerForm";

const JsonImportEditor = lazy(() =>
  import("@/components/shared/JsonImportEditor").then((module) => ({
    default: module.JsonImportEditor,
  })),
);

const JSON_IMPORT_PLACEHOLDER = `{
  "mcpServers": {
    "my-server": {
      "command": "npx",
      "args": ["-y", "my-mcp-server"]
    }
  }
}`;

type ImportState = ReturnType<typeof useConfigImport>;

type AddServerMode = "import" | "manual";

interface AddServerPanelProps {
  state: ImportState;
  open: boolean;
  onClose: () => void;
  onAddManual: AddServerFormProps["onAdd"];
}

function matchesImportSearch(name: string, source: string, query: string): boolean {
  if (!query) return true;
  return name.toLowerCase().includes(query) || source.toLowerCase().includes(query);
}

function ScannedRowMeta({
  connectionType,
  source,
}: {
  connectionType: "stdio" | "http";
  source: string;
}) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5">
      <span className="rounded-md border border-[var(--fg-10)] bg-surface-300/50 px-1.5 py-0.5 font-mono text-[10px] uppercase text-[var(--fg-50)]">
        {connectionType}
      </span>
      <span className="font-mono text-[10px] text-[var(--fg-40)]">{source}</span>
    </span>
  );
}

export function AddServerPanel({ state, open, onClose, onAddManual }: AddServerPanelProps) {
  const { t, text } = useTranslation();
  const {
    sourceTab,
    setSourceTab,
    resetForOpen,
    scanCandidates,
    selectedImports,
    scanStatus,
    scanError,
    scanPending,
    importPreview,
    previewSearch,
    setPreviewSearch,
    hasStaticAuthorizationHeader,
    jsonImport,
    jsonImportErrors,
    jsonImportStatus,
    jsonImportDiagnostics,
    jsonImportStatusIsError,
    parsePending,
    scan,
    updateJsonImport,
    formatJson,
    parseJson,
    loadJsonFileContent,
    executeImport,
    importPending,
    importError,
    toggleImport,
    selectImports,
  } = state;

  const [mode, setMode] = useState<AddServerMode>("import");
  const [manualDirty, setManualDirty] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [fileDragActive, setFileDragActive] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const dragDepth = useRef(0);
  const autoScanRef = useRef(false);

  const closePanelImmediately = useCallback(() => {
    setManualDirty(false);
    setDiscardOpen(false);
    onClose();
  }, [onClose]);

  const requestClose = useCallback(() => {
    if (mode === "manual" && manualDirty) {
      setDiscardOpen(true);
      return;
    }
    onClose();
  }, [mode, manualDirty, onClose]);

  useEffect(() => {
    if (!open) {
      autoScanRef.current = false;
      setMode("import");
      setManualDirty(false);
      setDiscardOpen(false);
      setFileDragActive(false);
      setFileError(null);
      dragDepth.current = 0;
      return;
    }
    if (autoScanRef.current) return;
    autoScanRef.current = true;
    resetForOpen();
    void scan();
  }, [open, resetForOpen, scan]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") requestClose();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open, requestClose]);

  // 文件拖拽被 Esc/窗口切换等取消时浏览器不一定向抽屉派发 dragleave，用 dragend 兜底收起提示层。
  useEffect(() => {
    if (!fileDragActive) return;
    const clearFileDrag = () => {
      dragDepth.current = 0;
      setFileDragActive(false);
    };
    window.addEventListener("dragend", clearFileDrag);
    return () => window.removeEventListener("dragend", clearFileDrag);
  }, [fileDragActive]);

  const normalizedSearch = previewSearch.trim().toLowerCase();
  const visibleCandidates = useMemo(
    () =>
      scanCandidates.filter((server) =>
        matchesImportSearch(server.name, server.source, normalizedSearch),
      ),
    [scanCandidates, normalizedSearch],
  );
  const visibleDuplicates = useMemo(
    () =>
      (importPreview?.duplicates ?? []).filter((server) =>
        matchesImportSearch(server.name, server.source, normalizedSearch),
      ),
    [importPreview, normalizedSearch],
  );
  const visibleUnsupported = useMemo(
    () =>
      (importPreview?.unsupported ?? []).filter((server) =>
        matchesImportSearch(server.name, server.source, normalizedSearch),
      ),
    [importPreview, normalizedSearch],
  );

  const visibleCandidateNames = visibleCandidates.map((server) => server.name);
  const selectedVisibleCount = visibleCandidateNames.filter((name) =>
    selectedImports.has(name),
  ).length;
  const allVisibleSelected =
    visibleCandidateNames.length > 0 && selectedVisibleCount === visibleCandidateNames.length;
  const someVisibleSelected = selectedVisibleCount > 0 && !allVisibleSelected;
  const selectAllChecked = allVisibleSelected
    ? true
    : someVisibleSelected
      ? "indeterminate"
      : false;

  const hasAnyPreviewRow =
    scanCandidates.length > 0 ||
    (importPreview?.duplicates.length ?? 0) > 0 ||
    (importPreview?.unsupported.length ?? 0) > 0;
  const hasAnyVisibleRow =
    visibleCandidates.length > 0 || visibleDuplicates.length > 0 || visibleUnsupported.length > 0;
  const showPreviewSection =
    importPreview !== null ||
    scanCandidates.length > 0 ||
    scanStatus !== null ||
    scanError !== null;

  const resetFileDrag = () => {
    dragDepth.current = 0;
    setFileDragActive(false);
  };

  const handleDragEnter = (event: DragEvent<HTMLDivElement>) => {
    if (mode !== "import" || !event.dataTransfer?.types?.includes("Files")) return;
    event.preventDefault();
    dragDepth.current += 1;
    setFileDragActive(true);
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (mode !== "import" || !event.dataTransfer?.types?.includes("Files")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    if (mode !== "import") return;
    event.preventDefault();
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setFileDragActive(false);
  };

  const handleDrop = async (event: DragEvent<HTMLDivElement>) => {
    if (mode !== "import") return;
    event.preventDefault();
    resetFileDrag();
    setFileError(null);
    const files = Array.from(event.dataTransfer?.files ?? []);
    if (files.length === 0) return;
    if (files.length > 1) {
      setFileError(t("Only one JSON file can be dropped at a time."));
      return;
    }
    const file = files[0];
    const lowerName = file.name.toLowerCase();
    if (!lowerName.endsWith(".json") && !lowerName.endsWith(".jsonc")) {
      setFileError(t("Only .json and .jsonc files are supported."));
      return;
    }
    try {
      const content = await file.text();
      await loadJsonFileContent(content);
    } catch {
      setFileError(t("Unable to read the dropped file."));
    }
  };

  const handleExecuteImport = async () => {
    const result = await executeImport();
    if (!result) return;
    toast.success(
      t("Imported {imported} servers. Skipped {skipped}.", {
        imported: result.imported.length,
        skipped: result.skipped.length,
      }),
    );
    closePanelImmediately();
  };

  const switchMode = (nextMode: AddServerMode) => {
    if (nextMode === mode) return;
    setFileError(null);
    dragDepth.current = 0;
    setFileDragActive(false);
    setMode(nextMode);
  };

  if (!open) return null;

  return (
    <div
      data-testid="add-server-panel-backdrop"
      className="fixed inset-0 z-50 flex justify-end bg-black/30"
      onClick={(event) => {
        if (event.target === event.currentTarget) requestClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-server-panel-title"
        data-testid="add-server-panel"
        className="relative flex h-full w-full max-w-xl flex-col border-l border-[var(--fg-10)] bg-surface-100 shadow-2xl animate-slide-in-right"
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={(event) => void handleDrop(event)}
      >
        {fileDragActive && mode === "import" && (
          <div
            data-testid="file-drop-overlay"
            className="absolute inset-0 z-40 flex flex-col items-center justify-center gap-3 border-2 border-dashed border-cursor-orange/60 bg-surface-100/95 text-cursor-dark"
          >
            <Upload className="h-10 w-10 text-cursor-orange" />
            <p className="font-headline text-sm font-medium">{t("Release to import JSON file")}</p>
          </div>
        )}

        <div className="flex items-center justify-between border-b border-[var(--fg-08)] px-5 py-4">
          <h2
            id="add-server-panel-title"
            className="font-headline text-base font-medium text-cursor-dark"
          >
            {t("Add Server")}
          </h2>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t("Close")}
            title={t("Close")}
            className="text-[var(--fg-65)] hover:bg-[var(--fg-08)] hover:text-cursor-dark"
            onClick={requestClose}
          >
            <X className="h-5 w-5" />
          </Button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <div
            role="tablist"
            aria-label={t("Add server mode")}
            className="inline-flex items-center rounded-lg border border-[var(--fg-10)] bg-surface-200/40 p-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === "import"}
              onClick={() => switchMode("import")}
              className={cn(
                "rounded-md px-3 py-1.5 font-body text-xs transition-colors",
                mode === "import"
                  ? "bg-cursor-orange text-surface-200"
                  : "text-[var(--fg-50)] hover:bg-[var(--fg-06)]",
              )}
            >
              {t("Import JSON")}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "manual"}
              onClick={() => switchMode("manual")}
              className={cn(
                "rounded-md px-3 py-1.5 font-body text-xs transition-colors",
                mode === "manual"
                  ? "bg-cursor-orange text-surface-200"
                  : "text-[var(--fg-50)] hover:bg-[var(--fg-06)]",
              )}
            >
              {t("Manual add")}
            </button>
          </div>

          <div hidden={mode !== "import"} className="space-y-4">
            <div
              role="tablist"
              aria-label={t("Import source")}
              className="inline-flex items-center rounded-lg border border-[var(--fg-10)] bg-surface-200/40 p-0.5"
            >
              <button
                type="button"
                role="tab"
                aria-selected={sourceTab === "scan"}
                onClick={() => {
                  setFileError(null);
                  setSourceTab("scan");
                }}
                className={cn(
                  "rounded-md px-3 py-1.5 font-body text-xs transition-colors",
                  sourceTab === "scan"
                    ? "bg-cursor-orange text-surface-200"
                    : "text-[var(--fg-50)] hover:bg-[var(--fg-06)]",
                )}
              >
                {t("Scan local configs")}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={sourceTab === "json"}
                onClick={() => {
                  setFileError(null);
                  setSourceTab("json");
                }}
                className={cn(
                  "rounded-md px-3 py-1.5 font-body text-xs transition-colors",
                  sourceTab === "json"
                    ? "bg-cursor-orange text-surface-200"
                    : "text-[var(--fg-50)] hover:bg-[var(--fg-06)]",
                )}
              >
                {t("Paste JSON")}
              </button>
            </div>

            {fileError && <ErrorBanner message={fileError} />}

            {sourceTab === "scan" ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <p className="font-body text-xs text-[var(--fg-45)]">
                    {t("Find servers configured in other apps on this machine.")}
                  </p>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 gap-1.5"
                    disabled={scanPending}
                    onClick={() => void scan()}
                  >
                    <RefreshCw className={cn("h-3.5 w-3.5", scanPending && "animate-spin")} />
                    {t("Rescan")}
                  </Button>
                </div>
                {scanPending && (
                  <div className="flex items-center gap-2 py-3 font-body text-xs text-[var(--fg-45)]">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {t("Scanning local configs...")}
                  </div>
                )}
                {!scanPending && scanError && <ErrorBanner message={scanError} />}
                {!scanPending && !scanError && !importPreview && (
                  <p className="py-3 font-body text-xs text-[var(--fg-40)]">
                    {t("Scan local configs or paste JSON to preview servers.")}
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <FileJson className="h-4 w-4 text-[var(--fg-50)]" />
                    <span className="font-mono text-[11px] text-[var(--fg-48)]">JSONC</span>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 gap-1.5"
                    onClick={formatJson}
                    disabled={!jsonImport.trim() || parsePending}
                  >
                    <WandSparkles className="h-3.5 w-3.5" />
                    {t("Format JSON")}
                  </Button>
                </div>
                <Suspense
                  fallback={
                    <div className="h-[260px] rounded-xl border border-[var(--fg-10)] bg-surface-200/40" />
                  }
                >
                  <JsonImportEditor
                    value={jsonImport}
                    placeholder={JSON_IMPORT_PLACEHOLDER}
                    diagnostics={jsonImportDiagnostics}
                    onChange={updateJsonImport}
                  />
                </Suspense>
                {jsonImportStatus && (
                  <div
                    className={cn(
                      "flex items-center gap-2 rounded-lg border px-3 py-2",
                      jsonImportStatusIsError
                        ? "border-error-warm/20 bg-error-warm/8"
                        : "border-[var(--fg-08)] bg-surface-300/40",
                    )}
                  >
                    {jsonImportStatusIsError ? (
                      <AlertTriangle className="h-4 w-4 text-error-warm" />
                    ) : (
                      <Check className="h-4 w-4 text-success-muted" />
                    )}
                    <p className="font-body text-xs text-[var(--fg-55)]">
                      {text(jsonImportStatus)}
                    </p>
                  </div>
                )}
                {jsonImportErrors.length > 0 && (
                  <div className="rounded-lg border border-error-warm/20 bg-error-warm/8 px-3 py-2">
                    {jsonImportErrors.map((error) => (
                      <ErrorBanner key={error} message={error} />
                    ))}
                  </div>
                )}
                <div className="flex justify-end">
                  <Button
                    onClick={() => void parseJson()}
                    disabled={
                      !jsonImport.trim() || jsonImportDiagnostics.length > 0 || parsePending
                    }
                  >
                    {parsePending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    {t("Preview Import")}
                  </Button>
                </div>
              </div>
            )}

            {showPreviewSection && (
              <div className="space-y-3 border-t border-[var(--fg-08)] pt-4">
                {scanError && sourceTab === "json" && <ErrorBanner message={scanError} />}
                {importPreview && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-full border border-[var(--fg-10)] px-2 py-0.5 font-body text-[11px] text-[var(--fg-50)]">
                      {t("Scanned: {count}", { count: importPreview.scanned })}
                    </span>
                    <span className="rounded-full border border-[var(--fg-10)] px-2 py-0.5 font-body text-[11px] text-[var(--fg-50)]">
                      {t("New: {count}", { count: importPreview.newServers })}
                    </span>
                    <span className="rounded-full border border-[var(--fg-10)] px-2 py-0.5 font-body text-[11px] text-[var(--fg-50)]">
                      {t("Duplicates skipped: {count}", { count: importPreview.duplicates.length })}
                    </span>
                    <span className="rounded-full border border-[var(--fg-10)] px-2 py-0.5 font-body text-[11px] text-[var(--fg-50)]">
                      {t("Unsupported: {count}", { count: importPreview.unsupported.length })}
                    </span>
                  </div>
                )}
                {scanStatus && (
                  <div className="flex items-center gap-2 py-1">
                    <Check className="h-4 w-4 text-success-muted" />
                    <div className="font-body text-sm text-[var(--fg-55)]">
                      {typeof scanStatus === "string"
                        ? text(scanStatus)
                        : t(scanStatus.key, scanStatus.params)}
                    </div>
                  </div>
                )}
                {hasStaticAuthorizationHeader && (
                  <div className="flex items-start gap-2 rounded-lg border border-gold/20 bg-gold/8 px-3 py-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-gold" />
                    <p className="font-body text-xs leading-relaxed text-[var(--fg-55)]">
                      {t(
                        "Static Authorization headers are stored in Moor's local SQLite database. Prefer",
                      )}{" "}
                      <code className="font-mono">{"{env:VAR_NAME}"}</code>
                      {t("when possible.")}
                    </p>
                  </div>
                )}
                {importPreview && importPreview.errors.length > 0 && (
                  <div className="rounded-lg border border-error-warm/20 bg-error-warm/8 px-3 py-2">
                    {importPreview.errors.map((error) => (
                      <ErrorBanner key={error} message={error} />
                    ))}
                  </div>
                )}

                {hasAnyPreviewRow && (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <div className="relative flex-1">
                        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--fg-40)]" />
                        <Input
                          value={previewSearch}
                          onChange={(event) => setPreviewSearch(event.target.value)}
                          placeholder={t("Search import items")}
                          aria-label={t("Search import items")}
                          className="h-8 pl-8 text-xs"
                        />
                      </div>
                      <label className="flex shrink-0 items-center gap-1.5 font-body text-xs text-[var(--fg-55)]">
                        <Checkbox
                          checked={selectAllChecked}
                          disabled={visibleCandidates.length === 0}
                          onCheckedChange={(checked) =>
                            selectImports(visibleCandidateNames, checked === true)
                          }
                          aria-label={t("Select all")}
                        />
                        {t("Select all")}
                      </label>
                    </div>
                  </div>
                )}

                {importPreview && !hasAnyPreviewRow && (
                  <p className="py-2 font-body text-xs text-[var(--fg-40)]">
                    {t("No importable servers found.")}
                  </p>
                )}
                {importPreview && hasAnyPreviewRow && !hasAnyVisibleRow && normalizedSearch && (
                  <p className="py-2 font-body text-xs text-[var(--fg-40)]">
                    {t("No import items match “{query}”", { query: previewSearch.trim() })}
                  </p>
                )}

                {visibleCandidates.length > 0 && (
                  <div
                    className="space-y-1.5"
                    role="list"
                    aria-label={t("Importable ({count})", { count: visibleCandidates.length })}
                  >
                    <p className="font-headline text-xs text-[var(--fg-55)]">
                      {t("Importable ({count})", { count: visibleCandidates.length })}
                    </p>
                    {visibleCandidates.map((server) => (
                      <div
                        key={`${server.source}:${server.name}`}
                        role="listitem"
                        className="flex items-center gap-3 rounded-xl border border-[var(--fg-06)] px-3 py-2.5 transition-colors hover:bg-surface-300/50"
                      >
                        <Checkbox
                          checked={selectedImports.has(server.name)}
                          onCheckedChange={(checked) => toggleImport(server.name, checked === true)}
                          aria-label={t("Select {name}", { name: server.name })}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <p className="truncate font-headline text-sm text-cursor-dark">
                              {server.name}
                            </p>
                            <ScannedRowMeta
                              connectionType={server.connectionType}
                              source={server.source}
                            />
                          </div>
                          <p className="truncate font-mono text-[11px] text-[var(--fg-45)]">
                            {server.connectionType === "stdio"
                              ? [server.command, ...(server.args ?? [])].filter(Boolean).join(" ")
                              : server.url}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {visibleDuplicates.length > 0 && (
                  <div
                    className="space-y-1.5"
                    role="list"
                    aria-label={t("Skipped duplicates ({count})", {
                      count: visibleDuplicates.length,
                    })}
                  >
                    <p className="font-headline text-xs text-[var(--fg-55)]">
                      {t("Skipped duplicates ({count})", { count: visibleDuplicates.length })}
                    </p>
                    {visibleDuplicates.map((server) => (
                      <div
                        key={`${server.source}:${server.name}:duplicate`}
                        role="listitem"
                        className="flex items-center gap-3 rounded-xl border border-[var(--fg-06)] bg-surface-300/20 px-3 py-2.5 opacity-75"
                      >
                        <Checkbox
                          checked={false}
                          disabled
                          aria-label={t("Select {name}", { name: server.name })}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <p className="truncate font-headline text-sm text-cursor-dark">
                              {server.name}
                            </p>
                            <ScannedRowMeta
                              connectionType={server.connectionType}
                              source={server.source}
                            />
                          </div>
                          <p className="font-body text-xs text-[var(--fg-45)]">
                            {t("A server with this name already exists locally.")}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {visibleUnsupported.length > 0 && (
                  <div className="rounded-lg border border-[var(--fg-08)] bg-surface-300/40 px-3 py-2">
                    <p className="mb-1.5 font-headline text-xs text-[var(--fg-55)]">
                      {t("Unsupported ({count})", { count: visibleUnsupported.length })}
                    </p>
                    <div className="space-y-1">
                      {visibleUnsupported.map((server) => (
                        <p
                          key={`${server.source}:${server.name}:${server.reason}`}
                          className="font-body text-xs text-[var(--fg-48)]"
                        >
                          <span className="font-mono text-[var(--fg-62)]">{server.name}</span>
                          <span className="text-[var(--fg-40)]"> · {server.source}</span>:{" "}
                          {server.reason}
                        </p>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <div hidden={mode !== "manual"}>
            <AddServerForm
              embedded
              onAdd={onAddManual}
              onClose={closePanelImmediately}
              onDirtyChange={setManualDirty}
            />
          </div>
        </div>

        {mode === "import" && (
          <div className="space-y-2 border-t border-[var(--fg-08)] px-5 py-4">
            {importError && <ErrorBanner message={importError} />}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={requestClose}>
                {t("Close")}
              </Button>
              <Button
                onClick={() => void handleExecuteImport()}
                disabled={
                  selectedImports.size === 0 || importPending || parsePending || scanPending
                }
              >
                {importPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {t("Import Selected ({count})", { count: selectedImports.size })}
              </Button>
            </div>
          </div>
        )}

        <UnsavedChangesDialog
          open={discardOpen}
          onCancel={() => setDiscardOpen(false)}
          onConfirm={closePanelImmediately}
        />
      </div>
    </div>
  );
}
