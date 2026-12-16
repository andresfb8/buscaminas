# Buscaminas — Despeja el campo

Buscaminas para móvil en español, instalable como **PWA** y con **duelo 1v1 online** sobre el mismo tablero.

**Jugar:** https://andresfb8.github.io/buscaminas/

## Instalar en el móvil

- **Android (Chrome):** abre la URL → menú ⋮ → *Instalar aplicación* (o *Añadir a pantalla de inicio*).
- **iPhone (Safari):** abre la URL → Compartir → *Añadir a pantalla de inicio*.
- **PC (Chrome/Edge):** icono de instalar de la barra de direcciones.

Una vez cargada, la modalidad individual funciona sin conexión.

## Qué incluye

- 5 niveles con escalera suave: Principiante (9×9, 10 minas), Intermedio (16×16, 40), Avanzado (16×22, 62), Experto (18×26, 86) y Maestro (18×30, 110).
- Tableros **sin adivinar** por defecto (generador con solver de deducción).
- HUD compacta y tablero a pantalla completa, temas Día/Noche, sonido y vibración.
- Pulsación larga o botón de bandera, despeje en cadena, estadísticas y récords locales.
- **Duelo 1v1 online:** sala con código de 4 letras, QR y enlace; mismo campo, cuenta atrás sincronizada, progreso en directo y revancha.

## Estructura

- `index.html`, `assets/` — juego (HTML/CSS/JS, fuentes e iconos locales).
- `manifest.webmanifest`, `sw.js` — PWA (instalación y caché offline).
- `assets/vendor/` — `mqtt.min.js` (duelo online por MQTT/WSS) y `qrcode.js` (QR de sala).
- `server.py`, `iniciar_servidor.bat` — servidor local opcional para abrir el juego en la Wi-Fi de casa.
- `tests/` — pruebas del motor (Node) y de interfaz/duelo (Playwright).
- `LEEME.txt` — instrucciones de juego.

## Desarrollo y pruebas

```bash
node tests/engine.test.js
# con la app servida en http://127.0.0.1:8080 (python server.py 8080):
python tests/smoke_ui.py
python tests/smoke_duel.py
# también contra la versión publicada:
# BM_BASE=https://andresfb8.github.io/buscaminas python tests/smoke_duel.py
```

## Duelo online

El duelo usa un broker MQTT público (`wss://broker.emqx.io:8084/mqtt`) con temas por sala (`buscaminas/v1/r/<CÓDIGO>/state` y `/ev`). El anfitrión es la autoridad de la sala y publica el estado retenido; el invitado envía eventos. No hay cuentas ni servidor propio: si el anfitrión cierra la página, la sala se cierra.
