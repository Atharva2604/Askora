# Askora — Privacy Policy

**Last updated:** 2026-07-04

Askora is a browser extension that lets you chat with the webpage or PDF you are
currently viewing, without leaving the tab.

## What we (the developer) collect

**Nothing.** Askora has no backend of its own, no analytics, no accounts, and no
tracking. The developer cannot see your browsing history, page content, questions,
or API keys.

## What happens on your device

- **Page text** is extracted locally in your browser (article/main text for web
  pages; text inside the PDF file for PDFs).
- **Conversations and settings** are stored locally in your browser
  (`chrome.storage.local`) and can be deleted at any time from
  *Settings → Clear all local data*.
- **Your API key** (if you configure one) is stored locally in your browser and is
  sent **only** to the API endpoint **you** entered in Settings.

## What is sent where

| Data | Destination | When |
|---|---|---|
| Page text + your question | The API endpoint **you configured** in Settings (e.g. OpenAI, Groq, your own server) | Only when you ask a question |
| Nothing | Anywhere | In default **Mock mode** — all replies are generated locally, offline |

Askora does not transmit any data to the developer or to any third party other
than the endpoint you explicitly configure.

## Permissions explained

- **storage** — saves your settings, API key and conversation history locally.
- **contextMenus** — adds the right-click items “Ask Askora about selection” and
  “Summarize this page”.
- **Site access (http/https/file)** — required to read the text of the page or PDF
  you ask about; this is the core function of the extension.
- **Optional host access** — requested **only** for the exact API domain you enter
  in Settings, and only when you click Save.

## Children's privacy

Askora is not directed at children under 13 and collects no personal information.

## Changes

Any changes to this policy will be published with the extension update listing.

## Contact

Questions? Open an issue at the project's GitHub repository.
