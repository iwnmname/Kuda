-- +goose Up

CREATE TABLE IF NOT EXISTS accounts (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    login text NOT NULL UNIQUE,
    display_name varchar(60) NOT NULL,
    password_hash text NOT NULL
);

CREATE TABLE IF NOT EXISTS web_sessions (
    token text PRIMARY KEY,
    data bytea NOT NULL,
    expiry timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS web_sessions_expiry ON web_sessions (expiry);

CREATE TABLE IF NOT EXISTS circle_members (
    account_id bigint NOT NULL REFERENCES accounts ON DELETE CASCADE,
    circle_id bigint NOT NULL REFERENCES circles ON DELETE CASCADE,
    PRIMARY KEY (account_id, circle_id)
);
