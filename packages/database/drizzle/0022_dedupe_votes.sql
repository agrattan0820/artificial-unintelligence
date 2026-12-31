DELETE FROM "votes" AS newer
USING "votes" AS older
WHERE newer.id > older.id
  AND newer.user_id = older.user_id
  AND newer.generation_id = older.generation_id;
