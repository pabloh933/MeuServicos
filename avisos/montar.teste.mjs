// Rode com: node avisos/montar.teste.mjs
import assert from 'node:assert/strict';
import { agoraEm, maisDia, texto, planejar, testes, destinoOk } from './montar.mjs';
const sub = { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: 'a', auth: 'b' } };
const it = [
  { k: 'ag', d: '2026-12-11', t: '14:00', n: 'Rosana' }, { k: 'ag', d: '2026-12-11', t: '09:30', n: 'Sergio' }, { k: 'ag', d: '2026-12-12', t: '10:00', n: 'Leila' },
  { k: 'rc', d: '2026-12-09', v: 200, n: 'Diogo' }, { k: 'rc', d: '2026-12-11', v: 50.5, n: 'Rosy' }, { k: 'rc', d: '2026-12-20', v: 999, n: 'Futuro' },
  { k: 'gv', d: '2026-12-14', n: 'Pharmac' }, { k: 'gv', d: '2027-02-01', n: 'Longe' },
  { k: 'oq', d: '2026-12-10', n: 'Mesh' },
];
const quando = new Date('2026-12-11T11:10:00Z'); // 08:10 em São Paulo
assert.deepEqual(agoraEm(quando, 'America/Sao_Paulo'), { dia: '2026-12-11', hora: 8 });
assert.deepEqual(agoraEm(new Date('2026-12-11T02:00:00Z'), 'America/Sao_Paulo'), { dia: '2026-12-10', hora: 23 });
assert.equal(agoraEm(quando, 'Fuso/Que/Nao/Existe').hora, 8);
assert.equal(maisDia('2026-12-31', 1), '2027-01-01');
const t = texto(it, '2026-12-11');
assert.equal(t.body, 'Hoje: 2 atendimentos (09:30 Sergio, 14:00 Rosana)\nAmanhã: 1 atendimento (10:00 Leila)\nA receber: 2 clientes (R$ 250,50)\nGarantia vencendo: Pharmac (14/12)\nOrçamento sem resposta: Mesh');
assert.equal(texto([{ k: 'rc', d: '2026-12-20', v: 5, n: 'x' }, { k: 'gv', d: '2027-02-01', n: 'y' }], '2026-12-11'), null);
assert.equal(texto([], '2026-12-11'), null);
const doc = (id, o) => ({ id, j: JSON.stringify({ sub, hour: 8, tz: 'America/Sao_Paulo', u: 1, items: it, ...o }) });
assert.equal(planejar([doc('u1.a', {})], quando).length, 1);
assert.equal(planejar([doc('u1.a', {})], new Date('2026-12-11T09:00:00Z')).length, 0);
assert.equal(planejar([doc('u1.a', {})], new Date('2026-12-11T14:30:00Z')).length, 0);
assert.equal(planejar([doc('u1.a', {})], new Date('2026-12-11T13:30:00Z')).length, 1);
assert.equal(planejar([doc('u1.a', {})], quando, { 'u1.a': '2026-12-11' }).length, 0);
assert.equal(planejar([doc('u1.a', {})], quando, { 'u1.a': '2026-12-10' }).length, 1);
assert.equal(planejar([doc('u1.a', {})], new Date('2026-12-11T20:00:00Z'), { 'u1.a': '2026-12-11' }, true).length, 1);
const r = planejar([doc('u1.a', { u: 1, items: [] }), doc('u1.b', { u: 2, hour: 8 })], quando);
assert.deepEqual(r.map(x => x.id).sort(), ['u1.a', 'u1.b']);
assert.equal(planejar([doc('u1.a', { u: 1 }), doc('u1.b', { u: 2, items: [] })], quando).length, 0);
assert.equal(planejar([{ id: 'u2.x', j: 'não é json' }, { id: 'u2.y', j: '{"hour":8}' }], quando).length, 0);
const agoraMs = quando.getTime(), dq = (id, q) => doc(id, { q });
assert.equal(testes([dq('u1.a', agoraMs - 6e4), doc('u1.b', {}), doc('u2.c', {})], quando).length, 2);
assert.equal(testes([dq('u1.a', agoraMs - 6e4)], quando, { u1: agoraMs - 6e4 }).length, 0);
assert.equal(testes([dq('u1.a', agoraMs - 6e4)], quando, { u1: agoraMs - 2e5 }).length, 1);
assert.equal(testes([dq('u1.a', agoraMs - 7 * 36e5)], quando).length, 0);

// Segurança: um cadastro não pode se passar por outra conta, nem mandar o servidor chamar outro endereço, nem derrubar os avisos dos demais.
const vitima = doc('vitima.a', { u: 100 }), fora = e => ({ endpoint: e, keys: { p256dh: 'a', auth: 'b' } });
const golpe = planejar([vitima, doc('invasor.b', { uid: 'vitima', id: 'vitima.a', u: 1, items: [] })], quando);
assert.deepEqual(golpe.map(x => x.id), ['vitima.a']);
const falso = planejar([vitima, doc('invasor.b', { uid: 'vitima', u: 999, items: [{ k: 'ag', d: '2026-12-11', n: 'GOLPE' }] })], quando).find(x => x.id === 'vitima.a');
assert.ok(!falso.payload.body.includes('GOLPE'));
assert.equal(testes([doc('invasor.b', { uid: 'vitima', q: agoraMs - 6e4 }), vitima], quando).filter(x => x.id === 'vitima.a').length, 0);
for (const e of ['https://invasor.example/x', 'http://fcm.googleapis.com/x', 'https://fcm.googleapis.com.invasor.example/x', 'https://a@fcm.googleapis.com/x', 'https://169.254.169.254/x', 'https://xpush.apple.com/x', 'nada', null]) assert.equal(destinoOk(e), false, String(e));
for (const e of ['https://web.push.apple.com/QAbc', 'https://fcm.googleapis.com/fcm/send/x', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://wns2-by3p.notify.windows.com/w/?token=x']) assert.equal(destinoOk(e), true, e);
assert.equal(planejar([vitima, doc('i.b', { sub: fora('https://invasor.example/x') })], quando).length, 1);
assert.equal(planejar([vitima, doc('i.b', { items: [{ k: 'ag', d: '2026-12-11', t: 5, n: {} }, { k: 'ag', d: '2026-12-11', t: 6, n: 'b' }, { k: 'gv', d: 7 }, null] }), { id: 'i.c', j: 'null' }, { id: 'a/b/c.d', j: vitima.j }], quando).filter(x => x.id === 'vitima.a').length, 1);
console.log('ok');
