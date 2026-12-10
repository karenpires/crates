package page.crates.service;

import jakarta.annotation.Resource;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import page.crates.entity.Album;
import page.crates.entity.SpotifyUser;
import page.crates.repository.LibraryAlbumRepository;
import page.crates.entity.enums.State;
import page.crates.service.mapper.SpotifyAlbumMapper;
import page.crates.spotify.client.Context;
import page.crates.spotify.client.Spotify;
import page.crates.spotify.client.api.LibraryAlbum;
import page.crates.util.SystemTimeFacade;

import java.util.ArrayList;
import java.util.List;
import java.util.Objects;

@Service
@Slf4j
public class LibraryPageSyncServiceImpl implements LibraryPageSyncService {
    @Resource
    private LibraryAlbumService libraryAlbumService;
    @Resource
    private SpotifyAlbumMapper spotifyAlbumMapper;
    @Resource
    private AlbumService albumService;
    @Resource
    private Spotify spotify;
    @Resource
    private SystemTimeFacade systemTimeFacade;
    @Resource
    private LibraryAlbumRepository libraryAlbumRepository;

    @Override
    @Transactional
    public boolean processPage(final Page<LibraryAlbum> albumPage,
                            final SpotifyUser user) {
        boolean albumAdded = false;
        log.info("processing album page {} of {} for user {}",
                albumPage.getNumber() + 1, albumPage.getTotalPages(), user.getSpotifyId());
        for (LibraryAlbum spotifyLibraryAlbum : albumPage) {
            if (spotifyLibraryAlbum == null || spotifyLibraryAlbum.album() == null) {
                continue;
            }
            final Album album = spotifyAlbumMapper.map(spotifyLibraryAlbum.album());
            final Album persistedAlbum = albumService.findOrCreate(album);
            final page.crates.entity.LibraryAlbum libraryAlbum = libraryAlbumService.findByAlbumAndUser(
                    persistedAlbum, user);
            if (null != libraryAlbum) {
                albumAdded |= libraryAlbum.getState() == State.ARCHIVED;
                libraryAlbum.setState(State.ACTIVE);
                libraryAlbum.setArchivedAt(null);
                libraryAlbum.setAddedAt(spotifyLibraryAlbum.addedAt());
                libraryAlbumService.save(libraryAlbum);
            } else {
                libraryAlbumService.create(persistedAlbum, user, spotifyLibraryAlbum.addedAt());
                albumAdded = true;
            }
        }
        return albumAdded;
    }

    @Override
    public List<page.crates.entity.LibraryAlbum> findRemovals(
            Page<page.crates.entity.LibraryAlbum> albumPage, SpotifyUser user, Context context) {
        log.info("checking library albums page {} of {} for user {}",
                albumPage.getNumber() + 1, albumPage.getTotalPages(), user.getSpotifyId());
        List<String> ids = albumPage.stream()
                .map(page.crates.entity.LibraryAlbum::getAlbum)
                .map(Album::getSpotifyId)
                .toList();
        if (ids.isEmpty()) {
            return List.of();
        }
        List<Boolean> results = spotify.libraryContainsAlbums(context, ids);
        if (results == null || results.size() != ids.size() || results.stream().anyMatch(Objects::isNull)) {
            throw new IllegalStateException("Spotify returned an incomplete library membership response");
        }
        List<page.crates.entity.LibraryAlbum> removed = new ArrayList<>();
        for (int i = 0; i < results.size(); i++) {
            if (Boolean.FALSE.equals(results.get(i))) {
                removed.add(albumPage.getContent().get(i));
            }
        }
        return removed;
    }

    @Override
    @Transactional
    public void archiveRemoved(List<page.crates.entity.LibraryAlbum> albums) {
        for (var album : albums) {
            libraryAlbumRepository.archiveActive(album.getId(), systemTimeFacade.now());
        }
    }
}
