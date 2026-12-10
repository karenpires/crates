import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NgbActiveModal } from '@ng-bootstrap/ng-bootstrap';
import { Store } from '@ngrx/store';
import { skip, Subscription } from 'rxjs';
import { selectAuthToken } from '../../../auth/store/selectors/auth.selectors';
import { AlbumNotesService } from '../../services/album-notes.service';

@Component({
  selector: 'crates-album-notes',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './album-notes.component.html',
  styles: [':host { display: flex; flex-direction: column; min-height: 0; }']
})
export class AlbumNotesComponent implements OnInit, OnDestroy {
  albumName = '';
  spotifyId = '';
  note = '';
  legacy?: string;
  ready = false;
  saving = false;
  closing = false;
  error = '';
  private persisted = '';
  private timeout?: ReturnType<typeof setTimeout>;
  private request?: Subscription;
  private session?: Subscription;

  constructor(readonly activeModal: NgbActiveModal, private readonly notes: AlbumNotesService,
              private readonly store: Store) {}

  get dirty(): boolean {
    return this.note !== this.persisted;
  }

  get status(): string {
    if (this.error) return '';
    if (!this.ready) return 'Carregando…';
    if (this.saving) return 'Salvando…';
    if (this.dirty) return 'Alterações pendentes';
    return this.persisted ? 'Nota salva' : 'Sem nota salva';
  }

  ngOnInit(): void {
    this.session = this.store.select(selectAuthToken).pipe(skip(1)).subscribe(() => this.activeModal.close());
    this.load();
  }

  ngOnDestroy(): void {
    clearTimeout(this.timeout);
    this.request?.unsubscribe();
    this.session?.unsubscribe();
  }

  load(): void {
    this.error = '';
    this.request = this.notes.load(this.spotifyId).subscribe({
      next: result => {
        this.note = this.persisted = result.text;
        this.legacy = result.legacy;
        this.ready = true;
      },
      error: () => { this.error = 'Não foi possível carregar a nota.'; }
    });
  }

  edit(text: string): void {
    this.note = text;
    this.error = '';
    clearTimeout(this.timeout);
    this.timeout = setTimeout(() => this.save(), 650);
  }

  delete(): void {
    this.note = '';
    this.save();
  }

  requestClose(): void {
    this.closing = true;
    this.save();
  }

  save(): void {
    clearTimeout(this.timeout);
    if (this.saving) return;
    if (!this.ready || !this.dirty) {
      if (this.closing) this.activeModal.close(this.ready ? !!this.persisted : undefined);
      return;
    }

    const submitted = this.note;
    const text = submitted.trim() ? submitted : '';
    this.saving = true;
    this.error = '';
    this.request = this.notes.save(this.spotifyId, text).subscribe({
      next: () => {
        this.persisted = text;
        if (this.note === submitted) this.note = text;
        this.saving = false;
        // A newer draft can arrive while the previous request is in flight.
        if (this.closing || this.dirty) this.save();
      },
      error: () => {
        this.saving = this.closing = false;
        this.error = 'Não foi possível salvar. Sua anotação continua no editor.';
      }
    });
  }

  discard(): void {
    this.activeModal.close(!!this.persisted);
  }
}
