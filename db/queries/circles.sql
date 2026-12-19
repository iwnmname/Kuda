-- name: ListCircles :many
SELECT c.id, c.name, c.kind, coalesce(c.owner_id, 0)::bigint AS owner_id,
       CASE WHEN c.kind = 'circle' AND c.owner_id = m.account_id THEN c.invite_token::text ELSE '' END::text AS invite
FROM circles c
JOIN circle_members m ON c.id = m.circle_id
WHERE m.account_id = $1
ORDER BY c.id DESC;

-- name: CreateCircle :one
WITH created AS (
    INSERT INTO circles (name, owner_id, kind) VALUES ($1, sqlc.arg(account_id)::bigint, $2)
    RETURNING *
), member AS (
    INSERT INTO circle_members (account_id, circle_id) SELECT owner_id, id FROM created
)
SELECT id, name, kind, coalesce(owner_id,0)::bigint AS owner_id,
       CASE WHEN kind = 'circle' THEN invite_token::text ELSE '' END::text AS invite
FROM created;

-- name: InvitationName :one
SELECT name FROM circles
WHERE kind = 'circle' AND invite_token = sqlc.arg(token)::text::uuid AND owner_id IS NOT NULL;

-- name: JoinCircle :one
WITH invited AS (
    SELECT * FROM circles
    WHERE kind = 'circle' AND invite_token = sqlc.arg(token)::text::uuid AND owner_id IS NOT NULL
    FOR UPDATE
), member AS (
    INSERT INTO circle_members (account_id, circle_id)
    SELECT sqlc.arg(account_id)::bigint, id FROM invited ON CONFLICT DO NOTHING
)
SELECT id, name, kind, coalesce(owner_id,0)::bigint AS owner_id,
       CASE WHEN owner_id = sqlc.arg(account_id)::bigint THEN invite_token::text ELSE '' END::text AS invite
FROM invited;

-- name: IsMember :one
SELECT EXISTS (SELECT 1 FROM circle_members WHERE account_id = $1 AND circle_id = $2);

-- name: Members :many
SELECT a.id, a.display_name AS name, a.avatar
FROM accounts a JOIN circle_members m ON a.id = m.account_id
WHERE m.circle_id = $1 AND EXISTS (
    SELECT FROM circle_members v WHERE v.circle_id = m.circle_id AND v.account_id = sqlc.arg(viewer)
)
ORDER BY a.id;

-- name: RevokeInvite :execrows
UPDATE circles SET invite_token = gen_random_uuid()
WHERE id = $1 AND owner_id = sqlc.arg(viewer)::bigint AND kind = 'circle';

-- name: RemoveMember :execrows
WITH owned AS (
    UPDATE circles SET invite_token = gen_random_uuid()
    WHERE id = sqlc.arg(circle_id) AND owner_id = sqlc.arg(viewer)::bigint
      AND kind = 'circle' AND owner_id <> sqlc.arg(member)::bigint
      AND EXISTS (SELECT FROM circle_members m WHERE m.circle_id = circles.id AND m.account_id = sqlc.arg(member))
    RETURNING id
)
DELETE FROM circle_members AS target WHERE target.circle_id IN (SELECT id FROM owned) AND target.account_id = sqlc.arg(member);

-- name: UpdateCollection :execrows
UPDATE circles SET name = $1, kind = sqlc.arg(kind)::text,
    published_at = CASE WHEN sqlc.arg(kind)::text = 'public' THEN coalesce(published_at, now()) END
WHERE id = $2 AND owner_id = sqlc.arg(viewer)::bigint AND kind IN ('private','public');

-- name: DeleteCollection :execrows
DELETE FROM circles WHERE id = $1 AND owner_id = sqlc.arg(viewer)::bigint AND kind IN ('private','public');
