import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { ArtistGeography, countryName } from '../../services/artist-geography.service';

export interface AlbumFilters {
  countries: string[];
  decades: number[];
}

@Component({
  selector: 'crates-album-filters',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './album-filters.component.html'
})
export class AlbumFiltersComponent {
  @Input() filters!: AlbumFilters;
  @Input() geography!: ReadonlyMap<number, ArtistGeography>;
  @Input() geographyAvailable = false;
  @Output() filtersChange = new EventEmitter<AlbumFilters>();

  readonly countryName = countryName;
  readonly decades = Array.from({
    length: Math.floor(new Date().getFullYear() / 10) - 187 + 1
  }, (_, index) => 1870 + index * 10).reverse();

  get countryOptions(): string[] {
    const countries = [...this.geography.values()].flatMap(artist => artist.countryCode ? [artist.countryCode] : []);
    return [...new Set([...countries, ...this.filters.countries])]
      .filter(code => code !== 'UNKNOWN')
      .sort((left, right) => countryName(left).localeCompare(countryName(right), 'pt-BR'));
  }

  toggleCountry(code: string, checked: boolean): void {
    const countries = checked ? [...this.filters.countries, code] : this.filters.countries.filter(value => value !== code);
    this.filtersChange.emit({ ...this.filters, countries });
  }

  toggleDecade(decade: number, checked: boolean): void {
    const decades = checked ? [...this.filters.decades, decade] : this.filters.decades.filter(value => value !== decade);
    this.filtersChange.emit({ ...this.filters, decades });
  }

  clear(): void {
    this.filtersChange.emit({ countries: [], decades: [] });
  }
}
