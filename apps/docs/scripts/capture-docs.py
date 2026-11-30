#!/usr/bin/env python3
"""Re-shoot the docs in the current look: full-screen desktop captures only (no phone frames), with
the thing each step is about ringed in Mitome's red, so a reader sees where to look.

  uv run --with playwright python apps/docs/scripts/capture-docs.py [owner] [respond]

Same setup as capture-app.py: the local stack (web 5174, API 8797), the demo owner in .env.local
(MITOME_DEMO_EMAIL, MITOME_DEMO_RECOVERY_KEY), sign-in links from .mail/. Nothing secret is printed.
Originals land in .github/assets/captures/wide; convert with scripts/to_webp.sh.
"""
import glob
import os
import re
import sys
import time
from pathlib import Path

from playwright.sync_api import Locator, Page, expect, sync_playwright

ROOT = Path(__file__).resolve().parents[3]
APP = os.environ.get("MITOME_APP", "http://localhost:5174")
API = os.environ.get("MITOME_API", "http://localhost:8797")
OUT = ROOT / ".github/assets/captures/wide"
MAIL = ROOT / ".mail"
SETTLE = 900
DESKTOP = {"viewport": {"width": 1440, "height": 900}, "device_scale_factor": 2}
RING = "#e0452f"


def env(name: str) -> str:
    for line in (ROOT / ".env.local").read_text().splitlines():
        if line.startswith(name + "="):
            return line.split("=", 1)[1].strip()
    sys.exit(f"{name} is missing from .env.local")


def launch(p):
    try:
        return p.chromium.launch()
    except Exception:
        found = sorted(glob.glob(os.path.expanduser("~/Library/Caches/ms-playwright/chromium_headless_shell-*/chrome-headless-shell-*/chrome-headless-shell")))
        return p.chromium.launch(executable_path=found[-1])


def ring(target: Locator | None):
    """Rings the element a step is about (removed again after the shot)."""
    if target is None:
        return
    target.first.scroll_into_view_if_needed()
    target.first.evaluate(
        """(el, color) => {
          el.dataset.docRing = '1';
          el.style.setProperty('outline', `2.5px solid ${color}`, 'important');
          el.style.setProperty('outline-offset', '4px', 'important');
          el.style.setProperty('box-shadow', `0 0 0 9px color-mix(in srgb, ${color} 14%, transparent)`, 'important');
          el.style.setProperty('border-radius', getComputedStyle(el).borderRadius === '0px' ? '8px' : getComputedStyle(el).borderRadius, 'important');
        }""",
        RING,
    )


def unring(page: Page):
    page.evaluate("""document.querySelectorAll('[data-doc-ring]').forEach(el => { delete el.dataset.docRing; el.style.removeProperty('outline'); el.style.removeProperty('outline-offset'); el.style.removeProperty('box-shadow'); })""")


def snap(page: Page, name: str, target: Locator | None = None, wait=SETTLE, full_page=False):
    page.wait_for_timeout(wait)
    try:
        ring(target)
    except Exception as err:  # noqa: BLE001
        print(f"  (no ring for {name}: {str(err).splitlines()[0][:80]})")
    page.wait_for_timeout(150)
    path = OUT / f"{name}.png"
    path.parent.mkdir(parents=True, exist_ok=True)
    page.screenshot(path=str(path), full_page=full_page)
    unring(page)
    width = page.evaluate("document.documentElement.scrollWidth")
    print(f"wide/{name}.png{'  OVERFLOW ' + str(width) if width > page.viewport_size['width'] else ''}")


def step(name: str, fn):
    try:
        fn()
    except Exception as err:  # noqa: BLE001
        print(f"SKIP {name}: {str(err).splitlines()[0][:160]}")


def newest_mail(to: str, after: float, pattern: str, timeout=20) -> str:
    end = time.time() + timeout
    while time.time() < end:
        files = sorted((f for f in MAIL.glob(f"*-{to}.txt") if f.stat().st_mtime >= after), key=lambda f: f.stat().st_mtime)
        if files:
            m = re.search(pattern, files[-1].read_text())
            if m:
                return m.group(0)
        time.sleep(0.4)
    sys.exit(f"No email to {to} arrived")


def sign_in(page: Page, email: str):
    page.goto(f"{APP}/sign-in")
    page.get_by_role("textbox", name="Email").fill(email)
    started = time.time() - 1
    page.get_by_role("button", name="Continue with email").click()
    link = newest_mail(email, started, r"http://(?:localhost|127\.0\.0\.1):\d+/[^\s\"<>]+")
    page.goto(link)
    unlock = page.get_by_role("button", name="Unlock")
    home = page.get_by_role("navigation", name="Main").get_by_role("link", name="Home", exact=True)
    expect(unlock.or_(home)).to_be_visible(timeout=60_000)
    if unlock.is_visible():
        page.get_by_role("textbox").first.fill(env("MITOME_DEMO_RECOVERY_KEY"))
        unlock.click()
        expect(home).to_be_visible(timeout=60_000)


def forms_by_title(page: Page) -> dict:
    forms = page.evaluate(f"fetch('{API}/api/forms', {{credentials: 'include'}}).then(r => r.json()).then(j => j.forms)")
    return {f["title"]: f for f in forms}


def open_tab(page: Page, form_id: str, tab: str):
    page.goto(f"{APP}/forms/{form_id}?tab={tab}")
    expect(page.get_by_role("navigation", name="Form sections")).to_be_visible(timeout=60_000)


# --- The owner's app -----------------------------------------------------------------------------


def owner(browser):
    ctx = browser.new_context(color_scheme="light", **DESKTOP)
    page = ctx.new_page()
    sign_in(page, env("MITOME_DEMO_EMAIL"))
    forms = forms_by_title(page)
    print("forms:", ", ".join(forms))
    party = forms.get("Northwind launch party") or next(iter(forms.values()))
    feedback = forms.get("Product feedback") or party

    def home():
        page.goto(f"{APP}/home")
        snap(page, "owner-home", page.get_by_role("navigation", name="Main"), wait=2000)

    def forms_list():
        page.goto(f"{APP}/forms")
        snap(page, "owner-forms-labels", page.get_by_role("link", name="New form").first, wait=1500)

    def command_menu():
        page.goto(f"{APP}/forms")
        page.wait_for_timeout(1200)
        page.keyboard.press("Meta+k")
        snap(page, "owner-command-menu", page.get_by_role("dialog"), wait=800)
        page.keyboard.press("Escape")

    def new_form():
        page.goto(f"{APP}/forms/new")
        page.get_by_role("textbox", name="Name").fill("Northwind supper club")
        page.get_by_placeholder(re.compile("Where")).fill("The Loft, 12 Admiralty Way, Lagos")
        snap(page, "new-form", page.get_by_role("region", name="What people prove").or_(page.locator("section[aria-labelledby=checks-h]")), wait=1200)
        page.get_by_role("radio", name="Fair draw").click()
        snap(page, "new-form-spots", page.locator("section[aria-labelledby=options-h]"))

    def templates():
        page.goto(f"{APP}/templates")
        snap(page, "owner-templates", None, wait=1500)

    def overview():
        open_tab(page, party["id"], "overview")
        snap(page, "form-overview", page.locator("section[aria-labelledby=midnight-h]"), wait=1500)

    def questions():
        open_tab(page, feedback["id"], "content")
        snap(page, "editor-content", page.get_by_role("button", name="Add").first, wait=1500)

    def check_block():
        open_tab(page, party["id"], "content")
        page.wait_for_timeout(1000)
        page.get_by_role("button", name=re.compile(r"(Confirm|Prove|real person|or older)", re.I)).first.click()
        snap(page, "editor-check", page.get_by_text(re.compile("The form learns")).first.locator("xpath=ancestor::div[1]"), wait=1200)

    def logic():
        open_tab(page, feedback["id"], "logic")
        snap(page, "editor-logic", None, wait=1500)

    def design():
        open_tab(page, party["id"], "theme")
        snap(page, "editor-theme", None, wait=1500)

    def share():
        open_tab(page, party["id"], "share")
        snap(page, "editor-share", page.get_by_role("button", name=re.compile("^Copy")).first, wait=1500)

    def settings_tab():
        open_tab(page, party["id"], "settings")
        snap(page, "editor-settings", None, wait=1500)

    def responses():
        open_tab(page, feedback["id"], "results")
        snap(page, "results-summary", page.get_by_text(re.compile(r"verified on Midnight", re.I)).first, wait=2500)

    def publish_dialog():
        open_tab(page, party["id"], "overview")
        page.get_by_role("button", name=re.compile("^Publish")).first.click()
        snap(page, "editor-publish", page.get_by_role("dialog"), wait=1000)
        page.keyboard.press("Escape")

    def claims():
        page.goto(f"{APP}/claims")
        snap(page, "claims-inbox", None, wait=1500)

    def settings():
        page.goto(f"{APP}/settings")
        snap(page, "settings-workspace", None, wait=1500)

    supper = forms.get("Northwind supper club") or party
    dinner = forms.get("Founders dinner") or party

    def results_views():
        open_tab(page, feedback["id"], "results")
        page.wait_for_timeout(2000)
        page.get_by_role("navigation", name="Results views").get_by_role("button", name="Responses").click()
        snap(page, "results-responses", None, wait=2000)
        open_tab(page, supper["id"], "results")
        page.wait_for_timeout(2000)
        page.get_by_role("navigation", name="Results views").get_by_role("button", name="Guests").click()
        snap(page, "results-guests", None, wait=2000)
        open_tab(page, dinner["id"], "results")
        snap(page, "results-draw", None, wait=3500)

    def event_settings():
        open_tab(page, supper["id"], "settings")
        snap(page, "editor-event-settings", page.get_by_text(re.compile("^Event$|When it happens|Event details")).first.locator("xpath=ancestor::section[1]"), wait=1500)
        open_tab(page, supper["id"], "share")
        snap(page, "editor-share-tickets", page.get_by_text(re.compile("check-in", re.I)).first.locator("xpath=ancestor::section[1]"), wait=1500)

    def add_block():
        open_tab(page, feedback["id"], "content")
        page.wait_for_timeout(1200)
        page.get_by_role("button", name="Add").first.click()
        snap(page, "editor-add-block", page.get_by_role("menu").or_(page.get_by_role("dialog")).first, wait=800)
        page.keyboard.press("Escape")

    def history():
        open_tab(page, feedback["id"], "content")
        page.get_by_role("button", name="Version history").click()
        snap(page, "editor-history", page.get_by_role("dialog"), wait=1500)
        page.keyboard.press("Escape")

    def door():
        page.goto(f"{APP}/check-in/{supper['id']}")
        snap(page, "door-phone-tickets", None, wait=3000)

    def settings_sections():
        for section in ("team", "agents", "domain", "email", "lists", "webhooks"):
            page.goto(f"{APP}/settings#{section}")
            page.wait_for_timeout(1500)
            target = page.locator(f"#{section}")
            snap(page, f"settings-{section}", target if target.count() else None, wait=300)

    for name, fn in [
        ("results views", results_views), ("event settings", event_settings), ("add block", add_block), ("history", history), ("door", door), ("settings sections", settings_sections),
        ("home", home), ("forms", forms_list), ("command menu", command_menu), ("new form", new_form), ("templates", templates),
        ("overview", overview), ("questions", questions), ("check", check_block), ("logic", logic), ("design", design),
        ("share", share), ("settings tab", settings_tab), ("responses", responses), ("publish", publish_dialog), ("claims", claims), ("settings", settings),
    ]:
        step(name, fn)
    ctx.close()


def results_only(browser):
    """Responses views, the draw panel, team settings (each on its own page load)."""
    ctx = browser.new_context(color_scheme="light", **DESKTOP)
    page = ctx.new_page()
    sign_in(page, env("MITOME_DEMO_EMAIL"))
    forms = forms_by_title(page)
    feedback, supper, dinner = forms["Product feedback"], forms["Northwind supper club"], forms["Founders dinner"]

    def responses():
        open_tab(page, feedback["id"], "results")
        page.wait_for_timeout(2500)
        page.get_by_role("navigation", name="Results views").get_by_role("button", name="Responses").click()
        snap(page, "results-responses", None, wait=2000)

    def guests():
        open_tab(page, supper["id"], "results")
        page.wait_for_timeout(2500)
        page.get_by_role("navigation", name="Results views").get_by_role("button", name="Guests").click()
        snap(page, "results-guests", None, wait=2000)

    def draw():
        open_tab(page, dinner["id"], "results")
        snap(page, "results-draw", None, wait=3500)

    def team():
        page.goto(f"{APP}/settings")
        page.wait_for_timeout(2500)
        target = page.locator("#team")
        target.scroll_into_view_if_needed()
        snap(page, "settings-team", None, wait=800)

    for name, fn in (("responses", responses), ("guests", guests), ("draw", draw), ("team", team)):
        step(name, fn)
    ctx.close()


def extras(browser):
    """A single response, hidden fields, the recovery key, the public draw check and publishing."""
    ctx = browser.new_context(color_scheme="light", **DESKTOP)
    page = ctx.new_page()
    sign_in(page, env("MITOME_DEMO_EMAIL"))
    forms = forms_by_title(page)
    feedback, dinner = forms["Product feedback"], forms["Founders dinner"]

    def response():
        open_tab(page, feedback["id"], "results")
        page.wait_for_timeout(2500)
        page.get_by_role("navigation", name="Results views").get_by_role("button", name="Responses").click()
        page.wait_for_timeout(2000)
        page.get_by_role("row").nth(1).click()
        snap(page, "results-response", page.get_by_role("dialog"), wait=1500)
        page.keyboard.press("Escape")

    def hidden():
        open_tab(page, feedback["id"], "logic")
        page.wait_for_timeout(1500)
        snap(page, "editor-hidden-fields", page.get_by_text("Hidden fields", exact=True).first.locator("xpath=ancestor::section[1]"), wait=500)

    def key():
        page.goto(f"{APP}/settings")
        page.wait_for_timeout(2500)
        snap(page, "settings-export-key", page.get_by_text(re.compile("recovery key", re.I)).first.locator("xpath=ancestor::section[1]"), wait=500)

    def check():
        page.goto(f"{APP}/f/{dinner['slug']}/entries")
        page.wait_for_timeout(2500)
        page.get_by_role("button", name=re.compile("Run the check|Check again")).click()
        page.wait_for_timeout(6000)
        snap(page, "entries-draw-checked", page.get_by_text("Check it yourself").first.locator("xpath=ancestor::section[1]"), wait=500)

    def publish():
        page.goto(f"{APP}/forms/new")
        page.get_by_role("textbox", name="Name").fill("Rooftop film night")
        page.get_by_placeholder(re.compile("Where")).fill("Northwind roof, 14 Admiralty Way, Lagos")
        page.get_by_role("button", name="Create event").click()
        expect(page.get_by_role("navigation", name="Form sections")).to_be_visible(timeout=60_000)
        page.wait_for_timeout(2000)
        page.get_by_role("button", name=re.compile("^Publish$")).first.click()
        page.wait_for_timeout(800)
        page.get_by_role("dialog").get_by_role("button", name=re.compile("^Publish")).click()
        snap(page, "editor-publishing", page.get_by_role("dialog"), wait=6000)
        expect(page.get_by_role("dialog").get_by_text(re.compile("live", re.I)).first).to_be_visible(timeout=180_000)
        snap(page, "editor-published", page.get_by_role("dialog"), wait=1500)

    for name, fn in (("response", response), ("hidden", hidden), ("key", key), ("check", check), ("publish", publish)):
        step(name, fn)
    ctx.close()


def hero(browser):
    """The landing page's product shot: a ticketed event's Overview, in light and in dark."""
    for scheme in ("light", "dark"):
        ctx = browser.new_context(color_scheme=scheme, **DESKTOP)
        page = ctx.new_page()
        sign_in(page, env("MITOME_DEMO_EMAIL"))
        forms = forms_by_title(page)
        supper = forms.get("Northwind supper club") or next(iter(forms.values()))
        open_tab(page, supper["id"], "overview")
        snap(page, f"hero-{scheme}", None, wait=2500)
        ctx.close()


def signed_out(browser):
    ctx = browser.new_context(color_scheme="light", **DESKTOP)
    page = ctx.new_page()
    page.goto(f"{APP}/sign-in")
    snap(page, "sign-in", page.get_by_role("button", name=re.compile("without an account")), wait=2500)
    ctx.close()


# --- The person answering ------------------------------------------------------------------------


def wait_recorded(page: Page, receipt_href: str, tries=160):
    rid = receipt_href.rsplit("/", 1)[-1]
    for _ in range(tries):
        if page.evaluate("(u) => fetch(u).then(r => r.json()).then(j => j.receipt.status)", f"{API}/api/public/receipts/{rid}") == "recorded":
            return
        page.wait_for_timeout(1500)
    print(f"  {rid} not recorded yet")


def pill(page: Page) -> Locator:
    return page.locator("footer").get_by_role("status")


def respond(browser):
    """Product feedback, answered on a laptop: the welcome, two kinds of question with the proof being
    made, the ending and receipt, the receipt page, and the same browser coming back."""
    slug = os.environ.get("FEEDBACK_SLUG", "2kdhncnx")
    ctx = browser.new_context(color_scheme="light", **DESKTOP)
    page = ctx.new_page()
    page.goto(f"{APP}/f/{slug}?ref=newsletter")
    expect(page.get_by_role("button", name="Start")).to_be_visible(timeout=60_000)
    snap(page, "respond-welcome", page.get_by_role("link", name=re.compile("Protected by Midnight")), wait=1500)
    page.get_by_role("button", name="Start").click()
    page.wait_for_timeout(1200)
    page.get_by_role("textbox").first.fill("Grace")
    page.wait_for_timeout(2500)
    snap(page, "respond-text", pill(page), wait=300)
    page.get_by_role("textbox").first.press("Enter")
    page.wait_for_timeout(1200)
    snap(page, "respond-nps", pill(page), wait=1200)
    page.get_by_role("radio", name="9", exact=True).click()
    page.wait_for_timeout(900)
    page.keyboard.press("4")
    page.wait_for_timeout(900)
    page.keyboard.press("a")
    page.keyboard.press("c")
    page.wait_for_timeout(4000)
    snap(page, "respond-choices", pill(page), wait=300)
    page.keyboard.press("Enter")
    page.wait_for_timeout(700)
    page.keyboard.press("d")
    page.wait_for_timeout(900)
    page.keyboard.type("Let me pin a report to the dashboard.")
    page.keyboard.press("Enter")
    page.wait_for_timeout(700)
    page.keyboard.press("y")
    page.wait_for_timeout(1500)
    thanks = page.get_by_text("Thank you, that really helps.")
    if not thanks.is_visible():
        page.get_by_role("button", name="Submit").first.click()
    expect(thanks).to_be_visible(timeout=90_000)
    snap(page, "respond-sent", page.locator("dl").filter(has_text="Checked by"), wait=500)
    receipt = page.get_by_role("link", name="View receipt").get_attribute("href")
    wait_recorded(page, receipt)
    page.wait_for_timeout(2500)
    snap(page, "respond-recorded", page.locator("dl").filter(has_text="Checked by"))
    page.goto(f"{APP}{receipt}")
    page.wait_for_timeout(3000)
    snap(page, "receipt", page.get_by_text("Proof details").first.locator("xpath=ancestor::section[1]").or_(page.get_by_text("Proof details").first), wait=800)
    page.goto(f"{APP}/f/{slug}")
    snap(page, "respond-already-answered", None, wait=2500)
    page.goto(f"{APP}/my-entries")
    snap(page, "my-entries", None, wait=2500)
    ctx.close()


def email(browser):
    """A work email proven with a one-time code, then the proof."""
    pulse = os.environ.get("PULSE_SLUG", "22db42b2")
    ctx = browser.new_context(color_scheme="light", **DESKTOP)
    page = ctx.new_page()
    page.goto(f"{APP}/f/{pulse}")
    page.get_by_role("button", name="Start").click()
    page.wait_for_timeout(800)
    page.keyboard.press("4")
    page.wait_for_timeout(900)
    page.keyboard.type("Demo days every other Friday.")
    page.keyboard.press("Enter")
    page.wait_for_timeout(800)
    page.keyboard.type("Meetings without an agenda.")
    page.keyboard.press("Enter")
    page.wait_for_timeout(1000)
    snap(page, "respond-email-check", page.get_by_text(re.compile("The form learns")).first.locator("xpath=ancestor::div[1]"))
    address = f"lin.{int(time.time()) % 100000}@northwind.example"
    page.get_by_role("textbox").first.fill(address)
    started = time.time() - 1
    page.get_by_role("button", name="Send me a code").click()
    code = newest_mail(address, started, r"\b\d{6}\b")
    expect(page.get_by_text("We sent a 6-digit code")).to_be_visible()
    snap(page, "respond-email-code", page.get_by_text("We sent a 6-digit code").first.locator("xpath=ancestor::div[1]"))
    page.keyboard.type(code)
    expect(page.get_by_text("Verified", exact=True).first).to_be_visible(timeout=30_000)
    snap(page, "respond-email-verified", page.get_by_text("Verified", exact=True).first, wait=400)
    submit = page.get_by_role("button", name="Submit").last
    page.wait_for_timeout(600)
    if submit.is_visible() and submit.is_enabled():
        submit.click()
        page.wait_for_timeout(1200)
        snap(page, "respond-sealing", page.get_by_role("status").filter(has_text="Sealing"), wait=200)
    link = page.get_by_role("link", name="View receipt")
    expect(link).to_be_visible(timeout=150_000)
    wait_recorded(page, link.get_attribute("href"))
    page.wait_for_timeout(2500)
    snap(page, "respond-checked-recorded", page.locator("dl").filter(has_text="Checked by"))
    ctx.close()


def events(browser):
    """Event pages and receipts, from the demo workspace's supper club and Founders dinner."""
    supper = os.environ.get("SUPPER_SLUG", "438gnk9k")
    dinner = os.environ.get("DINNER_SLUG", "7fa25evz")
    party = os.environ.get("PARTY_SLUG", "3gjkhzcx")
    ctx = browser.new_context(color_scheme="light", **DESKTOP)
    page = ctx.new_page()
    page.goto(f"{APP}/f/{supper}")
    snap(page, "event-welcome", page.get_by_role("region", name="Registration"), wait=3000)
    page.goto(f"{APP}/f/{dinner}/entries")
    snap(page, "entries-draw", None, wait=3500)
    page.goto(f"{APP}/f/{party}")
    page.wait_for_timeout(2500)
    page.get_by_role("button", name=re.compile("^(Start|RSVP|Register|Enter)")).first.click()
    page.wait_for_timeout(800)
    page.keyboard.type("Noor Haddad")
    page.keyboard.press("Enter")
    page.wait_for_timeout(800)
    page.keyboard.press("a")
    page.wait_for_timeout(1000)
    page.keyboard.press("a")
    page.keyboard.press("Enter")
    page.wait_for_timeout(1000)
    page.get_by_role("button", name="Scan your passport or ID").last.click()
    snap(page, "respond-passport", page.locator("svg").filter(has=page.locator("path")).last.locator("xpath=ancestor::div[1]"), wait=6000)
    ctx.close()


def receipts(browser, ids: list[str]):
    """Public receipt pages (tickets, draw results), by receipt id."""
    ctx = browser.new_context(color_scheme="light", **DESKTOP)
    page = ctx.new_page()
    for rid in ids:
        page.goto(f"{APP}/r/{rid}")
        page.wait_for_timeout(3500)
        text = page.locator("main").inner_text()[:160].replace("\n", " | ")
        name = f"receipt-{rid[-6:]}"
        snap(page, name, None, wait=200)
        print(f"  {name}: {text}")
    ctx.close()


if __name__ == "__main__":
    args = sys.argv[1:]
    parts = {a for a in args if not a.startswith("sub_")} or {"owner", "signed-out", "respond", "email", "events"}
    with sync_playwright() as p:
        browser = launch(p)
        for part, fn in (("extras", extras), ("results", results_only), ("hero", hero), ("signed-out", signed_out), ("owner", owner), ("respond", respond), ("email", email), ("events", events)):
            if part in parts:
                step(part, lambda fn=fn: fn(browser))
        ids = [a for a in args if a.startswith("sub_")]
        if ids:
            receipts(browser, ids)
        browser.close()
