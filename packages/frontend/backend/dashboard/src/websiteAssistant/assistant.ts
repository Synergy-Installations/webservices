/** The assistant on the website: its text, its tools, its limits. Server only. */
import type { Assistant } from "../assistant/run";
import type { WebsiteContext } from "./context";
import { WEBSITE_SYSTEM } from "./system";
import { WEBSITE_TOOLS } from "./tools";

export const websiteAssistant: Assistant<WebsiteContext> & {
  feature: "websiteAssistant";
} = {
  feature: "websiteAssistant",
  system: WEBSITE_SYSTEM,
  tools: WEBSITE_TOOLS,
  effort: "low",
  // About 150 words, plus thinking and the calls of tools.
  maxTokens: 6_000,
  // Our own phone number and address are on every page.
  contactData: "keep",
};
