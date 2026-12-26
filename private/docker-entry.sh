#!/bin/sh
set -eu
umask 077
node /opt/voice/create-config.mjs docker
exec node /app/openclaw.mjs gateway run
