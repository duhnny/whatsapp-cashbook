-- Drop the old FK, add the new one
ALTER TABLE "Transaction" DROP CONSTRAINT "Transaction_userId_fkey";

-- Rename the column (userId was NOT NULL, so createdById will be too)
ALTER TABLE "Transaction" RENAME COLUMN "userId" TO "createdById";

-- Add new FK
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
