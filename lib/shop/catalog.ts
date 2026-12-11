/**
 * Shop catalog — the source of truth for the in-app digital storefront.
 *
 * Prices are "test hypotheses" (see 09_MONETIZATION/products/offer-catalog.md),
 * not market research. `taxCode` drives Stripe Tax: confirm the exact product
 * tax code in Stripe's dashboard (taxability differs by state and country)
 * before enabling automatic tax in production.
 */

import { prisma } from "@/lib/db/client";

export interface CatalogProduct {
  slug: string;
  name: string;
  description: string;
  priceCents: number;
  /** File name under store/ (served by the gated /api/shop/download route). */
  fileKey: string;
  /** Stripe product tax code. `txcd_10202000` = digital goods (e-book); verify. */
  taxCode: string;
}

export const CATALOG: CatalogProduct[] = [
  {
    slug: "stoic-zodiac-journal",
    name: "The Stoic Zodiac Journal",
    description:
      "A 30-page printable reflection journal: 30 guided daily prompts, 12 optional sign-archetype pages, and a simple progress tracker. Personal reflection, not predictions.",
    priceCents: 900,
    fileKey: "stoic-zodiac-journal.pdf",
    taxCode: "txcd_10202000",
  },
  {
    slug: "stoic-morning-routine",
    name: "A Stoic Start — Morning Practice",
    description:
      "A flexible one-page morning ritual for intention, preparation, and one useful next step. Includes a printable PDF and a matching phone wallpaper.",
    priceCents: 500,
    fileKey: "stoic-morning-routine.pdf",
    taxCode: "txcd_10202000",
  },
  {
    slug: "birthday-gift",
    name: "A Year of Your Own — Birthday Gift",
    description:
      "A six-page printable birthday keepsake: a personal welcome, arrival memories, family prompts, and a future letter. Fill it in, then print or save as PDF.",
    priceCents: 1200,
    fileKey: "birthday-gift-builder.html",
    taxCode: "txcd_10202000",
  },
  {
    slug: "newborn-keepsake",
    name: "Welcome, Little One — Newborn Keepsake",
    description:
      "A six-page printable newborn keepsake with gender-neutral language and three nature palettes. Personalize, then print or save as PDF.",
    priceCents: 1200,
    fileKey: "newborn-keepsake-builder.html",
    taxCode: "txcd_10202000",
  },
];

/**
 * Upsert the catalog into the Product table (idempotent). Safe to call on
 * every storefront visit.
 */
export async function seedProducts(): Promise<void> {
  for (const p of CATALOG) {
    await prisma.product.upsert({
      where: { slug: p.slug },
      create: {
        slug: p.slug,
        name: p.name,
        description: p.description,
        priceCents: p.priceCents,
        currency: "usd",
        taxCode: p.taxCode,
        fileKey: p.fileKey,
        isActive: true,
      },
      update: {
        name: p.name,
        description: p.description,
        priceCents: p.priceCents,
        taxCode: p.taxCode,
        fileKey: p.fileKey,
      },
    });
  }
}
