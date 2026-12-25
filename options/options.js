/**
 * Askora options page.
 * - Saves {mode, endpoint, model, theme} to chrome.storage.local (askoraSettings)
 *   and the API key separately (askoraApiKey) — the key never reaches content scripts.
 * - When an endpoint is configured, requests the matching optional host
 *   permission (chrome.permissions.request must run inside a user gesture,
 *   i.e. the Save click) so the background worker may call it.
 */
const $ = (id) => document.getElementById(id);
const statusEl = $("status");
const apiFields = $("api-fields");

let currentMode = "mock";

function setStatus(text, kind) {
  statusEl.textContent = text;
  statusEl.className = "status" + (kind ? " " + kind : "");
}

function selectedMode() {
  const el = document.querySelector('input[name="mode"]:checked');
  return el ? el.value : "mock";
}

function toggleFields() {
  apiFields.classList.toggle("hidden", selectedMode() === "mock");
}

async function load() {
  const all = await chrome.storage.local.get(["askoraSettings", "askoraApiKey"]);
  const s = Object.assign({ mode: "mock", endpoint: "", model: "", theme: "auto" }, all.askoraSettings || {});
  currentMode = s.mode;
  const radio = document.querySelector(`input[name="mode"][value="${s.mode}"]`);
  if (radio) radio.checked = true;
  $("endpoint").value = s.endpoint || "";
  $("apikey").value = all.askoraApiKey || "";
  $("model").value = s.model || "";
  $("theme").value = s.theme || "auto";
  toggleFields();
}

function endpointOriginOrNull(url) {
  try {
    return new URL(url).origin + "/*";
  } catch (_e) {
    return null;
  }
}

async function save() {
  const mode = selectedMode();
  const endpoint = $("endpoint").value.trim();
  const model = $("model").value.trim();
  const theme = $("theme").value;
  const apiKey = $("apikey").value.trim();

  if (mode !== "mock") {
    const origin = endpointOriginOrNull(endpoint);
    if (!origin) {
      setStatus("Please enter a valid API endpoint URL (including https://).", "err");
      return;
    }
    // Request host access for exactly this origin — inside the Save click
    // gesture, as required by chrome.permissions.request.
    try {
      const already = await chrome.permissions.contains({ origins: [origin] });
      if (!already) {
        const granted = await chrome.permissions.request({ origins: [origin] });
        if (!granted) {
          setStatus("Permission for " + origin + " was declined — Askora can't call your API without it.", "err");
          return;
        }
      }
    } catch (e) {
      setStatus("Permission request failed: " + (e && e.message ? e.message : e), "err");
      return;
    }
  }

  await chrome.storage.local.set({
    askoraSettings: { mode, endpoint, model, theme },
    askoraApiKey: apiKey,
  });
  setStatus("Saved ✓ " + (mode === "mock" ? "Using the local mock engine." : "Endpoint " + endpoint), "ok");
}

async function test() {
  const mode = selectedMode();
  if (mode === "mock") {
    setStatus("Mock engine ready ✓ — ask “summarize this document” on any page.", "ok");
    return;
  }
  const endpoint = $("endpoint").value.trim();
  const origin = endpointOriginOrNull(endpoint);
  if (!origin) {
    setStatus("Enter a valid endpoint first.", "err");
    return;
  }
  const allowed = await chrome.permissions.contains({ origins: [origin] });
  if (!allowed) {
    setStatus("No permission for " + origin + " yet — click Save first.", "err");
    return;
  }

  $("test").disabled = true;
  setStatus("Testing " + endpoint + " …");
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const key = $("apikey").value.trim();
    const model = $("model").value.trim();
    const resp = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(mode === "custom" ? { "X-API-Key": key } : { Authorization: "Bearer " + key }),
      },
      body:
        mode === "custom"
          ? JSON.stringify({
              question: "Reply with the single word: ok",
              context: { title: "Askora connection test", text: "Test page content." },
            })
          : JSON.stringify({
              model: model || "gpt-4o-mini",
              messages: [{ role: "user", content: "Reply with the single word: ok" }],
              max_tokens: 5,
              stream: false,
            }),
      signal: ctrl.signal,
    });
    if (resp.ok) {
      setStatus("Connection OK ✓ (" + resp.status + ")", "ok");
    } else {
      setStatus("Server responded " + resp.status + " — check the URL, key and model.", "err");
    }
  } catch (e) {
    setStatus(
      e && e.name === "AbortError"
        ? "Test timed out after 15s — is the endpoint reachable?"
        : "Network error: " + (e && e.message ? e.message : e),
      "err"
    );
  } finally {
    clearTimeout(timer);
    $("test").disabled = false;
  }
}

async function clearAll() {
  if (!confirm("Delete all Askora settings, API key and saved conversations from this browser?")) return;
  await chrome.storage.local.clear();
  await load();
  setStatus("All local Askora data cleared.", "ok");
}

document.querySelectorAll('input[name="mode"]').forEach((el) => el.addEventListener("change", toggleFields));
$("save").addEventListener("click", save);
$("test").addEventListener("click", test);
$("clear").addEventListener("click", clearAll);

load().then(() => setStatus("Changes apply after you click Save."));
