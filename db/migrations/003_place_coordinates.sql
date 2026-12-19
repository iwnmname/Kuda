-- +goose Up

-- The old offsets were random percentages, not geographic coordinates.
ALTER TABLE recommendations
    DROP COLUMN map_x,
    DROP COLUMN map_y,
    ADD COLUMN latitude double precision CHECK (latitude BETWEEN -90 AND 90),
    ADD COLUMN longitude double precision CHECK (longitude BETWEEN -180 AND 180),
    ADD CONSTRAINT complete_point CHECK ((latitude IS NULL) = (longitude IS NULL));
