#!/usr/bin/env bash
set -euo pipefail
mkdir -p dist/tizen
cp dist/index.html tv/tizen/config.xml tv/tizen/icon.png dist/tizen/
(cd dist/tizen && zip -q ../fireplaces-unsigned.wgt index.html config.xml icon.png)
unzip -t dist/fireplaces-unsigned.wgt
