-- In-app digital storefront: Product + ProductOrder.
-- Written idempotently (IF NOT EXISTS / duplicate-object guard) so a later
-- `prisma migrate deploy` on Vercel can re-run it safely even though the
-- tables were created here directly.

-- CreateTable
CREATE TABLE IF NOT EXISTS "Product" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "priceCents" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'usd',
    "taxCode" TEXT,
    "fileKey" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Product_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "Product_slug_key" ON "Product"("slug");
CREATE INDEX IF NOT EXISTS "Product_slug_idx" ON "Product"("slug");

-- CreateTable
CREATE TABLE IF NOT EXISTS "ProductOrder" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "provider" TEXT NOT NULL DEFAULT 'stripe',
    "providerId" TEXT,
    "amountCents" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'usd',
    "discountCode" TEXT,
    "downloadToken" TEXT,
    "downloadExpiresAt" TIMESTAMP(3),
    "emailSent" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ProductOrder_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "ProductOrder_downloadToken_key" ON "ProductOrder"("downloadToken");
CREATE INDEX IF NOT EXISTS "ProductOrder_productId_idx" ON "ProductOrder"("productId");
CREATE INDEX IF NOT EXISTS "ProductOrder_email_idx" ON "ProductOrder"("email");
CREATE INDEX IF NOT EXISTS "ProductOrder_status_idx" ON "ProductOrder"("status");
CREATE INDEX IF NOT EXISTS "ProductOrder_providerId_idx" ON "ProductOrder"("providerId");

-- AddForeignKey (guarded: re-running must not fail)
DO $$
BEGIN
    ALTER TABLE "ProductOrder" ADD CONSTRAINT "ProductOrder_productId_fkey"
        FOREIGN KEY ("productId") REFERENCES "Product"("id")
        ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
