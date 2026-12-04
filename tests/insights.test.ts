import test from "node:test";
import assert from "node:assert/strict";
import { compareRows, findDeclines } from "../build/core/insights/compare.js";
import { groupIssues } from "../build/core/insights/crawl.js";
import { groupByDomain } from "../build/core/insights/links.js";
import { findOpportunities } from "../build/core/insights/opportunities.js";
import { coveredDays, dailyPeriods, weeklyPeriods } from "../build/core/insights/periods.js";
import { totalMetrics } from "../build/core/insights/metrics.js";

function row(key: string, clicks: number, position = 3, ctr = 0.1) {
  return { key, weeks: null, metrics: { clicks, impressions: 200, ctr, position } };
}

test("daily periods have the same length and do not overlap", () => {
  assert.deepEqual(dailyPeriods("2026-03-10", 7), {
    current: { startDate: "2026-03-04", endDate: "2026-03-10" },
    previous: { startDate: "2026-02-25", endDate: "2026-03-03" },
    weeks: null,
  });
});

test("weekly periods round days down to full weeks and use bucket dates", () => {
  const periods = weeklyPeriods("2026-11-27", 20);
  assert.equal(periods.weeks, 2);
  assert.deepEqual(periods.current, { startDate: "2026-11-20", endDate: "2026-11-27" });
  assert.deepEqual(periods.previous, { startDate: "2026-11-06", endDate: "2026-11-13" });
  assert.deepEqual(coveredDays(periods.current), {
    startDate: "2026-11-14",
    endDate: "2026-11-27",
  });
});

test("the position of a total ignores samples without a position", () => {
  const total = totalMetrics([
    { clicks: 1, impressions: 10, position: 2 },
    { clicks: 1, impressions: 90, position: null },
  ]);
  assert.equal(total.position, 2);
  assert.equal(totalMetrics([]).position, null);
});

test("a page with no current row is lost, not zero", () => {
  const comparison = compareRows([row("a", 4), row("n", 1)], [row("a", 20), row("gone", 30)], null);
  assert.deepEqual(
    comparison.lost.map((r) => [r.key, r.current]),
    [["gone", null]],
  );
  assert.deepEqual(
    comparison.added.map((r) => [r.key, r.previous]),
    [["n", null]],
  );
  const { declined, lost } = findDeclines(comparison);
  assert.deepEqual(
    declined.map((r) => r.key),
    ["a"],
  );
  assert.deepEqual(
    lost.map((r) => r.key),
    ["gone"],
  );
});

test("a decline needs 10 previous clicks, 5 lost clicks and a 20 percent loss", () => {
  const comparison = compareRows(
    [row("small", 1), row("flat", 96), row("mild", 90), row("ok", 8)],
    [row("small", 9), row("flat", 100), row("mild", 111), row("ok", 13)],
    null,
  );
  assert.deepEqual(
    findDeclines(comparison).declined.map((r) => r.key),
    ["ok"],
  );
});

test("Bing CTR and position changes need every week in both periods", () => {
  const [changed] = compareRows(
    [{ ...row("a", 5, 3, 0.1), weeks: 1 }],
    [{ ...row("a", 9, 4, 0.2), weeks: 2 }],
    2,
  ).changed;
  assert.equal(changed?.change.clicks, -4);
  assert.equal(changed?.change.ctr, null);
  assert.equal(changed?.change.position, null);
});

test("opportunity rules match the worked example of the spec", () => {
  const rows = [
    row("a", 20, 2.5, 0.1),
    row("b", 16, 3.0, 0.08),
    row("c", 16, 3.0, 0.08),
    row("d", 8, 3.2, 0.04),
    row("e", 6, 3.4, 0.03),
    row("f", 2, 10.4, 0.01),
    { key: "g", weeks: null, metrics: { clicks: 0, impressions: 50, ctr: 0, position: 3 } },
  ];
  assert.deepEqual(
    findOpportunities(rows, 100).map((o) => [o.key, o.type, o.medianCtr]),
    [
      ["e", "low_ctr", 0.08],
      ["f", "striking_distance", null],
    ],
  );
});

test("a bucket with fewer than 5 rows gives no low CTR finding", () => {
  const rows = [row("a", 1, 3, 0.2), row("b", 1, 3, 0.2), row("c", 1, 3, 0.001)];
  assert.deepEqual(findOpportunities(rows, 100), []);
});

test("crawl issues group by name with the most linked URLs first", () => {
  const issues = groupIssues([
    { url: "u1", inLinks: 1, issues: ["code4xx"] },
    { url: "u2", inLinks: 9, issues: ["code4xx", "code301"] },
  ]);
  assert.deepEqual(issues[0], { issue: "code4xx", urlCount: 2, examples: ["u2", "u1"] });
});

test("links group by host name without www", () => {
  assert.deepEqual(
    groupByDomain([{ url: "https://www.a.com/x" }, { url: "https://a.com/y" }, { url: "bad" }]),
    [
      { domain: "a.com", links: 2 },
      { domain: "unknown", links: 1 },
    ],
  );
});
