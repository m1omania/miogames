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
- SQLite, partner logos and avatars live on the retained 5 GiB PVC
  `miogames-data`. One replica and `Recreate` avoid concurrent writers.

## Runtime settings

Vault KV v2: `solargroup/stage/miogames`. App-init configures Vault Kubernetes
authentication and VSO synchronizes it to Secret `env`. Reloader restarts the
application after updates.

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
