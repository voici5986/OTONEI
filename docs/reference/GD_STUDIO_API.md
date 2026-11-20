# GD Studio's Online Music Platform API

> 上游参考快照（原文标注更新日期：2026-09-16），不是当前服务状态证明。来源：[GD 音乐台](https://music.gdstudio.xyz/)。本版按 2026-11-12 提供的上游文本更新，只核对本地集成，没有探测上游可用性或配额。

## 上游出处与使用约束

To report any unlawful activity or to protect your local authority, please contact us: gdstudio@email.com

Written by GD Studio. License: CC BY-NC 4.0

This platform is for study purposes only. Do NOT use it commercially!

免责声明：本站资源来自网络，仅限本人学习参考，严禁下载、传播或商用，如侵权请与我联系删除。继续使用将视为同意本声明

若使用本站提供的API，请注明出处“GD音乐台(music.gdstudio.xyz)”，尊重作者。使用过程如遇问题可B站私信：GD-Studio

[动态更新] 当前可用音乐源：netease、joox、bilibili

[动态更新] 当前访问频率限制：5分钟内不超50次请求

更新日期：2026-09-16

## OTONEI 集成说明

最近源码复核：2026-10-27；本版仅按上游文本更新快照，未改动源码。

- [`functions/api-v1/[[path]].js`](../../functions/api-v1/[[path]].js) 与 [`musicApiService.js`](../../src/services/musicApiService.js) 允许 `netease`、`kuwo`、`joox`、`bilibili`、`ytmusic`。这是本地支持范围，不保证上游每个源当前可用；上游快照中其他音源或 `_album` 用法不能直接视为代理支持。
- 代理仅接受 `search` / `url` / `pic` / `lyric`，并校验参数白名单、重复参数及必填值。下方为上游接口参考，其默认值和可选参数不替代本地校验规则。
- [`rateLimiter.ts`](../../src/services/rateLimiter.ts) 在单个浏览器 JS 运行实例内共享 5 分钟滑动窗口，名义上限 50，预留 4 个安全额度，实际最多发放 46 个请求名额；超限等待，可取消或超时。刷新页面或其他标签页不会共享这份内存计数。
- 上游把可用音源和「5分钟内不超50次请求」标注为「动态更新」：这是 2026-09-16 快照时上游自述的当前值，不是稳定承诺，也不会自动同步到本项目。浏览器排队与 Functions 软限流都是本项目自行设定的本地节流；上游调整额度或音源时，需重新核对本节与相关源码。
- Functions 按 `CF-Connecting-IP` 在单个实例内做 60 秒 60 次软限流；实例回收或横向扩展都会影响计数。它与浏览器排队是不同层次，均不构成跨用户、跨实例的全局上游配额。
- 需要持久限频的公开部署应在平台配置相应规则，见 [Cloudflare 部署指南](../guides/CLOUDFLARE_DEPLOY.md)。本地限制不能证明实际上游额度或请求一定成功。

## 上游接口快照

以下为 2026-09-16 上游文本中的四类接口，内容与 2026-06-26 快照逐项一致；仓库沿用 Markdown 列表符号 `-` 表示「高级用法」，其余文字照录。

搜索
API：https://music-api.gdstudio.xyz/api.php?types=search&source=[MUSIC SOURCE]&name=[KEYWORD]&count=[PAGE LENGTH]&pages=[PAGE NUM]

source：音乐源。选填，参数值netease（默认）、tencent、kuwo、tidal、qobuz、joox、bilibili、apple、ytmusic、spotify。部分音乐源暂不开放，建议使用稳定音乐源

- 高级用法：在音乐源后加上“_album”，如“netease_album”，可获取专辑中的曲目列表

name：关键字。必填，关键字可以是曲目名、歌手名、专辑名

count：页面长度。选填，一次返回显示多少内容，默认为20条

pages：页码。选填，返回搜索结果第几页，默认为第1页

返回：id（曲目ID，即track_id）、name（歌曲名）、artist（歌手列表）、album（专辑名）、pic_id（专辑图ID）、url_id（URL ID，废弃）、lyric_id（歌词ID）、source（音乐源）

获取歌曲
API：https://music-api.gdstudio.xyz/api.php?types=url&source=[MUSIC SOURCE]&id=[TRACK ID]&br=[128/192/320/740/999]

source：音乐源。选填，参数值netease（默认）、tencent、kuwo、tidal、qobuz、joox、bilibili、apple、ytmusic、spotify。部分音乐源暂不开放，建议使用稳定音乐源

id：曲目ID。必填，即track_id，根据音乐源不同，曲目ID的获取方式各不相同，可通过本站提供的搜索接口获取

br：音质。选填，可选128、192、320、740、999（默认），其中740为16bit无损，999为24bit无损

返回：url（音乐链接）、br（实际返回音质）、size（文件大小，单位为KB）

获取专辑图
API：https://music-api.gdstudio.xyz/api.php?types=pic&source=[MUSIC SOURCE]&id=[PIC ID]&size=[300/500]

source：音乐源。选填，参数值netease（默认）、tencent、kuwo、tidal、qobuz、joox、bilibili、apple、ytmusic、spotify。部分音乐源暂不开放，建议使用稳定音乐源

id：专辑图ID。必填，专辑图ID即pic_id，可通过本站提供的搜索接口获取

size：图片尺寸。选填，可选300（默认）、500，其中300为小图，500为大图，返回的图片不一定是300px或500px

返回：url（专辑图链接）

获取歌词
API：https://music-api.gdstudio.xyz/api.php?types=lyric&source=[MUSIC SOURCE]&id=[LYRIC ID]

source：音乐源。选填，参数值netease（默认）、tencent、kuwo、tidal、qobuz、joox、bilibili、apple、ytmusic、spotify。部分音乐源暂不开放，建议使用稳定音乐源

id：歌词ID。必填，歌词ID即lyric_id（一般与曲目ID相同），可通过本站提供的搜索接口获取

返回：lyric（LRC格式的原语种歌词）、tlyric（LRC格式的中文翻译歌词，不一定会返回值）
