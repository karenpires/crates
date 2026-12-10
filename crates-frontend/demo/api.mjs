import { albums, collections, date, users, okComputer, okComputerTracks } from './catalog.mjs';

const slug = name => name.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const matches = (text, query) => text.toLowerCase().includes(query);
const albumMatches = (album, query) => matches([album.name, ...album.artists.map(artist => artist.name)].join(' '), query);

export function createCatalog() {
  const profiles = structuredClone(users);
  const crates = new Map();
  let nextId = 1;
  const corrections = new Map();
  const notes = new Map();
  const library = { id: 1, state: 'UPDATED', createdAt: date, updatedAt: date, lastSuccessfulSyncAt: date };

  function geography(artist, editable) {
    const manual = corrections.get(artist.id);
    return {
      artistId: artist.id, name: artist.name, editable,
      mbid: manual ? manual.mbid : artist.mbid ?? null,
      countryCode: manual ? manual.countryCode : artist.countryCode ?? null,
      status: manual ? 'manual' : artist.mbid ? 'matched' : 'not_found',
      source: manual ? 'manual' : artist.mbid ? 'spotify_url:country' : null
    };
  }

  function filterAlbums(items, query) {
    const filter = /^(?:country:((?:unknown|[a-z]{2})(?:,(?:unknown|[a-z]{2}))*)(?:\s+|$))?(?:decade:([0-9]{3}0(?:,[0-9]{3}0)*)(?:\s+|$))?(.*)$/.exec(query);
    const countries = filter?.[1]?.toUpperCase().split(',') ?? [];
    const decades = filter?.[2]?.split(',').map(Number) ?? [];
    const term = filter?.[3] ?? query;
    return items.filter(album => {
      const year = album.releaseDate.slice(0, 4);
      if (!albumMatches(album, term) && year !== term) return false;
      if (decades.length && !decades.includes(Math.floor(Number(year) / 10) * 10)) return false;
      if (!countries.length) return true;
      const known = album.artists.map(artist => geography(artist, false).countryCode).filter(Boolean);
      return known.length ? known.some(code => countries.includes(code)) : countries.includes('UNKNOWN');
    });
  }

  function addCrate(name, description = '', ids = [], owner = 0) {
    const id = nextId++;
    const crate = {
      id, name, description, ids, owner, handle: slug(name), publicCrate: true,
      createdAt: date, updatedAt: date, state: 'ACTIVE'
    };
    crates.set(id, crate);
    return crate;
  }
  for (const { name, description, ids, owner } of collections) {
    addCrate(name, description, [...ids], owner);
  }

  function serialize({ ids, owner, ...crate }) {
    return {
      ...crate, user: profiles[owner], albumCount: ids.length,
      imageUri: albums.find(album => album.id === ids[0])?.images[0].url ?? null
    };
  }

  return {
    publicRoute(parts) {
      const owner = profiles.findIndex(profile => profile.handle === parts[0]);
      if (owner < 0 || profiles[owner].privateProfile) return null;
      if (!parts[1]) return '/user/' + profiles[owner].id;
      const crate = [...crates.values()].find(item => item.owner === owner && item.handle === parts[1] && item.publicCrate);
      return crate ? '/crate/' + crate.id : null;
    },

    request(method, path, params, body) {
      const [resource, id, subresource, albumId] = path.split('/');
      const query = (params.get('search') ?? params.get('q') ?? '').trim().toLowerCase();
      const list = [...crates.values()].filter(crate => matches(crate.name, query));
      const publicCrates = list.filter(crate => crate.publicCrate && !profiles[crate.owner].privateProfile);
      const page = items => paginate(items, params);
      const cratePage = items => page(items.map(serialize));

      switch (resource) {
        case 'artist-geography': {
          if (method === 'POST' && id === 'refresh') {
            const crate = body.crateId == null ? undefined : crates.get(Number(body.crateId));
            const album = albums[Number(body.albumId) - 1];
            if (!album || (body.crateId != null && !crate?.ids.includes(album.id))) return undefined;
            return { queued: 0 };
          }
          if (!id && method === 'GET') {
            const crateId = params.get('crateId');
            const crate = crateId ? crates.get(Number(crateId)) : undefined;
            if (crateId && !crate) return undefined;
            const scope = crate ? crate.ids.map(key => albums[key - 1]) : albums;
            const artists = new Map(scope.flatMap(album => album.artists.map(artist => [artist.id, artist])));
            return [...artists.values()].map(artist => geography(artist, !crate || crate.owner === 0));
          }
          const artist = albums.flatMap(album => album.artists).find(item => item.id === Number(id));
          if (!artist) return undefined;
          if (method === 'PUT') {
            corrections.set(artist.id, { mbid: body.mbid, countryCode: body.countryCode });
            return null;
          }
          if (method === 'DELETE') {
            corrections.delete(artist.id);
            return null;
          }
          return undefined;
        }
        case 'user': {
          if (id === 'current') return profiles[0];
          if (id === 'profile' && method === 'PUT') return Object.assign(profiles[0], body);
          if (id === 'search') return page(profiles.filter(profile => matches(profile.displayName, query)));
          const profile = id === 'profile' || id === 'handle'
            ? profiles.find(candidate => candidate.handle === subresource || String(candidate.id) === subresource)
            : profiles.find(candidate => candidate.id === Number(id));
          if (!profile) return undefined;
          if (subresource === 'crates' || subresource === 'collection') {
            return cratePage(publicCrates.filter(crate => profiles[crate.owner].id === profile.id));
          }
          return profile;
        }
        case 'album': {
          const album = albums.find(item => item.spotifyId === id);
          if (!album) return undefined;
          if (subresource === 'note') {
            if (method === 'GET') return { text: notes.get(id) ?? null };
            if (method === 'DELETE') {
              notes.set(id, null);
              return null;
            }
            if (method === 'PUT') {
              notes.set(id, body.text);
              return { text: notes.get(id) };
            }
            if (method === 'POST' && albumId === 'import') {
              const imported = !notes.has(id);
              if (imported) notes.set(id, body.text);
              return { text: notes.get(id), imported };
            }
            return undefined;
          }
          if (subresource !== 'details') return undefined;
          const artists = album.artists.map(artist => artist.name);
          return {
            name: album.name, artists, releaseDate: album.releaseDate, albumType: 'album',
            tracks: album === okComputer ? okComputerTracks : ['Abertura', album.name, 'Última luz'].map((name, index) => ({
              id: null, name, artists, discNumber: 1, trackNumber: index + 1,
              durationMs: 180000 + index * 17000, explicit: false
            }))
          };
        }
        case 'library': {
          if (id === 'sync' && method === 'POST') {
            library.lastSuccessfulSyncAt = library.updatedAt = new Date().toISOString();
            return null;
          }
          if (id !== 'albums') return library;
          const hasFilter = params.get('filters')?.includes('EXCLUDE_CRATED');
          const assigned = new Set([...crates.values()].filter(crate => crate.owner === 0).flatMap(crate => crate.ids));
          const visible = [okComputer, ...albums.filter(album => album !== okComputer)]
            .filter(album => !hasFilter || !assigned.has(album.id));
          const items = filterAlbums(visible, query);
          const [property, direction] = (params.get('sort') ?? '').split(',');
          sortDemoAlbums(items, property, direction);
          if (property === 'createdAt' && direction === 'asc') items.reverse();
          return page(items);
        }
        case 'crate': {
          if (id === 'public') return cratePage(publicCrates);
          if (!id) return method === 'POST'
            ? serialize(addCrate(body.name))
            : cratePage(list.filter(crate => crate.owner === 0).reverse());
          const crate = crates.get(Number(id));
          if (!crate) return undefined;
          if (method === 'PUT') {
            const { name = crate.name, description = crate.description, publicCrate = crate.publicCrate } = body;
            Object.assign(crate, { name, description, publicCrate, handle: slug(name) });
          }
          if (method === 'DELETE' && !subresource) {
            crates.delete(crate.id);
            return null;
          }
          if (subresource === 'albums' && method === 'GET') {
            const items = filterAlbums(crate.ids.map(album => albums[album - 1]), query);
            const [sort, direction] = (params.get('sort') ?? '').split(',');
            sortDemoAlbums(items, sort, direction);
            return page(items.map(album => ({ id: album.id, album, createdAt: date })));
          }
          if (subresource === 'albums' && method === 'POST') {
            crate.ids = [...new Set([...crate.ids, ...body.albums.map(album => album.id).filter(key => albums[key - 1])])];
          }
          if (subresource === 'album' && method === 'DELETE') {
            crate.ids = crate.ids.filter(key => key !== Number(albumId));
          }
          return serialize(crate);
        }
        case 'public':
          if (id === 'crates') return cratePage(publicCrates.filter(crate => crate.owner !== 0));
          if (method === 'POST') return null;
          return undefined;
        case 'search':
          return {
            users: profiles.filter(profile => matches(profile.displayName, query)),
            crates: publicCrates.map(serialize)
          };
        case 'auto-categorize': {
          const selection = albums.slice(10, 14);
          const proposal = {
            name: 'Deep Cuts', description: 'A selection from the demo library.', strategy: 'SMART_MIX',
            albumCount: selection.length,
            albums: selection.map(album => ({
              title: album.name, artist: album.artists[0].name, albumId: album.id, artworkUrl: album.images[0].url
            }))
          };
          if (id === 'preview') return {
            proposedCrates: 1, albumsWillBeCategorized: selection.length, totalLibraryAlbums: albums.length,
            coveragePercent: 25, proposals: [proposal], recommendation: 'Try a curated selection of demo albums.'
          };
          const created = addCrate(proposal.name, proposal.description, selection.map(album => album.id));
          return {
            cratesCreated: 1, albumsCategorized: selection.length, coveragePercent: 25,
            crates: [serialize(created)], processingTimeMs: 0,
            message: 'Demo crate created.', genreEnrichmentSuccessful: true
          };
        }
        case 'events':
        case 'feedback':
          return null;
        default:
          return undefined;
      }
    }
  };
}

function sortDemoAlbums(items, property, direction) {
  const sortValue = {
    'album.name': album => album.name,
    artistName: album => album.artists[0].name,
    'album.releaseDate': album => album.releaseDate
  };
  if (!Object.hasOwn(sortValue, property)) return;
  const order = direction === 'desc' ? -1 : 1;
  items.sort((a, b) => order * sortValue[property](a).localeCompare(sortValue[property](b)));
}

function paginate(items, params) {
  const size = Math.max(1, Number(params.get('size')) || 20);
  const number = Math.max(0, Number(params.get('page')) || 0);
  const offset = number * size;
  const content = items.slice(offset, offset + size);
  const sort = { empty: true, sorted: false, unsorted: true };
  const totalPages = Math.ceil(items.length / size);
  return {
    content, size, number, sort, totalPages, totalElements: items.length,
    numberOfElements: content.length, empty: !content.length, first: number === 0, last: number + 1 >= totalPages,
    pageable: { pageNumber: number, pageSize: size, sort, offset, paged: true, unpaged: false }
  };
}
