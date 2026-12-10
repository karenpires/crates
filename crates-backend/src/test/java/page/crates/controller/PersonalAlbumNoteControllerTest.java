package page.crates.controller;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import page.crates.util.EncryptionConverter;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.hamcrest.Matchers.nullValue;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class PersonalAlbumNoteControllerTest {
    private static final String AUTH = "x-crates-auth-token";
    @Autowired private MockMvc mvc;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private ObjectMapper json;
    @Value("${crates.encryption-key}") private String encryptionKey;
    private final List<Long> users = new ArrayList<>();
    private final List<Long> tokens = new ArrayList<>();
    private Long albumId;
    private String url;

    @BeforeEach
    void album() {
        final String spotifyId = UUID.randomUUID().toString().replace("-", "");
        albumId = jdbc.queryForObject("""
                INSERT INTO album(spotify_id, href, name, popularity, release_date)
                VALUES (?, ?, 'Album note test', 0, CURRENT_TIMESTAMP) RETURNING id
                """, Long.class, spotifyId, "https://example.invalid/" + spotifyId);
        url = "/v1/album/" + spotifyId + "/note";
    }

    @AfterEach
    void cleanUp() {
        if (albumId != null) jdbc.update("DELETE FROM album WHERE id = ?", albumId);
        users.forEach(id -> jdbc.update("DELETE FROM spotify_user WHERE id = ?", id));
        tokens.forEach(id -> jdbc.update("DELETE FROM token WHERE id = ?", id));
    }

    @Test
    void rejectsUnauthenticatedAndInvalidSessions() throws Exception {
        mvc.perform(get(url)).andExpect(status().isUnauthorized());
        mvc.perform(body(put(url), "Private")).andExpect(status().isUnauthorized());
        mvc.perform(delete(url)).andExpect(status().isUnauthorized());
        mvc.perform(body(post(url + "/import"), "Old")).andExpect(status().isUnauthorized());
        mvc.perform(get(url).header(AUTH, UUID.randomUUID().toString())).andExpect(status().isUnauthorized());
    }

    @Test
    void persistsEditsAndDeletionWhileIsolatingAccounts() throws Exception {
        final String alice = user();
        final String bob = user();
        mvc.perform(body(put(url).header(AUTH, alice), "Alice's note")).andExpect(status().isOk());
        mvc.perform(get(url).header(AUTH, bob)).andExpect(jsonPath("$.text").value(nullValue()));
        mvc.perform(body(put(url).header(AUTH, bob), "Bob's note")).andExpect(status().isOk());
        mvc.perform(body(put(url).header(AUTH, alice), "Alice's edit")).andExpect(status().isOk());
        assertEquals(2, jdbc.queryForObject("SELECT count(*) FROM personal_album_note WHERE album_id = ?", Integer.class, albumId));
        mvc.perform(get(url).header(AUTH, alice))
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.text").value("Alice's edit"));
        mvc.perform(delete(url).header(AUTH, alice)).andExpect(status().isNoContent());
        mvc.perform(get(url).header(AUTH, alice)).andExpect(jsonPath("$.text").value(nullValue()));
        mvc.perform(get(url).header(AUTH, bob)).andExpect(jsonPath("$.text").value("Bob's note"));
    }

    @Test
    void importsOnlyWhenNoNoteOrDeletionExists() throws Exception {
        final String alice = user();
        final String bob = user();
        mvc.perform(body(post(url + "/import").header(AUTH, alice), "Old draft"))
                .andExpect(jsonPath("$.imported").value(true));
        mvc.perform(body(post(url + "/import").header(AUTH, alice), "Another browser's copy"))
                .andExpect(jsonPath("$.imported").value(false))
                .andExpect(jsonPath("$.text").value("Old draft"));
        mvc.perform(delete(url).header(AUTH, alice)).andExpect(status().isNoContent());
        mvc.perform(body(post(url + "/import").header(AUTH, alice), "Old draft"))
                .andExpect(jsonPath("$.imported").value(false))
                .andExpect(jsonPath("$.text").value(nullValue()));
        mvc.perform(body(post(url + "/import").header(AUTH, bob), "Bob's old draft"))
                .andExpect(jsonPath("$.imported").value(true));
    }

    @Test
    void rejectsBlankOversizedAndUnknownAlbumNotes() throws Exception {
        final String token = user();
        mvc.perform(body(put(url).header(AUTH, token), " ")).andExpect(status().isBadRequest());
        mvc.perform(body(post(url + "/import").header(AUTH, token), "x".repeat(10001))).andExpect(status().isBadRequest());
        mvc.perform(get("/v1/album/" + UUID.randomUUID() + "/note").header(AUTH, token))
                .andExpect(status().isNotFound());
    }

    private MockHttpServletRequestBuilder body(MockHttpServletRequestBuilder request, String text) throws Exception {
        return request.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(Map.of("text", text)));
    }

    private String user() {
        final String id = UUID.randomUUID().toString();
        final String encrypted = new EncryptionConverter(encryptionKey).convertToDatabaseColumn(id);
        final Long tokenId = jdbc.queryForObject("""
                INSERT INTO token(auth_token, code, access_token, refresh_token, expiration)
                VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP + INTERVAL '1 hour') RETURNING id
                """, Long.class, id, id, encrypted, encrypted);
        tokens.add(tokenId);
        users.add(jdbc.queryForObject("""
                INSERT INTO spotify_user(spotify_id, href, display_name, spotify_uri, token_id)
                VALUES (?, ?, 'Album note user', ?, ?) RETURNING id
                """, Long.class, id, "https://example.invalid/" + id, "spotify:user:" + id, tokenId));
        return id;
    }
}
