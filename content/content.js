/**
 * Askora content script — injects the floating chat panel into the page.
 *
 * - Extracts page text (or PDF text via lib/pdf-extract.js, same-origin fetch)
 * - Sends questions to the background worker (AK_ASK) which routes them to the
 *   mock engine or the configured AI backend — the API key never lands here
 * - Highlight-to-ask bubble, context-menu actions, keyboard shortcut,
 *   per-URL history, draggable panel, light/dark/auto theme
 *
 * Styles live in panel.css (all classes are `ak-`-prefixed to avoid clashes).
 */
(() => {
  if (window.__askoraInjected) return;
  window.__askoraInjected = true;

  /* ------------------------------------------------------------------ */
  /* helpers                                                             */
  /* ------------------------------------------------------------------ */
  const esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])
    );
  const fmt = (s) =>
    esc(s)
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/^&gt; (.+)$/gm, "<blockquote>$1</blockquote>")
      .replace(/\n/g, "<br>");
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const msgKey = () => "ak:msgs:" + location.href;
  const i18n = (name, subs) => {
    try {
      const s = chrome.i18n.getMessage(name, subs);
      return s || null;
    } catch (_e) {
      return null;
    }
  };

  const store = {
    get: (k) => chrome.storage.local.get(k).then((o) => o[k]),
    set: (o) => chrome.storage.local.set(o),
  };

  const state = {
    open: false,
    sending: false,
    messages: [],
    context: null,
    ctxPromise: null,
    settings: { mode: "mock", theme: "auto", model: "" },
  };

  /* ------------------------------------------------------------------ */
  /* DOM                                                                  */
  /* ------------------------------------------------------------------ */
  const ICON_CHAT =
    '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>';

  const fab = document.createElement("button");
  fab.id = "askora-fab";
  fab.className = "ak-fab";
  fab.title = "Chat with this document (Askora) — Alt+Shift+D";
  fab.innerHTML = ICON_CHAT;
  document.documentElement.appendChild(fab);

  const panel = document.createElement("div");
  panel.id = "askora-panel";
  panel.className = "ak-panel";
  panel.hidden = true;
  panel.innerHTML = `
    <div class="ak-head">
      <span class="ak-logo">${ICON_CHAT}</span>
      <div class="ak-head-text">
        <div class="ak-title">Askora</div>
        <div class="ak-sub" id="ak-sub">mock mode · answers from this page</div>
      </div>
      <button class="ak-icon-btn" data-act="settings" title="Settings">⚙</button>
      <button class="ak-icon-btn" data-act="clear" title="Clear conversation">🗑</button>
      <button class="ak-icon-btn" data-act="close" title="Close (Esc)">✕</button>
    </div>
    <div class="ak-chip" id="ak-chip">⏳ reading document…</div>
    <div class="ak-msgs" id="ak-msgs"></div>
    <div class="ak-typing" id="ak-typing" hidden>Askora is typing<span class="ak-dots"><i>.</i><i>.</i><i>.</i></span></div>
    <div class="ak-input-row">
      <textarea class="ak-input" id="ak-input" rows="1" placeholder="Ask about this document… (Enter to send)"></textarea>
      <button class="ak-send" id="ak-send" title="Send">➤</button>
    </div>`;
  document.documentElement.appendChild(panel);

  const subEl = panel.querySelector("#ak-sub");
  const msgsEl = panel.querySelector("#ak-msgs");
  const chipEl = panel.querySelector("#ak-chip");
  const typingEl = panel.querySelector("#ak-typing");
  const inputEl = panel.querySelector("#ak-input");

  // floating "✨ Ask Askora" bubble shown after text selection
  const selBubble = document.createElement("button");
  selBubble.className = "ak-sel-bubble";
  selBubble.hidden = true;
  selBubble.textContent = "✨ Ask Askora";
  selBubble.title = "Ask Askora about the selected text";
  document.documentElement.appendChild(selBubble);

  /* ------------------------------------------------------------------ */
  /* settings / theme                                                     */
  /* ------------------------------------------------------------------ */
  function applySettings() {
    return store.get("askoraSettings").then((s) => {
      state.settings = Object.assign({ mode: "mock", theme: "auto", model: "" }, s || {});
      panel.dataset.theme = state.settings.theme || "auto";
      subEl.textContent =
        state.settings.mode === "mock"
          ? "mock mode · answers from this page"
          : state.settings.mode === "custom"
            ? "AI mode · custom server"
            : "AI mode · " + (state.settings.model || "configured API");
    });
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.askoraSettings) applySettings();
  });

  /* ------------------------------------------------------------------ */
  /* document text extraction                                            */
  /* ------------------------------------------------------------------ */
  function isPdfPage() {
    return (
      document.contentType === "application/pdf" ||
      /\.pdf($|[?#])/i.test(location.href) ||
      !!document.querySelector('embed[type="application/pdf"], object[type="application/pdf"]')
    );
  }

  function extractPageText() {
    const root =
      document.querySelector("article, main, [role='main']") || document.body || document.documentElement;
    const parts = [];
    const seen = new Set();
    const nodes = root.querySelectorAll("h1, h2, h3, h4, p, li, blockquote, pre, td, figcaption");
    for (const n of nodes) {
      const t = (n.innerText || "").trim().replace(/\s+/g, " ");
      if (t.length < 20 || seen.has(t)) continue;
      seen.add(t);
      parts.push(t);
      if (parts.join("\n").length > 14000) break;
    }
    const title = document.title ? document.title + "\n\n" : "";
    return (title + parts.join("\n")).slice(0, 15000);
  }

  function updateChip() {
    const c = state.context;
    if (!c) return;
    if (c.error && !c.text) {
      chipEl.textContent = "⚠ could not read document text";
      chipEl.classList.add("ak-chip-warn");
      return;
    }
    const words = (c.text.match(/[a-z0-9]+/gi) || []).length;
    const icon = c.kind === "pdf" ? "📄" : "🌐";
    chipEl.textContent = `${icon} ${c.title.slice(0, 46)}${c.title.length > 46 ? "…" : ""} · ${words.toLocaleString()} words read`;
    chipEl.classList.remove("ak-chip-warn");
  }

  function collectContext() {
    if (state.context) return Promise.resolve(state.context);
    if (state.ctxPromise) return state.ctxPromise;
    chipEl.textContent = "⏳ reading document…";
    state.ctxPromise = (async () => {
      let ctx;
      try {
        if (isPdfPage()) {
          // Same-origin fetch → no host permission required.
          const fallbackTitle = decodeURIComponent(location.pathname.split("/").pop() || "PDF document");
          const title = document.title || fallbackTitle;
          try {
            const resp = await fetch(location.href, { credentials: "same-origin" });
            if (!resp.ok) throw new Error("HTTP " + resp.status);
            const bytes = await resp.arrayBuffer();
            const text =
              globalThis.AskoraPdf && (await globalThis.AskoraPdf.extract(bytes));
            if (text) {
              ctx = { kind: "pdf", title, text };
            } else {
              ctx = {
                kind: "pdf",
                title,
                text: "",
                error: "no extractable text (scanned or unsupported encoding)",
              };
            }
          } catch (e) {
            ctx = { kind: "pdf", title, text: "", error: String((e && e.message) || e) };
          }
        } else {
          ctx = { kind: "page", title: document.title || location.href, text: extractPageText() };
          if (ctx.text.length < 50) ctx.error = "page has little readable text";
        }
      } catch (e) {
        ctx = { kind: "page", title: document.title || location.href, text: "", error: String(e) };
      }
      state.context = ctx;
      updateChip();
      return ctx;
    })();
    return state.ctxPromise;
  }

  /* ------------------------------------------------------------------ */
  /* rendering                                                            */
  /* ------------------------------------------------------------------ */
  function render() {
    msgsEl.innerHTML = state.messages
      .map((m) => {
        const srcs = (m.sources || [])
          .filter((s) => s.snippet)
          .map(
            (s) =>
              `<span class="ak-src" title="${esc(s.snippet.slice(0, 300))}">📄 ${esc(s.label)}</span>`
          )
          .join("");
        return `<div class="ak-msg ak-${m.role}">
          <div class="ak-bubble">${fmt(m.text)}</div>
          ${srcs ? `<div class="ak-srcs">${srcs}</div>` : ""}
        </div>`;
      })
      .join("");
    msgsEl.scrollTop = msgsEl.scrollHeight;
  }

  let saveTimer = null;
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => store.set({ [msgKey()]: state.messages.slice(-100) }), 300);
  }

  function push(role, text, sources) {
    state.messages.push({ role, text, sources: sources || [], ts: Date.now() });
    render();
    save();
  }

  /* ------------------------------------------------------------------ */
  /* chat flow                                                            */
  /* ------------------------------------------------------------------ */
  async function send(override) {
    const text = String(override !== undefined ? override : inputEl.value).trim();
    if (!text || state.sending) return;
    inputEl.value = "";
    inputEl.style.height = "auto";
    push("user", text);

    state.sending = true;
    typingEl.hidden = false;
    msgsEl.scrollTop = msgsEl.scrollHeight;
    try {
      const ctx = await collectContext();
      const res = await chrome.runtime.sendMessage({
        type: "AK_ASK",
        question: text,
        context: {
          title: ctx.title,
          text: (ctx.text || "").slice(0, 15000),
          url: location.href,
          kind: ctx.kind,
        },
      });
      if (res && res.ok) {
        if (res.mode === "mock") await sleep(350 + Math.random() * 550); // simulate latency
        push("assistant", res.text, res.sources);
      } else {
        push("assistant", "⚠ " + ((res && res.error) || "Unknown error from the background worker."));
      }
    } catch (e) {
      push("assistant", "⚠ Could not reach the Askora background worker: " + ((e && e.message) || e));
    } finally {
      typingEl.hidden = true;
      state.sending = false;
      inputEl.focus();
      msgsEl.scrollTop = msgsEl.scrollHeight;
    }
  }

  function welcome() {
    const kind = isPdfPage() ? "PDF" : "page";
    const mode = state.settings.mode || "mock";
    const tail =
      mode === "mock"
        ? 'Try **“summarize this document”**.'
        : mode === "custom"
          ? "My answers come from your **custom server**."
          : "My answers come from your configured API (" + (state.settings.model || "see Settings") + ").";
    push(
      "assistant",
      `Hi! I'm **Askora** — ask me anything about this ${kind} and I'll answer right here, without you leaving the tab.\n\n${tail}`
    );
  }

  function setOpen(v) {
    state.open = v;
    panel.hidden = !v;
    fab.classList.toggle("ak-open", v);
    if (v) {
      collectContext();
      if (!state.messages.length) welcome();
      render();
      inputEl.focus();
    }
  }

  /* ------------------------------------------------------------------ */
  /* events                                                               */
  /* ------------------------------------------------------------------ */
  fab.addEventListener("click", () => setOpen(!state.open));

  panel.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-act]");
    if (!btn) return;
    const act = btn.dataset.act;
    if (act === "close") setOpen(false);
    else if (act === "settings") chrome.runtime.openOptionsPage().catch(() => {});
    else if (act === "clear") {
      state.messages = [];
      render();
      store.set({ [msgKey()]: [] });
      welcome();
    }
  });

  panel.querySelector("#ak-send").addEventListener("click", () => send());

  inputEl.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  });
  inputEl.addEventListener("input", () => {
    inputEl.style.height = "auto";
    inputEl.style.height = Math.min(inputEl.scrollHeight, 120) + "px";
  });

  document.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "Escape" && state.open && document.activeElement !== inputEl) setOpen(false);
    },
    true
  );

  /* ------------------------------------------------------------------ */
  /* highlight-to-ask                                                     */
  /* ------------------------------------------------------------------ */
  let selectedText = "";
  let hideTimer = null;

  function hideSelBubble() {
    selBubble.hidden = true;
  }

  document.addEventListener(
    "mouseup",
    (e) => {
      if (e.target === selBubble) return;
      clearTimeout(hideTimer);
      hideTimer = setTimeout(() => {
        try {
          const sel = window.getSelection();
          if (!sel || sel.isCollapsed || !sel.rangeCount) return hideSelBubble();
          const anchor = sel.anchorNode;
          if (anchor && panel.contains(anchor)) return hideSelBubble();
          const text = sel.toString().trim().replace(/\s+/g, " ");
          if (text.length < 3 || text.length > 4000) return hideSelBubble();
          const rect = sel.getRangeAt(0).getBoundingClientRect();
          if (!rect.width && !rect.height) return hideSelBubble();
          selectedText = text;
          selBubble.hidden = false;
          const x = Math.min(Math.max(rect.left + rect.width / 2, 80), window.innerWidth - 80);
          const y = Math.max(rect.top - 10, 38);
          selBubble.style.left = x + "px";
          selBubble.style.top = y + "px";
        } catch (_e) {
          hideSelBubble();
        }
      }, 120);
    },
    true
  );

  // keep the text selection alive when the bubble is pressed
  selBubble.addEventListener("mousedown", (e) => e.preventDefault());
  selBubble.addEventListener("click", () => {
    hideSelBubble();
    setOpen(true);
    inputEl.value = `“${selectedText}” — `;
    inputEl.focus();
    inputEl.setSelectionRange(inputEl.value.length, inputEl.value.length);
  });
  document.addEventListener("mousedown", (e) => {
    if (e.target !== selBubble) hideSelBubble();
  });

  /* ------------------------------------------------------------------ */
  /* messages from background (popup, context menu, keyboard shortcut)    */
  /* ------------------------------------------------------------------ */
  chrome.runtime.onMessage.addListener((m, _sender, respond) => {
    if (!m || typeof m.type !== "string") return;
    if (m.type === "AK_TOGGLE") {
      setOpen(!state.open);
      respond({ ok: true });
    } else if (m.type === "AK_OPEN") {
      setOpen(true);
      respond({ ok: true });
    } else if (m.type === "AK_CLEAR") {
      state.messages = [];
      store.set({ [msgKey()]: [] });
      if (state.open) welcome();
      respond({ ok: true });
    } else if (m.type === "AK_STATUS") {
      respond({ ok: true, open: state.open, url: location.href, mode: state.settings.mode });
    } else if (m.type === "AK_MENU") {
      setOpen(true);
      if (m.action === "selection" && m.selection) {
        const sel = String(m.selection).replace(/\s+/g, " ").slice(0, 2000);
        send(`Explain this selected text: "${sel}"`);
      } else if (m.action === "summarize") {
        send("summarize this document");
      }
      respond({ ok: true });
    }
  });

  /* ------------------------------------------------------------------ */
  /* drag the panel by its header                                         */
  /* ------------------------------------------------------------------ */
  (function initDrag() {
    const head = panel.querySelector(".ak-head");
    let dragging = false, sx = 0, sy = 0, ox = 0, oy = 0;

    head.addEventListener("pointerdown", (e) => {
      if (e.target.closest("button")) return;
      const r = panel.getBoundingClientRect();
      dragging = true;
      sx = e.clientX;
      sy = e.clientY;
      ox = r.left;
      oy = r.top;
      panel.classList.add("ak-dragging");
      head.setPointerCapture(e.pointerId);
    });
    head.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      const x = Math.min(Math.max(0, ox + e.clientX - sx), window.innerWidth - 80);
      const y = Math.min(Math.max(0, oy + e.clientY - sy), window.innerHeight - 48);
      panel.style.left = x + "px";
      panel.style.top = y + "px";
      panel.style.right = "auto";
      panel.style.bottom = "auto";
    });
    head.addEventListener("pointerup", () => {
      if (!dragging) return;
      dragging = false;
      panel.classList.remove("ak-dragging");
      store.set({ "ak:pos": { left: panel.style.left, top: panel.style.top } });
    });
  })();

  /* ------------------------------------------------------------------ */
  /* init                                                                 */
  /* ------------------------------------------------------------------ */
  applySettings();
  store.get(msgKey()).then((saved) => {
    if (Array.isArray(saved) && saved.length) {
      state.messages = saved;
      render();
    }
  });
  store.get("ak:pos").then((pos) => {
    if (pos && pos.left) {
      panel.style.left = pos.left;
      panel.style.top = pos.top;
      panel.style.right = "auto";
      panel.style.bottom = "auto";
    }
  });
})();
