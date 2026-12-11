/**
 * GET /api/shop/download?token=…
 *
 * Gated file delivery for a paid ProductOrder. The token is issued by the
 * Stripe webhook on payment, is single-order scoped, and expires. The file
 * lives under store/ (never public), so it can only be reached through a valid
 * paid order.
 */

import { NextRequest, NextResponse } from "next/server";
import { promises as fs } from "node:fs";
import path from "node:path";
import { prisma } from "@/lib/db/client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("token");
  if (!token) {
    return NextResponse.json({ error: "Missing token" }, { status: 400 });
  }

  const order = await prisma.productOrder.findUnique({
    where: { downloadToken: token },
    include: { product: true },
  });

  if (!order) {
    return NextResponse.json({ error: "Invalid download link" }, { status: 404 });
  }
  if (order.status !== "paid") {
    return NextResponse.json({ error: "Order not paid" }, { status: 403 });
  }
  if (order.downloadExpiresAt && order.downloadExpiresAt < new Date()) {
    return NextResponse.json({ error: "Download link expired" }, { status: 410 });
  }

  const filePath = path.join(process.cwd(), "store", order.product.fileKey);
  let data: Buffer;
  try {
    data = await fs.readFile(filePath);
  } catch {
    console.log("[Shop download] file missing:", filePath);
    return NextResponse.json({ error: "File unavailable" }, { status: 500 });
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType =
    ext === ".pdf"
      ? "application/pdf"
      : ext === ".html"
        ? "text/html; charset=utf-8"
        : ext === ".png"
          ? "image/png"
          : "application/octet-stream";

  return new NextResponse(new Uint8Array(data), {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": `attachment; filename="${order.product.fileKey}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
