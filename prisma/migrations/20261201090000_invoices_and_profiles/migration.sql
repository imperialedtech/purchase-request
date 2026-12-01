-- CreateEnum
CREATE TYPE "InvoiceStatus" AS ENUM ('DRAFT', 'ISSUED', 'PAID', 'VOID');

-- AlterTable
ALTER TABLE "entities" ADD COLUMN     "email" TEXT,
ADD COLUMN     "invoiceDueDays" INTEGER NOT NULL DEFAULT 14,
ADD COLUMN     "invoiceNotes" TEXT,
ADD COLUMN     "invoiceNumberFormat" TEXT NOT NULL DEFAULT '{CODE}-INV-{YEAR}-{SEQ}',
ADD COLUMN     "invoicePaymentDetails" TEXT,
ADD COLUMN     "phone" TEXT;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "avatarKey" TEXT,
ALTER COLUMN "canEditProfile" SET DEFAULT true;

-- CreateTable
CREATE TABLE "invoice_number_sequences" (
    "entityId" UUID NOT NULL,
    "year" INTEGER NOT NULL,
    "lastValue" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "invoice_number_sequences_pkey" PRIMARY KEY ("entityId","year")
);

-- CreateTable
CREATE TABLE "invoices" (
    "id" UUID NOT NULL,
    "entityId" UUID NOT NULL,
    "invoiceNumber" TEXT,
    "status" "InvoiceStatus" NOT NULL DEFAULT 'DRAFT',
    "currency" TEXT NOT NULL,
    "issueDate" DATE NOT NULL,
    "dueDate" DATE NOT NULL,
    "reference" TEXT,
    "clientName" TEXT NOT NULL,
    "clientCompany" TEXT,
    "clientEmail" TEXT,
    "clientPhone" TEXT,
    "clientAddress" TEXT,
    "subtotal" DECIMAL(20,2) NOT NULL,
    "discount" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "taxRate" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "taxAmount" DECIMAL(20,2) NOT NULL,
    "total" DECIMAL(20,2) NOT NULL,
    "notes" TEXT,
    "paymentDetails" TEXT,
    "createdById" UUID NOT NULL,
    "createdByName" TEXT NOT NULL,
    "issuedAt" TIMESTAMP(3),
    "issuedByName" TEXT,
    "sentAt" TIMESTAMP(3),
    "sentTo" TEXT,
    "paidAt" TIMESTAMP(3),
    "paymentReference" TEXT,
    "markedPaidByName" TEXT,
    "voidedAt" TIMESTAMP(3),
    "voidReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoice_items" (
    "id" UUID NOT NULL,
    "invoiceId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "description" TEXT NOT NULL,
    "quantity" DECIMAL(18,3) NOT NULL,
    "unitPrice" DECIMAL(20,2) NOT NULL,
    "lineTotal" DECIMAL(20,2) NOT NULL,

    CONSTRAINT "invoice_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "invoices_invoiceNumber_key" ON "invoices"("invoiceNumber");

-- CreateIndex
CREATE INDEX "invoices_entityId_status_idx" ON "invoices"("entityId", "status");

-- CreateIndex
CREATE INDEX "invoices_dueDate_idx" ON "invoices"("dueDate");

-- CreateIndex
CREATE INDEX "invoice_items_invoiceId_idx" ON "invoice_items"("invoiceId");

-- AddForeignKey
ALTER TABLE "invoice_number_sequences" ADD CONSTRAINT "invoice_number_sequences_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "entities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "entities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "invoices"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ───────────── Integrity rules (hand-written) ─────────────
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_quantity_positive" CHECK ("quantity" > 0);
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_price_nonnegative" CHECK ("unitPrice" >= 0);
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_line_total" CHECK ("lineTotal" = round("quantity" * "unitPrice", 2));
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_amounts_nonnegative" CHECK ("subtotal" >= 0 AND "discount" >= 0 AND "taxAmount" >= 0 AND "total" >= 0 AND "taxRate" >= 0 AND "taxRate" <= 100);
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_discount_within_subtotal" CHECK ("discount" <= "subtotal");
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_number_when_issued" CHECK ("status" = 'DRAFT' OR "invoiceNumber" IS NOT NULL);
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_due_after_issue" CHECK ("dueDate" >= "issueDate");

-- ───────────── Permissions for invoices (hand-written) ─────────────
INSERT INTO "permissions" ("id", "key", "description") VALUES
  (gen_random_uuid(), 'invoice.view', 'View client invoices'),
  (gen_random_uuid(), 'invoice.manage', 'Create, issue, send and record payment of client invoices')
ON CONFLICT ("key") DO NOTHING;

INSERT INTO "role_permissions" ("roleId", "permissionId")
SELECT r."id", p."id" FROM "roles" r JOIN "permissions" p ON
  (r."key" IN ('SYSTEM_ADMIN', 'FINANCE_MANAGER') AND p."key" IN ('invoice.view', 'invoice.manage')) OR
  (r."key" IN ('CHIEF_OF_STAFF', 'FINANCE_VIEWER') AND p."key" = 'invoice.view')
ON CONFLICT DO NOTHING;

-- Everyone may now edit their own name and job title (submitted PRs keep their snapshot).
UPDATE "users" SET "canEditProfile" = true;

-- ───────────── Keep new tables closed to the public Supabase API ─────────────
ALTER TABLE "invoices" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "invoice_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "invoice_number_sequences" ENABLE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    EXECUTE 'REVOKE ALL ON "invoices", "invoice_items", "invoice_number_sequences" FROM anon, authenticated';
  END IF;
END $$;
