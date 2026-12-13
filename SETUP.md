# Probabilistic QFT Wiki

The public site reads [one Markdown file](docs/wiki.md). The [file history](https://github.com/peterpaulovics/probabilistic-qft-wiki/commits/main/docs/wiki.md) shows one Git commit per published edit. GitHub lists the app as the committer. The commit message records the verified numeric Zulip ID and optional summary. The repository can stay private.

## 1. Publish the reader

In [Settings → Pages](https://github.com/peterpaulovics/probabilistic-qft-wiki/settings/pages), choose **Deploy from a branch**, **main**, **/docs**, then **Save**. Use only that folder. The root README contains a Zulip invitation. A private personal repository needs a [plan with private-repository Pages support](https://docs.github.com/pages/getting-started-with-github-pages/what-is-github-pages). Do not make this repository public just to enable Pages. That would expose the invitation in its history.

Open [the expected site address](https://peterpaulovics.github.io/probabilistic-qft-wiki/) after deployment. The reader works independently of the editor. Without an editing service, the Edit button explains that the wiki is read-only.

## 2. Create the three integrations

Keep all credentials in the owner's secure storage. Do not send secrets in chat, add them to GitHub Pages or commit them to the repo.

- **[Probabilistic QFT Zulip](https://probabilistic-qft.zulipchat.com/#settings/your-bots)** — Create a dedicated generic bot under Personal settings → Bots. It only needs to look up members and send private messages. Do not grant admin access. Record its bot email and API key. Keep Zulip invitations under control. Every active non-guest human member, including new members, is eligible.
- **[GitHub App](https://github.com/settings/apps/new)** — Register an app under peterpaulovics with a unique name. Use the site address above for Homepage URL. Leave callbacks blank and uncheck Active under Webhook. Grant repository **Contents → Read and write** with only the required metadata access. Choose **Only on this account**. Generate a private key, store the PEM outside the repository and note the App ID. In **Install App**, choose **Only select repositories** and select **probabilistic-qft-wiki** alone. The server discovers the installation ID. If rules protect main, make sure the app can update the catalogue. Do not weaken rules for other writers.
- **[Cloudflare Turnstile](https://dash.cloudflare.com/?to=/:account/turnstile)** — Create a Managed widget restricted to `peterpaulovics.github.io`. Keep its site key and secret key. Use a live widget. The worker verifies both hostname and action for sign-in and publishing.

## 3. Deploy the editing service

Use a terminal in a clone of this repository, with Node 24 and a Cloudflare account with a workers.dev subdomain. The included Wrangler file sets up a Worker and a SQLite-backed Durable Object. The first deployment denies access until every setting is present. If a Worker with this name already belongs to a different project, choose a unique name in wrangler.toml before deploying.

```sh
node --test worker/test.mjs
npx wrangler@4 login
npx wrangler@4 deploy
npx wrangler@4 secret put ZULIP_BOT_EMAIL
npx wrangler@4 secret put ZULIP_API_KEY
npx wrangler@4 secret put GITHUB_APP_ID
npx wrangler@4 secret put GITHUB_PRIVATE_KEY < /absolute/path/to/downloaded-app-key.pem
npx wrangler@4 secret put TURNSTILE_SITE_KEY
npx wrangler@4 secret put TURNSTILE_SECRET
```

Replace the example PEM path with your local path. Enter each other value at its private prompt. The Worker uses the GitHub App key to obtain short-lived installation tokens. No GitHub token goes to the browser.

Edit [docs/config.js](docs/config.js) in GitHub and set **only** the public Worker URL printed by Wrangler. Use HTTPS with no trailing slash, for example:

```js
const EDIT_API = "https://probabilistic-qft-wiki.YOUR-SUBDOMAIN.workers.dev";
```

Commit that change on main. To turn editing off, disable the Worker in Cloudflare and clear EDIT_API. Changing the browser setting alone does not revoke existing sessions.

## 4. Verify before announcing the site

1. Open a private window. Check that the text and all four formulas render. Search for Arboreal. Edit should ask for a numeric Zulip ID. A user's ID appears on their [Zulip profile](https://zulip.com/help/view-someones-profile).
2. Sign in with an active member. Enter the eight-digit code sent privately by the bot. It expires after five minutes or five incorrect guesses. Do not share it. The editor loads the current GitHub version even if Pages is still building.
3. Try **Write**, **Split** and **Preview**. Use Ctrl/Cmd+B, I, K and S for bold, italics, links and save. Local drafts stay in the current browser and are keyed by user ID. On shared machines, discard or publish changes and sign out. A login lasts one hour in the tab.
4. Save an intentional change. Verify the commit in the history above, then wait for Pages to refresh. Two editors saving the same base revision should see a conflict on the second save. Download the second draft before reconciling changes. This editor does not merge simultaneous keystrokes.
5. Check an ineligible account. The same code entry screen is shown to avoid disclosing the member list, but no code is delivered. Membership is checked again on verification, editor load and publication. If Zulip or Turnstile is unavailable, no write goes through.

## Scope and maintenance

- The gate applies to website edits. Keep direct GitHub write access restricted to trusted maintainers. The GitHub Contents permission is repository-wide. The service fixes the path to docs/wiki.md, branch to main, and never accepts a user-supplied commit identity. Protect all other sites under the same GitHub Pages origin as trusted code.
- Automated edits using Zulip bot accounts are denied. Turnstile and rate limits reduce abuse by automated human accounts but cannot prove who operates every session. Access is organisation-wide. No individual stream membership is assumed.
- Only publish material suitable for public reading. Previous versions remain in Git. To undo an edit, restore the previous file as a new commit. No credentials, Zulip emails or invitation tokens are needed in articles.
- The [HackMD source](https://hackmd.io/bz5lEeTORi6kzkpDiGsJQw?view) was imported once. The public document uses the organisation home URL in place of its reusable invitation. The [TOC] marker becomes the sidebar. Incomplete link destinations remain in Markdown but appear as text. Raw HTML is escaped and external images are disabled.
- The site uses local copies of Marked 17.0.5, DOMPurify 3.5.1 and Temml 0.14.1 with licenses in docs/vendor. Temml's local stylesheet omits the optional script font. Update these dependencies when maintaining the site. No external scripts are needed to read the wiki.
- For a local reader preview run `python3 -m http.server 8000 --directory docs` and visit http://localhost:8000/. The live service only accepts browser requests from the configured HTTPS Pages origin. A custom domain requires updating that origin, the Turnstile hostname and any related CSP rules.
