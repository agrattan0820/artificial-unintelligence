DELETE FROM "votes" AS newer
USING "votes" AS older
WHERE newer.id > older.id
  AND newer.user_id = older.user_id
  AND newer.generation_id = older.generation_id;
--> statement-breakpoint
ALTER TABLE "votes" ADD CONSTRAINT "votes_user_id_generation_id_unique" UNIQUE("user_id","generation_id");
