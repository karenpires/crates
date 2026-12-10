package page.crates.service;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class PersonalAlbumNoteService {
    private final JdbcTemplate jdbc;
    private final CurrentUserService currentUser;

    public PersonalAlbumNoteService(JdbcTemplate jdbc, CurrentUserService currentUser) {
        this.jdbc = jdbc;
        this.currentUser = currentUser;
    }

    private record NoteKey(long userId, long albumId) {}
    public record Note(String text) {}
    public record ImportResult(String text, boolean imported) {}

    public Note get(String spotifyId) {
        return new Note(read(key(spotifyId)));
    }

    public Note save(String spotifyId, String text) {
        validate(text);
        write(key(spotifyId), text);
        return new Note(text);
    }

    public void delete(String spotifyId) {
        write(key(spotifyId), null);
    }

    @Transactional
    public ImportResult importLegacy(String spotifyId, String text) {
        validate(text);
        final NoteKey key = key(spotifyId);
        final boolean imported = jdbc.update("""
                INSERT INTO personal_album_note(spotify_user_id, album_id, note_text)
                VALUES (?, ?, ?) ON CONFLICT (spotify_user_id, album_id) DO NOTHING
                """, key.userId(), key.albumId(), text) == 1;
        return new ImportResult(imported ? text : read(key), imported);
    }

    private String read(NoteKey key) {
        return jdbc.query("""
                SELECT note_text FROM personal_album_note WHERE spotify_user_id = ? AND album_id = ?
                """, rs -> rs.next() ? rs.getString(1) : null, key.userId(), key.albumId());
    }

    private void write(NoteKey key, String text) {
        jdbc.update("""
                INSERT INTO personal_album_note(spotify_user_id, album_id, note_text)
                VALUES (?, ?, ?)
                ON CONFLICT (spotify_user_id, album_id) DO UPDATE
                SET note_text = EXCLUDED.note_text, updated_at = CURRENT_TIMESTAMP
                """, key.userId(), key.albumId(), text);
    }

    private NoteKey key(String spotifyId) {
        final Long albumId = jdbc.query("SELECT id FROM album WHERE spotify_id = ?",
                rs -> rs.next() ? rs.getLong(1) : null, spotifyId);
        if (albumId == null) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Album not found");
        return new NoteKey(currentUser.getCurrentUser().getId(), albumId);
    }

    private static void validate(String text) {
        if (text == null || text.isBlank() || text.length() > 10000 || text.indexOf('\0') >= 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "A note must contain 1 to 10000 characters");
        }
    }
}
