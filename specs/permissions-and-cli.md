# Approvals, CLI and setup

Status: **Draft**. No code implements this document yet.

When implemented, this document changes the "list all tools" decision in
[`bing-tools.md`](bing-tools.md): the server lists the Bing tools only when Bing has a key.

## Goals

- One command configures Google, Bing and IndexNow. No `.env` file is necessary.
- Every tool stays usable. The server blocks no tool because of a user choice.
- Before a risky operation, the server asks the user, unless the user chose "run without asking".
- An agent cannot give an approval. Only the user can.

## Not a goal

Approvals are not a sandbox. An agent with shell access can read or change the configuration file.
A client hook can answer a dialog. A client that approves all tools automatically removes the client
prompt. Approvals protect against agent mistakes and against instructions in untrusted data that
reach the agent through MCP.

## Approval groups

| Group | Tools | Risk text that the user sees |
| --- | --- | --- |
| `read` | 46 | Reads search data of your sites, including verification codes and the email addresses of site users. |
| `submit` | 10 | Sends URLs, content and sitemaps to search engines, and adds sites. Uses daily quota. |
| `visibility` | 15 | Can remove pages or the whole site from search results, and slow the crawl. |
| `access` | 3 | Can remove a site, or give or remove the access of other people. |

Each tool is in exactly one group.

| Group | Tools |
| --- | --- |
| `read` | `engine_status`, `list_sites`, `search_analytics`, `inspect_url`, `list_sitemaps`, `get_sitemap`, `get_performance_overview`, `find_search_opportunities`, `find_declining_pages`, `bing_get_crawl_overview`, `bing_get_link_evidence`, and the 35 read tools in `bing-tools.md` |
| `submit` | `submit_urls_indexnow`, `submit_urls_google`, `bing_submit_url`, `bing_submit_url_batch`, `bing_submit_content`, `bing_submit_feed`, `bing_fetch_url`, `bing_add_connected_page`, `bing_add_site`, `bing_verify_site` |
| `visibility` | `bing_update_crawl_settings`, `bing_add_deep_link_block`, `bing_remove_deep_link_block`, `bing_update_deep_link`, `bing_add_blocked_url`, `bing_remove_blocked_url`, `bing_add_page_preview_block`, `bing_remove_page_preview_block`, `bing_add_country_region_settings`, `bing_remove_country_region_settings`, `bing_add_query_parameter`, `bing_remove_query_parameter`, `bing_set_query_parameter_state`, `bing_remove_feed`, `bing_submit_site_move` |
| `access` | `bing_remove_site`, `bing_add_site_role`, `bing_remove_site_role` |

A call of `submit_urls_google` with `URL_DELETED` uses the rules of `visibility`.

`read` never asks. For each other group, the user chooses "run without asking" or "ask first". The
default is "ask first" for all three.

## Which tools the server lists

- The 61 `bing_` tools only when Bing has a key.
- All other tools always. They report a missing key when called.

Without a Bing key the list has 13 tools. With one, it has 74. The list does not change while the
server runs.

## Approval at the call

The server decides before it sends any request:

| Condition | Result |
| --- | --- |
| The group is `read`. | Run. |
| The group is set to "run without asking". | Run. |
| The client supports dialogs. | Show the dialog. |
| The client does not support dialogs. | Run. The other protections stay (see below). |

"The client supports dialogs" means that the client sent the `elicitation` capability with form mode
at the start of the session.

### Order of the checks

1. Input checks of `bing-tools.md`: `confirmSiteUrl`, URLs inside the site, other rules.
2. A session approval that matches (see below).
3. The dialog.
4. The request.

A failed check in step 1 shows no dialog.

### The dialog

The server writes all of the text. Values come from the arguments, but the server shows them in a
fixed layout:

```
seo-webmaster-mcp wants to run bing_add_blocked_url
Risk: Can remove pages or the whole site from search results, and slow the crawl.
Site: https://example.com/
url: https://example.com/old-page
entityType: page
requestType: fullRemoval
```

Rules for values:

- Remove control characters and line breaks. Show each value on one line.
- Show 200 characters or fewer of each value. Mark a cut value with `…`.
- For a list, show the count and the first 10 items.
- Never show a secret value, such as `authenticationCode`.
- Show no text that the agent wrote to explain the call.

The dialog has one field, `scope`, with the values `once` (default) and `session`. The user accepts,
declines or cancels.

| User action | Result |
| --- | --- |
| Accept, `once` | Run this call. |
| Accept, `session` | Run this call. Approve the same group for the same site until the server stops. |
| Decline | Return an error: `The user rejected <tool name>.` Send nothing. |
| Cancel, or no answer | Return an error: `The user did not approve <tool name>.` Send nothing. |

- A session approval is for one group and one `siteUrl`. It never changes the configuration file.
- If the client ends the call before the user answers, the server sends nothing. The agent must call
  again.
- The server never asks for a key or a password in a dialog.

### Clients without dialogs

The tool runs. These protections stay:

- `confirmSiteUrl` and the input checks.
- The annotations: `destructiveHint` and `readOnlyHint`.
- For `visibility` and `access` tools, `_meta["anthropic/requiresUserInteraction"]: true`, so that
  Claude Code prompts on each call.
- The first result of a risky tool in the session starts with: `This client cannot show approval
  dialogs. The server did not ask you before this change.`

`engine_status` shows whether the client supports dialogs.

## CLI

| Command | Result |
| --- | --- |
| No command, stdin is a terminal | Shows the help text, then asks `Add this server to Claude Code now? (y/N)`. |
| No command, stdin is not a terminal | Starts the MCP server. Current client setups keep working. |
| `serve` | Starts the MCP server. |
| `setup` | Starts the setup. Needs a terminal. |
| `status` | Shows the engines, the approval choices and the path of the configuration file. Never a key. |
| `install` | Adds the server to a client (see below). |
| `--help`, `-h` | Shows the help text. |
| `--version`, `-v` | Shows the version. |
| `--no-ask <groups>` | With `serve` or no command: sets these groups to "run without asking" for this run. For clients and CI without dialogs. |
| Other input | Shows an error and the help text. Exit code 2. |

The help text lists each command with one line about its task. If no engine has a key, it also says
`Run seo-webmaster-mcp setup to start.`

`--no-ask` accepts `submit`, `visibility` and `access`, separated by commas. Other names stop the
server with an error that lists the valid names.

### `install`

1. Ask which client: Claude Code, Claude Desktop or Cursor. Show only clients that are found.
2. Show the exact change before it is made.
3. Make the change only after `y`. The default is no.
4. Claude Code: run `claude mcp add` with user scope. Claude Desktop and Cursor: add one entry to
   the JSON file, keep all other entries, and write a backup first.
5. The entry contains no key. The server reads the keys from the configuration file.
6. The command in the entry matches how the user started the CLI: `npx -y
   @itsaakashpatel/seo-webmaster-mcp` from npx, or the absolute path of a local install.
7. If the server is already in the client, say so and change nothing.

## Configuration file

| Item | Rule |
| --- | --- |
| Location | `$XDG_CONFIG_HOME/seo-webmaster-mcp/config.json`, else `~/.config/seo-webmaster-mcp/config.json`. Windows: `%APPDATA%\seo-webmaster-mcp\config.json`. |
| Access | File mode 600, folder mode 700. On Windows, the permissions of the user folder. |
| Content | Bing API key, Google key file path, IndexNow key and key location, approval choices. |
| Write | Only `setup` writes it. It writes a temporary file, then renames it. |
| Errors | A file that is not valid stops the server with a message that shows no content. |

- An environment variable that has a value has priority over the file.
- The keys are plain text. The setup says this before it saves.
- The setup stores the path of the Google key file, not its content.
- A running server reads the file only at the start. The setup tells the user to restart the client.

## Setup

```
Search engine:
> Google     not configured
  Bing       configured  → Edit key / Remove
  IndexNow   not configured
  Approvals
  Save and exit
  Cancel
```

Rules for all steps:

- Keys come only from hidden prompts, never from command arguments.
- The setup never shows a stored key. It shows the last 4 characters at most.
- Each change stays in memory until **Save and exit**. **Cancel** and Ctrl+C change nothing.
- Each key is tested with a read call. If the test fails, the user can try again, keep it anyway or
  go back.
- The setup sends no write to Google, Bing or IndexNow.

### Google

Choices: service account key file (recommended), Application Default Credentials, remove.

1. Show how to create a service account key and enable the Search Console API.
2. Key file: ask for the path. Make sure that the file is a service account key.
3. Show the service account email. Tell the user to add it as a user of each Search Console
   property.
4. Application Default Credentials: show the `gcloud auth application-default login` command with
   the scopes. Say that Google can block this sign-in for these scopes. The setup does not run it.
5. Test: list the sites and show the count. For zero sites, show the step 3 instruction again.
6. Explain that the Indexing API is optional, needs the `Owner` role and is only for `JobPosting`
   and `BroadcastEvent` pages.

### Bing

Choices: add or replace the key, remove.

1. Show where to create the API key.
2. Read the key from a hidden prompt.
3. Test: list the sites and show the count.

### IndexNow

Choices: use an existing key, create a new key, remove.

1. A new key has 32 random hexadecimal characters. An existing key has 8 to 128 letters, digits or
   `-`.
2. For a new key, offer to write `<key>.txt` into a folder that the user gives. Never overwrite a
   file.
3. Ask for the optional key location.
4. Ask for a site URL. Read the key file from the site and compare the content.
5. If the file is not on the site yet, keep the key and tell the user what to upload.

### Approvals

```
Run without asking:
  [x] Read reports and data      always on
  [ ] Submit URLs and sitemaps   uses daily quota
  [ ] Change visibility          can remove pages from search
  [ ] Manage site access         can give control to another person
```

1. Space selects. Enter goes back to the menu.
2. To select `visibility` or `access`, the user also types the group name.
3. The screen says what happens in clients without dialogs.

### Save and exit

1. Show a summary without keys. Ask before the write.
2. Write the file.
3. If the server is not in a client yet, offer `install`.

## Delivery phases

1. Test a form dialog in Claude Code with a small server. Record the result, the timeout and whether
   `requiresUserInteraction` works. Stop and report if the dialog does not work.
2. CLI commands, help text and the configuration file.
3. Approval groups, the dialog and the list rule.
4. `setup`.
5. `install`.
6. README, `server.json` and `CHANGELOG.md`.

## Tests

- Every tool is in exactly one group, and the group counts match this document.
- The tool list with and without a Bing key.
- Each row of the decision table and each dialog result. No request after decline, cancel or a
  failed check.
- Session approval: same group and site only.
- Dialog values: control characters, length, lists, no secrets.
- Each CLI command and exit code. `--no-ask` with valid and invalid names.
- File mode, temporary write, environment priority, and a file that is not valid.
- Setup with scripted input and stubbed services: no key in any output, and Cancel writes nothing.
- `install`: backup, other entries kept, no key in the entry.

## Not verified

- Which clients support form dialogs, and the timeout of each client while it waits.
- `_meta["anthropic/requiresUserInteraction"]`. The source is a third-party article.
- The Google scopes and the ADC sign-in against a real account.
- The configuration file locations of Claude Desktop and Cursor on each system.
