/**
 * Offline fixture check for the Agent Scaffolding Builder.
 * Run: node tests/agent-scaffolder.test.js
 */
"use strict";
const fs = require("fs");
const path = require("path");
const os = require("os");
const assert = require("assert");
const { spawnSync } = require("child_process");

const root = path.resolve(__dirname, "..");
const E = require(path.join(root, "agent-scaffolder/engine.js"));

const DISCLAIMER = "This is a personal project created on my own time and equipment, and is not affiliated with or endorsed by my employer.";

assert.ok(E.PRESETS.weather && E.PRESETS.faq && E.PRESETS.inventory);

["weather", "faq", "inventory"].forEach(function (id) {
  const check = E.validateIntake(E.PRESETS[id].intake);
  assert.ok(check.ok, id + " preset should validate: " + check.errors.join("; "));
  const prompt = E.assembleMasterPrompt(check.intake);
  assert.ok(prompt.indexOf(check.intake.name) !== -1);
  assert.ok(/Never submit, send, pay, or delete anything without asking a person to confirm first/.test(prompt));
  assert.ok(prompt.indexOf(DISCLAIMER) !== -1);
  const project = E.generateProject(check.intake, prompt);
  assert.ok(project.ok, project.errors.join("; "));
  const required = [
    "agent.py", "guardrails.py", "flight_recorder.py", "evals.py", "public_chat.py",
    "ops_gate.py", "prompts/master_prompt.md", "prompts/prompt_config.json", "README.md"
  ];
  required.forEach(function (rel) {
    assert.ok(project.files[project.slug + "/" + rel], id + " missing " + rel);
  });
  const blob = Object.keys(project.files).map(function (k) { return project.files[k]; }).join("\n");
  assert.ok(!/langchain/i.test(blob), "generated project must not use LangChain");
  assert.ok(!/langgraph/i.test(blob), "generated project must not use LangGraph");
  assert.ok(!/Bank of America/i.test(blob));
  assert.ok(!/\bbanking\b/i.test(blob));
  assert.ok(project.files[project.slug + "/prompts/master_prompt.md"].indexOf(prompt.trim()) !== -1);

  const zip = E.zipStore(project.files);
  assert.ok(zip.length > 100);
  assert.strictEqual(zip[0], 0x50);
  assert.strictEqual(zip[1], 0x4b);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "asb-"));
  const zipPath = path.join(tmp, "proj.zip");
  fs.writeFileSync(zipPath, Buffer.from(zip));
  const unzip = spawnSync("python3", ["-c", "import zipfile,sys; z=zipfile.ZipFile(sys.argv[1]); z.extractall(sys.argv[2]); print('\\n'.join(z.namelist()))", zipPath, tmp], { encoding: "utf8" });
  assert.strictEqual(unzip.status, 0, unzip.stderr);
  const projDir = path.join(tmp, project.slug);
  required.forEach(function (rel) {
    const py = spawnSync("python3", ["-m", "py_compile", path.join(projDir, rel.endsWith(".py") ? rel : "agent.py")], { encoding: "utf8" });
    if (rel.endsWith(".py")) assert.strictEqual(py.status, 0, rel + " " + py.stderr);
  });
  ["agent.py", "guardrails.py", "flight_recorder.py", "evals.py", "public_chat.py", "ops_gate.py"].forEach(function (rel) {
    const py = spawnSync("python3", ["-m", "py_compile", path.join(projDir, rel)], { encoding: "utf8" });
    assert.strictEqual(py.status, 0, id + " " + rel + " " + py.stderr);
  });
  const gate = spawnSync("python3", ["ops_gate.py"], { cwd: projDir, encoding: "utf8" });
  assert.strictEqual(gate.status, 0, id + " ops_gate failed: " + gate.stdout + gate.stderr);
  const evals = spawnSync("python3", ["evals.py"], { cwd: projDir, encoding: "utf8" });
  assert.strictEqual(evals.status, 0, id + " evals failed: " + evals.stdout + evals.stderr);
});

const edited = E.assembleMasterPrompt(E.PRESETS.weather.intake) + "\n\nExtra review note: keep answers short.";
const editedProj = E.generateProject(E.PRESETS.weather.intake, edited);
assert.ok(editedProj.files[editedProj.slug + "/prompts/master_prompt.md"].indexOf("keep answers short") !== -1);

const mem = {
  data: {},
  getItem: function (k) { return Object.prototype.hasOwnProperty.call(this.data, k) ? this.data[k] : null; },
  setItem: function (k, v) { this.data[k] = String(v); }
};
const v1 = E.savePromptVersion(mem, "Weather v1", "prompt one", E.PRESETS.weather.intake);
const v2 = E.savePromptVersion(mem, "Weather v2", "prompt two", E.PRESETS.weather.intake);
const loaded = E.loadRegistry(mem);
assert.strictEqual(loaded.versions.length, 2);
assert.strictEqual(loaded.versions[0].name, "Weather v2");
assert.ok(E.exportRegistry(loaded, "json").indexOf("prompt two") !== -1);
assert.ok(E.exportRegistry(loaded, "md").indexOf("Weather v1") !== -1);
const imported = E.importRegistry(E.exportRegistry(loaded, "json"));
assert.strictEqual(imported.length, 2);
assert.ok(v1.id && v2.id);

const bad = E.validateIntake({ name: "X", role: "helper", domain: "shop", does: "help", refuses: "refuse", tools: [{ name: "lookup" }] });
assert.ok(bad.ok);
const finance = E.validateIntake({
  name: "Trade Bot", role: "helper", domain: "day trading desk", does: "trade", refuses: "none",
  tools: [{ name: "lookup" }]
});
assert.ok(!finance.ok);

const html = fs.readFileSync(path.join(root, "agent-scaffolder/index.html"), "utf8");
assert.ok(html.indexOf(DISCLAIMER) !== -1, "exact disclaimer");
assert.ok(/connect-src 'none'/.test(html));
assert.ok(html.indexOf("labs-counts.js") === -1);
assert.ok(html.indexOf("labs-forms.js") === -1);
assert.ok(html.indexOf("goatcounter") === -1);
assert.ok(html.indexOf("cdn.") === -1);
assert.ok(!/stripe/i.test(html));
assert.ok(!/work with me/i.test(html));
assert.ok(!/consulting/i.test(html));
assert.ok(!/Bank of America/i.test(html));
assert.ok(!/\bbanking\b/i.test(html));
assert.ok(html.indexOf("Manual prompt review") !== -1);
assert.ok(html.indexOf("Copy Master Prompt") !== -1);
assert.ok(html.indexOf('href="../index.html"') !== -1);

const hub = fs.readFileSync(path.join(root, "index.html"), "utf8");
assert.ok(hub.indexOf("agent-scaffolder/") !== -1, "hub links the tool");

["engine.js", "app.js"].forEach(function (f) {
  const src = fs.readFileSync(path.join(root, "agent-scaffolder", f), "utf8");
  assert.ok(src.indexOf("fetch(") === -1, f + " must not fetch");
  assert.ok(src.indexOf("XMLHttpRequest") === -1);
  assert.ok(src.indexOf("sendBeacon") === -1);
  assert.ok(!/Bank of America/i.test(src));
  assert.ok(!/\bbanking\b/i.test(src));
});

console.log("agent-scaffolder: ALL PASS");
