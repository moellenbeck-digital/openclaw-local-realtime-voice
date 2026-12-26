#!/bin/sh
# Kubernetes merges stdout and stderr. Keep successful logs machine-readable.
set -eu
umask 077
diagnostics=$(mktemp /work/diagnostics.XXXXXXXX)
trap 'rm -f "$diagnostics"' EXIT
.venv/bin/python benchmark.py --fixture sample-DE-F.wav "$@" 2>"$diagnostics" || {
    code=$?
    cat "$diagnostics" >&2
    exit "$code"
}
