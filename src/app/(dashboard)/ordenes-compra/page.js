'use client';

import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { processSignatureImageFile, trimSignatureCanvas } from '@/lib/signatureUtils';
import { checkClientActionPermission } from '@/lib/permissions-config';
import OrdenesCompraReportes from '@/components/OrdenesCompraReportes';

const UNIDADES = ['UND', 'CAJA', 'PAQ', 'KG', 'LT', 'MT', 'GLB', 'SERV', 'JGO', 'ROLLO', 'BOLSA', 'GAL'];
const FORMAS_PAGO = [
  'Contado',
  'Crédito',
  'Crédito 15 días',
  'Crédito 30 días',
  'Crédito 45 días',
  'Crédito 60 días',
  'Anticipo 50% - Saldo contra entrega',
  'Transferencia bancaria',
];
const MONEDAS = ['Pesos', 'Dólares (USD)', 'Euros (EUR)'];

const ITEM_VACIO = () => ({
  _key: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
  descripcion: '',
  unidad: 'UND',
  cantidad: 1,
  valor_unitario: '',
  descuento_pct: 0,
  iva_pct: 19,
  imagen_url: '',
  imagen_nombre: '',
});

const ESTADOS_OC = {
  borrador: { label: 'Borrador', bg: '#F3F4F6', color: '#4B5563', icon: '📝' },
  emitida: { label: 'Emitida', bg: '#FEF9C3', color: '#B45309', icon: '📤' },
  aprobada: { label: 'Hecha', bg: '#DCFCE7', color: '#15803D', icon: '✅' },
  anulada: { label: 'Anulada', bg: '#FEE2E2', color: '#B91C1C', icon: '🚫' },
};

function numeroALetrasCliente(num, moneda = 'Pesos') {
  const n = Math.round(Number(num) || 0);
  const sufijo = String(moneda).toLowerCase().includes('usd')
    ? 'DÓLARES AMERICANOS (USD)'
    : String(moneda).toLowerCase().includes('eur')
    ? 'EUROS (EUR)'
    : 'PESOS M/CTE';
  if (n <= 0) return `CERO ${sufijo}`;

  const u = ['', 'UN', 'DOS', 'TRES', 'CUATRO', 'CINCO', 'SEIS', 'SIETE', 'OCHO', 'NUEVE'];
  const esp = ['DIEZ', 'ONCE', 'DOCE', 'TRECE', 'CATORCE', 'QUINCE', 'DIECISÉIS', 'DIECISIETE', 'DIECIOCHO', 'DIECINUEVE'];
  const dec = ['', 'DIEZ', 'VEINTE', 'TREINTA', 'CUARENTA', 'CINCUENTA', 'SESENTA', 'SETENTA', 'OCHENTA', 'NOVENTA'];
  const cen = ['', 'CIENTO', 'DOSCIENTOS', 'TRESCIENTOS', 'CUATROCIENTOS', 'QUINIENTOS', 'SEISCIENTOS', 'SETECIENTOS', 'OCHOCIENTOS', 'NOVECIENTOS'];

  const menorMil = (v) => {
    if (v === 0) return '';
    if (v === 100) return 'CIEN';
    const c = Math.floor(v / 100);
    const r = v % 100;
    let t = cen[c];
    if (r > 0) {
      if (t) t += ' ';
      if (r < 10) t += u[r];
      else if (r < 20) t += esp[r - 10];
      else if (r < 30) t += r === 20 ? 'VEINTE' : 'VEINTI' + u[r - 20];
      else t += dec[Math.floor(r / 10)] + (r % 10 > 0 ? ' Y ' + u[r % 10] : '');
    }
    return t;
  };

  let resto = n;
  const partes = [];
  const mm = Math.floor(resto / 1000000000);
  resto %= 1000000000;
  if (mm > 0) partes.push(mm === 1 ? 'MIL' : `${menorMil(mm)} MIL`);

  const mill = Math.floor(resto / 1000000);
  resto %= 1000000;
  if (mill > 0) partes.push(mill === 1 && mm === 0 ? 'UN MILLÓN' : `${menorMil(mill)} MILLONES`);
  else if (mm > 0) partes.push('MILLONES');

  const mil = Math.floor(resto / 1000);
  resto %= 1000;
  if (mil > 0) partes.push(mil === 1 ? 'MIL' : `${menorMil(mil)} MIL`);
  if (resto > 0) partes.push(menorMil(resto));

  const dePrep = resto === 0 && (mill > 0 || mm > 0) ? ' DE' : '';
  return `${partes.join(' ')}${dePrep} ${sufijo}`.replace(/\s+/g, ' ').trim();
}

function fmtMoney(val, moneda = 'Pesos') {
  const n = Number(val) || 0;
  const m = String(moneda || '').toLowerCase();
  const prefix = m.includes('eur') ? '€ ' : m.includes('usd') ? 'US$ ' : '$ ';
  return prefix + n.toLocaleString('es-CO', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

export default function OrdenesCompraPage() {
  const todayStr = new Date().toISOString().slice(0, 10);

  // 5 Pestañas: 'buscar' | 'pendientes' | 'proveedores' | 'reportes' | 'form'
  const [activeTab, setActiveTab] = useState('buscar');

  // KPIs globales + catálogos
  const [globalKpis, setGlobalKpis] = useState({
    total_ordenes: 0,
    hechas_count: 0,
    pendientes_count: 0,
    anuladas_count: 0,
    monto_total_pesos: 0,
    total_proveedores: 0,
  });
  const [pendientesList, setPendientesList] = useState([]);
  const [pendientesLoading, setPendientesLoading] = useState(false);
  const [proveedoresCat, setProveedoresCat] = useState([]);
  const [areasList, setAreasList] = useState([]);
  const [pdvsList, setPdvsList] = useState([]);
  const [currentUser, setCurrentUser] = useState(null);

  // ========= PANEL DE BÚSQUEDA DE ÓRDENES =========
  const [ordenes, setOrdenes] = useState([]);
  const [loadingList, setLoadingList] = useState(true);
  const [ordenesInitialized, setOrdenesInitialized] = useState(false);
  const [ordenesSlowSync, setOrdenesSlowSync] = useState(false);
  const [ocPage, setOcPage] = useState(1);
  const [ocTotalPages, setOcTotalPages] = useState(1);
  const [ocTotalFiltered, setOcTotalFiltered] = useState(0);
  const [ocSumFiltered, setOcSumFiltered] = useState(0);
  const ordenesAbortRef = useRef(null);
  const ordenesInitRef = useRef(false);

  const [fQuick, setFQuick] = useState('');
  const [fNumero, setFNumero] = useState('');
  const [fProveedor, setFProveedor] = useState('');
  const [fProveedorId, setFProveedorId] = useState('');
  const [fProveedorBadge, setFProveedorBadge] = useState('');
  const [fItem, setFItem] = useState('');
  const [fArea, setFArea] = useState('');
  const [fEstado, setFEstado] = useState('todas');
  const [fTipoCalculo, setFTipoCalculo] = useState('todos');
  const [fDesde, setFDesde] = useState('');
  const [fHasta, setFHasta] = useState('');
  const [fSort, setFSort] = useState('relevancia');

  // ========= DIRECTORIO DE PROVEEDORES =========
  const [provList, setProvList] = useState([]);
  const [provLoading, setProvLoading] = useState(false);
  const [provInitialized, setProvInitialized] = useState(false);
  const [provQ, setProvQ] = useState('');
  const [provSort, setProvSort] = useState('ordenes');
  const [provPage, setProvPage] = useState(1);
  const [provTotalPages, setProvTotalPages] = useState(1);
  const [provTotal, setProvTotal] = useState(0);
  const [provModal, setProvModal] = useState(null); // null | { id?, nombre, nit, direccion, telefono, email, contacto, forma_pago, moneda, alias_busqueda, notas }
  const provAbortRef = useRef(null);
  const provInitRef = useRef(false);

  // ========= FORMULARIO NUEVA / EDITAR OC =========
  const [editingId, setEditingId] = useState(null);
  const [selectedProvId, setSelectedProvId] = useState(null);
  const [provDropdownOpen, setProvDropdownOpen] = useState(false);
  const [numeroOc, setNumeroOc] = useState('OC-02113');
  const [suggestedNextOc, setSuggestedNextOc] = useState('OC-02113');
  const [serverCanEditNumeroOc, setServerCanEditNumeroOc] = useState(false);
  const [numeroOcTouched, setNumeroOcTouched] = useState(false);
  const [inlineEditOc, setInlineEditOc] = useState(null); // null | { id, value, saving }
  const [confirmGenerateModal, setConfirmGenerateModal] = useState(null); // null | { downloadAfter, suggestedNext, chosenNumero }
  const [proveedorNombre, setProveedorNombre] = useState('');
  const [proveedorNit, setProveedorNit] = useState('');
  const [proveedorDireccion, setProveedorDireccion] = useState('');
  const [proveedorTelefono, setProveedorTelefono] = useState('');
  const [fechaPedido, setFechaPedido] = useState(todayStr);
  const [fechaEntrega, setFechaEntrega] = useState('');
  const [lugarEntrega, setLugarEntrega] = useState('Vía 40 #85-999, Parque Industrial Logika Vía 40 - Barranquilla');
  const [cotizacionNo, setCotizacionNo] = useState('');
  const [formaPago, setFormaPago] = useState('Crédito 30 días');
  const [moneda, setMoneda] = useState('Pesos');
  const [items, setItems] = useState([ITEM_VACIO()]);
  const [tipoCalculo, setTipoCalculo] = useState('normal'); // 'normal' | 'aiu'
  const [descuentoGlobalPct, setDescuentoGlobalPct] = useState(0);
  const [transporte, setTransporte] = useState('');
  const [aiuAdminPct, setAiuAdminPct] = useState(10);
  const [aiuImprevPct, setAiuImprevPct] = useState(5);
  const [aiuUtilidadPct, setAiuUtilidadPct] = useState(5);
  const [aiuIvaPct, setAiuIvaPct] = useState(19);
  const [baseIvaAiu, setBaseIvaAiu] = useState('utilidad'); // 'utilidad' | 'aiu_completo'
  const [anexos, setAnexos] = useState([]);
  const [incluirMiniaturasTabla, setIncluirMiniaturasTabla] = useState(true);
  const [autoLetras, setAutoLetras] = useState(true);
  const [customLetras, setCustomLetras] = useState('');
  const [observaciones, setObservaciones] = useState('');
  const [areaSolicitante, setAreaSolicitante] = useState('Administración');
  const [directoraNombre, setDirectoraNombre] = useState('MARILUZ VILLARREAL VÁSQUEZ');
  const [directoraCargo, setDirectoraCargo] = useState('DIRECTORA ADMINISTRATIVA');
  const [firmaAutoriza, setFirmaAutoriza] = useState('');
  const [estadoOc, setEstadoOc] = useState('aprobada');

  // UI feedbacks & modales
  const [saving, setSaving] = useState(false);
  const [uploadingKey, setUploadingKey] = useState(null);
  const [toast, setToast] = useState(null);
  const [apiError, setApiError] = useState('');
  const [previewOrden, setPreviewOrden] = useState(null);
  const [zoomImage, setZoomImage] = useState(null);

  // Pad de firma digital
  const [sigModalOpen, setSigModalOpen] = useState(false);
  const [sigMode, setSigMode] = useState('draw');
  const sigCanvasRef = useRef(null);
  const isDrawingRef = useRef(false);
  const provBoxRef = useRef(null);

  const showToast = (type, text) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 4500);
  };

  const loadMeta = useCallback(async () => {
    try {
      const res = await fetch(`/api/ordenes-compra?action=meta&_t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) {
        const errD = await res.json().catch(() => ({}));
        setApiError(errD.error || `Error ${res.status} cargando estadísticas de Órdenes de Compra`);
        return;
      }
      const m = await res.json();
      setProveedoresCat(m.proveedores || []);
      setAreasList(m.areas || []);
      setPdvsList(m.pdvs || []);
      if (m.kpis) setGlobalKpis(m.kpis);
      if (typeof m.canEditNumeroOc === 'boolean') setServerCanEditNumeroOc(m.canEditNumeroOc);
      if (m.nextNumeroOc) {
        setSuggestedNextOc(m.nextNumeroOc);
        if (!editingId && !numeroOcTouched) setNumeroOc(m.nextNumeroOc);
      }
    } catch (e) {
      console.error(e);
    }
  }, [editingId]);

  const fetchOrdenes = useCallback(async (pageToLoad = 1) => {
    if (ordenesAbortRef.current) {
      ordenesAbortRef.current.abort();
    }
    const controller = new AbortController();
    ordenesAbortRef.current = controller;

    let slowTimer = null;
    if (!ordenesInitRef.current) {
      setLoadingList(true);
    } else {
      slowTimer = setTimeout(() => setOrdenesSlowSync(true), 350);
    }

    try {
      const sp = new URLSearchParams();
      sp.set('page', String(pageToLoad));
      sp.set('limit', '35');
      if (fQuick.trim()) sp.set('q', fQuick.trim());
      if (fNumero.trim()) sp.set('numero', fNumero.trim());
      if (fProveedor.trim()) sp.set('proveedor', fProveedor.trim());
      if (fProveedorId) sp.set('proveedor_id', String(fProveedorId));
      if (fItem.trim()) sp.set('item', fItem.trim());
      if (fArea.trim()) sp.set('area', fArea.trim());
      if (fEstado !== 'todas') sp.set('estado', fEstado);
      if (fTipoCalculo !== 'todos') sp.set('tipo_calculo', fTipoCalculo);
      if (fDesde) sp.set('desde', fDesde);
      if (fHasta) sp.set('hasta', fHasta);
      if (fSort) sp.set('sort', fSort);

      const res = await fetch(`/api/ordenes-compra?${sp.toString()}`, { signal: controller.signal });
      if (!res.ok) {
        const errD = await res.json().catch(() => ({}));
        setApiError(errD.error || `Error ${res.status} consultando Órdenes de Compra`);
        return;
      }
      setApiError('');
      const data = await res.json();
      if (controller.signal.aborted) return;
      setOrdenes(data.ordenes || []);
      setOcTotalFiltered(data.totalFiltered || 0);
      setOcSumFiltered(data.sumFiltered || 0);
      setOcPage(data.page || 1);
      setOcTotalPages(data.totalPages || 1);
      if (typeof data.canEditNumeroOc === 'boolean') setServerCanEditNumeroOc(data.canEditNumeroOc);
      if (data.nextNumeroOc) setSuggestedNextOc(data.nextNumeroOc);
      if (!ordenesInitRef.current) {
        ordenesInitRef.current = true;
        setOrdenesInitialized(true);
      }
    } catch (e) {
      if (e?.name === 'AbortError') return;
      console.error(e);
    } finally {
      if (slowTimer) clearTimeout(slowTimer);
      if (!controller.signal.aborted) {
        setLoadingList(false);
        setOrdenesSlowSync(false);
      }
    }
  }, [fQuick, fNumero, fProveedor, fProveedorId, fItem, fArea, fEstado, fTipoCalculo, fDesde, fHasta, fSort]);

  const fetchProveedores = useCallback(async (pageToLoad = 1) => {
    if (provAbortRef.current) {
      provAbortRef.current.abort();
    }
    const controller = new AbortController();
    provAbortRef.current = controller;

    if (!provInitRef.current) {
      setProvLoading(true);
    }

    try {
      const sp = new URLSearchParams();
      sp.set('page', String(pageToLoad));
      sp.set('limit', '48');
      sp.set('sort', provSort);
      if (provQ.trim()) sp.set('q', provQ.trim());

      const res = await fetch(`/api/ordenes-compra/proveedores?${sp.toString()}`, { signal: controller.signal });
      if (!res.ok) return;
      const data = await res.json();
      if (controller.signal.aborted) return;
      setProvList(data.proveedores || []);
      setProvTotal(data.total || 0);
      setProvPage(data.page || 1);
      setProvTotalPages(data.totalPages || 1);
      if (!provInitRef.current) {
        provInitRef.current = true;
        setProvInitialized(true);
      }
    } catch (e) {
      if (e?.name === 'AbortError') return;
      console.error(e);
    } finally {
      if (!controller.signal.aborted) {
        setProvLoading(false);
      }
    }
  }, [provQ, provSort]);

  const fetchPendientes = useCallback(async () => {
    setPendientesLoading(true);
    try {
      const res = await fetch('/api/ordenes-compra?estado=pendientes&sort=reciente&limit=100');
      if (!res.ok) return;
      const data = await res.json();
      setPendientesList(data.ordenes || []);
    } catch (e) {
      console.error(e);
    } finally {
      setPendientesLoading(false);
    }
  }, []);

  useEffect(() => {
    try {
      const u = JSON.parse(localStorage.getItem('user') || 'null');
      if (u) setCurrentUser(u);
    } catch {}
    if (typeof window !== 'undefined') {
      const t = new URLSearchParams(window.location.search).get('tab');
      if (t && ['buscar', 'pendientes', 'proveedores', 'form', 'reportes'].includes(t)) {
        setActiveTab(t);
      }
    }
    loadMeta();
  }, [loadMeta]);

  useEffect(() => {
    if (activeTab === 'pendientes') {
      fetchPendientes();
    }
  }, [activeTab, fetchPendientes]);

  // Sincronizar con clic desde el menú lateral (ej. "Reporte Órdenes de Compra" vs "Órdenes de Compra")
  useEffect(() => {
    const onSidebarNav = (ev) => {
      const detail = ev?.detail;
      if (detail?.base === '/ordenes-compra') {
        setActiveTab(detail.tab && ['buscar', 'pendientes', 'proveedores', 'form', 'reportes'].includes(detail.tab) ? detail.tab : 'buscar');
      }
    };
    window.addEventListener('crepes-sidebar-nav', onSidebarNav);
    return () => window.removeEventListener('crepes-sidebar-nav', onSidebarNav);
  }, []);

  const changeOcTab = useCallback((nextTab) => {
    setActiveTab(nextTab);
    if (typeof window !== 'undefined') {
      const nextSearch = nextTab === 'reportes' ? '?tab=reportes' : '';
      window.history.replaceState(null, '', `/ordenes-compra${nextSearch}`);
      window.dispatchEvent(new CustomEvent('crepes-url-search-sync', { detail: { search: nextSearch } }));
    }
  }, []);

  // Carga inicial inmediata y debounce sin parpadeo al escribir en filtros
  useEffect(() => {
    if (!ordenesInitRef.current) {
      fetchOrdenes(1);
      return;
    }
    const t = setTimeout(() => {
      fetchOrdenes(1);
    }, 240);
    return () => clearTimeout(t);
  }, [fetchOrdenes]);

  // Carga inicial inmediata y debounce sin parpadeo en directorio de proveedores
  useEffect(() => {
    if (activeTab !== 'proveedores') return;
    if (!provInitRef.current) {
      fetchProveedores(1);
      return;
    }
    const t = setTimeout(() => {
      fetchProveedores(1);
    }, 220);
    return () => clearTimeout(t);
  }, [activeTab, fetchProveedores]);

  // Cerrar dropdown de proveedores en formulario al hacer clic afuera
  useEffect(() => {
    const onDocClick = (e) => {
      if (provBoxRef.current && !provBoxRef.current.contains(e.target)) {
        setProvDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  // Sugerencias de proveedor en el formulario de Nueva Orden
  const matchingSuppliers = useMemo(() => {
    const q = proveedorNombre.trim().toLowerCase();
    if (!q) return proveedoresCat.slice(0, 12);
    return proveedoresCat
      .filter(
        (p) =>
          (p.proveedor_nombre || '').toLowerCase().includes(q) ||
          (p.proveedor_nit || '').toLowerCase().includes(q) ||
          (p.alias_busqueda || '').toLowerCase().includes(q)
      )
      .slice(0, 14);
  }, [proveedoresCat, proveedorNombre]);

  const selectSupplierForForm = (p) => {
    setSelectedProvId(p.id || null);
    setProveedorNombre(p.proveedor_nombre || p.nombre || '');
    setProveedorNit(p.proveedor_nit ?? p.nit ?? '');
    setProveedorDireccion(p.proveedor_direccion ?? p.direccion ?? '');
    setProveedorTelefono(p.proveedor_telefono ?? p.telefono ?? '');
    if (p.forma_pago) setFormaPago(p.forma_pago);
    if (p.moneda) setMoneda(p.moneda);

    if (p.tipo_calculo === 'aiu') {
      setTipoCalculo('aiu');
      setAiuAdminPct(Number(p.aiu_admin_pct) || 10);
      setAiuImprevPct(Number(p.aiu_imprev_pct) || 5);
      setAiuUtilidadPct(Number(p.aiu_utilidad_pct) || 5);
      setAiuIvaPct(p.aiu_iva_pct !== undefined && p.aiu_iva_pct !== null ? Number(p.aiu_iva_pct) : 19);
      setBaseIvaAiu(p.base_iva_aiu === 'aiu_completo' ? 'aiu_completo' : 'utilidad');
      showToast('success', `Régimen AIU (${p.aiu_admin_pct}% / ${p.aiu_imprev_pct}% / ${p.aiu_utilidad_pct}%) activado para este proveedor`);
    } else {
      setTipoCalculo('normal');
    }
    setProvDropdownOpen(false);
  };

  const startNewOcWithSupplier = async (prov) => {
    const r = await fetch('/api/ordenes-compra?action=meta');
    const d = r.ok ? await r.json() : {};
    resetForm(d.nextNumeroOc || numeroOc);
    selectSupplierForForm({
      id: prov.id,
      nombre: prov.nombre,
      nit: prov.nit,
      direccion: prov.direccion,
      telefono: prov.telefono,
      forma_pago: prov.forma_pago,
      moneda: prov.moneda,
      tipo_calculo: prov.tipo_calculo,
      aiu_admin_pct: prov.aiu_admin_pct,
      aiu_imprev_pct: prov.aiu_imprev_pct,
      aiu_utilidad_pct: prov.aiu_utilidad_pct,
      aiu_iva_pct: prov.aiu_iva_pct,
      base_iva_aiu: prov.base_iva_aiu,
    });
    setActiveTab('form');
  };

  const clearOrderFilters = () => {
    setFQuick('');
    setFNumero('');
    setFProveedor('');
    setFProveedorId('');
    setFProveedorBadge('');
    setFItem('');
    setFArea('');
    setFEstado('todas');
    setFTipoCalculo('todos');
    setFDesde('');
    setFHasta('');
  };

  // Cálculos financieros en vivo (IVA Normal vs Formato AIU Contratistas)
  const totales = useMemo(() => {
    const isAiu = tipoCalculo === 'aiu';
    let subtotal = 0;
    let descuentoItems = 0;
    let ivaItems = 0;
    const rows = items.map((it) => {
      const cant = Number(it.cantidad) || 0;
      const unit = Number(it.valor_unitario) || 0;
      const dPct = Math.max(0, Math.min(100, Number(it.descuento_pct) || 0));
      const iPct = isAiu ? 0 : (it.iva_pct !== '' && it.iva_pct !== undefined ? Math.max(0, Number(it.iva_pct) || 0) : 19);
      const bruto = cant * unit;
      const dVal = bruto * (dPct / 100);
      const neto = bruto - dVal;
      const iVal = neto * (iPct / 100);
      subtotal += bruto;
      descuentoItems += dVal;
      ivaItems += iVal;
      return { bruto, dVal, neto, iVal, totalLinea: neto + iVal };
    });

    const dGlob = Math.max(0, Math.min(100, Number(descuentoGlobalPct) || 0));
    const descuento = dGlob > 0 ? subtotal * (dGlob / 100) : descuentoItems;
    const baseNeta = Math.max(0, subtotal - descuento);
    const transpVal = Math.max(0, Number(transporte) || 0);

    let adminVal = 0, imprevVal = 0, utilidadVal = 0, iva = 0, total = 0;
    if (isAiu) {
      adminVal = baseNeta * ((Number(aiuAdminPct) || 0) / 100);
      imprevVal = baseNeta * ((Number(aiuImprevPct) || 0) / 100);
      utilidadVal = baseNeta * ((Number(aiuUtilidadPct) || 0) / 100);
      const baseParaIva = baseIvaAiu === 'aiu_completo' ? (adminVal + imprevVal + utilidadVal) : utilidadVal;
      iva = baseParaIva * ((Number(aiuIvaPct) || 0) / 100);
      total = baseNeta + adminVal + imprevVal + utilidadVal + iva + transpVal;
    } else {
      iva = dGlob > 0 ? ivaItems * (1 - dGlob / 100) : ivaItems;
      total = baseNeta + iva + transpVal;
    }

    const letras = numeroALetrasCliente(total, moneda);
    return { subtotal, descuento, transpVal, adminVal, imprevVal, utilidadVal, iva, total, letras, rows };
  }, [items, moneda, tipoCalculo, descuentoGlobalPct, transporte, aiuAdminPct, aiuImprevPct, aiuUtilidadPct, aiuIvaPct, baseIvaAiu]);

  const uploadImageFile = async (file, targetKey = 'anexo') => {
    if (!file) return null;
    if (!file.type.startsWith('image/') && file.type !== 'application/pdf') {
      showToast('error', 'Solo se permiten imágenes (JPG, PNG, WEBP) o PDF.');
      return null;
    }
    setUploadingKey(targetKey);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('categoria', 'orden_compra');
      fd.append('tipo_documento', 'Soporte Orden de Compra');
      fd.append('observaciones', `Orden de Compra ${numeroOc} - ${proveedorNombre || 'En edición'}`);
      const res = await fetch('/api/uploads', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error subiendo archivo');
      return { url: data.url, nombre: file.name, tipo: file.type };
    } catch (err) {
      showToast('error', err.message || 'No se pudo subir la imagen');
      return null;
    } finally {
      setUploadingKey(null);
    }
  };

  const handleItemChange = (idx, field, value) => {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, [field]: value } : it)));
  };

  const handleItemImageSelect = async (idx, file) => {
    if (!file) return;
    const uploaded = await uploadImageFile(file, `item_${idx}`);
    if (uploaded) {
      setItems((prev) =>
        prev.map((it, i) => (i === idx ? { ...it, imagen_url: uploaded.url, imagen_nombre: uploaded.nombre } : it))
      );
      showToast('success', `Imagen agregada al ítem #${idx + 1}`);
    }
  };

  const handleItemPaste = async (idx, e) => {
    const clipItems = e.clipboardData?.items;
    if (!clipItems) return;
    for (const ci of clipItems) {
      if (ci.type.startsWith('image/')) {
        e.preventDefault();
        const blob = ci.getAsFile();
        if (blob) {
          const namedFile = new File([blob], `captura_item_${idx + 1}.png`, { type: blob.type });
          await handleItemImageSelect(idx, namedFile);
        }
        break;
      }
    }
  };

  const handleAnexosFiles = async (fileList) => {
    if (!fileList || fileList.length === 0) return;
    for (const file of Array.from(fileList)) {
      const uploaded = await uploadImageFile(file, 'anexo_general');
      if (uploaded) setAnexos((prev) => [...prev, uploaded]);
    }
    showToast('success', 'Soporte(s) adjuntado(s) a la orden');
  };

  const addItemRow = () => setItems((prev) => [...prev, ITEM_VACIO()]);
  const duplicateItemRow = (idx) => {
    setItems((prev) => {
      const copy = { ...prev[idx], _key: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}` };
      const next = [...prev];
      next.splice(idx + 1, 0, copy);
      return next;
    });
  };
  const removeItemRow = (idx) => {
    if (items.length <= 1) {
      setItems([ITEM_VACIO()]);
      return;
    }
    setItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const canEditNumeroOc = useMemo(() => {
    if (currentUser) {
      return checkClientActionPermission(currentUser, 'ordenes_compra', 'editar_numero_oc');
    }
    return serverCanEditNumeroOc;
  }, [currentUser, serverCanEditNumeroOc]);

  const handleSaveInlineNumeroOc = async (ordenId) => {
    if (!inlineEditOc || inlineEditOc.id !== ordenId) return;
    const cleanVal = String(inlineEditOc.value || '').trim();
    if (!cleanVal) {
      showToast('error', 'El Número de Orden no puede quedar vacío.');
      return;
    }
    setInlineEditOc((prev) => (prev ? { ...prev, saving: true } : null));
    try {
      const res = await fetch('/api/ordenes-compra', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: ordenId, only_numero_oc: true, numero_oc: cleanVal }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo actualizar el número de orden');

      setOrdenes((prev) => prev.map((o) => (o.id === ordenId ? { ...o, numero_oc: data.numero_oc } : o)));
      setPendientesList((prev) => prev.map((o) => (o.id === ordenId ? { ...o, numero_oc: data.numero_oc } : o)));
      if (previewOrden && previewOrden.id === ordenId) {
        setPreviewOrden((prev) => (prev ? { ...prev, numero_oc: data.numero_oc } : null));
      }
      if (data.nextNumeroOc) {
        setSuggestedNextOc(data.nextNumeroOc);
        if (!editingId && !numeroOcTouched) setNumeroOc(data.nextNumeroOc);
      }
      setInlineEditOc(null);
      showToast('success', data.message || `No. Orden actualizado a ${data.numero_oc}`);
    } catch (err) {
      setInlineEditOc((prev) => (prev ? { ...prev, saving: false } : null));
      showToast('error', err.message);
    }
  };

  const resetForm = (nextNo) => {
    setEditingId(null);
    setSelectedProvId(null);
    setNumeroOcTouched(false);
    setNumeroOc(nextNo || suggestedNextOc || numeroOc);
    setProveedorNombre('');
    setProveedorNit('');
    setProveedorDireccion('');
    setProveedorTelefono('');
    setFechaPedido(todayStr);
    setFechaEntrega('');
    setLugarEntrega('Vía 40 #85-999, Parque Industrial Logika Vía 40 - Barranquilla');
    setCotizacionNo('');
    setFormaPago('Crédito 30 días');
    setMoneda('Pesos');
    setItems([ITEM_VACIO()]);
    setTipoCalculo('normal');
    setDescuentoGlobalPct(0);
    setTransporte('');
    setAiuAdminPct(10);
    setAiuImprevPct(5);
    setAiuUtilidadPct(5);
    setAiuIvaPct(19);
    setBaseIvaAiu('utilidad');
    setAnexos([]);
    setIncluirMiniaturasTabla(true);
    setAutoLetras(true);
    setCustomLetras('');
    setObservaciones('');
    setAreaSolicitante('Administración');
    setDirectoraNombre('MARILUZ VILLARREAL VÁSQUEZ');
    setDirectoraCargo('DIRECTORA ADMINISTRATIVA');
    setFirmaAutoriza('');
    setEstadoOc('aprobada');
  };

  const buildPayload = (overrideEstado = null, overrideNumeroOc = null) => ({
    ...(editingId ? { id: editingId } : {}),
    proveedor_id: selectedProvId,
    numero_oc: overrideNumeroOc !== null ? overrideNumeroOc : numeroOc,
    proveedor_nombre: proveedorNombre,
    proveedor_nit: proveedorNit,
    proveedor_direccion: proveedorDireccion,
    proveedor_telefono: proveedorTelefono,
    fecha_pedido: fechaPedido,
    fecha_entrega: fechaEntrega,
    lugar_entrega: lugarEntrega,
    cotizacion_no: cotizacionNo,
    forma_pago: formaPago,
    moneda,
    items,
    tipo_calculo: tipoCalculo,
    descuento_global_pct: descuentoGlobalPct,
    transporte: Number(transporte) || 0,
    aiu_admin_pct: aiuAdminPct,
    aiu_imprev_pct: aiuImprevPct,
    aiu_utilidad_pct: aiuUtilidadPct,
    aiu_iva_pct: aiuIvaPct,
    base_iva_aiu: baseIvaAiu,
    anexos,
    incluir_miniaturas_tabla: incluirMiniaturasTabla,
    auto_letras: autoLetras,
    valor_letras: autoLetras ? totales.letras : customLetras,
    observaciones,
    area_solicitante: areaSolicitante,
    directora_nombre: directoraNombre,
    directora_cargo: directoraCargo,
    firma_autoriza: firmaAutoriza || null,
    estado: overrideEstado || estadoOc,
  });

  const requestGenerateOrSave = async (downloadAfter = false, overrideEstado = null) => {
    const targetEstado = overrideEstado || estadoOc;
    const isBorrador = targetEstado === 'borrador';

    if (!isBorrador && !proveedorNombre.trim()) {
      showToast('error', 'Por favor ingresa el nombre del proveedor (Señores).');
      return;
    }
    const validItems = items.filter((i) => String(i.descripcion || '').trim() !== '');
    if (!isBorrador && validItems.length === 0) {
      showToast('error', 'Agrega al menos un ítem con su descripción.');
      return;
    }

    // Al generar una nueva orden definitiva, mostrar el número siguiente sugerido (y permitir cambiarlo si tiene permiso)
    if (!editingId && !isBorrador) {
      let freshNext = suggestedNextOc;
      try {
        const r = await fetch(`/api/ordenes-compra?action=meta&_t=${Date.now()}`, { cache: 'no-store' });
        if (r.ok) {
          const d = await r.json();
          if (d.nextNumeroOc) {
            freshNext = d.nextNumeroOc;
            setSuggestedNextOc(d.nextNumeroOc);
          }
        }
      } catch {}

      const initialChosen = (canEditNumeroOc && numeroOcTouched && numeroOc.trim())
        ? numeroOc.trim()
        : freshNext;

      setConfirmGenerateModal({
        downloadAfter,
        targetEstado,
        suggestedNext: freshNext,
        chosenNumero: initialChosen,
      });
      return;
    }

    await handleSave(downloadAfter, overrideEstado, null);
  };

  const handleSave = async (downloadAfter = false, overrideEstado = null, confirmedNumeroOc = null) => {
    const targetEstado = overrideEstado || estadoOc;
    const isBorrador = targetEstado === 'borrador';
    const effectiveNo = confirmedNumeroOc !== null ? String(confirmedNumeroOc).trim() : numeroOc;

    if (!isBorrador && !proveedorNombre.trim()) {
      showToast('error', 'Por favor ingresa el nombre del proveedor (Señores).');
      return;
    }
    const validItems = items.filter((i) => String(i.descripcion || '').trim() !== '');
    if (!isBorrador && validItems.length === 0) {
      showToast('error', 'Agrega al menos un ítem con su descripción.');
      return;
    }
    if (!effectiveNo) {
      showToast('error', 'Ingresa un Número de Orden válido.');
      return;
    }

    setSaving(true);
    try {
      const method = editingId ? 'PUT' : 'POST';
      const res = await fetch('/api/ordenes-compra', {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildPayload(targetEstado, effectiveNo)),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo guardar la orden');

      setConfirmGenerateModal(null);
      const savedId = editingId || data.id;
      const savedNum = data.numero_oc || effectiveNo;
      showToast(
        'success',
        isBorrador
          ? `Orden ${savedNum} guardada en Seguimiento / Pendientes para continuar después`
          : (data.message || `Orden ${savedNum} guardada correctamente`)
      );

      if (downloadAfter && savedId) {
        window.open(`/api/ordenes-compra?id=${savedId}&action=download`, '_blank');
      }

      await loadMeta();
      await fetchOrdenes(1);
      if (isBorrador) {
        await fetchPendientes();
        if (!editingId) {
          const metaRes = await fetch('/api/ordenes-compra?action=meta');
          const metaData = metaRes.ok ? await metaRes.json() : {};
          resetForm(metaData.nextNumeroOc || 'OC-02113');
        }
        changeOcTab('pendientes');
      } else {
        if (!editingId) {
          const metaRes = await fetch('/api/ordenes-compra?action=meta');
          const metaData = metaRes.ok ? await metaRes.json() : {};
          resetForm(metaData.nextNumeroOc || 'OC-02113');
        }
        changeOcTab('buscar');
      }
    } catch (err) {
      showToast('error', err.message);
    } finally {
      setSaving(false);
    }
  };

  const loadOrdenIntoForm = async (id, asDuplicate = false) => {
    try {
      const res = await fetch(`/api/ordenes-compra?id=${id}`);
      const data = await res.json();
      if (!res.ok || !data.orden) throw new Error(data.error || 'No se pudo cargar la orden');
      const o = data.orden;

      if (asDuplicate) {
        setEditingId(null);
        setNumeroOcTouched(false);
        const metaRes = await fetch('/api/ordenes-compra?action=meta');
        const metaData = metaRes.ok ? await metaRes.json() : {};
        if (metaData.nextNumeroOc) setSuggestedNextOc(metaData.nextNumeroOc);
        setNumeroOc(metaData.nextNumeroOc || 'OC-02113');
        setFechaPedido(todayStr);
        setEstadoOc('aprobada');
      } else {
        setEditingId(o.id);
        setNumeroOcTouched(false);
        setNumeroOc(o.numero_oc);
        setFechaPedido(o.fecha_pedido || todayStr);
        setEstadoOc(o.estado || 'aprobada');
      }

      setSelectedProvId(o.proveedor_id || null);
      setProveedorNombre(o.proveedor_nombre || '');
      setProveedorNit(o.proveedor_nit || '');
      setProveedorDireccion(o.proveedor_direccion || '');
      setProveedorTelefono(o.proveedor_telefono || '');
      setFechaEntrega(asDuplicate ? '' : (o.fecha_entrega || ''));
      setLugarEntrega(o.lugar_entrega || '');
      setCotizacionNo(asDuplicate ? '' : (o.cotizacion_no || ''));
      setFormaPago(o.forma_pago || 'Crédito 30 días');
      setMoneda(o.moneda || 'Pesos');
      setItems(
        (o.items_lista && o.items_lista.length > 0 ? o.items_lista : [ITEM_VACIO()]).map((it) => ({
          ...ITEM_VACIO(),
          ...it,
        }))
      );
      setTipoCalculo(o.tipo_calculo === 'aiu' ? 'aiu' : 'normal');
      setDescuentoGlobalPct(Number(o.descuento_global_pct) || 0);
      setTransporte(Number(o.transporte) > 0 ? o.transporte : '');
      setAiuAdminPct(Number(o.aiu_admin_pct) || 10);
      setAiuImprevPct(Number(o.aiu_imprev_pct) || 5);
      setAiuUtilidadPct(Number(o.aiu_utilidad_pct) || 5);
      setAiuIvaPct(o.aiu_iva_pct !== undefined && o.aiu_iva_pct !== null ? Number(o.aiu_iva_pct) : 19);
      setBaseIvaAiu(o.base_iva_aiu === 'aiu_completo' ? 'aiu_completo' : 'utilidad');
      setAnexos(asDuplicate ? [] : (o.anexos_lista || []));
      setIncluirMiniaturasTabla(Boolean(o.incluir_miniaturas_tabla));
      setAutoLetras(true);
      setCustomLetras(o.valor_letras || '');
      setObservaciones(o.observaciones || '');
      setAreaSolicitante(o.area_solicitante || 'Administración');
      setDirectoraNombre(o.directora_nombre || 'MARILUZ VILLARREAL VÁSQUEZ');
      setDirectoraCargo(o.directora_cargo || 'DIRECTORA ADMINISTRATIVA');
      setFirmaAutoriza(asDuplicate ? '' : (o.firma_autoriza || ''));

      setActiveTab('form');
      showToast('success', asDuplicate ? `Datos copiados en nueva orden` : `Editando ${o.numero_oc}`);
    } catch (err) {
      showToast('error', err.message);
    }
  };

  const openPreview = async (idOrCurrent) => {
    if (idOrCurrent === 'current') {
      setPreviewOrden({
        numero_oc: numeroOc,
        proveedor_nombre: proveedorNombre || '—',
        proveedor_nit: proveedorNit,
        proveedor_direccion: proveedorDireccion,
        proveedor_telefono: proveedorTelefono,
        fecha_pedido: fechaPedido,
        fecha_entrega: fechaEntrega,
        lugar_entrega: lugarEntrega,
        cotizacion_no: cotizacionNo,
        forma_pago: formaPago,
        moneda,
        items_lista: items.filter((i) => i.descripcion || i.valor_unitario),
        anexos_lista: anexos,
        tipo_calculo: tipoCalculo,
        descuento_global_pct: descuentoGlobalPct,
        transporte: totales.transpVal,
        aiu_admin_pct: aiuAdminPct,
        aiu_admin_val: totales.adminVal,
        aiu_imprev_pct: aiuImprevPct,
        aiu_imprev_val: totales.imprevVal,
        aiu_utilidad_pct: aiuUtilidadPct,
        aiu_utilidad_val: totales.utilidadVal,
        aiu_iva_pct: aiuIvaPct,
        base_iva_aiu: baseIvaAiu,
        subtotal: totales.subtotal,
        descuento_total: totales.descuento,
        iva_total: totales.iva,
        total: totales.total,
        valor_letras: autoLetras ? totales.letras : customLetras,
        observaciones,
        area_solicitante: areaSolicitante,
        directora_nombre: directoraNombre,
        directora_cargo: directoraCargo,
        firma_autoriza: firmaAutoriza,
      });
      return;
    }
    try {
      const res = await fetch(`/api/ordenes-compra?id=${idOrCurrent}`);
      const data = await res.json();
      if (res.ok && data.orden) setPreviewOrden(data.orden);
    } catch {}
  };

  const handleQuickStatus = async (id, nextEstado) => {
    try {
      const res = await fetch('/api/ordenes-compra', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, only_status: true, estado: nextEstado }),
      });
      if (res.ok) {
        showToast('success', `Estado cambiado a ${ESTADOS_OC[nextEstado]?.label || nextEstado}`);
        fetchOrdenes(ocPage);
        if (activeTab === 'pendientes') fetchPendientes();
        loadMeta();
      }
    } catch {}
  };

  const handleDelete = async (orden) => {
    if (!confirm(`¿Seguro que deseas eliminar la Orden de Compra ${orden.numero_oc} (${orden.proveedor_nombre})?`)) return;
    try {
      const res = await fetch(`/api/ordenes-compra?id=${orden.id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error al eliminar');
      showToast('success', 'Orden eliminada');
      fetchOrdenes(ocPage);
      loadMeta();
    } catch (err) {
      showToast('error', err.message);
    }
  };

  const handleSaveProveedorModal = async (e) => {
    e.preventDefault();
    if (!provModal?.nombre?.trim()) {
      showToast('error', 'El nombre del proveedor es obligatorio');
      return;
    }
    try {
      const isEdit = Boolean(provModal.id);
      const res = await fetch('/api/ordenes-compra/proveedores', {
        method: isEdit ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(provModal),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error guardando proveedor');
      showToast('success', data.message || 'Proveedor guardado');
      if (provModal.applyToForm) {
        selectSupplierForForm({
          ...provModal,
          id: data.id || provModal.id || null,
          nombre: String(provModal.nombre || '').trim().toUpperCase(),
        });
      }
      setProvModal(null);
      fetchProveedores(provPage);
      loadMeta();
    } catch (err) {
      showToast('error', err.message);
    }
  };

  useEffect(() => {
    if (!sigModalOpen || sigMode !== 'draw' || !sigCanvasRef.current) return;
    const timer = setTimeout(() => {
      const canvas = sigCanvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 2;
      canvas.width = (rect.width || 420) * dpr;
      canvas.height = (rect.height || 170) * dpr;
      const ctx = canvas.getContext('2d');
      ctx.scale(dpr, dpr);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = '#1E293B';
    }, 80);
    return () => clearTimeout(timer);
  }, [sigModalOpen, sigMode]);

  const hasActiveFilters = Boolean(fQuick || fNumero || fProveedor || fProveedorId || fItem || fArea || fEstado !== 'todas' || fDesde || fHasta);

  return (
    <div className="oc-page">
      {toast && (
        <div className={`oc-toast ${toast.type === 'error' ? 'oc-toast-err' : 'oc-toast-ok'}`}>
          {toast.type === 'error' ? '⚠️ ' : '✅ '}
          {toast.text}
        </div>
      )}
      {apiError && (
        <div style={{ background: '#FEE2E2', border: '1px solid #FCA5A5', color: '#991B1B', padding: '12px 16px', borderRadius: '12px', marginBottom: '14px', fontWeight: 600 }}>
          ⚠️ {apiError}
        </div>
      )}

      {/* Encabezado Superior */}
      <div className="oc-hero">
        <div className="oc-hero-left">
          <div className="oc-badge-code">DEPARTAMENTO DE COMPRAS · CP-F-CWB-01 · CREPES CARIBE S.A.</div>
          <h1>🧾 Central de Órdenes de Compra y Proveedores</h1>
          <p>Consulta instantánea de las más de 2.100 órdenes históricas y cotizaciones, directorio consolidado de proveedores y emisión digital en formato Excel oficial.</p>
        </div>
        <div className="oc-hero-actions">
          <button
            type="button"
            className={`oc-btn ${activeTab === 'buscar' ? 'oc-btn-gold' : 'oc-btn-outline-light'}`}
            onClick={() => changeOcTab('buscar')}
          >
            🔎 Buscar Órdenes ({globalKpis.total_ordenes.toLocaleString('es-CO')})
          </button>
          <button
            type="button"
            className={`oc-btn ${activeTab === 'pendientes' ? 'oc-btn-gold' : 'oc-btn-outline-light'}`}
            onClick={() => changeOcTab('pendientes')}
          >
            ⏳ Seguimiento ({globalKpis.pendientes_count || 0})
          </button>
          <button
            type="button"
            className={`oc-btn ${activeTab === 'proveedores' ? 'oc-btn-gold' : 'oc-btn-outline-light'}`}
            onClick={() => changeOcTab('proveedores')}
          >
            🏢 Proveedores ({globalKpis.total_proveedores})
          </button>
          <button
            type="button"
            className={`oc-btn ${activeTab === 'form' ? 'oc-btn-gold' : 'oc-btn-outline-light'}`}
            onClick={async () => {
              if (!editingId) {
                try {
                  const r = await fetch(`/api/ordenes-compra?action=meta&_t=${Date.now()}`, { cache: 'no-store' });
                  const d = r.ok ? await r.json() : {};
                  if (d.nextNumeroOc) {
                    setSuggestedNextOc(d.nextNumeroOc);
                    if (!numeroOcTouched) setNumeroOc(d.nextNumeroOc);
                  }
                } catch {}
              }
              changeOcTab('form');
            }}
          >
            {editingId ? `✏️ Editando ${numeroOc}` : '➕ Nueva Orden'}
          </button>
          <button
            type="button"
            className="oc-btn oc-btn-outline-light"
            title="Descargar plantilla vacía CP-F-CWB-01"
            onClick={() => window.open('/api/ordenes-compra?action=blank_template', '_blank')}
          >
            📥 Plantilla
          </button>
        </div>
      </div>

      {/* KPIs Globales (en la vista de reportes se muestran los 6 KPIs analíticos filtrados) */}
      {activeTab !== 'reportes' && (
        <div className="oc-kpi-grid">
          <div className="oc-kpi-card">
            <span className="oc-kpi-label">Total Órdenes en Base de Datos</span>
            <strong className="oc-kpi-val">{globalKpis.total_ordenes.toLocaleString('es-CO')}</strong>
          </div>
          <div className="oc-kpi-card">
            <span className="oc-kpi-label">Órdenes Hechas / Aprobadas</span>
            <strong className="oc-kpi-val" style={{ color: '#15803D' }}>
              ✅ {globalKpis.hechas_count.toLocaleString('es-CO')}
            </strong>
          </div>
          <div className="oc-kpi-card">
            <span className="oc-kpi-label">Proveedores Registrados</span>
            <strong className="oc-kpi-val" style={{ color: '#B45309' }}>
              🏢 {globalKpis.total_proveedores.toLocaleString('es-CO')}
            </strong>
          </div>
          <div className="oc-kpi-card">
            <span className="oc-kpi-label">Compras Acumuladas (COP)</span>
            <strong className="oc-kpi-val" style={{ color: '#6B3A2A' }}>
              {fmtMoney(globalKpis.monto_total_pesos)}
            </strong>
          </div>
        </div>
      )}

      {/* =====================================================================
          PESTAÑA 1: PANEL DE BÚSQUEDA DE ÓRDENES Y COTIZACIONES
      ===================================================================== */}
      {activeTab === 'buscar' && (
        <section className="oc-card">
          <div className="oc-card-head" style={{ flexWrap: 'wrap', gap: '10px' }}>
            <div>
              <h2>🔎 Panel de Búsqueda de Órdenes de Compra y Cotizaciones</h2>
              <p className="oc-hint">Busca por número de orden (ej. <strong>2112</strong> o <strong>00509</strong>), nombre o apodo del proveedor (ej. <strong>Oasis</strong>, <strong>Taylor</strong>, <strong>Artica</strong>), NIT, cotización o producto comprado.</p>
            </div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              {hasActiveFilters && (
                <button type="button" className="oc-btn oc-btn-secondary" onClick={clearOrderFilters}>
                  ✖ Limpiar filtros
                </button>
              )}
              <button
                type="button"
                className="oc-btn oc-btn-primary"
                onClick={async () => {
                  const r = await fetch(`/api/ordenes-compra?action=meta&_t=${Date.now()}`, { cache: 'no-store' });
                  const d = r.ok ? await r.json() : {};
                  resetForm(d.nextNumeroOc || 'OC-02113');
                  setActiveTab('form');
                }}
              >
                ➕ Crear Nueva Orden
              </button>
            </div>
          </div>

          <div className="oc-card-body">
            {/* Buscador Inteligente Multi-criterio */}
            <div className="oc-search-panel">
              <div className="oc-search-top">
                <div className="oc-field">
                  <label>⚡ Búsqueda Rápida (los resultados exactos aparecen primero)</label>
                  <input
                    type="search"
                    placeholder="Escribe No. de orden (ej. 509), proveedor (ej. Oasis, Taylor), cotización o producto..."
                    value={fQuick}
                    onChange={(e) => setFQuick(e.target.value)}
                    style={{ border: '1.5px solid #B8922E', background: '#fff', fontWeight: 600 }}
                  />
                </div>
                <div className="oc-field">
                  <label>↕️ Ordenar resultados</label>
                  <select value={fSort} onChange={(e) => setFSort(e.target.value)}>
                    <option value="relevancia">🎯 Coincidencia exacta primero</option>
                    <option value="reciente">🆕 Más reciente primero</option>
                    <option value="antigua">📅 Más antigua primero</option>
                    <option value="mayor_valor">💰 Mayor valor primero</option>
                    <option value="menor_valor">💵 Menor valor primero</option>
                  </select>
                </div>
              </div>
              <div className="oc-search-grid">
                <div className="oc-field">
                  <label>🔢 No. Orden / Cotización</label>
                  <input
                    type="search"
                    placeholder="Ej. 2112, OC-00509, ART-003200..."
                    value={fNumero}
                    onChange={(e) => setFNumero(e.target.value)}
                  />
                </div>
                <div className="oc-field">
                  <label>🏢 Nombre Proveedor / Alias / NIT</label>
                  <input
                    type="search"
                    placeholder="Ej. Oasis, Brioca, Taylor, 901444..."
                    value={fProveedor}
                    onChange={(e) => {
                      setFProveedor(e.target.value);
                      if (fProveedorId) {
                        setFProveedorId('');
                        setFProveedorBadge('');
                      }
                    }}
                  />
                </div>
                <div className="oc-field">
                  <label>📦 Producto / Ítem Comprado</label>
                  <input
                    type="search"
                    placeholder="Ej. wafflera, compresor, silla, enchape..."
                    value={fItem}
                    onChange={(e) => setFItem(e.target.value)}
                  />
                </div>
                <div className="oc-field">
                  <label>📍 Área o PDV Solicitante</label>
                  <input
                    type="search"
                    placeholder="Ej. Buenavista, Logika, Mantenimiento..."
                    value={fArea}
                    onChange={(e) => setFArea(e.target.value)}
                  />
                </div>
                <div className="oc-field">
                  <label>📌 Estado y Régimen</label>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
                    <select value={fEstado} onChange={(e) => setFEstado(e.target.value)}>
                      <option value="todas">Todos estados</option>
                      <option value="aprobada">✅ Hechas</option>
                      <option value="emitida">📤 Emitidas</option>
                      <option value="borrador">📝 Borrador</option>
                      <option value="anulada">🚫 Anuladas</option>
                    </select>
                    <select value={fTipoCalculo} onChange={(e) => setFTipoCalculo(e.target.value)}>
                      <option value="todos">Todos formatos</option>
                      <option value="normal">📊 IVA Normal</option>
                      <option value="aiu">🏗️ Con AIU (%)</option>
                    </select>
                  </div>
                </div>
                <div className="oc-field">
                  <label>📅 Desde — Hasta</label>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
                    <input type="date" value={fDesde} onChange={(e) => setFDesde(e.target.value)} />
                    <input type="date" value={fHasta} onChange={(e) => setFHasta(e.target.value)} />
                  </div>
                </div>
              </div>

              {fProveedorBadge && (
                <div className="oc-active-chip">
                  <span>🏢 Filtrando por proveedor: <strong>{fProveedorBadge}</strong></span>
                  <button
                    type="button"
                    onClick={() => { setFProveedorId(''); setFProveedorBadge(''); }}
                  >
                    Quitar ×
                  </button>
                </div>
              )}
            </div>

            {/* Barra de resumen de resultados */}
            <div className="oc-results-bar">
              <div>
                Mostrando <strong>{ordenes.length}</strong> de <strong>{ocTotalFiltered.toLocaleString('es-CO')}</strong> órdenes encontradas
                {hasActiveFilters && (
                  <span style={{ marginLeft: '10px', color: '#6B3A2A', fontWeight: 700 }}>
                    · Suma filtrada: {fmtMoney(ocSumFiltered)}
                  </span>
                )}
                {ordenesSlowSync && (
                  <span style={{ marginLeft: '10px', color: '#9B8B82', fontSize: '0.78rem' }}>
                    · Actualizando…
                  </span>
                )}
              </div>
              <div className="oc-pager">
                <button
                  type="button"
                  disabled={ocPage <= 1}
                  onClick={() => fetchOrdenes(ocPage - 1)}
                >
                  ← Anterior
                </button>
                <span>Página <strong>{ocPage}</strong> de <strong>{ocTotalPages}</strong></span>
                <button
                  type="button"
                  disabled={ocPage >= ocTotalPages}
                  onClick={() => fetchOrdenes(ocPage + 1)}
                >
                  Siguiente →
                </button>
              </div>
            </div>

            {!ordenesInitialized && loadingList ? (
              <p style={{ textAlign: 'center', padding: '28px' }}>Cargando órdenes de compra...</p>
            ) : ordenes.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '36px 16px', color: '#6B5B52' }}>
                <div style={{ fontSize: '2.2rem', marginBottom: '6px' }}>🔎</div>
                <strong>No se encontraron órdenes con esos criterios de búsqueda.</strong>
              </div>
            ) : (
              <div className="oc-table-scroll">
                <table className="oc-items-table oc-orders-table">
                  <thead>
                    <tr>
                      <th>No. Orden</th>
                      <th>Fecha</th>
                      <th>Proveedor (Señores)</th>
                      <th>Cotización</th>
                      <th>Detalle / Ítems</th>
                      <th>Área / Destino</th>
                      <th style={{ textAlign: 'right' }}>Total</th>
                      <th>Estado</th>
                      <th style={{ textAlign: 'center' }}>Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ordenes.map((o) => {
                      const st = ESTADOS_OC[o.estado] || ESTADOS_OC.aprobada;
                      return (
                        <tr key={o.id}>
                          <td style={{ whiteSpace: 'nowrap' }}>
                            {inlineEditOc?.id === o.id ? (
                              <div className="oc-inline-no-edit" onClick={(e) => e.stopPropagation()}>
                                <input
                                  type="text"
                                  value={inlineEditOc.value}
                                  autoFocus
                                  disabled={inlineEditOc.saving}
                                  onChange={(e) => setInlineEditOc((prev) => ({ ...prev, value: e.target.value }))}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') { e.preventDefault(); handleSaveInlineNumeroOc(o.id); }
                                    if (e.key === 'Escape') setInlineEditOc(null);
                                  }}
                                />
                                <button
                                  type="button"
                                  className="oc-inline-save"
                                  disabled={inlineEditOc.saving}
                                  title="Guardar nuevo número de orden"
                                  onClick={() => handleSaveInlineNumeroOc(o.id)}
                                >
                                  ✔
                                </button>
                                <button
                                  type="button"
                                  className="oc-inline-cancel"
                                  disabled={inlineEditOc.saving}
                                  title="Cancelar"
                                  onClick={() => setInlineEditOc(null)}
                                >
                                  ✖
                                </button>
                              </div>
                            ) : (
                              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                                <strong
                                  style={{ color: '#6B3A2A', cursor: 'pointer', textDecoration: 'underline' }}
                                  onClick={() => openPreview(o.id)}
                                >
                                  {o.numero_oc}
                                </strong>
                                {canEditNumeroOc && (
                                  <button
                                    type="button"
                                    className="oc-edit-no-icon"
                                    title="Editar Número de Orden"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setInlineEditOc({ id: o.id, value: o.numero_oc, saving: false });
                                    }}
                                  >
                                    ✏️
                                  </button>
                                )}
                              </div>
                            )}
                            {o.hoja_origen && (
                              <div className="oc-mini-money" title="Pestaña original del Excel">{o.hoja_origen}</div>
                            )}
                          </td>
                          <td style={{ whiteSpace: 'nowrap' }}>{o.fecha_pedido || '—'}</td>
                          <td style={{ maxWidth: '195px' }}>
                            <div style={{ fontWeight: 700, lineHeight: 1.25 }}>{o.proveedor_nombre}</div>
                            {o.tipo_calculo === 'aiu' && (
                              <span className="oc-photo-chip" title={`Administración ${o.aiu_admin_pct}% · Imprevistos ${o.aiu_imprev_pct}% · Utilidad ${o.aiu_utilidad_pct}%`}>
                                🏗️ AIU
                              </span>
                            )}
                            {o.proveedor_nit && <div className="oc-mini-money">NIT: {o.proveedor_nit}</div>}
                          </td>
                          <td style={{ maxWidth: '115px', wordBreak: 'break-word' }}>{o.cotizacion_no || <span className="oc-mini-money">—</span>}</td>
                          <td style={{ maxWidth: '175px' }}>
                            <div style={{ fontSize: '0.78rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={o.primer_item}>
                              {o.primer_item || 'Sin detalle'}
                            </div>
                            <div className="oc-mini-money">
                              {o.items_count} ítem(s)
                              {o.images_count > 0 && <span className="oc-photo-chip">📷 {o.images_count}</span>}
                            </div>
                          </td>
                          <td style={{ maxWidth: '120px' }}>{o.area_solicitante || <span className="oc-mini-money">—</span>}</td>
                          <td style={{ textAlign: 'right', fontWeight: 700, whiteSpace: 'nowrap' }}>
                            {fmtMoney(o.total, o.moneda)}
                          </td>
                          <td>
                            <span className="oc-status-pill" style={{ background: st.bg, color: st.color }}>
                              {st.icon} {st.label}
                            </span>
                          </td>
                          <td>
                            <div className="oc-hist-actions">
                              <button
                                type="button"
                                className="oc-btn-xs"
                                title="Ver formato oficial CP-F-CWB-01 / Imprimir PDF"
                                onClick={() => openPreview(o.id)}
                              >
                                👁️ Ver
                              </button>
                              <button
                                type="button"
                                className="oc-btn-xs excel"
                                title="Descargar en Excel Oficial CP-F-CWB-01"
                                onClick={() => window.open(`/api/ordenes-compra?id=${o.id}&action=download`, '_blank')}
                              >
                                📗 Excel
                              </button>
                              <button
                                type="button"
                                className="oc-btn-xs"
                                title="Usar como base para una nueva Orden de Compra"
                                onClick={() => loadOrdenIntoForm(o.id, true)}
                              >
                                📋
                              </button>
                              <button
                                type="button"
                                className="oc-btn-xs"
                                title="Editar Orden"
                                onClick={() => loadOrdenIntoForm(o.id, false)}
                              >
                                ✏️
                              </button>
                              {o.estado !== 'aprobada' && (
                                <button
                                  type="button"
                                  className="oc-btn-xs"
                                  title="Marcar como Hecha / Aprobada"
                                  onClick={() => handleQuickStatus(o.id, 'aprobada')}
                                >
                                  ✅
                                </button>
                              )}
                              {currentUser?.rol_id === 1 && (
                                <button
                                  type="button"
                                  className="oc-btn-xs danger"
                                  title="Eliminar"
                                  onClick={() => handleDelete(o)}
                                >
                                  🗑️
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

            {ocTotalPages > 1 && (
              <div className="oc-results-bar" style={{ marginTop: '14px', marginBottom: 0 }}>
                <span>Página {ocPage} de {ocTotalPages}</span>
                <div className="oc-pager">
                  <button type="button" disabled={ocPage <= 1} onClick={() => fetchOrdenes(1)}>« Primera</button>
                  <button type="button" disabled={ocPage <= 1} onClick={() => fetchOrdenes(ocPage - 1)}>← Anterior</button>
                  <button type="button" disabled={ocPage >= ocTotalPages} onClick={() => fetchOrdenes(ocPage + 1)}>Siguiente →</button>
                  <button type="button" disabled={ocPage >= ocTotalPages} onClick={() => fetchOrdenes(ocTotalPages)}>Última »</button>
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* =====================================================================
          PESTAÑA 1.5: SEGUIMIENTO DE COTIZACIONES Y ÓRDENES PENDIENTES
      ===================================================================== */}
      {activeTab === 'pendientes' && (
        <section className="oc-card">
          <div className="oc-card-head" style={{ flexWrap: 'wrap', gap: '10px' }}>
            <div>
              <h2>⏳ Seguimiento de Cotizaciones y Órdenes Pendientes</h2>
              <p className="oc-hint">
                Aquí quedan guardadas las cotizaciones u órdenes que dejaste en proceso (<strong>Borrador</strong>) o <strong>Emitidas</strong>. Retómalas cuando quieras sin perder ítems, imágenes, anexos ni cálculos.
              </p>
            </div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="oc-btn oc-btn-secondary"
                onClick={() => fetchPendientes()}
              >
                🔄 Actualizar
              </button>
              <button
                type="button"
                className="oc-btn oc-btn-primary"
                onClick={async () => {
                  const r = await fetch(`/api/ordenes-compra?action=meta&_t=${Date.now()}`, { cache: 'no-store' });
                  const d = r.ok ? await r.json() : {};
                  resetForm(d.nextNumeroOc || 'OC-02113');
                  setEstadoOc('borrador');
                  changeOcTab('form');
                }}
              >
                ➕ Iniciar Cotización Pendiente
              </button>
            </div>
          </div>

          <div className="oc-card-body">
            {pendientesLoading && pendientesList.length === 0 ? (
              <p style={{ textAlign: 'center', padding: '28px' }}>Cargando órdenes pendientes...</p>
            ) : pendientesList.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '36px 16px', color: '#6B5B52' }}>
                <div style={{ fontSize: '2.2rem', marginBottom: '6px' }}>🎉</div>
                <strong>No tienes cotizaciones ni órdenes pendientes por terminar.</strong>
                <p style={{ fontSize: '0.84rem', marginTop: '6px' }}>
                  Cuando estés llenando una nueva orden y necesites dejarla pausada, usa el botón <strong>&ldquo;⏳ Guardar Pendiente (Seguir después)&rdquo;</strong>.
                </p>
              </div>
            ) : (
              <div className="oc-table-scroll">
                <table className="oc-items-table oc-orders-table">
                  <thead>
                    <tr>
                      <th>No. Orden</th>
                      <th>Estado</th>
                      <th>Fecha</th>
                      <th>Proveedor</th>
                      <th>Cotización</th>
                      <th>Avance / Ítems</th>
                      <th>Área / Destino</th>
                      <th style={{ textAlign: 'right' }}>Total Parcial</th>
                      <th style={{ textAlign: 'center' }}>Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pendientesList.map((o) => {
                      const st = ESTADOS_OC[o.estado] || ESTADOS_OC.borrador;
                      return (
                        <tr key={o.id}>
                          <td style={{ whiteSpace: 'nowrap' }}>
                            {inlineEditOc?.id === o.id ? (
                              <div className="oc-inline-no-edit" onClick={(e) => e.stopPropagation()}>
                                <input
                                  type="text"
                                  value={inlineEditOc.value}
                                  autoFocus
                                  disabled={inlineEditOc.saving}
                                  onChange={(e) => setInlineEditOc((prev) => ({ ...prev, value: e.target.value }))}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') { e.preventDefault(); handleSaveInlineNumeroOc(o.id); }
                                    if (e.key === 'Escape') setInlineEditOc(null);
                                  }}
                                />
                                <button
                                  type="button"
                                  className="oc-inline-save"
                                  disabled={inlineEditOc.saving}
                                  onClick={() => handleSaveInlineNumeroOc(o.id)}
                                >
                                  ✔
                                </button>
                                <button
                                  type="button"
                                  className="oc-inline-cancel"
                                  disabled={inlineEditOc.saving}
                                  onClick={() => setInlineEditOc(null)}
                                >
                                  ✖
                                </button>
                              </div>
                            ) : (
                              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                                <strong
                                  style={{ color: '#6B3A2A', cursor: 'pointer', textDecoration: 'underline' }}
                                  onClick={() => loadOrdenIntoForm(o.id, false)}
                                >
                                  {o.numero_oc}
                                </strong>
                                {canEditNumeroOc && (
                                  <button
                                    type="button"
                                    className="oc-edit-no-icon"
                                    title="Editar Número de Orden"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setInlineEditOc({ id: o.id, value: o.numero_oc, saving: false });
                                    }}
                                  >
                                    ✏️
                                  </button>
                                )}
                              </div>
                            )}
                          </td>
                          <td>
                            <span className="oc-status-pill" style={{ background: st.bg, color: st.color }}>
                              {st.icon} {o.estado === 'borrador' ? 'Pendiente / Borrador' : st.label}
                            </span>
                          </td>
                          <td style={{ whiteSpace: 'nowrap' }}>{o.fecha_pedido || '—'}</td>
                          <td style={{ maxWidth: '195px' }}>
                            <strong>{o.proveedor_nombre || 'PROVEEDOR POR DEFINIR'}</strong>
                            {o.proveedor_nit && <div className="oc-mini-money">NIT: {o.proveedor_nit}</div>}
                          </td>
                          <td>{o.cotizacion_no || <span className="oc-mini-money">—</span>}</td>
                          <td style={{ maxWidth: '185px' }}>
                            <div style={{ fontSize: '0.78rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={o.primer_item}>
                              {o.primer_item || 'Sin ítems aún'}
                            </div>
                            <div className="oc-mini-money">
                              {o.items_count} ítem(s)
                              {o.images_count > 0 && <span className="oc-photo-chip">📷 {o.images_count}</span>}
                            </div>
                          </td>
                          <td>{o.area_solicitante || <span className="oc-mini-money">—</span>}</td>
                          <td style={{ textAlign: 'right', fontWeight: 700, whiteSpace: 'nowrap' }}>
                            {fmtMoney(o.total, o.moneda)}
                          </td>
                          <td>
                            <div className="oc-hist-actions">
                              <button
                                type="button"
                                className="oc-btn-xs"
                                style={{ background: '#FEF3C7', borderColor: '#F59E0B', color: '#78350F' }}
                                title="Continuar llenando esta cotización/orden sin perder datos"
                                onClick={() => loadOrdenIntoForm(o.id, false)}
                              >
                                ✏️ Continuar
                              </button>
                              <button
                                type="button"
                                className="oc-btn-xs excel"
                                title="Finalizar y marcar como Hecha / Aprobada"
                                onClick={() => handleQuickStatus(o.id, 'aprobada')}
                              >
                                ✅ Hecha
                              </button>
                              <button
                                type="button"
                                className="oc-btn-xs"
                                title="Ver formato oficial"
                                onClick={() => openPreview(o.id)}
                              >
                                👁️
                              </button>
                              {currentUser?.rol_id === 1 && (
                                <button
                                  type="button"
                                  className="oc-btn-xs danger"
                                  title="Eliminar borrador"
                                  onClick={() => handleDelete(o)}
                                >
                                  🗑️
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
      )}

      {/* =====================================================================
          PESTAÑA 2: DIRECTORIO DE PROVEEDORES CONSOLIDADOS
      ===================================================================== */}
      {activeTab === 'proveedores' && (
        <section className="oc-card">
          <div className="oc-card-head" style={{ flexWrap: 'wrap', gap: '10px' }}>
            <div>
              <h2>🏢 Directorio Maestro de Proveedores ({provTotal})</h2>
              <p className="oc-hint">Proveedores consolidados desde el histórico de órdenes con su NIT, teléfono, dirección, condición de pago y compras acumuladas.</p>
            </div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
              <input
                type="search"
                className="oc-search-input"
                placeholder="Buscar proveedor, alias (ej. Oasis), NIT o teléfono..."
                value={provQ}
                onChange={(e) => setProvQ(e.target.value)}
              />
              <select
                className="oc-filter-select"
                value={provSort}
                onChange={(e) => setProvSort(e.target.value)}
              >
                <option value="ordenes">Ordenar: Más órdenes</option>
                <option value="monto">Ordenar: Mayor monto comprado</option>
                <option value="reciente">Ordenar: Compra más reciente</option>
                <option value="nombre">Ordenar: Nombre (A - Z)</option>
              </select>
              <button
                type="button"
                className="oc-btn oc-btn-primary"
                onClick={() =>
                  setProvModal({
                    nombre: '',
                    nit: '',
                    direccion: '',
                    telefono: '',
                    email: '',
                    contacto: '',
                    forma_pago: 'Crédito 30 días',
                    moneda: 'Pesos',
                    alias_busqueda: '',
                    notas: '',
                  })
                }
              >
                ➕ Nuevo Proveedor
              </button>
            </div>
          </div>

          <div className="oc-card-body">
            {!provInitialized && provLoading ? (
              <p style={{ textAlign: 'center', padding: '26px' }}>Cargando directorio de proveedores...</p>
            ) : provList.length === 0 ? (
              <p style={{ textAlign: 'center', padding: '26px', color: '#6B5B52' }}>No se encontraron proveedores con ese criterio.</p>
            ) : (
              <div className="oc-prov-grid">
                {provList.map((p) => (
                  <div key={p.id} className="oc-prov-card">
                    <div className="oc-prov-top">
                      <div>
                        <h3>{p.nombre}</h3>
                        {p.nit ? (
                          <span className="oc-prov-nit">NIT: {p.nit}</span>
                        ) : (
                          <span className="oc-prov-nit muted">Sin NIT registrado</span>
                        )}
                        {p.tipo_calculo === 'aiu' && (
                          <div style={{ marginTop: '4px' }}>
                            <span className="oc-photo-chip" style={{ marginLeft: 0 }}>
                              🏗️ AIU ({p.aiu_admin_pct}% / {p.aiu_imprev_pct}% / {p.aiu_utilidad_pct}%)
                            </span>
                          </div>
                        )}
                      </div>
                      <span className="oc-prov-count">{p.total_ordenes} OC</span>
                    </div>

                    <div className="oc-prov-details">
                      {p.telefono && <div>📞 <strong>Tel:</strong> {p.telefono}</div>}
                      {p.direccion && <div>📍 <strong>Dir:</strong> {p.direccion}</div>}
                      {p.forma_pago && <div>💳 <strong>Pago:</strong> {p.forma_pago}</div>}
                      {p.contacto && <div>👤 <strong>Contacto:</strong> {p.contacto}</div>}
                      {p.email && <div>✉️ <strong>Correo:</strong> {p.email}</div>}
                      <div>💰 <strong>Acumulado:</strong> {fmtMoney(p.monto_acumulado, p.moneda)}</div>
                      {p.ultima_compra && <div>📅 <strong>Última OC:</strong> {p.ultima_compra}</div>}
                    </div>

                    <div className="oc-prov-actions">
                      <button
                        type="button"
                        className="oc-btn-xs"
                        onClick={() => {
                          clearOrderFilters();
                          setFProveedorId(String(p.id));
                          setFProveedorBadge(p.nombre);
                          setActiveTab('buscar');
                        }}
                      >
                        🔎 Ver sus {p.total_ordenes} OC
                      </button>
                      <button
                        type="button"
                        className="oc-btn-xs excel"
                        onClick={() => startNewOcWithSupplier(p)}
                      >
                        ➕ Crear OC
                      </button>
                      <button
                        type="button"
                        className="oc-btn-xs"
                        onClick={() => setProvModal({ ...p })}
                      >
                        ✏️ Editar
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {provTotalPages > 1 && (
              <div className="oc-results-bar" style={{ marginTop: '16px', marginBottom: 0 }}>
                <span>Mostrando página {provPage} de {provTotalPages} ({provTotal} proveedores)</span>
                <div className="oc-pager">
                  <button type="button" disabled={provPage <= 1} onClick={() => fetchProveedores(provPage - 1)}>← Anterior</button>
                  <button type="button" disabled={provPage >= provTotalPages} onClick={() => fetchProveedores(provPage + 1)}>Siguiente →</button>
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* =====================================================================
          PESTAÑA 2.5: CENTRO DE REPORTES Y ANALÍTICA DE ÓRDENES DE COMPRA
      ===================================================================== */}
      {activeTab === 'reportes' && (
        <OrdenesCompraReportes
          onOpenPreview={(id) => openPreview(id)}
          onEditOrden={(id) => loadOrdenIntoForm(id, false)}
          onQuickStatus={(id, st) => handleQuickStatus(id, st)}
          onJumpToSearch={({ proveedorId, proveedorNombre, estado, desde, hasta }) => {
            clearOrderFilters();
            if (proveedorId) {
              setFProveedorId(String(proveedorId));
              setFProveedorBadge(proveedorNombre || '');
            } else if (proveedorNombre) {
              setFProveedor(proveedorNombre);
            }
            if (estado) setFEstado(estado);
            if (desde) setFDesde(desde);
            if (hasta) setFHasta(hasta);
            changeOcTab('buscar');
          }}
        />
      )}

      {/* =====================================================================
          PESTAÑA 3: FORMULARIO NUEVA / EDITAR ORDEN DE COMPRA
      ===================================================================== */}
      {activeTab === 'form' && (
        <div className="oc-form-wrap">
          {editingId && (
            <div className="oc-editing-banner">
              <span>✏️ Estás editando la Orden de Compra <strong>{numeroOc}</strong></span>
              <button
                type="button"
                className="oc-btn oc-btn-secondary"
                onClick={async () => {
                  const r = await fetch(`/api/ordenes-compra?action=meta&_t=${Date.now()}`, { cache: 'no-store' });
                  const d = r.ok ? await r.json() : {};
                  resetForm(d.nextNumeroOc || 'OC-02113');
                }}
              >
                Cancelar edición y crear nueva
              </button>
            </div>
          )}

          {/* SECCIÓN 1: PROVEEDOR CON BUSCADOR INTERACTIVO */}
          <section className="oc-card">
            <div className="oc-card-head" style={{ flexWrap: 'wrap', gap: '10px' }}>
              <div>
                <h2>1. Datos del Proveedor y Condiciones de Compra</h2>
                {!editingId && (
                  <span style={{ fontSize: '0.77rem', color: '#6B5B52' }}>
                    Siguiente consecutivo automático: <strong style={{ color: '#3D1F14' }}>{suggestedNextOc}</strong>
                    {canEditNumeroOc ? ' (puedes conservarlo o cambiarlo)' : ' (asignado automáticamente)'}
                  </span>
                )}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                {!editingId && canEditNumeroOc && numeroOcTouched && numeroOc.trim() !== suggestedNextOc && (
                  <button
                    type="button"
                    className="oc-btn-xs"
                    title={`Restablecer al siguiente consecutivo (${suggestedNextOc})`}
                    onClick={() => {
                      setNumeroOc(suggestedNextOc);
                      setNumeroOcTouched(false);
                    }}
                  >
                    ↺ Usar siguiente ({suggestedNextOc})
                  </button>
                )}
                <div className="oc-no-pill" title={canEditNumeroOc ? 'Tu rol tiene permiso para editar el Número de Orden' : 'Solo roles autorizados pueden modificar el Número de Orden'}>
                  <span>{canEditNumeroOc ? '✏️ ORDEN No.' : '🔒 ORDEN No.'}</span>
                  <input
                    type="text"
                    value={numeroOc}
                    readOnly={!canEditNumeroOc}
                    onChange={(e) => {
                      if (!canEditNumeroOc) return;
                      setNumeroOc(e.target.value);
                      setNumeroOcTouched(true);
                    }}
                    style={!canEditNumeroOc ? { cursor: 'not-allowed', opacity: 0.85 } : undefined}
                    aria-label="Número de Orden de Compra"
                  />
                </div>
              </div>
            </div>

            <div className="oc-card-body">
              <div className="oc-grid-3">
                <div className="oc-field oc-span-2" ref={provBoxRef} style={{ position: 'relative' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '5px', gap: '8px' }}>
                    <label style={{ marginBottom: 0 }}>Señores (Buscar Proveedor por Nombre, Alias o NIT) <span className="req">*</span></label>
                    <button
                      type="button"
                      className="oc-btn-xs excel"
                      onClick={() => {
                        setProvDropdownOpen(false);
                        setProvModal({
                          nombre: proveedorNombre.trim(),
                          nit: proveedorNit.trim(),
                          direccion: proveedorDireccion.trim(),
                          telefono: proveedorTelefono.trim(),
                          email: '',
                          contacto: '',
                          forma_pago: formaPago || 'Crédito 30 días',
                          moneda: moneda || 'Pesos',
                          alias_busqueda: '',
                          notas: '',
                          tipo_calculo: tipoCalculo,
                          aiu_admin_pct: aiuAdminPct,
                          aiu_imprev_pct: aiuImprevPct,
                          aiu_utilidad_pct: aiuUtilidadPct,
                          base_iva_aiu: baseIvaAiu,
                          applyToForm: true,
                        });
                      }}
                    >
                      ➕ Crear Proveedor
                    </button>
                  </div>
                  <input
                    type="text"
                    placeholder="Escribe ej. Oasis, Taylor, Artica o el NIT para autocompletar..."
                    value={proveedorNombre}
                    onFocus={() => setProvDropdownOpen(true)}
                    onChange={(e) => {
                      setProveedorNombre(e.target.value);
                      setSelectedProvId(null);
                      setProvDropdownOpen(true);
                    }}
                  />
                  {provDropdownOpen && (
                    <div className="oc-prov-dropdown">
                      {matchingSuppliers.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          className="oc-prov-option"
                          onClick={() => selectSupplierForForm(p)}
                        >
                          <div>
                            <strong>{p.proveedor_nombre}</strong>
                            {p.proveedor_nit && <span className="oc-opt-nit"> · NIT: {p.proveedor_nit}</span>}
                          </div>
                          <div className="oc-opt-sub">
                            {p.proveedor_telefono ? `📞 ${p.proveedor_telefono} · ` : ''}
                            {p.proveedor_direccion ? `${p.proveedor_direccion} · ` : ''}
                            <strong>{p.total_ordenes} OC previas</strong>
                          </div>
                        </button>
                      ))}
                      <button
                        type="button"
                        className="oc-prov-option"
                        style={{ background: '#F0FDF4', color: '#166534', fontWeight: 700 }}
                        onClick={() => {
                          setProvDropdownOpen(false);
                          setProvModal({
                            nombre: proveedorNombre.trim(),
                            nit: proveedorNit.trim(),
                            direccion: proveedorDireccion.trim(),
                            telefono: proveedorTelefono.trim(),
                            email: '',
                            contacto: '',
                            forma_pago: formaPago || 'Crédito 30 días',
                            moneda: moneda || 'Pesos',
                            alias_busqueda: '',
                            notas: '',
                            tipo_calculo: tipoCalculo,
                            aiu_admin_pct: aiuAdminPct,
                            aiu_imprev_pct: aiuImprevPct,
                            aiu_utilidad_pct: aiuUtilidadPct,
                            base_iva_aiu: baseIvaAiu,
                            applyToForm: true,
                          });
                        }}
                      >
                        ➕ Crear nuevo proveedor{proveedorNombre.trim() ? `: "${proveedorNombre.trim().toUpperCase()}"` : '...'}
                      </button>
                    </div>
                  )}
                </div>

                <div className="oc-field">
                  <label>N.I.T / Identificación</label>
                  <input
                    type="text"
                    placeholder="Ej. 900.123.456-7"
                    value={proveedorNit}
                    onChange={(e) => setProveedorNit(e.target.value)}
                  />
                </div>

                <div className="oc-field oc-span-2">
                  <label>Dirección del Proveedor</label>
                  <input
                    type="text"
                    placeholder="Ej. Calle 72 # 54 - 30, Barranquilla"
                    value={proveedorDireccion}
                    onChange={(e) => setProveedorDireccion(e.target.value)}
                  />
                </div>

                <div className="oc-field">
                  <label>Teléfono Proveedor</label>
                  <input
                    type="text"
                    placeholder="Ej. (605) 3851234 / 3001234567"
                    value={proveedorTelefono}
                    onChange={(e) => setProveedorTelefono(e.target.value)}
                  />
                </div>

                <div className="oc-field">
                  <label>Fecha Pedido <span className="req">*</span></label>
                  <input type="date" value={fechaPedido} onChange={(e) => setFechaPedido(e.target.value)} />
                </div>

                <div className="oc-field">
                  <label>Fecha Entrega</label>
                  <input type="date" value={fechaEntrega} onChange={(e) => setFechaEntrega(e.target.value)} />
                </div>

                <div className="oc-field">
                  <label>Cotización No.</label>
                  <input
                    type="text"
                    placeholder="Ej. COT-2026-089"
                    value={cotizacionNo}
                    onChange={(e) => setCotizacionNo(e.target.value)}
                  />
                </div>

                <div className="oc-field oc-span-2">
                  <label>Lugar de Entrega</label>
                  <input
                    type="text"
                    list="oc-entrega-list"
                    placeholder="Lugar donde el proveedor debe entregar"
                    value={lugarEntrega}
                    onChange={(e) => setLugarEntrega(e.target.value)}
                  />
                  <datalist id="oc-entrega-list">
                    <option value="Vía 40 #85-999, Parque Industrial Logika Vía 40 - Barranquilla" />
                    {pdvsList.map((p) => (
                      <option key={p.id} value={`${p.nombre}${p.direccion ? ' - ' + p.direccion : ''} (${p.ciudad || ''})`} />
                    ))}
                  </datalist>
                </div>

                <div className="oc-field">
                  <label>Forma de Pago</label>
                  <input
                    type="text"
                    list="oc-formas-pago"
                    placeholder="Ej. Crédito 30 días"
                    value={formaPago}
                    onChange={(e) => setFormaPago(e.target.value)}
                  />
                  <datalist id="oc-formas-pago">
                    {FORMAS_PAGO.map((fp) => (
                      <option key={fp} value={fp} />
                    ))}
                  </datalist>
                </div>

                <div className="oc-field">
                  <label>Moneda</label>
                  <select value={moneda} onChange={(e) => setMoneda(e.target.value)}>
                    {MONEDAS.map((m) => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                </div>

                <div className="oc-field">
                  <label>Área / PDV Solicitante</label>
                  <input
                    type="text"
                    list="oc-areas-list"
                    placeholder="Ej. Administración / Mantenimiento / PDV Buenavista"
                    value={areaSolicitante}
                    onChange={(e) => setAreaSolicitante(e.target.value)}
                  />
                  <datalist id="oc-areas-list">
                    <option value="Administración" />
                    <option value="Logika" />
                    <option value="Compras y Logística" />
                    {areasList.map((a) => (
                      <option key={`a-${a.id}`} value={a.nombre} />
                    ))}
                    {pdvsList.map((p) => (
                      <option key={`p-${p.id}`} value={`PDV ${p.nombre}`} />
                    ))}
                  </datalist>
                </div>

                <div className="oc-field">
                  <label>Estado de la Orden</label>
                  <select value={estadoOc} onChange={(e) => setEstadoOc(e.target.value)}>
                    <option value="aprobada">✅ Hecha / Aprobada</option>
                    <option value="emitida">📤 Emitida</option>
                    <option value="borrador">📝 Borrador</option>
                    <option value="anulada">🚫 Anulada</option>
                  </select>
                </div>
              </div>
            </div>
          </section>

          {/* SECCIÓN 2: ÍTEMS, COSTOS E IMÁGENES POR ÍTEM */}
          <section className="oc-card">
            <div className="oc-card-head">
              <div>
                <h2>2. Detalle de Ítems, Costos e Imagen de Referencia</h2>
                <p className="oc-hint">Tip: Sube una foto en cada fila o haz clic en la descripción y presiona <strong>Ctrl + V</strong> para pegar una captura del producto.</p>
              </div>
              <button type="button" className="oc-btn oc-btn-primary" onClick={addItemRow}>
                ➕ Agregar Ítem
              </button>
            </div>

            <div className="oc-card-body">
              <div className="oc-table-scroll">
                <table className="oc-items-table">
                  <thead>
                    <tr>
                      <th style={{ width: '40px' }}>#</th>
                      <th style={{ width: '74px' }}>Imagen</th>
                      <th style={{ minWidth: '230px' }}>Descripción del Ítem *</th>
                      <th style={{ width: '88px' }}>U.M</th>
                      <th style={{ width: '92px' }}>Cantidad</th>
                      <th style={{ width: '148px' }}>Valor Unitario</th>
                      <th style={{ width: '82px' }}>Dscto %</th>
                      <th style={{ width: '88px' }}>IVA %</th>
                      <th style={{ width: '138px', textAlign: 'right' }}>Valor (Subtotal)</th>
                      <th style={{ width: '82px' }}>Acción</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((it, idx) => {
                      const rowCalc = totales.rows[idx] || { neto: 0, totalLinea: 0 };
                      const isUploadingThis = uploadingKey === `item_${idx}`;
                      return (
                        <tr key={it._key || idx} onPaste={(e) => handleItemPaste(idx, e)}>
                          <td className="oc-td-center"><strong>{idx + 1}</strong></td>
                          <td className="oc-td-center">
                            {it.imagen_url ? (
                              <div className="oc-thumb-box">
                                <img
                                  src={it.imagen_url}
                                  alt={`Ítem ${idx + 1}`}
                                  onClick={() => setZoomImage({ url: it.imagen_url, title: it.descripcion || `Ítem #${idx + 1}` })}
                                />
                                <button
                                  type="button"
                                  className="oc-thumb-del"
                                  onClick={() => handleItemChange(idx, 'imagen_url', '')}
                                >
                                  ×
                                </button>
                              </div>
                            ) : (
                              <label className="oc-upload-mini" title="Subir imagen de referencia">
                                {isUploadingThis ? '⏳' : '📷'}
                                <input
                                  type="file"
                                  accept="image/*"
                                  hidden
                                  onChange={(e) => handleItemImageSelect(idx, e.target.files?.[0])}
                                />
                              </label>
                            )}
                          </td>
                          <td>
                            <textarea
                              rows={2}
                              placeholder="Descripción detallada del producto o servicio (o pega imagen con Ctrl+V)..."
                              value={it.descripcion}
                              onChange={(e) => handleItemChange(idx, 'descripcion', e.target.value)}
                            />
                          </td>
                          <td>
                            <input
                              type="text"
                              list="oc-um-list"
                              value={it.unidad}
                              onChange={(e) => handleItemChange(idx, 'unidad', e.target.value.toUpperCase())}
                              style={{ textAlign: 'center', fontWeight: 600 }}
                            />
                          </td>
                          <td>
                            <input
                              type="number"
                              min="0"
                              step="any"
                              value={it.cantidad}
                              onChange={(e) => handleItemChange(idx, 'cantidad', e.target.value)}
                              style={{ textAlign: 'center' }}
                            />
                          </td>
                          <td>
                            <input
                              type="number"
                              min="0"
                              step="any"
                              placeholder="0"
                              value={it.valor_unitario}
                              onChange={(e) => handleItemChange(idx, 'valor_unitario', e.target.value)}
                              style={{ textAlign: 'right', fontWeight: 600 }}
                            />
                            {Number(it.valor_unitario) > 0 && (
                              <div className="oc-mini-money">{fmtMoney(it.valor_unitario, moneda)}</div>
                            )}
                          </td>
                          <td>
                            <input
                              type="number"
                              min="0"
                              max="100"
                              step="any"
                              value={it.descuento_pct}
                              onChange={(e) => handleItemChange(idx, 'descuento_pct', e.target.value)}
                              style={{ textAlign: 'center' }}
                            />
                          </td>
                          <td>
                            {tipoCalculo === 'aiu' ? (
                              <span className="oc-mini-money" title="En modo AIU el IVA se calcula abajo sobre la Utilidad">AIU</span>
                            ) : (
                              <select
                                value={String(it.iva_pct)}
                                onChange={(e) => handleItemChange(idx, 'iva_pct', Number(e.target.value))}
                              >
                                <option value="19">19%</option>
                                <option value="5">5%</option>
                                <option value="0">0%</option>
                                <option value="16">16%</option>
                              </select>
                            )}
                          </td>
                          <td style={{ textAlign: 'right', fontWeight: 700, color: '#3D1F14' }}>
                            <div>{fmtMoney(rowCalc.neto, moneda)}</div>
                            {rowCalc.iVal > 0 && (
                              <div className="oc-mini-money">+IVA: {fmtMoney(rowCalc.totalLinea, moneda)}</div>
                            )}
                          </td>
                          <td className="oc-td-center">
                            <div className="oc-row-btns">
                              <button type="button" title="Duplicar ítem" onClick={() => duplicateItemRow(idx)}>📋</button>
                              <button type="button" title="Eliminar ítem" className="danger" onClick={() => removeItemRow(idx)}>🗑️</button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <datalist id="oc-um-list">
                  {UNIDADES.map((u) => (
                    <option key={u} value={u} />
                  ))}
                </datalist>
              </div>

              <div className="oc-items-footer">
                <div className="oc-left-options">
                  <button type="button" className="oc-btn oc-btn-secondary" onClick={addItemRow}>
                    ➕ Agregar otra fila
                  </button>
                  <label className="oc-check-inline">
                    <input
                      type="checkbox"
                      checked={incluirMiniaturasTabla}
                      onChange={(e) => setIncluirMiniaturasTabla(e.target.checked)}
                    />
                    <span>Incluir miniatura de la imagen en la tabla principal del Excel (además de la hoja Anexo Visual)</span>
                  </label>

                  <div className="oc-son-box">
                    <div className="oc-son-header">
                      <strong>SON (Valor en letras):</strong>
                      <label className="oc-check-inline">
                        <input
                          type="checkbox"
                          checked={autoLetras}
                          onChange={(e) => {
                            setAutoLetras(e.target.checked);
                            if (!e.target.checked) setCustomLetras(totales.letras);
                          }}
                        />
                        <span>Automático</span>
                      </label>
                    </div>
                    {autoLetras ? (
                      <div className="oc-son-preview">{totales.letras}</div>
                    ) : (
                      <input
                        type="text"
                        value={customLetras}
                        onChange={(e) => setCustomLetras(e.target.value.toUpperCase())}
                      />
                    )}
                  </div>
                </div>

                <div style={{ minWidth: '330px', flex: '0 1 380px' }}>
                  {/* Selector de Régimen: IVA Normal vs Formato AIU Contratistas */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px', marginBottom: '10px' }}>
                    <button
                      type="button"
                      onClick={() => setTipoCalculo('normal')}
                      className={`oc-btn ${tipoCalculo === 'normal' ? 'oc-btn-primary' : 'oc-btn-secondary'}`}
                      style={{ padding: '8px 10px', fontSize: '0.79rem' }}
                    >
                      📊 IVA Normal (19%)
                    </button>
                    <button
                      type="button"
                      onClick={() => setTipoCalculo('aiu')}
                      className={`oc-btn ${tipoCalculo === 'aiu' ? 'oc-btn-primary' : 'oc-btn-secondary'}`}
                      style={{ padding: '8px 10px', fontSize: '0.79rem' }}
                    >
                      🏗️ Formato AIU (% Extra)
                    </button>
                  </div>

                  {tipoCalculo === 'aiu' ? (
                    <div style={{ background: '#FEF3C7', border: '1px solid #F59E0B', borderRadius: '11px', padding: '10px 12px', marginBottom: '10px', fontSize: '0.79rem' }}>
                      <strong style={{ color: '#78350F', display: 'block', marginBottom: '6px' }}>
                        🏗️ Porcentajes AIU del Contratista:
                      </strong>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '6px', marginBottom: '8px' }}>
                        <div>
                          <label style={{ fontSize: '0.71rem', fontWeight: 700, display: 'block' }}>Admin %</label>
                          <input type="number" step="any" min="0" value={aiuAdminPct} onChange={(e) => setAiuAdminPct(e.target.value)} style={{ width: '100%', padding: '5px', borderRadius: '6px', border: '1px solid #D97706', textAlign: 'center', fontWeight: 700 }} />
                        </div>
                        <div>
                          <label style={{ fontSize: '0.71rem', fontWeight: 700, display: 'block' }}>Imprev %</label>
                          <input type="number" step="any" min="0" value={aiuImprevPct} onChange={(e) => setAiuImprevPct(e.target.value)} style={{ width: '100%', padding: '5px', borderRadius: '6px', border: '1px solid #D97706', textAlign: 'center', fontWeight: 700 }} />
                        </div>
                        <div>
                          <label style={{ fontSize: '0.71rem', fontWeight: 700, display: 'block' }}>Utilidad %</label>
                          <input type="number" step="any" min="0" value={aiuUtilidadPct} onChange={(e) => setAiuUtilidadPct(e.target.value)} style={{ width: '100%', padding: '5px', borderRadius: '6px', border: '1px solid #D97706', textAlign: 'center', fontWeight: 700 }} />
                        </div>
                        <div>
                          <label style={{ fontSize: '0.71rem', fontWeight: 700, display: 'block' }}>IVA %</label>
                          <input type="number" step="any" min="0" value={aiuIvaPct} onChange={(e) => setAiuIvaPct(e.target.value)} style={{ width: '100%', padding: '5px', borderRadius: '6px', border: '1px solid #D97706', textAlign: 'center', fontWeight: 700 }} />
                        </div>
                      </div>
                      <div>
                        <label style={{ fontSize: '0.72rem', fontWeight: 700, marginRight: '6px' }}>Base del IVA:</label>
                        <select
                          value={baseIvaAiu}
                          onChange={(e) => setBaseIvaAiu(e.target.value)}
                          style={{ padding: '4px 8px', borderRadius: '6px', border: '1px solid #D97706', fontSize: '0.76rem', background: '#fff' }}
                        >
                          <option value="utilidad">Solo sobre Utilidad (Estándar DIAN)</option>
                          <option value="aiu_completo">Sobre suma A + I + U (Ej. RYL)</option>
                        </select>
                      </div>
                    </div>
                  ) : (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '10px', fontSize: '0.76rem' }}>
                      <div>
                        <label style={{ fontWeight: 700, display: 'block', marginBottom: '3px', color: '#4A3A31' }}>Descuento Global % (opc.)</label>
                        <input type="number" min="0" max="100" step="any" value={descuentoGlobalPct} onChange={(e) => setDescuentoGlobalPct(e.target.value)} style={{ width: '100%', padding: '6px 8px', borderRadius: '7px', border: '1px solid var(--color-border)' }} />
                      </div>
                      <div>
                        <label style={{ fontWeight: 700, display: 'block', marginBottom: '3px', color: '#4A3A31' }}>Transporte / Flete $ (opc.)</label>
                        <input type="number" min="0" step="any" placeholder="0" value={transporte} onChange={(e) => setTransporte(e.target.value)} style={{ width: '100%', padding: '6px 8px', borderRadius: '7px', border: '1px solid var(--color-border)' }} />
                      </div>
                    </div>
                  )}

                  <div className="oc-totals-box">
                    <div className="oc-tot-row">
                      <span>Sub Total:</span>
                      <strong>{fmtMoney(totales.subtotal, moneda)}</strong>
                    </div>
                    {(totales.descuento > 0 || tipoCalculo === 'normal') && (
                      <div className="oc-tot-row">
                        <span>Descuento{Number(descuentoGlobalPct) > 0 ? ` (${descuentoGlobalPct}%)` : ''}:</span>
                        <strong style={{ color: totales.descuento > 0 ? '#B91C1C' : 'inherit' }}>
                          {totales.descuento > 0 ? `- ${fmtMoney(totales.descuento, moneda)}` : fmtMoney(0, moneda)}
                        </strong>
                      </div>
                    )}
                    {tipoCalculo === 'aiu' && (
                      <>
                        <div className="oc-tot-row" style={{ background: '#FFFBEB' }}>
                          <span>Administración ({aiuAdminPct || 0}%):</span>
                          <strong>{fmtMoney(totales.adminVal, moneda)}</strong>
                        </div>
                        <div className="oc-tot-row" style={{ background: '#FFFBEB' }}>
                          <span>Imprevistos ({aiuImprevPct || 0}%):</span>
                          <strong>{fmtMoney(totales.imprevVal, moneda)}</strong>
                        </div>
                        <div className="oc-tot-row" style={{ background: '#FFFBEB' }}>
                          <span>Utilidad ({aiuUtilidadPct || 0}%):</span>
                          <strong>{fmtMoney(totales.utilidadVal, moneda)}</strong>
                        </div>
                      </>
                    )}
                    {totales.transpVal > 0 && (
                      <div className="oc-tot-row">
                        <span>Transporte:</span>
                        <strong>{fmtMoney(totales.transpVal, moneda)}</strong>
                      </div>
                    )}
                    <div className="oc-tot-row">
                      <span>{tipoCalculo === 'aiu' ? `IVA s/ utilidad (${aiuIvaPct || 19}%):` : 'I.V.A. :'}</span>
                      <strong>{fmtMoney(totales.iva, moneda)}</strong>
                    </div>
                    <div className="oc-tot-row oc-tot-grand">
                      <span>Total :</span>
                      <strong>{fmtMoney(totales.total, moneda)}</strong>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* SECCIÓN 3 Y 4: ANEXOS Y FIRMA */}
          <div className="oc-bottom-grid">
            <section className="oc-card">
              <div className="oc-card-head">
                <h2>3. Imágenes de Cotización / Soportes Visuales</h2>
              </div>
              <div
                className="oc-card-body"
                onPaste={async (e) => {
                  const files = [];
                  for (const ci of e.clipboardData?.items || []) {
                    if (ci.type.startsWith('image/')) {
                      const b = ci.getAsFile();
                      if (b) files.push(new File([b], `cotizacion_${Date.now()}.png`, { type: b.type }));
                    }
                  }
                  if (files.length > 0) await handleAnexosFiles(files);
                }}
              >
                <label className="oc-dropzone">
                  <input
                    type="file"
                    accept="image/*,.pdf"
                    multiple
                    hidden
                    onChange={(e) => handleAnexosFiles(e.target.files)}
                  />
                  <div style={{ fontSize: '1.8rem' }}>{uploadingKey === 'anexo_general' ? '⏳' : '🖼️'}</div>
                  <strong>Haz clic para subir fotos o capturas de la cotización</strong>
                  <span>También puedes hacer clic aquí y pegar imágenes con Ctrl + V (se exportan en el Excel).</span>
                </label>

                {anexos.length > 0 && (
                  <div className="oc-anexos-grid">
                    {anexos.map((an, i) => (
                      <div key={i} className="oc-anexo-item">
                        {String(an.url).endsWith('.pdf') ? (
                          <a href={an.url} target="_blank" rel="noreferrer" className="oc-pdf-chip">
                            📄 {an.nombre || `PDF #${i + 1}`}
                          </a>
                        ) : (
                          <img
                            src={an.url}
                            alt={an.nombre || 'Anexo'}
                            onClick={() => setZoomImage({ url: an.url, title: an.nombre || `Soporte #${i + 1}` })}
                          />
                        )}
                        <button
                          type="button"
                          className="oc-thumb-del"
                          onClick={() => setAnexos((prev) => prev.filter((_, idx) => idx !== i))}
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="oc-field" style={{ marginTop: '14px' }}>
                  <label>OBSERVACIÓN (Impresa en el formato CP-F-CWB-01)</label>
                  <textarea
                    rows={3}
                    placeholder="Condiciones especiales, referencias técnicas, tiempos de garantía o notas para el proveedor..."
                    value={observaciones}
                    onChange={(e) => setObservaciones(e.target.value)}
                  />
                </div>
              </div>
            </section>

            <section className="oc-card">
              <div className="oc-card-head">
                <h2>4. Autorización Administrativa y Firma</h2>
              </div>
              <div className="oc-card-body">
                <div className="oc-field">
                  <label>Nombre de quien Autoriza</label>
                  <input type="text" value={directoraNombre} onChange={(e) => setDirectoraNombre(e.target.value)} />
                </div>
                <div className="oc-field" style={{ marginTop: '10px' }}>
                  <label>Cargo</label>
                  <input type="text" value={directoraCargo} onChange={(e) => setDirectoraCargo(e.target.value)} />
                </div>

                <div className="oc-sig-box">
                  <div className="oc-sig-header">
                    <strong>Firma Digital en el Excel (Opcional)</strong>
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                      {currentUser?.firma && (
                        <button type="button" className="oc-btn-xs" onClick={() => setFirmaAutoriza(currentUser.firma)}>
                          ✍️ Usar mi firma
                        </button>
                      )}
                      <button type="button" className="oc-btn-xs" onClick={() => setSigModalOpen(true)}>
                        🖊️ Dibujar / Subir PNG
                      </button>
                      {firmaAutoriza && (
                        <button type="button" className="oc-btn-xs danger" onClick={() => setFirmaAutoriza('')}>
                          Quitar
                        </button>
                      )}
                    </div>
                  </div>
                  {firmaAutoriza ? (
                    <div className="oc-sig-preview">
                      <img src={firmaAutoriza} alt="Firma autorización" />
                    </div>
                  ) : (
                    <p className="oc-hint" style={{ margin: '8px 0 0' }}>
                      Sin firma digital adjunta (quedará el espacio limpio para firma manuscrita o sello).
                    </p>
                  )}
                </div>

                <div className="oc-legal-note">
                  <strong>Nota impresa en formato oficial:</strong> Cierre de facturación los 25 de cada mes (después de esta fecha entregar con remisión). Horario de recibo de mercancía: 07:00 a.m. a 01:00 p.m.
                </div>
              </div>
            </section>
          </div>

          <div className="oc-submit-bar">
            <button type="button" className="oc-btn oc-btn-secondary" onClick={() => openPreview('current')}>
              👁️ Vista Previa Formato Oficial
            </button>
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="oc-btn oc-btn-secondary"
                style={{ background: '#FEF3C7', borderColor: '#F59E0B', color: '#78350F' }}
                disabled={saving}
                title="Guarda tu avance actual en Seguimiento / Pendientes para terminarlo después sin perder datos"
                onClick={() => handleSave(false, 'borrador')}
              >
                {saving ? 'Guardando...' : '⏳ Guardar Pendiente (Seguir después)'}
              </button>
              <button
                type="button"
                className="oc-btn oc-btn-primary"
                disabled={saving}
                onClick={() => requestGenerateOrSave(false)}
              >
                {saving ? 'Guardando...' : editingId ? '💾 Actualizar Orden' : '💾 Guardar Orden'}
              </button>
              <button
                type="button"
                className="oc-btn oc-btn-excel"
                disabled={saving}
                onClick={() => requestGenerateOrSave(true)}
              >
                {saving ? 'Generando...' : '📗 Guardar y Descargar Excel (.xlsx)'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================== MODAL CONFIRMACIÓN DE NÚMERO DE ORDEN AL GENERAR ===================== */}
      {confirmGenerateModal && (
        <div className="oc-modal-backdrop" onClick={() => !saving && setConfirmGenerateModal(null)}>
          <div className="oc-modal-card" style={{ maxWidth: '470px' }} onClick={(e) => e.stopPropagation()}>
            <div className="oc-card-head">
              <h2>🔢 Confirmar Número de Orden</h2>
              <button
                type="button"
                className="oc-close-btn"
                disabled={saving}
                onClick={() => setConfirmGenerateModal(null)}
              >
                ×
              </button>
            </div>
            <div className="oc-card-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div style={{ background: '#FAF5EF', border: '1px solid #E5D7C7', borderRadius: '12px', padding: '12px 14px', fontSize: '0.85rem', color: '#3D1F14' }}>
                <div>
                  Siguiente número de orden consecutivo: <strong style={{ fontSize: '0.98rem', color: '#6B3A2A' }}>{confirmGenerateModal.suggestedNext}</strong>
                </div>
                <div style={{ marginTop: '4px', fontSize: '0.78rem', color: '#6B5B52' }}>
                  Proveedor: <strong>{proveedorNombre || '—'}</strong> · Total: <strong>{fmtMoney(totales.total, moneda)}</strong>
                </div>
              </div>

              <div className="oc-field">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '5px' }}>
                  <label style={{ marginBottom: 0 }}>
                    {canEditNumeroOc ? 'Número de Orden a generar (puedes cambiarlo si lo requieres)' : 'Número de Orden asignado'}
                  </label>
                  {canEditNumeroOc && confirmGenerateModal.chosenNumero !== confirmGenerateModal.suggestedNext && (
                    <button
                      type="button"
                      className="oc-btn-xs"
                      onClick={() =>
                        setConfirmGenerateModal((prev) => ({ ...prev, chosenNumero: prev.suggestedNext }))
                      }
                    >
                      ↺ Usar {confirmGenerateModal.suggestedNext}
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  value={confirmGenerateModal.chosenNumero}
                  readOnly={!canEditNumeroOc}
                  autoFocus={canEditNumeroOc}
                  onChange={(e) => {
                    if (!canEditNumeroOc) return;
                    const val = e.target.value;
                    setConfirmGenerateModal((prev) => ({ ...prev, chosenNumero: val }));
                    setNumeroOc(val);
                    setNumeroOcTouched(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !saving) {
                      e.preventDefault();
                      handleSave(confirmGenerateModal.downloadAfter, confirmGenerateModal.targetEstado, confirmGenerateModal.chosenNumero);
                    }
                  }}
                  style={{
                    fontSize: '1.08rem',
                    fontWeight: 800,
                    color: '#3D1F14',
                    letterSpacing: '0.03em',
                    background: canEditNumeroOc ? '#FFFFFF' : '#F5EFE8',
                  }}
                />
                {!canEditNumeroOc && (
                  <small style={{ color: '#7A6A60', fontSize: '0.75rem', marginTop: '4px', display: 'block' }}>
                    🔒 Solo los cargos con el permiso &ldquo;Editar Número de Orden&rdquo; pueden personalizar el consecutivo.
                  </small>
                )}
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '4px' }}>
                <button
                  type="button"
                  className="oc-btn oc-btn-secondary"
                  disabled={saving}
                  onClick={() => setConfirmGenerateModal(null)}
                >
                  Volver
                </button>
                <button
                  type="button"
                  className={`oc-btn ${confirmGenerateModal.downloadAfter ? 'oc-btn-excel' : 'oc-btn-primary'}`}
                  disabled={saving || !String(confirmGenerateModal.chosenNumero || '').trim()}
                  onClick={() =>
                    handleSave(
                      confirmGenerateModal.downloadAfter,
                      confirmGenerateModal.targetEstado,
                      confirmGenerateModal.chosenNumero
                    )
                  }
                >
                  {saving
                    ? 'Generando...'
                    : confirmGenerateModal.downloadAfter
                    ? `📗 Generar ${confirmGenerateModal.chosenNumero} y Excel`
                    : `✅ Confirmar y Generar ${confirmGenerateModal.chosenNumero}`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================== MODAL CREAR / EDITAR PROVEEDOR ===================== */}
      {provModal && (
        <div className="oc-modal-backdrop" onClick={() => setProvModal(null)}>
          <div className="oc-modal-card" style={{ maxWidth: '560px' }} onClick={(e) => e.stopPropagation()}>
            <div className="oc-card-head">
              <h2>{provModal.id ? '✏️ Editar Proveedor' : '➕ Registrar Nuevo Proveedor'}</h2>
              <button type="button" className="oc-close-btn" onClick={() => setProvModal(null)}>×</button>
            </div>
            <form className="oc-card-body" onSubmit={handleSaveProveedorModal}>
              <div className="oc-grid-2-modal">
                <div className="oc-field" style={{ gridColumn: 'span 2' }}>
                  <label>Razón Social / Nombre del Proveedor <span className="req">*</span></label>
                  <input
                    type="text"
                    required
                    value={provModal.nombre || ''}
                    onChange={(e) => setProvModal({ ...provModal, nombre: e.target.value })}
                  />
                </div>
                <div className="oc-field">
                  <label>N.I.T</label>
                  <input
                    type="text"
                    value={provModal.nit || ''}
                    onChange={(e) => setProvModal({ ...provModal, nit: e.target.value })}
                  />
                </div>
                <div className="oc-field">
                  <label>Teléfono</label>
                  <input
                    type="text"
                    value={provModal.telefono || ''}
                    onChange={(e) => setProvModal({ ...provModal, telefono: e.target.value })}
                  />
                </div>
                <div className="oc-field" style={{ gridColumn: 'span 2' }}>
                  <label>Dirección</label>
                  <input
                    type="text"
                    value={provModal.direccion || ''}
                    onChange={(e) => setProvModal({ ...provModal, direccion: e.target.value })}
                  />
                </div>
                <div className="oc-field">
                  <label>Contacto / Asesor</label>
                  <input
                    type="text"
                    value={provModal.contacto || ''}
                    onChange={(e) => setProvModal({ ...provModal, contacto: e.target.value })}
                  />
                </div>
                <div className="oc-field">
                  <label>Correo Electrónico</label>
                  <input
                    type="email"
                    value={provModal.email || ''}
                    onChange={(e) => setProvModal({ ...provModal, email: e.target.value })}
                  />
                </div>
                <div className="oc-field">
                  <label>Forma de Pago Habitual</label>
                  <input
                    type="text"
                    list="oc-formas-pago"
                    value={provModal.forma_pago || ''}
                    onChange={(e) => setProvModal({ ...provModal, forma_pago: e.target.value })}
                  />
                </div>
                <div className="oc-field">
                  <label>Alias de Búsqueda (ej. Oasis, RYL)</label>
                  <input
                    type="text"
                    value={provModal.alias_busqueda || ''}
                    onChange={(e) => setProvModal({ ...provModal, alias_busqueda: e.target.value })}
                  />
                </div>
                <div className="oc-field" style={{ gridColumn: 'span 2', background: '#FAF5EF', padding: '10px 12px', borderRadius: '10px', border: '1px solid var(--color-border)' }}>
                  <label>Régimen de Facturación por Defecto del Proveedor</label>
                  <select
                    value={provModal.tipo_calculo || 'normal'}
                    onChange={(e) => setProvModal({ ...provModal, tipo_calculo: e.target.value })}
                  >
                    <option value="normal">📊 IVA Normal (Estándar 19% / 5% / 0%)</option>
                    <option value="aiu">🏗️ Contratista con AIU (% Administración, Imprevistos y Utilidad)</option>
                  </select>
                  {provModal.tipo_calculo === 'aiu' && (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px', marginTop: '10px' }}>
                      <div>
                        <label style={{ fontSize: '0.73rem' }}>Admin %</label>
                        <input type="number" step="any" value={provModal.aiu_admin_pct ?? 10} onChange={(e) => setProvModal({ ...provModal, aiu_admin_pct: e.target.value })} />
                      </div>
                      <div>
                        <label style={{ fontSize: '0.73rem' }}>Imprev %</label>
                        <input type="number" step="any" value={provModal.aiu_imprev_pct ?? 5} onChange={(e) => setProvModal({ ...provModal, aiu_imprev_pct: e.target.value })} />
                      </div>
                      <div>
                        <label style={{ fontSize: '0.73rem' }}>Utilidad %</label>
                        <input type="number" step="any" value={provModal.aiu_utilidad_pct ?? 5} onChange={(e) => setProvModal({ ...provModal, aiu_utilidad_pct: e.target.value })} />
                      </div>
                      <div>
                        <label style={{ fontSize: '0.73rem' }}>Base IVA</label>
                        <select value={provModal.base_iva_aiu || 'utilidad'} onChange={(e) => setProvModal({ ...provModal, base_iva_aiu: e.target.value })}>
                          <option value="utilidad">Utilidad</option>
                          <option value="aiu_completo">A+I+U</option>
                        </select>
                      </div>
                    </div>
                  )}
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '16px' }}>
                <button type="button" className="oc-btn oc-btn-secondary" onClick={() => setProvModal(null)}>
                  Cancelar
                </button>
                <button type="submit" className="oc-btn oc-btn-primary">
                  💾 Guardar Proveedor
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================== MODAL DE FIRMA DIGITAL ===================== */}
      {sigModalOpen && (
        <div className="oc-modal-backdrop" onClick={() => setSigModalOpen(false)}>
          <div className="oc-modal-card" style={{ maxWidth: '480px' }} onClick={(e) => e.stopPropagation()}>
            <div className="oc-card-head">
              <h2>✍️ Firma de Autorización</h2>
              <button type="button" className="oc-close-btn" onClick={() => setSigModalOpen(false)}>×</button>
            </div>
            <div className="oc-card-body">
              <div style={{ display: 'flex', gap: '8px', marginBottom: '12px' }}>
                <button
                  type="button"
                  className={`oc-btn ${sigMode === 'draw' ? 'oc-btn-primary' : 'oc-btn-secondary'}`}
                  onClick={() => setSigMode('draw')}
                >
                  Dibujar
                </button>
                <button
                  type="button"
                  className={`oc-btn ${sigMode === 'upload' ? 'oc-btn-primary' : 'oc-btn-secondary'}`}
                  onClick={() => setSigMode('upload')}
                >
                  Subir PNG / Imagen
                </button>
              </div>

              {sigMode === 'draw' ? (
                <div>
                  <canvas
                    ref={sigCanvasRef}
                    style={{ width: '100%', height: '170px', border: '1.5px dashed #B8922E', borderRadius: '10px', background: '#FFFDF9', touchAction: 'none' }}
                    onMouseDown={(e) => {
                      isDrawingRef.current = true;
                      const r = sigCanvasRef.current.getBoundingClientRect();
                      const ctx = sigCanvasRef.current.getContext('2d');
                      ctx.beginPath();
                      ctx.moveTo(e.clientX - r.left, e.clientY - r.top);
                    }}
                    onMouseMove={(e) => {
                      if (!isDrawingRef.current) return;
                      const r = sigCanvasRef.current.getBoundingClientRect();
                      const ctx = sigCanvasRef.current.getContext('2d');
                      ctx.lineTo(e.clientX - r.left, e.clientY - r.top);
                      ctx.stroke();
                    }}
                    onMouseUp={() => { isDrawingRef.current = false; }}
                    onMouseLeave={() => { isDrawingRef.current = false; }}
                  />
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '12px' }}>
                    <button
                      type="button"
                      className="oc-btn oc-btn-secondary"
                      onClick={() => {
                        const c = sigCanvasRef.current;
                        if (c) c.getContext('2d').clearRect(0, 0, c.width, c.height);
                      }}
                    >
                      Limpiar
                    </button>
                    <button
                      type="button"
                      className="oc-btn oc-btn-primary"
                      onClick={() => {
                        const trimmed = trimSignatureCanvas(sigCanvasRef.current, 10);
                        if (!trimmed) {
                          showToast('error', 'Dibuja la firma primero');
                          return;
                        }
                        setFirmaAutoriza(trimmed);
                        setSigModalOpen(false);
                      }}
                    >
                      Usar Firma
                    </button>
                  </div>
                </div>
              ) : (
                <label className="oc-dropzone">
                  <input
                    type="file"
                    accept="image/*"
                    hidden
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      try {
                        const png = await processSignatureImageFile(f, { removeWhiteBg: true });
                        setFirmaAutoriza(png);
                        setSigModalOpen(false);
                      } catch (err) {
                        showToast('error', err.message || 'Error procesando imagen');
                      }
                    }}
                  />
                  <strong>Seleccionar imagen de firma (fondo limpio automático)</strong>
                </label>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ===================== MODAL VISTA PREVIA FORMATO CP-F-CWB-01 ===================== */}
      {previewOrden && (
        <div className="oc-modal-backdrop" onClick={() => setPreviewOrden(null)}>
          <div className="oc-modal-card oc-preview-modal" onClick={(e) => e.stopPropagation()}>
            <div className="oc-card-head no-print">
              <h2>👁️ Formato Oficial — CP-F-CWB-01 ({previewOrden.numero_oc})</h2>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                {previewOrden.id && (
                  <>
                    <button
                      type="button"
                      className="oc-btn oc-btn-secondary"
                      onClick={() => {
                        const id = previewOrden.id;
                        setPreviewOrden(null);
                        loadOrdenIntoForm(id, true);
                      }}
                    >
                      📋 Duplicar OC
                    </button>
                    <button
                      type="button"
                      className="oc-btn oc-btn-excel"
                      onClick={() => window.open(`/api/ordenes-compra?id=${previewOrden.id}&action=download`, '_blank')}
                    >
                      📗 Descargar Excel
                    </button>
                  </>
                )}
                <button type="button" className="oc-btn oc-btn-primary" onClick={() => window.print()}>
                  🖨️ Imprimir / PDF
                </button>
                <button type="button" className="oc-close-btn" onClick={() => setPreviewOrden(null)}>×</button>
              </div>
            </div>

            <div className="oc-paper">
              <table className="oc-doc-header">
                <tbody>
                  <tr>
                    <td rowSpan={3} className="oc-doc-logo">
                      <img src="/images/logo-crepes-round-brown.png" alt="Crepes & Waffles" />
                    </td>
                    <td colSpan={3} className="oc-doc-title">DEPARTAMENTO DE COMPRAS</td>
                  </tr>
                  <tr>
                    <td colSpan={3} className="oc-doc-title">Orden De Compra</td>
                  </tr>
                  <tr className="oc-doc-meta">
                    <td>Código: CP-F-CWB-01</td>
                    <td>Fecha: 07-Dic-23</td>
                    <td>Versión: 01</td>
                  </tr>
                </tbody>
              </table>

              <div className="oc-doc-company-row">
                <div>
                  <strong>CREPES CARIBE S.A.</strong><br />
                  Nit. 802.006.391 -1<br />
                  Vía 40 #85-999, Parque industrial Logika vía 40<br />
                  Barranquilla - Colombia<br />
                  Teléfono: (5) 3582662
                </div>
                <div className="oc-doc-num">
                  <span>ORDEN DE COMPRA No.</span>
                  <strong>{previewOrden.numero_oc}</strong>
                </div>
              </div>

              <div className="oc-doc-supplier-grid">
                <div>
                  <div><strong>Señores:</strong> {previewOrden.proveedor_nombre}</div>
                  <div><strong>Dirección:</strong> {previewOrden.proveedor_direccion}</div>
                  <div><strong>N.I.T:</strong> {previewOrden.proveedor_nit}</div>
                  <div><strong>Teléfono:</strong> {previewOrden.proveedor_telefono}</div>
                  <div><strong>Fecha Pedido:</strong> {previewOrden.fecha_pedido}</div>
                  <div><strong>Fecha Entrega:</strong> {previewOrden.fecha_entrega}</div>
                </div>
                <div>
                  <div><strong>Entrega:</strong> {previewOrden.lugar_entrega}</div>
                  <div style={{ marginTop: '14px' }}><strong>Cotización No. :</strong> {previewOrden.cotizacion_no}</div>
                  <div><strong>Forma de pago:</strong> {previewOrden.forma_pago}</div>
                  <div><strong>Moneda:</strong> {previewOrden.moneda}</div>
                </div>
              </div>

              <table className="oc-doc-items">
                <thead>
                  <tr>
                    <th>Descripción del Item</th>
                    <th>U.M</th>
                    <th>Cantidad</th>
                    <th>Valor</th>
                    <th>Dscto</th>
                    <th>IVA</th>
                    <th>Valor</th>
                  </tr>
                </thead>
                <tbody>
                  {(previewOrden.items_lista || []).map((it, idx) => {
                    const cant = Number(it.cantidad) || 0;
                    const unit = Number(it.valor_unitario) || 0;
                    const neto = it.valor_neto !== undefined ? it.valor_neto : cant * unit * (1 - (Number(it.descuento_pct) || 0) / 100);
                    return (
                      <tr key={idx}>
                        <td style={{ textAlign: 'left' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            {it.imagen_url && (
                              <img src={it.imagen_url} alt="" style={{ width: '38px', height: '38px', objectFit: 'cover', borderRadius: '4px', border: '1px solid #ddd' }} />
                            )}
                            <span style={{ whiteSpace: 'pre-line' }}>{it.descripcion}</span>
                          </div>
                        </td>
                        <td>{it.unidad || 'UND'}</td>
                        <td>{cant}</td>
                        <td style={{ textAlign: 'right' }}>{fmtMoney(unit, previewOrden.moneda)}</td>
                        <td>{Number(it.descuento_pct) || 0}%</td>
                        <td>{it.iva_pct !== undefined ? it.iva_pct : 19}%</td>
                        <td style={{ textAlign: 'right' }}>{fmtMoney(neto, previewOrden.moneda)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              <div className="oc-doc-totals">
                <div className="oc-doc-son">
                  <strong>SON:</strong> {previewOrden.valor_letras}
                </div>
                <table>
                  <tbody>
                    <tr><td>Sub Total:</td><td>{fmtMoney(previewOrden.subtotal, previewOrden.moneda)}</td></tr>
                    {(Number(previewOrden.descuento_total) > 0 || previewOrden.tipo_calculo !== 'aiu') && (
                      <tr><td>Descuento:</td><td>{fmtMoney(previewOrden.descuento_total, previewOrden.moneda)}</td></tr>
                    )}
                    {previewOrden.tipo_calculo === 'aiu' && (
                      <>
                        <tr>
                          <td>Administración {previewOrden.aiu_admin_pct || 0}%:</td>
                          <td>{fmtMoney(previewOrden.aiu_admin_val, previewOrden.moneda)}</td>
                        </tr>
                        <tr>
                          <td>Imprevistos {previewOrden.aiu_imprev_pct || 0}%:</td>
                          <td>{fmtMoney(previewOrden.aiu_imprev_val, previewOrden.moneda)}</td>
                        </tr>
                        <tr>
                          <td>Utilidad {previewOrden.aiu_utilidad_pct || 0}%:</td>
                          <td>{fmtMoney(previewOrden.aiu_utilidad_val, previewOrden.moneda)}</td>
                        </tr>
                      </>
                    )}
                    {Number(previewOrden.transporte) > 0 && (
                      <tr><td>Transporte:</td><td>{fmtMoney(previewOrden.transporte, previewOrden.moneda)}</td></tr>
                    )}
                    <tr>
                      <td>{previewOrden.tipo_calculo === 'aiu' ? `IVA sobre utilidad ${previewOrden.aiu_iva_pct || 19}%:` : 'I.V.A. :'}</td>
                      <td>{fmtMoney(previewOrden.iva_total, previewOrden.moneda)}</td>
                    </tr>
                    <tr className="bold"><td>Total :</td><td>{fmtMoney(previewOrden.total, previewOrden.moneda)}</td></tr>
                  </tbody>
                </table>
              </div>

              <div className="oc-doc-block"><strong>OBSERVACION:</strong> {previewOrden.observaciones}</div>
              <div className="oc-doc-block"><strong>AREA SOLICITANTE:</strong> {previewOrden.area_solicitante}</div>
              <div className="oc-doc-block" style={{ fontSize: '0.72rem' }}>
                Agradecemos enviar la mercancía con factura original a nombre de CREPES CARIBE S.A y anexar esta orden de compra. Además le informamos que el cierre de facturación se realiza los 25 de cada mes, despues de esta fecha por favor entregar con remisión. Nuestro horario de recibo de mercancia es desde las 07:00 a.m. hasta la 01:00 p.m.
              </div>
              <div className="oc-doc-block" style={{ paddingTop: '18px' }}>
                {previewOrden.firma_autoriza && (
                  <img src={previewOrden.firma_autoriza} alt="Firma" style={{ height: '48px', display: 'block', marginBottom: '4px' }} />
                )}
                <strong>{previewOrden.directora_nombre || 'MARILUZ VILLARREAL VÁSQUEZ'}</strong><br />
                <strong>{previewOrden.directora_cargo || 'DIRECTORA ADMINISTRATIVA'}</strong>
              </div>
              <div className="oc-doc-footer">
                PREPARADO POR: Coordinadora de Compras / REVISADO POR: Dirección Logistica / APROBADO POR: Gerencia General
              </div>
              <div className="oc-doc-controlled">DOCUMENTO CONTROLADO</div>
            </div>
          </div>
        </div>
      )}

      {zoomImage && (
        <div className="oc-modal-backdrop" onClick={() => setZoomImage(null)}>
          <div className="oc-modal-card" style={{ maxWidth: '640px', textAlign: 'center' }} onClick={(e) => e.stopPropagation()}>
            <div className="oc-card-head">
              <h2>📷 {zoomImage.title}</h2>
              <button type="button" className="oc-close-btn" onClick={() => setZoomImage(null)}>×</button>
            </div>
            <div className="oc-card-body">
              <img src={zoomImage.url} alt={zoomImage.title} style={{ maxWidth: '100%', maxHeight: '72vh', borderRadius: '10px' }} />
            </div>
          </div>
        </div>
      )}

      <style jsx>{`
        .oc-page { max-width: 1320px; margin: 0 auto; padding-bottom: 48px; }
        .oc-toast {
          position: fixed; top: 18px; right: 18px; z-index: 1200;
          padding: 12px 18px; border-radius: 12px; font-weight: 600; font-size: 0.9rem;
          box-shadow: 0 10px 25px rgba(0,0,0,0.18);
        }
        .oc-toast-ok { background: #166534; color: #fff; }
        .oc-toast-err { background: #991B1B; color: #fff; }

        .oc-edit-no-icon {
          border: 1px solid #E5D7C7;
          background: #FAF5EF;
          color: #6B3A2A;
          border-radius: 6px;
          padding: 1px 5px;
          font-size: 0.72rem;
          cursor: pointer;
          line-height: 1.2;
          opacity: 0.82;
          transition: all 0.14s ease;
        }
        .oc-edit-no-icon:hover {
          opacity: 1;
          background: #EFE3D3;
          border-color: #C9B29B;
        }
        .oc-inline-no-edit {
          display: inline-flex;
          align-items: center;
          gap: 4px;
        }
        .oc-inline-no-edit input {
          width: 108px;
          padding: 4px 7px;
          border: 1.5px solid #6B3A2A;
          border-radius: 7px;
          font-size: 0.82rem;
          font-weight: 700;
          color: #2C1810;
          background: #FFFDF9;
        }
        .oc-inline-save,
        .oc-inline-cancel {
          border: none;
          border-radius: 6px;
          width: 24px;
          height: 24px;
          font-size: 0.75rem;
          font-weight: 800;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          justify-content: center;
        }
        .oc-inline-save { background: #166534; color: #fff; }
        .oc-inline-cancel { background: #E7E0D8; color: #3D1F14; }

        .oc-hero {
          background: linear-gradient(135deg, #3D1F14 0%, #5C3322 100%);
          color: #FDF8F3; border-radius: 16px; padding: 22px 24px;
          display: flex; justify-content: space-between; align-items: center; gap: 16px; flex-wrap: wrap;
          margin-bottom: 16px;
        }
        .oc-badge-code {
          display: inline-block; font-size: 0.72rem; font-weight: 700; letter-spacing: 0.06em;
          background: rgba(212,168,71,0.2); color: #E8C96A; border: 1px solid rgba(212,168,71,0.45);
          padding: 3px 10px; border-radius: 999px; margin-bottom: 6px;
        }
        .oc-hero h1 { margin: 0; font-size: 1.38rem; color: #fff; }
        .oc-hero p { margin: 4px 0 0; font-size: 0.84rem; color: #E8DDD4; max-width: 620px; }
        .oc-hero-actions { display: flex; gap: 8px; flex-wrap: wrap; }

        .oc-kpi-grid {
          display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
          gap: 12px; margin-bottom: 18px;
        }
        .oc-kpi-card {
          background: #fff; border: 1px solid var(--color-border); border-radius: 14px;
          padding: 14px 16px; display: flex; flex-direction: column; gap: 4px;
        }
        .oc-kpi-label { font-size: 0.78rem; color: var(--color-text-secondary); font-weight: 600; }
        .oc-kpi-val { font-size: 1.3rem; color: var(--color-text-primary); }

        /* Search Panel */
        .oc-search-panel {
          background: #FAF5EF; border: 1px solid var(--color-border);
          border-radius: 14px; padding: 14px 16px; margin-bottom: 14px;
        }
        .oc-search-top {
          display: grid; grid-template-columns: 1fr 265px; gap: 10px; margin-bottom: 12px;
        }
        .oc-search-grid {
          display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px;
        }
        @media (max-width: 920px) {
          .oc-search-top { grid-template-columns: 1fr; }
          .oc-search-grid { grid-template-columns: 1fr 1fr; }
        }
        @media (max-width: 600px) { .oc-search-grid { grid-template-columns: 1fr; } }

        .oc-active-chip {
          margin-top: 10px; display: inline-flex; align-items: center; gap: 10px;
          background: #FEF3C7; border: 1px solid #F59E0B; color: #78350F;
          padding: 6px 12px; border-radius: 999px; font-size: 0.82rem;
        }
        .oc-active-chip button {
          border: none; background: #92400E; color: #fff; border-radius: 999px;
          padding: 2px 8px; font-size: 0.75rem; cursor: pointer;
        }

        .oc-results-bar {
          display: flex; justify-content: space-between; align-items: center;
          gap: 10px; flex-wrap: wrap; margin-bottom: 12px; font-size: 0.84rem; color: #4B3B33;
        }
        .oc-pager { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
        .oc-pager button {
          border: 1px solid var(--color-border); background: #FAF5EF; color: #3D1F14;
          border-radius: 8px; padding: 5px 10px; font-size: 0.8rem; font-weight: 600; cursor: pointer;
        }
        .oc-pager button:disabled { opacity: 0.4; cursor: not-allowed; }

        /* Directorio de Proveedores */
        .oc-prov-grid {
          display: grid; grid-template-columns: repeat(auto-fill, minmax(310px, 1fr)); gap: 14px;
        }
        .oc-prov-card {
          border: 1px solid var(--color-border); border-radius: 14px; padding: 14px 16px;
          background: #FDFBF8; display: flex; flex-direction: column; justify-content: space-between; gap: 10px;
          transition: border-color 0.15s, box-shadow 0.15s;
        }
        .oc-prov-card:hover { border-color: #B8922E; box-shadow: 0 6px 16px rgba(61,31,20,0.07); }
        .oc-prov-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; }
        .oc-prov-top h3 { margin: 0; font-size: 0.94rem; color: #3D1F14; line-height: 1.25; }
        .oc-prov-nit { font-size: 0.76rem; color: #6B3A2A; font-weight: 700; }
        .oc-prov-nit.muted { color: #9B8B82; font-weight: 500; }
        .oc-prov-count {
          background: #3D1F14; color: #E8C96A; padding: 3px 9px; border-radius: 999px;
          font-size: 0.75rem; font-weight: 800; white-space: nowrap;
        }
        .oc-prov-details { font-size: 0.8rem; color: #4A3A31; display: flex; flex-direction: column; gap: 3px; }
        .oc-prov-actions { display: flex; gap: 6px; flex-wrap: wrap; border-top: 1px solid var(--color-border); padding-top: 10px; }

        /* Dropdown autocompletar proveedor en formulario */
        .oc-prov-dropdown {
          position: absolute; top: 100%; left: 0; right: 0; z-index: 90;
          background: #fff; border: 1.5px solid #B8922E; border-radius: 12px;
          box-shadow: 0 14px 32px rgba(0,0,0,0.16); max-height: 280px; overflow-y: auto; margin-top: 4px;
        }
        .oc-prov-option {
          width: 100%; text-align: left; border: none; border-bottom: 1px solid #F0E8E0;
          background: #fff; padding: 9px 12px; cursor: pointer; display: block; font-family: inherit;
        }
        .oc-prov-option:hover { background: #FAF3EA; }
        .oc-opt-nit { font-size: 0.78rem; color: #6B3A2A; font-weight: 600; }
        .oc-opt-sub { font-size: 0.74rem; color: #6B5B52; margin-top: 2px; }

        .oc-editing-banner {
          background: #FEF3C7; border: 1px solid #F59E0B; color: #78350F;
          padding: 10px 16px; border-radius: 12px; margin-bottom: 14px;
          display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap;
        }

        .oc-card {
          background: #fff; border: 1px solid var(--color-border); border-radius: 16px;
          margin-bottom: 18px; overflow: hidden; box-shadow: 0 2px 10px rgba(44,24,16,0.04);
        }
        .oc-card-head {
          padding: 14px 18px; background: #FAF5EF; border-bottom: 1px solid var(--color-border);
          display: flex; justify-content: space-between; align-items: center; gap: 12px;
        }
        .oc-card-head h2 { margin: 0; font-size: 1.02rem; color: #3D1F14; }
        .oc-card-body { padding: 18px; }
        .oc-hint { margin: 3px 0 0; font-size: 0.78rem; color: var(--color-text-secondary); }

        .oc-no-pill {
          display: flex; align-items: center; gap: 8px; background: #fff;
          border: 1.5px solid #D4A847; border-radius: 10px; padding: 5px 10px;
        }
        .oc-no-pill span { font-size: 0.74rem; font-weight: 700; color: #6B3A2A; }
        .oc-no-pill input {
          border: none; width: 115px; font-weight: 800; color: #991B1B; font-size: 0.95rem;
          text-align: center; background: transparent; outline: none;
        }

        .oc-grid-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 13px; }
        .oc-grid-2-modal { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
        .oc-span-2 { grid-column: span 2; }
        @media (max-width: 820px) {
          .oc-grid-3, .oc-grid-2-modal { grid-template-columns: 1fr; }
          .oc-span-2 { grid-column: span 1; }
        }

        .oc-field label {
          display: block; font-size: 0.79rem; font-weight: 700; color: #3D1F14; margin-bottom: 5px;
        }
        .req { color: #DC2626; }
        .oc-field input, .oc-field select, .oc-field textarea {
          width: 100%; padding: 8px 11px; border: 1px solid var(--color-border);
          border-radius: 9px; font-size: 0.86rem; background: #fff; color: var(--color-text-primary);
          font-family: inherit;
        }
        .oc-field input:focus, .oc-field select:focus, .oc-field textarea:focus {
          outline: none; border-color: #B8922E;
        }

        .oc-table-scroll { overflow-x: auto; }
        .oc-items-table { width: 100%; border-collapse: collapse; font-size: 0.84rem; }
        .oc-items-table th {
          background: #3D1F14; color: #fff; padding: 9px 8px; text-align: left; font-weight: 600; font-size: 0.78rem;
        }
        .oc-items-table td { padding: 8px 7px; border-bottom: 1px solid var(--color-border); vertical-align: middle; }
        .oc-items-table td input, .oc-items-table td select, .oc-items-table td textarea {
          width: 100%; padding: 7px 8px; border: 1px solid var(--color-border); border-radius: 7px;
          font-size: 0.84rem; font-family: inherit; background: #fff;
        }
        .oc-td-center { text-align: center; }
        .oc-mini-money { font-size: 0.72rem; color: #6B5B52; margin-top: 2px; }

        .oc-upload-mini {
          width: 46px; height: 46px; border-radius: 9px; border: 1.5px dashed #C7B6A6;
          background: #FAF5EF; display: inline-flex; align-items: center; justify-content: center;
          cursor: pointer; font-size: 1.15rem;
        }
        .oc-upload-mini:hover { border-color: #6B3A2A; background: #F3E9DD; }
        .oc-thumb-box { position: relative; width: 48px; height: 48px; margin: 0 auto; }
        .oc-thumb-box img {
          width: 48px; height: 48px; object-fit: cover; border-radius: 8px;
          border: 1px solid var(--color-border); cursor: zoom-in;
        }
        .oc-thumb-del {
          position: absolute; top: -6px; right: -6px; width: 19px; height: 19px;
          border-radius: 50%; border: none; background: #DC2626; color: #fff;
          font-size: 0.75rem; line-height: 1; cursor: pointer; font-weight: 700;
        }

        .oc-row-btns { display: flex; gap: 4px; justify-content: center; }
        .oc-row-btns button {
          border: 1px solid var(--color-border); background: #FAF5EF; border-radius: 6px;
          padding: 4px 6px; cursor: pointer;
        }
        .oc-row-btns button.danger:hover { background: #FEE2E2; border-color: #FCA5A5; }

        .oc-items-footer {
          display: flex; justify-content: space-between; align-items: flex-start;
          gap: 20px; margin-top: 16px; flex-wrap: wrap;
        }
        .oc-left-options { flex: 1; min-width: 280px; display: flex; flex-direction: column; gap: 10px; align-items: flex-start; }
        .oc-check-inline { display: inline-flex; align-items: center; gap: 7px; font-size: 0.81rem; cursor: pointer; }

        .oc-son-box {
          width: 100%; background: #FAF5EF; border: 1px solid var(--color-border);
          border-radius: 10px; padding: 10px 12px;
        }
        .oc-son-header { display: flex; justify-content: space-between; align-items: center; font-size: 0.8rem; margin-bottom: 4px; }
        .oc-son-preview { font-size: 0.83rem; font-weight: 700; color: #3D1F14; }
        .oc-son-box input { width: 100%; padding: 7px 9px; border: 1px solid var(--color-border); border-radius: 7px; font-weight: 700; }

        .oc-totals-box {
          min-width: 270px; background: #FDFBF8; border: 1.5px solid #3D1F14;
          border-radius: 12px; overflow: hidden;
        }
        .oc-tot-row {
          display: flex; justify-content: space-between; padding: 8px 14px;
          border-bottom: 1px solid var(--color-border); font-size: 0.88rem;
        }
        .oc-tot-grand {
          background: #3D1F14; color: #fff; font-size: 1.02rem; border-bottom: none;
        }

        .oc-bottom-grid { display: grid; grid-template-columns: 1.2fr 1fr; gap: 18px; }
        @media (max-width: 860px) { .oc-bottom-grid { grid-template-columns: 1fr; } }

        .oc-dropzone {
          border: 2px dashed #C7B6A6; border-radius: 12px; padding: 18px;
          background: #FDFBF8; display: flex; flex-direction: column; align-items: center;
          text-align: center; gap: 4px; cursor: pointer;
        }
        .oc-dropzone:hover { border-color: #6B3A2A; background: #FAF3EA; }
        .oc-dropzone span { font-size: 0.77rem; color: var(--color-text-secondary); }

        .oc-anexos-grid { display: flex; gap: 10px; flex-wrap: wrap; margin-top: 12px; }
        .oc-anexo-item { position: relative; }
        .oc-anexo-item img {
          width: 78px; height: 78px; object-fit: cover; border-radius: 9px;
          border: 1px solid var(--color-border); cursor: zoom-in;
        }
        .oc-pdf-chip {
          display: inline-block; padding: 10px 12px; background: #FEF2F2;
          border: 1px solid #FECACA; border-radius: 8px; font-size: 0.78rem; color: #991B1B;
        }

        .oc-sig-box {
          margin-top: 14px; padding: 12px; border: 1px solid var(--color-border);
          border-radius: 10px; background: #FDFBF8;
        }
        .oc-sig-header { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 0.82rem; }
        .oc-sig-preview img { max-height: 62px; margin-top: 8px; }
        .oc-legal-note {
          margin-top: 12px; padding: 10px 12px; background: #FAF5EF; border-radius: 9px;
          font-size: 0.76rem; color: #5C493E; line-height: 1.4;
        }

        .oc-submit-bar {
          background: #fff; border: 1px solid var(--color-border); border-radius: 14px;
          padding: 14px 18px; display: flex; justify-content: space-between; align-items: center;
          gap: 12px; flex-wrap: wrap; box-shadow: 0 4px 16px rgba(44,24,16,0.06);
        }

        .oc-btn {
          border: none; border-radius: 10px; padding: 9px 14px; font-weight: 700;
          font-size: 0.85rem; cursor: pointer; font-family: inherit;
        }
        .oc-btn-primary { background: #6B3A2A; color: #fff; }
        .oc-btn-primary:hover { background: #4A2518; }
        .oc-btn-excel { background: #15803D; color: #fff; }
        .oc-btn-excel:hover { background: #166534; }
        .oc-btn-secondary { background: #F5EDE4; color: #3D1F14; border: 1px solid var(--color-border); }
        .oc-btn-gold { background: #D4A847; color: #2C1810; }
        .oc-btn-outline-light { background: rgba(255,255,255,0.12); color: #fff; border: 1px solid rgba(255,255,255,0.28); }

        .oc-btn-xs {
          border: 1px solid var(--color-border); background: #FAF5EF; color: #3D1F14;
          border-radius: 7px; padding: 4px 7px; font-size: 0.73rem; font-weight: 600; cursor: pointer;
          white-space: nowrap;
        }
        .oc-btn-xs.excel { background: #DCFCE7; border-color: #86EFAC; color: #166534; }
        .oc-btn-xs.danger { background: #FEE2E2; border-color: #FECACA; color: #991B1B; }

        .oc-orders-table th { padding: 8px 6px; font-size: 0.76rem; white-space: nowrap; }
        .oc-orders-table td { padding: 7px 6px; font-size: 0.8rem; }

        .oc-search-input, .oc-filter-select {
          padding: 8px 11px; border: 1px solid var(--color-border); border-radius: 9px; font-size: 0.84rem;
        }
        .oc-search-input { min-width: 260px; }
        .oc-status-pill { padding: 3px 8px; border-radius: 999px; font-size: 0.73rem; font-weight: 700; white-space: nowrap; }
        .oc-photo-chip { margin-left: 6px; background: #FEF3C7; color: #92400E; padding: 1px 6px; border-radius: 6px; font-size: 0.71rem; font-weight: 700; }
        .oc-hist-actions { display: flex; gap: 3px; justify-content: center; flex-wrap: wrap; min-width: 145px; }

        .oc-modal-backdrop {
          position: fixed; inset: 0; background: rgba(24,14,8,0.62); z-index: 1100;
          display: flex; align-items: center; justify-content: center; padding: 16px; overflow-y: auto;
        }
        .oc-modal-card {
          background: #fff; border-radius: 16px; width: 100%; overflow: hidden;
          box-shadow: 0 24px 60px rgba(0,0,0,0.35);
        }
        .oc-preview-modal { max-width: 860px; max-height: 92vh; display: flex; flex-direction: column; }
        .oc-close-btn { border: none; background: transparent; font-size: 1.5rem; cursor: pointer; line-height: 1; }

        .oc-paper {
          padding: 20px; overflow-y: auto; background: #fff; color: #000;
          border: 2px solid #000; margin: 16px; font-family: Calibri, Arial, sans-serif; font-size: 0.84rem;
        }
        .oc-doc-header { width: 100%; border-collapse: collapse; border: 2px solid #000; }
        .oc-doc-header td { border: 1.5px solid #000; padding: 4px 8px; text-align: center; font-weight: 700; }
        .oc-doc-logo { width: 90px; }
        .oc-doc-logo img { width: 62px; height: 62px; object-fit: contain; }
        .oc-doc-title { font-size: 0.98rem; }
        .oc-doc-meta td { font-size: 0.8rem; }
        .oc-doc-company-row { display: flex; justify-content: space-between; align-items: center; margin: 12px 0; font-size: 0.82rem; }
        .oc-doc-num { text-align: right; }
        .oc-doc-num span { display: block; font-size: 0.76rem; font-weight: 700; }
        .oc-doc-num strong { font-size: 1.1rem; color: #8B1E1E; }
        .oc-doc-supplier-grid { display: grid; grid-template-columns: 1.1fr 1fr; gap: 16px; margin-bottom: 12px; font-size: 0.82rem; }
        .oc-doc-items { width: 100%; border-collapse: collapse; margin-bottom: 14px; }
        .oc-doc-items th, .oc-doc-items td { border: 1px solid #000; padding: 5px 7px; text-align: center; font-size: 0.8rem; }
        .oc-doc-items th { background: #F5F5F5; border-top: 2px solid #000; border-bottom: 2px solid #000; }
        .oc-doc-totals { display: grid; grid-template-columns: 1.4fr 1fr; border-top: 2px solid #000; border-bottom: 2px solid #000; }
        .oc-doc-son { padding: 8px; border-right: 2px solid #000; font-size: 0.8rem; }
        .oc-doc-totals table { width: 100%; border-collapse: collapse; }
        .oc-doc-totals td { border-bottom: 1px solid #000; padding: 4px 8px; font-size: 0.82rem; }
        .oc-doc-totals td:last-child { text-align: right; border-left: 1.5px solid #000; }
        .oc-doc-totals tr.bold td { font-weight: 700; border-bottom: none; }
        .oc-doc-block { border-bottom: 1.5px solid #000; padding: 6px 8px; font-size: 0.8rem; }
        .oc-doc-footer { border-bottom: 1.5px solid #000; padding: 6px 8px; text-align: center; font-weight: 700; font-size: 0.78rem; }
        .oc-doc-controlled { padding: 4px; text-align: center; font-weight: 700; font-size: 0.82rem; }

        @media print {
          .no-print { display: none !important; }
          .oc-modal-backdrop { position: static; background: none; padding: 0; }
          .oc-preview-modal { max-width: 100%; max-height: none; box-shadow: none; }
          .oc-paper { margin: 0; }
        }
      `}</style>
    </div>
  );
}
