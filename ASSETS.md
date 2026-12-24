# 作品来源与许可

《兵棋参谋》由项目贡献者独立开发。创作灵感来自 bilibili UP 主[苏北寒士](https://space.bilibili.com/93226085)的作品，以及[《无线电指挥官》（Radio Commander）](https://radiocommander.net/)等游戏。本项目与《无线电指挥官》的开发商、发行商没有隶属或授权关系。

## 两种许可如何区分

| 对象 | 使用范围 |
| --- | --- |
| 程序、测试、配置及文档中的代码示例 | [MIT](LICENSE)。发布副本或实质性部分时保留版权和许可声明。 |
| 项目贡献者创作的剧本、对白、地图编排、说明文字、游戏实拍截图、分享封面及应用图标设计 | [知识共享署名 4.0 国际许可协议（CC BY 4.0）](https://creativecommons.org/licenses/by/4.0/deed.zh-hans)，以[法律文本](https://creativecommons.org/licenses/by/4.0/legalcode.zh-hans)为准。允许分享、改编和商用。请注明作者、来源与许可，说明改动。 |
| 引用的史料、他人的标志、第三方组件及其图标 | 保留各自的权利与许可。参见[第三方声明](THIRD_PARTY_NOTICES.md)。 |

一份文件可能同时含有程序和作品。例如，在 `src/lib/game/campaigns/` 中，执行敌我行动的函数、数据结构与判定逻辑适用 MIT。原创简报、来电、事件叙事与有独创性的地图编排适用 CC BY 4.0。[《雾渡来电》](docs/scenarios/fog-ferry.json) 的原创剧本内容也适用 CC BY 4.0。单纯的历史事实、地名和规则思路不因写入本项目而获得额外限制。

改编后可以这样署名，发布时再附上所用版本的来源链接。

> 改编自《兵棋参谋》v2.8.0《雾渡来电》，作者为兵棋参谋项目贡献者，采用 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。本版调整了末班车阶段和北岭道路。

## 图像、声音与文字

| 文件或内容 | 来源及说明 |
| --- | --- |
| [分享封面](public/og.jpg) | Created with Grok。项目作者确认使用 Grok 生成此图，拥有使用输入材料的权利，并同意将封面按 CC BY 4.0 提供。署名可写「《兵棋参谋》项目贡献者 · Created with Grok」，并附上来源与许可链接。 |
| [浏览器图标](public/favicon.svg) 与 [应用图标](public/icon-180.png) | 沿用同一工作空间的「兵」字图标。制图材料包含 Noto Serif SC 字形与矢量路径。图标中项目原创的图形设计按 CC BY 4.0 提供。仓库没有分发字体文件。参见 [Noto Serif SC 许可](https://github.com/google/fonts/blob/main/ofl/notoserifsc/OFL.txt)与 [OFL 图形使用说明](https://openfontlicense.org/ofl-faq/)。 |
| 界面和地图 | 地图由项目的节点、边和 SVG 绘制。字体选用设备可用字体。按钮图形使用 Lucide。截图中的第三方图形仍保留原许可。 |
| [首页](docs/home.png)、[简报](docs/briefing.png)和[游戏截图](docs/screenshots/) | 在独立浏览器会话中操作 v2.8.0 拍摄，使用内置剧本与项目示例剧本。 |
| [电报、命令和战斗音效](src/lib/game/sound.ts) | 由 Web Audio 在本机合成，合成程序适用 MIT。 |
| 历史题材剧本 | 历史背景经游戏化处理。地图比例、编制、对话和数值服务于玩法。淞沪剧本的参考资料见[开发记录](docs/v2.1-shanghai.md)。链接仅供查阅，相关站点的文字和图像不随本项目授权。 |

生成内容的使用与署名参考 [Grok 消费者条款](https://x.ai/legal/terms-of-service)、[常见问题](https://x.ai/legal/faq)及[品牌指南](https://x.ai/legal/brand-guidelines)。项目使用的 AI 工具不会在玩家运行游戏时接收指令或存档。

玩家创作的私人剧本与存档由玩家自行管理。导入本地工坊不会把作品提交给项目。希望贡献剧本时，请按照[贡献指南](CONTRIBUTING.md)注明来源与授权。
