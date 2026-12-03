# Insight Tool Specifications

Status: **Draft**. No code implements this document yet.

This document defines five read-only tools that compare, rank and explain search data. The
conventions in [`tools.md`](tools.md) apply to engines, site URLs, errors and dates, except where
this document says otherwise.

| Tool | Engines | Use it for | Use a different tool for |
| --- | --- | --- | --- |
| `get_performance_overview` | Google, Bing | Change between two periods | Rows of one period: `search_analytics` |
| `find_search_opportunities` | Google, Bing | Results to improve | Rows of one period: `search_analytics` |
| `find_declining_pages` | Google, Bing | Pages that lost clicks | - |
| `bing_get_crawl_overview` | Bing | Change in crawl results | Raw rows: `bing_get_crawl_stats`, `bing_get_crawl_issues` |
| `bing_get_link_evidence` | Bing | Links grouped by domain and anchor text | Raw rows: `bing_get_link_counts`, `bing_get_url_links` |

Each tool description says the same.

## Common rules

### Rules shared with the Bing tools
These tools follow the rules of [`bing-tools.md`](bing-tools.md) for annotations of class R,
untrusted data (both engines), secrets, requests without retry, and the request rate.

### Engine
The default of `engine` is `google` if Google is configured, and `bing` if only Bing is
configured. The result states the engine.

### Output
Each tool returns Markdown text and `structuredContent` that matches a declared `outputSchema`.
Both contain the same facts. An error result has no `structuredContent`. The result always has:

| Field | Content |
| --- | --- |
| `engine`, `siteUrl` | The source of the data. |
| `dataStatus` | `complete`, `partial`, `capped` or `insufficient`. |
| `periods` | The start date and end date of each period that the tool used. Empty for `bing_get_link_evidence`. |
| `warnings` | Missing, skipped or invalid data. |
| `summary` | Totals, or `null`. |
| `lists` | Named lists, each with `items`, `total`, `offset` and `nextOffset`. |
| `verify` | The report to open in the engine web interface, the filters and the dates. |

| `dataStatus` | Meaning |
| --- | --- |
| `complete` | Every request succeeded and no limit removed source rows. |
| `partial` | A request failed, or the tool skipped invalid rows. |
| `capped` | The engine returned its maximum number of rows, or the tool stopped at its page budget. |
| `insufficient` | The data does not cover both periods. The tool returns no findings. |

If more than one status applies, the tool uses the first of: `insufficient`, `partial`, `capped`.

If a list is empty and the status is `complete`, the text says `No results matched the rules.`
For `partial` or `capped`, it says `No results in the data that was read. The data is not complete.`

### Evidence rules
- A missing row does not mean zero.
- The tool calculates a change only for a query or page that has rows in both periods.
- A row only in the previous period is in the group `lost`. A row only in the current period is
  in the group `new`. The absent period has `null` values.
- If the status is `capped`, a warning says that `lost` and `new` rows can be outside the limit.
- For Bing, the tool compares CTR and position only if the row has data in every week of both
  periods. Other rows stay in the lists, with `null` for these two changes.
- A score sets the review order. It is not a traffic forecast.

### Periods
- `days` is an integer from 7 to 84. The default is 28.
- The previous period has the same length and ends one day before the current period starts.
- Google: the current period ends on the newest date that has final data. The tool finds it with
  a request by `date`. It does not assume a fixed delay. Dates are in Pacific Time.
- Bing search data is weekly: the tool rounds `days` down to full weeks. Both periods start and
  end on weekly bucket dates. A bucket covers the 7 days that end on its date.
- Bing crawl data is daily: `bing_get_crawl_overview` uses `days` as given.

### Totals
- Google: a request without dimensions gives the totals. Query rows leave out private queries,
  so their sum can be smaller.
- Bing: `GetRankAndTrafficStats` gives clicks and impressions. The average position is always
  `null`. The tool adds a daily row to the weekly bucket that contains its date.

### Lists
`limit` is 1 to 100, default 20. These are ranked findings, so the maximum is lower than for raw
rows. `offset` is 0 or more, default 0. Each list states `total` and `nextOffset`.

---

## get_performance_overview

| Input | Required | Default |
| --- | --- | --- |
| `siteUrl` | Yes | - |
| `engine` | No | See "Engine" |
| `days` | No | 28 |
| `limit` | No | 20 |

Output:
1. Clicks, impressions, CTR and average position for both periods, with the change.
2. For queries and for pages: the rows with the largest absolute change in clicks.
3. For queries and for pages: the `lost` and `new` rows with the most clicks.

`limit` applies to each list. This tool has no `offset`.

Sources: Google Search Analytics. Bing `GetRankAndTrafficStats`, `GetQueryStats`, `GetPageStats`.

## find_search_opportunities

| Input | Required | Default |
| --- | --- | --- |
| `siteUrl` | Yes | - |
| `engine` | No | See "Engine" |
| `type` | No | `all` (`all`, `low_ctr`, `striking_distance`) |
| `dimension` | No | `query` (`query`, `page`) |
| `days` | No | 28 |
| `minImpressions` | No | 100 (0 or more) |
| `limit`, `offset` | No | 20, 0 |

The tool uses the current period only. Rules apply to rows with `impressions >= minImpressions`.

| Type | Rule |
| --- | --- |
| `low_ctr` | Position 10.0 or less, and CTR strictly below half of the median CTR of its bucket. |
| `striking_distance` | Position above 10.0, and 20.0 or less. |

- The type uses the position before rounding. A row can have only one type.
- The bucket is the position rounded half up.
- The median uses the rows of the bucket that have position 10.0 or less, including the row
  itself. A bucket needs 5 rows or more. For an even count, the median is the mean of the two
  middle values.
- The order is impressions from high to low, then the key from A to Z.

Test example, bucket 3, with `minImpressions` 100:

| Row | Position | Impressions | CTR | Result |
| --- | --- | --- | --- | --- |
| a | 2.5 | 200 | 10% | - |
| b | 3.0 | 200 | 8% | - |
| c | 3.0 | 200 | 8% | median |
| d | 3.2 | 200 | 4% | not below 4% |
| e | 3.4 | 200 | 3% | `low_ctr` |
| f | 10.4 | 200 | 1% | `striking_distance` |
| g | 3.0 | 50 | 0% | ignored |

## find_declining_pages

| Input | Required | Default |
| --- | --- | --- |
| `siteUrl` | Yes | - |
| `engine` | No | See "Engine" |
| `days` | No | 28 |
| `limit`, `offset` | No | 20, 0 |

The result has two lists.

| List | Rule |
| --- | --- |
| `declined` | Rows in both periods: 10 or more previous clicks, 5 or more lost clicks, and a loss of 20 percent or more. |
| `lost` | No row in the current period, and 10 or more previous clicks. |

`declined` is in order of lost clicks. `lost` is in order of previous clicks. `limit` and `offset`
apply to each list.

For the first 10 `declined` pages in the returned slice, the tool shows up to 5 queries that lost
clicks. It makes one request for each page: Google Search Analytics by `query` with a `page`
filter, for each period (20 requests); Bing `GetPageQueryStats` (10 requests). Not more than 5
requests run at the same time. If a request fails, the status is `partial`.

## bing_get_crawl_overview

| Input | Required | Default |
| --- | --- | --- |
| `siteUrl` | Yes | - |
| `days` | No | 28 |
| `limit`, `offset` | No | 20, 0 |

Output:
1. Totals for both periods, with the change: crawled pages, crawl errors, 2xx, 301, 302, 4xx,
   5xx, blocked by `robots.txt`, malware.
2. The newest values of pages in the index and inbound links. The tool does not add these values.
3. For each current crawl issue type: the number of URLs, and the 3 URLs with the most inbound
   links. `limit` and `offset` apply to the issue types. These issues have no period.

Sources: `GetCrawlStats`, `GetCrawlIssues`.

## bing_get_link_evidence

| Input | Required | Default |
| --- | --- | --- |
| `siteUrl` | Yes | - |
| `url` | No | - |
| `maxResultPages` | No | 5 (1 to 20) |
| `limit`, `offset` | No | 20, 0 |

The tool reads Bing result pages from 0, up to `maxResultPages`. It states the pages that it read
and the total. If pages remain, the status is `capped`.

| Case | Output |
| --- | --- |
| Without `url` | Pages of the site in order of inbound link count (`GetLinkCounts`). |
| With `url` | The linking domains, with the number of links of each, and the anchor texts, with the number of each (`GetUrlLinks`). The domain is the host name without `www.`. |

`limit` and `offset` apply to each list. The data is not a complete backlink index. A missing link
does not show that the link does not exist.

## Engine limits
The Google Search Console API supplies no crawl statistics and no link data. For this reason,
`bing_get_crawl_overview` and `bing_get_link_evidence` support Bing only.

## Errors
Errors follow [`tools.md`](tools.md). The prefixes are:

| Tool | Prefix |
| --- | --- |
| `get_performance_overview` | `Error building performance overview` |
| `find_search_opportunities` | `Error finding search opportunities` |
| `find_declining_pages` | `Error finding declining pages` |
| `bing_get_crawl_overview` | `Error building crawl overview` |
| `bing_get_link_evidence` | `Error getting link evidence` |

## Limits
- HTTP request timeout: 15 seconds.
- Google rows for each request: 25,000.

## Delivery
These tools are phase 5 of the delivery in [`bing-tools.md`](bing-tools.md). The order is
`get_performance_overview`, `find_declining_pages`, `find_search_opportunities`, `bing_get_crawl_overview`,
`bing_get_link_evidence`.

## Verified with real responses (December 2026)
- Bing query and page statistics are weekly, dated on Fridays. Rank, traffic and crawl statistics
  are daily.
- Bing keeps about 15 months of search data and 180 days of crawl data. This is enough for two
  periods of 84 days.

## Not verified
- That a Bing bucket covers the 7 days that end on its date. Bing does not document it.
- The Google request formats. Tests use a stub, and no real Google account was used.
Recorded responses must confirm these points before the related tool ships:
- The history of `GetPageQueryStats`. It can be shorter than the other sources.
- Whether Bing position values need a conversion.
- The delay and the row limits of Google data.
