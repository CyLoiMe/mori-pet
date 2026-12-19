# Docker 部署指南

本仓库提供多阶段构建的 Docker 镜像：`node:22-alpine` 中执行 `npm run build`，再由 `nginx:1.27-alpine` 托管 `dist/` 静态资源，并内置可选的 `__enter` 访问口令机制。

## 文件说明

| 文件 | 作用 |
|---|---|
| `Dockerfile` | 多阶段构建：Node 22 构建 → Nginx 1.27 托管 |
| `docker/nginx.conf` | SPA fallback、缓存策略、安全响应头、`/healthz`、接入 `__enter` 配置 |
| `docker/99-mori-enter.sh` | 容器启动时根据 `ENTER_TOKEN` 生成 nginx 访问限制配置 |
| `docker-compose.yml` | 本机 / 服务器一键启动配置 |
| `.dockerignore` | 排除私有笔记、文档、依赖与构建产物 |
| `.github/workflows/docker.yml` | 自动构建并推送 GHCR，可选导出离线镜像包 |

## 快速开始（本地构建）

```bash
docker compose up -d --build
```

默认监听 `http://localhost:8080`。停止服务：

```bash
docker compose down
```

不配置 `ENTER_TOKEN` 时行为与普通静态站点一致，任何人都可以访问。

## 启用 __enter 访问限制

在项目根目录创建 `.env`（已被 `.gitignore` 忽略，不要提交）：

```dotenv
MORI_PET_PORT=8080
ENTER_TOKEN=请替换为足够长的随机口令
ENTER_TTL_DAYS=30
```

然后重新启动：

```bash
docker compose up -d --build
```

首次访问：

```text
http://<主机>:8080/?__enter=<ENTER_TOKEN>
```

流程如下：

1. 口令正确时返回 `302`，跳转到去掉 `__enter` 参数的干净 URL。
2. 同时写入名为 `mori_enter` 的 `HttpOnly; SameSite=Lax` Cookie；Cookie 中保存的是口令的 SHA-256 派生值，不是原始口令。
3. Cookie 有效期由 `ENTER_TTL_DAYS` 控制（默认 30 天，非法或非正数回落为 30）。
4. 没有有效 Cookie 的请求返回 `403` 页面；任何路径都不会泄露应用内容。
5. `/healthz` 始终免鉴权，供容器健康检查使用。
6. 更换 `ENTER_TOKEN` 后，所有已签发的旧 Cookie 立即失效。

> 首次访问的 URL 会短暂包含口令，可能留在浏览器历史或反向代理访问日志中。请使用 HTTPS，并配置 `ENTER_TTL_DAYS` 合理的有效期；如需让所有设备重新登录，直接更换 `ENTER_TOKEN` 即可。

## 配置项

| 环境变量 | 默认值 | 说明 |
|---|---|---|
| `MORI_PET_PORT` | `8080` | 宿主机映射端口（仅 `docker-compose.yml` 使用） |
| `ENTER_TOKEN` | 空 | 访问口令；留空表示关闭访问限制 |
| `ENTER_TTL_DAYS` | `30` | 口令 Cookie 有效天数 |

## 使用 GitHub Actions 自动构建

`.github/workflows/docker.yml` 在以下情况运行：

- 推送到 `main` 分支
- 推送 `v*` 标签
- 在 Actions 页面手动触发 `workflow_dispatch`

workflow 使用仓库自带的 `GITHUB_TOKEN` 登录 GHCR，无需额外 secret（需要仓库 Actions 权限允许 `packages: write`，已写入 workflow 的 `permissions`）。

镜像地址：

```text
ghcr.io/cyloime/mori-pet
```

镜像标签：

| 触发 | 标签 |
|---|---|
| `main` 分支 | `latest`，以及分支名、短 SHA |
| `v*` 标签 | `latest`（默认分支构建时）、semver 版本号、短 SHA |
| 其他触发 | 分支名 / 短 SHA |

### 从 GHCR 拉取部署

GHCR 包默认可能是私有的，拉取前先登录（把用户名和 token 换成自己的）：

```bash
docker login ghcr.io -u <GitHub 用户名> -p <Personal Access Token>
```

也可以在 GitHub 仓库的 Packages 设置中把该包改为公开，之后无需登录：

```bash
docker pull ghcr.io/cyloime/mori-pet:latest
docker tag ghcr.io/cyloime/mori-pet:latest mori-pet-zh:latest
docker compose up -d --no-build --force-recreate
```

若不想修改本地 tag，也可以把 `docker-compose.yml` 中的 `image` 改为 GHCR 地址，并删除 `build` 段，然后直接 `docker compose up -d`。

## 离线部署（导出镜像 tar.gz）

在 GitHub Actions 页面手动运行 `docker` workflow，勾选 `export_tar`：

1. 构建完成后会生成 artifact `mori-pet-docker-image`，包含 `mori-pet-zh.tar.gz`（保留 7 天）。
2. 下载并传到目标服务器。
3. 加载并启动：

```bash
docker load -i mori-pet-zh.tar.gz
docker compose up -d --no-build
```

服务器上仍需放置 `docker-compose.yml`（以及可选的 `.env`）。

## 反向代理与 HTTPS

容器内 Nginx 只监听 HTTP 80 端口；建议由 Caddy、Traefik 或外层 Nginx 终止 TLS，并转发到宿主机的 `${MORI_PET_PORT:-8080}`。

- PWA 安装与 Service Worker 需要 HTTPS。
- 反向代理需传递 `X-Forwarded-Proto: https`（或直接建立 HTTPS 连接），这样 `mori_enter` Cookie 会自动带上 `Secure` 标记。
- 若反向代理重写了路径或参数，确保 `__enter` 查询参数和 Cookie 原样透传。

## 健康检查

容器内置健康检查，每 30 秒访问：

```text
GET /healthz
```

返回 `200` 和纯文本 `ok`。该端点不受 `__enter` 限制，便于 Docker、负载均衡或监控探活。

手动检查：

```bash
docker inspect -f '{{.State.Health.Status}}' mori-pet
curl -i http://127.0.0.1:8080/healthz
```

## 数据与持久化

游戏没有后端，存档只保存在浏览器 `localStorage`（键 `pocket-worlds-save-v1`）：

- 容器本身无状态，不需要挂载数据卷。
- 重建、升级或删除容器不会影响玩家浏览器里的存档。
- 需要迁移存档时，让玩家在游戏内使用 **Pocket Vault** 导出 / 恢复 JSON 备份。

## 安全设计

- 最终镜像根文件系统只读（`read_only: true`），仅 `/var/cache/nginx`、`/var/run`、`/tmp` 使用受限 tmpfs。
- 启用 `no-new-privileges`。
- 响应头包含 `X-Content-Type-Options`、`X-Frame-Options`、`Referrer-Policy`。
- 拒绝访问点文件（`.git` 等不会进入镜像，`.dockerignore` 已排除）。
- `__enter` 口令只用于生成哈希 Cookie 和 nginx `map` 匹配；它是轻量级访问门槛，不是完整的账号系统，请配合 HTTPS 和足够强的随机口令使用。

## 常见问题

- **访问返回 403**：说明已启用 `ENTER_TOKEN`，请使用 `/?__enter=<口令>` 首次访问；成功后后续请求依靠 Cookie。
- **口令正确仍 403**：检查 URL 中参数名是否为 `__enter`，以及口令是否与容器环境变量完全一致（注意空格、引号）。
- **页面是旧版本**：`index.html`、`sw.js`、manifest 已设置为 `no-cache`，`assets/` 为长缓存；服务端更新后强制刷新或重新安装 PWA 即可。
- **端口被占用**：修改 `.env` 中的 `MORI_PET_PORT`。
- **健康状态一直是 `starting`**：等待几秒后再次查看 `docker inspect`；`/healthz` 不受口令限制，可直接 `curl` 验证。
- **需要多架构镜像**：workflow 当前只构建 `linux/amd64`；需要 `linux/arm64` 等平台时，可在本地执行 `docker compose build`（基础镜像支持多架构）或调整 workflow 的 `platforms`。
