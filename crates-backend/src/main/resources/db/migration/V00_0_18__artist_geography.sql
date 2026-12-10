CREATE TABLE artist_geography (
    artist_id BIGINT PRIMARY KEY REFERENCES artist(id) ON DELETE CASCADE,
    mbid UUID,
    country_code VARCHAR(2) CHECK (country_code ~ '^[A-Z]{2}$'),
    status VARCHAR(24) NOT NULL CHECK (status IN ('pending', 'matched', 'uncertain', 'not_found')),
    source VARCHAR(32),
    checked_at TIMESTAMPTZ,
    next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX artist_geography_queue_idx ON artist_geography(next_attempt_at, artist_id)
    WHERE status = 'pending';

CREATE TABLE artist_geography_override (
    spotify_user_id BIGINT REFERENCES spotify_user(id) ON DELETE CASCADE,
    artist_id BIGINT REFERENCES artist(id) ON DELETE CASCADE,
    mbid UUID,
    country_code VARCHAR(2) CHECK (country_code ~ '^[A-Z]{2}$'),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (spotify_user_id, artist_id)
);

CREATE TABLE musicbrainz_request_gate (
    id SMALLINT PRIMARY KEY CHECK (id = 1),
    next_request_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO musicbrainz_request_gate(id) VALUES (1);
