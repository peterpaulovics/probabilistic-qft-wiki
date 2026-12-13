# Set up publishing for the Probabilistic QFT Wiki

The [reader](https://peterpaulovics.github.io/probabilistic-qft-wiki/) is hosted on GitHub Pages from main → /docs. The [catalogue](docs/wiki.md) is the source of truth. This guide connects the **Publish** button. Only the site owner needs a Cloudflare account and GitHub App. Contributors need neither.

## Verify a member once

The site is independent of Zulip. A maintainer checks the sender manually. No bot, Zulip API key, account export or message access is needed.

1. Ask the contributor to click **Edit page → Copy request** and send the request in a direct message from their own [Probabilistic QFT Zulip](https://probabilistic-qft.zulipchat.com/) account.
2. In Zulip, check that the sender is an active human member. Reject bots, guest accounts, forwarded requests and unverified senders. Confirm they generated the code in their own browser. Do not approve requests submitted only through GitHub.
3. Open [editors.txt in GitHub](https://github.com/peterpaulovics/probabilistic-qft-wiki/edit/main/docs/editors.txt). Paste only the complete code beginning with `qft-` on a new line. It should have 64 lowercase hexadecimal characters after the prefix. Click **Commit changes** to main. Never paste the message, their name, their email or a private key. Keep your mapping of members to fingerprints private.
4. Tell them to reopen **Edit page** in that same browser. Once publishing is enabled, they can publish without asking again. No separate approval is needed for each change.

For your own editor access, generate your code on your personal device and add it after confirming your own membership. Before the Worker is connected, approvals take effect after the Pages rebuild and only allow local drafts.

**Revocation is manual.** Remove a fingerprint from [editors.txt](https://github.com/peterpaulovics/probabilistic-qft-wiki/edit/main/docs/editors.txt) on main if the contributor leaves, loses the device, or should no longer have access. Removing a member from Zulip alone will not revoke previously issued access. Review approvals periodically. If an old invitation in Git history or HackMD is still valid and membership should be restricted, [revoke it in Zulip](https://zulip.com/help/invite-new-users) and review registration settings.

## Connect publishing once

### 1. Create a Cloudflare account

[Sign up for Cloudflare](https://dash.cloudflare.com/sign-up), verify your email and open **Workers & Pages**. The free Workers plan supports the SQLite storage used here. If asked to choose a workers.dev subdomain, pick an available name. No domain purchase or DNS changes are required.

### 2. Create a GitHub App for this repository

1. Sign in as peterpaulovics. Open [New GitHub App](https://github.com/settings/apps/new). Use a unique name such as `peterpaulovics-qft-editor`.
2. Set **Homepage URL** to `https://peterpaulovics.github.io/probabilistic-qft-wiki/`. Leave callback URLs blank. Under **Webhook**, clear **Active**.
3. Under **Repository permissions**, grant **Contents → Read and write**. Leave Metadata at its required read level. Grant no other permissions. For installation, choose **Only on this account**. Create the app.
4. Copy the numeric **App ID** from the app's settings. Under **Private keys**, generate a private key. Save the downloaded PEM outside the repository. Rename it to `qft-app.pem` in your Downloads folder for the commands below. Never paste the key into chat, GitHub or the wiki.
5. On the app's **Install App** page select your personal account, **Only select repositories**, then **probabilistic-qft-wiki**. Install it. The Worker finds the installation ID automatically.

The GitHub App signs repository commits. It has no Zulip access. GitHub grants Contents write at repository scope. The server fixes the write target to docs/wiki.md on main. Keep direct GitHub write permissions restricted to trusted maintainers.

### 3. Deploy the publishing service

Install [Node.js 24](https://nodejs.org/en/download) and [Git](https://git-scm.com/downloads) if needed. Open a terminal in a directory outside any existing clone. If you already have a clone, update it to the latest main and skip the first two commands.

```sh
git clone https://github.com/peterpaulovics/probabilistic-qft-wiki.git
cd probabilistic-qft-wiki
node --test worker/test.mjs
npx wrangler@4 login
npx wrangler@4 deploy
```

Sign in to Cloudflare in the browser tab that opens. Use your new account. Wrangler reads [wrangler.toml](wrangler.toml), deploys the service and prints a URL ending in `.workers.dev`. Copy the URL. The service denies all writes until both secrets exist.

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

### 4. Connect the public URL

Open [docs/config.js](https://github.com/peterpaulovics/probabilistic-qft-wiki/edit/main/docs/config.js) in GitHub. Put the actual HTTPS Worker URL printed during deployment between the quotation marks, without a trailing slash. This is the only service setting that belongs in the website.

```js
const EDIT_API = "https://probabilistic-qft-wiki.YOUR-SUBDOMAIN.workers.dev";
```

Commit to main. Wait for [Pages deployment](https://github.com/peterpaulovics/probabilistic-qft-wiki/actions) to succeed and refresh the wiki. If you prefer help with this last step, share only the public Worker URL.

### 5. Verify the result

- A new private window should show a verification request and must not be able to publish.
- An approved browser should open the split editor. Make an intentional correction and publish it. Check [wiki history](https://github.com/peterpaulovics/probabilistic-qft-wiki/commits/main/docs/wiki.md) for the new commit and wait for Pages to refresh.
- Removing the test fingerprint should block the next save, even from an already open editor. Download unsaved changes before testing revocation. A stale revision must never overwrite a newer one. Download the draft and reconcile changes if another editor saved first.
- If the service is unavailable, check both Cloudflare secrets, the app installation on this repository and the branch rules. Do not expose credentials in diagnostic output. To disable publishing, disable the Worker or uninstall the GitHub App. Clearing the public URL alone does not revoke access to the running service.

## Security and maintenance

- The browser stores a non-exportable P-256 signing key in IndexedDB. The public file contains SHA-256 fingerprints. Each request is signed over its destination, payload, timestamp and a random nonce. The Worker checks signatures, rejects replays, checks the current approval list from GitHub and enforces a write rate limit. Its SQLite storage holds temporary replay and rate-limit records. Catalogue revisions live in Git.
- Human membership is checked manually once, per browser. The service cannot detect an approved member automating their own browser or a later Zulip suspension. Use a personal browser profile. Treat other pages served from the same GitHub Pages origin as trusted code. The site does not provide simultaneous multi-user text merging.
- All edits, summaries and fingerprint prefixes are public. Keep personal information out of articles. To undo a publication, restore a previous version of docs/wiki.md as a new commit.
- The [HackMD source](https://hackmd.io/bz5lEeTORi6kzkpDiGsJQw?view) was imported once. The reusable invitation was replaced by the organisation homepage. The sidebar represents the table of contents. Unfinished reference links display as text. Raw HTML is escaped and external images are disabled.
- Local copies of Marked 17.0.5, DOMPurify 3.5.1 and Temml 0.14.1 are in docs/vendor with their licenses. Temml's stylesheet omits the optional script font. Update them when maintaining the site. For a local reader preview run `python3 -m http.server 8000 --directory docs` and visit http://localhost:8000/. The live Worker accepts browser requests only from the configured Pages origin.

[Worker deployment](https://developers.cloudflare.com/workers/get-started/guide/) · [Cloudflare secrets](https://developers.cloudflare.com/workers/configuration/secrets/) · [GitHub App keys](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/managing-private-keys-for-github-apps)
