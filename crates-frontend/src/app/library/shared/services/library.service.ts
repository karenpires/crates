import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Pageable } from '../../../shared/model/pageable.model';
import { AlbumDetails } from '../model/album-details.model';
import { Album } from '../model/album.model';
import { Page } from '../../../shared/model/page.model';
import { catchError, exhaustMap, first, map, Observable, of, switchMap, throwError, timeout, timer } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { LibraryAlbumFilter } from '../model/library-album-filter.enum';
import { Library, isLibrarySyncActive } from '../model/library.model';

@Injectable({
  providedIn: 'root'
})
export class LibraryService {

  constructor(private http: HttpClient) {
  }

  getAlbums(pageable: Pageable, search?: string, filters?: LibraryAlbumFilter[], sort?: string): Observable<Page<Album>> {
    let params: any = {
      page: pageable.pageNumber,
      size: pageable.pageSize,
      ...(sort ? { sort } : {}),
    };
    if (filters) {
      params = {
        ...params,
        filters: filters.join(',')
      }
    }
    if (search) {
      params = {
        ...params,
        search,
      }
    }
    
    return this.http.get(`${environment.baseUri}/v1/library/albums`, {
      params,
    }).pipe(
      map(response => Object.assign(new Page<Album>(), response) as Page<Album>),
      map(page => {
        page.content = page.content.map(album => ({
          ...album,
          images: [...(album.images || [])].sort((a, b) => b.width - a.width)
        }));
        return page;
      })
    );
  }

  getAlbumDetails(spotifyId: string): Observable<AlbumDetails> {
    return this.http.get<AlbumDetails>(`${environment.baseUri}/v1/album/${encodeURIComponent(spotifyId)}/details`);
  }

  getLibrary(): Observable<Library> {
    return this.http.get(`${environment.baseUri}/v1/library`).pipe(
      map(response => Object.assign(new Library(), response) as Library),
      catchError(error => error.status === 404 ? of(null) : throwError(() => error))
    );
  }

  synchronize(): Observable<Library> {
    const sync$ = this.http.post(`${environment.baseUri}/v1/library/sync`, undefined);
    return sync$.pipe(timeout(15_000), switchMap(() => this.pollLibrary()));
  }

  pollLibrary(): Observable<Library> {
    const load$ = this.getLibrary();
    return timer(0, 1000).pipe(
      exhaustMap(() => load$),
      first(library => !!library && !isLibrarySyncActive(library.state)),
      timeout(120_000)
    )
  }
}
