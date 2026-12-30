-- Add optional share-link credentials without changing existing user or secret data.
ALTER TABLE "Secret"
ADD COLUMN "shareTokenHash" VARCHAR(64),
ADD COLUMN "sharePasswordHash" VARCHAR(255),
ADD COLUMN "shareRevokedAt" TIMESTAMP(3);

CREATE UNIQUE INDEX "Secret_shareTokenHash_key" ON "Secret"("shareTokenHash");
