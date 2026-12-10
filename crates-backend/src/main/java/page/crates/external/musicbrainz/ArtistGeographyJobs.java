package page.crates.external.musicbrainz;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.util.UUID;

@Component
@ConditionalOnProperty(name = "external.musicbrainz.geography-enabled", havingValue = "true", matchIfMissing = true)
public class ArtistGeographyJobs {
    private static final Logger log = LoggerFactory.getLogger(ArtistGeographyJobs.class);
    private final JdbcTemplate jdbc;
    private final ArtistGeographyResolver resolver;

    public ArtistGeographyJobs(JdbcTemplate jdbc, ArtistGeographyResolver resolver) {
        this.jdbc = jdbc;
        this.resolver = resolver;
    }

    private record Job(long id, String spotifyId, String name, UUID mbid) {}

    @Scheduled(initialDelay = 5000, fixedDelay = 300000)
    public void enqueueMissing() {
        jdbc.update("""
            INSERT INTO artist_geography(artist_id, status)
            SELECT a.id, 'pending' FROM artist a
            WHERE NOT EXISTS (SELECT 1 FROM artist_geography g WHERE g.artist_id = a.id)
              AND EXISTS (
                SELECT 1 FROM album_to_artist aa WHERE aa.artist_id = a.id
                  AND (EXISTS (SELECT 1 FROM library_album la WHERE la.album_id = aa.album_id AND la.state = 'ACTIVE')
                    OR EXISTS (SELECT 1 FROM crate_album ca JOIN crate c ON c.id = ca.crate_id
                                WHERE ca.album_id = aa.album_id AND c.state = 'ACTIVE'))
              )
            ORDER BY a.id LIMIT 50 ON CONFLICT DO NOTHING
            """);
    }

    @Scheduled(initialDelay = 15000, fixedDelay = 5000)
    public void processNext() {
        final var jobs = jdbc.query("""
            WITH next AS (
                SELECT artist_id FROM artist_geography
                WHERE status = 'pending' AND next_attempt_at <= CURRENT_TIMESTAMP
                ORDER BY next_attempt_at, artist_id LIMIT 1 FOR UPDATE SKIP LOCKED
            )
            UPDATE artist_geography g SET next_attempt_at = CURRENT_TIMESTAMP + INTERVAL '10 minutes'
            FROM next, artist a WHERE g.artist_id = next.artist_id AND a.id = g.artist_id
            RETURNING a.id, a.spotify_id, a.name, g.mbid
            """, (rs, row) -> new Job(rs.getLong("id"), rs.getString("spotify_id"), rs.getString("name"),
                    rs.getObject("mbid", UUID.class)));
        if (jobs.isEmpty()) return;
        final Job job = jobs.get(0);
        try {
            final var titles = jdbc.queryForList("""
                SELECT DISTINCT al.name FROM album al JOIN album_to_artist aa ON aa.album_id = al.id
                WHERE aa.artist_id = ? ORDER BY al.name LIMIT 3
                """, String.class, job.id());
            final var result = resolver.resolve(job.spotifyId(), job.name(), job.mbid(), titles);
            jdbc.update("""
                UPDATE artist_geography SET mbid = ?, country_code = ?, status = ?, source = ?,
                    checked_at = CURRENT_TIMESTAMP, next_attempt_at = CURRENT_TIMESTAMP + INTERVAL '30 days'
                WHERE artist_id = ?
                """, result.mbid(), result.countryCode(), result.status(), result.source(), job.id());
        } catch (RuntimeException e) {
            log.debug("MusicBrainz artist {} postponed: {}", job.id(), e.getMessage());
            jdbc.update("""
                UPDATE artist_geography SET next_attempt_at = CURRENT_TIMESTAMP + INTERVAL '15 minutes'
                WHERE artist_id = ?
                """, job.id());
        }
    }
}
