-- name: CreateAccount :one
INSERT INTO accounts (login, display_name, password_hash)
VALUES ($1, $2, $3)
ON CONFLICT (login) DO NOTHING
RETURNING id, display_name AS name, bio, avatar;

-- name: AccountByLogin :one
SELECT id, display_name AS name, bio, avatar, password_hash FROM accounts WHERE login = $1;

-- name: CurrentAccount :one
SELECT id, display_name AS name, bio, avatar FROM accounts WHERE id = $1;

-- name: UpdateProfile :exec
UPDATE accounts SET display_name = $1, bio = $2, avatar = $3 WHERE id = $4;

-- name: ListAuthors :many
SELECT a.id, a.display_name AS name, a.bio, a.avatar,
    EXISTS (SELECT FROM follows f WHERE f.author_id = a.id AND f.account_id = sqlc.arg(viewer)) AS following,
    (SELECT count(*) FROM circles c WHERE c.owner_id = a.id AND c.kind = 'public') AS publications
FROM accounts a
WHERE EXISTS (SELECT FROM circles c WHERE c.owner_id = a.id AND c.kind = 'public')
   OR EXISTS (SELECT FROM follows f WHERE f.author_id = a.id AND f.account_id = sqlc.arg(viewer))
ORDER BY a.display_name, a.id;

-- name: PublicAuthor :one
SELECT a.id, a.display_name AS name, a.bio, a.avatar FROM accounts a
WHERE a.id = $1 AND EXISTS (SELECT FROM circles c WHERE c.owner_id = a.id AND c.kind = 'public');

-- name: PublicCollections :many
SELECT id, name FROM circles WHERE owner_id = sqlc.arg(author)::bigint AND kind = 'public'
ORDER BY published_at DESC, id DESC;

-- name: Follow :execrows
INSERT INTO follows (account_id, author_id)
SELECT sqlc.arg(viewer)::bigint, sqlc.arg(author)::bigint
WHERE sqlc.arg(viewer) <> sqlc.arg(author)
AND EXISTS (SELECT FROM circles c WHERE c.owner_id = sqlc.arg(author) AND c.kind = 'public')
ON CONFLICT (account_id, author_id) DO UPDATE SET author_id = EXCLUDED.author_id;

-- name: Unfollow :exec
DELETE FROM follows WHERE account_id = $1 AND author_id = $2;
