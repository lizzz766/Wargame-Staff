# 第三方组件和声明

应用在[制作与授权](public/credits.txt)中指向[第三方许可全文](public/third-party-licenses.txt)。分发网页或服务器构建时，请保留这两份文件及相关组件自带的声明。

| 用途 | 主要组件 | 许可 |
| --- | --- | --- |
| 界面和状态 | React、React DOM、Zustand、Radix UI | MIT |
| 路由和服务端渲染 | TanStack Router、TanStack Start、Nitro、h3、srvx | MIT |
| 样式 | Tailwind CSS、tailwind-merge、tw-animate-css、clsx | MIT |
| 样式变体 | class-variance-authority | Apache-2.0 |
| 界面图标 | [Lucide](https://lucide.dev/license)、[Feather](https://github.com/feathericons/feather/blob/main/LICENSE) | ISC、MIT |

v2.8.0 的声明文件按[依赖锁文件](package-lock.json)收集常规非可选生产依赖及 Nitro 服务端相关组件，包含部分构建工具。相同许可正文合并列名，保留包版本和各自的版权行。清单中也有仅用于构建的组件，例如 [Lightning CSS](https://github.com/parcel-bundler/lightningcss)（MPL-2.0）。该清单不等同于浏览器实际加载的模块列表，也没有穷举所有平台可选包或开发工具。

许可正文来自相应安装包。另补充了 [react-remove-scroll-bar 的上游 MIT 声明](https://github.com/theKashey/react-remove-scroll-bar/blob/master/LICENSE)和 Feather 声明。更新依赖时请比对锁文件、实际构建产物及包内的 LICENSE、NOTICE 文件，更新随包分发的声明。若另行分发依赖源码、平台二进制或完整开发环境，还需核对这些文件各自的许可。

剧本、字形和图像来源见[作品来源与许可](ASSETS.md)。
