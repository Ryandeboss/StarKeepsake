"""Real Chromium/WebGL smoke test of the production viewer component.
Uses synthetic artwork, no live API, orders, or customer data."""
from pathlib import Path
import subprocess
import time
import urllib.request
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "visual-test-results"
OUT.mkdir(exist_ok=True)
url = "http://127.0.0.1:4173/tests/product-viewer-fixture.html"
server = subprocess.Popen(["npm", "exec", "--", "vite", "--host", "127.0.0.1", "--port", "4173", "--strictPort"], cwd=ROOT)
try:
    for _ in range(60):
        try:
            with urllib.request.urlopen(url, timeout=1):
                break
        except OSError:
            time.sleep(1)
    else:
        raise RuntimeError("Vite did not start")
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--enable-webgl", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
        page = browser.new_page(viewport={"width": 1100, "height": 1000}, reduced_motion="reduce")
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(url)
        viewport = page.locator(".skp-viewport")
        stage = page.locator(".skp-stage")
        def ready():
            expect(viewport).to_have_attribute("data-gpu", "ready", timeout=20000)
            page.wait_for_timeout(350)
        def shot(name):
            ready()
            viewport.screenshot(path=str(OUT / name), animations="disabled")
        ready()
        page.get_by_role("button", name="Front view").click()
        shot("01-walnut-front-day.png")
        page.get_by_role("button", name="Angled view").click()
        shot("02-walnut-angle-day.png")
        page.get_by_role("button", name="Night mode").click()
        shot("03-walnut-angle-night.png")
        page.get_by_role("button", name="Change finish").click()
        shot("04-black-angle-night.png")
        stage.hover()
        page.mouse.wheel(0, -900)
        expect(page.locator(".skp-zoom input")).not_to_have_value("1")
        page.locator(".skp-zoom input").fill("2.4")
        shot("05-maximum-zoom.png")
        assert viewport.evaluate("(el) => getComputedStyle(el).overflow === 'hidden'")
        page.get_by_role("button", name="Reset view").click()
        expect(page.locator(".skp-zoom input")).to_have_value("1")
        page.get_by_role("button", name="Rear view").click()
        shot("06-black-rear.png")
        assert (OUT / "01-walnut-front-day.png").read_bytes() != (OUT / "02-walnut-angle-day.png").read_bytes()
        assert not errors, errors
        browser.close()
finally:
    server.terminate()
    server.wait(timeout=15)
