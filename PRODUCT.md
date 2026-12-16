# Buscaminas — producto (v1.3)

## Qué es
Juego de buscaminas web **PWA instalable** pensado para jugar en el móvil (y en el PC). Incluye modo individual (funciona sin conexión una vez cargado) y **duelo 1v1 online** en tiempo real sobre el mismo tablero.

- URL pública (GitHub Pages, HTTPS): `https://andresfb8.github.io/buscaminas/`
- Código: `https://github.com/andresfb8/buscaminas`
- Carpeta local: `C:\Users\Usuario\Desktop\Antigravity\buscaminas`

## Supuestos (brief del usuario)
- El usuario quiere «el mejor buscaminas para jugar en mi móvil» y poder jugar **con su novia** para ver quién resuelve antes el mismo mapa.
- Quiere **aprovechar toda la pantalla** sin que las casillas queden demasiado pequeñas para el dedo ni saltos bruscos de dificultad.
- Idioma: español (España). Sin cuentas ni coste.
- El móvil es táctil, en vertical, a una mano.

## Interfaz de juego
- **HUD compacta** arriba (52 px): menú ☰ · minas restantes · cara (nueva partida) · tiempo · botón de modo bandera.
- **Tablero a pantalla completa**: ocupa todo el alto y ancho disponibles; las celdas se dimensionan solas (≥ 20 px en todos los niveles: 39 px en Principiante, 22 px en Intermedio/Avanzado, 20 px en Experto/Maestro).
- El **menú ☰** agrupa: selector de campo (5 niveles con tamaño, minas y récord), Duelo 1v1, Estadísticas y Ajustes.
- Coach flotante solo la primera vez (no ocupa espacio).

## Modos
1. **Solo** — escalera de dificultad (todos verticales):
   - Principiante: 9×9 · 10 minas (81 casillas, 39 px)
   - Intermedio: 16×16 · 40 minas (256 casillas, 22 px)
   - Avanzado: 16×22 · 62 minas (352 casillas, 22 px)
   - Experto: 18×26 · 86 minas (468 casillas, 20 px)
   - Maestro: 18×30 · 110 minas (540 casillas, 20 px; llena la pantalla)
   Primera pulsación siempre segura (zona 3×3). Generación «Sin adivinar» por defecto (solver de deducción). Bandera con pulsación larga o botón de modo bandera. Despeje en cadena al tocar un número con sus banderas. Estadísticas y mejor tiempo locales. Continúa la partida al recargar.
2. **Duelo 1v1 online**: el anfitrión crea una sala (código de 4 letras, QR y enlace) eligiendo nivel; el otro se une desde cualquier móvil con internet; cuenta atrás sincronizada; ambos juegan **el mismo tablero** con la misma apertura; barra de progreso del rival en directo; gana quien despeje antes o quien no pise una mina; revancha inmediata con nuevo tablero. El invitado puede recargar y retomar la partida.

## PWA
- `manifest.webmanifest` + service worker (`sw.js`, red primero y caché de respaldo) + iconos 192/512/maskable + capturas.
- Instalable en Android (Chrome: «Instalar aplicación») e iOS (Safari: «Añadir a pantalla de inicio»); en iOS usa icono táctil y modo standalone.
- Rutas relativas: funciona igual en la raíz (`http://localhost:8080/`) que en un subdirectorio (`/buscaminas/`).
- Sin conexión: el shell y el juego individual quedan cacheados; el duelo online requiere internet.

## Duelo online: arquitectura
- Sin backend propio: salas efímeras sobre un broker MQTT público (`wss://broker.emqx.io:8084/mqtt`, MQTT 5 sobre WebSocket cifrado).
- El **anfitrión es la autoridad**: guarda la sala en memoria, valida eventos del invitado y publica el estado como mensaje retenido (con caducidad de 6 h) en `buscaminas/v1/r/<CÓDIGO>/state`.
- El **invitado** se suscribe al estado y publica eventos (`join`, `ping`, `progress`, `finish`, `rematch-request`, `leave`) en `buscaminas/v1/r/<CÓDIGO>/ev`.
- Sincronización de reloj por ping/pong (RTT/2); presencia por latido (anfitrión cada 2 s, invitado cada 1,8 s); si el anfitrión desaparece, el invitado avisa y cierra la sala a los 30 s.
- Al salir, el anfitrión borra el mensaje retenido y avisa con `closed`.

## Requisitos de calidad
- Táctil fiable: pulsación larga con realimentación visual, sin selección de texto ni menús contextuales.
- Accesible: contraste AA, foco visible, etiquetas ARIA, respeto a `prefers-reduced-motion`.
- Sin cuentas, sin analítica, sin publicidad.

## No objetivos
- Cuentas, ranking global, chat, torneos, publicidad o analítica.
