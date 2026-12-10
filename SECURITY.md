# Security policy

Mijhar reads databases that often hold sensitive data. If you find a way to read, change or leak something Mijhar should keep from you, please tell us privately.

## Supported versions

| Version | Security fixes |
| --- | --- |
| 2.0 pre-releases (`2.0.0-beta.x`) | Yes, in the next pre-release |
| 1.0.x | Yes, until three months after 2.0.0 is released |
| Before 1.0.0 | No |

Fixes go into the latest release of each supported line. Before you report, check that the problem is still there in that release.

## Reporting a vulnerability

Report it privately on GitHub:

1. Open the [Security tab](https://github.com/XJOC/mijhar/security) of this repository.
2. Choose **Report a vulnerability** and fill in the form.

Do not open a public issue, pull request or discussion about it.

A useful report says:

- the Mijhar version, and how it runs (binary, Docker, behind which proxy);
- what someone can reach that they should not, and with which account, if any;
- how to see it happen: the steps, or a test.

We confirm that we received the report, fix the problem in private, and publish a GitHub security advisory with the release that fixes it. We name you in the advisory unless you ask us not to.

## What counts

In scope: the `mijhar` server and its web interface, the release binaries, the Docker image, and the `metabase-import` tool.

How Mijhar is meant to be safe, so you can tell a flaw from a design choice:

- Each project reads its database through its own read-only database user. That user's grants are the real limit; the SQL guard is a first line of defence on top of them. A way past the guard is still worth reporting.
- SQL is written by admins, and by someone whose role uses that database and builds in a folder, on that database alone. Anyone else never sends SQL text: filter values are always bound as parameters. A way to write or read SQL on a database a role does not use is in scope.
- Admins can change project connections and run any read query by design. A way for an admin to get something Mijhar keeps even from admins, such as a stored database password, is in scope.
- Anyone who has a public dashboard link can see that dashboard. That is what the link is for.

Out of scope: flaws in your own database server or reverse proxy, and reports that only show an admin doing what admins are allowed to do.
