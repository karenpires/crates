package page.crates.external.musicbrainz;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.function.Supplier;

@Component
public class MusicBrainzGateway {
    private final JdbcTemplate jdbc;
    private final TransactionTemplate transaction;
    private final ObjectMapper json;
    private final String baseUrl;
    private final String userAgent;
    private final HttpClient client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();

    public MusicBrainzGateway(JdbcTemplate jdbc, TransactionTemplate transaction, ObjectMapper json,
                             @Value("${external.musicbrainz.base-url}") String baseUrl,
                             @Value("${external.musicbrainz.user-agent}") String userAgent) {
        this.jdbc = jdbc;
        this.transaction = transaction;
        this.json = json;
        this.baseUrl = baseUrl;
        this.userAgent = userAgent;
    }

    public JsonNode get(String endpoint, String parameters) {
        final var request = HttpRequest.newBuilder(URI.create(baseUrl + "/" + endpoint + "?fmt=json&" + parameters))
                .timeout(Duration.ofSeconds(12)).header("User-Agent", userAgent)
                .header("Accept", "application/json").GET().build();
        return paced(() -> {
            final var response = send(request);
            final int status = response.statusCode();
            if (status == 404) return json.missingNode();
            if (status == 429 || status == 503) {
                final long pause = response.headers().firstValue("Retry-After")
                        .map(MusicBrainzGateway::retrySeconds).orElse(60L);
                jdbc.update("UPDATE musicbrainz_request_gate SET next_request_at = clock_timestamp() + (? * INTERVAL '1 second') WHERE id = 1", pause);
            }
            if (status != 200) return null;
            try {
                return json.readTree(response.body());
            } catch (IOException e) {
                throw new IllegalStateException("Invalid MusicBrainz response", e);
            }
        }, true);
    }

    private record Attempt<T>(T value, RuntimeException error) {}

    <T> T paced(Supplier<T> request, boolean requireResponse) {
        final Attempt<T> attempt = transaction.execute(status -> {
            jdbc.queryForObject("SELECT id FROM musicbrainz_request_gate WHERE id = 1 FOR UPDATE", Integer.class);
            final Double waitSeconds = jdbc.queryForObject("""
                SELECT GREATEST(0, EXTRACT(EPOCH FROM (next_request_at - clock_timestamp())))
                  FROM musicbrainz_request_gate WHERE id = 1
                """, Double.class);
            if (waitSeconds != null && waitSeconds > 3) {
                return new Attempt<>(null, new IllegalStateException("MusicBrainz retry window active"));
            }
            jdbc.query("SELECT pg_sleep(?)", rs -> { if (rs.next()) rs.getObject(1); return null; },
                    waitSeconds == null ? 0 : waitSeconds);
            T value = null;
            RuntimeException error = null;
            try {
                value = request.get();
            } catch (RuntimeException e) {
                error = e;
            }
            jdbc.update("""
                UPDATE musicbrainz_request_gate
                   SET next_request_at = GREATEST(next_request_at, clock_timestamp() + INTERVAL '1 second')
                 WHERE id = 1
                """);
            return new Attempt<>(value, error);
        });
        if (attempt.error() != null) throw attempt.error();
        if (requireResponse && attempt.value() == null) throw new IllegalStateException("MusicBrainz temporarily unavailable");
        return attempt.value();
    }

    private HttpResponse<String> send(HttpRequest request) {
        try {
            return client.send(request, HttpResponse.BodyHandlers.ofString());
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("MusicBrainz request interrupted", e);
        } catch (IOException e) {
            throw new IllegalStateException("MusicBrainz connection failed", e);
        }
    }

    private static long retrySeconds(String value) {
        try {
            return Math.max(1, Long.parseLong(value));
        } catch (NumberFormatException ignored) {
            try {
                return Math.max(1, Duration.between(java.time.Instant.now(),
                        java.time.ZonedDateTime.parse(value, java.time.format.DateTimeFormatter.RFC_1123_DATE_TIME)
                                .toInstant()).toSeconds() + 1);
            } catch (java.time.format.DateTimeParseException malformed) {
                return 60;
            }
        }
    }

    static String encode(String value) {
        return URLEncoder.encode(value, StandardCharsets.UTF_8);
    }
}
