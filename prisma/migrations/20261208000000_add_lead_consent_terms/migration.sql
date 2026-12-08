-- Add consent terms tracking columns to Lead (present in schema.prisma but
-- missing from the production database — caused prisma.lead.upsert() to throw
-- "column consentTerms does not exist" in the DM lead-magnet report delivery).
ALTER TABLE "Lead" ADD COLUMN IF NOT EXISTS "consentTerms" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Lead" ADD COLUMN IF NOT EXISTS "consentTermsAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
