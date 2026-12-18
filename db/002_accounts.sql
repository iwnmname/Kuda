BEGIN;

CREATE TABLE IF NOT EXISTS accounts (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    login text NOT NULL UNIQUE,
    display_name varchar(60) NOT NULL,
    password_hash text NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
    token_hash bytea PRIMARY KEY,
    account_id bigint NOT NULL REFERENCES accounts ON DELETE CASCADE,
    expires_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS circle_members (
    account_id bigint NOT NULL REFERENCES accounts ON DELETE CASCADE,
    circle_id bigint NOT NULL REFERENCES circles ON DELETE CASCADE,
    PRIMARY KEY (account_id, circle_id)
);

COMMIT;
