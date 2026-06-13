-- Phase 0.7 (engine consolidation) — map a design's quote to one customer-facing
-- LamnaPlus quotation number.
ALTER TABLE "Design" ADD COLUMN "lamnaPlusQuotationId" TEXT;
