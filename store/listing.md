# Chrome Web Store / Edge Add-ons — Listing Package

Copy-paste assets for the developer dashboard. Keep the privacy policy hosted
somewhere public: GitHub Pages on this repo serves `docs/index.html` automatically
(enable it in Settings → Pages → Source: **main / docs**) at
`https://<username>.github.io/<repo>/`.

---

## Store listing fields

**Name** (max 45 chars):
```
Askora — Chat with any page or PDF
```

**Summary / short description** (max 132 chars):
```
Chat with any webpage or PDF without leaving the tab. Floating panel, highlight-to-ask, citations.
```

**Category:** Productivity
**Language:** English

**Detailed description:**

```
Stop copy-pasting page text into a chatbot in another tab. Askora puts the
assistant directly on top of whatever you're reading — a floating, draggable
panel that works on any website and any PDF opened in Chrome, Brave or Edge.

HOW IT WORKS
1. Open any webpage or PDF
2. Click the purple bubble (or press Alt+Shift+D)
3. Ask questions — answers appear over the document, tab never changes

FEATURES
• Works on ANY page — articles, docs, dashboards, SPAs — and on PDFs opened in
  the built-in viewer (text extraction runs locally, zero external libraries)
• Highlight any text → "✨ Ask Askora" bubble appears → one click to ask about it
• Right-click menu: "Ask Askora about selection" / "Summarize this page"
• Keyboard shortcut Alt+Shift+D (rebindable)
• Source chips show which document an answer came from
• Conversation history saved per page, right in your browser
• Light / dark / auto theme
• Draggable panel that remembers its position

YOUR AI, YOUR CHOICE
• Mock mode (default): local rule-based replies, works offline, no key needed
• OpenAI-compatible: bring your own key — OpenAI, Groq, OpenRouter, Ollama…
• Custom server: point it at any HTTP endpoint of your own for
  document-grounded answers (tiny {question, context} → {answer} contract)

PRIVACY FIRST
No developer backend, no analytics, no tracking. Page text is sent only to the
API endpoint YOU configure, and only when you ask. Your key stays in your
browser. Full details in the Privacy Policy link below.

OPEN SOURCE
Source code and CI pipeline available on GitHub.
```

---

## Permission justifications (review form)

| Requested | Justification |
|---|---|
| `storage` | Stores the user's settings, API key and conversation history locally in the browser. No data is sent to the developer. |
| `contextMenus` | Adds two right-click actions ("Ask Askora about selection", "Summarize this page") that open the chat panel. |
| Site access: `http://*/*`, `https://*/*`, `file:///*` | **Core functionality:** the extension reads the text of the page or PDF the user is viewing so it can answer questions about it. Content is processed only when the user asks a question. |
| Optional host access (runtime-requested) | Requested only for the exact API domain the user enters in Settings, and only after the user clicks Save. Needed to call the user's own chosen AI API. |

Single purpose statement:
```
Display an overlay chat panel that answers questions about the content of the
current webpage or PDF.
```

---

## Screenshots checklist (required: 1280×800 or 640×400, ≤5 MB each)

1. **Hero** — a long article open with the Askora panel answering a question
2. **PDF** — a PDF in Chrome's viewer with the panel summarizing it
3. **Highlight-to-ask** — selected text with the "✨ Ask Askora" bubble visible
4. **Settings page** — the three answer-engine modes
5. **Dark mode** — panel in dark theme on a dark site
6. **Context menu** — right-click showing "Ask Askora about selection"

Capture with a clean browser profile, dark or light OS theme matching shot 5.

---

## Review notes

- The extension requests **no** blanket host permissions at install time; the
  optional API-domain permission is requested only from the Settings page on an
  explicit user gesture.
- Include test instructions: *"Open any article or PDF, click the purple bubble,
  ask 'summarize this document'. For API testing use Mock mode (default)."*
- First submission review typically takes 1–3 days (up to a week).

---

## Edge Add-ons

Same zip works unchanged (Chromium ≥ 104). Publish at
https://partner.microsoft.com/microsoftedge — Edge review is usually faster and
free (no $5 fee).
