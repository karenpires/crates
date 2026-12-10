package page.crates.repository;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.stereotype.Repository;
import page.crates.entity.Album;
import page.crates.entity.LibraryAlbum;
import page.crates.entity.SpotifyUser;

import java.time.Instant;
import java.util.Optional;

@Repository
public interface LibraryAlbumRepository extends JpaRepository<LibraryAlbum, Long> {
    @Query("SELECT l " +
           "FROM LibraryAlbum l " +
           "WHERE l.state = page.crates.entity.enums.State.ACTIVE " +
           "  AND l.spotifyUser = :spotifyUser " +
           "ORDER BY l.addedAt DESC, l.id DESC")
    Page<LibraryAlbum> findActiveBySpotifyUser(SpotifyUser spotifyUser, Pageable pageable);

    @Query(value = "SELECT l.* " +
                   "FROM library_album l " +
                   "JOIN album a on l.album_id = a.id " +
                   "WHERE l.state = 'ACTIVE' " +
                   "  AND l.spotify_user_id = :spotifyUserId " +
                   "  AND (a.name ILIKE CONCAT('%', :search, '%') " +
                   "    OR TO_CHAR(a.release_date, 'YYYY') = :search " +
                   "    OR EXISTS (SELECT 1 FROM album_to_artist ata JOIN artist ar ON ar.id = ata.artist_id " +
                   "      WHERE ata.album_id = a.id AND ar.name ILIKE CONCAT('%', :search, '%'))) " +
                   "ORDER BY l.added_at DESC", nativeQuery = true)
    Page<LibraryAlbum> findActiveBySpotifyUserAndSearchTerm(Long spotifyUserId, String search, Pageable pageable);

    @Query(value = "SELECT * " +
                   "FROM library_album l " +
                   "WHERE l.state = 'ACTIVE' " +
                   "  AND l.spotify_user_id = :spotifyUserId " +
                   "  AND NOT EXISTS (SELECT * " +
                   "    FROM crate_album ca " +
                   "    JOIN crate cr ON ca.crate_id = cr.id " +
                   "    WHERE ca.album_id = l.album_id " +
                   "      AND cr.state = 'ACTIVE') " +
                   "ORDER BY l.added_at DESC", nativeQuery = true)
    Page<LibraryAlbum> findActiveUncratedBySpotifyUser(Long spotifyUserId, Pageable pageable);

    @Query(value = "SELECT l.* " +
                   "FROM library_album l " +
                   "JOIN album a on l.album_id = a.id " +
                   "WHERE l.state = 'ACTIVE' " +
                   "  AND l.spotify_user_id = :spotifyUserId " +
                   "  AND NOT EXISTS (SELECT * " +
                   "    FROM crate_album ca " +
                   "    JOIN crate cr ON ca.crate_id = cr.id " +
                   "    WHERE ca.album_id = l.album_id " +
                   "      AND cr.state = 'ACTIVE') " +
                   "  AND (a.name ILIKE CONCAT('%', :search, '%') " +
                   "    OR TO_CHAR(a.release_date, 'YYYY') = :search " +
                   "    OR EXISTS (SELECT 1 FROM album_to_artist ata JOIN artist ar ON ar.id = ata.artist_id " +
                   "      WHERE ata.album_id = a.id AND ar.name ILIKE CONCAT('%', :search, '%'))) " +
                   "ORDER BY l.added_at DESC", nativeQuery = true)
    Page<LibraryAlbum> findActiveUncratedBySpotifyUserAndSearchTerm(Long spotifyUserId, String search, Pageable pageable);

    @Modifying
    @Query("""
            UPDATE LibraryAlbum l SET l.state = page.crates.entity.enums.State.ARCHIVED, l.archivedAt = :archivedAt
            WHERE l.id = :id AND l.state = page.crates.entity.enums.State.ACTIVE
            """)
    void archiveActive(Long id, Instant archivedAt);

    Optional<LibraryAlbum> findOneByAlbumAndSpotifyUser(Album album, SpotifyUser spotifyUser);
    
    @Query("SELECT l " +
           "FROM LibraryAlbum l " +
           "WHERE l.state = page.crates.entity.enums.State.ACTIVE " +
           "  AND l.spotifyUser.id = :spotifyUserId " +
           "ORDER BY l.addedAt DESC")
    Page<LibraryAlbum> findRecentActiveBySpotifyUserId(Long spotifyUserId, Pageable pageable);
}
