# 目标

把上游 `varandrew/moor` 的 `main`（v0.9.6，`8e3182e`）合并进我们的 fork，保留我们全部自有功能与修复；
对双方各自实现过的同一功能，按用户决定取舍。合并后应用可构建、测试通过，我们原有行为不回退。

## 已核实的事实

- 上游来源：`tunecc/moor` 是 `varandrew/moor` 的 fork（fork 元数据确认）。仓库未配置 `upstream` remote，本次按 URL fetch 到 `FETCH_HEAD`。
- 分叉点 `b74e4de`（v0.6.2）。上游领先 100 个提交，我们有 41 个非 merge 自有提交。
- 合并方式：`git merge` 生成 merge commit。不 rebase——自有提交已推送到 `origin/main`，改写历史会破坏远端。
- 内存预演（`git merge-tree`，未动工作区）得到 9 个冲突文件：
  - 追加型（两边各加各的，合并即可）：`migrations.rs`、`http/mod.rs`、`http/routes/mod.rs`、`services/mod.rs`
  - 需要整合：`src-tauri/src/lib.rs`、`src-tauri/src/sidecar/services/server_manager.rs`、
    `src/components/servers/ServerCard.tsx`、`src/components/servers/ServerCard.test.tsx`（双方新增）、`src/pages/Servers.tsx`
- `pnpm-lock.yaml` 可自动合并，但两边依赖都变了，合并后需用 `pnpm install` 校正。
- 上游 i18n：`useTranslation()` 的 `t()` 从 `src/lib/messages.ts` 的扁平词典取中文，key 类型为 `keyof typeof messages`，语言只有 `zh-CN` / `en`；界面语言通过运行时设置同步到托盘（`MoorState::get_tray_locale()`）。

## 功能重叠分析

| 领域 | 我们 | 上游 | 结论 |
| ---- | ---- | ---- | ---- |
| 托盘菜单 | 独立 `tray` 模块：动态菜单、Profile/服务器状态行、逐服务器启停（运行中带原生 ✓）、全部启动/停止、左键切换窗口。标签硬编码英文 | 原地重写：静态菜单「显示窗口 / 轻量模式 / 退出」，中英文本地化；新增**轻量模式**（销毁主窗口省内存，网关保活，可从托盘恢复） | 双方重复实现 → Q1 = A：保留我们的模块，移植轻量模式与本地化 |
| Dock 图标隐藏 | 2 个修复提交改用 `set_activation_policy`；提交说明记录上游用的 `set_dock_visibility` 有 1 秒防抖、不可靠 | 新增路径仍使用 `set_dock_visibility` | 保留我们的实现，并套用到上游新增的窗口路径 |
| 托盘「全部启动/停止」 | `start_all_in_active_profile` / `stop_all_in_active_profile`，依赖 `find_active_profile_server_ids` | 未重复实现；但已删除该方法，改为 `find_required_profile_server_ids`（legacy 与组合 profile 的并集，**不限定活跃 Profile**） | 保留我们的功能，范围查询按上游成员模型重写 |
| 服务器分组 | Servers 页分区：`mcp_servers.group_id`、`/api/server-groups`、拖拽跨组、Manage Groups、分组全部启停 | tool groups：Profile 层的工具组合，表为 `tool_groups` / `tool_group_items` / `profile_groups` | 概念不同、无 schema 冲突，两边都保留 |
| 列表/网格切换、名称搜索、可点击卡片、精简操作 | 我们自有 | 未实现；在同文件新增健康徽章、OAuth 授权入口、日志按钮、`useLockedMutation`、i18n | 保留我们的结构，叠加上游新增 |
| i18n | 分组、工具栏、空状态等新组件硬编码英文 | 全站接入 `useTranslation` | Q2 = B：本次一并接入 |

# 决定

- D1 合并方式为 merge commit，不 rebase。
- D2 托盘（Q1 = A）：以我们的 `tray` 模块为基础，新增「轻量模式」勾选菜单项并接入上游的
  `enter_lightweight_mode` / 窗口恢复逻辑；菜单标签按界面语言显示中文或英文。
- D3 Dock 图标：沿用我们的 `set_activation_policy` 实现，上游新增的窗口路径走同一实现。
- D4 托盘「全部启动/停止」：保留功能与「仅当前活跃配置方案」的范围。范围查询按上游成员模型（legacy 与组合 profile）
  重写为 `find_active_profile_required_server_ids()`。
  〔Build 期调整〕原计划直接改用上游 `find_required_profile_server_ids()`；实现时确认该方法不限定活跃 Profile，
  非活跃方案所需的服务器也会被启动/停止，会改变托盘「全部启动/停止」的原有范围，故未直接采用。
- D5 服务器卡片与 Servers 页：保留我们的结构（可点击卡片、紧凑变体、分组、列表/网格、工具栏），叠加上游新增功能。
- D6 服务器分组与上游 tool groups 是不同概念，两边都保留。
- D7 i18n（Q2 = B）：我们自有组件与页面的用户可见文案在本次接入 `t()`，并补齐 `src/lib/messages.ts` 的中文词条。
- D8 不拆分子任务：这是一次合并提交，冲突文件相互依赖，需要反复修改同一批核心文件。

# 范围

## 冲突解决与整合

### 修改：Rust 后端

- `src-tauri/src/lib.rs`：保留 `crate::tray::setup` 与 `set_activation_policy` 的 Dock 实现，并把该实现套用到上游新增的
  `show_main_window` / `hide_main_window` / 轻量模式路径；接入上游的 `MoorInner::new(...)`、`tray_locale` 与窗口恢复状态；测试用状态改用上游构造。
- `src-tauri/src/tray/mod.rs`、`src-tauri/src/tray/menu_state.rs`：新增轻量模式菜单项与动作，标签按 `MoorState::get_tray_locale()` 本地化；
  界面语言变化时刷新菜单；「活跃 Profile 的服务器」口径与上游 profile requirements 对齐。
- `src-tauri/src/sidecar/services/server_manager.rs`：保留 `start_all_in_active_profile` / `stop_all_in_active_profile`
  及其测试，服务器范围按上游成员模型重写为 `find_active_profile_required_server_ids()`（限定活跃 Profile，
  覆盖 legacy 与组合 profile）；采用上游新的 `call_tool` 签名。
- `src-tauri/src/sidecar/db/migrations.rs`、`http/mod.rs`、`http/routes/mod.rs`、`services/mod.rs`：追加型合并，保留双方条目。

### 修改：前端

- `src/components/servers/ServerCard.tsx`：保留可点击卡片、`compact` 变体、`dragHandle`；合入上游的健康徽章、
  OAuth 授权入口、日志按钮、`useLockedMutation`。紧凑（网格）视图与状态徽章一致，不显示健康徽章。
- `src/components/servers/ServerCard.test.tsx`：合并双方测试，按最终行为调整断言。
- `src/pages/Servers.tsx`、`ServerListView.tsx`、`ServerGridView.tsx`：保留分组、拖拽、工具栏；把健康快照传给卡片。
- i18n（D7）：`ServersToolbar.tsx`、`ServerGroupSection.tsx`、`ServerGroupsManager.tsx`、`Servers.tsx`、`ServerCard.tsx`、
  `ServerListView.tsx` 中我们自有的文案改为 `t()`；`src/lib/messages.ts` 新增对应中文词条。英文为默认输出，现有英文断言不变；
  各组件补中文渲染测试。

### 修改：工具链

- `vite.config.ts`：格式检查忽略 Comet 工作流产物（`.agents/**`、`.comet/**`、`docs/comet/**`），与 lint 的忽略范围一致。
- `docs/superpowers/` 下两份自有设计文档按上游 CI 的格式规则重新排版（纯空白变化）。

### 修改：依赖

- `pnpm-lock.yaml`：合并后用 `pnpm install` 校正，保留我们新增的 `happy-dom` 与上游新增依赖。

### 随合并带入

- 上游 v0.9.6 其余内容（工具组、Profile 治理、OAuth、网关会话、健康检查、日志、文档、CI 等）原样带入，不逐项改动。
  版本号随上游到 v0.9.6。

### 明确不建

- 不新增 `upstream` remote。
- 不新增语言：仍只有 `zh-CN` / `en`。

# 非目标

- 不 rebase，不改写已推送到 `origin` 的提交。
- 不实现上游与我们都没有的新功能。
- 不改写上游 CHANGELOG 内容与现有词条。
- 不推送、不创建 PR、不合并回 `main`；交付方式在归档时单独选择。

# 未决问题

无。

# 验收示例

- A1 合并提交同时以上游 `8e3182e`（v0.9.6）和我们 `main` 的 `02a63bf` 为祖先；合并后历史仍包含合并前全部 41 个自有提交（按提交主题逐条核对，无丢失）。
- A2 9 个冲突文件中无冲突标记残留；`git status` 无未合并路径。
- A3 `cargo test --manifest-path src-tauri/Cargo.toml` 全部通过，包含我们的 tray、server groups、批量启停测试与上游新增测试。
- A4 `vp check` 通过（format + lint）。本项目的 `vp check` 配置关闭了 lint 自带的 type check，类型检查另以 `tsc --noEmit -p tsconfig.app.json` 验证。
- A5 `vp test` 通过。
- A6 `pnpm install --frozen-lockfile` 成功，lockfile 与 `package.json` 一致。
- A7 服务器分组行为与合并前一致：创建/重命名/删除/排序、同组排序与跨组拖拽、空组落点、折叠。由现有自动化测试覆盖并通过。
- A8 分组「全部启动/停止」、列表/网格切换、名称搜索行为与合并前一致。由现有自动化测试覆盖并通过。
- A9 服务器卡片整卡可点击（鼠标、Enter、Space）进入详情，没有独立「详情」按钮，卡内操作控件不触发跳转。由现有自动化测试覆盖并通过。
- A10 托盘菜单保留服务器列表（运行中带 ✓）、状态行、逐个启停、全部启动/停止、左键切换；新增「轻量模式」勾选项，勾选后主窗口销毁、网关保活，取消或点「显示窗口」后窗口重建，菜单勾选状态同步；标签随界面语言显示中文或英文。`tray` 模块单元测试通过；窗口销毁/重建与菜单外观由用户在真机手动确认。
- A11 开启「关闭时隐藏 Dock 图标」后，隐藏窗口不显示 Dock 图标、显示窗口后恢复；实现沿用 `set_activation_policy`，上游新增的窗口路径走同一实现。由用户在真机手动确认。
- A12 托盘「全部启动/停止」的服务器范围按上游 profile requirements 的成员模型计算（legacy 与组合 profile），且限定为当前活跃配置方案；有单元测试证明。
- A13 上游落在冲突文件里的新功能在合并后可用：列表视图显示服务器健康徽章（网格视图不显示）、服务器卡 OAuth 授权入口与日志按钮、删除防重复提交。由合并后的测试覆盖并通过。
- A14 我们自有组件与页面的用户可见文案都经 `t()` 输出，`src/lib/messages.ts` 含对应中文词条（`tsc` 的类型检查保证 key 完整）；界面语言为中文时这些文案显示中文，为英文时显示英文；有测试覆盖。
