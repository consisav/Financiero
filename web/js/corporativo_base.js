// Integración corporativa (scripts 707 y 709): lo que comparten sus reportes.
//   · El alcance: toda la corporación, una o varias empresas, o por sucursal (se pueden guardar conjuntos).
//   · La «unidad» de cada valor: la empresa (id positivo) o la sucursal (id negativo). En el alcance por sucursal, el id positivo es lo de esa empresa que no indica sucursal.
//   · La integración de los catálogos: cada empresa tiene el suyo, así que las cuentas se juntan por clase
//     (activo, pasivo, patrimonio, ingresos…), por código dentro de la organización y por nombre entre organizaciones.
//   · Las columnas (integrado, por organización o por empresa), el detalle de cada valor y las gráficas.
(function () {
  const { esc } = window.UI, G = window.GESTION, { fmt } = window.BANCOS, { r2, suma, Q, C } = G;
  const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9Ñ]+/g, ' ').trim();

  // ---------- Clases de cuenta: [nombre, signo de su naturaleza] ----------
  const CL = { A: ['ACTIVO', 1], P: ['PASIVO', -1], T: ['PATRIMONIO', -1], I: ['INGRESOS', -1], C: ['COSTOS', 1], G: ['GASTOS', 1], OI: ['OTROS INGRESOS Y PRODUCTOS FINANCIEROS', -1], OG: ['OTROS GASTOS Y GASTOS FINANCIEROS', 1], O: ['CUENTAS AJENAS, DE ORDEN Y DE CUADRE', -1] };
  const ORDEN = Object.keys(CL), BAL = ['A', 'P', 'T'], RES = ORDEN.slice(3);
  function regla(n) {
    if (/\bORDEN\b|CONTINGENCIA|REGULADORA|REGULATORIA|CUENTA AJENA|CUADRE|PRUEBA/.test(n)) return 'O';
    if (/PASIVO|ACREEDOR/.test(n)) return 'P'; if (/ACTIVO/.test(n)) return 'A'; if (/CAPITAL|PATRIMONIO|RESERVA/.test(n)) return 'T';
    if (/^OTROS (INGRESOS|PRODUCTOS)/.test(n)) return 'OI'; if (/COSTO/.test(n)) return /GASTO/.test(n) ? 'G' : 'C';
    if (/GASTO|EGRESO/.test(n)) return /OTRO|FINANCIER/.test(n) ? 'OG' : 'G'; if (/INGRESO|VENTA|PRODUCTO/.test(n)) return /OTRO|FINANCIER/.test(n) ? 'OI' : 'I';
    return null;
  }
  const claseDe = (nombre, tipo) => regla(norm(nombre)) || regla(norm(tipo)) || 'O';

  // Los grupos del balance se llaman distinto en cada catálogo (circulante, corriente, corto plazo…): se juntan en dos. El resto, por nombre sin distinguir plurales.
  const GRUPO = { A: 'ACTIVO', P: 'PASIVO' }, DEL_GRUPO = /^(?:(?:ACTIVOS?|PASIVOS?|OBLIGACIONES|DEUDAS?) )?(?:A )?(?:(NO CORRIENTES?|FIJOS?|LARGO PLAZO)|(CORRIENTES?|CIRCULANTES?|CORTO PLAZO))$/;
  const llave = (n) => n.replace(/([A-ZÑ]{3,})S(?= |$)/g, '$1');

  // ---------- Integración ----------
  // agregar(D, k): suma la lectura D de corp_saldos en el conjunto k. Cada nodo guarda v[k]: Map(empresa → [inicial, debe, haber, debe y haber de cierre, traslados]).
  // completa(organización): si están incluidas todas sus empresas; sin eso no se aplican sus eliminaciones manuales.
  function integrar(orgDe, completa = () => true) {
    const cuentas = new Map(), nodos = new Map(), canon = new Map(), memo = new Map(), locDe = new Map(), I = { nodos, cuentas, conjuntos: [] };
    const nuevo = (k, cod, nom, niv, pad, cl) => { const n = { k, cod, nom, niv, pad, cl, nat: CL[cl][1], hijos: [], ids: new Set(), v: [], o: [], m: [], orden: [] }; nodos.set(k, n); if (pad) pad.hijos.push(n); return n; };
    const clase = (cl) => nodos.get(cl) || nuevo(cl, '', CL[cl][0], 1, null, cl);
    function hijo(pad, c, org) {
      const k1 = `${org}|${pad.k}|${c[1]}`; let n = canon.get(k1); if (n) return n;
      const nm = norm(c[2]), g = pad.niv === 1 && GRUPO[pad.cl] && DEL_GRUPO.exec(nm), t = g ? `${GRUPO[pad.cl]} ${g[1] ? 'NO CORRIENTE' : 'CORRIENTE'}` : String(c[2] || '').trim(), k = `${pad.k}>${g ? t : llave(nm) || c[1]}`; n = nodos.get(k); if (!n) { n = nuevo(k, c[1], t, pad.niv + 1, pad, pad.cl); n.pos = g ? (g[1] ? 1 : 0) : 2; } canon.set(k1, n); return n;
    }
    function resolver(id, org, i = 0) {
      if (memo.has(id)) return memo.get(id); const c = cuentas.get(id); let r;
      const may = c[3] && i < 15 ? cuentas.get(c[3]) : null;
      if (!may) { const cl = claseDe(c[2], c[5]), n = norm(c[2]), b = clase(cl); r = cl === 'O' || /CORRIENTE|REGULARIZ|ACREEDOR|CARGAS/.test(n) ? { n: hijo(b, c, org) } : { n: b, raiz: n }; }
      else { const p = resolver(c[3], org, i + 1), n = norm(c[2]); let b = p.n;
        if (p.raiz && b.cl === 'P' && /PATRIMONIO|CAPITAL/.test(p.raiz) && /CAPITAL|PATRIMONIO|RESERVA|UTILIDAD|RESULTADO/.test(n)) b = clase('T');
        if (p.raiz && b.cl === 'G' && /COSTO|EGRESO/.test(p.raiz) && /COSTO/.test(n) && !/GASTO/.test(n)) b = clase('C');
        r = { n: hijo(b, c, org) }; }
      memo.set(id, r); return r;
    }
    const hoja = (id, l) => { const org = orgDe(l), r = resolver(id, org); return r.raiz ? hijo(r.n, cuentas.get(id), org) : r.n; };
    const mas = (n, cual, k, l, xs) => { const m = n[cual][k] || (n[cual][k] = new Map()); let a = m.get(l); if (!a) m.set(l, (a = xs.map(() => 0))); xs.forEach((x, i) => { a[i] += x; }); };
    const sube = (n, k, l, xs) => { mas(n, 'o', k, l, xs); for (let q = n; q; q = q.pad) mas(q, 'v', k, l, xs); };
    I.agregar = (D, k = 0) => {
      D.cuentas.forEach((c) => { if (!cuentas.has(c[0])) cuentas.set(c[0], c); }); I.conjuntos[k] = D;
      D.saldos.forEach(([l, c, ...xs]) => { const n = hoja(c, l); n.ids.add(c); locDe.set(c, emp(l)); sube(n, k, l, xs); });
      (D.mes || []).forEach(([l, c, mes, d, h, neto]) => { for (let q = hoja(c, l); q; q = q.pad) mas(q, 'm', k, `${l}|${mes}`, [d, h, neto]); });
      return I;
    };
    // Eliminaciones entre empresas (Consolidación de empresas y Cuentas intercompañía): van en la «empresa» 0.
    I.eliminar = (D, k = 0) => {
      const porCod = (org, cod) => { for (const [id, c] of cuentas) if (c[1] === cod && orgDe(locDe.get(id)) === org) return hoja(id, locDe.get(id)); return null; };
      const deLoc = (l, cod) => { let s = 0, n = null; for (const [id, c] of cuentas) if (c[1] === cod && locDe.get(id) === l) n = hoja(id, l); if (n) { const a = n.v[k]?.get(l); if (a) s = a[0] + a[1] - a[2]; } return { n, s }; };
      const out = [], poner = (d, deb, hab, v, tipo) => { if (!deb || !hab || !(v > 0)) return; sube(deb, k, 0, [0, v, 0, 0, 0, 0]); sube(hab, k, 0, [0, 0, v, 0, 0, 0]); out.push({ d, deb, hab, v, tipo }); };
      (D.pares || []).forEach((x) => { const a = deLoc(x.la, x.ca), b = deLoc(x.lb, x.cb); if (a.s * b.s < 0) { const v = r2(Math.min(Math.abs(a.s), Math.abs(b.s))); poner(x.d || 'Cuentas entre compañías', a.s < 0 ? a.n : b.n, a.s < 0 ? b.n : a.n, v, 'Automática'); } });
      // Las manuales son de toda la organización y no dicen de qué empresas: solo van si están todas incluidas.
      const man = D.elim || [], van = man.filter((x) => completa(x.o)); I.omitidas = man.length - van.length;
      van.forEach((x) => poner(x.d, porCod(x.o, x.deb), porCod(x.o, x.hab), Number(x.v), 'Manual'));
      return (I.eliminaciones = out);
    };
    I.clase = (cl) => nodos.get(cl) || { k: cl, cod: '', nom: CL[cl][0], niv: 1, cl, nat: CL[cl][1], hijos: [], ids: new Set(), v: [], o: [], m: [] };
    // Los nodos de una clase en orden, hasta el nivel pedido.
    I.bajar = (n, niv, fn) => { if (n.niv > niv) return; fn(n); if (n.hijos.length) [...n.hijos].sort((a, b) => a.pos - b.pos || (a.cod < b.cod ? -1 : a.cod > b.cod ? 1 : 0) || a.nom.localeCompare(b.nom)).forEach((h) => I.bajar(h, niv, fn)); };
    I.lista = (niv = 99) => { const xs = []; ORDEN.forEach((cl) => I.bajar(I.clase(cl), niv, (n) => xs.push(n))); return xs; };
    I.idsDe = (n, u) => { const l = u == null ? null : emp(u), xs = []; const ir = (q) => { q.ids.forEach((id) => { if (l == null || locDe.get(id) === l) xs.push(id); }); q.hijos.forEach(ir); }; ir(n); return xs; };
    I.nodoDe = (id, l) => (cuentas.has(id) ? hoja(id, l) : null);
    I.total = (n, fn, k = 0) => { let t = 0; n.v[k]?.forEach((a) => { t += fn(a); }); return t; };
    I.locs = (k = 0) => new Set(I.conjuntos[k].saldos.map((s) => s[0]));
    return I;
  }
  // Medidas de un renglón: saldo final, saldo inicial, movimiento y resultado (sin la partida de cierre).
  const M = { fin: (a) => a[0] + a[1] - a[2], ini: (a) => a[0], mov: (a) => a[1] - a[2], res: (a) => (a[1] - a[3]) - (a[2] - a[4]), cie: (a) => a[3] - a[4], dist: (a) => a[5], debe: (a) => a[1], haber: (a) => a[2] };

  // ---------- Alcance (el mismo en todas las pantallas del grupo): CORP, toda la corporación; EMP, una o varias empresas; SUC, por sucursal ----------
  const LLAVE = 'fin-corporativo'; let tipo = 'CORP', SUCS = null; const sel = { EMP: null, SUC: null }, porId = new Map();
  try { const g = JSON.parse(localStorage.getItem(LLAVE) || 'null'), pon = (k, xs) => { if (Array.isArray(xs) && xs.length) sel[k] = new Set(xs.map(Number)); }; if (Array.isArray(g)) { pon('EMP', g); if (sel.EMP) tipo = 'EMP'; } else if (g) { pon('EMP', g.EMP); pon('SUC', g.SUC); if (g.tipo === 'SUC' || (g.tipo === 'EMP' && sel.EMP)) tipo = g.tipo; } } catch { /* sin memoria del navegador */ }
  const usar = (t, ids) => { tipo = t; if (ids) sel[t] = new Set(ids); try { localStorage.setItem(LLAVE, JSON.stringify({ tipo, EMP: sel.EMP && [...sel.EMP], SUC: sel.SUC && [...sel.SUC] })); } catch { /* sin memoria del navegador */ } };
  const corporacion = () => usar('CORP'), porSuc = () => tipo === 'SUC', emp = (u) => (u < 0 ? porId.get(u)?.emp : u), conSuc = (l) => (SUCS || []).some((s) => s.emp === l);
  // Las sucursales se leen una vez. Devuelve si faltaban (los filtros se vuelven a pintar con sus nombres).
  async function preparar(sb) {
    if (SUCS) return false; const xs = []; for (let i = 0; ; i += 1000) { const { data, error } = await sb.from('sucursales').select('id, localidad_id, organizacion_id, numero, codigo, nombre').order('id').range(i, i + 999); if (error) throw error; xs.push(...data); if (data.length < 1000) break; }
    SUCS = xs.sort((a, b) => a.localidad_id - b.localidad_id || a.numero - b.numero).map((s) => ({ id: -s.id, emp: s.localidad_id, organizacion_id: s.organizacion_id, codigo: s.codigo, nombre_comercial: s.nombre })); SUCS.forEach((s) => porId.set(s.id, s)); return true;
  }
  const deEmpresa = (l) => [...(SUCS || []).filter((s) => s.emp === l.id), l]; // sus sucursales y lo que no indica sucursal
  function unidades(ctx) {
    if (tipo === 'CORP') return ctx.localidades;
    if (tipo === 'EMP') { const xs = ctx.localidades.filter((l) => sel.EMP.has(l.id)); return xs.length ? xs : ctx.localidades; }
    const todas = ctx.localidades.flatMap(deEmpresa), xs = sel.SUC ? todas.filter((u) => sel.SUC.has(u.id)) : []; if (xs.length) return xs;
    const con = todas.filter((u) => conSuc(emp(u.id))); return con.length ? con : ctx.localidades;
  }
  function elegidas(ctx) { if (!porSuc()) return unidades(ctx); const s = new Set(unidades(ctx).map((u) => emp(u.id))); return ctx.localidades.filter((l) => s.has(l.id)); }
  const completa = (ctx) => { const s = new Set(elegidas(ctx).map((l) => l.id)), faltan = new Set(ctx.localidades.filter((l) => !s.has(l.id)).map((l) => l.organizacion_id)); return (o) => !faltan.has(o); };
  // Cuántas empresas o sucursales son: «Sin sucursal asignada» es un renglón, no una sucursal.
  const cuantas = (ids) => { const xs = [...ids]; return porSuc() ? xs.filter((u) => u < 0 || !conSuc(u)).length : xs.length; };
  const nomEmp = (ctx, id) => { const l = ctx.localidad(id); return l ? `${l.codigo} ${l.nombre_comercial}` : `Empresa ${id}`; };
  const nomLoc = (ctx, id) => { if (!id) return 'Eliminaciones'; if (id < 0) { const s = porId.get(id); return s ? `${s.codigo} ${s.nombre_comercial}` : `Sucursal ${-id}`; } return `${nomEmp(ctx, id)}${porSuc() && conSuc(id) ? ' · Sin sucursal asignada' : ''}`; };
  const nomOrg = (ctx, id) => { const o = ctx.organizaciones.find((x) => x.id === id); return o ? `${o.codigo} ${o.nombre}` : `Organización ${id}`; };
  const orgDe = (ctx) => { const m = new Map(ctx.localidades.map((l) => [l.id, l.organizacion_id])); return (l) => m.get(emp(l)); };
  // El grupo de una unidad: la organización de la empresa o, por sucursal, la empresa de la sucursal.
  const grupoDe = (ctx) => (porSuc() ? emp : orgDe(ctx)), nomGrupo = (ctx, id) => (porSuc() ? nomEmp(ctx, id) : nomOrg(ctx, id));
  // Por sucursal, los rótulos cambian: empresa → sucursal y organización → empresa.
  const rot = (t) => (!porSuc() || typeof t !== 'string' ? t : t.replace(/\b([Ee])mpresa(s?)\b/g, (m, e, s) => `${e === 'E' ? 'S' : 's'}ucursal${s ? 'es' : ''}`).replace(/\b([Oo])rganizaci(?:ones|ón)/g, (m, o) => `${o === 'O' ? 'E' : 'e'}mpresa${m.endsWith('es') ? 's' : ''}`));
  const alcance = (ctx) => {
    const xs = unidades(ctx), or = orgDe(ctx), gr = grupoDe(ctx), os = new Set(xs.map((u) => gr(u.id))), orgs = new Set(xs.map((u) => or(u.id))), una = orgs.size === 1 ? [...orgs][0] : null, n = cuantas(xs.map((u) => u.id)), N = ctx.localidades.length, nombres = () => xs.map((u) => nomLoc(ctx, u.id)).join(', ');
    if (porSuc()) return { n, os: os.size, una, corto: xs.length === 1 ? xs[0].codigo : String(n), detalle: `Integración de ${n} ${n === 1 ? 'sucursal' : 'sucursales'}`, texto: xs.length <= 2 ? `Por sucursal: ${nombres()}` : `${n} ${n === 1 ? 'sucursal' : 'sucursales'} de ${os.size} ${os.size === 1 ? 'empresa' : 'empresas'}` };
    const compl = una && n === ctx.localidades.filter((l) => l.organizacion_id === una).length;
    return { n, os: os.size, una, corto: n === 1 ? xs[0].codigo : `${n} de ${N}`, detalle: `Integración de ${n} ${n === 1 ? 'empresa' : 'empresas'}`, texto: tipo === 'CORP' || n === N ? `Toda la corporación (${N} ${N === 1 ? 'empresa' : 'empresas'})` : n <= 3 ? `Empresas: ${nombres()}` : compl ? `Todas las empresas de ${nomOrg(ctx, una)} (${n})` : `${n} empresas de ${os.size} ${os.size === 1 ? 'organización' : 'organizaciones'}` };
  };
  const TIPOS = [['CORP', 'ti-buildings', 'Corporación', 'Toda la corporación', 'Todas las empresas a las que tienes acceso, integradas.'], ['EMP', 'ti-building', 'Empresas', 'Una o varias empresas', 'Una empresa, las de una organización o el conjunto que elijas.'], ['SUC', 'ti-map-pin', 'Sucursales', 'Por sucursal', 'Cada sucursal por separado, de una o de varias empresas.']];
  // Los tres alcances en la barra de la pantalla; el que está en uso dice cuánto abarca.
  const segmento = (ctx) => { const a = alcance(ctx); return `<span class="ic-alc" role="group" aria-label="Alcance del reporte">${TIPOS.map(([k, i, t]) => `<button type="button" class="${k === tipo ? 'activo' : ''}" data-accion="alcance" data-v="${k}" aria-pressed="${k === tipo}"><i class="ti ${i}" aria-hidden="true"></i> <span>${t}</span>${k === tipo ? ` <b>${esc(k === 'CORP' ? String(a.n) : a.corto)}</b>` : ''}${k === 'CORP' ? '' : '<i class="ti ti-chevron-down" aria-hidden="true"></i>'}</button>`).join('')}</span>`; };

  // Ventana del alcance: los tres modos, con búsqueda (admite varios códigos: «1-01, 3-01») y conjuntos guardados.
  async function elegir(ctx, listo, abrirEn = tipo) {
    try { await preparar(ctx.sb); } catch (e) { return window.FIN.aviso(window.UI.traducirError(e)); }
    const v = document.createElement('div'), foco = document.activeElement, abiertas = new Set(), marcas = { EMP: new Set(tipo === 'EMP' ? unidades(ctx).map((u) => u.id) : sel.EMP || []), SUC: new Set(tipo === 'SUC' ? unidades(ctx).map((u) => u.id) : sel.SUC || ctx.localidades.filter((l) => conSuc(l.id)).flatMap(deEmpresa).map((u) => u.id)) }; let t = abrirEn, conj = [], buscar = '';
    const deOrg = (fn) => ctx.organizaciones.map((o) => ({ k: `o${o.id}`, t: `${o.codigo} · ${o.nombre}`, xs: ctx.localidades.filter((l) => l.organizacion_id === o.id && fn(l)).map((l) => ({ id: l.id, c: l.codigo, t: `${l.codigo} · ${l.nombre_comercial}` })) })).filter((g) => g.xs.length);
    const GRUPOS = { EMP: deOrg(() => true), SUC: [...ctx.localidades.filter((l) => conSuc(l.id)).map((l) => ({ k: `l${l.id}`, t: `${l.codigo} · ${l.nombre_comercial}`, suc: 1, xs: deEmpresa(l).map((u) => ({ id: u.id, c: u.codigo, t: u.id < 0 ? `${u.codigo} · ${u.nombre_comercial}` : 'Sin sucursal asignada' })) })), ...deOrg((l) => !conSuc(l.id)).map((g) => ({ ...g, sin: 1 }))] };
    GRUPOS.SUC.filter((g) => g.suc).slice(0, 4).forEach((g) => abiertas.add(g.k));
    v.className = 'modal-velo ga-velo'; v.innerHTML = `<form class="modal ancho ic-sel" role="dialog" aria-modal="true" aria-label="Alcance del reporte"><header class="modal-cab"><h2><i class="ti ti-buildings" aria-hidden="true"></i> Alcance del reporte</h2><button type="button" class="icono-boton" data-cerrar aria-label="Cerrar"><i class="ti ti-x" aria-hidden="true"></i></button></header>
      <div class="ic-modos" role="radiogroup" aria-label="Alcance del reporte">${TIPOS.map(([k, i, , n, d]) => `<button type="button" role="radio" data-modo="${k}"><i class="ti ${i}" aria-hidden="true"></i><span><b>${n}</b><small>${d}</small></span></button>`).join('')}</div>
      <div class="ic-sel-b"><label class="ic-busca"><i class="ti ti-search" aria-hidden="true"></i><input type="search" placeholder="Código o nombre; varios separados por coma" aria-label="Buscar por código o nombre; varios separados por coma"></label><button type="button" class="boton secundario-sm" data-hallado hidden><i class="ti ti-checks" aria-hidden="true"></i> Marcar lo encontrado</button><button type="button" class="boton secundario-sm" data-t="1">Todas</button><button type="button" class="boton secundario-sm" data-t="0">Ninguna</button><span class="ic-conj"></span></div>
      <div class="ic-orgs"></div><p class="modal-error" role="alert"></p>
      <footer class="modal-pie ic-pie"><span class="ic-guardar"><input type="text" maxlength="80" placeholder="Nombre del conjunto" aria-label="Nombre del conjunto"><button type="button" class="boton secundario-sm" data-guardar><i class="ti ti-bookmark-plus" aria-hidden="true"></i> Guardar conjunto</button></span><b class="ic-n"></b><button type="button" class="boton secundario-sm" data-cerrar>Cancelar</button><button type="submit" class="boton primario-sm"><i class="ti ti-check" aria-hidden="true"></i> Aplicar</button></footer></form>`;
    const $ = (s) => v.querySelector(s), err = (x) => { $('.modal-error').textContent = x || ''; }, marca = () => marcas[t], todos = () => GRUPOS[t].flatMap((g) => g.xs);
    // Un término que es un código completo toma solo ese; si no, el inicio del código o de una palabra del nombre.
    function halla() {
      const ts = buscar.split(/[,;]| y /i).map(norm).filter(Boolean); if (!ts.length) return null; const cods = new Set(todos().map((x) => norm(x.c)));
      return (x, g) => ts.some((b) => (cods.has(b) ? norm(x.c) === b : norm(x.c).startsWith(b) || ` ${norm(x.t)}`.includes(` ${b}`) || (!/^[\d ]+$/.test(b) && ` ${norm(g.t)}`.includes(` ${b}`))));
    }
    const visibles = () => { const h = halla(); return GRUPOS[t].map((g) => ({ g, vis: h ? g.xs.filter((x) => h(x, g)) : g.xs })).filter((x) => x.vis.length); };
    const pinta = () => {
      v.querySelectorAll('[data-modo]').forEach((b) => { b.classList.toggle('activo', b.dataset.modo === t); b.setAttribute('aria-checked', b.dataset.modo === t); }); const corp = t === 'CORP'; $('.ic-sel-b').hidden = corp; $('.ic-guardar').hidden = corp; $('[data-hallado]').hidden = !buscar.trim();
      if (corp) { $('.ic-n').textContent = `${ctx.localidades.length} empresas`; $('.ic-orgs').innerHTML = `<div class="ic-todo">${GRUPOS.EMP.map((g) => `<span><b>${esc(g.t)}</b><small>${g.xs.length} ${g.xs.length === 1 ? 'empresa' : 'empresas'}</small></span>`).join('')}</div>`; return; }
      const suc = t === 'SUC', m = marca(), xs = todos(), n = suc ? cuantas(xs.filter((x) => m.has(x.id)).map((x) => x.id)) : xs.filter((x) => m.has(x.id)).length; $('.ic-n').textContent = suc ? `${n} ${n === 1 ? 'sucursal marcada' : 'sucursales marcadas'}` : `${n} de ${xs.length} empresas`;
      const aviso = suc && !(SUCS || []).length ? '<p class="ic-nota"><i class="ti ti-info-circle" aria-hidden="true"></i> Ninguna empresa tiene sucursales registradas. Se registran en Catálogos › Organizaciones.</p>' : '';
      $('.ic-orgs').innerHTML = aviso + (visibles().map(({ g, vis }) => { const k = g.xs.filter((x) => m.has(x.id)).length, ab = buscar.trim() ? true : abiertas.has(g.k);
        return `<section class="ic-org ${k ? 'con' : ''} ${ab ? 'abierta' : ''}"><header><label><input type="checkbox" data-org="${g.k}" ${k === g.xs.length ? 'checked' : ''} ${k && k < g.xs.length ? 'data-medio' : ''}><span><b>${esc(g.t)}</b><small>${g.suc ? `${k} de ${g.xs.length} marcadas` : `${k} de ${g.xs.length} ${g.xs.length === 1 ? 'empresa' : 'empresas'}${g.sin ? ' sin sucursales registradas' : ''}`}</small></span></label><button type="button" class="icono-boton" data-abrir="${g.k}" aria-expanded="${ab}" aria-label="Ver el detalle de ${esc(g.t)}"><i class="ti ti-chevron-${ab ? 'up' : 'down'}" aria-hidden="true"></i></button></header>
          ${ab ? `<div class="ic-emps">${vis.map((x) => `<label><input type="checkbox" data-loc="${x.id}" ${m.has(x.id) ? 'checked' : ''}><span>${esc(x.t)}</span></label>`).join('')}</div>` : ''}</section>`; }).join('') || '<p class="tk-vacio">Nada coincide con la búsqueda.</p>');
      v.querySelectorAll('[data-medio]').forEach((x) => { x.indeterminate = true; }); pintaConj();
    };
    const esSuc = (c) => c.localidades.some((l) => Number(l) < 0);
    const pintaConj = () => { $('.ic-conj').innerHTML = conj.filter((c) => esSuc(c) === (t === 'SUC')).map((c) => `<span class="ic-c"><button type="button" data-conj="${c.id}" title="Usar este conjunto">${esc(c.nombre)} <small>${c.localidades.length}</small></button><button type="button" data-borrar="${c.id}" aria-label="Quitar el conjunto ${esc(c.nombre)}"><i class="ti ti-x" aria-hidden="true"></i></button></span>`).join(''); };
    const leer = async () => { const { data } = await ctx.sb.from('corporativo_conjuntos').select('id, nombre, localidades').order('nombre'); conj = data || []; if (v.isConnected) pintaConj(); };
    const marcarHallado = () => { visibles().forEach(({ vis }) => vis.forEach((x) => marca().add(x.id))); buscar = ''; $('.ic-busca input').value = ''; err(); pinta(); };
    const cerrar = () => { v.remove(); document.removeEventListener('keydown', tecla, true); if (foco?.isConnected) foco.focus(); }, tecla = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cerrar(); } };
    v.addEventListener('input', (e) => { if (e.target.type === 'search') { buscar = e.target.value; pinta(); } });
    v.addEventListener('change', (e) => { const x = e.target, o = x.dataset.org, l = Number(x.dataset.loc), m = marca(); if (o) GRUPOS[t].find((g) => g.k === o).xs.forEach((y) => (x.checked ? m.add(y.id) : m.delete(y.id))); else if (l) { if (x.checked) m.add(l); else m.delete(l); } else return; err(); const sc = $('.ic-orgs').scrollTop; pinta(); $('.ic-orgs').scrollTop = sc; v.querySelector(o ? `[data-org="${o}"]` : `[data-loc="${l}"]`)?.focus(); });
    v.addEventListener('click', async (e) => {
      const b = e.target.closest('button'); if (!b) return; if (b.dataset.cerrar != null) return cerrar();
      if (b.dataset.modo) { t = b.dataset.modo; buscar = ''; $('.ic-busca input').value = ''; err(); return pinta(); }
      if (b.dataset.hallado != null) return marcarHallado();
      if (b.dataset.t) { marca().clear(); if (b.dataset.t === '1') todos().forEach((x) => marca().add(x.id)); return pinta(); }
      if (b.dataset.abrir) { const o = b.dataset.abrir; if (abiertas.has(o)) abiertas.delete(o); else abiertas.add(o); return pinta(); }
      if (b.dataset.conj) { const c = conj.find((x) => x.id === Number(b.dataset.conj)), hay = new Set(todos().map((x) => x.id)); marca().clear(); c.localidades.forEach((l) => { if (hay.has(Number(l))) marca().add(Number(l)); }); return pinta(); }
      if (b.dataset.borrar) { const { error } = await ctx.sb.from('corporativo_conjuntos').delete().eq('id', Number(b.dataset.borrar)); if (error) return err(window.UI.traducirError(error)); return leer(); }
      if (b.dataset.guardar != null) { const i = $('.ic-guardar input'), n = i.value.trim(), m = [...marca()]; if (!n) { i.focus(); return err('Escribe el nombre del conjunto.'); } if (!m.length) return err(t === 'SUC' ? 'Marca al menos una sucursal.' : 'Marca al menos una empresa.'); const ya = conj.find((c) => norm(c.nombre) === norm(n)), q = ctx.sb.from('corporativo_conjuntos'), { error } = ya ? await q.update({ localidades: m }).eq('id', ya.id) : await q.insert({ nombre: n, localidades: m }); if (error) return err(window.UI.traducirError(error)); i.value = ''; err(); window.FIN.aviso('Conjunto guardado'); return leer(); }
    });
    v.addEventListener('submit', (e) => { e.preventDefault(); if (document.activeElement === $('.ic-guardar input')) return $('[data-guardar]').click(); if (document.activeElement === $('.ic-busca input') && buscar.trim()) return marcarHallado(); const xs = t === 'CORP' ? null : todos().map((x) => x.id).filter((id) => marca().has(id)); if (xs && !xs.length) return err(t === 'SUC' ? 'Marca al menos una sucursal.' : 'Marca al menos una empresa.'); usar(t, xs); cerrar(); listo(); });
    document.addEventListener('keydown', tecla, true); document.body.appendChild(v); pinta(); (v.querySelector(t === 'CORP' ? '[data-modo="CORP"]' : '.ic-busca input')).focus(); leer();
  }

  // ---------- Lecturas: se guardan tres minutos para no repetirlas al cambiar de reporte ----------
  const guardadas = new Map();
  async function rpc(sb, fn, args) {
    const k = `${fn}|${JSON.stringify(args)}`, x = guardadas.get(k); if (x && Date.now() - x.h < 18e4) return x.p;
    const p = sb.rpc(fn, args).then(({ data, error }) => { if (error) throw error; return data; }); guardadas.set(k, { h: Date.now(), p }); p.catch(() => guardadas.delete(k));
    while (guardadas.size > 10) guardadas.delete(guardadas.keys().next().value); return p;
  }
  const locs = (ctx) => elegidas(ctx).map((l) => l.id).sort((a, b) => a - b);
  const args = (ctx) => ({ p_locs: locs(ctx), ...(porSuc() ? { p_unidades: unidades(ctx).map((u) => u.id).sort((a, b) => a - b) } : {}) });
  // Junta las páginas de un libro hasta el tope de renglones.
  async function paginas(sb, fn, args, campo, tope = 60000) { const a = await rpc(sb, fn, { ...args, p_salto: 0, p_limite: 10000 }), out = { ...a, [campo]: [...a[campo]] }, extra = []; for (let s = 10000; s < Math.min(a.total, tope); s += 10000) extra.push(s);
    for (const s of extra) { const b = await rpc(sb, fn, { ...args, p_salto: s, p_limite: 10000 }); out[campo].push(...b[campo]); ['partidas', 'cuentas'].forEach((c) => { if (Array.isArray(b[c])) out[c] = [...out[c], ...b[c]]; }); } out.corto = a.total > tope;
    // Por sucursal, una partida con líneas de varias sucursales aparece en cada una con lo suyo.
    if (fn === 'corp_diario' && args.p_unidades) { const ps = new Map(out.partidas.map((x) => [x[0], x])), q = new Map(); out.lineas = out.lineas.map(([id, c, d, h, t, u]) => { const k = `${id}~${u}`; if (!q.has(k)) q.set(k, [k, u, ...ps.get(id).slice(2)]); return [k, c, d, h, t]; }); out.partidas = [...q.values()]; }
    return out; }
  const idP = (k) => Number(String(k).split('~')[0]);

  // ---------- Columnas ----------
  // vista: GRUPO | ORG | EMP. En pantalla caben ocho; en Excel salen todas.
  const TOPE = 7;
  function columnas(ctx, vista, conMov, peso, todas) {
    if (vista === 'GRUPO') return [];
    const gr = grupoDe(ctx), xs = unidades(ctx).filter((l) => conMov.has(l.id)), cs = vista === 'ORG' ? [...new Set(xs.map((l) => gr(l.id)))].map((o) => ({ id: `o${o}`, t: nomGrupo(ctx, o), locs: new Set(xs.filter((l) => gr(l.id) === o).map((l) => l.id)) })) : xs.map((l) => ({ id: `l${l.id}`, t: nomLoc(ctx, l.id), locs: new Set([l.id]) }));
    if (todas || cs.length <= TOPE + 1) return cs;
    const top = new Set([...cs].sort((a, b) => peso(b.locs) - peso(a.locs)).slice(0, TOPE)), otras = cs.filter((c) => !top.has(c)), j = new Set(otras.flatMap((c) => [...c.locs]));
    return [...cs.filter((c) => top.has(c)), { id: 'otras', t: `Otras (${otras.length})`, locs: j, otras: true }];
  }

  // ---------- Detalle de un valor: cada empresa y, dentro, sus partidas ----------
  const col = (t, tipo) => window.DETALLE.col(rot(t), tipo);
  const partidasDe = (ctx, l, titulo, ids, desde, hasta, nat, aprob) => async () => {
    const d = await rpc(ctx.sb, 'corp_diario', { p_locs: [emp(l)], ...(porSuc() ? { p_unidades: [l] } : {}), p_desde: desde, p_hasta: hasta, p_aprobadas: !!aprob, p_cuentas: ids, p_memoria: false, p_salto: 0, p_limite: 1000 }), ps = new Map(d.partidas.map((p) => [p[0], p])), cs = new Map(d.cuentas.map((c) => [c[0], c]));
    return { titulo, sub: `${nomLoc(ctx, l)} · Del ${fmt.fechaDia(desde)} al ${fmt.fechaDia(hasta)}`, vacio: 'Sin movimientos en el período: el valor viene del saldo inicial.', columnas: [col('Fecha'), col('Partida'), col('Cuenta'), col('Concepto'), col('Debe', 'monto'), col('Haber', 'monto')], total: ['Total', '', '', '', r2(d.debe), r2(d.haber)], nota: d.total > d.lineas.length ? `Se muestran las primeras 1,000 líneas de ${d.total.toLocaleString('es-GT')}.` : '',
      filas: d.lineas.map(([pid, c, de, ha, t]) => { const p = ps.get(pid), k = cs.get(c); return { valores: [fmt.fechaDia(p[2]), `${p[3]}-${p[4]}`, k ? `${k[1]} ${k[2]}` : '', t || p[7] || '', de, ha], det: window.DETALLE.doc.partida(pid) }; }) };
  };
  const detNodo = (ctx, I, n, fn, { k = 0, sub = '', desde, hasta, aprob, nat = n.nat, dentro = null } = {}) => () => {
    const xs = [...(n.v[k] || new Map())].filter(([l]) => !dentro || dentro.has(l)).map(([l, a]) => [l, r2(nat * fn(a))]).filter((x) => x[1]).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
    return { titulo: n.cod ? `${n.cod} · ${n.nom}` : n.nom, sub, total: true, columnas: [col('Empresa'), col('Valor', 'monto')], filas: xs.map(([l, v]) => ({ valores: [nomLoc(ctx, l), v], det: l && desde ? partidasDe(ctx, l, n.cod ? `${n.cod} · ${n.nom}` : n.nom, I.idsDe(n, l), desde, hasta, nat, aprob) : null })) };
  };
  const detEmpresas = (ctx, titulo, mapa, sub = '') => () => ({ titulo: rot(titulo), sub, total: true, columnas: [col('Empresa'), col('Valor', 'monto')], filas: [...mapa].map(([l, v]) => [l, r2(v)]).filter((x) => x[1]).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).map(([l, v]) => ({ valores: [nomLoc(ctx, l), v] })) });

  // ---------- Gráficas ----------
  const svg = (w, h, c, t) => `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(t)}" xmlns="http://www.w3.org/2000/svg" font-family="Inter, Arial, sans-serif">${c}</svg>`;
  const tx = (x, y, t, a = 'start', f = C.suave, s = 10.5, p = 400) => `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-size="${s}" font-weight="${p}" text-anchor="${a}" style="fill:${f}">${esc(t)}</text>`;
  const partir = (s, n) => { const r = ['']; String(s).split(/\s+/).forEach((p) => { const j = `${r.at(-1)} ${p}`.trim(); if (j.length > n && r.at(-1) && r.length < 2) r.push(p); else r[r.length - 1] = j; }); return r; };
  const COLS = [C.azul, C.naranja, C.verde, C.violeta, '#c2417c', '#0e7c86', '#8a6d1f'];
  // Barras horizontales con el nombre completo; aceptan negativos. Las que no caben se suman en «Otras».
  function barras(t, items, { w = 620, h = 230 } = {}, { color = C.azul, malo = C.naranja, formato = Q } = {}) {
    let xs = items.filter((x) => Math.abs(x.v) >= 0.005).sort((a, b) => Math.abs(b.v) - Math.abs(a.v)); if (!xs.length) return svg(w, h, tx(w / 2, h / 2, 'Sin valores en el período', 'middle'), t);
    const n = Math.max(3, Math.min(12, Math.floor((h - 6) / 25))); if (xs.length > n) { const r = xs.slice(n - 1); xs = [...xs.slice(0, n - 1), { t: `Otras (${r.length})`, v: suma(r, 'v'), g: 1 }]; }
    const lw = Math.min(250, w * 0.36), vw = 104, max = Math.max(...xs.map((x) => x.v), 0), min = Math.min(...xs.map((x) => x.v), 0), an = w - lw - vw - 14, esc0 = an / ((max - min) || 1), x0 = lw + 8 - min * esc0, alto = Math.min(34, (h - 6) / xs.length);
    return svg(w, h, xs.map((x, i) => { const y = 3 + i * alto, m = y + alto / 2, b = Math.max(1.5, Math.abs(x.v) * esc0), rs = partir(x.t, Math.floor(lw / 5.7)), s = rs.some((r) => r.length > lw / 5.2) ? 8.5 : 10; return `<g><title>${esc(`${x.t}\n${formato(x.v)}`)}</title><rect x="0" y="${y.toFixed(1)}" width="${w}" height="${alto.toFixed(1)}" fill="transparent"/>${rs.map((r, j) => tx(lw, m + 3.5 + (j - (rs.length - 1) / 2) * 10.5, r, 'end', C.tinta, s)).join('')}<rect x="${(x.v < 0 ? x0 - b : x0).toFixed(1)}" y="${(y + alto * 0.2).toFixed(1)}" width="${b.toFixed(1)}" height="${(alto * 0.6).toFixed(1)}" rx="3" style="fill:${x.g ? C.gris : x.v < 0 ? malo : color}"/>${tx(w - 4, m + 3.5, formato(x.v), 'end', C.tinta, 10.5, 600)}</g>`; }).join('') + `<line x1="${x0.toFixed(1)}" x2="${x0.toFixed(1)}" y1="2" y2="${(4 + xs.length * alto).toFixed(1)}" style="stroke:${C.linea}"/>`, t);
  }
  // Anillo con su lista: hasta seis partes; el resto se junta.
  function anillo(t, items, { w = 620, h = 230 } = {}) {
    let xs = items.filter((x) => x.v > 0.005).sort((a, b) => b.v - a.v); const tot = suma(xs, 'v'); if (!tot) return svg(w, h, tx(w / 2, h / 2, 'Sin valores en el período', 'middle'), t); if (xs.length > 7) { const r = xs.slice(6); xs = [...xs.slice(0, 6), { t: `Otras (${r.length})`, v: suma(r, 'v'), g: 1 }]; }
    const R = Math.max(42, Math.min(h / 2 - 8, w * 0.2, (w - 312) / 2)), cx = R + 12, cy = h / 2, g = R * 0.34; let a = -Math.PI / 2; const pt = (r, q) => `${(cx + r * Math.cos(q)).toFixed(2)} ${(cy + r * Math.sin(q)).toFixed(2)}`, lx = cx + R + 22, lh = Math.min(30, (h - 10) / xs.length), y0 = cy - (xs.length * lh) / 2;
    return svg(w, h, xs.map((x, i) => { const p = Math.min(0.9995, x.v / tot), b = a + p * 2 * Math.PI, gr = p > 0.5 ? 1 : 0, c = x.g ? C.gris : COLS[i % COLS.length], pc = `${((x.v / tot) * 100).toFixed(1)} %`, d = `M${pt(R, a)}A${R} ${R} 0 ${gr} 1 ${pt(R, b)}L${pt(R - g, b)}A${R - g} ${R - g} 0 ${gr} 0 ${pt(R - g, a)}Z`, y = y0 + (i + 0.5) * lh; a = b; const rs = partir(x.t, Math.floor((w - lx - 170) / 5.6)); return `<g><title>${esc(`${x.t}\n${Q(x.v)} · ${pc}`)}</title><path d="${d}" style="fill:${c};stroke:${C.panel};stroke-width:2"/><rect x="${lx}" y="${(y - 5).toFixed(1)}" width="10" height="10" rx="3" style="fill:${c}"/>${rs.map((r, j) => tx(lx + 16, y + 3.5 + (j - (rs.length - 1) / 2) * 10.5, r, 'start', C.tinta, 10.5)).join('')}${tx(w - 58, y + 3.5, Q(x.v), 'end', C.tinta, 10.5, 600)}${tx(w - 4, y + 3.5, pc, 'end')}</g>`; }).join('') + tx(cx, cy - 2, 'Total', 'middle') + tx(cx, cy + 12, `Q ${G.corto(tot)}`, 'middle', C.tinta, 12.5, 700), t);
  }
  // Cascada: de los ingresos al resultado. items: { t, v, tot } (tot: se dibuja desde cero).
  function cascada(t, items, { w = 620, h = 230 } = {}) {
    let s = 0; const xs = items.map((x) => { const a = x.tot ? 0 : s, b = x.tot ? x.v : s + x.v; s = b; return { ...x, a, b }; }), max = Math.max(0, ...xs.flatMap((x) => [x.a, x.b])), min = Math.min(0, ...xs.flatMap((x) => [x.a, x.b])), top = 18, alto = h - top - 32, y = (v) => top + ((max - v) / ((max - min) || 1)) * alto, g = w / xs.length, bw = Math.min(70, g * 0.62);
    return svg(w, h, `<line x1="0" x2="${w}" y1="${y(0).toFixed(1)}" y2="${y(0).toFixed(1)}" style="stroke:${C.suave}"/>` + xs.map((x, i) => { const c = (i + 0.5) * g, y1 = y(Math.max(x.a, x.b)), y2 = y(Math.min(x.a, x.b)), rs = partir(x.t, Math.max(8, Math.floor(g / 5.8))); return `<g><title>${esc(`${x.t}\n${Q(x.v)}`)}</title><rect x="${(c - g / 2).toFixed(1)}" y="0" width="${g.toFixed(1)}" height="${h}" fill="transparent"/><rect x="${(c - bw / 2).toFixed(1)}" y="${y1.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1.5, y2 - y1).toFixed(1)}" rx="3" style="fill:${x.tot ? (x.v < 0 ? C.naranja : C.azul) : x.v < 0 ? C.naranja : C.verde}"/>${i < xs.length - 1 ? `<line x1="${(c + bw / 2).toFixed(1)}" x2="${(c + g - bw / 2).toFixed(1)}" y1="${y(x.b).toFixed(1)}" y2="${y(x.b).toFixed(1)}" style="stroke:${C.gris};stroke-dasharray:3 3"/>` : ''}${tx(c, y1 - 4, G.corto(x.v), 'middle', C.tinta, 10.5, 600)}${rs.map((r, j) => tx(c, h - 18 + j * 11, r, 'middle', C.suave, 10)).join('')}</g>`; }).join(''), t);
  }

  window.CORPORATIVO = { CL, ORDEN, BAL, RES, M, norm, claseDe, integrar, completa, elegidas, unidades, cuantas, porSuc, preparar, alcance, segmento, elegir, corporacion, rot, nomLoc, nomOrg, nomGrupo, grupoDe, orgDe, idP, args, rpc, locs, paginas, columnas, col, detNodo, detEmpresas, partidasDe, barras, anillo, cascada, COLS };
})();
