-- Moves the accounts frozen before this version to frozen_account and deletes everything related to them.
-- This cannot be undone. Take a backup first.
-- There is no BEGIN: Prisma runs the file as one transaction, and an explicit one would hide the cause of a failure.
-- The conditions are the same as those of PrismaFrozenAccountRepository.create.

-- Rows added meanwhile would escape the conditions below.
LOCK TABLE "account", "note", "note_attachment", "direct_note", "direct_note_attachment", "medium", "frozen_account" IN SHARE ROW EXCLUSIVE MODE;

-- Posts of others that are left without a text, a contents warning, an attachment and a renoted note.
WITH RECURSIVE "blank" AS (
    SELECT n."id", n."renote_id" FROM "note" n
    WHERE n."text" = '' AND n."contents_warning_comment" = ''
      AND NOT EXISTS (
        SELECT 1 FROM "note_attachment" a
        JOIN "medium" m ON m."id" = a."medium_id"
        JOIN "account" o ON o."id" = m."author_id"
        WHERE a."note_id" = n."id" AND a."deleted_at" IS NULL AND o."frozen" = 0
      )
), "emptied" AS (
    SELECT b."id" FROM "blank" b
    JOIN "note" r ON r."id" = b."renote_id"
    JOIN "account" o ON o."id" = r."author_id"
    WHERE o."frozen" <> 0
    UNION
    SELECT b."id" FROM "blank" b
    JOIN "note_attachment" a ON a."note_id" = b."id"
    JOIN "medium" m ON m."id" = a."medium_id"
    JOIN "account" o ON o."id" = m."author_id"
    WHERE b."renote_id" IS NULL AND o."frozen" <> 0
    UNION
    SELECT b."id" FROM "emptied" e JOIN "blank" b ON b."renote_id" = e."id"
)
DELETE FROM "note" WHERE "id" IN (SELECT "id" FROM "emptied");

DELETE FROM "direct_note" d
WHERE d."text" = '' AND d."contents_warning_comment" = ''
  AND EXISTS (
    SELECT 1 FROM "direct_note_attachment" a
    JOIN "medium" m ON m."id" = a."medium_id"
    JOIN "account" o ON o."id" = m."author_id"
    WHERE a."direct_note_id" = d."id" AND o."frozen" <> 0
  )
  AND NOT EXISTS (
    SELECT 1 FROM "direct_note_attachment" a
    JOIN "medium" m ON m."id" = a."medium_id"
    JOIN "account" o ON o."id" = m."author_id"
    WHERE a."direct_note_id" = d."id" AND a."deleted_at" IS NULL AND o."frozen" = 0
  );

-- When they were frozen is not recorded, so the time of this migration is used.
INSERT INTO "frozen_account" ("id", "name", "mail", "passphrase_hash", "role", "frozen_at")
SELECT "id", "name", "mail", "passphrase_hash", "role", now() AT TIME ZONE 'UTC'
FROM "account" WHERE "frozen" <> 0;

DELETE FROM "account" WHERE "frozen" <> 0;
