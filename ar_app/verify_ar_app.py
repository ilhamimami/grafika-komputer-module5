
"""Automated browser verification for the Lazzaretto di Verona AR Explainer.

Checks:
- model-viewer loads and renders the GLB
- all hotspots from hotspots.json are injected
- hotspot buttons open the information panel
- Indonesian/English language toggle works
- quiz mode selects a valid target
- no uncaught JavaScript errors

Run:
    python verify_ar_app.py
"""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

BASE_URL = (
    sys.argv[1]
    if len(sys.argv) > 1
    else "http://localhost:8743"
)

HERE = Path(__file__).resolve().parent
ASSETS_DIR = HERE / "assets"
HOTSPOTS_FILE = ASSETS_DIR / "hotspots.json"
SCREENSHOT_DIR = HERE / "screenshots"

_checks = 0


def check(name, condition):
    global _checks

    status = "ok" if condition else "FAIL"
    print(f"[{status}] {name}")

    if not condition:
        raise AssertionError(f"Failed: {name}")

    _checks += 1


def load_hotspots():
    if not HOTSPOTS_FILE.exists():
        raise FileNotFoundError(
            f"File tidak ditemukan: {HOTSPOTS_FILE}"
        )

    with open(HOTSPOTS_FILE, "r", encoding="utf-8") as file:
        data = json.load(file)

    hotspots = data.get("hotspots", [])

    if not hotspots:
        raise ValueError("Daftar hotspot kosong.")

    return data, hotspots


def main():
    SCREENSHOT_DIR.mkdir(exist_ok=True)

    data, hotspots = load_hotspots()
    page_errors = []

    print("\n=== LAZZARETTO AR APP VERIFICATION ===")
    print(f"Model: {data.get('model', 'not specified')}")
    print(f"Hotspots in JSON: {len(hotspots)}")

    with sync_playwright() as p:
        browser = p.chromium.launch(
            args=[
                "--use-gl=swiftshader",
                "--enable-webgl",
                "--ignore-gpu-blocklist",
            ]
        )

        page = browser.new_page(
            viewport={"width": 390, "height": 800}
        )

        page.on(
            "pageerror",
            lambda exc: page_errors.append(str(exc))
        )

        response = page.goto(
            f"{BASE_URL}/index.html",
            wait_until="networkidle",
            timeout=30000,
        )

        check(
            "web page responds successfully",
            response is not None and response.ok
        )

        page.wait_for_timeout(3000)

        # 1. Check model-viewer
        mv = page.evaluate("""
            () => {
                const el = document.querySelector("model-viewer");

                return {
                    exists: !!el,
                    loaded: el ? el.loaded : false,
                    visible: el ? el.modelIsVisible : false,
                    canvas: !!(
                        el &&
                        el.shadowRoot &&
                        el.shadowRoot.querySelector("canvas")
                    )
                };
            }
        """)

        check("model-viewer element exists", mv["exists"])
        check("3D model loaded", mv["loaded"])
        check("3D model is visible", mv["visible"])
        check("WebGL canvas created", mv["canvas"])

        # 2. Check hotspots against JSON
        actual_slots = page.evaluate("""
            () => Array.from(
                document.querySelectorAll(
                    "model-viewer button[slot^='hotspot-']"
                )
            ).map(button => button.getAttribute("slot"))
        """)

        check(
            f"all {len(hotspots)} hotspot buttons injected",
            len(actual_slots) == len(hotspots)
        )

        for hotspot in hotspots:
            hotspot_id = hotspot["id"]
            slot_name = f"hotspot-{hotspot_id}"

            check(
                f"hotspot '{hotspot_id}' exists",
                slot_name in actual_slots
            )

        # 3. Check AR button
        check(
            "AR launch button exists",
            page.evaluate(
                "!!document.getElementById('ar-button')"
            )
        )

        # 4. Test each hotspot and information panel
        for hotspot in hotspots:
            hotspot_id = hotspot["id"]
            selector = (
                f"model-viewer button[slot='hotspot-{hotspot_id}']"
            )

            page.locator(selector).click(force=True)
            page.wait_for_timeout(250)

            panel_hidden = page.evaluate("""
                () => document.getElementById(
                    "info-panel"
                ).hidden
            """)

            title = page.locator("#info-title").inner_text()

            check(
                f"clicking '{hotspot_id}' opens information panel",
                not panel_hidden and len(title.strip()) > 0
            )

            page.locator("#info-close").click()

        # 5. Test language toggle
        first_hotspot = hotspots[0]
        first_selector = (
            "model-viewer button[slot='hotspot-"
            + first_hotspot["id"]
            + "']"
        )

        page.locator(first_selector).click(force=True)
        page.wait_for_timeout(200)

        title_before = page.locator("#info-title").inner_text()

        page.locator("#info-close").click()
        page.locator("#lang-toggle").click()
        page.locator(first_selector).click(force=True)
        page.wait_for_timeout(200)

        title_after = page.locator("#info-title").inner_text()

        check(
            "language toggle changes hotspot title",
            title_before != title_after
        )

        page.locator("#info-close").click()

        # 6. Test quiz mode
        page.locator("#quiz-toggle").click()
        page.wait_for_timeout(300)

        quiz_visible = page.evaluate("""
            () => !document.getElementById(
                "quiz-banner"
            ).hidden
        """)

        quiz_target = page.locator("#quiz-target").inner_text()

        check(
            "quiz mode is activated",
            quiz_visible
        )

        check(
            "quiz target is displayed",
            len(quiz_target.strip()) > 0
        )

        # Check that the displayed target matches one of the JSON hotspots.
        target_names = [
            hotspot.get("name_id", "")
            for hotspot in hotspots
        ] + [
            hotspot.get("name_en", "")
            for hotspot in hotspots
        ]

        check(
            "quiz target matches a hotspot in JSON",
            quiz_target.strip() in target_names
        )

        # Save overview screenshot
        page.screenshot(
            path=str(
                SCREENSHOT_DIR / "m5_ar_overview.png"
            ),
            full_page=True
        )

        # 7. Check JavaScript errors
        check(
            "no uncaught JavaScript errors",
            len(page_errors) == 0
        )

        if page_errors:
            print("\nJavaScript errors:")
            for error in page_errors:
                print("-", error)

        browser.close()

    print(f"\nALL CHECKS PASSED ({_checks} ok)")
    print(
        "NOTE: Actual WebXR / Android Scene Viewer / "
        "iOS Quick Look must still be tested on a real phone."
    )


if __name__ == "__main__":
    main()
