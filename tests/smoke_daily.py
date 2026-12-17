"""Prueba de humo del Reto diario + grupo de amigos (dos navegadores, MQTT real).

Uso:  python tests/smoke_daily.py            (BM_BASE, por defecto http://127.0.0.1:8080)
      BM_BASE=https://andresfb8.github.io/buscaminas python tests/smoke_daily.py
"""
import os, time
from playwright.sync_api import sync_playwright

BASE = os.environ.get("BM_BASE", "http://127.0.0.1:8080")
OUT = os.path.join(os.environ["TEMP"], "opencode", "shots")
os.makedirs(OUT, exist_ok=True)


def shot(pg, name):
    pg.screenshot(path=os.path.join(OUT, name))


def wait_until(pred, timeout=12, label="", step=0.15):
    t0 = time.time()
    while time.time() - t0 < timeout:
        try:
            if pred():
                return True
        except Exception:
            pass
        time.sleep(step)
    raise AssertionError("timeout esperando: " + label)


def tap_cell(pg, idx):
    cell = pg.locator(f'#board .cell[data-i="{idx}"]')
    cell.scroll_into_view_if_needed(); time.sleep(0.15)
    bb = cell.bounding_box()
    pg.touchscreen.tap(bb["x"] + bb["width"] / 2, bb["y"] + bb["height"] / 2)


with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome", headless=True, args=["--force-color-profile=srgb"])
    def ctx():
        return b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale="es-ES")
    A, Bc = ctx(), ctx()
    a, bb = A.new_page(), Bc.new_page()
    logs = []
    for n, pg in [("A", a), ("B", bb)]:
        pg.on("console", lambda m, n=n: logs.append((n, m.type, m.text[:200])) if m.type == "error" else None)
        pg.on("pageerror", lambda e, n=n: logs.append((n, "pageerror", str(e)[:300])))

    # --- A: hub del reto diario sin grupo
    a.goto(BASE + "/?debug=1", wait_until="networkidle"); time.sleep(0.8)
    a.locator("#btn-menu").click(); time.sleep(0.45); a.locator("#menu-daily").click(); time.sleep(0.8)
    assert a.evaluate("document.getElementById('app').dataset.mode") == "daily-hub"
    assert a.evaluate("!document.getElementById('daily-nogroup').hidden && document.getElementById('daily-group').hidden")
    day = a.evaluate("__bm.dailyDayKey()")
    meta = a.inner_text("#daily-meta")
    print("A hub:", a.inner_text("#daily-date"), "|", meta, "|", a.inner_text("#btn-daily-play"))
    assert "Intermedio" in meta and "40 minas" in meta
    shot(a, "s01_daily_hub_nogroup.png")

    # --- Pestaña antigua abierta antes de crear el grupo (debe adoptar el grupo al guardarse)
    stale = A.new_page()
    stale.goto(BASE + "/?debug=1", wait_until="networkidle"); time.sleep(0.7)
    stale.locator("#btn-menu").click(); time.sleep(0.4); stale.locator("#menu-daily").click(); time.sleep(0.7)
    assert stale.evaluate("__bm.daily.group === null")

    # --- A crea grupo (nombre obligatorio y dificultad elegible al crear)
    assert a.input_value("#daily-name") == ""
    assert a.locator("#group-levels .level-opt").count() == 5
    assert a.get_attribute('#group-levels .level-opt[data-level="intermediate"]', "aria-pressed") == "true"
    group_level, group_level_name, group_mines = "advanced", "Avanzado", 62
    a.locator(f'#group-levels .level-opt[data-level="{group_level}"]').click(); time.sleep(0.25)
    assert a.evaluate("__bm.prefs.groupLevel") == group_level
    assert a.get_attribute(f'#group-levels .level-opt[data-level="{group_level}"]', "aria-pressed") == "true"
    a.locator("#btn-group-create").click(); time.sleep(0.3)
    assert "Escribe tu nombre" in a.inner_text("#group-error")
    a.locator("#daily-name").fill("Ana")
    a.locator("#btn-group-create").click()
    wait_until(lambda: a.evaluate("!!(__bm.daily.group && __bm.daily.group.code) && !document.getElementById('daily-group').hidden"), 18, "A crea grupo")
    code = a.evaluate("__bm.daily.group.code")
    assert len(code) == 4 and code.isalpha()
    assert a.evaluate("__bm.daily.group.level") == group_level
    assert group_level_name in a.inner_text("#daily-meta") and (str(group_mines) + " minas") in a.inner_text("#daily-meta")
    assert a.inner_text("#group-level-chip") == group_level_name
    wait_until(lambda: a.evaluate("document.getElementById('group-qr').naturalWidth > 0"), 6, "QR del grupo")
    link = a.inner_text("#group-link")
    assert ("?grupo=" + code) in link, link
    print("grupo creado:", code, "| nivel:", a.inner_text("#group-level-chip"), "| enlace:", link, "| estado:", a.inner_text("#group-status"))
    shot(a, "s02_daily_group_alone.png")
    wait_until(lambda: stale.evaluate("!!(__bm.daily.group && __bm.daily.group.code) && !document.getElementById('daily-group').hidden"), 8, "otra pestaña adopta el grupo")
    assert stale.evaluate("__bm.daily.group.code") == code
    stale.close()

    # --- B se une por enlace de invitación
    bb.goto(BASE + "/?grupo=" + code + "&debug=1", wait_until="networkidle"); time.sleep(0.9)
    assert "Te han invitado al grupo" in bb.inner_text("#group-note")
    assert bb.input_value("#group-code") == code
    assert bb.input_value("#daily-name") == ""
    bb.locator("#btn-group-join").click(); time.sleep(0.3)
    assert "Escribe tu nombre" in bb.inner_text("#group-error")
    bb.locator("#daily-name").fill("Bea"); bb.locator("#btn-group-join").click()
    wait_until(lambda: bb.evaluate("!!__bm.daily.group && !document.getElementById('daily-group').hidden"), 18, "B se une")
    assert "grupo=" not in bb.evaluate("location.search")
    assert bb.evaluate("__bm.daily.group.level") == group_level
    assert group_level_name in bb.inner_text("#daily-meta") and bb.inner_text("#group-level-chip") == group_level_name
    wait_until(lambda: a.evaluate("__bm.dailyLeaderboard(__bm.daily.day).length === 2"), 10, "A ve a Bea")
    print("B dentro | A ve:", a.evaluate("__bm.dailyLeaderboard(__bm.daily.day).map(r => r.name + ':' + (r.result ? 'hecho' : 'pendiente'))"))

    # --- C entra desde otro navegador con el mismo nombre "Ana": ofrece continuar con su perfil, sin duplicar
    C = ctx(); c = C.new_page()
    c.on("dialog", lambda d: d.accept())
    c.goto(BASE + "/?grupo=" + code + "&debug=1", wait_until="networkidle"); time.sleep(0.9)
    c.locator("#daily-name").fill("Ana"); c.locator("#btn-group-join").click()
    wait_until(lambda: c.evaluate("!!(__bm.daily.group && __bm.daily.group.code) && !document.getElementById('daily-group').hidden"), 18, "C recupera identidad de Ana")
    assert c.evaluate("__bm.daily.group.pid") == a.evaluate("__bm.daily.group.pid")
    assert c.evaluate("__bm.daily.group.name") == "Ana"
    assert c.evaluate("__bm.daily.group.level") == group_level
    time.sleep(0.6)
    assert a.evaluate("__bm.dailyLeaderboard(__bm.daily.day).length === 2"), "no debe crear un miembro duplicado"
    print("C recupera la identidad de Ana (mismo pid, sin duplicado)")
    C.close()

    # --- A juega el reto (tablero determinista del día)
    a.locator("#btn-daily-play").click(); time.sleep(0.9)
    assert a.evaluate("document.getElementById('app').dataset.mode") == "daily"
    assert a.evaluate("document.getElementById('btn-menu').hidden && !document.getElementById('btn-hud-exit').hidden")
    mines_a = a.evaluate("Array.from(__bm.state.g.mine).join('')")
    expected = a.evaluate("({d, lvl}) => __bm.E.createDailyBoard(d, { level: lvl }).mine.join('')", {"d": day, "lvl": group_level})
    assert mines_a == expected, "el tablero diario debe salir del generador determinista de la dificultad del grupo"
    opening = a.evaluate("__bm.state.g.revealedCount")
    assert 8 <= opening <= 64, opening
    print("A juega | apertura:", opening, "celdas | tablero determinista OK")
    keep = a.evaluate("""() => { const g = __bm.state.g; let keep = -1; for (let i=0;i<g.revealed.length;i++) if (!g.mine[i] && !g.revealed[i]) keep = i;
        for (let i=0;i<g.revealed.length;i++) if (!g.mine[i] && !g.revealed[i] && i !== keep) { g.revealed[i]=1; g.revealedCount++; }
        __bm.buildBoard(); __bm.state.soloBase = 70; __bm.state.soloStart = Date.now() - 200; return keep; }""")
    time.sleep(0.2); tap_cell(a, keep)
    wait_until(lambda: a.evaluate("!document.getElementById('end-dock').hidden && !document.getElementById('end-result').hidden"), 8, "panel resultado A")
    time.sleep(0.5)
    title_a = a.inner_text("#end-title")
    hint_a = a.inner_text("#end-hint")
    res_a = a.evaluate("__bm.dailyStore.history[__bm.dailyDayKey()]")
    time_a = "%02d:%02d" % (res_a["time"] // 60, res_a["time"] % 60)
    print("A resultado:", title_a, "|", a.inner_text("#end-sub"), "| grupo:", hint_a, "| acciones:", a.inner_text("#end-actions").replace("\n", " | "))
    assert title_a.startswith("¡Reto diario superado")
    assert "primero del grupo" in hint_a
    assert res_a["level"] == group_level
    assert a.inner_text("#end-sub") == group_level_name + " · " + time_a + " · campo despejado."
    assert a.evaluate("!document.getElementById('end-dock').hidden && document.querySelectorAll('.cell.revealed').length > 0")
    shot(a, "s03_daily_result_win_A.png")
    ok_a = wait_until(lambda: bb.evaluate("Array.from(__bm.daily.results.values()).some(r => r.name === 'Ana' && r.won)"), 8, "B ve el resultado de Ana en directo")
    print("B ve a Ana en directo:", ok_a)

    # --- B juega el mismo tablero y pisa una mina
    bb.locator("#btn-daily-play").click(); time.sleep(0.9)
    mines_b = bb.evaluate("Array.from(__bm.state.g.mine).join('')")
    assert mines_b == mines_a, "los dos deben jugar exactamente el mismo tablero"
    assert bb.evaluate("__bm.state.g.revealedCount") == opening
    bb.evaluate("__bm.state.soloBase = 44; __bm.state.soloStart = Date.now() - 200;")
    hidx = bb.evaluate("""() => { const g = __bm.state.g; for (let i=0;i<g.revealed.length;i++) if (g.mine[i] && !g.revealed[i]) return i; return -1; }""")
    tap_cell(bb, hidx)
    wait_until(lambda: bb.evaluate("!document.getElementById('end-dock').hidden && !document.getElementById('end-result').hidden"), 8, "panel resultado B")
    time.sleep(0.5)
    title_b = bb.inner_text("#end-title")
    hint_b = bb.inner_text("#end-hint")
    res_b = bb.evaluate("__bm.dailyStore.history[__bm.dailyDayKey()]")
    print("B resultado:", title_b, "|", bb.inner_text("#end-sub"), "| grupo:", hint_b, "| acciones:", bb.inner_text("#end-actions").replace("\n", " | "))
    assert title_b == "¡BOOM!" and hint_b.startswith("Hoy vas 2º de 2")
    assert ("%d%% despejado" % res_b["pct"]) in bb.inner_text("#end-sub")
    shot(bb, "s04_daily_result_lose_B.png")
    # B revisa su fallo antes de volver al hub
    bb.locator("#end-primary").click(); time.sleep(0.7)
    assert bb.evaluate("!document.getElementById('end-rev').hidden && document.getElementById('end-result').hidden")
    print("B revisión:", bb.inner_text("#rev-sub"), "| pistas:", bb.evaluate("({fatal: document.querySelectorAll('.cell.rev-fatal').length, safe: document.querySelectorAll('.cell.rev-safe').length, mines: document.querySelectorAll('.cell.rev-mine').length})"))
    assert bb.evaluate("document.querySelectorAll('.cell.rev-fatal').length === 1")
    assert bb.evaluate("document.querySelectorAll('.cell.rev-safe').length >= 1")
    shot(bb, "s04b_daily_review_B.png")
    bb.locator("#rev-back").click(); time.sleep(0.6)
    assert bb.evaluate("!document.getElementById('end-result').hidden && document.getElementById('end-rev').hidden")

    # --- clasificación y estadísticas en A
    wait_until(lambda: a.evaluate("__bm.dailyLeaderboard(__bm.daily.day).filter(r => r.result).length === 2"), 8, "A ve a los dos")
    a.locator("#end-primary").click(); time.sleep(0.9)
    rows_a = a.evaluate("__bm.dailyLeaderboard(__bm.daily.day).map(r => ({ name: r.name, won: r.result.won, time: r.result.time, pct: r.result.pct }))")
    print("A hub | filas:", rows_a)
    assert [r["name"] for r in rows_a] == ["Ana", "Bea"]
    assert rows_a[0]["won"] and 70 <= rows_a[0]["time"] <= 73 and rows_a[0]["time"] == res_a["time"]
    assert rows_a[1]["won"] is False and rows_a[1]["pct"] == res_b["pct"]
    stats_a = a.evaluate("__bm.dailyStats(30).map(s => ({ name: s.name, days: s.days, wins: s.wins, best: s.best, streak: s.streak }))")
    print("stats A:", stats_a)
    assert stats_a[0]["name"] == "Ana" and stats_a[0]["days"] == 1 and stats_a[0]["wins"] == 1 and stats_a[0]["streak"] == 1
    assert stats_a[1]["name"] == "Bea" and stats_a[1]["days"] == 1 and stats_a[1]["wins"] == 0 and stats_a[1]["best"] is None
    table = a.evaluate("Array.from(document.querySelectorAll('#daily-stats-body tr')).map(tr => Array.from(tr.children).map(c => c.textContent.trim()))")
    assert len(table) == 2 and "Ana" in table[0][0] and "Bea" in table[1][0], table
    a.evaluate("document.querySelector('.daily-stats-wrap').scrollIntoView({block:'center'})"); time.sleep(0.5)
    shot(a, "s05_daily_hub_group_stats.png")

    # --- B vuelve a su hub ("Ver clasificación") y ve la misma clasificación
    bb.locator("#end-secondary").click(); time.sleep(0.9)
    assert bb.evaluate("document.getElementById('app').dataset.mode") == "daily-hub"
    rows_b = bb.evaluate("__bm.dailyLeaderboard(__bm.daily.day).map(r => (r.pid === __bm.daily.group.pid ? '(tú) ' : '') + r.name + ':' + (r.result ? (r.result.won ? r.result.time + 's' : r.result.pct + '%') : 'pendiente'))")
    print("B hub | filas:", rows_b)
    assert rows_b[0].startswith("Ana:") and rows_b[1].startswith("(tú) Bea:")

    # --- A recarga: el grupo y los resultados vuelven del broker (mensajes retenidos)
    a.reload(wait_until="networkidle"); time.sleep(0.8)
    assert a.evaluate("document.getElementById('app').dataset.mode") == "solo"
    a.locator("#btn-menu").click(); time.sleep(0.5)
    sub = a.inner_text("#menu-daily-sub")
    print("menú tras recargar:", sub)
    assert "Grupo " + code in sub and "Hecho hoy" in sub and "ver clasificación" in sub
    a.locator("#menu-daily").click(); time.sleep(0.9)
    wait_until(lambda: a.evaluate("__bm.dailyStats(30).some(s => s.name === 'Bea' && s.days === 1) && __bm.dailyLeaderboard(__bm.daily.day).some(r => r.name === 'Bea' && r.result)"), 14, "A recupera el grupo del broker")
    assert a.evaluate("__bm.daily.group && __bm.daily.group.code") == code
    assert a.evaluate("__bm.daily.group.level") == group_level and group_level_name in a.inner_text("#daily-meta")
    assert a.evaluate("!document.getElementById('btn-daily-play').offsetParent") or a.evaluate("document.getElementById('btn-daily-play').hidden"), "tras jugar hoy no se puede repetir"
    print("A recuperado del broker | filas:", a.evaluate("__bm.dailyLeaderboard(__bm.daily.day).map(r => (r.pid === __bm.daily.group.pid ? '(tú) ' : '') + r.name + ':' + (r.result ? (r.result.won ? r.result.time + 's' : r.result.pct + '%') : 'pendiente'))"))

    # --- B sale del grupo (dos toques) y desaparece también para A
    bb.locator("#btn-group-leave").scroll_into_view_if_needed(); time.sleep(0.25)
    bb.locator("#btn-group-leave").click(); time.sleep(0.3)
    assert "Seguro" in bb.inner_text("#btn-group-leave")
    bb.locator("#btn-group-leave").click()
    wait_until(lambda: bb.evaluate("__bm.daily.group === null && !document.getElementById('daily-nogroup').hidden"), 8, "B sale del grupo")
    assert bb.evaluate("localStorage.getItem('bm.group.v1')") == "null"
    assert bb.evaluate("Object.keys(__bm.dailyStore.history).length") >= 1
    wait_until(lambda: a.evaluate("__bm.dailyLeaderboard(__bm.daily.day).length === 1 && !__bm.dailyStats(30).some(s => s.name === 'Bea')"), 10, "A deja de ver a Bea")
    print("Tras salir B | A filas:", a.evaluate("__bm.dailyLeaderboard(__bm.daily.day).map(r => r.name)"), "| B conserva su historial local")

    print("LOGS:", logs[:10])
    assert not logs, "errores de consola: %r" % (logs[:5],)
    b.close()
    print("SMOKE DAILY OK")
