package page.crates.service;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;

@Service
public class ArtistGeographyService {
    private static final Set<String> COUNTRIES = Set.of(Locale.getISOCountries());
    private static final String OWNED_ALBUMS = """
        SELECT album_id FROM library_album WHERE spotify_user_id = ? AND state = 'ACTIVE'
        UNION SELECT ca.album_id FROM crate_album ca JOIN crate c ON c.id = ca.crate_id
          WHERE c.user_id = ? AND c.state = 'ACTIVE'
        """;
    private static final String CRATE_ALBUMS = "SELECT album_id FROM crate_album WHERE crate_id = ?";
    private final JdbcTemplate jdbc;
    private final CrateService crates;
    private final CurrentUserService currentUser;

    public ArtistGeographyService(JdbcTemplate jdbc, CrateService crates, CurrentUserService currentUser) {
        this.jdbc = jdbc;
        this.crates = crates;
        this.currentUser = currentUser;
    }

    public record Metadata(long artistId, String name, UUID mbid, String countryCode, String status,
                           String source, boolean editable) {}
    public record Correction(UUID mbid, String countryCode) {}

    public List<Metadata> list(Long crateId) {
        final long userId = currentUser.getCurrentUser().getId();
        final boolean editable;
        final String albums;
        final Object[] parameters;
        if (crateId == null) {
            editable = true;
            albums = OWNED_ALBUMS;
            parameters = new Object[]{userId, userId, userId};
        } else {
            editable = crates.getCrate(crateId).getUser().getId().equals(userId);
            albums = CRATE_ALBUMS;
            parameters = new Object[]{userId, crateId};
        }
        return jdbc.query("""
            SELECT DISTINCT a.id, a.name,
                CASE WHEN o.artist_id IS NULL THEN g.mbid ELSE o.mbid END AS mbid,
                CASE WHEN o.artist_id IS NULL THEN g.country_code ELSE o.country_code END AS country_code,
                CASE WHEN o.artist_id IS NULL THEN COALESCE(g.status, 'pending') ELSE 'manual' END AS status,
                CASE WHEN o.artist_id IS NULL THEN g.source ELSE 'manual' END AS source
            FROM artist a
            JOIN album_to_artist aa ON aa.artist_id = a.id
            LEFT JOIN artist_geography g ON g.artist_id = a.id
            LEFT JOIN artist_geography_override o ON o.artist_id = a.id AND o.spotify_user_id = ?
            WHERE aa.album_id IN (%s)
            ORDER BY a.name, a.id
            """.formatted(albums), (rs, n) -> new Metadata(rs.getLong("id"), rs.getString("name"),
                rs.getObject("mbid", UUID.class), rs.getString("country_code"), rs.getString("status"),
                rs.getString("source"), editable), parameters);
    }

    public int refreshAlbum(long albumId, Long crateId) {
        final long userId = currentUser.getCurrentUser().getId();
        final Boolean allowed;
        if (crateId == null) {
            allowed = jdbc.queryForObject("SELECT ? IN (" + OWNED_ALBUMS + ")",
                    Boolean.class, albumId, userId, userId);
        } else {
            crates.getCrate(crateId);
            allowed = jdbc.queryForObject(
                    "SELECT EXISTS (SELECT 1 FROM crate_album WHERE album_id = ? AND crate_id = ?)",
                    Boolean.class, albumId, crateId);
        }
        if (!Boolean.TRUE.equals(allowed)) throw new ResponseStatusException(HttpStatus.NOT_FOUND);

        return jdbc.update("""
            INSERT INTO artist_geography(artist_id, status)
            SELECT aa.artist_id, 'pending' FROM album_to_artist aa WHERE aa.album_id = ?
            ON CONFLICT (artist_id) DO UPDATE SET status = 'pending', next_attempt_at = CURRENT_TIMESTAMP
            WHERE artist_geography.status <> 'pending'
              AND (artist_geography.checked_at IS NULL
                OR artist_geography.checked_at <= CURRENT_TIMESTAMP - INTERVAL '1 hour')
            """, albumId);
    }

    public void correct(long artistId, Correction correction) {
        final long userId = authorizeArtist(artistId);
        final String country = correction.countryCode();
        if (country != null && !COUNTRIES.contains(country)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid ISO country code");
        }
        jdbc.update("""
            INSERT INTO artist_geography_override(spotify_user_id, artist_id, mbid, country_code)
            VALUES (?, ?, ?, ?) ON CONFLICT (spotify_user_id, artist_id) DO UPDATE
            SET mbid = EXCLUDED.mbid, country_code = EXCLUDED.country_code, updated_at = CURRENT_TIMESTAMP
            """, userId, artistId, correction.mbid(), country);
    }

    public void reset(long artistId) {
        final long userId = authorizeArtist(artistId);
        jdbc.update("DELETE FROM artist_geography_override WHERE spotify_user_id = ? AND artist_id = ?",
                userId, artistId);
    }

    private long authorizeArtist(long artistId) {
        final long userId = currentUser.getCurrentUser().getId();
        final Boolean allowed = jdbc.queryForObject("""
            SELECT EXISTS (SELECT 1 FROM album_to_artist WHERE artist_id = ? AND album_id IN (%s))
            """.formatted(OWNED_ALBUMS), Boolean.class, artistId, userId, userId);
        if (!Boolean.TRUE.equals(allowed)) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        return userId;
    }
}
