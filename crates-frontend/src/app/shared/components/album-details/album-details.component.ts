import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit } from '@angular/core';
import { NgbActiveModal, NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { catchError, Observable, of, Subscription } from 'rxjs';
import { AlbumDetails } from '../../../library/shared/model/album-details.model';
import { Album } from '../../../library/shared/model/album.model';
import { LibraryService } from '../../../library/shared/services/library.service';
import { AlbumNotesService } from '../../services/album-notes.service';
import { AlbumNotesComponent } from '../album-notes/album-notes.component';
import { ArtistCountriesPipe } from '../artist-geography/artist-countries.pipe';
import { ArtistGeography, ArtistGeographyService } from '../../services/artist-geography.service';
import { AnalyticsService } from '../../services/analytics.service';

@Component({
  selector: 'crates-album-details',
  standalone: true,
  imports: [CommonModule, ArtistCountriesPipe],
  templateUrl: './album-details.component.html',
  styleUrls: ['./album-details.component.scss']
})
export class AlbumDetailsComponent implements OnInit, OnDestroy {
  album!: Album;
  geography: ReadonlyMap<number, ArtistGeography> = new Map();
  coverWidth?: number;
  crateId?: number;
  hasNotes = false;
  refreshingMetadata = false;
  metadataMessage = '';
  private refreshRequest?: Subscription;
  private notesRequest?: Subscription;
  details$!: Observable<AlbumDetails | 'error'>;

  constructor(readonly activeModal: NgbActiveModal,
              private readonly library: LibraryService,
              private readonly modal: NgbModal,
              private readonly notesService: AlbumNotesService,
              private readonly geographyService: ArtistGeographyService,
              private readonly analytics: AnalyticsService) {}

  get albumArtistNames(): string[] {
    return (this.album.artists ?? []).map(artist => artist.name);
  }

  ngOnInit(): void {
    this.notesRequest = this.notesService.load(this.album.spotifyId).subscribe({
      next: result => { this.hasNotes = !!result.text; },
      error: () => { this.hasNotes = false; }
    });
    this.details$ = this.library.getAlbumDetails(this.album.spotifyId).pipe(
      catchError(() => of('error' as const))
    );
  }

  ngOnDestroy(): void {
    this.refreshRequest?.unsubscribe();
    this.notesRequest?.unsubscribe();
  }

  refreshMetadata(): void {
    this.refreshingMetadata = true;
    this.refreshRequest = this.geographyService.refresh(this.album.id, this.crateId).subscribe({
      next: result => {
        this.refreshingMetadata = false;
        this.metadataMessage = result.queued
          ? `${result.queued} artista(s) deste álbum incluído(s) na fila.`
          : 'Os artistas deste álbum já estão na fila ou os dados foram consultados recentemente.';
      },
      error: () => {
        this.refreshingMetadata = false;
        this.metadataMessage = 'Não foi possível solicitar a atualização de metadados.';
      }
    });
  }

  formatTrackDuration(durationMs: number): string {
    const seconds = Math.floor(durationMs / 1000);
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  }

  openNotes(): void {
    this.notesRequest?.unsubscribe();
    let notes: AlbumNotesComponent;
    const ref = this.modal.open(AlbumNotesComponent, {
      centered: true,
      ariaLabelledBy: 'album-notes-title',
      beforeDismiss: () => {
        notes.requestClose();
        return false;
      }
    });
    notes = ref.componentInstance;
    notes.albumName = this.album.name;
    notes.spotifyId = this.album.spotifyId;
    ref.closed.subscribe(hasNotes => {
      if (typeof hasNotes === 'boolean') this.hasNotes = hasNotes;
    });
  }

  onSpotifyPlay(): void {
    this.analytics.track({ type: 'album_play', crateId: this.crateId, albumId: this.album.id }, { immediate: true });
  }
}
