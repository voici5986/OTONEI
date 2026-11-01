# ADR 0002：同步版本、删除标记与账号隔离

- 状态：已实现基线（现状补录）
- 核对／记录日期：2026-10-27
- 原始决策日期及动机：未有足够历史证据
- 替代：无
- 被替代：无

## 当前策略与证据

收藏、播放历史及同步状态按 guest／UID 取本地键；未分区的旧数据只迁到 guest。异步数组修改捕获原作用域，通过 Web Locks 或标签内队列串行化。账号切换重置同步调度并使旧轮次失效，不能把旧账号结果应用给新账号。云端数据位于 `users/{uid}` 的子集合，访问控制仍须由已部署的 Firestore 规则保障。来源：[storage.js](../../src/services/storage.js)、[AuthContext.jsx](../../src/contexts/AuthContext.jsx)、[firestore.rules](../../firestore.rules)。

本地修改持久化 `syncDirty: true` 与新的 `localRevision`；上传候选使用 `syncDirty !== false`，使没有该字段的旧记录也可进入兼容处理。pending 计数仅供界面提示，上次同步时间不再是本地修改的筛选门槛。上传后仅确认仍匹配原 `localRevision` 的条目，因此网络等待期间的新修改继续待同步。来源：[storage.js](../../src/services/storage.js) 的 `acknowledgeSyncChanges`、[syncService.js](../../src/services/syncService.js) 的 `getLocalChangesSince`。

Firestore 逐条事务检查已知 `cloudRevision`，接受写入后递增云端版本并记录服务端时间；版本冲突会保留本地意图并重设其云端基准，而不是无条件覆盖事务间的新数据。同步回填不覆盖本地 dirty 条目。比较旧云端记录时仍有 `modifiedAt`／`timestamp` 回退；历史排序优先待同步意图和服务端 `syncedAt`，缺失时才用旧时间。不能把兼容实现描述成完全消除客户端时钟依赖。来源：[syncService.js](../../src/services/syncService.js)。

收藏删除持久化带 `deletedAt` 的 tombstone 并同步，避免离线旧收藏复活。`saveFavoriteTombstones` 仅规范化和排序，不按遗留 `MAX_FAVORITE_TOMBSTONES` 常量裁剪；没有可承诺的自动到期窗口。重新收藏同一歌曲会替换相应本地删除意图。这不意味着播放历史清空也拥有同样的云端删除协议。来源：[storage.js](../../src/services/storage.js)。

## 当前策略的理由与后果

持久化 dirty 标记让重启和时钟回拨不丢失待上传意图；本地版本保护后续编辑，云端事务保护并发写，UID 作用域降低账号串数据风险。代价是需要同时维护本地意图、云端版本、旧数据迁移与取消轮次；删除标记持续保留会增长存储，不能在没有离线设备协调方案时直接截断。

现有回归证据包括[存储测试](../../src/test/storage.test.js)中的账号隔离、迟到确认和超出旧窗口的删除标记保留，以及[同步测试](../../src/test/syncService.test.js)中的事务竞争、时钟回拨、删除传播和账号切换；规则验证入口是 [test-firestore-rules.mjs](../../scripts/test-firestore-rules.mjs)。这些测试不证明真实多设备最终收敛、生产规则部署或长时间离线恢复已经验收；这些结果目前未在本记录核实。

## 替代条件

改变记录身份、作用域、版本冲突策略、删除保留或旧记录兼容时，新增 ADR 并说明迁移、回退及多设备验收证据。若要回收 tombstone，必须先定义避免旧设备复活数据的协议，再替代本条并互链。
