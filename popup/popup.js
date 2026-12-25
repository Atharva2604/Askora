const statusEl = document.getElementById("status");
const toggleBtn = document.getElementById("toggle");
const clearBtn = document.getElementById("clear");
const settingsBtn = document.getElementById("settings");

const t = (name, subs) => {
  try {
    return chrome.i18n.getMessage(name, subs) || null;
  } catch (_e) {
    return null;
  }
};

let tabId = null;
let available = false;

(async () => {
  statusEl.textContent = t("popupChecking") || "Checking page…";
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    tabId = tab && tab.id;
    const res = await chrome.tabs.sendMessage(tabId, { type: "AK_STATUS" });
    available = !!(res && res.ok);
    if (available) {
      let host = "";
      try {
        host = new URL(res.url).hostname;
      } catch (_e) {
        host = res.url;
      }
      statusEl.textContent = (t("popupReady", [host]) || "Ready on: " + host) +
        (res.mode && res.mode !== "mock" ? "  ·  AI mode" : "  ·  mock mode");
      toggleBtn.textContent =
        (res.open ? t("popupClose") || "Close chat panel" : t("popupOpen") || "Open chat panel");
      toggleBtn.disabled = false;
      clearBtn.disabled = false;
      return;
    }
  } catch (_e) {
    /* content script not injected here */
  }
  statusEl.textContent =
    t("popupUnavailable") ||
    "Askora can't run on this page (chrome://, Web Store, new tab). Open a normal website or PDF.";
  toggleBtn.disabled = true;
  clearBtn.disabled = true;
})();

toggleBtn.addEventListener("click", async () => {
  try {
    await chrome.tabs.sendMessage(tabId, { type: "AK_TOGGLE" });
    window.close();
  } catch (_e) {
    statusEl.textContent = t("popupError") || "Could not reach the page — try reloading the tab.";
  }
});

clearBtn.addEventListener("click", async () => {
  try {
    await chrome.tabs.sendMessage(tabId, { type: "AK_CLEAR" });
    statusEl.textContent = "Conversation cleared.";
  } catch (_e) {
    statusEl.textContent = t("popupError") || "Could not reach the page — try reloading the tab.";
  }
});

settingsBtn.addEventListener("click", () => {
  chrome.runtime.openOptionsPage();
});
