# OTONEI 当前架构

核对日期：2026-10-27。本文描述已实现的维护基线；修改入口与行为约束见[核心模块](docs/reference/CORE_MODULES.md)，变更流程见[维护指南](docs/MAINTENANCE.md)。

## 系统边界

OTONEI 是运行在浏览器中的 React 应用。收藏、历史等先落本地，Firebase 提供可选的身份认证与收藏／播放历史同步；音乐搜索、地址和歌词仍依赖外部音乐 API。Firebase 不可用不等于音乐 API 不可用，也不意味着音频能够离线播放。配置入口为 [env.ts](src/config/env.ts)，降级入口为 [firebase.js](src/services/firebase.js)。

```mermaid
flowchart LR
  U[用户] --> A[浏览器 React 应用]
  A <--> L[localForage 本地持久化]
  A <--> C[内存与浏览器缓存]
  A --> P[同源 /api-v1 代理]
  P --> M[外部音乐 API]
  A --> R[返回地址对应的音频与图片资源]
  A -. 可选认证与同步 .-> F[Firebase Auth / Firestore]
  W[PWA Service Worker] --> A
  W <--> C
```

默认 API 地址是 `/api-v1/api.php`，可由环境变量覆盖。Cloudflare Pages 的[函数代理](functions/api-v1/[[path]].js)校验路径与参数后转发到固定上游，含实例内软限流；容器路径由 [Nginx](conf/nginx.conf)提供。代理不是业务数据存储，也不承担音频文件的持久化。

PWA 用于安装、应用资源缓存和提示更新。[Vite 配置](vite.config.mjs)将同源 `/api-v1` 设为 `NetworkOnly`，图片和字体使用运行时缓存；[更新组件](src/components/UpdateNotification.jsx)处理更新提示。这不构成完整离线音乐库。真实安装／更新行为需结合 [PWA E2E](e2e/pwa.pwa.spec.js)与实际设备验收。

## 运行时组合

[index.jsx](src/index.jsx) 的实际嵌套顺序为：`StrictMode → AuthProvider → DeviceProvider → SyncProvider → PlayerProvider → FavoritesProvider → DownloadProvider → App`。Auth 设置用户与本地数据作用域；Sync 读取 Auth；Player 读取 Auth；Favorites 读取 Auth 和 Sync；Download 管理下载任务。嵌套顺序不表示这些 Provider 都相互依赖。

[App](src/App.jsx)组合导航、搜索、播放器和懒加载页面；hooks 管理交互过程，contexts 提供共享状态，services 实现存储、API、播放与同步，utils 提供身份规范化等辅助能力。当前依赖关系如下，箭头表示调用或导入：

```mermaid
flowchart TD
  UI[App / pages / components] --> H[hooks / contexts]
  H --> S[services]
  UI --> S
  S --> U[utils / types / config]
  H --> U
  UI --> U
  X[utils/cacheStorage.js] -. 既有例外 .-> S
  S --> B[浏览器 API / 外部 SDK]
```

这是一份现状地图。hooks 与 contexts 共同构成 React 状态／编排层，允许相互引用，不应依赖页面或 UI 组件；services 不应反向依赖这一层。App 的本地建议直接调用 `SearchService`、页面直接调用存储服务均是现有入口；[cacheStorage.js](src/utils/cacheStorage.js)作为清理编排工具反向引用 storage 和 guidanceStorage，是明确的既有例外。新增依赖应保持职责清楚；需要改变边界时按[决策记录](docs/decisions/README.md)说明原因。

[Oxlint 配置](.oxlintrc.json)对本地静态引用及字符串字面量动态引用施加以下限制，并检查循环依赖：

| 引用发起位置                                    | 禁止的目标目录                                                  |
| ----------------------------------------------- | --------------------------------------------------------------- |
| `services`                                      | `hooks`、`contexts`、`components`、`pages`                      |
| `hooks`、`contexts`                             | `components`、`pages`                                           |
| `utils`                                         | `services`、`hooks`、`contexts`、`components`、`pages`          |
| `config`、`types.ts`（以及尚未创建的 `types/`） | `utils`、`services`、`hooks`、`contexts`、`components`、`pages` |

唯一现状例外是 `utils/cacheStorage.js` 可引用 `services/storage` 与 `services/guidanceStorage`；同层组合不受上述目录限制。各层同时禁止通过 `@/` 引用根 `App`／`index` 组合入口；直属文件另外禁止 `../App` / `../index`。

每个层因此有两条同构规则：`目录/**` 覆盖嵌套文件（目录目标限制与 `@/` 限制），`目录/*` 只覆盖直属文件（在上述基础上增加相对根入口限制）。`no-restricted-imports` 只匹配说明符字符串，无法用一条规则区分“直属文件的 `../index`（即组合根）”与“嵌套文件的 `../index`（同层 barrel）”，所以这两条规则不能合并；后面的 `目录/*` 会覆盖同一文件的 `目录/**` 规则，修改时两条都要改。`src/types/` 尚未创建，配置按同一形态预留。将来新增嵌套目录时，需补充对应深度的相对根入口限制并用故意违规的引用验证；现有目录目标限制和别名限制已适用于任意深度。检查不证明运行时事件、计算所得的 `import(name)` 或所有间接调用都遵守分层，修改这些路径仍需核对实际数据流。

## 主要数据流

```mermaid
flowchart LR
  Q[搜索操作] --> H[useSearch]
  H --> API[musicApiService / apiClient]
  API --> T[搜索结果 Track]
  T --> P[PlayerContext.handlePlay]
  P --> E[AudioEngine / HTMLAudioElement]
  P --> L[storage 本地业务写入]
  F[收藏操作] --> L
  L --> D[syncDirty / localRevision]
  D --> S[syncService]
  S <--> C[Firestore 用户子集合]
  S --> L
```

跨来源歌曲用 `source + id` 区分，不能只按 `id` 合并。播放请求和搜索请求都有防止旧异步结果覆盖新操作的机制。本地写入与云端等待分离；同步只确认已上传的本地版本，不能清掉等待期间的新修改。接口、限制与对应测试集中维护在[核心模块指南](docs/reference/CORE_MODULES.md)。

## 数据与演进边界

本地业务数据按 guest／UID 隔离，但本地用户记录、网络状态与部分缓存有各自用途，不能笼统称为全部账号隔离。云端以 `users/{uid}` 下收藏与历史子集合保存有界字段，规则见 [firestore.rules](firestore.rules)。[ADR 0001](docs/decisions/0001-local-first-optional-sync.md)记录本地优先的范围；[ADR 0002](docs/decisions/0002-sync-revisions-and-account-scope.md)记录版本、删除和账号边界。

源码和本地自动化是实现证据，不代表远端 CI、部署规则或真实多设备已验收。涉及同步协议、代理平台或 PWA 生命周期的修改，应补充对应环境的结果；不在本文保存易过时的测试数量或部署成功承诺。
