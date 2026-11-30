#!/bin/bash
# Run on the staging instance over SSM after a deploy passes its health check.
# Removes every image no running container uses, except the current and the
# previous app and migrator images, so a rollback can still start without a pull.
# Usage: prune-images.sh <ecr repo uri> <current tag>
set -euo pipefail
ECR="${1:?usage: prune-images.sh <ecr repo> <tag>}"
TAG="${2:?usage: prune-images.sh <ecr repo> <tag>}"

echo "free disk before:"; df -h /

# The previous app image: the newest app tag on the instance other than this one.
PREV=$(docker images "$ECR" --format '{{.CreatedAt}}\t{{.Tag}}' \
  | awk -F'\t' -v t="$TAG" '$2 != t && $2 !~ /-migrator$/' | sort -r | head -n1 | cut -f2 || true)
echo "keeping $TAG and previous ${PREV:-<none>} (app and migrator)"

KEEP_REFS=" $ECR:$TAG $ECR:$TAG-migrator "
if [ -n "$PREV" ]; then KEEP_REFS+="$ECR:$PREV $ECR:$PREV-migrator "; fi

KEEP_IDS=" $(docker ps -q | xargs -r docker inspect --format '{{.Image}}' | tr '\n' ' ') "
for ref in $KEEP_REFS; do
  id=$(docker image inspect --format '{{.Id}}' "$ref" 2>/dev/null || true)
  if [ -n "$id" ]; then KEEP_IDS+="$id "; fi
done

docker images --no-trunc --format '{{.Repository}}:{{.Tag}} {{.ID}}' | while read -r ref id; do
  case "$KEEP_IDS" in *" $id "*) continue ;; esac
  case "$ref" in
    *"<none>"*) docker rmi "$id" >/dev/null 2>&1 && echo "removed $id" || echo "could not remove $id" ;;
    *)          docker rmi "$ref" >/dev/null 2>&1 && echo "removed $ref" || echo "could not remove $ref" ;;
  esac
done
docker image prune -f >/dev/null

echo "free disk after:"; df -h /
