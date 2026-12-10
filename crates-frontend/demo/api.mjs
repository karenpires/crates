import { albums, collections, date, users } from './catalog.mjs';

const slug = name => name.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const matches = (text, query) => text.toLowerCase().includes(query);
const albumMatches = (album, query) => matches([album.name, ...album.artists.map(artist => artist.name)].join(' '), query);

export function createCatalog() {
  const profiles = structuredClone(users);
  const crates = new Map();
  let nextId = 1;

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
      const library = { id: 1, state: 'UPDATED', createdAt: date, updatedAt: date };

      switch (resource) {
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
        case 'library': {
          if (id === 'sync') return null;
          if (id !== 'albums') return library;
          const hasFilter = params.get('filters')?.includes('EXCLUDE_CRATED');
          const assigned = new Set([...crates.values()].filter(crate => crate.owner === 0).flatMap(crate => crate.ids));
          return page(albums.filter(album => albumMatches(album, query) && (!hasFilter || !assigned.has(album.id))));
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
            const items = crate.ids.map(album => albums[album - 1]).filter(album => albumMatches(album, query));
            const [sort, direction] = (params.get('sort') ?? '').split(',');
            const sortFields = new Map(Object.entries({
              'album.name': album => album.name,
              artistName: album => album.artists[0].name,
              'album.releaseDate': album => album.releaseDate
            }));
            const sortValue = sortFields.get(sort);
            if (sortValue) {
              const order = direction === 'desc' ? -1 : 1;
              items.sort((a, b) => order * sortValue(a).localeCompare(sortValue(b)));
            }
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
