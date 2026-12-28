// Tipo de compra: compra local o importación, según lo ingresado en cada compra.
//   ORIGEN_COMPRA.OPCIONES              opciones del parámetro «Tipo de compra» de los reportes (por omisión, Todos)
//   ORIGEN_COMPRA.CAMPOS                columnas de compras (y de compras_saldo) que se necesitan para saberlo
//   ORIGEN_COMPRA.exteriores(sb, loc)   proveedores del exterior de la empresa (Set de id)
//   ORIGEN_COMPRA.de(compra, exteriores) → 'LOCAL' | 'IMPORTACION'
// Orden en que se decide:
//   1. El «Tipo de operación» de la compra, si se definió (es la forma de corregir una compra).
//   2. Las facturas de pequeño contribuyente siempre son locales: solo las emiten proveedores de Guatemala.
//   3. Es importación si lo dice la clasificación, el tipo de documento (declaración aduanera, FAUCA) o la serie IMP,
//      si el proveedor es del exterior (y no tiene un NIT de Guatemala) o si se le registró IVA de importación o DAI.
//   4. Las demás son locales.
(function () {
  const CAMPOS = 'tipo_operacion, clasificacion, tipo_documento, tipo_dte, iva_importacion, dai';
  const OPCIONES = [['TODOS', 'Todos'], ['LOCAL', 'Compras locales'], ['IMPORTACION', 'Importaciones']];
  const NOMBRE = { LOCAL: 'Compra local', IMPORTACION: 'Importación' };

  // NIT de Guatemala: el último carácter es su dígito verificador (K = 10).
  function nitLocal(nit) {
    const t = String(nit || '').toUpperCase().replace(/[^0-9K]/g, '');
    if (!/^\d{4,11}[0-9K]$/.test(t)) return false;
    const n = t.slice(0, -1), suma = [...n].reduce((s, d, i) => s + Number(d) * (n.length + 1 - i), 0), v = (11 - (suma % 11)) % 11;
    return (v === 10 ? 'K' : String(v)) === t.slice(-1);
  }
  function de(c, exteriores) {
    const op = c.tipo_operacion || '';
    if (/^(IMPORTACI|SERVICIO DEL EXTERIOR)/.test(op)) return 'IMPORTACION';
    if (/LOCAL$/.test(op)) return 'LOCAL';
    const doc = `${c.tipo_documento || ''} ${c.tipo_dte || ''}`;
    if (/PEQUEÑO/i.test(doc)) return 'LOCAL';
    if (/IMPORTACI/i.test(c.clasificacion || '') || /ADUANERA|FAUCA/i.test(doc) || /^IMP($|[-\s\d])/i.test(c.serie || '')) return 'IMPORTACION';
    if (exteriores?.has(c.proveedor_id) && !nitLocal(c.nit)) return 'IMPORTACION';
    return Number(c.iva_importacion) > 0 || Number(c.dai) > 0 ? 'IMPORTACION' : 'LOCAL';
  }
  async function exteriores(sb, loc) {
    if (!loc) return new Set();
    const { data, error } = await window.UI.todo(sb.from('proveedores').select('id').eq('localidad_id', loc).eq('nacional', false).order('id'));
    if (error) throw error;
    return new Set((data || []).map((p) => p.id));
  }
  window.ORIGEN_COMPRA = { CAMPOS, OPCIONES, de, exteriores, nitLocal, nombre: (t) => NOMBRE[t] || '', opcion: (k) => (OPCIONES.find(([x]) => x === k) || OPCIONES[0])[1] };
})();
