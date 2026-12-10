#!/usr/bin/env bash
set -euo pipefail
git add .
git diff --cached --quiet && exit 0
git commit -m "${1:-Auto-sync game changes}"
git push