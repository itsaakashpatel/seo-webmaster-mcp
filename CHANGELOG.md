# Changelog

## 1.1.1

### Changed
- The README has a new title and intro, an npm badge, and a table that describes each Bing tool.
- The npm description and keywords help users find the package.
- The README no longer has the release and local build sections.
- The `publish` workflow no longer publishes to npm. The maintainer publishes by hand.

## 1.1.0

### Added
- 61 Bing tools: 35 read and 26 write. They cover the operations of the Bing Webmaster API.
- 5 insight tools: `get_performance_overview`, `find_search_opportunities`,
  `find_declining_pages`, `bing_get_crawl_overview` and `bing_get_link_evidence`.

- The `setup` command. It configures Google, Bing and IndexNow with hidden key prompts, tests each key
  with a read call, and saves the keys in a configuration file with mode 600.
- The `install` command. It adds the server to Claude Code, Claude Desktop or Cursor. It shows the
  change first, asks for `y`, and writes a backup of a JSON file.
- The `status` command, `--help` and `--version`. A start without a command still starts the server
  when stdin is not a terminal.
- A configuration file. An environment variable has priority over it.
- Approval groups: `read`, `submit`, `visibility` and `access`. Before a risky call, the server shows an
  approval dialog, with the choices `once` and `session`. The user can choose "run without asking" in
  `setup`. A client without dialogs runs the call, and the first risky result has a warning.
- `_meta["anthropic/requiresUserInteraction"]` on the `visibility` and `access` tools.
- `engine_status` shows whether the client supports approval dialogs and the approval choices.

### Fixed
- Bing calls use the correct API address, and a rejected key gives a clear message.
- `list_sites` shows `Unknown` when Bing sends no role. It showed `SiteOwner`.

### Changed
- The server lists the 61 Bing operation tools only when Bing has a key at the start. It lists 13 tools
  without a key and 74 with a key. Before, it always listed all tools.
- Providers read keys through one configuration module, not from `process.env`.
- `submit_urls_google` is marked destructive, because `URL_DELETED` removes pages.
- The server removes the Bing API key from every response before it reads it.

## 1.0.0

- First version, with 8 tools. It was not published.
