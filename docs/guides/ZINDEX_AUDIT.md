# OTONEI Z-Index 层级审计

最近源码复核：2026-10-27（手工清单，不代表浏览器叠层验收）。

本清单记录组件层的语义令牌与已知启动例外；具体值以 [`theme.css`](../../src/styles/theme.css) 为准，引用位置随代码变化需复核。启动阶段保留的硬编码是 `index.html` 首屏 Loading 的 `9999`：它执行在 CSS 变量加载之前，属于启动阶段例外。

## 1. 令牌表

| 变量名                              |    数值 | 主要引用                       | 用途               |
| :---------------------------------- | ------: | :----------------------------- | :----------------- |
| `--z-index-negative`                |    `-1` | `Navigation.mobile.css`        | 底部导航装饰伪元素 |
| `--z-index-base`                    |     `1` | 移动导航、播放器、账号输入图标 | 基础叠层           |
| `--z-index-above`                   |    `10` | 播放器控件、进度条、迷你播放器 | 基础交互元素       |
| `--z-index-interaction`             |   `100` | 播放器关闭歌词按钮             | 组件内交互反馈     |
| `--z-index-sidebar`                 |   `100` | `App.css` 侧边栏               | 桌面侧边栏         |
| `--z-index-player-base`             |  `1000` | 播放器基础容器                 | 播放器收起态       |
| `--z-index-navbar`                  |  `1020` | 桌面导航、两套 Header          | 顶部导航           |
| `--z-index-fixed-bottom`            |  `1030` | `index.css` `.fixed-bottom`    | 固定底部元素兼容层 |
| `--z-index-suggestions`             |  `1100` | 桌面 / 移动搜索联想框          | 搜索浮层           |
| `--z-index-mobile-nav`              |  `1050` | 移动底部导航                   | 移动导航           |
| `--z-index-player-backdrop`         |  `9000` | 播放器背景                     | 全屏播放遮罩       |
| `--z-index-player-expanded`         |  `9500` | 播放器展开视图                 | 展开态容器         |
| `--z-index-overlay`                 |  `9999` | 旋转提示、开发调试层           | 通用覆盖层         |
| `--z-index-player-force`            | `10000` | 展开播放器强制层               | 播放器最高层       |
| `--z-index-modal`                   | `10010` | 模态遮罩                       | 高于播放器的模态层 |
| `--z-index-modal-content`           | `10011` | 模态内容                       | 遮罩上方一层       |
| `--z-index-notification`            | `11000` | 更新通知、安装提示             | 全局通知           |
| `--z-index-mobile-expanded-base`    | `20000` | 移动全屏播放器                 | 移动全屏基础层     |
| `--z-index-mobile-expanded-content` | `20001` | 移动全屏播放器                 | 移动全屏内容层     |
| `--z-index-mobile-expanded-info`    | `20003` | 移动全屏播放器                 | 移动全屏信息层     |
| `--z-index-mobile-expanded-top`     | `20005` | 移动全屏播放器                 | 移动全屏顶部控件   |
| `--z-index-guidance`                | `20010` | 上下文提示、帮助兼容模态层     | 全局使用引导       |

上下文提示通过 body portal 显示，层级高于移动全屏控件（`20005`）。提示层、轮廓和文字不拦截指针，只有关闭按钮接收指针；模态打开时提示暂停。接受少量提示文字与短暂通知重叠的可能，避免全屏播放器遮住提示。通知不作为放置障碍。

帮助弹窗优先使用原生 dialog 顶层；能力不足时使用 body portal 中的独立 backdrop 元素承载兼容弹窗，使用 `--z-index-guidance`，关闭后移除遮罩并恢复焦点及背景交互。

移动端全屏播放器使用 `20000` 系列令牌：`--z-index-mobile-expanded-base`、`--z-index-mobile-expanded-content`、`--z-index-mobile-expanded-info`、`--z-index-mobile-expanded-top`。它们只负责展开播放器内部的固定层级。

## 2. 主要覆盖范围

播放器、导航、搜索联想、账号输入图标、通知、PWA 提示和模态层使用语义令牌。此表是主要调用方的手工索引，不保证自动覆盖所有引用，也不能检测父级 stacking context、原生 dialog 顶层或运行时覆盖问题。

## 3. 维护规则

1. 新组件禁止直接写 `z-index: <number>` 或 JSX 内联数字；先在 `theme.css` 增加语义令牌，再在本文登记。
2. 选择令牌按语义和叠层关系，不只看数字大小。
3. 如果需要 `99999` 才能覆盖另一个元素，应先检查父级 stacking context，而不是继续抬高数值。
4. `.mobile-tab-item::after` 的负层级仍是设计选择：它是激活态背景装饰，不承担内容交互。

## 4. 复核口径

手工复核应搜索 `src/` 下 CSS、JS/JSX、TS/TSX 的 `z-index` / `zIndex` 声明，并对照 `theme.css` 的 `--z-index-*` 定义与引用。CSS 门禁 `pnpm run lint:css` 只解析 CSS，不证明 JSX 内联值或叠层关系完整合规。`index.html` 首屏内联样式单独作为启动阶段例外。
