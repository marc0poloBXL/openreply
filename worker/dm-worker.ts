import { createDMWorker } from "@/lib/queue/dm-worker";
import { recordWorkerHeartbeat } from "@/lib/ops/worker-health";
import { pollAndReplyByCount } from "@/lib/polling/comment-count-poller";
import { pollMessageRequests } from "@/lib/polling/request-poller";
import { pollInboxMessages } from "@/lib/polling/inbox-poller";
import os from "node:os";

const worker = createDMWorker();
const startedAt = new Date().toISOString();
const HEARTBEAT_INTERVAL_MS = 30_000;
// Count-based comment poller. Runs in the worker because Vercel's free crons
// only fire once a day — this must fire every few minutes.
const POLL_INTERVAL_MS = Number(
  process.env.COMMENT_POLL_INTERVAL_MS ?? 5 * 60_000
);
// Request poller — checks Instagram "Requests" folder every 30s by default.
// Non-follower DMs land in this folder and do not fire webhooks until accepted.
const REQUEST_POLL_INTERVAL_MS = Number(
  process.env.REQUEST_POLL_INTERVAL_MS ?? 30_000
);
// Inbox poller — reads the inbox for new DMs every 30s so the lead-magnet flow
// works even while the "messages" webhook has not been granted Advanced Access.
const INBOX_POLL_INTERVAL_MS = Number(
  process.env.INBOX_POLL_INTERVAL_MS ?? 30_000
);

console.log("[DM Worker] Started");

async function heartbeat() {
  try {
    await recordWorkerHeartbeat({
      pid: process.pid,
      hostname: os.hostname(),
      startedAt,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error("[DM Worker] Heartbeat failed:", message);
  }
}

void heartbeat();
const heartbeatTimer = setInterval(() => void heartbeat(), HEARTBEAT_INTERVAL_MS);

// Count-based comment poller (generic auto-replies via comments_count)
setTimeout(() => void pollAndReplyByCount(), 20_000);
const countPollTimer = setInterval(
  () => void pollAndReplyByCount(),
  POLL_INTERVAL_MS
);

// Request poller — checks Instagram "Requests" folder for non-follower DMs.
// Starts after 5s to let the worker init, then runs on REQUEST_POLL_INTERVAL_MS.
setTimeout(() => void pollMessageRequests(), 5_000);
const requestPollTimer = setInterval(
  () => void pollMessageRequests(),
  REQUEST_POLL_INTERVAL_MS
);

// Inbox poller — reads the inbox for new DMs. Starts after 8s, then runs on
// INBOX_POLL_INTERVAL_MS. Covers the gap until the "messages" webhook has
// Advanced Access.
setTimeout(() => void pollInboxMessages(), 8_000);
const inboxPollTimer = setInterval(
  () => void pollInboxMessages(),
  INBOX_POLL_INTERVAL_MS
);

async function shutdown(signal: string) {
  console.log(`[DM Worker] ${signal} received, closing worker`);
  clearInterval(heartbeatTimer);
  clearInterval(countPollTimer);
  clearInterval(requestPollTimer);
  clearInterval(inboxPollTimer);
  await worker.close();
  process.exit(0);
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
