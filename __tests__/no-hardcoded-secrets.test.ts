import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "fs";
import path from "path";

/**
 * Regression guard for the 2026-12-21 incident.
 *
 * A Meta app secret was hardcoded in two auth route files and pushed to a public
 * repository, where it stayed valid for months. Those literals were replaced
 * with `process.env.FACEBOOK_APP_SECRET` lookups. This test fails if anyone
 * inlines a credential again.
 */

const ROOT = path.resolve(__dirname, "..");
const SCAN_DIRS = ["app", "lib", "worker"];

function walk(dir: string): string[] {
  const out: string[] = [];
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return out;
  }
  for (const entry of entries) {
    if (entry === "node_modules" || entry === "generated" || entry === ".next") {
      continue;
    }
    const full = path.join(dir, entry);
    let st;
    try {
      st = statSync(full);
    } catch {
      continue;
    }
    if (st.isDirectory()) out.push(...walk(full));
    else if (/\.(ts|tsx|js|jsx|mjs|cjs)$/.test(entry)) out.push(full);
  }
  return out;
}

// A 32+ char hex literal assigned to something secret-sounding.
const SECRET_ASSIGNMENT =
  /(APP_SECRET|APP_SECRET_KEY|CLIENT_SECRET)\s*[:=]\s*["'`][0-9a-fA-F]{16,}["'`]/;

describe("no hardcoded credentials in source", () => {
  const files = SCAN_DIRS.flatMap((d) => walk(path.join(ROOT, d)));

  it("scans a meaningful number of files", () => {
    expect(files.length).toBeGreaterThan(20);
  });

  it("has no hardcoded app/client secret literal", () => {
    const offenders: string[] = [];
    for (const file of files) {
      const text = readFileSync(file, "utf8");
      if (SECRET_ASSIGNMENT.test(text)) {
        offenders.push(path.relative(ROOT, file));
      }
    }
    expect(offenders, `hardcoded secret found in: ${offenders.join(", ")}`).toEqual(
      []
    );
  });

  it("reads the Facebook app secret from the environment", () => {
    // Guards the specific regression: these two routes hardcoded the literal.
    const routes = [
      "app/api/auth/token-helper/route.ts",
      "app/api/auth/[...nextauth]/route.ts",
    ];
    for (const rel of routes) {
      const text = readFileSync(path.join(ROOT, rel), "utf8");
      expect(text, `${rel} must read FACEBOOK_APP_SECRET from env`).toContain(
        "process.env.FACEBOOK_APP_SECRET"
      );
    }
  });
});
