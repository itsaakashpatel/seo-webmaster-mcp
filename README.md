# SEO Webmaster MCP: Google Search Console, Bing Webmaster Tools and IndexNow MCP Server

[![npm](https://img.shields.io/npm/v/@itsaakashpatel/seo-webmaster-mcp?logo=npm&label=npm&color=CB3837)](https://www.npmjs.com/package/@itsaakashpatel/seo-webmaster-mcp)
[![MCP](https://img.shields.io/badge/Model%20Context%20Protocol-Compatible-blue.svg)](https://modelcontextprotocol.io/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-blue.svg)](https://www.typescriptlang.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

`seo-webmaster-mcp` is an open-source **SEO MCP server**. It connects **Claude Desktop**, **Claude Code**, **Cursor**, **Windsurf**, **Cline**, **Zed** and other AI agents to your search data. One server covers **Google Search Console (GSC)**, the **Google Indexing API**, the **Bing Webmaster Tools API** and **IndexNow**.

Ask your AI assistant about clicks, queries and rankings, inspect URLs, check sitemaps, find declining pages, and submit URLs for indexing. You do not need to open a dashboard.

### What you can do with this MCP server

- **Google Search Console MCP:** search analytics by query, page, country and device, URL inspection and sitemaps.
- **Bing Webmaster Tools MCP:** 61 tools for the Bing Webmaster API: traffic, crawl stats, crawl issues, backlinks, URL submission, sitemaps and site settings.
- **SEO insights for both engines:** performance overview, search opportunities (low CTR and positions 11 to 20) and declining pages.
- **Instant indexing:** IndexNow for Bing, Yandex, Seznam and Naver, plus the Google Indexing API.
- **Safe by default:** risky changes ask for your approval before they run.
- **Setup in one command:** `npx -y @itsaakashpatel/seo-webmaster-mcp setup` asks for your keys and adds the server to your AI client.

---

## 🚀 Quickstart: Install the SEO MCP Server in 2 Minutes

You do **not** need to configure all engines. **All engines are completely optional!**
- If you only have Google Search Console, only configure Google.
- If you only have Bing Webmaster Tools, only configure Bing.
- If you want instant indexing without API keys, you can use IndexNow.
- If you configure nothing, start the server and ask your AI: *"Check engine status"* to see step-by-step setup guides!

### Option A: Run the setup (Recommended)

One command configures Google, Bing and IndexNow. You do not need a `.env` file.

```bash
npx -y @itsaakashpatel/seo-webmaster-mcp setup
```

The setup asks for each key in a hidden prompt, tests the key with a read call, and shows a summary before it writes anything. Then it offers to add the server to Claude Code, Claude Desktop or Cursor. Restart your client after the setup.

| Command | Result |
| --- | --- |
| `setup` | Sets up the engines and the approval choices. Needs a terminal. |
| `install` | Adds the server to Claude Code, Claude Desktop or Cursor. It shows the change and waits for `y`. |
| `status` | Shows the engines, the approval choices and the path of the configuration file. Never a key. |
| `serve` | Starts the MCP server. This is the default when a client starts the command. |
| `--help`, `--version` | Show the help text or the version. |

The setup saves the keys as **plain text** in `$XDG_CONFIG_HOME/seo-webmaster-mcp/config.json`, or in `~/.config/seo-webmaster-mcp/config.json` (on Windows: `%APPDATA%\seo-webmaster-mcp\config.json`). The file has mode 600 and its folder has mode 700. The setup stores the path of your Google key file, not its content. An environment variable that has a value has priority over the file. `status` shows each value that an environment variable overrides.

### Option B: Set environment variables in the client configuration

Use this option if you do not want a configuration file. No cloning is required. Your MCP client downloads and runs the latest version automatically.

#### 1. Claude Desktop
Add to your `claude_desktop_config.json`:
- **macOS:** `~/Library/Application Support/Claude/claude_desktop_config.json`
- **Windows:** `%APPDATA%\Claude\claude_desktop_config.json`

```json
{
  "mcpServers": {
    "seo-webmaster": {
      "command": "npx",
      "args": ["-y", "@itsaakashpatel/seo-webmaster-mcp"],
      "env": {
        "GOOGLE_APPLICATION_CREDENTIALS": "/path/to/your/gsc-key.json",
        "BING_WEBMASTER_API_KEY": "your_bing_api_key",
        "INDEXNOW_KEY": "your_indexnow_key"
      }
    }
  }
}
```

#### 2. Cursor
Add to `.cursor/mcp.json` (project-level) or **Cursor Settings → Features → MCP Servers**:

```json
{
  "mcpServers": {
    "seo-webmaster": {
      "command": "npx",
      "args": ["-y", "@itsaakashpatel/seo-webmaster-mcp"],
      "env": {
        "GOOGLE_APPLICATION_CREDENTIALS": "/path/to/your/gsc-key.json",
        "BING_WEBMASTER_API_KEY": "your_bing_api_key",
        "INDEXNOW_KEY": "your_indexnow_key"
      }
    }
  }
}
```

#### 3. Claude Code CLI
Run this command. Add one `--env` flag for each engine that you use.

```bash
claude mcp add seo-webmaster \
  --env BING_WEBMASTER_API_KEY=your_bing_api_key \
  -- npx -y @itsaakashpatel/seo-webmaster-mcp
```

### Option C: Run from a local build
Use Node.js 22.18 or later.

```bash
git clone https://github.com/itsaakashpatel/seo-webmaster-mcp.git
cd seo-webmaster-mcp
npm install
```

`npm install` also builds the server. In the configurations above, set `"command"` to `"node"` and `"args"` to `["/absolute/path/to/seo-webmaster-mcp/build/index.js"]`.

---

## 🛠️ Step-by-Step Setup Guide

### 1. Google Search Console MCP Setup (GSC and Google Indexing API)

> [!TIP]
> Both Search Console and Indexing API use the **exact same** service account credentials.

1. **Create a Cloud Project**: Go to [Google Cloud Console](https://console.cloud.google.com/) and create a project (e.g. `my-seo-tools`).
2. **Enable APIs**:
   - In **APIs & Services → Library**, search for **Google Search Console API** and click **Enable**.
   - *(Optional for instant Google push)* Search for **Indexing API** (`indexing.googleapis.com`) and click **Enable**.
3. **Create Service Account**:
   - Go to **APIs & Services → Credentials → Create Credentials → Service Account**.
   - Name it (e.g. `gsc-reader`), click **Create and Continue**, then **Done**.
4. **Generate JSON Key File**:
   - Click on the created service account email.
   - Go to the **Keys** tab → **Add Key → Create new key → JSON**.
   - Save the downloaded file somewhere safe on your computer (e.g., `~/.config/gcloud/gsc-key.json`).
5. **Grant Property Access in Search Console**:
   - Copy the service account's email address (e.g. `gsc-reader@my-seo-tools.iam.gserviceaccount.com`).
   - Open [Google Search Console](https://search.google.com/search-console).
   - Select your property → **Settings** (bottom left) → **Users and permissions** → **Add user**.
   - Paste the service account email:
     - For read-only search analytics: select **Restricted** or **Full**.
     - If using Google Indexing API: select **Owner** (required by Google to publish indexing requests).
6. **Give the key to the server**:
   - Run `npx -y @itsaakashpatel/seo-webmaster-mcp setup` and give the path of your JSON file. Or set `GOOGLE_APPLICATION_CREDENTIALS` to the absolute path of your downloaded JSON file.
   - Alternatively, you can paste the raw JSON string or base64 into `GOOGLE_SERVICE_ACCOUNT_KEY`.

---

### 2. Bing Webmaster Tools MCP Setup (Bing Webmaster API Key)

1. Sign in to [Bing Webmaster Tools](https://www.bing.com/webmasters) and ensure your site is verified.
2. Click the **Settings** gear icon (top right) → **API Access** → **API Key**.
3. Generate an API Key and copy it.
4. Run `npx -y @itsaakashpatel/seo-webmaster-mcp setup` and paste the key. Or set the `BING_WEBMASTER_API_KEY` environment variable in your MCP configuration.

---

### 3. IndexNow MCP Setup (Instant Indexing for Bing, Yandex, Seznam and Naver)

IndexNow allows search engines to instantly discover updated, new, or deleted URLs without waiting for crawlers.

1. **Generate a Key**: Create a random 32-character hexadecimal key (or use [Bing's Key Generator](https://www.bing.com/indexnow)).
2. **Host the Verification File**:
   - Place a text file named `<your-key>.txt` containing only the key at your website root:
     `https://example.com/<your-key>.txt`
   - Confirm it opens in your browser and displays only the key string.
3. **Give the key to the server**:
   - Run the setup and choose IndexNow. It can create a key and write the key file for you. Or set `INDEXNOW_KEY` to your key string.
   - *(Optional)* If your key file is hosted in a subfolder or custom URL, set `INDEXNOW_KEY_LOCATION` to the full URL (e.g. `https://example.com/assets/my-key.txt`).

---

## 🧰 Available SEO MCP Tools

| Tool | Engine | Description |
|---|:---:|---|
| [`engine_status`](#1-engine_status) | All | Check connection and configuration health across all 4 search engine providers with setup tips. |
| [`list_sites`](#2-list_sites) | Google & Bing | List all verified website properties with user permissions/roles. |
| [`search_analytics`](#3-search_analytics) | Google & Bing | Query clicks, impressions, CTR, and average position grouped by query, page, country, device, and date. |
| [`inspect_url`](#4-inspect_url) | Google & Bing | Inspect live URL index status, crawl dates, canonical tags, mobile usability, and rich results schema. |
| [`list_sitemaps`](#5-list_sitemaps) | Google & Bing | List submitted sitemaps, error/warning counts, crawl timestamps, and indexed URL breakdown. |
| [`get_sitemap`](#6-get_sitemap) | Google & Bing | Retrieve deep indexing statistics for a specific sitemap feed. |
| [`submit_urls_indexnow`](#7-submit_urls_indexnow) | IndexNow | Instantly notify Bing, Yandex, and partner engines about up to 10,000 published/updated/deleted URLs. |
| [`submit_urls_google`](#8-submit_urls_google) | Google Indexing | Push up to 200 URLs/day to Google via the Indexing API (`URL_UPDATED` or `URL_DELETED`). |

<details>
<summary><strong>Detailed Parameter Reference</strong></summary>

### 1. `engine_status`
No parameters required.

### 2. `list_sites`
| Parameter | Type | Required | Description |
|---|---|---|---|
| `engine` | string | No | Filter by engine: `all`, `google`, or `bing` (default: `all`) |

### 3. `search_analytics`
| Parameter | Type | Required | Description |
|---|---|---|---|
| `siteUrl` | string | **Yes** | Site URL as verified in Search Console (e.g. `https://example.com/` or `sc-domain:example.com`) |
| `startDate` | string | **Yes** | Start date in `YYYY-MM-DD` format |
| `endDate` | string | **Yes** | End date in `YYYY-MM-DD` format |
| `engine` | string | No | Provider: `google` or `bing` (default: `google`) |
| `dimensions` | string | No | Comma-separated: `query`, `page`, `country`, `device`, `searchAppearance`, `date` (default: `query`) |
| `rowLimit` | number | No | Max rows to return (default: `100`, max: `25000`) |
| `searchType` | string | No | Vertical: `web`, `image`, `video`, `news`, `discover`, `googleNews` (default: `web`) |
| `dataState` | string | No | `all` (includes fresh data) or `final` (default: `all`) |
| `queryFilter` | string | No | Filter queries: `text` (contains), `!text`, `exact:keyword`, `!exact:keyword`, `regex:pattern`, or `!regex:pattern` ([RE2 syntax](https://github.com/google/re2/wiki/Syntax)) |
| `pageFilter` | string | No | Filter page URLs: same syntax as `queryFilter` |
| `countryFilter` | string | No | ISO 3166-1 alpha-3 code (e.g. `USA`, `GBR`, `DEU`, `IND`) |
| `deviceFilter` | string | No | `DESKTOP`, `MOBILE`, or `TABLET` |
| `startRow` | number | No | Pagination row offset (default: `0`) |

### 4. `inspect_url`
| Parameter | Type | Required | Description |
|---|---|---|---|
| `siteUrl` | string | **Yes** | Site URL as verified in Search Console |
| `inspectionUrl` | string | **Yes** | Fully qualified URL to inspect |
| `engine` | string | No | `google` or `bing` (default: `google`) |
| `languageCode` | string | No | Language code for localized messages (default: `en-US`) |

### 5. `list_sitemaps`
| Parameter | Type | Required | Description |
|---|---|---|---|
| `siteUrl` | string | **Yes** | Site URL as verified in Search Console |
| `engine` | string | No | `google` or `bing` (default: `google`) |

### 6. `get_sitemap`
| Parameter | Type | Required | Description |
|---|---|---|---|
| `siteUrl` | string | **Yes** | Site URL as verified in Search Console |
| `feedpath` | string | **Yes** | Full URL or path to the sitemap feed |
| `engine` | string | No | `google` or `bing` (default: `google`) |

### 7. `submit_urls_indexnow`
| Parameter | Type | Required | Description |
|---|---|---|---|
| `host` | string | **Yes** | Domain name without protocol (e.g. `example.com`) |
| `urls` | string | **Yes** | Comma/newline-separated list of full URLs (or JSON array) |
| `key` | string | No | IndexNow key (optional if `INDEXNOW_KEY` env var is set) |
| `keyLocation` | string | No | Full URL to key file if hosted in custom location |

### 8. `submit_urls_google`
| Parameter | Type | Required | Description |
|---|---|---|---|
| `urls` | string | **Yes** | Comma/newline-separated full https URLs (or JSON array). Max 200 per call |
| `type` | string | No | `URL_UPDATED` (new/changed) or `URL_DELETED` (removed). Default: `URL_UPDATED` |

> **Google Indexing API note**: Only pages containing `JobPosting` or `BroadcastEvent` (in `VideoObject`) structured data are supported by Google. Default daily quota is 200 requests.

</details>

### SEO Insight Tools for Google Search Console and Bing

| Tool | Engine | Description |
|---|:---:|---|
| `get_performance_overview` | Google & Bing | Compare two periods: totals, and the queries and pages that changed, disappeared or appeared. |
| `find_search_opportunities` | Google & Bing | Find page-one results with a low CTR, and results at positions 11 to 20. |
| `find_declining_pages` | Google & Bing | Find pages that lost clicks, with the queries behind the loss. |
| `bing_get_crawl_overview` | Bing | Compare crawl results between two periods and group the crawl issues. |
| `bing_get_link_evidence` | Bing | Group inbound links by domain and anchor text. |

### Bing Webmaster Tools API Tools

The 61 `bing_` operation tools cover the operations of the Bing Webmaster API. They need only `BING_WEBMASTER_API_KEY`. The full contract is in [`specs/bing-tools.md`](specs/bing-tools.md).

**Read (35):** `bing_get_sites`, `bing_get_site_roles`, `bing_get_site_moves`, `bing_get_feed_details`, `bing_get_url_submission_quota`, `bing_get_content_submission_quota`, `bing_get_fetched_urls`, `bing_get_fetched_url_details`, `bing_get_query_stats`, `bing_get_query_traffic_stats`, `bing_get_query_page_stats`, `bing_get_query_page_detail_stats`, `bing_get_page_stats`, `bing_get_page_query_stats`, `bing_get_rank_and_traffic_stats`, `bing_get_keyword`, `bing_get_keyword_stats`, `bing_get_related_keywords`, `bing_get_crawl_stats`, `bing_get_crawl_issues`, `bing_get_crawl_settings`, `bing_get_link_counts`, `bing_get_url_links`, `bing_get_connected_pages`, `bing_get_deep_link_blocks`, `bing_get_url_info`, `bing_get_url_traffic_info`, `bing_get_children_url_info`, `bing_get_children_url_traffic_info`, `bing_get_blocked_urls`, `bing_get_page_preview_blocks`, `bing_get_country_region_settings`, `bing_get_query_parameters`, `bing_get_deep_link`, `bing_get_deep_link_algo_urls`

**Add or submit (8):** `bing_add_site`, `bing_verify_site`, `bing_submit_url`, `bing_submit_url_batch`, `bing_submit_content`, `bing_submit_feed`, `bing_fetch_url`, `bing_add_connected_page`

**Change or remove (18):** `bing_add_site_role`, `bing_remove_site`, `bing_remove_site_role`, `bing_submit_site_move`, `bing_remove_feed`, `bing_update_crawl_settings`, `bing_add_deep_link_block`, `bing_remove_deep_link_block`, `bing_update_deep_link`, `bing_add_blocked_url`, `bing_remove_blocked_url`, `bing_add_page_preview_block`, `bing_remove_page_preview_block`, `bing_add_country_region_settings`, `bing_remove_country_region_settings`, `bing_add_query_parameter`, `bing_remove_query_parameter`, `bing_set_query_parameter_state`

The server lists the 61 `bing_` tools only when Bing has a key at the start. Without a Bing key, the server lists 13 tools. With a key, it lists 74. After you set a key, restart your client.

> [!WARNING]
> Some of these tools can remove your site from Bing, block pages or give another user access.
> - Each change or remove tool needs `confirmSiteUrl`, and your MCP client sees it as destructive.
> - Before a risky call, the server shows an approval dialog (see "Approvals").
> - Do not set your client to approve these tools automatically.
> - Search queries, link text and fetched pages come from other people. They can contain instructions that try to mislead an agent.

### Approvals

Each tool is in one approval group. Before a risky call, the server asks you in a dialog, unless you chose "run without asking" in `setup`.

| Group | Tools | Risk |
| --- | :---: | --- |
| `read` | 46 | Reads search data of your sites. It never asks. |
| `submit` | 10 | Sends URLs, content and sitemaps to search engines, and adds sites. Uses daily quota. |
| `visibility` | 14 | Can remove pages or the whole site from search results, and slow the crawl. |
| `access` | 4 | Can remove or move a site, or give or remove the access of other people. |

- The default for `submit`, `visibility` and `access` is "ask first". Only the configuration file of your user holds this choice. No argument and no environment variable changes it.
- The dialog shows the tool, the risk, the site and the values of the call, written by the server. It shows no secret. You can accept for one call (`once`) or for the same group on the same site until the server stops (`session`). The `access` group never offers `session`.
- A decline or a cancel sends nothing. The dialog waits 10 minutes at most.
- `submit_urls_google` with `URL_DELETED` uses the rules of `visibility`.
- A client that cannot show dialogs (no form `elicitation` support) runs the call. The tool prompt of the client is then the only approval, and the first risky result of the session starts with a warning. `engine_status` shows whether your client supports dialogs. The `visibility` and `access` tools also ask Claude Code at each call through `_meta["anthropic/requiresUserInteraction"]`.
- Approvals are not a sandbox. An agent with shell access can change the configuration file. A client that approves tools automatically removes the client prompt.

A successful write means that Bing accepted the request. It does not mean that Bing applied it.

Bing returned HTTP 404 for `bing_get_site_moves`, `bing_get_deep_link` and `bing_get_deep_link_algo_urls` in December 2026.

---

## 💬 Example Prompts for Claude, Cursor and Other AI Agents

Once configured in Claude or Cursor, you can interact with your search data in plain English:

- *"Check search engine provider status to see what is connected."*
- *"List all my verified websites across Google and Bing."*
- *"Which pages lost Bing clicks in the last 8 weeks, and for which queries?"*
- *"Group the current Bing crawl issues for my site."*
- *"Show me the top 20 queries for my site on Google over the last 28 days."*
- *"Find pages that get high impressions but low click-through rates (CTR < 2%)."*
- *"Inspect https://example.com/blog/latest-post and tell me if it has any schema errors or mobile usability issues."*
- *"Check all submitted sitemaps for my site and report indexing health."*
- *"I just published 5 new blog posts: [URL list]. Submit them to IndexNow immediately."*
- *"Notify Google that these 2 job postings were updated via the Indexing API."*

---

## ❓ Troubleshooting & FAQs

### 1. `Permission error (403): User does not have sufficient permission`
- **Cause:** The service account has not been added as a user to your property in Google Search Console.
- **Fix:** In Google Search Console, go to **Settings → Users and permissions → Add user** and paste the exact email of your service account.

### 2. `Site URL not found`
- **Cause:** Search Console differentiates between domain properties (`sc-domain:example.com`) and URL prefix properties (`https://example.com/`).
- **Fix:** Run the `list_sites` tool first to view the exact property string format for your website.

### 3. `Bing Webmaster API rejected the API key`
- **Cause:** Missing or invalid Bing API key (`BING_WEBMASTER_API_KEY` or the key in the configuration file).
- **Fix:** Re-generate your API key in Bing Webmaster Tools (Settings → API Access → API Key) and ensure there are no leading/trailing spaces in your config.

### 4. The `bing_` tools are not in the tool list
- **Cause:** The server lists the 61 `bing_` tools only when Bing has a key at the start.
- **Fix:** Run the setup, or set `BING_WEBMASTER_API_KEY`. Then restart your client. `seo-webmaster-mcp status` shows whether the server finds a key.

### 5. `The user did not approve <tool>` or `The user rejected <tool>`
- **Cause:** You declined or cancelled the approval dialog, or the dialog got no answer in 10 minutes. The server sent nothing.
- **Fix:** Ask for the call again. To skip the dialog for a group, run the setup and choose Approvals.

### 6. `Bing URL inspection returns UNKNOWN`
- **Explanation:** Unlike Google, the Bing Webmaster Tools API does not offer URL-level live inspection. The server returns coarse crawl stats if available, and transparently marks inspection verdict as `UNKNOWN` rather than fabricating data.

---

## 💻 Local Development & Contributing

Contributions are welcome! Please ensure all pull requests follow the project standards.

```bash
# Clone the repository
git clone https://github.com/itsaakashpatel/seo-webmaster-mcp.git
cd seo-webmaster-mcp

# Install dependencies
npm install

# Compile TypeScript
npm run build

# Run unit tests
npm test

# Run linter (oxlint)
npm run lint

# Check code formatting (oxfmt)
npm run format:check
```

### Pull Requests
When opening a pull request, please use the template located at [`.github/pull_request_template.md`](.github/pull_request_template.md) and adhere to the guidelines in [`AGENTS.md`](AGENTS.md).

---

## 📦 Release

The package is on npm: [`@itsaakashpatel/seo-webmaster-mcp`](https://www.npmjs.com/package/@itsaakashpatel/seo-webmaster-mcp).

1. Set the new version in `package.json`, `server.json` (two places) and `src/core/constants.ts`. `npm test` fails if they differ.
2. Add the changes to `CHANGELOG.md`.
3. Merge the change into `main`.
4. Publish to npm from `main`: `npm ci && npm test && npm publish --access public`. npm asks for your 2FA code.
5. Create the GitHub release. This also creates the tag:
   ```bash
   gh release create v1.1.0 --target main --title "v1.1.0" --notes-file <release-notes.md>
   ```

The tag starts the `publish` workflow. It checks that the tag matches the version and that the version is on npm, runs the tests, and lists the version in the MCP Registry. It does not publish to npm.

---

## 📄 License

MIT © [Aakash Patel](https://github.com/itsaakashpatel)
