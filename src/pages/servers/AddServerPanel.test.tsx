// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { LocaleContext } from "@/contexts/LocaleContext";
import { AddServerPanel } from "@/pages/servers/AddServerPanel";
import { useConfigImport } from "@/hooks/useConfigImport";
import type { ImportPreview } from "@moor/types";

const mocks = vi.hoisted(() => ({
  post: vi.fn(),
  toastSuccess: vi.fn(),
}));

vi.mock("@/lib/api/client", () => ({ apiPost: mocks.post }));
vi.mock("sonner", () => ({ toast: { success: mocks.toastSuccess, error: vi.fn() } }));
vi.mock("@/components/shared/JsonImportEditor", () => ({
  JsonImportEditor: ({
    value,
    onChange,
    placeholder,
  }: {
    value: string;
    onChange: (value: string) => void;
    placeholder: string;
  }) => (
    <textarea
      aria-label="JSON editor"
      value={value}
      placeholder={placeholder}
      onChange={(event) => onChange(event.target.value)}
    />
  ),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const scanPreview: ImportPreview = {
  scanned: 4,
  newServers: 2,
  servers: [
    {
      name: "Alpha",
      connectionType: "http",
      url: "https://alpha.example/mcp",
      source: "cursor",
      headers: { Authorization: "Bearer static-token" },
    },
    {
      name: "Beta",
      connectionType: "stdio",
      command: "node",
      args: ["beta.js"],
      source: "claude",
    },
  ],
  duplicates: [
    {
      name: "Existing",
      connectionType: "stdio",
      command: "node",
      args: ["old.js"],
      source: "vscode",
    },
  ],
  unsupported: [{ name: "Broken", source: "windsurf", reason: "Unsupported transport" }],
  errors: [],
  diagnostics: [],
};

const emptyPreview: ImportPreview = {
  scanned: 0,
  newServers: 0,
  servers: [],
  duplicates: [],
  unsupported: [],
  errors: [],
  diagnostics: [],
};

const mounted: Array<{ root: ReturnType<typeof createRoot>; mountContainer: HTMLDivElement }> = [];

function TestHost({
  open,
  onClose,
  onAddManual,
  locale,
}: {
  open: boolean;
  onClose: () => void;
  onAddManual: (config: never) => Promise<void>;
  locale: "en" | "zh-CN";
}) {
  const state = useConfigImport();
  return (
    <LocaleContext.Provider value={locale}>
      <AddServerPanel
        state={state}
        open={open}
        onClose={onClose}
        onAddManual={onAddManual as never}
      />
    </LocaleContext.Provider>
  );
}

function mount(open = true, locale: "en" | "zh-CN" = "en") {
  const onClose = vi.fn();
  const onAddManual = vi.fn(async () => undefined);
  const client = new QueryClient();
  const mountContainer = document.createElement("div");
  document.body.appendChild(mountContainer);
  const root = createRoot(mountContainer);
  const render = (nextOpen: boolean) => {
    act(() => {
      root.render(
        <QueryClientProvider client={client}>
          <TestHost
            open={nextOpen}
            onClose={onClose}
            onAddManual={onAddManual as never}
            locale={locale}
          />
        </QueryClientProvider>,
      );
    });
  };
  render(open);
  mounted.push({ root, mountContainer });
  const rerenderOpen = (nextOpen: boolean) => render(nextOpen);
  // 面板通过 portal 挂载到 document.body，测试查询范围需要覆盖整个 body。
  return { container: document.body, onClose, onAddManual, rerenderOpen };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.post.mockImplementation(async (path: string) => {
    if (path === "/api/import/scan") return scanPreview;
    if (path === "/api/import/parse") return scanPreview;
    if (path === "/api/import/execute") return { imported: ["Alpha"], skipped: [] };
    throw new Error(`unexpected path ${path}`);
  });
});

afterEach(() => {
  for (const { root, mountContainer } of mounted.splice(0)) {
    act(() => root.unmount());
    mountContainer.remove();
  }
  document.body.innerHTML = "";
});

const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;

function typeInto(input: HTMLInputElement, value: string) {
  act(() => {
    setValue?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function tab(container: HTMLElement, name: string) {
  return [...container.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(
    (candidate) => candidate.textContent?.trim() === name,
  );
}

function clickTab(container: HTMLElement, name: string) {
  act(() => {
    tab(container, name)?.click();
  });
}

function buttonByText(root: ParentNode, text: string) {
  return [...root.querySelectorAll<HTMLButtonElement>("button")].find(
    (candidate) => candidate.textContent?.trim() === text,
  );
}

function dropFiles(target: HTMLElement, files: File[]) {
  const dispatch = (type: string) => {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, "dataTransfer", {
      value: { files, types: ["Files"], dropEffect: "none" },
      writable: true,
    });
    target.dispatchEvent(event);
  };
  act(() => {
    dispatch("dragenter");
    dispatch("dragover");
  });
  return dispatch;
}

describe("AddServerPanel drawer", () => {
  it("does not render while closed, opens on Import JSON without scanning, and scans on each Scan local configs selection", async () => {
    const closed = mount(false);
    expect(closed.container.querySelector('[role="dialog"]')).toBeNull();
    expect(mocks.post).not.toHaveBeenCalled();

    closed.rerenderOpen(true);
    const dialog = closed.container.querySelector('[role="dialog"]');
    expect(dialog?.getAttribute("aria-modal")).toBe("true");
    expect(dialog?.textContent).toContain("Add Server");
    expect(tab(closed.container, "Import JSON")?.getAttribute("aria-selected")).toBe("true");
    expect(mocks.post).not.toHaveBeenCalled();

    clickTab(closed.container, "Scan local configs");
    await vi.waitFor(() => expect(mocks.post).toHaveBeenCalledTimes(1));
    expect(mocks.post).toHaveBeenCalledWith("/api/import/scan", {});
    await vi.waitFor(() => expect(closed.container.textContent).toContain("Alpha"));

    closed.rerenderOpen(false);
    closed.rerenderOpen(true);
    expect(tab(closed.container, "Import JSON")?.getAttribute("aria-selected")).toBe("true");
    expect(mocks.post).toHaveBeenCalledTimes(1);
    clickTab(closed.container, "Scan local configs");
    await vi.waitFor(() => expect(mocks.post).toHaveBeenCalledTimes(2));
  });

  it("portals the full-height drawer into document.body", () => {
    const { container } = mount();
    const backdrop = container.querySelector<HTMLElement>(
      '[data-testid="add-server-panel-backdrop"]',
    );
    const panel = container.querySelector<HTMLElement>('[data-testid="add-server-panel"]');
    expect(backdrop?.parentElement).toBe(document.body);
    expect(backdrop?.className).toContain("fixed");
    expect(backdrop?.className).toContain("inset-0");
    expect(panel?.className).toContain("h-full");
  });

  it("closes via close button, backdrop click and Escape", async () => {
    const { container, onClose } = mount();

    act(() => {
      buttonByText(container, "Close")?.click();
    });
    expect(onClose).toHaveBeenCalledTimes(1);

    const backdrop = container.querySelector<HTMLElement>(
      '[data-testid="add-server-panel-backdrop"]',
    );
    act(() => {
      backdrop?.click();
    });
    expect(onClose).toHaveBeenCalledTimes(2);

    act(() => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it("shows scan loading, rescan and scan failure states", async () => {
    let rejectScan!: (error: Error) => void;
    mocks.post.mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          rejectScan = reject;
        }),
    );
    const { container } = mount();
    clickTab(container, "Scan local configs");
    expect(container.textContent).toContain("Scanning local configs...");
    expect(buttonByText(container, "Import Selected (0)")?.disabled).toBe(true);

    await act(async () => {
      rejectScan(new Error("scan failed"));
    });
    await vi.waitFor(() => expect(container.textContent).toContain("scan failed"));

    mocks.post.mockResolvedValueOnce(scanPreview);
    await act(async () => {
      buttonByText(container, "Rescan")?.click();
    });
    await vi.waitFor(() => expect(mocks.post).toHaveBeenCalledTimes(2));
    await vi.waitFor(() => expect(container.textContent).toContain("Alpha"));
  });

  it("disables import while rescanning with an existing selection and re-enables after success", async () => {
    const { container } = mount();
    clickTab(container, "Scan local configs");
    await vi.waitFor(() => expect(container.textContent).toContain("Alpha"));
    expect(buttonByText(container, "Import Selected (2)")?.disabled).toBe(false);

    let resolveScan!: (value: ImportPreview) => void;
    mocks.post.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveScan = resolve;
        }),
    );
    await act(async () => {
      buttonByText(container, "Rescan")?.click();
    });
    expect(container.textContent).toContain("Scanning local configs...");
    expect(buttonByText(container, "Import Selected (2)")?.disabled).toBe(true);

    await act(async () => {
      resolveScan(scanPreview);
    });
    await vi.waitFor(() =>
      expect(buttonByText(container, "Import Selected (2)")?.disabled).toBe(false),
    );
  });

  it("renders unified preview sections with counts, duplicate reason, unsupported info and static auth warning", async () => {
    const { container } = mount();
    clickTab(container, "Scan local configs");
    await vi.waitFor(() => expect(container.textContent).toContain("Alpha"));

    expect(container.textContent).toContain("Scanned: 4");
    expect(container.textContent).toContain("New: 2");
    expect(container.textContent).toContain("Duplicates skipped: 1");
    expect(container.textContent).toContain("Unsupported: 1");
    expect(container.textContent).toContain("Importable (2)");
    expect(container.textContent).toContain("Skipped duplicates (1)");
    expect(container.textContent).toContain("A server with this name already exists locally.");
    expect(container.textContent).toContain("Existing");
    expect(container.textContent).toContain("Broken");
    expect(container.textContent).toContain("windsurf");
    expect(container.textContent).toContain("Unsupported transport");
    expect(container.textContent).toContain("Static Authorization headers");
    expect(container.textContent).toContain("cursor");
    expect(container.textContent).toContain("https://alpha.example/mcp");

    const duplicateCheckbox = container.querySelector<HTMLButtonElement>(
      '[role="checkbox"][aria-label="Select Existing"]',
    );
    expect(duplicateCheckbox?.disabled).toBe(true);
    expect(duplicateCheckbox?.getAttribute("aria-checked")).toBe("false");
  });

  it("filters preview rows by search and keeps selection while toggling select all", async () => {
    const { container } = mount();
    clickTab(container, "Scan local configs");
    await vi.waitFor(() => expect(container.textContent).toContain("Alpha"));
    expect(buttonByText(container, "Import Selected (2)")).toBeDefined();

    const search = container.querySelector<HTMLInputElement>(
      'input[aria-label="Search import items"]',
    );
    expect(search).not.toBeNull();
    typeInto(search!, "alpha");
    expect(container.textContent).toContain("Alpha");
    expect(container.textContent).not.toContain("Beta");
    expect(container.textContent).not.toContain("Existing");

    const selectAll = () =>
      container.querySelector<HTMLElement>('[role="checkbox"][aria-label="Select all"]');
    expect(selectAll()?.getAttribute("aria-checked")).toBe("true");
    act(() => {
      selectAll()?.click();
    });
    // 仅取消当前可见的 Alpha,Beta 仍保持选中
    expect(buttonByText(container, "Import Selected (1)")).toBeDefined();
    expect(selectAll()?.getAttribute("aria-checked")).toBe("false");

    act(() => {
      selectAll()?.click();
    });
    expect(buttonByText(container, "Import Selected (2)")).toBeDefined();

    typeInto(search!, "beta");
    expect(container.textContent).toContain("Beta");
    expect(container.textContent).not.toContain("Alpha");
    expect(selectAll()?.getAttribute("aria-checked")).toBe("true");
    expect(buttonByText(container, "Import Selected (2)")).toBeDefined();

    // 清空搜索后取消单选 Beta,全选框变为部分选中且计数为 1
    typeInto(search!, "");
    const betaCheckbox = container.querySelector<HTMLElement>(
      '[role="checkbox"][aria-label="Select Beta"]',
    );
    act(() => {
      betaCheckbox?.click();
    });
    expect(buttonByText(container, "Import Selected (1)")).toBeDefined();
    expect(selectAll()?.getAttribute("aria-checked")).toBe("mixed");
  });

  it("defaults to Import JSON editor, parses with the existing endpoint, and rescans when entering Scan local configs", async () => {
    const { container } = mount();
    expect(tab(container, "Import JSON")?.getAttribute("aria-selected")).toBe("true");
    expect(container.querySelector('[aria-label="Import source"]')).toBeNull();
    await vi.waitFor(() => {
      expect(
        container.querySelector<HTMLTextAreaElement>('textarea[aria-label="JSON editor"]'),
      ).not.toBeNull();
    });
    const editor = container.querySelector<HTMLTextAreaElement>(
      'textarea[aria-label="JSON editor"]',
    )!;
    expect(buttonByText(container, "Preview Import")?.disabled).toBe(true);

    act(() => {
      const descriptor = Object.getOwnPropertyDescriptor(
        HTMLTextAreaElement.prototype,
        "value",
      )?.set;
      descriptor?.call(editor, '{"mcpServers":');
      editor.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(buttonByText(container, "Preview Import")?.disabled).toBe(true);
    expect(container.textContent).toContain("JSON");

    act(() => {
      const descriptor = Object.getOwnPropertyDescriptor(
        HTMLTextAreaElement.prototype,
        "value",
      )?.set;
      descriptor?.call(editor, '{"mcpServers": {"Alpha": {"url": "https://a"}}}');
      editor.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(buttonByText(container, "Preview Import")?.disabled).toBe(false);

    mocks.post.mockClear();
    mocks.post.mockResolvedValueOnce({
      ...scanPreview,
      duplicates: [],
      unsupported: [],
      newServers: 1,
      servers: [scanPreview.servers[0]],
    });
    await act(async () => {
      buttonByText(container, "Preview Import")?.click();
    });
    await vi.waitFor(() =>
      expect(mocks.post).toHaveBeenCalledWith("/api/import/parse", {
        content: '{"mcpServers": {"Alpha": {"url": "https://a"}}}',
      }),
    );
    await vi.waitFor(() => expect(container.textContent).toContain("Importable (1)"));

    // 切到扫描页签:清空 JSON 预览并自动重新扫描
    clickTab(container, "Scan local configs");
    expect(container.textContent).not.toContain("Importable (1)");
    expect(container.textContent).toContain("Scanning local configs...");
    await vi.waitFor(() => expect(mocks.post).toHaveBeenCalledWith("/api/import/scan", {}));
    await vi.waitFor(() => expect(container.textContent).toContain("Importable (2)"));
  });

  it("shows parse errors inline and keeps import disabled", async () => {
    const { container } = mount();
    await vi.waitFor(() => {
      expect(
        container.querySelector<HTMLTextAreaElement>('textarea[aria-label="JSON editor"]'),
      ).not.toBeNull();
    });
    const editor = container.querySelector<HTMLTextAreaElement>(
      'textarea[aria-label="JSON editor"]',
    )!;
    const descriptor = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
    act(() => {
      descriptor?.call(editor, '{"mcpServers": {"X": {"url": "https://x"}}}');
      editor.dispatchEvent(new Event("input", { bubbles: true }));
    });
    mocks.post.mockResolvedValueOnce({
      scanned: 1,
      newServers: 0,
      servers: [],
      duplicates: [],
      unsupported: [],
      errors: ["Invalid MCP configuration"],
      diagnostics: [],
    });
    await act(async () => {
      buttonByText(container, "Preview Import")?.click();
    });
    await vi.waitFor(() => expect(container.textContent).toContain("Invalid MCP configuration"));
    expect(buttonByText(container, "Import Selected (0)")?.disabled).toBe(true);
  });

  it("drag-and-drop JSON file: shows overlay, loads content into JSON tab and parses; rejects invalid drops", async () => {
    const { container } = mount();
    const dialog = container.querySelector<HTMLElement>('[data-testid="add-server-panel"]')!;
    const jsonFile = {
      name: "config.json",
      text: async () => '{"mcpServers": {"Dropped": {"url": "https://d"}}}',
    } as unknown as File;

    const dispatch = dropFiles(dialog, [jsonFile]);
    expect(container.querySelector('[data-testid="file-drop-overlay"]')?.textContent).toContain(
      "Release to import JSON file",
    );

    mocks.post.mockClear();
    mocks.post.mockResolvedValueOnce({
      scanned: 1,
      newServers: 1,
      servers: [
        { name: "Dropped", connectionType: "http", url: "https://d", source: "json-import" },
      ],
      duplicates: [],
      unsupported: [],
      errors: [],
      diagnostics: [],
    });
    await act(async () => {
      dispatch("drop");
    });
    await vi.waitFor(() =>
      expect(mocks.post).toHaveBeenCalledWith("/api/import/parse", {
        content: '{"mcpServers": {"Dropped": {"url": "https://d"}}}',
      }),
    );
    expect(container.querySelector('[data-testid="file-drop-overlay"]')).toBeNull();
    expect(tab(container, "Import JSON")?.getAttribute("aria-selected")).toBe("true");
    await vi.waitFor(() => {
      expect(
        container.querySelector<HTMLTextAreaElement>('textarea[aria-label="JSON editor"]')?.value,
      ).toBe('{"mcpServers": {"Dropped": {"url": "https://d"}}}');
    });
    await vi.waitFor(() => expect(container.textContent).toContain("Dropped"));

    const badFile = { name: "notes.txt", text: async () => "nope" } as unknown as File;
    const dispatchBad = dropFiles(dialog, [badFile]);
    await act(async () => {
      dispatchBad("drop");
    });
    await vi.waitFor(() =>
      expect(container.textContent).toContain("Only .json and .jsonc files are supported."),
    );

    const second = { name: "two.json", text: async () => "{}" } as unknown as File;
    const dispatchMany = dropFiles(dialog, [jsonFile, second]);
    await act(async () => {
      dispatchMany("drop");
    });
    await vi.waitFor(() =>
      expect(container.textContent).toContain("Only one JSON file can be dropped at a time."),
    );
  });

  it("hides the file drop overlay on drag leave and drag cancel", async () => {
    const { container } = mount();
    const dialog = container.querySelector<HTMLElement>('[data-testid="add-server-panel"]')!;
    const jsonFile = { name: "config.json", text: async () => "{}" } as unknown as File;

    dropFiles(dialog, [jsonFile]);
    expect(container.querySelector('[data-testid="file-drop-overlay"]')).not.toBeNull();
    act(() => {
      dialog.dispatchEvent(new Event("dragleave", { bubbles: true, cancelable: true }));
    });
    expect(container.querySelector('[data-testid="file-drop-overlay"]')).toBeNull();

    dropFiles(dialog, [jsonFile]);
    expect(container.querySelector('[data-testid="file-drop-overlay"]')).not.toBeNull();
    act(() => {
      window.dispatchEvent(new Event("dragend"));
    });
    expect(container.querySelector('[data-testid="file-drop-overlay"]')).toBeNull();
  });

  it("imports only selected new candidates, reports counts, closes and refreshes", async () => {
    const { container, onClose } = mount();
    clickTab(container, "Scan local configs");
    await vi.waitFor(() => expect(container.textContent).toContain("Alpha"));
    mocks.post.mockClear();
    mocks.post.mockResolvedValueOnce({ imported: ["Alpha"], skipped: [] });

    await act(async () => {
      buttonByText(container, "Import Selected (2)")?.click();
    });
    await vi.waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(mocks.post).toHaveBeenCalledTimes(1);
    expect(mocks.post).toHaveBeenCalledWith("/api/import/execute", {
      servers: [scanPreview.servers[0], scanPreview.servers[1]],
    });
    expect(mocks.toastSuccess).toHaveBeenCalledWith("Imported 1 servers. Skipped 0.");
  });

  it("keeps the drawer open with an inline error and selection when import fails", async () => {
    const { container, onClose } = mount();
    clickTab(container, "Scan local configs");
    await vi.waitFor(() => expect(container.textContent).toContain("Alpha"));
    mocks.post.mockRejectedValueOnce(new Error("Import failed"));

    await act(async () => {
      buttonByText(container, "Import Selected (2)")?.click();
    });
    await vi.waitFor(() => expect(container.textContent).toContain("Import failed"));
    expect(onClose).not.toHaveBeenCalled();
    expect(buttonByText(container, "Import Selected (2)")).toBeDefined();
  });

  it("shows completion info for zero-new scans while still listing duplicates and unsupported entries", async () => {
    mocks.post.mockResolvedValue({
      ...emptyPreview,
      scanned: 2,
      duplicates: [scanPreview.duplicates[0]],
      unsupported: [scanPreview.unsupported[0]],
    });
    const { container } = mount();
    clickTab(container, "Scan local configs");
    await vi.waitFor(() =>
      expect(container.textContent).toContain("Scanned 2 configs. No new servers found."),
    );
    expect(container.textContent).toContain("Skipped duplicates (1)");
    expect(container.textContent).toContain("Unsupported (1)");
    expect(buttonByText(container, "Import Selected (0)")?.disabled).toBe(true);
  });

  it("shows an empty hint when the preview has no rows at all", async () => {
    mocks.post.mockResolvedValue({ ...emptyPreview, scanned: 0 });
    const { container } = mount();
    clickTab(container, "Scan local configs");
    await vi.waitFor(() => expect(container.textContent).toContain("No importable servers found."));
  });

  it("localizes the drawer in Chinese", async () => {
    const { container } = mount(true, "zh-CN");
    const tabLabels = [...container.querySelectorAll<HTMLButtonElement>('[role="tab"]')].map(
      (candidate) => candidate.textContent?.trim(),
    );
    expect(tabLabels).toEqual(["导入 JSON 文件", "手动添加", "扫描本机配置"]);
    expect(tab(container, "导入 JSON 文件")?.getAttribute("aria-selected")).toBe("true");
    clickTab(container, "扫描本机配置");
    await vi.waitFor(() => expect(container.textContent).toContain("Alpha"));
    expect(container.textContent).toContain("添加服务器");
    expect(container.textContent).toContain("导入所选（2）");
    expect(container.textContent).toContain("本地已存在同名服务器。");
    expect(container.textContent).toContain("已跳过重复（1）");
    expect(tab(container, "扫描本机配置")?.getAttribute("aria-selected")).toBe("true");
    expect(container.querySelector('[aria-label="Import source"]')).toBeNull();
    expect(container.textContent).not.toContain("粘贴 JSON");
  });
});

describe("AddServerPanel mode tabs and manual add", () => {
  it("orders Import JSON, Manual add, Scan local configs with Import JSON default, preserves manual draft and guards dirty close", async () => {
    const { container, onClose, rerenderOpen } = mount();
    const tabLabels = [...container.querySelectorAll<HTMLButtonElement>('[role="tab"]')].map(
      (candidate) => candidate.textContent?.trim(),
    );
    expect(tabLabels).toEqual(["Import JSON", "Manual add", "Scan local configs"]);
    expect(tab(container, "Import JSON")?.getAttribute("aria-selected")).toBe("true");
    expect(tab(container, "Manual add")?.getAttribute("aria-selected")).toBe("false");
    expect(tab(container, "Scan local configs")?.getAttribute("aria-selected")).toBe("false");
    expect(container.querySelector('textarea[aria-label="JSON editor"]')).not.toBeNull();
    expect(mocks.post).not.toHaveBeenCalled();

    act(() => {
      tab(container, "Manual add")?.click();
    });
    expect(tab(container, "Manual add")?.getAttribute("aria-selected")).toBe("true");
    const nameInput = container.querySelector<HTMLInputElement>(
      'input[placeholder="e.g., github"]',
    );
    expect(nameInput).not.toBeNull();
    typeInto(nameInput!, "My Server");

    act(() => {
      tab(container, "Import JSON")?.click();
    });
    expect(tab(container, "Import JSON")?.getAttribute("aria-selected")).toBe("true");
    expect(container.querySelector('textarea[aria-label="JSON editor"]')).not.toBeNull();
    act(() => {
      tab(container, "Manual add")?.click();
    });
    expect(
      container.querySelector<HTMLInputElement>('input[placeholder="e.g., github"]')?.value,
    ).toBe("My Server");

    act(() => {
      container.querySelector<HTMLButtonElement>('button[aria-label="Close"]')?.click();
    });
    expect(onClose).not.toHaveBeenCalled();
    const dialog = document.body.querySelector<HTMLElement>('[role="alertdialog"]');
    expect(dialog?.textContent).toContain("Discard unsaved changes?");
    const cancel = [...(dialog?.querySelectorAll<HTMLButtonElement>("button") ?? [])].find(
      (candidate) => candidate.textContent?.trim() === "Cancel",
    );
    act(() => {
      cancel?.click();
    });
    expect(onClose).not.toHaveBeenCalled();
    expect(container.querySelector('[data-testid="add-server-panel"]')).not.toBeNull();

    act(() => {
      container.querySelector<HTMLButtonElement>('button[aria-label="Close"]')?.click();
    });
    const confirmDialog = document.body.querySelector<HTMLElement>('[role="alertdialog"]');
    const discard = [...(confirmDialog?.querySelectorAll<HTMLButtonElement>("button") ?? [])].find(
      (candidate) => candidate.textContent?.trim() === "Discard changes",
    );
    await act(async () => {
      discard?.click();
    });
    expect(onClose).toHaveBeenCalledTimes(1);

    rerenderOpen(false);
    rerenderOpen(true);
    expect(tab(container, "Import JSON")?.getAttribute("aria-selected")).toBe("true");
    act(() => {
      tab(container, "Manual add")?.click();
    });
    expect(
      container.querySelector<HTMLInputElement>('input[placeholder="e.g., github"]')?.value,
    ).toBe("");
  });

  it("submits the manual form through onAddManual and closes the panel", async () => {
    const { container, onClose, onAddManual } = mount();

    act(() => {
      tab(container, "Manual add")?.click();
    });
    const nameInput = container.querySelector<HTMLInputElement>(
      'input[placeholder="e.g., github"]',
    );
    const commandInput = container.querySelector<HTMLInputElement>(
      'input[placeholder="e.g., npx -y @modelcontextprotocol/server-github"]',
    );
    typeInto(nameInput!, "My Server");
    typeInto(commandInput!, "node");

    const submit = buttonByText(container, "Add Server");
    expect(submit?.disabled).toBe(false);
    await act(async () => {
      submit?.click();
    });

    expect(onAddManual).toHaveBeenCalledTimes(1);
    expect(onAddManual).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "My Server",
        connectionType: "stdio",
        command: "node",
      }),
    );
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("does not show the import drop overlay on the manual tab", async () => {
    const { container } = mount();
    act(() => {
      tab(container, "Manual add")?.click();
    });
    const dialog = container.querySelector<HTMLElement>('[data-testid="add-server-panel"]')!;
    const jsonFile = { name: "config.json", text: async () => "{}" } as unknown as File;
    dropFiles(dialog, [jsonFile]);
    expect(container.querySelector('[data-testid="file-drop-overlay"]')).toBeNull();
  });
});
