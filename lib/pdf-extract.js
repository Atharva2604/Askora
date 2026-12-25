/**
 * Askora — dependency-free PDF text extraction.
 *
 * Runs inside the content script (same-origin fetch of the PDF URL), so no
 * host permissions are needed for reading PDFs. Pure functions only:
 * no DOM, no extension APIs — also loadable from Node for tests.
 *
 * Strategy: scan the raw bytes for `stream … endstream` regions, inflate
 * FlateDecode streams with DecompressionStream, then collect string literals
 * that are flushed by text-showing operators (Tj / TJ / ' / ").
 */
globalThis.AskoraPdf = (function () {
  const MAX_CHARS = 40000;

  /** @param {ArrayBuffer|Uint8Array} input @returns {Promise<string>} */
  async function extract(input) {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    const raw = latin1(bytes);

    const chunks = [];
    let pos = 0;
    let total = 0;

    while (total < MAX_CHARS) {
      const s = raw.indexOf("stream", pos);
      if (s === -1) break;
      let start = s + 6;
      if (raw[start] === "\r") start++;
      if (raw[start] === "\n") start++;
      const end = raw.indexOf("endstream", start);
      if (end === -1) break;
      pos = end + 9;

      const dict = raw.slice(Math.max(0, s - 600), s);
      let text = null;
      if (/\/FlateDecode/.test(dict)) {
        text = await inflate(bytes.subarray(start, end));
      } else if (!/\/(Filter|DCTDecode|JPXDecode|CCITTFaxDecode)/.test(dict)) {
        text = latin1(bytes.subarray(start, end));
      }
      if (text) {
        const t = extractStrings(text);
        if (t) {
          chunks.push(t);
          total += t.length;
        }
      }
    }

    return chunks
      .join("\n")
      .replace(/[ \t]+/g, " ")
      .replace(/\n{3,}/g, "\n\n")
      .trim()
      .slice(0, MAX_CHARS);
  }

  function latin1(bytes) {
    let s = "";
    const STEP = 0x8000;
    for (let i = 0; i < bytes.length; i += STEP) {
      s += String.fromCharCode.apply(null, bytes.subarray(i, i + STEP));
    }
    return s;
  }

  /** Try zlib-wrapped, then raw deflate; also try trimming trailing EOL bytes. */
  async function inflate(bytes) {
    const variants = [bytes];
    let end = bytes.length;
    while (end > 0 && (bytes[end - 1] === 0x0a || bytes[end - 1] === 0x0d || bytes[end - 1] === 0x20)) end--;
    if (end !== bytes.length && end > 0) variants.push(bytes.subarray(0, end));

    for (const format of ["deflate", "deflate-raw"]) {
      for (const variant of variants) {
        try {
          const stream = new Blob([variant]).stream().pipeThrough(new DecompressionStream(format));
          const buf = await new Response(stream).arrayBuffer();
          if (buf.byteLength > 0) return latin1(new Uint8Array(buf));
        } catch (_e) {
          /* try next variant */
        }
      }
    }
    return null;
  }

  /**
   * Walk a content stream collecting string literals; flush them whenever a
   * text-showing operator (Tj, TJ, ', ") or a text-positioning operator appears.
   */
  function extractStrings(src) {
    const re = /\(((?:\\[\s\S]|[^\\()])*)\)|<([0-9A-Fa-f\s]+)>|(Tj|TJ|'|"|T\*|Td|TD|ET|BT)/g;
    let m;
    const buf = [];
    let out = "";

    const flush = (nl) => {
      if (!buf.length) return;
      out += buf.join("") + (nl ? "\n" : " ");
      buf.length = 0;
    };

    while ((m = re.exec(src))) {
      if (m[1] !== undefined) buf.push(unescapePdf(m[1]));
      else if (m[2] !== undefined) buf.push(hexToStr(m[2]));
      else {
        const op = m[3];
        if (op === "Tj" || op === "'" || op === '"') flush(false);
        else if (op === "T*" || op === "Td" || op === "TD" || op === "ET") flush(true);
        // BT just starts a text object — nothing to flush
      }
    }
    flush(false);
    return out;
  }

  function unescapePdf(s) {
    return s.replace(/\\(\d{1,3})|\\([nrtbf()\\])|\\(?:\r\n|\r|\n)/g, (m, oct, esc) => {
      if (oct !== undefined) return String.fromCharCode(parseInt(oct, 8));
      if (esc !== undefined) {
        return { n: "\n", r: "\r", t: "\t", b: "\b", f: "\f", "(": "(", ")": ")", "\\": "\\" }[esc];
      }
      return ""; // line continuation
    });
  }

  function hexToStr(hex) {
    const clean = hex.replace(/\s+/g, "");
    const bytes = [];
    for (let i = 0; i < clean.length; i += 2) {
      const pair = clean.substr(i, 2);
      bytes.push(parseInt(pair.length === 2 ? pair : pair + "0", 16));
    }
    // Heuristic: UTF-16BE strings have a 0x00 in most even positions.
    const evenZeros = bytes.filter((b, i) => i % 2 === 0 && b === 0).length;
    if (bytes.length >= 4 && bytes.length % 2 === 0 && evenZeros / (bytes.length / 2) > 0.6) {
      let s = "";
      for (let i = 0; i < bytes.length; i += 2) s += String.fromCharCode((bytes[i] << 8) | bytes[i + 1]);
      return s;
    }
    return bytes.map((b) => String.fromCharCode(b)).join("");
  }

  return { extract };
})();
