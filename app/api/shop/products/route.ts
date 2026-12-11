import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/client";
import { seedProducts } from "@/lib/shop/catalog";

export const dynamic = "force-dynamic";

/** GET /api/shop/products — list the active digital products for the storefront. */
export async function GET() {
  try {
    await seedProducts();
    const products = await prisma.product.findMany({
      where: { isActive: true },
      orderBy: { priceCents: "asc" },
      select: {
        id: true,
        slug: true,
        name: true,
        description: true,
        priceCents: true,
        currency: true,
        taxCode: true,
      },
    });
    return NextResponse.json({ products });
  } catch (e: any) {
    console.log("[Shop products] Error:", e.message);
    return NextResponse.json({ error: "Could not load products." }, { status: 500 });
  }
}
