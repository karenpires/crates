# CratesFrontendV2

This project was generated with [Angular CLI](https://github.com/angular/angular-cli) version 15.0.2.

## Development server

Run `ng serve` for a dev server. Navigate to `http://localhost:4200/`. The application will automatically reload if you change any of the source files.

## Code scaffolding

Run `ng generate component component-name` to generate a new component. You can also use `ng generate directive|pipe|service|class|guard|interface|enum|module`.

## Build

Run `ng build` to build the project. The build artifacts will be stored in the `dist/` directory.

## Running unit tests

Run `ng test` to execute the unit tests via [Karma](https://karma-runner.github.io).

## Running end-to-end tests

Run `ng e2e` to execute the end-to-end tests via a platform of your choice. To use this command, you need to first add a package that implements end-to-end testing capabilities.

## Further help

To get more help on the Angular CLI use `ng help` or go check out the [Angular CLI Overview and Command Reference](https://angular.io/cli) page.

## Standalone demo

Install the locked frontend dependencies with `yarn install --frozen-lockfile`, then
run `yarn demo` and open http://127.0.0.1:3000. Set `HOST=0.0.0.0` when using
a remote preview, or set `PORT` to choose a different demo port.

The demo builds to `dist/crates-demo` and serves its own fixture API. Its session
is simulated, and edits are kept in memory per browser session until the server
restarts. Fictional playlists appear as themed crates in the existing album UI.
Use the regular `yarn start` and `yarn build:prod` commands for the normal app.

### MusicBrainz preview

The demo includes one real album, Radiohead's **OK Computer**. Its cover and
album ID come from [Spotify](https://open.spotify.com/album/7dxKtc08dYeRVHt3p9CZJn);
the artist's Spotify relationship, MBID and country (GB) are recorded in
[MusicBrainz](https://musicbrainz.org/artist/a74b1b7f-71a5-4011-9441-d0b5e4122711).
Track titles and durations come from the [1997 MusicBrainz release](https://musicbrainz.org/release/1834eae1-741b-3c03-9ca5-0df3decb43ea).
The preview serves this fixture locally, and corrections last only for the demo
session. It never queues MusicBrainz requests.

The Spring backend uses the PostgreSQL migration and a rate-limited background
worker. Set `MUSICBRAINZ_USER_AGENT` to the deployed app name/version and contact
address if overriding the default. Set `EXTERNAL_MUSICBRAINZ_GEOGRAPHY_ENABLED=false`
to pause background enrichment. The existing Cloudflare Worker/D1 deployment
does not expose the geography endpoints.


### Notas pessoais

No backend Spring, as notas usam PostgreSQL após a migração Flyway 19. Rode a
demo para testar o editor com armazenamento por sessão sem usar um banco real.
O [guia de atualização](../docs/local-update.md#notas-pessoais-dos-álbuns)
explica como recuperar notas antigas do navegador.
