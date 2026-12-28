#!/usr/bin/env python3
"""Headless browser check of /agent-scaffolder/.
Usage: python3 tests/agent-scaffolder-e2e.py [--chrome /usr/bin/google-chrome]
"""
import functools
import http.server
import pathlib
import sys
import threading
import zipfile

from playwright.sync_api import sync_playwright

LABS = pathlib.Path(__file__).resolve().parent.parent
chrome = sys.argv[sys.argv.index("--chrome") + 1] if "--chrome" in sys.argv else "/usr/bin/google-chrome"
ART = pathlib.Path("/opt/cursor/artifacts")
ART.mkdir(parents=True, exist_ok=True)

srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(LABS)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
base = "http://127.0.0.1:%d/" % srv.server_address[1]
fails, requests, errors = [], [], []


def check(name, ok, detail=""):
    print(("PASS " if ok else "FAIL ") + name + (" — " + detail if detail else ""))
    if not ok:
        fails.append(name)


with sync_playwright() as p:
    b = p.chromium.launch(executable_path=chrome)
    pg = b.new_page(accept_downloads=True, viewport={"width": 1280, "height": 900})
    pg.on("request", lambda r: requests.append(r.url))
    def on_console(m):
        if m.type != "error":
            return
        loc = ""
        try:
            loc = str(m.location)
        except Exception:
            loc = ""
        if "favicon.ico" in m.text or "favicon.ico" in loc:
            return
        errors.append(m.text)
    pg.on("console", on_console)
    pg.on("pageerror", lambda e: errors.append(str(e)))

    pg.goto(base)
    pg.screenshot(path=str(ART / "hub.png"), full_page=False)
    check("hub links scaffolder", pg.locator('a.open[href="agent-scaffolder/"]').count() == 1)
    pg.click('a.open[href="agent-scaffolder/"]')
    pg.wait_for_selector("#step-1")
    n_before = len(requests)

    pg.click('[data-preset="weather"]')
    check("preset fills name", pg.input_value("#f-name") == "Sky Desk")
    pg.fill("#f-does", pg.input_value("#f-does") + " Keep answers short.")
    pg.click("#btn-to-review")
    pg.wait_for_selector("#step-2:not(.hidden)")
    prompt = pg.input_value("#master-prompt")
    check("manual review shows master prompt", "Sky Desk" in prompt and "Keep answers short." in prompt)
    pg.fill("#master-prompt", prompt + "\n\nEdited in review: mention the city name.")
    pg.fill("#version-name", "Weather helper v1")
    pg.click("#btn-save-version")
    pg.wait_for_selector(".version-row")
    check("saved prompt version listed", "Weather helper v1" in pg.inner_text("#version-list"))
    pg.fill("#master-prompt", "temporary overwrite")
    pg.click(".version-row button:text('Restore')")
    restored = pg.input_value("#master-prompt")
    check("restore brings edited prompt back", "Edited in review: mention the city name." in restored)
    pg.screenshot(path=str(ART / "prompt-review.png"), full_page=False)

    pg.click("#btn-to-generate")
    pg.wait_for_selector("#step-3:not(.hidden)")
    files = pg.locator("#file-pick option").all_text_contents()
    check("preview lists core files", any(f.endswith("agent.py") for f in files) and any(f.endswith("prompts/master_prompt.md") for f in files), str(files))
    pg.select_option("#file-pick", next(f for f in files if f.endswith("prompts/master_prompt.md")))
    preview = pg.input_value("#file-preview")
    check("preview includes edited prompt", "Edited in review: mention the city name." in preview)
    pg.screenshot(path=str(ART / "scaffold-preview.png"), full_page=False)

    with pg.expect_download() as dlinfo:
        pg.click("#btn-download-zip")
    download = dlinfo.value
    zip_path = ART / "sky-desk.zip"
    download.save_as(str(zip_path))
    with zipfile.ZipFile(zip_path) as zf:
        names = zf.namelist()
        bad = zf.testzip()
        prompt_md = zf.read("sky-desk/prompts/master_prompt.md").decode("utf-8")
    check("zip is valid", bad is None, str(bad))
    check("zip has agent.py and master prompt", "sky-desk/agent.py" in names and "sky-desk/prompts/master_prompt.md" in names, ", ".join(names))
    check("zip prompt kept the review edit", "Edited in review: mention the city name." in prompt_md)

    scan_requests = requests[n_before:]
    external = [u for u in scan_requests if not (u.startswith(base) or u.startswith("blob:") or u.startswith("data:"))]
    check("no external network requests during the flow", not external, str(external))
    check("no console errors / CSP violations", not errors, str(errors))

    mobile = b.new_page(viewport={"width": 390, "height": 844})
    mobile.goto(base + "agent-scaffolder/")
    mobile.screenshot(path=str(ART / "scaffolder-mobile.png"), full_page=False)
    check("mobile layout still shows intake", mobile.locator("#step-1").is_visible())
    mobile.close()
    b.close()

srv.shutdown()
sys.exit(1 if fails else 0)
