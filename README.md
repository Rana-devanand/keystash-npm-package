# @rana-devanand/keystash

**Push your `.env` files to a secure vault from the command line.** Keystash CLI sends your project's environment variables and secrets to [Keystash](https://keystash.foocusedai.com/), a team secrets manager, using a project API key. Only values that are **new or changed** are saved, so your team always has the latest `.env` without copy-pasting it in chat.

[Create a free account at keystash.foocusedai.com](https://keystash.foocusedai.com/) · Works with any Node.js, React, Next.js, Express, NestJS, Vite or backend project.

## Why use it

- **One command:** `npm run env:push` sends every `.env` file to the right environment (development, staging, production).
- **Only what changed:** unchanged values are skipped, and every changed value is stored as a new encrypted version.
- **No shared passwords:** an admin creates a project API key. The key works for one project and can only add or update values, never read or delete them.
- **Safe by default:** values are encrypted (AES-256-GCM) at rest, and your key and `.env` files stay out of git.
- **CI friendly:** use the same key from GitHub Actions, GitLab CI or any pipeline.
- **Zero dependencies**, Node.js 18 or newer.

## Quick start

**1. Create your account and project** at [keystash.foocusedai.com](https://keystash.foocusedai.com/), then create a project (for example `My-API`).

**2. Install the package** in your repo:

```bash
npm install --save-dev @rana-devanand/keystash
```

Installing creates a `keystash/` folder with a short guide (`keystash/KEYSTASH.md`), a config file and a git-ignored file for your key. It also adds these scripts to your `package.json` when they are missing:

```json
"scripts": {
  "env:push": "keystash push",
  "env:check": "keystash check"
}
```

If your package manager blocks install scripts, run `npx keystash init` once.

**3. Create an API key.** In Keystash open your project, go to **Settings → API keys**, create a key and copy it. It is shown only once. Only a project owner or admin can create keys.

**4. Save the key** in `keystash/.env.keystash`:

```
KEYSTASH_API_KEY=ks_xxxxxxxxxxxxxxxx
```

**5. Check and push:**

```bash
npm run env:check    # confirms the key and shows the project it belongs to
npm run env:push     # pushes your env files
```

Run `npm run env:push` again after editing a `.env` file and only the changed values are sent.

## Commands

| Command | What it does |
| --- | --- |
| `npm run env:push` | Pushes every env file listed in `keystash/keystash.config.json` that exists. |
| `npx keystash push .env.production --env production` | Pushes one specific file to an environment. |
| `npx keystash push --dry-run` | Shows what would be sent without sending it. |
| `npx keystash push --all` | Ignores the local memory and compares every value with the server. |
| `npx keystash check` | Verifies your API key and prints the project name. |
| `npx keystash init` | Creates the `keystash/` folder and the package.json scripts. |
| `npx keystash help` | Lists all commands. |

## Configuration

`keystash/keystash.config.json` decides which file goes to which environment:

```json
{
  "api": "https://key-stash-xxxxxxxxxxxx.xxxxx/api",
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
| API address | `KEYSTASH_API` environment variable, or `api` in the config file |

## Use in CI (GitHub Actions example)

Add the key as a repository secret named `KEYSTASH_API_KEY`, then:

```yaml
- run: npm ci
- run: npx keystash push
  env:
    KEYSTASH_API_KEY: ${{ secrets.KEYSTASH_API_KEY }}
```

## Signing in with your own account (optional)

If you prefer not to use a project key, `keystash login`, `keystash projects`, `keystash pull` and `keystash push --project NAME` work with your normal Keystash account. Run `keystash help` for details.

## Security notes

- Never commit `.env` files or `keystash/.env.keystash`. The installer adds a `.gitignore` inside `keystash/` for you.
- If a key leaks, open **Settings → API keys** in Keystash and revoke it. It stops working immediately.
- A key stops working if the admin who created it no longer manages the project.

## Troubleshooting

| Message | What to do |
| --- | --- |
| `No API key` | Put `KEYSTASH_API_KEY=...` in `keystash/.env.keystash`. |
| `This API key is not valid` | Copy the key again, or create a new one in Settings → API keys. |
| `This API key was revoked` | Ask an admin to create a new key. |
| `No .env files found` | Create a `.env` file, or pass one: `npx keystash push .env.production --env production`. |
| Cannot reach the server | Check `KEYSTASH_API` and your network. |

## Links

- Web app and sign up: https://keystash.foocusedai.com/
- npm: https://www.npmjs.com/package/@rana-devanand/keystash

License: ISC
