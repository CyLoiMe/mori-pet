#!/usr/bin/env bash
# 更新已部署的 mori-pet Docker 实例。
#
# 默认行为：从 GHCR 拉取最新镜像 -> 打本地 tag -> 重建容器 -> 健康检查。
# CI（.github/workflows/docker.yml）会在 main 分支推送后自动发布镜像。
#
# 用法：
#   ./update.sh              # 拉取最新镜像并重启
#   ./update.sh --local      # 不拉取，直接用本地已有镜像重建容器
#   ./update.sh --prune      # 更新成功后清理悬空镜像
#   ./update.sh --image <ref> # 指定要拉取的镜像地址
#
# 环境变量：
#   MORI_PET_IMAGE      镜像地址，默认 ghcr.io/cyloime/mori-pet:latest
#   MORI_PET_LOCAL_TAG  本地镜像 tag，默认 mori-pet-zh:latest
#   MORI_PET_CONTAINER  容器名，默认 mori-pet
#   MORI_PET_PORT       宿主机端口，默认 8090（也可在 .env 中配置）
#
# 私有镜像需要先登录：
#   docker login ghcr.io -u <GitHub 用户名> -p <Personal Access Token>

set -euo pipefail

IMAGE="${MORI_PET_IMAGE:-ghcr.io/cyloime/mori-pet:latest}"
LOCAL_TAG="${MORI_PET_LOCAL_TAG:-mori-pet-zh:latest}"
CONTAINER="${MORI_PET_CONTAINER:-mori-pet}"

PULL=1
PRUNE=0

usage() {
  awk 'NR > 1 && /^#/ { sub(/^# ?/, ""); print; next } NR > 1 { exit }' "${BASH_SOURCE[0]}"
}

while [ $# -gt 0 ]; do
  case "$1" in
    --local) PULL=0 ;;
    --prune) PRUNE=1 ;;
    --image)
      shift
      [ $# -gt 0 ] || { echo "--image 需要一个参数" >&2; exit 1; }
      IMAGE="$1"
      ;;
    -h|--help) usage; exit 0 ;;
    *)
      echo "未知参数：$1" >&2
      usage >&2
      exit 1
      ;;
  esac
  shift
done

command -v docker >/dev/null 2>&1 || {
  echo "未找到 docker 命令。" >&2
  exit 1
}

if docker compose version >/dev/null 2>&1; then
  DC=(docker compose)
elif command -v docker-compose >/dev/null 2>&1; then
  DC=(docker-compose)
else
  echo "未找到 docker compose / docker-compose。" >&2
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if [ -f "$SCRIPT_DIR/docker-compose.yml" ]; then
  ROOT="$SCRIPT_DIR"
elif [ -f "./docker-compose.yml" ]; then
  ROOT="$(pwd)"
else
  echo "未找到 docker-compose.yml（应在脚本所在目录或当前目录）。" >&2
  exit 1
fi
cd "$ROOT"

if [ "$PULL" = 1 ]; then
  echo "==> 拉取镜像：$IMAGE"
  if ! docker pull "$IMAGE"; then
    echo "拉取失败。若镜像为私有，请先执行：" >&2
    echo "  docker login ghcr.io -u <GitHub 用户名> -p <Personal Access Token>" >&2
    exit 1
  fi
  docker tag "$IMAGE" "$LOCAL_TAG"
else
  echo "==> 使用本地镜像：$LOCAL_TAG"
  docker image inspect "$LOCAL_TAG" >/dev/null 2>&1 || {
    echo "本地不存在镜像 $LOCAL_TAG，请先不带 --local 运行一次。" >&2
    exit 1
  }
fi

prev_image="$(docker inspect -f '{{.Image}}' "$CONTAINER" 2>/dev/null || true)"

echo "==> 重建容器"
"${DC[@]}" up -d --no-build --force-recreate

echo "==> 等待健康检查"
status=""
for _ in $(seq 1 30); do
  status="$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$CONTAINER" 2>/dev/null || true)"
  case "$status" in
    healthy|none) break ;;
  esac
  sleep 2
done

port="${MORI_PET_PORT:-}"
if [ -z "$port" ] && [ -f "$ROOT/.env" ]; then
  port="$(grep -E '^MORI_PET_PORT=' "$ROOT/.env" | tail -n1 | cut -d= -f2- | tr -d '"' | tr -d "'")"
fi
port="${port:-8090}"

if command -v curl >/dev/null 2>&1; then
  code="$(curl -fsS -o /dev/null -w '%{http_code}' "http://127.0.0.1:${port}/healthz" || true)"
  echo "==> /healthz 返回：${code:-请求失败}"
fi

if [ "$status" != "healthy" ] && [ "$status" != "none" ]; then
  echo "!! 容器健康检查未通过：${status}" >&2
  "${DC[@]}" logs --tail=50 "$CONTAINER" || true
  if [ -n "$prev_image" ]; then
    echo >&2
    echo "可回滚到更新前的镜像：" >&2
    echo "  docker tag ${prev_image} ${LOCAL_TAG}" >&2
    echo "  ${DC[*]} up -d --no-build --force-recreate" >&2
  fi
  exit 1
fi

if [ "$PRUNE" = 1 ]; then
  echo "==> 清理悬空镜像"
  docker image prune -f
fi

echo "==> 更新完成：http://127.0.0.1:${port}/"
