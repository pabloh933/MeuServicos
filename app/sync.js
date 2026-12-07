/* Sincronização com a nuvem (Firebase, via REST).
   O aparelho é sempre a fonte da tela: tudo é gravado aqui primeiro e enviado quando houver internet.
   Cada registro vira um documento em users/{uid}/items/{lista~id}. */
/* Perfis: um login, vários perfis. Cada perfil tem os próprios dados e o próprio marcador da nuvem.
   O perfil 'main' usa as chaves antigas, sem sufixo; os outros usam o id. A lista é compartilhada e vai para a nuvem.
   O perfil aberto só muda recarregando a página. */
const People = (() => {
  const COLORS = ['#C8A664', '#7CBF9C', '#8FAAD2', '#D9A36C', '#B79AD6', '#E08E88'], MAX = 6;
  const json = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const ok = p => !!p && typeof p.id === 'string' && /^[a-z0-9]{1,12}$/.test(p.id) && typeof p.name === 'string' && p.name.length <= 40 && Number.isInteger(p.color) && p.color >= 0 && p.color < COLORS.length;
  const pick = p => ({ id: p.id, name: p.name, color: p.color });
  const st = json('md_profiles') || {}, list = (Array.isArray(st.list) ? st.list : []).filter(ok).map(pick);
  if (!list.some(p => p.id === 'main')) list.unshift({ id: 'main', name: String(((json('md_data') || {}).meta || {}).name || '').slice(0, 40), color: 0 });
  const gone = (Array.isArray(st.gone) ? st.gone : []).filter(ok).map(pick); // perfis excluídos
  const has = id => list.some(p => p.id === id), get = id => list.find(p => p.id === id);
  let next = has(st.cur) ? st.cur : 'main';
  const cur = next, at = (n, id) => id === 'main' ? n : n + '_' + id;
  const keep = () => localStorage.setItem('md_profiles', JSON.stringify({ cur: next, list, gone }));
  const open = id => { next = id; keep(); };
  const isGone = id => gone.some(p => p.id === id);
  function set(p) { if (isGone(p.id)) return; const o = get(p.id); if (o) Object.assign(o, pick(p)); else list.push(pick(p)); keep(); }
  // Abre espaço para um perfil novo. Se não couber, não deixa nada pela metade.
  function seed(id, data) { localStorage.setItem(at('md_data', id), JSON.stringify(data)); }
  function create(name, color, data) {
    const id = uidShort();
    try { seed(id, data); set({ id, name, color }); return id; }
    catch (e) { localStorage.removeItem(at('md_data', id)); const i = list.findIndex(p => p.id === id); if (i >= 0) list.splice(i, 1); return null; }
  }
  const uidShort = () => { for (;;) { const id = Math.random().toString(36).slice(2, 10); if (id && !has(id)) return id; } };
  function remove(id) { if (id === 'main') return; const i = list.findIndex(p => p.id === id); if (i >= 0) gone.push(list.splice(i, 1)[0]); if (next === id) next = 'main'; keep(); if (id !== cur) localStorage.removeItem(at('md_data', id)); }
  const label = p => p.name || (p.id === 'main' ? 'Principal' : 'Perfil');
  return { cur, list, gone, isGone, COLORS, MAX, ok, get, has, at, key: n => at(n, cur), open, set, seed, create, remove, label, data: id => json(at('md_data', id)), free: () => COLORS.findIndex((c, i) => !list.some(p => p.color === i)) };
})();
// Guarda o que já foi sincronizado (IndexedDB). Os dados do app ficam no localStorage.
const Local = {
  db: null, ok: false,
  open() {
    return new Promise((res, rej) => {
      const r = indexedDB.open('meu-dinheiro', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => { r.result.onversionchange = () => r.result.close(); res(r.result); };
      r.onerror = () => rej(r.error);
      setTimeout(() => rej(Error('tempo esgotado')), 8000);
    });
  },
  tx(mode, fn) {
    return new Promise((res, rej) => {
      const t = this.db.transaction('kv', mode), q = fn(t.objectStore('kv'));
      t.oncomplete = () => res(q && q.result);
      t.onerror = t.onabort = () => rej(t.error || Error('gravação cancelada'));
    });
  },
  get(k) { return this.tx('readonly', s => s.get(k)); },
  put(k, v) { return this.tx('readwrite', s => s.put(v, k)); },
  async load() { this.db = await this.open(); this.ok = true; }
};

const Cloud = (() => {
  const cfg = window.MD_CLOUD || {}, LISTS = ['accounts', 'cards', 'cats', 'txs', 'rules', 'debts', 'goals', 'budgets', 'people'], PREFS = ['name'];
  const enabled = !!(cfg.apiKey && cfg.projectId);
  const FS = (cfg.emuDb || 'https://firestore.googleapis.com') + '/v1/', IDT = (cfg.emuAuth || 'https:/') + '/identitytoolkit.googleapis.com/v1/accounts:', TOK = (cfg.emuAuth || 'https:/') + '/securetoken.googleapis.com/v1/token';
  const ROOT = `projects/${cfg.projectId}/databases/(default)/documents`;
  let auth = null, sh = null, token = null, tokenEnd = 0, busy = null, again = false, state = 'off', timer = 0, needRender = false, wait = 0;
  try { auth = JSON.parse(localStorage.getItem('md_auth')); } catch (e) {}
  const path = key => `${ROOT}/users/${auth.uid}/items/${key}`;
  const fresh = () => ({ uid: auth.uid, gen: uid(), from: '', v: 1, recs: {} });
  const err = (code, msg) => Object.assign(Error(msg || code), { code });

  async function call(url, body, bearer) {
    let r;
    try { r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(bearer ? { Authorization: 'Bearer ' + bearer } : {}) }, body: JSON.stringify(body), signal: AbortSignal.timeout(45000) }); }
    catch (e) { throw err('REDE'); }
    const j = await r.json().catch(() => ({}));
    if (r.ok) return j;
    const e = (Array.isArray(j) ? j[0] : j).error || {};
    throw Object.assign(err(e.status || 'HTTP' + r.status, e.message), { http: r.status });
  }
  async function bearer() {
    if (token && Date.now() < tokenEnd - 60000) return token;
    const rt = auth.rt;
    try {
      const j = await call(TOK + '?key=' + cfg.apiKey, { grant_type: 'refresh_token', refresh_token: rt });
      if (!auth || auth.rt !== rt) throw err('PAUSA');
      token = j.id_token; tokenEnd = Date.now() + j.expires_in * 1000;
      if (j.refresh_token && j.refresh_token !== auth.rt) { auth.rt = j.refresh_token; keepAuth(); }
      return token;
    } catch (e) { if (e.http === 400) throw err('ENTRAR'); throw e; }
  }
  const keepAuth = () => localStorage.setItem('md_auth', JSON.stringify(auth));
  const fs = async (p, body) => call(FS + p, body, await bearer());

  /* ----- Registros ----- */
  // Na nuvem, o perfil principal usa 'lista~id' e os outros 'perfil.lista~id'.
  function localMap(D = S, id = People.cur) {
    const m = new Map(), pre = id === 'main' ? '' : id + '.';
    LISTS.forEach(l => (D[l] || []).forEach(x => m.set(pre + l + '~' + x.id, JSON.stringify(x))));
    m.set(pre + 'prefs~main', JSON.stringify(Object.fromEntries(PREFS.filter(k => (D.meta || {})[k] !== undefined).map(k => [k, D.meta[k]]))));
    People.list.forEach(p => m.set('profiles~' + p.id, JSON.stringify(p)));
    People.gone.forEach(p => m.set('profiles~' + p.id, JSON.stringify({ ...p, gone: true })));
    return m;
  }
  // Nome do registro sem o prefixo, ou null se for de outro perfil.
  function own(key) {
    if (key.startsWith('profiles~')) return key;
    const i = key.indexOf('.'), id = i < 0 ? 'main' : key.slice(0, i);
    return id === People.cur ? key.slice(i + 1) : null;
  }
  // Chaves que mudaram neste aparelho desde a última sincronização.
  function pendingKeys(m = localMap(), h = sh) {
    if (!h) return [];
    const out = [];
    for (const [k, j] of m) { const r = h.recs[k]; if (!r || r.b !== j) out.push(k); }
    for (const k in h.recs) if (h.recs[k].b !== null && !m.has(k) && !k.startsWith('profiles~')) out.push(k);
    return out;
  }
  function merge3(base, mine, theirs) {
    const out = { ...theirs };
    for (const k of new Set([...Object.keys(base), ...Object.keys(mine)])) {
      if (JSON.stringify(mine[k]) === JSON.stringify(base[k])) continue; // não mudei: vale o da nuvem
      if (mine[k] === undefined) delete out[k]; else out[k] = mine[k];
    }
    return out;
  }
  function put(key, obj) {
    const [l, id] = own(key).split('~');
    if (l === 'profiles') { if (obj.gone) { People.set(obj); People.remove(id); } else People.set(obj); return; }
    if (l === 'prefs') { PREFS.forEach(k => { if (obj && obj[k] !== undefined) S.meta[k] = obj[k]; }); return; }
    if (!LISTS.includes(l)) return;
    const old = byId(S[l], id);
    if (!obj) S[l] = S[l].filter(x => x.id !== id);
    else if (old) { Object.keys(old).forEach(k => delete old[k]); Object.assign(old, obj); }
    else S[l].push(obj);
  }
  function valid(key, obj) {
    const k = own(key); if (k === null) return false;
    const [l, id] = k.split('~');
    if (!/^[\w-]{1,80}$/.test(id || '')) return false;
    if (!obj) return true;
    if (l === 'prefs') return typeof obj === 'object';
    if (obj.id !== id) return false;
    if (l === 'profiles') return People.ok(obj);
    return LISTS.includes(l) && recOk(l, obj);
  }
  // Perfil só some com a marca "gone". Um documento apagado (versão antiga do app, por exemplo) é enviado de novo.
  function profile(key, obj, js, u, m) {
    const r = sh.recs[key], mine = m.get(key); sh.recs[key] = { u, b: js };
    if (!obj || (obj.gone && key === 'profiles~main')) return false;
    let x = obj;
    if (mine) { const a = JSON.parse(mine); x = obj.gone || a.gone ? { ...obj, gone: true } : r && r.b ? merge3(JSON.parse(r.b), a, obj) : obj; }
    put(key, x); m.set(key, JSON.stringify(x)); return true;
  }
  // Recebe um documento da nuvem e junta com o que está no aparelho. Devolve true se a tela mudou.
  function receive(key, doc, m) {
    const f = doc.fields || {}, u = doc.updateTime, r = sh.recs[key];
    if (r && r.u === u) return false;
    const del = !!(f.del && f.del.booleanValue), js = del ? null : f.j && f.j.stringValue;
    let obj = null; if (!del) try { obj = JSON.parse(js); } catch (e) { return false; }
    if (!valid(key, obj)) return false;
    if (key.startsWith('profiles~')) return profile(key, obj, js, u, m);
    const has = m.has(key), mine = m.get(key);
    sh.recs[key] = { u, b: js };
    const take = () => { put(key, obj); if (del) m.delete(key); else m.set(key, JSON.stringify(obj)); return has || !del; };
    if (!r) return take(); // primeiro contato com este registro: vale o da nuvem
    const changed = has ? mine !== r.b : r.b !== null;
    if (!changed) return take();
    if (del) return false;          // eu editei e o outro excluiu: fica a edição
    if (!has) return take();        // eu excluí e o outro editou: fica a edição
    const x = merge3(r.b ? JSON.parse(r.b) : {}, JSON.parse(mine), obj);
    put(key, x); m.set(key, JSON.stringify(x));
    return true;
  }
  const open = () => !!document.querySelector('dialog[open]:not(#gate),details[open]');
  function repaint() {
    const el = document.activeElement;
    if (open() || (el && el.closest('#app') && el.matches('input,textarea,select'))) { needRender = true; return; }
    needRender = false; render();
  }
  // Ordem importante: dados e fotos no disco primeiro, marcador da sincronização por último.
  async function persist() {
    S.meta.syncGen = sh.gen; if (auth) { S.meta.syncUid = auth.uid; S.meta.syncMail = auth.email; }
    if (!write()) throw err('DISCO');
    await Local.put(People.key('sync'), sh);
  }
  function write() { try { localStorage.setItem(People.key('md_data'), JSON.stringify(S)); return true; } catch (e) { return false; } }
  // Junta documentos recebidos, tudo de uma vez e sem pausa no meio.
  async function applyDocs(list) {
    if (open() || dead) throw err('PAUSA'); // não mexe nos dados com um formulário aberto
    const m = localMap(); let ch = false;
    for (const [k, d] of list) ch = receive(k, d, m) || ch;
    if (ch) undoFn = null;
    await persist();
    if (!People.has(People.cur) && !leaving) return leave('Este perfil foi excluído em outro aparelho.');
    if (ch) { const p = People.get(People.cur); if (p && p.name) S.meta.name = p.name; applyTheme(); repaint(); if ($('#gate').open) gate(!!$('#gate').dataset.first, true); }
  }

  /* ----- Receber e enviar ----- */
  async function pull() {
    const all = []; let start = null, read = '';
    for (;;) {
      const q = { from: [{ collectionId: 'items' }], orderBy: [{ field: { fieldPath: 't' } }, { field: { fieldPath: '__name__' } }], limit: 40 };
      if (sh.from) q.where = { fieldFilter: { field: { fieldPath: 't' }, op: 'GREATER_THAN', value: { timestampValue: sh.from } } };
      if (start) q.startAt = { values: start, before: false };
      const res = await fs(`${ROOT}/users/${auth.uid}:runQuery`, { structuredQuery: q }), docs = res.filter(x => x.document).map(x => x.document);
      if (!read) read = (res.find(x => x.readTime) || {}).readTime;
      docs.forEach(d => all.push([d.name.split('/').pop(), d]));
      if (docs.length < 40) break;
      const l = docs[docs.length - 1]; start = [l.fields.t, { referenceValue: l.name }];
    }
    // Volta 15 s na próxima leitura, para não perder uma gravação que ainda estava terminando.
    const next = read ? new Date(new Date(read) - 15000).toISOString() : sh.from, news = all.filter(([k, d]) => (sh.recs[k] || {}).u !== d.updateTime);
    if (news.length) await applyDocs(news);
    sh.from = next; await Local.put(People.key('sync'), sh);
  }
  async function push() {
    for (let round = 0; round < 200; round++) {
      const m = localMap(), keys = pendingKeys(m); if (!keys.length) return;
      const writes = [], sent = []; let size = 0;
      for (const k of keys) {
        const has = m.has(k), js = has ? m.get(k) : null;
        const n = js ? new Blob([js]).size : 0;
        if (n > 900000) { if (!tooBig.has(k)) { tooBig.add(k); toast('Um registro é grande demais para a nuvem e ficou só neste aparelho.', true); } continue; }
        if (sent.length && (size + n > 1500000 || sent.length >= 80)) break;
        size += n; const u = (sh.recs[k] || {}).u;
        writes.push({ update: { name: path(k), fields: has ? { j: { stringValue: js } } : { del: { booleanValue: true } } }, updateTransforms: [{ fieldPath: 't', setToServerValue: 'REQUEST_TIME' }], currentDocument: u ? { updateTime: u } : { exists: false } });
        sent.push([k, js]);
      }
      if (!sent.length) return;
      let res;
      try { res = await fs(ROOT + ':commit', { writes }); }
      catch (e) {
        if (!['FAILED_PRECONDITION', 'ALREADY_EXISTS', 'NOT_FOUND', 'ABORTED'].includes(e.code)) throw e;
        // Outro aparelho gravou antes: busca a versão atual, junta e tenta de novo.
        const got = await fs(ROOT + ':batchGet', { documents: sent.map(([k]) => path(k)) }), found = [];
        got.forEach(g => { if (g.missing) delete sh.recs[g.missing.split('/').pop()]; else if (g.found) found.push([g.found.name.split('/').pop(), g.found]); });
        await applyDocs(found);
        continue;
      }
      sent.forEach(([k, b], i) => { sh.recs[k] = { u: res.writeResults[i].updateTime || res.commitTime, b }; });
      await persist();
    }
  }
  const tooBig = new Set();

  async function run() {
    if (!sh) {
      sh = await Local.get(People.key('sync'));
      // Se os dados locais sumiram ou vieram de outro lugar, recomeça sem marcar nada como excluído.
      if (!sh || sh.uid !== auth.uid || sh.gen !== S.meta.syncGen) { sh = fresh(); }
      // Primeira vez depois da atualização: lê tudo de novo uma vez, para não perder perfis criados em outro aparelho.
      if (!sh.v) { sh.from = ''; sh.v = 1; }
      // Se a lista de perfis sumiu deste aparelho, refaz pelo que já foi sincronizado.
      for (const k in sh.recs) if (k.startsWith('profiles~') && sh.recs[k].b) { const p = JSON.parse(sh.recs[k].b); if (!p.gone && !People.has(p.id)) People.set(p); }
    }
    await pull();
    await push();
  }
  async function sync() {
    if (!enabled || !auth || !Local.ok || dead) return state;
    if (busy) { again = true; return busy; }
    clearTimeout(timer);
    if (open()) { plan(4000); return state; }
    busy = (async () => {
      set('sync');
      try { await run(); wait = 0; set('ok'); }
      catch (e) {
        if (e.code === 'ENTRAR') set('login');
        else if (e.code === 'PAUSA') set('wait');
        else { wait = Math.min((wait || 10000) * 2, 300000); console.warn('sync', e.code, e.message); sh = e.code === 'DISCO' ? null : sh; set(e.code === 'REDE' ? 'offline' : e.code === 'DISCO' ? 'disk' : e.code === 'RESOURCE_EXHAUSTED' ? 'quota' : 'error'); }
      }
      busy = null;
      if (again) { again = false; plan(1500); } else plan(state === 'wait' ? 4000 : wait || 30000);
      return state;
    })();
    return busy;
  }
  function plan(ms) { clearTimeout(timer); if (enabled && auth) timer = setTimeout(() => document.hidden ? 0 : sync(), ms); }
  let quick = 0;
  function changed() { if (!auth || !enabled) return; clearTimeout(quick); quick = setTimeout(() => { paint(); if (navigator.onLine) sync(); else set('offline'); }, 1200); }

  /* ----- Situação na tela ----- */
  function set(s) { state = s; paint(); }
  function info() {
    if (!enabled) return ['Só neste aparelho', 'cloudoff', ''];
    if (!auth) return ['Entrar na nuvem', 'cloudoff', ''];
    const n = pendingKeys().length, p = n ? plural(n, 'alteração a enviar', 'alterações a enviar') : '';
    return { ok: [n ? p : 'Sincronizado', 'cloud', n ? 'go' : 'ok'], sync: ['Sincronizando…', 'cloud', 'go'], wait: ['Aguardando a janela fechar', 'cloud', 'go'], offline: ['Sem internet' + (p ? ': ' + p : ''), 'cloudoff', 'warn'], login: ['Entre de novo', 'cloudoff', 'bad'], disk: ['Sem espaço no aparelho', 'cloudoff', 'bad'], quota: ['Limite diário da nuvem', 'cloudoff', 'warn'], error: ['Falha ao sincronizar', 'cloudoff', 'bad'], off: ['Conectando…', 'cloud', 'go'] }[state];
  }
  function paint() {
    const [t, i, c] = info();
    document.querySelectorAll('.cloudbt').forEach(b => { b.dataset.s = c; b.setAttribute('aria-label', 'Nuvem: ' + t); b.title = t; b.innerHTML = ico(i) + `<span>${esc(t)}</span>`; });
    paintWho();
    const d = $('#clSt'); if (d) d.textContent = t;
  }
  function panel() {
    if (!enabled) return openSheet({ title: 'Nuvem', body: '<p>Os dados estão só neste aparelho. Para usar no celular e no computador, quem cuida do app precisa ligar a nuvem no arquivo <b>config.js</b>.</p>', foot: `<button type="button" class="btn" onclick="closeSheet()">Fechar</button>` });
    if (!auth || state === 'login') return loginSheet();
    openSheet({ title: 'Nuvem', sub: esc(auth.email), body: `<p><b id="clSt" role="status"></b></p><p class="small mute" style="margin-top:8px">O app funciona sem internet. O que mudar é enviado quando a conexão voltar e aparece nos seus outros aparelhos.</p>`, foot: `<button type="button" class="btn" onclick="Cloud.logout()">Sair da conta</button><button type="button" class="btn pri" data-primary onclick="closeSheet();Cloud.sync()">Sincronizar agora</button>` });
    $('#sheet').dataset.live = 1; paint();
  }
  function loginSheet() {
    openSheet({ title: auth ? 'Entre de novo' : 'Entrar na nuvem', sub: 'Uma conta só para a família, em todos os aparelhos',
      body: note('Dentro da conta, cada pessoa tem o próprio <b>perfil</b>, com dados separados.') + inp('clE', 'E-mail', auth ? auth.email : '', { t: 'email', ac: 'username', a: 'autocapitalize="none" spellcheck="false"' }) + inp('clP', 'Senha', '', { t: 'password', ac: 'current-password' }) + `<p class="small mute" id="clMsg" role="alert"></p><div class="row wrap">${btn('Esqueci a senha', 'Cloud.reset()', { c: 'sm' })}${auth ? btn('Sair da conta', 'Cloud.logout()', { c: 'sm' }) : ''}</div>`,
      foot: `<button type="button" class="btn" onclick="closeSheet()">Cancelar</button><button type="button" class="btn pri" id="clGo" data-primary onclick="Cloud.login()">Entrar</button>` });
    $('#sheet').dataset.live = 1;
  }

  /* ----- Perfis ----- */
  const me = () => People.get(People.cur) || { id: 'main', name: '', color: 0 };
  const face = p => `<span class="face" style="--fc:${People.COLORS[p.color]}" aria-hidden="true">${esc([...People.label(p).trim()][0] || '?').toUpperCase()}</span>`;
  const note = t => `<div class="note">${ico('shield')}<span>${t}</span></div>`;
  function paintWho() {
    const p = me(), n = People.label(p);
    document.querySelectorAll('.who').forEach(b => { b.innerHTML = face(p) + `<span class="nm">${esc(n)}</span>${ico('swap')}`; b.setAttribute('aria-label', 'Perfil ' + n + '. Trocar de perfil'); b.title = 'Trocar de perfil'; });
  }
  // Tela "Quem está usando?", ao abrir o app e ao tocar no nome.
  function gate(first, again) {
    const d = $('#gate'); if (!first && d.open && !again) return;
    if (!again) document.querySelectorAll('dialog[open]').forEach(x => x !== d && x.close());
    d.innerHTML = `<div class="gatein"><h1>Quem está usando?</h1><div class="faces">${People.list.map(p => `<button type="button" onclick="Cloud.choose('${p.id}')" ${p.id === People.cur ? 'aria-current="true"' : ''}>${face(p)}<b>${esc(People.label(p))}</b></button>`).join('')}${People.list.length < People.MAX ? `<button type="button" onclick="Cloud.editP()"><span class="face plus" aria-hidden="true">${ico('plus')}</span><b>Novo perfil</b></button>` : ''}</div><p>Cada perfil tem os próprios dados. Trocar não apaga nada.</p><div class="row wrap"><button type="button" class="btn" onclick="Cloud.manage()">Gerenciar perfis</button>${first ? '' : `<button type="button" class="btn" onclick="document.querySelector('#gate').close()">Voltar</button>`}</div></div>`;
    d.oncancel = e => { e.preventDefault(); if (!first) d.close(); }; d.dataset.first = first ? 1 : '';
    if (!d.open) d.showModal(); if (!again) (d.querySelector('[aria-current]') || d.querySelector('button')).focus();
  }
  const seen = () => { try { sessionStorage.setItem('md_in', '1'); } catch (e) {} };
  function ask1() { let ok = ''; try { ok = sessionStorage.getItem('md_in'); } catch (e) {} if (!ok && People.list.length > 1 && !document.querySelector('dialog[open]')) gate(true); }
  function choose(id) { seen(); if (id === People.cur) { $('#gate').close(); return; } return go(id); }
  function backToGate() { closeSheet(); gate(!!$('#gate').dataset.first); }
  function manage() {
    $('#gate').close();
    openSheet({ title: 'Perfis', sub: auth ? esc(auth.email) : 'Só neste aparelho', body: note('Cada perfil tem os próprios dados. <b>Trocar não apaga nada</b>, e um não se mistura com o outro.') + `<div class="persons">${People.list.map(p => `<div class="person ${p.id === People.cur ? 'on' : ''}">${face(p)}<div class="grow"><b>${esc(People.label(p))}</b>${p.id === People.cur ? '<div class="small green">Em uso agora</div>' : ''}</div><button type="button" class="btn sm" onclick="Cloud.editP('${p.id}')">Editar</button>${p.id === People.cur ? '' : `<button type="button" class="btn sm pri" onclick="Cloud.go('${p.id}')">Trocar</button>`}</div>`).join('')}</div>${People.list.length < People.MAX ? `<div style="margin-top:14px">${btn('Novo perfil', 'Cloud.editP()', { i: 'plus', c: 'sm' })}</div>` : ''}<p class="small mute" style="margin-top:18px">Quem entra na conta consegue abrir todos os perfis.</p>`, foot: `<button type="button" class="btn" onclick="Cloud.backToGate()">Voltar</button>` });
    $('#sheet').dataset.live = 1;
  }
  function editP(id) {
    const p = id ? People.get(id) : null; if (id && !p) return; $('#gate').close();
    const c = p ? p.color : Math.max(People.free(), 0), cur = p && p.id === People.cur;
    openSheet({ title: p ? 'Editar perfil' : 'Novo perfil', body: (p ? '' : note('O perfil novo começa vazio. Os dados dos outros continuam guardados.')) + inp('pN', 'Nome', p ? p.name : '', { req: 1, a: 'maxlength="30"' }) + `<div class="f"><span class="lb" id="pCL">Cor</span><div class="colors" role="radiogroup" aria-labelledby="pCL">${People.COLORS.map((x, i) => `<button type="button" role="radio" aria-checked="${i === c}" aria-label="Cor ${i + 1}" data-c="${i}" style="--fc:${x}"></button>`).join('')}</div></div>` + (p && p.id !== 'main' ? `<div class="fs"><h3>Excluir perfil</h3><p class="small mute" style="margin-bottom:10px">${cur ? 'Apaga os dados deste perfil em todos os aparelhos. Os outros perfis não mudam.' : 'Para excluir, troque primeiro para este perfil.'}</p>${cur ? btn('Excluir este perfil', 'Cloud.delP()', { c: 'sm bad' }) : ''}</div>` : ''), foot: `<button type="button" class="btn" onclick="Cloud.manage()">Voltar</button><button type="button" class="btn pri" id="saveP" data-primary>${p ? 'Salvar' : 'Criar perfil'}</button>` });
    const box = $('#sheet .colors'); box.onclick = e => { const b = e.target.closest('button'); if (b) box.querySelectorAll('button').forEach(x => x.setAttribute('aria-checked', x === b)); };
    $('#saveP').onclick = () => {
      const name = val('#pN').slice(0, 30), color = Number(box.querySelector('[aria-checked=true]').dataset.c); if (!name) return fail('#pN', 'Informe o nome.');
      if (People.list.some(x => x !== p && x.name.toLowerCase() === name.toLowerCase())) return fail('#pN', 'Já existe um perfil com este nome.');
      if (p) { People.set({ ...p, name, color }); if (cur) S.meta.name = name; save(); closeSheet(); render(); toast('Perfil atualizado.'); return; }
      const nid = People.create(name, color, { meta: { ...look(), name } });
      if (nid === null) { toast('Não há espaço neste aparelho para mais um perfil. Nada foi alterado.', true); return; }
      dirty = false; seen(); return go(nid);
    };
  }
  const look = () => Object.fromEntries(['theme', 'mov', 'fosco', 'carOff', 'hide'].filter(k => S.meta[k] !== undefined).map(k => [k, S.meta[k]]));
  const rename = n => { const p = me(); if (n && p.name !== n) People.set({ ...p, name: n.slice(0, 40) }); };
  // Troca de perfil: tenta enviar o que falta, e recarrega no outro.
  let going = false, leaving = false;
  async function go(id) {
    if (going || dead || !People.has(id)) return; going = true;
    closeSheet(); if ($('#gate').open) $('#gate').close(); seen(); toast('Trocando de perfil…');
    if (auth && navigator.onLine && state !== 'login') await Promise.race([sync(), new Promise(r => setTimeout(r, 4000))]);
    const left = auth && sh ? pendingKeys().length : 0, from = People.label(me());
    if (!write()) { going = false; toast('Não há espaço neste aparelho. Nada foi alterado.', true); return; }
    try { if (!People.data(id)) People.seed(id, { meta: { ...look(), ...(People.get(id).name ? { name: People.get(id).name } : {}) } }); } catch (e) { going = false; toast('Não há espaço neste aparelho para abrir este perfil.', true); return; }
    clearTimeout(timer); clearTimeout(quick); if (busy) await Promise.race([busy, new Promise(r => setTimeout(r, 1500))]);
    People.open(id); dead = true; dirty = false;
    try { sessionStorage.setItem('md_hi', left ? 'O que falta enviar de ' + from + ' está guardado aqui.' : '1'); } catch (e) {}
    location.reload();
  }
  function leave(msg) {
    leaving = true; dead = true; clearTimeout(timer); clearTimeout(quick); localStorage.removeItem(People.key('md_data')); People.open('main');
    try { sessionStorage.setItem('md_hi', '!' + msg); } catch (e) {}
    const end = () => { dirty = false; location.reload(); }; Local.ok ? Local.tx('readwrite', t => t.delete(People.key('sync'))).then(end, end) : end();
  }
  async function delP() {
    if (People.cur === 'main') return; const p = me(), n = People.label(p);
    if (auth && (!navigator.onLine || state === 'login')) { toast('Conecte-se à internet para excluir um perfil.', true); return; }
    closeSheet();
    if (!await ask({ title: 'Excluir o perfil ' + n + '?', text: 'Contas, lançamentos, dívidas e metas deste perfil serão apagados em todos os aparelhos. Não dá para desfazer.', ok: 'Excluir', cancel: 'Voltar', danger: 1 })) return;
    const old = JSON.stringify(S); leaving = true;
    if (auth) {
      if (await sync() !== 'ok') { leaving = false; toast('Não foi possível falar com a nuvem. Nada foi excluído.', true); return; }
      LISTS.forEach(l => { S[l] = []; }); People.remove(p.id);
      let r = ''; for (let i = 0; i < 4 && !(r === 'ok' && !pendingKeys().filter(k => k !== p.id + '.prefs~main').length); i++) r = await sync();
      if (r !== 'ok') { const g = tag(); S = JSON.parse(old); Object.assign(S.meta, g); People.set(p); leaving = false; save(); render(); toast('A internet falhou. O perfil não foi excluído.', true); return; }
    } else People.remove(p.id);
    leave('Perfil ' + n + ' excluído.');
  }
  const MSG = { INVALID_LOGIN_CREDENTIALS: 'E-mail ou senha incorretos.', INVALID_PASSWORD: 'E-mail ou senha incorretos.', EMAIL_NOT_FOUND: 'E-mail ou senha incorretos.', INVALID_EMAIL: 'E-mail inválido.', MISSING_PASSWORD: 'Digite a senha.', USER_DISABLED: 'Esta conta foi desativada.', REDE: 'Sem internet. Conecte-se para entrar.' };
  const why = e => MSG[e.code] || MSG[String(e.message).split(' ')[0]] || (/TOO_MANY/.test(e.message) ? 'Muitas tentativas. Espere alguns minutos.' : 'Não foi possível entrar. Tente de novo.');
  async function login() {
    const email = val('#clE'), password = $('#clP').value, b = $('#clGo'), msg = t => { if ($('#clMsg')) $('#clMsg').textContent = t; };
    if (!email || !password) return msg('Preencha e-mail e senha.');
    b.disabled = true; msg('Entrando…');
    try {
      const j = await call(IDT + 'signInWithPassword?key=' + cfg.apiKey, { email, password, returnSecureToken: true });
      const a = { uid: j.localId, email: j.email, rt: j.refreshToken };
      const D = People.list.map(p => [p, p.id === People.cur ? S : People.data(p.id) || {}]), other = D.map(([, d]) => (d.meta || {}).syncUid).find(u => u && u !== a.uid);
      if (other) { b.disabled = false; return msg('Este aparelho está com os dados de ' + (S.meta.syncMail || 'outra conta') + '. Entre com ela, ou use "Sair da conta" antes. Os dados continuam na nuvem.'); }
      // Lançamentos feitos sem conta, e a conta já tem dados na nuvem: pergunta antes de juntar.
      if (!S.meta.syncUid && People.cur === 'main' && ['accounts', 'cards', 'txs', 'rules', 'debts', 'goals'].some(l => S[l].length)) {
        const q = await call(FS + `${ROOT}/users/${a.uid}:runQuery`, { structuredQuery: { from: [{ collectionId: 'items' }], limit: 1 } }, j.idToken);
        if (q.some(x => x.document)) {
          const w = await ask({ title: 'O que fazer com os dados que já estão aqui?', text: 'Este aparelho tem lançamentos, e a conta também.\n\nVirar outro perfil: ficam separados, em um perfil novo.\nJuntar: vão para o perfil principal da conta.', ok: 'Virar outro perfil', alt: 'Juntar' });
          if (!w) { b.disabled = false; return msg(''); }
          if (w === 'ok') {
            const names = People.list.map(p => p.name), d = JSON.parse(JSON.stringify(S)); let n = d.meta.name || 'Outro perfil', k = 2; while (names.includes(n) && n !== me().name) n = 'Outro perfil ' + k++;
            d.meta.name = n;
            if (People.create(n, Math.max(People.free(), 0), d) === null) { b.disabled = false; return msg('Não há espaço neste aparelho. Nada foi alterado.'); }
            const m0 = look(); S = { meta: m0 }; migrate(); People.set({ ...me(), name: '' });
          }
        }
      }
      auth = a; token = j.idToken; tokenEnd = Date.now() + j.expiresIn * 1000;
      keepAuth(); S.meta.syncUid = auth.uid; S.meta.syncMail = auth.email; write(); wait = 0;
      try { navigator.storage.persist().catch(() => {}); } catch (e) {}
      closeSheet(); toast('Conta conectada. Sincronizando…'); set('off'); await sync();
      if (state === 'ok') { toast('Tudo sincronizado.'); ask1(); }
    } catch (e) { b.disabled = false; msg(why(e)); }
  }
  async function reset() {
    const email = val('#clE'), m = $('#clMsg'); if (!email) { m.textContent = 'Digite seu e-mail primeiro.'; return; }
    try { await call(IDT + 'sendOobCode?key=' + cfg.apiKey, { requestType: 'PASSWORD_RESET', email }); m.textContent = 'Se a conta existir, você vai receber um e-mail para criar outra senha.'; }
    catch (e) { m.textContent = e.code === 'REDE' ? why(e) : 'Se a conta existir, você vai receber um e-mail para criar outra senha.'; }
  }
  // Sai da conta e tira a cópia deste aparelho (todos os perfis). A nuvem não muda.
  async function logout() {
    closeSheet(); if (auth && state !== 'login') await sync();
    const bad = [];
    for (const p of People.list) {
      const on = p.id === People.cur, d = on ? S : People.data(p.id); if (!d) continue;
      let h = on ? sh : null; if (!on) try { h = await Local.get(People.at('sync', p.id)); if (h && h.gen !== (d.meta || {}).syncGen) h = null; } catch (e) {}
      const m = localMap(d, p.id), n = h ? pendingKeys(m, h).filter(k => !k.startsWith('profiles~') || on) : [...m.keys()].filter(k => !/(prefs|profiles|cats)~/.test(k));
      if (n.length || (on && state !== 'ok')) bad.push(People.label(p));
    }
    if (!await ask({ title: 'Sair da conta neste aparelho?', text: bad.length ? 'Há alterações que ainda não foram para a nuvem (' + bad.join(', ') + '). Se sair agora, elas serão perdidas.' : 'Tudo já está na nuvem. Os perfis saem deste aparelho e voltam quando você entrar de novo.', ok: 'Sair', cancel: 'Voltar', danger: bad.length ? 1 : 0 })) return;
    if (bad.length && !await ask({ title: 'Sair mesmo assim?', text: 'O que não está na nuvem será perdido para sempre.', ok: 'Sair e perder', cancel: 'Voltar', danger: 1 })) return;
    clearTimeout(timer); clearTimeout(quick); if (busy) await busy; clearTimeout(timer);
    dead = true; auth = null; token = null;
    People.list.forEach(p => localStorage.removeItem(People.at('md_data', p.id))); ['md_auth', 'md_profiles'].forEach(k => localStorage.removeItem(k));
    if (Local.ok) await Local.tx('readwrite', t => t.clear());
    try { sessionStorage.removeItem('md_in'); } catch (e) {}
    dirty = false; location.reload();
  }
  function start() {
    paint();
    let hi = ''; try { hi = sessionStorage.getItem('md_hi'); sessionStorage.removeItem('md_hi'); } catch (e) {}
    if (hi) toast(hi[0] === '!' ? hi.slice(1) : 'Agora você está no perfil ' + People.label(me()) + '.' + (hi !== '1' ? ' ' + hi : ''));
    ask1();
    if (!enabled) return;
    if (auth) sync();
    addEventListener('online', () => { wait = 0; sync(); });
    addEventListener('offline', () => { if (auth) set('offline'); });
    document.addEventListener('visibilitychange', () => { sync(); });
    document.addEventListener('close', () => setTimeout(() => { if (needRender) repaint(); if (state === 'wait') sync(); }, 50), true);
    document.addEventListener('focusout', () => setTimeout(() => { if (needRender) repaint(); }, 50));
  }
  // Um backup restaurado passa a valer para todos os aparelhos: mantém o vínculo com a nuvem.
  const tag = () => ({ syncGen: S.meta.syncGen, syncUid: S.meta.syncUid, syncMail: S.meta.syncMail });
  return { gate, choose, manage, editP, delP, backToGate, rename, go, start, sync, changed, panel, login, reset, logout, paint, tag, get state() { return state; }, get on() { return enabled && !!auth; }, get enabled() { return enabled; }, pending: () => pendingKeys() };
})();

/* Só uma aba por vez usa os dados, para uma não apagar o que a outra gravou. */
let dead = false;
function claimTab() {
  if (!navigator.locks) return Promise.resolve(true);
  const steal = sessionStorage.getItem('md_steal'); sessionStorage.removeItem('md_steal');
  return new Promise(res => {
    const opt = steal ? { steal: true } : { signal: AbortSignal.timeout(2500) };
    let mine = false;
    navigator.locks.request('meu-dinheiro', opt, () => { mine = true; res(true); return new Promise(() => {}); })
      .catch(() => { if (mine) { dead = true; otherTab(); } else { dead = true; otherTab(); res(false); } });
  });
}
function otherTab() {
  dirty = false; document.querySelectorAll('dialog[open]').forEach(d => d.close());
  const d = document.createElement('div'); d.className = 'other';
  d.innerHTML = '<h2>O Meu Dinheiro está aberto em outra janela</h2><p>Para não misturar os dados, use uma janela por vez.</p><button type="button" class="btn pri">Usar nesta janela</button>';
  d.querySelector('button').onclick = () => { sessionStorage.setItem('md_steal', '1'); location.reload(); };
  document.body.append(d); d.querySelector('button').focus();
}

/* Instalação como aplicativo */
let installEvt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; });
const isInstalled = () => matchMedia('(display-mode:standalone)').matches || navigator.standalone === true;
async function installApp() {
  if (installEvt) { installEvt.prompt(); await installEvt.userChoice; installEvt = null; return; }
  const ios = /iPhone|iPad/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  await ask({ title: 'Instalar o app', text: ios ? 'No Safari, toque em Compartilhar e depois em "Adicionar à Tela de Início".' : 'No menu do navegador, escolha "Instalar app" ou "Adicionar à tela inicial".', ok: 'Entendi' });
}
if ('serviceWorker' in navigator && location.protocol !== 'file:') addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
