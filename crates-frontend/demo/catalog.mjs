export const date = '2025-07-08T12:00:00Z';

const artists = [
  'Maré Alta', 'Paper Satellites', 'Linha Azul', 'Juniper Arcade',
  'Sofia Vale', 'The North Rooms', 'Vento Solar', 'Velvet Circuit'
].map((name, index) => ({ id: index + 1, name, spotifyId: 'demo-artist-' + (index + 1) }));

const titles = [
  'Cidade Adormecida', 'Signal Fires', 'Depois da Chuva', 'Glass Garden',
  'Tempo de Dentro', 'Rooms Without Maps', 'Órbita Lenta', 'Soft Voltage',
  'Sal e Farol', 'Small Hours', 'Ponto de Fuga', 'Understory',
  'Retratos em Azul', 'Long Way Home', 'Aurora Curta', 'All the Quiet Lights'
];

const image = id => ({ id, url: '/demo-art/' + id + '.svg', width: 480, height: 480 });

export const albums = titles.map((name, index) => ({
  id: index + 1, name, spotifyId: 'demo-album-' + (index + 1),
  releaseDate: (2009 + index) + '-04-14',
  artists: [artists[index % artists.length]], images: [image(index + 1)]
}));

// Real preview fixture verified against Spotify oEmbed and MusicBrainz WS/2.
export const radiohead = {
  id: 9, name: 'Radiohead', spotifyId: '4Z8W4fKeB5YxbusRsdQVPb',
  mbid: 'a74b1b7f-71a5-4011-9441-d0b5e4122711', countryCode: 'GB'
};
export const okComputer = {
  id: albums.length + 1, name: 'OK Computer', spotifyId: '7dxKtc08dYeRVHt3p9CZJn',
  releaseDate: '1997-05-21', artists: [radiohead],
  images: [{
    url: 'https://image-cdn-ak.spotifycdn.com/image/ab67616d00001e02adb1732fa8d44b8eb2f6c0bf',
    width: 300, height: 300
  }]
};
albums.push(okComputer);

export const okComputerTracks = [
  ['Airbag', 284400], ['Paranoid Android', 383493], ['Subterranean Homesick Alien', 267706],
  ['Exit Music (for a Film)', 264800], ['Let Down', 299266], ['Karma Police', 261626],
  ['Fitter Happier', 117333], ['Electioneering', 230640], ['Climbing Up the Walls', 285200],
  ['No Surprises', 228533], ['Lucky', 259626], ['The Tourist', 324533]
].map(([name, durationMs], index) => ({
  id: null, name, artists: ['Radiohead'], discNumber: 1, trackNumber: index + 1, durationMs, explicit: false
}));

export const users = [
  { id: 1, displayName: 'Alex — Demo', handle: 'alex-demo', bio: 'A demo collection for curious listeners.' },
  { id: 2, displayName: 'Riley Chen', handle: 'riley-chen', bio: 'Records for long walks and late trains.' },
  { id: 3, displayName: 'Camila Luz', handle: 'camila-luz', bio: 'Brazilian sounds and anything with a good bass line.' }
].map(user => ({
  ...user, spotifyId: user.handle, email: user.handle + '@example.invalid',
  privateProfile: false, emailOptIn: false, images: [image(user.id + 16)],
  createdAt: date, updatedAt: date
}));

// Playlists are represented as themed crates in the existing album-only UI.
export const collections = [
  { name: 'After Hours', description: 'A late-night playlist for a quieter listen.', ids: [1, 4, 6, 8], owner: 0 },
  { name: 'Sunday Records', description: 'Warm voices and slow mornings.', ids: [3, 5, 9, 13], owner: 0 },
  { name: 'Electric Daydreams', description: 'Synths, signals and soft edges.', ids: [2, 7, 12, 16], owner: 0 },
  { name: 'Rain on the Window', description: 'A playlist for the evening commute.', ids: [4, 10, 14], owner: 1 },
  { name: 'Frequências do Brasil', description: 'A collection of independent Brazilian sounds.', ids: [1, 3, 7, 15], owner: 2 },
  { name: 'Night Drive', description: 'An electronic playlist for the open road.', ids: [2, 6, 8, 11], owner: 1 },
  { name: 'MusicBrainz — álbum real', description: 'OK Computer, de Radiohead. Dados de catálogo verificados no Spotify e no MusicBrainz.', ids: [okComputer.id], owner: 1 }
];

const palettes = [
  ['#172645', '#e98e59'], ['#251544', '#ef7293'], ['#103c45', '#72cba6'],
  ['#431a32', '#ffbd78'], ['#232353', '#8a9ff2'], ['#493021', '#f0ac65']
];

export function artwork(id) {
  const [background, accent] = palettes[(id - 1) % palettes.length];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 480">
    <defs><linearGradient id="fade" x2="1" y2="1"><stop stop-color="${background}"/><stop offset="1" stop-color="${accent}"/></linearGradient></defs>
    <path fill="url(#fade)" d="M0 0h480v480H0z"/>
    <g transform="rotate(${id * 23} 240 240)" fill="none" stroke="${accent}">
      <circle cx="240" cy="240" r="155" stroke-width="28"/>
      <circle cx="240" cy="240" r="98" stroke-width="3"/>
      <path d="M36 240h408M240 36v408" opacity=".65"/>
      <rect x="190" y="190" width="100" height="100" stroke-width="12"/>
    </g>
    <text x="28" y="447" fill="#fff" font-family="sans-serif" font-size="17" letter-spacing="5">CRATES / ${String(id).padStart(2, '0')}</text>
  </svg>`;
}
