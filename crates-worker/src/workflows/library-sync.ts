import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from 'cloudflare:workers';
import type { Env } from '../env';
import { savedAlbumStatements } from '../lib/catalog';
import { ARTIST_BATCH, enrichArtistGenres } from '../lib/genres';
import {
  LIBRARY_CONTAINS_LIMIT,
  spGetSavedAlbums,
  spLibraryContains,
  withUserToken,
  type UserTokenRow,
} from '../lib/spotify';

export interface LibrarySyncParams {
  userId: number;
  firstSync: boolean;
}

const STEP_CONFIG = {
  retries: { limit: 3, delay: '10 seconds', backoff: 'exponential' },
  timeout: '10 minutes',
} as const;

const SAVED_PAGE_SIZE = 50; // Spotify max for /me/albums
const PAGES_PER_STEP = 10;
const REMOVALS_PER_STEP = 2000;
const ARCHIVE_ID_CHUNK = 99;
const ARTIST_BATCHES_PER_STEP = 4;

export class LibrarySyncWorkflow extends WorkflowEntrypoint<Env, LibrarySyncParams> {
  async run(event: WorkflowEvent<LibrarySyncParams>, step: WorkflowStep): Promise<void> {
    const { userId, firstSync } = event.payload;
    try {
      for (let chunk = 0; ; chunk++) {
        const done = await step.do(`import-${chunk}`, STEP_CONFIG, () => this.importPages(userId, chunk));
        if (done) break;
      }
      for (let chunk = 0; ; chunk++) {
        const more = await step.do(`enrich-artists-${chunk}`, STEP_CONFIG, () => this.enrichArtists());
        if (!more) break;
      }
      if (!firstSync) {
        const removed: number[][] = [];
        let cursor = Number.MAX_SAFE_INTEGER;
        for (let chunk = 0; cursor >= 0; chunk++) {
          const result = await step.do(`check-removals-${chunk}`, STEP_CONFIG,
            () => this.findRemovals(userId, cursor));
          removed.push(result.ids);
          cursor = result.cursor;
        }
        for (const [chunk, ids] of removed.entries()) {
          await step.do(`archive-removals-${chunk}`, STEP_CONFIG, () => this.archiveRemoved(ids));
        }
      }
      await step.do('finalize', STEP_CONFIG, async () => {
        const now = Date.now();
        await this.env.DB.prepare(
          'UPDATE library SET state = ?, updated_at = ?, last_successful_sync_at = ? WHERE spotify_user_id = ?',
        ).bind(firstSync ? 'IMPORTED' : 'UPDATED', now, now, userId).run();
      });
    } catch (e) {
      await step.do('mark-failed', async () => {
        await this.setLibraryState(userId, firstSync ? 'IMPORT_FAILED' : 'UPDATE_FAILED');
      });
      throw e;
    }
  }

  private async userToken(userId: number): Promise<UserTokenRow> {
    const row = await this.env.DB.prepare(
      `SELECT t.id AS token_id, t.access_token, t.refresh_token
         FROM spotify_user u JOIN token t ON t.id = u.token_id
        WHERE u.id = ?`,
    )
      .bind(userId)
      .first<UserTokenRow>();
    if (!row) throw new Error(`no token for user ${userId}`);
    return row;
  }

  private async setLibraryState(userId: number, state: string): Promise<void> {
    await this.env.DB.prepare('UPDATE library SET state = ?, updated_at = ? WHERE spotify_user_id = ?')
      .bind(state, Date.now(), userId)
      .run();
  }

  /**
   * Check one slice of existing library albums against Spotify; archive the
   * ones no longer saved. Returns the next id cursor, or -1 when finished.
   */
  private async findRemovals(userId: number, cursor: number): Promise<{ ids: number[]; cursor: number }> {
    const rows = await this.env.DB.prepare(
      `SELECT la.id, a.spotify_id FROM library_album la JOIN album a ON a.id = la.album_id
        WHERE la.state = 'ACTIVE' AND la.spotify_user_id = ? AND la.id < ?
        ORDER BY la.id DESC LIMIT ?`,
    )
      .bind(userId, cursor, REMOVALS_PER_STEP)
      .all<{ id: number; spotify_id: string }>();
    const albums = rows.results ?? [];
    if (albums.length === 0) return { ids: [], cursor: -1 };

    const tokenRow = await this.userToken(userId);
    const toArchive: number[] = [];
    await withUserToken(this.env, tokenRow, async (token) => {
      toArchive.length = 0; // reset if retried after a mid-run refresh
      for (let i = 0; i < albums.length; i += LIBRARY_CONTAINS_LIMIT) {
        const batch = albums.slice(i, i + LIBRARY_CONTAINS_LIMIT);
        const results = await spLibraryContains(token, batch.map((a) => a.spotify_id));
        results.forEach((present, j) => {
          if (!present) toArchive.push(batch[j].id);
        });
      }
    });
    return { ids: toArchive, cursor: albums.length < REMOVALS_PER_STEP ? -1 : albums[albums.length - 1].id };
  }

  private async archiveRemoved(ids: number[]): Promise<void> {
    if (ids.length === 0) return;
    const now = Date.now();
    // D1 allows 100 bound parameters per statement, including archived_at.
    const statements: D1PreparedStatement[] = [];
    for (let i = 0; i < ids.length; i += ARCHIVE_ID_CHUNK) {
      const batch = ids.slice(i, i + ARCHIVE_ID_CHUNK);
      statements.push(this.env.DB.prepare(
        `UPDATE library_album SET state = 'ARCHIVED', archived_at = ? WHERE id IN (${batch.map(() => '?').join(',')})`,
      ).bind(now, ...batch));
    }
    await this.env.DB.batch(statements);
  }

  /** Import PAGES_PER_STEP pages of saved albums. Returns true when done. */
  private async importPages(userId: number, chunk: number): Promise<boolean> {
    const tokenRow = await this.userToken(userId);
    const now = Date.now();
    return withUserToken(this.env, tokenRow, async (token) => {
      for (let i = 0; i < PAGES_PER_STEP; i++) {
        const offset = (chunk * PAGES_PER_STEP + i) * SAVED_PAGE_SIZE;
        const page = await spGetSavedAlbums(token, offset, SAVED_PAGE_SIZE);
        if (page.items.length > 0) {
          await this.env.DB.batch(savedAlbumStatements(this.env.DB, userId, page.items, now));
        }
        if (offset + page.items.length >= page.total || page.items.length < SAVED_PAGE_SIZE) {
          return true;
        }
      }
      return false;
    });
  }

  /**
   * Backfill genres/images for artists created shallow, 50 per Spotify call.
   * Returns true if there may be more to enrich.
   */
  private async enrichArtists(): Promise<boolean> {
    for (let batch = 0; batch < ARTIST_BATCHES_PER_STEP; batch++) {
      const processed = await enrichArtistGenres(this.env, { limit: ARTIST_BATCH });
      if (processed === 0) return false;
    }
    return true;
  }
}
