-- name: ListCircles :many
SELECT c.id, c.name, c.invite_token::text AS invite
FROM circles c
JOIN circle_members m ON c.id = m.circle_id
WHERE m.account_id = $1
ORDER BY c.id DESC;

-- name: CreateCircle :one
WITH created AS (
    INSERT INTO circles (name) VALUES ($1) RETURNING id, name, invite_token
), member AS (
    INSERT INTO circle_members (account_id, circle_id) SELECT sqlc.arg(account_id)::bigint, id FROM created
)
SELECT id, name, invite_token::text AS invite FROM created;

-- name: InvitationName :one
SELECT name FROM circles
WHERE invite_token = sqlc.arg(token)::text::uuid
AND EXISTS (SELECT 1 FROM circle_members WHERE circle_id = circles.id);

-- name: JoinCircle :one
WITH invited AS (
    SELECT id, name, invite_token FROM circles
    WHERE invite_token = sqlc.arg(token)::text::uuid
    AND EXISTS (SELECT 1 FROM circle_members WHERE circle_id = circles.id)
), member AS (
    INSERT INTO circle_members (account_id, circle_id)
    SELECT sqlc.arg(account_id)::bigint, id FROM invited ON CONFLICT DO NOTHING
)
SELECT id, name, invite_token::text AS invite FROM invited;

-- name: IsMember :one
SELECT EXISTS (SELECT 1 FROM circle_members WHERE account_id = $1 AND circle_id = $2);
