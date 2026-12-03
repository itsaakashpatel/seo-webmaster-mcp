# Permission groups and CLI

Status: **Draft**. No code implements this document yet.

When implemented, this document replaces the "list all tools" decision in
[`bing-tools.md`](bing-tools.md).

## Goals

- A new user gets a small list of read tools.
- The user gives more permission in clear steps and sees the risk of each step.
- An agent can ask for more permission. Only the user can give it.
- One command configures Google, Bing and IndexNow. No `.env` file is necessary.

## Not a goal

The permissions are not a sandbox. An agent with shell access can read or change the configuration
file. A client hook can answer a dialog. The permissions protect against agent mistakes and against
instructions in untrusted data that reach the agent only through MCP.

## Permission groups

| Group | Tools | Risk text that the user sees |
| --- | --- | --- |
| `insights` | 11 | Reads search data of your sites. |
| `bing-data` | 35 | Reads raw Bing data. This includes verification codes and email addresses of site users. |
| `submit` | 8 | Sends URLs, content and sitemaps to search engines. Uses daily quota. |
| `visibility` | 15 | Can remove pages or the whole site from search results, and slow the crawl. |
| `access` | 5 | Can add or remove sites, and give or remove the access of other people. |

`insights` is always on. The groups are independent: one group does not include a different group.
Each tool is in exactly one group.

| Group | Tools |
| --- | --- |
| `insights` | `engine_status`, `list_sites`, `search_analytics`, `inspect_url`, `list_sitemaps`, `get_sitemap`, `get_performance_overview`, `find_search_opportunities`, `find_declining_pages`, `bing_get_crawl_overview`, `bing_get_link_evidence` |
| `bing-data` | All 35 read tools in `bing-tools.md` |
| `submit` | `submit_urls_indexnow`, `submit_urls_google`, `bing_submit_url`, `bing_submit_url_batch`, `bing_submit_content`, `bing_submit_feed`, `bing_fetch_url`, `bing_add_connected_page` |
| `visibility` | `bing_update_crawl_settings`, `bing_add_deep_link_block`, `bing_remove_deep_link_block`, `bing_update_deep_link`, `bing_add_blocked_url`, `bing_remove_blocked_url`, `bing_add_page_preview_block`, `bing_remove_page_preview_block`, `bing_add_country_region_settings`, `bing_remove_country_region_settings`, `bing_add_query_parameter`, `bing_remove_query_parameter`, `bing_set_query_parameter_state`, `bing_remove_feed`, `bing_submit_site_move` |
| `access` | `bing_add_site`, `bing_verify_site`, `bing_add_site_role`, `bing_remove_site`, `bing_remove_site_role` |

`submit_urls_google` with `URL_DELETED` removes pages. It needs `submit` and `visibility`.

### Which groups are on

1. The `--allow` argument, if the server has it. Example: `--allow submit,bing-data`.
2. If not, the groups in the configuration file.
3. If neither exists, only `insights`.

`--allow` replaces the groups of the file. It does not add to them. An unknown group name stops the
server with an error that lists the valid names.

The server lists only the tools of the groups that are on, plus `request_permission`. The default
list has 12 tools. `engine_status` also shows each group and its state.

## `request_permission`

Always listed. Not read-only and not destructive.

| Input | Rules |
| --- | --- |
| `group` | `bing-data`, `submit`, `visibility` or `access` |
| `reason` | Text, 300 characters or fewer |

The description lists each group, its risk text and its tools.

Behavior:

1. If the group is on, return `already_granted`.
2. If the client does not support MCP elicitation, return `unsupported` with the instruction to run
   `seo-webmaster-mcp setup`.
3. Open a dialog with the group, the risk text, the tool names and the reason. The dialog marks the
   reason as written by the agent and not verified.
4. The user selects `Reject` or `Allow for this session`. `Reject` is the default.
5. If allowed, enable the tools and send `notifications/tools/list_changed`.

| Result | Meaning |
| --- | --- |
| `granted` | The tools are on until the server stops. |
| `rejected` | The user selected `Reject`. |
| `cancelled` | The user closed the dialog or did not answer. |
| `already_granted` | The group was on. |
| `unsupported` | The client cannot show the dialog. |

Rules:

- No tool argument counts as approval.
- A dialog answer never changes the configuration file.
- After `rejected`, the server answers `rejected` for the same group until it stops. It does not
  open the dialog again.

## Approval of each call

For `visibility`, `access` and `submit_urls_google` with `URL_DELETED`:

1. The checks in `bing-tools.md` run first, including `confirmSiteUrl`.
2. If the client supports elicitation, a dialog shows the tool, the site, the values and the risk
   text. Secret values are not shown.
3. The server sends the request only after the user selects `Allow`.
4. If the client does not support elicitation, the group permission and `confirmSiteUrl` are
   sufficient.

## CLI

| Command | Result |
| --- | --- |
| `seo-webmaster-mcp` with a terminal on stdin | Prints the help text and exits with code 0. |
| `seo-webmaster-mcp` without a terminal on stdin | Starts the MCP server. |
| `seo-webmaster-mcp --allow <groups>` | Starts the server, or in a terminal prints the help for those groups. |
| `seo-webmaster-mcp setup` | Starts the setup. Needs a terminal. |
| `--help`, `-h` | Prints the help text and exits. |
| `--version`, `-v` | Prints the version and exits. |
| Any other argument | Prints an error and the help text. Exits with code 2. |

The help text shows: the version, the commands, which engines have keys, which groups are on, and
the path of the configuration file. It never shows a key.

## Configuration file

| Item | Rule |
| --- | --- |
| Location | `$XDG_CONFIG_HOME/seo-webmaster-mcp/config.json`, else `~/.config/seo-webmaster-mcp/config.json`. Windows: `%APPDATA%\seo-webmaster-mcp\config.json`. |
| Access | File mode 600, folder mode 700. Windows uses the permissions of the user folder. |
| Content | Bing API key, Google key file path, IndexNow key and key location, groups. |
| Write | Only `setup` writes it. The write replaces the whole file in one step. |
| Errors | A file that is not valid stops the server with a message. The message shows no content. |

- An environment variable that has a value has priority over the file. Current setups keep working.
- The keys are plain text. The setup says this before it saves.
- The setup stores the path of the Google key file, not its content.

## Setup

Rules for all steps:

- Keys come only from hidden prompts. Never from command arguments.
- The setup never prints a stored key.
- Each step can be skipped. With an existing file, Enter keeps the current value.
- Each key is tested with a read call. If the test fails, the user can try again, save anyway or skip.
- The setup sends no write to Google, Bing or IndexNow.
- Ctrl+C leaves the file as it was.

### Step 1: Google

Choices: a service account key file, Application Default Credentials, or skip.

1. Show how to create the key and enable the Search Console API.
2. Key file: ask for the path. Make sure that the file is a service account key.
3. Show the service account email. Tell the user to add it to each Search Console property.
4. Application Default Credentials: show the `gcloud auth application-default login` command with
   the necessary scopes. The setup does not run it.
5. Test: list the sites and show the count. For zero sites, show the step 3 instruction again.
6. Explain that the Indexing API is optional, needs the `Owner` role and is only for `JobPosting`
   and `BroadcastEvent` pages.

### Step 2: Bing

1. Show where to create the API key.
2. Read the key from a hidden prompt.
3. Test: list the sites and show the count.

### Step 3: IndexNow

Choices: use an existing key, create a new key, or skip.

1. A new key has 32 random hexadecimal characters. An existing key has 8 to 128 letters, digits
   or `-`.
2. For a new key, offer to write `<key>.txt` into a folder that the user gives. Never overwrite a
   file.
3. Ask for the optional key location.
4. Ask for a site URL. Read the key file from the site and compare the content.
5. If the file is not there yet, save the key and tell the user what to upload.

### Step 4: Permissions

1. Show each group with its risk text. Only `insights` is selected.
2. To select `visibility` or `access`, the user types the group name.

### Step 5: Finish

1. Show a summary without keys, and ask before the write.
2. Print the client configuration for Claude Code, Claude Desktop and Cursor. The command in it
   matches how the user started the setup. It contains no key.
3. The setup does not edit client configuration files.

## Delivery phases

1. Test the dialog and the list change in Claude Code. Stop and report if either does not work.
2. `--help`, `--version`, argument errors and the configuration file.
3. Permission groups.
4. `request_permission` and the approval of each call.
5. `setup`.
6. README, `server.json`, `CHANGELOG.md`.

## Tests

- Every tool is in exactly one group.
- The tool list for no groups, each group and all groups. A size budget for the default list.
- Each `request_permission` result. No write request after a rejected call dialog.
- Each CLI command and exit code.
- File mode, environment priority and a file that is not valid.
- Setup with scripted input and stubbed services: no key in the output.

## Not verified

- Which clients support elicitation. Which clients reload the list after `list_changed`.
- The Google scopes and steps in the setup against a real account.
