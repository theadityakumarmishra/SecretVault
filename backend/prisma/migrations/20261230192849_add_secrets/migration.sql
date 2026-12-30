-- CreateTable
CREATE TABLE "Secret" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "type" VARCHAR(40) NOT NULL,
    "encryptedValue" TEXT NOT NULL,
    "iv" VARCHAR(24) NOT NULL,
    "authTag" VARCHAR(24) NOT NULL,
    "keyVersion" VARCHAR(16) NOT NULL,
    "description" VARCHAR(1000),
    "expiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Secret_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Secret_userId_createdAt_idx" ON "Secret"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "Secret" ADD CONSTRAINT "Secret_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
