import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Store } from '@ngrx/store';
import { catchError, map, Observable, of, switchMap, take } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthService } from '../../auth/auth.service';
import { selectUser } from '../../user/store/selectors/user.selectors';

export interface LoadedAlbumNote {
  text: string;
  legacy?: string;
}

@Injectable({ providedIn: 'root' })
export class AlbumNotesService {
  constructor(private readonly http: HttpClient, private readonly store: Store,
              private readonly auth: AuthService) {}

  load(spotifyId: string): Observable<LoadedAlbumNote> {
    const url = this.url(spotifyId);
    return this.store.select(selectUser).pipe(
      take(1),
      switchMap(user => {
        const key = user?.id == null ? undefined : `${environment.authStorageKey}:album-notes:${user.id}:${spotifyId}`;
        const legacy = this.readLegacy(key);
        const token = this.auth.getToken();
        return this.http.get<{ text: string | null }>(url).pipe(
          switchMap(({ text }) => {
            if (!legacy || !token || token !== this.auth.getToken()) return of({ text: text ?? '' });
            if (legacy === text) {
              this.releaseLegacy(key!, legacy);
              return of({ text });
            }
            if (text !== null || legacy.length > 10000) return of({ text: text ?? '', legacy });

            return this.http.post<{ text: string | null; imported: boolean }>(url + '/import', { text: legacy }).pipe(
              map(result => {
                if (result.imported || result.text === legacy) {
                  this.releaseLegacy(key!, legacy);
                  return { text: result.text ?? '' };
                }
                return { text: result.text ?? '', legacy };
              }),
              catchError(() => of({ text: '', legacy }))
            );
          })
        );
      })
    );
  }

  save(spotifyId: string, text: string): Observable<void> {
    const url = this.url(spotifyId);
    return text.trim() ? this.http.put(url, { text }).pipe(map(() => undefined)) : this.http.delete<void>(url);
  }

  private url(spotifyId: string): string {
    return `${environment.baseUri}/v1/album/${encodeURIComponent(spotifyId)}/note`;
  }

  private readLegacy(key?: string): string | undefined {
    if (!key) return undefined;
    try {
      const text = localStorage.getItem(key);
      return text?.trim() ? text : undefined;
    } catch {
      return undefined;
    }
  }

  private releaseLegacy(key: string, confirmedText: string): void {
    try {
      // Keep another tab's edit and keep the original if the browser disallows removal.
      if (localStorage.getItem(key) === confirmedText) localStorage.removeItem(key);
    } catch {
      // The note on the server has already been confirmed.
    }
  }
}
