-- CreateTable
CREATE TABLE "frozen_account" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "mail" TEXT NOT NULL,
    "passphrase_hash" TEXT,
    "role" INTEGER NOT NULL DEFAULT 0,
    "frozen_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "frozen_account_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "frozen_account_name_key" ON "frozen_account"("name");

-- CreateIndex
CREATE UNIQUE INDEX "frozen_account_mail_key" ON "frozen_account"("mail");

