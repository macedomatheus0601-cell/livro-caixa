/* ===== Livro-Caixa — simulador de financiamento imobiliário ===== */
const FIN_PADRAO = {
  valor: 280000, data: '2027-11', prazo: 420, sis: 'sac', reg: 'se', usado: false, primeiro: true, modo: 2,
  r1: 7000, f1: 15000, d1: null, t1: true, r2: 4000, f2: 8000, d2: null, t2: true, nome2: 'Namorada',
  idade: 24, c0: 10000, cm: 2000, cy: 0, res: 0, teto: 275000, sub: null, cota: 80, comp: 30, tr: 1.5, seg: true,
};
// [renda até, cotista S/SE/CO, cotista N/NE, não cotista S/SE/CO, não cotista N/NE, faixa]
const FIN_MC = [[2160, 4.25, 4.00, 4.75, 4.50, 1], [2850, 4.50, 4.25, 5.00, 4.75, 1], [3200, 4.75, 4.50, 5.25, 5.00, 1], [3500, 5.00, 4.75, 5.50, 5.25, 2],
  [4000, 5.50, 5.50, 6.00, 6.00, 2], [5000, 6.50, 6.50, 7.00, 7.00, 2], [9600, 7.66, 7.66, 8.16, 8.16, 3], [13000, 10, 10, 10, 10, 4]];
const FIN_SBPE = [['Inter', 9.09, 360], ['Sicoob', 9.89, 360], ['Banco do Brasil', 10.56, 420], ['Sicredi', 10.64, 360], ['BRB', 10.65, 360], ['Caixa', 11.19, 420], ['Bradesco', 11.78, 360], ['Itaú', 11.86, 360], ['Santander', 11.86, 360]];
const FIN_FGTS_MES = 0.08 * (13 + 1 / 3) / 12; // 8% do salário, com 13º e 1/3 de férias diluídos no ano
const FIN_MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

let FIN = null, finDirty = false, finVer = 0, finT = null;
function finDraft() {
  if (!FIN || (!finDirty && S.cfg.fin && JSON.stringify({ ...FIN_PADRAO, ...S.cfg.fin }) !== JSON.stringify(FIN))) FIN = { ...FIN_PADRAO, ...(S.cfg.fin || {}) };
  return FIN;
}
const finInt = s => { const d = String(s ?? '').replace(/\D/g, ''); return d ? parseInt(d, 10) : null; };
const finDec = s => { const t = String(s ?? '').trim().replace(/\./g, '').replace(',', '.'); if (!t) return null; const n = parseFloat(t); return isFinite(n) ? n : null; };
const finMil = v => v == null ? '' : Math.round(v).toLocaleString('pt-BR');
const finPct = v => (v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '%';
const finDecTxt = v => v == null ? '' : String(v).replace('.', ',');

function finGrow(s0, dep, aa, n) {
  const r = Math.pow(1 + aa / 100, 1 / 12) - 1; let s = s0;
  for (let k = 0; k < n; k++) s = s * (1 + r) + dep;
  return { fim: s, ini: s0, ap: dep * n, ren: s - s0 - dep * n };
}
function finSim(Lv, V, aa, n, sis, trAa, seg) {
  const i = Math.pow(1 + aa / 100, 1 / 12) - 1, t = Math.pow(1 + trAa / 100, 1 / 12) - 1;
  let s = Lv, tot = 0, first = 0, last = 0, jur = 0;
  for (let k = 0; k < n; k++) {
    s *= 1 + t; const j = s * i, rem = n - k;
    const a = sis === 'sac' ? s / rem : (i ? s * i / (1 - Math.pow(1 + i, -rem)) : s / rem) - j;
    const p = a + j + (seg ? s * 0.00025 + V * 0.00008 + 25 : 0);
    if (k === 0) first = p; last = p; tot += p; jur += j; s -= a;
  }
  return { first, last, tot, jur };
}
function finMaxLoan(R, V, aa, n, sis, seg, comp) {
  const i = Math.pow(1 + aa / 100, 1 / 12) - 1, f = sis === 'sac' ? 1 / n + i : i / (1 - Math.pow(1 + i, -n));
  return Math.max(0, (R * comp / 100 - (seg ? V * 0.00008 + 25 : 0)) / (f + (seg ? 0.00025 : 0)));
}

function finCalc(o) {
  const dois = o.modo === 2, R1 = o.r1 || 0, R2 = dois ? o.r2 || 0 : 0, R = R1 + R2, V = o.valor || 0;
  const hojeYM = L.todayISO().slice(0, 7), temData = /^\d{4}-\d{2}$/.test(o.data || '');
  const n = temData ? Math.max(0, L.diffMonths(hojeYM, o.data)) : 0;
  const lbl = temData ? FIN_MES[+o.data.slice(5) - 1] + '/' + o.data.slice(0, 4) : 'hoje';
  const se = o.reg === 'se', prim = !!o.primeiro, tr = o.tr ?? 0, comp = o.comp || 30, cota = o.cota || 80, seg = !!o.seg, sis = o.sis;
  const fgA = (1.03 * (1 + tr / 100) - 1) * 100;
  const dep1 = o.d1 ?? R1 * FIN_FGTS_MES, dep2 = o.d2 ?? (o.r2 || 0) * FIN_FGTS_MES;
  const g1 = finGrow(o.f1 || 0, dep1, fgA, n), g2 = finGrow(o.f2 || 0, dep2, fgA, n), gc = finGrow(o.c0 || 0, o.cm || 0, o.cy || 0, n);
  const usa1 = !!o.t1 && prim, usa2 = dois && !!o.t2 && prim;
  const FG = (usa1 ? g1.fim : 0) + (usa2 ? g2.fim : 0), cot = !!o.t1 || (dois && !!o.t2);
  const reserva = o.res || 0, E = Math.max(0, gc.fim - reserva);

  const row = FIN_MC.find(r => R <= r[0]);
  let fx = 0, taxaMC = 0, teto = 0, sub = 0, mcOk = false, why = '';
  if (row) {
    fx = row[5]; taxaMC = cot ? (se ? row[1] : row[2]) : (se ? row[3] : row[4]);
    teto = fx <= 2 ? (o.teto || 275000) : fx === 3 ? 400000 : 600000;
    if (fx <= 2) { const a = R <= 2160 ? 55000 : R >= 4200 ? 0 : 55000 * (4200 - R) / 2040; sub = o.sub ?? Math.round(a / 500) * 500; }
    mcOk = V <= teto && prim;
    if (V > teto) why = `Imóvel acima do teto da Faixa ${fx} (${brl0(teto)}).`;
    else if (!prim) why = 'MCMV exige não ter imóvel nem financiamento habitacional ativo.';
  } else why = 'Renda familiar acima de R$ 13.000: fora do MCMV.';
  const cotaMC = fx === 4 && o.usado && se ? 60 : cota;

  const idadeMax = Math.floor((80.5 - (o.idade || 0)) * 12), prazoD = Math.max(12, o.prazo || 420);
  const out = [];
  const add = (nome, tipo, aa, maxN, subs, cotaP) => {
    const nn = Math.max(12, Math.min(prazoD, maxN, idadeMax));
    const need = Math.max(0, V - E - FG - subs), lim = V * cotaP / 100, Lv = Math.min(need, lim), r = finSim(Lv, V, aa, nn, sis, tr, seg);
    out.push({ nome, tipo, aa, n: nn, L: Lv, gap: need - lim, r, ok: r.first <= R * comp / 100, mx: finMaxLoan(R, V, aa, nn, sis, seg, comp), rmin: r.first / (comp / 100), cotaP, subs,
      entrada: Math.max(0, V - lim - FG - subs) + reserva });
  };
  if (row && mcOk) { add('Caixa', 'MCMV', taxaMC, 420, sub, cotaMC); add('Banco do Brasil', 'MCMV', taxaMC, 420, sub, cotaMC); }
  if (cot && prim && V <= 1500000) add('Caixa Pró-Cotista', 'SBPE', 8.66, 420, 0, cota);
  FIN_SBPE.forEach(b => add(b[0], 'SBPE', b[1], b[2], 0, o.usado ? Math.min(cota, 70) : cota));
  out.sort((a, b) => a.r.first - b.r.first);

  const avisos = [];
  if (!prim) avisos.push('Sem a opção "primeiro imóvel", o FGTS não entra: ele só vale para quem não tem imóvel na cidade onde mora ou trabalha nem financiamento habitacional ativo.');
  else {
    if (!o.t1) avisos.push('Seu FGTS não entra: é preciso somar 3 anos de carteira assinada.');
    if (dois && !o.t2) avisos.push(`O FGTS de ${o.nome2 || '2º comprador'} não entra: é preciso somar 3 anos de carteira assinada.`);
  }
  if (dois && row) avisos.push('No MCMV a renda é da família que vai morar no imóvel. Sem casamento, a Caixa costuma pedir declaração de união estável para somar as duas rendas.');
  return { o, dois, R, V, n, lbl, g1, g2, gc, usa1, usa2, FG, E, reserva, cot, row, fx, taxaMC, teto, sub, mcOk, why, cotaMC, comp, cota, sis, out, best: out[0], avisos };
}

/* ---------- integração com o resto do Livro-Caixa ---------- */
const FIN_RE_META = /im[oó]vel|casa|ap(to|artamento)|entrada|financ/i;
const finMeta = () => S.cfg.metas.find(g => FIN_RE_META.test(g.nome));

/* ---------- tela ---------- */
function vFin() {
  const o = finDraft();
  const m = (k, lab, ph) => `<label for="fn-${k}">${lab}</label><div class="in"><em>R$</em><input class="i m num" id="fn-${k}" data-k="${k}" inputmode="numeric" value="${finMil(o[k])}" placeholder="${ph || ''}"></div>`;
  const p = (k, lab, suf, t = 'p') => `<label for="fn-${k}">${lab}</label><div class="in"><input class="i p num" id="fn-${k}" data-k="${k}" data-t="${t}" inputmode="${t === 'p' ? 'decimal' : 'numeric'}" value="${t === 'p' ? finDecTxt(o[k]) : o[k] ?? ''}"><em class="r">${suf}</em></div>`;
  const ck = (k, lab) => `<label class="chk"><input type="checkbox" id="fn-${k}" data-k="${k}" ${o[k] ? 'checked' : ''}> ${lab}</label>`;
  const sel = (k, lab, opts) => `<label for="fn-${k}">${lab}</label><select class="i" id="fn-${k}" data-k="${k}" data-t="${typeof opts[0][0] === 'boolean' ? 'b' : 's'}">${opts.map(([v, t]) => `<option value="${v}" ${o[k] === v ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
  const sm = sobraMedia(), meta = finMeta();
  return `<div class="fxhead"><div><h2>Simulador de financiamento</h2><p class="sub" style="margin:2px 0 0">FGTS e poupança projetados até a data da compra, enquadramento no MCMV e parcela em cada banco.</p></div></div>
  <div class="kpis" id="fin-kpis"></div>
  <div class="fin">
  <form id="finForm" class="ff" onsubmit="return false">
    <section class="card"><h3>1 · Imóvel e data</h3>
      ${m('valor', 'Valor do imóvel')}
      <div class="two"><div><label for="fn-data">Data da compra</label><input class="i" type="month" id="fn-data" data-k="data" value="${esc(o.data || '')}"></div><div>${p('prazo', 'Prazo', 'meses', 'n')}</div></div>
      <div class="two"><div>${sel('sis', 'Amortização', [['sac', 'SAC'], ['price', 'Price']])}</div><div>${sel('reg', 'Região', [['se', 'S / SE / CO'], ['ne', 'N / NE']])}</div></div>
      ${ck('usado', 'Imóvel usado')}
      ${ck('primeiro', 'Primeiro imóvel, sem financiamento habitacional ativo')}
    </section>
    <section class="card"><h3>2 · Quem compra</h3>
      <div class="seg" id="fn-modo" style="margin-top:8px"><button type="button" data-fin="modo" data-v="1" aria-pressed="${o.modo !== 2}">Só eu</button><button type="button" data-fin="modo" data-v="2" aria-pressed="${o.modo === 2}">Nós dois</button></div>
      <div class="who${o.modo === 2 ? '' : ' off'}">
        <div><h4>Você</h4>${m('r1', 'Renda bruta')}${m('f1', 'FGTS hoje')}${m('d1', 'Depósito FGTS/mês', finMil((o.r1 || 0) * FIN_FGTS_MES) + ' (auto)')}${ck('t1', '3+ anos de carteira')}</div>
        <div><h4><input class="nome2" id="fn-nome2" data-k="nome2" data-t="s" value="${esc(o.nome2 || '')}" aria-label="Nome do 2º comprador" placeholder="2º comprador"></h4>${m('r2', 'Renda bruta')}${m('f2', 'FGTS hoje')}${m('d2', 'Depósito FGTS/mês', finMil((o.r2 || 0) * FIN_FGTS_MES) + ' (auto)')}${ck('t2', '3+ anos de carteira')}</div>
      </div>
      <p class="hint">Depósito vazio = 8% da renda bruta, com 13º e 1/3 de férias diluídos no ano. Rendimento do FGTS: 3% a.a. + TR (conservador: não conta a distribuição de lucros).</p>
      <div class="two"><div>${p('idade', 'Idade do mais velho', 'anos', 'n')}</div><div></div></div>
    </section>
    <section class="card"><h3>3 · Dinheiro para a entrada</h3>
      <p class="hint" style="margin-top:4px">O que estiver guardado na data vira entrada em dinheiro.</p>
      <div class="two"><div>${m('c0', 'Saldo hoje')}</div><div>${m('cm', 'Aporte mensal')}</div></div>
      <div class="fnlinks">${sm != null && sm > 0 ? `<button type="button" class="lnk" data-fin="usarSobra">Usar minha sobra média (${brl0(sm)}/mês) como aporte</button>` : ''}${meta ? `<button type="button" class="lnk" data-fin="usarMeta">Usar o saldo da meta “${esc(meta.nome)}” (${brl0(meta.atual)})</button>` : ''}</div>
      <div class="two"><div>${p('cy', 'Rendimento', '% a.a.')}</div><div>${m('res', 'Reservar p/ custos')}</div></div>
      <p class="hint">A reserva sai da entrada: ITBI, cartório e mudança costumam somar 3% a 5% do imóvel${o.valor ? ` (${brl0(o.valor * 0.03)} a ${brl0(o.valor * 0.05)})` : ''}.</p>
    </section>
    <section class="card"><details${S.finAdv ? ' open' : ''} id="fn-adv"><summary>Ajustes avançados</summary>
      ${m('teto', 'Teto MCMV Faixas 1 e 2 no município')}
      <p class="hint">Varia por cidade, de R$ 210.000 a R$ 275.000.</p>
      ${m('sub', 'Subsídio (vazio = estimativa)', 'automático')}
      <div class="two"><div>${p('cota', 'Cota financiável', '%')}</div><div>${p('comp', 'Renda comprometida', '%')}</div></div>
      <div class="two"><div>${p('tr', 'TR projetada', '% a.a.')}</div><div>${sel('seg', 'Seguros e tarifa', [[true, 'Incluir estimativa'], [false, 'Não incluir']])}</div></div>
      <p class="hint">Seguros estimados: MIP 0,025% do saldo/mês + DFI 0,008% do imóvel/mês + tarifa R$ 25.</p>
      <button type="button" class="lnk" data-fin="padrao" style="margin-top:10px">Voltar aos valores de exemplo</button>
    </details></section>
  </form>
  <div id="fin-res"></div>
  </div>`;
}

function finRes(c) {
  const b = c.best, o = c.o;
  const items = [['Seu FGTS', c.g1, c.usa1], [`FGTS de ${o.nome2 || '2º comprador'}`, c.g2, c.usa2], ['Dinheiro guardado', c.gc, true]];
  const mx = Math.max(...items.map(x => x[1].fim), 1);
  const rows = items.map(([t, g, on]) => `<div class="fnrow${on ? '' : ' off'}"><div class="top"><span>${esc(t)}${on ? '' : ' · não entra'}</span><b class="num">${brl0(g.fim)}</b></div>
    <div class="fbar" style="width:${(g.fim / mx * 100).toFixed(1)}%"><i style="flex:${g.ini};background:var(--accent)"></i><i style="flex:${g.ap};background:var(--bar-2)"></i><i style="flex:${Math.max(0, g.ren)};background:var(--good)"></i></div>
    <div class="sub">${brl0(g.ini)} hoje + ${brl0(g.ap)} em aportes + ${brl0(g.ren)} de rendimento</div></div>`).join('');
  let msg;
  if (b.gap > 0) msg = `<p class="fnmsg neg">Faltam ${brl0(b.gap)} de entrada: o banco financia até ${b.cotaP}% do imóvel.</p>`;
  else if (!b.ok) msg = `<p class="fnmsg neg">A 1ª parcela passa de ${c.comp}% da renda (${brl0(c.R * c.comp / 100)}). Aumente a entrada ou o prazo, ou some outra renda.</p>`;
  else msg = `<p class="fnmsg pos">Cabe na renda: a 1ª parcela usa ${finPct(b.r.first / c.R * 100)} da renda familiar.</p>`;
  const mT = Math.max(...c.out.map(x => x.r.tot), 1);
  const sb = c.out.filter(x => x.tipo === 'SBPE' && x.nome !== 'Caixa Pró-Cotista'), av = f => sum(sb, f) / sb.length;
  const meta = finMeta(), alvo = Math.round(b.entrada / 100) * 100;
  return `<section class="card"><h3>Projeção até ${c.lbl}<small>${c.n ? `${c.n} ${c.n === 1 ? 'mês' : 'meses'} de aportes` : 'valores de hoje'}</small></h3>
    ${rows}
    <div class="legend"><span><i style="background:var(--accent)"></i>Saldo hoje</span><span><i style="background:var(--bar-2)"></i>Aportes</span><span><i style="background:var(--good)"></i>Rendimento</span></div>
    <div class="fneq"><span>FGTS <b class="num">${brl0(c.FG)}</b></span><span>+ dinheiro <b class="num">${brl0(c.E)}</b></span>${c.reserva ? `<span class="mut">(${brl0(c.reserva)} reservados)</span>` : ''}<span class="tot">= <b class="num">${brl0(c.FG + c.E)}</b></span></div>
  </section>
  <section class="card"><h3>Enquadramento</h3>
    ${c.row ? `<p style="margin-top:6px"><span class="pill ${c.mcOk ? 'acc' : ''}">MCMV Faixa ${c.fx}</span> renda ${brl0(c.R)} · ${finPct(c.taxaMC)} a.a. + TR</p>
      <p class="sub">Teto ${brl0(c.teto)} · ${c.fx <= 2 ? `subsídio ${o.sub == null ? 'estimado' : 'informado'}: <b>${brl0(c.sub)}</b>` : 'sem subsídio'}</p>` : `<p style="margin-top:6px"><span class="pill">Fora do MCMV</span> renda ${brl0(c.R)}</p>`}
    ${c.why ? `<p class="fnmsg neg">${c.why}</p>` : ''}
    <p class="sub" style="margin-top:12px">Melhor cenário: <b>${esc(b.nome)}</b> (${b.tipo} · ${finPct(b.aa)} a.a.)</p>
    <div class="fncards" style="margin-top:6px">${[['Última parcela', b.r.last], ['Total pago', b.r.tot], ['Juros no contrato', b.r.jur], ['Renda mínima', b.rmin], ['Máx. pela renda', b.mx]].map(([t, v]) => `<div><span>${t}</span><b class="num">${brl0(v)}</b></div>`).join('')}</div>
    ${msg}
    ${c.avisos.map(a => `<p class="fnav">${esc(a)}</p>`).join('')}
    <div class="fnmeta"><div><b>Entrada em dinheiro necessária: <span class="num">${brl0(b.entrada)}</span></b><div class="sub">No melhor cenário (${esc(b.nome)}), já descontados FGTS${b.subs ? ' e subsídio' : ''}${c.reserva ? ' e somada a reserva' : ''}.${c.n ? ` Para juntar até ${c.lbl}: ${brl0(Math.max(0, b.entrada - (o.c0 || 0)) / c.n)}/mês.` : ''}</div></div>
      <button type="button" class="btn sm pri" data-fin="meta" data-v="${alvo}">${meta ? `Atualizar meta “${esc(meta.nome)}”` : 'Criar meta da entrada'}</button></div>
  </section>
  <section class="card"><h3>Comparação por banco<small>ordem pela 1ª parcela · barra = total pago</small></h3>
    <div class="fnbanks">${c.out.map((x, k) => `<div class="fnbank${k ? '' : ' best'}">
      <div class="rk">${k + 1}</div><div class="n">${esc(x.nome)} <span class="pill ${x.tipo === 'MCMV' ? 'acc' : ''}">${x.tipo} · ${finPct(x.aa)}</span></div><div class="pv num">${brl0(x.r.first)}</div>
      <div class="bar"><i style="width:${(x.r.tot / mT * 100).toFixed(1)}%"></i></div>
      <div class="d">Total ${brl0(x.r.tot)} · ${x.n} meses · ${x.gap > 0 ? `<span class="neg">faltam ${brl0(x.gap)} de entrada</span>` : x.ok ? '<span class="pos">cabe na renda</span>' : `<span class="neg">precisa renda de ${brl0(x.rmin)}</span>`}</div></div>`).join('')}</div>
    ${sb.length ? `<p class="fnavg"><b>Média SBPE (${sb.length} bancos):</b> ${finPct(av(x => x.aa))} a.a. · 1ª parcela ${brl0(av(x => x.r.first))} · total ${brl0(av(x => x.r.tot))}</p>` : ''}
  </section>
  <section class="card fnnotes"><h3>Fontes e premissas</h3><ul>
    <li>Faixas do MCMV (conferidas em dez/2026): Faixa 1 até R$ 3.200, Faixa 2 até R$ 5.000, Faixa 3 até R$ 9.600 (imóvel até R$ 400 mil), Faixa 4 até R$ 13.000 (imóvel até R$ 600 mil), pela Portaria MCID 333/2026. Faixas 1 e 2: teto do imóvel de R$ 210 mil a R$ 275 mil, conforme a cidade.</li>
    <li>Taxas MCMV de referência para Caixa e BB. Faixa 3: 7,66% cotista e 8,16% não cotista. Faixa 4: 10%. As taxas por degrau de renda nas Faixas 1 e 2 são aproximadas.</li>
    <li>Taxas SBPE: média por banco do Banco Central (out/2026). Caixa com taxa de balcão (11,19%). Pró-Cotista Caixa: 8,66%.</li>
    <li>FGTS só entra para quem é comprador, tem 3 anos de carteira somados e não tem imóvel na cidade nem financiamento habitacional ativo. A taxa de cotista vale se um dos compradores tiver os 3 anos.</li>
    <li>O subsídio automático é uma aproximação (até R$ 55 mil, zerando perto de R$ 4.200 de renda). O valor real sai na simulação da Caixa.</li>
    <li>Prazo máximo de 420 meses (Caixa e BB) ou 360 (privados), e idade mais prazo até 80 anos e 6 meses. As taxas no dia da compra podem ser outras.</li>
  </ul></section>`;
}

function finKpis(c) {
  const b = c.best;
  const k = (t, v, s, cor) => `<div class="card kpi" style="--k:${cor}"><span class="lbl">${t}</span><span class="v num">${v}</span><span class="sub">${s}</span></div>`;
  return k('1ª parcela no melhor cenário', brl0(b.r.first), `${esc(b.nome)} · ${b.tipo} · ${finPct(b.aa)} a.a.`, 'var(--accent)')
    + k('Recursos na data', brl0(c.FG + c.E), `FGTS + dinheiro em ${c.lbl}`, 'var(--good)')
    + k('Valor financiado', brl0(b.L), `${b.n} meses · ${c.sis.toUpperCase()}`, 'var(--bar-2)')
    + k('Enquadramento', c.row ? `Faixa ${c.fx}` : 'SBPE', c.row ? (c.mcOk ? 'MCMV elegível' : 'MCMV bloqueado') : 'fora do MCMV', c.mcOk ? 'var(--accent)' : 'var(--warn)');
}

function finAtualizar() {
  const res = $('#fin-res'); if (!res) return;
  const c = finCalc(finDraft());
  res.innerHTML = finRes(c); $('#fin-kpis').innerHTML = finKpis(c);
  const w = $('.ff .who'); if (w) w.classList.toggle('off', c.o.modo !== 2);
  ['d1', 'd2'].forEach((k, i) => { const e = $('#fn-' + k); if (e) e.placeholder = finMil((c.o[i ? 'r2' : 'r1'] || 0) * FIN_FGTS_MES) + ' (auto)'; });
}
function finLer() {
  const o = finDraft();
  document.querySelectorAll('#finForm [data-k]').forEach(e => {
    const k = e.dataset.k;
    if (e.type === 'checkbox') o[k] = e.checked;
    else if (e.dataset.t === 'b') o[k] = e.value === 'true';
    else if (e.classList.contains('m') || e.dataset.t === 'n') o[k] = ['d1', 'd2', 'sub'].includes(k) ? finInt(e.value) : finInt(e.value) || 0;
    else if (e.dataset.t === 'p') o[k] = finDec(e.value) ?? 0;
    else o[k] = e.value;
  });
}
function finSalvar(msg) {
  clearTimeout(finT);
  finT = setTimeout(async () => {
    const v = finVer; S.cfg.fin = clone(finDraft());
    if (await act(salvarCfg(), msg) && v === finVer) finDirty = false;
  }, msg ? 0 : 500);
}
function finSet(patch, msg) { Object.assign(finDraft(), patch); finDirty = true; finVer++; render(); finSalvar(msg); }

document.addEventListener('input', e => {
  if (!e.target.closest || !e.target.closest('#finForm')) return;
  const t = e.target;
  if (t.classList.contains('m')) { const d = t.value.replace(/\D/g, ''); t.value = d ? parseInt(d, 10).toLocaleString('pt-BR') : ''; }
  finDirty = true; finVer++; finLer(); finAtualizar();
});
document.addEventListener('change', e => {
  if (!e.target.closest || !e.target.closest('#finForm')) return;
  finDirty = true; finVer++; finLer(); finAtualizar(); finSalvar();
});
document.addEventListener('toggle', e => { if (e.target.id === 'fn-adv') S.finAdv = e.target.open; }, true);
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-fin]'); if (!b) return;
  const a = b.dataset.fin;
  if (a === 'modo') finSet({ modo: +b.dataset.v });
  else if (a === 'usarSobra') { const sm = sobraMedia(); if (sm) finSet({ cm: Math.round(sm) }, `Aporte de ${brl0(sm)}/mês`); }
  else if (a === 'usarMeta') { const g = finMeta(); if (g) finSet({ c0: Math.round(g.atual) }, `Saldo de ${brl0(g.atual)} da meta`); }
  else if (a === 'padrao') { FIN = { ...FIN_PADRAO }; finSet({}, 'Valores de exemplo restaurados'); }
  else if (a === 'meta') {
    if (!S.loaded) return toast('Aguarde os dados carregarem.');
    const alvo = +b.dataset.v, prazo = /^\d{4}-\d{2}$/.test(finDraft().data || '') ? finDraft().data : null, g = finMeta();
    S.cfg.metas = g ? S.cfg.metas.map(x => x.id === g.id ? { ...x, alvo, prazo: prazo || x.prazo } : x)
      : [...S.cfg.metas, { id: uid(), nome: 'Entrada do imóvel', alvo, atual: Math.round(finDraft().c0 || 0), prazo }];
    act(salvarCfg(), g ? `Meta “${g.nome}” agora é ${brl0(alvo)}` : `Meta “Entrada do imóvel” criada: ${brl0(alvo)}`).then(ok => ok && render());
  }
});
