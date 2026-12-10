package page.crates.service;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import page.crates.entity.CrateAlbum;
import page.crates.entity.LibraryAlbum;
import page.crates.repository.CrateAlbumRepository;
import page.crates.repository.LibraryAlbumRepository;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

@Service
public class GeographyAlbums {
    private static final Pattern FILTER = Pattern.compile(
            "^(?:country:((?:UNKNOWN|[A-Z]{2})(?:,(?:UNKNOWN|[A-Z]{2})){0,249})(?:\\s+|$))?"
            + "(?:decade:([0-9]{3}0(?:,[0-9]{3}0){0,30})(?:\\s+|$))?(.*)$");
    private final JdbcTemplate jdbc;
    private final LibraryAlbumRepository libraryAlbums;
    private final CrateAlbumRepository crateAlbums;

    public GeographyAlbums(JdbcTemplate jdbc, LibraryAlbumRepository libraryAlbums, CrateAlbumRepository crateAlbums) {
        this.jdbc = jdbc;
        this.libraryAlbums = libraryAlbums;
        this.crateAlbums = crateAlbums;
    }

    public record Filter(List<String> countries, List<Integer> decades, String search) {
        public Filter(String search) {
            this(List.of(), List.of(), search);
        }
    }

    public static Filter parse(String search) {
        if (search == null) return null;
        final var matcher = FILTER.matcher(search);
        if (!matcher.matches() || (matcher.group(1) == null && matcher.group(2) == null)) return null;
        final List<String> countries = matcher.group(1) == null ? List.of() : List.of(matcher.group(1).split(","));
        final List<Integer> decades = matcher.group(2) == null ? List.of()
                : Arrays.stream(matcher.group(2).split(",")).map(Integer::valueOf).toList();
        return new Filter(countries, decades, matcher.group(3));
    }

    public Page<LibraryAlbum> library(long userId, Filter filter, boolean excludeCrated, Pageable page) {
        String from = """
            FROM library_album item JOIN album a ON a.id = item.album_id
            WHERE item.spotify_user_id = ? AND item.state = 'ACTIVE'
            """;
        if (excludeCrated) {
            from += """
                AND NOT EXISTS (SELECT 1 FROM crate_album ca JOIN crate c ON c.id = ca.crate_id
                                WHERE ca.album_id = a.id AND c.state = 'ACTIVE')
                """;
        }
        return read(from, List.of(userId), userId, filter, page, order(page, "item.added_at"),
                libraryAlbums::findAllById, LibraryAlbum::getId);
    }

    public Page<CrateAlbum> crate(long crateId, long userId, Filter filter, Pageable page) {
        final String from = """
            FROM crate_album item JOIN album a ON a.id = item.album_id WHERE item.crate_id = ?
            """;
        return read(from, List.of(crateId), userId, filter, page, order(page, "item.created_at"),
                crateAlbums::findAllById, CrateAlbum::getId);
    }

    private static String order(Pageable page, String defaultColumn) {
        final Sort.Order first = page.getSort().stream().findFirst().orElse(Sort.Order.desc("createdAt"));
        final String column = switch (first.getProperty()) {
            case "album.name" -> "LOWER(a.name)";
            case "album.releaseDate" -> "a.release_date";
            case "artistName" -> """
                (SELECT MIN(LOWER(ar.name)) FROM album_to_artist aa JOIN artist ar ON ar.id = aa.artist_id
                  WHERE aa.album_id = a.id)
                """.strip();
            default -> defaultColumn;
        };
        return column + (first.isAscending() ? " ASC" : " DESC");
    }

    private <T> Page<T> read(String from, List<Object> scope, long userId, Filter filter, Pageable page,
                             String order, Function<List<Long>, List<T>> load, Function<T, Long> id) {
        final List<Object> binds = new ArrayList<>(scope);
        if (!filter.countries().isEmpty()) {
            final boolean unknown = filter.countries().contains("UNKNOWN");
            final List<String> known = filter.countries().stream().filter(code -> !code.equals("UNKNOWN")).toList();
            final String artistCountries = """
                SELECT 1 FROM album_to_artist aa
                LEFT JOIN artist_geography g ON g.artist_id = aa.artist_id
                LEFT JOIN artist_geography_override o ON o.artist_id = aa.artist_id AND o.spotify_user_id = ?
                WHERE aa.album_id = a.id AND
                (CASE WHEN o.artist_id IS NULL THEN g.country_code ELSE o.country_code END)
                """;
            final List<String> alternatives = new ArrayList<>();
            if (unknown) {
                alternatives.add("NOT EXISTS (" + artistCountries + " IS NOT NULL)");
                binds.add(userId);
            }
            if (!known.isEmpty()) {
                alternatives.add("EXISTS (" + artistCountries + " IN (" + placeholders(known.size()) + "))");
                binds.add(userId);
                binds.addAll(known);
            }
            from += " AND (" + String.join(" OR ", alternatives) + ")";
        }
        if (!filter.decades().isEmpty()) {
            from += " AND (FLOOR(EXTRACT(YEAR FROM a.release_date) / 10) * 10) IN ("
                    + placeholders(filter.decades().size()) + ")";
            binds.addAll(filter.decades());
        }
        if (filter.search() != null && !filter.search().isBlank()) {
            from += """
                 AND (a.name ILIKE ? OR TO_CHAR(a.release_date, 'YYYY') = ? OR EXISTS (
                     SELECT 1 FROM album_to_artist aa JOIN artist ar ON ar.id = aa.artist_id
                     WHERE aa.album_id = a.id AND ar.name ILIKE ?))
                """;
            final String term = "%" + filter.search() + "%";
            binds.addAll(Arrays.asList(term, filter.search(), term));
        }

        final Long count = jdbc.queryForObject("SELECT COUNT(*) " + from, Long.class, binds.toArray());
        binds.add(page.getPageSize());
        binds.add(page.getOffset());
        final List<Long> ids = jdbc.queryForList("SELECT item.id " + from + " ORDER BY " + order
                + ", item.id DESC LIMIT ? OFFSET ?", Long.class, binds.toArray());
        final Map<Long, T> byId = load.apply(ids).stream().collect(Collectors.toMap(id, Function.identity()));
        return new PageImpl<>(ids.stream().filter(byId::containsKey).map(byId::get).toList(), page, count == null ? 0 : count);
    }
    private static String placeholders(int count) {
        return String.join(", ", java.util.Collections.nCopies(count, "?"));
    }
}
