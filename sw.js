// Service worker da Gráfica do Socorrão I.
// - Torna o site instalável (PWA) e mostra uma tela simples quando não há internet.
// - Recebe as notificações push do servidor, mesmo com o app fechado.
// Não guarda a página em cache, para sempre carregar a versão mais recente.
const OFFLINE = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Sem conexão · Gráfica</title>
<style>body{font-family:system-ui,sans-serif;margin:0;min-height:100vh;display:grid;place-items:center;background:#f5f6fb;color:#1f2937;text-align:center;padding:1.5rem}
button{margin-top:1rem;padding:.7rem 1.4rem;border-radius:10px;border:0;background:#312e81;color:#fff;font-size:1rem}</style></head>
<body><main><h1>Sem conexão</h1><p>Não foi possível falar com o servidor da gráfica.<br>Confira a internet e tente de novo.</p>
<button onclick="location.reload()">Tentar novamente</button></main></body></html>`;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  if (event.request.mode !== 'navigate') return;
  event.respondWith(fetch(event.request).catch(() =>
    new Response(OFFLINE, {headers: {'Content-Type': 'text/html; charset=utf-8'}})));
});

self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = {body: event.data?.text() || ''}; }
  const title = data.title || 'Gráfica do Socorrão I';
  const options = {
    body: data.body || '', tag: data.tag || 'grafica', renotify: true,
    icon: '/assets/icone-192.png', badge: '/assets/icone-96.png', lang: 'pt-BR',
    requireInteraction: data.kind === 'team', vibrate: [250, 120, 250],
    data: {url: data.url || '/', kind: data.kind || ''}
  };
  event.waitUntil((async () => {
    await self.registration.showNotification(title, options);
    // Avisa as abas abertas para atualizarem a fila ou o pedido na hora.
    const janelas = await self.clients.matchAll({type: 'window', includeUncontrolled: true});
    for (const janela of janelas) janela.postMessage({type: 'grafica-push', data});
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || '/', self.location.origin).href;
  event.waitUntil(self.clients.matchAll({type: 'window', includeUncontrolled: true}).then(async (janelas) => {
    for (const janela of janelas) {
      if (!('focus' in janela)) continue;
      // Abre o destino na janela já aberta, sem perder o login da equipe.
      janela.postMessage({type: 'grafica-abrir', url});
      return janela.focus();
    }
    return self.clients.openWindow(url);
  }));
});

// O navegador trocou a inscrição (raro): renova no servidor com as mesmas finalidades.
self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil((async () => {
    const antiga = event.oldSubscription;
    const resposta = await fetch('/api/push/key', {cache: 'no-store'});
    const {publicKey} = await resposta.json();
    const chave = Uint8Array.from(atob(publicKey.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - publicKey.length % 4) % 4)), c => c.charCodeAt(0));
    const nova = event.newSubscription || await self.registration.pushManager.subscribe({userVisibleOnly: true, applicationServerKey: chave});
    if (!antiga) return;
    const situacao = await (await fetch('/api/push/status', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({endpoint: antiga.endpoint})})).json();
    for (const id of situacao.protocols || []) {
      await fetch('/api/push/follow', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({id, subscription: nova.toJSON()})});
    }
  })().catch(() => {}));
});
