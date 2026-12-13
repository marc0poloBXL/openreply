import { NextResponse } from "next/server";
import { getCurrentWorkspaceId } from "@/lib/auth";
import { reconcileFinances } from "@/lib/finance/reconcile";

export const dynamic = "force-dynamic";

/**
 * GET /api/finance/reconcile
 *
 * Runs the financial reconciliation agent and returns the report. Requires a
 * logged-in workspace; never mutates data.
 */
export async function GET() {
  const workspaceId = await getCurrentWorkspaceId();
  if (!workspaceId) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const report = await reconcileFinances();
    return NextResponse.json({ success: true, report });
  } catch (e: any) {
    console.log("[Finance reconcile] Error:", e.message);
    return NextResponse.json(
      { success: false, error: "Could not generate the report." },
      { status: 500 }
    );
  }
}
