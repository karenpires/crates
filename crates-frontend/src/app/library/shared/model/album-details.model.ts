export interface AlbumDetails {
  name: string;
  artists: string[];
  releaseDate: string | null;
  albumType: string | null;
  tracks: {
    id: string | null;
    name: string;
    artists: string[];
    discNumber: number;
    trackNumber: number;
    durationMs: number;
    explicit: boolean;
  }[];
}
