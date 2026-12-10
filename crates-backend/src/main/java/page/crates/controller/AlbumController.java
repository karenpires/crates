package page.crates.controller;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import page.crates.controller.api.Album;
import page.crates.controller.api.SearchType;
import page.crates.controller.api.mapper.AlbumMapper;
import page.crates.service.AlbumService;

import jakarta.annotation.Resource;
import page.crates.controller.api.AlbumDetails;
import page.crates.security.SpotifyAuthorization;
import page.crates.spotify.client.Context;
import page.crates.spotify.client.Spotify;
import page.crates.service.CurrentUserService;

import java.util.ArrayList;
import java.util.List;

@RestController
@RequestMapping("/v1/album")
public class AlbumController implements AlbumApi {
    @Resource
    private AlbumService albumService;
    @Resource
    private AlbumMapper albumMapper;

    @Resource
    private Spotify spotify;
    @Resource
    private CurrentUserService currentUser;

    @GetMapping("/{id}/details")
    @SpotifyAuthorization
    public AlbumDetails details(@PathVariable("id") String id) {
        if (!id.matches("[A-Za-z0-9]{1,64}")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        }
        final var album = spotify.getAlbum(spotifyContext(), id);
        final List<AlbumDetails.TrackDetails> tracks = new ArrayList<>();
        var page = album.getTracks();
        while (page != null) {
            page.getItems().stream().map(AlbumDetails.TrackDetails::from).forEach(tracks::add);
            if (page.getNext() == null || page.getLimit() <= 0) {
                break;
            }
            page = spotify.getAlbumTracks(spotifyContext(), id, page.getOffset() + page.getLimit());
        }
        return AlbumDetails.from(album, tracks);
    }

    private Context spotifyContext() {
        return Context.forToken(currentUser.getCurrentUser().getToken().getAccessToken());
    }

    @Override
    @GetMapping
    public Page<Album> find(final @RequestParam("search") String search,
                            final @RequestParam(value = "searchType", required = false) SearchType searchType,
                            final Pageable pageable) {
        return albumService.search(search, searchType, pageable)
                .map(albumMapper::map);
    }
}
