# OTONEI UI 样式系统

最近源码复核：2026-10-27

> 本文只描述原语与交互尺寸的**实现细节**。视觉规则、令牌语义、组件形态和禁止事项以 [`UI_DESIGN_SPEC.md`](./UI_DESIGN_SPEC.md) 为准。

本项目保留一组本地实现的 Bootstrap 兼容 grid、flex、spacing 和少量组件工具类（类名暂不变，定义在 `src/styles/utilities.css`）；运行时不再加载 Bootstrap CSS。组件的视觉规则、交互状态、圆角和控件命中区使用 `src/styles/theme.css` 的设计令牌与 `src/styles/primitives.css` 的基础原语。圆角统一使用 `--radius-xs`、`--radius-sm`、`--radius-md`、`--radius-full` 四档；旧 `--border-radius-*` 只作为兼容别名保留。

## 实现入口

- [`theme.css`](../../src/styles/theme.css)：令牌具体值与命中区响应式切换；尺寸和布局规则见 [设计规范 §1.3 / §9](./UI_DESIGN_SPEC.md#9-响应式)，不在本文复制数值表。
- [`primitives.css`](../../src/styles/primitives.css)：按钮基础行为、禁用态、忙碌态及操作组间距。
- [`index.css`](../../src/index.css) 与 [`inputModality.js`](../../src/utils/inputModality.js)：全局键盘焦点策略，组件不要各自声明焦点环，例外见 [设计规范 §12.4](./UI_DESIGN_SPEC.md#124-焦点环策略)。
- [`responsive.mjs`](../../src/config/responsive.mjs)：播放器视口边界、导航边界及独立设备阈值；JS 与命名 CSS 媒体条件必须同步。

图标的 `size` 控制视觉大小，`--control-hit-size` 控制命中区；文字按钮使用 `--button-min-height`。不要通过放大图标满足触控尺寸。

页面反馈复用 `PageStatus`，区分首次使用、加载、无结果和失败，并提供对应操作。可读内容、歌词译文和时间戳使用主/次文字色，不叠加降低对比度的 opacity 或渐隐遮罩；完整对比度约束见设计规范 §12.3。

## 原语

| 原语                                            | 用途                                                     |
| ----------------------------------------------- | -------------------------------------------------------- |
| `.ui-icon-button`                               | 无文字图标操作，统一命中区与禁用态（焦点由全局策略提供） |
| `.ui-icon-button--play`                         | 播放器主播放按钮的较大命中区                             |
| `.ui-button`                                    | 带文字的通用按钮基础行为                                 |
| `.ui-button--primary` / `.ui-button--secondary` | 主操作和次级操作外观                                     |
| `.ui-text-button`                               | 搜索清空等轻量文字操作，同时保留可触控命中区             |
| `.ui-action-group`                              | 同一操作组的统一间距                                     |

现有按钮可能使用原语，也可能只引用共享令牌，触及调用方时检查其实际类名和状态行为。`minimal-action-btn`、`control-button` 等旧类仍保留，用于兼容现有页面；后续触及这些组件时应逐步改为原语，避免继续增加新的内联按钮样式。

## 维护边界

1. 兼容层只承接 Reboot、布局/间距和现有 JSX 所需的少量基础类；新组件的视觉、焦点和命中区契约归组件样式与原语所有。
2. 新增颜色、间距、圆角或交互尺寸时先补充 `theme.css` 令牌，再在原语或组件样式中引用。
3. 触控尺寸变化需要检查播放器底部布局、操作组换行和窄屏安全区；不能只看桌面截图。
4. 导航壳、Header 和 `lg` 工具类共用导航边界；播放器与页面专用媒体条件按各自契约保留。收敛历史内联样式或媒体查询时，同步检查真实窄屏布局。
