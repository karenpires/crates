# Atualizar o Crates instalado localmente

## Antes da atualização

1. Anote o commit atual com `git rev-parse --short HEAD` e confira `git status --short`. Guarde suas alterações locais e uma cópia das configurações fora do repositório.
2. Faça um backup do PostgreSQL. Por exemplo, se sua instalação usa o contêiner `crates-database` com o usuário e banco `crates`:

   ```sh
   docker exec crates-database pg_dump -U crates -d crates -Fc > ../crates-pre-update.dump
   ```

   Ajuste nomes e credenciais para sua instalação. Guarde o backup em um local privado e confirme que ele foi gerado com sucesso antes de continuar.
3. Preserve o mesmo volume ou diretório de dados do PostgreSQL, a mesma configuração de conexão e o arquivo de configuração ativo. Mantenha sobretudo `CRATES_ENCRYPTION_KEY` e os valores atuais de `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET`, `SPOTIFY_REDIRECT_URI` e `CRATES_AUTH_CALLBACK_URI`. A chave de criptografia existente é necessária para ler os tokens já armazenados.

## Atualizar e compilar

Depois que o pull request entrar na `master`, rode os comandos abaixo a partir da raiz do repositório em uma cópia limpa da branch:

```sh
git switch master
git pull --ff-only origin master
(cd crates-backend && ./mvnw -DskipTests clean package)
(cd crates-frontend && yarn install --frozen-lockfile && yarn build:prod)
```

Use Java 17 no build do backend. Para uma instalação que roda o Angular com `yarn start`, inicie esse comando no diretório `crates-frontend` após atualizar as dependências. Para uma instalação que serve os arquivos estáticos, use a saída em `crates-frontend/dist/crates-frontend-v2`.

## Subir os serviços e verificar

1. Mantenha o PostgreSQL existente. Substitua ou reconstrua somente o backend com o mesmo perfil, URL do banco, variáveis, volumes de configuração e portas da instalação. Suba o backend antes de substituir o frontend.
2. O Flyway aplica as migrações pendentes na inicialização do Spring quando habilitado. A versão 18 acrescenta as tabelas do MusicBrainz. A versão 19 (`V00_0_19__personal_album_notes.sql`) acrescenta a tabela de notas pessoais e seu índice, preservando os dados e as tabelas anteriores. Preserve o histórico do Flyway. A versão 20 (`V00_0_20__library_last_successful_sync.sql`) acrescenta a data da última sincronização bem-sucedida. Para bibliotecas em estado `IMPORTED` ou `UPDATED`, a migração aproveita a data registrada na versão anterior. Os demais estados terão uma data confirmada após a próxima sincronização bem-sucedida. Em ambientes com migração separada, aplique as versões pendentes até a 20 antes de iniciar o backend atualizado.
3. Após confirmar a migração nos logs, atualize o frontend e verifique o login do Spotify, a Library e um crate existente. Os países aparecem conforme o enriquecimento em segundo plano conclui as consultas. O popup do álbum permite solicitar a atualização dos artistas daquele álbum.
4. Opcionalmente, configure `MUSICBRAINZ_USER_AGENT` com o nome, versão e um contato da instalação. Use `EXTERNAL_MUSICBRAINZ_GEOGRAPHY_ENABLED=false` para pausar o enriquecimento em segundo plano.

## Notas pessoais dos álbuns

No backend Spring/PostgreSQL, as notas são privadas e vinculadas à conta autenticada e ao álbum. O editor salva após uma pausa na digitação e mostra o estado do salvamento. O botão **Salvar nota** e o fechamento do editor enviam alterações pendentes antes de fechar. **Excluir nota** apaga o texto no servidor. Um registro sem conteúdo impede que uma cópia antiga de outro navegador restaure uma nota excluída.

Para importar notas locais, abra **Notas** no álbum usando a mesma conta, o mesmo perfil do navegador e a mesma origem do frontend usados para escrever a nota antiga. A importação acontece ao consultar o álbum, sem substituir a versão do servidor. Se a cópia local for diferente, o editor mostra o texto antigo para consulta e cópia. A versão local só é removida depois que o servidor confirma aquele mesmo texto. Faça essa verificação nos dispositivos em que você escreveu notas.

A demo iniciada com `yarn demo` guarda notas simuladas na sessão do servidor da demo. O recurso de notas no banco e o enriquecimento por país pertencem à implantação Spring/PostgreSQL. O Cloudflare Worker/D1 ainda não oferece esses endpoints.


## Sincronização do Spotify e telemetria

A Library é a página inicial. Use **Sync** para atualizar os álbuns salvos no Spotify. Uma falha aparece na Library com opção de tentar novamente e mantém acessíveis os álbuns locais. Uma remoção confirmada pelo Spotify arquiva somente o vínculo do álbum com a Library. O álbum continua disponível nas crates que o contêm e suas notas e dados MusicBrainz são preservados.

O Crates usa `GET /me/albums` para importar e `GET /me/library/contains` para conferir a presença de álbuns, em lotes de até 40 URIs. A autorização continua usando o escopo existente `user-library-read`. A busca em catálogo usa até dez resultados por chamada. O Spotify pode omitir campos de perfil e limitar detalhes de playlists conforme as permissões do aplicativo. [Mudanças na API do Spotify em 2026](https://developer.spotify.com/documentation/web-api/tutorials/february-2026-migration-guide)

O frontend local, o frontend de produção, a demo e as páginas públicas carregam sem LogRocket ou Google Analytics. O envio de eventos do aplicativo está desabilitado por padrão. Em uma implantação do Cloudflare Worker que use esse recurso, habilite `usageAnalyticsEnabled` na configuração Angular da implantação antes de compilar. O Spring local não implementa `POST /v1/events`. Para usar o Worker atualizado, aplique a migração D1 `0004_library_last_successful_sync.sql`. A instalação PostgreSQL usa o Flyway.
