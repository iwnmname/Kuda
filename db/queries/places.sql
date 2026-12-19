-- name: ListPlaces :many
-- All readers (including bookmarks) check current visibility on every request.
-- 'mine' deliberately exposes only the caller's own records after removal.
SELECT r.id, r.name, r.address, r.comment, r.category, r.latitude, r.longitude, r.branch_id,
       coalesce(a.display_name, r.author_name)::text AS author, coalesce(a.avatar, '')::text AS avatar,
       coalesce(r.author_id,0)::bigint AS author_id, r.circle_id, c.kind,
       CASE WHEN m.account_id IS NULL AND c.kind <> 'public' THEN '' ELSE c.name END::text AS source,
       coalesce(m.account_id IS NOT NULL AND r.author_id = sqlc.arg(viewer)::bigint,false)::boolean AS editable,
       coalesce(c.owner_id = sqlc.arg(viewer) OR r.author_id = sqlc.arg(viewer),false)::boolean AS removable,
       (b.place_id IS NOT NULL)::boolean AS saved,
       greatest(r.created_at, c.published_at)::timestamptz AS posted
FROM recommendations r
JOIN circles c ON c.id = r.circle_id
LEFT JOIN accounts a ON a.id = r.author_id
LEFT JOIN circle_members m ON m.circle_id = c.id AND m.account_id = sqlc.arg(viewer)
LEFT JOIN bookmarks b ON b.place_id = r.id AND b.account_id = sqlc.arg(viewer)
LEFT JOIN follows f ON f.author_id = c.owner_id AND f.account_id = sqlc.arg(viewer)
WHERE CASE sqlc.arg(scope)::text
    WHEN 'circle' THEN m.account_id IS NOT NULL AND c.id = sqlc.arg(target)::bigint
    WHEN 'created' THEN m.account_id IS NOT NULL AND r.id = sqlc.arg(target)
    WHEN 'mine' THEN r.author_id = sqlc.arg(viewer)
    WHEN 'saved' THEN b.place_id IS NOT NULL AND (m.account_id IS NOT NULL OR c.kind = 'public')
    WHEN 'public' THEN c.kind = 'public' AND c.owner_id = sqlc.arg(target)
    WHEN 'feed' THEN c.kind = 'public' AND f.account_id IS NOT NULL
    WHEN 'map' THEN m.account_id IS NOT NULL OR (c.kind = 'public' AND f.account_id IS NOT NULL)
    ELSE false END
ORDER BY CASE WHEN sqlc.arg(scope) = 'saved' THEN b.created_at
              WHEN sqlc.arg(scope) = 'feed' THEN greatest(r.created_at, c.published_at) END DESC, r.id DESC;

-- name: CreatePlace :one
INSERT INTO recommendations AS rec
    (circle_id, request_id, name, address, comment, author_name, author_id, latitude, longitude, category, branch_id)
SELECT sqlc.arg(circle_id)::bigint, sqlc.arg(request_id)::text::uuid,
       sqlc.arg(name)::text, sqlc.arg(address)::text, sqlc.arg(comment)::text, sqlc.arg(author_name)::text,
       sqlc.arg(author_id)::bigint, sqlc.narg(latitude)::float8, sqlc.narg(longitude)::float8,
       sqlc.arg(category)::text, sqlc.arg(branch_id)::text
WHERE EXISTS (SELECT FROM circle_members m
    WHERE m.account_id = sqlc.arg(author_id) AND m.circle_id = sqlc.arg(circle_id) FOR KEY SHARE)
ON CONFLICT (circle_id, request_id) DO UPDATE SET request_id = EXCLUDED.request_id
WHERE (rec.name, rec.address, rec.comment, rec.author_id, rec.latitude, rec.longitude, rec.category, rec.branch_id)
      IS NOT DISTINCT FROM
      (EXCLUDED.name, EXCLUDED.address, EXCLUDED.comment, EXCLUDED.author_id, EXCLUDED.latitude, EXCLUDED.longitude, EXCLUDED.category, EXCLUDED.branch_id)
RETURNING id;

-- name: EditPlace :execrows
UPDATE recommendations r SET comment = $1 WHERE r.id = $2 AND r.author_id = sqlc.arg(viewer)::bigint
AND EXISTS (SELECT FROM circle_members m WHERE m.circle_id = r.circle_id AND m.account_id = sqlc.arg(viewer) FOR KEY SHARE);

-- name: DeletePlace :execrows
DELETE FROM recommendations r WHERE r.id = $1
AND (r.author_id = sqlc.arg(viewer)::bigint OR EXISTS (
    SELECT FROM circles c WHERE c.id = r.circle_id AND c.owner_id = sqlc.arg(viewer)
));

-- name: SavePlace :execrows
INSERT INTO bookmarks (account_id, place_id)
SELECT sqlc.arg(viewer)::bigint, r.id FROM recommendations r JOIN circles c ON c.id = r.circle_id
WHERE r.id = sqlc.arg(place)::bigint AND r.author_id IS DISTINCT FROM sqlc.arg(viewer)
AND (c.kind = 'public' OR EXISTS (
    SELECT FROM circle_members m WHERE m.circle_id = c.id AND m.account_id = sqlc.arg(viewer)
))
ON CONFLICT (account_id, place_id) DO UPDATE SET place_id = EXCLUDED.place_id;

-- name: UnsavePlace :exec
DELETE FROM bookmarks WHERE account_id = $1 AND place_id = $2;
