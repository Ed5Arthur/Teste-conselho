/* CONSELHO · service worker — abre sem internet, sem atrapalhar atualização.
   versao.json nunca é guardado (é o termômetro). A página só entra no cache
   se vier inteira: HTML cortado é pior que nenhum, porque trava pra sempre.
   Pedido para outro endereço (o servidor do conselho) passa direto: nada
   daqui encosta nele. */
const VERSAO = '1.13.0';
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
  /* quem mora neste aparelho e as letras da arte do aviso atravessam as versões */
  await Promise.all(ks.filter(k => k !== CACHE && k !== CACHE_EU && k !== CACHE_LETRAS).map(k => caches.delete(k)));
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
   A ARTE DO AVISO (1.12.0)
   O Android desenha a moldura do aviso — ícone, nome do app, hora, título e
   texto — e nenhum app muda isso. A imagem grande, que aparece com o aviso
   aberto, é nossa: ela é desenhada aqui, na hora, no estilo de quem recebe
   (o assento deste aparelho), com a mensagem escrita dentro.
     Dokja: página de caderno escrita à mão · Zoro: pedra com três cortes que
     atravessam o texto entalhado · Takaba: letreiro de palco · Ekko: muro de
     Zaun pichado, com o texto voltando no tempo.
   A página conta quem mora aqui (mensagem 'eu'); a letra de cada tema vem uma
   vez da internet e fica guardada. Sem assento, sem OffscreenCanvas ou se
   demorar, o aviso sai como antes, só com texto — nunca deixa de sair.
   ===================================================================== */
const CACHE_EU = 'conselho-eu', CACHE_LETRAS = 'conselho-letras-v1';
const TEMA_DO_ASSENTO = {dokja:'leitor', zoro:'espada', takaba:'palco', ekko:'zaun'};
const LETRAS_CDN = 'https://cdn.jsdelivr.net/fontsource/fonts/';
const LETRA_DO_TEMA = {
  leitor:{fam:'Caveat', peso:'600', arq:'caveat@latest/latin-600-normal.woff2'},
  espada:{fam:'Shippori Mincho B1', peso:'800', arq:'shippori-mincho-b1@latest/latin-800-normal.woff2'},
  palco:{fam:'Oswald', peso:'600', arq:'oswald@latest/latin-600-normal.woff2'},
  zaun:{fam:'Permanent Marker', peso:'400', arq:'permanent-marker@latest/latin-400-normal.woff2'}
};
const ARTE = {w:1440, h:720, prazoLetra:2500, prazo:4000, qualidade:0.86};
const comPrazo = (p, ms) => Promise.race([Promise.resolve(p).catch(() => null),
  new Promise(r => setTimeout(() => r(null), ms))]);

async function quemSouEu(){
  try{
    const c = await caches.open(CACHE_EU), r = await c.match('./eu');
    if(!r) return null;
    const d = await r.json();
    return d && TEMA_DO_ASSENTO[d.quem] ? {quem:d.quem, tema:TEMA_DO_ASSENTO[d.quem]} : null;
  }catch(e){ return null; }
}
async function guardarEu(quem){
  try{
    const c = await caches.open(CACHE_EU);
    if(!TEMA_DO_ASSENTO[quem]){ await c.delete('./eu'); return; }
    await c.put('./eu', new Response(JSON.stringify({quem}), {headers:{'Content-Type':'application/json'}}));
  }catch(e){}
}
const letraPronta = {};
async function prepararLetra(tema, prazo){
  const l = LETRA_DO_TEMA[tema];
  if(!l || typeof FontFace === 'undefined' || !self.fonts) return false;
  if(letraPronta[tema]) return true;
  try{
    const url = LETRAS_CDN + l.arq, c = await caches.open(CACHE_LETRAS);
    let r = await c.match(url);
    if(!r){
      r = await comPrazo(fetch(url, {mode:'cors'}), prazo || ARTE.prazoLetra);
      if(!r || !r.ok) return false;
      try{ await c.put(url, r.clone()); }catch(e){}
    }
    const ff = new FontFace(l.fam, await r.arrayBuffer(), {weight:l.peso});
    await ff.load();
    self.fonts.add(ff);
    return (letraPronta[tema] = true);
  }catch(e){ return false; }
}

/* ---------- ferramentas de desenho ---------- */
function sorteio(s){ return () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
/* quebra em linhas; palavra maior que a linha (um link) é cortada no meio */
function quebrar(g, txt, larg){
  const ls = []; let l = '';
  String(txt).split(/\s+/).filter(Boolean).forEach(p => {
    while(g.measureText(p).width > larg && p.length > 1){
      let n = p.length - 1;
      while(n > 1 && g.measureText(p.slice(0, n)).width > larg) n--;
      if(l){ ls.push(l); l = ''; }
      ls.push(p.slice(0, n)); p = p.slice(n);
    }
    const t = l ? l + ' ' + p : p;
    if(l && g.measureText(t).width > larg){ ls.push(l); l = p; } else l = t;
  });
  if(l) ls.push(l);
  return ls.length ? ls : [''];
}
/* o maior tamanho em que o texto cabe em "max" linhas; se nem no menor couber, corta com … */
function caber(g, txt, molde, tam, larg, max, min){
  let s = tam, ls;
  for(;; s -= 4){
    g.font = molde.replace('#', s);
    ls = quebrar(g, txt, larg);
    if(ls.length <= max || s - 4 < min) break;
  }
  if(ls.length > max){
    ls = ls.slice(0, max);
    let u = ls[max - 1];
    while(u && g.measureText(u + '…').width > larg) u = u.replace(/\s*\S+$/, '') || u.slice(0, -1);
    ls[max - 1] = u + '…';
  }
  return {ls, s};
}
function retangulo(g, x, y, w, h, r){
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

/* ---------- Dokja: a página do caderno ---------- */
function arteCaderno(g, d){
  const W = ARTE.w, H = ARTE.h, R = sorteio(7), tinta = '#1F3C88';
  g.fillStyle = '#FBF8EE'; g.fillRect(0, 0, W, H);
  for(let i = 0; i < 7000; i++){ g.fillStyle = R() < .55 ? 'rgba(110,95,60,.05)' : 'rgba(255,255,255,.5)'; g.fillRect(R() * W, R() * H, 2, 2); }
  g.strokeStyle = 'rgba(60,120,185,.35)'; g.lineWidth = 2;
  for(let y = 176; y < H; y += 80){ g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
  g.strokeStyle = 'rgba(200,60,75,.5)'; g.lineWidth = 3; g.beginPath(); g.moveTo(176, 0); g.lineTo(176, H); g.stroke();
  for(let y = 96; y < H; y += 160){ g.fillStyle = '#ECE7D8'; g.beginPath(); g.arc(84, y, 22, 0, 7); g.fill();
    g.strokeStyle = 'rgba(90,80,60,.18)'; g.lineWidth = 2; g.stroke(); }
  g.fillStyle = '#0E76B8'; g.beginPath(); g.moveTo(1236, 0); g.lineTo(1300, 0); g.lineTo(1300, 214); g.lineTo(1268, 184);
  g.lineTo(1236, 214); g.closePath(); g.fill();
  g.fillStyle = tinta; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  g.font = '600 46px Caveat, cursive'; g.fillText(d.data || '', 1050, 118);
  g.save(); g.translate(224, 0); g.rotate(-.006);
  const cab = caber(g, d.fala ? d.cab + ':' : d.cab, '600 #px Caveat, cursive', 52, 800, 1, 36);
  g.fillText(cab.ls[0], 0, 156);
  const {ls} = caber(g, d.txt, '600 #px Caveat, cursive', 76, 960, 5, 44);
  ls.forEach((l, i) => g.fillText(l, 0, 176 + 80 * (i + 1) - 16));
  if(d.extra){ g.fillStyle = 'rgba(31,60,136,.55)'; g.font = '600 40px Caveat, cursive'; g.fillText(d.extra, 0, 690); }
  g.restore();
  g.save(); g.strokeStyle = tinta; g.lineWidth = 4; g.lineJoin = 'round'; g.beginPath();
  for(let i = 0; i <= 5; i++){ const a = -Math.PI / 2 + i * 4 * Math.PI / 5, x = 1300 + 40 * Math.cos(a), y = 600 + 40 * Math.sin(a);
    if(i) g.lineTo(x, y); else g.moveTo(x, y); }
  g.stroke(); g.restore();
}
/* ---------- Zoro: a pedra cortada ---------- */
function lente(g, a, b, n, w){
  const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
  g.beginPath(); g.moveTo(a[0], a[1]); g.quadraticCurveTo(mx + n[0] * w * 2, my + n[1] * w * 2, b[0], b[1]);
  g.quadraticCurveTo(mx - n[0] * w * 2, my - n[1] * w * 2, a[0], a[1]); g.fill();
}
function entalhar(g, t, x, y){
  g.fillStyle = 'rgba(255,255,255,.32)'; g.fillText(t, x + 3, y + 3);
  g.fillStyle = 'rgba(0,0,0,.55)'; g.fillText(t, x - 2, y - 2);
  g.fillStyle = '#1A1F1C'; g.fillText(t, x, y);
}
function artePedra(g, d){
  const W = ARTE.w, H = ARTE.h, R = sorteio(11), letra = '"Shippori Mincho B1", "Noto Serif CJK JP", serif';
  g.fillStyle = '#5B625D'; g.fillRect(0, 0, W, H);
  for(let i = 0; i < 420; i++){ const r = 8 + R() * 80;
    g.fillStyle = R() < .5 ? `rgba(0,0,0,${.02 + R() * .04})` : `rgba(200,215,205,${.015 + R() * .03})`;
    g.beginPath(); g.arc(R() * W, R() * H, r, 0, 7); g.fill(); }
  for(let i = 0; i < 12000; i++){ const s = 1 + R() * 2.4; g.fillStyle = R() < .55 ? 'rgba(0,0,0,.28)' : 'rgba(255,255,255,.08)';
    g.fillRect(R() * W, R() * H, s, s); }
  g.strokeStyle = 'rgba(0,0,0,.32)'; g.lineWidth = 1.5;
  for(let k = 0; k < 5; k++){ let x = R() * W, y = R() * H; g.beginPath(); g.moveTo(x, y);
    for(let j = 0; j < 8; j++){ x += (R() - .5) * 50; y += (R() - .2) * 35; g.lineTo(x, y); } g.stroke(); }
  const cortes = [150, 575, 1000].map(x => ({a:[x, H + 30], b:[x + 360, -30]}));
  const L = Math.hypot(360, H + 60), u = [360 / L, -(H + 60) / L], n = [-u[1], u[0]];
  g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  const {ls, s} = caber(g, d.txt, '800 #px ' + letra, 78, 1000, 3, 46);
  const lh = s * 1.25, y0 = H / 2 + s * .35 - (ls.length - 1) * lh / 2 + 20;
  /* o texto é cortado junto com a pedra: cada pedaço entre dois cortes escorrega um pouco */
  for(let i = 0; i <= 3; i++){
    const e = i === 0 ? {a:[-60, H + 30], b:[-60, -30]} : cortes[i - 1], dd = i === 3 ? {a:[W + 60, H + 30], b:[W + 60, -30]} : cortes[i];
    g.save(); g.beginPath(); g.moveTo(e.a[0], e.a[1]); g.lineTo(e.b[0], e.b[1]); g.lineTo(dd.b[0], dd.b[1]); g.lineTo(dd.a[0], dd.a[1]);
    g.closePath(); g.clip();
    ls.forEach((l, j) => entalhar(g, l, W / 2 + u[0] * i * 12, y0 + j * lh + u[1] * i * 12));
    g.restore();
  }
  const cab = caber(g, d.cab, '800 #px ' + letra, 40, 900, 1, 28);
  entalhar(g, cab.ls[0], W / 2, 118);
  g.font = '800 56px ' + letra; ['三', '刀', '流'].forEach((k, i) => entalhar(g, k, 84, 200 + i * 66));
  if(d.extra){ g.font = '800 32px ' + letra; entalhar(g, d.extra, W / 2, 676); }
  cortes.forEach(c => { g.fillStyle = 'rgba(0,0,0,.5)'; lente(g, c.a, c.b, n, 6);
    g.save(); g.shadowColor = '#7CE8B0'; g.shadowBlur = 22; g.fillStyle = '#E2FFF0'; lente(g, c.a, c.b, n, 2.2); g.restore(); });
}
/* ---------- Takaba: o letreiro do palco ---------- */
function feixe(g, x0, y0, x1, y1, cor){
  const a = Math.atan2(y1 - y0, x1 - x0), L = Math.hypot(x1 - x0, y1 - y0) * 1.3;
  g.save(); g.translate(x0, y0); g.rotate(a);
  const gr = g.createLinearGradient(0, 0, L, 0); gr.addColorStop(0, cor); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.beginPath(); g.moveTo(0, -12); g.lineTo(L, -230); g.lineTo(L, 230); g.lineTo(0, 12); g.closePath(); g.fill();
  g.restore();
}
function artePalco(g, d){
  const W = ARTE.w, H = ARTE.h, letra = 'Oswald, "Roboto Condensed", sans-serif';
  g.fillStyle = '#16071F'; g.fillRect(0, 0, W, H);
  g.strokeStyle = 'rgba(255,255,255,.035)'; g.lineWidth = 2;
  for(let x = 0; x < W; x += 60){ g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H - 110); g.stroke(); }
  feixe(g, 330, -20, W / 2, 330, 'rgba(255,224,102,.22)'); feixe(g, W - 330, -20, W / 2, 330, 'rgba(255,120,220,.18)');
  g.fillStyle = '#24102A'; g.fillRect(0, H - 110, W, 110);
  g.fillStyle = 'rgba(255,224,102,.12)'; g.beginPath(); g.ellipse(W / 2, H - 58, 430, 44, 0, 0, 7); g.fill();
  g.strokeStyle = 'rgba(255,224,102,.35)'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, H - 110); g.lineTo(W, H - 110); g.stroke();
  const sx = 320, sy = 158, sw = 800, sh = 340;
  g.fillStyle = '#2E0E38'; retangulo(g, sx - 30, sy - 30, sw + 60, sh + 60, 24); g.fill();
  g.fillStyle = '#FFF6E6'; retangulo(g, sx, sy, sw, sh, 8); g.fill();
  g.save(); g.shadowColor = '#FFE066'; g.shadowBlur = 18; g.fillStyle = '#FFE066';
  const bx = sx - 15, by = sy - 15, bw = sw + 30, bh = sh + 30, passo = 40;
  for(let x = bx; x <= bx + bw + 1; x += passo) [by, by + bh].forEach(y => { g.beginPath(); g.arc(x, y, 8, 0, 7); g.fill(); });
  for(let y = by + passo; y < by + bh - 1; y += passo) [bx, bx + bw].forEach(x => { g.beginPath(); g.arc(x, y, 8, 0, 7); g.fill(); });
  g.restore();
  g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillStyle = '#B3208A';
  const cab = caber(g, (d.fala ? 'Ao microfone · ' + d.cab : d.cab).toUpperCase(), '600 #px ' + letra, 34, sw - 80, 1, 24);
  g.fillText(cab.ls[0], W / 2, sy + 64);
  g.fillStyle = '#E9B8DA'; g.fillRect(W / 2 - 140, sy + 84, 280, 3);
  const {ls, s} = caber(g, String(d.txt).toUpperCase(), '600 #px ' + letra, 66, sw - 90, 3, 38);
  const A = sy + 100, B = sy + sh - 26, lh = s * 1.1, bloco = s * .74 + (ls.length - 1) * lh;
  g.fillStyle = '#2A0B33'; ls.forEach((l, i) => g.fillText(l, W / 2, A + (B - A - bloco) / 2 + s * .74 + i * lh));
  for(const lado of [0, 1]) for(let i = 0; i < 6; i++){
    const x0 = lado ? W - (i + 1) * 40 : i * 40, gr = g.createLinearGradient(x0, 0, x0 + 40, 0);
    gr.addColorStop(0, '#4F0839'); gr.addColorStop(.5, '#A0187A'); gr.addColorStop(1, '#4F0839'); g.fillStyle = gr;
    const v = (lado ? -1 : 1) * i * 6;
    g.beginPath(); g.moveTo(x0, 0); g.lineTo(x0 + 40, 0); g.lineTo(x0 + 40 + v, H); g.lineTo(x0 + v, H); g.closePath(); g.fill();
  }
  g.fillStyle = '#7A0F5C'; g.fillRect(0, 0, W, 42);
  for(let x = 0; x < W; x += 120){ g.beginPath(); g.arc(x + 60, 42, 60, 0, Math.PI); g.fill(); }
  g.strokeStyle = '#FFE066'; g.lineWidth = 4;
  for(let x = 0; x < W; x += 120){ g.beginPath(); g.arc(x + 60, 42, 60, 0, Math.PI); g.stroke(); }
  g.strokeStyle = '#0B0410'; g.lineWidth = 8; g.beginPath(); g.moveTo(W / 2, H - 30); g.lineTo(W / 2, 566); g.stroke();
  g.beginPath(); g.moveTo(W / 2 - 60, H - 30); g.lineTo(W / 2 + 60, H - 30); g.stroke();
  g.fillStyle = '#0B0410'; g.beginPath(); g.ellipse(W / 2, 556, 17, 24, 0, 0, 7); g.fill();
  if(d.extra){ g.fillStyle = '#FFE066'; g.font = '600 30px ' + letra; g.textAlign = 'right'; g.fillText(d.extra.toUpperCase(), W - 270, H - 40); }
}
/* ---------- Ekko: o muro de Zaun ---------- */
function relogioZaun(g, cx, cy, r){
  g.save(); g.strokeStyle = 'rgba(95,232,224,.9)'; g.shadowColor = '#5FE8E0'; g.shadowBlur = 14; g.lineCap = 'round';
  g.lineWidth = 7; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.stroke();
  for(let i = 0; i < 12; i++){ const a = i * Math.PI / 6; g.lineWidth = i % 3 ? 3 : 6; g.beginPath();
    g.moveTo(cx + Math.cos(a) * r * .8, cy + Math.sin(a) * r * .8); g.lineTo(cx + Math.cos(a) * r * .93, cy + Math.sin(a) * r * .93); g.stroke(); }
  g.lineWidth = 7; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx, cy - r * .62); g.moveTo(cx, cy); g.lineTo(cx - r * .42, cy + r * .12); g.stroke();
  g.strokeStyle = 'rgba(255,176,58,.95)'; g.shadowColor = '#FFB03A'; g.lineWidth = 6;
  const rr = r * 1.28, a0 = -.35, a1 = -2.35;
  g.beginPath(); g.arc(cx, cy, rr, a0, a1, true); g.stroke();
  const ex = cx + Math.cos(a1) * rr, ey = cy + Math.sin(a1) * rr, t = a1 - Math.PI / 2;
  g.fillStyle = 'rgba(255,176,58,.95)'; g.beginPath(); g.moveTo(ex + Math.cos(t) * 22, ey + Math.sin(t) * 22);
  g.lineTo(ex + Math.cos(t + 2.3) * 16, ey + Math.sin(t + 2.3) * 16); g.lineTo(ex + Math.cos(t - 2.3) * 16, ey + Math.sin(t - 2.3) * 16);
  g.closePath(); g.fill(); g.restore();
}
function arteZaun(g, d){
  const W = ARTE.w, H = ARTE.h, R = sorteio(3), letra = '"Permanent Marker", cursive';
  g.fillStyle = '#041513'; g.fillRect(0, 0, W, H);
  for(let r = 0; r < 13; r++) for(let c = -1; c < 11; c++){
    const x = c * 150 + (r % 2 ? 75 : 0), y = r * 58, v = R();
    g.fillStyle = `rgb(${14 + v * 14 | 0},${44 + v * 22 | 0},${42 + v * 20 | 0})`; g.fillRect(x + 3, y + 3, 144, 52);
  }
  for(let i = 0; i < 5000; i++){ g.fillStyle = R() < .6 ? 'rgba(0,0,0,.25)' : 'rgba(95,232,224,.05)'; const s = 1 + R() * 3;
    g.fillRect(R() * W, R() * H, s, s); }
  let gr = g.createRadialGradient(W / 2, H + 80, 40, W / 2, H + 80, 760);
  gr.addColorStop(0, 'rgba(95,232,224,.34)'); gr.addColorStop(1, 'rgba(95,232,224,0)'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
  gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, 'rgba(0,0,0,.55)'); gr.addColorStop(.5, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  relogioZaun(g, 1200, 300, 112);
  g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillStyle = '#FFB03A';
  const cab = caber(g, d.cab, '#px ' + letra, 38, 900, 1, 26);
  g.fillText(cab.ls[0], 120, 112);
  g.save(); g.translate(120, 0); g.rotate(-.035);
  const {ls, s} = caber(g, d.txt, '#px ' + letra, 72, 860, 4, 42);
  const lh = s * 1.2, y0 = 380 - (ls.length - 1) * lh / 2 + s * .3;
  /* os rastros: o texto um instante antes, como o Z-Drive voltando */
  [[-46, .16], [-23, .3]].forEach(([dx, a]) => { g.fillStyle = `rgba(255,176,58,${a})`; ls.forEach((l, i) => g.fillText(l, dx, y0 + i * lh)); });
  g.save(); g.shadowColor = '#5FE8E0'; g.shadowBlur = 22; g.fillStyle = '#86F5EE'; ls.forEach((l, i) => g.fillText(l, 0, y0 + i * lh)); g.restore();
  g.strokeStyle = 'rgba(134,245,238,.75)'; g.lineCap = 'round';
  ls.forEach((l, i) => { const w = g.measureText(l).width;
    for(let k = 0; k < 3 && w > 60; k++){ const x = 20 + R() * (w - 40), y = y0 + i * lh + 6, len = 14 + R() * 44;
      g.lineWidth = 3 + R() * 3; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + len); g.stroke(); } });
  g.restore();
  for(let i = 0; i < 24; i++){ const x = R() * W, y = H * .4 + R() * H * .6, r = 2 + R() * 4;
    g.save(); g.shadowColor = '#E7FF8A'; g.shadowBlur = 16; g.fillStyle = 'rgba(231,255,138,.9)'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.restore(); }
  if(d.extra){ g.fillStyle = '#FFB03A'; g.font = '30px ' + letra; g.fillText(d.extra, 120, 680); }
}
const ARTES = {leitor:arteCaderno, espada:artePedra, palco:artePalco, zaun:arteZaun};

/* d: {cab, txt, fala, extra}. Devolve a imagem pronta (data:) ou null. */
async function desenharArte(tema, d){
  if(typeof OffscreenCanvas === 'undefined' || !ARTES[tema]) return null;
  await comPrazo(prepararLetra(tema), ARTE.prazoLetra);
  const c = new OffscreenCanvas(ARTE.w, ARTE.h), g = c.getContext('2d');
  if(!g) return null;
  const h = new Date();
  ARTES[tema](g, Object.assign({cab:'', txt:'', fala:false, extra:''}, d,
    {data:String(h.getDate()).padStart(2, '0') + '/' + String(h.getMonth() + 1).padStart(2, '0')}));
  const b = await c.convertToBlob({type:'image/jpeg', quality:ARTE.qualidade});
  return await new Promise((ok, erro) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = erro; f.readAsDataURL(b); });
}
async function arteDoAviso(d){
  try{
    const eu = await quemSouEu();
    if(!eu) return null;
    return await comPrazo(desenharArte(eu.tema, d), ARTE.prazo);
  }catch(e){ return null; }
}

/* =====================================================================
   AVISO DE FORA — o servidor manda a cada mensagem nova no canal, mesmo com o
   app fechado. Com o app aberto na frente, o canal já mostra: aqui só avisa a
   página para buscar na hora. Várias mensagens seguidas viram um aviso só.
   ===================================================================== */
const MARCA_PIADA_SW = '🎤 ', MARCA_VEREDITO_SW = '🎤 Veredito da plateia: ', MARCA_ROUBO_SW = '🗡️ ', MARCA_TROCA_SW = '⛓️ ';
const MARCA_CONVOCA_SW = '📯 ', MARCA_PRESENTE_SW = '🙋 ';
/* titulo/corpo: o texto do Android. cab/arte: o que vai escrito na imagem. */
function textoDoAviso(d){
  const nome = String(d.nome || 'Conselho'), t = String(d.texto || '').replace(/\s+/g, ' ').trim();
  if(d.tipo === 'teste'){
    const corpo = 'Funcionou: as mensagens do canal chegam aqui mesmo com o app fechado.';
    return {titulo:'Avisos do Conselho', corpo, linha:'', cab:'Avisos do Conselho', arte:corpo};
  }
  if(t.startsWith(MARCA_VEREDITO_SW)){ const r = t.slice(MARCA_VEREDITO_SW.length);
    return {titulo:'Veredito da plateia', corpo:r, linha:'Veredito: ' + r, cab:'Veredito da plateia', arte:r}; }
  if(t.startsWith(MARCA_PIADA_SW)){ const r = t.slice(MARCA_PIADA_SW.length);
    return {titulo:nome + ' subiu ao palco', corpo:r + ' · vote no canal', linha:nome + ' subiu ao palco: ' + r, cab:nome + ' subiu ao palco', arte:r}; }
  if(t.startsWith(MARCA_ROUBO_SW)){
    const r = t.slice(MARCA_ROUBO_SW.length), o = /^roubou \d+ moedas?\b/.test(r) ? 'moedas' : 'XP';
    return {titulo:nome + ' roubou ' + o, corpo:nome + ' ' + r, linha:nome + ' ' + r, cab:nome + ' roubou ' + o, arte:nome + ' ' + r};
  }
  if(t.startsWith(MARCA_TROCA_SW)){
    const r = t.slice(MARCA_TROCA_SW.length);
    const titulo = /^travou/.test(r) ? 'Troca travada' : /^cobrou/.test(r) ? 'Cobrança na troca' : /^alcan/.test(r) ? 'A troca voltou a andar' : 'Troca';
    return {titulo, corpo:nome + ' ' + r, linha:nome + ' ' + r, cab:titulo, arte:nome + ' ' + r};
  }
  /* 1.12.0: a convocação tem aviso próprio, fora da pilha da conversa */
  if(t.startsWith(MARCA_CONVOCA_SW)){
    const r = t.slice(MARCA_CONVOCA_SW.length).trim() || 'Todos ao Canal';
    return {titulo:nome + ' convocou o Conselho', corpo:r, linha:nome + ' convocou o Conselho: ' + r,
      cab:nome + ' convocou o Conselho', arte:r, convoca:true};
  }
  if(t.startsWith(MARCA_PRESENTE_SW)){
    const r = t.slice(MARCA_PRESENTE_SW.length).trim() || 'tô aqui';
    return {titulo:nome + ' respondeu à convocação', corpo:r, linha:nome + ' respondeu à convocação: ' + r, cab:nome, arte:r, fala:true};
  }
  return {titulo:nome, corpo:t, linha:nome + ': ' + t, cab:nome, arte:t, fala:true};
}
async function mostrarAviso(d){
  const janelas = await self.clients.matchAll({type:'window', includeUncontrolled:true});
  janelas.forEach(c => { try{ c.postMessage({conselho:'push', tipo:d.tipo || ''}); }catch(e){} });
  const naFrente = janelas.some(c => c.visibilityState === 'visible' && c.focused);
  if(naFrente && d.tipo !== 'teste') return;
  const a = textoDoAviso(d);
  const tag = d.tipo === 'teste' ? 'conselho-teste' : a.convoca ? 'conselho-convoca' : 'conselho-canal';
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
  const op = {
    body: varias ? linhas.join('\n') : a.corpo,
    tag, renotify:true, icon:'icon-192.png', badge:'selo-aviso.png',
    vibrate:a.convoca ? [300, 120, 300, 120, 600] : [90, 60, 90], timestamp:Date.now(),
    data:{url:BASE + '?abrir=canal', linhas}
  };
  if(a.convoca) op.requireInteraction = true;
  /* várias juntas: a imagem mostra a última, com a conta das outras */
  const imagem = await arteDoAviso({cab:a.cab, txt:a.arte, fala:!!a.fala, extra:varias ? `+${linhas.length - 1} no canal` : ''});
  if(imagem) op.image = imagem;
  return self.registration.showNotification(varias ? `Canal do Conselho · ${linhas.length} mensagens` : a.titulo, op);
}
/* aviso que a própria página pede (o fim do foco): a arte sai daqui também */
async function mostrarLocal(d){
  const titulo = String(d.titulo || 'Conselho').slice(0, 80), corpo = String(d.corpo || '').slice(0, 300);
  const eu = await quemSouEu();
  const op = {body:corpo, icon:'icon-192.png', badge:'selo-aviso.png', tag:String(d.tag || 'conselho-foco').slice(0, 40), renotify:true,
    vibrate:Array.isArray(d.vibrate) ? d.vibrate.slice(0, 12).map(n => Math.max(0, Math.min(2000, +n || 0))) : [200],
    data:{url:typeof d.url === 'string' && d.url.indexOf(self.location.origin) === 0 ? d.url : BASE}};
  const imagem = await arteDoAviso({cab:titulo, txt:corpo});
  if(imagem) op.image = imagem;
  else if(eu) op.image = 'aviso-' + eu.tema + '.png';
  return self.registration.showNotification(titulo, op);
}
/* a página conta quem mora aqui (e já deixa a letra guardada); e pode pedir um aviso */
self.addEventListener('message', ev => {
  const d = ev.data;
  if(!d || typeof d !== 'object') return;
  if(d.conselho === 'eu'){
    ev.waitUntil((async () => {
      await guardarEu(d.quem);
      try{ if(ev.source && ev.source.postMessage) ev.source.postMessage({conselho:'sw', versao:VERSAO, arte:true}); }catch(e){}
      if(TEMA_DO_ASSENTO[d.quem]) await prepararLetra(TEMA_DO_ASSENTO[d.quem], 20000);
    })());
  }
  if(d.conselho === 'mostrar') ev.waitUntil(mostrarLocal(d).catch(() => null));
});
self.addEventListener('push', ev => {
  let d = {};
  try{ d = ev.data ? ev.data.json() : {}; }catch(e){ try{ d = {texto:ev.data.text()}; }catch(x){ d = {}; } }
  if(!d || typeof d !== 'object') d = {};
  ev.waitUntil(mostrarAviso(d).catch(() => self.registration.showNotification('Conselho', {body:'Mensagem nova no canal.',
    tag:'conselho-canal', icon:'icon-192.png', badge:'selo-aviso.png', data:{url:BASE + '?abrir=canal', linhas:[]}})));
});
