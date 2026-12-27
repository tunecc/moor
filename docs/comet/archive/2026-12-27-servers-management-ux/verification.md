---
generated_from_state_version: 11
---

# 验证

## 当前结果

- 结果: **已归档**
- 验证情况: **已在实现会话中完成验收**
- 目标周期: 1
- 迭代: 2
- 验证器尝试次数: 1
- 完成时间: 2026-12-27T02:58:13.980Z
- 摘要: 全部 26 条验收项（A1-A26）通过。上一轮指出的 A18/A20/A22 及内联错误本地化均已修复并新增自动化测试：重扫期间禁用导入并加守卫、文件拖入 dragend/dragleave 兜底清理、DragOverlay 预览与清理测试、页面级分组拖拽目标高亮测试。实际检查：pnpm exec tsc -b --pretty false（exit 0）、pnpm exec vp check（220 files formatted，158 files 0 warnings/errors）、pnpm exec vp test run --reporter=dot（34 files / 274 tests passed）、pnpm build:frontend（built 574ms）、git status 范围核对无后端/类型/依赖改动。

## 验收

| 编号 | 结果 | 来源 | 验收项 | 原因 |
| --- | --- | --- | --- | --- |
| A1 | passed | specs/server-groups/spec.md | 服务器页按分组分区显示（具名组按 sortOrder、未分组仅在存在未分组服务器时显示在最后），工具栏下方提供分组筛选条：包含“全部”、各具名分组及（存在时）“未分组”，数量随当前搜索更新；点击分组只显示该分区，点击“全部”显示全部分区，筛选不修改任何数据。 | 已核对 Servers.tsx/server-groups.ts 与 Servers.test.tsx：分区按 sortOrder、未分组最后且仅存在未分组服务器时显示；筛选条含全部/具名分组/未分组、计数随搜索更新、纯视图筛选不改数据。 |
| A2 | passed | specs/server-groups/spec.md | 筛选条具有可访问的选中态（aria-pressed 与高亮）；全局搜索无匹配时保留原有无结果空态与“清除搜索”；当前分组筛选下无匹配时显示该分组的就地空态与“清除搜索”，清除后恢复该组服务器且不改变当前分组筛选。 | ServersToolbar.tsx 输出 aria-pressed 与高亮；全局搜索无匹配保留空态与清除搜索；激活分组筛选无匹配显示该组就地空态与清除搜索，清搜索不改筛选；测试通过。 |
| A3 | passed | specs/server-groups/spec.md | 具名分组组头包含本地化标签的拖拽把手、分组全选复选框、折叠区域（箭头+名称+数量）、全部启动、全部停止与“更多操作”菜单（重命名/删除）；未分组仅包含分组全选复选框与折叠区域；操作这些控件不切换折叠，折叠区域点击及 Enter/Space 切换折叠且 aria-expanded 同步。 | ServerGroupSection.tsx 具名组头含本地化拖拽把手、分组全选、折叠区域（chevr​on/名称/数量、aria-expanded、Enter/Space 仅区域自身聚焦切换）、Start all/Stop all 与更多操作菜单；未分组仅全选与折叠；控件与折叠隔离，测试通过。 |
| A4 | passed | specs/server-groups/spec.md | “新建分组”打开带“分组名称”输入框的命名对话框，空名称禁用提交，Enter 提交并调用现有创建接口；成功后关闭并显示新空分组，失败时对话框保留输入并显示本地化错误；不会未经输入直接创建默认名分组。 | Servers.tsx 命名新建分组 AlertDialog：trim 空禁用 Create，Enter 提交，成功关闭并显示在最前空分组；失败保留输入、就地本地化错误与 toast；测试通过。 |
| A5 | passed | specs/server-groups/spec.md | 在服务器页通过具名分组拖拽把手拖拽排序分组：拖拽时显示目标/插入高亮，放下时恰好调用一次 reorderGroups 并持久化新顺序；原位拖回不调用；未分组无拖拽把手且保持最后；失败回滚顺序并显示本地化错误 toast。 | group-order 独立碰撞与 useSortable；onDragOver 设置目标高亮（已补页面级 data-group-drag-target 测试），onDragEnd 仅一次 reorderGroups，useServerGroups onMutate 乐观更新、失败回滚并 toast；原位/未分组不调用、未分组无把手；测试通过。 |
| A6 | passed | specs/server-groups/spec.md | 保留“管理分组”弹窗原有能力：列出具名分组及数量、创建/重命名/删除/上移下移、未分组作为落点、跨组拖放服务器调用一次 onAssignGroup（未分组传 null）、空分组为有效落点、同组内不排序、Esc/遮罩/关闭按钮关闭且不离开页面。 | ServerGroupsManager 保留创建/重命名/删除/上下移动/未分组落点/跨组拖放/关闭方式，既有测试全部通过，仅外层包装统一 toast。 |
| A7 | passed | specs/server-groups/spec.md | 列表与网格视图中每张服务器卡片都提供唯一的拖拽把手按钮（“拖动排序 {name}”本地化标签），指针移动 6px 后开始拖拽；卡片主体点击仍进入详情，启停/删除/选择控件既不触发拖拽也不触发跳转。 | 列表/网格仅在拖拽把手挂 listeners（distance 6），每卡唯一把手；卡片主体点击/键盘导航不受影响，选择/启停/删除不触发拖拽或跳转；ServerListView.test.tsx 通过。 |
| A8 | passed | specs/server-groups/spec.md | 拖拽服务器时显示 DragOverlay 非交互预览与源卡片拖拽态；按 Esc 取消拖拽且不调用任何变更；拖到视口上下边缘时自动滚动；放下或取消后浮层消失。 | DragOverlay 非交互预览展示名称与 connectionType，源卡片 full/compact isSorting 均为 opacity-40 + ring；Esc 取消只触发 onDragCancel 不改数据，autoScroll 开启，放下/取消移除浮层；新增预览出现与取消/放下清理测试通过。 |
| A9 | passed | specs/server-groups/spec.md | 拖拽服务器悬停在其它具名分组、空分组、折叠分组、未分组或其它分组服务器上时，目标分区高亮并显示目标分组本地化提示；松手调用 onAssignGroup 恰好一次且只写 groupId，不调用 onReorder、不改 sort_order；拖回原组原位不修改；失败显示本地化错误 toast。 | 目标分区支持具名组/空组/折叠组/未分组及跨组服务器，GroupDropArea 高亮并显示本地化提示；跨组 onDragEnd 仅 updateServer({updates:{groupId}})，不调用 reorderServers；回原组原位无变更，失败 toast 本地化；通过。 |
| A10 | passed | specs/server-groups/spec.md | 同组内拖拽到另一服务器时显示落点指示线，松手调用 onReorder 生成保持组外相对顺序的新顺序且不调用 onAssignGroup；原位不修改；失败恢复原顺序并显示本地化错误 toast。 | 同组悬停显示 before/after drop-indicator；drop 用 getReorderedPartitionServers 生成保持组外顺序新序并只调用 reorderServers，hook 乐观更新失败回滚并 toast；原位 no-op；测试通过。 |
| A11 | passed | specs/server-groups/spec.md | 每张服务器卡片（完整/紧凑）显示“选择 {name}”复选框，勾选不跳转详情，选中卡片有视觉态；搜索/分组筛选变化后保留选择；服务器被移除后自动从选择集剔除。 | ServerCard full/compact 渲染“选择 {name}”复选框并阻止冒泡，选中卡片有视觉态；selectedIds 跨搜索/筛选保留，servers 变化时 pruneSelection 剔除移除项；测试通过。 |
| A12 | passed | specs/server-groups/spec.md | 每个分区组头提供“选择 {name} 中全部服务器”复选框，可全选/取消当前搜索下该组可见服务器，部分选中为 indeterminate（aria-checked="mixed"），无匹配服务器时禁用。 | 每个分区组头渲染“选择 {name} 中全部服务器”复选框，按当前搜索可见服务器计算 checked/indeterminate，空组禁用，仅增删该分区可见项；测试通过。 |
| A13 | passed | specs/server-groups/spec.md | 选中至少一台服务器时显示批量操作栏：已选数量、“移动到分组”（含全部具名分组与未分组）、启动、停止、删除、取消选择；无 stopped/error 选中项时禁用启动，无 running/starting 选中项时禁用停止，取消选择不写数据。 | 已选非空时显示 ServerBulkActionBar：数量、移动到分组菜单（具名组+未分组）、启动/停止/删除/取消选择；canStart/canStop 按状态，pending 禁用操作；测试通过。 |
| A14 | passed | specs/server-groups/spec.md | 批量移动分组对选中且不在目标组的服务器调用现有更新接口写 groupId（已在目标组的不请求），全部成功后清空选择并显示本地化提示；任一失败显示错误提示并保留选择，进行中禁用重复触发。 | handleBulkMove 跳过目标组已有项后 allSettled 更新；全员成功清空选择并 toast，任一失败错误 toast 并保留选择，bulkPending 防重复；测试通过。 |
| A15 | passed | specs/server-groups/spec.md | 批量启动仅对 stopped/error 选中项、批量停止仅对 running/starting 选中项调用既有单服务器动作，完成后保留选择；批量删除弹出单个显示数量的确认对话框，确认后逐个调用现有删除并成功后清空选择；存在失败时显示本地化错误提示并保留未成功项，进行中禁用重复触发。 | 批量启动/停止仅触发适用状态项并保留选择，pending 禁用；批量删除单个数量确认框，逐个删除成功清空选择并 toast，部分失败保留失败项并本地化错误 toast；测试通过。 |
| A16 | passed | specs/server-groups/spec.md | 分组/服务器拖拽、批量操作、分组新建/重命名/删除/排序失败通过 sonner 本地化错误 toast 提示（对话框内同时就地提示），不再只依赖页面顶部错误横幅。 | 分组新建/重命名/删除/排序与服务器跨组移动/同组重排、批量移动/删除失败均通过 sonner 本地化 toast 反馈；Section 重命名/删除内联错误已统一 text() 本地化 fallback；测试通过。 |
| A17 | passed | specs/server-groups/spec.md | 不改变分组的数据模型、后端 API 与纯视觉语义（Profile 暴露、tools/list、审计不变）；Profile、Tool Groups、Client Config、Audit、网关与启停语义不回归；服务器卡片控制区仍不含内联分组选择器或移动菜单，不新增 groups/onAssignGroup 卡片 props。 | git status 核对仅前端 src 与 docs/comet/changes 变更；无 src-tauri、packages/types、后端 API/数据模型/依赖变更；卡片无内联分组控件或 groups/onAssignGroup props；回归测试通过。 |
| A18 | passed | specs/server-groups/spec.md | 所有新增/修改文案提供中英文（zh-CN/en）本地化；更新被替代控件相关旧测试并新增分组筛选、组头、新建对话框、分组拖拽排序、拖拽把手/浮层/落点/重排、多选与分组全选、批量操作、错误提示的自动化测试。 | 类型检查、lint/格式、生产构建与 34 文件 274 用例通过；新增 DragOverlay 预览内容与取消/放下移除断言、页面级分组拖拽目标高亮断言、重扫禁用导入与文件拖入 dragleave/dragend 清理断言；覆盖规格要求的筛选/组头/新建对话框/分组排序/拖拽把手/浮层/落点/重排/多选/批量/错误提示。 |
| A19 | passed | specs/config-import/spec.md | 服务器页头部用单一“导入”按钮取代“导入 JSON”和“扫描配置”；点击打开右侧模态导入抽屉（role=dialog、aria-modal，标题“导入服务器”），可通过 Esc、遮罩与关闭按钮关闭，关闭不离开页面、不修改数据。 | 头部仅保留单一“导入”按钮并打开 ConfigImportPanel 模态抽屉（role=dialog、aria-modal=true、本地化标题导入服务器），Esc/遮罩/关闭按钮关闭且不改数据；测试通过。 |
| A20 | passed | specs/config-import/spec.md | 抽屉包含“扫描本机配置”（默认）与“粘贴 JSON”两个来源标签；首次打开扫描标签自动触发一次扫描（仅扫描接口），扫描中显示加载态并禁用导入，支持“重新扫描”，扫描失败就地显示本地化错误。切换来源标签清空预览、选择集、搜索与来源错误且不改数据，切回扫描标签不自动重扫。 | 首次打开自动扫描一次并显示加载态；重扫期间（scanPending）页脚 Import Selected 已禁用且 executeImport 增加守卫，完成后恢复；失败内联错误；切来源标签清空预览/选择/搜索/来源错误且切回不重扫；测试通过。 |
| A21 | passed | specs/config-import/spec.md | “粘贴 JSON”标签保留 JSONC 编辑器、语法诊断与“格式化 JSON”，“预览导入”在有语法诊断或为空时禁用；点击预览调用现有解析接口，解析错误就地展示且无可导入候选，成功则填充统一预览并默认勾选候选；格式化行为保持。 | 粘贴 JSON 保留懒加载 JSONC 编辑器/诊断/格式化；Preview Import 空内容或诊断或 parsePending 时禁用；解析错误/诊断就地展示无候选，成功统一预览并默认勾选候选；测试通过。 |
| A22 | passed | specs/config-import/spec.md | 支持将单个 .json/.jsonc 文件拖入抽屉：拖入显示“松开导入 JSON 文件”提示层；松手读取文本、切到粘贴 JSON 标签、填充编辑器并自动预览；非法 JSON 显示诊断与错误且无候选；非 JSON 或多文件显示本地化错误且保持原内容、预览与选择不变；提示层在离开/放下/取消时消失，抽屉外拖放忽略。 | 支持拖入单个 .json/.jsonc 自动切换并解析预览；非法类型/多文件本地化错误且保持原内容/预览/选择；提示层在 drop、dragleave 计数归零及 window dragend 取消兜底时隐藏，抽屉外忽略；新增 dragleave/dragend 测试通过。 |
| A23 | passed | specs/config-import/spec.md | 统一预览按“新增可导入 / 已跳过（重复） / 不支持 / 错误”分类并显示本地化统计计数；新增行含默认勾选复选框、名称、连接类型徽标、来源与单行命令/URL；重复行位于单独分区、复选框禁用且未勾选，展示“本地已存在同名服务器”原因与来源；不支持行展示名称、来源与原因；保留静态 Authorization 警告。 | 统一预览显示 Scanned/New/Duplicates skipped/Unsupported 统计；Importable 行含复选框/名称/类型徽标/来源/命令或 URL；重复项独立分区禁用未勾选并显示本地化原因与来源；Unsupported 展示名称/来源/原因；保留静态 Authorization 警告；测试通过。 |
| A24 | passed | specs/config-import/spec.md | 统一预览提供“搜索导入项”输入框按名称或来源不区分大小写筛选；“全选”复选框可勾选/取消当前可见新增候选（部分选中为 indeterminate），重复/不支持项永不可选；选择在搜索变化时保留；“导入所选 ({count})”按全部已选新增候选计数（含被搜索隐藏项），无选择或请求中禁用。 | Search import items 按名称/来源不区分大小写筛选；Select all 仅作用于可见新增候选并支持 indeterminate，重复/不支持不可选；隐藏选中保留；Import Selected 计数取全部选中（含隐藏），无选择/importPending/parsePending/scanPending 时禁用；测试通过。 |
| A25 | passed | specs/config-import/spec.md | 点击“导入所选”仅向现有执行接口提交已选新增候选（不提交重复/不支持项）；请求中禁用重复触发；成功后关闭抽屉、刷新服务器列表、新服务器落入未分组，并用本地化 toast 显示导入与跳过数量；失败时抽屉内显示本地化错误、保持打开并保留选择。 | executeImport 仅提交已选新增候选；请求中禁用重复，成功后清空预览/选择、invalidate 列表、toast 导入与跳过数量并关闭抽屉，新服务器落未分组；失败内联错误、保持打开与选择；测试通过。 |
| A26 | passed | specs/config-import/spec.md | 扫描无新增时显示本地化完成信息与扫描数量，并仍展示发现的重复/不支持项；预览无任何条目时显示空态提示；现有扫描/解析/执行后端语义、字段映射、unsupported 过滤与重复跳过保持不变，新增/修改文案支持中英文。 | 扫描新增为 0 时显示本地化完成信息与扫描数量并保留重复/不支持项；无任何条目显示空态；后端扫描/解析/执行接口、字段映射、unsupported 过滤与重复跳过未改动；新增文案中英文齐全；测试通过。 |

## 检查

| Agent 报告的检查 | 结果 | 执行与证据 | 验收项 | 执行原因 |
| --- | --- | --- | --- | --- |
| TypeScript typecheck | passed | 命令: cd /Users/tune/Develop/GitHub/moor/.worktrees/servers-management-ux && pnpm exec tsc -b --pretty false；退出码 0，无类型错误。 | A17, A18, A26 | — |
| Lint and formatting | passed | 命令: pnpm exec vp check；退出码 0：All 220 files are correctly formatted；Found no warnings or lint errors in 158 files。 | A18 | — |
| Full automated test suite | passed | 命令: pnpm exec vp test run --reporter=dot；退出码 0：Test Files 34 passed (34)，Tests 274 passed (274)。新增/修复覆盖：Servers.test.tsx 触发 DndContext 回调验证分组拖拽排序与目标高亮、跨组移动、同组重排、目标提示、落点指示线、取消无变更、失败 toast，以及 DragOverlay 非交互预览在 onDragStart 出现并在 onDragCancel/onDragEnd 后移除；ConfigImportPanel.test.tsx 验证重新扫描期间 Import Selected 禁用与完成后恢复、文件拖入提示层在 dragleave 与 window dragend 时隐藏，以及扫描/JSON 解析/文件拖入/统一预览/搜索全选/重复禁用/执行成功失败反馈；ServerGroupSection.test.tsx 与 server-groups.test.ts 和 ServerListView.test.tsx 继续覆盖组头控件、折叠隔离、分组全选、拖拽把手、落点与纯函数重排。 | A1, A2, A3, A4, A5, A6, A7, A8, A9, A10, A11, A12, A13, A14, A15, A16, A17, A18, A19, A20, A21, A22, A23, A24, A25, A26 | — |
| Frontend production build | passed | 命令: pnpm build:frontend；退出码 0（tsc -b && vp build），✓ built in 574ms，包含 Servers 与懒加载 JsonImportEditor 分包。 | A17, A19, A26 | — |
| Changed scope review | passed | 命令: git status --short；仅修改/新增前端 src 组件/页面/hooks/lib/测试与 docs/comet/changes/；无 src-tauri、packages/types、package.json/锁文件或后端/数据库变更。修复未引入新依赖。 | A17 | — |

### Builder 报告的证据

以下为 Builder 报告，不等同于 Runtime 检查凭据或独立验收结果。

- TypeScript typecheck: passed — 命令: cd /Users/tune/Develop/GitHub/moor/.worktrees/servers-management-ux && pnpm exec tsc -b --pretty false；退出码 0，无类型错误。
- Lint and formatting: passed — 命令: pnpm exec vp check；退出码 0：All 220 files are correctly formatted；Found no warnings or lint errors in 158 files。
- Full automated test suite: passed — 命令: pnpm exec vp test run --reporter=dot；退出码 0：Test Files 34 passed (34)，Tests 274 passed (274)。新增/修复覆盖：Servers.test.tsx 触发 DndContext 回调验证分组拖拽排序与目标高亮、跨组移动、同组重排、目标提示、落点指示线、取消无变更、失败 toast，以及 DragOverlay 非交互预览在 onDragStart 出现并在 onDragCancel/onDragEnd 后移除；ConfigImportPanel.test.tsx 验证重新扫描期间 Import Selected 禁用与完成后恢复、文件拖入提示层在 dragleave 与 window dragend 时隐藏，以及扫描/JSON 解析/文件拖入/统一预览/搜索全选/重复禁用/执行成功失败反馈；ServerGroupSection.test.tsx 与 server-groups.test.ts 和 ServerListView.test.tsx 继续覆盖组头控件、折叠隔离、分组全选、拖拽把手、落点与纯函数重排。
- Frontend production build: passed — 命令: pnpm build:frontend；退出码 0（tsc -b && vp build），✓ built in 574ms，包含 Servers 与懒加载 JsonImportEditor 分包。
- Changed scope review: passed — 命令: git status --short；仅修改/新增前端 src 组件/页面/hooks/lib/测试与 docs/comet/changes/；无 src-tauri、packages/types、package.json/锁文件或后端/数据库变更。修复未引入新依赖。
- 已知限制: 未在真实 Tauri 桌面 WebView 中执行端到端指针拖拽手势（自动滚动、真实指针 Esc 取消、DragOverlay 真实定位由 @dnd-kit 内建能力提供）；自动化测试通过捕获 DndContext 回调、模拟 DragOverlay 宿主与纯函数覆盖预览内容/清理、目标高亮、落点指示与重排逻辑。

## 阻塞项

_无。_

## 风险与跳过的工作

- 未在真实 Tauri 桌面 WebView 执行端到端指针拖拽手势，自动滚动与真实 DragOverlay 定位依赖 @dnd-kit 内建行为；自动化测试以回调捕获、预览宿主与纯函数覆盖核心逻辑。

## 之前的迭代

| 目标周期 | 迭代 | 尝试 | 结果 | 未解决项 | 摘要 | 完成时间 |
| ---: | ---: | ---: | --- | --- | --- | --- |
| 1 | 1 | 1 | fail | A18, A20, A22 | 验收未通过：A1-A17、A19、A21、A23-A26 核对通过，但发现 3 项需修复：A20 重新扫描期间 Import Selected 未禁用；A22 文件拖入提示层缺少取消/离开（dragend）兜底清理且无对应测试；A18 自动化测试未覆盖 DragOverlay 预览与页面级分组拖拽目标高亮。请返回 Build 做小范围修复并补充测试后重新提交。 | 2026-12-27T02:56:05.608Z |
| 1 | 2 | 1 | pass | — | 全部 26 条验收项（A1-A26）通过。上一轮指出的 A18/A20/A22 及内联错误本地化均已修复并新增自动化测试：重扫期间禁用导入并加守卫、文件拖入 dragend/dragleave 兜底清理、DragOverlay 预览与清理测试、页面级分组拖拽目标高亮测试。实际检查：pnpm exec tsc -b --pretty false（exit 0）、pnpm exec vp check（220 files formatted，158 files 0 warnings/errors）、pnpm exec vp test run --reporter=dot（34 files / 274 tests passed）、pnpm build:frontend（built 574ms）、git status 范围核对无后端/类型/依赖改动。 | 2026-12-27T02:58:13.980Z |



## 结论

全部 26 条验收项（A1-A26）通过。上一轮指出的 A18/A20/A22 及内联错误本地化均已修复并新增自动化测试：重扫期间禁用导入并加守卫、文件拖入 dragend/dragleave 兜底清理、DragOverlay 预览与清理测试、页面级分组拖拽目标高亮测试。实际检查：pnpm exec tsc -b --pretty false（exit 0）、pnpm exec vp check（220 files formatted，158 files 0 warnings/errors）、pnpm exec vp test run --reporter=dot（34 files / 274 tests passed）、pnpm build:frontend（built 574ms）、git status 范围核对无后端/类型/依赖改动。
