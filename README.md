# Arup Banerjee Labs

Free-forever, client-side scorecards:

1. `agent-scaffolder/` — Agent Scaffolding Builder: templated plain-English intake, mandatory Master Prompt review with a local Prompt Registry, and a downloadable plain-Python agent scaffold (no LangChain / LangGraph). 100% client-side, `connect-src 'none'`. Fixture check: `node tests/agent-scaffolder.test.js`.
2. `agent-health-checker/` — AI Agent Health Checker: config / prompt mode (8 engineering checks + 9 customer-safety checks) and chat-transcript mode (9 checks). Heuristic keyword checker, not a security audit.
3. `cloud-bill-smell/` — Cloud Bill Smell Detector (user-owned CSV/JSON only)
4. `observability-gap-finder/` — Observability Gap Finder
5. `prompt-cache-miss/` — Prompt Cache Miss Estimator. Paste a CSV, JSON, or JSONL usage log; count likely prompt-cache misses at 5 minutes, 30 minutes, and 1 hour; estimate the extra spend with an editable price table. Heuristic, not a billing statement. No upload, no signup, no analytics. `connect-src 'none'`. Fixture check: `node tests/prompt-cache-miss.test.js`.
6. `glp1-support/` — GLP-1 Support (free, private organizer; not medical advice)
7. `case-study/` — Controlled local test of a scripted chatbot for a fictional business (Example Family Dental); not a real customer
8. `playbook/` — The Agentic AI Career Playbook. Free, static, no signup, nothing to buy. Module 1 is available; modules 2–4 have coming-soon pages; modules 5–8 are listed on the playbook index only.

Hub: `index.html`

## The Agentic AI Career Playbook (`playbook/`)

A free, browser-only playbook for anyone who can communicate. Module 1 includes the Hands-Off Challenge, a Brief Card, and an Ownership Log.

Privacy: the Hands-Off Challenge, Brief Card, and Ownership Log stay in localStorage (`abl_playbook_m1`), with a visible “Clear my data” button and copy-as-text. That text is never sent (`connect-src 'none'`). The landing page and modules can send anonymous, cookieless step counts (fixed labels only; see `shared/EVENTS.md`) once `GOATCOUNTER_CODE` is set. Terms and Privacy do not load the counter. Bug cards download from a Blob in the browser. Share images live in `playbook/img/`.

## GLP-1 Support (`glp1-support/`)

A free, browser-only organizer for people on, changing, or coming off GLP-1 medicines (Wegovy, Ozempic, Zepbound, Mounjaro and similar).
Educational/organizing tool only — it does not diagnose, suggest doses, or recommend medication changes, and never points to sources of medication.

- Daily symptom / side-effect log (dose field is "as written on your prescription" only), red-flag alert, 7-day summary, CSV export
- Protein / fluids / fiber checklist with commonly cited general ranges (linked sources, "ask your clinician")
- Strength & muscle-preservation checklist + weekly activity tracker (CDC general guideline)
- Maintenance / coming-off planner with 30/60/90-day check-ins (download as .txt)
- Insurance, prior-auth & refill question checklist + reminders
- "Questions for my prescriber" generator (copy / download / print)

Privacy: localStorage only (`abl_glp1_*` keys), "Clear my data" button, export-to-CSV, no analytics, no email signup, no network calls
(a Content-Security-Policy with `connect-src 'none'` enforces this). Sources (FDA, DailyMed, MedlinePlus, NIDDK, CDC, peer-reviewed) are listed on the page.

## Usage counts, updates signup and feedback (all optional)

All account values live in one file: **`shared/labs-config.js`**. `GOATCOUNTER_CODE` is `arup-labs`. Counts are sent only from `https://ultimatixarup.github.io`. `LIST_FORM_ACTION`, `FEEDBACK_FORM_URL`, and `GLP1_FEEDBACK_FORM_URL` are still placeholders, so signup and feedback stay off.

- **Counts** (`shared/labs-counts.js`, [GoatCounter](https://www.goatcounter.com/), cookieless): hub, case study, the three dev
  tools, and the playbook (landing page and modules 1–4). Sent: the page path, plus the fixed events in `shared/EVENTS.md`
  (section reached, scroll depth, buttons, sample vs own input, score range). Never sent: pasted text, findings, secrets,
  account IDs, names, costs, agent tool names, page title, referrer, query string. Only on `https://ultimatixarup.github.io`;
  skipped with Do Not Track / Global Privacy Control. Live site code: `arup-labs`.
- **Get updates** (`shared/labs-forms.js`): optional email form on the hub and the three dev tools, posting to a double-opt-in list
  (Buttondown). Opens in a new tab; the tools work the same without it.
- **Share feedback / testimonial**: a link to a separate hosted form. Nothing is published automatically; quotes are hand-approved
  and only used with the OK-to-quote box ticked.
- **GLP-1 Support**: no counts, no email signup. Only a plain link to a separate usability form (no health questions).
- **Prompt Cache Miss Estimator**: no counts and no signup. The usage log stays in the tab (`connect-src 'none'`). The hub link to it is a normal `nav_clicked` / `prompt-cache-miss` event; the tool page does not load the counter.
- **Agent Scaffolding Builder**: no counts and no signup. Intake answers and saved prompt versions stay in the tab / localStorage (`connect-src 'none'`). The zip is built in the browser.

Test the counting allow-list: `node tests/labs-counts.test.js` (no network; checks that nothing but the fixed strings in `shared/EVENTS.md` can be sent).

## Report a problem

If a check looks wrong, [tell me on GitHub](https://github.com/ultimatixarup/arup-banerjee-labs/issues/new/choose). Please redact secrets before you post. A short snippet is enough — not a full config or bill export.

GLP-1 Support page bugs go on the [GLP-1 form](https://github.com/ultimatixarup/arup-banerjee-labs/issues/new?template=03-glp1-support.yml). Please don’t post personal health information. The tool is not medical advice, and questions about treatment belong with your prescriber.

## Open locally

```bash
cd /workspace/passive-income/labs
python3 -m http.server 8765
# http://127.0.0.1:8765/
```

Or open `index.html` via `file://` (sample fetch may use embedded fallbacks).

## Marketing
`marketing/wave1/` — DRAFT only. Do not auto-publish.

## Zip
`/workspace/passive-income/arup-banerjee-labs.zip`

Maintainer: Arup Kumar Banerjee · Little Elm, Texas · arupkumar.banerjee@gmail.com

Personal project built on my own time. Not affiliated with or endorsed by my employer; views are my own.

## agent-ops-check (browser)

`agent-ops-check/` is the browser version of the open-source [agent-ops-check](https://github.com/ultimatixarup/agent-ops-check) CLI project scan. `agent-ops-check/vendor/` is generated: run `npm run build:labs` in an agent-ops-check checkout next to this repo to refresh it (same rule files as the CLI). The checked-in bundle is that project-scan engine (v0.1.0, rules 2026.10.13). [CLI v0.3.0](https://github.com/ultimatixarup/agent-ops-check/releases/tag/v0.3.0) `config-audit`, the [DATA-SHARING](https://github.com/ultimatixarup/agent-ops-check/blob/v0.3.0/docs/DATA-SHARING.md) checklist, and the Claude Code User-Agent email-leak check are documented on the page as command-line features; this bundle does not include them. The page has a strict CSP (no network), loads no analytics, and keeps everything in the tab.
Headless check: `python3 tests/agent-ops-check-e2e.py ../agent-ops-check` loads the sample zip and compares findings and scores with the CLI.
