import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NgbActiveModal } from '@ng-bootstrap/ng-bootstrap';
import { Store } from '@ngrx/store';
import { take } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { selectUser } from '../../../user/store/selectors/user.selectors';

export function albumNoteKey(userId: number, spotifyId: string): string {
  return `${environment.authStorageKey}:album-notes:${userId}:${spotifyId}`;
}

@Component({
  selector: 'crates-album-notes',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './album-notes.component.html',
  styles: [':host { display: flex; flex-direction: column; min-height: 0; }']
})
export class AlbumNotesComponent implements OnInit {
  albumName = '';
  spotifyId = '';
  note = '';
  storageKey?: string;
  error = '';

  constructor(readonly activeModal: NgbActiveModal, private readonly store: Store) {}

  ngOnInit(): void {
    this.store.select(selectUser).pipe(take(1)).subscribe(user => {
      if (user?.id == null || !this.spotifyId) {
        this.error = 'Não foi possível identificar a conta para guardar a nota.';
        return;
      }
      const key = albumNoteKey(user.id, this.spotifyId);
      try {
        this.note = localStorage.getItem(key) ?? '';
        this.storageKey = key;
      } catch {
        this.error = 'O armazenamento deste navegador está indisponível.';
      }
    });
  }

  save(): void {
    if (!this.storageKey) return;
    try {
      if (this.note.trim()) {
        localStorage.setItem(this.storageKey, this.note);
      } else {
        localStorage.removeItem(this.storageKey);
      }
      this.activeModal.close(!!this.note.trim());
    } catch {
      this.error = 'Não foi possível guardar a nota neste navegador.';
    }
  }
}
