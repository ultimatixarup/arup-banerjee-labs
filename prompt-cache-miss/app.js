/**
 * Prompt Cache Miss Estimator — in-browser UI.
 * The log never leaves this tab. No analytics.
 */
(function () {
  "use strict";
  var E = window.PromptCacheEstimate;
  var RUNS_KEY = "abl_pcm_runs_v1";
  var PRICE_KEY = "abl_pcm_prices_v1";
  var sampleText = null;
  var lastResult = null;

  function $(id) { return document.getElementById(id); }

  function toast(m) {
    var t = $("toast");
    if (!t) return;
    t.textContent = m;
    t.classList.add("show");
    setTimeout(function () { t.classList.remove("show"); }, 2200);
  }

  function readPrices() {
    var body = $("price-body");
    var rows = [];
    var trs = body ? body.querySelectorAll("tr") : [];
    for (var i = 0; i < trs.length; i++) {
      var inputs = trs[i].querySelectorAll("input");
      if (inputs.length < 5) continue;
      var match = inputs[0].value.trim();
      if (!match) continue;
      rows.push({
        match: match,
        input: numberOrZero(inputs[1].value),
        cached: numberOrZero(inputs[2].value),
        write: numberOrZero(inputs[3].value),
        output: numberOrZero(inputs[4].value)
      });
    }
    return rows.length ? rows : E.DEFAULT_PRICES.map(copyPrice);
  }

  function numberOrZero(v) {
    var n = parseFloat(String(v).replace(/[$,]/g, ""));
    return isFinite(n) && n > 0 ? n : 0;
  }

  function copyPrice(p) {
    return { match: p.match, input: p.input, cached: p.cached, write: p.write, output: p.output };
  }

  function fillPrices(rows) {
    var body = $("price-body");
    body.textContent = "";
    rows.forEach(function (p, idx) { body.appendChild(priceRow(p, idx === rows.length - 1 && p.match === "*")); });
  }

  function priceRow(p, lockedStar) {
    var tr = document.createElement("tr");
    var fields = [
      { value: p.match, cls: "", label: "Model contains" },
      { value: String(p.input), cls: "num", label: "Input dollars per million" },
      { value: String(p.cached), cls: "num", label: "Cached read dollars per million" },
      { value: String(p.write), cls: "num", label: "Cache write dollars per million" },
      { value: String(p.output), cls: "num", label: "Output dollars per million" }
    ];
    fields.forEach(function (f, i) {
      var td = document.createElement("td");
      var input = document.createElement("input");
      input.value = f.value;
      input.className = f.cls;
      input.setAttribute("aria-label", f.label);
      if (i === 0) input.spellcheck = false;
      else { input.inputMode = "decimal"; input.type = "text"; }
      if (lockedStar && i === 0) input.readOnly = true;
      td.appendChild(input);
      tr.appendChild(td);
    });
    var td = document.createElement("td");
    if (!lockedStar) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "ghost small";
      btn.textContent = "Remove";
      btn.addEventListener("click", function () { tr.remove(); });
      td.appendChild(btn);
    }
    tr.appendChild(td);
    return tr;
  }

  function loadStoredPrices() {
    try {
      var raw = localStorage.getItem(PRICE_KEY);
      if (!raw) return null;
      var rows = JSON.parse(raw);
      if (!Array.isArray(rows) || !rows.length) return null;
      var clean = [];
      for (var i = 0; i < rows.length; i++) {
        if (!rows[i] || typeof rows[i].match !== "string" || !rows[i].match.trim()) continue;
        clean.push({
          match: rows[i].match.trim(),
          input: numberOrZero(rows[i].input),
          cached: numberOrZero(rows[i].cached),
          write: numberOrZero(rows[i].write),
          output: numberOrZero(rows[i].output)
        });
      }
      return clean.length ? clean : null;
    } catch (e) {
      return null;
    }
  }

  function savePrices(rows) {
    try { localStorage.setItem(PRICE_KEY, JSON.stringify(rows)); } catch (e) {}
  }

  function options() {
    var prefix = $("assumed-prefix").value.trim();
    return {
      prices: readPrices(),
      missBilling: $("miss-billing").value,
      assumedPrefix: prefix === "" ? null : prefix
    };
  }

  function bumpRuns() {
    var n = 0;
    try { n = parseInt(localStorage.getItem(RUNS_KEY) || "0", 10) || 0; } catch (e) {}
    n++;
    try { localStorage.setItem(RUNS_KEY, String(n)); } catch (e) {}
    var el = $("local-runs");
    if (el) el.textContent = String(n);
  }

  function showRuns() {
    var n = 0;
    try { n = parseInt(localStorage.getItem(RUNS_KEY) || "0", 10) || 0; } catch (e) {}
    var el = $("local-runs");
    if (el) el.textContent = String(n);
  }

  function duration(seconds) {
    if (seconds == null || !isFinite(seconds)) return "—";
    if (seconds < 60) return Math.round(seconds) + "s";
    var minutes = seconds / 60;
    if (minutes < 60) {
      var rounded = Math.round(minutes * 10) / 10;
      return (Math.abs(rounded - Math.round(rounded)) < 0.05 ? String(Math.round(rounded)) : String(rounded)) + " min";
    }
    var h = Math.floor(minutes / 60);
    var rem = Math.round(minutes % 60);
    return rem ? h + "h " + rem + "m" : h + "h";
  }

  function setText(id, value) {
    var el = $(id);
    if (el) el.textContent = value;
  }

  function render(result) {
    lastResult = result;
    var empty = $("results-empty");
    var body = $("results-body");
    var detail = $("detail");
    if (result.error) {
      empty.textContent = result.error;
      empty.classList.remove("hidden");
      body.classList.add("hidden");
      detail.classList.add("hidden");
      return;
    }
    empty.classList.add("hidden");
    body.classList.remove("hidden");
    detail.classList.remove("hidden");

    var t5 = result.ttls["5m"];
    var t30 = result.ttls["30m"];
    var t60 = result.ttls["1h"];
    setText("stat-requests", String(result.requests));
    setText("stat-groups", result.groups + (result.groups === 1 ? " group" : " groups") + " · " + (result.grouping === "single_stream" ? "one stream" : result.groupLabel));
    setText("stat-miss-5", String(t5.misses));
    setText("stat-miss-5-sub", t5.gapMisses + " from idle gaps · " + t5.coldMisses + " cold start" + (t5.coldMisses === 1 ? "" : "s"));
    setText("stat-miss-30", String(t30.misses));
    setText("stat-miss-30-sub", t30.gapMisses + " from idle gaps · " + t30.coldMisses + " cold starts");
    setText("stat-miss-60", String(t60.misses));
    setText("stat-miss-60-sub", t60.gapMisses + " from idle gaps · " + t60.coldMisses + " cold starts");
    setText("stat-waste", E.money(t5.wastedUsd));
    setText("stat-waste-sub", "extra vs a cache hit, at 5 minutes");

    var lead = $("lead");
    lead.textContent = "";
    lead.appendChild(document.createTextNode(
      "At a 5-minute cache, " + t5.misses + " of " + result.requests + " requests are likely misses (" +
      t5.gapMisses + " after an idle gap, plus " + t5.coldMisses + " cold start" + (t5.coldMisses === 1 ? "" : "s") + "). "
    ));
    var strong = document.createElement("strong");
    strong.textContent = "Estimated extra spend on those gaps: " + E.money(t5.wastedUsd) + ". ";
    lead.appendChild(strong);
    lead.appendChild(document.createTextNode(
      "A 30-minute cache would have saved about " + E.money(result.savings.ttl30Vs5) +
      " of that. A 1-hour cache would have saved about " + E.money(result.savings.ttl60Vs5) +
      ". A keep-alive inside 5 minutes would have saved about " + E.money(result.savings.keepAlive5m) +
      ", before the cost of the keep-alive calls. Cold starts still cost about " + E.money(result.coldPremiumUsd) +
      " and a longer TTL does not remove them."
    ));

    var maxBar = 1;
    result.histogram.forEach(function (b) { if (b.count > maxBar) maxBar = b.count; });
    var hist = $("hist");
    hist.textContent = "";
    result.histogram.forEach(function (b) {
      var row = document.createElement("div");
      row.className = "hist-row";
      var label = document.createElement("span");
      label.className = "hist-label";
      label.textContent = b.label;
      var track = document.createElement("div");
      track.className = "hist-track";
      var bar = document.createElement("div");
      bar.className = "hist-bar";
      bar.style.width = Math.round((b.count / maxBar) * 100) + "%";
      track.appendChild(bar);
      var count = document.createElement("span");
      count.className = "hist-count";
      count.textContent = String(b.count);
      row.appendChild(label);
      row.appendChild(track);
      row.appendChild(count);
      hist.appendChild(row);
    });
    $("hist").setAttribute("aria-label", result.histogram.map(function (b) { return b.label + " " + b.count; }).join(", "));

    fillTtlRow("5m", "5 minutes", t5, "—");
    fillTtlRow("30m", "30 minutes", t30, E.money(result.savings.ttl30Vs5));
    fillTtlRow("1h", "1 hour", t60, E.money(result.savings.ttl60Vs5));
    setText("keep-alive", E.money(result.savings.keepAlive5m));

    var sb = $("session-body");
    sb.textContent = "";
    var shown = result.sessions.slice(0, 12);
    shown.forEach(function (s) {
      var tr = document.createElement("tr");
      var cells = [
        s.id,
        s.models.length ? s.models.join(", ") : "—",
        String(s.requests),
        String(s.gapMisses["5m"]),
        String(s.gapMisses["30m"]),
        String(s.gapMisses["1h"]),
        E.money(s.wastedUsd["5m"]),
        duration(s.medianGapSeconds)
      ];
      cells.forEach(function (value, idx) {
        var td = document.createElement("td");
        td.textContent = value;
        if (idx >= 2) td.className = "num-right";
        tr.appendChild(td);
      });
      sb.appendChild(tr);
    });
    var more = $("session-more");
    if (result.sessions.length > shown.length) {
      more.textContent = "Showing " + shown.length + " of " + result.sessions.length + " groups, largest 5-minute gap waste first.";
      more.classList.remove("hidden");
    } else {
      more.textContent = "";
      more.classList.add("hidden");
    }

    setText("tok-fresh", result.tokens.fresh.toLocaleString("en-US"));
    setText("tok-read", result.tokens.cacheRead.toLocaleString("en-US"));
    setText("tok-write", result.tokens.cacheWrite.toLocaleString("en-US"));
    setText("tok-out", result.tokens.output.toLocaleString("en-US"));
    setText("logged-cost", E.money(result.observed.loggedCostUsd));
    setText("span", duration(result.spanSeconds));

    var ul = $("notes");
    ul.textContent = "";
    result.notes.forEach(function (note) {
      var li = document.createElement("li");
      li.textContent = note;
      ul.appendChild(li);
    });
    bumpRuns();
  }

  function fillTtlRow(id, label, ttl, saved) {
    var tr = $("ttl-" + id);
    tr.textContent = "";
    [label, String(ttl.misses), String(ttl.gapMisses), String(ttl.coldMisses), E.money(ttl.wastedUsd), saved].forEach(function (value, idx) {
      var td = document.createElement("td");
      td.textContent = value;
      if (idx > 0) td.className = "num-right";
      tr.appendChild(td);
    });
  }

  function run() {
    var text = $("input").value;
    var prices = readPrices();
    savePrices(prices);
    var flag = $("sample-flag");
    if (sampleText != null && text === sampleText) flag.classList.remove("hidden");
    else flag.classList.add("hidden");
    render(E.estimate(text, options()));
  }

  function loadSample(text) {
    sampleText = text;
    $("input").value = text;
    $("sample-flag").classList.remove("hidden");
    run();
  }

  function reportMarkdown(r) {
    if (!r || r.error) return "";
    var lines = [
      "# Prompt cache miss estimate",
      "",
      "Heuristic estimate, not a billing statement. Prices are the ones entered on the page, not an invoice.",
      "",
      "- Requests: " + r.requests,
      "- Grouping: " + r.groupLabel + " (" + r.groups + ")",
      "- Likely misses at 5 minutes: " + r.ttls["5m"].misses + " (" + r.ttls["5m"].gapMisses + " gap, " + r.ttls["5m"].coldMisses + " cold)",
      "- Likely misses at 30 minutes: " + r.ttls["30m"].misses,
      "- Likely misses at 1 hour: " + r.ttls["1h"].misses,
      "- Estimated extra spend at 5 minutes: " + E.money(r.ttls["5m"].wastedUsd),
      "- Saved by a 30-minute TTL instead of 5 minutes: " + E.money(r.savings.ttl30Vs5),
      "- Saved by a 1-hour TTL instead of 5 minutes: " + E.money(r.savings.ttl60Vs5),
      "- Keep-alive inside 5 minutes (before keep-alive call cost): " + E.money(r.savings.keepAlive5m),
      "",
      "Redact session ids before you share this."
    ];
    return lines.join("\n");
  }

  function bind() {
    fillPrices(loadStoredPrices() || E.DEFAULT_PRICES.map(copyPrice));
    showRuns();
    $("btn-run").addEventListener("click", run);
    $("btn-sample").addEventListener("click", function () { loadSample(E.SAMPLE_CSV); });
    $("btn-sample-jsonl").addEventListener("click", function () { loadSample(E.SAMPLE_JSONL); });
    $("btn-clear").addEventListener("click", function () {
      sampleText = null;
      $("input").value = "";
      $("sample-flag").classList.add("hidden");
      $("results-empty").textContent = "Paste a log, drop a file, or load the sample data.";
      $("results-empty").classList.remove("hidden");
      $("results-body").classList.add("hidden");
      $("detail").classList.add("hidden");
      lastResult = null;
    });
    $("btn-add-price").addEventListener("click", function () {
      var row = priceRow({ match: "model-name", input: 1, cached: 0.1, write: 1.25, output: 5 }, false);
      var star = null;
      var trs = $("price-body").querySelectorAll("tr");
      for (var i = 0; i < trs.length; i++) {
        var match = trs[i].querySelector("input");
        if (match && match.value.trim() === "*") star = trs[i];
      }
      if (star) $("price-body").insertBefore(row, star);
      else $("price-body").appendChild(row);
    });
    $("btn-reset-prices").addEventListener("click", function () {
      try { localStorage.removeItem(PRICE_KEY); } catch (e) {}
      fillPrices(E.DEFAULT_PRICES.map(copyPrice));
      toast("Example prices restored");
    });
    $("btn-copy").addEventListener("click", function () {
      if (!lastResult || lastResult.error) return toast("Estimate first");
      var md = reportMarkdown(lastResult);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(md).then(function () { toast("Copied summary"); }, function () { toast("Clipboard blocked"); });
      } else toast("Clipboard blocked");
    });
    $("file").addEventListener("change", function (e) {
      var f = e.target.files && e.target.files[0];
      if (!f) return;
      readFile(f);
    });
    var drop = $("drop");
    ["dragenter", "dragover"].forEach(function (name) {
      drop.addEventListener(name, function (e) {
        e.preventDefault();
        drop.classList.add("drag");
      });
    });
    ["dragleave", "drop"].forEach(function (name) {
      drop.addEventListener(name, function (e) {
        e.preventDefault();
        drop.classList.remove("drag");
      });
    });
    drop.addEventListener("drop", function (e) {
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (!f) return;
      readFile(f);
    });
    $("input").addEventListener("input", function () {
      if (sampleText != null && $("input").value !== sampleText) $("sample-flag").classList.add("hidden");
    });
  }

  function readFile(f) {
    var reader = new FileReader();
    reader.onload = function () {
      sampleText = null;
      $("sample-flag").classList.add("hidden");
      $("input").value = String(reader.result || "");
      run();
    };
    reader.readAsText(f);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bind);
  else bind();

  window.__ABL_PCM__ = E.estimate;
  window.__ABL_PCM_MD__ = reportMarkdown;
})();
