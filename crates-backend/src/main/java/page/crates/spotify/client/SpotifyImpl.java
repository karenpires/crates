package page.crates.spotify.client;


import feign.FeignException;
import jakarta.annotation.Resource;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import page.crates.service.CurrentUserService;
import page.crates.service.UserTokenService;
import page.crates.spotify.client.api.Album;
import page.crates.spotify.client.api.Artist;
import page.crates.spotify.client.api.LibraryAlbum;
import page.crates.spotify.client.api.Playlist;
import page.crates.spotify.client.api.Track;
import page.crates.spotify.client.api.User;

import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.function.Consumer;
import java.util.function.Function;
import java.util.stream.Collectors;

@Component
@Slf4j
public class SpotifyImpl implements Spotify {
    public static final int LIBRARY_BATCH_SIZE = 40;
    private static final int SEARCH_BATCH_SIZE = 10;

    @Resource
    private SpotifyClientProvider spotifyClientProvider;
    @Resource
    private UserTokenService userTokenService;
    @Resource
    private CurrentUserService currentUserService;


    @Override
    public void addAlbumsToLibrary(Context context, List<String> ids) {
        saveToLibrary(context, "album", ids);
    }

    @Override
    public void addTracksToLibrary(Context context, List<String> ids) {
        saveToLibrary(context, "track", ids);
    }

    public void doWithRetry(Consumer<Context> consumer, Context context) {
        try {
            consumer.accept(context);
        } catch (FeignException e) {
            if (e.status() == HttpStatus.UNAUTHORIZED.value()) {
                consumer.accept(refreshContext());
                return;
            }
            throw e;
        }
    }

    public <T> T executeWithRetry(Function<Context, T> function, Context context) {
        try {
            return function.apply(context);
        } catch (FeignException e) {
            if (e.status() == HttpStatus.UNAUTHORIZED.value()) {
                return function.apply(refreshContext());
            }
            throw e;
        }
    }

    @Override
    public void followArtists(Context context, List<String> ids) {
        saveToLibrary(context, "artist", ids);
    }

    @Override
    public void followPlaylist(Context context, String id) {
        saveToLibrary(context, "playlist", List.of(id));
    }

    @Override
    public void followUsers(Context context, List<String> ids) {
        saveToLibrary(context, "user", ids);
    }

    @Override
    public Album getAlbum(Context context, String id) {
        return executeWithRetry((ctx) -> getClient(ctx).getAlbum(id), context);
    }

    @Override
    public page.crates.spotify.client.api.Page<Track> getAlbumTracks(Context context, String id, int offset) {
        return executeWithRetry(ctx -> getClient(ctx).getAlbumTracks(id, offset), context);
    }

    @Override
    public Artist getArtist(Context context, String id) {
        return executeWithRetry((ctx) -> getClient(context).getArtist(id), context);
    }




    private SpotifyClient getClient(final Context context) {
        return spotifyClientProvider.get(context);
    }

    @Override
    public User getCurrentUser(Context context) {
        return executeWithRetry((ctx) -> getClient(ctx).getCurrentUser(), context);
    }

    @Override
    public Playlist getPlaylist(Context context, String id) {
        return executeWithRetry((ctx) -> getClient(ctx).getPlaylist(id), context);
    }

    @Override
    public Page<Album> getSavedAlbums(Context context, Pageable pageable) {
        return executeWithRetry((ctx) -> {
            final page.crates.spotify.client.api.Page<LibraryAlbum> albumPage = getClient(ctx)
                    .getSavedAlbums(
                            pageable.getPageSize() * pageable.getPageNumber(),
                            pageable.getPageSize());
            return new PageImpl<>(
                    albumPage.getItems()
                            .stream()
                            .map(LibraryAlbum::album)
                            .collect(Collectors.toList()),
                    pageable,
                    albumPage.getTotal());
        }, context);
    }

    @Override
    public Page<LibraryAlbum> getSavedLibraryAlbums(Context context, Pageable pageable) {
        return executeWithRetry((ctx) -> {
            final page.crates.spotify.client.api.Page<LibraryAlbum> albumPage = getClient(ctx)
                    .getSavedAlbums(
                            pageable.getPageSize() * pageable.getPageNumber(),
                            pageable.getPageSize());
            return new PageImpl<>(
                    albumPage.getItems(),
                    pageable,
                    albumPage.getTotal());
        }, context);
    }

    @Override
    public Track getTrack(Context context, String id) {
        return executeWithRetry((ctx) -> getClient(ctx).getTrack(id), context);
    }

    @Override
    public List<Boolean> libraryContainsAlbums(Context context, List<String> ids) {
        List<Boolean> results = new ArrayList<>(ids.size());
        for (int start = 0; start < ids.size(); start += LIBRARY_BATCH_SIZE) {
            List<String> batch = ids.subList(start, Math.min(start + LIBRARY_BATCH_SIZE, ids.size()));
            List<Boolean> response = executeWithRetry(ctx -> getClient(ctx)
                    .libraryContains(libraryUris("album", batch)), context);
            if (response == null || response.size() != batch.size() || response.stream().anyMatch(Objects::isNull)) {
                throw new IllegalStateException("Spotify returned an incomplete library membership response");
            }
            results.addAll(response);
        }
        return results;
    }

    private void saveToLibrary(Context context, String type, List<String> ids) {
        for (int start = 0; start < ids.size(); start += LIBRARY_BATCH_SIZE) {
            List<String> batch = ids.subList(start, Math.min(start + LIBRARY_BATCH_SIZE, ids.size()));
            doWithRetry(ctx -> getClient(ctx).saveToLibrary(libraryUris(type, batch)), context);
        }
    }

    private String libraryUris(String type, List<String> ids) {
        return ids.stream().map(id -> "spotify:" + type + ":" + id).collect(Collectors.joining(","));
    }

    private Context refreshContext() {
        userTokenService.refreshToken();
        return Context.forToken(currentUserService.getCurrentUser().getToken().getAccessToken());
    }

    @Override
    public Page<Album> searchAlbums(final Context context,
                                    final String query,
                                    final Pageable pageable) {
        List<Album> albums = new ArrayList<>();
        long total = 0;
        int offset = Math.toIntExact(pageable.getOffset());
        while (albums.size() < pageable.getPageSize() && offset <= 1000) {
            int limit = Math.min(SEARCH_BATCH_SIZE, pageable.getPageSize() - albums.size());
            int batchOffset = offset;
            var page = executeWithRetry(ctx -> getClient(ctx).search(query, "album", batchOffset, limit), context)
                    .getAlbums();
            albums.addAll(page.getItems());
            total = Math.min(page.getTotal(), 1010);
            offset += page.getItems().size();
            if (page.getItems().size() < limit || offset >= total) {
                break;
            }
        }
        return new PageImpl<>(albums, pageable, total);
    }
}
