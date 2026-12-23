// Roda no GitHub Actions. Lê os cadastros de aviso (coleção push), manda as notificações que estão na hora
// e anota o que já foi enviado (coleção pushlog). Não escreve nomes nem valores no log, que é público.
import { readFileSync } from 'node:fs';
import { planejar, testes } from './montar.mjs';

// Tolera espaço, aspas, quebra de linha e '=' que sobram ao colar a chave.
const limpa = v => (v || '').trim().replace(/^["']+|["']+$/g, '').replace(/\s+/g, '').replace(/=+$/, '');
const sa = process.env.FIREBASE_SERVICE_ACCOUNT, priv = limpa(process.env.VAPID_PRIVATE_KEY), forcar = process.env.FORCAR === 'true';
if (priv && !/^[A-Za-z0-9_-]{43}$/.test(priv)) { console.log('O segredo VAPID_PRIVATE_KEY não tem o formato certo (deve ter 43 letras e números, sem espaço). Recole o conteúdo do arquivo da chave privada.'); process.exit(1); }
if (!sa || !priv) { console.log('Avisos ainda não configurados: faltam os segredos FIREBASE_SERVICE_ACCOUNT e VAPID_PRIVATE_KEY. Nada a fazer.'); process.exit(0); }
const pub = (readFileSync(new URL('../app/config.js', import.meta.url), 'utf8').match(/vapid:\s*['"]([A-Za-z0-9_-]{80,})['"]/) || [])[1];
if (!pub) { console.log('Falta o campo vapid em app/config.js. Nada a fazer.'); process.exit(0); }

// Importa só agora: sem os segredos, as dependências nem foram instaladas.
const { initializeApp, cert } = await import('firebase-admin/app'), { getFirestore } = await import('firebase-admin/firestore'), webpush = await import('web-push');
let conta; try { conta = cert(JSON.parse(sa)); } catch { console.log('O segredo FIREBASE_SERVICE_ACCOUNT não tem o formato certo. Cole todo o conteúdo do arquivo .json.'); process.exit(1); } // não mostra o conteúdo no log, que é público
const db = getFirestore(initializeApp({ credential: conta }));
webpush.setVapidDetails('https://github.com/' + (process.env.GITHUB_REPOSITORY || 'meu-servico'), pub, priv);

const snap = await db.collection('push').get();
const docs = snap.docs.map(d => ({ id: d.id, j: d.get('j') }));
const enviados = {};
if (docs.length) (await db.getAll(...docs.map(d => db.doc('pushlog/' + d.id)))).forEach(s => { if (s.exists) enviados[s.id] = s.get('d'); });

const plano = planejar(docs, new Date(), enviados, forcar);
let ok = 0, falhas = 0, removidos = 0;
for (const p of plano) {
  try {
    await webpush.sendNotification(p.sub, JSON.stringify(p.payload), { TTL: 6 * 3600, urgency: 'high' });
    await db.doc('pushlog/' + p.id).set({ d: p.dia });
    ok++;
  } catch (e) {
    if (e.statusCode === 404 || e.statusCode === 410) { await db.doc('push/' + p.id).delete(); removidos++; } // aparelho desinstalou ou cancelou
    else { falhas++; console.log('Falha ao enviar (código ' + (e.statusCode || e.code || '?') + ').'); }
  }
}
// Pedidos de teste feitos pelo botão "Testar em todos os aparelhos".
const vistos = {};
const ids = [...new Set(docs.map(d => d.id.split('.')[0]))];
if (ids.length) (await db.getAll(...ids.map(u => db.doc('pushlog/q-' + u)))).forEach(s => { if (s.exists) vistos[s.id.slice(2)] = s.get('q'); });
let testados = 0;
const feitos = {};
for (const p of testes(docs, new Date(), vistos)) {
  try { await webpush.sendNotification(p.sub, JSON.stringify(p.payload), { TTL: 3600, urgency: 'high' }); testados++; }
  catch (e) { if (e.statusCode === 404 || e.statusCode === 410) { await db.doc('push/' + p.id).delete(); removidos++; } else { falhas++; console.log('Falha no teste (código ' + (e.statusCode || e.code || '?') + ').'); } }
  feitos[p.uid] = p.q;
}
for (const u in feitos) await db.doc('pushlog/q-' + u).set({ q: feitos[u] });
console.log(`Cadastros: ${docs.length}. Enviados: ${ok}. Falhas: ${falhas}. Cadastros removidos: ${removidos}. Testes: ${testados}.${forcar ? ' (envio forçado)' : ''}`);
process.exit(falhas && !ok ? 1 : 0);
