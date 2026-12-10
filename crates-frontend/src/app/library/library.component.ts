import { AlbumFilters } from '../shared/components/album-filters/album-filters.component';
import { AlbumSort, DEFAULT_ALBUM_SORT, toSortParam } from '../shared/model/album-sort.model';
import { ArtistGeography, geographySearch } from '../shared/services/artist-geography.service';
import { Component, OnDestroy, OnInit, ElementRef, ViewChild, AfterViewInit } from '@angular/core';
import { AlbumDetailsModal } from '../shared/services/album-details-modal.service';
import { Album } from './shared/model/album.model';
import { Observable, Subject, take, takeUntil, tap, withLatestFrom } from 'rxjs';
import { DEFAULT_PAGE_SIZE, Pageable } from '../shared/model/pageable.model';
import { NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { CrateSelectionModal } from '../crate/shared/modal/crate-selection/crate-selection.modal';
import { Store } from '@ngrx/store';
import { loadAlbums, reloadAlbums } from './store/actions/load-albums.actions';
import { LibraryAlbumFilter } from './shared/model/library-album-filter.enum';
import {
  selectAlbumsHasNextPage,
  selectAlbumsLoading,
  selectAlbumPageable,
  selectAllAlbums,
  selectHideCrated,
  selectLibrary, selectLibraryListType,
  selectLibraryLoaded,
  selectLibraryLoading,
  selectLibraryError,
  selectSelectedAlbums,
  selectSelectedAlbumCount,
  selectHasSelectedAlbums
} from './store/selectors/library.selectors';
import { clearAlbumSelection, toggleAlbumSelection } from './store/actions/album-selection.action';
import { loadLibrary, syncLibrary } from './store/actions/sync.actions';
import { addAlbumsToCrate } from '../crate/store/actions/crate-album.actions';
import { Library, isLibrarySyncActive, isLibrarySyncFailed } from './shared/model/library.model';
import { hideCratedAlbums, showCratedAlbums, toggleListType } from './store/actions/library-option.actions';
import { ListType } from '../shared/model/list-type.model';
import * as NavigationActions from '../shared/store/actions/navigation.actions';

@Component({
  selector: 'crate-library',
  templateUrl: './library.component.html',
  styleUrls: ['./library.component.scss']
})
export class LibraryComponent implements OnInit, OnDestroy, AfterViewInit {
  albums: Album[] = [];
  albums$: Observable<Album[]>;
  selectedAlbums$: Observable<Album[]>;
  selectedAlbumCount$: Observable<number>;
  albumsSelected$: Observable<boolean>;
  hideCrated = true;
  destroy$ = new Subject<boolean>();
  hasNextPage$: Observable<boolean>;
  albumsLoading$: Observable<boolean>;
  library$: Observable<Library>;
  libraryLoaded$: Observable<boolean>;
  libraryLoading$: Observable<boolean>;
  libraryError$ = this.store.select(selectLibraryError);
  libraryListType: ListType;
  search: string;
  geographyAvailable = false;
  filtersOpen = false;
  albumFilters: AlbumFilters = { countries: [], decades: [] };

  changeAlbumFilters(filters: AlbumFilters): void {
    this.albumFilters = filters;
    this.reloadAlbums();
  }

  updateGeography(metadata: ReadonlyMap<number, ArtistGeography>): void {
    const changed = this.albumFilters.countries.length && (
      metadata.size !== this.geography.size ||
      [...metadata].some(([id, artist]) => artist.countryCode !== this.geography.get(id)?.countryCode)
    );
    this.geography = metadata;
    this.geographyAvailable = true;
    if (changed) this.reloadAlbums();
  }
  albumSort: AlbumSort = DEFAULT_ALBUM_SORT;

  changeSort(sort: AlbumSort): void {
    this.albumSort = sort;
    this.reloadAlbums();
  }
  geography: ReadonlyMap<number, ArtistGeography> = new Map();

  editing = false;

  // Pull to refresh properties
  @ViewChild('libraryContainer', { static: false }) libraryContainer!: ElementRef;
  pullToRefreshThreshold = 100;
  isPulling = false;
  pullDistance = 0;
  startY = 0;

  isLibrarySyncActive = isLibrarySyncActive;
  isLibrarySyncFailed = isLibrarySyncFailed;
  ListType = ListType;

  constructor(private readonly albumDetails: AlbumDetailsModal,
              private readonly host: ElementRef<HTMLElement>,
              private modal: NgbModal,
              private store: Store) {
    this.hasNextPage$ = this.store.select(selectAlbumsHasNextPage);
    this.albumsLoading$ = this.store.select(selectAlbumsLoading);
    this.library$ = this.store.select(selectLibrary);
    this.libraryLoaded$ = this.store.select(selectLibraryLoaded);
    this.libraryLoading$ = this.store.select(selectLibraryLoading);
    this.albums$ = this.store.select(selectAllAlbums);
    this.selectedAlbums$ = this.store.select(selectSelectedAlbums);
    this.selectedAlbumCount$ = this.store.select(selectSelectedAlbumCount);
    this.albumsSelected$ = this.store.select(selectHasSelectedAlbums);

    this.store.select(selectHideCrated)
      .pipe(
        tap(hideCrated => {
          this.hideCrated = hideCrated
        }),
        takeUntil(this.destroy$)
      ).subscribe();

    this.store.select(selectAllAlbums).pipe(
      tap(albums => (this.albums = albums)),
      takeUntil(this.destroy$)
    ).subscribe();

    this.store.select(selectLibraryListType).pipe(
      tap(listType => (this.libraryListType = listType)),
      takeUntil(this.destroy$)
    ).subscribe();
  }

  ngOnInit(): void {
    // Set navigation context to 'library' since this is the user's Spotify library
    this.store.dispatch(NavigationActions.setNavigationContext({ context: 'library' }));
    
    this.loadAlbums();
  }

  ngAfterViewInit(): void {
    this.initPullToRefresh();
  }

  ngOnDestroy(): void {
    this.destroy$.next(true);
    this.destroy$.unsubscribe();
    
    // Clean up pull-to-refresh event listeners
    window.removeEventListener('touchstart', this.onTouchStart.bind(this));
    window.removeEventListener('touchmove', this.onTouchMove.bind(this));
    window.removeEventListener('touchend', this.onTouchEnd.bind(this));
  }

  loadAlbums(): void {
    this.reloadAlbums();
    this.store.dispatch(loadLibrary());
  }

  reloadAlbums(): void {
    this.store.dispatch(reloadAlbums({
      pageable: Pageable.of(0, DEFAULT_PAGE_SIZE),
      search: geographySearch(this.search, this.albumFilters.countries, this.albumFilters.decades),
      sort: toSortParam(this.albumSort),
      filters: this.hideCrated ? [LibraryAlbumFilter.ExcludeCrated] : [],
    }));
  }

  trackByAlbumId(index: number, album: Album): string {
    return album.spotifyId;
  }

  getArtistNames(album: Album) {
    return album.artists.map(artist => artist.name).join(', ');
  }

  getAlbumImageUrl(album: Album): string | null {
    return album.images && album.images.length > 0 ? album.images[0].url : null;
  }

  isInLibrary(album: Album): boolean {
    // Library albums have a database ID, global search results don't
    return album.id != null;
  }

  loadMore(): void {
    this.store.select(selectAlbumPageable).pipe(take(1)).subscribe(pageable => {
      this.store.dispatch(loadAlbums({
        pageable: pageable.nextPageable(),
        search: geographySearch(this.search, this.albumFilters.countries, this.albumFilters.decades),
        sort: toSortParam(this.albumSort),
        filters: this.hideCrated ? [LibraryAlbumFilter.ExcludeCrated] : [],
      }));
    });
  }

  toggleEditing(): void {
    this.editing = !this.editing;
    if (!this.editing) this.clearSelection();
  }

  onAlbumClick(album: Album): void {
    if (this.editing) {
      this.store.dispatch(toggleAlbumSelection({ album }));
      return;
    }

    this.albumDetails.open(album, this.host.nativeElement, this.geography);
  }

  clearSelection() {
    this.store.dispatch(clearAlbumSelection());
  }

  syncLibrary() {
    this.store.dispatch(syncLibrary());
  }

  addAlbumsToCrate() {
    const modalRef = this.modal.open(CrateSelectionModal, {
      centered: true
    });
    
    // Handle successful crate selection
    modalRef.closed.pipe(
      withLatestFrom(this.selectedAlbums$),
      tap(([crate, selectedAlbums]) => {
        this.store.dispatch(addAlbumsToCrate({ crate, albums: selectedAlbums }));
        this.clearSelection();
      }),
    ).subscribe();
    
    // Handle modal dismissal/cancellation
    modalRef.dismissed.pipe(
      tap(() => {
        this.clearSelection();
      })
    ).subscribe();
  }

  handleSearch($event: string) {
    this.search = $event?.trim() ?? '';
    this.reloadAlbums();
  }

  toggleLibraryListType(listType: ListType) {
    this.store.dispatch(toggleListType({ listType }));
  }

  onFilterChange(hideCrated: boolean) {
    this.store.dispatch(hideCrated ? hideCratedAlbums() : showCratedAlbums());
    this.reloadAlbums();
  }

  // Pull to refresh methods
  initPullToRefresh() {
    // Attach to the whole window for better touch detection
    window.addEventListener('touchstart', this.onTouchStart.bind(this), { passive: false });
    window.addEventListener('touchmove', this.onTouchMove.bind(this), { passive: false });
    window.addEventListener('touchend', this.onTouchEnd.bind(this), { passive: false });
  }

  onTouchStart(event: TouchEvent) {
    if (window.scrollY === 0) {
      this.startY = event.touches[0].clientY;
      this.isPulling = false;
    }
  }

  onTouchMove(event: TouchEvent) {
    if (this.startY === 0 || !this.libraryContainer) return;

    const currentY = event.touches[0].clientY;
    const diffY = currentY - this.startY;

    // Only pull if at top and pulling down
    if (window.scrollY === 0 && diffY > 0) {
      event.preventDefault(); // Prevent default scroll behavior
      
      this.pullDistance = Math.min(diffY * 0.6, this.pullToRefreshThreshold * 1.5); // Damping effect
      this.isPulling = this.pullDistance > 20;
      
      // Apply transform to entire library container and pull indicator
      const libraryContainer = this.libraryContainer.nativeElement;
      const pullIndicator = libraryContainer.querySelector('.pull-refresh-indicator') as HTMLElement;
      
      if (libraryContainer && pullIndicator) {
        // Move the entire library container (header + content) down
        libraryContainer.style.transform = `translateY(${this.pullDistance}px)`;
        
        // Show/animate the pull indicator
        const progress = Math.min(this.pullDistance / this.pullToRefreshThreshold, 1);
        pullIndicator.style.transform = `translateY(${-100 + (progress * 100)}%)`;
        pullIndicator.style.opacity = progress.toString();
      }
    }
  }

  onTouchEnd(event: TouchEvent) {
    if (this.isPulling && this.pullDistance >= this.pullToRefreshThreshold) {
      this.triggerRefresh();
    }
    
    this.resetPullToRefresh();
    this.startY = 0;
  }

  triggerRefresh() {
    this.syncLibrary();
    
    // Add haptic feedback if available
    if ('vibrate' in navigator) {
      navigator.vibrate(50);
    }
  }

  resetPullToRefresh() {
    this.isPulling = false;
    this.pullDistance = 0;

    if (this.libraryContainer) {
      const libraryContainer = this.libraryContainer.nativeElement;
      const pullIndicator = libraryContainer.querySelector('.pull-refresh-indicator') as HTMLElement;

      if (libraryContainer && pullIndicator) {
        // Reset library container position
        libraryContainer.style.transform = 'translateY(0)';

        // Hide pull indicator
        pullIndicator.style.transform = 'translateY(-100%)';
        pullIndicator.style.opacity = '0';
      }
    }
  }
}
