'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  BarChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  Legend,
  PieChart,
  Pie,
  Cell,
} from 'recharts';

const MESES_OPCIONES = [
  { value: 'all', label: 'Todos los meses' },
  { value: '01', label: '01 · Enero' },
  { value: '02', label: '02 · Febrero' },
  { value: '03', label: '03 · Marzo' },
  { value: '04', label: '04 · Abril' },
  { value: '05', label: '05 · Mayo' },
  { value: '06', label: '06 · Junio' },
  { value: '07', label: '07 · Julio' },
  { value: '08', label: '08 · Agosto' },
  { value: '09', label: '09 · Septiembre' },
  { value: '10', label: '10 · Octubre' },
  { value: '11', label: '11 · Noviembre' },
  { value: '12', label: '12 · Diciembre' },
];

const ESTADOS_META = {
  emitida: { label: 'Emitida', bg: '#FEF9C3', color: '#B45309', border: '#F59E0B', icon: '📤' },
  borrador: { label: 'Borrador', bg: '#F3F4F6', color: '#4B5563', border: '#9CA3AF', icon: '📝' },
  aprobada: { label: 'Hecha', bg: '#DCFCE7', color: '#15803D', border: '#22C55E', icon: '✅' },
  anulada: { label: 'Anulada', bg: '#FEE2E2', color: '#B91C1C', border: '#EF4444', icon: '🚫' },
};

const PIE_COLORS = ['#6B3A2A', '#D4A847', '#15803D', '#2563EB', '#8B5CF6', '#D97706', '#64748B'];

function fmtMoney(val, code = 'COP') {
  const n = Number(val) || 0;
  const c = String(code || 'COP').toUpperCase();
  const prefix = c.includes('EUR') ? '€ ' : c.includes('USD') ? 'US$ ' : '$ ';
  return prefix + n.toLocaleString('es-CO', { minimumFractionDigits: 0, maximumFractionDigits: c === 'COP' ? 0 : 2 });
}

function fmtCompactCop(val) {
  const n = Number(val) || 0;
  if (n >= 1000000000) return `$ ${(n / 1000000000).toFixed(2)} mil M`;
  if (n >= 1000000) return `$ ${(n / 1000000).toFixed(1)} M`;
  if (n >= 1000) return `$ ${Math.round(n / 1000)} mil`;
  return `$ ${n}`;
}

function getMonthDateRange(ym) {
  if (!/^\d{4}-\d{2}$/.test(ym)) return { desde: '', hasta: '' };
  const [y, m] = ym.split('-').map((v) => parseInt(v, 10));
  const lastDay = new Date(y, m, 0).getDate();
  const mm = String(m).padStart(2, '0');
  const dd = String(lastDay).padStart(2, '0');
  return { desde: `${y}-${mm}-01`, hasta: `${y}-${mm}-${dd}` };
}

export default function OrdenesCompraReportes({
  onOpenPreview,
  onEditOrden,
  onQuickStatus,
  onJumpToSearch,
}) {
  const [mounted, setMounted] = useState(false);
  const [reportData, setReportData] = useState(null);
  const [initialLoading, setInitialLoading] = useState(true);
  const [slowSync, setSlowSync] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [errMsg, setErrMsg] = useState('');

  // Filtros del reporte
  const [fAnio, setFAnio] = useState('all');
  const [fMes, setFMes] = useState('all');
  const [fDesde, setFDesde] = useState('');
  const [fHasta, setFHasta] = useState('');
  const [fEstado, setFEstado] = useState('todas');
  const [fArea, setFArea] = useState('all');
  const [fMoneda, setFMoneda] = useState('todas');
  const [fTipoCalculo, setFTipoCalculo] = useState('todos');

  // Sub-vistas interactivas
  const [seguimientoTab, setSeguimientoTab] = useState('emitidas'); // 'emitidas' | 'mayor_valor' | 'hechas' | 'anuladas'
  const [provRankMode, setProvRankMode] = useState('monto'); // 'monto' | 'frecuencia'

  const abortRef = useRef(null);
  const initRef = useRef(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const fetchReport = useCallback(async () => {
    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    let timer = null;
    if (!initRef.current) {
      setInitialLoading(true);
    } else {
      timer = setTimeout(() => setSlowSync(true), 350);
    }

    try {
      const sp = new URLSearchParams();
      if (fAnio !== 'all') sp.set('anio', fAnio);
      if (fMes !== 'all') sp.set('mes', fMes);
      if (fDesde) sp.set('desde', fDesde);
      if (fHasta) sp.set('hasta', fHasta);
      if (fEstado !== 'todas') sp.set('estado', fEstado);
      if (fArea !== 'all') sp.set('area', fArea);
      if (fMoneda !== 'todas') sp.set('moneda', fMoneda);
      if (fTipoCalculo !== 'todos') sp.set('tipo_calculo', fTipoCalculo);

      const res = await fetch(`/api/ordenes-compra/reportes?${sp.toString()}`, { signal: controller.signal });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || `Error ${res.status}`);
      if (controller.signal.aborted) return;

      setErrMsg('');
      setReportData(json);
      if (!initRef.current) {
        initRef.current = true;
        // Si no hay emitidas/borrador en la vista inicial, seguir mostrando la pestaña de emitidas con aviso claro
      }
    } catch (e) {
      if (e?.name === 'AbortError') return;
      setErrMsg(e.message || 'No se pudo cargar el reporte');
    } finally {
      if (timer) clearTimeout(timer);
      if (!controller.signal.aborted) {
        setInitialLoading(false);
        setSlowSync(false);
      }
    }
  }, [fAnio, fMes, fDesde, fHasta, fEstado, fArea, fMoneda, fTipoCalculo]);

  useEffect(() => {
    fetchReport();
    return () => {
      if (abortRef.current) abortRef.current.abort();
    };
  }, [fetchReport]);

  const hasFilters =
    fAnio !== 'all' ||
    fMes !== 'all' ||
    Boolean(fDesde) ||
    Boolean(fHasta) ||
    fEstado !== 'todas' ||
    fArea !== 'all' ||
    fMoneda !== 'todas' ||
    fTipoCalculo !== 'todos';

  const resetFilters = () => {
    setFAnio('all');
    setFMes('all');
    setFDesde('');
    setFHasta('');
    setFEstado('todas');
    setFArea('all');
    setFMoneda('todas');
    setFTipoCalculo('todos');
  };

  const applyQuickRange = (preset) => {
    const now = new Date();
    const toIso = (d) => {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    };
    setFAnio('all');
    setFMes('all');
    if (preset === 'hoy') {
      const h = toIso(now);
      setFDesde(h);
      setFHasta(h);
    } else if (preset === 'mes_actual') {
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      setFDesde(toIso(start));
      setFHasta(toIso(now));
    } else if (preset === 'ultimos_30') {
      const start = new Date(now);
      start.setDate(start.getDate() - 30);
      setFDesde(toIso(start));
      setFHasta(toIso(now));
    } else if (preset === 'ultimos_90') {
      const start = new Date(now);
      start.setDate(start.getDate() - 90);
      setFDesde(toIso(start));
      setFHasta(toIso(now));
    } else if (preset === 'anio_actual') {
      setFDesde(`${now.getFullYear()}-01-01`);
      setFHasta(toIso(now));
    }
  };

  const handleExportExcel = async () => {
    if (!reportData) return;
    setExporting(true);
    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.utils.book_new();
      const k = reportData.kpis || {};

      // Hoja 1: Resumen Ejecutivo y Estados
      const resumenAoA = [
        ['REPORTE EJECUTIVO DE ÓRDENES DE COMPRA — CREPES CARIBE S.A.'],
        ['Generado:', new Date().toLocaleString('es-CO')],
        [
          'Filtros aplicados:',
          `Año: ${fAnio === 'all' ? 'Todos' : fAnio} | Mes: ${fMes === 'all' ? 'Todos' : fMes} | Desde: ${fDesde || 'Inicio'} | Hasta: ${fHasta || 'Hoy'} | Estado: ${fEstado} | Área: ${fArea === 'all' ? 'Todas' : fArea} | Moneda: ${fMoneda} | Régimen: ${fTipoCalculo}`,
        ],
        [],
        ['INDICADOR CLAVE', 'VALOR'],
        ['Total Órdenes en el Periodo', k.total_ordenes || 0],
        ['Órdenes Emitidas (En Trámite)', k.emitidas_count || 0],
        ['Monto Órdenes Emitidas (COP)', k.emitidas_monto_cop || 0],
        ['Órdenes en Borrador', k.borrador_count || 0],
        ['Órdenes Hechas / Aprobadas', k.aprobadas_count || 0],
        ['Tasa de Cumplimiento / Aprobación (%)', `${k.tasa_aprobacion_pct || 0}%`],
        ['Órdenes Anuladas', k.anuladas_count || 0],
        ['Subtotal Acumulado (COP)', k.subtotal_cop || 0],
        ['Descuentos Aplicados (COP)', k.descuento_cop || 0],
        ['Recargos Administrativos AIU (COP)', k.aiu_recargo_cop || 0],
        ['IVA Total Facturado (COP)', k.iva_cop || 0],
        ['Inversión Total Acumulada (COP)', k.total_cop || 0],
        ['Compras en Dólares (USD)', k.total_usd || 0],
        ['Ticket Promedio por Orden (COP)', k.ticket_promedio_cop || 0],
        ['Promedio de Órdenes por Mes', k.promedio_ordenes_mes || 0],
        ['Promedio de Gasto Mensual (COP)', k.promedio_gasto_mes_cop || 0],
        ['Proveedores Activos en el Periodo', k.proveedores_activos || 0],
        [],
        ['DESGLOSE POR ESTADO', 'CANTIDAD', '% PARTICIPACIÓN', 'TOTAL COP', 'TOTAL USD'],
        ...(reportData.por_estado || []).map((e) => [e.label, e.count, `${e.pct}%`, e.total_cop, e.total_usd]),
      ];
      const wsResumen = XLSX.utils.aoa_to_sheet(resumenAoA);
      wsResumen['!cols'] = [{ wch: 38 }, { wch: 24 }, { wch: 18 }, { wch: 20 }, { wch: 16 }];
      XLSX.utils.book_append_sheet(wb, wsResumen, '1_Resumen_Estados');

      // Hoja 2: Evolución Mensual
      const mesRows = (reportData.por_mes || []).map((m) => ({
        'Periodo (AAAA-MM)': m.ym,
        'Mes': m.label,
        'Total Órdenes': m.total_ordenes,
        'Hechas / Aprobadas': m.aprobadas,
        'Emitidas': m.emitidas,
        'En Borrador': m.borrador,
        'Anuladas': m.anuladas,
        'Subtotal (COP)': m.subtotal_cop,
        'AIU (COP)': m.aiu_cop,
        'IVA (COP)': m.iva_cop,
        'Total Comprado (COP)': m.total_cop,
        'Total (USD)': m.total_usd,
        'Ticket Promedio (COP)': m.ticket_promedio_cop,
        'Variación Órdenes vs Mes Ant. (%)': m.variacion_ordenes_pct !== null ? `${m.variacion_ordenes_pct}%` : '—',
        'Variación Monto vs Mes Ant. (%)': m.variacion_monto_pct !== null ? `${m.variacion_monto_pct}%` : '—',
      }));
      const wsMes = XLSX.utils.json_to_sheet(mesRows.length ? mesRows : [{ Aviso: 'Sin datos mensuales' }]);
      XLSX.utils.book_append_sheet(wb, wsMes, '2_Ordenes_Por_Mes');

      // Hoja 3: Órdenes Emitidas y Borradores (Seguimiento)
      const pendRows = (reportData.ordenes_seguimiento?.emitidas_y_borradores || []).map((o) => ({
        'No. Orden': o.numero_oc,
        'Estado': ESTADOS_META[o.estado]?.label || o.estado,
        'Fecha Pedido': o.fecha_norm,
        'Días desde Emisión': o.dias_abierta,
        'Proveedor': o.proveedor_nombre,
        'NIT': o.proveedor_nit,
        'Área / PDV': o.area_norm,
        'Cotización': o.cotizacion_no,
        'Forma de Pago': o.forma_pago_norm,
        'Régimen': o.tipo_calculo === 'aiu' ? `AIU (${o.aiu_detalle})` : 'IVA Normal',
        'Detalle Principal': o.primer_item,
        'Cant. Ítems': o.items_count,
        'Moneda': o.moneda_code,
        'Subtotal': o.subtotal,
        'IVA': o.iva_total,
        'Total': o.total,
      }));
      const wsPend = XLSX.utils.json_to_sheet(
        pendRows.length ? pendRows : [{ Estado: 'No hay órdenes pendientes o en estado Emitida/Borrador con estos filtros' }]
      );
      XLSX.utils.book_append_sheet(wb, wsPend, '3_Emitidas_Pendientes');

      // Hoja 4: Ranking Proveedores
      const provRows = (reportData.top_proveedores_monto || []).map((p, idx) => ({
        '#': idx + 1,
        'Proveedor': p.proveedor_nombre,
        'NIT': p.proveedor_nit,
        'Régimen': p.tipo_calculo === 'aiu' ? 'Contratista AIU' : 'IVA Estándar',
        'Condición de Pago': p.forma_pago,
        'Cantidad Órdenes': p.ordenes_count,
        'Órdenes Emitidas': p.emitidas_count,
        'Subtotal (COP)': p.subtotal_cop,
        'IVA (COP)': p.iva_cop,
        'Total Comprado (COP)': p.total_cop,
        'Total (USD)': p.total_usd,
        '% Participación COP': `${p.participacion_pct}%`,
        'Ticket Promedio (COP)': p.ticket_promedio_cop,
        'Última Compra': p.ultima_fecha,
      }));
      const wsProv = XLSX.utils.json_to_sheet(provRows.length ? provRows : [{ Aviso: 'Sin proveedores' }]);
      XLSX.utils.book_append_sheet(wb, wsProv, '4_Top_Proveedores');

      // Hoja 5: Gasto por Área / PDV y Forma de Pago
      const areaRows = (reportData.por_area || []).map((a, idx) => ({
        '#': idx + 1,
        'Área o Punto de Venta (PDV)': a.area,
        'Total Órdenes': a.ordenes_count,
        'Hechas': a.aprobadas_count,
        'Emitidas / Borrador': a.emitidas_count,
        'Total Comprado (COP)': a.total_cop,
        'Total (USD)': a.total_usd,
        '% Participación Gasto': `${a.participacion_pct}%`,
        'Ticket Promedio (COP)': a.ticket_promedio_cop,
      }));
      const wsArea = XLSX.utils.json_to_sheet(areaRows.length ? areaRows : [{ Aviso: 'Sin áreas' }]);
      XLSX.utils.book_append_sheet(wb, wsArea, '5_Gasto_Por_Area_PDV');

      // Hoja 6: Base Detallada de Órdenes Filtradas
      const detRows = (reportData.export_rows || []).map((o) => ({
        'No. Orden': o.numero_oc,
        'Fecha': o.fecha_norm,
        'Mes': o.ym,
        'Estado': ESTADOS_META[o.estado]?.label || o.estado,
        'Proveedor': o.proveedor_nombre,
        'NIT': o.proveedor_nit,
        'Cotización': o.cotizacion_no,
        'Área / PDV': o.area_norm,
        'Forma de Pago': o.forma_pago_norm,
        'Régimen': o.tipo_calculo === 'aiu' ? 'AIU' : 'IVA Normal',
        'Moneda': o.moneda_code,
        'Subtotal': o.subtotal,
        'Descuento': o.descuento_total,
        'Recargo AIU': o.aiu_total,
        'IVA': o.iva_total,
        'Transporte': o.transporte,
        'Total': o.total,
        'Ítems': o.items_count,
        'Primer Ítem': o.primer_item,
      }));
      const wsDet = XLSX.utils.json_to_sheet(detRows.length ? detRows : [{ Aviso: 'Sin órdenes' }]);
      XLSX.utils.book_append_sheet(wb, wsDet, '6_Detalle_Ordenes');

      const stamp = new Date().toISOString().slice(0, 10);
      XLSX.writeFile(wb, `Reporte_Ordenes_Compra_Crepes_${stamp}.xlsx`);
    } catch (err) {
      console.error('Error exportando reporte OC:', err);
      alert('No se pudo exportar el Excel: ' + err.message);
    } finally {
      setExporting(false);
    }
  };

  if (initialLoading && !reportData) {
    return (
      <div className="ocr-card" style={{ padding: '42px 20px', textAlign: 'center', color: '#5C3322' }}>
        <div style={{ fontSize: '2rem', marginBottom: '8px' }}>📊</div>
        <strong>Consolidando estadísticas e histórico de Órdenes de Compra...</strong>
      </div>
    );
  }

  const k = reportData?.kpis || {};
  const catalogos = reportData?.catalogos || { anios: [], areas: [] };
  const porEstado = reportData?.por_estado || [];
  const porMes = reportData?.por_mes || [];
  const porMesRecienteTabla = [...porMes].reverse();
  const seg = reportData?.ordenes_seguimiento || {};
  const emitidasLista = seg.emitidas_y_borradores || [];
  const topMayorValor = seg.top_mayor_valor || [];
  const recientesHechas = seg.recientes_hechas || [];
  const anuladasLista = seg.anuladas_lista || [];

  const activeSeguimientoRows =
    seguimientoTab === 'emitidas'
      ? emitidasLista
      : seguimientoTab === 'mayor_valor'
      ? topMayorValor
      : seguimientoTab === 'hechas'
      ? recientesHechas
      : anuladasLista;

  const provRanking =
    provRankMode === 'monto'
      ? reportData?.top_proveedores_monto || []
      : reportData?.top_proveedores_frecuencia || [];

  const porArea = reportData?.por_area || [];
  const porFormaPago = reportData?.por_forma_pago || [];
  const porRegimen = reportData?.por_regimen || [];

  return (
    <div className="ocr-wrap">
      {errMsg && (
        <div className="ocr-err">
          ⚠️ {errMsg}
        </div>
      )}

      {/* BARRA SUPERIOR DE FILTROS Y EXPORTACIÓN */}
      <section className="ocr-card no-print">
        <div className="ocr-head">
          <div>
            <h2>📊 Centro de Reportes e Inteligencia de Órdenes de Compra</h2>
            <p>
              Control de órdenes emitidas, volumen enviado por mes, ejecución presupuestal por área/PDV, ranking de proveedores y régimen IVA vs AIU.
              {slowSync && <span style={{ marginLeft: '8px', color: '#B45309', fontWeight: 700 }}>· Actualizando…</span>}
            </p>
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            {hasFilters && (
              <button type="button" className="ocr-btn ocr-btn-sec" onClick={resetFilters}>
                ✖ Limpiar filtros
              </button>
            )}
            <button
              type="button"
              className="ocr-btn ocr-btn-excel"
              disabled={exporting}
              onClick={handleExportExcel}
            >
              {exporting ? '⏳ Generando Excel...' : '📗 Exportar Reporte Excel (6 Hojas)'}
            </button>
            <button
              type="button"
              className="ocr-btn ocr-btn-primary"
              onClick={() => window.print()}
            >
              🖨️ Imprimir / PDF
            </button>
          </div>
        </div>

        <div className="ocr-filters-grid">
          <div className="ocr-f">
            <label>📅 Desde (Fecha inicio)</label>
            <input
              type="date"
              value={fDesde}
              max={fHasta || undefined}
              onChange={(e) => setFDesde(e.target.value)}
            />
          </div>
          <div className="ocr-f">
            <label>📅 Hasta (Fecha fin)</label>
            <input
              type="date"
              value={fHasta}
              min={fDesde || undefined}
              onChange={(e) => setFHasta(e.target.value)}
            />
          </div>
          <div className="ocr-f">
            <label>🗓️ Año</label>
            <select value={fAnio} onChange={(e) => setFAnio(e.target.value)}>
              <option value="all">Todos los años</option>
              {catalogos.anios.map((a) => (
                <option key={a} value={a}>{a}</option>
              ))}
            </select>
          </div>
          <div className="ocr-f">
            <label>📆 Mes</label>
            <select value={fMes} onChange={(e) => setFMes(e.target.value)}>
              {MESES_OPCIONES.map((m) => (
                <option key={m.value} value={m.value}>{m.label}</option>
              ))}
            </select>
          </div>
          <div className="ocr-f">
            <label>📌 Estado de Orden</label>
            <select value={fEstado} onChange={(e) => setFEstado(e.target.value)}>
              <option value="todas">Todos los estados</option>
              <option value="emitida">📤 Solo Emitidas</option>
              <option value="pendientes">⏳ Emitidas + Borradores</option>
              <option value="aprobada">✅ Hechas / Aprobadas</option>
              <option value="borrador">📝 Solo Borrador</option>
              <option value="anulada">🚫 Anuladas</option>
            </select>
          </div>
          <div className="ocr-f">
            <label>📍 Área / PDV Solicitante</label>
            <select value={fArea} onChange={(e) => setFArea(e.target.value)}>
              <option value="all">Todas las áreas y PDVs</option>
              {catalogos.areas.map((ar) => (
                <option key={ar.nombre} value={ar.nombre}>
                  {ar.nombre} ({ar.count})
                </option>
              ))}
            </select>
          </div>
          <div className="ocr-f">
            <label>💱 Moneda</label>
            <select value={fMoneda} onChange={(e) => setFMoneda(e.target.value)}>
              <option value="todas">Todas (COP / USD)</option>
              <option value="COP">Pesos Colombianos (COP)</option>
              <option value="USD">Dólares (USD)</option>
              <option value="EUR">Euros (EUR)</option>
            </select>
          </div>
          <div className="ocr-f">
            <label>🏗️ Régimen Tributario</label>
            <select value={fTipoCalculo} onChange={(e) => setFTipoCalculo(e.target.value)}>
              <option value="todos">Todos (IVA + AIU)</option>
              <option value="normal">📊 IVA Estándar</option>
              <option value="aiu">🏗️ Contratistas AIU</option>
            </select>
          </div>
        </div>

        <div className="ocr-quick-ranges">
          <span className="ocr-qr-lbl">⚡ Rangos rápidos:</span>
          <button type="button" onClick={() => applyQuickRange('hoy')}>Hoy</button>
          <button type="button" onClick={() => applyQuickRange('mes_actual')}>Este mes</button>
          <button type="button" onClick={() => applyQuickRange('ultimos_30')}>Últimos 30 días</button>
          <button type="button" onClick={() => applyQuickRange('ultimos_90')}>Últimos 3 meses</button>
          <button type="button" onClick={() => applyQuickRange('anio_actual')}>Año actual</button>
          {(fDesde || fHasta) && (
            <button
              type="button"
              className="ocr-qr-clear"
              onClick={() => { setFDesde(''); setFHasta(''); }}
            >
              ✖ Quitar fechas
            </button>
          )}
        </div>
      </section>

      {/* 6 TARJETAS KPI EJECUTIVAS */}
      <div className="ocr-kpi-grid">
        <div className="ocr-kpi">
          <span className="ocr-kpi-lbl">📦 Órdenes Enviadas (Periodo)</span>
          <strong className="ocr-kpi-val">{(k.total_ordenes || 0).toLocaleString('es-CO')}</strong>
          <span className="ocr-kpi-sub">
            Promedio: <strong>{k.promedio_ordenes_mes || 0} OC / mes</strong> ({k.meses_activos || 0} meses)
          </span>
        </div>

        <div className="ocr-kpi ocr-kpi-warn">
          <span className="ocr-kpi-lbl">📤 Emitidas / En Trámite</span>
          <strong className="ocr-kpi-val" style={{ color: '#B45309' }}>
            {(k.emitidas_count || 0).toLocaleString('es-CO')}
            {k.borrador_count > 0 && <small style={{ fontSize: '0.82rem', marginLeft: '6px' }}>(+{k.borrador_count} borrador)</small>}
          </strong>
          <span className="ocr-kpi-sub">
            Monto en trámite: <strong>{fmtMoney(k.pendientes_monto_cop)}</strong>
          </span>
        </div>

        <div className="ocr-kpi">
          <span className="ocr-kpi-lbl">✅ Hechas / Aprobadas</span>
          <strong className="ocr-kpi-val" style={{ color: '#15803D' }}>
            {(k.aprobadas_count || 0).toLocaleString('es-CO')}
          </strong>
          <span className="ocr-kpi-sub">
            Ejecución: <strong>{k.tasa_aprobacion_pct || 0}%</strong> · Anuladas: {k.anuladas_count || 0}
          </span>
        </div>

        <div className="ocr-kpi">
          <span className="ocr-kpi-lbl">💰 Inversión Vigente (COP)</span>
          <strong className="ocr-kpi-val" style={{ color: '#6B3A2A', fontSize: '1.22rem' }}>
            {fmtMoney(k.total_cop)}
          </strong>
          <span className="ocr-kpi-sub">
            Prom. mensual: <strong>{fmtCompactCop(k.promedio_gasto_mes_cop)}</strong>
            {k.ordenes_usd_count > 0 && (
              <> · USD: <strong>{fmtMoney(k.total_usd, 'USD')}</strong> ({k.ordenes_usd_count} OC)</>
            )}
          </span>
        </div>

        <div className="ocr-kpi">
          <span className="ocr-kpi-lbl">🧾 Ticket Promedio por OC</span>
          <strong className="ocr-kpi-val">{fmtMoney(k.ticket_promedio_cop)}</strong>
          <span className="ocr-kpi-sub">
            <strong>{k.proveedores_activos || 0}</strong> proveedores · <strong>{k.areas_activas || 0}</strong> áreas/PDVs
          </span>
        </div>

        <div className="ocr-kpi">
          <span className="ocr-kpi-lbl">🏛️ IVA + Régimen AIU</span>
          <strong className="ocr-kpi-val" style={{ fontSize: '1.18rem' }}>{fmtMoney(k.iva_cop)}</strong>
          <span className="ocr-kpi-sub">
            Órdenes con AIU: <strong>{k.aiu_ordenes_count || 0}</strong> ({fmtCompactCop(k.aiu_monto_cop)})
          </span>
        </div>
      </div>

      {/* =====================================================================
          SECCIÓN 1: ESTADO DE ÓRDENES Y CONTROL DE ÓRDENES EMITIDAS
      ===================================================================== */}
      <section className="ocr-card">
        <div className="ocr-head">
          <div>
            <h2>📤 1. Control por Estado y Órdenes Emitidas / En Seguimiento</h2>
            <p>Visualiza cuántas órdenes están emitidas pendientes de cierre, en borrador, hechas o anuladas, y gestiónalas directamente.</p>
          </div>
          {k.mes_pico && (
            <div className="ocr-peak-pill">
              🔥 Mes récord: <strong>{k.mes_pico.label}</strong> ({k.mes_pico.ordenes} OC · {fmtCompactCop(k.mes_pico.total_cop)})
            </div>
          )}
        </div>

        <div className="ocr-body">
          {/* Tarjetas por Estado */}
          <div className="ocr-status-cards">
            {porEstado.map((st) => {
              const meta = ESTADOS_META[st.estado] || ESTADOS_META.aprobada;
              const isSelected = fEstado === st.estado;
              return (
                <div
                  key={st.estado}
                  className={`ocr-st-card ${isSelected ? 'active' : ''}`}
                  style={{ borderColor: isSelected ? meta.border : undefined }}
                  onClick={() => setFEstado(isSelected ? 'todas' : st.estado)}
                  title="Haz clic para filtrar todo el reporte por este estado"
                >
                  <div className="ocr-st-top">
                    <span className="ocr-st-badge" style={{ background: meta.bg, color: meta.color }}>
                      {meta.icon} {st.label}
                    </span>
                    <strong>{st.pct}%</strong>
                  </div>
                  <div className="ocr-st-num">{st.count.toLocaleString('es-CO')} órdenes</div>
                  <div className="ocr-st-money">
                    {fmtMoney(st.total_cop)}
                    {st.total_usd > 0 && <span> + {fmtMoney(st.total_usd, 'USD')}</span>}
                  </div>
                  <div className="ocr-bar-track">
                    <div className="ocr-bar-fill" style={{ width: `${Math.min(100, Math.max(st.count > 0 ? 4 : 0, st.pct))}%`, background: meta.border }} />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Sub-pestañas de tabla de control */}
          <div className="ocr-subtabs no-print">
            <button
              type="button"
              className={seguimientoTab === 'emitidas' ? 'active' : ''}
              onClick={() => setSeguimientoTab('emitidas')}
            >
              📤 Emitidas y Borradores ({emitidasLista.length})
            </button>
            <button
              type="button"
              className={seguimientoTab === 'mayor_valor' ? 'active' : ''}
              onClick={() => setSeguimientoTab('mayor_valor')}
            >
              🏆 Top 20 Mayor Valor
            </button>
            <button
              type="button"
              className={seguimientoTab === 'hechas' ? 'active' : ''}
              onClick={() => setSeguimientoTab('hechas')}
            >
              ✅ Últimas Hechas ({recientesHechas.length})
            </button>
            <button
              type="button"
              className={seguimientoTab === 'anuladas' ? 'active' : ''}
              onClick={() => setSeguimientoTab('anuladas')}
            >
              🚫 Anuladas ({anuladasLista.length})
            </button>
          </div>

          {activeSeguimientoRows.length === 0 ? (
            <div className="ocr-empty-box">
              {seguimientoTab === 'emitidas' ? (
                <>
                  <strong>🎉 No hay órdenes pendientes en estado Emitida o Borrador para los filtros seleccionados.</strong>
                  {k.global_pendientes_count > 0 && hasFilters && (
                    <p style={{ margin: '6px 0 0', fontSize: '0.83rem' }}>
                      (Existen {k.global_pendientes_count} orden(es) emitidas/borrador en otros periodos.{' '}
                      <button type="button" className="ocr-link-btn" onClick={resetFilters}>Ver todas</button>)
                    </p>
                  )}
                </>
              ) : (
                <strong>No hay registros en esta categoría con los filtros actuales.</strong>
              )}
            </div>
          ) : (
            <div className="ocr-table-wrap">
              <table className="ocr-table">
                <thead>
                  <tr>
                    <th>No. Orden</th>
                    <th>Fecha</th>
                    {seguimientoTab === 'emitidas' && <th>Antigüedad</th>}
                    <th>Proveedor</th>
                    <th>Área / PDV</th>
                    <th>Concepto / Primer Ítem</th>
                    <th>Forma Pago</th>
                    <th style={{ textAlign: 'right' }}>Total</th>
                    <th>Estado</th>
                    <th className="no-print" style={{ textAlign: 'center' }}>Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {activeSeguimientoRows.map((o) => {
                    const st = ESTADOS_META[o.estado] || ESTADOS_META.aprobada;
                    return (
                      <tr key={o.id}>
                        <td>
                          <strong
                            style={{ color: '#6B3A2A', cursor: 'pointer', textDecoration: 'underline' }}
                            onClick={() => onOpenPreview && onOpenPreview(o.id)}
                          >
                            {o.numero_oc}
                          </strong>
                        </td>
                        <td style={{ whiteSpace: 'nowrap' }}>{o.fecha_norm}</td>
                        {seguimientoTab === 'emitidas' && (
                          <td>
                            <span
                              className="ocr-age-pill"
                              style={{
                                background: o.dias_abierta > 15 ? '#FEE2E2' : '#FEF3C7',
                                color: o.dias_abierta > 15 ? '#991B1B' : '#92400E',
                              }}
                            >
                              {o.dias_abierta === 0 ? 'Hoy' : `Hace ${o.dias_abierta} día(s)`}
                            </span>
                          </td>
                        )}
                        <td>
                          <strong>{o.proveedor_nombre}</strong>
                          {o.tipo_calculo === 'aiu' && <span className="ocr-mini-tag">🏗️ AIU</span>}
                          {o.proveedor_nit && <div className="ocr-sub">{o.proveedor_nit}</div>}
                        </td>
                        <td>{o.area_norm}</td>
                        <td style={{ maxWidth: '230px' }}>
                          <div className="ocr-ellipsis" title={o.primer_item}>
                            {o.primer_item || 'Sin detalle'}
                          </div>
                          <div className="ocr-sub">{o.items_count} ítem(s){o.cotizacion_no ? ` · Cot: ${o.cotizacion_no}` : ''}</div>
                        </td>
                        <td>{o.forma_pago_norm}</td>
                        <td style={{ textAlign: 'right', fontWeight: 700, whiteSpace: 'nowrap' }}>
                          {fmtMoney(o.total, o.moneda_code)}
                        </td>
                        <td>
                          <span className="ocr-st-badge" style={{ background: st.bg, color: st.color }}>
                            {st.icon} {st.label}
                          </span>
                        </td>
                        <td className="no-print">
                          <div className="ocr-actions">
                            <button
                              type="button"
                              className="ocr-xs"
                              title="Ver Orden Oficial"
                              onClick={() => onOpenPreview && onOpenPreview(o.id)}
                            >
                              👁️
                            </button>
                            <button
                              type="button"
                              className="ocr-xs excel"
                              title="Descargar Excel CP-F-CWB-01"
                              onClick={() => window.open(`/api/ordenes-compra?id=${o.id}&action=download`, '_blank')}
                            >
                              📗
                            </button>
                            {onEditOrden && (
                              <button
                                type="button"
                                className="ocr-xs"
                                title="Editar Orden"
                                onClick={() => onEditOrden(o.id)}
                              >
                                ✏️
                              </button>
                            )}
                            {(o.estado === 'emitida' || o.estado === 'borrador') && onQuickStatus && (
                              <button
                                type="button"
                                className="ocr-xs ok"
                                title="Marcar como Hecha / Aprobada"
                                onClick={async () => {
                                  await onQuickStatus(o.id, 'aprobada');
                                  fetchReport();
                                }}
                              >
                                ✅ Aprobar
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* =====================================================================
          SECCIÓN 2: REPORTE MENSUAL — ÓRDENES ENVIADAS E INVERSIÓN POR MES
      ===================================================================== */}
      <section className="ocr-card">
        <div className="ocr-head">
          <div>
            <h2>📅 2. Órdenes Enviadas e Inversión por Mes</h2>
            <p>Evolución mensual de la cantidad de órdenes tramitadas (barras) frente al monto total comprado en millones de pesos (línea).</p>
          </div>
          <span className="ocr-count-chip">{porMes.length} meses con movimiento</span>
        </div>

        <div className="ocr-body">
          {mounted && porMes.length > 0 ? (
            <div style={{ width: '100%', height: 340, marginBottom: '20px' }}>
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={porMes} margin={{ top: 10, right: 20, left: 4, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EFE6DD" />
                  <XAxis dataKey="labelCorto" tick={{ fontSize: 12, fill: '#4A3A31' }} />
                  <YAxis
                    yAxisId="left"
                    tick={{ fontSize: 12, fill: '#3D1F14' }}
                    label={{ value: 'Cant. Órdenes', angle: -90, position: 'insideLeft', style: { fontSize: 11, fill: '#6B3A2A' } }}
                  />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    tick={{ fontSize: 12, fill: '#B45309' }}
                    tickFormatter={(v) => `$${v}M`}
                  />
                  <RechartsTooltip
                    formatter={(value, name) => {
                      if (String(name).includes('Millones')) return [`$ ${Number(value).toLocaleString('es-CO')} Millones COP`, name];
                      return [`${value} órdenes`, name];
                    }}
                    contentStyle={{ borderRadius: '12px', border: '1px solid #D4A847', background: '#FFFDF9' }}
                  />
                  <Legend />
                  <Bar yAxisId="left" dataKey="aprobadas" stackId="oc" name="Hechas / Aprobadas" fill="#6B3A2A" radius={[0, 0, 0, 0]} maxBarSize={38} />
                  <Bar yAxisId="left" dataKey="emitidas" stackId="oc" name="Emitidas" fill="#F59E0B" radius={[4, 4, 0, 0]} maxBarSize={38} />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="total_millones_cop"
                    name="Inversión (Millones COP)"
                    stroke="#15803D"
                    strokeWidth={3}
                    dot={{ r: 4, fill: '#15803D' }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p style={{ textAlign: 'center', padding: '20px', color: '#6B5B52' }}>No hay datos mensuales para graficar con los filtros actuales.</p>
          )}

          {/* Tabla Mensual */}
          <div className="ocr-table-wrap" style={{ maxHeight: '420px', overflowY: 'auto' }}>
            <table className="ocr-table">
              <thead>
                <tr>
                  <th>Mes</th>
                  <th style={{ textAlign: 'center' }}>Total Enviadas</th>
                  <th style={{ textAlign: 'center' }}>✅ Hechas</th>
                  <th style={{ textAlign: 'center' }}>📤 Emitidas</th>
                  <th style={{ textAlign: 'center' }}>🚫 Anuladas</th>
                  <th style={{ textAlign: 'right' }}>Subtotal (COP)</th>
                  <th style={{ textAlign: 'right' }}>IVA + AIU (COP)</th>
                  <th style={{ textAlign: 'right' }}>Total Comprado (COP)</th>
                  <th style={{ textAlign: 'right' }}>Ticket Promedio</th>
                  <th style={{ textAlign: 'center' }}>Var. vs Mes Ant.</th>
                  <th className="no-print" style={{ textAlign: 'center' }}>Detalle</th>
                </tr>
              </thead>
              <tbody>
                {porMesRecienteTabla.map((m) => {
                  const range = getMonthDateRange(m.ym);
                  return (
                    <tr key={m.ym}>
                      <td><strong>{m.label}</strong></td>
                      <td style={{ textAlign: 'center', fontWeight: 800 }}>{m.total_ordenes}</td>
                      <td style={{ textAlign: 'center', color: '#15803D', fontWeight: 700 }}>{m.aprobadas}</td>
                      <td style={{ textAlign: 'center', color: m.emitidas > 0 ? '#B45309' : '#9B8B82', fontWeight: m.emitidas > 0 ? 800 : 400 }}>
                        {m.emitidas + m.borrador}
                      </td>
                      <td style={{ textAlign: 'center', color: m.anuladas > 0 ? '#B91C1C' : '#9B8B82' }}>{m.anuladas}</td>
                      <td style={{ textAlign: 'right' }}>{fmtMoney(m.subtotal_cop)}</td>
                      <td style={{ textAlign: 'right' }}>{fmtMoney(m.iva_cop + m.aiu_cop)}</td>
                      <td style={{ textAlign: 'right', fontWeight: 800, color: '#3D1F14' }}>
                        {fmtMoney(m.total_cop)}
                        {m.total_usd > 0 && <div className="ocr-sub">+ {fmtMoney(m.total_usd, 'USD')}</div>}
                      </td>
                      <td style={{ textAlign: 'right' }}>{fmtMoney(m.ticket_promedio_cop)}</td>
                      <td style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>
                        {m.variacion_ordenes_pct === null ? (
                          <span className="ocr-sub">—</span>
                        ) : (
                          <span
                            style={{
                              fontWeight: 700,
                              fontSize: '0.78rem',
                              color: m.variacion_ordenes_pct >= 0 ? '#15803D' : '#B45309',
                            }}
                          >
                            {m.variacion_ordenes_pct >= 0 ? '▲' : '▼'} {Math.abs(m.variacion_ordenes_pct)}% OC
                          </span>
                        )}
                      </td>
                      <td className="no-print" style={{ textAlign: 'center' }}>
                        {onJumpToSearch && range.desde && (
                          <button
                            type="button"
                            className="ocr-xs"
                            title={`Ver todas las órdenes de ${m.label}`}
                            onClick={() => onJumpToSearch({ desde: range.desde, hasta: range.hasta })}
                          >
                            🔎 Ver OCs
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* =====================================================================
          SECCIÓN 3 Y 4: TOP PROVEEDORES + GASTO POR ÁREA / PDV
      ===================================================================== */}
      <div className="ocr-two-col">
        {/* TOP PROVEEDORES */}
        <section className="ocr-card">
          <div className="ocr-head">
            <div>
              <h2>🏢 3. Top 15 Proveedores</h2>
              <p>Concentración de compras por proveedor y frecuencia de pedidos.</p>
            </div>
            <div className="ocr-toggle-group no-print">
              <button
                type="button"
                className={provRankMode === 'monto' ? 'active' : ''}
                onClick={() => setProvRankMode('monto')}
              >
                💰 Por Monto
              </button>
              <button
                type="button"
                className={provRankMode === 'frecuencia' ? 'active' : ''}
                onClick={() => setProvRankMode('frecuencia')}
              >
                📦 Por N° Órdenes
              </button>
            </div>
          </div>

          <div className="ocr-body">
            {mounted && provRanking.length > 0 && (
              <div style={{ width: '100%', height: 270, marginBottom: '14px' }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={provRanking.slice(0, 8).map((p) => ({
                      nombre: p.proveedor_nombre.length > 18 ? p.proveedor_nombre.slice(0, 18) + '…' : p.proveedor_nombre,
                      valor_millones: Math.round((p.total_cop / 1000000) * 10) / 10,
                      ordenes: p.ordenes_count,
                    }))}
                    layout="vertical"
                    margin={{ top: 4, right: 18, left: 10, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#EFE6DD" />
                    <XAxis type="number" tick={{ fontSize: 11 }} />
                    <YAxis dataKey="nombre" type="category" width={130} tick={{ fontSize: 11, fill: '#3D1F14' }} />
                    <RechartsTooltip
                      formatter={(v, name) =>
                        String(name).includes('Millones') ? [`$ ${v} Millones COP`, name] : [`${v} órdenes`, name]
                      }
                    />
                    {provRankMode === 'monto' ? (
                      <Bar dataKey="valor_millones" name="Compras (Millones COP)" fill="#6B3A2A" radius={[0, 6, 6, 0]} />
                    ) : (
                      <Bar dataKey="ordenes" name="Cantidad de Órdenes" fill="#D4A847" radius={[0, 6, 6, 0]} />
                    )}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}

            <div className="ocr-table-wrap" style={{ maxHeight: '380px', overflowY: 'auto' }}>
              <table className="ocr-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Proveedor</th>
                    <th style={{ textAlign: 'center' }}>Órdenes</th>
                    <th style={{ textAlign: 'right' }}>Total (COP)</th>
                    <th style={{ textAlign: 'center' }}>%</th>
                    <th className="no-print"></th>
                  </tr>
                </thead>
                <tbody>
                  {provRanking.map((p, i) => (
                    <tr key={p.proveedor_nombre}>
                      <td><strong>{i + 1}</strong></td>
                      <td>
                        <strong>{p.proveedor_nombre}</strong>
                        {p.tipo_calculo === 'aiu' && <span className="ocr-mini-tag">AIU</span>}
                        <div className="ocr-sub">
                          {p.proveedor_nit ? `NIT ${p.proveedor_nit} · ` : ''}{p.forma_pago}
                        </div>
                      </td>
                      <td style={{ textAlign: 'center', fontWeight: 700 }}>{p.ordenes_count}</td>
                      <td style={{ textAlign: 'right', fontWeight: 700 }}>
                        {fmtMoney(p.total_cop)}
                        {p.total_usd > 0 && <div className="ocr-sub">+ {fmtMoney(p.total_usd, 'USD')}</div>}
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <span className="ocr-pct-pill">{p.participacion_pct}%</span>
                      </td>
                      <td className="no-print">
                        {onJumpToSearch && (
                          <button
                            type="button"
                            className="ocr-xs"
                            title="Ver órdenes de este proveedor"
                            onClick={() =>
                              onJumpToSearch({
                                proveedorId: p.proveedor_id || '',
                                proveedorNombre: p.proveedor_nombre,
                              })
                            }
                          >
                            🔎
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* GASTO POR ÁREA / PDV */}
        <section className="ocr-card">
          <div className="ocr-head">
            <div>
              <h2>📍 4. Órdenes e Inversión por Área / PDV</h2>
              <p>Distribución consolidada del gasto por departamento o punto de venta solicitante.</p>
            </div>
            <span className="ocr-count-chip">{porArea.length} áreas / sedes</span>
          </div>

          <div className="ocr-body">
            <div className="ocr-table-wrap" style={{ maxHeight: '664px', overflowY: 'auto' }}>
              <table className="ocr-table">
                <thead>
                  <tr>
                    <th>Área / Punto de Venta</th>
                    <th style={{ textAlign: 'center' }}>Órdenes</th>
                    <th style={{ textAlign: 'right' }}>Inversión (COP)</th>
                    <th style={{ width: '125px' }}>Participación</th>
                  </tr>
                </thead>
                <tbody>
                  {porArea.slice(0, 20).map((a) => (
                    <tr
                      key={a.area}
                      style={{ cursor: 'pointer' }}
                      onClick={() => setFArea(fArea === a.area ? 'all' : a.area)}
                      title="Haz clic para filtrar el reporte por esta área/PDV"
                    >
                      <td>
                        <strong>{a.area}</strong>
                        <div className="ocr-sub">
                          Ticket prom: {fmtMoney(a.ticket_promedio_cop)}
                          {a.emitidas_count > 0 && (
                            <span style={{ color: '#B45309', fontWeight: 700 }}> · {a.emitidas_count} emitida(s)</span>
                          )}
                        </div>
                      </td>
                      <td style={{ textAlign: 'center', fontWeight: 700 }}>{a.ordenes_count}</td>
                      <td style={{ textAlign: 'right', fontWeight: 700 }}>
                        {fmtMoney(a.total_cop)}
                        {a.total_usd > 0 && <div className="ocr-sub">+ {fmtMoney(a.total_usd, 'USD')}</div>}
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <div className="ocr-bar-track" style={{ flex: 1, marginTop: 0 }}>
                            <div
                              className="ocr-bar-fill"
                              style={{ width: `${Math.min(100, Math.max(4, a.participacion_pct))}%`, background: '#6B3A2A' }}
                            />
                          </div>
                          <span style={{ fontSize: '0.76rem', fontWeight: 700, minWidth: '38px', textAlign: 'right' }}>
                            {a.participacion_pct}%
                          </span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>

      {/* =====================================================================
          SECCIÓN 5: CONDICIONES DE PAGO Y COMPARATIVA IVA ESTÁNDAR VS AIU
      ===================================================================== */}
      <div className="ocr-two-col">
        {/* CONDICIONES DE PAGO */}
        <section className="ocr-card">
          <div className="ocr-head">
            <div>
              <h2>💳 5. Condiciones de Pago (Flujo de Caja)</h2>
              <p>Proporción de compras negociadas a crédito frente a contado y anticipos.</p>
            </div>
          </div>
          <div className="ocr-body">
            {mounted && porFormaPago.length > 0 && (
              <div style={{ width: '100%', height: 220, marginBottom: '10px' }}>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={porFormaPago}
                      dataKey="ordenes_count"
                      nameKey="forma_pago"
                      cx="50%"
                      cy="50%"
                      innerRadius={48}
                      outerRadius={80}
                      paddingAngle={2}
                    >
                      {porFormaPago.map((entry, index) => (
                        <Cell key={entry.forma_pago} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <RechartsTooltip formatter={(v) => [`${v} órdenes`, 'Cantidad']} />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}

            <div className="ocr-table-wrap">
              <table className="ocr-table">
                <thead>
                  <tr>
                    <th>Condición de Pago</th>
                    <th style={{ textAlign: 'center' }}>Órdenes</th>
                    <th style={{ textAlign: 'center' }}>% OC</th>
                    <th style={{ textAlign: 'right' }}>Total (COP)</th>
                  </tr>
                </thead>
                <tbody>
                  {porFormaPago.map((p) => (
                    <tr key={p.forma_pago}>
                      <td><strong>{p.forma_pago}</strong></td>
                      <td style={{ textAlign: 'center', fontWeight: 700 }}>{p.ordenes_count}</td>
                      <td style={{ textAlign: 'center' }}>{p.participacion_ordenes_pct}%</td>
                      <td style={{ textAlign: 'right', fontWeight: 700 }}>{fmtMoney(p.total_cop)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* COMPARATIVA TRIBUTARIA IVA VS AIU */}
        <section className="ocr-card">
          <div className="ocr-head">
            <div>
              <h2>🏗️ 6. Desglose Tributario: IVA Estándar vs Contratistas AIU</h2>
              <p>Comparación financiera entre órdenes comerciales estándar y contratos de obra/mantenimiento con AIU.</p>
            </div>
          </div>
          <div className="ocr-body">
            <div className="ocr-table-wrap">
              <table className="ocr-table">
                <thead>
                  <tr>
                    <th>Régimen</th>
                    <th style={{ textAlign: 'center' }}>Órdenes</th>
                    <th style={{ textAlign: 'right' }}>Base Neta</th>
                    <th style={{ textAlign: 'right' }}>Recargo AIU</th>
                    <th style={{ textAlign: 'right' }}>IVA</th>
                    <th style={{ textAlign: 'right' }}>Total (COP)</th>
                  </tr>
                </thead>
                <tbody>
                  {porRegimen.map((r) => (
                    <tr key={r.tipo}>
                      <td>
                        <strong>{r.tipo === 'aiu' ? '🏗️ ' : '📊 '}{r.label}</strong>
                        <div className="ocr-sub">{r.participacion_pct}% del gasto COP</div>
                      </td>
                      <td style={{ textAlign: 'center', fontWeight: 800 }}>{r.ordenes_count}</td>
                      <td style={{ textAlign: 'right' }}>{fmtMoney(r.base_neta_cop)}</td>
                      <td style={{ textAlign: 'right', color: r.aiu_recargo_cop > 0 ? '#B45309' : '#9B8B82', fontWeight: 700 }}>
                        {fmtMoney(r.aiu_recargo_cop)}
                      </td>
                      <td style={{ textAlign: 'right' }}>{fmtMoney(r.iva_cop)}</td>
                      <td style={{ textAlign: 'right', fontWeight: 800, color: '#3D1F14' }}>{fmtMoney(r.total_cop)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="ocr-summary-callout">
              <div>
                <strong>📌 Resumen Financiero Consolidado (COP):</strong>
              </div>
              <div className="ocr-callout-grid">
                <div><span>Subtotal Bruto:</span> <strong>{fmtMoney(k.subtotal_cop)}</strong></div>
                <div><span>Descuentos:</span> <strong>- {fmtMoney(k.descuento_cop)}</strong></div>
                <div><span>Administración / Imprev. / Utilidad (AIU):</span> <strong>{fmtMoney(k.aiu_recargo_cop)}</strong></div>
                <div><span>IVA Facturado:</span> <strong>{fmtMoney(k.iva_cop)}</strong></div>
                <div><span>Transporte / Fletes:</span> <strong>{fmtMoney(k.transporte_cop)}</strong></div>
                <div><span>Total Neto Vigente:</span> <strong style={{ color: '#6B3A2A' }}>{fmtMoney(k.total_cop)}</strong></div>
              </div>
            </div>
          </div>
        </section>
      </div>

      <style jsx>{`
        .ocr-wrap { display: flex; flex-direction: column; gap: 16px; }
        .ocr-err {
          background: #FEE2E2; border: 1px solid #FCA5A5; color: #991B1B;
          padding: 12px 16px; border-radius: 12px; font-weight: 600;
        }
        .ocr-card {
          background: #fff; border: 1px solid var(--color-border); border-radius: 16px;
          overflow: hidden; box-shadow: 0 2px 10px rgba(44,24,16,0.04);
        }
        .ocr-head {
          padding: 14px 18px; background: #FAF5EF; border-bottom: 1px solid var(--color-border);
          display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap;
        }
        .ocr-head h2 { margin: 0; font-size: 1.02rem; color: #3D1F14; }
        .ocr-head p { margin: 3px 0 0; font-size: 0.79rem; color: var(--color-text-secondary); }
        .ocr-body { padding: 16px 18px; }

        .ocr-filters-grid {
          padding: 14px 18px 10px; display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px;
          background: #FFFDF9;
        }
        @media (max-width: 1000px) { .ocr-filters-grid { grid-template-columns: repeat(2, 1fr); } }
        @media (max-width: 560px) { .ocr-filters-grid { grid-template-columns: 1fr; } }

        .ocr-f label { display: block; font-size: 0.75rem; font-weight: 700; color: #3D1F14; margin-bottom: 4px; }
        .ocr-f select, .ocr-f input[type="date"] {
          width: 100%; padding: 7px 10px; border: 1px solid var(--color-border);
          border-radius: 9px; font-size: 0.83rem; background: #fff; color: #2C1810; font-family: inherit;
        }
        .ocr-f select:focus, .ocr-f input[type="date"]:focus { outline: none; border-color: #B8922E; }

        .ocr-quick-ranges {
          padding: 0 18px 12px; background: #FFFDF9; display: flex; gap: 6px;
          align-items: center; flex-wrap: wrap;
        }
        .ocr-qr-lbl { font-size: 0.76rem; font-weight: 700; color: #6B5B52; margin-right: 4px; }
        .ocr-quick-ranges button {
          border: 1px solid var(--color-border); background: #FAF5EF; color: #3D1F14;
          border-radius: 999px; padding: 4px 11px; font-size: 0.75rem; font-weight: 700; cursor: pointer;
        }
        .ocr-quick-ranges button:hover { border-color: #B8922E; background: #FEF3C7; }
        .ocr-quick-ranges button.ocr-qr-clear {
          background: #FEE2E2; border-color: #FECACA; color: #991B1B;
        }

        .ocr-btn {
          border: none; border-radius: 10px; padding: 8px 13px; font-weight: 700;
          font-size: 0.82rem; cursor: pointer; font-family: inherit;
        }
        .ocr-btn-primary { background: #6B3A2A; color: #fff; }
        .ocr-btn-primary:hover { background: #4A2518; }
        .ocr-btn-excel { background: #15803D; color: #fff; }
        .ocr-btn-excel:hover { background: #166534; }
        .ocr-btn-excel:disabled { opacity: 0.6; cursor: wait; }
        .ocr-btn-sec { background: #F5EDE4; color: #3D1F14; border: 1px solid var(--color-border); }

        .ocr-kpi-grid {
          display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px;
        }
        @media (max-width: 980px) { .ocr-kpi-grid { grid-template-columns: repeat(2, 1fr); } }
        @media (max-width: 580px) { .ocr-kpi-grid { grid-template-columns: 1fr; } }

        .ocr-kpi {
          background: #fff; border: 1px solid var(--color-border); border-radius: 14px;
          padding: 14px 16px; display: flex; flex-direction: column; gap: 3px;
          box-shadow: 0 2px 8px rgba(44,24,16,0.03);
        }
        .ocr-kpi-warn { background: linear-gradient(180deg, #FFFBEB 0%, #FFFFFF 100%); border-color: #FCD34D; }
        .ocr-kpi-lbl { font-size: 0.77rem; font-weight: 700; color: #6B5B52; }
        .ocr-kpi-val { font-size: 1.35rem; color: #2C1810; line-height: 1.2; }
        .ocr-kpi-sub { font-size: 0.75rem; color: #6B5B52; }

        .ocr-peak-pill {
          background: #FEF3C7; border: 1px solid #F59E0B; color: #78350F;
          padding: 5px 12px; border-radius: 999px; font-size: 0.78rem;
        }
        .ocr-count-chip {
          background: #3D1F14; color: #E8C96A; padding: 4px 11px; border-radius: 999px;
          font-size: 0.76rem; font-weight: 700;
        }

        .ocr-status-cards {
          display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 16px;
        }
        @media (max-width: 960px) { .ocr-status-cards { grid-template-columns: repeat(2, 1fr); } }
        @media (max-width: 540px) { .ocr-status-cards { grid-template-columns: 1fr; } }

        .ocr-st-card {
          border: 1.5px solid var(--color-border); border-radius: 13px; padding: 12px 14px;
          background: #FDFBF8; cursor: pointer; transition: transform 0.12s, box-shadow 0.12s;
        }
        .ocr-st-card:hover { transform: translateY(-1px); box-shadow: 0 6px 14px rgba(44,24,16,0.07); }
        .ocr-st-card.active { background: #FFFBEB; box-shadow: 0 0 0 2px rgba(212,168,71,0.35); }
        .ocr-st-top { display: flex; justify-content: space-between; align-items: center; gap: 6px; margin-bottom: 8px; font-size: 0.8rem; }
        .ocr-st-badge { padding: 3px 9px; border-radius: 999px; font-size: 0.73rem; font-weight: 700; white-space: nowrap; }
        .ocr-st-num { font-size: 1.15rem; font-weight: 800; color: #2C1810; }
        .ocr-st-money { font-size: 0.8rem; color: #5C493E; font-weight: 600; margin-top: 2px; }

        .ocr-bar-track {
          width: 100%; height: 7px; background: #EFE6DD; border-radius: 999px; overflow: hidden; margin-top: 8px;
        }
        .ocr-bar-fill { height: 100%; border-radius: 999px; }

        .ocr-subtabs {
          display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 12px;
          border-bottom: 1px solid var(--color-border); padding-bottom: 10px;
        }
        .ocr-subtabs button {
          border: 1px solid var(--color-border); background: #FAF5EF; color: #3D1F14;
          padding: 6px 12px; border-radius: 9px; font-size: 0.8rem; font-weight: 700; cursor: pointer;
        }
        .ocr-subtabs button.active { background: #3D1F14; color: #E8C96A; border-color: #3D1F14; }

        .ocr-empty-box {
          background: #FAF5EF; border: 1px dashed #D4A847; border-radius: 12px;
          padding: 22px 16px; text-align: center; color: #4A3A31; font-size: 0.88rem;
        }
        .ocr-link-btn {
          border: none; background: none; color: #6B3A2A; font-weight: 800;
          text-decoration: underline; cursor: pointer;
        }

        .ocr-table-wrap { overflow-x: auto; }
        .ocr-table { width: 100%; border-collapse: collapse; font-size: 0.82rem; }
        .ocr-table th {
          background: #3D1F14; color: #fff; padding: 8px 9px; text-align: left;
          font-size: 0.76rem; font-weight: 600; position: sticky; top: 0; z-index: 2;
        }
        .ocr-table td { padding: 8px 9px; border-bottom: 1px solid #EFE6DD; vertical-align: middle; }
        .ocr-table tbody tr:hover { background: #FDF9F4; }
        .ocr-sub { font-size: 0.72rem; color: #7A6A60; margin-top: 2px; }
        .ocr-ellipsis { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 225px; }
        .ocr-mini-tag {
          margin-left: 6px; background: #FEF3C7; color: #92400E; padding: 1px 6px;
          border-radius: 6px; font-size: 0.69rem; font-weight: 700;
        }
        .ocr-age-pill { padding: 3px 8px; border-radius: 999px; font-size: 0.73rem; font-weight: 700; white-space: nowrap; }
        .ocr-pct-pill {
          background: #FAF5EF; border: 1px solid #E2D5C8; padding: 2px 7px;
          border-radius: 999px; font-size: 0.73rem; font-weight: 700;
        }

        .ocr-actions { display: flex; gap: 4px; justify-content: center; flex-wrap: nowrap; }
        .ocr-xs {
          border: 1px solid var(--color-border); background: #FAF5EF; color: #3D1F14;
          border-radius: 7px; padding: 4px 8px; font-size: 0.74rem; font-weight: 700; cursor: pointer;
          white-space: nowrap;
        }
        .ocr-xs.excel { background: #DCFCE7; border-color: #86EFAC; color: #166534; }
        .ocr-xs.ok { background: #FEF9C3; border-color: #FDE047; color: #854D0E; }

        .ocr-two-col { display: grid; grid-template-columns: 1.08fr 1fr; gap: 16px; }
        @media (max-width: 1024px) { .ocr-two-col { grid-template-columns: 1fr; } }

        .ocr-toggle-group { display: flex; gap: 4px; }
        .ocr-toggle-group button {
          border: 1px solid var(--color-border); background: #fff; color: #3D1F14;
          padding: 5px 10px; border-radius: 8px; font-size: 0.76rem; font-weight: 700; cursor: pointer;
        }
        .ocr-toggle-group button.active { background: #3D1F14; color: #E8C96A; border-color: #3D1F14; }

        .ocr-summary-callout {
          margin-top: 14px; background: #FAF5EF; border: 1px solid #E2D5C8;
          border-radius: 12px; padding: 12px 14px; font-size: 0.82rem;
        }
        .ocr-callout-grid {
          margin-top: 8px; display: grid; grid-template-columns: 1fr 1fr; gap: 6px 14px;
        }
        @media (max-width: 580px) { .ocr-callout-grid { grid-template-columns: 1fr; } }
        .ocr-callout-grid div { display: flex; justify-content: space-between; border-bottom: 1px dashed #E2D5C8; padding-bottom: 3px; }

        @media print {
          .no-print { display: none !important; }
          .ocr-card { break-inside: avoid; box-shadow: none; border: 1px solid #ccc; margin-bottom: 12px; }
        }
      `}</style>
    </div>
  );
}
