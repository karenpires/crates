package page.crates.controller;

import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import page.crates.security.SpotifyAuthorization;
import page.crates.service.PersonalAlbumNoteService;

@RestController
@RequestMapping("/v1/album/{spotifyId}/note")
public class PersonalAlbumNoteController {
    private final PersonalAlbumNoteService notes;

    public PersonalAlbumNoteController(PersonalAlbumNoteService notes) {
        this.notes = notes;
    }

    @GetMapping
    @SpotifyAuthorization
    public ResponseEntity<PersonalAlbumNoteService.Note> get(@PathVariable("spotifyId") String spotifyId) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(notes.get(spotifyId));
    }

    @PutMapping
    @SpotifyAuthorization
    public ResponseEntity<PersonalAlbumNoteService.Note> save(@PathVariable("spotifyId") String spotifyId,
                                                               @RequestBody PersonalAlbumNoteService.Note note) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(notes.save(spotifyId, note.text()));
    }

    @DeleteMapping
    @SpotifyAuthorization
    public ResponseEntity<Void> delete(@PathVariable("spotifyId") String spotifyId) {
        notes.delete(spotifyId);
        return ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build();
    }

    @PostMapping("/import")
    @SpotifyAuthorization
    public ResponseEntity<PersonalAlbumNoteService.ImportResult> importLegacy(@PathVariable("spotifyId") String spotifyId,
                                                                               @RequestBody PersonalAlbumNoteService.Note note) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(notes.importLegacy(spotifyId, note.text()));
    }
}
