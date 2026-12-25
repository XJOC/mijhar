# Installing Mijhar

Mijhar is one executable, `mijhar`, that serves the web UI and the API together. Its own data is one SQLite file, and next to it one small key file that encrypts the database passwords and Google client details you save in the admin screen.

## 1. On your own computer: one command

You need [Docker Desktop](https://www.docker.com/products/docker-desktop/) and a browser. Use the command below for MySQL or MariaDB. For **SQLite**, use the [command in section 11](#11-sqlite-databases) to mount your file and pass its location at startup. For **PostgreSQL**, export the [connection URL](#3-settings-file) as `SALES_DB_URL` and insert `-e SALES_DB_URL` before the image name.

```sh
docker run -d --name mijhar --restart unless-stopped \
  -p 127.0.0.1:8080:8080 \
  -v mijhar-data:/var/lib/mijhar \
  ghcr.io/xjoc/mijhar:latest
```

1. Open <http://localhost:8080>. Type the address exactly like this: Mijhar accepts changes only from the address it was started with, which is `http://localhost:8080` unless `PUBLIC_URL` says otherwise. `127.0.0.1` is another address to the browser.
2. The setup page asks for your email, your name and a password (10 to 128 characters). It creates the admin and signs you in (section 6).
3. Open [Database connections](http://localhost:8080/settings/databases) and select **Add database**. Enter a display name and select the database type.
   - For MySQL or MariaDB, enter the host, port, user, password and database name. On Docker Desktop, use `host.docker.internal` to reach a database on this computer.
   - For PostgreSQL, enter the environment variable name (for example `SALES_DB_URL`) and schema name (for example `public`).
   - For SQLite, enter the environment variable name (for example `SALES_DB_FILE`).
4. Select **Add database**. The database's page opens and tests the connection. Once you see **Database added, and the connection works**, [create your first dashboard](#your-first-dashboard). If it fails, correct the fields and save: every save tests again.

The identifier and the limits of a result (rows, size and time) are on the line **Identifier and limits**. The identifier is filled in from the database name.

Inside the container, `localhost` refers to Mijhar itself. On Linux without Docker Desktop, add `--add-host=host.docker.internal:host-gateway` to the command and let the database listen on an address the container can reach.

`-p 127.0.0.1:8080:8080` opens the port to this computer only. Everything Mijhar keeps is in the `mijhar-data` volume: the database `mijhar.db` and the key file `secret.key`, which Mijhar makes on its first start. Both survive restarting, removing the container and updating the image (section 10).

* The log: `docker logs mijhar`. Its first lines name the key file.
* Stop and start: `docker stop mijhar`, `docker start mijhar`. With `--restart unless-stopped` it also starts again with Docker.
* Check that it runs: `curl http://localhost:8080/api/v1/health` answers `{"status":"ok"}`.

The image is built for `linux/amd64` and `linux/arm64`. Replace `latest` with a version such as `v2.0.0` to pin it. `latest` is the newest stable release; pre-releases such as `v2.0.0-beta.1` never take it and are pulled only by their version.

The runtime image includes Debian's glibc, time zones and the shell tools used for [backup and restore](backup.md). Run health checks from the host. The image omits the package manager and general debugging tools.

## 2. On a server: Docker with a settings file

To share Mijhar with colleagues, run it on a server behind a reverse proxy that serves HTTPS (section 7): the session cookie is `Secure`, and browsers send it over plain HTTP only to `localhost`. Put the server's settings in a file named `mijhar.env` (section 3). At least `PUBLIC_URL`, the address your colleagues open:

```sh
PUBLIC_URL=https://bi.example.com
```

Then run:

```sh
docker run -d --name mijhar --restart unless-stopped \
  -p 127.0.0.1:8080:8080 \
  -v mijhar-data:/var/lib/mijhar \
  --env-file mijhar.env \
  ghcr.io/xjoc/mijhar:latest
```

The image sets `BIND_ADDR=0.0.0.0:8080` and `DATABASE_PATH=/var/lib/mijhar/mijhar.db` itself. Do not put these two variables in `mijhar.env`: `--env-file` overrides the image, and `BIND_ADDR=127.0.0.1:8080` would make the server unreachable from outside the container. `-p 127.0.0.1:8080:8080` publishes the port on the host only; the reverse proxy reaches it there.

Check that it runs:

```sh
curl http://127.0.0.1:8080/api/v1/health
```

The answer is `{"status":"ok"}`. The log is in `docker logs mijhar`. Then create the first admin (section 6) before you publish the address.

## 3. Settings file

Copy `.env.example` from the repository and fill in what you need. Every variable is documented there, and every one is optional. The main ones:

| Variable | Meaning |
| --- | --- |
| `PUBLIC_URL` | The address users open, with no path (for example `https://bi.example.com`). Default `http://localhost:8080`. Requests that change data are rejected from any other origin. |
| `OIDC_ISSUER_URL`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET` | Optional server-managed provider. A configured client overrides dashboard management. Register `<PUBLIC_URL>/api/v1/auth/oidc/callback` as the redirect URL with it. |
| `OIDC_ONLY` | Defaults to `false`. Set to `true` for provider-only sign-in. This closes both local web sign-in and web setup. See sections 6 and 8 before changing it. |
| `ALLOWED_EMAIL_DOMAINS` | Optional: the email domains whose people may sign in with the provider, such as `example.com,example.org`. When it is set it wins over **Settings › Sign-in** in the app, which then shows the list read-only. Leave it out to manage the list on that screen (section 8). |
| `MAX_CONCURRENT_QUERIES` | Optional: how many queries run at once on the whole server. Default 4. |
| `SECRET_KEY` | Optional: the key that encrypts the database passwords and Google client details you save in the admin screen, exactly 64 hexadecimal characters (`openssl rand -hex 32`). Without it, Mijhar makes the key itself on its first start and keeps it in `secret.key` next to the database (mode `0600`); the log names the file at every start. When set, `SECRET_KEY` is used and the file is neither read nor made. Either way the key is not in `mijhar backup`, so a copy of the data alone opens no project database: back the key up separately (section 9). A different key makes every saved password unreadable until you enter it again in the admin screen, so set `SECRET_KEY` before the first password is saved, or not at all. |
| `SMTP_URL` | Optional: your organization's mail server, which alerts send through: `smtps://mail.example.com:465` (TLS from the first byte) or `smtp://mail.example.com:587` (STARTTLS, required whenever `SMTP_USER` is set so a password never crosses the network in the clear; optional for an internal relay without a login). No user name or password inside the URL: Mijhar refuses to start, naming the variable. Without it alerts stay off and the screens say how to turn them on. The server's certificate must be signed by a public authority. |
| `SMTP_USER`, `SMTP_PASSWORD` | Optional, together: the mail login. The password never appears in a log, an error or a backup. |
| `REPORTS_FROM` | Required with `SMTP_URL`: the sender, such as `reports@example.com` or `Mijhar <reports@example.com>`. |
| `REPORTS_UTC_OFFSET` | Optional: the clock alerts use for "every day at 9" and for "today", as a fixed distance from UTC such as `+03:00`. Default `+00:00`. A zone with daylight saving needs its offset changed twice a year. |
| `BIND_ADDR`, `DATABASE_PATH` | Listen address and SQLite path. The Docker image and the systemd unit set both, so leave them out of the settings file. |

**A database URL in the settings file** is the other way to connect a project, for options the admin screen does not offer, such as SSL settings. Its name is whatever you type in the "environment variable" field when you add the database in the admin screen. For a database whose variable is `SALES_DB_URL`:

```sh
SALES_DB_URL=mysql://reader:password@db.internal:3306/sales
```

**The database name at the end of the URL is optional** (`/sales` above). The database the server connects to is always the one you type in the "database name" field, even if the URL names another. Queries refer to tables without a database name (`SELECT * FROM orders`), so they read from the field's database. The table browser lists its tables, and it is the only database a query may name.

Give the `reader` user `SELECT` on the project's database only.

**PostgreSQL projects** use a URL that starts with `postgres://` and names the database: `SALES_DB_URL=postgres://reader:password@db.internal:5432/sales`. Choose "PostgreSQL" as the project's type, and type the **schema** in the "schema name" field (for example `public`). Queries read only that schema, and the session is read-only. Give the user `CONNECT` on the database, `USAGE` on the schema and `SELECT` on its tables (`GRANT USAGE ON SCHEMA public TO reader; GRANT SELECT ON ALL TABLES IN SCHEMA public TO reader;`). A table the user cannot select does not appear in the table browser.

For customer data, require TLS on the database server and configure a URL with certificate and host name verification. Use the host name on the certificate. Supply the CA file where the service can read it, including inside a container if used. These are SQLx query options to append to a database URL, with example CA paths.

| Remote source | URL options |
| --- | --- |
| [MySQL or MariaDB](https://docs.rs/sqlx/latest/sqlx/mysql/enum.MySqlSslMode.html) | `?ssl-mode=VERIFY_IDENTITY&ssl-ca=/etc/mijhar/db-ca.pem` |
| [PostgreSQL](https://docs.rs/sqlx/latest/sqlx/postgres/enum.PgSslMode.html) | `?sslmode=verify-full&sslrootcert=/etc/mijhar/db-ca.pem` |

The MySQL connection form uses the driver's preferred mode. Use the URL option for enforced verification. Confirm encrypted connections on the database side before enabling reports. Use TLS for SMTP as well. Store the environment file and credentials with restricted access, outside source control and support bundles. Keep a record of credential owners and rotation dates. Plan a separate recovery procedure for the encryption key in section 9.

After any change to the settings file, restart the server.

The file holds secrets: only root and the `mijhar` group should be able to read it.

## 4. Install the binary with systemd

From the [releases page](https://github.com/XJOC/mijhar/releases), download `SHA256SUMS` and one archive for your CPU (`amd64` or `arm64`). Choose `.tar.xz` for a smaller download when offered. It requires `xz` to unpack. The `.tar.gz` archive works with gzip. Both contain the same executable, service file and license.

When available, `release-history.json` records performance samples and the sizes of the gzip archives for comparison across releases.

In a new directory containing only those two downloaded files, verify the archive before extracting it. GNU tar detects both formats automatically.

```sh
sha256sum --check --ignore-missing SHA256SUMS &&
  tar -xf mijhar-*-linux-*.tar.* &&
  cd mijhar-*-linux-*/ &&
  ./mijhar --version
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

The server listens on `127.0.0.1:8080` and keeps its database in `/var/lib/mijhar/mijhar.db`, and its key in `/var/lib/mijhar/secret.key` when `SECRET_KEY` is not set (systemd creates the folder). The unit and Docker image set `MALLOC_ARENA_MAX=2`, `MALLOC_MMAP_THRESHOLD_=16384` and `MALLOC_TOP_PAD_=0` so glibc can release result buffers and keep less spare heap space between bursts. Set all three variables if you start the binary another way on Linux with glibc.

Check that the server is running.

```sh
curl http://127.0.0.1:8080/api/v1/health
```

The answer is `{"status":"ok"}`. The log is in `journalctl -u mijhar`.

## 5. Build from source

You need Rust 1.100 or newer, Node.js 22 and `just`. From the repository root:

```sh
just release
```

This builds the UI (`frontend/dist`), then the server, which embeds the UI at compile time. The result is one file, `target/release/mijhar`. Build it on the same kind of system as the server (Linux), or build the image instead:

```sh
docker build -t mijhar .
```

Use it like the image in sections 1 and 2, with `mijhar` in place of `ghcr.io/xjoc/mijhar:latest`.

Both ways end by compiling the whole program as one unit, which takes several minutes and about 2.5 GB of memory. The ready image and the release archives need neither.

On an ARM Linux server, `just release` needs 5 GB unless you turn off one step of the compiler first, as the image build does. The resulting file has the same size:

```sh
export CARGO_TARGET_AARCH64_UNKNOWN_LINUX_GNU_RUSTFLAGS="-C llvm-args=-enable-machine-outliner=never"
```

A server built without `frontend/dist` (for example plain `cargo build --release`) still runs and serves only `/api`. It logs this at startup:

```text
built without frontend/dist: only /api is served
```

## 6. First admin

With `OIDC_ONLY=true`, use `mijhar create-admin` below with the administrator's approved provider email before opening the service. Web setup is closed even on an empty database. For the default configuration, open `<PUBLIC_URL>` in a browser on a new install. While no user exists, the setup page asks for the first admin's email, name and a password (10 to 128 characters). It creates the admin and signs them in. After that the page is closed for good, and the admin adds the other users in the admin screen.

Anyone who can reach the address before you do can take the first admin account, so do this right after the first start, before you publish the address.

By default, sign-in is by email and password, plus the OIDC provider when it is configured. Five failed attempts for one email block that email for 15 minutes.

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

### Your first dashboard

After signing in as admin and [testing the database connection](#1-on-your-own-computer-one-command), create a project to hold your work. Adding a database leaves the project list unchanged.

1. On **Home**, choose **New project** and give it a name. In that project, choose **New → New dashboard**. On mobile, tap **+** to open the New menu.
2. Choose **New → SQL query**, name your question, select your database and enter a read-only query. Choose **Run**, then **Save question**. MySQL and MariaDB also support **New → Question** for the visual builder.
3. Open the saved question, select **Add to a dashboard**, choose your dashboard and confirm with **Add to dashboard**.

## 7. HTTPS

The reverse proxy (nginx, Caddy or another) serves HTTPS on `PUBLIC_URL` and forwards every path to `127.0.0.1:8080`, passing the `Host` header unchanged. The server sends its scripts and styles already compressed and the data as it is, so turn on gzip in the proxy for `application/json` and `text/csv`. See `docs/deploy/https.md`.

## 8. Sign-in with OIDC

The sign-in page shows the provider button once an admin connects Google in Mijhar or the operator configures an OIDC client on the server.

1. Open `PUBLIC_URL` in the browser and press the provider's button.
2. Sign in at the provider with an email the admin added in the admin screen (or with `create-admin`, section 6), or, when account creation is on (below), with any account in an allowed domain.
3. You return to Mijhar signed in.

If sign-in is refused: the email is not added and account creation is off or does not cover it, the provider has not verified it (`email_verified`), or its domain is outside the allowed domains.

### Connect Google from the dashboard

Use **Settings › Sign-in** as an admin after first-run setup. This path needs no Google environment variables and takes effect without a service restart. The site still needs its correct public HTTPS address (section 7). The example systemd unit also expects its normal site configuration file. Leave that file in place on existing installations.

1. Choose **Connect Google**, on the line **Google**. The steps open in its place, with the authorized redirect URI and a button to copy it. Check that the scheme and host are those of your public Mijhar site.
2. In Google Cloud, create a **Web application** OAuth client. Register the [exact redirect URI](https://developers.google.com/identity/openid-connect/openid-connect) you copied. For Workspace, use the organization controls described below.
3. Enter the client ID and secret in Mijhar and choose **Connect Google**. Both fields are encrypted with the installation key and stay blank when you reopen the form. Keep a separate backup of that key (section 9). A successful save confirms storage only.
4. Set your domains on the line **Allowed email** and decide on the line **No account yet** whether a first sign-in creates an account. Both lines appear once Google is connected. Then choose **Try signing in with Google** using the same administrator account. Sign in at Google and return to the settings screen. Password sign-in remains available at this stage.
5. To close local sign-in, choose **Turn off passwords** on the line **Password** and confirm in the same browser session within ten minutes. The server checks the most recent 32 admin confirmations. Try signing in with Google again if your confirmation expired, the client was replaced, the server restarted or your domains changed. The chosen method persists after restart. Existing sessions and passwords stay in place.
6. To reverse this decision, choose **Turn on passwords** and confirm. Test a local admin sign-in in another browser before replacing or disconnecting the client. These actions require a local password on your admin account. Disconnecting removes the saved Google client. Domain and account creation rules are independent.

For recovery, keep another admin session available during the change. If Google becomes unavailable, use an existing admin session to reopen password sign-in. If this is impossible, restrict access, restore the working Google client and installation key from your secure backups and verify admin access before reopening the site. A password reset alone does not change the sign-in policy. Before downgrading, note that older builds do not read this dashboard setting.

### Server-managed Google and other providers

A client configured on the server makes the provider and password policy read-only in Mijhar. This takes precedence over a stored Google client without erasing it. Review the saved policy before removing server configuration.

1. In the Google Cloud console, open **APIs & Services › Credentials** and create an **OAuth client ID** of type **Web application**.
2. Add this authorized redirect URI, with your own `PUBLIC_URL`: `https://bi.example.com/api/v1/auth/oidc/callback`.
3. For Workspace, choose [Internal](https://support.google.com/cloud/answer/15549945?hl=en) under **Google Auth Platform › Audience** in a project owned by the organization. Enforce [2-Step Verification](https://knowledge.workspace.google.com/admin/security/deploy-2-step-verification) and [limit the OAuth client](https://knowledge.workspace.google.com/admin/apps/control-which-apps-access-google-workspace-data) to the intended organizational units and required sign-in scopes. These policies apply to sign-in through Google.
4. Put the client in the settings file and restart Mijhar:

   ```sh
   OIDC_ISSUER_URL=https://accounts.google.com
   OIDC_CLIENT_ID=<the client ID>
   OIDC_CLIENT_SECRET=<the client secret>
   ```

   `OIDC_ISSUER_URL` already defaults to Google. Any OpenID Connect provider works the same way, with its own issuer address, but the provider must send a verified email on each sign-in.

### Restrict sign-in to approved staff

Set the allowed domains to your own domains and leave account creation off. Add each approved person in **People and permissions** with their work email and role. Review existing accounts, including people marked **Joined by sign-in**. Turning creation off keeps those accounts. A subsequent sign-in keeps the role assigned in Mijhar.

For Google, a nonempty list requires both the verified email domain and the [hosted domain claim](https://developers.google.com/identity/openid-connect/reference) (`hd`) from the verified ID token to be on that list, even for existing users. Include both if the mail domain differs from the Workspace domain. A missing hosted domain is refused. A personal Gmail account cannot satisfy a Workspace restriction. Other providers continue to use their verified email domain.

With no domain list, Mijhar keeps previously linked identities and never creates an account on sign-in. To link an existing account by email for the first time, Google must be [authoritative for the mailbox](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token). This requires a verified Gmail address or a verified address with a hosted domain. An external address without either requires separate identity verification before migration.

### Require a server-managed provider

Open **Settings › Sign-in** (`/settings/sign-in`) as an administrator. Its first two lines reflect the running server configuration: **Password** says whether local sign-in is on or off, and **Google** or **Identity provider** says that one is connected. Saving the domain list or turning off account creation leaves this policy unchanged. Confirm the provider can actually sign you in before relying on it.

1. Confirm the administrator can sign in through the intended provider in a separate browser before changing an existing deployment. For a fresh installation, use the command in section 6.
2. Set `OIDC_ONLY=true` in the server environment. For systemd, edit `/etc/mijhar/mijhar.env` and restart the service. For a container using `--env-file`, recreate it with the updated file and the same data volume as described in section 10. The client ID and secret must be configured. An invalid flag, missing provider or a build with `dev-login` stops startup. The flag controls local login independently of the domain list.
3. Confirm the login page offers only the provider and that an approved administrator can sign in. Local password sign-in and first-run setup return 404. Stored passwords and existing sessions are unchanged. Include a session review in the rollout.
4. If recovery is needed, restrict site access to administrators, restore the previous known-good settings, restart and use the recovery steps in section 6. Restore the intended policy and verify sign-in before reopening access.

When someone leaves, deactivate them in Mijhar and suspend their organization account. Saving deactivation ends their Mijhar sessions. Reactivation requires a new sign-in. Review scheduled recipients and revoke public links that are no longer needed. A link belongs to the dashboard and remains valid after the creator leaves.

### Letting people create their own account

As an admin, open **Settings › Sign-in** in the app. The two lines below appear once a provider is connected. Nothing here needs a restart: the next sign-in obeys what you saved.

* **Allowed email** takes a list of domains, one per line. Enter only domains your organization owns. Exact matching excludes subdomains, so `example.com` does not cover `mail.example.com`. An empty list removes the domain restriction and disables account creation.
* **No account yet** says what happens to a person you did not add. By default they cannot sign in. After **Create accounts automatically**, a person with no account whose email the provider has verified and whose domain is on the list gets an account and is signed in.

What the account is and is not:

* It takes the role named **مشاهد** (Viewer), and sees nothing until you give them a role in **Settings › People and permissions**. That role is an ordinary role, so keep it empty: if you give it a folder or a database, no account is created at a first sign-in (the log says why), rather than handing that access to everyone in the domain. Put access in a role of its own and give it to people there. If the role was deleted, Mijhar makes it again, empty.
* It is never an admin.
* A deactivated person stays deactivated: signing in does not turn their account back on.
* While no user exists yet, no account is created at sign-in. Make the first admin first (section 6).
* Turning it on needs at least one domain. The screen offers it only once there is one, and the server checks again at every sign-in: an empty list never means "any domain".
* The **Settings › People and permissions** list marks each person who joined this way with "Joined by sign-in", so you can give them a role.

Where the list lives: if `ALLOWED_EMAIL_DOMAINS` is set in the settings file it wins, and the screen shows that list read-only with a note. The switch is on the screen either way. To manage the domains on the screen, take the variable out of the settings file and restart.

Every change to these two settings is written to the log (`sign-in settings changed`, with the admin's user id and the new values).

## 9. What to back up

* **The database**, every day: `mijhar backup` copies it while the server runs. See `docs/deploy/backup.md`.
* **The key**, once: `secret.key` next to the database, or your `SECRET_KEY`. It never changes by itself, and it is not in `mijhar backup`. Keep it apart from the database copies, so that one stolen copy opens no project database. You need the matching key to read saved database passwords and Google client details. Verify your restore with the key before relying on Google-only sign-in.
* **The settings file** (`mijhar.env`), after every change to it. It is not in `mijhar backup` either.

Copy the key out of Docker:

```sh
docker cp mijhar:/var/lib/mijhar/secret.key ./mijhar-secret.key
```

With systemd it is `/var/lib/mijhar/secret.key`.

## 10. Updating

Back up the application database before startup migrations, and keep the matching key and settings file. Stop the old server before the new version opens the database. When upgrading from 2.11 to 2.12, make the backup with 2.11. Migration `030` runs when the server starts, and the Metabase importer can apply it even without `--apply`. Never open a migrated store with an older server. For rollback, stop 2.12, set aside the upgraded database with any `-wal` and `-shm` files, and restore the pre-upgrade backup with its matching key, settings and 2.11.0 (the binary, or the image `ghcr.io/xjoc/mijhar:v2.11.0` in a new container; do not start the 2.12 container on the restored file). Keep the service isolated from users, outbound mail and live sources. Changes made after the backup will be absent. Invalidate old sessions, public links and assistant grants. Reapply later revocations and verify source destinations, permissions and scheduled deliveries before reopening.

Upgrading alone leaves protection off. For MySQL and MariaDB, admins open **Settings → Data → Database connections**, the database, then **Table and column permissions**. Suspend a protected database before DDL or a change to the connection or its destination, including an environment variable change. Review what every role sees before reopening. See [table and column permissions](fields-en.md) · [العربية](fields.md).

* **Docker:** pull the new image, remove the container, and run the command from section 1 or 2 again. The volume keeps the database and the key:
  ```sh
  docker pull ghcr.io/xjoc/mijhar:latest
  docker rm -f mijhar
  ```
* **systemd:** unpack the new archive, install the new `mijhar` over the old one, and run `sudo systemctl restart mijhar`.

Database migrations run at startup. Open pages pick up the new version when they are reloaded. See the [backup and restore procedure in Arabic](backup.md).

## 11. SQLite databases

A project can read a SQLite file. Mijhar opens it **read-only** and never creates it: a path that does not exist, or that is not a regular file (a folder, a pipe), is refused.

1. Put the file's address in the server's environment, like any other database URL (section 3). It starts with `sqlite://` and an **absolute** path, so there are three slashes: `SALES_DB_FILE=sqlite:///data/sales.db`. The path is taken exactly as written: a space is a space, `%20` is not decoded, and a `?` with options is refused (`sqlite:///data/sales.db?mode=rwc` is an error, not a way to open the file for writing).
2. Make sure the user running Mijhar can read the file. For Docker, mount it using the command below when starting the container.
3. In **Settings → Database connections**, select **Add database**. Enter a display name, select **SQLite**, enter the variable name (`SALES_DB_FILE`) and select **Add database**. Mijhar supplies the database name `main`.
4. The database's page opens and tests the connection. Wait for **Database added, and the connection works**, then [create your first dashboard](#your-first-dashboard).

Do not point a project at Mijhar's own database (`mijhar.db`): it holds every person's password hash and every query that was run, and whoever may run SQL on that project could read them.

**In Docker**, mount the file read-only and name it by the path it has inside the container:

```sh
docker run -d --name mijhar --restart unless-stopped \
  -p 127.0.0.1:8080:8080 \
  -v mijhar-data:/var/lib/mijhar \
  -v /srv/app/sales.db:/data/sales.db:ro \
  -e SALES_DB_FILE=sqlite:///data/sales.db \
  ghcr.io/xjoc/mijhar:latest
```

(With a settings file, put `SALES_DB_FILE=sqlite:///data/sales.db` in it instead of `-e`.)

**A file in WAL mode** (`PRAGMA journal_mode = WAL`, which Laravel and many applications use) keeps its recent writes in two more files, `sales.db-wal` and `sales.db-shm`, beside it. A reader that cannot see them, or cannot create the second one, fails with `attempt to write a readonly database`. So either:

* mount the **folder** that holds the three files, read-only, while the application runs: `-v /srv/app/db:/data:ro` and `sqlite:///data/sales.db`; or
* for a file nothing writes to any more, make it self-contained once, then mount it as a single file: `sqlite3 sales.db "PRAGMA wal_checkpoint(TRUNCATE); PRAGMA journal_mode = DELETE;"`.

What works as for the other databases: cards and their filters, the table explorer and its search and jumps along foreign keys, the rows behind a click, CSV and Excel export, public links, alerts and scheduled reports. **The question builder is for MySQL and MariaDB only**; a card on a SQLite database starts with SQL.

What to know about it:

* **What a query may do.** One `SELECT`, and nothing else: `ATTACH`, `DETACH`, `PRAGMA`, `VACUUM` (also `VACUUM INTO`, which writes a copy), `REINDEX`, `ANALYZE` and every statement that writes are refused, and so are SQLite's own tables (`sqlite_master`, `sqlite_schema`, `dbstat`, `pragma_*`, which also tell where the file is), the functions that read or write files, load code or answer with the library's own details (`load_extension`, `readfile`, `sqlite_version`, `changes`...), and `randomblob` and `zeroblob`. Only `main` may be written before a table name. The file is also opened read-only with `query_only` on, and every connection carries SQLite's own authorizer, which refuses everything but a read (and `ATTACH`, `VACUUM`, `PRAGMA`, those functions and `dbstat` by name), so a statement that somehow got past the guard is refused by SQLite itself and answers `query_failed`.
* **Dates and booleans.** SQLite stores a date as text. A column declared `DATE`, `DATETIME` or `TIMESTAMP` whose value is written `YYYY-MM-DD` or `YYYY-MM-DD HH:MM:SS` (a space or a `T`) is a date in the charts and in Excel; a column declared `BOOLEAN` that holds 0 or 1 is a boolean. Anything else is shown as stored, including `tinyint(1)` (what Laravel writes for a boolean) and a type with a size such as `datetime(3)`.
* **Memory.** SQLite runs inside Mijhar, not in another server, so its memory is Mijhar's. Together everything SQLite does in the process may use 128 MB: a query that builds a huge value (`printf` with a very wide field, a text that doubles in a recursive query) or sorts more than that fails with `query_failed`, and the server goes on. Sorting and grouping happen in memory, never in temporary files next to the server. On every connection one value (a text or a blob, built or read from the file) may be at most 32 MiB, a statement at most 1 MiB, an expression 200 levels deep and a `LIKE` pattern 4,096 bytes; past that the statement fails with `query_failed`.
* **Time.** A query is cut when its project's timeout comes, by SQLite itself. A single call of one function that runs for long is not cut until it returns. A file that another program has locked for longer than the timeout answers `query_timeout`.
* **Threads.** Each open connection to a SQLite file is a thread of its own. The project's "maximum connections" is how many there may be, and never more than 16 whatever it says, so keep it small (2 or 3) for files.
* **A file that is replaced.** A connection holds the file it opened, so one already open may go on reading a file that was renamed over until it closes. None lives longer than five minutes, and saving the database in the admin screen closes them at once.
* **Tables.** The tables SQLite keeps for itself (names starting with `sqlite_`) are not listed. A view the SQLite inside Mijhar cannot read (it calls a function only the application that made the file defines) is left out of the list; the others are shown. There is no row count in the table list: SQLite keeps none without `ANALYZE`. A table of the R*Tree module cannot be read (the module prepares a write when it is first used, and the read-only authorizer refuses it) and is left out of the list; full-text tables (FTS3, FTS4, FTS5) work.

## 12. Moving from Metabase

One command inside the running container previews the import of your Metabase questions, dashboards, collections, alerts and database list. It needs no developer tools. [Back up the Mijhar application database](#9-what-to-back-up) before the first preview. Opening it applies any pending migrations even without `--apply`.

```sh
docker exec -it mijhar mijhar import-metabase --url https://metabase.example.com
```

The command asks for a Metabase API key from the Administrators group. Only `--apply` saves imported content in Mijhar. Database passwords are not moved: type them in the admin screen afterwards. The full steps are in [metabase.md](metabase.md) (Arabic).

Before importing again, run the command without `--apply` and review the saved questions section (مطابقة الأسئلة الموجودة). It distinguishes matching query text from a unique title match in the same folder and database that preserves different local query text. It gives the source and local question IDs and the number of new dashboards that will use each question, with details for up to 30 matches. The preview compares text without executing queries. Check the separate card entries for filter bindings that prevent sharing a question, and the skipped dashboard entries for titles already in the destination folder or repeated in the same import.
