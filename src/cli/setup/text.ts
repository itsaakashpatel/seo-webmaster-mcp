export const GOOGLE_KEY_STEPS = [
  "To use a service account key file:",
  "  1. Open the Google Cloud Console. Create or select a project.",
  "  2. Enable the Google Search Console API for the project.",
  "  3. Create a service account. Create a JSON key for it and download the key file.",
].join("\n");

export const GOOGLE_ADD_USER_STEP =
  "Add this email as a user of each Search Console property: Search Console, Settings, Users and permissions.";

export const GOOGLE_ADC_STEPS = [
  "Run this command in another terminal:",
  "  gcloud auth application-default login --scopes=https://www.googleapis.com/auth/webmasters.readonly,https://www.googleapis.com/auth/cloud-platform",
  "Google can block this sign-in for these scopes. If it fails, use a service account key file.",
  "The setup does not run this command.",
].join("\n");

export const INDEXING_INTRO = [
  "The Google Indexing API is optional.",
  "Google allows it only for JobPosting and BroadcastEvent pages.",
].join("\n");

export const INDEXING_STEPS = [
  "To use the Indexing API:",
  "  1. Enable the Indexing API in the same Google Cloud project.",
  "  2. Add the service account email as Owner of each property in Search Console.",
  "Use a key file for this. Google can block Application Default Credentials for this scope.",
].join("\n");

export const BING_STEPS = [
  "To create a Bing API key:",
  "  1. Sign in to Bing Webmaster Tools: https://www.bing.com/webmasters",
  "  2. Open Settings, then API Access, then API Key.",
  "  3. Create a key and copy it.",
].join("\n");

export const INDEXNOW_NEW_KEY_NOTE = [
  "A new key needs a key file on your site.",
  "The setup writes the file for you. The file name is the key plus .txt.",
  "Without the file, the setup does not save the new key.",
].join("\n");

export const APPROVAL_NOTE = [
  "Clients without approval dialogs: the call runs, and the tool prompt of the client is the approval.",
  "If you set that client to approve tools automatically, the agent decides.",
].join("\n");

export const PLAIN_TEXT_NOTE =
  "The keys are stored as plain text. The file has mode 600, so only your user can read it.";

export const RESTART_NOTE = "Restart your MCP client so that the server reads the new file.";
