import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  hasWebhookSigningSecret,
  isMetaShapedWebhookPayload,
  isWebhookSignatureBypassEnabled,
} from "../lib/meta/webhook-bypass";

/** Clear every env var these helpers read, so ambient shell values can't leak in. */
function clearWebhookEnv() {
  vi.stubEnv("WEBHOOK_BYPASS_SIGNATURE", "");
  vi.stubEnv("FACEBOOK_APP_SECRET", "");
  vi.stubEnv("INSTAGRAM_APP_SECRET", "");
  vi.stubEnv("WEBHOOK_SIGNING_SECRETS", "");
}

beforeEach(() => {
  vi.unstubAllEnvs();
  clearWebhookEnv();
});

describe("isWebhookSignatureBypassEnabled", () => {
  it("is off when the variable is unset or empty", () => {
    expect(isWebhookSignatureBypassEnabled()).toBe(false);
    vi.stubEnv("WEBHOOK_BYPASS_SIGNATURE", "");
    expect(isWebhookSignatureBypassEnabled()).toBe(false);
  });

  it("is on only for the literal value true", () => {
    vi.stubEnv("WEBHOOK_BYPASS_SIGNATURE", "true");
    expect(isWebhookSignatureBypassEnabled()).toBe(true);
  });

  it("tolerates surrounding whitespace and casing on a real value", () => {
    vi.stubEnv("WEBHOOK_BYPASS_SIGNATURE", "  true\n");
    expect(isWebhookSignatureBypassEnabled()).toBe(true);
    vi.stubEnv("WEBHOOK_BYPASS_SIGNATURE", "TRUE");
    expect(isWebhookSignatureBypassEnabled()).toBe(true);
  });

  it("does NOT accept truthy-looking junk", () => {
    // A sloppy dashboard value must never silently disable signature verification.
    for (const value of ["1", "yes", "on", "enabled", "false", "undefined", "null"]) {
      vi.stubEnv("WEBHOOK_BYPASS_SIGNATURE", value);
      expect(isWebhookSignatureBypassEnabled(), `value=${value}`).toBe(false);
    }
  });
});

describe("hasWebhookSigningSecret", () => {
  it("reports false when no secret is configured", () => {
    expect(hasWebhookSigningSecret()).toBe(false);
  });

  it("reports true for any of the three supported sources", () => {
    vi.stubEnv("FACEBOOK_APP_SECRET", "a-secret");
    expect(hasWebhookSigningSecret()).toBe(true);

    clearWebhookEnv();
    vi.stubEnv("INSTAGRAM_APP_SECRET", "a-secret");
    expect(hasWebhookSigningSecret()).toBe(true);

    clearWebhookEnv();
    vi.stubEnv("WEBHOOK_SIGNING_SECRETS", "one-secret,two-secret");
    expect(hasWebhookSigningSecret()).toBe(true);
  });

  it("ignores whitespace-only values", () => {
    vi.stubEnv("WEBHOOK_SIGNING_SECRETS", "   ,   ");
    expect(hasWebhookSigningSecret()).toBe(false);
  });
});

describe("isMetaShapedWebhookPayload", () => {
  it("accepts instagram and page deliveries", () => {
    expect(isMetaShapedWebhookPayload({ object: "instagram", entry: [] })).toBe(true);
    expect(isMetaShapedWebhookPayload({ object: "page", entry: [{ id: "1" }] })).toBe(true);
  });

  it("rejects anything Meta could not have delivered", () => {
    expect(isMetaShapedWebhookPayload(null)).toBe(false);
    expect(isMetaShapedWebhookPayload(undefined)).toBe(false);
    expect(isMetaShapedWebhookPayload("instagram")).toBe(false);
    expect(isMetaShapedWebhookPayload(42)).toBe(false);
    expect(isMetaShapedWebhookPayload([])).toBe(false);
  });

  it("rejects a forged body that merely looks like JSON", () => {
    // The attack this guards against: an unsigned POST with an arbitrary object.
    expect(isMetaShapedWebhookPayload({ hello: "world" })).toBe(false);
    expect(isMetaShapedWebhookPayload({})).toBe(false);
    expect(isMetaShapedWebhookPayload({ object: "instagram" })).toBe(false);
    expect(isMetaShapedWebhookPayload({ entry: [] })).toBe(false);
    expect(isMetaShapedWebhookPayload({ object: "instagram", entry: "nope" })).toBe(false);
    expect(isMetaShapedWebhookPayload({ object: "user", entry: [] })).toBe(false);
  });
});
