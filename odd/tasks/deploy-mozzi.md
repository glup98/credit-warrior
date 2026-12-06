# Deploy Credit Warrior to mozzi (Tailscale-only)

Run the full stack on the home server `mozzi` (ssh alias `mozzilab`) reachable only over the
tailnet, without disturbing the media (arr) stack, with daily database backups pulled to the laptop.

## Specs

- S1 "publicarla para yo tener acceso desde donde sea" — the app is reachable from the user's and
  his wife's devices anywhere, over Tailscale only (option "A. mozzi + Tailscale"), never exposed
  to the public internet (the API has no authentication).
- S2 "que no afecte al arr stack multimedia que esta corriendo alli actualmente" — separate compose
  project, loopback-only ports that do not collide (3100 web, 8100 api), CPU/RAM limits, lower CPU
  priority, bounded logs, excluded from watchtower auto-updates.
- S3 "que no ocupe tantisimo espacio" — images are built on the laptop and shipped; only the current
  and previous image tags are kept on mozzi.
- S4 Backups: daily `pg_dump` on mozzi with retention, copied off-server to "Mi laptop (rsync)".
- S5 "lo mejor es que me afecte lo menos posible" — one command deploys; restore is documented.

## Tasks

- T1 [S2-S5] Deploy artifacts in `deploy/mozzi/` (compose, deploy script, backup loop, pull script,
  README), validated locally — inline — commit: (this commit)
- T2 [S1-S3] First deploy to mozzi after explicit confirmation — inline — done (40ea520)
- T3 [S1] Tailscale Serve HTTPS (443 web, 8443 api) and end-to-end check — done (L9)
- T4 [S4] Laptop systemd user timer pulling backups + restore drill — inline
- T5 [S1] Migrate local data to mozzi (user-approved, L7) — inline — done

## Log

- L1 (user): "Bien llegamos a un puento 10 de 10 de este proyecto, lo he probado en local por dos
  meses y me a ayudado demasiado a organizarme, logramos captar la escencia de lo que queria con la
  app, necesito pasar al siguiente paso, publicarla para yo tener acceso desde donde sea, me estoy
  planteando varias cosas con lo que necesito, tengo un miniservidor el cual se llama mozzi, puedes
  acceder por ssh desde aqui con mozzi@192.168.31.226 deberias tener configurado todo para entras y
  ya, lo puedes revisar pero lo que encontraras en uns servidor multimedia, tiene solo 500gb pero por
  el momento me sirve hasta que lo amplie a 2tb, pero no se que tanto espacio drama de configuracion
  haga u ocupe hacer una instalacion del front/back/bd de la app alli, otra opcion seria que
  averiguaras algun servicio alojado en la web que pueda tener trafico gratis, por que al final solo
  lo uso yo y mi esposa, pero tambien habria que ver como se hace con la BD, en fin, considera todas
  estas aristas y dame el mejor plan, lo mejor es que me afecte lo menos posible, por ejemplo si lo
  mejor es el servidor que tengo que no afecte al arr stack multimedia que esta corriendo alli
  actualmente, que no ocupe tantisimo espacio, si es mejor algo alojado en internet que sea lo mas
  gratis posible y asi."
- L2 (user decision): deployment "A. mozzi + Tailscale (recomendada)"; backups "Mi laptop (rsync)".
- L3 (evidence, mozzi): x86_64 Ubuntu 26.04, 4 cores, 14 GiB RAM (12 available), disk 94 % used
  (29 GB free, single partition shared with media), Docker 29.7 + Compose v5, Tailscale up as
  `mozzilab.taila19796.ts.net` with HTTPS certs disabled (CertDomains null), no crontab, sudo needs
  a password, watchtower updates all containers daily at 04:00 with cleanup, port 3000 taken.
- L4 (evidence, T1 local drill): stack healthy on 127.0.0.1:3100/8100, CORS allows PUBLIC_ORIGIN,
  limits/labels/log caps applied; real RAM ~170 MB. First automatic dump was empty (855 B, 0
  tables): backup raced migrations. Fix: backup-loop waits for `alembic_version` before dumping.
  Re-run: 18 KB dump, 7 tables restored into a scratch database.
- L5 (evidence, verification of 91cfd63): native review approved (lineage review-16638d0bddc2f744)
  with 12 advisory findings; gentle-ai-verify S2-S5 PASS with caveats. Applied: owner-only dumps
  (600/700), rollback restarts only api/web (no migrate with old image), best-effort image prune,
  rollback checks previous images exist, stale-dump alarm in pull-backups, stale .partial cleanup,
  cpus on migrate, README figures. Retested locally: dump 600, stale partial removed.
- L6 (evidence, T2): mozzi has no rsync, switched to scp/tar (40ea520). Deploy 40ea520 healthy;
  ~136 MB RAM, ~1.3 GB images, 27 GB free; 15 arr containers untouched; server env file mode
  600, backups dir 700.
- L7 (user decision + evidence, T5): "Sí, cópialos". Local PG14 data-only dump restored in one
  transaction into the empty mozzi DB; counts match (cards 3, expenses 21, fees 0, persons 2,
  refunds 4, splits 35); post-import dump 21919 B.
- L8 (user decision + evidence, T4): "Sí, instálalo". Laptop user timer enabled (daily 12:00,
  Persistent); manual service run pulled 2 dumps. Restore drill done locally in T1 (L4).
- L9 (user + evidence, T3): "Esta listo lo que tenia que hacer en tailscale". CertDomains set,
  OperatorUser mozzi. Serve: 443 -> 127.0.0.1:3100, 8443 -> 127.0.0.1:8100, both "tailnet only",
  Funnel off. HTTPS check: web 200 with a valid Let's Encrypt cert (until 2027-03-06), API health on :8443
  ok, CORS allows the origin, CSP connect-src includes :8443, sw.js and manifest 200. LAN ports
  3100/8100/443/8443 unreachable.
- L10 (evidence, independent verify of T3): S1 PASS, S2 PASS (read-only, live). Checks ran from
  mozzi against its tailnet IP; a check from a real tailnet client (phone) is still pending.
