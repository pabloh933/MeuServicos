// Decide quem recebe aviso agora e com que texto. Sem dependências, para poder ser testado sozinho.
const brl = v => 'R$ ' + Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const soma = l => l.reduce((n, x) => n + Number(x.v || 0), 0);
const dbr = d => d.slice(8, 10) + '/' + d.slice(5, 7);

// Data (AAAA-MM-DD) e hora no fuso do aparelho.
export function agoraEm(data, tz) {
  let p;
  try { p = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(data); }
  catch { return agoraEm(data, 'America/Sao_Paulo'); }
  const g = t => p.find(x => x.type === t).value;
  return { dia: `${g('year')}-${g('month')}-${g('day')}`, hora: Number(g('hour')) };
}
export const maisDia = (dia, n) => new Date(Date.parse(dia + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);

// Tipos de item que o app manda: ag = atendimento marcado (d data, t hora, n cliente), rc = a receber (d vencimento, v valor, n cliente),
// gv = garantia que vence (d data, n cliente), oq = orçamento sem resposta (d data a partir da qual avisar).
const lista = (l, max = 3) => l.slice(0, max).map(x => (x.t ? x.t + ' ' : '') + x.n).join(', ') + (l.length > max ? ` e mais ${l.length - max}` : '');
export function texto(items, hoje) {
  const am = maisDia(hoje, 1), sem = maisDia(hoje, 7), p = [];
  const ag = items.filter(x => x.k === 'ag').sort((a, b) => (a.t || '').localeCompare(b.t || ''));
  const h = ag.filter(x => x.d === hoje), a = ag.filter(x => x.d === am);
  if (h.length) p.push(`Hoje: ${h.length === 1 ? '1 atendimento' : h.length + ' atendimentos'} (${lista(h)})`);
  if (a.length) p.push(`Amanhã: ${a.length === 1 ? '1 atendimento' : a.length + ' atendimentos'} (${lista(a)})`);
  const rc = items.filter(x => x.k === 'rc' && x.d <= hoje);
  if (rc.length) p.push(rc.length === 1 ? `A receber: ${rc[0].n} (${brl(rc[0].v)})` : `A receber: ${rc.length} clientes (${brl(soma(rc))})`);
  const gv = items.filter(x => x.k === 'gv' && x.d >= hoje && x.d <= sem).sort((x, y) => x.d.localeCompare(y.d));
  if (gv.length) p.push(gv.length === 1 ? `Garantia vencendo: ${gv[0].n} (${dbr(gv[0].d)})` : `Garantias vencendo: ${gv.length} (${lista(gv, 2)})`);
  const oq = items.filter(x => x.k === 'oq' && x.d <= hoje);
  if (oq.length) p.push(oq.length === 1 ? `Orçamento sem resposta: ${oq[0].n}` : `Orçamentos sem resposta: ${oq.length}`);
  return p.length ? { title: 'Meu Serviço', body: p.join('\n'), tag: 'ms-aviso', url: './' } : null;
}

// docs: [{id:'uid.aparelho', j:'<json>'}]. enviados: {id: 'AAAA-MM-DD'}.
// Cada aparelho recebe no horário que escolheu (e até 2 horas depois, se o agendador atrasar), no máximo uma vez por dia.
// A lista vem do aparelho que a atualizou por último.
export function planejar(docs, agora, enviados = {}, forcar = false) {
  const lidos = docs.map(d => { try { return { id: d.id, uid: d.id.split('.')[0], ...JSON.parse(d.j) }; } catch { return null; } }).filter(x => x && x.sub && x.sub.endpoint && x.sub.keys);
  const novo = {};
  lidos.forEach(x => { if (!novo[x.uid] || (x.u || 0) > (novo[x.uid].u || 0)) novo[x.uid] = x; });
  const out = [];
  for (const x of lidos) {
    const { dia, hora } = agoraEm(agora, x.tz), h = Number.isInteger(x.hour) ? x.hour : 8;
    if (!forcar && (hora < h || hora > h + 2 || enviados[x.id] === dia)) continue;
    const t = texto(Array.isArray(novo[x.uid].items) ? novo[x.uid].items.filter(i => i && typeof i.d === 'string' && typeof i.k === 'string') : [], dia);
    if (t) out.push({ id: x.id, dia, sub: x.sub, payload: t });
  }
  return out;
}

// Pedido de teste: qualquer aparelho do mesmo usuário grava q (hora do pedido) no seu cadastro.
export function testes(docs, agora, vistos = {}) {
  const lidos = docs.map(d => { try { return { id: d.id, uid: d.id.split('.')[0], ...JSON.parse(d.j) }; } catch { return null; } }).filter(x => x && x.sub && x.sub.endpoint && x.sub.keys);
  const q = {};
  lidos.forEach(x => { const n = Number(x.q) || 0; if (n && n > (q[x.uid] || 0)) q[x.uid] = n; });
  const out = [];
  for (const uid in q) {
    if (q[uid] <= (vistos[uid] || 0) || agora.getTime() - q[uid] > 6 * 36e5) continue;
    for (const x of lidos) if (x.uid === uid) out.push({ id: x.id, uid, q: q[uid], sub: x.sub, payload: { title: 'Meu Serviço', body: 'Teste: os avisos estão funcionando neste aparelho.', tag: 'ms-teste', url: './' } });
  }
  return out;
}
