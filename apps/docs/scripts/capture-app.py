#!/usr/bin/env python3
"""Capture Mitome's real screens for the docs: owner app on a full-screen desktop, respondent pages on
a phone and a desktop, all against the local stack with the demo workspace.

  uv run --with playwright python apps/docs/scripts/capture-app.py [owner] [respond] [embed]

Needs the local stack running (web on 5174, API, checker, Midnight node, indexer, proof server) and, in
the git-ignored .env.local, MITOME_DEMO_EMAIL and MITOME_DEMO_RECOVERY_KEY for the demo owner. Sign-in
links and email codes are read from the dev mailbox (.mail/). Nothing secret is printed.

Originals land in .github/assets/captures/{wide,phone}; the docs use WebP copies (to_webp.sh).
"""
import glob
import os
import re
import sys
import time
from pathlib import Path

from playwright.sync_api import Page, expect, sync_playwright

ROOT = Path(__file__).resolve().parents[3]
# The local stack by default; MITOME_APP / MITOME_API point it at another (the Preview stack runs on
# http://127.0.0.1:5176 and :8789). MITOME_KEY_VAR names the .env.local variable holding that
# stack's demo owner's recovery key.
APP = os.environ.get("MITOME_APP", "http://localhost:5174")
API = os.environ.get("MITOME_API", "http://localhost:8797")
KEY_VAR = os.environ.get("MITOME_KEY_VAR", "MITOME_DEMO_RECOVERY_KEY")
HOST = "http://127.0.0.1:8090/northwind.html"  # a page on another origin that embeds a form
OUT = ROOT / ".github/assets/captures"
MAIL = ROOT / ".mail"
SETTLE = 900

DESKTOP = {"viewport": {"width": 1920, "height": 1080}, "device_scale_factor": 1}
PHONE = {"viewport": {"width": 390, "height": 844}, "device_scale_factor": 3, "is_mobile": True, "has_touch": True}


def remember(name: str, value: str):
    """Adds a secret to the git-ignored .env.local (owner-only); never printed."""
    path = ROOT / ".env.local"
    with path.open("a") as f:
        f.write(f"{name}={value}\n")
    path.chmod(0o600)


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


def snap(page: Page, name: str, kind: str, full_page=False, wait=SETTLE):
    page.wait_for_timeout(wait)
    path = OUT / kind / f"{name}.png"
    path.parent.mkdir(parents=True, exist_ok=True)
    page.screenshot(path=str(path), full_page=full_page)
    width = page.evaluate("document.documentElement.scrollWidth")
    view = page.viewport_size["width"]
    print(f"{kind}/{name}.png{'  OVERFLOW ' + str(width) if width > view else ''}")


def newest_mail(to: str, after: float, pattern: str, timeout=20) -> str:
    """The first match of `pattern` in the newest dev email to `to` written after `after`."""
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
    # The app decides where to go once it has loaded: the forms, the unlock screen on a new browser,
    # or, the first time, the recovery key to save.
    unlock = page.get_by_role("button", name="Unlock")
    # Signed in and unlocked: the app opens on Home (since the Home page) or a form list.
    forms = page.get_by_role("navigation").get_by_role("link", name="Home", exact=True)
    setup = page.get_by_role("heading", name="Save your recovery key")
    expect(unlock.or_(forms).or_(setup)).to_be_visible(timeout=30_000)
    if setup.is_visible():
        page.wait_for_timeout(1500)  # the keys are made in the browser
        groups = page.locator("main").get_by_text(re.compile(r"^[0-9A-Z]{4}$")).all_inner_texts()
        assert len(groups) == 14, "expected 14 groups of the recovery key"
        remember(KEY_VAR, "-".join(groups))
        page.get_by_role("checkbox").check()
        page.get_by_role("button", name="Continue").click()
        expect(forms).to_be_visible(timeout=30_000)
    elif unlock.is_visible():
        page.get_by_role("textbox").first.fill(env(KEY_VAR))
        unlock.click()
        expect(forms).to_be_visible(timeout=30_000)


def forms_by_title(page: Page) -> dict:
    forms = page.evaluate(f"fetch('{API}/api/forms', {{credentials: 'include'}}).then(r => r.json()).then(j => j.forms)")
    return {f["title"]: f for f in forms}


def tab(page: Page, name: str):
    page.get_by_role("navigation", name="Editor sections").get_by_role("button", name=name, exact=True).click()


# --- Owner app ----------------------------------------------------------------------------------


def step(name: str, fn):
    """One capture; a changed screen skips it (reported) instead of ending the run."""
    try:
        fn()
    except Exception as err:  # noqa: BLE001
        print(f"SKIP {name}: {str(err).splitlines()[0][:160]}")


def owner(browser):
    ctx = browser.new_context(color_scheme="light", **DESKTOP)
    page = ctx.new_page()
    sign_in(page, env("MITOME_DEMO_EMAIL"))
    forms = forms_by_title(page)
    feedback, party, pulse = (forms[t]["id"] for t in ("Product feedback", "Northwind launch party", "Team pulse, November"))

    def forms_list():
        page.goto(f"{APP}/forms")
        expect(page.get_by_text("Product feedback").first).to_be_visible()
        snap(page, "owner-forms", "wide")
        page.keyboard.press("Meta+k")
        page.keyboard.type("feed")
        snap(page, "owner-command-menu", "wide")
        page.keyboard.press("Escape")
        page.goto(f"{APP}/templates")
        snap(page, "owner-templates", "wide")

    def content():
        page.goto(f"{APP}/forms/{feedback}?tab=content")
        page.get_by_role("button", name=re.compile(r"Which parts")).first.click()
        snap(page, "editor-content", "wide")

    def logic():
        page.goto(f"{APP}/forms/{feedback}?tab=logic")
        snap(page, "editor-logic", "wide", wait=1500)
        hidden = page.get_by_role("button", name=re.compile(r"^Hidden fields"))
        if hidden.count():
            hidden.first.click()
            snap(page, "editor-hidden-fields", "wide")

    def tabs():
        for name, tab_id in (("editor-theme", "theme"), ("editor-settings", "settings"), ("editor-share", "share")):
            page.goto(f"{APP}/forms/{feedback}?tab={tab_id}")
            snap(page, name, "wide", wait=1500)

    def history_preview():
        page.goto(f"{APP}/forms/{feedback}?tab=content")
        page.get_by_role("button", name="Version history").click()
        snap(page, "editor-history", "wide", wait=1500)
        page.keyboard.press("Escape")
        page.get_by_role("button", name="Preview").click()
        page.get_by_role("radio", name="Phone").click()
        snap(page, "editor-preview-phone", "wide", wait=2500)
        page.keyboard.press("Escape")

    def results():
        page.goto(f"{APP}/forms/{feedback}?tab=results")
        expect(page.get_by_text(re.compile(r"verified on Midnight")).first).to_be_visible(timeout=90_000)
        snap(page, "results-summary", "wide", wait=1500)
        page.get_by_role("button", name="Responses", exact=True).click()
        snap(page, "results-responses", "wide")
        page.locator("tbody tr").filter(has_text="Margaret").first.click()
        snap(page, "results-response", "wide", wait=1500)
        page.keyboard.press("Escape")

    def checks():
        page.goto(f"{APP}/forms/{party}?tab=content")
        page.get_by_role("button", name=re.compile(r"or older")).first.click()
        snap(page, "editor-check", "wide")
        page.get_by_role("button", name="Add", exact=True).first.click()
        page.locator("[cmdk-group-heading]", has_text="Checks").scroll_into_view_if_needed()
        snap(page, "editor-add-block", "wide")
        page.keyboard.press("Escape")
        page.goto(f"{APP}/forms/{pulse}?tab=content")
        page.get_by_role("button", name=re.compile(r"work email")).first.click()
        snap(page, "editor-check-email", "wide")

    for name, fn in (("forms", forms_list), ("content", content), ("logic", logic), ("tabs", tabs), ("history", history_preview), ("results", results), ("checks", checks)):
        step(name, fn)
    step("settings", lambda: settings_shots(page))
    ctx.close()


SCROLL_TO_TOP = """(el) => {
  el.scrollIntoView({ block: 'start' });
  let p = el.parentElement;
  while (p && !(p.scrollHeight > p.clientHeight && /(auto|scroll)/.test(getComputedStyle(p).overflowY))) p = p.parentElement;
  (p || window).scrollBy(0, -40);
}"""


def settings_shots(page: Page):
    """Account settings, each section scrolled to the top of the app's own scrolling panel."""
    page.goto(f"{APP}/settings")
    for section, name in (("Team", "settings-team"), ("Lists", "settings-lists"), ("Verified domain", "settings-domain"), ("Webhooks", "settings-webhooks")):
        heading = page.get_by_role("heading", name=section, exact=True)
        expect(heading).to_be_visible()
        heading.evaluate(SCROLL_TO_TOP)
        if section == "Webhooks":
            page.get_by_role("button", name=re.compile(r"localhost:8099")).first.click()
            expect(page.get_by_text(re.compile(r"Delivered")).first).to_be_visible(timeout=20_000)
            page.wait_for_timeout(1500)
            heading.evaluate(SCROLL_TO_TOP)
        snap(page, name, "wide")
    page.get_by_role("button", name="Export key").click()
    snap(page, "settings-export-key", "wide")
    page.keyboard.press("Escape")


def results(browser):
    """Just the results tab of Product feedback (re-runnable without publishing anything)."""
    ctx = browser.new_context(color_scheme="light", **DESKTOP)
    page = ctx.new_page()
    sign_in(page, env("MITOME_DEMO_EMAIL"))
    page.goto(f"{APP}/forms/{forms_by_title(page)['Product feedback']['id']}")
    tab(page, "Results")
    expect(page.get_by_text(re.compile(r"verified on Midnight"))).to_be_visible(timeout=60_000)
    snap(page, "results-summary", "wide", wait=1500)
    page.get_by_role("button", name="Responses", exact=True).click()
    snap(page, "results-responses", "wide")
    page.locator("tbody tr[class*=cursor]").filter(has_text="Margaret").first.click()
    snap(page, "results-response", "wide", wait=1500)
    ctx.close()


def welcome(browser):
    """The Product feedback welcome screen on a phone and a desktop."""
    slug = os.environ.get("FEEDBACK_SLUG", "2kdhncnx")
    for kind, device in (("phone", PHONE), ("wide", DESKTOP)):
        ctx = browser.new_context(color_scheme="light", **device)
        page = ctx.new_page()
        page.goto(f"{APP}/f/{slug}")
        expect(page.get_by_role("button", name="Start")).to_be_visible()
        snap(page, "respond-welcome", kind, wait=1500)
        ctx.close()


def editor(browser):
    """Theme, phone preview and version history of Product feedback (re-runnable, publishes nothing)."""
    ctx = browser.new_context(color_scheme="light", **DESKTOP)
    page = ctx.new_page()
    sign_in(page, env("MITOME_DEMO_EMAIL"))
    page.goto(f"{APP}/forms/{forms_by_title(page)['Product feedback']['id']}")
    tab(page, "Theme")
    snap(page, "editor-theme", "wide", wait=1500)
    page.get_by_role("button", name="Version history").click()
    expect(page.get_by_text("v2", exact=True)).to_be_visible()
    snap(page, "editor-history", "wide")
    page.keyboard.press("Escape")
    page.get_by_role("button", name="Preview").click()
    page.get_by_role("radio", name="Phone").click()
    snap(page, "editor-preview-phone", "wide", wait=2000)
    ctx.close()


def settings(browser):
    ctx = browser.new_context(color_scheme="light", **DESKTOP)
    page = ctx.new_page()
    sign_in(page, env("MITOME_DEMO_EMAIL"))
    settings_shots(page)
    ctx.close()


# --- Workspace setup for the settings captures ---------------------------------------------------

PRIVATE = ROOT / ".wallet-state"  # git-ignored, owner-only


def private_write(name: str, text: str):
    path = PRIVATE / name
    path.write_text(text)
    path.chmod(0o600)
    return path


def setup(browser):
    """A list, an invitation, a domain waiting for its DNS record, and a webhook to the local receiver."""
    ctx = browser.new_context(color_scheme="light", accept_downloads=True, **DESKTOP)
    page = ctx.new_page()
    sign_in(page, env("MITOME_DEMO_EMAIL"))
    page.goto(f"{APP}/settings")

    page.get_by_role("textbox", name="List name").fill("Beta testers")
    page.get_by_role("textbox", name="Entries").fill("\n".join(f"{n}@northwind.example" for n in ("ada", "grace", "lin", "sam", "noor", "kemi", "juno", "ravi")))
    page.get_by_role("button", name="Save list").click()
    expect(page.get_by_text("8 emails")).to_be_visible(timeout=20_000)

    page.get_by_role("textbox", name="Email to invite").fill("sam@northwind.example")
    page.get_by_role("button", name="Invite", exact=True).click()
    expect(page.get_by_text("sam@northwind.example")).to_be_visible(timeout=20_000)

    page.get_by_role("textbox", name="Your domain").fill("northwind.example")
    page.get_by_role("button", name="Add domain").click()
    expect(page.get_by_text("_mitome.northwind.example")).to_be_visible(timeout=20_000)

    page.get_by_role("textbox", name="Webhook URL").fill("http://localhost:8099/mitome")
    page.get_by_role("button", name="Add", exact=True).click()
    secret = page.get_by_text(re.compile(r"^whsec_")).first
    expect(secret).to_be_visible(timeout=20_000)
    private_write("webhook-secret.txt", secret.inner_text().strip())
    page.get_by_role("button", name="Done").click()

    page.get_by_role("button", name="Export key").click()
    with page.expect_download() as download:
        page.get_by_role("button", name="Download key file").click()
    download.value.save_as(PRIVATE / "mitome-answer-key.json")
    (PRIVATE / "mitome-answer-key.json").chmod(0o600)
    print("setup: list, invitation, domain, webhook and key file ready")
    ctx.close()


# --- People answering -----------------------------------------------------------------------------


def answer_feedback(page: Page, kind: str, name: str):
    """Walks Product feedback as a person would, capturing each kind of question."""
    page.get_by_role("button", name="Start").click()
    page.wait_for_timeout(600)
    page.keyboard.type(name)
    snap(page, "respond-text", kind)
    page.keyboard.press("Enter")
    page.wait_for_timeout(700)
    snap(page, "respond-nps", kind)
    page.get_by_role("radio", name="9", exact=True).click()
    page.wait_for_timeout(900)
    snap(page, "respond-rating", kind)
    page.keyboard.press("4")
    page.wait_for_timeout(900)
    page.keyboard.press("a")
    page.keyboard.press("c")
    snap(page, "respond-choices", kind)
    page.keyboard.press("Enter")
    page.wait_for_timeout(700)
    page.keyboard.press("d")
    page.wait_for_timeout(900)
    page.keyboard.type("Let me pin a report to the dashboard.")
    page.keyboard.press("Enter")
    page.wait_for_timeout(700)
    page.keyboard.press("y")
    page.wait_for_timeout(900)


def wait_recorded(page: Page, receipt_href: str, tries=120):
    """Until Midnight has the answer, as the server says (the page footer also says "recorded on Midnight")."""
    rid = receipt_href.rsplit("/", 1)[-1]
    for _ in range(tries):
        if page.evaluate("(u) => fetch(u).then(r => r.json()).then(j => j.receipt.status)", f"{API}/api/public/receipts/{rid}") == "recorded":
            return
        page.wait_for_timeout(1500)
    sys.exit(f"{rid} was never recorded")


def respond(browser):
    slug = os.environ.get("FEEDBACK_SLUG", "2kdhncnx")
    for kind, device in (("phone", PHONE), ("wide", DESKTOP)):
        ctx = browser.new_context(color_scheme="light", **device)
        page = ctx.new_page()
        page.goto(f"{APP}/f/{slug}?ref=newsletter")
        expect(page.get_by_role("button", name="Start")).to_be_visible()
        snap(page, "respond-welcome", kind, wait=1500)
        answer_feedback(page, kind, "Ada" if kind == "phone" else "Grace")
        thanks = page.get_by_text("Thank you, that really helps.")
        page.wait_for_timeout(1500)
        # Answering the last question with a key sends the form on its own.
        if not thanks.is_visible():
            page.get_by_role("button", name="Submit").first.click()
        expect(thanks).to_be_visible(timeout=60_000)
        snap(page, "respond-sent", kind, wait=500)
        receipt = page.get_by_role("link", name="View receipt").get_attribute("href")
        wait_recorded(page, receipt)
        page.wait_for_timeout(2500)
        snap(page, "respond-recorded", kind)
        page.goto(f"{APP}{receipt}")
        expect(page.get_by_text("Proof details")).to_be_visible(timeout=60_000)
        snap(page, "receipt", kind, wait=1200)
        # The same browser again: one answer per person.
        page.goto(f"{APP}/f/{slug}")
        snap(page, "respond-already-answered", kind, wait=2500)
        ctx.close()


def email(browser):
    """A checked form: three questions, then a work email proven with a one-time code, then the proof."""
    pulse = os.environ.get("PULSE_SLUG", "22db42b2")
    ctx = browser.new_context(color_scheme="light", **PHONE)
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
    snap(page, "respond-email-check", "phone")
    # A new address each run: a work email answers once, so a second run would see "already answered".
    email = f"lin.{int(time.time()) % 100000}@northwind.example"
    page.get_by_role("textbox").first.fill(email)
    started = time.time() - 1
    page.get_by_role("button", name="Send me a code").click()
    code = newest_mail(email, started, r"\b\d{6}\b")
    expect(page.get_by_text("We sent a 6-digit code")).to_be_visible()
    snap(page, "respond-email-code", "phone")
    page.keyboard.type(code)
    expect(page.get_by_text("Verified", exact=True).first).to_be_visible(timeout=30_000)
    snap(page, "respond-email-verified", "phone", wait=400)
    # Sending straight away: the proof isn't made yet, so the person sees it being sealed.
    submit = page.get_by_role("button", name="Submit").last
    page.wait_for_timeout(800)
    if submit.is_visible() and submit.is_enabled():
        submit.click()
    link = page.get_by_role("link", name="View receipt")
    expect(link).to_be_visible(timeout=120_000)
    wait_recorded(page, link.get_attribute("href"))
    page.wait_for_timeout(2500)
    snap(page, "respond-checked-recorded", "phone")
    ctx.close()


def passport(browser):
    """Passport checks: the QR on a desktop, the hand-off to the app on a phone."""
    party = os.environ.get("PARTY_SLUG", "3gjkhzcx")
    for kind, device in (("wide", DESKTOP), ("phone", PHONE)):
        ctx = browser.new_context(color_scheme="light", **device)
        page = ctx.new_page()
        page.goto(f"{APP}/f/{party}")
        page.get_by_role("button", name="Start").click()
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
        snap(page, "respond-passport", kind, wait=6000)
        ctx.close()


def embed(browser):
    ctx = browser.new_context(color_scheme="light", **DESKTOP)
    page = ctx.new_page()
    page.goto(HOST)
    snap(page, "embed-host", "wide", wait=1500)
    page.get_by_role("button", name="Tell us what you think").click()
    snap(page, "embed-popup", "wide", wait=3000)
    page.get_by_role("button", name="Close the form").click()
    page.wait_for_timeout(800)
    page.get_by_role("button", name="Feedback", exact=True).click()
    snap(page, "embed-slider", "wide", wait=3000)
    ctx.close()
    ctx = browser.new_context(color_scheme="light", **PHONE)
    page = ctx.new_page()
    page.goto(HOST)
    page.get_by_role("button", name="Tell us what you think").click()
    snap(page, "embed-popup", "phone", wait=3000)
    ctx.close()


if __name__ == "__main__":
    parts = sys.argv[1:] or ["setup", "respond", "email", "passport", "embed", "owner"]
    with sync_playwright() as p:
        browser = launch(p)
        for part in parts:
            {"setup": setup, "owner": owner, "settings": settings, "results": results, "welcome": welcome, "editor": editor, "respond": respond, "email": email, "passport": passport, "embed": embed}[part](browser)
        browser.close()
