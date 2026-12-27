/* Testes rápidos do Meu Serviço: abrem o app num navegador de verdade e conferem o essencial.
   Rodam sozinhos antes de cada publicação (veja .github/workflows/publicar.yml).
   Para rodar no computador: npm i playwright && node tests/smoke.js */
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..', 'app');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const srv = http.createServer((q, r) => {
  const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'));
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
});
let falhas = 0;
const ok = (c, msg) => { if (!c) { falhas++; console.error('FALHOU: ' + msg); } else console.log('ok: ' + msg); };

(async () => {
  await new Promise(r => srv.listen(0, r));
  const url = 'http://localhost:' + srv.address().port + '/index.html';
  const br = await chromium.launch();
  const pg = await (await br.newContext({ viewport: { width: 1200, height: 900 } })).newPage();
  const erros = []; pg.on('pageerror', e => erros.push(String(e)));
  await pg.goto(url); await pg.waitForFunction(() => window.ready === true, null, { timeout: 15000 });

  // Dados de teste montados pelo próprio app
  await pg.evaluate(() => {
    const hoje = today(), c = { id: 'cT', name: 'Cliente Teste', phone: '61999990000' };
    S.clients.push(c);
    S.appts.push({ id: 'aT', os: 1, clientId: 'cT', service: 'Troca de SSD', date: hoje, status: 'done', done: true, doneDate: hoje, warrantyDays: 90,
      items: [{ d: 'SSD 480 GB', q: 1, v: 300, c: 200 }, { d: 'Mão de obra', q: 1, v: 100, c: 0 }], value: 400 });
    S.appts.push({ id: 'aG', os: 2, clientId: 'cT', service: 'Garantia vencendo', date: addDays(hoje, -80), status: 'done', done: true, doneDate: addDays(hoje, -80), warrantyDays: 90, value: 100 });
    S.appts.push({ id: 'aO', os: 3, clientId: 'cT', service: 'OS aberta', date: hoje, status: 'pending', done: false, value: 150 });
    S.fin.push({ id: 'fC', type: 'in', desc: 'Pago em dinheiro', value: 300, date: hoje, apptId: 'aT', clientId: 'cT', pay: 'cash' });
    S.fin.push({ id: 'fB', type: 'in', desc: 'Pago na conta', value: 100, date: hoje, apptId: 'aT', clientId: 'cT', pay: 'pix' });
    S.fin.push({ id: 'fX', type: 'out', desc: 'SSD', value: 200, date: hoje, apptId: 'aT', pay: 'other' });
    save();
  });

  const r = await pg.evaluate(() => ({
    cash: cashBal(), bank: bankBal(),
    quoteDone: (S.quotes.find(q => q.apptId === 'aT') || {}).status,
    quoteOpen: (S.quotes.find(q => q.apptId === 'aO') || {}).status,
    soon: warrSoon().map(x => x.a.id),
    lucro: clientProfit('cT'),
  }));
  ok(r.cash === 300, 'dinheiro em mãos = 300 (veio ' + r.cash + ')');
  ok(r.bank === -100, 'conta = 100 recebido - 200 gasto = -100 (veio ' + r.bank + ')');
  ok(r.quoteDone === 'ok', 'serviço concluído aparece em Orçamentos como concluído');
  ok(r.quoteOpen === 'open', 'OS em aberto aparece em Orçamentos como em aberto');
  ok(r.soon.length === 1 && r.soon[0] === 'aG', 'garantia perto de vencer é avisada');

  // Conferência de caixa: acerta a diferença sem contar como entrada
  const cf = await pg.evaluate(() => {
    const antes = S.fin.length; formCashCheck(); $('#cK').value = '350,00'; $('#cK').dispatchEvent(new Event('input')); $('#saveCk').click();
    return { novos: S.fin.length - antes, cash: cashBal(), mv: S.fin[S.fin.length - 1].mv === true };
  });
  ok(cf.novos === 1 && cf.cash === 350 && cf.mv, 'conferir caixa lança só o acerto e o dinheiro passa a 350');

  // Assinatura vai para a área de fotos e a OS fica sem a imagem dentro
  const sg = await pg.evaluate(() => {
    const a = byId(S.appts, 'aT'); a.sigOut = { d: 'data:image/png;base64,iVBORw0KGgo=', name: 'Fulano', at: today() }; moveSigs();
    return { fora: !a.sigOut, dentro: !!sigOf(a, 'sigOut') && sigOf(a, 'sigOut').name === 'Fulano', fotos: PH.filter(p => p.a === 'aT' && (p.k === 'a' || p.k === 'd')).length };
  });
  ok(sg.fora && sg.dentro && sg.fotos === 0, 'assinatura guardada junto das fotos e sem contar como foto');

  // Lista que o app manda ao servidor de avisos
  const av = await pg.evaluate(() => { const l = Push.items(); return { tipos: [...new Set(l.map(x => x.k))].sort(), ag: l.filter(x => x.k === 'ag').length, tudoComData: l.every(x => /^\d{4}-\d\d-\d\d$/.test(x.d) && x.n) }; });
  ok(av.ag === 1 && av.tudoComData && av.tipos.includes('gv'), 'lista de avisos tem atendimento do dia e garantia, todos com data e nome (tipos: ' + av.tipos + ')');

  // Botão Rota na Agenda: só em atendimento aberto, fora do remoto, e só se o cliente tem endereço ou coordenadas
  const rt = await pg.evaluate(() => {
    byId(S.clients, 'cT').coords = '-15.793889, -47.882778';
    const a = byId(S.appts, 'aO'), tem = () => jobHTML(a).includes('>Rota</a>');
    const r = { aberto: tem(), url: jobHTML(a).includes('waze.com/ul?ll=-15.793889,-47.882778') };
    a.mode = 'remote'; r.remoto = tem(); a.mode = 'onsite';
    byId(S.clients, 'cT').coords = ''; r.semEndereco = tem(); return r;
  });
  ok(rt.aberto && rt.url && !rt.remoto && !rt.semEndereco, 'botão Rota na agenda aparece só quando faz sentido');

  // Valores: a vírgula entra sozinha ao digitar; apagar esvazia; colar é lido inteiro; desconto em % não é tratado como dinheiro
  await pg.evaluate(() => formExpense('aO')); await pg.waitForTimeout(200);
  const V = () => pg.inputValue('#xValue'), passos = [];
  await pg.click('#xValue'); for (const c of '15000') { await pg.keyboard.type(c); passos.push(await V()); }
  ok(passos.join(' ') === '0,01 0,15 1,50 15,00 150,00', 'vírgula automática ao digitar (' + passos.join(' ') + ')');
  for (let i = 0; i < 6; i++) await pg.keyboard.press('Backspace'); ok(await V() === '', 'apagar deixa o campo vazio');
  await pg.keyboard.type('1234567'); await pg.keyboard.press('ArrowLeft'); await pg.keyboard.press('Backspace'); ok(await V() === '1.234,57', 'apagar no meio mantém o resto (' + await V() + ')');
  await pg.fill('#xValue', ''); await pg.keyboard.type('80,00'); ok(await V() === '80,00', 'digitar com vírgula também funciona (' + await V() + ')');
  const cola = await pg.evaluate(() => { const e = $('#xValue'); e.value = '150'; e.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' })); return e.value; }); ok(cola === '150,00', 'colar 150 vira 150,00');
  // Forma de pagamento do gasto: aparece na OS, dá para trocar e o saldo acompanha
  await pg.fill('#xDesc', 'Cabo'); await pg.click('#saveExp'); await pg.waitForTimeout(300);
  const pg1 = await pg.evaluate(() => { openOS('aO'); const b0 = cashBal(), f = expOf('aO')[0], sl = document.querySelector('#sheet .psel select'), a = document.querySelector('#sheet .psel .st').textContent; sl.value = 'cash'; sl.dispatchEvent(new Event('change')); return { a, b: document.querySelector('#sheet .psel .st').textContent, pay: f.pay, dif: cashBal() - b0, v: f.value }; });
  ok(pg1.a === 'Pix' && pg1.b === 'Dinheiro' && pg1.pay === 'cash' && pg1.dif === -pg1.v, 'gasto mostra e troca a forma de pagamento ' + JSON.stringify(pg1));
  await pg.evaluate(() => { closeSheet(); formQuote(); }); await pg.waitForTimeout(200);
  await pg.fill('#qI [data-k=d]', 'Item'); await pg.click('#qI [data-k=v]'); await pg.keyboard.type('10055');
  ok(/100,55/.test(await pg.textContent('#qSum .b')), 'total acompanha o valor já com a vírgula');
  await pg.evaluate(() => { const q = $('#qDT'); q.value = '%'; q.dispatchEvent(new Event('change')); }); await pg.click('#qD'); await pg.keyboard.type('10'); ok(await pg.inputValue('#qD') === '10' && await pg.evaluate(() => num('#qD')) === 10, 'desconto de 10% continua 10');
  await pg.evaluate(() => { dirty = false; closeSheet(); });

  // Balancete do dia
  const bl = await pg.evaluate(() => {
    const guarda = JSON.stringify(S.fin), T = today(), o = addDays(T, -1), f = (type, value, date, pay, x) => ({ id: uid() + Math.random().toString(36).slice(2, 6), type, desc: 'x', value, date, pay, ...x });
    S.fin = [f('in', 500, o, 'cash'), f('in', 300, o, 'pix'), f('in', 200, T, 'cash'), f('out', 50.5, T, 'cash'), f('out', 80, T, 'card'), f('in', 999, T, 'cash', { pend: true }), f('out', 100, T, 'cash', { mv: true, xf: 't' }), f('in', 100, T, 'bank', { mv: true, xf: 't' })];
    formBal(); const r = balOf(T), poe = (id, v) => { $(id).value = v; $(id).dispatchEvent(new Event('input')); }, tx = () => $('#bRes').textContent;
    const out = { c: r.c, b: r.b, igual: r.c.fim === cashBal() && r.b.fim === bankBal(), ontem: balOf(o).c.fim };
    poe('#bC', '549,50'); out.bateu = /Dinheiro: bateu/.test(tx()); poe('#bB', '330,00'); out.sobra = /Conta: sobram R\$\s?10,00/.test(tx()); out.chip = balChip(T);
    balAcerto('b'); out.depois = /Conta: bateu/.test(tx()) && bankBal() === 330; out.chip2 = balChip(T);
    poe('#bC', '0,00'); out.zero = balCont(T, 'c') === 0 && /faltam/.test(tx()); poe('#bC', ''); poe('#bB', ''); out.limpo = !S.meta.dias[T];
    out.sem = /Nenhum dia anterior/.test($('#sheet').textContent);
    S.meta.dias = { [o]: { c: 500 } }; formBal(); const A = () => $('#sheet .bal').nextElementSibling.textContent; out.antOk = /contou R\$\s?500,00/.test(A()) && /Bateu/.test(A()) && !/continua/.test(A());
    S.meta.dias = { [o]: { c: 480 } }; formBal(); out.antDif = /Diferença R\$\s?20,00/.test(A()) && /continua/.test(A());
    formBal(o); balAcerto('c'); out.corr = balOf(T).c.ini === 480 && /Bateu/.test(balChip(o)); S.meta.dias = {};
    closeSheet(); S.fin = JSON.parse(guarda); save(); return out;
  });
  ok(bl.c.ini === 500 && bl.c.ent === 200 && bl.c.sai === 50.5 && bl.c.mov === -100 && bl.c.fim === 549.5 && bl.b.fim === 320 && bl.ontem === 500 && bl.igual, 'balancete soma certo e fecha com o saldo do app');
  ok(bl.bateu && bl.sobra && /Diferen/.test(bl.chip) && bl.depois && /Bateu/.test(bl.chip2) && bl.zero && bl.limpo, 'balancete diz se bateu, mostra a diferença e lança o acerto');

  ok(bl.sem && bl.antOk && bl.antDif && bl.corr, 'saldo anterior mostra a última conferência, avisa a diferença e o acerto passa para o dia seguinte');

  // Saldo geral: painel, Financeiro e gráfico batem com dinheiro + conta, mesmo com acertos e transferências
  const sg2 = await pg.evaluate(() => {
    const guarda = JSON.stringify(S.fin), T = today(), n = t => toNum(t) * (/[−-]/.test(t) ? -1 : 1), L = [['in', 100.1, 'cash'], ['out', 30.05, 'pix'], ['out', 4.76, 'bank', { mv: true, adj: 1 }], ['out', 20, 'cash', { mv: true, xf: 'k' }], ['in', 20, 'bank', { mv: true, xf: 'k' }], ['in', 500, 'pix', { pend: true }]];
    S.fin = L.map(([type, value, pay, x], i) => ({ id: 'g' + i, type, value, pay, desc: 'x', date: T, ...x }));
    go('fin'); const k = [...document.querySelectorAll('#app .kpi')][0].querySelectorAll('b'), v = [...k].map(b => n(b.textContent)); go('painel');
    const r = { v, soma: cents(cashBal() + bankBal()), graf: areaData()[29].v, painel: document.querySelector('#app .tile.full').textContent.includes('65,29') };
    S.fin = JSON.parse(guarda); save(); return r;
  });
  ok(sg2.soma === 65.29 && sg2.v[0] === 65.29 && sg2.graf === 65.29 && sg2.painel && Math.abs(sg2.v[1] - sg2.v[2] + sg2.v[3] - sg2.v[0]) < .001, 'saldo geral = dinheiro + conta = entradas - gastos + acertos ' + JSON.stringify(sg2));

  // Fechar a janela: durante a animação, o rodapé e o botão mantêm o tamanho
  for (const [w, h] of [[1200, 900], [390, 844]]) {
    await pg.setViewportSize({ width: w, height: h });
    const fx = await pg.evaluate(async () => {
      editAppt('aO'); await new Promise(r => setTimeout(r, 700)); const b = $('#saveAppt'), hh = () => b.offsetHeight, a = hh(); closeSheet();
      const v = []; for (let i = 0; i < 14; i++) { await new Promise(r => requestAnimationFrame(r)); if (getComputedStyle($('#sheet')).display !== 'none') v.push(hh()); } await new Promise(r => setTimeout(r, 500)); return { a, max: Math.max(0, ...v), n: v.length };
    });
    ok(fx.n > 3 && fx.max === fx.a, 'botão não estica ao fechar a janela em ' + w + ' px ' + JSON.stringify(fx));
  }
  await pg.setViewportSize({ width: 1280, height: 800 });

  // Telas e janelas principais abrem sem erro
  for (const t of ['painel', 'agenda', 'os', 'clientes', 'orc', 'fin']) { await pg.evaluate(t => navTo(t), t); await pg.waitForTimeout(150); }
  for (const js of ["formSettings()", "pushHTML()", "openVersoes()", "warrList()", "formCashMove()", "openOS('aT')", "openOS('aO')", "formAppt()", "printQuote && 0"]) {
    await pg.evaluate(js); await pg.evaluate(() => { const d = document.querySelector('dialog[open]'); if (d) d.close(); });
  }
  ok(erros.length === 0, 'nenhum erro na tela' + (erros.length ? ': ' + erros.join(' | ') : ''));

  await br.close(); srv.close();
  if (falhas) { console.error(falhas + ' teste(s) falharam.'); process.exit(1); }
  console.log('Todos os testes passaram.');
})().catch(e => { console.error(e); process.exit(1); });
