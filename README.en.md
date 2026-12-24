# 兵棋参谋 · Wargame Staff

[中文](README.md) · [Player guide](docs/gameplay.md) · [Scenario workshop](docs/scenario-authoring.md) · [Contributing](CONTRIBUTING.md)

A telegram says the ferry is secure. It arrived this morning, but the officer signed it yesterday. Do you send a patrol, ask for a fresh report, or commit your reserve?

**兵棋参谋** is a single-player, turn-based browser wargame with a Chinese interface. It includes 18 built-in scenarios, a three-chapter fictional career and a local scenario editor. The opponent runs locally. No account or API key is required.

![Two orders drafted on the Shanghai campaign map before transmission](docs/screenshots/command.png)

## Play locally

Use Node.js 22.13 or a later 22.x release. From the project root, run the following commands.

```sh
npm ci
npm run dev -- --host 127.0.0.1
```

Open [the game](http://127.0.0.1:8080). Scroll to **入门 → 参谋作业** for the tutorial. Keep the default deployment, then choose **进入兵力配置 → 开设司令部**. Select **2营** and **搜索敌情** to scout the crossroads. Choose **发出本日命令 → 发出** to send the order.

Reports can arrive late. Units keep following the orders they have received. After a campaign, compare the reports you saw with the actual positions at the moment you issued each order.

![The same turn seen from the commander's desk and from the complete game state](docs/screenshots/replay.png)

## Try a custom scenario

Copy the full text of [Fog at the Ferry](docs/scenarios/fog-ferry.json). Open **剧本工坊 · 架空沙盒 → 导入导出与剧本库**. Paste the JSON into the import box, choose **导入编辑**, then **试玩**. Back up any progress first. The browser stores saves, notes and scenarios locally. Save exports can contain personal notes and hidden game state.

See the [deployment guide](DEPLOY.md) for the Node server, Docker and Vercel. The [v2.8.0 changelog](CHANGELOG.md) and detailed guides are in Chinese.

## Acknowledgments

Special thanks to Bilibili creator [**苏北寒士**](https://space.bilibili.com/93226085) and the creators of [Radio Commander (无线电指挥官)](https://radiocommander.net/) and other games. Your work inspired *Wargame Staff*.

*Wargame Staff* is an independent, unofficial project. Historical scenarios use abstract maps, fictional dispatches and game-specific values.

## Licenses

Project code is available under the [MIT License](LICENSE). Original scenario writing, documentation, gameplay screenshots, the share card and the project’s app icon designs are available under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). See [asset credits](ASSETS.md) and [third-party notices](THIRD_PARTY_NOTICES.md) for details.

Created with Grok
