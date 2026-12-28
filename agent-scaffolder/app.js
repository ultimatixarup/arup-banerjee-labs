/**
 * Agent Scaffolding Builder UI. All work stays in this tab.
 * No fetch, no analytics, no uploads.
 */
(function () {
  "use strict";
  var E = window.AgentScaffolder;
  var intake = E.defaultIntake();
  var masterPrompt = "";
  var project = null;
  var reviewed = false;
  var storage = window.localStorage;

  function $(id) { return document.getElementById(id); }

  function toast(msg) {
    var t = $("toast");
    if (!t) return;
    t.textContent = msg;
    t.classList.add("show");
    setTimeout(function () { t.classList.remove("show"); }, 2200);
  }

  function showStep(n) {
    [1, 2, 3].forEach(function (i) {
      $("step-" + i).classList.toggle("hidden", i !== n);
      $("pill-" + i).classList.toggle("on", i === n);
    });
    window.scrollTo(0, 0);
  }

  function readForm() {
    intake.name = $("f-name").value.trim();
    intake.role = $("f-role").value.trim();
    intake.domain = $("f-domain").value.trim();
    intake.does = $("f-does").value.trim();
    intake.refuses = $("f-refuses").value.trim();
    intake.mcpStub = $("f-mcp").checked;
    intake.rateLimit = $("f-rate").value;
    intake.host = $("f-host").value;
    intake.inputRules = $("f-input-rules").value.trim();
    intake.outputRules = $("f-output-rules").value.trim();
    intake.flightRecorder = $("f-flight").checked;
    intake.evalCases = $("f-evals").value.trim();
    var cards = $("tool-list").querySelectorAll(".tool-card");
    intake.tools = [];
    for (var i = 0; i < cards.length; i++) {
      intake.tools.push({
        name: cards[i].querySelector("[data-k=name]").value.trim(),
        purpose: cards[i].querySelector("[data-k=purpose]").value.trim(),
        endpoint: cards[i].querySelector("[data-k=endpoint]").value.trim(),
        inputs: cards[i].querySelector("[data-k=inputs]").value.trim(),
        mode: cards[i].querySelector("[data-k=mode]").value,
        mcp: cards[i].querySelector("[data-k=mcp]").checked
      });
    }
    intake = E.normalizeIntake(intake);
    return intake;
  }

  function fillForm(src) {
    intake = E.normalizeIntake(src);
    $("f-name").value = intake.name;
    $("f-role").value = intake.role;
    $("f-domain").value = intake.domain;
    $("f-does").value = intake.does;
    $("f-refuses").value = intake.refuses;
    $("f-mcp").checked = intake.mcpStub;
    $("f-rate").value = intake.rateLimit;
    $("f-host").value = intake.host;
    $("f-input-rules").value = intake.inputRules;
    $("f-output-rules").value = intake.outputRules;
    $("f-flight").checked = intake.flightRecorder;
    $("f-evals").value = intake.evalCases;
    renderTools();
  }

  function renderTools() {
    var box = $("tool-list");
    box.innerHTML = "";
    intake.tools.forEach(function (tool, idx) {
      var card = document.createElement("div");
      card.className = "tool-card";
      card.innerHTML =
        '<div class="form-grid">' +
          '<div><label class="field-label">Tool name</label><input class="mini-input" data-k="name" /></div>' +
          '<div><label class="field-label">Read-only or action</label><select class="input mode-select" data-k="mode"><option value="read">Read-only</option><option value="action">Action</option></select></div>' +
          '<div class="span-2"><label class="field-label">Plain-English purpose</label><input class="mini-input" data-k="purpose" /></div>' +
          '<div class="span-2"><label class="field-label">Endpoint</label><input class="mini-input" data-k="endpoint" /></div>' +
          '<div class="span-2"><label class="field-label">Inputs</label><input class="mini-input" data-k="inputs" /></div>' +
          '<div class="span-2"><label class="check-item"><input type="checkbox" data-k="mcp" /> MCP tool stub for this tool</label></div>' +
        "</div>" +
        '<div class="tool-actions"><button type="button" class="ghost" data-remove="' + idx + '">Remove tool</button></div>';
      card.querySelector("[data-k=name]").value = tool.name;
      card.querySelector("[data-k=purpose]").value = tool.purpose;
      card.querySelector("[data-k=endpoint]").value = tool.endpoint;
      card.querySelector("[data-k=inputs]").value = tool.inputs;
      card.querySelector("[data-k=mode]").value = tool.mode;
      card.querySelector("[data-k=mcp]").checked = !!tool.mcp;
      box.appendChild(card);
    });
  }

  function persistDraft() {
    var registry = E.loadRegistry(storage);
    registry.draft = { intake: readForm(), masterPrompt: $("master-prompt").value };
    E.saveRegistry(storage, registry);
  }

  function renderVersions() {
    var registry = E.loadRegistry(storage);
    var box = $("version-list");
    box.innerHTML = "";
    if (!registry.versions.length) {
      box.innerHTML = '<p class="hint">No saved versions yet.</p>';
      return;
    }
    registry.versions.forEach(function (v) {
      var row = document.createElement("div");
      row.className = "version-row";
      row.innerHTML = "<div><strong></strong><div class='meta'></div></div><div class='toolbar'></div>";
      row.querySelector("strong").textContent = v.name;
      row.querySelector(".meta").textContent = v.savedAt;
      var view = document.createElement("button");
      view.type = "button";
      view.textContent = "View";
      view.addEventListener("click", function () {
        $("master-prompt").value = v.masterPrompt;
        toast("Loaded " + v.name);
      });
      var restore = document.createElement("button");
      restore.type = "button";
      restore.textContent = "Restore";
      restore.addEventListener("click", function () {
        fillForm(v.intake);
        $("master-prompt").value = v.masterPrompt;
        masterPrompt = v.masterPrompt;
        reviewed = false;
        toast("Restored " + v.name);
      });
      row.querySelector(".toolbar").appendChild(view);
      row.querySelector(".toolbar").appendChild(restore);
      box.appendChild(row);
    });
  }

  function downloadBlob(filename, blob) {
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }

  function copyText(text, okMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast(okMsg); }).catch(function () { fallbackCopy(text, okMsg); });
    } else fallbackCopy(text, okMsg);
  }

  function fallbackCopy(text, okMsg) {
    var ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand("copy"); toast(okMsg); } catch (e) { toast("Copy failed"); }
    ta.remove();
  }

  function renderFiles() {
    var sel = $("file-pick");
    sel.innerHTML = "";
    if (!project) return;
    Object.keys(project.files).sort().forEach(function (name) {
      var opt = document.createElement("option");
      opt.value = name;
      opt.textContent = name;
      sel.appendChild(opt);
    });
    if (sel.options.length) {
      sel.selectedIndex = 0;
      $("file-preview").value = project.files[sel.value];
    }
  }

  $("copy-warn").textContent = (window.LABS_PRIVATE_REPORT_LINE || E.PRIVATE_LINE) +
    " Copying the Master Prompt is for pasting into Copilot, Claude, or Cursor. Redact secrets first.";

  $("preset-row").addEventListener("click", function (ev) {
    var btn = ev.target.closest("[data-preset]");
    if (!btn) return;
    var preset = E.PRESETS[btn.getAttribute("data-preset")];
    if (!preset) return;
    fillForm(preset.intake);
    $("preset-flag").classList.remove("hidden");
    $("intake-status").textContent = "Loaded preset: " + preset.label;
    persistDraft();
  });

  $("btn-reset").addEventListener("click", function () {
    fillForm(E.defaultIntake());
    $("preset-flag").classList.add("hidden");
    $("intake-status").textContent = "";
    persistDraft();
  });

  $("btn-add-tool").addEventListener("click", function () {
    readForm();
    intake.tools.push(E.emptyTool());
    renderTools();
  });

  $("tool-list").addEventListener("click", function (ev) {
    var btn = ev.target.closest("[data-remove]");
    if (!btn) return;
    readForm();
    var idx = parseInt(btn.getAttribute("data-remove"), 10);
    intake.tools.splice(idx, 1);
    if (!intake.tools.length) intake.tools.push(E.emptyTool());
    renderTools();
  });

  $("btn-to-review").addEventListener("click", function () {
    var check = E.validateIntake(readForm());
    if (!check.ok) {
      $("intake-status").textContent = check.errors.join(" ");
      return;
    }
    masterPrompt = E.assembleMasterPrompt(check.intake);
    $("master-prompt").value = masterPrompt;
    reviewed = false;
    persistDraft();
    renderVersions();
    showStep(2);
  });

  $("btn-rebuild-prompt").addEventListener("click", function () {
    masterPrompt = E.assembleMasterPrompt(readForm());
    $("master-prompt").value = masterPrompt;
    reviewed = false;
    $("review-status").textContent = "Master Prompt rebuilt from the intake. Review it again before generating.";
  });

  $("master-prompt").addEventListener("input", function () {
    reviewed = false;
  });

  $("btn-copy-prompt").addEventListener("click", function () {
    copyText($("master-prompt").value, "Master Prompt copied");
  });

  $("btn-save-version").addEventListener("click", function () {
    var name = $("version-name").value.trim() || ($("f-name").value.trim() || "Untitled prompt");
    E.savePromptVersion(storage, name, $("master-prompt").value, readForm());
    renderVersions();
    $("review-status").textContent = "Saved version: " + name;
    toast("Prompt version saved");
  });

  $("btn-export-json").addEventListener("click", function () {
    var text = E.exportRegistry(E.loadRegistry(storage), "json");
    downloadBlob("prompt-registry.json", new Blob([text], { type: "application/json" }));
  });

  $("btn-export-md").addEventListener("click", function () {
    var text = E.exportRegistry(E.loadRegistry(storage), "md");
    downloadBlob("prompt-registry.md", new Blob([text], { type: "text/markdown" }));
  });

  $("import-file").addEventListener("change", function () {
    var file = $("import-file").files && $("import-file").files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var versions = E.importRegistry(String(reader.result || ""));
        var registry = E.loadRegistry(storage);
        registry.versions = versions.concat(registry.versions);
        E.saveRegistry(storage, registry);
        renderVersions();
        toast("Imported " + versions.length + " version(s)");
      } catch (err) {
        $("review-status").textContent = "Import failed: " + err.message;
      }
    };
    reader.readAsText(file);
  });

  $("btn-clear-registry").addEventListener("click", function () {
    var registry = E.loadRegistry(storage);
    registry.versions = [];
    E.saveRegistry(storage, registry);
    renderVersions();
    toast("Saved versions cleared");
  });

  $("btn-back-intake").addEventListener("click", function () { showStep(1); });

  $("btn-to-generate").addEventListener("click", function () {
    var prompt = $("master-prompt").value.trim();
    if (!prompt) {
      $("review-status").textContent = "Review the Master Prompt before generating.";
      return;
    }
    reviewed = true;
    masterPrompt = prompt;
    project = E.generateProject(readForm(), masterPrompt);
    if (!project.ok) {
      $("review-status").textContent = project.errors.join(" ");
      return;
    }
    persistDraft();
    renderFiles();
    $("gen-status").textContent = "Generated " + Object.keys(project.files).length + " files for " + E.hostLabel(project.intake.host) + ".";
    showStep(3);
  });

  $("file-pick").addEventListener("change", function () {
    if (!project) return;
    $("file-preview").value = project.files[$("file-pick").value] || "";
  });

  $("btn-copy-file").addEventListener("click", function () {
    copyText($("file-preview").value, "File copied");
  });

  $("btn-download-zip").addEventListener("click", function () {
    if (!project) return;
    var bytes = E.zipStore(project.files);
    downloadBlob(project.slug + ".zip", new Blob([bytes], { type: "application/zip" }));
    $("gen-status").textContent = "Downloaded " + project.slug + ".zip (" + bytes.length + " bytes).";
  });

  $("btn-back-review").addEventListener("click", function () { showStep(2); });

  document.querySelector(".step-nav").addEventListener("click", function (ev) {
    var btn = ev.target.closest("[data-step]");
    if (!btn) return;
    var n = parseInt(btn.getAttribute("data-step"), 10);
    if (n === 2 && !$("master-prompt").value) {
      var check = E.validateIntake(readForm());
      if (!check.ok) { $("intake-status").textContent = check.errors.join(" "); showStep(1); return; }
      $("master-prompt").value = E.assembleMasterPrompt(check.intake);
    }
    if (n === 3 && !reviewed) {
      $("review-status").textContent = "Manual prompt review is required before generating.";
      showStep(2);
      return;
    }
    showStep(n);
  });

  var registry = E.loadRegistry(storage);
  if (registry.draft && registry.draft.intake) fillForm(registry.draft.intake);
  else fillForm(E.defaultIntake());
  if (registry.draft && registry.draft.masterPrompt) $("master-prompt").value = registry.draft.masterPrompt;
  renderVersions();
})();
