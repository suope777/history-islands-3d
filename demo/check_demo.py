#!/usr/bin/env python
"""3D Demo 的 Playwright 目检脚本（开发/验收用，不是最终 E2E）。"""
from __future__ import annotations

import pathlib
import sys
import time

from playwright.sync_api import sync_playwright

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

ROOT = pathlib.Path(__file__).resolve().parents[1]
HTML = ROOT / "3D海盗要塞-试看.html"
OUT = ROOT / "tests" / "screenshots"
OUT.mkdir(parents=True, exist_ok=True)


def open_page(p, width=1600, height=900):
    browser = p.chromium.launch(
        headless=True,
        args=[
            "--use-gl=angle",
            "--use-angle=swiftshader",
            "--enable-unsafe-swiftshader",
            "--enable-webgl",
            "--ignore-gpu-blocklist",
            "--disable-dev-shm-usage",
        ],
    )
    page = browser.new_page(viewport={"width": width, "height": height}, device_scale_factor=1)
    logs = []
    errors = []
    page.on("console", lambda m: logs.append(f"[{m.type}] {m.text}"))
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(HTML.as_uri(), wait_until="load")
    page.wait_for_function("window.__pirateDemo && (window.__pirateDemo.ready || window.__pirateDemo.error)", timeout=90000)
    state = page.evaluate("() => ({ready:window.__pirateDemo.ready,error:window.__pirateDemo.error})")
    print("state", state)
    print("errors", errors)
    if logs:
        print("logs", logs[-8:])
    if not state["ready"]:
        txt = page.locator("#error").inner_text()
        print("errorBox", txt)
        page.screenshot(path=str(OUT / "demo-error.png"))
        browser.close()
        raise SystemExit(1)
    page.wait_for_timeout(1200)
    return browser, page, errors


def main():
    with sync_playwright() as p:
        browser, page, errors = open_page(p)
        info = page.evaluate("""() => {
          const c = document.getElementById('scene');
          const gl = c.getContext('webgl2') || c.getContext('webgl');
          return {size: [c.width, c.height], version: gl ? gl.getParameter(gl.VERSION) : 'none',
                  renderer: gl ? gl.getParameter(gl.RENDERER) : 'none',
                  loading: !!document.getElementById('loading'), tags: [...document.querySelectorAll('.tag')].map(e=>[e.textContent, getComputedStyle(e).opacity])};
        }""")
        print("info", info)
        page.screenshot(path=str(OUT / "demo-overview-1600.png"))

        page.locator('[data-view="castle"]').click()
        page.wait_for_timeout(1500)
        page.screenshot(path=str(OUT / "demo-castle-1600.png"))

        page.locator('[data-view="fleet"]').click()
        page.wait_for_timeout(1500)
        page.screenshot(path=str(OUT / "demo-fleet-1600.png"))

        page.locator('[data-view="overview"]').click()
        page.wait_for_timeout(1400)
        page.locator('[data-ship="raid"]').click()
        page.wait_for_timeout(600)
        page.screenshot(path=str(OUT / "demo-raid-1600.png"))
        page.locator('[data-attack="red"]').click()
        page.wait_for_timeout(2600)
        page.screenshot(path=str(OUT / "demo-attack-1600.png"))
        page.wait_for_timeout(1300)
        print("busy after 3900", page.evaluate("() => window.__pirateDemo.busy"))
        page.screenshot(path=str(OUT / "demo-impact-1600.png"))
        page.wait_for_timeout(3000)
        print("busy after 6900", page.evaluate("() => window.__pirateDemo.busy"))
        print("hits", page.evaluate("() => window.__pirateDemo.hits"))
        page.wait_for_timeout(700)
        page.screenshot(path=str(OUT / "demo-after-1600.png"))
        print("final errors", page.evaluate("() => window.__pirateDemo.error"))
        assert not errors, errors
        assert page.evaluate("() => window.__pirateDemo.hits") == 3
        assert page.evaluate("() => window.__pirateDemo.busy") is False
        assert page.evaluate("() => window.__pirateDemo.error") is None
        browser.close()


if __name__ == "__main__":
    main()
