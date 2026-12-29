-- Create description column
ALTER TABLE "FinancialAccount" ADD COLUMN "description" TEXT;

-- Create a default financial account for every user that does not have one
INSERT INTO "FinancialAccount" ("name", "description", "userId", "createdAt", "createdById", "updatedAt", "updatedById")
SELECT 'Default', 'Default financial account', u.id, NOW(), u.id, NOW(), u.id
FROM "User" u
WHERE NOT EXISTS (
  SELECT 1 FROM "FinancialAccount" fa WHERE fa."userId" = u.id
);

-- Add the column that holds the default financial account of each user
ALTER TABLE "User" ADD COLUMN "defaultFinancialAccountId" INTEGER;

-- Set it to the first (lowest id) financial account of each user
UPDATE "User" u
SET "defaultFinancialAccountId" = (
  SELECT fa.id
  FROM "FinancialAccount" fa
  WHERE fa."userId" = u.id
  ORDER BY fa.id
  LIMIT 1
);

ALTER TABLE "User" ADD CONSTRAINT "User_defaultFinancialAccountId_fkey" FOREIGN KEY ("defaultFinancialAccountId") REFERENCES "FinancialAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Transaction: add financialAccountId and backfill it with the user's default account
ALTER TABLE "Transaction" ADD COLUMN "financialAccountId" INTEGER;

UPDATE "Transaction" t
SET "financialAccountId" = u."defaultFinancialAccountId"
FROM "User" u
WHERE t."createdById" = u.id;

ALTER TABLE "Transaction" ALTER COLUMN "financialAccountId" SET NOT NULL;

ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_financialAccountId_fkey" FOREIGN KEY ("financialAccountId") REFERENCES "FinancialAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- OutboxTransaction: add financialAccountId and backfill it via session -> user
ALTER TABLE "OutboxTransaction" ADD COLUMN "financialAccountId" INTEGER;

UPDATE "OutboxTransaction" t
SET "financialAccountId" = u."defaultFinancialAccountId"
FROM "Session" s
JOIN "User" u ON u.id = s."userId"
WHERE t."sessionId" = s.id;

ALTER TABLE "OutboxTransaction" ALTER COLUMN "financialAccountId" SET NOT NULL;

ALTER TABLE "OutboxTransaction" ADD CONSTRAINT "OutboxTransaction_financialAccountId_fkey" FOREIGN KEY ("financialAccountId") REFERENCES "FinancialAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
