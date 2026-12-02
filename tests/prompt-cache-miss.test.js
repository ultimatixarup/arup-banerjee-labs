/**
 * Offline fixture check for the Prompt Cache Miss Estimator.
 * Run: node tests/prompt-cache-miss.test.js
 */
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const root = path.resolve(__dirname, "..");
const pcm = require(path.join(root, "prompt-cache-miss/estimate.js"));

function close(actual, expected, label) {
  assert.ok(Math.abs(actual - expected) < 1e-9, label + " got " + actual + " expected " + expected);
}

function premium(prefix, missRate, hitRate) {
  return prefix * Math.max(0, missRate - hitRate) / 1e6;
}

const sample = pcm.estimate(pcm.SAMPLE_CSV);
assert.strictEqual(sample.error, null, sample.error);
assert.strictEqual(sample.requests, 14);
assert.strictEqual(sample.groups, 3);
assert.strictEqual(sample.grouping, "session_id");
assert.strictEqual(sample.skipped, 0);
assert.deepStrictEqual(sample.tokens, { fresh: 28240, cacheRead: 20800, cacheWrite: 32000, output: 3480 });

assert.strictEqual(sample.ttls["5m"].misses, 10);
assert.strictEqual(sample.ttls["5m"].gapMisses, 7);
assert.strictEqual(sample.ttls["5m"].coldMisses, 3);
assert.strictEqual(sample.ttls["30m"].misses, 7);
assert.strictEqual(sample.ttls["30m"].gapMisses, 4);
assert.strictEqual(sample.ttls["30m"].coldMisses, 3);
assert.strictEqual(sample.ttls["1h"].misses, 5);
assert.strictEqual(sample.ttls["1h"].gapMisses, 2);
assert.strictEqual(sample.ttls["1h"].coldMisses, 3);

const claudeGap = premium(8000, 3.75, 0.3);
const gptGap = premium(4800, 2.5, 0.25);
const otherGap = premium(2000, 1, 0.1);
close(sample.ttls["5m"].wastedUsd, 3 * claudeGap + 3 * gptGap + otherGap, "waste 5m");
close(sample.ttls["30m"].wastedUsd, 2 * claudeGap + 2 * gptGap, "waste 30m");
close(sample.ttls["1h"].wastedUsd, claudeGap + gptGap, "waste 1h");
close(sample.savings.ttl30Vs5, sample.ttls["5m"].wastedUsd - sample.ttls["30m"].wastedUsd, "save 30");
close(sample.savings.ttl60Vs5, sample.ttls["5m"].wastedUsd - sample.ttls["1h"].wastedUsd, "save 60");
close(sample.savings.keepAlive5m, sample.ttls["5m"].wastedUsd, "keepalive");
close(sample.coldPremiumUsd, claudeGap + gptGap + otherGap, "cold");

const buckets = {};
sample.histogram.forEach(function (b) { buckets[b.id] = b.count; });
assert.deepStrictEqual(buckets, { lt1: 0, m1to5: 4, m5to15: 2, m15to30: 1, m30to60: 2, h1to4: 2, gt4h: 0 });
assert.strictEqual(sample.gaps.length, 11);

const byId = {};
sample.sessions.forEach(function (s) { byId[s.id] = s; });
assert.strictEqual(byId["sample-design-review"].gapMisses["5m"], 3);
assert.strictEqual(byId["sample-support-bot"].gapMisses["30m"], 2);
assert.strictEqual(byId["sample-notes"].gapMisses["1h"], 0);
assert.strictEqual(byId["sample-design-review"].medianGapSeconds, 450);
assert.strictEqual(byId["sample-notes"].requests, 3);
assert.deepStrictEqual(byId["sample-support-bot"].models, ["gpt-4.1"]);

const jsonl = pcm.estimate(pcm.SAMPLE_JSONL);
assert.strictEqual(jsonl.error, null, jsonl.error);
assert.strictEqual(jsonl.requests, sample.requests);
assert.strictEqual(jsonl.ttls["5m"].misses, sample.ttls["5m"].misses);
assert.strictEqual(jsonl.ttls["30m"].gapMisses, sample.ttls["30m"].gapMisses);
close(jsonl.ttls["5m"].wastedUsd, sample.ttls["5m"].wastedUsd, "jsonl waste");
close(jsonl.observed.loggedCostUsd, sample.observed.loggedCostUsd, "jsonl logged");
assert.deepStrictEqual(jsonl.tokens, sample.tokens);

const fileCsv = fs.readFileSync(path.join(root, "prompt-cache-miss/sample-usage.csv"), "utf8");
assert.strictEqual(fileCsv.trim(), pcm.SAMPLE_CSV.trim(), "sample file drifted from the built-in sample");
const template = fs.readFileSync(path.join(root, "prompt-cache-miss/template.csv"), "utf8");
assert.ok(template.startsWith(pcm.TEMPLATE_HEADER + "\n"), "template header");
assert.ok(template.indexOf("example-model") !== -1);

assert.strictEqual(pcm.estimate("").error, "Paste a CSV, JSON, or JSONL usage log.");
assert.ok(/header row/.test(pcm.estimate("timestamp,input_tokens\n").error));
assert.ok(/timestamp/i.test(pcm.estimate('{"model":"gpt","usage":{"input_tokens":10,"output_tokens":1}}').error));

const boundary = pcm.estimate([
  "timestamp,input_tokens,output_tokens,model",
  "2026-01-01T00:00:00Z,1000,10,example-model",
  "2026-01-01T00:04:59Z,1000,10,example-model",
  "2026-01-01T00:09:59Z,1000,10,example-model"
].join("\n"));
assert.strictEqual(boundary.ttls["5m"].gapMisses, 1, "299s hits, exactly 300s misses");
assert.strictEqual(boundary.grouping, "single_stream");
assert.strictEqual(boundary.groups, 1);

const reversed = pcm.estimate([
  "timestamp,session_id,input_tokens,cache_write_tokens,output_tokens,model",
  "2026-01-01T00:10:00Z,s,10,100,1,claude",
  "2026-01-01T00:00:00Z,s,10,100,1,claude"
].join("\n"));
assert.strictEqual(reversed.ttls["5m"].gapMisses, 1);
assert.strictEqual(reversed.ttls["30m"].gapMisses, 0);

const prefixed = pcm.estimate([
  "timestamp,prompt_prefix,input_tokens,output_tokens",
  "2026-01-01T00:00:00Z,sys-a,100,1",
  "2026-01-01T00:10:00Z,sys-a,100,1",
  "2026-01-01T00:00:00Z,sys-b,50,1",
  "2026-01-01T00:01:00Z,sys-b,50,1"
].join("\n"));
assert.strictEqual(prefixed.grouping, "prompt_prefix");
assert.strictEqual(prefixed.groups, 2);
assert.strictEqual(prefixed.ttls["5m"].gapMisses, 1);
assert.strictEqual(prefixed.ttls["30m"].gapMisses, 0);

const quoted = pcm.estimate([
  "timestamp;prompt_prefix;input_tokens;output_tokens",
  "2026-01-01T00:00:00Z;\"hello, world\";100;1",
  "2026-01-01T00:02:00Z;\"hello, world\";80;1"
].join("\n"));
assert.strictEqual(quoted.error, null, quoted.error);
assert.strictEqual(quoted.groups, 1);
assert.strictEqual(quoted.grouping, "prompt_prefix");
assert.strictEqual(quoted.ttls["5m"].gapMisses, 0);
assert.strictEqual(quoted.sessions[0].id, "hello, world");

const openai = pcm.estimate(JSON.stringify({
  model: "gpt-4.1",
  created: 1760000000,
  usage: { prompt_tokens: 5100, completion_tokens: 20, prompt_tokens_details: { cached_tokens: 4800 } }
}));
assert.strictEqual(openai.requests, 1);
assert.strictEqual(openai.tokens.fresh, 300);
assert.strictEqual(openai.tokens.cacheRead, 4800);
assert.strictEqual(openai.tokens.output, 20);

const responses = pcm.estimate(JSON.stringify({
  data: [
    { model: "gpt-4.1", created_at: "2026-01-01T00:00:00Z", usage: { input_tokens: 5000, output_tokens: 10, input_tokens_details: { cached_tokens: 0 } } },
    { model: "gpt-4.1", created_at: "2026-01-01T00:20:00Z", usage: { input_tokens: 5200, output_tokens: 10, input_tokens_details: { cached_tokens: 0 } } }
  ]
}));
assert.strictEqual(responses.requests, 2);
assert.strictEqual(responses.tokens.fresh, 10200);
assert.strictEqual(responses.ttls["5m"].gapMisses, 1);
assert.strictEqual(responses.ttls["30m"].gapMisses, 0);

const anthropic = pcm.estimate(JSON.stringify({
  data: {
    results: [{
      model: "claude-sonnet-4-5",
      created_at: "2026-01-01T00:00:00Z",
      metadata: { session_id: "s1" },
      usage: {
        input_tokens: 15,
        output_tokens: 4,
        cache_creation: { ephemeral_5m_input_tokens: 100, ephemeral_1h_input_tokens: 20 },
        cache_read_input_tokens: 0
      }
    }]
  }
}));
assert.strictEqual(anthropic.requests, 1);
assert.strictEqual(anthropic.tokens.fresh, 15);
assert.strictEqual(anthropic.tokens.cacheWrite, 120);
assert.strictEqual(anthropic.grouping, "session_id");
assert.strictEqual(anthropic.sessions[0].id, "s1");

const noDouble = pcm.estimate(JSON.stringify({
  model: "claude",
  created_at: "2026-01-01T00:00:00Z",
  usage: {
    input_tokens: 1,
    output_tokens: 1,
    cache_creation_input_tokens: 120,
    cache_creation: { ephemeral_5m_input_tokens: 100, ephemeral_1h_input_tokens: 20 }
  }
}));
assert.strictEqual(noDouble.tokens.cacheWrite, 120);

const dated = pcm.estimate("timestamp,input_tokens,output_tokens\n2026-01-01,10,1\n2026-01-02,10,1\n");
assert.ok(dated.notes.some(function (n) { return /dates, not request times/.test(n); }));
assert.strictEqual(dated.ttls["1h"].gapMisses, 1);

const zone = pcm.estimate("timestamp,input_tokens,output_tokens\n2026-01-01 00:00:00,10,1\n2026-01-01 00:03:00,10,1\n");
assert.strictEqual(zone.ttls["5m"].gapMisses, 0);
assert.ok(zone.notes.some(function (n) { return /UTC/.test(n); }));

const skipped = pcm.estimate("timestamp,input_tokens,output_tokens\nnot-a-time,10,1\n2026-01-01T00:00:00Z,10,1\n");
assert.strictEqual(skipped.requests, 1);
assert.strictEqual(skipped.skipped, 1);

const assumed = pcm.estimate(
  "timestamp,input_tokens,output_tokens,model\n2026-01-01T00:00:00Z,2000,1,example-model\n2026-01-01T00:10:00Z,2000,1,example-model\n",
  { assumedPrefix: 500 }
);
close(assumed.ttls["5m"].wastedUsd, premium(500, 1, 0.1), "assumed prefix");

const asWrite = pcm.estimate(
  "timestamp,input_tokens,output_tokens,model\n2026-01-01T00:00:00Z,2000,1,example-model\n2026-01-01T00:10:00Z,2000,1,example-model\n",
  { missBilling: "write" }
);
close(asWrite.ttls["5m"].wastedUsd, premium(2000, 1.25, 0.1), "write billing");

const customPrice = pcm.estimate(pcm.SAMPLE_CSV, {
  prices: [{ match: "*", input: 10, cached: 0, write: 10, output: 0 }]
});
close(customPrice.ttls["5m"].wastedUsd, (3 * 8000 + 3 * 4800 + 2000) * 10 / 1e6, "custom price");

const disagree = pcm.estimate([
  "timestamp,session_id,input_tokens,cached_input_tokens,output_tokens,model",
  "2026-01-01T00:00:00Z,s,10,0,1,claude",
  "2026-01-01T00:20:00Z,s,10,8000,1,claude"
].join("\n"));
assert.strictEqual(disagree.observed.disagreements["5m"], 1);
assert.strictEqual(disagree.ttls["30m"].gapMisses, 0);
assert.ok(disagree.notes.some(function (n) { return /cache read/.test(n); }));

const bom = pcm.estimate("\uFEFFtimestamp,input_tokens,output_tokens\n2026-01-01T00:00:00Z,5,1\n");
assert.strictEqual(bom.requests, 1);

assert.strictEqual(pcm.money(sample.ttls["5m"].wastedUsd).indexOf("$"), 0);

const html = fs.readFileSync(path.join(root, "prompt-cache-miss/index.html"), "utf8");
const DISCLAIMER = "Personal project built on my own time. Not affiliated with or endorsed by my employer.";
assert.ok(html.indexOf(DISCLAIMER) !== -1, "exact disclaimer");
assert.ok(html.indexOf(DISCLAIMER + ";") === -1, "disclaimer should be the exact sentence");
assert.ok(html.indexOf("Heuristic estimate, not a billing statement.") !== -1);
assert.ok(html.indexOf("Check your provider's current pricing.") !== -1);
assert.ok(html.indexOf("Nothing is uploaded.") !== -1);
assert.ok(html.indexOf("no network calls with your log") !== -1);
assert.ok(html.indexOf("no signup and no analytics on the data") !== -1);
assert.ok(html.indexOf("Sample data.") !== -1);
assert.ok(/connect-src 'none'/.test(html));
assert.ok(html.indexOf("labs-counts.js") === -1);
assert.ok(html.indexOf("labs-forms.js") === -1);
assert.ok(html.indexOf("goatcounter") === -1);
assert.ok(!/stripe/i.test(html));
assert.ok(!/work with me/i.test(html));
assert.ok(!/consulting/i.test(html));
assert.ok(html.indexOf("estimate.js") !== -1 && html.indexOf("app.js") !== -1);
assert.ok(html.indexOf('href="../index.html"') !== -1);

const hub = fs.readFileSync(path.join(root, "index.html"), "utf8");
assert.ok(hub.indexOf("prompt-cache-miss/index.html") !== -1, "hub links the tool");
assert.ok(hub.indexOf('data-detail="prompt-cache-miss"') !== -1);

const app = fs.readFileSync(path.join(root, "prompt-cache-miss/app.js"), "utf8");
assert.ok(app.indexOf("fetch(") === -1, "app must not fetch the log");
assert.ok(app.indexOf("XMLHttpRequest") === -1);
assert.ok(app.indexOf("sendBeacon") === -1);

console.log("prompt-cache-miss: ALL PASS");
console.log("sample 5m waste", pcm.money(sample.ttls["5m"].wastedUsd), "misses", sample.ttls["5m"].misses);
