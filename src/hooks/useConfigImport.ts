import type { MessageKey } from "@/lib/messages";
import { getErrorMessage } from "@/lib/utils";
import { useCallback, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { apiPost } from "@/lib/api/client";
import { routes } from "@/lib/api-routes";
import { serverKeys } from "@/lib/query-keys";
import { formatJsonImport, getJsonImportDiagnostics } from "@/lib/json-import-editor";
import type { ScannedServer, ImportPreview as ImportPreviewType } from "@moor/types";

type ImportPreview = ImportPreviewType;
export type ImportSourceTab = "scan" | "json";

export function useConfigImport() {
  const queryClient = useQueryClient();

  const [sourceTab, setSourceTabState] = useState<ImportSourceTab>("scan");
  const sourceTabRef = useRef<ImportSourceTab>("scan");

  const [scanCandidates, setScanCandidates] = useState<ScannedServer[]>([]);
  const [selectedImports, setSelectedImports] = useState<Set<string>>(new Set());
  const [scanStatus, setScanStatus] = useState<
    string | { key: MessageKey; params: Record<string, number> } | null
  >(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanPending, setScanPending] = useState(false);
  const [importPreview, setImportPreview] = useState<ImportPreview | null>(null);
  const [previewSearch, setPreviewSearch] = useState("");

  const [jsonImport, setJsonImport] = useState("");
  const [jsonImportErrors, setJsonImportErrors] = useState<string[]>([]);
  const [jsonImportStatus, setJsonImportStatus] = useState<string | null>(null);
  const [parsePending, setParsePending] = useState(false);
  const jsonImportDiagnostics = useMemo(() => getJsonImportDiagnostics(jsonImport), [jsonImport]);

  const [importPending, setImportPending] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  const resetSourcePreview = useCallback(() => {
    setImportPreview(null);
    setScanCandidates([]);
    setSelectedImports(new Set());
    setScanStatus(null);
    setScanError(null);
    setJsonImportErrors([]);
    setJsonImportStatus(null);
    setPreviewSearch("");
    setImportError(null);
    setScanPending(false);
    setParsePending(false);
  }, []);

  const resetForOpen = useCallback(() => {
    sourceTabRef.current = "json";
    setSourceTabState("json");
    resetSourcePreview();
  }, [resetSourcePreview]);

  const applyImportPreview = useCallback((result: ImportPreview) => {
    setImportPreview(result);
    setScanCandidates(result.servers);
    setSelectedImports(new Set(result.servers.map((server) => server.name)));
    setScanStatus(
      result.newServers === 0
        ? {
            key: "Scanned {count} configs. No new servers found.",
            params: { count: result.scanned },
          }
        : null,
    );
  }, []);

  const setSourceTab = useCallback(
    (tab: ImportSourceTab) => {
      if (sourceTabRef.current === tab) return;
      sourceTabRef.current = tab;
      setSourceTabState(tab);
      resetSourcePreview();
    },
    [resetSourcePreview],
  );

  const scan = useCallback(async () => {
    setScanPending(true);
    setScanError(null);
    setScanStatus(null);
    try {
      const result = await apiPost<ImportPreview>(routes.import.scan(), {});
      if (sourceTabRef.current !== "scan") return;
      applyImportPreview(result);
    } catch (err) {
      if (sourceTabRef.current !== "scan") return;
      setScanError(getErrorMessage(err, "Unable to scan local configs"));
    } finally {
      setScanPending(false);
    }
  }, [applyImportPreview]);

  const updateJsonImport = useCallback((value: string) => {
    setJsonImport(value);
    setJsonImportErrors([]);
    setJsonImportStatus(null);
  }, []);

  const formatJson = useCallback(() => {
    const result = formatJsonImport(jsonImport);
    setJsonImportErrors([]);

    if (result.diagnostics.length > 0) {
      setJsonImportStatus("Fix JSON syntax errors before formatting.");
      return;
    }

    setJsonImport(result.value);
    setJsonImportStatus(result.formatted ? "JSON formatted." : "JSON is already formatted.");
  }, [jsonImport]);

  const runParse = useCallback(
    async (content: string): Promise<boolean> => {
      const diagnostics = getJsonImportDiagnostics(content);
      if (diagnostics.length > 0 || !content.trim()) {
        setJsonImportErrors([]);
        setJsonImportStatus("Fix JSON syntax errors before previewing.");
        return false;
      }

      setParsePending(true);
      try {
        const result = await apiPost<ImportPreview>(routes.import.parse(), { content });
        if (sourceTabRef.current !== "json") return false;
        if (result.errors.length > 0 || (result.diagnostics?.length ?? 0) > 0) {
          setImportPreview(result);
          setScanCandidates([]);
          setSelectedImports(new Set());
          setJsonImportErrors(
            result.errors.length > 0 ? [] : result.diagnostics.map((d) => d.message),
          );
          setJsonImportStatus(null);
          return false;
        }

        applyImportPreview(result);
        setJsonImportErrors([]);
        setJsonImportStatus(null);
        return true;
      } catch (err) {
        if (sourceTabRef.current !== "json") return false;
        setJsonImportErrors([getErrorMessage(err, "Unable to preview import")]);
        setJsonImportStatus(null);
        return false;
      } finally {
        setParsePending(false);
      }
    },
    [applyImportPreview],
  );

  const parseJson = useCallback(() => runParse(jsonImport), [runParse, jsonImport]);

  const loadJsonFileContent = useCallback(
    async (content: string) => {
      sourceTabRef.current = "json";
      setSourceTabState("json");
      resetSourcePreview();
      setJsonImport(content);
      await runParse(content);
    },
    [resetSourcePreview, runParse],
  );

  const executeImport = useCallback(async () => {
    if (importPending || scanPending) return null;
    const serversToImport = scanCandidates.filter((server) => selectedImports.has(server.name));
    setImportPending(true);
    setImportError(null);
    try {
      const result = await apiPost<{ imported: string[]; skipped: string[] }>(
        routes.import.execute(),
        { servers: serversToImport },
      );
      setScanStatus({
        key: "Imported {imported} servers. Skipped {skipped}.",
        params: { imported: result.imported.length, skipped: result.skipped.length },
      });
      setScanCandidates([]);
      setSelectedImports(new Set());
      setImportPreview(null);
      void queryClient.invalidateQueries({ queryKey: serverKeys.list() });
      return result;
    } catch (err) {
      setImportError(getErrorMessage(err, "Unable to import servers"));
      return null;
    } finally {
      setImportPending(false);
    }
  }, [importPending, scanPending, scanCandidates, selectedImports, queryClient]);

  const toggleImport = useCallback((name: string, checked: boolean) => {
    setSelectedImports((prev) => {
      const next = new Set(prev);
      if (checked) next.add(name);
      else next.delete(name);
      return next;
    });
  }, []);

  const selectImports = useCallback((names: string[], checked: boolean) => {
    setSelectedImports((prev) => {
      const next = new Set(prev);
      for (const name of names) {
        if (checked) next.add(name);
        else next.delete(name);
      }
      return next;
    });
  }, []);

  const clearScan = useCallback(() => {
    setScanCandidates([]);
    setScanStatus(null);
    setScanError(null);
    setImportPreview(null);
  }, []);

  const clearJsonImport = useCallback(() => {
    setJsonImport("");
    setJsonImportErrors([]);
    setJsonImportStatus(null);
  }, []);

  const hasStaticAuthorizationHeader = scanCandidates.some((server) => {
    const authorization = Object.entries(server.headers ?? {}).find(
      ([key]) => key.toLowerCase() === "authorization",
    )?.[1];
    return Boolean(authorization && !authorization.includes("{env:"));
  });

  return {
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
    jsonImportStatusIsError: jsonImportStatus?.startsWith("Fix ") ?? false,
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
    clearScan,
    clearJsonImport,
  };
}
