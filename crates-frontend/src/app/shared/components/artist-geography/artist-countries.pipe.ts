import { Pipe, PipeTransform } from '@angular/core';
import { Artist } from '../../../library/shared/model/artist.model';
import { ArtistGeography, countryName } from '../../services/artist-geography.service';

@Pipe({ name: 'artistCountries', standalone: true })
export class ArtistCountriesPipe implements PipeTransform {
  transform(artists: Artist[] = [], geography: ReadonlyMap<number, ArtistGeography>): string {
    const codes = new Set(artists.map(artist => geography.get(artist.id)?.countryCode).filter(Boolean));
    return [...codes].map(code => countryName(code!)).join(' · ');
  }
}
