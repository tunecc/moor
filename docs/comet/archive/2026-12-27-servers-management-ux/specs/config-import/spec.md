# Config Import

## Scenario: single import entry and drawer

The Servers page header contains a single "导入" (Import) button instead of separate "导入 JSON" and "扫描配置" buttons. Clicking it opens a right-side import drawer rendered as a modal dialog (`role="dialog"`, `aria-modal="true"`) titled "导入服务器" (Import Servers). The drawer closes via Esc, clicking the backdrop, or a labelled close button; closing does not navigate away from the Servers page and does not modify any server data. The drawer keeps the page behind it mounted and unchanged.

## Scenario: source tabs and automatic scan

The drawer has two source tabs: "扫描本机配置" (Scan local configs, default active) and "粘贴 JSON" (Paste JSON). When the drawer opens on the scan tab, a scan of local client configs is triggered automatically exactly once per open through the existing scan endpoint. While scanning, the drawer shows a localized loading state and disables import actions. The scan tab has a "重新扫描" (Rescan) button that re-runs the scan. A scan failure shows a localized inline error in the drawer. Switching tabs does not trigger another scan.

## Scenario: switching sources resets preview

Switching between "扫描本机配置" and "粘贴 JSON" clears the current preview candidates, selection set, search filter, and source-related inline errors. It never mutates server data. Switching back to the scan tab does not automatically rescan; the user can press "重新扫描".

## Scenario: paste JSON editor and preview

The "粘贴 JSON" tab renders the existing CodeMirror-based JSON/JSONC editor with placeholder example, JSONC syntax diagnostics, a "格式化 JSON" (Format JSON) button, and a "预览导入" (Preview Import) button. Preview is disabled when the editor is empty or has syntax diagnostics. Pressing preview calls the existing parse endpoint with the editor content. Parse/syntax errors are displayed in the drawer and produce no importable candidates. On success the parsed candidates populate the unified preview and are selected by default. Format JSON keeps its existing JSONC formatting and error status behavior.

## Scenario: drag JSON file into drawer

Dragging a file over the open drawer shows a localized drop overlay ("松开导入 JSON 文件" / release to import JSON file). Dropping a single `.json` or `.jsonc` file reads its UTF-8 text, switches to the "粘贴 JSON" tab, fills the editor with the file content, clears stale errors, and automatically runs the preview parse. Invalid JSON shows editor diagnostics and an inline error with no candidates. Dropping a non-json file or multiple files shows a localized inline error and leaves the existing editor content, preview, and selection unchanged. The overlay disappears on drag leave, drop, or cancel; drops outside the open drawer are ignored.

## Scenario: unified preview sections

The unified preview displays results from either source and categorizes rows into: importable new servers, skipped duplicates, unsupported entries, and errors. A summary shows localized counts for scanned/new/duplicate/unsupported items. Each importable row shows a checkbox (checked by default), server name, connection type badge (stdio or HTTP/SSE), source client/source id, and a single-line command or URL preview. Each duplicate row is shown in a separate "已跳过（重复）" section with a disabled unchecked checkbox, its name, source, and the localized reason "本地已存在同名服务器" (a server with this name already exists locally). Unsupported rows show name, source, and reason. Errors are rendered in an error area. The existing static Authorization header warning remains shown when any importable candidate carries a static Authorization header.

## Scenario: preview search and select all

The unified preview includes a search input labelled "搜索导入项" that filters preview rows case-insensitively by server name or source. A "全选" (Select all) checkbox selects or deselects all currently visible importable new candidates; it is checked when all visible importable candidates are selected, indeterminate (`aria-checked="mixed"`) when only some are selected, and unchecked when none is selected. Duplicate and unsupported rows are never selectable. Selection persists while the search filter changes, and the primary import button label "导入所选 ({count})" counts all selected importable candidates, including those hidden by the current search filter.

## Scenario: execute import

The primary button "导入所选 ({count})" is disabled when no candidate is selected or an import request is pending. Clicking it sends only the selected importable candidate servers to the existing import execute endpoint; duplicate and unsupported rows are never submitted. While pending, duplicate triggers are disabled and a progress state is shown. On success the drawer closes, the server list is refreshed, the imported servers appear (defaulting to Ungrouped), and a localized success toast reports imported and skipped counts. If the endpoint reports skipped duplicates, the toast mentions the skipped count. On failure a localized inline error is shown in the drawer, the drawer stays open, and the selection is preserved for retry.

## Scenario: empty states

If a scan finds no new servers, the drawer shows a localized completion message (including scanned count when available) and still lists any duplicates/unsupported entries found. If the preview has no rows at all, a localized empty hint is shown. The import button stays disabled with zero selected candidates. A duplicate-only or unsupported-only result shows those sections clearly instead of silently hiding them.

## Scenario: localization and regression

All new or modified strings in the import drawer are available in both English and Simplified Chinese through the existing locale mechanism. The existing backend scan/parse/execute semantics are unchanged: stdio and HTTP/SSE servers import with existing field mappings, unsupported entries are never saved, duplicate names are skipped, JSONC parsing/formatting behavior is preserved, and the request payload remains compatible with the current API. Existing scan/parse/execute tests continue to pass; automated frontend tests cover drawer open/close, automatic scan, tab switching reset, JSON parse/format flow, file drop handling, preview sections and duplicate presentation, search/select-all, import submission and success/failure feedback.
