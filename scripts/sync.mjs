#!/usr/bin/env node
/**
 * Live two-way sync for a solo git repo.
 * - Local -> remote: watches files, debounces, auto-commits + pushes.
 * - Remote -> local: polls fetch/pull on an interval.
 *
 * Safe guards: ignores .git/node_modules, debounces, no overlapping syncs,
 * stops on conflicts (does NOT force-push).
 */
import { watch } from "node:fs";
import { execSync, spawnSync } from "node:child_process";
import path from "node:path";

const ROOT = path.resolve(process.argv[2] || process.cwd());
const INTERVAL_MS = Number(process.env.SYNC_PULL_MS || 30000);
const DEBOUNCE_MS = Number(process.env.SYNC_DEBOUNCE_MS || 3000);
const IGNORE = [".git", "node_modules", ".sync-lock"];

let timer = null;
let syncing = false;
let pendingLocal = false;
let lastPushAt = 0;

function sh(cmd, opts = {}) {
  return spawnSync(cmd, { cwd: ROOT, shell: true, encoding: "utf8", ...opts });
}
function git(args) {
  const r = sh(`git ${args}`);
  return { ok: r.status === 0, out: (r.stdout || "").trim(), err: (r.stderr || "").trim(), status: r.status };
}
function log(msg) {
  const t = new Date().toLocaleTimeString();
  console.log(`[sync ${t}] ${msg}`);
}
function ignored(file) {
  const rel = file.replaceAll("\\", "/");
  return IGNORE.some((p) => rel === p || rel.startsWith(p + "/") || rel.includes("/" + p + "/") || rel.endsWith("/" + p));
}

async function syncLocal() {
  if (syncing) { pendingLocal = true; return; }
  syncing = true;
  try {
    // pull remote first to reduce push conflicts
    pullRemote(true);

    const status = git("status --porcelain");
    if (!status.ok) { log(`status failed: ${status.err}`); return; }
    if (!status.out) { log("no local changes"); return; }

    const add = git("add -A");
    if (!add.ok) { log(`add failed: ${add.err}`); return; }

    // re-check after add (in case only ignored stuff)
    const staged = git("diff --cached --name-only");
    if (!staged.ok || !staged.out) { log("nothing staged"); return; }

    const stamp = new Date().toISOString().replace("T", " ").slice(0, 19);
    const msg = `auto-sync: ${stamp}`;
    const commit = git(`commit -m ${JSON.stringify(msg)}`);
    if (!commit.ok) {
      // nothing to commit is fine
      const combined = commit.out + " " + commit.err;
      if (combined.includes("nothing to commit")) { log("nothing to commit"); return; }
      log(`commit failed: ${commit.err || commit.out}`); return;
    }
    log(`committed: ${msg}`);

    const push = git("push origin HEAD");
    if (!push.ok) {
      log(`push failed (will retry after pull): ${push.err || push.out}`);
      // try pull then push once
      pullRemote(false);
      const push2 = git("push origin HEAD");
      if (!push2.ok) { log(`push retry failed: ${push2.err || push2.out}`); return; }
    }
    lastPushAt = Date.now();
    log("pushed");
  } finally {
    syncing = false;
    if (pendingLocal) { pendingLocal = false; scheduleLocal(); }
  }
}

function pullRemote(quiet) {
  const fetch = git("fetch origin");
  if (!fetch.ok) { if (!quiet) log(`fetch failed: ${fetch.err}`); return; }

  const branch = git("rev-parse --abbrev-ref HEAD");
  const b = branch.out || "main";
  const local = git("rev-parse HEAD");
  const remote = git(`rev-parse origin/${b}`);
  if (!local.ok || !remote.ok) { if (!quiet) log("could not resolve heads"); return; }
  if (local.out === remote.out) { if (!quiet) log("remote up to date"); return; }

  // only pull if working tree is clean enough (autostash handles tracked changes)
  const pull = git(`pull --rebase --autostash origin ${b}`);
  if (!pull.ok) {
    const msg = (pull.err || pull.out).toLowerCase();
    if (msg.includes("conflict")) {
      log("PULL CONFLICT — stopped. Fix conflicts manually, then restart sync.");
      log(pull.err || pull.out);
      process.exit(1);
    }
    log(`pull failed: ${pull.err || pull.out}`);
    return;
  }
  log(`pulled remote changes (${b})`);
}

function scheduleLocal() {
  clearTimeout(timer);
  timer = setTimeout(() => { syncLocal().catch((e) => log(`error: ${e.message}`)); }, DEBOUNCE_MS);
}

function start() {
  log(`watching ${ROOT}`);
  log(`local->remote: on change (debounce ${DEBOUNCE_MS}ms) | remote->local: every ${INTERVAL_MS}ms`);
  // initial sync
  syncLocal().catch((e) => log(`error: ${e.message}`));

  try {
    watch(ROOT, { recursive: true }, (_event, filename) => {
      if (!filename) return;
      if (ignored(String(filename))) return;
      scheduleLocal();
    });
  } catch (e) {
    log(`watch failed: ${e.message}`);
    log("fallback: polling-only mode (remote pulls still active)");
  }

  setInterval(() => {
    if (syncing) return;
    try { pullRemote(false); } catch (e) { log(`pull error: ${e.message}`); }
  }, INTERVAL_MS);
}

start();
