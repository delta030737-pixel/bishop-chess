// Service worker: caches the game so it loads fast and works offline after the first visit.
// VERSION and PRECACHE are filled in by tools/build_release.py for every deployment.
const VERSION = '20261130162822';
const PRECACHE = ["./assets/backgrounds/page-tile.png", "./assets/backgrounds/room.png", "./assets/backgrounds/scene-balcony.png", "./assets/backgrounds/scene-chapel.png", "./assets/backgrounds/scene-evening.png", "./assets/backgrounds/scene-night.png", "./assets/character/face-alert.png", "./assets/character/face-annoyed.png", "./assets/character/face-attentive.png", "./assets/character/face-blush.png", "./assets/character/face-bride-content.png", "./assets/character/face-bride-teary.png", "./assets/character/face-bride.png", "./assets/character/face-content.png", "./assets/character/face-neutral.png", "./assets/character/face-puzzled.png", "./assets/character/face-shocked.png", "./assets/character/face-sigh.png", "./assets/character/face-sleepy.png", "./assets/character/face-surprised.png", "./assets/character/face-teary.png", "./assets/character/hero-crown.png", "./assets/character/hero-veil.png", "./assets/character/hero.png", "./assets/character/pose-back.png", "./assets/character/pose-cheek.png", "./assets/character/pose-moving.png", "./assets/character/pose-seated.png", "./assets/character/pose-sleep.png", "./assets/character/pose-stand.png", "./assets/character/pose-sulk.png", "./assets/character/pose-thinking.png", "./assets/character/pose-walk0.png", "./assets/character/pose-walk1.png", "./assets/character/pose-walk2.png", "./assets/character/pose-walk3.png", "./assets/character/pose-walk4.png", "./assets/chess-pieces/bB.png", "./assets/chess-pieces/bK.png", "./assets/chess-pieces/bN.png", "./assets/chess-pieces/bP.png", "./assets/chess-pieces/bQ.png", "./assets/chess-pieces/bR.png", "./assets/chess-pieces/wB.png", "./assets/chess-pieces/wK.png", "./assets/chess-pieces/wN.png", "./assets/chess-pieces/wP.png", "./assets/chess-pieces/wQ.png", "./assets/chess-pieces/wR.png", "./assets/fonts/jacquarda-bastarda-9-latin-400-normal.woff2", "./assets/fonts/pixelify-sans-latin-400-normal.woff2", "./assets/fonts/pixelify-sans-latin-600-normal.woff2", "./assets/fonts/pixelify-sans-latin-700-normal.woff2", "./assets/fonts/silkscreen-latin-400-normal.woff2", "./assets/icons/apple-touch-icon.png", "./assets/icons/icon-192.png", "./assets/icons/icon-512.png", "./assets/icons/icon-maskable-512.png", "./assets/ui/anger.png", "./assets/ui/btn-dark.png", "./assets/ui/btn-down.png", "./assets/ui/btn-hover.png", "./assets/ui/btn-pink.png", "./assets/ui/btn.png", "./assets/ui/bubble.png", "./assets/ui/bubble2.png", "./assets/ui/frame-paper.png", "./assets/ui/frame-wood-clear.png", "./assets/ui/frame-wood.png", "./assets/ui/heart.png", "./assets/ui/ico-flag.png", "./assets/ui/ico-gear.png", "./assets/ui/ico-mute.png", "./assets/ui/ico-new.png", "./assets/ui/ico-restart.png", "./assets/ui/ico-sound.png", "./assets/ui/ico-undo.png", "./assets/ui/miniboard.png", "./assets/ui/panel.png", "./assets/ui/question.png", "./assets/ui/sq-dark-0.png", "./assets/ui/sq-dark-1.png", "./assets/ui/sq-dark-2.png", "./assets/ui/sq-light-0.png", "./assets/ui/sq-light-1.png", "./assets/ui/sq-light-2.png", "./assets/ui/swirl.png", "./assets/ui/zzz.png", "./css/animations.css", "./css/pixel-art.css", "./css/relationship.css", "./css/style.css", "./engine/manifest.json", "./engine/stockfish-19-lite-single.js", "./engine/stockfish-19-lite-single.wasm", "./index.html", "./js/animation-manager.js", "./js/audio.js", "./js/character-dialogue.js", "./js/character.js", "./js/chess-engine.js", "./js/chessboard.js", "./js/events.js", "./js/fallback-ai.js", "./js/game.js", "./js/i18n/en.js", "./js/main.js", "./js/relationship.js", "./js/settings.js", "./js/ui.js", "./manifest.webmanifest", "./vendor/chess.js", "./"];
const CACHE = 'bishop-chess-' + VERSION;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('bishop-chess-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  if (req.mode === 'navigate') {
    // pages: network first (fresh updates), cache as fallback (offline)
    e.respondWith(fetch(req).then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put(req, copy)); return r; })
      .catch(() => caches.match(req).then(r => r || caches.match('./index.html'))));
    return;
  }
  // assets: cache first (they are versioned per deployment), network fallback
  e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
    return r;
  })));
});
