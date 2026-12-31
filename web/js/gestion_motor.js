// Motor común de las pantallas de gestión contable y administrativa avanzada (script 704):
//   indicadores, pestañas, tablas que se paginan según el alto disponible, gráficas, ventanas con formulario, PDF y Excel.
//   Una misma definición de tabla sirve para la pantalla, el PDF y el Excel.
//   GESTION.pantalla(cont, def) con def(p) → { filtros, acciones, cargar, tabs, kpis, vistas, tablas, hojas, cambio, clic }.
(function () {
  const { esc, traducirError } = window.UI;
  const { montar, fmt, pestanas } = window.BANCOS;
  const r2 = (n) => { const x = Number(n) || 0; return Math.sign(x) * Math.round((Math.abs(x) + 1e-9) * 100) / 100 || 0; };
  const suma = (xs, k) => xs.reduce((t, x) => t + (Number(typeof k === 'function' ? k(x) : x[k]) || 0), 0);
  const cant = (n) => Number(n || 0).toLocaleString('es-GT', { maximumFractionDigits: 2 });
  const pct = (n, d = 1) => (n == null || !Number.isFinite(n) ? '—' : `${n.toLocaleString('es-GT', { maximumFractionDigits: d })} %`);
  const div = (a, b) => (b ? a / b : null);
  const Q = (n) => `Q ${fmt.monto(r2(n))}`;
  const corto = (n) => { const a = Math.abs(n); return a >= 1e6 ? `${(n / 1e6).toLocaleString('es-GT', { maximumFractionDigits: 1 })} M` : a >= 1e3 ? `${(n / 1e3).toLocaleString('es-GT', { maximumFractionDigits: a >= 1e4 ? 0 : 1 })} k` : cant(Math.round(n)); };
  const DIA = 864e5, nDia = (d) => Date.parse(`${d}T00:00:00Z`) / DIA, fDia = (n) => new Date(n * DIA).toISOString().slice(0, 10);
  const C = { azul: 'var(--av-1, #2f6fd6)', naranja: 'var(--av-2, #d9731a)', verde: 'var(--av-3, #1f9d74)', violeta: 'var(--av-4, #8f63d2)', gris: 'var(--av-g, #aeb8c6)', tinta: 'var(--texto, #0f1b2d)', suave: 'var(--suave, #5a6678)', linea: 'var(--borde, #e3e8ef)', panel: 'var(--panel, #ffffff)' };
  const ok = ({ data, error }) => { if (error) throw error; return data; };
  const chip = (t, c = 'azul') => `<span class="gn-chip" style="--f:var(--${c}-f);--t:var(--${c}-t)">${esc(t)}</span>`;
  const nombre = (t, sub) => `<span class="av-nom"><b title="${esc(t)}">${esc(t)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span>`;
  const leyenda = (xs) => `<span class="av-ley">${xs.map((x) => `<span><i style="background:${x.color}"></i>${esc(x.nombre)}</span>`).join('')}</span>`;

  // ---------- Gráficas: aceptan valores negativos ----------
  const svg = (w, h, c, t) => `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(t)}" xmlns="http://www.w3.org/2000/svg" font-family="Inter, Arial, sans-serif">${c}</svg>`;
  const txt = (x, y, t, a = 'middle') => `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-size="10.5" text-anchor="${a}" style="fill:${C.suave}">${esc(t)}</text>`;
  function marco(vs, w, h) {
    const max = Math.max(0, ...vs), min0 = Math.min(0, ...vs), rango = (max - min0) || 1, p = 10 ** Math.floor(Math.log10(rango)), m = rango / p, paso0 = (m <= 1.5 ? 0.25 : m <= 3 ? 0.5 : m <= 6 ? 1 : 2) * p, paso = vs.every(Number.isInteger) ? Math.max(1, Math.ceil(paso0)) : paso0;
    const tope = Math.ceil(max / paso - 1e-9) * paso || (min0 < 0 ? 0 : paso), min = min0 < 0 ? -Math.ceil(-min0 / paso - 1e-9) * paso : 0, izq = 50, top = 10, alto = h - top - 22, y = (v) => top + alto - ((v - min) / (tope - min)) * alto; let r = '';
    for (let v = min; v <= tope + paso * 1e-6; v += paso) r += `<line x1="${izq}" x2="${w - 6}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" style="stroke:${C.linea}"/>${txt(izq - 6, y(v) + 4, corto(v), 'end')}`;
    return { izq, top, alto, y, r };
  }
  const zona = (x, top, g, alto, t) => `<rect x="${x.toFixed(1)}" y="${top}" width="${g.toFixed(1)}" height="${alto}" fill="transparent"><title>${esc(t)}</title></rect>`;
  function columnas(t, cats, series, { w = 620, h = 230, formato = Q } = {}) {
    const { izq, top, alto, y, r: base } = marco(series.flatMap((s) => s.valores), w, h), g = (w - izq - 6) / Math.max(1, cats.length), bw = Math.max(2, Math.min(26, (g * 0.78 - 2 * (series.length - 1)) / series.length)), cada = Math.ceil(cats.length / (w / 62)); let r = base;
    cats.forEach((c, i) => { const x0 = izq + i * g + (g - bw * series.length - 2 * (series.length - 1)) / 2; series.forEach((s, k) => { const v = s.valores[i] || 0, a = y(Math.max(0, v)), b = y(Math.min(0, v)); if (v) r += `<rect x="${(x0 + k * (bw + 2)).toFixed(1)}" y="${a.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1, b - a).toFixed(1)}" rx="2" style="fill:${s.color}"/>`; }); r += zona(izq + i * g, top, g, alto, `${c}\n${series.map((s) => `${s.nombre}: ${formato(s.valores[i] || 0)}`).join('\n')}`) + (i % cada ? '' : txt(izq + (i + 0.5) * g, h - 7, c)); });
    return svg(w, h, `${r}<line x1="${izq}" x2="${w - 6}" y1="${y(0).toFixed(1)}" y2="${y(0).toFixed(1)}" style="stroke:${C.suave}"/>`, t);
  }
  function lineas(t, cats, series, { w = 760, h = 230, minimo = null } = {}) {
    const { izq, top, alto, y, r: base } = marco([...series.flatMap((s) => s.valores), minimo || 0], w, h), g = (w - izq - 10) / Math.max(1, cats.length), x = (i) => izq + (i + 0.5) * g, cada = Math.ceil(cats.length / (w / 62)); let r = `${base}<line x1="${izq}" x2="${w - 6}" y1="${y(0).toFixed(1)}" y2="${y(0).toFixed(1)}" style="stroke:${C.suave}"/>`;
    if (minimo) r += `<line x1="${izq}" x2="${w - 6}" y1="${y(minimo).toFixed(1)}" y2="${y(minimo).toFixed(1)}" style="stroke:${C.naranja};stroke-dasharray:5 4"/>`;
    series.forEach((s) => { r += `<path d="M${s.valores.map((v, i) => `${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('L')}" style="fill:none;stroke:${s.color};stroke-width:2;stroke-linejoin:round"/>${s.valores.map((v, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="3.5" style="fill:${s.color};stroke:${C.panel};stroke-width:1.5"/>`).join('')}`; });
    cats.forEach((c, i) => { r += zona(izq + i * g, top, g, alto, `${c}\n${series.map((s) => `${s.nombre}: ${Q(s.valores[i])}`).join('\n')}`) + (i % cada ? '' : txt(x(i), h - 7, c)); });
    return svg(w, h, r, t);
  }

  // ---------- Ventana con formulario ----------
  // campos: { n, t, tipo: texto|numero|fecha|select|area|nota, v, op: [[valor, texto]], req, completo, lista, min, max, ayuda }
  function formulario({ titulo, icono = 'ti-pencil', campos, boton = 'Guardar', guardar, ancho }) {
    const velo = document.createElement('div'), foco = document.activeElement; velo.className = 'modal-velo ga-velo';
    const control = (c) => {
      const a = `name="${c.n}" ${c.req ? 'required' : ''} ${c.solo ? 'disabled' : ''}`, v = c.v ?? '';
      if (c.tipo === 'select') return `<select ${a}>${c.op.map(([k, t]) => `<option value="${esc(String(k))}" ${String(k) === String(v) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
      if (c.tipo === 'area') return `<textarea ${a} rows="2" maxlength="${c.max || 1000}">${esc(String(v))}</textarea>`;
      if (c.tipo === 'numero') return `<input type="number" ${a} step="${c.paso || '0.01'}" ${c.min == null ? '' : `min="${c.min}"`} ${c.max == null ? '' : `max="${c.max}"`} value="${esc(String(v))}">`;
      if (c.tipo === 'fecha') return `<input type="date" ${a} value="${esc(String(v))}">`;
      return `<input type="text" ${a} maxlength="${c.max || 200}" value="${esc(String(v))}" autocomplete="off" ${c.lista ? `list="ga-l-${c.n}"` : ''} ${c.ph ? `placeholder="${esc(c.ph)}"` : ''}>${c.lista ? `<datalist id="ga-l-${c.n}">${c.lista.map((x) => `<option value="${esc(x)}"></option>`).join('')}</datalist>` : ''}`;
    };
    velo.innerHTML = `<form class="modal ${ancho ? 'ancho' : ''}" role="dialog" aria-modal="true" aria-label="${esc(titulo)}"><header class="modal-cab"><h2><i class="ti ${icono}" aria-hidden="true"></i> ${esc(titulo)}</h2><button type="button" class="icono-boton" data-cerrar aria-label="Cerrar"><i class="ti ti-x" aria-hidden="true"></i></button></header>
      <div class="modal-cuerpo">${campos.map((c) => (c.tipo === 'nota' ? `<p class="ga-nota completo">${esc(c.t)}</p>` : `<label class="campo ${c.completo ? 'completo' : ''}"><span>${esc(c.t)}${c.req ? ' *' : ''}</span>${control(c)}${c.ayuda ? `<small>${esc(c.ayuda)}</small>` : ''}</label>`)).join('')}</div><p class="modal-error" role="alert"></p>
      <footer class="modal-pie"><button type="button" class="boton secundario-sm" data-cerrar>Cancelar</button><button type="submit" class="boton primario-sm"><i class="ti ti-device-floppy" aria-hidden="true"></i> ${esc(boton)}</button></footer></form>`;
    const cerrar = () => { velo.remove(); document.removeEventListener('keydown', tecla, true); if (foco?.isConnected) foco.focus(); };
    const tecla = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cerrar(); } };
    velo.addEventListener('click', (e) => { if (e.target.closest('[data-cerrar]')) cerrar(); });
    velo.addEventListener('submit', async (e) => {
      e.preventDefault(); const b = velo.querySelector('[type=submit]'), er = velo.querySelector('.modal-error'), d = {}; er.textContent = '';
      campos.forEach((c) => { if (c.tipo === 'nota') return; const x = velo.querySelector(`[name="${c.n}"]`).value.trim(); d[c.n] = c.tipo === 'numero' ? (x === '' ? (c.nulo ? null : 0) : Number(x)) : x || null; });
      const falta = campos.find((c) => c.req && (d[c.n] == null || d[c.n] === '')); if (falta) { er.textContent = `Completa «${falta.t}».`; return; }
      b.disabled = true; try { await guardar(d); cerrar(); } catch (x) { er.textContent = traducirError(x); } finally { b.disabled = false; }
    });
    document.addEventListener('keydown', tecla, true); document.body.appendChild(velo); velo.querySelector('.modal-cuerpo :is(input, select, textarea):not(:disabled)')?.focus();
    return cerrar;
  }

  // ---------- Pantalla ----------
  function pantalla(cont, meta, def) {
    const ctx = montar(cont, { titulo: meta.titulo, icono: meta.icono, clase: `bk-movimientos bm-solo cx-rep pr-rep gn-pantalla av-pantalla ga-pantalla ${meta.clase || ''}`, grupo: meta.grupo });
    const D = window.DETALLE; let TT = {}, GR = [], vez = 0, listo = false;
    const p = { cont, ctx, sb: ctx.sb, f: { tab: '' }, hoy: fmt.hoy(), dia: (d) => (d ? fmt.fechaDia(d) : ''), puede: () => !!window.FIN.puedeEditarModulo?.(meta.modulo) };
    p.empresa = () => { const e = ctx.localidad(ctx.sel.loc); return e ? `${e.codigo} · ${e.nombre_comercial}` : ''; };
    p.org = () => ctx.organizaciones.find((o) => o.id === ctx.sel.org);
    const d = def(p), movil = () => window.matchMedia('(max-width: 900px)').matches;
    const cel = (c, v) => (v === '' || v == null ? '—' : typeof v !== 'number' ? esc(String(v)) : c.tipo === 'monto' ? fmt.monto(v) : c.tipo === 'pct' ? pct(v) : cant(v));
    function tablaHtml(t, filas, n0 = 0) {
      const cl = (c) => (c.tipo === 'texto' ? '' : 'num');
      return `<table class="av-tb ${t.clase || ''}"${t.anchos ? ' style="table-layout:fixed"' : ''}>${t.anchos ? `<colgroup>${t.anchos.map((a) => `<col style="width:${a}px">`).join('')}</colgroup>` : ''}<thead><tr>${t.cols.map((c) => `<th class="${cl(c)} avg-${c.g || 'n'}"${c.q ? ` title="${esc(c.q)}"` : ''}>${esc(c.t)}</th>`).join('')}</tr></thead>
        <tbody>${filas.map((r, i) => `<tr class="${r._t ? `ga-${r._t}` : ''} ${t.sel?.(r) ? 'actual' : ''}"${t.ir ? ` data-ir="${esc(String(t.ir(r)))}" tabindex="0"` : ''}${t.mide ? (t.det ? ' data-dt="0"' : '') : t.det ? D.attr(t.det(r)) : ''}>${t.cols.map((c) => { const v = c.v(r, n0 + i); return `<td class="${cl(c)}${typeof v === 'number' && v < 0 && !c.z ? ' gn-neg' : ''}${c.f ? ' fuerte' : ''}">${c.h ? c.h(r, v) : cel(c, v)}</td>`; }).join('')}</tr>`).join('') || `<tr><td colspan="${t.cols.length}" class="tk-vacio">${esc(t.vacio || 'No hay datos con esos filtros.')}</td></tr>`}</tbody>
        ${t.pie && t.filas.length ? `<tfoot><tr>${t.cols.map((c, i) => `<td class="${cl(c)}">${t.pie[i] === '' || t.pie[i] == null ? '' : cel(c, t.pie[i])}</td>`).join('')}</tr></tfoot>` : ''}</table>`;
    }
    // Cuántos renglones caben sin desplazarse: se mide el alto real de cada uno.
    function pintarTabla(id) {
      const el = ctx.pDet.querySelector(`[data-t="${id}"]`); if (!el) return; const t = TT[id] || (TT[id] = { pag: 0, ...d.tablas[id]() }), N = t.filas.length;
      el.innerHTML = `<div class="av-tw"></div><div class="av-pag"><span>${N && t.nota ? `100 a 100 de 1,000 · ${esc(t.nota)}` : '·'}</span>${N > 8 ? '<span style="flex:0 0 190px"></span>' : ''}</div>`;
      const w = el.querySelector('.av-tw'), alto = w.clientHeight, med = `${w.clientWidth}x${alto}`, z = w.getBoundingClientRect().width / (w.offsetWidth || 1) || 1, al = (e) => e.getBoundingClientRect().height / z;
      if (t.med !== med) {
        const ini = t.cortes?.[t.pag] || 0; t.med = med; t.cortes = [0]; t.anchos = null;
        if (movil()) for (let i = 12; i < N; i += 12) t.cortes.push(i);
        // Con miles de renglones se mide solo una muestra: las páginas quedan del mismo tamaño y, si una no cabe, se desplaza.
        else if (N > 1500) { const k = Math.ceil(N / 60); w.innerHTML = tablaHtml({ ...t, mide: true }, t.filas.filter((r, i) => i < 40 || i % k === 0)); t.anchos = [...w.querySelectorAll('thead tr:last-child th')].map((h) => h.getBoundingClientRect().width / z); const hs = [...w.querySelectorAll('tbody tr')].map(al).sort((a, b) => a - b), n = Math.max(1, Math.floor((alto - suma([...w.querySelectorAll('thead, tfoot')], al) - 3) / hs[Math.floor(hs.length * 0.9)])); for (let i = n; i < N; i += n) t.cortes.push(i); w.classList.add('av-larga'); }
        else if (N) { w.innerHTML = tablaHtml({ ...t, mide: true }, t.filas); t.anchos = [...w.querySelectorAll('thead tr:last-child th')].map((h) => h.getBoundingClientRect().width / z); const hs = [...w.querySelectorAll('tbody tr')].map(al), libre = alto - suma([...w.querySelectorAll('thead, tfoot')], al) - 3; let s = 0; hs.forEach((h, i) => { if (s + h > libre && i > t.cortes.at(-1)) { t.cortes.push(i); s = 0; } s += h; }); }
        t.pag = Math.max(0, t.cortes.filter((c) => c <= ini).length - 1);
      }
      const ps = t.cortes.length; t.pag = Math.min(t.pag, ps - 1); const i0 = t.cortes[t.pag], i1 = t.cortes[t.pag + 1] ?? N;
      w.innerHTML = tablaHtml(t, t.filas.slice(i0, i1), i0);
      const b = (a, i, x, dis) => `<button type="button" class="boton secundario-sm" data-av-ir="${id}" data-a="${a}" ${dis ? 'disabled' : ''} aria-label="${x}"><i class="ti ${i}" aria-hidden="true"></i></button>`;
      el.querySelector('.av-pag').innerHTML = `<span>${N ? `${i0 + 1} a ${i1} de ${N.toLocaleString('es-GT')}` : ''}${t.nota ? `${N ? ' · ' : ''}${esc(t.nota)}` : ''}</span>${ps > 1 ? `<span class="gn-pag-b">${b(0, 'ti-chevrons-left', 'Primera página', !t.pag)}${b(t.pag - 1, 'ti-chevron-left', 'Página anterior', !t.pag)}<em>${t.pag + 1} / ${ps}</em>${b(t.pag + 1, 'ti-chevron-right', 'Página siguiente', t.pag === ps - 1)}${b(ps - 1, 'ti-chevrons-right', 'Última página', t.pag === ps - 1)}</span>` : ''}`;
    }
    p.hueco = (id) => `<div class="av-t kc-caja" data-t="${id}"></div>`;
    p.graf = (fn, cl = '') => `<div class="av-g ${cl}" data-g="${GR.push(fn) - 1}"></div>`;
    p.caja = (t, cuerpo, extra = '') => `<section class="av-c"><header><h3>${esc(t)}</h3>${extra}</header>${cuerpo}</section>`;
    p.boton = (acc, icono, t, cl = 'secundario-sm', extra = '') => `<button type="button" class="boton ${cl}" data-accion="${acc}" ${extra}><i class="ti ${icono}" aria-hidden="true"></i> ${esc(t)}</button>`;
    const dibujar = () => ctx.pDet.querySelectorAll('[data-g]').forEach((e) => { const o = movil() ? { w: Math.max(270, e.clientWidth), h: 220 } : { w: Math.max(200, e.clientWidth), h: Math.max(90, e.clientHeight) }; e.innerHTML = GR[e.dataset.g](o); });
    const acomodar = () => { window.CUENTAS_XLSX.ajustarAlto(cont); dibujar(); ctx.pDet.querySelectorAll('[data-t]').forEach((e) => pintarTabla(e.dataset.t)); };
    const op = (xs, v) => xs.map(([k, t]) => `<option value="${esc(String(k))}" ${String(k) === String(v) ? 'selected' : ''}>${esc(t)}</option>`).join('');
    p.select = (n, t, xs) => `<label class="campo"><span>${esc(t)}</span><select name="${n}">${op(xs, p.f[n])}</select></label>`;
    p.fecha = (n, t, max) => `<label class="campo"><span>${esc(t)}</span><input type="date" name="${n}" value="${esc(p.f[n])}" ${max ? `max="${max}"` : ''}></label>`;
    p.pintarFiltros = () => ctx.filtros(d.filtros?.() || '', `${d.acciones?.() || ''}${d.hojas ? `<button type="button" class="boton secundario-sm" data-accion="pdf"><i class="ti ti-file-type-pdf" aria-hidden="true"></i> PDF</button> <button type="button" class="boton secundario-sm" data-accion="excel"><i class="ti ti-file-spreadsheet" aria-hidden="true"></i> Excel</button>` : ''}`);
    // conserva: no regresa las tablas a la primera página.
    p.pintar = (conserva) => {
      if (!listo) return; const pags = conserva ? Object.fromEntries(Object.entries(TT).map(([k, t]) => [k, t.pag])) : {}; TT = {}; GR = [];
      const tabs = (typeof d.tabs === 'function' ? d.tabs() : d.tabs) || []; if (tabs.length && !tabs.some((t) => t.id === p.f.tab)) p.f.tab = tabs[0].id;
      const ks = (d.kpis?.() || []).map(([i, t, v, s, det]) => `<div class="av-k"${D.attr(det)}><i class="ti ${i}" aria-hidden="true"></i><span><small>${esc(t)}</small><b>${esc(String(v))}</b><em>${esc(s || '')}</em></span></div>`).join('');
      ctx.pDet.innerHTML = `<div class="bm-form cx-form gn-form av-form">${ks ? `<div class="av-ks">${ks}</div>` : ''}${tabs.length ? `<div class="av-tabs">${pestanas(tabs, p.f.tab)}${d.modos?.() || ''}<span class="gn-nota">${esc(d.nota?.() || '')}</span></div>` : ''}<div class="gn-vista" data-tab="${p.f.tab}">${d.vista(p.f.tab)}</div></div>`;
      Object.entries(pags).forEach(([k, pag]) => { if (d.tablas[k]) TT[k] = { ...d.tablas[k](), pag, cortes: null }; });
      window.CUENTAS_XLSX.ajustarAlto(cont); dibujar(); ctx.pDet.querySelectorAll('[data-t]').forEach((e) => { const k = e.dataset.t, pag = pags[k]; if (TT[k]) TT[k].pag = 0; pintarTabla(k); if (pag && TT[k].cortes.length > 1) { TT[k].pag = Math.min(pag, TT[k].cortes.length - 1); pintarTabla(k); } }); d.despues?.();
    };
    p.repintarTabla = (id) => { delete TT[id]; pintarTabla(id); }; p.ajustarTabla = pintarTabla; p.dibujar = dibujar;
    p.cargar = async (conserva) => {
      const v = ++vez; if (!ctx.sel.loc) { ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', meta.icono); return; }
      if (!conserva) { listo = false; ctx.pDet.innerHTML = `<div class="tk-vacio">${esc(meta.espera || 'Cargando la información…')}</div>`; }
      try { await d.cargar(); if (v !== vez || !cont.isConnected) return; listo = true; p.pintar(conserva); }
      catch (e) { if (v !== vez) return; listo = false; const m = String(e?.message || ''); ctx.pDet.innerHTML = `<section class="panel"><p class="vacio">${esc(/schema cache|does not exist|Could not find/i.test(m) ? `Falta ejecutar en Supabase el script ${meta.script || '704 (gestión contable y administrativa avanzada)'}.` : traducirError(e))}</p></section>`; }
    };
    // Una acción que cambia datos: bloquea el botón, avisa el resultado y vuelve a leer.
    p.hacer = async (b, fn, bien) => { if (b) b.disabled = true; try { await fn(); if (bien) window.FIN.aviso(bien); await p.cargar(true); } catch (e) { window.FIN.aviso(traducirError(e)); } finally { if (b?.isConnected) b.disabled = false; } };
    p.formulario = formulario;

    // ---------- PDF y Excel ----------
    function exportar(formato) {
      if (!listo) return window.FIN.aviso('No hay información con esos parámetros'); const h0 = d.hojas(), tipo = { texto: 'texto', monto: 'monto', num: 'numero', pct: 'porcentaje' };
      const hs = h0.ids.map((id) => { const t = d.tablas[id](true, formato); return { t, hoja: (t.hoja || t.titulo).slice(0, 31), titulo: t.titulo, parametros: h0.parametros, columnas: t.cols.map((c) => ({ titulo: c.t, tipo: tipo[c.tipo], ancho: c.a || 16 })),
        filas: [...t.filas.map((r) => ({ tipo: r._t === 'grupo' ? 'grupo' : r._t === 'total' ? 'total' : r._t === 'subtotal' ? 'subtotal' : undefined, valores: t.cols.map((c) => { const v = c.x ? c.x(r) : c.v(r); return v == null ? '' : typeof v === 'number' ? r2(v) : v; }) })), ...(t.pie && t.filas.length ? [{ tipo: 'total', valores: t.pie.map((v) => (v == null ? '' : typeof v === 'number' ? r2(v) : v)) }] : [])] }; }).filter((h) => h.t.filas.length);
      if (!hs.length) return window.FIN.aviso('No hay información con esos parámetros');
      const marca = h0.grupo ? { orgId: null, locId: null, grupo: h0.grupo } : { orgId: ctx.sel.org, locId: ctx.sel.loc }, gs = h0.graficas || [];
      if (formato === 'PDF' && suma(hs, (h) => h.filas.length) > 12000) return window.FIN.aviso('Son más de 12,000 renglones: usa el Excel o elige un período más corto.');
      if (formato === 'EXCEL') { const [a, ...r] = hs.map((h) => ({ ...h, t: undefined, filas: [...cien(h.columnas, h.filas), ...(h.t.nota ? [{ valores: [h.t.nota, ...Array(h.columnas.length - 1).fill('')], tipo: 'nota', combinar: true }] : [])] })); if (gs.length) return Promise.all(gs.map((g) => window.GRAFICAS.png(g.svg.replace('<svg ', '<svg width="760" height="300" ')))).then((imagenes) => window.REPORTE_XLSX.generar({ ...a, ...marca, archivo: h0.archivo, hojas: [...r, { hoja: 'Gráficas', titulo: h0.titulo || a.titulo, parametros: h0.parametros, columnas: [{ titulo: 'Gráficas', tipo: 'texto', ancho: 60 }], filas: gs.map((g) => ({ valores: [g.t] })), imagenes }] })).catch((e) => window.FIN.aviso(traducirError(e)));
        return window.REPORTE_XLSX.generar({ ...a, ...marca, archivo: h0.archivo, hojas: r }); }
      const td = (v, c) => `<td class="${c.tipo === 'texto' ? '' : 'n'}">${v === '' ? '' : typeof v === 'number' ? (c.tipo === 'monto' ? fmt.monto(v) : c.tipo === 'porcentaje' ? pct(v) : cant(v)) : esc(String(v))}</td>`;
      const cuerpo = hs.map((h, i) => `<section class="hj${h.columnas.length > 9 ? ' an' : ''}"${i ? '' : ' style="break-before:auto"'}><h1>${esc(h.titulo)}</h1><h2>${esc(h.parametros.join(' · '))}</h2><table class="cx"><thead><tr>${h.columnas.map((c) => `<th class="${c.tipo === 'texto' ? '' : 'n'}">${esc(c.titulo)}</th>`).join('')}</tr></thead><tbody>${h.filas.map((r) => `<tr class="${r.tipo ? 't' : ''}">${h.columnas.map((c, j) => td(r.valores[j], c)).join('')}</tr>`).join('')}</tbody></table>${h.t.nota ? `<p class="nt">${esc(h.t.nota)}</p>` : ''}</section>`).join('');
      const tapa = h0.portada ? `<section class="tapa">${h0.portada}</section>` : '', final = gs.length ? `<section class="hj"><h3>Gráficas</h3><div class="gs">${gs.map((g) => `<div class="g"><b>${esc(g.t)}</b>${g.ley || ''}${g.svg}</div>`).join('')}</div></section>` : '';
      window.BANCOS.imprimir(h0.titulo || hs[0].titulo, `<style>.ks{display:grid;grid-template-columns:repeat(6,1fr);gap:8px;margin:10px 0}.ks div{background:#0b2440;color:#fff;border-radius:8px;padding:8px 10px}.ks small{display:block;font-size:9px;opacity:.85}.ks b{font-size:12px}.gs{display:grid;grid-template-columns:1fr 1fr;gap:10px}.g{border:1px solid #dbe2ec;border-radius:8px;padding:8px;font-size:11px;break-inside:avoid}.g svg{width:100%;height:auto}.g ul{margin:6px 0;padding-left:16px}.g li{margin:5px 0}.av-ley{float:right;font-size:9px}.av-ley span{margin-left:8px}.av-ley i{display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:3px}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}table.cx td,table.cx th{font-size:10px;padding:3px 5px}.an table.cx td,.an table.cx th{font-size:8px;padding:2px 3px}td.n,th.n{text-align:right}td.n{white-space:nowrap}tr.t td{font-weight:bold;background:#eaf0f7}.nt{font-style:italic;font-size:10px;color:#555}.hj{break-before:page}tr{break-inside:avoid}</style>${tapa}${tapa ? cuerpo.replace(' style="break-before:auto"', '') : cuerpo}${final}`, { ...marca, horizontal: true });
    }

    cont.addEventListener('change', (e) => {
      const c = ctx.cambioOrgLoc(e); if (c === 'org' || c === 'loc') { d.otraEmpresa?.(); p.pintarFiltros(); return p.cargar(); }
      if (e.target.closest('.bk-filtros') && e.target.name in p.f) { const v = e.target.type === 'checkbox' ? e.target.checked : e.target.value; if (!v && e.target.type === 'date') { e.target.value = p.f[e.target.name]; return; } p.f[e.target.name] = v; if (p.f.desde && p.f.hasta && p.f.desde > p.f.hasta) { if (e.target.name === 'desde') p.f.hasta = p.f.desde; else p.f.desde = p.f.hasta; } p.pintarFiltros(); return p.cargar(); }
      d.cambio?.(e);
    });
    cont.addEventListener('input', (e) => d.escribir?.(e));
    cont.addEventListener('click', (e) => {
      const tab = e.target.closest('[data-pestana]')?.dataset.pestana; if (tab) { p.f.tab = tab; if (d.cambiaTab?.(tab)) { p.pintarFiltros(); return p.cargar(); } return p.pintar(); }
      const b = e.target.closest('button');
      if (b?.dataset.avIr) { TT[b.dataset.avIr].pag = Number(b.dataset.a); return pintarTabla(b.dataset.avIr); }
      if (b?.dataset.accion === 'pdf') return exportar('PDF'); if (b?.dataset.accion === 'excel') return exportar('EXCEL');
      if (b?.dataset.accion) return d.clic?.(b.dataset.accion, b, e);
      const fila = e.target.closest('[data-ir]'); if (fila && !b) d.abrir?.(fila.dataset.ir);
    });
    cont.addEventListener('submit', (e) => { e.preventDefault(); d.enviar?.(e); });
    cont.addEventListener('keydown', (e) => { const r = e.target.matches?.('[data-ir]') && e.target; if (r && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); d.abrir?.(r.dataset.ir); } });
    let reloj = 0; const alCambiar = () => { if (!cont.isConnected || !cont.querySelector('.ga-pantalla, .av-form')) return removeEventListener('resize', alCambiar); clearTimeout(reloj); reloj = setTimeout(() => { if (listo && cont.isConnected) acomodar(); }, 200); };
    addEventListener('resize', alCambiar);
    (async () => { if (!(await ctx.cargarBase())) return; await d.entrar?.(); p.pintarFiltros(); await p.cargar(); await d.entro?.(); })();
    return p;
  }

  // Los reportes en Excel guardan el porcentaje como fracción (0.25 = 25 %); aquí las tablas lo llevan ya multiplicado por cien.
  const cien = (cols, filas) => (cols.some((c) => c.tipo === 'porcentaje') ? filas.map((f) => ({ ...f, valores: f.valores.map((v, i) => (cols[i]?.tipo === 'porcentaje' && typeof v === 'number' ? v / 100 : v)) })) : filas);
  // Una tabla de pantalla como contenido de un reporte (PDF, Excel, voz, WhatsApp y correo de los Reportes gerenciales).
  function reporte(t, o) {
    const tipo = { texto: 'texto', monto: 'monto', num: 'numero', pct: 'porcentaje' }, columnas = t.cols.map((c) => ({ titulo: c.t, tipo: tipo[c.tipo], ancho: c.a || 16 })), val = (v) => (v == null ? '' : typeof v === 'number' ? r2(v) : v), pies = t.pie ? (Array.isArray(t.pie[0]) ? t.pie : [t.pie]) : [];
    return { titulo: t.titulo, hoja: (t.hoja || t.titulo).slice(0, 31), columnas, n: t.filas.length, ...o, filas: cien(columnas, [...t.filas.map((r) => ({ tipo: ['grupo', 'subtotal', 'total'].includes(r._t) ? r._t : undefined, valores: t.cols.map((c, i) => val(c.x ? c.x(r) : c.v(r, i))) })), ...(t.filas.length ? pies.map((p) => ({ tipo: 'total', valores: p.map(val) })) : []), ...(t.nota ? [{ tipo: 'nota', combinar: true, valores: [t.nota, ...Array(columnas.length - 1).fill('')] }] : [])]) };
  }
  // Guarda por un minuto la última lectura, para no repetirla cuando se generan varios reportes de lo mismo.
  function memoria() { const m = new Map(); return (k, leer) => { const x = m.get(k); if (x && Date.now() - x.h < 6e4) return x.p; const p = leer(); m.clear(); m.set(k, { h: Date.now(), p }); p.catch(() => m.delete(k)); return p; }; }

  const tab = (id, texto, icono) => ({ id, texto, icono });
  window.GESTION = { pantalla, formulario, reporte, memoria, cien, columnas, lineas, leyenda, chip, nombre, tab, ok, r2, suma, cant, pct, div, Q, corto, nDia, fDia, C, MES: ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'] };
})();
