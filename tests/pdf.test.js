/**
 * Unit tests for the dependency-free PDF extractor.
 * Run: node tests/pdf.test.js
 */
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

let failures = 0;
function check(name, cond, detail) {
  if (cond) {
    console.log("  ok  " + name);
  } else {
    failures++;
    console.error("FAIL  " + name + (detail ? " — " + detail : ""));
  }
}

eval(fs.readFileSync(path.join(__dirname, "..", "lib", "pdf-extract.js"), "utf8"));
const extract = globalThis.AskoraPdf.extract;

/** Build a minimal PDF-like file around a content stream. */
function fakePdf(contentStream, { flate = true } = {}) {
  const data = flate ? zlib.deflateSync(Buffer.from(contentStream, "latin1")) : Buffer.from(contentStream, "latin1");
  const filter = flate ? " /Filter /FlateDecode" : "";
  return Buffer.concat([
    Buffer.from("%PDF-1.4\n1 0 obj\n<< /Length " + data.length + filter + " >>\nstream\n", "latin1"),
    data,
    Buffer.from("\nendstream\nendobj\n", "latin1"),
  ]);
}

(async () => {
  console.log("pdf-extract tests");

  // 1. FlateDecode stream with Tj and TJ operators (trailing newline before endstream, like real PDFs)
  const content =
    "BT /F1 12 Tf 72 720 Td (Hello from PDF) Tj ET " +
    "BT [(Hel) -200 (lo) 10 ( again)] TJ ET";
  const out1 = await extract(fakePdf(content));
  check("flate + Tj/TJ extraction", out1.includes("Hello from PDF") && out1.includes("Hello again"), JSON.stringify(out1));

  // 2. Uncompressed stream
  const out2 = await extract(fakePdf("BT (Plain text stream) Tj ET", { flate: false }));
  check("uncompressed stream extraction", out2.includes("Plain text stream"), JSON.stringify(out2));

  // 3. Escapes: octal + escaped parens
  const out3 = await extract(fakePdf("BT (line\\101\\102 \\(quoted\\)) Tj ET", { flate: false }));
  check("octal + paren escapes", out3.includes("lineAB (quoted)"), JSON.stringify(out3));

  // 4. Hex string (UTF-16BE-ish payload)
  const out4 = await extract(fakePdf("BT <00480065006C006C006F> Tj ET", { flate: false }));
  check("hex UTF-16BE string", out4.includes("Hello"), JSON.stringify(out4));

  // 5. No text operators → empty, no crash
  const out5 = await extract(fakePdf("q 0 0 1 0 0 cm /Im0 Do Q", { flate: false }));
  check("image-only stream yields empty", out5 === "", JSON.stringify(out5));

  // 6. Accepts both ArrayBuffer and Uint8Array
  const pdf = fakePdf("BT (Buffer input) Tj ET", { flate: false });
  const out6 = await extract(new Uint8Array(pdf).buffer);
  check("ArrayBuffer input accepted", out6.includes("Buffer input"), JSON.stringify(out6));

  if (failures) {
    console.error(`\n${failures} test(s) failed`);
    process.exit(1);
  }
  console.log("\nall pdf-extract tests passed");
})();
