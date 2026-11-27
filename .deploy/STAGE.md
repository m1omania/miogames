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
- Partner logos, avatars and the retained SQLite backup live on the 5 GiB PVC
  `miogames-data`. One replica and `Recreate` protect the RWO media volume.

## Runtime settings

Vault KV v2: `solargroup/stage/miogames`. App-init configures Vault Kubernetes
authentication and VSO synchronizes it to Secret `env`. Reloader restarts the
application after updates.
`DATABASE_URL` uses `postgresql+psycopg://` with `sslmode=verify-full`.
The stage CA mounts at `/etc/miogames/postgresql/ca.crt`.
Database credentials belong only in Vault.

Set `SOLAR_APP_ID` and `SOLAR_CLIENT_SECRET` in that Vault path, without putting
either in build arguments or GitHub workflow output. The application runs in
`SOLAR_API_MODE=live`; OAuth and rewards require valid credentials.

Register this exact callback in the Solar game application:
`https://games.devastation.ru/auth/solar/callback`.
The Solar API is `https://solar-api.devastation.ru`.
This is a fresh game database; production data is not imported.
The default campaign `dirizhabl-vverh` is not present yet. Create the intended
stage campaign or import approved pilot data before testing gameplay.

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

## SQLite to PostgreSQL cutover

The one-off CI path is enabled only while repository variable
`MIOGAMES_MIGRATE_POSTGRES=true`. The deploy job pauses the application, waits for
the operator's Vault URL update, migrates in a Kubernetes Job, and resumes only
after row verification succeeds. Its concurrency group also blocks regular
deployments during maintenance. Remove the variable immediately after success.
The migration report is uploaded as artifact `miogames-postgresql-migration`.

First deploy an image containing the PostgreSQL driver while keeping the existing
SQLite `DATABASE_URL`. Stop application writers with a Helm upgrade setting
`replicaCount=0`. Only then update `DATABASE_URL` in Vault and wait for VSO to
refresh Secret `env`.

Run the migration from that same image in a one-off pod mounting the existing
PVC, the CA ConfigMap and `env`. With `/app` as the working directory:

```sh
python -m scripts.migrate_sqlite_to_postgres \
  --sqlite /data/miogames.db \
  --backup /data/backups/miogames-before-postgres-<timestamp>.db
```

The script refuses a nonempty PostgreSQL destination, creates a consistent SQLite
backup, checks integrity/foreign keys, copies all model tables in one transaction,
compares row counts and SHA-256 digests, and advances PostgreSQL ID sequences.
It never logs credentials or row contents. After success, remove the migration
pod and restore `replicaCount=1` with Helm. Verify rollout, database-backed API
requests, and the PostgreSQL connection.

Keep the SQLite backup and original file. Before PostgreSQL accepts application
writes, a failed cutover can return to the old Vault URL and image. Once it accepts
writes, returning to SQLite requires migrating those newer writes as well.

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

Validation: container smoke, four Solar adapter tests and four static path
regression tests pass. The frontend build passes. An existing frontend test expects the
old tier title `Давилка` at 50 points while the application uses `Игрок`.
