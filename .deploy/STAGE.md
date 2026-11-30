# Solar stage

- Repository: `solar-group-tech/miogames`; deploy branch: `solar-pilot` only.
- Original repository: `m1omania/miogames`, retained as the local `upstream` remote.
  All original branches and commits were copied without rewriting history.
- URL: https://games.devastation.ru
- Kubernetes context: `do-fra1-zion-cluster`; namespace: `miogames-stage`.
- Helm release: `miogames`, chart: `.deploy/helm`.
- Bootstrap image: `registry.digitalocean.com/zion-registry/miogames:stage-e068df70-solar2`,
  digest `sha256:ee754bd1e4564b9a1fc41337291ccdaa0edbdf4d24f5f905715f86f8f9e9a945`.
- App-init: `../infra/application-init`, including `miogames-stage.tf`.
- Gateway/TLS are managed by app-init Terraform. DNS is a CNAME to
  `zion-istio-lb.devastation.ru` (Cloudflare record `d7db70f9d21ae443648c5ad8d64b7a6b`).
- Database: `miogames_stage`, role `miogames_stage`, in `solar-api-stage`
  (`422479d6-50ab-4492-91e1-53f36dc9767b`, PostgreSQL 18). The application uses
  the private endpoint with `sslmode=verify-full` and the stage cluster CA.
  The temporary database/role in `solargroup-prod` were deleted before any data
  was migrated. No production database is used.
- Media: private DigitalOcean Spaces bucket `miogames-stage-media` in `fra1`,
  versioning enabled. Images use `avatars/` and `partner-logos/` prefixes and
  retain their `/media/...` URLs through the application. Archives cannot be
  served by this route; anonymous access to the bucket is disabled.
- The Helm chart uses rolling updates and has no PVC or `/data` mount.
- Bucket Terraform: app-init `miogames-storage/`, separate remote state
  `application-init-miogames-storage.tfstate`.

## Runtime settings

Vault KV v2: `solargroup/stage/miogames`. App-init configures Vault Kubernetes
authentication and VSO synchronizes it to Secret `env`. Reloader restarts the
application after updates.
`DATABASE_URL` uses `postgresql+psycopg://` with `sslmode=verify-full`.
The stage CA mounts at `/etc/miogames/postgresql/ca.crt`.
Database and Spaces credentials belong only in Vault.
`MEDIA_STORAGE=s3`, `S3_ENDPOINT_URL=https://fra1.digitaloceanspaces.com`,
`S3_REGION=fra1`, `S3_BUCKET=miogames-stage-media`, `S3_ACCESS_KEY_ID`, and
`S3_SECRET_ACCESS_KEY` configure the private bucket. The runtime key is limited
to this bucket. The chart enforces S3 mode and rejects incomplete credentials.
Other deployments and local development retain the local-media default.

Set `SOLAR_APP_ID` and `SOLAR_CLIENT_SECRET` in that Vault path, without putting
either in build arguments or GitHub workflow output. The application runs in
`SOLAR_API_MODE=live`; OAuth and rewards require valid credentials.

Register this exact callback in the Solar game application:
`https://games.devastation.ru/auth/solar/callback`.
The Solar API is `https://solar-api.devastation.ru`.
This is a fresh game database; production data is not imported.
The default campaign `dirizhabl-vverh` is not present yet. Create the intended
stage campaign or import approved pilot data before testing gameplay.

Admins are not hardcoded. Set Vault keys:

- `ADMIN_EMAILS` — comma-separated emails that get `is_admin` on register/login
- `ADMIN_TELEGRAM_USERNAMES` — optional Telegram usernames (without `@`)
- `ADMIN_BOOTSTRAP_CREDITS` — optional; default `10000` so a new admin can fund
  the campaign pool

Those users register/login on https://games.devastation.ru with email+password,
then create the campaign named **«Дирижабль вверх»** (slug `dirizhabl-vverh`).

## CI/CD

`.github/workflows/deploy-stage.yaml` in `solar-group-tech/miogames` builds and
deploys pushes to `solar-pilot`. Images are tagged `stage-<full commit SHA>`.
Manual runs are also restricted to that branch. It needs repository secrets:

- `KUBECONFIG_STAGE`: the namespace-scoped config published by app-init's
  `miogames-github.tf` through the existing `github.solar-group-tech` provider.
- `DIGITALOCEAN_ACCESS_TOKEN`: the inherited organization secret for pushing
  images to `zion-registry`.

The original `main` branch is retained, with no production deployment workflow.
The initial bootstrap deployment was performed locally; subsequent stage
updates use this repository's Actions workflow.
Backend CI includes an isolated PostgreSQL 18 service to verify SQLite row
migration, booleans, timestamps, Unicode, foreign keys, and ID sequences.
Media tests cover partner logo uploads, Telegram avatars, stable URLs, private
archives, HEAD requests, S3 failures and the local-development fallback.
After each rollout `.deploy/verify-media.py` uploads a temporary image through
the application, checks public GET/HEAD bytes, verifies anonymous Spaces access
is denied, and deletes the test object. It also checks PostgreSQL and that the
deployment mounts no PVC. Results are retained as an Actions artifact.

## Completed SQLite to PostgreSQL cutover

On 2026-11-27, 20 tables / 20 rows were migrated, with counts, SHA-256 row
digests, foreign keys and generated IDs verified. The migration report remains
in the `miogames-postgresql-migration` Actions artifact. PostgreSQL is now the
authoritative database; the old one-off CI path has been removed.
The original SQLite database and the pre-migration backup are archived as
private objects under `archives/pvc-miogames-data/`. The backup object is
`archives/pvc-miogames-data/backups/miogames-before-postgres-20261127T133843Z.db`.

## PVC to Spaces cutover

One-off repository variable `MIOGAMES_MIGRATE_MEDIA=true` selects
`.deploy/migrate-media.py` in the existing stage concurrency group. It pauses
writers, mounts the old PVC read-only in a Job, copies all media and remaining
files, checks SHA-256 of every downloaded object, then deploys the application
without a PVC. The Job never prints file contents or credentials.
The `miogames-media-migration` artifact lists object names, sizes and hashes.
Remove the variable after success. Delete the retained PVC, PV and backing
DigitalOcean volume only after the storage and public API checks succeed.
If copying fails, the original PVC is preserved and the stage remains paused.

Manual deployment after building/pushing an image:

```sh
GODEBUG=http2client=0 helm --kube-context do-fra1-zion-cluster \
  upgrade --install miogames .deploy/helm --namespace miogames-stage \
  --set-string image.tag=stage-<commit> --atomic --wait --timeout 8m
```

`GODEBUG=http2client=0` avoids intermittent HTTP/2 timeouts against the DOKS API
observed during initial setup. Use it for Terraform as well if this recurs.

The deployed revision also fixes the upstream SPA file handler: encoded parent
paths, absolute paths and symlinks cannot expose files outside `static`.
Use `solar2` or a later patched build; `solar1` lacked this protection.

The frontend build passes. An existing frontend test expects the
old tier title `Давилка` at 50 points while the application uses `Игрок`.
