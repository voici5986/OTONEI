# OTONEI 维护指南

## 接手与修改

1. 检查 `git status --short`，识别已有改动；从[文档入口](README.md)进入[当前架构](../ARCHITECTURE.md)和[核心模块维护地图](reference/CORE_MODULES.md)。
2. 写清本次行为、涉及模块与必须保持的约束；先读对应实现和测试，再确定修改接口。
3. 修复缺陷时补充能复现原问题的行为测试。功能调整和纯结构整理分开提交，避免一并升级无关依赖。
4. 模块职责、数据结构、发布方式发生变化时，同步更新权威说明；重要设计按[ADR 规则](decisions/README.md)记录。
5. 核对 diff 与下表中的验证结果，明确本地结果、远程 CI 与真实部署验收分别完成了什么。

## 文档同步

每次修改的完成条件包括核对对应文档。源文件与权威文档的对应关系维护在 [documentation-map.json](documentation-map.json)，避免用修改任意 Markdown 的方式放行。

| 修改范围                     | 主要维护入口                |
| ---------------------------- | --------------------------- |
| 应用组合、模块职责与依赖规则 | 架构说明、核心模块地图      |
| 存储、账号、同步与规则       | Firebase 指南、同步协议 ADR |
| 音乐请求与代理协议           | 音乐 API 集成说明           |
| 样式、响应式与交互约束       | UI 设计规范、样式实现指南   |
| 播放、下载与共享逻辑         | 核心模块地图                |
| 部署、PWA、构建与环境变量    | 部署指南                    |
| 工具链、测试与自动化         | 本维护指南                  |

具体分组、重叠关系和文档候选以映射文件为准。检查同时核对变更前后的映射，没有映射的非文档文件默认要求核对维护指南。扣除下述自动豁免的文件后，报告中的每个分组都需要对应文档的变更或有效例外。

### 例行维护的自动豁免

`check:docs:impact` 按所选快照的实际差异判断。所有豁免都要求文件为普通文件，Git 状态为 `M`，路径和模式不变，修改前后均为非空且不含 NUL 的 UTF-8 文本。符合以下条件的文件不计入 `tooling-tests` 的来源和指纹，无需为此更新维护指南或在 `change-review.json` 填写理由。

- [`package.json`](../package.json) 仅做不改变语义的 JSON 格式调整，或升级 `dependencies`、`devDependencies` 中已有依赖的稳定版本。精确版本、`^` 或 `~` 前缀需保持一致，允许跨主版本升级。增删依赖、跨类别移动、降级、预发布版本、来源或版本表达方式变化、其他字段修改均需核对。纯发版版本号递增另按下文的 CHANGELOG 规则处理。
- [`pnpm-lock.yaml`](../pnpm-lock.yaml) 满足上述文件条件即可整体豁免，包括 `lockfileVersion`、`settings` 和锁文件内的 `overrides` 变化。文档检查不解析锁文件。CI 使用 `pnpm install --frozen-lockfile` 检查安装一致性，维护者仍需审阅差异并按下文执行依赖审计。
- [`pnpm-workspace.yaml`](../pnpm-workspace.yaml) 仅按上述版本规则升级顶层 `overrides` 中已有条目的值，选择器、结构及其他配置保持不变。增删条目、修改作用范围、`allowBuilds`、`ignoredBuiltDependencies`、`minimumReleaseAge` 或 `minimumReleaseAgeExclude` 均需核对。
- [GitHub Actions 工作流](../.github/workflows) 目录直属的 `.yml` 或 `.yaml` 文件，仅更新同一路径的远程 `uses` 引用的 40 位提交 SHA，可同步更新该行版本注释。支持一批更新多个引用。仅改注释、更换 Action、改用标签或短 SHA、调整权限、触发条件、输入或执行命令均需核对。

工作区配置和 Actions 工作流只识别仓库常用的缩进式 YAML 写法。这两类文件及 `package.json` 如有无法识别的结构或混入其他改动，整份文件回到常规检查。同组其余文件及其他分组仍按映射核对。例如在 `pnpm-workspace.yaml` 新增 override 并更新锁文件，`tooling-tests` 仍会报告 `pnpm-workspace.yaml`。即使自动放行，升级实际影响应用行为、开发方式、架构或部署契约时，仍应同步相关文档。决策依据见 [ADR 0004](decisions/0004-documentation-maintenance-exemptions.md)。

### 日常操作

1. 修改后运行 `pnpm run check:docs:impact`。它比较 `HEAD` 与整个工作区，包含未忽略的新文件，报告影响分组、对应文档与当前内容指纹；缺少证据时会失败并给出修复信息。
2. 针对报告中的分组，在同一变更中更新相关权威说明。改变职责、接口或用户行为时说明新行为，避免批量修改日期制造更新记录。
3. 若报告中的某组现有说明仍准确，在 [change-review.json](change-review.json)中填写该组的指纹及具体理由。文件只保存当前变更的记录，历史由 Git 保留。
4. 暂存需要提交的文件后运行 `pnpm run check:docs:impact --staged`。本地提交 hook 在 `lint-staged` 成功后执行这个检查；未暂存文档或例外不能放行已暂存代码。
5. PR 的文档影响与验证部分按 [PR 模板](../.github/PULL_REQUEST_TEMPLATE.md)填写。CI 按 PR 的共同祖先到实际 head、或 main 推送事件的 before/after 检查；缺少所需历史或事件证据时失败，不能当作没有变化。

“无需更新”的记录格式如下；指纹从**同一范围**的报告复制，理由须具体解释为何现行说明仍成立：

```json
{
  "version": 1,
  "unchanged": {
    "music-api": {
      "fingerprint": "替换为报告中的完整SHA256指纹",
      "reason": "仅调整请求失败时的诊断日志，调用接口、状态变化和用户可见行为均未改变，已对照现行说明核对。"
    }
  }
}
```

指纹绑定报告中相关源码的路径、变更类型及修改前后内容。继续修改这些源码后，旧理由失效。工作区、暂存区和提交范围的内容可能不同，尤其暂存格式化或基线变化后应重新核对，不能混用报告。

检查一段已提交的改动：

```sh
pnpm run check:docs:impact --base HEAD~1 --head HEAD
```

检查 PR 分支时使用真实基线与 head，并加 `--merge-base`；CI 使用 `--event` 读取事件中的 SHA，而非拿当前工作区替代 PR 内容。完整发布入口默认检查当前工作区，PR/main CI 另有提交范围检查。

多次提交组成的 PR，其累计范围可能不同于某一次暂存范围。合并前基于实际 PR 基线重新检查。若报告中仍有分组需要人工例外，按该范围刷新理由和指纹，再将记录作为最后一项文档提交。指纹只绑定相关源码，单独提交这份记录不会使它失效。也可以在 PR 中直接更新对应说明。

多个 PR 的人工例外可能在同一份 [change-review.json](change-review.json) 中冲突。变基后重新运行同一范围的检查，用新指纹整条覆盖该分组条目，不要手工合并两边的指纹。

自动检查保证对应文档有修改证据或有绑定本次内容的说明；维护者仍需对照实现判断文档及理由是否准确。链接有效、文档被修改或测试通过，都不能单独证明文字语义与代码完全一致。

### 新增、迁移与停用文档

1. 新增功能或模块前，先从[文档入口](README.md)选择现有权威说明。已有文档能够承载时直接更新；需要独立文档时，在入口或所属模块指南中增加链接，避免出现找不到入口的说明。
2. 新增源码要在 `documentation-map.json` 中明确归组。`sources` 支持精确路径和 `目录/**` 两种写法；不支持任意通配表达式。`docs` 定义一个文档候选集合，集合内任选一份更新；同一范围涉及的所有候选集合均须满足，包括变更前后映射。其他命中分组也需分别满足；混合发版与工具改动可同时要求 CHANGELOG 和维护指南。未知文件的回退检查用于提醒核对归属。
3. 路径使用相对仓库的写法，示例配置使用占位值。工具链、令牌和协议事实链接到拥有它们的源码，避免复制完整配置或重复维护相同数值。
4. 移动或替代权威说明时，同步修改目录、映射和引用。检查会保留变更前映射的责任，迁移阶段可在旧路径留下指向新说明的短页；确认基线和旧引用均已迁移后，再处理旧页。
5. 阶段方案、审查报告和验收记录应保留日期及当时验证范围，明确其历史用途。不要把历史报告重新写成当前规范，也不要把待做事项改成已完成。

映射的 `version` 当前为 `1`，分组 `id` 应唯一，以小写英文字母开头，后续使用小写字母、数字或连字符；`fallbackDoc` 与文档目标都必须存在。纯版本发版的额外字段见下一节。无需改文档的理由需至少 20 个字符，并说明已核对的行为或接口；长度只是格式要求，理由是否成立仍需审查。

### 自动发版的文档归属

现有 [semantic-release 配置](../.releaserc.json)在 `main` 上更新 `package.json` 和 [CHANGELOG.md](../CHANGELOG.md)，再创建普通 Git 提交。此提交也会运行本地 hook。

映射中的 `versionOnlyChangelog` 为这类元数据更新指定发布说明：只有 `package.json` 的有效版本号递增、其余 JSON 内容完全相同，并且同一检查范围中的 CHANGELOG 内容确实更新时，CHANGELOG 才能承担这项文档责任。首次发版创建并写入发布说明的 CHANGELOG 同样有效；仅改文件模式、未暂存、缺失或删除的发布说明不能满足条件。

若同一份 `package.json` 同时修改项目版本号和依赖、脚本或工具链字段，仍需按 `tooling-tests` 核对维护指南。其他文件各自判定。

### 间接依赖与临时 override

优先升级直接依赖以获取上游修复。Firebase CLI 或 Workbox 尚未引入间接依赖的安全修复时，可在 `pnpm-workspace.yaml` 的 `overrides` 中临时限定受影响的路径，例如 `firebase-tools>tar` 或 `workbox-build>glob`。新增条目需要核对 `tooling-tests`。用 `pnpm why <包名>` 确认实际依赖链。涉及开发依赖时用 `pnpm audit` 核对，发布流程中的 `pnpm audit --prod` 只覆盖生产依赖。

上游修复后移除临时 override，更新锁文件并确认相关路径仍解析到修复版本。增删条目时按影响验证 Firebase CLI 的规则测试或 Workbox 的生产构建与 PWA 测试。

### Dependabot 更新

[Dependabot](../.github/dependabot.yml) 每周检查 GitHub Actions 与 Docker 基础镜像。满足上述条件的 Actions 固定 SHA 更新（包括安全更新）可直接通过该项文档检查。其他工作流配置变化仍归 `tooling-tests`。Docker 基础镜像更新仍按 `deployment` 核对[部署指南](guides/CLOUDFLARE_DEPLOY.md)。两类 PR 均需审核，自动豁免仅涉及文档责任。

若 PR 缺少文档证据，可基于机器人提交另建人工分支，运行 `pnpm run check:docs:impact --base <目标分支> --head <人工分支> --merge-base`。按报告更新对应文档，或在说明仍准确时记录具体理由和指纹，再提交替代 PR。这样可避免依赖 `dependabot/*` 分支写入权限或因机器人重建分支丢失人工提交。

### 远端强制与发布兼容

2026-10-27 通过 GitHub 只读 API 核对：[main 分支](https://api.github.com/repos/voici5986/OTONEI/branches/main)返回 `protected: false`、必需状态检查关闭，[规则集](https://api.github.com/repos/voici5986/OTONEI/rulesets)为空。本轮未修改远端设置，新增工作流仍需随源码推送后运行。

若要求服务器阻止遗漏文档的合并，需要启用目标分支的 PR／必需 CI 检查，并使用实际运行产生的检查名称。现有发版插件会直接推送发布提交与标签；要求所有变更都经 PR 时，需配套设计版本 PR 或受限发布身份，验证其权限与发布方式后再启用，避免阻断当前发版。不能把本地 hook 或工作流文件存在视为远端已强制执行。

### GitHub Actions 工作流

| 工作流                                                            | 触发与门禁                                                                                                                                                          | 并发和发布行为                                                                                               |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| [`ci.yml`](../.github/workflows/ci.yml)                           | 所有 PR 与 `main` 推送运行完整 `verify:release`；额外按事件提交范围运行文档影响检查。                                                                               | 同一 PR 或分支的新运行会取消旧质量检查。                                                                     |
| [`firestore-rules.yml`](../.github/workflows/firestore-rules.yml) | Firestore 规则、Firebase 配置、工具链及规则测试相关文件变化时运行模拟器验证；也可手动验证。                                                                         | 同一分支的旧验证可取消；部署任务单独串行执行，不因后续验证而取消。手动部署只允许在 `main` 且验证成功后进行。 |
| [`docker-smoke.yml`](../.github/workflows/docker-smoke.yml)       | 容器配置、运行时资源及冒烟脚本变化时构建本地 amd64 镜像并检查启动和 HTTP 响应；也可手动运行。                                                                       | PR 可读取默认分支缓存；`main` 上的非 PR 运行（推送或手动）可写入缓存。                                       |
| [`main.yml`](../.github/workflows/main.yml)                       | 推送 `v*` 标签后再次运行完整质量门禁；标签必须指向 `main` 历史中的提交，且标签版本须与 `package.json` 一致，之后才构建并推送 linux/amd64、linux/arm64 镜像到 GHCR。 | 发布运行不取消；发布验证完整历史，以核对标签提交与 `main` 的关系。                                           |

GitHub Actions 均固定到完整提交 SHA，并为工作流与作业配置所需的最小 `GITHUB_TOKEN` 权限；具体版本由 [.github/dependabot.yml](../.github/dependabot.yml) 提交 PR 更新。工作流语法由 `pnpm run lint:workflows` 使用固定版本和校验摘要的 actionlint 检查。

## 按改动选择验证

工具链和检查命令以 [`.node-version`](../.node-version) 与 [`package.json`](../package.json) 为准；常用静态检查入口为 `pnpm run lint` 和 `pnpm run format:check`。新增依赖前确认已有工具是否足够，锁文件变更应能解释。

| 改动类型             | 优先验证                                                                     | 需要扩大验证的情形                                                 |
| -------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| 文档、导航与决策记录 | `pnpm run check:docs`、`pnpm run check:docs:impact`、`pnpm run format:check` | 修改检查工具时运行 `pnpm run test:maintenance`                     |
| 模块引用或接口       | `pnpm run lint`、`pnpm run typecheck`、对应行为测试                          | 修改多个调用者时运行完整单元测试；影响打包时构建                   |
| 搜索与结果展示       | `useSearch`、`appSearchUi` 测试                                              | 交互或页面结构变化时运行普通 E2E                                   |
| 播放、进度与歌词     | `audioStateManager`、`playerContextUpdates`、`progressBar` 测试              | 改动视口、控件或媒体会话时增加相关 UI 测试与真实设备检查           |
| 收藏、存储与同步     | `storage`、`syncService`、`syncContext`、`favoritesContext` 测试             | 账号生命周期变化时增加 `authContext`；云端结构变化时运行规则模拟器 |
| 规则、代理与安全头   | `pnpm test:rules` 或代理/安全头单元测试，按实际修改选择                      | 规则需要 Java；代理在 Cloudflare、容器变更在 Docker 环境验收       |
| PWA 与发布           | `pnpm run test:e2e:all`、生产构建                                            | 在目标部署验证 Service Worker 更新、旧客户端与离线恢复             |

本地运行 `pnpm test:rules` 最低需要 Java 21，推荐 Java 25 LTS。[规则验证工作流](../.github/workflows/firestore-rules.yml) 当前使用 Java 21。升级 Firebase CLI 时，按 [Firebase 指南](guides/FIREBASE_SETUP.md)核对模拟器的 Java 版本要求。

可用以下命令核对同步数据约束。

```sh
pnpm exec vitest run src/test/storage.test.js src/test/syncService.test.js src/test/syncContext.test.jsx src/test/favoritesContext.test.tsx
```

完整质量入口为 `pnpm run verify:release`，包含工具链、文档链接与影响检查、维护工具及架构规则回归测试、格式、lint、类型、覆盖率、构建、浏览器 E2E 和生产依赖审计。它由 [CI](../.github/workflows/ci.yml)、[容器发布工作流](../.github/workflows/main.yml) 和[本地发布脚本](../release.ps1)复用；Firestore 规则与容器冒烟由各自工作流补充。依赖审计及首次下载测试工具需要网络。其中无参数的 `check:docs:impact` 比较 `HEAD` 与工作区，在干净的 CI checkout 上是空跑；提交范围的强制检查由 CI 单独的 `--event` 步骤承担。

## 自动检查能保证什么

- `check:docs` 检查当前维护文档中本地链接的目标是否存在，包括源码和文档引用；不请求外网，也不证明标题锚点、文字内容或 Mermaid 图与代码一致。维护范围见[文档入口](README.md)。
- `check:docs:impact` 在同一工作区、暂存区或提交范围内判定自动豁免并检查其余文档影响证据。人工例外必须绑定实际源码内容。即使所有文件都获豁免或只改文档，仍会校验文档配置和目标是否存在。
- `lint` 包含当前分层的静态引用限制与循环依赖检查。允许的依赖、现状例外及适用范围见[架构说明](../ARCHITECTURE.md)，具体配置以 [Oxlint 配置](../.oxlintrc.json)为准。运行时事件和动态拼接路径仍需人工核对。
- `typecheck` 仍是渐进式：当前 `checkJs: false`，通过不代表全部 JavaScript 数据接口都经过类型检查。
- `test:maintenance` 使用临时 Git 仓库验证影响检查的范围和失败行为，并复制实际 lint 配置验证分层、别名、缓存例外、组合入口和循环依赖规则。它不修改本仓库暂存区。
- 单元测试、固定响应的 E2E、规则模拟器均提供局部证据，真实云端账号、上游可用性和设备行为需要单独验收。

## 故障定位

先记录失败操作、客户端或部署版本、浏览器、是否登录、是否离线及错误信息；诊断记录不包含口令、令牌或完整个人数据。

| 现象               | 首先定位                                                     | 处理约束                                                                     |
| ------------------ | ------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| 搜索异常或结果回退 | `useSearch`、音乐请求、Pages Function、上游响应              | 区分前端、代理与上游；保留请求取消和旧结果保护                               |
| 播放失败或切歌异常 | `PlayerContext`、`AudioEngine`、音频地址刷新、浏览器媒体限制 | 保留过期请求隔离，按实际设备复现                                             |
| 收藏或同步异常     | 当前账号作用域、待同步标记、版本冲突、网络与已部署规则       | 先保留本地数据并导出收藏，重试前确认客户端兼容；清除本地数据会丢失未上传修改 |
| 发布后仍显示旧内容 | 当前部署产物、Service Worker 与打开的旧页面                  | 按 PWA 更新流程核对；清缓存不能修复不兼容的云端协议                          |

缓存清理、清除本地数据、删除云端记录是不同操作；以 [`ClearDataButton.jsx`](../src/components/ClearDataButton.jsx)和 [Firebase 指南](guides/FIREBASE_SETUP.md)为准。清除本地副本不会删除云端收藏，之后同步可能再次下载。清除同步时间戳不会清掉待同步意图，也不能代替冲突处理。

## 数据迁移、发布与回退

1. 改持久化或同步结构前，列出新旧客户端、新旧数据、规则与迁移路径；指定失败后是否可重试、何时允许删除兼容代码。
2. 按 [Firebase 指南](guides/FIREBASE_SETUP.md)核对规则与客户端发布顺序，特别考虑 PWA 旧页面仍然运行的情况。模拟器验证通过后，另记录目标环境验收。
3. 发布前保存可定位的上个兼容版本、构建配置与验收记录；按项目 README 的发布入口执行质量校验。
4. 回退前检查是否已经写入新协议数据。已有 `cloudRevision` 的文档会拒绝旧客户端剥离版本保护，单纯回退静态文件不保证同步恢复；选择仍兼容当前数据和规则的客户端，必要时前向修复。
5. Cloudflare 回退需核对静态资源、Function 和构建变量；自托管镜像回退需核对镜像版本及对应配置。仓库未提供通用的数据降级或一键跨平台回退，记录实际部署操作与恢复验证结果。

## 控制后续维护负担

每轮功能完成后检查本次碰到的真实痛点，把影响、实施触发条件和验证方法加入[维护方案](MAINTENANCE_PLAN.md)的候选清单。优先处理反复跨模块修改、难以隔离验证或共享数据契约不清晰的地方；结构整理应减少调用者需要理解的细节。
