/**
 * Inbox poller — safety net for the Instagram "messages" webhook.
 *
 * The "messages" webhook only delivers once the app has
 * `instagram_business_manage_messages` Advanced Access (App Review). Until
 * then Instagram does not push DM events, so inbound DMs silently never reach
 * the worker. This poller reads the inbox through the IGAA token
 * (graph.instagram.com conversations) and enqueues new inbound messages into
 * the normal DM processing path, so the lead-magnet flow works without the
 * webhook.
 *
 * Dedup:
 *  - A Redis set tracks every message id this poller has already seen, so a
 *    message is enqueued once, not once per sweep.
 *  - The first run only records the existing messages as a baseline (it does
 *    not replay history).
 *  - The worker's processMessage() additionally dedupes via DmLog, so a message
 *    the webhook already handled is never replied to twice.
 */

import { prisma } from "@/lib/db/client";
import {
  getDMQueue,
  getRedisConnection,
  MESSAGE_JOB_NAME,
  type ProcessMessageJob,
} from "@/lib/queue/client";
import { decryptToken } from "@/lib/meta/oauth";
import {
  getConversations,
  getConversationMessages,
} from "@/lib/meta/client";

const IG_ID = "17841438935909153";

export async function pollInboxMessages(): Promise<void> {
  let account: { username: string; accessToken: string | null } | null = null;
  try {
    account = await prisma.instagramAccount.findFirst({
      where: { instagramId: IG_ID },
      orderBy: { connectedAt: "desc" },
    }) as { username: string; accessToken: string | null } | null;
  } catch (e: any) {
    console.log("[InboxPoller] DB query failed:", e.message);
    return;
  }

  if (!account?.accessToken) {
    console.log("[InboxPoller] No accessToken — skipping");
    return;
  }

  let token: string;
  try {
    token = decryptToken(account.accessToken);
  } catch {
    console.log("[InboxPoller] Failed to decrypt accessToken");
    return;
  }

  let conversations;
  try {
    conversations = await getConversations(token, IG_ID);
  } catch (e: any) {
    console.log("[InboxPoller] conversations fetch failed:", e.message);
    return;
  }

  const redis = getRedisConnection();
  const queue = getDMQueue();
  const seenKey = `dm-inbox-seen:${IG_ID}`;
  const initKey = `dm-inbox-init:${IG_ID}`;

  // On the very first run we only snapshot the current message ids; we never
  // replay the whole conversation history into the queue.
  let initialized = true;
  try {
    initialized = (await redis.get(initKey)) === "1";
  } catch {
    initialized = true;
  }

  const ownUsername = account.username.toLowerCase();
  let enqueued = 0;

  for (const conv of conversations) {
    let messages;
    try {
      messages = await getConversationMessages(token, conv.id);
    } catch (e: any) {
      console.log(`[InboxPoller] messages fetch failed for ${conv.id}:`, e.message);
      continue;
    }

    for (const msg of messages) {
      const mid = msg.id;
      const text = msg.message;
      const senderId = msg.from?.id;
      const senderUsername = msg.from?.username;

      if (!mid || !text || !senderId) continue;

      // Skip our own outbound messages — never treat a reply as inbound.
      if (
        senderUsername &&
        senderUsername.toLowerCase() === ownUsername
      ) {
        continue;
      }

      if (!initialized) {
        // First run: record baseline only.
        try {
          await redis.sadd(seenKey, mid);
        } catch {}
        continue;
      }

      try {
        const seen = await redis.sismember(seenKey, mid);
        if (seen) continue;
      } catch {
        continue;
      }

      const job: ProcessMessageJob = {
        instagramAccountId: IG_ID,
        messageId: mid,
        messageText: text,
        senderId,
      };
      await queue
        .add(MESSAGE_JOB_NAME, job, {
          jobId: `inbox_${IG_ID}_${Buffer.from(mid).toString("base64url")}`,
        })
        .catch((e: any) => {
          console.log(`[InboxPoller] enqueue failed for ${mid}:`, e.message);
          return;
        });
      try {
        await redis.sadd(seenKey, mid);
        await redis.expire(seenKey, 30 * 24 * 3600);
      } catch {}
      enqueued++;
    }
  }

  if (!initialized) {
    try {
      await redis.set(initKey, "1", "EX", 60 * 24 * 3600);
    } catch {}
  }

  if (enqueued > 0) {
    console.log(`[InboxPoller] enqueued ${enqueued} new inbound message(s)`);
  }
}
