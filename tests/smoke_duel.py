import os, time, json, sys
from playwright.sync_api import sync_playwright

BASE = os.environ.get("BM_BASE", "http://127.0.0.1:8080")
OUT = os.path.join(os.environ['TEMP'], 'opencode', 'shots')
os.makedirs(OUT, exist_ok=True)

def shot(pg, name):
    pg.screenshot(path=os.path.join(OUT, name))

def wait_until(pred, timeout=12, step=0.15, label=""):
    t0 = time.time()
    while time.time() - t0 < timeout:
        try:
            if pred(): return True
        except Exception:
            pass
        time.sleep(step)
    print("TIMEOUT waiting:", label)
    return False

with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome", headless=True, args=["--ignore-certificate-errors", "--force-color-profile=srgb"])
    def new_ctx():
        return b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale="es-ES")
    host_ctx, guest_ctx = new_ctx(), new_ctx()
    host, guest = host_ctx.new_page(), guest_ctx.new_page()
    logs = []
    for name, pg in [("host", host), ("guest", guest)]:
        pg.on("console", lambda m, n=name: logs.append((n, m.type, m.text[:300])) if m.type in ("error",) else None)
        pg.on("pageerror", lambda e, n=name: logs.append((n, "pageerror", str(e)[:400])))

    # --- Host: open lobby and create room
    host.goto(BASE + "/?debug=1", wait_until="networkidle")
    time.sleep(0.8)
    host.locator("#btn-menu").click(); time.sleep(0.5)
    shot(host, "d00_menu.png")
    host.locator("#menu-duel").click(); time.sleep(0.7)
    shot(host, "d01_lobby.png")
    print("duel opening options:", host.locator("#duel-opening button").all_inner_texts())
    assert host.locator("#duel-opening button").count() == 2
    print("duel mine options:", host.locator("#duel-mine button").all_inner_texts())
    assert host.locator("#duel-mine button").count() == 2
    assert host.get_attribute('#duel-mine button[data-mine="end"]', "aria-checked") == "true"
    host.locator('#duel-opening button[data-opening="covered"]').click(); time.sleep(0.25)
    assert host.evaluate("__bm.prefs.duelOpening") == "covered" and "tapado" in host.inner_text("#duel-opening-hint")
    host.locator('#duel-opening button[data-opening="shown"]').click(); time.sleep(0.25)
    assert host.evaluate("__bm.prefs.duelOpening") == "shown"
    host.locator("#duel-name").fill("Andrés")
    host.locator('#duel-levels .level-opt[data-level="master"]').click(); time.sleep(0.3)
    print("duel level selected:", host.evaluate("__bm.prefs.duelLevel"), "| options:", host.locator("#duel-levels .level-opt").count())
    host.locator("#btn-create").click()
    wait_until(lambda: host.evaluate("!document.getElementById('view-duel-wait').hidden && !!__bm.duel.room"), 15, label="host room created")
    code = host.inner_text("#room-code").replace("\n", "").strip()
    print("room code:", code, "| link:", host.inner_text("#room-link"))
    wait_until(lambda: host.evaluate("document.getElementById('room-qr').naturalWidth > 0"), 5, label="qr loaded")
    print("qr natural width:", host.evaluate("document.getElementById('room-qr').naturalWidth"), "| start hidden:", host.evaluate("document.getElementById('btn-start').hidden"), "disabled:", host.evaluate("document.getElementById('btn-start').disabled"))
    time.sleep(0.7)
    shot(host, "d02_wait_host.png")

    # --- Guest: join via invite link
    guest.goto(BASE + "/?sala=" + code + "&debug=1", wait_until="networkidle")
    time.sleep(0.8)
    print("guest lobby note:", guest.inner_text("#lobby-note"), "| code prefilled:", guest.input_value("#join-code"))
    shot(guest, "d03_lobby_invited.png")
    guest.locator("#duel-name").fill("Laura")
    guest.locator("#btn-join").click()
    wait_until(lambda: guest.evaluate("!document.getElementById('view-duel-wait').hidden && !!__bm.duel.room"), 15, label="guest in wait room")
    wait_until(lambda: host.evaluate("!document.getElementById('btn-start').disabled"), 12, label="host sees guest")
    time.sleep(0.3)
    print("host players:", host.inner_text("#wp-guest-name"), "| guest status:", guest.inner_text("#room-status"))
    shot(guest, "d04_wait_guest.png")
    shot(host, "d05_wait_host_ready.png")

    # --- Host starts duel
    host.locator("#btn-start").click()
    wait_until(lambda: host.evaluate("!document.getElementById('countdown').hidden"), 4, label="host countdown")
    wait_until(lambda: guest.evaluate("!document.getElementById('countdown').hidden"), 4, label="guest countdown")
    time.sleep(0.9)
    shot(host, "d06_countdown_host.png")
    wait_until(lambda: host.evaluate("__bm.state.race && __bm.state.race.phase === 'racing'"), 8, label="host racing")
    wait_until(lambda: guest.evaluate("__bm.state.race && __bm.state.race.phase === 'racing'"), 8, label="guest racing")
    time.sleep(0.6)
    print("racing: host timer", host.inner_text("#timer"), "| guest timer", guest.inner_text("#timer"), "| host revealed", host.evaluate("__bm.state.g.revealedCount"), "| guest revealed", guest.evaluate("__bm.state.g.revealedCount"))
    shot(guest, "d07_race_start_guest.png")

    # --- Same board? compare mine arrays
    same = host.evaluate("JSON.stringify(__bm.state.g.mine)") == guest.evaluate("JSON.stringify(__bm.state.g.mine)")
    print("same board mines:", same)

    # --- Host reveals a safe cell via touch
    hidx = host.evaluate("""() => { const g = __bm.state.g; for (let i=0;i<g.revealed.length;i++) if (!g.mine[i] && !g.revealed[i]) return i; return -1; }""")
    cell = host.locator(f'#board .cell[data-i="{hidx}"]'); cell.scroll_into_view_if_needed(); time.sleep(0.2)
    bb = cell.bounding_box()
    host.touchscreen.tap(bb["x"] + bb["width"]/2, bb["y"] + bb["height"]/2)
    time.sleep(0.7)
    print("host after reveal: revealed", host.evaluate("__bm.state.g.revealedCount"), "| pct", host.inner_text("#lane-me-pct"))
    wait_until(lambda: guest.inner_text("#lane-rival-pct") != host.evaluate("Math.round(100*__bm.state.race.baseCount/__bm.duel.room.totalSafe)+'%'") or True, 2)
    time.sleep(1.2)
    print("guest strip: me", guest.inner_text("#lane-me-pct"), "rival", guest.inner_text("#lane-rival-pct"), "| rival name:", guest.inner_text("#lane-rival-name"))
    shot(guest, "d08_race_progress_guest.png")
    shot(host, "d09_race_progress_host.png")

    # --- Host forces win
    keep = host.evaluate("""() => { const g = __bm.state.g; let keep = -1; for (let i=0;i<g.revealed.length;i++) if (!g.mine[i] && !g.revealed[i]) keep = i;
        for (let i=0;i<g.revealed.length;i++) if (!g.mine[i] && !g.revealed[i] && i !== keep) { g.revealed[i]=1; g.revealedCount++; }
        __bm.buildBoard(); return keep; }""")
    time.sleep(0.2)
    cell = host.locator(f'#board .cell[data-i="{keep}"]'); cell.scroll_into_view_if_needed(); time.sleep(0.2)
    bb = cell.bounding_box()
    host.touchscreen.tap(bb["x"] + bb["width"]/2, bb["y"] + bb["height"]/2)
    wait_until(lambda: host.evaluate("!document.getElementById('end-dock').hidden && !document.getElementById('end-result').hidden"), 8, label="host end dock")
    wait_until(lambda: guest.evaluate("!document.getElementById('end-dock').hidden && !document.getElementById('end-result').hidden"), 8, label="guest end dock")
    time.sleep(0.6)
    print("HOST result:", host.inner_text("#end-title"), "|", host.inner_text("#end-sub"), "| btn:", host.inner_text("#end-primary"))
    print("GUEST result:", guest.inner_text("#end-title"), "|", guest.inner_text("#end-sub"), "| btn:", guest.inner_text("#end-primary"), "| disabled:", guest.evaluate("document.getElementById('end-primary').disabled"), "| compare:", guest.inner_text("#end-compare").replace("\n", " "))
    # el tablero sigue visible: el panel queda por debajo del tablero (no lo tapa)
    assert host.evaluate("document.getElementById('end-dock').getBoundingClientRect().top >= document.getElementById('board').getBoundingClientRect().bottom - 1")
    assert guest.evaluate("document.getElementById('end-dock').getBoundingClientRect().top >= document.getElementById('board').getBoundingClientRect().bottom - 1")
    assert guest.evaluate("document.getElementById('ov-duel-result') === null && document.getElementById('dres-title') === null")
    shot(host, "d10_result_host_won.png")
    shot(guest, "d11_result_guest_lost.png")

    # --- Guest requests rematch
    guest.locator("#end-primary").click(); time.sleep(1.1)
    print("after request -> guest btn:", guest.inner_text("#end-primary"), "disabled:", guest.evaluate("document.getElementById('end-primary').disabled"), "| hint:", guest.inner_text("#end-hint"))
    wait_until(lambda: host.evaluate("!document.getElementById('end-hint').hidden"), 4, label="host sees rematch request")
    print("host hint:", host.inner_text("#end-hint"))
    shot(host, "d12_result_host_rematch_asked.png")

    # --- Host starts rematch
    host.locator("#end-primary").click()
    wait_until(lambda: host.evaluate("__bm.duel.race && __bm.duel.race.round === 2"), 6, label="host round 2")
    wait_until(lambda: guest.evaluate("__bm.duel.race && __bm.duel.race.round === 2"), 6, label="guest round 2")
    wait_until(lambda: guest.evaluate("!document.getElementById('countdown').hidden"), 4, label="guest countdown round2")
    assert host.evaluate("document.getElementById('end-dock').hidden") and guest.evaluate("document.getElementById('end-dock').hidden")
    time.sleep(0.7)
    shot(guest, "d13_rematch_countdown.png")
    wait_until(lambda: host.evaluate("__bm.state.race && __bm.state.race.phase === 'racing'"), 8, label="host racing round2")
    wait_until(lambda: guest.evaluate("__bm.state.race && __bm.state.race.phase === 'racing'"), 8, label="guest racing round2")
    time.sleep(0.4)
    # --- Guest hits a mine via touch
    midx = guest.evaluate("""() => { const g = __bm.state.g; for (let i=0;i<g.revealed.length;i++) if (g.mine[i] && !g.flagged[i]) return i; return -1; }""")
    cell = guest.locator(f'#board .cell[data-i="{midx}"]'); cell.scroll_into_view_if_needed(); time.sleep(0.2)
    bb = cell.bounding_box()
    guest.touchscreen.tap(bb["x"] + bb["width"]/2, bb["y"] + bb["height"]/2)
    wait_until(lambda: guest.evaluate("!document.getElementById('end-dock').hidden && !document.getElementById('end-result').hidden"), 8, label="guest end dock round2")
    wait_until(lambda: host.evaluate("!document.getElementById('end-dock').hidden && !document.getElementById('end-result').hidden"), 8, label="host end dock round2")
    time.sleep(0.7)
    print("ROUND2 HOST:", host.inner_text("#end-title"), "|", host.inner_text("#end-sub"), "| btn:", host.inner_text("#end-primary"))
    print("ROUND2 GUEST:", guest.inner_text("#end-title"), "|", guest.inner_text("#end-sub"), "| btn:", guest.inner_text("#end-primary"), "| secondary:", guest.inner_text("#end-secondary"))
    assert guest.inner_text("#end-title").startswith("¡Ganó Andrés")
    assert guest.inner_text("#end-secondary") == "¿Qué falló?"

    # --- Guest revisa su fallo en el duelo: ve dónde pisó la mina y qué era deducible
    guest.locator("#end-secondary").click(); time.sleep(0.7)
    hints = guest.evaluate("({fatal: document.querySelectorAll('.cell.rev-fatal').length, safe: document.querySelectorAll('.cell.rev-safe').length, mines: document.querySelectorAll('.cell.rev-mine').length})")
    print("GUEST review:", guest.inner_text("#rev-sub"), "| pistas:", hints, "| leyenda:", guest.inner_text("#rev-legend").replace("\n", " | "), "| acciones:", guest.inner_text("#rev-actions").replace("\n", " | "))
    assert guest.evaluate("!document.getElementById('end-rev').hidden && document.getElementById('end-result').hidden")
    assert hints["fatal"] == 1 and (hints["safe"] + hints["mines"]) >= 1
    assert guest.evaluate("document.getElementById('end-dock').getBoundingClientRect().top >= document.getElementById('board').getBoundingClientRect().bottom - 1")
    shot(guest, "d15b_guest_review.png")
    guest.locator("#rev-back").click(); time.sleep(0.6)
    print("GUEST back to final board:", guest.evaluate("!document.getElementById('end-result').hidden && document.getElementById('end-rev').hidden"), "| exploded:", guest.locator(".cell.exploded").count(), "| mines shown:", guest.locator(".cell.mine-shown").count(), "| btn:", guest.inner_text("#end-primary"))
    assert guest.locator(".cell.exploded").count() == 1 and guest.locator(".cell.mine-shown").count() >= 1
    shot(host, "d14_result_host_won_mine.png")
    shot(guest, "d15_result_guest_lost_mine.png")

    # --- Guest leaves -> host should go back to waiting room
    guest.locator("#end-ghost").click(); time.sleep(1.2)
    print("guest after leave: mode", guest.evaluate("document.getElementById('app').dataset.mode"), "| lobby visible:", guest.evaluate("!document.getElementById('view-duel-lobby').hidden"))
    wait_until(lambda: host.evaluate("document.getElementById('app').dataset.mode === 'duel-wait'"), 6, label="host back to wait after guest left")
    time.sleep(0.5)
    print("host wait status:", host.inner_text("#room-status"), "| guest name slot:", host.inner_text("#wp-guest-name"), "| start disabled:", host.evaluate("document.getElementById('btn-start').disabled"))
    shot(host, "d16_host_wait_guest_left.png")

    # --- Host leaves waiting room -> lobby -> back to solo
    host.locator("#btn-leave-wait").click(); time.sleep(0.8)
    print("host after leave wait: mode", host.evaluate("document.getElementById('app').dataset.mode"))
    host.locator("#btn-lobby-back").click(); time.sleep(0.8)
    print("host back to solo: mode", host.evaluate("document.getElementById('app').dataset.mode"), "| cells:", host.locator(".cell").count())

    print("LOGS:", logs[:20])
    b.close()
