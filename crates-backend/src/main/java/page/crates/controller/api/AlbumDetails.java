package page.crates.controller.api;

import page.crates.spotify.client.api.Album;
import page.crates.spotify.client.api.Artist;
import page.crates.spotify.client.api.Track;
import java.util.List;

public record AlbumDetails(String name, List<String> artists, String releaseDate, String albumType,
                           List<TrackDetails> tracks) {

    public static AlbumDetails from(Album album, List<TrackDetails> tracks) {
        return new AlbumDetails(album.getName(), artistNames(album.getArtists()), album.getReleaseDate(),
                album.getAlbumType(), tracks);
    }

    private static List<String> artistNames(List<Artist> artists) {
        return artists == null ? List.of() : artists.stream().map(Artist::getName).toList();
    }

    public record TrackDetails(String id, String name, List<String> artists, int discNumber, int trackNumber,
                               int durationMs, boolean explicit) {
        public static TrackDetails from(Track track) {
            return new TrackDetails(track.getId(), track.getName(), artistNames(track.getArtists()),
                    track.getDiscNumber(), track.getTrackNumber(), track.getDurationMs(),
                    Boolean.TRUE.equals(track.getExplicit()));
        }
    }
}
