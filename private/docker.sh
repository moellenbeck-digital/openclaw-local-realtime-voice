#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
case "${1:-open}" in
  open)
    docker compose up --build -d --wait --wait-timeout 1200
    python3 private/lab.py docker-verify
    python3 private/lab.py docker-open ;;
  stop) docker compose down ;;
  status) docker compose ps ;;
  *) echo "Use open, stop or status" >&2; exit 2 ;;
esac
