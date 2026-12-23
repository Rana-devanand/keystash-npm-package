# @rana-devanand/keystash

**Push and pull your team's `.env` files from the command line.** Keystash CLI keeps environment variables and secrets in [Keystash](https://keystash.foocusedai.com/), an encrypted team vault, so nobody has to copy-paste a `.env` in chat again.

```bash
npx keystash push          # send your new and changed values to the vault
npx keystash pull local    # get the development values into .env
npx keystash pull prod     # get the production values into .env.production
```

[Create a free account at keystash.foocusedai.com](https://keystash.foocusedai.com/) · Works with any Node.js, React, Next.js, Express, NestJS, Vite or backend project.

**Contents:** [Install](#install) · [Pull secrets](#pull-secrets) · [Push secrets](#push-secrets) · [Commands](#commands) · [Configuration](#configuration) · [CI](#use-in-ci-github-actions-example) · [Troubleshooting](#troubleshooting)

## Why use it

- **Pull in one command:** a new teammate signs in, runs `keystash pull local` and has a working `.env`.
- **Push only what changed:** unchanged values are skipped, and every changed value is stored as a new encrypted version.
- **Your local edits are safe:** pull keeps names that exist only in your file and asks before it replaces a value you changed.
- **Access follows roles:** pulling uses each person's own login and is written to the audit log. Project API keys can only push, never read.
- **Encrypted at rest** with AES-256-GCM.
- **Zero dependencies**, Node.js 18 or newer.

| | Push | Pull |
| --- | --- | --- |
| What it does | Sends your `.env` values to Keystash | Writes Keystash values to your `.env` files |
| Signs in with | A project API key (created by an owner or admin) | Your own Keystash account |
| Main command | `npx keystash push` | `npx keystash pull local` |

## Install

In your repo:

```bash
npm install --save-dev @rana-devanand/keystash
```

Installing creates a `keystash/` folder with a short guide (`keystash/KEYSTASH.md`), a config file and a git-ignored file for your API key. It also adds these scripts to your `package.json` when they are missing:

```json
"scripts": {
  "env:push": "keystash push",
  "env:pull": "keystash pull",
  "env:check": "keystash check"
}
```

If your package manager blocks install scripts, run `npx keystash init` once.

## Pull secrets

Any project member can pull with their own account. No API key is needed.

**1. Sign in**, once per computer:

```bash
npx keystash login
```

**2. Pull the environment you need:**

| Command | Keystash environment | Written to |
| --- | --- | --- |
| `npx keystash pull local` | development | `.env` |
| `npx keystash pull staging` | staging | `.env.staging` |
| `npx keystash pull prod` | production | `.env.production` |
| `npx keystash pull --all` | every environment | one file each |
| `npx keystash pull my.env --env staging` | staging | `my.env` |

With the npm script: `npm run env:pull local`.

**What happens to a file you already have**

- Names that exist only in your file, and your comments, are kept.
- You are asked before a local value is replaced. `--force` skips the question.
- `--dry-run` lists what would change without writing anything. It still counts as a reveal in the audit log.
- You get a warning if the file is not in `.gitignore`.

**Access signature.** Owners and admins can pull right away. Other members also need the project access signature from an admin. You are asked for it, or you can pass `--signature CODE`. Add `--remember` with it to save it to your account.

**Which project?** Keystash uses `--project NAME`, then `KEYSTASH_PROJECT`, then `"project"` in `keystash/keystash.config.json`, then the repo's API key. If none is set, you choose from a list.

## Push secrets

**1. Create an API key.** In [Keystash](https://keystash.foocusedai.com/) open your project, go to **Settings → API keys**, create a key and copy it. It is shown only once. Only a project owner or admin can create keys.

**2. Save the key** in `keystash/.env.keystash`:

```
KEYSTASH_API_KEY=ks_xxxxxxxxxxxxxxxx
```

**3. Check and push:**

```bash
npx keystash check    # confirms the key and shows the project it belongs to
npx keystash push     # pushes your env files
```

Run `npx keystash push` again after editing a `.env` file and only the changed values are sent.

## Commands

| Command | What it does |
| --- | --- |
| `npx keystash pull [ENV ...]` | Writes an environment (`local`, `staging`, `prod`) to its `.env` file. |
| `npx keystash pull --all` | Pulls every environment, each to its own file. |
| `npx keystash pull prod --dry-run` | Shows what would change without writing it. |
| `npx keystash push` | Pushes every env file listed in `keystash/keystash.config.json` that exists. |
| `npx keystash push .env.production --env production` | Pushes one specific file to an environment. |
| `npx keystash push --dry-run` | Shows what would be sent without sending it. |
| `npx keystash push --all` | Ignores the local memory and compares every value with the server. |
| `npx keystash login` / `logout` | Signs in with your own account, or removes the saved login. |
| `npx keystash whoami` | Shows who is signed in. |
| `npx keystash projects` | Lists your projects. |
| `npx keystash check` | Verifies your API key and prints the project name. |
| `npx keystash init` | Creates the `keystash/` folder and the package.json scripts. |
| `npx keystash help` | Lists all commands and options. |

## Configuration

`keystash/keystash.config.json` decides which file goes to which environment, for both push and pull:

```json
{
  "api": "https://key-stash-xxxxxxxxxxxx.xxxxx/api",
  "project": "My-API",
  "files": {
    ".env": "development",
    ".env.staging": "staging",
    ".env.production": "production"
  }
}
```

| Setting | Where |
| --- | --- |
| API key | `KEYSTASH_API_KEY` environment variable, or `keystash/.env.keystash`, or `--key` |
| Project to pull from | `--project`, `KEYSTASH_PROJECT`, or `project` in the config file |
| API address | `KEYSTASH_API` environment variable, or `api` in the config file |

## Use in CI (GitHub Actions example)

Add the key as a repository secret named `KEYSTASH_API_KEY`, then:

```yaml
- run: npm ci
- run: npx keystash push
  env:
    KEYSTASH_API_KEY: ${{ secrets.KEYSTASH_API_KEY }}
```

## Push without an API key (optional)

After `npx keystash login`, owners, admins and developers can also push with their own account: `npx keystash push --project NAME --env development`. This is used only when no API key is set.

## Security notes

- Never commit `.env` files or `keystash/.env.keystash`. The installer adds a `.gitignore` inside `keystash/` for you.
- `keystash login` saves your session in `~/.keystash`, readable only by you. Run `npx keystash logout` on shared computers.
- If a key leaks, open **Settings → API keys** in Keystash and revoke it. It stops working immediately.
- A key stops working if the admin who created it no longer manages the project.

## Troubleshooting

| Message | What to do |
| --- | --- |
| `No API key` | Put `KEYSTASH_API_KEY=...` in `keystash/.env.keystash`. |
| `This API key is not valid` | Copy the key again, or create a new one in Settings → API keys. |
| `This API key was revoked` | Ask an admin to create a new key. |
| `No .env files found` | Create a `.env` file, or pass one: `npx keystash push .env.production --env production`. |
| `Not signed in` or `Your token expired` | Run `npx keystash login`. |
| `Enter the project access signature` | Ask a project admin for it, then add `--signature CODE`. |
| `There are no values for "..."` | The message lists the environments this project has. Push values there first, or pull another one. |
| `has different values for` | Your file was edited locally. Answer `y`, or use `--force`, to take the Keystash values. |
| Cannot reach the server | Check `KEYSTASH_API` and your network. |

## Links

- Web app and sign up: https://keystash.foocusedai.com/
- npm: https://www.npmjs.com/package/@rana-devanand/keystash

License: ISC
