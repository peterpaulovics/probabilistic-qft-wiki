# Set up publishing for the Probabilistic QFT Wiki

The [reader](https://peterpaulovics.github.io/probabilistic-qft-wiki/) is hosted on GitHub Pages. The [catalogue](docs/wiki.md) is the source of truth. This guide connects the **Publish** button. Only the site owner needs a Cloudflare account and GitHub App. Contributors need neither.

## Enable or rotate the shared passcode

For the existing deployment, keep the GitHub App settings and the ACCESS binding. Only the maintainer needs to do the following.

1. Generate a unique passcode in a password manager. Use at least 20 random letters and digits. Avoid leading or trailing spaces. Never reuse a personal password.
2. Open [Cloudflare Workers & Pages](https://dash.cloudflare.com/?to=/:account/workers-and-pages) and select **probabilistic-qft-wiki → Settings → Variables and Secrets**.
3. Select **Add** or edit the existing `WIKI_PASSCODE` entry. Choose type **Secret**, name it `WIKI_PASSCODE`, paste the value and select **Deploy**. Use the Worker's runtime settings. Build variables will not work. Keep the value out of GitHub, website files, screenshots and public messages.
4. Open the [wiki](https://peterpaulovics.github.io/probabilistic-qft-wiki/) in a private window. Choose **Edit page**, enter a display name and the code, and check that the latest revision opens. You can close it without publishing.
5. Share the code with the intended editors in a private, members-only [Probabilistic QFT Zulip](https://probabilistic-qft.zulipchat.com/) channel. Include the wiki link. Check who can see that channel and its history, including any integrations.

The site uses the code as the only membership check. Anyone who obtains it can edit, including former members or automated clients. The site does not contact Zulip or verify display names. If access should change, update channel membership and deploy a **new** code before sharing it with the remaining group. Existing browsers must enter the new code on their next editor request, including an attempted save. The editor keeps the draft open. Changing the GitHub App private key also prompts editors to sign in again.

To suspend publishing, remove the secret and deploy. Public reading stays available. Use a fresh code when re-enabling publishing.

## How the public article updates

GitHub Pages hosts the interface. On each page load the reader requests `docs/wiki.md` from the repository's `main` branch at raw.githubusercontent.com. If that fails, it tries the public GitHub Contents API. Both requests omit credentials. If both fail, a notice identifies the copy bundled with the last Pages deployment. **Download Markdown** saves the displayed revision. The editor continues to check the latest revision through the Worker before publishing.

Article edits can be read on refresh without waiting for Pages. If the repository moves, update the reader URLs in [docs/wiki.js](docs/wiki.js) and the permitted paths and links in [docs/index.html](docs/index.html).

## Publish the interface on GitHub Pages

Keep **Settings → Pages → Build and deployment → Source** set to **GitHub Actions**. The [Publish wiki interface workflow](.github/workflows/pages.yml) publishes the `docs` directory from `main` when a site file other than `docs/wiki.md` changes or the workflow itself changes. A push that changes both the article and the interface deploys once. Changes confined to the article, the Worker or repository documentation skip Pages.

The fallback copy of the article updates with each interface deployment. To refresh it manually, open **Actions → Publish wiki interface → Run workflow**, select **main** and run the workflow. Switching the Pages source back to **Deploy from a branch** would restore automatic deployments for every edit.

## Keep wiki edits independent of Worker deployments

An article change can also trigger a Worker deployment even though the publisher code has not changed.

1. In the **probabilistic-qft-wiki** Worker, open **Settings → Build → Build watch paths**.
2. Keep the include path `*` and add `docs/wiki.md` to **Exclude paths**. Save the setting. This affects Cloudflare Workers Builds only.
3. After the next article-only edit, check the article in a fresh tab. The commit should appear in [wiki history](https://github.com/peterpaulovics/probabilistic-qft-wiki/commits/main/docs/wiki.md) without triggering a Pages deployment or a Worker build.

If the editor reports a missing passcode, check **Settings → Variables and Secrets** on the production Worker. The name must be exactly `WIKI_PASSCODE` and the type must be **Secret**. If it is missing, add the runtime secret and deploy. If a Text entry uses that name, remove it before adding a Secret with a fresh value. If it is already a Secret, update its value and deploy. Close the message and reopen **Edit page** to check the result.

[wrangler.toml](wrangler.toml) sets `keep_vars = true` so Wrangler preserves variables managed in the dashboard. Cloudflare ordinarily preserves encrypted secrets separately. The configuration cannot recover a missing value. Never add the passcode to `[vars]`, the build settings, or a commit.

[Cloudflare build watch paths](https://developers.cloudflare.com/workers/ci-cd/builds/build-watch-paths/) · [Wrangler configuration](https://developers.cloudflare.com/workers/wrangler/configuration/#source-of-truth)

## Set up a new deployment

Skip this section if you already have the GitHub App and Worker.

### 1. Create a Cloudflare account

[Sign up for Cloudflare](https://dash.cloudflare.com/sign-up), verify your email and open **Workers & Pages**. The free Workers plan supports the SQLite storage used here. If asked to choose a workers.dev subdomain, pick an available name. No domain purchase or DNS changes are required.

### 2. Create a GitHub App for this repository

1. Sign in as peterpaulovics. Open [New GitHub App](https://github.com/settings/apps/new). Use a unique name such as `peterpaulovics-qft-editor`.
2. Set **Homepage URL** to `https://peterpaulovics.github.io/probabilistic-qft-wiki/`. Leave callback URLs blank. Under **Webhook**, clear **Active**.
3. Under **Repository permissions**, grant **Contents → Read and write**. Leave Metadata at its required read level. Grant no other permissions. For installation, choose **Only on this account**. Create the app.
4. Copy the numeric **App ID** from the app's settings. Under **Private keys**, generate a private key. Save the downloaded PEM outside the repository. Rename it to `qft-app.pem` in your Downloads folder for the commands below. Never paste the key into chat, GitHub or the wiki.
5. On the app's **Install App** page select your personal account, **Only select repositories**, then **probabilistic-qft-wiki**. Install it. The Worker finds the installation ID automatically.

The GitHub App authorizes repository commits. It has no Zulip access. GitHub grants Contents write at repository scope. The server fixes the write target to docs/wiki.md on main. Keep direct GitHub write permissions restricted to trusted maintainers.

### 3. Deploy the publishing service

Install [Node.js 24](https://nodejs.org/en/download) and [Git](https://git-scm.com/downloads) if needed. Open a terminal in a directory outside any existing clone. If you already have a clone, update it to the latest main and skip the first two commands.

```sh
git clone https://github.com/peterpaulovics/probabilistic-qft-wiki.git
cd probabilistic-qft-wiki
node --test worker/test.mjs tests/reader.test.mjs
npx wrangler@4 login
npx wrangler@4 deploy
```

Sign in to Cloudflare in the browser tab that opens. Use your new account. Wrangler reads [wrangler.toml](wrangler.toml), deploys the service and prints a URL ending in `.workers.dev`. Copy the URL. All three secrets below are required for publishing.

Run the next command and enter the numeric GitHub App ID at the prompt.

```sh
npx wrangler@4 secret put GITHUB_APP_ID
```

Upload the private key directly from its file to Cloudflare's secret storage. Choose the command for your terminal. Adjust the file path if needed.

**macOS or Linux**

```sh
npx wrangler@4 secret put GITHUB_PRIVATE_KEY < "$HOME/Downloads/qft-app.pem"
```

**Windows PowerShell**

```powershell
Get-Content -Raw "$HOME\Downloads\qft-app.pem" | npx wrangler@4 secret put GITHUB_PRIVATE_KEY
```

Enter the shared passcode at the prompt.

```sh
npx wrangler@4 secret put WIKI_PASSCODE
```

### 4. Check the URL and publish

The current URL is configured in [docs/config.js](docs/config.js) and in the `connect-src` policy in [docs/index.html](docs/index.html). If the Worker URL changes, update both files with its HTTPS origin and commit the changes to main. Wait for [Pages deployment](https://github.com/peterpaulovics/probabilistic-qft-wiki/actions) to succeed. Configure any replacements for the repository ID, owner or Pages origin in [worker/index.mjs](worker/index.mjs) before deploying elsewhere.

Follow the private window test above. When you have an intentional correction to make, publish it and check [wiki history](https://github.com/peterpaulovics/probabilistic-qft-wiki/commits/main/docs/wiki.md). Refresh the public page to see the revision. If publishing fails, check the three Worker secrets, the app installation on this repository and the branch rules. Avoid disclosing credentials in diagnostics.

## Security and maintenance

- The browser sends the shared code to the Worker over HTTPS only at sign-in. The site keeps a non-exportable P-256 signing key in IndexedDB. Each request covers its route, data, timestamp and a random nonce. The Worker verifies the signature and rejects replays.
- Cloudflare SQLite holds browser key fingerprints, display names and a keyed version identifier derived from the runtime secrets. The Worker checks the current version before reading for an editor or publishing, and removes obsolete grants on the next request. Sign-out revokes that browser. Temporary counters limit incorrect passcodes to five attempts per IP per ten minutes and write attempts to fifteen per browser per five minutes.
- All edits, summaries, names and short key identifiers are public. Use a personal browser profile. Treat other pages served from the same GitHub Pages origin as trusted code. If another editor saved first, download the draft and reconcile changes against the newer version. To undo a publication, restore a previous version of docs/wiki.md as a new commit.
- The [HackMD source](https://hackmd.io/bz5lEeTORi6kzkpDiGsJQw?view) was imported once. The reusable invitation was replaced by the organisation homepage. The sidebar represents the table of contents. Unfinished reference links display as text. Raw HTML is escaped and external images are disabled.
- Local copies of Marked 17.0.5, DOMPurify 3.5.1 and Temml 0.14.1 are in docs/vendor with their licenses. Temml's stylesheet omits the optional script font. Update them when maintaining the site. For a local reader preview run `python3 -m http.server 8000 --directory docs` and visit http://localhost:8000/. The live Worker accepts browser requests only from the configured Pages origin.

[Worker deployment](https://developers.cloudflare.com/workers/get-started/guide/) · [Cloudflare secrets](https://developers.cloudflare.com/workers/configuration/secrets/) · [GitHub App keys](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/managing-private-keys-for-github-apps)
