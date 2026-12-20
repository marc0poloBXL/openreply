/**
 * Webhook signature-bypass controls.
 *
 * `WEBHOOK_BYPASS_SIGNATURE=true` is an emergency escape hatch, not a
 * configuration. While it is on the webhook route stops verifying Meta's
 * `X-Hub-Signature-256` HMAC, which means anyone who can reach the public
 * callback URL can inject a comment, DM, or button-tap event into the DM queue
 * and have the app send outbound messages.
 *
 * The helpers here keep that switch honest: it is parsed in exactly one place,
 * it only ever means the literal string "true", and the route uses
 * `isMetaShapedWebhookPayload` to keep rejecting bodies that Meta itself could
 * never have delivered even while the bypass is active.
 */

/** Meta object types that can legitimately appear on a delivered webhook. */
const META_WEBHOOK_OBJECTS = new Set(["instagram", "page"]);

/**
 * True only for the exact value `true` (surrounding whitespace tolerated).
 * `1`, `yes`, `TRUE`, or an empty string do NOT enable the bypass — a sloppy
 * value in a dashboard should never silently disable signature verification.
 */
export function isWebhookSignatureBypassEnabled(): boolean {
  return process.env.WEBHOOK_BYPASS_SIGNATURE?.trim().toLowerCase() === "true";
}

/**
 * Whether any signing secret is configured. The value is never returned —
 * `verifyWebhookSignature` throws when no secret is set, so this exists to
 * report the fact in health/ops output without exposing the secret.
 */
export function hasWebhookSigningSecret(): boolean {
  const candidates = [
    process.env.FACEBOOK_APP_SECRET,
    process.env.INSTAGRAM_APP_SECRET,
    ...(process.env.WEBHOOK_SIGNING_SECRETS ?? "").split(","),
  ];
  return candidates.some((value) => Boolean(value?.trim()));
}

/**
 * Structural check for a genuine Meta delivery: a known `object` plus an
 * `entry` array. This is deliberately shallow — it is a second line of defence
 * for the bypass path, not a replacement for signature verification, and it
 * must never reject a real delivery.
 */
export function isMetaShapedWebhookPayload(payload: unknown): boolean {
  if (typeof payload !== "object" || payload === null) return false;

  const candidate = payload as { object?: unknown; entry?: unknown };
  return (
    typeof candidate.object === "string" &&
    META_WEBHOOK_OBJECTS.has(candidate.object) &&
    Array.isArray(candidate.entry)
  );
}
