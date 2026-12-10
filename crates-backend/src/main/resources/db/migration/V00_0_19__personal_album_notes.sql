CREATE TABLE personal_album_note (
    spotify_user_id BIGINT NOT NULL REFERENCES spotify_user(id) ON DELETE CASCADE,
    album_id BIGINT NOT NULL REFERENCES album(id) ON DELETE CASCADE,
    note_text TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (spotify_user_id, album_id),
    CHECK (note_text IS NULL OR char_length(note_text) BETWEEN 1 AND 10000)
);

CREATE INDEX personal_album_note_album_idx ON personal_album_note (album_id);

-- A deletion clears the text and keeps the key so that an older browser
-- cannot restore a deleted note through the one-time import endpoint.
