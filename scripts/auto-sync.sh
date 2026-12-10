#!/usr/bin/env bash
set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_DIR"

BRANCH="$(git rev-parse --abbrev-ref HEAD)"
PULL_INTERVAL="${PULL_INTERVAL:-20}"   # seconds between remote checks
DEBOUNCE="${DEBOUNCE:-2}"               # seconds to settle after local change
LOCK_FILE="/tmp/opencode/autosync-$(basename "$REPO_DIR").lock"
LOG_FILE="${LOG_FILE:-/tmp/opencode/autosync-$(basename "$REPO_DIR").log}"

mkdir -p "$(dirname "$LOCK_FILE")"
exec 9>"$LOCK_FILE"
if ! flock -n 9; then
  echo "auto-sync already running for $REPO_DIR (lock: $LOCK_FILE)"
  exit 0
fi

log() { printf '[%s] %s\n' "$(date -u +"%Y-%m-%d %H:%M:%S UTC")" "$*"; }

sync_local() {
  # Commit and push local changes if any
  if [[ -z "$(git status --porcelain)" ]]; then
    return 0
  fi

  git add -A
  if git diff --cached --quiet; then
    return 0
  fi

  local ts
  ts="$(date -u +"%Y-%m-%d %H:%M:%S UTC")"
  git commit -m "chore: auto-sync ${ts}" || true

  if ! git pull --rebase origin "$BRANCH"; then
    log "Pull/rebase failed after local commit. Resolve conflicts manually."
    return 1
  fi

  if ! git push origin "$BRANCH"; then
    log "Push failed. Will retry."
    return 1
  fi

  log "Pushed local changes."
}

sync_remote() {
  # Pull remote changes only when working tree is clean (avoids conflicts with local edits)
  if [[ -n "$(git status --porcelain)" ]]; then
    return 0
  fi

  git fetch origin "$BRANCH" >/dev/null 2>&1 || return 0

  local local_ref remote_ref base
  local_ref="$(git rev-parse HEAD)"
  remote_ref="$(git rev-parse "origin/$BRANCH" 2>/dev/null || true)"
  if [[ -z "$remote_ref" || "$local_ref" == "$remote_ref" ]]; then
    return 0
  fi

  base="$(git merge-base HEAD "origin/$BRANCH" 2>/dev/null || true)"
  if [[ "$base" == "$local_ref" ]]; then
    # Behind remote: fast-forward/rebase pull
    if git pull --rebase origin "$BRANCH"; then
      log "Pulled remote changes."
    else
      log "Pull/rebase failed. Resolve conflicts manually."
      return 1
    fi
  elif [[ "$base" == "$remote_ref" ]]; then
    # Ahead of remote: push
    if git push origin "$BRANCH"; then
      log "Pushed pending local commits."
    else
      log "Push failed. Will retry."
      return 1
    fi
  else
    # Diverged
    if git pull --rebase origin "$BRANCH"; then
      git push origin "$BRANCH" || { log "Push failed after rebase."; return 1; }
      log "Reconciled diverged branch."
    else
      log "Branch diverged and rebase failed. Resolve manually."
      return 1
    fi
  fi
}

log "Auto-sync started for $REPO_DIR (branch: $BRANCH, pull interval: ${PULL_INTERVAL}s)"
log "Watching local changes and polling remote. Log: $LOG_FILE"

# Initial pass
sync_local || true
sync_remote || true

# Remote polling loop
(
  while true; do
    sleep "$PULL_INTERVAL"
    sync_remote || true
  done
) &
POLL_PID=$!

cleanup() {
  kill "$POLL_PID" >/dev/null 2>&1 || true
}
trap cleanup EXIT INT TERM

# Local watch loop
while true; do
  inotifywait -r -e modify,create,delete,move \
    --exclude '(\.git|node_modules|\.DS_Store|scripts/auto-sync\.sh$)' \
    "$REPO_DIR" >/dev/null 2>&1 || true
  sleep "$DEBOUNCE"
  sync_local || true
done
