package page.crates.external.musicbrainz;

import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.stereotype.Service;

import java.text.Normalizer;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;

import static page.crates.external.musicbrainz.MusicBrainzGateway.encode;

@Service
public class ArtistGeographyResolver {
    private static final Set<String> COUNTRIES = Set.of(Locale.getISOCountries());
    private final MusicBrainzGateway gateway;

    public ArtistGeographyResolver(MusicBrainzGateway gateway) {
        this.gateway = gateway;
    }

    public record Match(UUID mbid, String countryCode, String status, String source) {}

    public Match resolve(String spotifyId, String name, UUID knownMbid, List<String> titles) {
        if (knownMbid != null) {
            final var confirmed = namedMatch(knownMbid, "confirmed_mbid");
            if (confirmed.mbid() == null) throw new IllegalStateException("Previously matched MusicBrainz artist unavailable");
            return confirmed;
        }

        final var spotifyUrl = "https://open.spotify.com/artist/" + spotifyId;
        final var resource = gateway.get("url", "resource=" + encode(spotifyUrl) + "&inc=artist-rels");
        final Set<UUID> linked = new HashSet<>();
        for (var relation : resource.path("relations")) {
            addId(linked, relation.path("artist"));
        }
        if (linked.size() == 1) return namedMatch(linked.iterator().next(), "spotify_url");
        if (!linked.isEmpty()) return unresolved("uncertain");

        final var result = gateway.get("artist", "limit=25&query=" + encode("artist:" + quoted(name) + " OR alias:" + quoted(name)));
        final Set<UUID> candidates = new HashSet<>();
        for (var artist : result.path("artists")) {
            if (sameName(artist.path("name").asText(), name)
                    || aliasesMatch(artist.path("aliases"), name)) addId(candidates, artist);
        }
        if (candidates.isEmpty()) return unresolved("not_found");

        final Set<UUID> corroborated = new LinkedHashSet<>(candidates);
        int verifiedTitles = 0;
        for (final String title : titles.stream().distinct().limit(3).toList()) {
            final var releases = gateway.get("release-group",
                    "limit=25&query=" + encode("releasegroup:" + quoted(title) + " AND artist:" + quoted(name)));
            if (releases.path("count").asInt() > 25) continue;
            final Set<UUID> credited = new HashSet<>();
            for (var release : releases.path("release-groups")) {
                if (sameName(release.path("title").asText(), title)) {
                    for (var artistCredit : release.path("artist-credit")) addId(credited, artistCredit.path("artist"));
                }
            }
            credited.retainAll(candidates);
            if (!credited.isEmpty()) {
                verifiedTitles++;
                corroborated.retainAll(credited);
            }
        }

        // A truncated name search or homonyms require two independent album credits.
        final boolean crowded = candidates.size() > 1 || result.path("count").asInt() > 25;
        if (corroborated.size() == 1 && verifiedTitles >= (crowded ? 2 : 1)) {
            return namedMatch(corroborated.iterator().next(), "album_credits");
        }
        return unresolved("uncertain");
    }

    private Match namedMatch(UUID mbid, String source) {
        final var artist = gateway.get("artist/" + mbid, "inc=url-rels");
        if (artist.isMissingNode()) return unresolved("not_found");
        final String documented = artist.path("country").asText();
        if (COUNTRIES.contains(documented)) return new Match(mbid, documented, "matched", source + ":country");

        final String associated = singleCountry(artist.path("area"));
        final String origin = singleCountry(artist.path("begin-area"));
        if (associated != null && origin != null && !associated.equals(origin)) {
            return new Match(mbid, null, "matched", source);
        }
        if (associated != null) return new Match(mbid, associated, "matched", source + ":area");
        if (origin != null) return new Match(mbid, origin, "matched", source + ":begin_area");
        return new Match(mbid, null, "matched", source);
    }

    private static String singleCountry(JsonNode area) {
        final var codes = area.path("iso-3166-1-codes");
        return codes.size() == 1 && COUNTRIES.contains(codes.get(0).asText()) ? codes.get(0).asText() : null;
    }

    private static Match unresolved(String status) {
        return new Match(null, null, status, null);
    }

    private static void addId(Set<UUID> ids, JsonNode artist) {
        if (artist.path("id").isTextual()) ids.add(UUID.fromString(artist.get("id").asText()));
    }

    private static boolean aliasesMatch(JsonNode aliases, String name) {
        for (var alias : aliases) if (sameName(alias.path("name").asText(), name)) return true;
        return false;
    }

    private static boolean sameName(String left, String right) {
        return normalize(left).equals(normalize(right));
    }

    private static String normalize(String value) {
        return Normalizer.normalize(value, Normalizer.Form.NFKC).strip().toLowerCase(Locale.ROOT).replaceAll("\\s+", " ");
    }

    private static String quoted(String value) {
        return "\"" + value.replace("\\", "\\\\").replace("\"", "\\\"") + "\"";
    }
}
