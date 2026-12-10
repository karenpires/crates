package page.crates.controller;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import page.crates.util.EncryptionConverter;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.net.InetSocketAddress;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class LibrarySyncControllerTest {
    private static final String AUTH = "x-crates-auth-token";
    private static final String PREFIX = UUID.randomUUID().toString().substring(0, 8);
    private static final String RETURNING = PREFIX + "returning";
    private static final String ADDED = PREFIX + "new";
    private static final String REMOVED = PREFIX + "removed";
    private static final List<List<String>> MEMBERSHIP_REQUESTS = new CopyOnWriteArrayList<>();
    private static volatile String lastBatch = "403";
    private static final HttpServer SPOTIFY = startSpotify();

    @Autowired private MockMvc mvc;
    @Autowired private JdbcTemplate jdbc;
    @Value("${crates.encryption-key}") private String encryptionKey;
    private Long userId;
    private Long tokenId;

    @DynamicPropertySource
    static void spotifyEndpoint(DynamicPropertyRegistry properties) {
        properties.add("spotify.api.base.uri", () -> "http://127.0.0.1:" + SPOTIFY.getAddress().getPort() + "/v1");
    }

    @AfterAll
    static void stopSpotify() {
        SPOTIFY.stop(0);
    }

    @AfterEach
    void clearFixtures() {
        if (userId == null) return;
        jdbc.update("DELETE FROM library_album WHERE spotify_user_id = ?", userId);
        jdbc.update("DELETE FROM library WHERE spotify_user_id = ?", userId);
        jdbc.update("DELETE FROM spotify_user WHERE id = ?", userId);
        jdbc.update("DELETE FROM token WHERE id = ?", tokenId);
        jdbc.update("DELETE FROM album WHERE spotify_id LIKE ?", PREFIX + "%");
    }

    @Test
    void syncAddsAndRestoresAlbumsAndOnlyArchivesAfterAllBatchesSucceed() throws Exception {
        final String auth = createLibrary();
        final String oldSuccess = lastSuccess();
        mvc.perform(post("/v1/library/sync")).andExpect(status().isUnauthorized());
        syncAndAwait(auth, "UPDATE_FAILED");
        assertBatches();
        assertEquals("ACTIVE", state(REMOVED));
        assertEquals(oldSuccess, lastSuccess());

        lastBatch = "truncated";
        syncAndAwait(auth, "UPDATE_FAILED");
        assertBatches();
        assertEquals("ACTIVE", state(REMOVED));
        assertEquals(oldSuccess, lastSuccess());

        lastBatch = "valid";
        syncAndAwait(auth, "UPDATED");
        assertBatches();
        assertEquals("ACTIVE", state(ADDED));
        assertEquals("ACTIVE", state(RETURNING));
        assertEquals("ARCHIVED", state(REMOVED));
        assertEquals("Keep my note", jdbc.queryForObject("""
                SELECT note_text FROM personal_album_note WHERE spotify_user_id = ?
                """, String.class, userId));
        assertNotNull(lastSuccess());
        assertTrue(Instant.parse(lastSuccess()).isAfter(Instant.parse(oldSuccess)));
        mvc.perform(get("/v1/library").header(AUTH, auth))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.lastSuccessfulSyncAt").value(lastSuccess()));
    }

    private void assertBatches() {
        assertEquals(List.of(40, 3), MEMBERSHIP_REQUESTS.stream().map(List::size).toList());
        assertTrue(MEMBERSHIP_REQUESTS.get(0).contains("spotify:album:" + REMOVED));
        assertTrue(MEMBERSHIP_REQUESTS.stream().flatMap(List::stream).allMatch(uri -> uri.startsWith("spotify:album:" + PREFIX)));
        assertEquals(43, MEMBERSHIP_REQUESTS.stream().flatMap(List::stream).distinct().count());
    }

    private String createLibrary() {
        final String auth = UUID.randomUUID().toString();
        final String encrypted = new EncryptionConverter(encryptionKey).convertToDatabaseColumn(auth);
        tokenId = jdbc.queryForObject("""
                INSERT INTO token(auth_token, code, access_token, refresh_token, expiration)
                VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP + INTERVAL '1 hour') RETURNING id
                """, Long.class, auth, auth, encrypted, encrypted);
        userId = jdbc.queryForObject("""
                INSERT INTO spotify_user(spotify_id, href, display_name, spotify_uri, token_id)
                VALUES (?, 'https://example.invalid/user', 'Sync test', ?, ?) RETURNING id
                """, Long.class, auth, "spotify:user:" + auth, tokenId);
        jdbc.update("""
                INSERT INTO library(spotify_user_id, state, last_successful_sync_at)
                VALUES (?, 'UPDATED', TIMESTAMPTZ '2026-01-01T00:00:00Z')
                """, userId);
        for (int i = 0; i < 40; i++) seedAlbum(PREFIX + i, "ACTIVE", "2025-01-01");
        seedAlbum(RETURNING, "ARCHIVED", "2025-01-01");
        final Long removedId = seedAlbum(REMOVED, "ACTIVE", "2026-01-01");
        jdbc.update("""
                INSERT INTO personal_album_note(spotify_user_id, album_id, note_text)
                VALUES (?, ?, 'Keep my note')
                """, userId, removedId);
        return auth;
    }

    private Long seedAlbum(String spotifyId, String state, String addedAt) {
        final Long id = jdbc.queryForObject("""
                INSERT INTO album(spotify_id, href, name, popularity, release_date)
                VALUES (?, 'https://example.invalid/album', 'Sync fixture', 0, CURRENT_TIMESTAMP) RETURNING id
                """, Long.class, spotifyId);
        jdbc.update("""
                INSERT INTO library_album(album_id, spotify_user_id, state, added_at)
                VALUES (?, ?, ?, CAST(? AS TIMESTAMP))
                """, id, userId, state, addedAt);
        return id;
    }

    private String state(String spotifyId) {
        return jdbc.queryForObject("""
                SELECT l.state FROM library_album l JOIN album a ON a.id = l.album_id
                WHERE l.spotify_user_id = ? AND a.spotify_id = ?
                """, String.class, userId, spotifyId);
    }

    private String lastSuccess() {
        return jdbc.queryForObject("SELECT last_successful_sync_at FROM library WHERE spotify_user_id = ?",
                java.sql.Timestamp.class, userId).toInstant().toString();
    }

    private void syncAndAwait(String auth, String expected) throws Exception {
        MEMBERSHIP_REQUESTS.clear();
        mvc.perform(post("/v1/library/sync").header(AUTH, auth)).andExpect(status().isOk());
        String state = null;
        for (int i = 0; i < 200; i++) {
            state = jdbc.queryForObject("SELECT state FROM library WHERE spotify_user_id = ?", String.class, userId);
            if (!"UPDATING".equals(state)) break;
            Thread.sleep(50);
        }
        assertEquals(expected, state);
    }

    private static HttpServer startSpotify() {
        try {
            HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            server.createContext("/v1/me/albums/contains", exchange -> send(exchange, 404, "{}"));
            server.createContext("/v1/me/albums", exchange -> send(exchange, 200, """
                    {"items":[%s,%s],"total":2}
                    """.formatted(savedAlbum(ADDED), savedAlbum(RETURNING))));
            server.createContext("/v1/me/library/contains", exchange -> {
                final String query = URLDecoder.decode(exchange.getRequestURI().getRawQuery(), StandardCharsets.UTF_8);
                if (!exchange.getRequestMethod().equals("GET") || !query.startsWith("uris=")) {
                    send(exchange, 400, "{}");
                    return;
                }
                final List<String> uris = Arrays.asList(query.substring("uris=".length()).split(","));
                MEMBERSHIP_REQUESTS.add(uris);
                if (uris.size() < 40 && !"valid".equals(lastBatch)) {
                    send(exchange, "403".equals(lastBatch) ? 403 : 200, "[]");
                    return;
                }
                send(exchange, 200, uris.stream().map(uri -> uri.endsWith(":" + REMOVED) ? "false" : "true")
                        .collect(Collectors.joining(",", "[", "]")));
            });
            server.start();
            return server;
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private static String savedAlbum(String id) {
        return """
                {"added_at":"2026-08-01T00:00:00Z","album":{"id":"%s","href":"https://example.invalid/album",
                 "name":"Saved album","release_date":"2025","release_date_precision":"year"}}
                """.formatted(id);
    }

    private static void send(HttpExchange exchange, int status, String body) throws IOException {
        final byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().set("Content-Type", "application/json");
        exchange.sendResponseHeaders(status, bytes.length);
        try (var stream = exchange.getResponseBody()) {
            stream.write(bytes);
        }
    }
}
