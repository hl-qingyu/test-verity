# 自动化脚本生成设计方案

v0.1，2026-12-01，待评审。本文只是方案，没有修改代码、原型、数据库或 Skill，也没有调用 AI。界面须先写入根目录 `verity-prototype.html` 并经确认才能开发；开发和测试阶段上游 AI 一律模拟，真实收费调用验收须另行授权。

## 一、目标与边界

目标：用户选择**已审核**的用例，平台读取项目关联代码库中的接口定义，由用户本人配置的 AI 生成 pytest 接口测试脚本草稿（第二期增加 Playwright 界面脚本）。经人工预览后打包下载，在用户自己的环境里运行。

边界：

- **平台不运行、不安装、不提交生成的脚本。** 不在后端执行 pytest、npm 或浏览器；CLI 方式继续关闭 shell，只保留只读文件工具。语法检查只做静态解析（`ast.parse`），不导入、不执行。
- **不写回仓库。** 不创建分支、提交或 PR，与平台 Git 只读白名单一致。
- **生成结果是草稿，不是可运行保证。** 草稿不等于人工确认、测试通过或接口覆盖已证明，也不写入用例的测试结果。
- **不编造接口和选择器。** 脚本中使用的每个接口都必须来自经平台核验、带代码证据的接口清单；找不到依据的地方写成显式 TODO，不能自己补一个路径。
- **不在脚本里写入任何凭据。** 地址、账号、Token 一律读取环境变量，压缩包只附 `.env.example`（只有变量名）。
- **只用发起人本人的 AI 配置。** 不自动分批、不自动重试收费调用；大输入时提示预估规模，由用户缩小范围或确认继续。

## 二、总体流程

分两步。第一步的接口清单按仓库提交保存，可以被多次脚本生成复用。

```
① 接口清单（每个仓库提交做一次，可复用）
   选择仓库和固定提交 → 选择路由/控制器/模型文件（平台按文件名预选，人工确认）
   → 本人 AI 提取接口 → 平台核验每个接口的代码证据 → 人工修订/忽略 → 清单可用
   另有免费路径：仓库中有 OpenAPI 文件（openapi.json/yaml）时直接解析，不调用 AI

② 脚本生成
   用例管理勾选已审核用例 / 在脚本生成页选择用例 → 选择接口清单 → 选择框架和选项
   → 准备并展示预估规模 → 用户确认开始 → 本人 AI 生成 → 平台静态校验
   → 人工逐用例预览、标记采纳 → 下载压缩包（全部或仅已采纳）
```

分两步的理由：

- 接口路径前缀、鉴权方式和请求体结构最容易被 AI 读错，单独核验和人工修订后再用，能显著减少脚本里的错误接口。
- 同一提交只需提取一次。脚本生成的输入只放紧凑的接口清单和用例，不必每次都发送整个代码目录，成本更低。

## 三、第一步：接口清单

### 输入

- 项目仓库关联（`project_repository`）和固定提交 SHA，或本地代码来源的固定快照。读取链路复用代码分析的来源选择、`safe_path` 路径排除和私钥内容检查。
- 用户选择的文件。平台按文件名和路径提供预选建议，例如含 `router`、`controller`、`api`、`routes`、`views`、`schemas`、`dto` 的文件，用户可增减。不默认全仓库。
- 可选的补充说明，例如"统一前缀 /api，Bearer 鉴权"。

### AI 输出契约（`API_CATALOG` v1）

```json
{
  "endpoints": [
    {
      "key": "E1",
      "method": "POST",
      "path": "/api/orders/{order_id}/confirm",
      "summary": "确认订货",
      "auth": "BEARER | COOKIE | NONE | UNKNOWN",
      "path_params": [{"name": "order_id", "type": "int"}],
      "query": [],
      "body": {"content_type": "application/json", "fields": [{"name": "parts", "type": "array", "required": true}]},
      "responses": [{"status": 200, "summary": "成功"}, {"status": 409, "summary": "配件已下架"}],
      "evidence": [{"source_id": "C1", "file_id": "F3", "start_line": 40, "end_line": 58, "excerpt": "..."}],
      "uncertain": ["路由前缀来自 include_router，需人工确认"]
    }
  ],
  "unresolved": [{"file_id": "F7", "reason": "动态注册路由，无法静态确定路径"}]
}
```

### 平台校验

- 证据的行号和摘录必须与固定输入逐行一致，规则与代码分析 v3 相同。没有证据的接口拒收为问题候选，可免费人工修订。
- `method` 只能取固定枚举，`path` 必须以 `/` 开头，同一 `method + path` 不得重复。
- 校验失败的条目沿用"问题候选"机制：原文保留，可人工修订后免费重新校验，不另调 AI。

### 人工处理

每条接口可标记为"确认"或"忽略"，也可修订字段（保留修订历史）。只有处于"确认"或"待确认"状态的接口可以被脚本生成引用；页面会提示"待确认"接口的数量。

## 四、第二步：脚本生成

### 输入

| 项 | 规则 |
| --- | --- |
| 用例 | 只能选当前设计版本已审核的活动用例；未审核、停用或已删除的用例在选择时剔除，并显示被剔除的数量。固定 `case_id`、设计版本号和 14 列设计内容 |
| 接口清单 | 选一份可用清单，只取已确认和待确认的接口；固定清单记录 ID 和修订号 |
| 框架 | 第一期为 `pytest + requests`；第二期为 `pytest-playwright` |
| 选项 | 目标目录名、是否生成公共客户端封装、测试数据策略（全部 TODO 或按用例中的数据要求生成占位） |
| 可选代码补充 | 请求和响应模型文件，供 AI 理解字段；路径规则与第一步相同 |

单次用例数量建议不超过 30 条。超过时页面提示预估输入规模，由用户自行缩小或确认继续；平台不自动分批。

### AI 输出契约（`TEST_SCRIPTS` v1）

```json
{
  "files": [
    {"path": "tests/test_order_confirm.py", "language": "python", "content": "..."},
    {"path": "conftest.py", "language": "python", "content": "..."}
  ],
  "mappings": [
    {
      "case_ref": "case-128",
      "status": "GENERATED | PARTIAL | SKIPPED",
      "tests": ["tests/test_order_confirm.py::test_confirm_rejects_offline_part"],
      "endpoint_keys": ["E1", "E4"],
      "todos": ["下架配件需由测试数据准备接口或数据库预置"],
      "skip_reason": ""
    }
  ],
  "assumptions": ["登录接口 E9 返回 access_token 字段"]
}
```

### 平台静态校验（不执行代码）

| 检查 | 不通过时 |
| --- | --- |
| 路径：相对路径，不含 `..`；限定在 `tests/`、`api/`、根目录配置等白名单内；扩展名限 `.py`、`.ini`、`.txt`、`.md`、`.example` | 拒收该文件 |
| 文件数和单文件大小有上限，具体数值待实现时按样例定 | 拒收该文件 |
| Python 文件通过 `ast.parse` | 记入问题候选，可人工修订 |
| 每个 `mappings[].tests` 在对应文件的 AST 中能找到函数 | 问题候选 |
| `endpoint_keys` 都在固定清单中 | 问题候选 |
| 代码里出现、但不在清单中的 URL 路径字面量 | 审阅提示"未登记接口" |
| 每个所选用例都恰好有一条映射；SKIPPED 必须写原因 | 问题候选 |
| 私钥、疑似 Token 或密码字面量，硬编码的 http(s) 地址 | 拒收该文件（复用 `security/source_content`） |
| 危险调用：`subprocess`、`os.system`、`eval`、`exec`、动态 `__import__`、删除文件 | 审阅提示，下载前高亮 |

用例生成的问题候选做法沿用：问题条目单独隔离，其他通过校验的文件和映射照常展示。

### 生成脚本的固定约定（写入 Skill）

- 每个测试函数的 docstring 首行写用例编号和设计版本，并加 `@pytest.mark.case("编号")`，便于以后按用例回收结果。
- `conftest.py` 从环境变量读取 `BASE_URL`、`AUTH_TOKEN` 或账号密码；不在代码中给默认值。
- 断言优先使用接口清单中的状态码和字段；用例预期结果无法映射成断言时，写 `# TODO(verity): …`，不能写一个永远为真的断言。
- 不为测试数据准备去调用清单之外的接口或直连数据库；需要预置数据时写 TODO，并在 README 中汇总。
- `requirements.txt` 只列出固定白名单中的依赖：`pytest`、`requests`，第二期加 `pytest-playwright`。

## 五、下载包结构

```
verity-autotest-<项目标识>-<记录号>/
  README.md          运行方法、环境变量、假设、TODO 汇总、用例映射表、生成依据（提交、清单修订、Skill 版本）
  requirements.txt
  pytest.ini         注册 case 标记
  .env.example       只有变量名
  conftest.py
  api/client.py      可选的公共封装
  tests/test_*.py
```

压缩包由后端在下载时按已保存的文件清单组装（标准库 `zipfile`）。可选择"全部"或"仅已采纳用例相关文件"；公共文件始终包含。

## 六、页面设计

建议在"AI 分析工作台"新增第六项"脚本生成"，并在用例管理的批量操作栏增加"生成自动化脚本"入口（预填所选用例）。两处都改变菜单或工具栏，须先确认。

页面沿用其他分析模块的布局：左侧记录列表，右侧详情。新建弹窗分三步：用例 → 接口清单 → 框架与选项。接口清单另设页签"接口清单"，管理提取记录和人工修订。

详情区包括：

- **概要**：用例数、生成/部分/跳过数、TODO 数、问题候选数、提示数。
- **用例映射表**：每行一个用例，显示状态、测试函数、使用的接口、TODO，以及"采纳 / 不采纳"按钮。
- **文件预览**：左侧文件树，右侧只读代码；未登记接口和危险调用高亮。
- **下载按钮**：下载"全部"或"仅已采纳"。

状态与交互遵循 UI_STANDARDS：加载、失败、空状态、窄屏、键盘和焦点。代码预览中的长行横向滚动。

## 七、后端与数据

新业务模块 `backend/app/modules/script_generation/`，包含 router、schemas、service、sources、contract、execution、artifacts。

- 后台执行复用 `app.chat_worker` 调度和 `integrations/ai_client`，支持 API 与 CLI 两种方式；CLI 使用现有结构化阅读目录和只读文件工具。
- 接口清单与脚本生成作为两种任务类型，共用这一模块。

新表草案（第一期一个迁移，所有字段带中文 COMMENT）：

| 表 | 主要字段 |
| --- | --- |
| `api_catalog` | 项目、发起人、请求 UUID、标题、来源（仓库/本地）、固定提交、方式（AI/OPENAPI）、状态、`input_snapshot`、`metadata_snapshot`（Skill 快照、来源绑定）、`report`、`handling`（逐接口确认/忽略/修订历史）、AI 配置快照、错误码、修订号、逻辑删除字段 |
| `script_generation_run` | 项目、发起人、请求 UUID、标题、框架、状态（PREPARED/QUEUED/RUNNING/COMPLETED/FAILED/CANCELLED）、`input_snapshot`（用例 ID 与设计版本、清单 ID 与修订号、选项）、`metadata_snapshot`、`report`（映射、假设、校验提示）、`file_manifest`（路径、大小、SHA256、私有存储键）、`handling`（逐用例采纳）、AI 配置快照、错误码、修订号、逻辑删除字段 |

- 脚本文件正文保存在私有目录 `backend/storage/script-generation-results/`，数据库只存清单和摘要。原始 AI 回复按现有方式单独保存。
- 需要同步的现有约束：`analysis_notification.module` 的检查约束要加入新模块；删除规则、项目逻辑删除阻断和 AI 结果验收（后续再加"脚本采纳率"）都需要登记新模块。

新增 Skill：

- `skill/api-catalog/`：`SKILL.md` 和 `contract.md`。
- `skill/test-script-generation/`：`SKILL.md`、`contract.md`、`references/pytest-style.md`、`examples/`；第二期增加 `references/playwright-style.md`。

## 八、分期

| 期 | 内容 |
| --- | --- |
| 一 | 接口清单（AI 提取 + OpenAPI 免费解析 + 人工修订）；pytest 接口脚本生成、静态校验、预览、逐用例采纳、下载 |
| 二 | Playwright 界面脚本：选择器必须引用前端代码证据（`data-testid`、`aria-label`、role 与可见文本），没有依据时写 TODO；"脚本对话修改"沿用各模块独立对话，用户每轮确认后调用 |
| 三 | 回收运行结果：用户上传 pytest 生成的 JUnit XML，按 `case` 标记对应到用例，人工确认后追加为测试记录（来源标注"自动化导入"）；AI 结果验收增加脚本采纳率和可运行反馈 |

## 九、待确认事项

1. **第一期范围**：只做 pytest 接口脚本、Playwright 放第二期（推荐），还是两者同时做？
2. **Playwright 的语言**：用 Python（`pytest-playwright`，与接口脚本统一，推荐），还是 TypeScript？
3. **是否两步走**：先做可复用的接口清单、再生成脚本（推荐），还是一步直接从代码生成？
4. **入口**："AI 分析工作台"新增"脚本生成"，加上用例管理批量栏入口，两者是否都要？
5. **用例范围**：只允许"已审核"用例，还是允许选未审核用例、只做提示？

## 十、验收标准（第一期）

- 合成仓库，包含 FastAPI 和 Spring 各一个示例；模拟 AI 返回以下情况时，平台校验和问题候选表现正确：
  - 证据正确；
  - 行号错位；
  - 编造接口；
  - 测试函数缺失；
  - 用例遗漏；
  - 硬编码 Token；
  - 危险调用；
  - 越界路径。
- 未审核、停用、已删除的用例无法进入输入。改动清单或用例后，已保存的任务输入不变。
- 下载包中没有任何真实凭据，`.env.example` 只有变量名。README 的映射表与页面一致。
- 运行 `test_architecture.py`、新模块服务和接口测试、迁移一致性检查和 `test_database_comments.py`，以及前端请求回归和 UI 规范检查。对照确认后的原型完成视觉验收。
- 真实模型生成质量（可运行比例、TODO 比例）须在用户授权的真实调用中另行验收，不以模拟结果代替。

## 十一、风险与限制

- AI 生成的脚本未经运行，接口参数、鉴权流程和测试数据很可能需要人工调整。页面和 README 都明确标注为"草稿"。
- 动态注册的路由、网关转发、内部 RPC 等无法静态确定的接口会进入 `unresolved` 列表，需要人工补录或使用 OpenAPI 文件。
- 用例描述过于概括时，脚本只能生成骨架和 TODO。这类用例会被标为 PARTIAL，不能算作已自动化。
- 生成代码属于不可信内容。用户在本地运行前应先阅读，尤其是高亮的危险调用；平台只提示，不担保安全。
