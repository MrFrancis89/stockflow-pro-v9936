// sw.js — StockFlow Pro Service Worker v9.9.6
// ══════════════════════════════════════════════════════════════════
// v9.9.6 — ASSETS gerado automaticamente por generate-sw.js.
//   Execute `node generate-sw.js` sempre que adicionar ou remover
//   arquivos do projeto. O script reescreve apenas o bloco ASSETS,
//   preservando handlers, comentários e versão.
// ══════════════════════════════════════════════════════════════════
// CORREÇÕES APLICADAS (histórico)
// ══════════════════════════════════════════════════════════════════
// BUG #1 — fetch handler sem tratamento de erro de rede
// BUG #2 — Respostas opacas (cross-origin) eram cacheadas
// BUG #3 — install: sem tratamento de falha parcial de cache
// BUG #4 — VERSION inconsistente com o comentário do cabeçalho
//   PROBLEMA : VERSION = '9.7.5' mas o cabeçalho dizia v9.7.6.
//              CACHE_NAME gerado como 'stockflow-v9-7-5' → usuários
//              com SW antigo não recebiam assets atualizados.
//   CORREÇÃO : VERSION alinhada para '9.7.6'.
// BUG #5 — ft-preparo.js ausente da lista de ASSETS
//   PROBLEMA : Novo módulo Preparo Antecipado não era cacheado →
//              funcionalidade offline indisponível.
//   CORREÇÃO : './ft-preparo.js' adicionado à lista ASSETS.
// BUG #6 — Assets v9.8.x ausentes da lista de ASSETS
//   PROBLEMA : bg-upload.js, bg-upload.css e patch-v980.css não
//              eram cacheados → funcionalidades offline quebradas.
//   CORREÇÃO : Três arquivos adicionados à lista ASSETS.
// BUG #7 — Firebase interceptado pelo fallback de rede offline
//   PROBLEMA : .catch() devolvia index.html para qualquer falha,
//              incluindo requisições Firebase cross-origin. O
//              storage.js recebia HTML ao invés de um erro de rede
//              e não conseguia acionar o fallback via IndexedDB.
//   CORREÇÃO : Requisições Firebase são detectadas e deixadas
//              propagar silenciosamente; storage.js assume controle.
// ══════════════════════════════════════════════════════════════════

// BUG FIX #4: VERSION alinhada com o cabeçalho do arquivo (era '9.7.5').
// v9.8.2: bypass gstatic.com para SDK Firebase não bloquear modo offline.
const VERSION    = '9.9.36';
const CACHE_NAME = 'stockflow-v' + VERSION.replace(/\./g, '-');

const ASSETS = [
    './',
    // ── App shell ─────────────────────────────────────────
    './CHANGELOG.md',
    './fundo-pizza.jpg',
    './icone-192.png',
    './icone-512.png',
    './icone-maskable.png',
    './icone.png',
    './index.html',
    './manifest.json',
    './stockflow-logo.svg',
    // ── CSS ───────────────────────────────────────────────
    './apple-overrides.css',
    './bg-upload.css',
    './ft-style.css',
    './massa-extra.css',
    './patch-v976.css',
    './patch-v980.css',
    './patch-v985.css',
    './style.css',
    // ── Módulos principais ────────────────────────────────
    './alerta.js',
    './auth.js',
    './bg-upload.js',
    './calculadora.js',
    './calendario.js',
    './categorias.js',
    './compras.js',
    './confirm.js',
    './dropdown.js',
    './eventos.js',
    './export.js',
    './firebase.js',
    './firebase.vite.js',
    './idb.js',
    './listafacil.js',
    './main.js',
    './massa.js',
    './modal.js',
    './navegacao.js',
    './parser.js',
    './producao.js',
    './produtos.js',
    './reload.js',
    './search.js',
    './storage.js',
    './store.js',
    './swipe.js',
    './tabela.js',
    './teclado.js',
    './theme.js',
    './toast.js',
    './ui.js',
    './utils.js',
    './vite.config.js',
    // ── Ficha Técnica ─────────────────────────────────────
    './ficha-tecnica.html',
    './ft-app.js',
    './ft-calc.js',
    './ft-custos.js',
    './ft-dashboard.js',
    './ft-exportacao.js',
    './ft-firebase.js',
    './ft-format.js',
    './ft-icons.js',
    './ft-ingredientes.js',
    './ft-preparo.js',
    './ft-receitas.js',
    './ft-storage.js',
    './ft-ui.js',
    // ── Outros ────────────────────────────────────────────
    './package.json',
];

// BUG FIX #3: install tolerante a falhas parciais.
self.addEventListener('install', e => {
    e.waitUntil(
        caches.open(CACHE_NAME).then(async cache => {
            const results = await Promise.allSettled(
                ASSETS.map(url =>
                    fetch(url).then(res => {
                        if (!res.ok) throw new Error(`HTTP ${res.status} para ${url}`);
                        return cache.put(url, res);
                    })
                )
            );
            const falhos = results.filter(r => r.status === 'rejected');
            if (falhos.length) {
                console.warn(`[SW] ${falhos.length} asset(s) não cacheados:`,
                    falhos.map(f => f.reason?.message || f.reason));
            }
        }).then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', e => {
    e.waitUntil(
        caches.keys()
            .then(keys => Promise.all(
                keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))
            ))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', e => {
    if (e.request.method !== 'GET') return;

    // BUG FIX #7: Requisições Firebase (cross-origin) não devem ser interceptadas.
    // Cobre tanto o SDK compat v9 (legado) quanto o SDK modular v10 (v9.9.6).
    const isFirebase = url.includes('firebaseio.com') ||
                       url.includes('firestore.googleapis.com') ||
                       url.includes('firebase.googleapis.com') ||
                       url.includes('identitytoolkit.googleapis.com') ||
                       url.includes('gstatic.com/firebasejs');
    if (isFirebase) return;

    e.respondWith(
        caches.match(e.request).then(cached => {
            // Cache hit → retorna imediatamente.
            if (cached) return cached;

            // BUG FIX #1 & #2: fetch com fallback robusto.
            return fetch(e.request)
                .then(response => {
                    // BUG FIX #2: só cacheia respostas same-origin bem-sucedidas.
                    if (response && response.status === 200 && response.type === 'basic') {
                        const clone = response.clone();
                        caches.open(CACHE_NAME).then(cache => cache.put(e.request, clone));
                    }
                    return response;
                })
                .catch(() => {
                    // BUG FIX #1: rede falhou e não há cache → fallback para index.html
                    return caches.match('./index.html').then(fallback =>
                        fallback || new Response('Sem conexão e sem cache disponível.', {
                            status: 503,
                            headers: { 'Content-Type': 'text/plain; charset=utf-8' }
                        })
                    );
                });
        })
    );
});
