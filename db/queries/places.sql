-- name: ListPlaces :many
SELECT id, name, address, comment, author_name AS author, category,
       map_x::float8 AS x, map_y::float8 AS y
FROM recommendations WHERE circle_id = $1 ORDER BY id DESC;

-- name: CreatePlace :one
INSERT INTO recommendations AS rec
    (circle_id, request_id, name, address, comment, author_name, map_x, map_y)
VALUES ($1, sqlc.arg(request_id)::text::uuid, $2, $3, $4, $5,
        12 + floor(random()*77), 18 + floor(random()*69))
ON CONFLICT (circle_id, request_id) DO UPDATE SET request_id = EXCLUDED.request_id
WHERE (rec.name, rec.address, rec.comment, rec.author_name) =
      (EXCLUDED.name, EXCLUDED.address, EXCLUDED.comment, EXCLUDED.author_name)
RETURNING id, name, address, comment, author_name AS author, category,
          map_x::float8 AS x, map_y::float8 AS y;
