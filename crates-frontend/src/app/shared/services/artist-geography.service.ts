import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { environment } from '../../../environments/environment';

export interface ArtistGeography {
  artistId: number;
  name: string;
  mbid: string | null;
  countryCode: string | null;
  status: 'pending' | 'matched' | 'uncertain' | 'not_found' | 'manual';
  source: string | null;
  editable: boolean;
}

const countryNames = new Intl.DisplayNames(['pt-BR'], { type: 'region' });

export function countryName(code: string): string {
  return countryNames.of(code) ?? code;
}

export function geographySearch(search: string, country: string | string[], decades: number[] = []): string {
  const countries = Array.isArray(country) ? country.join(',') : country;
  return [countries && `country:${countries}`, decades.length && `decade:${decades.join(',')}`, search]
    .filter(Boolean).join(' ');
}

@Injectable({ providedIn: 'root' })
export class ArtistGeographyService {
  private readonly url = `${environment.baseUri}/v1/artist-geography`;

  constructor(private readonly http: HttpClient) {}

  get(crateId?: number) {
    return this.http.get<ArtistGeography[]>(this.url, { params: crateId ? { crateId } : {} });
  }

  refresh(albumId: number, crateId?: number) {
    return this.http.post<{ queued: number }>(`${this.url}/refresh`, { albumId, crateId });
  }
}
