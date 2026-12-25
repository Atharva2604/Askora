/**
 * Askora mock reply engine — used when the extension runs in "Mock" mode
 * (no API configured). Loaded BOTH in the content script context (tests) and
 * in the background service worker via importScripts(), so it must only touch
 * `globalThis` — no `window`, no `document`.
 *
 * Answers use only the text extracted from the current document/page.
 * The shape of the return value is the contract with the UI:
 *
 *   { text: string, sources?: [{ label: string, snippet: string }] }
 */
globalThis.AskoraMock = (function () {
  const STOP = new Set(
    ("a an the of to in on for and or is are was were be been do does did " +
      "what which who whom whose when where why how this that it its with as " +
      "at by from not no i you we they he she them us my your our their can " +
      "could would should will shall may might have has had about into over " +
      "then than there here if or but so").split(" ")
  );

  const words = (s) => String(s).toLowerCase().match(/[a-z0-9]+/g) || [];

  function sentences(text) {
    return String(text)
      .split(/(?<=[.!?])\s+|\n+/)
      .map((s) => s.trim().replace(/\s+/g, " "))
      .filter((s) => s.length > 30 && s.length < 400);
  }

  function hasContext(ctx) {
    return !!(ctx && ctx.text && ctx.text.length > 50);
  }

  function stats(ctx) {
    const w = words(ctx.text).length;
    const chars = ctx.text.length;
    const s = sentences(ctx.text).length || Math.max(1, Math.round(w / 20));
    return { w, chars, s };
  }

  function reply(question, ctx) {
    const q = String(question || "").trim();
    const title = (ctx && ctx.title) || "this page";
    const readable = hasContext(ctx);
    const low = q.toLowerCase();
    const sources = readable ? [{ label: title, snippet: "" }] : [];

    // --- no extracted text at all -------------------------------------
    if (!readable) {
      const why = ctx && ctx.error ? ctx.error : "no readable text found";
      return {
        text:
          "I couldn't read any text from this document (" +
          why +
          ").\n\nI'm running in **demo mode**, so I can only answer from text I extract on this page. Try a normal web page or an unencrypted PDF.",
        sources: [],
      };
    }

    // --- greetings ------------------------------------------------------
    if (/^(hi|hello|hey|yo|hola|salam|good (morning|afternoon|evening))\b/.test(low)) {
      return {
        text:
          "Hello! 👋 I'm **Askora**. I can answer questions about *" +
          title +
          "* right here in your tab — no switching windows.\n\nTry: **“summarize this document”** or ask me something it mentions.",
        sources,
      };
    }

    // --- thanks ---------------------------------------------------------
    if (/^(thanks|thank you|thx|ty)\b/.test(low)) {
      return { text: "You're welcome! Anything else about *" + title + "*?", sources };
    }

    // --- summary / overview --------------------------------------------
    if (/\b(summar\w*|overview|tldr|too long|key (points|ideas|takeaways)|main (points|ideas)|what('?s| is) (this|it) about|conclusion)\b/.test(low)) {
      const st = stats(ctx);
      const lead = sentences(ctx.text).slice(0, 4);
      const bullets = lead.map((s) => "• " + (s.length > 200 ? s.slice(0, 197) + "…" : s)).join("\n");
      return {
        text:
          "**Summary of " +
          title +
          "** (≈" +
          st.w +
          " words, " +
          st.s +
          " sentences):\n\n" +
          (bullets || "• " + ctx.text.slice(0, 400)) +
          "\n\n_(Demo summary = leading sentences. Configure an API key in Settings for real AI summaries.)_",
        sources,
      };
    }

    // --- stats ----------------------------------------------------------
    if (/^(how (many|long) (words|characters|sentences|pages)|word count|what('?s| is) the (length|size))/.test(low)) {
      const st = stats(ctx);
      return {
        text:
          "*" +
          title +
          "* has about **" +
          st.w +
          " words** (" +
          st.chars +
          " characters) across ~" +
          st.s +
          " sentences." +
          (ctx.kind === "pdf" ? "\n\n_(Page count isn't available in demo mode.)_" : ""),
        sources,
      };
    }

    // --- keyword search over the document -------------------------------
    const qTokens = words(q).filter((t) => t.length > 2 && !STOP.has(t));
    if (qTokens.length) {
      const sents = sentences(ctx.text);
      let best = null;
      let bestScore = 0;
      for (const s of sents) {
        const lowS = s.toLowerCase();
        let score = 0;
        for (const t of qTokens) {
          if (lowS.includes(t)) score += lowS.split(t).length - 1; // occurrences
        }
        if (score > bestScore) {
          bestScore = score;
          best = s;
        }
      }
      if (best && bestScore > 0) {
        const quote = best.length > 400 ? best.slice(0, 397) + "…" : best;
        return {
          text: "According to **" + title + "**:\n\n> " + quote,
          sources: [{ label: title, snippet: quote }],
        };
      }
    }

    // --- fallback --------------------------------------------------------
    return {
      text:
        "I couldn't find that in *" +
        title +
        "*.\n\nI'm in **demo mode**, so I only answer from the text I extracted from this document. Try:\n• **“summarize this document”**\n• **“how many words”**\n• a question containing words that actually appear in it.",
      sources: [],
    };
  }

  return { reply };
})();
