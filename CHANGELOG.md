# Changelog

## 1.1.0

### Added
- 61 Bing tools: 35 read and 26 write. They cover the operations of the Bing Webmaster API.
- 5 insight tools: `get_performance_overview`, `find_search_opportunities`,
  `find_declining_pages`, `bing_get_crawl_overview` and `bing_get_link_evidence`.

### Fixed
- Bing calls use the correct API address, and a rejected key gives a clear message.
- `list_sites` shows `Unknown` when Bing sends no role. It showed `SiteOwner`.

### Changed
- `submit_urls_google` is marked destructive, because `URL_DELETED` removes pages.
- The server removes the Bing API key from every response before it reads it.

## 1.0.0

- First version, with 8 tools. It was not published.
