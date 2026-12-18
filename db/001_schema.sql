BEGIN;

CREATE TABLE IF NOT EXISTS circles (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL CHECK (btrim(name) <> ''),
    invite_token uuid NOT NULL UNIQUE DEFAULT gen_random_uuid()
);

CREATE TABLE IF NOT EXISTS recommendations (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    circle_id bigint NOT NULL REFERENCES circles(id) ON DELETE CASCADE,
    name varchar(60) NOT NULL CHECK (btrim(name) <> ''),
    address varchar(80) NOT NULL CHECK (btrim(address) <> ''),
    comment varchar(220) NOT NULL CHECK (btrim(comment) <> ''),
    author_name text NOT NULL CHECK (btrim(author_name) <> ''),
    category text NOT NULL DEFAULT 'Совет участника',
    map_x numeric NOT NULL CHECK (map_x BETWEEN 0 AND 100),
    map_y numeric NOT NULL CHECK (map_y BETWEEN 0 AND 100),
    created_at timestamptz NOT NULL DEFAULT now(),
    seed_key text,
    UNIQUE (circle_id, seed_key)
);

ALTER TABLE recommendations ADD COLUMN IF NOT EXISTS request_id uuid;
CREATE UNIQUE INDEX IF NOT EXISTS recommendations_circle_request_id
    ON recommendations (circle_id, request_id);

COMMIT;
