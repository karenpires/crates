package page.crates.controller;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import page.crates.security.SpotifyAuthorization;
import page.crates.service.ArtistGeographyService;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/v1/artist-geography")
public class ArtistGeographyController {
    private final ArtistGeographyService geography;

    public ArtistGeographyController(ArtistGeographyService geography) {
        this.geography = geography;
    }

    @GetMapping
    @SpotifyAuthorization
    public List<ArtistGeographyService.Metadata> list(@RequestParam(name = "crateId", required = false) Long crateId) {
        return geography.list(crateId);
    }

    public record RefreshRequest(long albumId, Long crateId) {}

    @PostMapping("/refresh")
    @SpotifyAuthorization
    public Map<String, Integer> refresh(@RequestBody RefreshRequest request) {
        return Map.of("queued", geography.refreshAlbum(request.albumId(), request.crateId()));
    }

    @PutMapping("/{artistId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @SpotifyAuthorization
    public void correct(@PathVariable("artistId") long artistId, @RequestBody ArtistGeographyService.Correction correction) {
        geography.correct(artistId, correction);
    }

    @DeleteMapping("/{artistId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @SpotifyAuthorization
    public void reset(@PathVariable("artistId") long artistId) {
        geography.reset(artistId);
    }
}
