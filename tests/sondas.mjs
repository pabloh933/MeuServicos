// Bate na porta do site e do banco de verdade, como um estranho faria. Só tenta ler e nunca cria nada:
// o teste de criar conta usa uma senha curta demais, que o Firebase recusa mesmo com o cadastro aberto.
import { readFileSync } from 'node:fs';
const c = readFileSync(new URL('../app/config.js', import.meta.url), 'utf8'), KEY = c.match(/apiKey:\s*'([^']+)/)[1], P = c.match(/projectId:\s*'([^']+)/)[1];
const SITE = 'pabloh933.github.io/MeuServicos/', FS = `https://firestore.googleapis.com/v1/projects/${P}/databases/(default)/documents`, ID = 'https://identitytoolkit.googleapis.com/v1/accounts:';
let falhas = 0;
const diz = (ok, t, x) => { if (!ok) falhas++; console.log((ok ? 'ok      ' : 'ATENÇÃO ') + t + (x ? ' [' + x + ']' : '')); };
const ir = async (u, body, ref = 'https://pabloh933.github.io/') => { const r = await fetch(u, { method: body ? 'POST' : 'GET', redirect: 'manual', headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(ref ? { referer: ref } : {}) }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(20000) }); const t = await r.text(); let j = {}; try { j = JSON.parse(t); if (Array.isArray(j)) j = j[0] || {}; } catch {} return { s: r.status, h: r.headers, t, m: String((j.error || {}).message || '').split(' ')[0].slice(0, 60) }; };
let r;
for (const [n, u, b] of [['registros', '/users/x/items'], ['cadastros de aviso', '/push'], ['registro de envios', '/pushlog'], ['todas as contas', ':runQuery', { structuredQuery: { from: [{ collectionId: 'items', allDescendants: true }], limit: 1 } }]]) {
  r = await ir(FS + u + '?key=' + KEY, b); diz(r.s === 403 || r.s === 401, 'banco fechado sem login: ' + n, r.s);
}
r = await ir(ID + 'signUp?key=' + KEY, { email: 'sonda@example.com', password: '1', returnSecureToken: true });
diz(/ADMIN_ONLY_OPERATION|OPERATION_NOT_ALLOWED/.test(r.m), 'estranhos não conseguem criar conta', r.s + ' ' + r.m);
r = await ir(ID + 'signInWithPassword?key=' + KEY, { email: 'nao-existe-' + P + '@example.com', password: 'errada123', returnSecureToken: true });
diz(r.m === 'INVALID_LOGIN_CREDENTIALS', 'o login não revela quais e-mails existem', r.s + ' ' + r.m);
r = await ir(ID + 'signInWithPassword?key=' + KEY, { email: 'nao-existe-' + P + '@example.com', password: 'errada123' }, 'https://site-estranho.example/');
console.log('info    chave do Firebase usada a partir de outro site: ' + (/referer|blocked/i.test(r.t) ? 'recusada' : 'aceita') + ' [' + r.s + ']');
r = await ir('http://' + SITE); diz(r.s === 301 && /^https:/.test(r.h.get('location') || ''), 'HTTP é levado para HTTPS', r.s);
r = await ir('https://' + SITE); diz(r.s === 200 && r.t.includes('Content-Security-Policy'), 'site no ar com a política de segurança', r.s);
diz(!!r.h.get('strict-transport-security'), 'navegador obrigado a usar HTTPS (HSTS)', r.h.get('strict-transport-security'));
for (const f of ['.git/config', '.env', 'firestore.rules', 'avisos/enviar.mjs', 'meu-servico-atualizado.html', 'tests/smoke.js', 'backup.json']) { r = await ir('https://' + SITE + f); diz(r.s === 404, 'não exposto: ' + f, r.s); }
console.log(falhas ? falhas + ' ponto(s) de atenção.' : 'Tudo fechado.'); process.exit(falhas ? 1 : 0);
