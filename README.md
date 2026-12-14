# OTONEI

OTONEI 是一个基于 React 19 + Vite 8 的在线音乐搜索、播放、下载和收藏同步应用。

## 功能

- 多音源搜索：网易云、酷我、JOOX、Bilibili
- 在线播放和音质选择：128、192、320、740、999
- 收藏、播放历史、搜索历史
- PWA 安装和更新提示
- Firebase 云端同步（可选）
- 播放器与歌词的首次使用气泡提示、应用内使用说明

## 使用入门

无需登录即可搜索、播放和收藏。首次播放时，气泡会指向当前界面的播放器或歌词入口；操作完成或关闭后不再重复提醒。

“我的 → 使用帮助”面向所有用户开放，说明音源、数据保存与同步、下载、备份和离线使用的区别。
首页首次搜索空态提供「搜索音乐」入口；播放器与歌词提示按桌面、手机分别记忆，可从「我的」或使用帮助中的「重新查看引导」恢复。此操作仅重置引导提示，不影响账号、收藏和历史记录。

## 技术栈

- React 19
- Vite 8
- Context API + 自定义 Hooks
- Localforage / IndexedDB
- Firebase Auth / Firestore
- vite-plugin-pwa
- Vitest / Oxlint / Oxfmt

## 本地开发

要求：

- Node.js 26.x（以 `.node-version` 和 `engines.node` 的主版本范围为准）
- pnpm 12.x（`>=12 <13`，以 `package.json#engines.pnpm` 为准）

安装和启动：

```bash
pnpm install
pnpm start
```

默认开发地址是 `http://localhost:3000`。

## 环境变量

复制 `.env.example` 为 `.env.local`。

| 变量                                | 说明                    | 默认值            |
| ----------------------------------- | ----------------------- | ----------------- |
| `VITE_API_BASE`                     | 音乐 API 入口           | `/api-v1/api.php` |
| `VITE_FIREBASE_API_KEY`             | Firebase API Key        | 可选              |
| `VITE_FIREBASE_AUTH_DOMAIN`         | Firebase Auth 域名      | 可选              |
| `VITE_FIREBASE_PROJECT_ID`          | Firebase 项目 ID        | 可选              |
| `VITE_FIREBASE_STORAGE_BUCKET`      | Firebase Storage Bucket | 可选              |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Firebase Sender ID      | 可选              |
| `VITE_FIREBASE_APP_ID`              | Firebase App ID         | 可选              |
| `VITE_FIREBASE_MEASUREMENT_ID`      | Firebase Measurement ID | 可选              |

不配置 Firebase 时，应用会进入本地/降级模式。
现有 `REACT_APP_*` 变量在兼容窗口内仍可使用；当新旧变量同时存在且值冲突时，以 `VITE_*` 为准。

## 常用命令

```bash
pnpm run lint
pnpm test
pnpm run check:toolchain
pnpm run check:docs
pnpm run check:docs:impact
pnpm run test:maintenance
pnpm run format:check
pnpm run test:coverage
pnpm run typecheck
pnpm run test:e2e
pnpm run test:e2e:pwa
pnpm run test:e2e:all
pnpm run build
pnpm run serve
```

`lint` 和 `format:check` 现在分别使用 Oxlint 和 Oxfmt；`lint:ox`、`lint:ox:check`、`format:ox`、`format:ox:check` 保留为迁移兼容别名。
运行 `format` 写入全仓库前，仍应先审查格式 diff。

## 正式发布

使用 PowerShell 脚本 `release.ps1` 执行严格校验与 semantic-release 自动发版（需要 PowerShell 7.6+，即 `pwsh`；7.6 基于 .NET 10 LTS）：

```powershell
.\release.ps1                # 交互选择（创建正式版本 / 仅运行质量门禁）
.\release.ps1 -Release       # 直接创建正式版本（跳过菜单，仍会二次确认）
.\release.ps1 -ValidateOnly  # 只运行质量门禁，不修改 Git
```

发布流程：

1. 完整质量门禁：锁定依赖安装、工具链一致性、Oxfmt 格式、Oxlint、TypeScript、Vitest 覆盖率、生产构建、普通/PWA E2E、依赖审计
2. semantic-release dry-run 预演并计算下一个版本
3. 二次确认后更新 `package.json` 与 `CHANGELOG.md`、创建 Git 提交和 Docker 兼容的 `vX.Y.Z`（可带预发布标识、不含 `+build` 元数据）标签并推送

前置要求：PowerShell 7.6+、`main` 分支、Git 工作区干净、自上一标签起存在 `fix`/`feat` 或破坏性变更提交。标签推送后，GitHub Actions 自动构建多架构 Docker 镜像推送到 GHCR，Cloudflare Pages 自动触发部署。

## 部署

Cloudflare Pages 是 OTONEI 的主部署目标，安全头、Pages Function 参数校验和 PWA 验收均以该环境为准。Docker/nginx 配置为自托管部署入口，需自行保证与 Cloudflare 一致的平台限频与函数防护。

### Cloudflare Pages

项目已包含同源音乐代理、SPA 路由、安全头和构建适配。Dashboard 设置、工具链版本变量、代理限频与上线验收统一维护在 [Cloudflare 部署指南](docs/guides/CLOUDFLARE_DEPLOY.md)。

### Docker

```bash
docker build \
  --build-arg VITE_FIREBASE_API_KEY="$VITE_FIREBASE_API_KEY" \
  --build-arg VITE_FIREBASE_AUTH_DOMAIN="$VITE_FIREBASE_AUTH_DOMAIN" \
  --build-arg VITE_FIREBASE_PROJECT_ID="$VITE_FIREBASE_PROJECT_ID" \
  --build-arg VITE_FIREBASE_STORAGE_BUCKET="$VITE_FIREBASE_STORAGE_BUCKET" \
  --build-arg VITE_FIREBASE_MESSAGING_SENDER_ID="$VITE_FIREBASE_MESSAGING_SENDER_ID" \
  --build-arg VITE_FIREBASE_APP_ID="$VITE_FIREBASE_APP_ID" \
  --build-arg VITE_FIREBASE_MEASUREMENT_ID="$VITE_FIREBASE_MEASUREMENT_ID" \
  -t otonei .
docker run -d -p 80:80 --name otonei --restart always otonei
```

Nginx 会提供静态文件，并代理 `/api-v1` 到音乐 API。

## 项目结构

```text
src/
  components/   UI 组件
  contexts/     全局状态
  hooks/        自定义 Hooks
  pages/        页面
  services/     API、存储、同步、音频服务
  styles/       样式
  test/         单元测试
  utils/        工具函数
functions/      Cloudflare Pages Functions
conf/           Nginx 配置
docs/           设计规范、指南与参考文档
```

## 文档

| 文档                                                                   | 内容                                                  |
| :--------------------------------------------------------------------- | :---------------------------------------------------- |
| [`ARCHITECTURE.md`](ARCHITECTURE.md)                                   | 当前架构、模块职责、依赖规则与主要数据流              |
| [`docs/README.md`](docs/README.md)                                     | 文档总入口与当前规范、方案、历史材料的分类            |
| [`docs/MAINTENANCE.md`](docs/MAINTENANCE.md)                           | 修改验证、故障定位、迁移与发布回退                    |
| [`docs/MAINTENANCE_PLAN.md`](docs/MAINTENANCE_PLAN.md)                 | 长期维护整理方案、实施记录与后续候选                  |
| [`docs/reference/CORE_MODULES.md`](docs/reference/CORE_MODULES.md)     | 核心模块的修改入口、数据约束和测试地图                |
| [`docs/decisions/README.md`](docs/decisions/README.md)                 | 架构决策记录与模板                                    |
| [`docs/guides/UI_DESIGN_SPEC.md`](docs/guides/UI_DESIGN_SPEC.md)       | **UI 设计规范（权威）**：令牌语义、组件形态、禁止事项 |
| [`docs/guides/UI_STYLE_SYSTEM.md`](docs/guides/UI_STYLE_SYSTEM.md)     | UI 原语与交互尺寸的实现细节                           |
| [`docs/guides/ZINDEX_AUDIT.md`](docs/guides/ZINDEX_AUDIT.md)           | z-index 令牌与主要调用方的手工清单                    |
| [`docs/guides/CLOUDFLARE_DEPLOY.md`](docs/guides/CLOUDFLARE_DEPLOY.md) | Cloudflare Pages 部署                                 |
| [`docs/guides/FIREBASE_SETUP.md`](docs/guides/FIREBASE_SETUP.md)       | Firebase 配置                                         |
| [`docs/reference/GD_STUDIO_API.md`](docs/reference/GD_STUDIO_API.md)   | 上游音乐 API 参考                                     |

接手维护先读当前架构与维护指南；改动界面代码前再读 `UI_DESIGN_SPEC.md`。`docs/archive/` 和带日期的历史评估用于理解背景，现行依据及适用范围见文档总入口。

代码与文档在同一变更中核对；[文档影响规则](docs/documentation-map.json)把代码范围映射到对应说明。依赖普通版本递增、锁文件内容修改、已有 override 版本递增及 Actions 完整 SHA 更新，在规定边界内可豁免 `tooling-tests` 文档责任；其他变更仍按映射检查。本地提交检查暂存内容，PR/main CI 检查事件对应的提交范围。人工例外需在 `docs/change-review.json` 提供绑定本次代码内容的理由，操作见[维护指南](docs/MAINTENANCE.md)。AI 协作规则也已写入 [AGENTS.md](AGENTS.md)。

## 质量检查

CI 会执行：

- `pnpm run check:toolchain`
- `pnpm run check:docs`（当前 Markdown 的本地链接目标检查）
- `pnpm run check:docs:impact`（文档影响检查；CI 另用事件中的实际提交范围）
- `pnpm run test:maintenance`（文档工具及分层、循环依赖规则的行为测试）
- `pnpm run format:check`
- `pnpm run lint`（包含静态分层引用与循环依赖检查）
- `pnpm run lint:css`
- `pnpm run lint:workflows`（固定 actionlint 版本并校验下载包 SHA-256；首次运行需要联网和 `tar`）
- `pnpm run typecheck`
- `pnpm run test:coverage`
- `pnpm run build`
- `pnpm run test:e2e:all`（仅构建一次隔离 Firebase 环境变量的生产资源，依次执行普通 Chromium 与 PWA 离线全套测试；每套使用新预览服务器，任一步失败立即停止）
- `pnpm audit --prod`

Pull request 和 `main` 推送由 `.github/workflows/ci.yml` 执行完整质量门禁，并按 GitHub 事件中的实际提交范围检查文档影响。Firestore 规则验证与容器冒烟分别由专用工作流按受影响文件触发；容器发布工作流收到 `v*` 标签后，会再次运行完整门禁，并要求标签指向 `main` 历史中的提交，验证通过后才构建并推送镜像。各工作流触发范围和部署行为见[维护指南](docs/MAINTENANCE.md)。

`test:e2e` 和 `test:e2e:pwa` 仍可独立运行，各自重新构建。测试产物分别写入 `test-results/chromium/`、`test-results/pwa/`，CI HTML 报告分别位于 `playwright-report/chromium/`、`playwright-report/pwa/`。

`pnpm test:rules` 使用 Firestore Emulator 验证规则，最低需要 Java 21，推荐 Java 25 LTS。当前 CI 使用 Java 21。配置与手动部署选项见 [Firebase 指南](docs/guides/FIREBASE_SETUP.md)。

容器相关源码或配置变更会运行单架构 Container Smoke：只构建本地镜像，检查 Nginx 配置、首页、静态资源、安全头和路由回退。安装 Docker 后也可手动执行：

```sh
docker build --tag otonei-smoke .
pnpm test:container otonei-smoke
```

Dependabot 每周检查 GitHub Actions 与 Docker 基础镜像更新，均通过 PR 审核且不自动合并。满足文档影响检查条件的 Actions 完整 SHA 更新可豁免 `tooling-tests` 文档责任；Docker 更新仍按 `deployment` 门禁及部署文档核对。Node 主版本仍由 `.node-version` 与 `engines.node` 约束。

Oxlint/Oxfmt 现在是正式质量门禁；ESLint/Prettier 配置和依赖已移除。
`format:check` 遵循 Oxfmt 和 `.gitignore` 规则，自动跳过依赖、构建产物和覆盖率目录。

## 许可证

OTONEI 自有代码使用 MIT 许可证。

### 第三方资源与服务

- 字体：界面内置使用 MiSans，字体版权归小米科技有限责任公司及相关权利人所有，使用受 [MiSans 字体知识产权许可协议](https://hyperos.mi.com/font-download/MiSans%E5%AD%97%E4%BD%93%E7%9F%A5%E8%AF%86%E4%BA%A7%E6%9D%83%E8%AE%B8%E5%8F%AF%E5%8D%8F%E8%AE%AE.pdf) 约束。
- 音乐数据：搜索、音频地址、封面和歌词由 [GD 音乐台](https://music.gdstudio.xyz/) API 提供。该服务及音乐内容不属于 OTONEI 的 MIT 许可范围，仅应在对方条款和音乐版权允许的范围内使用。请支持正版音乐。
- 浏览器内的请求计数只用于正常客户端节流；Pages Function 另外提供每实例、按 Cloudflare 客户端 IP 的软限流（60 秒 60 次），不等于持久化的全局配额。公开部署仍应在 Cloudflare WAF / Rate Limiting 中另行为 `/api-v1*` 配置持久限频。
