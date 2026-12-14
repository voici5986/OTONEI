# Firebase 账号同步功能配置指南

本文档描述了如何为 OTONEI 音乐播放器设置 Firebase 来启用账号同步功能。

## 配置步骤

### 1. 创建 Firebase 项目

1. 访问 [Firebase Console](https://console.firebase.google.com/)
2. 点击"创建项目"或"添加项目"
3. 输入项目名称（如"otonei-sync"）
4. 根据需要配置 Google Analytics（可选）
5. 点击"创建项目"完成设置

### 2. 添加 Web 应用

1. 在项目概览页面，点击"Web"图标（`</>`）添加 Web 应用
2. 输入应用昵称（如"OTONEI Web"）
3. 可选择勾选"设置Firebase托管"
4. 点击"注册应用"
5. 系统将显示Firebase配置，包含apiKey、authDomain等信息，保存这些信息

### 3. 配置身份验证服务

1. 在左侧导航栏选择"构建 > Authentication"
2. 点击"开始使用"或"登录方法"标签页
3. 启用以下登录方式：
   - 电子邮件/密码（基本方式）
   - Google（社交登录）
4. 对于Google登录，需要配置OAuth同意屏幕

### 4. 设置Firestore数据库

1. 在左侧导航栏选择"构建 > Firestore Database"
2. 点击"创建数据库"
3. 选择"生产模式"。本地开发需要宽松数据时，请使用 Firebase Emulator，不要在公开项目上部署测试规则。
4. 选择最近的服务器位置
5. 点击"启用"

### 5. 配置数据库规则

将仓库根目录的 `firestore.rules` 部署到 Firestore。该规则同时校验 UID 归属、用户文档字段、收藏/tombstone 结构和历史记录结构。修改同步数据结构时，必须同步更新和验证该规则。

**当前同步协议的部署顺序：先部署兼容新字段的规则，再发布客户端。**

规则对同步协议有硬约束：文档一旦写入 `cloudRevision` / `syncedAt`，后续写入必须携带递增一版的 `cloudRevision`，且 `syncedAt` 必须等于 `request.time`——服务端时间由规则强制，客户端伪造不了。因此两个方向的风险并不对称：

- 规则先上线后，新客户端可以为尚未升级的旧文档补上版本字段。发布前仍需验证目标环境的实际规则与新旧客户端兼容性。
- 已升级文档不允许旧客户端剥离版本保护。旧客户端更新这类文档时会被规则拒绝，用户需要刷新到兼容版本。因此客户端回退前必须检查同步协议兼容性，不能只回退静态文件或放宽规则。

本地规则验证需要 Node 26 和 pnpm 12。Firestore Emulator 最低需要 Java 21，推荐 Java 25 LTS。Firebase CLI 15.39.0 在 Java 21 至 24 上会显示弃用提示，仍可启动模拟器。

```sh
pnpm install --frozen-lockfile
pnpm test:rules
```

`test:rules` 使用锁文件中的 Firebase CLI 和规则测试依赖，启动 Firestore Emulator 并运行 `scripts/test-firestore-rules.mjs`。测试项目固定为 `demo-otonei-rules-test`，不需要 Firebase 凭证或真实云端项目。

[规则验证工作流](../../.github/workflows/firestore-rules.yml) 使用 Java 21，在规则、Firebase 配置、工具链或规则测试相关文件变更的 PR／main 推送中运行。当前 CLI 的弃用提示说明，16.x 计划停止支持低于 25 的 Java 版本。升级到 16.x 时需核对实际最低版本，并同步调整本地和 CI 环境。

工作流也支持手动运行，默认仅验证。只有在 main 分支手动勾选 `deploy`，且验证成功后，才会使用 `FIREBASE_PROJECT_ID` 和 `FIREBASE_TOKEN` secrets 部署规则。显式请求部署但缺少凭证时，部署任务会失败。同一分支的新验证可以取消旧验证。部署有独立并发组，不会被后续验证运行取消。模拟器验证不代表真实云端部署与多设备同步已经验收。

### 6. 设置环境变量

在项目根目录创建`.env.local`文件，并添加以下配置（替换为你自己的Firebase项目信息）：

```
# API配置
VITE_API_BASE=/api-v1/api.php
REACT_APP_API_BASE=/api-v1/api.php

# Firebase配置
VITE_FIREBASE_API_KEY=your-api-key
VITE_FIREBASE_AUTH_DOMAIN=your-project-id.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=your-project-id
VITE_FIREBASE_STORAGE_BUCKET=your-project-id.appspot.com
VITE_FIREBASE_MESSAGING_SENDER_ID=your-sender-id
VITE_FIREBASE_APP_ID=your-app-id
```

应用优先读取 `VITE_*`。已有部署在迁移窗口内仍可使用对应的 `REACT_APP_*` 变量；确认所有外部环境已切换后，再单独移除旧变量。

## 功能说明

### 账号同步功能

该功能允许用户：

1. **创建账号/登录**：通过邮箱密码注册或使用 Google 账号快速登录
2. **数据自动同步**：登录后会自动合并本地和云端的收藏和历史记录
3. **手动同步**：用户中心的同步操作触发本地与云端的合并协调；当前界面没有单独的“上传覆盖”或“下载覆盖”模式。冲突处理遵循下述版本协议，不表示无条件覆盖一端的数据。

### 增量同步机制

当前实现采用持久化待同步标记与版本确认。实现入口是 [`storage.js`](../../src/services/storage.js) 和 [`syncService.js`](../../src/services/syncService.js)，维护约束与测试入口见[核心模块维护地图](../reference/CORE_MODULES.md)。

1. **本地变更识别**：收藏、删除标记和历史的本地修改写入 `syncDirty: true` 与新的 `localRevision`，并保留已知的 `cloudRevision`。`getLocalChangesSince` 的时间参数仅保留兼容；实际筛选条件为 `syncDirty !== false`，旧数据也会进入一次协调。不能用“修改时间晚于上次同步”替换这个条件。
2. **云端版本确认**：带待同步标记的记录在 Firestore 事务中比较已知 `cloudRevision`；成功写入时递增版本，并写入服务端 `syncedAt`。遇到冲突时保留本地修改、更新其已知云端版本并报告失败，供后续重试。
3. **确认与并发修改**：上传确认只有在歌曲标识和 `localRevision` 均匹配时才清除本地待同步标记。网络等待期间产生的新修改必须保持待同步。各入口共用串行执行链；账号切换会使旧会话失效，本地数据与同步事件均按账号隔离。
4. **删除传播**：收藏删除通过持久化 tombstone 传播；不能按普通缓存的过期策略删除这些标记，否则长期离线设备可能恢复已删除收藏。

`modifiedAt`、历史 `timestamp` 和用户文档的 `lastUpdated` 仍包含客户端时间，旧记录比较也保留时间戳兼容路径。现代云端记录优先比较版本，历史排序优先保留本地待同步意图，再参考服务端时间。不能由此推断所有时钟偏差或真实多设备场景都已验收；本地模拟器、固定网络响应测试与真实云端验证应分别记录。

### 数据存储结构

Firebase存储结构设计：

```
/users/{userId}
  - email: string
  - displayName: string
  - createdAt: timestamp
  - lastUpdated: timestamp | number

/users/{userId}/favorites/{encodeURIComponent(source:id)}
  - id: string
  - source: string
  - modifiedAt: number
  - deletedAt: number  // 仅删除 tombstone 存在
  - cloudRevision: number  // 新协议写入，旧文档可缺失
  - syncedAt: timestamp    // 新协议通过 serverTimestamp() 写入
  - ...track fields     // 活动收藏的歌曲字段

/users/{userId}/history/{encodeURIComponent(source:id)}
  - song: track
  - timestamp: number
  - cloudRevision: number  // 新协议写入，旧文档可缺失
  - syncedAt: timestamp    // 新协议通过 serverTimestamp() 写入
```

同一歌曲的历史文档会更新播放时间，而不是每次播放新建文档。收藏删除通过 tombstone 在多设备之间传播。

`syncDirty` 和 `localRevision` 是本地持久化元数据，不作为歌曲字段上传；云端结构的字段许可与版本校验以 [`firestore.rules`](../../firestore.rules) 为准。

`source` 的可播放值为 `netease`、`kuwo`、`joox`、`bilibili` 和 `ytmusic`。`unknown` 仅为旧数据或异常来源的兼容标记，保留在规则中用于读取和迁移，但客户端不会把它提交给音乐 API 播放、歌词或封面接口。

用户中心的“清除本地数据”只删除当前设备的本地副本，不删除云端收藏或历史；清除同步游标后，下次同步可能重新下载云端数据。

## 故障排除

1. **登录失败**：
   - 检查Firebase配置是否正确
   - 确认已启用相应的登录方式
   - 检查网络连接

2. **同步失败**：
   - 检查网络连接
   - 确认Firestore规则允许用户读写操作
   - 检查浏览器控制台是否有错误信息

3. **配置问题**：
   - 确保.env.local文件中的所有Firebase配置变量都已正确设置
   - 重启应用以加载新的环境变量

4. **版本冲突或同步状态异常**：
   - 先保留本地数据并导出收藏备份，记录账号、客户端版本、失败提示与操作顺序，再在兼容版本中重试同步。
   - 若出现权限拒绝，核对已部署规则与客户端协议版本；不要放宽线上规则作为修复办法。
   - 清除同步时间戳不会清除待同步记录，也不能代替版本冲突处理；清除本地数据会丢失尚未上传的修改，不应作为默认排查步骤。
   - 按[维护指南](../MAINTENANCE.md)选择验证与发布回退路径。

## 资源优化建议

为了最大限度地减少Firebase资源消耗（特别是对免费账号），建议：

1. **控制同步频率**：
   - 避免频繁手动同步
   - 可以在应用设置中添加"节省模式"选项，减少自动同步频率

2. **监控用量**：
   - 定期检查Firebase控制台中的用量统计
   - 如果接近免费限额，考虑实施更严格的同步限制

3. **数据精简**：
   - 限制历史记录的最大数量
   - 只存储必要的歌曲信息，减少文档大小

## 本地开发建议

开发过程中，建议：

1. 使用 Firebase Emulator 测试规则与同步，不要放宽线上规则
2. 添加多个测试账号测试同步功能
3. 公开部署可进一步启用 Firebase App Check；这需要先在 Firebase Console 注册 Web 应用和验证提供商，仅修改仓库代码不能完成该步骤。

本地单元测试和规则模拟器只能证明局部逻辑与规则语法；上线前仍需单独验证真实 Firebase 项目、多设备并发/离线收敛、App Check、TLS 和部署环境配置。
