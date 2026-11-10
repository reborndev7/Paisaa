# Backend deployment

The backend runs on an **AWS Lightsail** instance in Mumbai (`ap-south-1`).
Caddy terminates TLS and reverse-proxies to the BFF; the frontend is served
separately from Vercel.

| | |
|---|---|
| Host | `paisaa-api.duckdns.org` → `15.207.131.23` (Lightsail static IP) |
| SSH | `ssh -i ~/Downloads/Paisaaa.pem ubuntu@15.207.131.23` |
| Project dir | `~/Paisaa` — the name matters, Compose derives volume names from it |
| Compose file | `docker-compose.aws.yml` (standalone, not layered on `docker-compose.yml`) |
| Frontend | https://paisaa-tracker.vercel.app (Vercel, `VITE_BFF_URL` points here) |

## Applying a patch

Build the patch locally:

```bash
tar --exclude=node_modules --exclude=.git --exclude=data --exclude=.env --exclude=.venv --exclude=dist -czf ~/paisaa-patch.tgz -C "/Users/debjyotis/lnp/Expense Tracker" .
```

Copy it up:

```bash
scp -i ~/Downloads/Paisaaa.pem ~/paisaa-patch.tgz ubuntu@15.207.131.23:~/
```

SSH in, extract over the project (overwrites changed files in place):

```bash
ssh -i ~/Downloads/Paisaaa.pem ubuntu@15.207.131.23
```

```bash
tar -xzf ~/paisaa-patch.tgz -C ~/Paisaa
```

Rebuild whichever service changed — source is baked into the image, so a
restart alone is not enough:

```bash
cd ~/Paisaa && docker compose -f docker-compose.aws.yml up -d --build bff
```

```bash
cd ~/Paisaa && docker compose -f docker-compose.aws.yml up -d --build backend
```

Verify:

```bash
docker compose -f docker-compose.aws.yml ps && curl https://paisaa-api.duckdns.org/api/health
```

The patch tarball excludes `.env`, so server config is never clobbered by a
deploy. Frontend changes deploy through Vercel, not here.

## Things that will bite you

**`KEY_ENCRYPTION_KEY` in `~/Paisaa/.env` is irreplaceable.** It wraps every
user's per-user DEK. Lose it and all existing user data is permanently
unreadable — it cannot be regenerated or derived. It exists in exactly two
places: the server `.env` and wherever you have backed it up. Back it up.

**The GCP project holding the OAuth client must stay alive.** The original
project `paisaa-hisaab-kitaab` was deleted by mistake on 2026-10-09 and purged
past its 30-day restore window; the client was recreated in a new project.
Users are keyed on `google_sub`, which can differ per Cloud project, so
`bff/routes/auth.js` falls back to relinking by verified email. Keep a
deletion lien on the new project. An idle project is free; leave it.

**Automatic snapshots are enabled** in Lightsail. That is the backup for
everything under `/var/lib/docker/volumes/`, which is where user databases
live (`paisaa_bff_data`) and the Let's Encrypt certs (`paisaa_caddy_data`).

## Restoring user data onto a fresh host

Create the volumes *before* the first `up`, so SQLite never sees a live swap:

```bash
docker volume create paisaa_bff_data && docker volume create paisaa_caddy_data
```

```bash
sudo tar --numeric-owner -xzf ~/paisaa-data.tgz -C /var/lib/docker/volumes/
```

`--numeric-owner` matters — the BFF runs as uid 1000 inside the container and
cannot open its own database files if ownership shifts.

```bash
sudo ls /var/lib/docker/volumes/paisaa_bff_data/_data/users/
```

Then start the stack. Log in on the frontend and confirm existing data is
present — a working login with an *empty* app means `KEY_ENCRYPTION_KEY` did
not match.

## DNS

DuckDNS, subdomain `paisaa-api`. The IP is static, so there is no updater
daemon and nothing to maintain. Only needed if the host ever moves:

```bash
curl "https://www.duckdns.org/update?domains=paisaa-api&token=YOUR_TOKEN&ip=NEW_IP"
```

Caddy needs ports 80 and 443 open in the Lightsail firewall and the A record
already resolving before it can issue a certificate.
