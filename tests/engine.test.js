/**
 * Unit tests for the mock reply engine (no browser needed).
 * Run: node tests/engine.test.js
 */
const fs = require("fs");
const path = require("path");

let failures = 0;
function check(name, cond, detail) {
  if (cond) {
    console.log("  ok  " + name);
  } else {
    failures++;
    console.error("FAIL  " + name + (detail ? " — " + detail : ""));
  }
}

// engine attaches to globalThis, so plain require/eval works in Node
eval(fs.readFileSync(path.join(__dirname, "..", "content", "mock-engine.js"), "utf8"));
const reply = globalThis.AskoraMock.reply;

const ctx = {
  kind: "page",
  title: "Test Doc",
  text:
    "The quick brown fox jumps over the lazy dog. " +
    "Machine learning models require large amounts of labeled data for training. " +
    "The annual revenue of the company grew by 15 percent last year. " +
    "Lorem ipsum dolor sit amet, consectetur adipiscing elit. ".repeat(10),
};

console.log("mock-engine tests");

const greet = reply("hello there", ctx);
check("greeting intent", /Askora/.test(greet.text) && greet.sources.length === 1);

const summary = reply("summarize this document", ctx);
check("summary intent", summary.text.includes("**Summary of Test Doc**"), summary.text.slice(0, 60));
check("summary has bullets", summary.text.includes("•"));

const stats = reply("how many words does this have", ctx);
const expectedWords = (ctx.text.match(/[a-z0-9]+/gi) || []).length;
check("stats intent", stats.text.includes(`**${expectedWords} words**`), stats.text);

const ask = reply("what is machine learning data", ctx);
check("keyword search quotes source", ask.text.includes("According to **Test Doc**"));
check("keyword search has snippet", ask.sources[0].snippet.length > 0);

const miss = reply("zzz unknown topic", ctx);
check("honest fallback", miss.text.includes("I couldn't find that"));

const noCtx = reply("hi", { kind: "pdf", title: "x.pdf", text: "" });
check("no-context handling", noCtx.text.includes("couldn't read any text") && noCtx.sources.length === 0);

const thanks = reply("thanks!", ctx);
check("thanks intent", thanks.text.includes("welcome"));

const injection = reply("<script>alert(1)</script>", ctx);
check("raw input does not crash", typeof injection.text === "string" && injection.text.length > 0);

if (failures) {
  console.error(`\n${failures} test(s) failed`);
  process.exit(1);
}
console.log("\nall mock-engine tests passed");
