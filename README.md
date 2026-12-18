# D4 URL Hub

A curated, searchable directory of DFIR tools, scripts and resources: **https://thewitch-23.github.io/D4-URL-Hub/**

Filter by **platform** (where the evidence came from), **category** (what the tool does) and **artifact/app tags**. GitHub-hosted tools show live repo health (stars, last update, licence, archived). The whole list can be downloaded as CSV, JSON or a single offline HTML page for air-gapped lab machines.

_This is an unofficial, personal project. Being listed isn't an endorsement, and links may change over time. Validate any tool before using it on evidence._

---

## Adding a tool (maintainer)

1. Open **[`tools.yaml`](tools.yaml)** on GitHub and click the ✏️ pencil icon.
2. Paste this block anywhere in the file (the site sorts alphabetically for you) and fill it in:

   ```yaml
   - name: Tool Name
     url: https://github.com/owner/repo
     description: One or two sentences on what it does.
     platforms: [Windows]
     category: Parsing & Viewing
     tags: [Registry, NTFS]
   ```

3. Click **Commit changes**. The site updates in about a minute.

| Field | What to put |
|---|---|
| `platforms` | Where the evidence comes from. One or more of: `Windows`, `macOS`, `Linux`, `iOS`, `Android`, `Cloud`, `Web`, `Other devices`, `Any` |
| `category` | What the tool does. Exactly one of: `Acquisition`, `Parsing & Viewing`, `Analysis`, `Decryption & Cracking`, `Utilities`, `Online & Reference` |
| `tags` | Optional. Apps or artifacts it handles (`WhatsApp`, `SQLite`, `Registry`…). Reuse existing tags where you can so they group together. |

**If something's wrong, nothing breaks.** The build checks the file first. A mistake (a typo in a platform name, a missing URL, a duplicate) stops the publish and the live site keeps working. You'll get an email from GitHub, and the failed run under the **Actions** tab says exactly which line to fix and how, e.g. _"unknown platform "Windoze". Did you mean "Windows"?"_

Two YAML gotchas:
- Indent with **spaces**, not tabs (GitHub's editor does this for you).
- If a description contains a colon followed by a space (`: `), wrap it in double quotes: `description: "Parses X: fast."`

## Suggestions from others

Visitors can click **Suggest a tool** on the site. That opens a GitHub issue form. To approve one, add the **`approved`** label to the issue. A bot then adds the tool to `tools.yaml`, publishes the site, comments and closes the issue. If the submission has a problem (e.g. a duplicate), the bot comments with what to fix and removes the label so you can re-approve after editing. To reject one, just close the issue.

## Automation

| Workflow | When | What it does |
|---|---|---|
| Build and deploy site | Every change to `main`, plus daily | Validates `tools.yaml`, fetches GitHub repo stats, publishes to GitHub Pages |
| Check tools.yaml | Pull requests | Same validation, so contributors see problems before you merge |
| Weekly link check | Mondays | Opens (or updates) a **Broken links found** issue listing dead URLs |
| Add approved tool submission | When you label an issue `approved` | Adds the tool and publishes |

## One-time setup

1. **Settings → Pages → Build and deployment → Source:** choose **GitHub Actions**.
2. **Issues → Labels → New label:** create `approved` (and optionally `tool-submission`, which the form applies automatically).
3. If you protect the `main` branch, allow GitHub Actions to push to it, or approvals can't add tools.

## Working locally (optional)

```bash
npm install
npm run validate     # check tools.yaml
npm run build        # writes the site to dist/
npm run dev          # build and serve on http://localhost:3000
```

## Project layout

```
tools.yaml            ← the tool list (the only file you normally edit)
src/                  ← page template, styles, browser script, shared card rendering
scripts/              ← validate, build, GitHub stats, issue-to-tool, link list
.github/              ← workflows and the "Suggest a tool" form
```
