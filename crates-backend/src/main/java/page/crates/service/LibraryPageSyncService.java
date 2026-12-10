package page.crates.service;

import org.springframework.data.domain.Page;
import java.util.List;
import page.crates.entity.SpotifyUser;
import page.crates.spotify.client.Context;
import page.crates.spotify.client.api.LibraryAlbum;

public interface LibraryPageSyncService {
    boolean processPage(Page<LibraryAlbum> albumPage, SpotifyUser user);

    List<page.crates.entity.LibraryAlbum> findRemovals(Page<page.crates.entity.LibraryAlbum> libraryAlbumPage,
                         SpotifyUser user,
                         Context context);

    void archiveRemoved(List<page.crates.entity.LibraryAlbum> albums);
}
