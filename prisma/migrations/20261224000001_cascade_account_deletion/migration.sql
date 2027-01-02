-- DropForeignKey
ALTER TABLE "following" DROP CONSTRAINT "following_from_id_fkey";

-- DropForeignKey
ALTER TABLE "following" DROP CONSTRAINT "following_to_id_fkey";

-- DropForeignKey
ALTER TABLE "note" DROP CONSTRAINT "note_author_id_fkey";

-- DropForeignKey
ALTER TABLE "direct_note" DROP CONSTRAINT "direct_note_author_id_fkey";

-- DropForeignKey
ALTER TABLE "direct_note" DROP CONSTRAINT "direct_note_recipient_id_fkey";

-- DropForeignKey
ALTER TABLE "direct_note_attachment" DROP CONSTRAINT "direct_note_attachment_medium_id_fkey";

-- DropForeignKey
ALTER TABLE "direct_note_attachment" DROP CONSTRAINT "direct_note_attachment_direct_note_id_fkey";

-- DropForeignKey
ALTER TABLE "direct_note_reaction" DROP CONSTRAINT "direct_note_reaction_reacted_by_id_fkey";

-- DropForeignKey
ALTER TABLE "direct_note_reaction" DROP CONSTRAINT "direct_note_reaction_reacted_to_id_fkey";

-- DropForeignKey
ALTER TABLE "reaction" DROP CONSTRAINT "reaction_reacted_by_id_fkey";

-- DropForeignKey
ALTER TABLE "reaction" DROP CONSTRAINT "reaction_reacted_to_id_fkey";

-- DropForeignKey
ALTER TABLE "bookmark" DROP CONSTRAINT "bookmark_note_id_fkey";

-- DropForeignKey
ALTER TABLE "bookmark" DROP CONSTRAINT "bookmark_account_id_fkey";

-- DropForeignKey
ALTER TABLE "list" DROP CONSTRAINT "list_account_id_fkey";

-- DropForeignKey
ALTER TABLE "list_member" DROP CONSTRAINT "list_member_list_id_fkey";

-- DropForeignKey
ALTER TABLE "list_member" DROP CONSTRAINT "list_member_member_id_fkey";

-- DropForeignKey
ALTER TABLE "medium" DROP CONSTRAINT "medium_author_id_fkey";

-- DropForeignKey
ALTER TABLE "account_avatar" DROP CONSTRAINT "account_avatar_account_id_fkey";

-- DropForeignKey
ALTER TABLE "account_avatar" DROP CONSTRAINT "account_avatar_medium_id_fkey";

-- DropForeignKey
ALTER TABLE "account_header" DROP CONSTRAINT "account_header_account_id_fkey";

-- DropForeignKey
ALTER TABLE "account_header" DROP CONSTRAINT "account_header_medium_id_fkey";

-- DropForeignKey
ALTER TABLE "note_attachment" DROP CONSTRAINT "note_attachment_medium_id_fkey";

-- DropForeignKey
ALTER TABLE "note_attachment" DROP CONSTRAINT "note_attachment_note_id_fkey";

-- DropForeignKey
ALTER TABLE "Notification" DROP CONSTRAINT "Notification_recipient_id_fkey";

-- DropForeignKey
ALTER TABLE "Notification" DROP CONSTRAINT "Notification_actor_id_fkey";

-- CreateIndex
CREATE INDEX "following_to_id_idx" ON "following"("to_id");

-- CreateIndex
CREATE INDEX "note_author_id_idx" ON "note"("author_id");

-- CreateIndex
CREATE INDEX "note_renote_id_idx" ON "note"("renote_id");

-- CreateIndex
CREATE INDEX "direct_note_author_id_idx" ON "direct_note"("author_id");

-- CreateIndex
CREATE INDEX "direct_note_recipient_id_idx" ON "direct_note"("recipient_id");

-- CreateIndex
CREATE INDEX "direct_note_attachment_direct_note_id_idx" ON "direct_note_attachment"("direct_note_id");

-- CreateIndex
CREATE INDEX "direct_note_reaction_reacted_to_id_idx" ON "direct_note_reaction"("reacted_to_id");

-- CreateIndex
CREATE INDEX "reaction_reacted_to_id_idx" ON "reaction"("reacted_to_id");

-- CreateIndex
CREATE INDEX "bookmark_account_id_idx" ON "bookmark"("account_id");

-- CreateIndex
CREATE INDEX "list_account_id_idx" ON "list"("account_id");

-- CreateIndex
CREATE INDEX "list_member_member_id_idx" ON "list_member"("member_id");

-- CreateIndex
CREATE INDEX "medium_author_id_idx" ON "medium"("author_id");

-- CreateIndex
CREATE INDEX "account_avatar_medium_id_idx" ON "account_avatar"("medium_id");

-- CreateIndex
CREATE INDEX "account_header_medium_id_idx" ON "account_header"("medium_id");

-- CreateIndex
CREATE INDEX "note_attachment_note_id_idx" ON "note_attachment"("note_id");

-- CreateIndex
CREATE INDEX "Notification_recipient_id_idx" ON "Notification"("recipient_id");

-- CreateIndex
CREATE INDEX "Notification_actor_id_idx" ON "Notification"("actor_id");

-- AddForeignKey
ALTER TABLE "following" ADD CONSTRAINT "following_from_id_fkey" FOREIGN KEY ("from_id") REFERENCES "account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "following" ADD CONSTRAINT "following_to_id_fkey" FOREIGN KEY ("to_id") REFERENCES "account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "note" ADD CONSTRAINT "note_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "direct_note" ADD CONSTRAINT "direct_note_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "direct_note" ADD CONSTRAINT "direct_note_recipient_id_fkey" FOREIGN KEY ("recipient_id") REFERENCES "account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "direct_note_attachment" ADD CONSTRAINT "direct_note_attachment_medium_id_fkey" FOREIGN KEY ("medium_id") REFERENCES "medium"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "direct_note_attachment" ADD CONSTRAINT "direct_note_attachment_direct_note_id_fkey" FOREIGN KEY ("direct_note_id") REFERENCES "direct_note"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "direct_note_reaction" ADD CONSTRAINT "direct_note_reaction_reacted_by_id_fkey" FOREIGN KEY ("reacted_by_id") REFERENCES "account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "direct_note_reaction" ADD CONSTRAINT "direct_note_reaction_reacted_to_id_fkey" FOREIGN KEY ("reacted_to_id") REFERENCES "direct_note"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reaction" ADD CONSTRAINT "reaction_reacted_by_id_fkey" FOREIGN KEY ("reacted_by_id") REFERENCES "account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reaction" ADD CONSTRAINT "reaction_reacted_to_id_fkey" FOREIGN KEY ("reacted_to_id") REFERENCES "note"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bookmark" ADD CONSTRAINT "bookmark_note_id_fkey" FOREIGN KEY ("note_id") REFERENCES "note"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bookmark" ADD CONSTRAINT "bookmark_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "list" ADD CONSTRAINT "list_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "list_member" ADD CONSTRAINT "list_member_list_id_fkey" FOREIGN KEY ("list_id") REFERENCES "list"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "list_member" ADD CONSTRAINT "list_member_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "medium" ADD CONSTRAINT "medium_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account_avatar" ADD CONSTRAINT "account_avatar_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account_avatar" ADD CONSTRAINT "account_avatar_medium_id_fkey" FOREIGN KEY ("medium_id") REFERENCES "medium"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account_header" ADD CONSTRAINT "account_header_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account_header" ADD CONSTRAINT "account_header_medium_id_fkey" FOREIGN KEY ("medium_id") REFERENCES "medium"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "note_attachment" ADD CONSTRAINT "note_attachment_medium_id_fkey" FOREIGN KEY ("medium_id") REFERENCES "medium"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "note_attachment" ADD CONSTRAINT "note_attachment_note_id_fkey" FOREIGN KEY ("note_id") REFERENCES "note"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_recipient_id_fkey" FOREIGN KEY ("recipient_id") REFERENCES "account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

