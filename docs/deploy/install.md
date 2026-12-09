# Installing Mijhar

Mijhar is one executable, `mijhar`, that serves the web UI and the API together. Its own data lives in one SQLite file. Run it behind a reverse proxy that serves HTTPS: the session cookie is `Secure`, and browsers send it over plain HTTP only to `localhost`.

## 1. Quick start: one command

Put your settings in a file named `mijhar.env` (section 2 lists them), then run:

```sh
docker run -d --name mijhar --restart unless-stopped \
  -p 127.0.0.1:8080:8080 \
  -v mijhar-data:/var/lib/mijhar \
  --env-file mijhar.env \
  ghcr.io/xjoc/mijhar:latest
```

The image is built for `linux/amd64` and `linux/arm64`. Replace `latest` with a version such as `v2.0.0` to pin it. `latest` is the newest stable release; pre-releases such as `v2.0.0-beta.1` never take it and are pulled only by their version. The database is kept in the `mijhar-data` volume, so it survives removing the container or updating the image.

The image sets `BIND_ADDR=0.0.0.0:8080` and `DATABASE_PATH=/var/lib/mijhar/mijhar.db` itself. Do not put these two variables in `mijhar.env`: `--env-file` overrides the image, and `BIND_ADDR=127.0.0.1:8080` would make the server unreachable from outside the container. `-p 127.0.0.1:8080:8080` publishes the port on the host only; the reverse proxy reaches it there.

Check that it runs:

```sh
curl http://127.0.0.1:8080/api/v1/health
```

The answer is `{"status":"ok"}`. The log is in `docker logs mijhar`. Then create the first admin (section 5).

## 2. Settings file

Copy `.env.example` from the repository and fill it in. Every variable is documented there. The main ones:

| Variable | Meaning |
| --- | --- |
| `PUBLIC_URL` | The address users open, with no path (for example `https://bi.example.com`). Requests that change data are rejected from any other origin. |
| `OIDC_ISSUER_URL`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET` | The sign-in provider. Register `<PUBLIC_URL>/api/v1/auth/oidc/callback` as the redirect URL with it. |
| `ALLOWED_EMAIL_DOMAINS` | Optional: the allowed email domains. |
| `MAX_CONCURRENT_QUERIES` | Optional: how many queries run at once on the whole server. Default 4. |
| `SECRET_KEY` | Optional: the key that encrypts the database passwords you type in the admin screen. Exactly 64 hexadecimal characters; make one with `openssl rand -hex 32`. Without it, projects that use a URL variable work as before, but a password cannot be saved. Keep it out of the backup: `mijhar backup` never contains it, so a copy of the data alone opens no project database. Changing it makes every saved password unreadable until you enter it again in the admin screen. |
| `SMTP_URL` | Optional: your organization's mail server, which alerts send through: `smtps://mail.example.com:465` (TLS from the first byte) or `smtp://mail.example.com:587` (STARTTLS, required whenever `SMTP_USER` is set so a password never crosses the network in the clear; optional for an internal relay without a login). No user name or password inside the URL: Mijhar refuses to start, naming the variable. Without it alerts stay off and the screens say how to turn them on. The server's certificate must be signed by a public authority. |
| `SMTP_USER`, `SMTP_PASSWORD` | Optional, together: the mail login. The password never appears in a log, an error or a backup. |
| `REPORTS_FROM` | Required with `SMTP_URL`: the sender, such as `reports@example.com` or `Mijhar <reports@example.com>`. |
| `REPORTS_UTC_OFFSET` | Optional: the clock alerts use for "every day at 9" and for "today", as a fixed distance from UTC such as `+03:00`. Default `+00:00`. A zone with daylight saving needs its offset changed twice a year. |
| `BIND_ADDR`, `DATABASE_PATH` | Listen address and SQLite path. The Docker image and the systemd unit set both, so leave them out of the settings file. |

**The database URL of each project** is a variable in the same file. Its name is whatever you type in the "environment variable" field when you add the project in the admin screen. For a project whose variable is `SALES_DB_URL`:

```sh
SALES_DB_URL=mysql://reader:password@db.internal:3306/sales
```

**The database name at the end of the URL is optional** (`/sales` above). The database the server connects to is always the one you type in the project's "database name" field, even if the URL names another. Queries refer to tables without a database name (`SELECT * FROM orders`), so they read from the field's database. The table browser lists its tables, and it is the only database a query may name.

Give the `reader` user `SELECT` on the project's database only.

**PostgreSQL projects** use a URL that starts with `postgres://` and names the database: `SALES_DB_URL=postgres://reader:password@db.internal:5432/sales`. Choose "PostgreSQL" as the project's type, and type the **schema** in the "schema name" field (for example `public`). Queries read only that schema, and the session is read-only. Give the user `CONNECT` on the database, `USAGE` on the schema and `SELECT` on its tables (`GRANT USAGE ON SCHEMA public TO reader; GRANT SELECT ON ALL TABLES IN SCHEMA public TO reader;`). A table the user cannot select does not appear in the table browser.

After any change to the settings file, restart the server.

The file holds secrets: only root and the `mijhar` group should be able to read it.

## 3. Install the binary with systemd

Each release carries two archives, `mijhar-<version>-linux-amd64.tar.gz` and `mijhar-<version>-linux-arm64.tar.gz`, and a `SHA256SUMS` file, at <https://github.com/XJOC/mijhar/releases>. Download the one for your CPU, check it, and unpack it:

```sh
sha256sum --check --ignore-missing SHA256SUMS
tar -xzf mijhar-v2.0.0-linux-amd64.tar.gz
cd mijhar-v2.0.0-linux-amd64
```

The folder holds `mijhar` and `mijhar.service`. With your `mijhar.env` in the same folder:

```sh
sudo useradd --system --user-group --no-create-home --shell /usr/sbin/nologin mijhar
sudo install -m 0755 mijhar /usr/local/bin/mijhar
sudo install -d -m 0750 /etc/mijhar
sudo install -m 0640 -o root -g mijhar mijhar.env /etc/mijhar/mijhar.env
sudo install -m 0644 mijhar.service /etc/systemd/system/mijhar.service
sudo systemctl daemon-reload
sudo systemctl enable --now mijhar
```

The server listens on `127.0.0.1:8080` and keeps its database in `/var/lib/mijhar/mijhar.db` (systemd creates the folder). The unit also sets `MALLOC_ARENA_MAX=2` and `MALLOC_MMAP_THRESHOLD_=131072`, which keep memory under 50 MB; if you start the binary some other way, set both variables yourself. To check:

```sh
curl http://127.0.0.1:8080/api/v1/health
```

The answer is `{"status":"ok"}`. The log is in `journalctl -u mijhar`.

## 4. Build from source

You need Rust 1.100 or newer, Node.js 22 and `just`. From the repository root:

```sh
just release
```

This builds the UI (`frontend/dist`), then the server, which embeds the UI at compile time. The result is one file, `target/release/mijhar`. Build it on the same kind of system as the server (Linux), or build the image instead:

```sh
docker build -t mijhar .
```

Use it like the image in section 1, with `mijhar` in place of `ghcr.io/xjoc/mijhar:latest`.

A server built without `frontend/dist` (for example plain `cargo build --release`) still runs and serves only `/api`. It logs this at startup:

```text
built without frontend/dist: only /api is served
```

## 5. First admin

Open `<PUBLIC_URL>` in a browser on a new install. While no user exists, the setup page asks for the first admin's email, name and a password (10 to 128 characters). It creates the admin and signs them in. After that the page is closed for good, and the admin adds the other users in the admin screen.

Anyone who can reach the address before you do can take the first admin account, so do this right after the first start, before you publish the address.

Sign-in is by email and password, plus the OIDC provider when it is configured. Five failed attempts for one email block that email for 15 minutes.

**Command-line alternatives.** Add an admin with the email they will use at the OIDC provider:

* **systemd:**
  ```sh
  sudo -u mijhar DATABASE_PATH=/var/lib/mijhar/mijhar.db /usr/local/bin/mijhar create-admin --email you@example.com
  ```
* **Docker** (the container running):
  ```sh
  docker exec mijhar mijhar create-admin --email you@example.com
  ```

The answer is `admin created: you@example.com`. A duplicate email is rejected.

**Lost password.** `mijhar set-password <email>` reads the new password as one line from standard input, saves it and ends all of that user's sessions. It is also the way to give a password to a user created by `create-admin`:

```sh
docker exec -i mijhar mijhar set-password you@example.com
```

Type or pipe the password on one line. The answer is `password set: you@example.com`; an unknown email fails with a message and a non-zero exit code.

## 6. HTTPS

The reverse proxy (nginx, Caddy or another) serves HTTPS on `PUBLIC_URL` and forwards every path to `127.0.0.1:8080`, passing the `Host` header unchanged. The server does not compress files, so turn on gzip or brotli in the proxy for `text/javascript`, `text/css` and `application/json`. See `docs/deploy/https.md`.

## 7. First sign-in

1. Open `PUBLIC_URL` in the browser. The sign-in page appears.
2. Press the sign-in button and sign in at the OIDC provider with the email you added in section 5.
3. You return to Mijhar signed in. In the admin screen, add the projects (with each project's URL variable in the settings file), the users and their permissions.

If sign-in is refused: the email is not added or not active, the provider has not verified it (`email_verified`), or its domain is outside `ALLOWED_EMAIL_DOMAINS`.

## 8. Updating

* **Docker:** pull the new image, remove the container, and run the command from section 1 again:
  ```sh
  docker pull ghcr.io/xjoc/mijhar:latest
  docker rm -f mijhar
  ```
* **systemd:** unpack the new archive, install the new `mijhar` over the old one, and run `sudo systemctl restart mijhar`.

Database migrations run at startup. Open pages pick up the new version when they are reloaded. To back up and restore, see `docs/deploy/backup.md`.
