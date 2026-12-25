// Dev-only sanity check: every file referenced by the manifest exists,
// and every chrome.i18n key used by the popup is defined in _locales/en.
const fs = require("fs");
const m = JSON.parse(fs.readFileSync("manifest.json", "utf8"));
const refs = [
  m.background.service_worker,
  ...m.content_scripts.flatMap((c) => [...c.js, ...c.css]),
  m.action.default_popup,
  m.options_ui.page,
  ...Object.values(m.icons),
  ...Object.values(m.action.default_icon),
];
const missing = refs.filter((f) => !fs.existsSync(f));

const loc = JSON.parse(fs.readFileSync("_locales/en/messages.json", "utf8"));
const popup = fs.readFileSync("popup/popup.js", "utf8");
const used = [...popup.matchAll(/t\("([a-zA-Z]+)"/g)].map((x) => x[1]);
const missingKeys = used.filter((k) => !loc[k]);

console.log("manifest refs:", refs.length, "| missing files:", missing.length ? missing : "none");
console.log("i18n keys used:", used.length, "| missing keys:", missingKeys.length ? missingKeys : "none");
console.log("default_locale:", m.default_locale, "| min Chrome:", m.minimum_chrome_version, "| version:", m.version);
console.log("permissions:", JSON.stringify(m.permissions), "| optional:", JSON.stringify(m.optional_host_permissions));
console.log("commands:", Object.keys(m.commands || {}).join(", ") || "none");

if (missing.length || missingKeys.length) process.exit(1);
console.log("\nmanifest sanity check PASSED");
