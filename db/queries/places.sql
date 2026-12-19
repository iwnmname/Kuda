-- name: ListPlaces :many
SELECT id, name, address, comment, author_name AS author, category, latitude, longitude
FROM recommendations WHERE circle_id = $1 ORDER BY id DESC;

-- name: CreatePlace :one
INSERT INTO recommendations AS rec
    (circle_id, request_id, name, address, comment, author_name, latitude, longitude)
VALUES ($1, sqlc.arg(request_id)::text::uuid, $2, $3, $4, $5, $6, $7)
ON CONFLICT (circle_id, request_id) DO UPDATE SET request_id = EXCLUDED.request_id
WHERE (rec.name, rec.address, rec.comment, rec.author_name, rec.latitude, rec.longitude)
      IS NOT DISTINCT FROM
      (EXCLUDED.name, EXCLUDED.address, EXCLUDED.comment, EXCLUDED.author_name, EXCLUDED.latitude, EXCLUDED.longitude)
RETURNING id, name, address, comment, author_name AS author, category, latitude, longitude;
