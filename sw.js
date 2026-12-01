// Service worker mínimo: só exibe e abre as notificações de novos pedidos.
// Não guarda nada em cache, para a página sempre carregar a versão mais recente.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({type: 'window', includeUncontrolled: true}).then((janelas) => {
    for (const janela of janelas) if ('focus' in janela) return janela.focus();
    return self.clients.openWindow('/');
  }));
});
