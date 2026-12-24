# 独立部署说明

本项目是 TanStack Start + Nitro 的 SSR 应用。游戏逻辑全部在浏览器端：AI 对手是本地规则
（`src/lib/game/campaigns/*.ai.ts`），存档在 `localStorage`，没有登录、数据库或外部 API 调用。
运行时只需要一个 Node 进程来托管 SSR 页面和静态资源。

## 本地运行

建议使用 Node.js 22.13 或更新的 22.x 版本。项目目录名请避开 `#`，以免构建工具把路径误读成资源片段。

```bash
npm ci
npm run dev -- --host 127.0.0.1
# http://127.0.0.1:8080
```

## 方式一：任意 Node 主机 / VPS

```bash
npm ci
npm run build
HOST=0.0.0.0 PORT=3000 node .output/server/index.mjs
```

Windows PowerShell：

```powershell
npm ci
npm run build
$env:HOST = "127.0.0.1"; $env:PORT = "3000"
node .output/server/index.mjs
```

默认使用 Nitro 的 `node-server` 预设，产物在 `.output/`。可以用环境变量强制指定预设：

```bash
NITRO_PRESET=node-server npm run build
```

生产环境建议放在 Caddy/Nginx 后面提供 HTTPS（Service Worker 离线缓存需要 HTTPS 或 localhost）。
Nginx 反代示例：

```nginx
server {
  listen 443 ssl;
  server_name game.example.com;
  # ssl_certificate ...;
  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-Host $host;
  }
}
```

## 方式二：自己的 Vercel 账号

把仓库推送到自己的 GitHub，在 Vercel 里 Import 即可。Vercel 构建时会设置 `VERCEL=1`，
自动使用 `vercel` 预设；构建命令保持 `npm run build`，项目设置里把 Node.js 版本设为 22。
不需要配置任何环境变量。

## 方式三：Docker

```bash
docker build -t wargame-staff .
docker run --rm -p 127.0.0.1:3000:3000 wargame-staff
```

然后访问 `http://localhost:3000`。

## 注意事项

- 没有数据库/账号：换浏览器或清站点数据会丢存档；跨设备同步需要自行增加后端。
- 游戏不调用任何 AI/外部服务接口。
- 构建产物 `.output/` 面向构建时的操作系统与架构；在 Windows 上构建的产物不要直接搬到
  Linux 服务器，建议在目标机器或容器里重新构建（Docker 方式会在 Linux 容器中构建）。
- 站点按域名根路径部署。部署时保留 `/credits.txt` 和 `/third-party-licenses.txt`，并检查首页「制作与授权」链接。另请查阅[素材的许可范围](ASSETS.md)。
- 浏览器按站点分别存档。更换域名、协议、端口或在 `localhost` 和 `127.0.0.1` 之间切换前，请先备份并导出重要进度。
- 静态资源（图标、manifest、Service Worker）全部同源，不依赖第三方 CDN。
