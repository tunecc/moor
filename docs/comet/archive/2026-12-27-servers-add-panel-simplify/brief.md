# 目标

精简服务器页管理体验：移除用不上的服务器与分组多选及批量操作栏；把独立「导入」入口并入「添加服务」，点击后打开统一添加面板，默认展示 JSON 导入，并可切换到现有手动添加表单；移除顶部「刷新」按钮（服务器状态与工具变更已由 SSE 与现有 mutation 自动更新，无需手动刷新）。

# 范围

- 删除每个服务器卡片的复选框、每个分组组头的全选复选框，以及依赖选择集存在的批量操作栏、批量处理逻辑与相关测试/文案；保留拖拽排序、分组筛选、全部启停、更多操作菜单与管理分组面板。
- 顶部只保留「新建分组」「管理分组」与单一主按钮「添加服务」；移除独立「导入」按钮和「刷新」按钮。
- 统一添加面板为右侧模态抽屉：标题「添加服务器」，顶部提供「导入 JSON」（默认）与「手动添加」两个模式标签。
  - 「导入 JSON」保留现有导入体验（扫描本机配置 / 粘贴 JSON 来源标签、文件拖入、统一预览、搜索全选、重复跳过与导入反馈）。
  - 「手动添加」内嵌现有 AddServerForm 表单字段、校验与提交逻辑；切换标签不丢失手动表单草稿；手动表单有未保存修改时关闭面板（Esc/遮罩/关闭按钮/取消）沿用现有放弃更改确认；添加成功后关闭面板。
- 空状态「添加你的第一个服务器」按钮也打开统一添加面板并默认落在「导入 JSON」。
- 新增或修改文案同时提供英文与简体中文。
- 不改动后端 API、数据库、`@moor/types` 或导入扫描/解析/执行语义。

## 目录结构

### 修改

- `src/pages/Servers.tsx`：移除刷新/独立导入按钮与多选批量状态、处理函数、删除确认框；头部仅保留新建分组/管理分组/添加服务；添加服务与空状态 CTA 打开统一添加面板；不再内联渲染 AddServerForm；向面板传入手动添加回调。
- `src/pages/servers/AddServerPanel.tsx`（由 `ConfigImportPanel.tsx` 重命名并扩展）：统一添加面板；标题「Add Server」；增加「Import JSON」/「Manual add」模式标签；导入模式保留原导入抽屉内容；手动模式内嵌 AddServerForm；处理手动草稿关闭确认。
- `src/pages/servers/AddServerForm.tsx`：支持嵌入面板模式（去掉重复卡片头/关闭按钮）并向面板上报 dirty 状态。
- `src/components/servers/ServerGroupSection.tsx`：移除分组全选复选框及 selection props；未分组组头仅保留折叠区域；具名组头保留拖拽把手、折叠区域、全部启停与更多操作。
- `src/components/servers/ServerCard.tsx`：移除选择复选框、selected props 与选中态样式。
- `src/components/servers/ServerListView.tsx`、`src/components/servers/ServerGridView.tsx`：移除 selection props 与向卡片传递的选择属性。
- `src/lib/server-groups.ts`：移除仅服务于多选/批量的 `pruneSelection`、`getSelectedServers`、`getSelectionState`、`SelectionState`；保留分组筛选、分区与重排纯函数。
- `src/lib/messages.ts`：新增「Manual add」等文案；移除不再使用的多选/批量文案；保留导入与面板文案。
- 相关测试：`src/pages/Servers.test.tsx`、`src/pages/servers/AddServerPanel.test.tsx`（原 ConfigImportPanel.test）、`src/components/servers/ServerGroupSection.test.tsx`、`src/components/servers/ServerListView.test.tsx`、`src/lib/server-groups.test.ts` 等，移除多选/批量用例，补充统一添加面板、默认导入标签、手动添加与空状态入口等用例。

### 删除

- `src/components/servers/ServerBulkActionBar.tsx`：多选批量操作栏。
- `src/pages/servers/ConfigImportPanel.tsx` 与 `ConfigImportPanel.test.tsx`：重命名为 AddServerPanel 对应文件，避免遗留双入口。

# 非目标

- 不改变拖拽排序、跨组移动、分组筛选、分组全部启停、分组 CRUD、管理分组弹窗的后端与交互语义。
- 不改变 JSON 扫描/解析/执行接口、字段映射、重复跳过与 Authorization 静态值警告。
- 不新增后端接口、数据库字段或 `@moor/types` 类型变更。
- 不增加新的批量操作替代路径（单服务器操作继续使用卡片自身按钮）。
- 不修改手动表单的字段集合与校验规则本身（仅适配嵌入面板与关闭确认）。

# 验收示例

- 服务器卡片与任何分组组头都不再出现复选框，也不再渲染批量操作栏；原有拖拽把手、分组筛选与全部启停仍可用。
- 顶部不再出现「刷新」和独立「导入」按钮；点击「添加服务」打开标题为「添加服务/添加服务器」的统一右侧抽屉，默认选中「导入 JSON」，可切换到「手动添加」并提交新服务器。
- 在「导入 JSON」中扫描本机配置、粘贴 JSON、拖入 `.json` 文件、搜索全选与执行导入的既有行为保持不变。
- 「手动添加」中填写信息后切换到「导入 JSON」再切回，草稿仍在；有未保存修改时关闭面板会弹出放弃更改确认。
