# 兵棋参谋 · Wargame Staff

**你收到一封电报。守军说渡口还在，但落款是昨天。**

你可以派人搜索，花一次无线电配额向守军追问，或者趁天黑把预备队送过去。等回电的这段时间里，部队还在执行上一道命令。

《兵棋参谋》是一款中文单人回合制网页兵棋。游戏包含 18 个内置剧本、三章架空生涯和剧本工坊。对手在本机按规则行动，无需账号或 API Key。

[开始第一局](docs/gameplay.md) · [制作剧本](docs/scenario-authoring.md) · [本地部署](DEPLOY.md) · [参与贡献](CONTRIBUTING.md) · [v2.8.0 更新](CHANGELOG.md) · [English](README.en.md)

![淞沪全会战第一回合，87师拟攻击公大，88师拟向虹口开进。中间是情况图，右侧列出战役阶段与增援计划。](docs/screenshots/command.png)

*淞沪 · 全会战，八月十三日。两道命令还在草稿里，蓝色箭头表示你希望部队前往的方向。*

## 在本机开局

安装 Node.js 22（建议 22.13 或更高的 22.x 版本）。下载并解压源码，进入包含 `package.json` 的目录，运行以下命令。

```sh
npm ci
npm run dev -- --host 127.0.0.1
```

打开 [http://127.0.0.1:8080](http://127.0.0.1:8080)。第一次玩，滚到首页的 **入门 → 参谋作业**，点「进入兵力配置」，沿用默认部署，点「开设司令部」。第一课选 **2 营 → 搜索敌情 → 发出本日命令 → 发出**，看看公路口多了什么。

| 想体验什么 | 推荐入口 |
| --- | --- |
| 用三课学会搜索、设伏和切断交通 | [参谋作业](docs/gameplay.md) |
| 在通信中断前给各部留下命令 | 首页「进入豫中」 |
| 管理增援和五个阶段的任务 | 抗战 → [淞沪 · 全会战](docs/briefing.png) |
| 用同一张地图比较两个敌军预案 | 在工坊[导入《雾渡来电》](docs/scenario-authoring.md) |

[首页截图](docs/home.png) · [Node、Docker 与 Vercel 部署](DEPLOY.md)

## 下令时，你知道多少？

- **先看时间。** 一封刚到的电报可能写于两天前。报告图保留收到的消息，判断图留给你标记可疑方向。下令前可以把两张图叠在一起。
- **给命令留出时间。** 电台延迟、道路泥泞、接敌和友军占道都可能改变行程。不改令时，部队会继续执行已收到的任务。
- **战后再核对。** 在「决策前回放」中拖动日期，左右两张图会停在同一次发令之前。对照当时的电报、日记和[交战记录](docs/screenshots/combat.png)，找出判断从哪一步开始偏离。

![雾渡来电第三回合的决策前回放。左图是收到的报告，右图显示灰方先队已经抵达芦苇荡。](docs/screenshots/replay.png)

*《雾渡来电》第三回合。左图石堤附近还有问号，右图显示灰方先队已经绕到了芦苇荡。*

## 自己写一场战役

[《雾渡来电》](docs/scenarios/fog-ferry.json) 是一个可以直接粘贴进工坊的六回合剧本。试试把北岭到旧窑的慢速小径改成公路，再把通行成本从 2 调到 1。等第三回合北岭队到场后，比较它沿两种道路走到旧窑需要多久。编辑和试玩都在浏览器里完成。

[查看工坊截图](docs/screenshots/workshop.png) · [字段说明与常见错误](docs/scenario-authoring.md) · [提交新剧本](CONTRIBUTING.md)

## 存档与隐私

自动存档、三个备份位、个人日记和剧本库保存在当前站点的浏览器存储中。开始新局前请先备份。更换设备、端口、域名或清除站点数据前，先在「本地存档室」导出 JSON。分享存档会同时分享日记、地图标记和隐藏战况。

首次联网访问生产站点后，浏览器可通过 Service Worker 缓存游戏资源。离线使用需要浏览器支持，且缓存仍在。详见[离线与存档说明](docs/gameplay.md)。

## 致谢

特别感谢 bilibili UP 主 [**苏北寒士**](https://space.bilibili.com/93226085)，以及[《无线电指挥官》（Radio Commander）](https://radiocommander.net/)等游戏的创作者。你们的作品为《兵棋参谋》带来了灵感。

《兵棋参谋》是独立的非官方作品。历史事件经游戏化处理，地图、编制与数值仅供推演。

## 开发与许可

界面使用 React、TypeScript 和 Zustand。游戏规则在 [src/lib/game](src/lib/game/)，历史战役与教学脚本在 [campaigns](src/lib/game/campaigns/)。站点由 TanStack Start 与 Nitro 提供页面和静态资源。[贡献指南](CONTRIBUTING.md)列出了测试入口和改动注意事项。

代码采用 [MIT](LICENSE)，项目原创剧本、文档、实拍截图、分享封面及应用图标设计采用 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.zh-hans)。字形和第三方图标的许可范围见[作品来源](ASSETS.md)与[第三方声明](THIRD_PARTY_NOTICES.md)。

Created with Grok
