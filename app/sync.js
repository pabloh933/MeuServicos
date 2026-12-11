/* Armazenamento das fotos (IndexedDB) e sincronização com a nuvem (Firebase, via REST).
   O aparelho é sempre a fonte da tela: tudo é gravado aqui primeiro e enviado quando houver internet.
   Cada registro vira um documento em users/{uid}/items/{lista~id}. */
const Local = {
  db: null, saved: new Map(), queue: Promise.resolve(), ok: false,
  open() {
    return new Promise((res, rej) => {
      const r = indexedDB.open('meu-servico', 1);
      r.onupgradeneeded = () => { r.result.createObjectStore('photos', { keyPath: 'id' }); r.result.createObjectStore('kv'); };
      r.onsuccess = () => { r.result.onversionchange = () => r.result.close(); res(r.result); };
      r.onerror = () => rej(r.error);
      setTimeout(() => rej(Error('tempo esgotado')), 8000);
    });
  },
  tx(store, mode, fn) {
    return new Promise((res, rej) => {
      const t = this.db.transaction(store, mode), q = fn(t.objectStore(store));
      t.oncomplete = () => res(q && q.result);
      t.onerror = t.onabort = () => rej(t.error || Error('gravação cancelada'));
    });
  },
  get(k) { return this.tx('kv', 'readonly', s => s.get(k)); },
  put(k, v) { return this.tx('kv', 'readwrite', s => s.put(v, k)); },
  // Carrega as fotos. Na primeira vez, traz as que estavam no localStorage (versão anterior).
  async load() {
    this.db = await this.open();
    let list = await this.tx('photos', 'readonly', s => s.getAll());
    const old = localStorage.getItem('ms_photos');
    if (old) {
      let p = []; try { p = JSON.parse(old).filter(validPhoto); } catch (e) {}
      const have = new Set(list.map(x => x.id)), add = p.filter(x => !have.has(x.id));
      await this.tx('photos', 'readwrite', s => { add.forEach(x => s.put(x)); });
      list = list.concat(add); localStorage.removeItem('ms_photos');
    }
    this.saved = new Map(list.map(p => [p.id, p])); this.ok = true;
    return list;
  },
  // Grava só o que mudou na lista de fotos. 'queue' termina quando tudo estiver no disco.
  savePhotos(list) {
    if (!this.ok) return false;
    const now = new Map(list.map(p => [p.id, p])), put = list.filter(p => this.saved.get(p.id) !== p), del = [...this.saved.keys()].filter(i => !now.has(i));
    if (!put.length && !del.length) return true;
    this.saved = now;
    this.queue = this.queue.then(() => this.tx('photos', 'readwrite', s => { put.forEach(p => s.put(p)); del.forEach(i => s.delete(i)); }))
      .catch(() => { this.ok = false; toast('Não foi possível gravar as fotos. Libere espaço no aparelho e abra o app de novo.', true); });
    return true;
  }
};

const Cloud = (() => {
  const cfg = window.MS_CLOUD || {}, LISTS = ['clients', 'appts', 'fin', 'quotes', 'equips'], PREFS = ['biz', 'pix', 'warranty', 'quoteValid', 'followUp', 'off', 'doc', 'addr', 'tel', 'mail', 'logo', 'nav'];
  const enabled = !!(cfg.apiKey && cfg.projectId);
  const FS = (cfg.emuDb || 'https://firestore.googleapis.com') + '/v1/', IDT = (cfg.emuAuth || 'https:/') + '/identitytoolkit.googleapis.com/v1/accounts:', TOK = (cfg.emuAuth || 'https:/') + '/securetoken.googleapis.com/v1/token';
  const ROOT = `projects/${cfg.projectId}/databases/(default)/documents`;
  let auth = null, sh = null, token = null, tokenEnd = 0, busy = null, again = false, state = 'off', timer = 0, needRender = false, wait = 0;
  try { auth = JSON.parse(localStorage.getItem('ms_auth')); } catch (e) {}
  const path = key => `${ROOT}/users/${auth.uid}/items/${key}`;
  const fresh = () => ({ uid: auth.uid, gen: uid(), from: '', recs: {} });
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
  const keepAuth = () => localStorage.setItem('ms_auth', JSON.stringify(auth));
  const fs = async (p, body) => call(FS + p, body, await bearer());

  /* ----- Registros ----- */
  const prefs = () => Object.fromEntries(PREFS.filter(k => S.meta[k] !== undefined).map(k => [k, S.meta[k]]));
  function localMap() {
    const m = new Map();
    LISTS.forEach(l => S[l].forEach(x => m.set(l + '~' + x.id, JSON.stringify(x))));
    m.set('prefs~main', JSON.stringify(prefs()));
    PH.forEach(p => m.set('photos~' + p.id, null)); // fotos nunca mudam: só entram ou saem
    return m;
  }
  const isPhoto = k => k.startsWith('photos~');
  // Chaves que mudaram neste aparelho desde a última sincronização.
  function pendingKeys(m = localMap()) {
    if (!sh) return [];
    const out = [];
    for (const [k, j] of m) { const r = sh.recs[k]; if (!r || (isPhoto(k) ? r.b === null : r.b !== j)) out.push(k); }
    for (const k in sh.recs) if (sh.recs[k].b !== null && !m.has(k)) out.push(k);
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
    const [l, id] = key.split('~');
    if (l === 'prefs') { PREFS.forEach(k => { if (obj && obj[k] !== undefined) S.meta[k] = obj[k]; }); return; }
    if (l === 'photos') { if (!obj) PH = PH.filter(p => p.id !== id); else if (!byId(PH, id)) PH.push(obj); return; }
    const old = byId(S[l], id);
    if (!obj) S[l] = S[l].filter(x => x.id !== id);
    else if (old) { Object.keys(old).forEach(k => delete old[k]); Object.assign(old, obj); }
    else S[l].push(obj);
  }
  function valid(key, obj) {
    const [l, id] = key.split('~');
    if (!/^[\w-]{1,80}$/.test(id || '')) return false;
    if (!obj) return true;
    if (l === 'prefs') return typeof obj === 'object';
    if (obj.id !== id) return false;
    return l === 'photos' ? validPhoto(obj) : LISTS.includes(l) && idsOk({ [l]: [obj] });
  }
  // Recebe um documento da nuvem e junta com o que está no aparelho. Devolve true se a tela mudou.
  function receive(key, doc, m) {
    const f = doc.fields || {}, u = doc.updateTime, r = sh.recs[key];
    if (r && r.u === u) return false;
    const del = !!(f.del && f.del.booleanValue), js = del ? null : f.j && f.j.stringValue;
    let obj = null; if (!del) try { obj = JSON.parse(js); } catch (e) { return false; }
    if (!valid(key, obj)) return false;
    const ph = isPhoto(key), has = m.has(key), mine = m.get(key);
    sh.recs[key] = { u, b: del ? null : ph ? '1' : js };
    const take = () => { put(key, obj); if (del) m.delete(key); else m.set(key, ph ? null : JSON.stringify(obj)); return has || !del; };
    if (!r) return take(); // primeiro contato com este registro: vale o da nuvem
    const changed = has ? (ph ? r.b === null : mine !== r.b) : r.b !== null;
    if (!changed) return take();
    if (del) return false;          // eu editei e o outro excluiu: fica a edição
    if (!has) return take();        // eu excluí e o outro editou: fica a edição
    if (ph) return false;
    const x = merge3(r.b ? JSON.parse(r.b) : {}, JSON.parse(mine), obj);
    put(key, x); m.set(key, JSON.stringify(x));
    return true;
  }
  // Dois aparelhos sem internet podem criar a mesma numeração de OS: a mais nova ganha outro número.
  function fixOs() {
    const seen = new Set(), bad = [], fresh = a => !(sh.recs['appts~' + a.id] || {}).u;
    [...S.appts].sort((a, b) => fresh(a) - fresh(b) || (a.id < b.id ? -1 : 1)).forEach(a => { if (seen.has(a.os)) bad.push(a); else seen.add(a.os); });
    let n = Math.max(Number(S.meta.nextOs) || 1, ...S.appts.map(a => (Number(a.os) || 0) + 1));
    bad.forEach(a => { const o = osNum(a); a.os = n++; toast('A OS ' + o + ' já existia em outro aparelho. Uma delas virou OS ' + osNum(a) + '.'); });
    S.meta.nextOs = n;
    return bad.length > 0;
  }
  const open = () => !!document.querySelector('dialog[open],details[open]');
  function repaint() {
    const el = document.activeElement;
    if (open() || (el && el.closest('#app') && el.matches('input,textarea,select'))) { needRender = true; return; }
    needRender = false; render();
  }
  // Ordem importante: dados e fotos no disco primeiro, marcador da sincronização por último.
  async function persist() {
    S.meta.syncGen = sh.gen; S.meta.syncUid = auth ? auth.uid : S.meta.syncUid;
    if (!write()) throw err('DISCO');
    Local.savePhotos(PH); await Local.queue;
    if (!Local.ok) throw err('DISCO');
    await Local.put('sync', sh);
  }
  function write() { try { localStorage.setItem('ms_data', JSON.stringify(S)); return true; } catch (e) { return false; } }
  // Junta documentos recebidos, tudo de uma vez e sem pausa no meio.
  async function applyDocs(list) {
    if (open() || dead) throw err('PAUSA'); // não mexe nos dados com um formulário aberto
    const m = localMap(); let ch = false;
    for (const [k, d] of list) ch = receive(k, d, m) || ch;
    if (ch) { ch = fixOs() || ch; undoFn = null; }
    await persist();
    if (ch) { applyTheme(); repaint(); }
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
    sh.from = next; await Local.put('sync', sh);
  }
  async function push() {
    for (let round = 0; round < 200; round++) {
      const m = localMap(), keys = pendingKeys(m); if (!keys.length) return;
      const writes = [], sent = []; let size = 0;
      for (const k of keys) {
        const [l, id] = k.split('~'), has = m.has(k), js = !has ? null : l === 'photos' ? JSON.stringify(byId(PH, id)) : m.get(k);
        const n = js ? new Blob([js]).size : 0;
        if (n > 900000) { if (!tooBig.has(k)) { tooBig.add(k); toast('Um registro é grande demais para a nuvem e ficou só neste aparelho.', true); } continue; }
        if (sent.length && (size + n > 1500000 || sent.length >= 80)) break;
        size += n; const u = (sh.recs[k] || {}).u;
        writes.push({ update: { name: path(k), fields: has ? { j: { stringValue: js } } : { del: { booleanValue: true } } }, updateTransforms: [{ fieldPath: 't', setToServerValue: 'REQUEST_TIME' }], currentDocument: u ? { updateTime: u } : { exists: false } });
        sent.push([k, !has ? null : l === 'photos' ? '1' : js]);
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

  async function run(soEnvia) {
    if (!sh) {
      sh = await Local.get('sync');
      // Se os dados locais sumiram ou vieram de outro lugar, recomeça sem marcar nada como excluído.
      if (!sh || sh.uid !== auth.uid || sh.gen !== S.meta.syncGen) { sh = fresh(); }
    }
    // Com uma janela aberta (ex.: OS) não mexe na tela, mas o que já foi salvo neste aparelho sobe para a nuvem.
    if (!(soEnvia && sh.from)) { await pull(); if (fixOs()) { write(); repaint(); } }
    await push();
  }
  async function sync() {
    if (!enabled || !auth || !Local.ok || dead) return state;
    if (busy) { again = true; return busy; }
    clearTimeout(timer);
    const soEnvia = open();
    busy = (async () => {
      set('sync');
      try { await run(soEnvia); wait = 0; set('ok'); }
      catch (e) {
        if (e.code === 'ENTRAR') set('login');
        else if (e.code === 'PAUSA') set('wait');
        else { wait = Math.min((wait || 10000) * 2, 300000); console.warn('sync', e.code, e.message); sh = e.code === 'DISCO' ? null : sh; set(e.code === 'REDE' ? 'offline' : e.code === 'DISCO' ? 'disk' : e.code === 'RESOURCE_EXHAUSTED' ? 'quota' : 'error'); }
      }
      busy = null;
      if (again) { again = false; plan(1500); } else plan(state === 'wait' || soEnvia ? 4000 : wait || 30000);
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
    return { ok: [n ? p : 'Sincronizado', 'cloud', 'ok'], sync: ['Sincronizando…', 'cloud', 'go'], wait: ['Aguardando a janela fechar', 'cloud', 'go'], offline: ['Sem internet' + (p ? ': ' + p : ''), 'cloudoff', 'warn'], login: ['Entre de novo', 'cloudoff', 'bad'], disk: ['Sem espaço no aparelho', 'cloudoff', 'bad'], quota: ['Limite diário da nuvem', 'cloudoff', 'warn'], error: ['Falha ao sincronizar', 'cloudoff', 'bad'], off: ['Conectando…', 'cloud', 'go'] }[state];
  }
  async function wipeLocal() {
    if (!await ask({ title: 'Apagar os dados deste aparelho?', text: 'A conta na nuvem não será alterada. Exporte um backup antes se houver algo que só existe aqui.', ok: 'Apagar', danger: 1 })) return;
    dead = true; clearTimeout(timer); clearTimeout(quick); localStorage.removeItem('ms_data'); localStorage.removeItem('ms_photos'); localStorage.removeItem('ms_auth');
    await Local.tx('photos', 'readwrite', s => { s.clear(); }); await Local.tx('kv', 'readwrite', s => { s.clear(); });
    dirty = false; location.reload();
  }
  function paint() {
    const [t, i, c] = info();
    document.querySelectorAll('.cloudbt').forEach(b => { b.dataset.s = c; b.setAttribute('aria-label', 'Nuvem: ' + t); b.title = t; b.innerHTML = ico(i) + `<span>${esc(t)}</span>`; });
    const d = $('#clSt'); if (d) d.textContent = t;
  }
  function panel() {
    if (!enabled) return openSheet({ title: 'Nuvem', body: '<p>Os dados estão só neste aparelho. Para usar no celular e no computador, quem cuida do app precisa ligar a nuvem no arquivo <b>config.js</b>.</p>', foot: `<button type="button" class="btn" onclick="closeSheet()">Fechar</button>` });
    if (!auth || state === 'login') return openSheet({ title: 'Entrar na nuvem', sub: 'Use a mesma conta no celular e no computador', body: inp('clE', 'E-mail', auth ? auth.email : '', { t: 'email', ac: 'username', a: 'autocapitalize="none" spellcheck="false"' }) + inp('clP', 'Senha', '', { t: 'password', ac: 'current-password' }) + `<p class="small mute" id="clMsg" role="alert"></p><div class="row wrap">${btn('Esqueci a senha', 'Cloud.reset()', { c: 'sm' })}${auth ? btn('Sair desta conta', 'Cloud.logout()', { c: 'sm' }) : (S.meta.syncUid ? btn('Apagar dados deste aparelho', 'Cloud.wipeLocal()', { c: 'sm' }) : '')}</div>`, foot: `<button type="button" class="btn" onclick="closeSheet()">Cancelar</button><button type="button" class="btn pri" id="clGo" data-primary onclick="Cloud.login()">Entrar</button>` });
    openSheet({ title: 'Nuvem', sub: auth.email, body: `<p><b id="clSt" role="status"></b></p><p class="small mute" style="margin-top:8px">O app funciona sem internet. O que mudar é enviado quando a conexão voltar e aparece nos seus outros aparelhos.</p>`, foot: `<button type="button" class="btn" onclick="Cloud.logout()">Sair</button><button type="button" class="btn pri" data-primary onclick="closeSheet();Cloud.sync()">Sincronizar agora</button>` });
    $('#sheet').dataset.live = 1; paint();
  }
  const MSG = { INVALID_LOGIN_CREDENTIALS: 'E-mail ou senha incorretos.', INVALID_PASSWORD: 'E-mail ou senha incorretos.', EMAIL_NOT_FOUND: 'E-mail ou senha incorretos.', INVALID_EMAIL: 'E-mail inválido.', MISSING_PASSWORD: 'Digite a senha.', USER_DISABLED: 'Esta conta foi desativada.', REDE: 'Sem internet. Conecte-se para entrar.' };
  const why = e => MSG[e.code] || MSG[String(e.message).split(' ')[0]] || (/TOO_MANY/.test(e.message) ? 'Muitas tentativas. Espere alguns minutos.' : 'Não foi possível entrar. Tente de novo.');
  async function login() {
    const email = val('#clE'), password = $('#clP').value, b = $('#clGo'), msg = t => { if ($('#clMsg')) $('#clMsg').textContent = t; };
    if (!email || !password) return msg('Preencha e-mail e senha.');
    b.disabled = true; msg('Entrando…');
    try {
      const j = await call(IDT + 'signInWithPassword?key=' + cfg.apiKey, { email, password, returnSecureToken: true });
      const owner = S.meta.syncUid;
      if (owner && owner !== j.localId) { b.disabled = false; return msg('Este aparelho tem dados de outra conta. Entre com a conta anterior ou use "Sair e apagar" antes.'); }
      auth = { uid: j.localId, email: j.email, rt: j.refreshToken }; token = j.idToken; tokenEnd = Date.now() + j.expiresIn * 1000;
      keepAuth(); S.meta.syncUid = auth.uid; write(); wait = 0;
      try { navigator.storage.persist().catch(() => {}); } catch (e) {}
      closeSheet(); toast('Conta conectada. Sincronizando…'); set('off'); await sync();
      if (state === 'ok') toast('Tudo sincronizado.');
    } catch (e) { b.disabled = false; msg(why(e)); }
  }
  async function reset() {
    const email = val('#clE'), m = $('#clMsg'); if (!email) { m.textContent = 'Digite seu e-mail primeiro.'; return; }
    try { await call(IDT + 'sendOobCode?key=' + cfg.apiKey, { requestType: 'PASSWORD_RESET', email }); m.textContent = 'Se a conta existir, você vai receber um e-mail para criar outra senha.'; }
    catch (e) { m.textContent = e.code === 'REDE' ? why(e) : 'Se a conta existir, você vai receber um e-mail para criar outra senha.'; }
  }
  async function logout() {
    closeSheet(); if (state !== 'login') await sync();
    // Espera a gravação de qualquer mudança recente antes de contar.
    const n = sh ? pendingKeys().length : 1, lost = state !== 'ok' || n;
    const r = await ask({ title: 'Sair da conta?', text: lost ? 'Há alterações que ainda não foram para a nuvem. Se apagar deste aparelho, elas serão perdidas.' : 'Tudo já está na nuvem. Escolha "Sair e apagar" se o aparelho não for seu.', ok: 'Só sair', alt: 'Sair e apagar deste aparelho', cancel: 'Voltar' });
    if (!r) return;
    if (r === 'alt' && lost && !await ask({ title: 'Apagar mesmo assim?', text: 'As alterações não enviadas serão perdidas para sempre.', ok: 'Apagar', cancel: 'Voltar', danger: 1 })) return;
    clearTimeout(timer); clearTimeout(quick); if (busy) await busy; clearTimeout(timer);
    auth = null; token = null; localStorage.removeItem('ms_auth');
    if (r === 'alt') {
      dead = true; localStorage.removeItem('ms_data'); localStorage.removeItem('ms_photos');
      await Local.tx('photos', 'readwrite', s => { s.clear(); }); await Local.tx('kv', 'readwrite', s => { s.clear(); });
      dirty = false; location.reload(); return;
    }
    set('off'); render();
  }
  function start() {
    paint(); if (!enabled) return;
    if (auth) sync();
    addEventListener('online', () => { wait = 0; sync(); });
    addEventListener('offline', () => { if (auth) set('offline'); });
    document.addEventListener('visibilitychange', () => { sync(); });
    document.addEventListener('close', () => setTimeout(() => { if (needRender) repaint(); if (state === 'wait') sync(); }, 50), true);
    document.addEventListener('focusout', () => setTimeout(() => { if (needRender) repaint(); }, 50));
  }
  // Um backup restaurado passa a valer para todos os aparelhos: mantém o vínculo com a nuvem.
  const tag = () => ({ syncGen: S.meta.syncGen, syncUid: S.meta.syncUid });
  // Cadastro dos avisos no celular: um documento por aparelho (push/uid.aparelho), lido pelo servidor de envio.
  async function pushDoc(dev, obj) {
    if (!auth || !enabled) throw err('ENTRAR');
    const url = FS + `${ROOT}/push/${auth.uid}.${dev}`;
    const r = await fetch(url, { method: obj ? 'PATCH' : 'DELETE', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + await bearer() }, body: obj ? JSON.stringify({ fields: { j: { stringValue: JSON.stringify(obj) } } }) : undefined, signal: AbortSignal.timeout(30000) }).catch(() => { throw err('REDE'); });
    if (!r.ok && !(obj === null && r.status === 404)) throw Object.assign(err('HTTP' + r.status), { http: r.status });
  }
  return { pushDoc, start, sync, changed, panel, login, reset, logout, wipeLocal, paint, tag, get state() { return state; }, get on() { return enabled && !!auth; }, get enabled() { return enabled; }, pending: () => pendingKeys() };
})();

/* Só uma aba por vez usa os dados, para uma não apagar o que a outra gravou. */
let dead = false;
function claimTab() {
  if (!navigator.locks) return Promise.resolve(true);
  const steal = sessionStorage.getItem('ms_steal'); sessionStorage.removeItem('ms_steal');
  return new Promise(res => {
    const opt = steal ? { steal: true } : { signal: AbortSignal.timeout(2500) };
    let mine = false;
    navigator.locks.request('meu-servico', opt, () => { mine = true; res(true); return new Promise(() => {}); })
      .catch(() => { if (mine) { dead = true; otherTab(); } else { dead = true; otherTab(); res(false); } });
  });
}
function otherTab() {
  dirty = false; document.querySelectorAll('dialog[open]').forEach(d => d.close());
  const d = document.createElement('div'); d.className = 'other';
  d.innerHTML = '<h2>O Meu Serviço está aberto em outra janela</h2><p>Para não misturar os dados, use uma janela por vez.</p><button type="button" class="btn pri">Usar nesta janela</button>';
  d.querySelector('button').onclick = () => { sessionStorage.setItem('ms_steal', '1'); location.reload(); };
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
