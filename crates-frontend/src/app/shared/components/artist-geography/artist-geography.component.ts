import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, OnChanges, OnDestroy, OnInit, Output, SimpleChanges } from '@angular/core';
import { Subscription, timer } from 'rxjs';
import { ArtistGeography, ArtistGeographyService } from '../../services/artist-geography.service';

@Component({
  selector: 'crates-artist-geography',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './artist-geography.component.html'
})
export class ArtistGeographyComponent implements OnInit, OnChanges, OnDestroy {
  @Input() crateId?: number;
  @Output() metadata = new EventEmitter<ReadonlyMap<number, ArtistGeography>>();

  available = false;
  pending = 0;
  private poll?: Subscription;
  private request?: Subscription;

  constructor(private readonly service: ArtistGeographyService) {}

  ngOnInit(): void {
    if (!this.poll) this.poll = timer(0, 15000).subscribe(() => this.load());
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['crateId']) {
      this.poll?.unsubscribe();
      this.poll = timer(0, 15000).subscribe(() => this.load());
    }
  }

  ngOnDestroy(): void {
    this.poll?.unsubscribe();
    this.request?.unsubscribe();
  }

  private load(): void {
    this.request?.unsubscribe();
    this.request = this.service.get(this.crateId).subscribe({
      next: entries => {
        this.available = true;
        this.pending = entries.filter(entry => entry.status === 'pending').length;
        this.metadata.emit(new Map(entries.map(entry => [entry.artistId, entry])));
      },
      error: () => { this.available = false; }
    });
  }
}
