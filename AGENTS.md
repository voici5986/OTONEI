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
