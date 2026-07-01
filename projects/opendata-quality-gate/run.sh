#!/usr/bin/env bash
# 실제 실행: venv + pandera 설치 후 clean(통과)·broken(실패) 검증.
set -e
cd "$(dirname "$0")"
python3 -m venv .venv 2>/dev/null || true
./.venv/bin/pip install -q pandas pandera
echo "== clean (통과 기대) =="; ./.venv/bin/python audit.py data/bevoelkerung_clean.csv
echo "== broken (실패 기대, exit 1) =="; ./.venv/bin/python audit.py data/bevoelkerung_broken.csv || echo "(exit $? — 예상된 실패, 게이트 작동)"
