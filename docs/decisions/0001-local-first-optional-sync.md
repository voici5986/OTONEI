# ADR 0001：本地持久化优先，Firebase 可选

- 状态：已实现基线（现状补录）
- 核对／记录日期：2026-10-27
- 原始决策日期及动机：未有足够历史证据
- 替代：无
- 被替代：无

## 当前策略与证据

收藏与历史的操作先写浏览器本地存储，再由调度器尝试同步；云端失败不应阻断正常的本地操作。Firebase 配置缺失或初始化失败时，应用使用认证降级对象，保留本地功能。证据：[storage.js](../../src/services/storage.js)、[FavoritesContext.tsx](../../src/contexts/FavoritesContext.tsx)、[firebase.js](../../src/services/firebase.js)。

Firebase Auth 提供身份，Firestore 同步收藏与播放历史；它不是音乐资源服务。音乐搜索、音频地址和歌词走音乐 API，本地优先不承诺离线搜索、永久缓存音频或无网络播放。搜索历史、缓存与本地设置也不能被笼统视为全部跨设备同步。系统边界见[架构](../../ARCHITECTURE.md)。

## 当前策略的理由与后果

本地持久化让界面无需等待云端响应，并能留下暂时离线的修改意图；可选 Firebase 让未配置账号服务的部署仍可使用本地功能。代价是浏览器存储可能被用户清除或受配额限制，云端不是所有本地数据的完整备份；账号隔离也意味着 guest 数据不会自动成为任意登录账号的数据。

降级、持久化失败与账号边界已有自动化入口：[firebaseFallback.test.js](../../src/test/firebaseFallback.test.js)、[storage.test.js](../../src/test/storage.test.js)、[authContext.test.jsx](../../src/test/authContext.test.jsx)。这些是实现证据；真实部署配置、设备存储持久性和多设备恢复仍需在目标环境验收，本记录不声称已完成。

## 替代条件

如果引入必须在线才能提交的业务、扩展同步数据种类或改变 guest 迁移策略，先明确离线行为、数据归属及迁移方式，再新增 ADR 替代本条。更新本条的“被替代”链接，保留当前基线。
