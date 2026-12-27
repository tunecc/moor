# Server Groups

## Scenario: data migration

Given an existing Moor database, when migrations run, then a `server_groups` table is created with columns `id TEXT PRIMARY KEY`, `name TEXT NOT NULL`, `sort_order INTEGER NOT NULL DEFAULT 0`, `created_at TEXT NOT NULL`, `updated_at TEXT NOT NULL`. A nullable `group_id TEXT` column is added to `mcp_servers`; existing servers keep `group_id` NULL (ungrouped). The migration is idempotent via `CREATE TABLE IF NOT EXISTS`, `ensure_column`, and `CREATE INDEX IF NOT EXISTS`, and may be run repeatedly without error. The existing `sort_order` backfill behavior does not regress.

## Scenario: Ungrouped partition

`group_id IS NULL` servers are displayed in a virtual "Ungrouped" partition that always appears after every named group, cannot be renamed, and cannot be deleted. The Ungrouped id is a sentinel never stored in the database. The Ungrouped partition is only rendered when at least one server is ungrouped.

## Scenario: single membership

A server belongs to at most one group at a time. Moving a server to a new group removes it from the previous group by writing `mcp_servers.group_id` directly.

## Scenario: ordering

Servers are partitioned by group; named groups are ordered by `server_groups.sort_order` ascending, with Ungrouped last. Within each partition, servers keep their existing `mcp_servers.sort_order` and reorder behavior unchanged.

## Scenario: exposure unchanged

Grouping is purely visual. Creating, renaming, deleting a group, or moving a server between groups does not change any `profile_servers` row, does not change the Active Profile enabled server set, does not change `tools/list` results, and does not record grouping information in audit logs.

## Scenario: group create

Creating a group with a non-empty name persists a `server_groups` row, assigns `sort_order` via `COALESCE(MIN(sort_order), 0) - 1` so new groups appear first, returns 201, and the new group is initially empty.

## Scenario: group rename

Renaming a group updates only `name` and `updated_at`; the group id and `sort_order` are unchanged, so its servers remain assigned and the displayed name updates.

## Scenario: group delete

Deleting a non-empty group runs in a transaction that sets `group_id = NULL` on all servers in that group, then deletes the group row. The servers themselves are not deleted and fall back to Ungrouped. Deleting the last named group leaves only Ungrouped. Deleting a missing group returns not found.

## Scenario: group reorder

Reordering groups requires the input to equal the set of all existing named group ids exactly once; otherwise it is rejected. It writes `sort_order` in the given sequence. Within a group, servers still sort by their own `sort_order`.

## Scenario: server assignment via update

`/api/servers/{id}` `PUT` accepts an optional `groupId: string | null`. `null` moves the server to Ungrouped; a non-null value must reference an existing group, otherwise the update is rejected. There is no separate move endpoint.

## Scenario: HTTP surface

The API exposes `GET /api/server-groups`, `POST /api/server-groups` returning 201, `GET/PUT/DELETE /api/server-groups/{id}`, and `PUT /api/server-groups/order` with `{ groupIds }`.

## Scenario: frontend types

`@moor/types` adds `ServerGroup`, adds `groupId?: string | null` on `Server`, adds `groupId?: string | null` on `ServerUpdateInput`, and adds `serverGroupKeys`.

## Scenario: frontend queries

`useServerGroups` provides list query plus create/rename/delete/reorder mutations; mutations invalidate both `serverGroupKeys.list()` and `serverKeys.list()`. Server group assignment goes through the existing `updateServer` mutation on `/api/servers/{id}`. AddServerForm does not add a group selector; newly added servers are ungrouped by default.

## Scenario: Servers page partitions

The Servers page partitions filtered servers by group: named groups by `sortOrder` and Ungrouped last (only when ungrouped servers exist). Each partition has a header with name, server count and collapse state persisted in `localStorage` key `moor.servers.collapsedGroups`, shared across grid and list views. Search filters across groups by name; empty groups show an empty state; both grid and list views render the same partitions and empty states.

## Scenario: group filter bar

Above the partitions (below the servers toolbar), the Servers page renders a group filter bar with filter chips: "全部" (All), one chip per named group in `sortOrder` order, and a "未分组" (Ungrouped) chip that is shown only when at least one server is ungrouped. Each chip shows the number of servers in its group after the current search filter is applied; "全部" shows the total count of filtered servers. Clicking a chip activates it (`aria-pressed="true"` and highlighted styling) and displays only that partition; clicking "全部" displays all partitions. Filtering is view-only and never mutates server or group data. Filter bar labels are localized.

## Scenario: group filter empty states

When the search box is non-empty and no server matches globally, the page keeps showing the existing no-match empty state with the "清除搜索" (Clear search) control. When servers match globally but the active group filter chip's group has no matching servers, the page shows an in-place empty hint for that group that includes a localized clear-search control; clicking it clears the search and restores the group's servers. Clearing the search never changes the active group filter.

## Scenario: group header controls
For a named group, the partition header contains: a drag handle button labelled "拖动排序 {name}" (localized), a collapse toggle region (chevron icon, group name, server count), a Start all icon button labelled "Start all servers in {name}", a Stop all icon button labelled "Stop all servers in {name}", and a "更多操作" (More actions) menu button whose menu contains "重命名" (Rename) and "删除" (Delete) items. The Ungrouped header contains only the collapse toggle region. Clicking, pressing Enter/Space on, or dragging any header control (drag handle, Start all, Stop all, menu button/menu item) does not toggle collapse; clicking the collapse toggle region (including blank space) or pressing Enter/Space while the region itself is focused toggles collapse. `aria-expanded` stays in sync with collapse state. No group header renders a select-all checkbox.

## Scenario: Servers page header actions
The Servers page header renders only "新建分组" (Add Group), "管理分组" (Manage Groups), and a single primary "添加服务" (Add Server) button. There is no "刷新" (Refresh) button and no standalone "导入" (Import) button. The Add Server button opens the unified Add Server panel described in `config-import` with the "Import JSON" mode tab active by default. The empty-state "Add Your First Server" call-to-action also opens the same unified Add Server panel on its default Import JSON tab. Server list refreshes continue to happen automatically through SSE events and existing mutations; no manual list refresh control is rendered.

## Scenario: group create via named dialog

Clicking "新建分组" (Add Group) opens a dialog titled "新建分组" with a labelled text input "分组名称" (placeholder "例如：开发工具"), Cancel and Create buttons. Create is disabled while the trimmed name is empty; pressing Enter in the input submits the trimmed name. Submitting calls the existing create group mutation with the entered name, closes the dialog on success and shows the new empty group first in the list. On failure the dialog stays open with the entered value and shows a localized inline error. The page never creates a group with a default name without user input. The Manage Groups panel keeps its own create input.

## Scenario: group drag reorder

From the Servers page, dragging a named group's header drag handle over another named group header shows a target/insertion highlight and on drop calls `reorderGroups` exactly once with the new named-group order; the displayed order updates optimistically and stays persisted after success. Dragging back to the original position performs no mutation. Ungrouped has no drag handle and cannot be reordered; the Ungrouped partition stays last. On failure the previous order is restored and a localized error toast is shown.

## Scenario: Manage Groups panel

The Servers page header has a "管理分组" (Manage Groups) button. Clicking it opens the `ServerGroupsManager` modal panel. The panel closes on Esc, outside/backdrop click, or explicit close, and opening it does not leave the Servers page. Inside the panel named groups are listed in `sortOrder` order with name, server count, and move-up / move-down / rename / delete controls; Ungrouped is not listed as editable but appears as a drop target at the end. The panel supports creating a group, renaming, deleting (with confirmation; servers fall back to Ungrouped), and reordering via move-up/move-down. Each named group and Ungrouped render drop areas listing their servers; dragging a server from one group's area to another calls `onAssignGroup(serverId, targetGroupId)` exactly once (or `null` for Ungrouped), does not perform same-group reordering, and dragging back to the original group performs no mutation. Empty named groups are active drop targets. All operations go through `useServerGroups` mutations and existing assign callback.

## Scenario: unified drag handles
In both list and grid views every server card exposes a drag handle button labelled "拖动排序 {name}" (localized) as the only drag initiation control; pointer drag starts from the handle after a 6px activation threshold. Dragging a card wrapper is not initiated from the card body, start/stop button, or remove button. Clicking the card body still opens server details; clicking a control still performs its own action without navigating.

## Scenario: drag overlay and cancel

While dragging a server, the page renders a `DragOverlay` preview of the dragged server (non-interactive, showing the server name and status/type cue) and the source card shows a dragging/dimmed state. Pressing Esc during a drag cancels it without calling any mutation (no assign, no reorder) and clears drag state. Dragging near the top/bottom viewport edges during drag auto-scrolls the page. The overlay is removed after drop or cancel.

## Scenario: drag target feedback and cross-group move

While dragging a server, hovering over another named group partition, an empty named group, a collapsed named group, the Ungrouped partition, or a server inside another group highlights that target partition (accent border/background) and shows a localized target hint naming the destination group. Releasing on such a target calls `onAssignGroup(serverId, targetGroupId)` exactly once (target group id, or `null` for Ungrouped), writes `groupId` only, does not call `onReorder`, and does not change any server `sort_order`. Releasing back in the original group at the original position performs no mutation. If the move fails, a localized error toast is shown and the server remains in its previous group.

## Scenario: drag same-group reorder with drop indicator

While dragging a server within the same group and hovering over another server in that group, an insertion/drop indicator line is shown at the target position. Releasing calls `onReorder` with a new `Server[]` order that preserves the relative order of servers outside that group, and does not call `onAssignGroup`. Releasing at the original position performs no mutation. If the reorder fails, the previous order is restored and a localized error toast is shown.

## Scenario: error feedback via toast
Failed group reorder, group rename, group delete, group creation from the header dialog, and server drag move/reorder present a localized error message through the existing toast system (`sonner`) in addition to any in-dialog inline error. Errors that occur inside a confirmation/rename/create dialog are also shown inside that dialog. The page no longer relies solely on a page-top error banner for these actions.

## Scenario: group start all control

Each named group header renders a Start all icon button (Play icon, labelled `Start all servers in <name>`). The Ungrouped partition does not render it, matching how rename/delete/move controls are hidden for Ungrouped. The button is disabled when the group is empty or when no server in the group is in `stopped` or `error` status.

## Scenario: group start all behavior

Clicking Start all on a named group starts every server in that group that is currently `stopped` or `error`, using the existing single-server start action. Servers that are already `running` or `starting` are not re-triggered. The starts are issued concurrently; there is no new backend endpoint. A server start failure surfaces through the existing per-server error status/error banner behavior.

## Scenario: group stop all control and behavior

Each named group header renders a Stop all icon button (Square icon, labelled `Stop all servers in <name>`). The Ungrouped partition does not render it. Clicking Stop all stops every server in that group that is currently `running` or `starting` using the existing single-server stop action; `stopped`/`error` servers are not re-triggered. The button is disabled when the group is empty or no server is stoppable; starts/stops are issued concurrently; per-server failure behavior is unchanged and the action does not toggle collapse.

## Scenario: server card has no group controls
A server card's control area contains only start/stop and remove buttons. The card never renders an inline group selector, an overflow/move-to-group menu, or any other group-management affordance, and it has no selection checkbox or selected-selection props. The card does not accept `groups`, `onAssignGroup`, `selected`, or `onSelectedChange` props. The card keeps its compact layout.

## Scenario: non-regression

Profile, ProfileServer, ToolDiscovery, Audit, Config Import backend behaviors, and server start/stop/drag-reorder semantics are unchanged. Config Import backend logic is unchanged; imported servers default to Ungrouped. Click-to-details, Enter/Space navigation, remove confirmation, existing focus/keyboard behaviors, and existing collapse persistence continue to work. Grouping remains visual and does not alter Profile exposure. No backend API, database schema, or `@moor/types` contract is changed by this change.

## Scenario: localization and automated tests
All new or modified user-facing strings exist in both English and Simplified Chinese and are resolved through the existing locale mechanism (`messages.ts` / `useTranslation`). Existing tests that asserted superseded controls (for example page-header refresh/import buttons, selection checkboxes, group select-all, or bulk actions) are updated or removed, and automated tests cover: group filter bar and empty states, group header controls and collapse isolation without select-all, header actions without Refresh/Import, named group create dialog, group drag reorder, drag handles/overlay/targets/reorder, drag/reorder error toasts, plus the unified Add Server panel behaviors in `specs/config-import/spec.md`. No automated test expects server selection checkboxes, group select-all checkboxes, or bulk action controls.
