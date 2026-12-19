-- name: CreateAccount :one
INSERT INTO accounts (login, display_name, password_hash)
VALUES ($1, $2, $3)
ON CONFLICT (login) DO NOTHING
RETURNING id, display_name AS name;

-- name: AccountByLogin :one
SELECT id, display_name AS name, password_hash FROM accounts WHERE login = $1;

-- name: CurrentAccount :one
SELECT id, display_name AS name FROM accounts WHERE id = $1;

-- name: UpgradePassword :exec
UPDATE accounts SET password_hash = sqlc.arg(new_hash)
WHERE id = sqlc.arg(id) AND password_hash = sqlc.arg(old_hash);
