<!-- wish: draft -->

A wish is in progress here. Use the wish skill to continue it.

# 转换记录

- 类型：现有项目转换。
- 用户原话：试试这个 skill；看看项目，然后看看有什么需要改造的。
- 产品了解：OTONEI 是浏览器音乐应用。用户通过网页或 PWA 在 Windows、Android、iOS 上使用搜索、听歌、看词、收藏、历史和下载，通过 Firebase 同步账号数据。当前体验问题是点击播放新歌曲时触发 API 限流。
- 候选 Goals：保留现有听歌与歌曲管理体验。切换到新歌时减少因音乐服务限速造成的中断；需要等待时知道何时能重试。
- 候选 Constraints：C1 支持 Windows、Android、iOS 的网页和 PWA，因为用户在这些设备上使用。C2 保持现有账号的收藏和播放历史跨设备可用，因为用户已经通过 Firebase 同步。C3 尊重音乐服务的请求额度，因为搜索、播放、封面和歌词共用上游服务。
- 代码核对：`docs/reference/GD_STUDIO_API.md` 保存的 GD 文档快照记载 5 分钟最多 50 次请求。`src/services/rateLimiter.ts` 在单个页面运行实例内放行 46 次。冷缓存播放先取音频地址，开播后两条路径都可能取同一封面；歌词面板展开时还可能取歌词。音频地址排队缺少随播放意图取消的机制，HTTP 429 会进入通用播放失败路径，可能触发降音质或强刷地址。用户实际遇到的是哪一层限速尚无对应响应证据。
- 改造候选：先合并封面请求并优先保障音频地址；再让播放等待可取消，识别 429 及 `Retry-After`，按限速原因提示，并防止发送无效的降级或刷新请求。
- 范围：本轮评估现有项目和候选改造。文档、测试、发布检查和原有维护规则属于本次评估的基线。
- 问题与回答：
  - Q1 — 使用场景：你通常在什么场景、哪些设备上打开 OTONEI？还有谁会用？回答：Windows、Android、iOS。
  - Q2 — 主要用途：你打开它通常要完成什么事情？搜索、听歌、看词、收藏、历史或下载中，哪些是实际常用的？回答：这些功能都会用。
  - Q3 — 当前问题：最近一次使用时，什么事情最影响你继续用？请讲讲当时发生了什么。回答：API 限速。
  - Q4 — 数据与网络：最近遇到换设备或网络不稳时，收藏、历史和下载是怎么处理的？哪些内容必须保留？回答：没出现过网络问题；用户说明现在通过 Firebase 同步。
  - Q5 — 限速影响：点击播放新歌曲时触发限流。用户要求先核对程序代码和 API 文档。
  - Q6 — 多设备用法：你在 Windows、Android、iOS 上分别怎么打开 OTONEI？回答：网页和 PWA。
  - Q7 — 数据延续：收藏、播放历史和下载在设备间目前怎么保留？回答：目前通过 Firebase 同步。

<!-- BEGIN codex-astra-luna-orchestrator managed block -->

# Codex project instructions

For complex coding tasks, use the `astra-orchestrator` skill when its trigger conditions match.

The root agent owns architecture, decomposition, integration, and final verification.
Prefer specialized subagents for bounded exploration, implementation, testing, review, and technical research.

Do not delegate trivial work merely for parallelism.
Do not let multiple implementation agents edit the same files without explicit ownership boundaries.
User instructions always take precedence over this orchestration policy.
<!-- END codex-astra-luna-orchestrator managed block -->

## 维护与文档同步

- 开始修改前检查工作区，并阅读 [文档入口](docs/README.md)、[当前架构](ARCHITECTURE.md)及涉及模块的说明；按任务读取，不要求通读历史手册。
- 代码、配置、接口、持久化结构、同步协议、交互规范或发布方式变化时，在同一变更中更新对应权威文档。映射以 [文档影响规则](docs/documentation-map.json)为准，流程见 [维护指南](docs/MAINTENANCE.md)。
- 运行 `pnpm run check:docs:impact` 查看本次影响。仅修复内部实现且现有文档仍准确时，可在 `docs/change-review.json` 为该分组填写具体理由及报告中的内容指纹；继续修改代码后必须重新核对，不能复用过期指纹。
- 不通过修改无关 Markdown、批量触碰日期或重写历史报告满足检查。删除或移动权威文档时同步维护入口、映射与兼容链接。
- 重大模块职责或协议选择按 [ADR 规则](docs/decisions/README.md)记录背景、取舍与迁移；普通实现细节留在变更说明中。
- 完成前运行文档影响、文档链接及与改动匹配的验证；更改维护工具时运行 `pnpm run test:maintenance`。提交时检查暂存区，使用 `pnpm run check:docs:impact --staged`，不能用未暂存文档为已暂存源码放行。
- 在结果中说明更新的文档、无需更新的理由以及实际验证范围。文档内容准确性需要对照实现审查，自动通过不代表真实云端或设备已经验收。
