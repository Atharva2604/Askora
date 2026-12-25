# Askora — Chat with any page or PDF

A production-ready **Chrome/Edge (Manifest V3) extension** that adds a floating,
draggable chat panel to *any* webpage or PDF — so you can ask questions **without
switching tabs**. Ships with three answer engines, a hardened permission model,
i18n, CI, and a store-ready package.

> **Positioning:** open-source entry in the "chat with this tab" category
> (Sider, SideAI, Askee, PageTalk) with two differentiators: a floating overlay
> instead of the Side Panel, and a pluggable backend layer — from a fully local
> mock engine up to any self-hosted RAG server.

## Features

- 💬 Floating bubble → draggable chat panel overlaid on the document (Esc closes)
- 🌐 Works on **any http/https page** — extracts title + article text
- 📄 Works on **Chrome's built-in PDF viewer** — dependency-free text extraction
  (`lib/pdf-extract.js`: FlateDecode inflate + Tj/TJ string parsing), fetched
  **same-origin so no host permission is needed for PDFs**
- ✨ **Highlight-to-ask** — select text, the "Ask Askora" bubble appears
- 🖱️ **Right-click menu** — *Ask Askora about selection* / *Summarize this page*
- ⌨️ **Keyboard shortcut** `Alt+Shift+D` (rebindable at `chrome://extensions/shortcuts`)
- 🧠 **Three answer engines** (Settings page):
  1. **Mock** — local rule-based engine, offline, zero config (default)
  2. **OpenAI-compatible API** — OpenAI, Groq, OpenRouter, Ollama… bring your own key
  3. **Custom server** — any HTTP endpoint speaking a 2-line contract
     (`POST {question, context}` → `{answer}`) for self-hosted RAG backends
- 🎨 Light / dark / **auto** theme · 📎 source chips · 💾 per-URL history
- 🔒 API key held only in the background worker; endpoint access granted via
  **optional host permission on an explicit user gesture** (nothing broad at install)
- 🌍 i18n-ready (`_locales/en`, `default_locale`) · rate limiting (12 req/min) ·
  friendly error mapping (401/404/429/offline)

## Install for development

1. `chrome://extensions` → **Developer mode** → **Load unpacked** → this folder
2. Open any PDF or website → click the emerald bubble
3. For local `file://` PDFs: enable **"Allow access to file URLs"**
4. Configure a real backend under **⚙ Settings** (or keep Mock mode)

## Project layout

```
askora-extension/
├── manifest.json            ← MV3: trimmed perms, commands, options, i18n, min Chrome 104
├── background.js            ← AK_* router, API calls + rate limit, context menus, shortcut
├── lib/pdf-extract.js       ← dependency-free PDF text extraction (pure, testable)
├── content/
│   ├── content.js           ← panel UI, highlight-to-ask, chat flow, drag, persistence, theme
│   ├── panel.css            ← ak- prefixed styles + CSS-variable theming
│   └── mock-engine.js       ← local rule-based engine (globalThis, runs in worker too)
├── options/                 ← settings page (engine, endpoint, key, model, theme, test)
├── popup/                   ← toolbar popup (open/clear/settings, mode display)
├── _locales/en/messages.json
├── tests/                   ← engine.test.js + pdf.test.js + manifest.test.js (pure Node)
├── .github/workflows/ci.yml ← lint → test → build zip → release on v* tag
├── scripts/build.ps1        ← local store-package builder → dist/*.zip
├── store/                   ← listing copy, permission justifications, privacy policy
└── make_icons.py            ← regenerates icons/ (no PIL required)
```

## Architecture

```
content script                     background service worker
──────────────                     ────────────────────────
page text / PDF bytes              AK_ASK {question, context}
  │ (same-origin fetch + lib/pdf)    ├─ mode=mock    → local rule-based engine
  ├────────── AK_ASK ───────────────►├─ mode=openai  → POST {endpoint} Bearer key
  │◄──────── {text, sources} ───────┤└─ mode=custom  → POST {endpoint} X-API-Key
  └─ render bubble + source chips    (rate-limited, permission-checked,
                                      API key never leaves the worker)
```

**Custom-server contract** (the whole integration):

```http
POST your-endpoint
X-API-Key: <key>
{ "question": "…", "context": { "title": "…", "text": "…" } }
→ { "answer": "…" }          // { response } or OpenAI-style choices also accepted
```

## Tests & CI

```powershell
node tests/engine.test.js     # 10 mock-engine intent tests
node tests/pdf.test.js        # 6 PDF-extraction tests (flate/plain/escapes/hex)
node tests/manifest.test.js   # manifest refs + i18n key coverage
```

GitHub Actions runs syntax checks → JSON validation → all three test suites →
builds the store zip (uploaded as an artifact) and, on every `v*` tag, publishes
a **GitHub Release with the upload-ready zip**.

## Publishing

**Chrome Web Store** ($5 one-time developer fee):
1. `powershell -File scripts/build.ps1` → `dist/askora-extension-v1.0.0.zip`
2. Pay the fee at https://chrome.google.com/webstore/devconsole
3. New item → upload zip → paste fields from **`store/listing.md`**
   (name, descriptions, screenshots checklist, permission justifications)
4. Link the hosted privacy policy: enable GitHub Pages (Settings → Pages →
   Source: **main / docs**) — the policy is the page at the site root
   `https://<username>.github.io/<repo>/`
5. Submit — review typically 1–3 days

**Microsoft Edge Add-ons** (free): same zip → https://partner.microsoft.com/microsoftedge

**GitHub:** push to `main`, tag `v1.0.1` → CI builds + releases automatically.

## Security & privacy highlights (interview talking points)

- **Least privilege:** only `storage` + `contextMenus` at install; no blanket
  `host_permissions` — the API domain is an *optional* permission granted from
  Settings inside a user gesture (`chrome.permissions.request`)
- **Secret isolation:** API key lives in `chrome.storage.local`, read only by the
  service worker; content scripts and the page never see it
- **Input validation:** message router rejects anything where `sender.id !== chrome.runtime.id`
- **No remote code:** MV3 CSP (`script-src 'self'`) — everything ships in the package
- **Rate limiting:** 12 requests/minute in-worker; 401/404/429/network errors mapped
  to actionable messages
- **Privacy:** no developer backend, no analytics; page text goes only to the
  endpoint the user configured

## Resume bullets (pick your flavor)

- *Built a production-ready Chrome/Edge MV3 extension (floating AI chat panel for
  any webpage/PDF) with a hardened permission model: zero broad host permissions,
  optional per-origin grants, secret isolation in a service worker, rate limiting*
- *Wrote a dependency-free PDF text extractor (zlib inflate + content-stream
  string parsing) that runs same-origin in the content script — no pdf.js*
- *Designed a pluggable answer-engine layer (local mock / OpenAI-compatible /
  custom HTTP backend) behind a single message contract, with unit tests and a
  GitHub Actions pipeline that lints, tests and publishes store packages on tag*

## Regenerate icons

```bash
python make_icons.py
```

## Known limitations

- PDF extraction is a lightweight parser: scanned/image PDFs and exotic
  encodings yield no text (the chip shows a warning instead)
- Google Docs/Sheets render text partially accessibly — extraction may be incomplete
- `chrome://` pages and the Web Store block content scripts (popup says so)
- Content strings are English-only for now; manifest/popup are wired for
  additional locales in `_locales/`
