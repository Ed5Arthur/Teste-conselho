/* CONSELHO · service worker — abre sem internet, sem atrapalhar atualização.
   versao.json nunca é guardado (é o termômetro). A página só entra no cache
   se vier inteira: HTML cortado é pior que nenhum, porque trava pra sempre.
   Pedido para outro endereço (o servidor do conselho) passa direto: nada
   daqui encosta nele. */
const VERSAO = '1.11.0';
const CACHE  = 'conselho-v' + VERSAO;
const CASCA = ['./','./index.html','./manifest.webmanifest',
  './icon-192.png','./icon-512.png','./icon-maskable.png',
  './selo-aviso.png','./aviso-leitor.png','./aviso-espada.png','./aviso-palco.png','./aviso-zaun.png'];

async function inteiro(r){
  try{ return /<\/html>\s*$/i.test(await r.clone().text()); }catch(e){ return false; }
}
self.addEventListener('install', ev => ev.waitUntil((async () => {
  const c = await caches.open(CACHE);
  await Promise.all(CASCA.map(async u => {
    try{
      const r = await fetch(u, {cache:'reload'});
      if(!r.ok) return;
      if(/\.html$|\/$/.test(u) && !(await inteiro(r))) return;
      await c.put(u, r);
    }catch(e){}
  }));
  self.skipWaiting();
})()));
self.addEventListener('activate', ev => ev.waitUntil((async () => {
  const ks = await caches.keys();
  await Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)));
  await self.clients.claim();
})()));

const BASE = self.location.pathname.replace(/sw\.js$/, '');
const semPagina = () => new Response(
  '<meta charset="utf-8"><body style="background:#06040E;color:#EDE6FF;font-family:system-ui;'
  + 'padding:40px;text-align:center"><h2>Sem conexão</h2>'
  + '<p>E o conselho ainda não tinha sido guardado inteiro. Abra uma vez com internet.</p>',
  {headers:{'Content-Type':'text/html; charset=utf-8'}});

self.addEventListener('fetch', ev => {
  const req = ev.request;
  if(req.method !== 'GET') return;
  const url = new URL(req.url);
  if(url.origin !== self.location.origin) return;
  if(url.pathname.endsWith('versao.json')){
    ev.respondWith(fetch(req, {cache:'no-store'})); return;
  }
  if(req.mode === 'navigate'){
    if(url.pathname !== BASE && url.pathname !== BASE + 'index.html') return;
    ev.respondWith((async () => {
      const c = await caches.open(CACHE);
      /* "?v=" é o app pedindo a versão nova de propósito: aí a rede vem primeiro.
         Sem isto o botão de atualizar devolvia a página velha do cache e era
         preciso tocar duas vezes. */
      if(url.searchParams.has('v')){
        try{
          const r = await fetch(req, {cache:'reload'});
          if(r && r.ok && await inteiro(r)){ c.put('./index.html', r.clone()); return r; }
        }catch(e){}
      }
      const guardado = await c.match('./index.html', {ignoreSearch:true});
      const rede = fetch(req).then(async r => {
        if(r && r.ok && await inteiro(r)) c.put('./index.html', r.clone());
        return r;
      }).catch(() => null);
      if(guardado && await inteiro(guardado)) return guardado;
      if(guardado) await c.delete('./index.html');
      return (await rede) || semPagina();
    })());
    return;
  }
  ev.respondWith((async () => {
    const c = await caches.open(CACHE);
    const g = await c.match(req, {ignoreSearch:true});
    const rede = fetch(req).then(r => { if(r && r.ok) c.put(req, r.clone()); return r; }).catch(()=>null);
    if(g) return g;
    const r = await rede;
    if(r) return r;
    throw new Error('offline e sem cópia');
  })());
});

/* tocar no aviso do celular traz o conselho para a frente (e abre o canal, se veio dele) */
self.addEventListener('notificationclick', ev => {
  ev.notification.close();
  const alvo = (ev.notification.data && ev.notification.data.url) || BASE;
  const canal = /abrir=canal/.test(alvo);
  ev.waitUntil((async () => {
    const abertas = await self.clients.matchAll({type:'window', includeUncontrolled:true});
    for(const cl of abertas){
      if(cl.url.indexOf(self.location.origin + BASE) === 0 && 'focus' in cl){
        if(canal){ try{ cl.postMessage({conselho:'abrir', aba:'canal'}); }catch(e){} }
        return cl.focus();
      }
    }
    if(self.clients.openWindow) return self.clients.openWindow(alvo);
  })());
});

/* =====================================================================
   AVISO DE FORA — o servidor manda a cada mensagem nova no canal, mesmo com o
   app fechado. Com o app aberto na frente, o canal já mostra: aqui só avisa a
   página para buscar na hora. Várias mensagens seguidas viram um aviso só.
   ===================================================================== */
const MARCA_PIADA_SW = '🎤 ', MARCA_VEREDITO_SW = '🎤 Veredito da plateia: ', MARCA_ROUBO_SW = '🗡️ ', MARCA_TROCA_SW = '⛓️ ';
function textoDoAviso(d){
  const nome = String(d.nome || 'Conselho'), t = String(d.texto || '').replace(/\s+/g, ' ').trim();
  if(d.tipo === 'teste') return {titulo:'Avisos do Conselho', corpo:'Funcionou: as mensagens do canal chegam aqui mesmo com o app fechado.', linha:''};
  if(t.startsWith(MARCA_VEREDITO_SW)){ const r = t.slice(MARCA_VEREDITO_SW.length); return {titulo:'Veredito da plateia', corpo:r, linha:'Veredito: ' + r}; }
  if(t.startsWith(MARCA_PIADA_SW)){ const r = t.slice(MARCA_PIADA_SW.length); return {titulo:nome + ' subiu ao palco', corpo:r + ' · vote no canal', linha:nome + ' subiu ao palco: ' + r}; }
  if(t.startsWith(MARCA_ROUBO_SW)){
    const r = t.slice(MARCA_ROUBO_SW.length), o = /^roubou \d+ moedas?\b/.test(r) ? 'moedas' : 'XP';
    return {titulo:nome + ' roubou ' + o, corpo:nome + ' ' + r, linha:nome + ' ' + r};
  }
  if(t.startsWith(MARCA_TROCA_SW)){
    const r = t.slice(MARCA_TROCA_SW.length);
    const titulo = /^travou/.test(r) ? 'Troca travada' : /^cobrou/.test(r) ? 'Cobrança na troca' : /^alcan/.test(r) ? 'A troca voltou a andar' : 'Troca';
    return {titulo, corpo:nome + ' ' + r, linha:nome + ' ' + r};
  }
  return {titulo:nome, corpo:t, linha:nome + ': ' + t};
}
async function mostrarAviso(d){
  const janelas = await self.clients.matchAll({type:'window', includeUncontrolled:true});
  janelas.forEach(c => { try{ c.postMessage({conselho:'push', tipo:d.tipo || ''}); }catch(e){} });
  const naFrente = janelas.some(c => c.visibilityState === 'visible' && c.focused);
  if(naFrente && d.tipo !== 'teste') return;
  const a = textoDoAviso(d);
  const tag = d.tipo === 'teste' ? 'conselho-teste' : 'conselho-canal';
  let linhas = [];
  if(tag === 'conselho-canal'){
    try{
      const velhas = await self.registration.getNotifications({tag});
      velhas.forEach(n => { linhas = linhas.concat((n.data && n.data.linhas) || []); });
    }catch(e){}
    linhas.push(a.linha);
    linhas = linhas.slice(-6);
  }
  const varias = linhas.length > 1;
  return self.registration.showNotification(varias ? `Canal do Conselho · ${linhas.length} mensagens` : a.titulo, {
    body: varias ? linhas.join('\n') : a.corpo,
    tag, renotify:true, icon:'icon-192.png', badge:'selo-aviso.png', vibrate:[90, 60, 90], timestamp:Date.now(),
    data:{url:BASE + '?abrir=canal', linhas}
  });
}
self.addEventListener('push', ev => {
  let d = {};
  try{ d = ev.data ? ev.data.json() : {}; }catch(e){ try{ d = {texto:ev.data.text()}; }catch(x){ d = {}; } }
  if(!d || typeof d !== 'object') d = {};
  ev.waitUntil(mostrarAviso(d).catch(() => self.registration.showNotification('Conselho', {body:'Mensagem nova no canal.',
    tag:'conselho-canal', icon:'icon-192.png', badge:'selo-aviso.png', data:{url:BASE + '?abrir=canal', linhas:[]}})));
});
