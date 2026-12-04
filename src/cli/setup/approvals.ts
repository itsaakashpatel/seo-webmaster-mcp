import {
  CONFIGURABLE_GROUPS,
  type ApprovalChoice,
  type ConfigurableGroup,
} from "../../config/file.js";
import type { CheckboxItem } from "../screens.js";
import { APPROVAL_NOTE } from "./text.js";
import type { SetupContext, Step } from "./types.js";

const ITEM_TEXT: Readonly<Record<ConfigurableGroup, readonly [string, string]>> = {
  submit: ["Submit URLs and sitemaps", "uses daily quota"],
  visibility: ["Change visibility", "can remove pages from search"],
  access: ["Manage site access", "can give control to another person"],
};

/** These groups need the user to type the group name before "run without asking". */
const TYPED_CONFIRMATION: readonly ConfigurableGroup[] = ["visibility", "access"];

function buildItems(ctx: SetupContext): CheckboxItem[] {
  const approvals = ctx.draft.config.approvals ?? {};
  const groups = CONFIGURABLE_GROUPS.map((group) => ({
    id: group,
    label: ITEM_TEXT[group][0],
    note: ITEM_TEXT[group][1],
    checked: approvals[group] === "run",
  }));
  return [
    { id: "read", label: "Read reports and data", note: "always on", checked: true, locked: true },
    ...groups,
  ];
}

async function confirmGroup(ctx: SetupContext, group: ConfigurableGroup): Promise<boolean> {
  const typed = await ctx.prompt.line(
    `To run "${group}" tools without asking, type the word ${group}: `,
  );
  if (typed.trim() === group) {
    return true;
  }
  ctx.prompt.say(`The word did not match. The setup keeps "ask first" for ${group}.`);
  return false;
}

async function wantsRun(
  ctx: SetupContext,
  group: ConfigurableGroup,
  checked: Readonly<Record<string, boolean>>,
): Promise<boolean> {
  const wasRun = ctx.draft.config.approvals?.[group] === "run";
  if (checked[group] !== true) {
    return false;
  }
  return wasRun || !TYPED_CONFIRMATION.includes(group) || (await confirmGroup(ctx, group));
}

async function chosenChoices(
  ctx: SetupContext,
  checked: Readonly<Record<string, boolean>>,
): Promise<Record<ConfigurableGroup, ApprovalChoice>> {
  const choices: Record<ConfigurableGroup, ApprovalChoice> = {
    submit: "ask",
    visibility: "ask",
    access: "ask",
  };
  for (const group of CONFIGURABLE_GROUPS) {
    // oxlint-disable-next-line no-await-in-loop -- the user answers one question at a time.
    choices[group] = (await wantsRun(ctx, group, checked)) ? "run" : "ask";
  }
  return choices;
}

export async function setupApprovals(ctx: SetupContext): Promise<Step> {
  ctx.prompt.say(APPROVAL_NOTE);
  const result = await ctx.prompt.checkbox("Run without asking:", buildItems(ctx));
  if (result.outcome === "cancel") {
    ctx.prompt.say("Cancelled. The earlier approval choices stay.");
    return "back";
  }
  ctx.draft.config = { ...ctx.draft.config, approvals: await chosenChoices(ctx, result.checked) };
  return "done";
}
