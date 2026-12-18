# Buscaminas — Despeja el campo

Buscaminas para móvil en español, instalable como **PWA**, con **Reto diario para jugar con amigos** (cada uno cuando quiera, con clasificación y estadísticas) y **duelo 1v1 online** sobre el mismo tablero.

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
- **Tacto preciso sin scroll:** el tablero siempre cabe entero; en táctil hay **lupa al pulsar** opcional (desactivada por defecto, se activa en Ajustes; permite deslizar el dedo para corregir la casilla antes de soltar) y se ignoran los toques en el borde o hueco entre casillas para no pulsar la vecina.
- **Cuenta opcional con Google y amigos:** inicia sesión desde `☰ → Cuenta y amigos`; se vinculan automáticamente tu nombre, récords e historial del navegador. Comparte tu código de amigo o enlace, acepta solicitudes y reta a tus amigos a un duelo en directo.
- Pulsación larga o botón de bandera, despeje en cadena, estadísticas y récords locales.
- **Reto diario:** cada día (hora de Madrid) hay un campo determinista, igual para todos y sin adivinar (sin grupo, Intermedio; al crear un grupo se elige la dificultad del reto y los miembros juegan el mismo tablero de ese nivel). Un intento puntuable al día; el reloj arranca con tu primera jugada y se puede pausar y continuar.
- **Grupo de amigos (asíncrono):** crea un grupo con código de 4 letras, QR y enlace; cada amigo juega cuando puede y su tiempo aparece en directo en la clasificación de hoy. El nombre es obligatorio y, si vuelves a entrar con un nombre que ya existe, la app te reconoce para no duplicar tu ficha. Estadísticas de los últimos 30 días: días jugados, victorias, mejor tiempo, media y racha.
- **Duelo 1v1 online:** sala con código, QR y enlace; mismo campo, cuenta atrás sincronizada, progreso en directo y revancha. La apertura inicial se puede elegir en el lobby: zona segura ya descubierta (por defecto) o tablero tapado (el primer toque abre la zona segura común). También se puede elegir **al pisar una mina**: fin del duelo (por defecto) o **seguir (+30 s)** — la mina se marca sola, sumas 30 s y continúas hasta completar tu mapa; gana el tiempo final más bajo cuando terminan los dos.
- **Fin de partida sin tapar el tablero:** el resultado sale en un panel inferior y deja ver el campo completo (también en duelo, con la comparación de tiempos).
- **Revisión «¿Qué falló?»:** al perder, muestra la posición anterior al fallo con la mina que pisaste, las casillas que ya eran 100 % seguras y las minas que se podían deducir (o avisa si tocaba arriesgar).

## Estructura

- `index.html`, `assets/` — juego (HTML/CSS/JS, fuentes e iconos locales).
- `manifest.webmanifest`, `sw.js` — PWA (instalación y caché offline).
- `assets/vendor/` — `mqtt.min.js` (online por MQTT/WSS) y `qrcode.js` (QR de sala/grupo).
- `assets/firebase-config.js`, `assets/account.js`, `firestore.rules` — cuenta con Google, amigos y retos a duelo (Firebase Auth + Firestore).
- `server.py`, `iniciar_servidor.bat` — servidor local opcional para abrir el juego en la Wi-Fi de casa.
- `tests/` — pruebas del motor (Node) y de interfaz, duelo y reto diario (Playwright).
- `LEEME.txt` — instrucciones de juego.

## Desarrollo y pruebas

```bash
node tests/engine.test.js
# con la app servida en http://127.0.0.1:8080 (python server.py 8080):
python tests/smoke_ui.py
python tests/smoke_duel.py
python tests/smoke_daily.py
# también contra la versión publicada:
# BM_BASE=https://andresfb8.github.io/buscaminas python tests/smoke_daily.py
```

## Arquitectura online

Sin backend propio: todo viaja por brokers MQTT públicos con WSS y MQTT 5 (`wss://broker.hivemq.com:8884/mqtt` como principal y `wss://broker.emqx.io:8084/mqtt` como respaldo). Al conectar se comprueba que el broker guarda mensajes retenidos y se elige el primero que funciona.

- **Duelos** (`buscaminas/v1/r/<CÓDIGO>/…`): el anfitrión es la autoridad y publica el estado retenido; el invitado envía eventos. Si el anfitrión cierra la página, la sala se cierra.
- **Reto diario / grupos** (`buscaminas/v1/g/<CÓDIGO>/…`): cada miembro escribe solo sus temas retenidos (`members/<pid>` y `day/<AAAA-MM-DD>/<pid>`, con caducidad de 90 y 35 días); los demás se suscriben con comodines y calculan clasificación y estadísticas en local. Al salir del grupo se borran los temas propios.
