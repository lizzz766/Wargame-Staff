# 参与《兵棋参谋》

[玩家指南](docs/gameplay.md) · [剧本制作指南](docs/scenario-authoring.md) · [发布记录](CHANGELOG.md) · [作品许可](ASSETS.md)

## 我想贡献一个剧本

1. 从[《雾渡来电》](docs/scenarios/fog-ferry.json)或工坊生成的 v2 场景开始。用「导入导出与剧本库」校验、试玩，导出后再用新会话导入一次。
2. 将工坊导出的 JSON 改成简短、能区分作品的文件名，放到 `docs/scenarios/`。例如 `river-station.json`。保留原始作品的署名和许可，另写一段简介说明胜负目标、架空设定和资料出处。
3. 在 PR 中说明首回合有哪些选择、用什么种子和模式测过、两个预案会在哪里分岔。如果只是线性剧本，说明你希望玩家面临的取舍。
4. 欢迎注明史料之间的分歧和为了玩法做的改编。请自己绘制地图并撰写说明，避免直接搬用出版物的插图、扫描件和长段原文。

工坊示例由玩家自行导入。若希望做成内置战役，先讨论需要哪些专用规则。新增内置战役需同时检查 [catalog.ts](src/lib/game/campaigns/catalog.ts) 的战役列表和 [index.ts](src/lib/game/campaigns/index.ts) 的模块注册。

## 我遇到了问题

请在 Issue 中给出版本、浏览器、剧本、模式、回合、已知种子、部署变化以及复现步骤。尽量把实际结果和预期结果分开写。下面是一个便于复现的例子。

> v2.8.0，Chrome，参谋作业，默认部署。第一课点 2 营 → 搜索敌情 → 发出。第二回合没有收到指导官的课目判语。预期能在「电报档案」中找到第一课结果。

战斗争议请附战后复盘中的地点、交战类型、战力比、骰点和修正。通信问题请写明记录时间、收到时间及回执状态。

**请勿公开上传未经检查的存档。** 里面可能有个人日记、地图批注和未公开的战况。掩去截图里的私人信息。涉及漏洞或凭据的问题请参阅[安全报告说明](SECURITY.md)。

## 本地开发

使用 Node.js 22.13 或更新的 22.x 版本。在仓库根目录执行以下命令。

```sh
npm ci
npm run dev -- --host 127.0.0.1
```

打开 [本机游戏](http://127.0.0.1:8080)。修改前先读相关代码和测试。

| 想改什么 | 从哪里开始 |
| --- | --- |
| 首页、配置和指挥室 | [App.tsx](src/components/game/App.tsx)、[game-store.ts](src/store/game-store.ts) |
| 战役与敌军行动 | [战役目录](src/lib/game/campaigns/)、[预案](src/lib/game/campaign-plan.ts)、[预案执行](src/lib/game/plan-runner.ts) |
| 结算、地图移动与交战 | [umpire.ts](src/lib/game/umpire.ts)、[graph.ts](src/lib/game/graph.ts)、[combat.ts](src/lib/game/combat.ts) |
| 报告和迷雾 | [玩家视图](src/lib/game/commander-view.ts)、[对手视图](src/lib/game/opponent-view.ts) |
| 存档、工坊与示例 | [save.ts](src/lib/game/save.ts)、[workshop.ts](src/lib/game/workshop.ts)、[示例目录](docs/scenarios/) |

### 提交前验证

```sh
npm run typecheck
npm run lint
npm test
npm run build
```

[引擎回归](tests/engine.mjs)涵盖内置战役、教学判语、固定种子、旧档和工坊示例。修改规则时，为预期行为补一个能复现的测试。保持随机数来源可复现，检查相同部署、种子与命令能否得到相同结果。

[浏览器回归](tests/browser.mjs)使用独立安装的 Playwright 和 Chromium。先关闭占用 8080 的开发服务器。以下是本地复测步骤，CI 的隔离安装方式见 [verify.yml](.github/workflows/verify.yml)。

```sh
npm install --no-save --package-lock=false --ignore-scripts playwright@1.56.1
npx playwright install chromium
```

在第一个终端运行已构建的服务。PowerShell 下使用以下命令。

```powershell
$env:HOST = "127.0.0.1"
$env:PORT = "8080"
node .output/server/index.mjs
```

在 Bash 下可直接运行 `HOST=127.0.0.1 PORT=8080 node .output/server/index.mjs`。然后在第二个终端执行 `node tests/browser.mjs`。脚本禁用 Service Worker，以便检查当前构建。涉及离线缓存时，请另开普通浏览器会话，完整加载一次后断网刷新。

### 提交 PR

- 一次围绕一个问题，附上验证结果和已知限制。界面变化请附桌面或窄屏实拍图。
- 普通战役的参谋建议只能读取当时可见的信息。教学指导官有专用判语，不能用来给其他战役揭示隐藏状态。
- 改动存档或工坊字段时检查旧档读取、JSON 往返和 ID 稳定性。修改依赖时同步锁文件和[第三方声明](THIRD_PARTY_NOTICES.md)。
- 确认有权贡献提交的内容。程序贡献适用 [MIT](LICENSE)，原创剧本、文档、截图与项目原创美术适用 [CC BY 4.0](ASSETS.md)。附带不同授权材料时请明确列出来源、许可和变更。
- 提交前检查差异和提交邮箱。请勿提交本地配置、令牌、工作空间导出包、私人存档或构建目录。
