#!/bin/bash
cd "$(dirname "$0")"
PORT=8788
echo "写真講評を起動します: http://localhost:${PORT}"
echo "同じWi-Fiのスマホからは、このMacのIPアドレス:${PORT} を開いてください。"
python3 -m http.server "$PORT"
