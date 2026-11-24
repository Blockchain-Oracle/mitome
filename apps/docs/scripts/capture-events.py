#!/usr/bin/env python3
"""Capture the fair-entry, events, tickets and agents screens for the docs, from the demo workspace.

  PEOPLE=<dir> uv run --with playwright python apps/docs/scripts/capture-events.py [owner] [people] [door] [draw] [agents]

Needs the local stack and the demo owner (see capture-app.py), plus two published demo forms in her workspace:
SUPPER_SLUG (an event with tickets and +1 guests) and DRAW_SLUG (a draw with an event), each answered by people
whose browsers live in PEOPLE/<name> (persistent profiles keep their entry keys, as a real browser would).
Originals land in .github/assets/captures/{wide,phone}. Nothing secret is printed.
"""
import glob
import importlib.util
import json
import os
import re
import sys
from pathlib import Path

from playwright.sync_api import Page, expect, sync_playwright

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("cap", HERE / "capture-app.py")
cap = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cap)
APP, API, snap = cap.APP, cap.API, cap.snap

PEOPLE = Path(os.environ.get("PEOPLE", "/tmp/mitome-people"))
SUPPER = os.environ.get("SUPPER_SLUG", "438gnk9k")
DRAW = os.environ.get("DRAW_SLUG", "4ev1fz2v")


def person(p, name: str, phone=True):
    """A respondent's own browser (persistent, so the entry keys they made are still there)."""
    opts = dict(cap.PHONE if phone else cap.DESKTOP, permissions=["notifications"])
    try:
        # The full Chromium build: the lighter headless shell always reports notifications as denied.
        return p.chromium.launch_persistent_context(str(PEOPLE / name), channel="chromium", color_scheme="light", **opts)
    except Exception:
        exe = sorted(glob.glob(os.path.expanduser("~/Library/Caches/ms-playwright/chromium_headless_shell-*/chrome-headless-shell-*/chrome-headless-shell")))[-1]
        return p.chromium.launch_persistent_context(str(PEOPLE / name), executable_path=exe, color_scheme="light", **opts)


def owner_page(browser, phone=False):
    ctx = browser.new_context(color_scheme="light", **(cap.PHONE if phone else cap.DESKTOP))
    page = ctx.new_page()
    cap.sign_in(page, cap.env("MITOME_DEMO_EMAIL"))
    return page


def form_id(page: Page, slug: str) -> str:
    return next(f["id"] for f in cap.forms_by_title(page).values() if f["slug"] == slug)


def ticket_link(page: Page, receipt_id: str) -> str:
    """A fresh ticket code from this browser's own entry key (what its QR encodes), via the app's modules."""
    return page.evaluate(
        """async ([api, receiptId]) => {
            const R = '/@fs' + %s;
            const c = await import(R + '/packages/crypto/src/index.ts');
            const d = await import(R + '/packages/contract/src/draw.ts');
            const ls = await import('/src/features/respond/local-store.ts');
            const mine = await ls.recallAnswer(receiptId);
            const r = await fetch(api + '/api/public/receipts/' + receiptId).then((x) => x.json());
            const code = c.signTicket({ formAddress: c.fromHex(r.receipt.form.contractAddress), answerKey: { secretKey: mine.answerSecretKey, publicKey: mine.answerPublicKey }, nullifier: d.fieldBytes(BigInt(mine.nullifier)), at: Math.floor(Date.now() / 1000) });
            return location.origin + '/t/' + r.receipt.form.slug + '#' + c.encodeTicketCode(code);
        }"""
        % json.dumps(str(HERE.parents[2])),
        [API, receipt_id],
    )


def receipt_of(page: Page, slug: str) -> str:
    """This browser's receipt for a form, from the form's "already answered" screen."""
    page.goto(f"{APP}/f/{slug}")
    link = page.get_by_role("link", name=re.compile(r"^See your receipt"))
    expect(link).to_be_visible(timeout=20_000)
    return link.get_attribute("href").rsplit("/", 1)[-1]


# --- The owner ----------------------------------------------------------------------------------------


def owner(browser):
    page = owner_page(browser)
    supper = form_id(page, SUPPER)

    page.goto(f"{APP}/home")
    snap(page, "owner-home", "wide", wait=2000)

    page.goto(f"{APP}/templates")
    page.get_by_role("listitem").filter(has_text="Event RSVP").get_by_role("button", name="Preview").click()
    snap(page, "templates-preview", "wide", wait=3000)
    page.keyboard.press("Escape")

    page.goto(f"{APP}/forms/{supper}?tab=settings")
    page.get_by_role("heading", name="Event and tickets").scroll_into_view_if_needed()
    page.evaluate("window.scrollBy(0, -80)")
    snap(page, "editor-event-settings", "wide")

    page.goto(f"{APP}/forms/{supper}?tab=share")
    snap(page, "editor-share-tickets", "wide", wait=1500)

    page.goto(f"{APP}/forms/{supper}?tab=results")
    page.get_by_role("navigation", name="Results views").get_by_role("button", name="Guests").click()
    expect(page.get_by_text("Entry ").first).to_be_visible(timeout=60_000)
    page.get_by_role("button", name="Guests").scroll_into_view_if_needed()
    snap(page, "results-guests", "wide", wait=2500)

    page.goto(f"{APP}/forms")
    snap(page, "owner-forms-labels", "wide", wait=1500)

    page.goto(f"{APP}/settings")
    snap(page, "settings-workspace", "wide", wait=1500)
    page.goto(f"{APP}/settings#email")
    snap(page, "settings-email", "wide", wait=1500)
    page.goto(f"{APP}/settings#agents")
    snap(page, "settings-agents", "wide", wait=1500)


# --- The people who entered ---------------------------------------------------------------------------


def people(p):
    # Someone new: the event's welcome screen, then entering and the screen after.
    ctx = person(p, os.environ.get("VISITOR", "visitor"))
    page = ctx.new_page()
    page.goto(f"{APP}/f/{SUPPER}")
    expect(page.get_by_role("button", name="Get a seat")).to_be_visible(timeout=20_000)
    snap(page, "event-welcome", "phone", wait=1800)
    page.get_by_role("button", name="Get a seat").click()
    page.wait_for_timeout(700)
    page.keyboard.type(os.environ.get("VISITOR_NAME", "Bola Ade"))
    page.keyboard.press("Enter")
    page.wait_for_timeout(700)
    page.get_by_text("Just me", exact=True).click()
    page.get_by_role("button", name="OK").first.click()
    page.wait_for_timeout(700)
    page.keyboard.type(os.environ.get("VISITOR_EMAIL", "bola@ade.example"))
    page.keyboard.press("Enter")
    page.wait_for_timeout(700)
    page.get_by_role("button", name="Submit").first.click()
    expect(page.get_by_text("Recorded on Midnight").first).to_be_visible(timeout=120_000)
    snap(page, "event-entered", "phone", wait=1200)
    page.goto(f"{APP}/my-entries")
    snap(page, "my-entries", "phone", wait=2500)
    ctx.close()

    # A ticket not used yet, and the event's link opened again.
    ctx = person(p, os.environ.get("TICKET_PERSON", "ada"))
    page = ctx.new_page()
    rid = receipt_of(page, SUPPER)
    snap(page, "event-already-answered", "phone", wait=1500)
    page.goto(f"{APP}/r/{rid}")
    expect(page.get_by_role("region", name="Your ticket")).to_be_visible(timeout=30_000)
    page.get_by_role("region", name="Your ticket").scroll_into_view_if_needed()
    snap(page, "ticket", "phone", wait=2500)
    ctx.close()


# --- The door -----------------------------------------------------------------------------------------


def door(p, browser):
    page = owner_page(browser)
    supper = form_id(page, SUPPER)
    # Ada brought a guest: the team scans her ticket and counts two.
    ada = person(p, "ada")
    apage = ada.new_page()
    rid = receipt_of(apage, SUPPER)
    apage.goto(f"{APP}/r/{rid}")
    link = ticket_link(apage, rid)
    page.goto(f"{APP}/check-in/{supper}")
    expect(page.get_by_text(re.compile(r"entries read from"))).to_be_visible(timeout=60_000)
    code = page.get_by_role("textbox", name="Ticket code")
    if not code.is_visible():
        page.get_by_role("button", name="Handheld scanner or pasted link").click()
    code.fill(link)
    page.get_by_role("button", name="Check", exact=True).click()
    expect(page.get_by_text("Let them in")).to_be_visible(timeout=30_000)
    page.get_by_role("radio", name="+1").click()
    snap(page, "door-admitted", "wide", wait=1500)
    page.get_by_role("button", name="Next guest").click()

    # A volunteer's door link on a phone, no account: Kemi comes in.
    made = page.evaluate("([api, id]) => fetch(api + '/api/forms/' + id + '/door-links', {method: 'POST', credentials: 'include', headers: {'content-type': 'application/json'}, body: JSON.stringify({label: 'Front door'})}).then(r => r.json())", [API, supper])
    kemi = person(p, "kemi", phone=False)
    kpage = kemi.new_page()
    krid = receipt_of(kpage, SUPPER)
    kpage.goto(f"{APP}/r/{krid}")
    klink = ticket_link(kpage, krid)
    vol = browser.new_context(color_scheme="light", **cap.PHONE).new_page()
    vol.goto(f"{APP}/door/{made['token']}")
    expect(vol.get_by_text(re.compile(r"entries read from"))).to_be_visible(timeout=60_000)
    vcode = vol.get_by_role("textbox", name="Ticket code")
    vcode.fill(klink)
    vol.get_by_role("button", name="Check", exact=True).click()
    expect(vol.get_by_text("Let them in")).to_be_visible(timeout=30_000)
    snap(vol, "door-phone-admitted", "phone", wait=1500)
    vol.get_by_role("button", name="Next guest").click()
    vol.get_by_role("tab", name=re.compile(r"^Tickets")).click()
    snap(vol, "door-phone-tickets", "phone", wait=1200)
    # The same ticket again: refused.
    vol.get_by_role("tab", name="Scan").click()
    vcode = vol.get_by_role("textbox", name="Ticket code")
    vcode.fill(ticket_link(kpage, krid))
    vol.get_by_role("button", name="Check", exact=True).click()
    expect(vol.get_by_text("Already checked in")).to_be_visible(timeout=30_000)
    snap(vol, "door-phone-already", "phone", wait=1200)

    for c in (ada, kemi):
        c.close()
    door_lists(browser, page)


def door_lists(browser, page=None):
    """Back in the app: the guest list with who's in, and the door's list on a desktop."""
    page = page or owner_page(browser)
    supper = form_id(page, SUPPER)
    page.goto(f"{APP}/forms/{supper}?tab=results")
    page.get_by_role("navigation", name="Results views").get_by_role("button", name="Guests").click()
    expect(page.get_by_text(re.compile(r"\d+ of \d+ checked in"))).to_be_visible(timeout=60_000)
    snap(page, "results-guests", "wide", wait=2000)
    page.goto(f"{APP}/check-in/{supper}")
    expect(page.get_by_text(re.compile(r"entries read from"))).to_be_visible(timeout=60_000)
    snap(page, "door-desktop", "wide", wait=1500)


# --- Scanning with a camera ---------------------------------------------------------------------------


def qr_video(p, name: str, phone: bool) -> tuple[str, str]:
    """A person's live ticket QR, from their own receipt, made into a short video a browser can use as its camera."""
    ctx = person(p, name, phone=phone)
    page = ctx.new_page()
    rid = receipt_of(page, SUPPER)
    page.goto(f"{APP}/r/{rid}")
    qr = page.get_by_role("img", name="Ticket code for the door")
    expect(qr).to_be_visible(timeout=30_000)
    page.wait_for_timeout(1500)
    png = PEOPLE / f"{name}-qr.png"
    qr.screenshot(path=str(png))
    ctx.close()
    y4m = PEOPLE / f"{name}-qr.y4m"
    import subprocess
    # 10 s of an empty frame first: the door reads the entries from Midnight while the camera sees nothing, as it
    # would in real life, so the first scan is checked on the phone rather than racing that read.
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error",
                    "-f", "lavfi", "-i", "color=c=0xd9d4cc:s=640x480:r=15:d=10",
                    "-loop", "1", "-t", "8", "-r", "15", "-i", str(png),
                    "-filter_complex", "[1:v]scale=360:360,pad=640:480:(ow-iw)/2:(oh-ih)/2:color=0xd9d4cc,setsar=1,fps=15[q];[0:v]setsar=1,fps=15[b];[b][q]concat=n=2:v=1[v]",
                    "-map", "[v]", "-pix_fmt", "yuv420p", str(y4m)], check=True)
    return str(y4m), rid


def camera(p, browser):
    page = owner_page(browser)
    supper = form_id(page, SUPPER)
    made = page.evaluate("([api, id]) => fetch(api + '/api/forms/' + id + '/door-links', {method: 'POST', credentials: 'include', headers: {'content-type': 'application/json'}, body: JSON.stringify({label: 'Front door'})}).then(r => r.json())", [API, supper])
    state = PEOPLE / "owner-state.json"
    page.context.storage_state(path=str(state))
    for who, kind in ((os.environ.get("PHONE_SCAN", "grace"), "phone"), (os.environ.get("DESK_SCAN", "linus"), "wide")):
        # People not checked in yet, so the first scan lets them in; the phone then scans the same ticket again.
        video, _ = qr_video(p, who, phone=who in ("ada", "tunde"))
        cam = p.chromium.launch(args=["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", f"--use-file-for-fake-video-capture={video}"])
        if kind == "phone":
            door_page = cam.new_context(color_scheme="light", permissions=["camera"], **cap.PHONE).new_page()
            door_page.goto(f"{APP}/door/{made['token']}")
        else:
            # The team's own check-in, signed in (the owner's session) and unlocked keys aren't needed at the door.
            door_page = cam.new_context(color_scheme="light", permissions=["camera"], storage_state=str(state), **cap.DESKTOP).new_page()
            door_page.goto(f"{APP}/check-in/{supper}")
        expect(door_page.get_by_text("Let them in")).to_be_visible(timeout=60_000)
        # The docs say the phone checks the ticket against Midnight: never snap the server-only fallback.
        expect(door_page.get_by_text(re.compile(r"Ticket checked against"))).to_be_visible(timeout=2_000)
        snap(door_page, f"door-scan", kind, wait=1500)
        if kind == "phone":
            # The same ticket again, still in front of the camera.
            door_page.get_by_role("button", name="Next guest").click()
            expect(door_page.get_by_text("Already checked in")).to_be_visible(timeout=30_000)
            snap(door_page, "door-phone-already", "phone", wait=1200)
            door_page.get_by_role("button", name="Next guest").click()
            door_page.get_by_role("tab", name=re.compile(r"^Tickets")).click()
            snap(door_page, "door-phone-tickets", "phone", wait=1200)
        cam.close()


# --- The draw -----------------------------------------------------------------------------------------


def draw(p, browser):
    page = owner_page(browser)
    fid = form_id(page, DRAW)
    page.goto(f"{APP}/forms/{fid}?tab=results")
    expect(page.get_by_text(re.compile(r"Sealed on Midnight"))).to_be_visible(timeout=180_000)
    snap(page, "results-draw", "wide", wait=1500)

    # Who won: each person's receipt says.
    winners = []
    for name in ("ada", "grace", "kemi", "tunde", "linus", "visitor"):
        ctx = person(p, name, phone=name in ("ada", "tunde"))
        pg = ctx.new_page()
        rid = receipt_of(pg, DRAW)
        pg.goto(f"{APP}/r/{rid}")
        won = pg.get_by_text(re.compile(r"^You won"))
        lost = pg.get_by_text("Not this time")
        expect(won.or_(lost).first).to_be_visible(timeout=60_000)
        kind = "phone" if name in ("ada", "tunde") else "wide"
        if won.first.is_visible():
            winners.append(name)
            if len(winners) == 1:
                snap(pg, "draw-won", kind, wait=1500)
                # Claim the spot with a note only the team can read.
                contact = pg.get_by_placeholder("Where to send it (email, handle, …)")
                if contact.is_visible():
                    contact.fill(f"{name}@northwind-friends.example")
                    pg.get_by_placeholder("A note for the team (optional)").fill("Bringing my co-founder's laptop for the demo. Vegetarian, please.")
                    snap(pg, "draw-claim", kind, wait=600)
                    pg.get_by_role("button", name="Claim my spot").click()
                    expect(pg.get_by_text("Your spot is claimed.")).to_be_visible(timeout=90_000)
                    snap(pg, "draw-claimed", kind, wait=1500)
        elif not any(f for f in Path(cap.OUT / kind).glob("draw-lost.png")):
            snap(pg, "draw-lost", kind, wait=1200)
        ctx.close()
    print("winners", winners)

    # The public entries page anyone can open, and its check.
    pub = browser.new_context(color_scheme="light", **cap.DESKTOP).new_page()
    pub.goto(f"{APP}/f/{DRAW}/entries")
    snap(pub, "entries-draw", "wide", wait=3000)
    check = pub.get_by_role("button", name="Run the check")
    if check.count():
        check.first.click()
        pub.wait_for_timeout(8000)
        snap(pub, "entries-draw-checked", "wide")
    ph = browser.new_context(color_scheme="light", **cap.PHONE).new_page()
    ph.goto(f"{APP}/f/{DRAW}/entries")
    snap(ph, "entries-draw", "phone", wait=3000)

    # The claims inbox, and an update to everyone who entered.
    page.goto(f"{APP}/claims")
    snap(page, "claims-inbox", "wide", wait=4000)
    page.goto(f"{APP}/forms/{fid}?tab=results")
    page.get_by_role("button", name="Write an update").click()
    page.get_by_role("textbox").last.fill("Doors open at 19:00. Bring your ticket on your phone; we scan it at the door.")
    snap(page, "announcement-write", "wide", wait=800)
    page.get_by_role("button", name="Sign and post").click()
    expect(page.get_by_text("Doors open at 19:00").first).to_be_visible(timeout=120_000)
    snap(page, "announcement-posted", "wide", wait=1500)


def claims(browser):
    """The claims inbox with a winner's note open."""
    page = owner_page(browser)
    page.goto(f"{APP}/claims")
    first = page.locator('a[href*="claim="]').first
    expect(first).to_be_visible(timeout=30_000)
    first.click()
    expect(page.get_by_role("button", name=re.compile(r"^(Mark as handled|Move back to Open)$"))).to_be_visible(timeout=30_000)
    snap(page, "claims-inbox", "wide", wait=2500)


# --- AI agents ----------------------------------------------------------------------------------------


def agents(browser):
    """The consent screen an agent's sign-in opens (a client registered the way Claude Code does)."""
    page = owner_page(browser)
    reg = page.evaluate(
        "(api) => fetch(api + '/api/auth/oauth2/register', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({client_name: 'Claude Code', redirect_uris: ['http://127.0.0.1:33418/callback'], token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code']})}).then(r => r.json())",
        API,
    )
    import base64, hashlib, secrets
    verifier = secrets.token_urlsafe(48)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    q = {
        "response_type": "code", "client_id": reg["client_id"], "redirect_uri": "http://127.0.0.1:33418/callback",
        "scope": "openid forms:read forms:write forms:publish", "code_challenge": challenge, "code_challenge_method": "S256",
        "resource": f"{API}/mcp", "state": "docs",
    }
    from urllib.parse import urlencode
    page.goto(f"{API}/api/auth/oauth2/authorize?{urlencode(q)}")
    expect(page.get_by_role("button", name="Allow")).to_be_visible(timeout=30_000)
    snap(page, "agent-consent", "wide", wait=1500)


if __name__ == "__main__":
    parts = sys.argv[1:] or ["owner", "people", "door", "draw", "agents"]
    with sync_playwright() as p:
        browser = cap.launch(p)
        for part in parts:
            if part == "owner":
                owner(browser)
            elif part == "people":
                people(p)
            elif part == "door":
                door(p, browser)
            elif part == "camera":
                camera(p, browser)
            elif part == "doorlists":
                door_lists(browser)
            elif part == "draw":
                draw(p, browser)
            elif part == "claims":
                claims(browser)
            elif part == "agents":
                agents(browser)
        browser.close()
