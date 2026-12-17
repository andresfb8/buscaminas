import os, time, json
from playwright.sync_api import sync_playwright

BASE = os.environ.get("BM_BASE", "http://127.0.0.1:8080")
OUT = os.path.join(os.environ['TEMP'], 'opencode', 'shots')
os.makedirs(OUT, exist_ok=True)

def shot(pg, name):
    pg.screenshot(path=os.path.join(OUT, name))

def metrics(pg):
    return pg.evaluate("""() => { const vp = document.getElementById('board-viewport'), b = document.getElementById('board'); const r = b.getBoundingClientRect(); const v = vp.getBoundingClientRect();
        return { level: __bm.state.level, cell: getComputedStyle(b).getPropertyValue('--cell').trim(), gap: getComputedStyle(b).getPropertyValue('--gap').trim(), boardW: Math.round(r.width), boardH: Math.round(r.height), left: Math.round(r.left), top: Math.round(r.top), bottom: Math.round(v.bottom - r.bottom), cells: document.querySelectorAll('.cell').length }; }""")

def pick_level(pg, level):
    pg.locator("#btn-menu").click(); time.sleep(0.45)
    pg.locator(f'#menu-levels .level-opt[data-level="{level}"]').click(); time.sleep(0.7)

with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome", headless=True, args=["--ignore-certificate-errors", "--force-color-profile=srgb"])
    ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale="es-ES")
    pg = ctx.new_page(); logs = []
    pg.on("console", lambda m: logs.append((m.type, m.text[:200])) if m.type == "error" else None)
    pg.on("pageerror", lambda e: logs.append(("pageerror", str(e)[:300])))
    pg.goto(BASE + "/?debug=1", wait_until="networkidle"); time.sleep(0.8)
    print("beginner 390x844:", metrics(pg)); shot(pg, "q01_beginner.png")
    pg.locator("#btn-menu").click(); time.sleep(0.55)
    print("menu options:", pg.locator("#menu-levels .level-opt").count(), "| labels:", pg.locator("#menu-levels .level-opt").all_inner_texts())
    shot(pg, "q02_menu.png")
    pg.locator('#menu-levels .level-opt[data-level="intermediate"]').click(); time.sleep(0.8)
    print("intermediate:", metrics(pg)); shot(pg, "q03_intermediate.png")
    # el tablero cabe entero (sin scroll) y la lupa viene desactivada por defecto
    assert pg.evaluate("() => { const vp = document.getElementById('board-viewport'), b = document.getElementById('board').getBoundingClientRect(), v = vp.getBoundingClientRect(); return b.left >= v.left - 0.5 && b.right <= v.right + 0.5 && b.top >= v.top - 0.5 && b.bottom <= v.bottom + 0.5 && vp.scrollWidth <= vp.clientWidth && vp.scrollHeight <= vp.clientHeight; }")
    assert pg.evaluate("__bm.prefs.tapLoupe") is False
    pick_level(pg, "advanced"); print("advanced:", metrics(pg)); shot(pg, "q04_advanced.png")
    pick_level(pg, "expert"); print("expert:", metrics(pg)); shot(pg, "q05_expert.png")
    pick_level(pg, "master"); print("master:", metrics(pg)); shot(pg, "q06_master.png")

    # first tap center on master (cols 18, rows 30 -> idx 15*18+9 = 279)
    cell = pg.locator('#board .cell[data-i="279"]')
    cell.scroll_into_view_if_needed(); time.sleep(0.2)
    bb = cell.bounding_box()
    t0 = time.time(); pg.touchscreen.tap(bb["x"] + bb["width"]/2, bb["y"] + bb["height"]/2); time.sleep(0.7)
    print("master first tap: status", pg.evaluate("__bm.state.g.status"), "| revealed", pg.evaluate("__bm.state.g.revealedCount"), "| fallback", pg.evaluate("__bm.state.g.guessFallback"), "| in", round((time.time()-t0)*1000), "ms")
    time.sleep(1.2); print("timer:", pg.inner_text("#timer")); shot(pg, "q07_master_playing.png")

    # long press flag
    idx = pg.evaluate("""() => { const g = __bm.state.g; for (let i=0;i<g.revealed.length;i++) if (!g.revealed[i] && !g.flagged[i]) return i; return -1; }""")
    cell = pg.locator(f'#board .cell[data-i="{idx}"]'); cell.scroll_into_view_if_needed(); time.sleep(0.2)
    cbb = cell.bounding_box(); cx, cy = cbb["x"] + cbb["width"]/2, cbb["y"] + cbb["height"]/2
    cdp = ctx.new_cdp_session(pg)
    cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": cx, "y": cy, "id": 1}]})
    time.sleep(0.5)
    cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []}); time.sleep(0.4)
    print("long press: flagged =", pg.evaluate(f"__bm.state.g.flagged[{idx}]"), "| mines hud:", pg.inner_text("#mine-count"), "| flag btn pressed:", pg.get_attribute("#flag-mode", "aria-pressed"))

    # flag-mode button
    pg.locator("#flag-mode").click(); time.sleep(0.25)
    print("flag-mode aria-pressed:", pg.get_attribute("#flag-mode", "aria-pressed"))
    idx2 = pg.evaluate("""() => { const g = __bm.state.g; for (let i=0;i<g.revealed.length;i++) if (!g.revealed[i] && !g.flagged[i]) return i; return -1; }""")
    cell2 = pg.locator(f'#board .cell[data-i="{idx2}"]'); cell2.scroll_into_view_if_needed(); time.sleep(0.2)
    bb2 = cell2.bounding_box()
    pg.touchscreen.tap(bb2["x"] + bb2["width"]/2, bb2["y"] + bb2["height"]/2); time.sleep(0.35)
    print("flag-mode tap: flagged =", pg.evaluate(f"__bm.state.g.flagged[{idx2}]"), "| mines hud:", pg.inner_text("#mine-count"))
    shot(pg, "q08_master_flagmode.png")
    pg.locator("#flag-mode").click(); time.sleep(0.25)

    # force win
    keep = pg.evaluate("""() => { const g = __bm.state.g; for (let i=0;i<g.flagged.length;i++) if (g.flagged[i]) { g.flagged[i]=0; g.flags--; }
        let keep = -1; for (let i=0;i<g.revealed.length;i++) if (!g.mine[i] && !g.revealed[i]) keep = i;
        for (let i=0;i<g.revealed.length;i++) if (!g.mine[i] && !g.revealed[i] && i !== keep) { g.revealed[i]=1; g.revealedCount++; }
        __bm.buildBoard(); __bm.updateHud(false); return keep; }""")
    time.sleep(0.25)
    kcell = pg.locator(f'#board .cell[data-i="{keep}"]'); kcell.scroll_into_view_if_needed(); time.sleep(0.2)
    kbb = kcell.bounding_box()
    pg.touchscreen.tap(kbb["x"] + kbb["width"]/2, kbb["y"] + kbb["height"]/2)
    time.sleep(1.4)
    print("win: status", pg.evaluate("__bm.state.g.status"), "| dock:", pg.evaluate("!document.getElementById('end-dock').hidden"), "| title:", pg.inner_text("#end-title"), "| sub:", pg.inner_text("#end-sub"), "| actions:", pg.inner_text("#end-actions").replace("\n", " | "))
    print("stats master:", pg.evaluate("JSON.stringify(__bm.stats.master)"))
    assert pg.evaluate("!document.getElementById('end-dock').hidden") and pg.inner_text("#end-title") == "¡Campo despejado!"
    assert "Nuevo récord" in pg.inner_text("#end-sub")
    assert pg.evaluate("document.querySelectorAll('.cell.revealed').length") > 100 and pg.evaluate("document.getElementById('ov-result') === null")
    shot(pg, "q09_master_win.png")
    pg.locator("#end-primary").click(); time.sleep(0.8)
    print("after again: status", pg.evaluate("__bm.state.g.status"), "revealed", pg.evaluate("__bm.state.g.revealedCount"), "| dock hidden:", pg.evaluate("document.getElementById('end-dock').hidden"))

    # loss on beginner
    pick_level(pg, "beginner")
    bb = pg.locator('#board .cell[data-i="40"]').bounding_box(); pg.touchscreen.tap(bb["x"]+bb["width"]/2, bb["y"]+bb["height"]/2); time.sleep(0.6)
    mine = pg.evaluate("""() => { const g = __bm.state.g; for (let i=0;i<g.revealed.length;i++) if (g.mine[i] && !g.flagged[i]) return i; return -1; }""")
    mbb = pg.locator(f'#board .cell[data-i="{mine}"]').bounding_box(); pg.touchscreen.tap(mbb["x"]+mbb["width"]/2, mbb["y"]+mbb["height"]/2)
    time.sleep(0.55); shot(pg, "q10_beginner_boom_anim.png"); time.sleep(1.2)
    print("loss: status", pg.evaluate("__bm.state.g.status"), "| dock:", pg.evaluate("!document.getElementById('end-dock').hidden"), "| title:", pg.inner_text("#end-title"), "| sub:", pg.inner_text("#end-sub"), "| actions:", pg.inner_text("#end-actions").replace("\n", " | "))
    assert pg.evaluate("!document.getElementById('end-dock').hidden") and pg.inner_text("#end-title") == "¡BOOM!"
    assert pg.evaluate("document.querySelectorAll('.cell.exploded').length === 1 && document.getElementById('end-dock').getBoundingClientRect().top > document.getElementById('board').getBoundingClientRect().bottom"), "el panel no debe tapar el tablero"
    shot(pg, "q10b_beginner_loss_dock.png")
    # revisión: ¿qué falló y qué se podía deducir?
    pg.locator("#end-primary").click(); time.sleep(0.7)
    hints = pg.evaluate("({fatal: document.querySelectorAll('.cell.rev-fatal').length, safe: document.querySelectorAll('.cell.rev-safe').length, mines: document.querySelectorAll('.cell.rev-mine').length})")
    print("review:", pg.inner_text("#rev-sub"), "| pistas:", hints, "| leyenda:", pg.inner_text("#rev-legend").replace("\n", " | "), "| acciones:", pg.inner_text("#rev-actions").replace("\n", " | "))
    assert pg.evaluate("!document.getElementById('end-rev').hidden && document.getElementById('end-result').hidden")
    assert hints["fatal"] == 1 and hints["safe"] >= 1 and hints["mines"] >= 1
    assert "seguras" in pg.inner_text("#rev-sub")
    shot(pg, "q10c_beginner_review.png")
    pg.locator("#rev-back").click(); time.sleep(0.5)
    print("back to final:", pg.evaluate("!document.getElementById('end-result').hidden && document.getElementById('end-rev').hidden"), "| exploded:", pg.locator(".cell.exploded").count(), "| mines shown:", pg.locator(".cell.mine-shown").count())
    assert pg.locator(".cell.exploded").count() == 1 and pg.locator(".cell.mine-shown").count() >= 1
    pg.evaluate("localStorage.removeItem('bm.coach.v1')"); shot(pg, "q11_beginner_lost_board.png")

    # stats via menu
    pg.locator("#btn-menu").click(); time.sleep(0.45); pg.locator("#menu-stats").click(); time.sleep(0.75)
    print("stats cards:", pg.locator("#stats-body .stat-card").count(), "| names:", [t.split("\n")[0] for t in pg.locator("#stats-body .stat-card-head strong").all_inner_texts()])
    shot(pg, "q12_stats.png")
    pg.keyboard.press("Escape"); time.sleep(0.4)

    # settings via menu + dark theme
    pg.locator("#btn-menu").click(); time.sleep(0.45); pg.locator("#menu-settings").click(); time.sleep(0.75)
    assert pg.locator("#opt-loupe").count() == 1 and not pg.is_checked("#opt-loupe")
    shot(pg, "q13_settings.png")
    pg.locator('#theme-seg button[data-theme-choice="dark"]').click(); time.sleep(0.5)
    pg.keyboard.press("Escape"); time.sleep(0.45)
    pg.locator("#face-btn").click(); time.sleep(0.8)
    pick_level(pg, "expert"); time.sleep(0.2)
    ecell = pg.locator('#board .cell[data-i="200"]'); ecell.scroll_into_view_if_needed(); time.sleep(0.2)
    ebb = ecell.bounding_box(); pg.touchscreen.tap(ebb["x"]+ebb["width"]/2, ebb["y"]+ebb["height"]/2); time.sleep(0.9)
    shot(pg, "q14_dark_expert_playing.png")
    pg.locator("#btn-menu").click(); time.sleep(0.6); shot(pg, "q15_dark_menu.png")
    pg.keyboard.press("Escape"); time.sleep(0.3)
    print("LOGS:", logs[:10])
    ctx.close()

    # small phone 360x640
    ctx2 = b.new_context(viewport={"width": 360, "height": 640}, device_scale_factor=2, is_mobile=True, has_touch=True, locale="es-ES")
    pg2 = ctx2.new_page(); pg2.goto(BASE + "/?debug=1", wait_until="networkidle"); time.sleep(0.8)
    print("beginner 360x640:", metrics(pg2))
    pick_level(pg2, "advanced"); print("advanced 360x640:", metrics(pg2)); shot(pg2, "q16_advanced_360.png")
    pick_level(pg2, "master"); print("master 360x640:", metrics(pg2)); shot(pg2, "q17_master_360.png")
    ctx2.close()

    # desktop 1440x900
    ctx3 = b.new_context(viewport={"width": 1440, "height": 900}, device_scale_factor=1, locale="es-ES")
    pg3 = ctx3.new_page(); pg3.goto(BASE + "/?debug=1", wait_until="networkidle"); time.sleep(0.9)
    pick_level(pg3, "master"); print("master desktop:", metrics(pg3)); shot(pg3, "q18_desktop_master.png")
    ctx3.close()
    b.close()
