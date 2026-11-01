# 核心模块维护地图

核对日期：2026-10-27。按要修改的行为找入口；系统关系见[架构](../../ARCHITECTURE.md)，执行检查的方法见[维护指南](../MAINTENANCE.md)。以下为现有接口导航，不是完整符号清单。

## 搜索与本地建议

- 交互入口：[useSearch.ts](../../src/hooks/useSearch.ts) 的 `handleSearch`、`handleLoadMore`；网络接口：[musicApiService.js](../../src/services/musicApiService.js) 的 `searchMusic`，经 [apiClient.ts](../../src/services/apiClient.ts)读取统一环境配置。
- 本地建议：[SearchService.js](../../src/services/SearchService.js) 的 `searchLocal` 从收藏与播放历史匹配；[App.jsx](../../src/App.jsx)组合建议、搜索历史与结果展示。
- 必须保持：分页绑定已提交的查询与来源；新搜索取消旧请求并防止迟到响应覆盖；按[歌曲身份](../../src/utils/trackIdentity.ts)去重，保留不同来源的同 ID 歌曲；离线或无效查询在请求前处理。
- 回归入口：[useSearch.test.jsx](../../src/test/useSearch.test.jsx)、[appSearchUi.test.jsx](../../src/test/appSearchUi.test.jsx)、[musicApiService.test.js](../../src/test/musicApiService.test.js)。代理参数或转发变化另查 [cloudflareApiProxy.test.js](../../src/test/cloudflareApiProxy.test.js)。

## 播放与下载

- UI 调用 [PlayerContext.jsx](../../src/contexts/PlayerContext.jsx) 的 `handlePlay`；服务通过 `playMusic`／`getAudioUrl` 解析地址，再由 [audioStateManager.ts](../../src/services/audioStateManager.ts) 的 `loadTrack` 协调 [AudioEngine.ts](../../src/services/AudioEngine.ts) 的 `setSource`，控制单个 `HTMLAudioElement`。状态管理器同时提供状态快照与订阅。
- 必须保持：新播放意图取代旧请求；暂停使未完成的播放请求失效；歌曲切换、重试、音质和歌词不能被迟到结果串线；浏览器确认播放启动后才记录播放历史。进度通过独立的 `usePlayerProgress` 提供，避免高频时间更新广播到所有主状态消费者。
- 下载入口是 [DownloadContext.tsx](../../src/contexts/DownloadContext.tsx) 与 [downloadService.js](../../src/services/downloadService.js) 的 `downloadTrack`，不同于播放历史或云同步。
- 回归入口：[playerContextUpdates.test.jsx](../../src/test/playerContextUpdates.test.jsx)、[audioStateManager.test.js](../../src/test/audioStateManager.test.js)、[musicApiService.test.js](../../src/test/musicApiService.test.js)、[downloadService.test.js](../../src/test/downloadService.test.js)。

## 本地存储与缓存

- [storage.js](../../src/services/storage.js)统一 localForage 业务读写。常用入口是 `getFavorites`／`toggleFavorite`／`importFavorites`、`getHistory`／`addToHistory`、搜索历史与封面缓存方法。同步使用 `getFavoritesStrict`／`getHistoryStrict`，读取失败必须显式失败，不能把空列表当作真实数据。
- `setStorageScope` 选择 guest 或 `user:{uid}`；异步写入通过 `withStorageMutation` 捕获作用域并串行化数组修改。有 Web Locks 时跨标签加锁，回退队列只保证当前标签内顺序。旧无作用域数据仅迁到 guest，不自动归入登录账号。
- `source + id` 是身份；持久化规范化会去除不适合保存的运行时字段。本地收藏与播放历史分别有容量限制，常量以源码为准；收藏删除标记不会按 `MAX_FAVORITE_TOMBSTONES` 截断，该常量只是兼容遗留接口。
- 封面持久缓存、[memoryCache.ts](../../src/services/memoryCache.ts)及 Service Worker 缓存不是同一层。[cacheStorage.js](../../src/utils/cacheStorage.js)分别提供应用缓存与浏览器缓存清理；不要把清缓存当成删除收藏。
- 回归入口：[storage.test.js](../../src/test/storage.test.js)覆盖账号隔离、并发写、删除标记保留和版本确认；另查 [cacheStorage.test.js](../../src/test/cacheStorage.test.js)、[memoryCache.test.js](../../src/test/memoryCache.test.js)。

## 账号与可选同步

- [AuthContext.jsx](../../src/contexts/AuthContext.jsx)协调身份、存储作用域和账号切换；[firebase.js](../../src/services/firebase.js)封装认证及初始化降级。[SyncContext.tsx](../../src/contexts/SyncContext.tsx)提供同步状态和手动操作。
- [syncService.js](../../src/services/syncService.js) 的 `initialSync`、`requestSync`、`triggerImmediateSync`、`triggerDelayedSync` 是执行／调度入口；`resetSyncScheduler` 在账号切换时使旧轮次失效。当前模块同时拥有调度、云端协调及旧数据迁移职责，拆分属于后续按需工作。
- 必须保持：同一调度器最多一轮执行并合并补跑；pending 计数仅供 UI，不能决定是否存在待同步数据；持久化 `syncDirty` 决定上传候选，`localRevision` 防止误确认新修改，Firestore 事务以 `cloudRevision` 检查竞争；删除通过 tombstone 传播。兼容路径与限制见 [ADR 0002](../decisions/0002-sync-revisions-and-account-scope.md)，操作配置见 [Firebase 指南](../guides/FIREBASE_SETUP.md)。
- 回归入口：[syncService.test.js](../../src/test/syncService.test.js)、[syncContext.test.jsx](../../src/test/syncContext.test.jsx)、[authContext.test.jsx](../../src/test/authContext.test.jsx)、[firebaseFallback.test.js](../../src/test/firebaseFallback.test.js)；规则隔离查 [test-firestore-rules.mjs](../../scripts/test-firestore-rules.mjs)。这些测试不替代真实账号、离线设备恢复和已部署规则的验收。

## 首次引导与应用帮助

- [ContextualCoachmark.tsx](../../src/components/ContextualCoachmark.tsx)与 [useGuidanceLayout.ts](../../src/hooks/useGuidanceLayout.ts)处理提示定位；[useGuidanceDismissal.ts](../../src/hooks/useGuidanceDismissal.ts)订阅 [guidanceStorage.js](../../src/services/guidanceStorage.js)中的关闭状态。
- 必须保持：提示关闭选择优先持久化到当前浏览器，存储失败时在当前会话保留；`resetGuidance` 仅重置已知引导键，不清除账号、收藏或历史。新增提示键时同步考虑重置与旧键兼容，不假定引导状态会跨设备同步。
- [UserGuide.jsx](../../src/components/UserGuide.jsx)提供应用内帮助；“重新查看引导”的入口和说明应与实际行为保持一致。定位修改需要核对窄屏、滚动和播放器状态下的实际提示位置。
- 回归入口：[guidanceStorage.test.js](../../src/test/guidanceStorage.test.js)、[guidanceLayout.test.jsx](../../src/test/guidanceLayout.test.jsx)、[contextualCoachmark.test.jsx](../../src/test/contextualCoachmark.test.jsx)、[userGuidance.test.jsx](../../src/test/userGuidance.test.jsx)及 [user-guidance.spec.js](../../e2e/user-guidance.spec.js)。
