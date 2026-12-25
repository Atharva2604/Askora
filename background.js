/**
 * Askora background service worker.
 *
 * Responsibilities:
 *  - Answer AK_ASK messages: route to the mock engine (default) or to the
 *    user-configured backend (OpenAI-compatible API or a Askora/RAG server)
 *  - Hold the API key (never exposed to content scripts or the page)
 *  - Rate-limit requests, verify optional host permission for the endpoint
 *  - Context menus ("Ask about selection", "Summarize this page")
 *  - Keyboard command (Alt+Shift+D) toggling the panel
 *
 * PDF text extraction lives in lib/pdf-extract.js and runs in the content
 * script (same-origin fetch), so this worker needs no host permissions for
 * reading pages — only for the API endpoint the user explicitly grants.
 */
importScripts("content/mock-engine.js");

const RATE_LIMIT = { max: 12, windowMs: 60000, hits: [] };

/* ------------------------------------------------------------------ */
/* settings                                                            */
/* ------------------------------------------------------------------ */

async function getConfig() {
  const all = await chrome.storage.local.get(["askoraSettings", "askoraApiKey"]);
  const s = all.askoraSettings || {};
  return {
    settings: {
      mode: s.mode === "custom" || s.mode === "openai" ? s.mode : "mock",
      endpoint: typeof s.endpoint === "string" ? s.endpoint.trim() : "",
      model: typeof s.model === "string" ? s.model.trim() : "",
      theme: s.theme === "light" || s.theme === "dark" ? s.theme : "auto",
    },
    apiKey: typeof all.askoraApiKey === "string" ? all.askoraApiKey : "",
  };
}

function allowRequest() {
  const now = Date.now();
  RATE_LIMIT.hits = RATE_LIMIT.hits.filter((t) => now - t < RATE_LIMIT.windowMs);
  if (RATE_LIMIT.hits.length >= RATE_LIMIT.max) return false;
  RATE_LIMIT.hits.push(now);
  return true;
}

function endpointOrigin(url) {
  try {
    return new URL(url).origin + "/*";
  } catch (_e) {
    return null;
  }
}

async function hasEndpointAccess(url) {
  const origin = endpointOrigin(url);
  if (!origin) return false;
  try {
    return await chrome.permissions.contains({ origins: [origin] });
  } catch (_e) {
    return false;
  }
}

/* ------------------------------------------------------------------ */
/* AK_ASK — the single entry point for every reply                      */
/* ------------------------------------------------------------------ */

async function handleAsk(msg) {
  const question = typeof msg.question === "string" ? msg.question.trim() : "";
  const ctx = msg.context || {};
  const context = {
    kind: ctx.kind === "pdf" ? "pdf" : "page",
    title: typeof ctx.title === "string" && ctx.title ? ctx.title.slice(0, 300) : "this page",
    text: typeof ctx.text === "string" ? ctx.text.slice(0, 15000) : "",
  };
  if (!question) return { ok: false, error: "Empty question." };

  const { settings, apiKey } = await getConfig();

  // --- default: local mock engine (works offline, zero config) --------
  if (settings.mode === "mock") {
    const out = globalThis.AskoraMock.reply(question, context);
    return { ok: true, mode: "mock", text: out.text, sources: out.sources || [] };
  }

  // --- real backend ----------------------------------------------------
  if (!settings.endpoint) {
    return { ok: false, error: "No API endpoint configured — open Askora Settings and save one (or switch back to Mock mode)." };
  }
  const origin = endpointOrigin(settings.endpoint);
  if (!origin) {
    return { ok: false, error: "The configured API endpoint is not a valid URL." };
  }
  if (!(await hasEndpointAccess(settings.endpoint))) {
    return {
      ok: false,
      error: "Askora needs permission to call " + origin + " — open Settings and click Save to grant it.",
    };
  }
  if (!allowRequest()) {
    return { ok: false, error: "Rate limit reached (12 requests/minute) — wait a few seconds and try again." };
  }

  try {
    const text =
      settings.mode === "custom"
        ? await askCustomServer(settings, apiKey, question, context)
        : await askOpenAICompatible(settings, apiKey, question, context);
    if (!text) return { ok: false, error: "The API returned an empty response." };
    return {
      ok: true,
      mode: settings.mode,
      text,
      sources: [{ label: context.title, snippet: "" }],
    };
  } catch (e) {
    return { ok: false, error: friendlyError(e) };
  }
}

/** OpenAI-compatible /chat/completions (OpenAI, Groq, OpenRouter, Ollama…). */
async function askOpenAICompatible(settings, apiKey, question, context) {
  const system =
    "You are Askora, an assistant that answers questions about the web page or PDF " +
    "the user is currently viewing. Use ONLY the page content below; if the answer " +
    "is not present, say so honestly instead of guessing. Be concise, use markdown " +
    "sparingly, and answer in the language of the question.\n\n" +
    "PAGE TITLE: " +
    context.title +
    "\n\nPAGE CONTENT:\n" +
    (context.text || "(no text extracted)");

  const resp = await fetch(settings.endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + (apiKey || ""),
    },
    body: JSON.stringify({
      model: settings.model || "gpt-4o-mini",
      messages: [
        { role: "system", content: system },
        { role: "user", content: question },
      ],
      temperature: 0,
      stream: false,
    }),
  });
  if (!resp.ok) throw new HttpError(resp.status, await resp.text());
  const data = await resp.json();
  return (
    (data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) ||
    data.answer ||
    ""
  );
}

/**
 * Custom server mode — a tiny, backend-agnostic HTTP contract so any server
 * (RAG, proxy, LangChain, FastAPI, Express…) can serve Askora:
 *
 *   POST {endpoint}
 *   headers: Content-Type: application/json, X-API-Key: <key>
 *   body:    { question, context: { title, text }, messages? }
 *   expect:  { answer }   (also accepts { response } or OpenAI-style
 *            { choices: [{ message: { content } }] })
 */
async function askCustomServer(settings, apiKey, question, context) {
  const resp = await fetch(settings.endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-API-Key": apiKey || "",
    },
    body: JSON.stringify({ question, context: { title: context.title, text: context.text } }),
  });
  if (!resp.ok) throw new HttpError(resp.status, await resp.text());
  const data = await resp.json();
  return (
    data.answer ||
    data.response ||
    (data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) ||
    ""
  );
}

class HttpError extends Error {
  constructor(status, body) {
    super("HTTP " + status);
    this.status = status;
    this.body = typeof body === "string" ? body.slice(0, 300) : "";
  }
}

function friendlyError(e) {
  if (e instanceof HttpError) {
    if (e.status === 401 || e.status === 403) return "Authentication failed (" + e.status + ") — check your API key in Settings.";
    if (e.status === 404) return "Endpoint not found (404) — check the API URL in Settings.";
    if (e.status === 429) return "The provider rate-limited us (429) — wait a moment and retry.";
    if (e.status >= 500) return "The API server returned an error (" + e.status + ").";
    return "API error " + e.status + (e.body ? ": " + e.body : "");
  }
  if (e && (e.name === "TypeError" || /fetch|network|Failed to fetch/i.test(String(e.message)))) {
    return "Network error — are you online, and is the API URL reachable?";
  }
  return String((e && e.message) || e);
}

/* ------------------------------------------------------------------ */
/* messaging                                                           */
/* ------------------------------------------------------------------ */

chrome.runtime.onMessage.addListener((msg, sender, respond) => {
  if (!msg || typeof msg.type !== "string") return;
  // Only our own extension pages/content scripts may talk to this worker.
  if (sender.id !== chrome.runtime.id) return;

  if (msg.type === "AK_ASK") {
    handleAsk(msg).then(respond);
    return true; // async response
  }
  if (msg.type === "AK_GET_MODE") {
    getConfig().then((c) => respond({ ok: true, mode: c.settings.mode, model: c.settings.model }));
    return true;
  }
});

/* ------------------------------------------------------------------ */
/* context menus                                                       */
/* ------------------------------------------------------------------ */

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: "ak-ask-selection",
      title: "Ask Askora about selection",
      contexts: ["selection"],
    });
    chrome.contextMenus.create({
      id: "ak-summarize",
      title: "Summarize this page with Askora",
      contexts: ["page"],
    });
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (!tab || tab.id === undefined) return;
  const action = info.menuItemId === "ak-ask-selection" ? "selection" : "summarize";
  chrome.tabs
    .sendMessage(tab.id, { type: "AK_MENU", action, selection: info.selectionText || "" })
    .catch(() => {}); // content script not injected (chrome:// pages etc.)
});

/* ------------------------------------------------------------------ */
/* keyboard shortcut                                                   */
/* ------------------------------------------------------------------ */

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== "toggle-panel") return;
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab && tab.id !== undefined) {
      await chrome.tabs.sendMessage(tab.id, { type: "AK_TOGGLE" });
    }
  } catch (_e) {
    /* no content script on this page */
  }
});
