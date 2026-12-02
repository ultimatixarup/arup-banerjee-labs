/**
 * Prompt Cache Miss Estimator — pure parsing and math.
 * No network. No DOM. Heuristic only: idle gap is a stand-in for a cache miss.
 */
(function (factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (typeof window !== "undefined") window.PromptCacheEstimate = api;
})(function () {
  "use strict";

  var TTLS = [
    { id: "5m", label: "5 minutes", seconds: 5 * 60 },
    { id: "30m", label: "30 minutes", seconds: 30 * 60 },
    { id: "1h", label: "1 hour", seconds: 60 * 60 }
  ];

  // Half-open [min, max). The 5-minute and 30-minute edges sit on the TTL boundaries.
  var GAP_BUCKETS = [
    { id: "lt1", label: "Under 1 min", min: 0, max: 60 },
    { id: "m1to5", label: "1–5 min", min: 60, max: 300 },
    { id: "m5to15", label: "5–15 min", min: 300, max: 900 },
    { id: "m15to30", label: "15–30 min", min: 900, max: 1800 },
    { id: "m30to60", label: "30–60 min", min: 1800, max: 3600 },
    { id: "h1to4", label: "1–4 hours", min: 3600, max: 14400 },
    { id: "gt4h", label: "Over 4 hours", min: 14400, max: Infinity }
  ];

  // Round examples so the page can run before you type your own rates.
  // Not a price list. Check your provider's current pricing.
  var DEFAULT_PRICES = [
    { match: "claude", input: 3, cached: 0.3, write: 3.75, output: 15 },
    { match: "gpt", input: 2.5, cached: 0.25, write: 2.5, output: 10 },
    { match: "*", input: 1, cached: 0.1, write: 1.25, output: 5 }
  ];

  var TEMPLATE_HEADER = "timestamp,input_tokens,cached_input_tokens,cache_write_tokens,output_tokens,model,session_id,prompt_prefix";

  var SAMPLE_CSV = [
    "timestamp,session_id,model,input_tokens,cached_input_tokens,cache_write_tokens,output_tokens",
    "2026-11-02T14:00:00Z,sample-design-review,claude-sonnet-4-5,200,0,8000,400",
    "2026-11-02T14:02:00Z,sample-design-review,claude-sonnet-4-5,180,8000,0,300",
    "2026-11-02T14:04:30Z,sample-design-review,claude-sonnet-4-5,150,8000,0,250",
    "2026-11-02T14:12:00Z,sample-design-review,claude-sonnet-4-5,220,0,8000,500",
    "2026-11-02T14:50:00Z,sample-design-review,claude-sonnet-4-5,200,0,8000,400",
    "2026-11-02T16:10:00Z,sample-design-review,claude-sonnet-4-5,190,0,8000,350",
    "2026-11-02T09:00:00Z,sample-support-bot,gpt-4.1,5000,0,0,200",
    "2026-11-02T09:01:00Z,sample-support-bot,gpt-4.1,300,4800,0,180",
    "2026-11-02T09:20:00Z,sample-support-bot,gpt-4.1,5200,0,0,220",
    "2026-11-02T09:55:00Z,sample-support-bot,gpt-4.1,5300,0,0,210",
    "2026-11-02T12:00:00Z,sample-support-bot,gpt-4.1,5000,0,0,200",
    "2026-11-02T18:00:00Z,sample-notes,example-model,2000,0,0,100",
    "2026-11-02T18:03:00Z,sample-notes,example-model,2100,0,0,80",
    "2026-11-02T18:10:00Z,sample-notes,example-model,2200,0,0,90"
  ].join("\n");

  var SAMPLE_JSONL = [
    '{"created_at":"2026-11-02T14:00:00Z","model":"claude-sonnet-4-5","session_id":"sample-design-review","usage":{"input_tokens":200,"cache_creation_input_tokens":8000,"cache_read_input_tokens":0,"output_tokens":400}}',
    '{"created_at":"2026-11-02T14:02:00Z","model":"claude-sonnet-4-5","session_id":"sample-design-review","usage":{"input_tokens":180,"cache_creation_input_tokens":0,"cache_read_input_tokens":8000,"output_tokens":300}}',
    '{"created_at":"2026-11-02T14:04:30Z","model":"claude-sonnet-4-5","session_id":"sample-design-review","usage":{"input_tokens":150,"cache_creation_input_tokens":0,"cache_read_input_tokens":8000,"output_tokens":250}}',
    '{"created_at":"2026-11-02T14:12:00Z","model":"claude-sonnet-4-5","session_id":"sample-design-review","usage":{"input_tokens":220,"cache_creation_input_tokens":8000,"cache_read_input_tokens":0,"output_tokens":500}}',
    '{"created_at":"2026-11-02T14:50:00Z","model":"claude-sonnet-4-5","session_id":"sample-design-review","usage":{"input_tokens":200,"cache_creation_input_tokens":8000,"cache_read_input_tokens":0,"output_tokens":400}}',
    '{"created_at":"2026-11-02T16:10:00Z","model":"claude-sonnet-4-5","session_id":"sample-design-review","usage":{"input_tokens":190,"cache_creation_input_tokens":8000,"cache_read_input_tokens":0,"output_tokens":350}}',
    '{"created_at":"2026-11-02T09:00:00Z","model":"gpt-4.1","session_id":"sample-support-bot","usage":{"prompt_tokens":5000,"completion_tokens":200,"prompt_tokens_details":{"cached_tokens":0}}}',
    '{"created_at":"2026-11-02T09:01:00Z","model":"gpt-4.1","session_id":"sample-support-bot","usage":{"prompt_tokens":5100,"completion_tokens":180,"prompt_tokens_details":{"cached_tokens":4800}}}',
    '{"created_at":"2026-11-02T09:20:00Z","model":"gpt-4.1","session_id":"sample-support-bot","usage":{"prompt_tokens":5200,"completion_tokens":220,"prompt_tokens_details":{"cached_tokens":0}}}',
    '{"created_at":"2026-11-02T09:55:00Z","model":"gpt-4.1","session_id":"sample-support-bot","usage":{"prompt_tokens":5300,"completion_tokens":210,"prompt_tokens_details":{"cached_tokens":0}}}',
    '{"created_at":"2026-11-02T12:00:00Z","model":"gpt-4.1","session_id":"sample-support-bot","usage":{"prompt_tokens":5000,"completion_tokens":200,"prompt_tokens_details":{"cached_tokens":0}}}',
    '{"timestamp":"2026-11-02T18:00:00Z","model":"example-model","session_id":"sample-notes","input_tokens":2000,"cached_input_tokens":0,"output_tokens":100}',
    '{"timestamp":"2026-11-02T18:03:00Z","model":"example-model","session_id":"sample-notes","input_tokens":2100,"cached_input_tokens":0,"output_tokens":80}',
    '{"timestamp":"2026-11-02T18:10:00Z","model":"example-model","session_id":"sample-notes","input_tokens":2200,"cached_input_tokens":0,"output_tokens":90}'
  ].join("\n");

  function normKey(k) {
    return String(k == null ? "" : k).trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
  }

  function num(v) {
    if (typeof v === "number") return isFinite(v) ? v : 0;
    if (v == null) return 0;
    var s = String(v).trim().replace(/[$,]/g, "");
    if (!s) return 0;
    var n = parseFloat(s);
    return isFinite(n) ? n : 0;
  }

  function nonneg(v) {
    var n = num(v);
    return n > 0 ? n : 0;
  }

  function present(bag, keys) {
    for (var i = 0; i < keys.length; i++) {
      if (!Object.prototype.hasOwnProperty.call(bag, keys[i])) continue;
      var v = bag[keys[i]];
      if (v == null) continue;
      if (typeof v === "string" && v.trim() === "") continue;
      return v;
    }
    return undefined;
  }

  function splitDelimited(line, delim) {
    var out = [];
    var cur = "";
    var q = false;
    for (var i = 0; i < line.length; i++) {
      var c = line[i];
      if (c === '"') {
        if (q && line[i + 1] === '"') { cur += '"'; i++; continue; }
        q = !q;
        continue;
      }
      if (c === delim && !q) { out.push(cur); cur = ""; continue; }
      cur += c;
    }
    out.push(cur);
    return out;
  }

  function detectDelim(header) {
    var commas = (header.match(/,/g) || []).length;
    var semis = (header.match(/;/g) || []).length;
    var tabs = (header.match(/\t/g) || []).length;
    if (tabs > commas && tabs >= semis) return "\t";
    if (semis > commas) return ";";
    return ",";
  }

  function addBag(bag, key, value) {
    if (!key || value == null || typeof value === "object") return;
    if (!Object.prototype.hasOwnProperty.call(bag, key)) bag[key] = value;
  }

  function walk(obj, bag, prefix, depth) {
    if (!obj || typeof obj !== "object" || Array.isArray(obj) || depth > 5) return;
    var keys = Object.keys(obj);
    var nested = [];
    for (var i = 0; i < keys.length; i++) {
      var nk = normKey(keys[i]);
      if (!nk) continue;
      var path = prefix ? prefix + "_" + nk : nk;
      var v = obj[keys[i]];
      if (v && typeof v === "object" && !Array.isArray(v)) nested.push([path, v]);
      else if (!Array.isArray(v)) {
        addBag(bag, path, v);
        addBag(bag, nk, v);
      }
    }
    for (var j = 0; j < nested.length; j++) walk(nested[j][1], bag, nested[j][0], depth + 1);
  }

  function bagOf(row) {
    var bag = {};
    if (!row || typeof row !== "object" || Array.isArray(row)) return bag;
    walk(row, bag, "", 0);
    return bag;
  }

  function parseTime(v) {
    if (v == null || v === "") return null;
    if (typeof v === "number") return fromUnix(v);
    var s = String(v).trim();
    if (!s) return null;
    if (/^-?\d+(\.\d+)?$/.test(s)) return fromUnix(parseFloat(s));
    var iso = s;
    if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(s) && !/(?:[zZ]|[+-]\d{2}:?\d{2})$/.test(s)) {
      iso = s.replace(" ", "T") + "Z";
    }
    var t = Date.parse(iso);
    return isFinite(t) ? t : null;
  }

  function fromUnix(n) {
    if (!isFinite(n) || n <= 0) return null;
    if (n > 1e12) return n;
    if (n > 1e9) return n * 1000;
    return null;
  }

  function isDateOnly(v) {
    return typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v.trim());
  }

  function isZoneLess(v) {
    if (typeof v !== "string") return false;
    var s = v.trim();
    return /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(s) && !/(?:[zZ]|[+-]\d{2}:?\d{2})$/.test(s);
  }

  var TIME_KEYS = ["timestamp", "created_at", "request_created_at", "request_time", "start_time", "started_at", "time", "ts", "date", "created"];
  var SESSION_KEYS = ["session_id", "session", "conversation_id", "conversation", "thread_id", "thread", "chat_id", "metadata_session_id", "metadata_conversation_id"];
  var PREFIX_KEYS = ["prompt_prefix", "cache_key", "prompt_hash", "system_hash", "prompt_id", "prefix"];
  var MODEL_KEYS = ["model", "model_name", "model_id"];
  var READ_KEYS = [
    "cache_read_input_tokens", "usage_cache_read_input_tokens",
    "cache_read_tokens", "cached_input_tokens",
    "prompt_tokens_details_cached_tokens", "usage_prompt_tokens_details_cached_tokens",
    "input_tokens_details_cached_tokens", "usage_input_tokens_details_cached_tokens",
    "cached_tokens"
  ];
  var WRITE_KEYS = [
    "cache_creation_input_tokens", "usage_cache_creation_input_tokens",
    "cache_write_tokens", "cache_write_input_tokens"
  ];
  var EPHEMERAL_KEYS = [
    "ephemeral_5m_input_tokens", "cache_creation_ephemeral_5m_input_tokens", "usage_cache_creation_ephemeral_5m_input_tokens",
    "ephemeral_1h_input_tokens", "cache_creation_ephemeral_1h_input_tokens", "usage_cache_creation_ephemeral_1h_input_tokens"
  ];
  var ANTHROPIC_KEYS = [
    "cache_read_input_tokens", "usage_cache_read_input_tokens",
    "cache_creation_input_tokens", "usage_cache_creation_input_tokens"
  ].concat(EPHEMERAL_KEYS);
  var OPENAI_DETAIL_KEYS = [
    "prompt_tokens_details_cached_tokens", "usage_prompt_tokens_details_cached_tokens",
    "input_tokens_details_cached_tokens", "usage_input_tokens_details_cached_tokens"
  ];

  function ephemeralSum(bag) {
    // One value per window. The same number is stored under the leaf name and the full path.
    var windows = [
      ["ephemeral_5m_input_tokens", "cache_creation_ephemeral_5m_input_tokens", "usage_cache_creation_ephemeral_5m_input_tokens"],
      ["ephemeral_1h_input_tokens", "cache_creation_ephemeral_1h_input_tokens", "usage_cache_creation_ephemeral_1h_input_tokens"]
    ];
    var any = false;
    var total = 0;
    for (var w = 0; w < windows.length; w++) {
      var v = present(bag, windows[w]);
      if (v === undefined) continue;
      any = true;
      total += nonneg(v);
    }
    return any ? total : null;
  }

  function extractRecord(row, index) {
    var bag = bagOf(row);
    var timeRaw = present(bag, TIME_KEYS);
    var time = parseTime(timeRaw);
    var prompt = present(bag, ["prompt_tokens", "usage_prompt_tokens", "total_prompt_tokens"]);
    var input = present(bag, ["input_tokens", "usage_input_tokens"]);
    var output = present(bag, ["output_tokens", "usage_output_tokens", "completion_tokens", "usage_completion_tokens"]);
    var readRaw = present(bag, READ_KEYS);
    var writeExplicit = present(bag, WRITE_KEYS);
    var ephemeral = ephemeralSum(bag);
    var hasToken = prompt !== undefined || input !== undefined || output !== undefined ||
      readRaw !== undefined || writeExplicit !== undefined || ephemeral !== null;
    if (!hasToken) return { skip: "no-tokens", index: index };
    if (time == null) return { skip: "no-time", index: index, dateOnly: isDateOnly(timeRaw) };

    var anthropic = present(bag, ANTHROPIC_KEYS) !== undefined;
    var openaiDetails = present(bag, OPENAI_DETAIL_KEYS) !== undefined;
    var cacheRead = nonneg(readRaw);
    var cacheWrite = writeExplicit !== undefined ? nonneg(writeExplicit) : (ephemeral == null ? 0 : ephemeral);
    var fresh;
    var accounting;
    if (anthropic && prompt === undefined) {
      fresh = nonneg(input);
      accounting = "exclusive";
    } else if (prompt !== undefined || (openaiDetails && !anthropic)) {
      var total = prompt !== undefined ? nonneg(prompt) : nonneg(input);
      fresh = Math.max(0, total - cacheRead);
      accounting = "inclusive";
    } else {
      fresh = nonneg(input);
      accounting = "exclusive";
    }

    var session = present(bag, SESSION_KEYS);
    var prefix = present(bag, PREFIX_KEYS);
    var model = present(bag, MODEL_KEYS);
    return {
      index: index,
      time: time,
      timeRaw: timeRaw == null ? "" : String(timeRaw),
      dateOnly: isDateOnly(timeRaw),
      zoneLess: isZoneLess(timeRaw),
      fresh: fresh,
      cacheRead: cacheRead,
      cacheWrite: cacheWrite,
      output: nonneg(output),
      session: session == null ? "" : String(session).trim(),
      prefix: prefix == null ? "" : String(prefix).trim(),
      model: model == null ? "" : String(model).trim(),
      accounting: accounting
    };
  }

  function unwrap(data) {
    if (Array.isArray(data)) return data;
    if (!data || typeof data !== "object") return [];
    var keys = ["data", "requests", "records", "results", "items", "logs", "events"];
    for (var i = 0; i < keys.length; i++) {
      if (Array.isArray(data[keys[i]])) return data[keys[i]];
    }
    if (data.data && typeof data.data === "object" && !Array.isArray(data.data)) {
      for (var j = 0; j < keys.length; j++) {
        if (Array.isArray(data.data[keys[j]])) return data.data[keys[j]];
      }
    }
    return [data];
  }

  function recordsFromRows(rows) {
    var records = [];
    var skipped = 0;
    var skippedNoTime = 0;
    for (var i = 0; i < rows.length; i++) {
      var rec = extractRecord(rows[i], i);
      if (rec.skip) {
        skipped++;
        if (rec.skip === "no-time") skippedNoTime++;
        continue;
      }
      records.push(rec);
    }
    return { records: records, skipped: skipped, skippedNoTime: skippedNoTime };
  }

  function parseCSV(text) {
    var lines = text.split(/\r?\n/).filter(function (l) { return l.trim() !== ""; });
    if (lines.length && /^sep\s*=/i.test(lines[0].trim())) lines.shift();
    if (lines.length < 2) return { error: "Need a header row and at least one data row." };
    var delim = detectDelim(lines[0]);
    var headers = splitDelimited(lines[0], delim).map(normKey);
    if (headers.filter(Boolean).length < 2) return { error: "That CSV needs a header row with named columns." };
    var rows = [];
    for (var i = 1; i < lines.length; i++) {
      var cols = splitDelimited(lines[i], delim);
      if (cols.length === 1 && !String(cols[0]).trim()) continue;
      var obj = {};
      for (var c = 0; c < headers.length; c++) {
        if (!headers[c]) continue;
        obj[headers[c]] = cols[c] == null ? "" : String(cols[c]).trim();
      }
      rows.push(obj);
    }
    return recordsFromRows(rows);
  }

  function parseJSONL(text) {
    var lines = text.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
    var rows = [];
    for (var i = 0; i < lines.length; i++) {
      if (lines[i].charAt(0) !== "{" && lines[i].charAt(0) !== "[") {
        return { error: "Could not read that file as CSV, JSON, or JSONL." };
      }
      try {
        var v = JSON.parse(lines[i]);
        if (Array.isArray(v)) rows = rows.concat(v);
        else rows.push(v);
      } catch (e) {
        return { error: "Could not parse line " + (i + 1) + " as JSON." };
      }
    }
    return recordsFromRows(rows);
  }

  function parseUsageLog(text) {
    var raw = String(text == null ? "" : text).replace(/^\uFEFF/, "").trim();
    if (!raw) return { error: "Paste a CSV, JSON, or JSONL usage log." };
    var first = raw.charAt(0);
    if (first === "{" || first === "[") {
      try {
        return recordsFromRows(unwrap(JSON.parse(raw)));
      } catch (e) {
        if (first === "{") return parseJSONL(raw);
        return { error: "Could not read that file as CSV, JSON, or JSONL." };
      }
    }
    var lines = raw.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
    if (lines.length > 1 && lines.every(function (l) { return l.charAt(0) === "{"; })) return parseJSONL(raw);
    return parseCSV(raw);
  }

  function chooseGrouping(records) {
    function filled(key) {
      var n = 0;
      for (var i = 0; i < records.length; i++) if (records[i][key]) n++;
      return n;
    }
    if (filled("session") > 0) return { field: "session", id: "session_id", label: "session id" };
    if (filled("prefix") > 0) return { field: "prefix", id: "prompt_prefix", label: "prompt prefix" };
    return { field: "", id: "single_stream", label: "one stream" };
  }

  function median(values) {
    if (!values.length) return null;
    var s = values.slice().sort(function (a, b) { return a - b; });
    var mid = Math.floor(s.length / 2);
    if (s.length % 2) return s[mid];
    return (s[mid - 1] + s[mid]) / 2;
  }

  function priceFor(model, prices) {
    var list = prices && prices.length ? prices : DEFAULT_PRICES;
    var m = String(model || "").toLowerCase();
    var best = null;
    var bestLen = -1;
    var star = null;
    for (var i = 0; i < list.length; i++) {
      var row = list[i] || {};
      var key = String(row.match == null ? "*" : row.match).trim().toLowerCase();
      if (!key || key === "*") { star = row; continue; }
      if (m.indexOf(key) !== -1 && key.length > bestLen) {
        best = row;
        bestLen = key.length;
      }
    }
    var chosen = best || star || DEFAULT_PRICES[DEFAULT_PRICES.length - 1];
    return {
      input: nonneg(chosen.input),
      cached: nonneg(chosen.cached),
      write: nonneg(chosen.write),
      output: nonneg(chosen.output),
      match: String(chosen.match == null ? "*" : chosen.match)
    };
  }

  function missRate(rec, price, mode, groupWrites) {
    if (mode === "input") return price.input;
    if (mode === "write") return price.write;
    if (rec.cacheWrite > 0 || groupWrites) return price.write;
    return price.input;
  }

  function prefixTokens(rec, hint, assumed) {
    if (rec.cacheRead > 0) return rec.cacheRead;
    if (rec.cacheWrite > 0) return rec.cacheWrite;
    var total = rec.fresh;
    var hintValue = assumed != null && isFinite(assumed) ? assumed : hint;
    if (!isFinite(hintValue) || hintValue < 0) hintValue = total;
    return Math.min(hintValue, total);
  }

  function groupHint(recs) {
    var observed = [];
    for (var i = 0; i < recs.length; i++) {
      if (recs[i].cacheRead > 0) observed.push(recs[i].cacheRead);
      else if (recs[i].cacheWrite > 0) observed.push(recs[i].cacheWrite);
    }
    if (observed.length) return median(observed);
    var minFresh = Infinity;
    for (var j = 0; j < recs.length; j++) if (recs[j].fresh < minFresh) minFresh = recs[j].fresh;
    return isFinite(minFresh) ? minFresh : 0;
  }

  function emptyTtl() {
    var o = {};
    for (var i = 0; i < TTLS.length; i++) {
      o[TTLS[i].id] = { misses: 0, gapMisses: 0, coldMisses: 0, wastedUsd: 0 };
    }
    return o;
  }

  function estimate(text, options) {
    var opt = options || {};
    var parsed = typeof text === "string" || text == null ? parseUsageLog(text) : text;
    if (parsed.error) return { error: parsed.error };
    var records = parsed.records || [];
    if (!records.length) {
      if (parsed.skippedNoTime) {
        return { error: "No timestamps found. Each row needs a time (timestamp, created_at, or created) so idle gaps can be measured." };
      }
      return { error: "No usage rows found. Use the CSV template, or JSON with token fields such as input_tokens, prompt_tokens, or cached_tokens." };
    }

    var grouping = chooseGrouping(records);
    var groups = {};
    var order = [];
    for (var i = 0; i < records.length; i++) {
      var key = grouping.field ? (records[i][grouping.field] || "(none)") : "all-requests";
      if (!groups[key]) {
        groups[key] = [];
        order.push(key);
      }
      groups[key].push(records[i]);
    }

    var mode = opt.missBilling === "input" || opt.missBilling === "write" ? opt.missBilling : "auto";
    var assumed = opt.assumedPrefix;
    if (assumed === "" || assumed == null) assumed = null;
    else {
      assumed = Number(assumed);
      if (!isFinite(assumed) || assumed < 0) assumed = null;
    }
    var prices = opt.prices && opt.prices.length ? opt.prices : DEFAULT_PRICES;

    var ttls = emptyTtl();
    var gaps = [];
    var sessions = [];
    var loggedCost = 0;
    var freshSum = 0;
    var readSum = 0;
    var writeSum = 0;
    var outputSum = 0;
    var observedReads = 0;
    var observedWrites = 0;
    var disagreements = { "5m": 0, "30m": 0, "1h": 0 };
    var dateOnly = 0;
    var zoneLess = 0;
    var minTime = Infinity;
    var maxTime = -Infinity;
    var usedAssumed = false;
    var usedMinPrompt = false;
    var borrowedPrefix = false;
    var coldPremium = 0;

    for (var g = 0; g < order.length; g++) {
      var key = order[g];
      var recs = groups[key].slice().sort(function (a, b) {
        if (a.time !== b.time) return a.time - b.time;
        return a.index - b.index;
      });
      var hint = groupHint(recs);
      var groupWrites = false;
      var groupObserved = false;
      for (var w = 0; w < recs.length; w++) {
        if (recs[w].cacheWrite > 0) groupWrites = true;
        if (recs[w].cacheRead > 0 || recs[w].cacheWrite > 0) groupObserved = true;
      }
      var sessionGaps = [];
      var sessionTtl = emptyTtl();
      var models = {};
      for (var r = 0; r < recs.length; r++) {
        var rec = recs[r];
        if (rec.dateOnly) dateOnly++;
        if (rec.zoneLess) zoneLess++;
        if (rec.time < minTime) minTime = rec.time;
        if (rec.time > maxTime) maxTime = rec.time;
        freshSum += rec.fresh;
        readSum += rec.cacheRead;
        writeSum += rec.cacheWrite;
        outputSum += rec.output;
        if (rec.cacheRead > 0) observedReads++;
        if (rec.cacheWrite > 0 && rec.cacheRead === 0) observedWrites++;
        if (rec.model) models[rec.model] = (models[rec.model] || 0) + 1;
        var price = priceFor(rec.model, prices);
        loggedCost += (rec.fresh * price.input + rec.cacheRead * price.cached + rec.cacheWrite * price.write + rec.output * price.output) / 1e6;

        var observedPrefix = rec.cacheRead > 0 || rec.cacheWrite > 0;
        if (!observedPrefix) {
          if (assumed != null) usedAssumed = true;
          else if (groupObserved) borrowedPrefix = true;
          else usedMinPrompt = true;
        }
        var prefix = prefixTokens(rec, hint, observedPrefix ? null : assumed);
        var rate = missRate(rec, price, mode, groupWrites);
        var extra = Math.max(0, rate - price.cached) * prefix / 1e6;
        var cold = r === 0;
        var gap = null;
        if (!cold) {
          gap = (rec.time - recs[r - 1].time) / 1000;
          if (gap < 0) gap = 0;
          gaps.push(gap);
          sessionGaps.push(gap);
        }
        for (var t = 0; t < TTLS.length; t++) {
          var id = TTLS[t].id;
          var miss = cold || gap >= TTLS[t].seconds;
          if (!miss) continue;
          ttls[id].misses++;
          sessionTtl[id].misses++;
          if (cold) {
            ttls[id].coldMisses++;
            sessionTtl[id].coldMisses++;
            if (id === "5m") coldPremium += extra;
          } else {
            ttls[id].gapMisses++;
            sessionTtl[id].gapMisses++;
            ttls[id].wastedUsd += extra;
            sessionTtl[id].wastedUsd += extra;
            if (rec.cacheRead > 0) disagreements[id]++;
          }
        }
      }
      var modelList = Object.keys(models).sort(function (a, b) { return models[b] - models[a]; });
      sessions.push({
        id: grouping.field ? key : "All requests",
        requests: recs.length,
        misses: {
          "5m": sessionTtl["5m"].misses,
          "30m": sessionTtl["30m"].misses,
          "1h": sessionTtl["1h"].misses
        },
        gapMisses: {
          "5m": sessionTtl["5m"].gapMisses,
          "30m": sessionTtl["30m"].gapMisses,
          "1h": sessionTtl["1h"].gapMisses
        },
        wastedUsd: {
          "5m": sessionTtl["5m"].wastedUsd,
          "30m": sessionTtl["30m"].wastedUsd,
          "1h": sessionTtl["1h"].wastedUsd
        },
        medianGapSeconds: median(sessionGaps),
        prefixHint: hint,
        models: modelList
      });
    }

    sessions.sort(function (a, b) { return b.wastedUsd["5m"] - a.wastedUsd["5m"]; });

    var histogram = GAP_BUCKETS.map(function (b) {
      var count = 0;
      for (var i = 0; i < gaps.length; i++) if (gaps[i] >= b.min && gaps[i] < b.max) count++;
      return { id: b.id, label: b.label, count: count };
    });

    var waste5 = ttls["5m"].wastedUsd;
    var waste30 = ttls["30m"].wastedUsd;
    var waste60 = ttls["1h"].wastedUsd;

    var notes = [];
    notes.push("Heuristic estimate, not a billing statement. An idle gap is only a proxy for a cache miss.");
    notes.push("A gap greater than or equal to the TTL counts as a miss. The first request in each group is a cold start, including when the cache was already warm before this log starts.");
    notes.push("Dollar figures use the price table on this page. Check your provider's current pricing. These rates are not a price list.");
    if (grouping.id === "single_stream") {
      notes.push("No session id or prompt prefix was found, so the file is one stream. Gaps between unrelated prompts are counted as misses.");
    } else {
      notes.push("Requests are grouped by " + grouping.label + " (" + order.length + " group" + (order.length === 1 ? "" : "s") + "). A session that changes prompts will overstate the shared cache.");
    }
    if (dateOnly === records.length) {
      notes.push("These timestamps are dates, not request times. Idle gaps are at least a day, so later rows look like misses. Export per-request times if you have them.");
    } else if (dateOnly > 0) {
      notes.push(dateOnly + " timestamp" + (dateOnly === 1 ? " is a date" : "s are dates") + " with no clock time.");
    }
    if (zoneLess > 0) notes.push("Timestamps with no timezone are read as UTC.");
    if (usedAssumed) notes.push("Rows without cache-read or cache-write tokens use the assumed prefix you entered, capped at that row's input tokens.");
    if (borrowedPrefix) notes.push("Rows that do not report cache tokens use the median cache size already seen in that group.");
    if (usedMinPrompt) notes.push("Groups with no cache-read or cache-write tokens use the smallest prompt in the group as the shared prefix.");
    if (disagreements["5m"] > 0) {
      notes.push(disagreements["5m"] + " request" + (disagreements["5m"] === 1 ? "" : "s") + " sat past a 5-minute gap but the log still shows a cache read. Something outside this file may have refreshed the cache. The gap model still counts " + (disagreements["5m"] === 1 ? "it" : "them") + " as a likely miss.");
    }
    if (parsed.skipped) {
      notes.push("Skipped " + parsed.skipped + " row" + (parsed.skipped === 1 ? "" : "s") + " with no usable timestamp or no token counts.");
    }
    notes.push("A longer TTL does not remove the first request in each group. Keep-alive savings are the 5-minute gap waste only, and they do not subtract the cost of the keep-alive calls.");
    notes.push("One cache-write price is used for every TTL. Some providers charge more to write a 1-hour cache than a 5-minute cache. Edit the write price if you want that.");

    return {
      error: null,
      requests: records.length,
      skipped: parsed.skipped || 0,
      groups: order.length,
      grouping: grouping.id,
      groupLabel: grouping.label,
      spanSeconds: records.length ? (maxTime - minTime) / 1000 : 0,
      ttls: ttls,
      savings: {
        ttl30Vs5: waste5 - waste30,
        ttl60Vs5: waste5 - waste60,
        keepAlive5m: waste5
      },
      coldPremiumUsd: coldPremium,
      histogram: histogram,
      gaps: gaps,
      sessions: sessions,
      tokens: { fresh: freshSum, cacheRead: readSum, cacheWrite: writeSum, output: outputSum },
      observed: {
        cacheReads: observedReads,
        cacheWrites: observedWrites,
        loggedCostUsd: loggedCost,
        disagreements: disagreements
      },
      missBilling: mode,
      notes: notes
    };
  }

  function money(n) {
    if (!isFinite(n)) return "—";
    var sign = n < 0 ? "-" : "";
    var a = Math.abs(n);
    if (a >= 100) return sign + "$" + a.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if (a >= 1) return sign + "$" + a.toFixed(2);
    return sign + "$" + a.toFixed(4);
  }

  return {
    TTLS: TTLS,
    GAP_BUCKETS: GAP_BUCKETS,
    DEFAULT_PRICES: DEFAULT_PRICES,
    TEMPLATE_HEADER: TEMPLATE_HEADER,
    SAMPLE_CSV: SAMPLE_CSV,
    SAMPLE_JSONL: SAMPLE_JSONL,
    parseUsageLog: parseUsageLog,
    estimate: estimate,
    money: money,
    priceFor: priceFor
  };
});
