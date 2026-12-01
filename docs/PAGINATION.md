# 分页与页码跳转

## 现行规则

切页列表复用 `frontend/src/PageJump.tsx`，提供每页 10、20、50、100 条、可点击页码和「跳至」。保留上一页、下一页和数量说明。切换条数返回第 1 页，跨页勾选、草稿和审核选择沿用原状态。

| 分页面板 | 来源 |
| --- | --- |
| 概览待处理记录、候选修订问题 | ProjectOverview / AnalysisCandidateReview |
| 账号列表 | Accounts |
| 用例列表、批量编辑、导入重复项 | Cases / CaseTableEditor / CaseImportDialog |
| 需求风险清单、历史报告、历史会话 | RiskReports / RequirementChat |
| 代码发现、变更结果 | CodeAnalysis / ChangeAnalysis |
| 生成建议、新建选择、批量审核、入库结果 | CaseGeneration / CaseGenerationNew / GenerationReview |
| 分析问题、用例检查、审核列表、新建选择 | CaseAnalysis / CaseAnalysisNew |

累计加载的分析记录、聊天消息、Git 版本和仓库列表沿用各自的加载入口。

## 交互与边界

- “确定”和输入框回车都跳转；回车阻止冒泡及默认表单提交，按钮明确为非提交按钮。
- 页码只接受安全正整数；已知总页数时拒绝超范围。错误以主题文字展示并关联输入，不使用浏览器提示气泡。
- 已知总页数且不超过 7 页时显示全部页码。较长列表显示首页、末页、当前页及邻页，其他页可用「跳至」直接打开。
- 上一页、下一页、每页条数、页码和跳页控件共用一行。每页条数使用与小号分页按钮等高的下拉框。空间不足时可在分页栏横向滚动，输入错误显示在控件下方。
- 已知单页时仍可调整每页条数，跳页输入禁用。加载和保存状态沿用原控件的禁用条件。
- 账号、风险清单、历史报告、历史会话及概览待处理支持服务端 `page_size`。风险历史同时返回真实总条数和 `has_more`。旧响应缺少总条数时以 `has_more` 确认可见页码。

## 原型与验证

总原型为项目根目录的 [verity-prototype.html](../verity-prototype.html)，后续直接修改此文件，审阅副本按需同步。共用原型行为校验 `docs/prototypes/check-pagination.cjs` 默认检查根目录主文件，覆盖整数/范围、行内错误、绝对页码及批量编辑增量路由、当前页和禁用。

前端全量129项通过，包括新4项页码边界/回车隔离/同步/禁用/入口检查，批量编辑原回归改为实际跳转并验证草稿及最终保存请求。两份总原型既有七组回归与分页专项通过；类型、ESLint、Prettier和生产构建结果见 `outputs/pagination-*-20261014.log`，既有主包500kB提示保留。

实际React组件合成浏览器验证1440×900和390×844：末页跳转、按钮/回车、错误提示、焦点保留，无页面横向溢出；新建弹窗跨页勾选保留，回车后仍为新建表单，没有发起准备；窄屏审核列表单独滚动，分页完整可见。截图 `outputs/pagination-desktop-20261014.jpg`、`pagination-390-20261014.jpg`、`pagination-390-dialog-20261014.jpg`、`pagination-390-review-20261014.jpg`。所有QA请求由夹具响应，无API/真实AI/入库；不视为真实账号全模块端到端。临时入口交付前移除，夹具归档在outputs。
