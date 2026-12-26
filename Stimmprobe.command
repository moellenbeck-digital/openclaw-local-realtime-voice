#!/bin/sh
# Double-click on macOS after running setup.sh once.
set -eu
cd "$(dirname "$0")"
url=http://127.0.0.1:18791/
ready() {
    curl -fsS --max-time 1 "$url" 2>/dev/null | cmp -s - web/index.html
}
if ready; then
    open "$url"
    exit
fi
if [ ! -x .venv/bin/python ]; then
    echo 'Run ./setup.sh in the project directory first.'
    exit 1
fi
.venv/bin/python -u server.py &
server=$!
trap 'kill -TERM "$server" 2>/dev/null || true' INT TERM HUP
until ready; do
    kill -0 "$server" 2>/dev/null || { wait "$server"; exit 1; }
    sleep 0.3
done
open "$url"
wait "$server"
