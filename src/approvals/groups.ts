/** The approval groups. `read` never asks. */
export const APPROVAL_GROUPS = ["read", "submit", "visibility", "access"] as const;
export type ApprovalGroup = (typeof APPROVAL_GROUPS)[number];

/** The one table of approval data. Each tool is in exactly one group. */
export const GROUP_TOOLS: Readonly<Record<ApprovalGroup, readonly string[]>> = {
  read: [
    "engine_status",
    "list_sites",
    "search_analytics",
    "inspect_url",
    "list_sitemaps",
    "get_sitemap",
    "get_performance_overview",
    "find_search_opportunities",
    "find_declining_pages",
    "bing_get_crawl_overview",
    "bing_get_link_evidence",
    "bing_get_sites",
    "bing_get_site_roles",
    "bing_get_site_moves",
    "bing_get_feed_details",
    "bing_get_url_submission_quota",
    "bing_get_content_submission_quota",
    "bing_get_fetched_urls",
    "bing_get_fetched_url_details",
    "bing_get_query_stats",
    "bing_get_query_traffic_stats",
    "bing_get_query_page_stats",
    "bing_get_query_page_detail_stats",
    "bing_get_page_stats",
    "bing_get_page_query_stats",
    "bing_get_rank_and_traffic_stats",
    "bing_get_keyword",
    "bing_get_keyword_stats",
    "bing_get_related_keywords",
    "bing_get_crawl_stats",
    "bing_get_crawl_issues",
    "bing_get_crawl_settings",
    "bing_get_link_counts",
    "bing_get_url_links",
    "bing_get_connected_pages",
    "bing_get_deep_link_blocks",
    "bing_get_url_info",
    "bing_get_url_traffic_info",
    "bing_get_children_url_info",
    "bing_get_children_url_traffic_info",
    "bing_get_blocked_urls",
    "bing_get_page_preview_blocks",
    "bing_get_country_region_settings",
    "bing_get_query_parameters",
    "bing_get_deep_link",
    "bing_get_deep_link_algo_urls",
  ],
  submit: [
    "submit_urls_indexnow",
    "submit_urls_google",
    "bing_submit_url",
    "bing_submit_url_batch",
    "bing_submit_content",
    "bing_submit_feed",
    "bing_fetch_url",
    "bing_add_connected_page",
    "bing_add_site",
    "bing_verify_site",
  ],
  visibility: [
    "bing_update_crawl_settings",
    "bing_add_deep_link_block",
    "bing_remove_deep_link_block",
    "bing_update_deep_link",
    "bing_add_blocked_url",
    "bing_remove_blocked_url",
    "bing_add_page_preview_block",
    "bing_remove_page_preview_block",
    "bing_add_country_region_settings",
    "bing_remove_country_region_settings",
    "bing_add_query_parameter",
    "bing_remove_query_parameter",
    "bing_set_query_parameter_state",
    "bing_remove_feed",
  ],
  access: [
    "bing_remove_site",
    "bing_add_site_role",
    "bing_remove_site_role",
    "bing_submit_site_move",
  ],
};

/** The risk text that the dialog shows. */
export const GROUP_RISK: Readonly<Record<ApprovalGroup, string>> = {
  read: "Reads search data of your sites, including verification codes and the email addresses of site users.",
  submit: "Sends URLs, content and sitemaps to search engines, and adds sites. Uses daily quota.",
  visibility: "Can remove pages or the whole site from search results, and slow the crawl.",
  access: "Can remove or move a site, or give or remove the access of other people.",
};

const GROUP_BY_TOOL: ReadonlyMap<string, ApprovalGroup> = new Map(
  APPROVAL_GROUPS.flatMap((group) => GROUP_TOOLS[group].map((tool) => [tool, group] as const)),
);

/** Finds the group of a tool. A tool that is not in the table is a bug, so this throws. */
export function groupOf(tool: string): ApprovalGroup {
  const group = GROUP_BY_TOOL.get(tool);
  if (!group) {
    throw new Error(`The tool "${tool}" is not in an approval group. Add it to GROUP_TOOLS.`);
  }
  return group;
}

const INTERACTION_GROUPS: readonly ApprovalGroup[] = ["visibility", "access"];

/**
 * The `_meta` of a tool. Claude Code asks the user at each call of a `visibility` or `access`
 * tool. This holds even when the client has no approval dialog.
 */
export function toolMeta(tool: string): Record<string, unknown> | undefined {
  return INTERACTION_GROUPS.includes(groupOf(tool))
    ? { "anthropic/requiresUserInteraction": true }
    : undefined;
}
