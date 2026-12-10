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
2. O Flyway aplica `V00_0_18__artist_geography.sql` na inicialização do Spring quando habilitado. A migração acrescenta três tabelas para metadados de artista, correções e controle de requisições ao MusicBrainz. Preserve o histórico do Flyway. Em ambientes que executam migrações por um processo separado, aplique a versão 18 por esse processo antes de iniciar o backend atualizado.
3. Após confirmar a migração nos logs, atualize o frontend e verifique o login do Spotify, a Library e um crate existente. Os países aparecem conforme o enriquecimento em segundo plano conclui as consultas. O popup do álbum permite solicitar a atualização dos artistas daquele álbum.
4. Opcionalmente, configure `MUSICBRAINZ_USER_AGENT` com o nome, versão e um contato da instalação. Use `EXTERNAL_MUSICBRAINZ_GEOGRAPHY_ENABLED=false` para pausar o enriquecimento em segundo plano.

A demo iniciada com `yarn demo` usa uma API simulada separada. As notas ficam no navegador, por conta e álbum. Preserve a origem do frontend e o perfil do navegador para manter acesso a elas. A implantação Cloudflare Worker/D1 oferece o detalhe de álbuns e os filtros por década, mas o enriquecimento por país e a migração Flyway descritos aqui pertencem à implantação Spring/PostgreSQL.
