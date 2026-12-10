import { Injectable } from '@angular/core';
import { NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { Album } from '../../library/shared/model/album.model';
import { ArtistGeography } from './artist-geography.service';
import { AlbumDetailsComponent } from '../components/album-details/album-details.component';

@Injectable({ providedIn: 'root' })
export class AlbumDetailsModal {
  constructor(private readonly modal: NgbModal) {}

  open(album: Album, host: HTMLElement, geography: ReadonlyMap<number, ArtistGeography>, crateId?: number): void {
    const cover = host.querySelector('.album-image-container');
    const width = cover?.getBoundingClientRect().width ?? this.measureGridCover(host);
    const ref = this.modal.open(AlbumDetailsComponent, {
      centered: true,
      scrollable: true,
      size: 'lg',
      ariaLabelledBy: 'album-details-title'
    });
    const details: AlbumDetailsComponent = ref.componentInstance;
    details.album = album;
    details.geography = geography;
    details.coverWidth = width * 1.5;
    details.crateId = crateId;
  }

  private measureGridCover(host: HTMLElement): number {
    const row = host.querySelector<HTMLElement>('.list-content .row.gx-0');
    if (!row?.offsetWidth) return 240;

    // A list uses the same content width as the responsive grid.
    const columns = window.matchMedia('(min-width: 1200px)').matches ? 4
      : window.matchMedia('(min-width: 992px)').matches ? 3 : 2;
    const renderedWidth = row.getBoundingClientRect().width;
    const rootFontSize = parseFloat(getComputedStyle(document.documentElement).fontSize);
    return renderedWidth / columns - rootFontSize * renderedWidth / row.offsetWidth;
  }
}
