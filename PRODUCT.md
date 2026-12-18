# Buscaminas — producto (v1.10)

## Qué es
Juego de buscaminas web **PWA instalable** pensado para jugar en el móvil (y en el PC). Incluye modo individual (funciona sin conexión una vez cargado), **Reto diario con grupo de amigos** (asíncrono), **duelo 1v1 online** en tiempo real sobre el mismo tablero y **cuenta opcional con Google + amigos** para retarse a duelo.

- URL pública (GitHub Pages, HTTPS): `https://andresfb8.github.io/buscaminas/`
- Código: `https://github.com/andresfb8/buscaminas`
- Carpeta local: `C:\Users\Usuario\Desktop\Antigravity\buscaminas`

## Supuestos (brief del usuario)
- Quiere «el mejor buscaminas para jugar en mi móvil» y poder jugar **con su novia y amigos**: en directo (duelo 1v1) o cada uno cuando pueda (reto diario con tiempos y estadísticas).
- Quiere **aprovechar toda la pantalla** sin que las casillas queden demasiado pequeñas para el dedo ni saltos bruscos de dificultad.
- Idioma: español (España). Sin cuentas ni coste.
- El móvil es táctil, en vertical, a una mano.

## Interfaz de juego
- **HUD compacta** arriba (52 px): menú ☰ · minas restantes · cara (nueva partida) · tiempo · botón de modo bandera. En el reto diario y en la carrera de duelo, ☰ se sustituye por ← (volver/salir) y la cara se desactiva.
- **Tablero a pantalla completa, siempre entero**: las casillas se dimensionan solas para caber en pantalla sin scroll (≥ 20 px en todos los niveles: 39 px en Principiante, 22 px en Intermedio/Avanzado, 20 px en Experto/Maestro). El tablero nunca obliga a desplazarse.
- **Tacto preciso sin scroll (táctil)**:
  - **Lupa al pulsar** (desactivada por defecto; se activa quien quiera en Ajustes): al apoyar el dedo aparece una lupa con la zona de 3×3 alrededor de la casilla seleccionada; deslizando el dedo sin levantar se puede corregir la casilla elegida y al soltar se juega la resaltada. Sirve para descubrir, marcar con pulsación larga o despejar números.
  - Los toques pegados al borde exterior o fuera de una casilla se ignoran con un aviso visual/sonoro suave para no descubrir la casilla vecina por error.
- El **menú ☰** agrupa: selector de campo (5 niveles con tamaño, minas y récord), Reto diario, Duelo 1v1, Estadísticas y Ajustes.
- Coach flotante solo la primera vez (no ocupa espacio).

## Modos
1. **Solo** — escalera de dificultad (todos verticales):
   - Principiante: 9×9 · 10 minas (81 casillas, 39 px)
   - Intermedio: 16×16 · 40 minas (256 casillas, 22 px)
   - Avanzado: 16×22 · 62 minas (352 casillas, 22 px)
   - Experto: 18×26 · 86 minas (468 casillas, 20 px)
   - Maestro: 18×30 · 110 minas (540 casillas, 20 px; llena la pantalla)
   Primera pulsación siempre segura (zona 3×3). Generación «Sin adivinar» por defecto (solver de deducción). Bandera con pulsación larga o botón de modo bandera. Despeje en cadena al tocar un número con sus banderas. Estadísticas y mejor tiempo locales. Continúa la partida al recargar.
2. **Reto diario + grupo de amigos (asíncrono)**:
   - Cada día (calendario de `Europe/Madrid`) hay un tablero determinista por dificultad, sin adivinar y con apertura fija en el centro con entre 8 y 64 casillas abiertas. Se genera con PRNG sembrado por la fecha y la dificultad (`engine.createDailyBoard(dayKey, { level })`), idéntico en todos los dispositivos. Sin grupo se juega el reto **Intermedio** (16×16 · 40 minas) por defecto.
   - **Un intento puntuable por persona y día.** El reloj arranca con la primera acción; salir al hub lo pausa y se puede continuar (también tras recargar). Al terminar se guarda el resultado local (tiempo, % despejado, victoria/derrota) y se publica en el grupo.
   - **Grupo**: al crearlo se elige la **dificultad del reto** (Principiante, Intermedio, Avanzado, Experto o Maestro); los amigos que se unen adoptan automáticamente esa misma dificultad y juegan el tablero diario determinista de ese nivel. El grupo se crea con un código aleatorio de 4 letras (QR + enlace `?grupo=CODIGO`); los amigos se unen cuando quieran con enlace o código + nombre (el nombre es obligatorio, nunca se entra por defecto como «Jugador»). Clasificación de hoy en directo (victorias por tiempo; derrotas por % despejado; pendientes al final) y tabla de estadísticas de los últimos 30 días: días jugados, victorias, mejor tiempo, tiempo medio y racha de días seguidos. El historial local (hasta ~30 días) se publica al entrar en un grupo, solo los resultados de la dificultad del grupo. «Salir del grupo» (doble toque) retira la ficha y los resultados propios del grupo.
   - **Una sola identidad por persona**: la pertenencia se guarda en el navegador y se sincroniza entre pestañas; si ya estás en ese grupo no se crea otra ficha. Si entras desde otro navegador/dispositivo y escribes un nombre que ya existe en el grupo, la app pregunta si eres tú para continuar con ese perfil y su historial en vez de duplicarlo. Para volver al grupo: ☰ → Reto diario (el menú muestra `Grupo CODIGO`).
   - Sin grupo también se juega: el hub muestra el resultado de hoy y las estadísticas personales (días, victorias, mejor tiempo, racha).
3. **Duelo 1v1 online**: el anfitrión crea una sala (código de 4 letras, QR y enlace) eligiendo nivel; el otro se une; cuenta atrás sincronizada; ambos juegan **el mismo tablero** con la misma apertura; barra de progreso del rival en directo; gana quien despeje antes o quien no pise una mina; revancha inmediata con nuevo tablero. El invitado puede recargar y retomar la partida.
   - **Casillas al empezar (opcional)**: en el lobby el anfitrión elige entre «Zona descubierta» (por defecto: la apertura segura ya está abierta, igual para los dos) y «Tablero tapado» (todo empieza cubierto; el primer destape de cada jugador abre esa misma zona segura, sin riesgo de pisar una mina ni adivinar). La elección se guarda en preferencias, viaja en el tablero de la sala y se mantiene en las revanchas.
   - **Al pisar una mina (opcional, v1.10)**: «Fin del duelo» (por defecto: derrota inmediata) o **«Seguir (+30 s)»**. Con «Seguir (+30 s)» cada mina pisada suma 30 s al tiempo del jugador, se marca sola con bandera y la partida continúa; el duelo espera a que terminen los dos y gana el **tiempo final más bajo** (tiempo transcurrido + 30 s por mina). El motor (`engine.js`) soporta tableros `forgiving` (mina tocada → resultado `penalty` +30 s, sin derrota; también en despeje en cadena), se serializa en la partida guardada y los segundos de penitencia se conservan al recargar el invitado.

4. **Cuenta con Google y amigos (opcional, v1.9)** — `☰ → Cuenta y amigos`:
   - Inicio de sesión opcional con Google (Firebase Auth); el modo invitado y el juego individual sin conexión siguen funcionando igual.
   - Al iniciar sesión en el navegador donde ya jugaba, se vinculan automáticamente su nombre, récords e historial diario a la cuenta (Firestore `bmProfiles/{uid}` + `bmUserData/{uid}`); si otro usuario de Google inicia sesión en el mismo navegador, no hereda los datos del anterior.
   - Perfil con código de amigo de 6 caracteres, enlace `?amigo=CODIGO` y copia rápida. Añadir amigos por código; solicitudes de amistad con aceptar/rechazar; lista de amigos con presencia (en línea/sin conexión, latido cada 45 s).
   - **Retar a duelo**: desde la lista de amigos se crea una sala con la dificultad de duelo actual y se envía una invitación por Firestore (`bmInbox/{uid}/duelInvites`); al amigo le aparece un aviso para aceptar y entra directamente en la sala. El duelo sigue viajando por MQTT como hasta ahora.

## Fin de partida y revisión (v1.5)
- Al terminar (solo, reto diario o duelo) **no se tapa el tablero**: el resultado aparece en un panel inferior (`#end-dock`) dentro de la vista de juego; el tablero se recoloca encima (el `ResizeObserver` recalcula las celdas) y se ve entero.
- El panel muestra: icono, título, subtítulo, comparación compacta en duelo (tiempo / % despejado de ambos), pista de revancha o de puesto en el grupo, y acciones: `Jugar otra vez` / `Menú` (solo), `Ver clasificación` (reto diario), `Revancha` / `Pedir revancha` / `Salir` (duelo).
- **Revisión «¿Qué falló?»** tras perder (solo, reto diario y duelo): instantánea de la posición anterior al fallo (`tapIndex` guarda `revealed`/`flagged` antes de cada toque) y análisis lógico (`engine.analyzePosition`).
  - El análisis aplica celda única, recuento global y subconjuntos **sin destapar casillas nuevas**, desde la posición y las banderas correctas (las incorrectas se ignoran). Devuelve las jugadas inmediatas ya deducibles: casillas 100 % seguras y minas que se podían marcar.
  - En el tablero: rojo = donde pisaste la mina; verde = casillas ya seguras; bandera con aro azul = mina deducible; bandera con X = bandera mal puesta. Leyenda y resumen textual ("Con lo que ya sabías, N casillas eran 100 % seguras y M minas se podían deducir…" o "No había ninguna jugada segura deducible: tocaba arriesgar").
  - «Ver tablero final» repinta el tablero de después de perder. Desde la revisión se puede jugar otra vez / ver clasificación / pedir o iniciar revancha.
  - En duelo cada jugador revisa su propio tablero; si pierde porque el rival despejó antes, no hay revisión (no hubo error).

## PWA
- `manifest.webmanifest` + service worker (`sw.js`, red primero y caché de respaldo) + iconos 192/512/maskable + capturas.
- Instalable en Android (Chrome: «Instalar aplicación») e iOS (Safari: «Añadir a pantalla de inicio»); en iOS usa icono táctil y modo standalone.
- Rutas relativas: funciona igual en la raíz (`http://localhost:8080/`) que en un subdirectorio (`/buscaminas/`).
- Sin conexión: el shell y el juego individual quedan cacheados; duelo y reto diario online requieren internet.

## Arquitectura online (sin backend propio)
- **Cuenta y amigos**: Firebase Auth (Google) + Cloud Firestore (planes gratuitos), con la configuración web pública en `assets/firebase-config.js` y las reglas de seguridad en `firestore.rules`. Los scripts de Firebase se cargan solo cuando hacen falta. Colecciones con prefijo `bm…` para no chocar con otros usos del proyecto: `bmProfiles`, `bmUserData`, `bmInbox/{uid}/requests`, `bmInbox/{uid}/duelInvites` y `bmFriendships`.
- **Duelos, reto diario y grupos**: viajan por brokers MQTT públicos con WSS y MQTT 5. Lista ordenada: HiveMQ (`wss://broker.hivemq.com:8884/mqtt`) y EMQX (`wss://broker.emqx.io:8084/mqtt`). Al conectar se hace un **autodiagnóstico de mensajes retenidos** (publicar un retenido efímero y recibirlo al suscribirse) y se elige el primer broker sano; el resultado se cachea 4 minutos. Así, si un broker deja de guardar retenidos (EMQX lo hizo durante el desarrollo), se usa el otro automáticamente.
- **Duelos** (`buscaminas/v1/r/<CÓDIGO>/…`): el anfitrión es la autoridad, guarda la sala en memoria y publica el estado como mensaje retenido (caducidad 6 h); el invitado publica eventos (`join`, `ping`, `progress`, `finish`, `rematch-request`, `leave`). Reloj por ping/pong (RTT/2), presencia por latido y cierre por inactividad del anfitrión.
- **Reto diario / grupos** (`buscaminas/v1/g/<CÓDIGO>/…`): cada miembro escribe solo sus propios temas retenidos: `members/<pid>` (ficha, caducidad 90 días) y `day/<AAAA-MM-DD>/<pid>` (resultado, caducidad 35 días). Los clientes se suscriben con comodines (`members/+` y `day/+/+`) y construyen la clasificación y las estadísticas localmente; al salir del grupo se borran los temas propios con payload vacío y los demás lo reflejan al instante.

## Requisitos de calidad
- Táctil fiable: pulsación larga con realimentación visual, sin selección de texto ni menús contextuales.
- Accesible: contraste AA, foco visible, etiquetas ARIA, respeto a `prefers-reduced-motion`.
- Sin cuentas, sin analítica, sin publicidad.

## No objetivos
- Cuentas, ranking global, chat, torneos, publicidad o analítica.
