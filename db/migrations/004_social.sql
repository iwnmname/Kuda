-- +goose Up
ALTER TABLE accounts
    ADD COLUMN bio text NOT NULL DEFAULT '',
    ADD COLUMN avatar text NOT NULL DEFAULT '';

ALTER TABLE circles
    ADD COLUMN owner_id bigint REFERENCES accounts(id),
    ADD COLUMN kind text NOT NULL DEFAULT 'circle' CHECK (kind IN ('circle','private','public')),
    ADD COLUMN created_at timestamptz NOT NULL DEFAULT now(),
    ADD COLUMN published_at timestamptz,
    ADD CONSTRAINT publication_time CHECK ((kind = 'public') = (published_at IS NOT NULL));

-- The old schema recorded neither the creator nor join order. Never guess a
-- privileged user from the smallest account ID in a multi-member circle.
UPDATE circles SET owner_id = m.owner_id
FROM (SELECT circle_id, min(account_id) owner_id FROM circle_members
      GROUP BY circle_id HAVING count(*) = 1) m
WHERE circles.id = m.circle_id;

ALTER TABLE recommendations
    ADD COLUMN author_id bigint REFERENCES accounts(id),
    ADD COLUMN branch_id text NOT NULL DEFAULT '';
-- Retain historical display names for rows with no reliable author ID.
CREATE INDEX recommendations_author ON recommendations(author_id);
CREATE INDEX circles_owner ON circles(owner_id);
CREATE INDEX circle_members_circle ON circle_members(circle_id);

CREATE TABLE bookmarks (
    account_id bigint NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    place_id bigint NOT NULL REFERENCES recommendations(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (account_id, place_id)
);

CREATE TABLE follows (
    account_id bigint NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    author_id bigint NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (account_id, author_id),
    CHECK (account_id <> author_id)
);
