'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';

// ─── Configuración visual por tipo de acción (Paleta Crepes & Waffles) ───
const ACTION_CONFIG = {
  'Login':                            { bg: '#FAF5EF', text: '#4A2518', border: '#E2CEBA', icon: '🔑', label: 'LOGIN' },
  'Login SSO Microsoft':              { bg: '#FAF5EF', text: '#4A2518', border: '#E2CEBA', icon: '🔑', label: 'SSO MICROSOFT' },
  'Login Fallido':                    { bg: '#FEF2F2', text: '#B91C1C', border: '#FECACA', icon: '🔒', label: 'ACCESO DENEGADO' },
  'Login SSO Fallido':                { bg: '#FEF2F2', text: '#B91C1C', border: '#FECACA', icon: '🔒', label: 'SSO DENEGADO' },
  'Logout':                           { bg: '#F5ECE2', text: '#6B3A2A', border: '#DFCBB8', icon: '🚪', label: 'LOGOUT' },
  'Cambio de Contraseña Obligatorio': { bg: '#FFFBEB', text: '#92400E', border: '#FDE68A', icon: '🔐', label: 'CAMBIO CLAVE' },
  'Crear':                            { bg: '#ECFDF5', text: '#065F46', border: '#A7F3D0', icon: '✨', label: 'CREAR' },
  'CREATE USER':                      { bg: '#ECFDF5', text: '#065F46', border: '#A7F3D0', icon: '👤', label: 'CREAR USUARIO' },
  'Editar':                           { bg: '#FDF8F3', text: '#6B3A2A', border: '#E5D5C5', icon: '✏️', label: 'EDITAR' },
  'Actualizar':                       { bg: '#FDF8F3', text: '#6B3A2A', border: '#E5D5C5', icon: '🔄', label: 'ACTUALIZAR' },
  'UPDATE USER':                      { bg: '#FDF8F3', text: '#6B3A2A', border: '#E5D5C5', icon: '✏️', label: 'EDITAR USUARIO' },
  'UPDATE USER STATUS':               { bg: '#FFFBEB', text: '#92400E', border: '#FDE68A', icon: '🔄', label: 'ESTADO USUARIO' },
  'Eliminar':                         { bg: '#FEF2F2', text: '#B91C1C', border: '#FECACA', icon: '🗑️', label: 'ELIMINAR' },
  'DELETE USER':                      { bg: '#FEF2F2', text: '#B91C1C', border: '#FECACA', icon: '🗑️', label: 'ELIMINAR USUARIO' },
  'FORCE DELETE USER':                { bg: '#FEF2F2', text: '#991B1B', border: '#FCA5A5', icon: '⚠️', label: 'BAJA FORZADA' },
  'Asignar':                          { bg: '#F7EFE6', text: '#5C3020', border: '#DFC9B4', icon: '👷', label: 'ASIGNAR' },
  'Reasignar':                        { bg: '#FFFBEB', text: '#92400E', border: '#FDE68A', icon: '🔁', label: 'REASIGNAR' },
  'Aprobar':                          { bg: '#ECFDF5', text: '#065F46', border: '#A7F3D0', icon: '✅', label: 'APROBAR / FIRMAR' },
  'Rechazar':                         { bg: '#FEF2F2', text: '#B91C1C', border: '#FECACA', icon: '↩️', label: 'DEVOLVER / RECHAZAR' },
  'Subir Foto':                       { bg: '#FFFBEB', text: '#92400E', border: '#FDE68A', icon: '📸', label: 'SUBIR ARCHIVO' },
  'Exportar':                         { bg: '#FAF6F0', text: '#3D2314', border: '#E2CEBA', icon: '📊', label: 'EXPORTAR' },
  'Sincronizar':                      { bg: '#FAF5EF', text: '#6B3A2A', border: '#E2CEBA', icon: '🔄', label: 'SINCRONIZAR' },
  'Novedad TI':                       { bg: '#F5ECE2', text: '#3D1F14', border: '#D4A847', icon: '💻', label: 'NOVEDAD TI' },
  'Archivar':                         { bg: '#F5F0EB', text: '#4A332A', border: '#D8CABC', icon: '🗄️', label: 'ARCHIVAR' },
};

const getActionConfig = (accion) =>
  ACTION_CONFIG[accion] || { bg: '#FAF5EF', text: '#4A2518', border: '#E2CEBA', icon: '📌', label: accion?.toUpperCase() || 'ACCIÓN' };

// ─── Configuración de Severidad ────────────────────────────────
const SEVERITY_CONFIG = {
  critico:     { bg: '#FEE2E2', text: '#991B1B', border: '#FCA5A5', dot: '#DC2626', label: 'CRÍTICO' },
  advertencia: { bg: '#FEF3C7', text: '#92400E', border: '#FCD34D', dot: '#D97706', label: 'ADVERTENCIA' },
  info:        { bg: '#FAF5EF', text: '#6B3A2A', border: '#E2CEBA', dot: '#8B5E3C', label: 'INFO' },
};
const getSeverityConfig = (sev) => SEVERITY_CONFIG[sev] || SEVERITY_CONFIG.info;

// ─── Colores por Módulo (Identidad Crepes & Waffles) ───────────
const MODULE_COLORS = {
  'Autenticación':     { bg: '#F5ECE2', text: '#4A2518' },
  'Sistemas':          { bg: '#F3E6D8', text: '#3D1F14' },
  'Mantenimiento':     { bg: '#FFF7ED', text: '#9A3412' },
  'Equipos':           { bg: '#FFFBEB', text: '#92400E' },
  'Actas de Entrega':  { bg: '#FAF3E8', text: '#6B3A2A' },
  'Solicitudes':       { bg: '#F5ECE5', text: '#5C3020' },
  'Roles y Permisos':  { bg: '#FEF3C7', text: '#92400E' },
  'Usuarios':          { bg: '#FAF5EF', text: '#4A2518' },
  'Administración':    { bg: '#F3EAE0', text: '#3D2314' },
  'Visitas':           { bg: '#ECFDF5', text: '#065F46' },
  'Calidad BPM':       { bg: '#F0FDF4', text: '#166534' },
  'Plantillas':        { bg: '#FAF6F0', text: '#6B3A2A' },
  'Calendario':        { bg: '#FFF8EB', text: '#854D0E' },
  'Bloqueos':          { bg: '#FEF2F2', text: '#991B1B' },
  'Territorial':       { bg: '#ECFDF5', text: '#047857' },
  'Archivos':          { bg: '#F5F0EB', text: '#4A332A' },
  'Reportes':          { bg: '#F0FDF4', text: '#14532D' },
  'Órdenes de Compra': { bg: '#FEF3C7', text: '#78350F' },
  'Bitácora':          { bg: '#FAF6F0', text: '#3D2314' },
};
const getModuleColor = (mod) => MODULE_COLORS[mod] || { bg: '#FAF5EF', text: '#5C3D2E' };

// ─── Avatar desde iniciales ────────────────────────────────────
const AVATAR_COLORS = ['#6B3A2A', '#3D1F14', '#8B5E3C', '#B45309', '#166534', '#9A3412', '#78350F', '#4A2518'];
const cleanName = (n) => (n ? String(n).replace(/\|/g, '').trim() : 'Sistema');
const getAvatarColor = (name) => {
  const code = cleanName(name).split('').reduce((a, c) => a + c.charCodeAt(0), 0);
  return AVATAR_COLORS[code % AVATAR_COLORS.length];
};
const getInitials = (name) => {
  const cleaned = cleanName(name);
  if (!cleaned) return 'S';
  const parts = cleaned.split(' ').filter(Boolean);
  return parts.length >= 2 ? (parts[0][0] + parts[1][0]).toUpperCase() : parts[0].substring(0, 2).toUpperCase();
};

const formatValue = (v) => {
  if (v === null || v === undefined || v === '') return '—';
  if (typeof v === 'boolean') return v ? 'Sí' : 'No';
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
};

// Construye filas de comparación Antes vs Después
function computeDiffEntries(antesObj, despuesObj) {
  const isAntesObj = antesObj && typeof antesObj === 'object' && !Array.isArray(antesObj);
  const isDespuesObj = despuesObj && typeof despuesObj === 'object' && !Array.isArray(despuesObj);

  if (isAntesObj && isDespuesObj) {
    const allKeys = [...new Set([...Object.keys(antesObj), ...Object.keys(despuesObj)])];
    return allKeys.map(key => {
      const a = antesObj[key];
      const d = despuesObj[key];
      const changed = JSON.stringify(a) !== JSON.stringify(d);
      return { key, antes: formatValue(a), despues: formatValue(d), changed, mode: 'diff' };
    });
  }

  if (isDespuesObj && !isAntesObj) {
    return Object.entries(despuesObj).map(([key, val]) => ({
      key,
      antes: null,
      despues: formatValue(val),
      changed: true,
      mode: 'after_only'
    }));
  }

  if (isAntesObj && !isDespuesObj) {
    return Object.entries(antesObj).map(([key, val]) => ({
      key,
      antes: formatValue(val),
      despues: 'Eliminado',
      changed: true,
      mode: 'before_only'
    }));
  }

  return [];
}

export default function AuditoriaPage() {
  const router = useRouter();
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [error, setError] = useState(null);
  const [toastMsg, setToastMsg] = useState(null);

  // Server KPIs, Facets & Analytics
  const [kpis, setKpis] = useState({
    totalLogs: 0,
    archivedCount: 0,
    todayCount: 0,
    criticalCount: 0,
    warningCount: 0,
    activeUsers: 0,
    topId: 0,
    lastEvent: null
  });
  const [facets, setFacets] = useState({ actions: [], modules: [], users: [] });
  const [analytics, setAnalytics] = useState({ porDia7d: [], porModulo: [], alertasSeguridad: [] });
  const [isAdmin, setIsAdmin] = useState(false);
  const [auditPerms, setAuditPerms] = useState({
    canExport: true,
    canNovedadTi: true,
    canBackup: false,
    canArchive: false
  });
  const [showAnalyticsPanel, setShowAnalyticsPanel] = useState(false);

  // Live auto-refresh
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [refreshIntervalSec, setRefreshIntervalSec] = useState(5);
  const [lastSynced, setLastSynced] = useState(null);
  const [newLogsFlash, setNewLogsFlash] = useState(false);
  const topIdRef = useRef(0);

  // Filters & Server Pagination
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [filterAccion, setFilterAccion] = useState('');
  const [filterModulo, setFilterModulo] = useState('');
  const [filterUsuario, setFilterUsuario] = useState('');
  const [filterSeveridad, setFilterSeveridad] = useState('');
  const [filterFechaInicio, setFilterFechaInicio] = useState('');
  const [filterFechaFin, setFilterFechaFin] = useState('');
  const [quickFilter, setQuickFilter] = useState('todos');
  const [includeArchived, setIncludeArchived] = useState(false);

  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(20);
  const [pagination, setPagination] = useState({ page: 1, perPage: 20, totalFiltered: 0, totalPages: 1 });

  // Modals & Tabs
  const [selectedLog, setSelectedLog] = useState(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [detailTab, setDetailTab] = useState('detalle'); // 'detalle' | 'timeline'
  const [timelineData, setTimelineData] = useState([]);
  const [timelineTarget, setTimelineTarget] = useState('');
  const [loadingTimeline, setLoadingTimeline] = useState(false);

  const [isFilterOpen, setIsFilterOpen] = useState(false);

  // Modal Novedad Operativa TI / Sistemas
  const [isNovedadOpen, setIsNovedadOpen] = useState(false);
  const [savingNovedad, setSavingNovedad] = useState(false);
  const [novedadForm, setNovedadForm] = useState({
    categoria: 'Red / Conectividad ISP',
    severidad: 'info',
    registro_afectado: '',
    solucion_estado: 'En seguimiento',
    descripcion: ''
  });

  // Modal Archivado Histórico
  const [isArchiveOpen, setIsArchiveOpen] = useState(false);
  const [archiveDays, setArchiveDays] = useState(180);
  const [archiving, setArchiving] = useState(false);

  const showToast = (text, type = 'ok') => {
    setToastMsg({ text, type });
    setTimeout(() => setToastMsg(null), 4000);
  };

  // Debounce del buscador para no saturar SQLite en cada pulsación
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const buildFilterQueryString = useCallback(
    (overridePage = page) => {
      const p = new URLSearchParams();
      p.set('page', String(overridePage));
      p.set('per_page', String(perPage));
      if (debouncedSearch) p.set('search', debouncedSearch);
      if (filterAccion) p.set('accion', filterAccion);
      if (filterModulo) p.set('modulo', filterModulo);
      if (filterUsuario) p.set('usuario', filterUsuario);
      if (filterSeveridad) p.set('severidad', filterSeveridad);
      if (filterFechaInicio) p.set('fecha_inicio', filterFechaInicio);
      if (filterFechaFin) p.set('fecha_fin', filterFechaFin);
      if (quickFilter && quickFilter !== 'todos') p.set('quick_filter', quickFilter);
      if (includeArchived) p.set('include_archived', '1');
      return p.toString();
    },
    [page, perPage, debouncedSearch, filterAccion, filterModulo, filterUsuario, filterSeveridad, filterFechaInicio, filterFechaFin, quickFilter, includeArchived]
  );

  const fetchLogs = useCallback(
    async ({ silent = false, manual = false } = {}) => {
      try {
        if (!silent) setLoading(true);
        else if (manual) setRefreshing(true);

        const qs = buildFilterQueryString(page);
        const res = await fetch(`/api/auditorias?${qs}&_t=${Date.now()}`, {
          cache: 'no-store',
          headers: { 'Cache-Control': 'no-cache' }
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error || 'Error al cargar la bitácora');
        }
        const data = await res.json();

        setLogs(data.logs || []);
        if (data.pagination) setPagination(data.pagination);
        if (data.kpis) {
          setKpis(data.kpis);
          topIdRef.current = data.kpis.topId || 0;
        }
        if (data.facets) setFacets(data.facets);
        if (data.analytics) {
          setAnalytics(data.analytics);
          if ((data.analytics.alertasSeguridad || []).length > 0 && !silent && !localStorage.getItem('audit_panel_seen')) {
            setShowAnalyticsPanel(true);
            localStorage.setItem('audit_panel_seen', '1');
          }
        }
        if (typeof data.isAdmin === 'boolean') setIsAdmin(data.isAdmin);
        if (data.permissions && typeof data.permissions === 'object') {
          setAuditPerms(prev => ({ ...prev, ...data.permissions }));
        }
        setLastSynced(new Date());
        setError(null);
      } catch (err) {
        if (!silent) setError(err.message);
      } finally {
        if (!silent) setLoading(false);
        if (manual) setRefreshing(false);
      }
    },
    [buildFilterQueryString, page]
  );

  // Carga inicial y al cambiar filtros/paginación
  useEffect(() => {
    fetchLogs({ silent: false });
  }, [fetchLogs]);

  // Polling incremental ultraligero (?since_id=...)
  useEffect(() => {
    if (!autoRefresh) return;
    const poll = async () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      try {
        const res = await fetch(`/api/auditorias?since_id=${topIdRef.current}&_t=${Date.now()}`, {
          cache: 'no-store'
        });
        if (!res.ok) return;
        const data = await res.json();
        if (data.hasNew) {
          setNewLogsFlash(true);
          setTimeout(() => setNewLogsFlash(false), 1800);
          // Recargar silenciosamente la vista filtrada actual + KPIs
          fetchLogs({ silent: true });
        } else {
          setLastSynced(new Date());
        }
      } catch {}
    };

    const id = setInterval(poll, refreshIntervalSec * 1000);
    const onFocus = () => poll();
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(id);
      window.removeEventListener('focus', onFocus);
    };
  }, [autoRefresh, refreshIntervalSec, fetchLogs]);

  // Cargar línea de tiempo completa de un registro o usuario
  const loadTimeline = async (type, targetVal) => {
    if (!targetVal) return;
    setDetailTab('timeline');
    setTimelineTarget(targetVal);
    setLoadingTimeline(true);
    try {
      const param = type === 'registro' ? 'timeline_registro' : 'timeline_usuario';
      const res = await fetch(`/api/auditorias?${param}=${encodeURIComponent(targetVal)}&_t=${Date.now()}`, {
        cache: 'no-store'
      });
      const data = await res.json();
      setTimelineData(data.timeline || []);
    } catch {
      setTimelineData([]);
    } finally {
      setLoadingTimeline(false);
    }
  };

  const openModal = (log, initialTab = 'detalle') => {
    setSelectedLog(log);
    setDetailTab(initialTab);
    setTimelineData([]);
    setIsModalOpen(true);
    if (initialTab === 'timeline') {
      if (log.registro_afectado) loadTimeline('registro', log.registro_afectado);
      else loadTimeline('usuario', log.usuario);
    }
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setTimeout(() => setSelectedLog(null), 200);
  };

  const clearFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setFilterAccion('');
    setFilterModulo('');
    setFilterUsuario('');
    setFilterSeveridad('');
    setFilterFechaInicio('');
    setFilterFechaFin('');
    setQuickFilter('todos');
    setIncludeArchived(false);
    setPage(1);
    setIsFilterOpen(false);
  };

  const formatDate = (dateStr) => {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return { date: dateStr || '—', time: '', relative: '' };
    const diffSec = Math.max(0, Math.floor((Date.now() - d.getTime()) / 1000));
    let relative = '';
    if (diffSec < 60) relative = 'Justo ahora';
    else if (diffSec < 3600) relative = `Hace ${Math.floor(diffSec / 60)} min`;
    else if (diffSec < 86400) relative = `Hace ${Math.floor(diffSec / 3600)} h`;
    return {
      date: d.toLocaleDateString('es-CO'),
      time: d.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      relative
    };
  };

  // Exportar Excel corporativo (.xlsx) desde el servidor con todos los filtros activos
  const handleExportExcel = async () => {
    setExportingExcel(true);
    try {
      const qs = buildFilterQueryString(1);
      const res = await fetch(`/api/auditorias/export?${qs}`);
      if (!res.ok) throw new Error('No se pudo generar el archivo Excel');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Bitacora_Sistemas_Crepes_${new Date().toISOString().split('T')[0]}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('Reporte Excel (.xlsx) descargado exitosamente');
      setTimeout(() => fetchLogs({ silent: true }), 600);
    } catch (err) {
      showToast(err.message || 'Error al exportar Excel', 'error');
    } finally {
      setExportingExcel(false);
    }
  };

  // Exportar CSV rápido de la vista actual
  const handleExportCSV = () => {
    if (logs.length === 0) return;
    const headers = ['ID', 'Fecha', 'Severidad', 'Usuario', 'Rol', 'Modulo', 'Accion', 'Registro Afectado', 'Descripcion', 'Cambios (Antes -> Despues)', 'IP', 'Dispositivo'];
    const escapeCsv = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const rows = logs.map(l =>
      [
        l.id, l.fecha, (l.severidad || 'info').toUpperCase(), l.usuario, l.rol, l.modulo, l.accion,
        l.registro_afectado || '', l.descripcion || '', l.resumen_cambios || '', l.ip || '', l.dispositivo || ''
      ].map(escapeCsv).join(';')
    );
    const csvContent = '\uFEFF' + [headers.join(';'), ...rows].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bitacora_pagina_${page}_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Guardar Novedad Operativa TI
  const handleSaveNovedad = async (e) => {
    e.preventDefault();
    if (!novedadForm.descripcion.trim()) return;
    setSavingNovedad(true);
    try {
      const res = await fetch('/api/auditorias', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tipo_entrada: 'novedad_sistemas',
          ...novedadForm
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error al registrar novedad');
      showToast(data.message || 'Novedad TI registrada en bitácora');
      setIsNovedadOpen(false);
      setNovedadForm({
        categoria: 'Red / Conectividad ISP',
        severidad: 'info',
        registro_afectado: '',
        solucion_estado: 'En seguimiento',
        descripcion: ''
      });
      fetchLogs({ silent: true, manual: true });
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSavingNovedad(false);
    }
  };

  // Ejecutar archivado histórico
  const handleArchiveLogs = async () => {
    setArchiving(true);
    try {
      const res = await fetch('/api/auditorias', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ older_than_days: archiveDays })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error al archivar registros');
      showToast(data.message);
      setIsArchiveOpen(false);
      fetchLogs({ silent: true, manual: true });
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setArchiving(false);
    }
  };

  // Redirección inteligente al registro o módulo exacto
  const handleNavigateToRecord = (log) => {
    if (!log) return;
    const reg = (log.registro_afectado || '').toUpperCase();
    closeModal();
    if (reg.startsWith('ACTA-') || log.modulo === 'Actas de Entrega') {
      router.push('/equipos/entrega');
    } else if (reg.startsWith('ST-') || log.modulo === 'Sistemas') {
      router.push(reg.startsWith('ST-') ? `/sistemas?openTicket=${encodeURIComponent(log.registro_afectado)}` : '/sistemas');
    } else if (reg.startsWith('MT-') || reg.startsWith('CHK-') || log.modulo === 'Mantenimiento') {
      router.push(reg.startsWith('MT-') ? `/mantenimiento?openTicket=${encodeURIComponent(log.registro_afectado)}` : '/mantenimiento');
    } else if (reg.startsWith('EQ-') || log.modulo === 'Equipos') {
      router.push(reg && !reg.startsWith('ACTA-') ? `/equipos?id=${encodeURIComponent(log.registro_afectado)}` : '/equipos');
    } else if (reg.startsWith('TK-') || log.modulo === 'Solicitudes') {
      router.push('/sistemas');
    } else if (reg.startsWith('ROL-') || log.modulo === 'Roles y Permisos') {
      router.push('/admin?tab=roles');
    } else if (reg === 'CFG-SMTP') {
      router.push('/admin?tab=correo');
    } else if (reg.startsWith('CIU-')) {
      router.push('/admin?tab=ciudades');
    } else if (reg.startsWith('AREA-')) {
      router.push('/admin?tab=areas');
    } else if (reg.startsWith('PDV-') && log.modulo === 'Administración') {
      router.push('/admin?tab=pdvs');
    } else if (reg.startsWith('USR-') || log.modulo === 'Usuarios' || log.modulo === 'Administración') {
      router.push('/admin?tab=usuarios');
    } else if (reg.startsWith('PLT-') || log.modulo === 'Plantillas') {
      router.push('/visitas?tab=templates');
    } else if (reg.startsWith('VIS-') || log.modulo === 'Visitas') {
      router.push('/visitas');
    } else if (reg.startsWith('BPM-') || log.modulo === 'Calidad BPM') {
      router.push('/calidad-bpm');
    } else if (reg.startsWith('CAL-') || reg.startsWith('SALA-') || log.modulo === 'Calendario') {
      router.push('/calendario');
    } else if (reg.startsWith('BLQ-') || log.modulo === 'Bloqueos') {
      router.push('/bloqueos');
    } else if (reg.startsWith('PDV-') || log.modulo === 'Territorial') {
      router.push('/territorial');
    } else if (reg.startsWith('FILE-') || log.modulo === 'Archivos') {
      router.push('/archivos');
    } else if (reg.startsWith('OC-') || reg.startsWith('PROV-') || log.modulo === 'Órdenes de Compra') {
      router.push('/ordenes-compra');
    } else if (log.modulo === 'Reportes') {
      router.push('/reportes');
    }
  };

  const todayStr = new Date().toLocaleDateString('es-CO');
  const lastEventDate = kpis.lastEvent?.fecha ? new Date(kpis.lastEvent.fecha) : null;
  const maxDayVal = Math.max(1, ...(analytics.porDia7d || []).map(d => d.total || 0));
  const maxModVal = Math.max(1, ...(analytics.porModulo || []).map(m => m.total || 0));
  const alertsCount = (analytics.alertasSeguridad || []).length;

  const diffEntries = selectedLog
    ? (Array.isArray(selectedLog.cambios_detallados) && selectedLog.cambios_detallados.length > 0
        ? selectedLog.cambios_detallados
        : computeDiffEntries(selectedLog.datos_antes_obj, selectedLog.datos_despues_obj))
    : [];

  return (
    <div className="audit-root">
      {toastMsg && (
        <div className={`audit-toast ${toastMsg.type === 'error' ? 'err' : 'ok'}`}>
          <span>{toastMsg.type === 'error' ? '⚠️' : '✅'}</span>
          <span>{toastMsg.text}</span>
        </div>
      )}

      {/* ══ PAGE HEADER ══ */}
      <div className="page-header">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
            <h1 className="page-title">Bitácora de Sistemas y Auditoría</h1>
            <span className={`live-pill ${autoRefresh ? 'on' : 'off'} ${newLogsFlash ? 'flash' : ''}`}>
              <span className="live-dot" />
              {newLogsFlash ? '¡Nuevo evento!' : autoRefresh ? `EN VIVO (${refreshIntervalSec}s)` : 'Pausado'}
            </span>
            {alertsCount > 0 && (
              <button
                type="button"
                className="alert-badge-btn"
                onClick={() => setShowAnalyticsPanel(v => !v)}
              >
                🚨 {alertsCount} alerta{alertsCount > 1 ? 's' : ''} de seguridad
              </button>
            )}
          </div>
          <p className="page-subtitle">
            Trazabilidad integral (Antes/Después), incidentes TI, seguridad de accesos y monitoreo en tiempo real.
            {lastSynced && (
              <span style={{ marginLeft: '8px', color: '#3D2314', fontWeight: 700 }}>
                · Sincronizado: {lastSynced.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
              </span>
            )}
          </p>
        </div>

        <div className="header-actions-bar">
          <div className="auto-control">
            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', fontSize: '0.78rem', fontWeight: 700, color: '#2C1810' }}>
              <input
                type="checkbox"
                checked={autoRefresh}
                onChange={e => setAutoRefresh(e.target.checked)}
                style={{ width: '14px', height: '14px', accentColor: '#16A34A', cursor: 'pointer' }}
              />
              En vivo
            </label>
            <select
              value={refreshIntervalSec}
              onChange={e => setRefreshIntervalSec(Number(e.target.value))}
              disabled={!autoRefresh}
              className="interval-select"
              title="Frecuencia de sincronización"
            >
              <option value={3}>3s</option>
              <option value={5}>5s</option>
              <option value={10}>10s</option>
              <option value={30}>30s</option>
            </select>
          </div>

          <button
            type="button"
            className={`btn-secondary ${showAnalyticsPanel ? 'active' : ''}`}
            onClick={() => setShowAnalyticsPanel(v => !v)}
          >
            📈 Analítica {alertsCount > 0 ? `(${alertsCount})` : ''}
          </button>

          {auditPerms.canNovedadTi && (
            <button
              type="button"
              className="btn-ti"
              onClick={() => setIsNovedadOpen(true)}
              title="Registrar incidente o novedad operativa del área de Sistemas"
            >
              💻 + Novedad TI
            </button>
          )}

          {(isAdmin || auditPerms.canArchive) && (
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setIsArchiveOpen(true)}
              title="Archivar registros antiguos para optimizar rendimiento"
            >
              🗄️ Archivar
            </button>
          )}

          {(isAdmin || auditPerms.canBackup) && (
            <a
              href="/api/admin/backup"
              download
              className="btn-secondary"
              style={{ textDecoration: 'none' }}
              title="Descargar copia de respaldo en caliente de la Base de Datos (.sqlite)"
            >
              💾 Backup BD
            </a>
          )}

          <button
            type="button"
            className="btn-secondary"
            onClick={() => fetchLogs({ silent: true, manual: true })}
            disabled={refreshing}
            title="Actualizar ahora"
          >
            <span className={refreshing ? 'spin-icon' : ''} style={{ display: 'inline-block' }}>🔄</span>
          </button>

          {auditPerms.canExport && (
            <>
              <button
                type="button"
                className="btn-export"
                onClick={handleExportExcel}
                disabled={exportingExcel || pagination.totalFiltered === 0}
                title="Descargar libro Excel (.xlsx) con Resumen Ejecutivo y Bitácora filtrada"
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                {exportingExcel ? 'Generando...' : 'Excel (.xlsx)'}
              </button>

              <button
                type="button"
                className="btn-secondary"
                onClick={handleExportCSV}
                disabled={logs.length === 0}
                title="Exportar página actual en CSV"
              >
                CSV
              </button>
            </>
          )}
        </div>
      </div>

      {/* ══ COLLAPSIBLE ANALYTICS & SECURITY ALERTS PANEL ══ */}
      {showAnalyticsPanel && (
        <div className="analytics-panel">
          <div className="analytics-col alerts-col">
            <div className="an-header">
              <h4>🛡️ Monitor de Alertas y Anomalías</h4>
              <span className="an-sub">Últimas 24–48 horas</span>
            </div>
            {alertsCount === 0 ? (
              <div className="an-empty">
                <span>✅</span>
                <div>
                  <strong>Sin anomalías detectadas</strong>
                  <p>No se registran ataques de fuerza bruta, eliminaciones masivas ni accesos sospechosos recientes.</p>
                </div>
              </div>
            ) : (
              <div className="alerts-list">
                {analytics.alertasSeguridad.map((al, idx) => (
                  <div key={idx} className={`alert-item ${al.nivel}`}>
                    <div className="al-body">
                      <div className="al-title">
                        <span>{al.nivel === 'critico' ? '🔴' : '🟡'}</span> {al.titulo}
                      </div>
                      <div className="al-desc">{al.detalle}</div>
                    </div>
                    {al.filtro_sugerido && (
                      <button
                        type="button"
                        className="al-action"
                        onClick={() => {
                          setSearchInput(al.filtro_sugerido);
                          setDebouncedSearch(al.filtro_sugerido);
                          setPage(1);
                        }}
                      >
                        Investigar →
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="analytics-col">
            <div className="an-header">
              <h4>📅 Tendencia (Últimos 7 días)</h4>
              <span className="an-sub">Total eventos vs. críticos</span>
            </div>
            <div className="bars-7d">
              {(analytics.porDia7d || []).length === 0 ? (
                <p style={{ fontSize: '0.8rem', color: '#64748B' }}>Sin datos recientes</p>
              ) : (
                analytics.porDia7d.map((d) => {
                  const pct = Math.max(8, Math.round((d.total / maxDayVal) * 100));
                  const labelDia = d.dia ? d.dia.slice(5) : '';
                  return (
                    <div
                      key={d.dia}
                      className="day-col"
                      onClick={() => {
                        setFilterFechaInicio(d.dia);
                        setFilterFechaFin(d.dia);
                        setPage(1);
                      }}
                      title={`${d.dia}: ${d.total} eventos (${d.criticos || 0} críticos) — clic para filtrar`}
                    >
                      <span className="day-val">{d.total}</span>
                      <div className="day-bar-wrap">
                        <div className="day-bar" style={{ height: `${pct}%` }}>
                          {d.criticos > 0 && (
                            <div
                              className="day-bar-crit"
                              style={{ height: `${Math.min(100, Math.round((d.criticos / d.total) * 100))}%` }}
                            />
                          )}
                        </div>
                      </div>
                      <span className="day-lbl">{labelDia}</span>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="analytics-col">
            <div className="an-header">
              <h4>📦 Actividad por Módulo</h4>
              <span className="an-sub">Clic en un módulo para filtrar</span>
            </div>
            <div className="mod-bars">
              {(analytics.porModulo || []).slice(0, 6).map((m) => {
                const pct = Math.max(4, Math.round((m.total / maxModVal) * 100));
                const mc = getModuleColor(m.modulo);
                return (
                  <div
                    key={m.modulo}
                    className={`mod-row ${filterModulo === m.modulo ? 'selected' : ''}`}
                    onClick={() => {
                      setFilterModulo(prev => (prev === m.modulo ? '' : m.modulo));
                      setPage(1);
                    }}
                  >
                    <div className="mod-row-top">
                      <span className="mod-name" style={{ color: mc.text }}>{m.modulo}</span>
                      <span className="mod-cnt">
                        {m.total}
                        {m.criticos > 0 && <em className="mod-crit"> · {m.criticos} crít.</em>}
                      </span>
                    </div>
                    <div className="mod-track">
                      <div className="mod-fill" style={{ width: `${pct}%`, background: mc.text }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ══ KPI CARDS (Interactivos) ══ */}
      <div className="kpi-grid">
        <div
          className={`kpi-card ${quickFilter === 'todos' && !filterSeveridad ? 'active' : ''}`}
          onClick={() => { setQuickFilter('todos'); setFilterSeveridad(''); setPage(1); }}
        >
          <div className="kpi-icon brown">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/></svg>
          </div>
          <div className="kpi-info">
            <p className="kpi-label">Registros Activos</p>
            <p className="kpi-val">{kpis.totalLogs.toLocaleString('es-CO')}</p>
            <p className="kpi-trend up">
              {kpis.archivedCount > 0 ? `+ ${kpis.archivedCount.toLocaleString('es-CO')} en archivo` : 'Base íntegra SQL'}
            </p>
          </div>
        </div>

        <div
          className={`kpi-card ${quickFilter === 'hoy' ? 'active' : ''}`}
          onClick={() => { setQuickFilter('hoy'); setPage(1); }}
        >
          <div className="kpi-icon blue">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
          </div>
          <div className="kpi-info">
            <p className="kpi-label">Eventos de Hoy</p>
            <p className="kpi-val">{kpis.todayCount}</p>
            <p className="kpi-trend gray">{todayStr}</p>
          </div>
        </div>

        <div
          className={`kpi-card ${quickFilter === 'criticos' || filterSeveridad === 'critico' ? 'active' : ''}`}
          onClick={() => { setQuickFilter('criticos'); setFilterSeveridad(''); setPage(1); }}
        >
          <div className="kpi-icon red">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
          </div>
          <div className="kpi-info">
            <p className="kpi-label">Eventos Críticos</p>
            <p className="kpi-val">{kpis.criticalCount}</p>
            <p className="kpi-trend danger">Bajas / Accesos fallidos</p>
          </div>
        </div>

        <div
          className={`kpi-card ${filterSeveridad === 'advertencia' ? 'active' : ''}`}
          onClick={() => { setFilterSeveridad(prev => (prev === 'advertencia' ? '' : 'advertencia')); setQuickFilter('todos'); setPage(1); }}
        >
          <div className="kpi-icon orange">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
          </div>
          <div className="kpi-info">
            <p className="kpi-label">Advertencias</p>
            <p className="kpi-val">{kpis.warningCount}</p>
            <p className="kpi-trend warn">Permisos / Exportaciones</p>
          </div>
        </div>

        <div className="kpi-card" onClick={() => kpis.lastEvent && setSearchInput(kpis.lastEvent.usuario || '')}>
          <div className="kpi-icon violet">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
          </div>
          <div className="kpi-info">
            <p className="kpi-label">Último Evento ({kpis.activeUsers} usu.)</p>
            <p className="kpi-val">
              {lastEventDate ? lastEventDate.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' }) : '—'}
            </p>
            <p className="kpi-trend gray">
              {kpis.lastEvent ? `${kpis.lastEvent.accion} · ${kpis.lastEvent.modulo}` : 'Sin registros'}
            </p>
          </div>
        </div>
      </div>

      {/* ══ SEARCH + FILTER BAR ══ */}
      <div className="search-card">
        <div className="search-row">
          <div className="search-box">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
            <input
              type="text"
              placeholder="Buscar usuario, IP, descripción, ticket (ST-1010, MT-1005, OC-02112, SALA-A1B2, ACTA-3, LOG-0045)..."
              value={searchInput}
              onChange={e => setSearchInput(e.target.value)}
            />
            {searchInput && (
              <button
                type="button"
                className="clear-search-x"
                onClick={() => { setSearchInput(''); setDebouncedSearch(''); setPage(1); }}
              >
                ✕
              </button>
            )}
          </div>

          <div className="quick-pills">
            {[
              { id: 'todos', label: '📋 Todos' },
              { id: 'hoy', label: '📅 Hoy' },
              { id: 'sistemas', label: '💻 Sistemas / TI' },
              { id: 'mantenimiento', label: '🛠️ Mantenimiento' },
              { id: 'compras', label: '🛒 Compras / OC' },
              { id: 'criticos', label: '🚨 Críticos' },
              { id: 'cambios', label: '⇄ Antes/Después' },
              { id: 'auth', label: '🔑 Accesos' },
            ].map(p => (
              <button
                key={p.id}
                type="button"
                className={`q-pill ${quickFilter === p.id ? 'active' : ''}`}
                onClick={() => { setQuickFilter(p.id); setPage(1); }}
              >
                {p.label}
              </button>
            ))}
          </div>

          <button className="btn-advanced" onClick={() => setIsFilterOpen(true)}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="4" y1="6" x2="20" y2="6"/><line x1="8" y1="12" x2="16" y2="12"/><line x1="11" y1="18" x2="13" y2="18"/></svg>
            Filtros
          </button>
        </div>

        <div className="filter-inline-row">
          <select value={filterSeveridad} onChange={e => { setFilterSeveridad(e.target.value); setPage(1); }}>
            <option value="">Todas las severidades</option>
            <option value="critico">🔴 Crítico</option>
            <option value="advertencia">🟡 Advertencia</option>
            <option value="info">🟤 Informativo</option>
          </select>

          <select value={filterModulo} onChange={e => { setFilterModulo(e.target.value); setPage(1); }}>
            <option value="">Todos los módulos</option>
            {facets.modules.map(m => <option key={m} value={m}>{m}</option>)}
          </select>

          <select value={filterAccion} onChange={e => { setFilterAccion(e.target.value); setPage(1); }}>
            <option value="">Todas las acciones</option>
            {facets.actions.map(a => <option key={a} value={a}>{a}</option>)}
          </select>

          <select value={filterUsuario} onChange={e => { setFilterUsuario(e.target.value); setPage(1); }}>
            <option value="">Todos los usuarios</option>
            {facets.users.map(u => <option key={u} value={u}>{u}</option>)}
          </select>

          <input type="date" value={filterFechaInicio} onChange={e => { setFilterFechaInicio(e.target.value); setPage(1); }} title="Fecha desde" />
          <input type="date" value={filterFechaFin} onChange={e => { setFilterFechaFin(e.target.value); setPage(1); }} title="Fecha hasta" />

          <label className="archive-check" title="Incluir registros movidos a audit_logs_archive">
            <input
              type="checkbox"
              checked={includeArchived}
              onChange={e => { setIncludeArchived(e.target.checked); setPage(1); }}
            />
            <span>Archivo ({kpis.archivedCount})</span>
          </label>

          <button className="btn-clear-inline" onClick={clearFilters}>✕ Limpiar</button>
        </div>
      </div>

      {/* ══ TABLE ══ */}
      <div className="table-card">
        {loading ? (
          <div className="state-box"><div className="spinner"></div><p>Consultando bitácora del sistema...</p></div>
        ) : error ? (
          <div className="state-box"><p style={{ color: '#B91C1C' }}>❌ {error}</p><button onClick={() => fetchLogs({ silent: false })} className="btn-retry">Reintentar</button></div>
        ) : logs.length === 0 ? (
          <div className="state-box"><span style={{ fontSize: '2.5rem' }}>📭</span><h3>Sin resultados</h3><p>No se encontraron eventos con los criterios seleccionados.</p></div>
        ) : (
          <>
            <div className="table-wrap">
              <table className="audit-table">
                <thead>
                  <tr>
                    <th>FECHA Y HORA</th>
                    <th>SEVERIDAD</th>
                    <th>USUARIO / ROL</th>
                    <th>MÓDULO</th>
                    <th>ACCIÓN</th>
                    <th>REGISTRO</th>
                    <th>DESCRIPCIÓN</th>
                    <th>IP / DISPOSITIVO</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((log) => {
                    const { date, time, relative } = formatDate(log.fecha);
                    const ac = getActionConfig(log.accion);
                    const sc = getSeverityConfig(log.severidad);
                    const mc = getModuleColor(log.modulo);
                    const avatarColor = getAvatarColor(log.usuario);
                    const initials = getInitials(log.usuario);
                    const hasDiff = Boolean(log.datos_antes || log.datos_despues);
                    return (
                      <tr key={`${log.archivado ? 'a' : 'l'}-${log.rawId}`} className={`trow ${log.severidad === 'critico' ? 'row-crit' : ''}`} onClick={() => openModal(log, 'detalle')}>
                        <td>
                          <div className="date-cell">
                            <span className="date-main">{date} · {time}</span>
                            <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                              <span className="log-id-chip">{log.id}</span>
                              {relative && <span className="date-rel">{relative}</span>}
                            </div>
                          </div>
                        </td>
                        <td>
                          <span className="sev-pill" style={{ background: sc.bg, color: sc.text, borderColor: sc.border }}>
                            <span className="sev-dot" style={{ background: sc.dot }} />
                            {sc.label}
                          </span>
                        </td>
                        <td>
                          <div className="user-cell">
                            <div className="user-avatar" style={{ background: avatarColor }}>{initials}</div>
                            <div>
                              <div className="user-name">{log.usuario}</div>
                              <div className="user-role">• {log.rol}</div>
                            </div>
                          </div>
                        </td>
                        <td>
                          <span className="module-pill" style={{ background: mc.bg, color: mc.text }}>{log.modulo}</span>
                        </td>
                        <td>
                          <span className="action-pill" style={{ background: ac.bg, color: ac.text, borderColor: ac.border }}>
                            <span>{ac.icon}</span> {ac.label}
                          </span>
                        </td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                            <span className="record-badge">{log.registro_afectado || '—'}</span>
                            {hasDiff && <span className="diff-tag" title="Contiene detalle de cambios Antes/Después">⇄</span>}
                          </div>
                        </td>
                        <td>
                          <div className="desc-wrap">
                            <span className="desc-text" title={log.descripcion}>
                              {(log.descripcion || '').split(' — Cambios:')[0]}
                            </span>
                            {Array.isArray(log.cambios_detallados) && log.cambios_detallados.some(c => c.mode === 'diff' && c.changed) && (
                              <div className="inline-diffs">
                                {log.cambios_detallados
                                  .filter(c => c.mode === 'diff' && c.changed)
                                  .slice(0, 3)
                                  .map((c, idx) => (
                                    <span key={idx} className="inline-diff-chip" title={`${c.key}: "${c.antes}" → "${c.despues}"`}>
                                      <strong>{c.key}:</strong>{' '}
                                      <del className="idiff-old">{String(c.antes).slice(0, 34)}</del>
                                      <span className="idiff-arrow">→</span>
                                      <ins className="idiff-new">{String(c.despues).slice(0, 38)}</ins>
                                    </span>
                                  ))}
                                {log.cambios_detallados.filter(c => c.mode === 'diff' && c.changed).length > 3 && (
                                  <span className="inline-diff-more">
                                    +{log.cambios_detallados.filter(c => c.mode === 'diff' && c.changed).length - 3} más
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        </td>
                        <td>
                          {log.ip ? (
                            <div className="device-cell">
                              <span className="ip-text">{log.ip}</span>
                              <span className="device-text">
                                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>
                                {log.dispositivo}
                              </span>
                            </div>
                          ) : <span style={{ color: '#9CA3AF' }}>—</span>}
                        </td>
                        <td onClick={e => e.stopPropagation()}>
                          <div style={{ display: 'flex', gap: '4px' }}>
                            <button className="row-action-btn" onClick={() => openModal(log, 'detalle')} title="Ver detalle y cambios">👁️</button>
                            {(log.registro_afectado || log.usuario) && (
                              <button className="row-action-btn" onClick={() => openModal(log, 'timeline')} title="Ver línea de tiempo completa">🕒</button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            <div className="pagination-bar">
              <span className="pag-info">
                Mostrando <strong>{(pagination.page - 1) * pagination.perPage + 1}</strong> a{' '}
                <strong>{Math.min(pagination.page * pagination.perPage, pagination.totalFiltered)}</strong> de{' '}
                <strong>{pagination.totalFiltered.toLocaleString('es-CO')}</strong> eventos
              </span>
              <div className="pag-controls">
                <button className="pag-btn" disabled={page <= 1} onClick={() => setPage(p => Math.max(1, p - 1))}>‹</button>
                {Array.from({ length: Math.min(5, pagination.totalPages) }, (_, i) => {
                  let p = i + 1;
                  if (pagination.totalPages > 5 && page > 3) p = page - 2 + i;
                  if (p > pagination.totalPages) return null;
                  return (
                    <button key={p} className={`pag-btn ${p === page ? 'active' : ''}`} onClick={() => setPage(p)}>
                      {p}
                    </button>
                  );
                })}
                {pagination.totalPages > 5 && page < pagination.totalPages - 2 && <span className="pag-ellipsis">...</span>}
                {pagination.totalPages > 5 && page < pagination.totalPages - 2 && (
                  <button className={`pag-btn ${pagination.totalPages === page ? 'active' : ''}`} onClick={() => setPage(pagination.totalPages)}>
                    {pagination.totalPages}
                  </button>
                )}
                <button className="pag-btn" disabled={page >= pagination.totalPages} onClick={() => setPage(p => Math.min(pagination.totalPages, p + 1))}>›</button>
                <select
                  className="pag-per-page"
                  value={perPage}
                  onChange={e => { setPerPage(Number(e.target.value)); setPage(1); }}
                >
                  <option value={15}>15 / pág</option>
                  <option value={20}>20 / pág</option>
                  <option value={50}>50 / pág</option>
                  <option value={100}>100 / pág</option>
                </select>
              </div>
            </div>
          </>
        )}
      </div>

      {/* ══ MOBILE CARD LIST ══ */}
      <div className="mobile-list">
        {loading ? (
          <div className="state-box"><div className="spinner"></div></div>
        ) : (
          logs.map(log => {
            const ac = getActionConfig(log.accion);
            const mc = getModuleColor(log.modulo);
            const sc = getSeverityConfig(log.severidad);
            const { time, relative } = formatDate(log.fecha);
            return (
              <div key={`${log.archivado ? 'ma' : 'ml'}-${log.rawId}`} className="mobile-card" onClick={() => openModal(log, 'detalle')}>
                <div className="mc-icon" style={{ background: ac.bg, color: ac.text }}>{ac.icon}</div>
                <div className="mc-body">
                  <div className="mc-top">
                    <span className="mc-title">{(log.descripcion || '').split(' — Cambios:')[0].substring(0, 62)}</span>
                    <span className="mc-time">{relative || time}</span>
                  </div>
                  {log.resumen_cambios && (
                    <div style={{ fontSize: '0.73rem', color: '#065F46', background: '#ECFDF5', border: '1px solid #A7F3D0', borderRadius: '6px', padding: '4px 7px', marginBottom: '6px', fontWeight: 600 }}>
                      ⇄ {log.resumen_cambios}
                    </div>
                  )}
                  <div className="mc-mid">
                    <span className="mc-user">{log.usuario}</span>
                    <span className="role-badge" style={{ background: mc.bg, color: mc.text }}>{log.modulo}</span>
                    <span className="role-badge" style={{ background: sc.bg, color: sc.text }}>{sc.label}</span>
                  </div>
                  <div className="mc-bot">
                    <span className="mc-device">{log.ip || ''} · {log.dispositivo || 'Web'}</span>
                    {log.registro_afectado && (
                      <span className="record-badge sm">{log.registro_afectado}</span>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* ══ ADVANCED FILTERS MODAL (mobile) ══ */}
      {isFilterOpen && (
        <div className="modal-overlay" onClick={() => setIsFilterOpen(false)}>
          <div className="filter-modal" onClick={e => e.stopPropagation()}>
            <div className="filter-modal-header">
              <h3>Filtros avanzados</h3>
              <button className="btn-close-dark" onClick={() => setIsFilterOpen(false)}>✕</button>
            </div>
            <div className="filter-modal-body">
              <div className="fm-group">
                <label>Severidad</label>
                <select value={filterSeveridad} onChange={e => setFilterSeveridad(e.target.value)}>
                  <option value="">Todas</option>
                  <option value="critico">Crítico</option>
                  <option value="advertencia">Advertencia</option>
                  <option value="info">Informativo</option>
                </select>
              </div>
              <div className="fm-group">
                <label>Usuario</label>
                <select value={filterUsuario} onChange={e => setFilterUsuario(e.target.value)}>
                  <option value="">Todos los usuarios</option>
                  {facets.users.map(u => <option key={u} value={u}>{u}</option>)}
                </select>
              </div>
              <div className="fm-group">
                <label>Módulo</label>
                <select value={filterModulo} onChange={e => setFilterModulo(e.target.value)}>
                  <option value="">Todos los módulos</option>
                  {facets.modules.map(m => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>
              <div className="fm-group">
                <label>Tipo de acción</label>
                <select value={filterAccion} onChange={e => setFilterAccion(e.target.value)}>
                  <option value="">Todas las acciones</option>
                  {facets.actions.map(a => <option key={a} value={a}>{a}</option>)}
                </select>
              </div>
              <div className="fm-group">
                <label>Rango de fechas</label>
                <div className="date-range-row">
                  <input type="date" value={filterFechaInicio} onChange={e => setFilterFechaInicio(e.target.value)} />
                  <span>—</span>
                  <input type="date" value={filterFechaFin} onChange={e => setFilterFechaFin(e.target.value)} />
                </div>
              </div>
            </div>
            <div className="filter-modal-footer">
              <button className="btn-limpiar" onClick={clearFilters}>Limpiar</button>
              <button className="btn-aplicar" onClick={() => { setPage(1); setIsFilterOpen(false); }}>Aplicar filtros</button>
            </div>
          </div>
        </div>
      )}

      {/* ══ FORENSIC DETAIL + DIFF + TIMELINE MODAL ══ */}
      {isModalOpen && selectedLog && (
        <div className="modal-overlay" onClick={closeModal}>
          <div className="detail-modal" onClick={e => e.stopPropagation()}>
            <div className="detail-header">
              <div className="detail-header-left">
                <div className="detail-action-icon">{getActionConfig(selectedLog.accion).icon}</div>
                <div>
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '0.74rem', fontWeight: 800, color: '#D4A847', letterSpacing: '0.6px' }}>{selectedLog.id}</span>
                    <span
                      className="sev-pill"
                      style={{
                        background: getSeverityConfig(selectedLog.severidad).bg,
                        color: getSeverityConfig(selectedLog.severidad).text,
                        borderColor: getSeverityConfig(selectedLog.severidad).border
                      }}
                    >
                      {getSeverityConfig(selectedLog.severidad).label}
                    </span>
                    {selectedLog.archivado && <span className="arc-badge">🗄️ ARCHIVADO</span>}
                  </div>
                  <h2>{selectedLog.descripcion}</h2>
                </div>
              </div>
              <button className="btn-close-sm" onClick={closeModal}>✕</button>
            </div>

            {/* Modal Tabs */}
            <div className="detail-tabs">
              <button
                type="button"
                className={`d-tab ${detailTab === 'detalle' ? 'active' : ''}`}
                onClick={() => setDetailTab('detalle')}
              >
                📝 Ficha Forense {diffEntries.length > 0 ? `(${diffEntries.length} campos)` : ''}
              </button>
              {selectedLog.registro_afectado && (
                <button
                  type="button"
                  className={`d-tab ${detailTab === 'timeline' && timelineTarget === selectedLog.registro_afectado ? 'active' : ''}`}
                  onClick={() => loadTimeline('registro', selectedLog.registro_afectado)}
                >
                  🕒 Trazabilidad de {selectedLog.registro_afectado}
                </button>
              )}
              <button
                type="button"
                className={`d-tab ${detailTab === 'timeline' && timelineTarget === selectedLog.usuario ? 'active' : ''}`}
                onClick={() => loadTimeline('usuario', selectedLog.usuario)}
              >
                👤 Actividad de {selectedLog.usuario.split(' ')[0]}
              </button>
            </div>

            <div className="detail-body">
              {detailTab === 'detalle' ? (
                <>
                  {[
                    { icon: '🕐', label: 'Fecha y hora exacta', value: `${formatDate(selectedLog.fecha).date} · ${formatDate(selectedLog.fecha).time}` },
                    { icon: '👤', label: 'Ejecutado por', value: `${selectedLog.usuario} (${selectedLog.rol})` },
                    { icon: '📦', label: 'Módulo / Acción', value: `${selectedLog.modulo} → ${selectedLog.accion}` },
                    { icon: '🔗', label: 'Registro afectado', value: selectedLog.registro_afectado || '—' },
                    { icon: '🌐', label: 'Origen (IP / Cliente)', value: selectedLog.ip ? `${selectedLog.ip} · ${selectedLog.dispositivo || 'Navegador'}` : 'Proceso interno' },
                  ].map((row, i) => (
                    <div key={i} className="detail-row">
                      <div className="detail-row-label"><span>{row.icon}</span> {row.label}</div>
                      <div className="detail-row-value">{row.value}</div>
                    </div>
                  ))}

                  {/* COMPARADOR ANTES VS DESPUÉS */}
                  {diffEntries.length > 0 && (
                    <div className="diff-section">
                      <div className="diff-title">
                        {diffEntries[0]?.mode === 'diff'
                          ? '⇄ Comparación de Cambios (Antes vs. Después)'
                          : diffEntries[0]?.mode === 'before_only'
                            ? '🗑️ Respaldo del Registro Eliminado'
                            : '✨ Datos Registrados en la Acción'}
                      </div>
                      <table className="diff-table">
                        <thead>
                          <tr>
                            <th>CAMPO</th>
                            {diffEntries[0]?.mode !== 'after_only' && <th>VALOR ANTERIOR</th>}
                            <th>{diffEntries[0]?.mode === 'after_only' ? 'VALOR REGISTRADO' : 'VALOR NUEVO'}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {diffEntries.map((entry, idx) => (
                            <tr key={`${entry.key}-${idx}`} className={entry.changed ? 'diff-changed' : ''}>
                              <td className="diff-key">
                                {entry.key}
                                {entry.mode === 'diff' && entry.changed && (
                                  <span style={{ marginLeft: '6px', fontSize: '0.62rem', background: '#FEF3C7', color: '#92400E', padding: '1px 5px', borderRadius: '4px', fontWeight: 800 }}>
                                    CAMBIÓ
                                  </span>
                                )}
                              </td>
                              {entry.mode !== 'after_only' && (
                                <td className={entry.changed ? 'diff-old' : 'diff-same'}>{entry.antes}</td>
                              )}
                              <td className={entry.changed ? 'diff-new' : 'diff-same'}>{entry.despues}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              ) : (
                <div className="timeline-wrap">
                  <div className="tl-header-info">
                    Historial cronológico completo para <strong>{timelineTarget}</strong> (incluye registros activos y archivados)
                  </div>
                  {loadingTimeline ? (
                    <div className="state-box" style={{ padding: '30px' }}><div className="spinner"></div></div>
                  ) : timelineData.length === 0 ? (
                    <p style={{ padding: '20px', color: '#64748B', textAlign: 'center' }}>No se encontraron eventos asociados.</p>
                  ) : (
                    <div className="tl-list">
                      {timelineData.map((item) => {
                        const ac = getActionConfig(item.accion);
                        const { date, time } = formatDate(item.fecha);
                        const isCurrent = item.id === selectedLog.id;
                        return (
                          <div
                            key={`${item.id}-${item.fecha}`}
                            className={`tl-item ${isCurrent ? 'current' : ''}`}
                            onClick={() => { setSelectedLog(item); setDetailTab('detalle'); }}
                          >
                            <div className="tl-dot" style={{ background: ac.bg, borderColor: ac.border }}>{ac.icon}</div>
                            <div className="tl-content">
                              <div className="tl-top">
                                <span className="tl-act" style={{ color: ac.text }}>{item.accion} · {item.modulo}</span>
                                <span className="tl-date">{date} {time}</span>
                              </div>
                              <div className="tl-desc">{(item.descripcion || '').split(' — Cambios:')[0]}</div>
                              {item.resumen_cambios && (
                                <div style={{ fontSize: '0.75rem', color: '#065F46', background: '#ECFDF5', border: '1px solid #A7F3D0', borderRadius: '6px', padding: '4px 8px', margin: '4px 0', fontWeight: 600 }}>
                                  ⇄ {item.resumen_cambios}
                                </div>
                              )}
                              <div className="tl-meta">
                                Por <strong>{item.usuario}</strong> ({item.rol}) {item.ip ? `· IP ${item.ip}` : ''}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="detail-footer">
              <button className="btn-ver-registro" onClick={() => handleNavigateToRecord(selectedLog)}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                Ir al módulo relacionado ({selectedLog.modulo}) →
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ══ MODAL: REGISTRAR NOVEDAD OPERATIVA DE SISTEMAS / TI ══ */}
      {isNovedadOpen && (
        <div className="modal-overlay" onClick={() => setIsNovedadOpen(false)}>
          <form className="filter-modal" onClick={e => e.stopPropagation()} onSubmit={handleSaveNovedad}>
            <div className="detail-header">
              <div className="detail-header-left">
                <div className="detail-action-icon">💻</div>
                <div>
                  <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#D4A847' }}>BITÁCORA OPERATIVA DE SISTEMAS</div>
                  <h2 style={{ margin: '3px 0 0' }}>Registrar Incidente o Novedad TI</h2>
                </div>
              </div>
              <button type="button" className="btn-close-sm" onClick={() => setIsNovedadOpen(false)}>✕</button>
            </div>
            <div className="filter-modal-body">
              <div className="fm-row-2">
                <div className="fm-group">
                  <label>Categoría Técnica</label>
                  <select
                    value={novedadForm.categoria}
                    onChange={e => setNovedadForm(f => ({ ...f, categoria: e.target.value }))}
                  >
                    <option value="Red / Conectividad ISP">🌐 Red / Conectividad ISP</option>
                    <option value="POS Aloha / Facturación">🖥️ POS Aloha / Facturación</option>
                    <option value="ERP Siesa / Base de Datos">🗄️ ERP Siesa / Base de Datos</option>
                    <option value="Servidores / Cloud / Backup">☁️ Servidores / Cloud / Backup</option>
                    <option value="Hardware / Equipos PDV">🔧 Hardware / Equipos PDV</option>
                    <option value="Ciberseguridad / Accesos">🛡️ Ciberseguridad / Accesos</option>
                    <option value="Mantenimiento Preventivo TI">✅ Mantenimiento Preventivo TI</option>
                  </select>
                </div>
                <div className="fm-group">
                  <label>Nivel de Severidad</label>
                  <select
                    value={novedadForm.severidad}
                    onChange={e => setNovedadForm(f => ({ ...f, severidad: e.target.value }))}
                  >
                    <option value="info">🟤 Informativo / Rutina</option>
                    <option value="advertencia">🟡 Advertencia / Intermitencia</option>
                    <option value="critico">🔴 Crítico / Caída de servicio</option>
                  </select>
                </div>
              </div>

              <div className="fm-row-2">
                <div className="fm-group">
                  <label>Ticket / Equipo / PDV asociado (opcional)</label>
                  <input
                    type="text"
                    placeholder="Ej: ST-1024, EQ-1002, PDV-12 o vacío para autogenerar INC-..."
                    value={novedadForm.registro_afectado}
                    onChange={e => setNovedadForm(f => ({ ...f, registro_afectado: e.target.value }))}
                  />
                </div>
                <div className="fm-group">
                  <label>Estado de la novedad</label>
                  <select
                    value={novedadForm.solucion_estado}
                    onChange={e => setNovedadForm(f => ({ ...f, solucion_estado: e.target.value }))}
                  >
                    <option value="Resuelto">✅ Resuelto</option>
                    <option value="En seguimiento">⏳ En seguimiento</option>
                    <option value="Escalado a proveedor">📞 Escalado a proveedor</option>
                  </select>
                </div>
              </div>

              <div className="fm-group">
                <label>Descripción detallada del evento / acciones realizadas *</label>
                <textarea
                  rows={4}
                  required
                  placeholder="Describe qué ocurrió, causa raíz, pruebas ejecutadas o cambio aplicado en infraestructura..."
                  value={novedadForm.descripcion}
                  onChange={e => setNovedadForm(f => ({ ...f, descripcion: e.target.value }))}
                />
              </div>
            </div>
            <div className="filter-modal-footer">
              <button type="button" className="btn-limpiar" onClick={() => setIsNovedadOpen(false)}>Cancelar</button>
              <button type="submit" className="btn-aplicar" disabled={savingNovedad}>
                {savingNovedad ? 'Guardando...' : '💾 Guardar en Bitácora'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ══ MODAL: ARCHIVADO HISTÓRICO ══ */}
      {isArchiveOpen && (
        <div className="modal-overlay" onClick={() => setIsArchiveOpen(false)}>
          <div className="filter-modal" onClick={e => e.stopPropagation()}>
            <div className="filter-modal-header">
              <h3>🗄️ Archivado Histórico de Bitácora</h3>
              <button className="btn-close-dark" onClick={() => setIsArchiveOpen(false)}>✕</button>
            </div>
            <div className="filter-modal-body">
              <p style={{ fontSize: '0.86rem', color: '#475569', margin: 0, lineHeight: 1.5 }}>
                Mueve los registros antiguos de la tabla activa (<code>audit_logs</code>) hacia el repositorio histórico seguro (<code>audit_logs_archive</code>).{' '}
                <strong>Ningún registro se pierde:</strong> podrás seguir consultándolos y exportándolos activando la casilla <em>&ldquo;Archivo&rdquo;</em>.
              </p>
              <div className="fm-group">
                <label>Mover registros con antigüedad mayor a:</label>
                <select value={archiveDays} onChange={e => setArchiveDays(Number(e.target.value))}>
                  <option value={90}>90 días (3 meses)</option>
                  <option value={180}>180 días (6 meses — Recomendado)</option>
                  <option value={365}>365 días (1 año)</option>
                </select>
              </div>
            </div>
            <div className="filter-modal-footer">
              <button className="btn-limpiar" onClick={() => setIsArchiveOpen(false)}>Cancelar</button>
              <button className="btn-aplicar" onClick={handleArchiveLogs} disabled={archiving}>
                {archiving ? 'Archivando...' : 'Ejecutar Archivado Seguro'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ══ STYLES ══ */}
      <style jsx>{`
        .audit-root {
          padding: 20px 24px 40px;
          min-height: 100vh;
          max-width: 1440px;
          margin: 0 auto;
        }

        .audit-toast {
          position: fixed; bottom: 24px; right: 24px; z-index: 1200;
          display: flex; align-items: center; gap: 10px;
          padding: 12px 18px; border-radius: 12px; font-size: 0.85rem; font-weight: 700;
          box-shadow: 0 12px 28px rgba(0,0,0,0.18);
        }
        .audit-toast.ok { background: #2C1810; color: #FFFFFF; border: 1px solid #6B3A2A; }
        .audit-toast.err { background: #991B1B; color: #FFFFFF; }

        /* ── Page Header ── */
        .page-header {
          display: flex; justify-content: space-between; align-items: center;
          gap: 16px; flex-wrap: wrap;
          background: linear-gradient(135deg, #FAF6F0 0%, #F3EAE0 100%);
          border: 1px solid #E5D8CC; border-radius: 16px;
          padding: 18px 22px; margin-bottom: 16px;
        }
        .page-title {
          font-size: 1.48rem; font-weight: 800; color: #2C1810; margin: 0;
          letter-spacing: -0.4px;
        }
        .page-subtitle { font-size: 0.82rem; color: #6B5B52; margin: 4px 0 0; }

        .live-pill {
          display: inline-flex; align-items: center; gap: 6px;
          padding: 4px 11px; border-radius: 999px; font-size: 0.72rem; font-weight: 800;
          letter-spacing: 0.3px; transition: all 0.25s ease;
        }
        .live-pill.on { background: #DCFCE7; color: #166534; border: 1px solid #86EFAC; }
        .live-pill.off { background: #F1F5F9; color: #64748B; border: 1px solid #CBD5E1; }
        .live-pill.flash { background: #FEF3C7; color: #92400E; border-color: #F59E0B; transform: scale(1.05); }
        .live-dot {
          width: 8px; height: 8px; border-radius: 50%; background: currentColor;
          animation: pulseDot 1.6s infinite;
        }
        @keyframes pulseDot {
          0%, 100% { opacity: 1; transform: scale(1); }
          50% { opacity: 0.4; transform: scale(0.85); }
        }

        .alert-badge-btn {
          background: #FEE2E2; color: #991B1B; border: 1px solid #FCA5A5;
          border-radius: 999px; padding: 4px 12px; font-size: 0.74rem; font-weight: 800;
          cursor: pointer;
        }

        .header-actions-bar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
        .auto-control {
          display: flex; align-items: center; gap: 6px;
          background: #FFFFFF; border: 1px solid #E5D8CC; border-radius: 10px;
          padding: 7px 10px;
        }
        .interval-select {
          border: 1px solid #E5D8CC; border-radius: 6px; padding: 2px 6px;
          font-size: 0.74rem; font-weight: 700; color: #3D2314; background: #FAF6F0;
          outline: none; cursor: pointer;
        }
        .btn-secondary {
          display: inline-flex; align-items: center; gap: 6px;
          background: #FFFFFF; color: #2C1810; border: 1px solid #D1C7BD;
          border-radius: 10px; padding: 9px 12px; font-size: 0.8rem; font-weight: 700;
          cursor: pointer; transition: all 0.15s; white-space: nowrap;
        }
        .btn-secondary:hover, .btn-secondary.active { background: #3D2314; color: #fff; border-color: #3D2314; }
        .btn-secondary:disabled { opacity: 0.45; cursor: not-allowed; }

        .btn-ti {
          display: inline-flex; align-items: center; gap: 6px;
          background: #6B3A2A; color: #FDF8F3; border: 1px solid #4A2518;
          border-radius: 10px; padding: 9px 14px; font-size: 0.8rem; font-weight: 700;
          cursor: pointer; white-space: nowrap; box-shadow: 0 2px 8px rgba(61,31,20,0.2);
        }
        .btn-ti:hover { background: #3D1F14; }

        .btn-export {
          display: inline-flex; align-items: center; gap: 7px;
          background: #3D2314; color: #fff; border: none; border-radius: 10px;
          padding: 9px 16px; font-size: 0.82rem; font-weight: 700; cursor: pointer;
          white-space: nowrap; box-shadow: 0 4px 12px rgba(61,35,20,0.18);
        }
        .btn-export:hover:not(:disabled) { background: #2C1810; }
        .btn-export:disabled { opacity: 0.5; cursor: not-allowed; }
        .spin-icon { animation: spin 0.8s linear infinite; }

        /* ── Analytics & Alerts Panel ── */
        .analytics-panel {
          display: grid; grid-template-columns: 1.3fr 1fr 1fr; gap: 14px;
          margin-bottom: 16px;
        }
        .analytics-col {
          background: #FFFFFF; border: 1px solid #E5D8CC; border-radius: 14px;
          padding: 15px 18px; box-shadow: 0 2px 6px rgba(0,0,0,0.03);
        }
        .an-header { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 12px; }
        .an-header h4 { margin: 0; font-size: 0.88rem; font-weight: 800; color: #2C1810; }
        .an-sub { font-size: 0.72rem; color: #64748B; }
        .an-empty {
          display: flex; align-items: center; gap: 12px; padding: 14px;
          background: #F0FDF4; border: 1px solid #BBF7D0; border-radius: 10px;
        }
        .an-empty strong { font-size: 0.84rem; color: #166534; display: block; }
        .an-empty p { font-size: 0.76rem; color: #15803D; margin: 2px 0 0; }

        .alerts-list { display: flex; flex-direction: column; gap: 8px; max-height: 170px; overflow-y: auto; }
        .alert-item {
          display: flex; justify-content: space-between; align-items: center; gap: 10px;
          padding: 10px 12px; border-radius: 10px; border: 1px solid;
        }
        .alert-item.critico { background: #FEF2F2; border-color: #FECACA; }
        .alert-item.advertencia { background: #FFFBEB; border-color: #FDE68A; }
        .al-title { font-size: 0.8rem; font-weight: 800; color: #1E293B; }
        .al-desc { font-size: 0.73rem; color: #475569; margin-top: 2px; }
        .al-action {
          background: #2C1810; color: #fff; border: none; border-radius: 7px;
          padding: 6px 10px; font-size: 0.72rem; font-weight: 700; cursor: pointer; white-space: nowrap;
        }

        .bars-7d {
          display: flex; align-items: flex-end; justify-content: space-between;
          gap: 8px; height: 135px; padding-top: 12px;
        }
        .day-col {
          flex: 1; display: flex; flex-direction: column; align-items: center; height: 100%;
          cursor: pointer;
        }
        .day-val { font-size: 0.68rem; font-weight: 800; color: #3D2314; margin-bottom: 4px; }
        .day-bar-wrap {
          flex: 1; width: 100%; max-width: 28px; background: #FAF6F0;
          border-radius: 6px; display: flex; align-items: flex-end; overflow: hidden;
        }
        .day-bar {
          width: 100%; background: #6B3A2A; border-radius: 6px 6px 0 0;
          display: flex; align-items: flex-end; transition: height 0.25s;
        }
        .day-bar-crit { width: 100%; background: #DC2626; }
        .day-lbl { font-size: 0.68rem; color: #64748B; font-weight: 700; margin-top: 5px; }

        .mod-bars { display: flex; flex-direction: column; gap: 8px; }
        .mod-row { cursor: pointer; padding: 4px 6px; border-radius: 7px; transition: background 0.15s; }
        .mod-row:hover, .mod-row.selected { background: #FAF6F0; }
        .mod-row-top { display: flex; justify-content: space-between; font-size: 0.76rem; font-weight: 700; margin-bottom: 3px; }
        .mod-cnt { color: #334155; }
        .mod-crit { color: #DC2626; font-style: normal; font-weight: 800; }
        .mod-track { height: 6px; background: #F1F5F9; border-radius: 999px; overflow: hidden; }
        .mod-fill { height: 100%; border-radius: 999px; }

        /* ── KPI Grid ── */
        .kpi-grid {
          display: grid; grid-template-columns: repeat(5, 1fr);
          gap: 14px; margin-bottom: 16px;
        }
        .kpi-card {
          background: #fff; border-radius: 14px; border: 1px solid #E5D8CC;
          padding: 15px 16px; display: flex; align-items: center; gap: 13px;
          box-shadow: 0 2px 6px rgba(0,0,0,0.03); cursor: pointer;
          transition: all 0.18s ease;
        }
        .kpi-card:hover { transform: translateY(-2px); border-color: #6B3A2A; }
        .kpi-card.active { border: 2px solid #3D2314; background: #FAF6F0; }
        .kpi-icon {
          width: 42px; height: 42px; border-radius: 12px;
          display: flex; align-items: center; justify-content: center; flex-shrink: 0;
        }
        .kpi-icon.brown  { background: #F5EDE4; color: #3D2314; }
        .kpi-icon.red    { background: #FEE2E2; color: #DC2626; }
        .kpi-icon.orange { background: #FEF3C7; color: #D97706; }
        .kpi-icon.blue   { background: #FAF3E8; color: #6B3A2A; }
        .kpi-icon.violet { background: #F3E6D8; color: #4A2518; }
        .kpi-label { font-size: 0.67rem; font-weight: 700; color: #6B5B52; text-transform: uppercase; letter-spacing: 0.4px; margin: 0 0 4px; }
        .kpi-val { font-size: 1.48rem; font-weight: 800; color: #2C1810; margin: 0 0 3px; line-height: 1; }
        .kpi-trend { font-size: 0.71rem; font-weight: 600; margin: 0; }
        .kpi-trend.up { color: #059669; }
        .kpi-trend.danger { color: #B91C1C; }
        .kpi-trend.warn { color: #B45309; }
        .kpi-trend.gray { color: #64748B; }

        /* ── Search card ── */
        .search-card {
          background: #fff; border-radius: 14px; border: 1px solid #E5D8CC;
          padding: 15px 18px; margin-bottom: 16px;
          box-shadow: 0 2px 6px rgba(0,0,0,0.03);
          display: flex; flex-direction: column; gap: 12px;
        }
        .search-row { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
        .search-box { flex: 1; min-width: 250px; position: relative; }
        .search-box svg { position: absolute; left: 13px; top: 50%; transform: translateY(-50%); color: #94A3B8; }
        .search-box input {
          width: 100%; padding: 9px 32px 9px 38px;
          border: 1px solid #E5D8CC; border-radius: 10px;
          font-size: 0.86rem; color: #2C1810; outline: none;
          background: #FAF6F0; transition: all 0.2s;
        }
        .search-box input:focus { border-color: #3D2314; background: #fff; }
        .clear-search-x {
          position: absolute; right: 10px; top: 50%; transform: translateY(-50%);
          border: none; background: transparent; color: #64748B; cursor: pointer; font-size: 0.85rem;
        }

        .quick-pills { display: flex; gap: 6px; flex-wrap: wrap; }
        .q-pill {
          background: #FAF6F0; color: #4A2518; border: 1px solid #E5D8CC;
          border-radius: 999px; padding: 6px 12px; font-size: 0.75rem; font-weight: 700;
          cursor: pointer; transition: all 0.15s; white-space: nowrap;
        }
        .q-pill:hover { border-color: #3D2314; }
        .q-pill.active { background: #3D2314; color: #FFFFFF; border-color: #3D2314; }

        .btn-advanced {
          display: flex; align-items: center; gap: 6px;
          border: 1px solid #E5D8CC; background: #fff; color: #2C1810;
          border-radius: 10px; padding: 8px 13px;
          font-size: 0.8rem; font-weight: 700; cursor: pointer; white-space: nowrap;
        }

        .filter-inline-row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
        .filter-inline-row select,
        .filter-inline-row input[type="date"] {
          padding: 7px 10px; border: 1px solid #E5D8CC; border-radius: 9px;
          font-size: 0.8rem; color: #2C1810; background: #fff; outline: none;
          min-width: 132px;
        }
        .archive-check {
          display: inline-flex; align-items: center; gap: 6px;
          font-size: 0.78rem; font-weight: 700; color: #475569;
          padding: 6px 10px; border-radius: 9px; background: #F8FAFC; border: 1px solid #E2E8F0;
          cursor: pointer;
        }
        .btn-clear-inline {
          background: #FEF2F2; border: 1px solid #FECACA; border-radius: 9px;
          padding: 7px 12px; font-size: 0.78rem; font-weight: 700; color: #B91C1C; cursor: pointer;
          margin-left: auto;
        }

        /* ── Table Card ── */
        .table-card {
          background: #fff; border-radius: 14px; border: 1px solid #E5D8CC;
          box-shadow: 0 2px 8px rgba(0,0,0,0.03); overflow: hidden;
        }
        .table-wrap { overflow-x: auto; }
        .audit-table { width: 100%; border-collapse: collapse; }
        .audit-table th {
          background: #FAF6F0; padding: 12px 14px;
          font-size: 0.7rem; font-weight: 800; color: #2C1810;
          text-transform: uppercase; letter-spacing: 0.5px;
          border-bottom: 2px solid #E5D8CC; white-space: nowrap; text-align: left;
        }
        .audit-table td { padding: 12px 14px; border-bottom: 1px solid #F5ECE5; vertical-align: middle; }
        .trow { cursor: pointer; transition: background 0.12s; }
        .trow:hover { background: #FAF6F0; }
        .trow.row-crit { background: #FFFBFB; }
        .trow.row-crit:hover { background: #FEF2F2; }

        .date-cell { display: flex; flex-direction: column; gap: 3px; white-space: nowrap; }
        .date-main { font-size: 0.8rem; font-weight: 700; color: #0F172A; }
        .log-id-chip {
          font-family: monospace; font-size: 0.68rem; font-weight: 700;
          color: #6B5B52; background: #F5EDE4; padding: 1px 6px; border-radius: 4px;
        }
        .date-rel { font-size: 0.7rem; font-weight: 700; color: #16A34A; }

        .sev-pill {
          display: inline-flex; align-items: center; gap: 5px;
          padding: 3px 9px; border-radius: 999px; border: 1px solid;
          font-size: 0.68rem; font-weight: 800; white-space: nowrap;
        }
        .sev-dot { width: 6px; height: 6px; border-radius: 50%; }
        .arc-badge {
          background: rgba(255,255,255,0.2); color: #FDE68A; padding: 2px 8px;
          border-radius: 999px; font-size: 0.68rem; font-weight: 800;
        }

        .user-cell { display: flex; align-items: center; gap: 9px; }
        .user-avatar {
          width: 32px; height: 32px; border-radius: 50%;
          display: flex; align-items: center; justify-content: center;
          color: #fff; font-size: 0.72rem; font-weight: 800; flex-shrink: 0;
        }
        .user-name { font-size: 0.84rem; font-weight: 700; color: #0F172A; white-space: nowrap; }
        .user-role { font-size: 0.71rem; color: #64748B; white-space: nowrap; }

        .module-pill {
          display: inline-block; padding: 4px 9px; border-radius: 6px;
          font-size: 0.73rem; font-weight: 700; white-space: nowrap;
        }
        .action-pill {
          display: inline-flex; align-items: center; gap: 5px;
          padding: 4px 9px; border-radius: 6px; border: 1px solid;
          font-size: 0.7rem; font-weight: 800; white-space: nowrap;
        }

        .record-badge {
          font-family: monospace; font-size: 0.78rem; font-weight: 800;
          background: #FFFBEB; color: #92400E; border: 1px solid #FDE68A;
          padding: 3px 8px; border-radius: 6px; white-space: nowrap;
        }
        .record-badge.sm { font-size: 0.68rem; padding: 2px 6px; }
        .diff-tag {
          background: #DCFCE7; color: #166534; border: 1px solid #86EFAC;
          font-size: 0.68rem; font-weight: 800; padding: 2px 5px; border-radius: 5px;
        }

        .desc-wrap { display: flex; flex-direction: column; gap: 5px; max-width: 400px; }
        .desc-text {
          font-size: 0.82rem; color: #1E293B; font-weight: 600;
          max-width: 400px; display: block;
          overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
        }
        .inline-diffs { display: flex; flex-wrap: wrap; gap: 4px; }
        .inline-diff-chip {
          display: inline-flex; align-items: center; gap: 4px;
          background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 6px;
          padding: 2px 7px; font-size: 0.71rem; color: #334155; max-width: 100%;
        }
        .idiff-old { color: #B91C1C; background: #FEF2F2; padding: 0 4px; border-radius: 3px; text-decoration: line-through; }
        .idiff-arrow { color: #64748B; font-weight: 800; }
        .idiff-new { color: #065F46; background: #ECFDF5; padding: 0 4px; border-radius: 3px; text-decoration: none; font-weight: 700; }
        .inline-diff-more { font-size: 0.69rem; font-weight: 700; color: #6B3A2A; padding: 2px 5px; }

        .device-cell { display: flex; flex-direction: column; gap: 2px; }
        .ip-text { font-size: 0.78rem; font-weight: 700; color: #334155; font-family: monospace; }
        .device-text { font-size: 0.7rem; color: #64748B; display: flex; align-items: center; gap: 4px; white-space: nowrap; }

        .row-action-btn {
          background: #FAF6F0; border: 1px solid #E5D8CC; font-size: 0.85rem;
          cursor: pointer; padding: 5px 8px; border-radius: 8px;
        }
        .row-action-btn:hover { background: #3D2314; color: #fff; }

        /* ── Pagination ── */
        .pagination-bar {
          display: flex; justify-content: space-between; align-items: center;
          padding: 14px 18px; border-top: 1px solid #F1F5F9; flex-wrap: wrap; gap: 10px;
        }
        .pag-info { font-size: 0.82rem; color: #64748B; }
        .pag-controls { display: flex; align-items: center; gap: 6px; }
        .pag-btn {
          width: 32px; height: 32px; border: 1px solid #E5D8CC; background: #fff;
          border-radius: 8px; font-size: 0.82rem; font-weight: 700; color: #2C1810;
          cursor: pointer; display: flex; align-items: center; justify-content: center;
        }
        .pag-btn.active { background: #3D2314; border-color: #3D2314; color: #fff; }
        .pag-btn:disabled { opacity: 0.4; cursor: not-allowed; }
        .pag-ellipsis { color: #94A3B8; padding: 0 4px; }
        .pag-per-page {
          padding: 6px 10px; border: 1px solid #E5D8CC; border-radius: 8px;
          font-size: 0.78rem; color: #2C1810; background: #fff; cursor: pointer; margin-left: 8px;
        }

        /* ── Modals ── */
        .modal-overlay {
          position: fixed; inset: 0; background: rgba(15,23,42,0.58); backdrop-filter: blur(4px);
          z-index: 1000; display: flex; align-items: center; justify-content: center; padding: 18px;
        }
        .filter-modal {
          background: #fff; border-radius: 18px; width: 100%; max-width: 580px;
          box-shadow: 0 25px 50px -12px rgba(0,0,0,0.28); overflow: hidden;
          display: flex; flex-direction: column; max-height: 90vh;
        }
        .detail-modal {
          background: #fff; border-radius: 18px; width: 100%; max-width: 680px;
          box-shadow: 0 25px 50px -12px rgba(0,0,0,0.3); overflow: hidden;
          display: flex; flex-direction: column; max-height: 90vh;
        }
        .filter-modal-header {
          padding: 18px 24px; border-bottom: 1px solid #F1F5F9;
          display: flex; justify-content: space-between; align-items: center;
        }
        .filter-modal-header h3 { font-size: 1.05rem; font-weight: 800; color: #2C1810; margin: 0; }
        .filter-modal-body { padding: 20px 24px; display: flex; flex-direction: column; gap: 14px; overflow-y: auto; }
        .fm-row-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
        .fm-group { display: flex; flex-direction: column; gap: 6px; }
        .fm-group label { font-size: 0.78rem; font-weight: 700; color: #475569; }
        .fm-group select, .fm-group input, .fm-group textarea {
          padding: 10px 12px; border: 1px solid #E5D8CC; border-radius: 9px;
          font-size: 0.86rem; color: #0F172A; outline: none; font-family: inherit;
        }
        .fm-group textarea:focus, .fm-group input:focus, .fm-group select:focus { border-color: #3D2314; }
        .date-range-row { display: flex; gap: 10px; align-items: center; }
        .filter-modal-footer {
          padding: 14px 24px; border-top: 1px solid #F1F5F9;
          display: flex; gap: 10px; justify-content: flex-end; background: #FAF6F0;
        }
        .btn-limpiar {
          background: #FFFFFF; border: 1px solid #CBD5E1; color: #334155;
          border-radius: 9px; padding: 9px 16px; font-size: 0.84rem; font-weight: 700; cursor: pointer;
        }
        .btn-aplicar {
          background: #3D2314; color: #fff; border: none;
          border-radius: 9px; padding: 9px 20px; font-size: 0.84rem; font-weight: 700; cursor: pointer;
        }

        .detail-header {
          padding: 18px 22px; background: linear-gradient(135deg, #23120B 0%, #4A2518 100%);
          color: #fff; display: flex; justify-content: space-between; align-items: flex-start; gap: 12px;
        }
        .detail-header-left { display: flex; gap: 14px; align-items: flex-start; }
        .detail-action-icon { font-size: 1.9rem; line-height: 1; }
        .detail-header-left h2 { font-size: 0.98rem; font-weight: 700; color: #FFFFFF; margin: 6px 0 0; line-height: 1.35; }

        .detail-tabs {
          display: flex; gap: 4px; padding: 8px 18px 0; background: #FAF6F0;
          border-bottom: 1px solid #E5D8CC; overflow-x: auto;
        }
        .d-tab {
          border: none; background: transparent; color: #6B5B52;
          padding: 9px 14px; font-size: 0.8rem; font-weight: 800; cursor: pointer;
          border-bottom: 3px solid transparent; white-space: nowrap;
        }
        .d-tab.active { color: #2C1810; border-bottom-color: #3D2314; }

        .detail-body { overflow-y: auto; flex: 1; }
        .detail-row {
          display: flex; padding: 11px 22px; border-bottom: 1px solid #F1F5F9;
          align-items: flex-start; gap: 16px;
        }
        .detail-row-label {
          min-width: 165px; font-size: 0.78rem; color: #64748B;
          font-weight: 700; display: flex; align-items: center; gap: 8px;
        }
        .detail-row-value { font-size: 0.85rem; color: #0F172A; font-weight: 600; line-height: 1.45; }

        /* ── Diff Table ── */
        .diff-section { padding: 16px 22px 20px; background: #FAFAF9; }
        .diff-title { font-size: 0.82rem; font-weight: 800; color: #2C1810; margin-bottom: 10px; }
        .diff-table { width: 100%; border-collapse: collapse; background: #fff; border: 1px solid #E5D8CC; border-radius: 10px; overflow: hidden; }
        .diff-table th {
          background: #FAF6F0; padding: 8px 12px; font-size: 0.7rem; font-weight: 800;
          color: #4A2518; text-align: left; border-bottom: 1px solid #E5D8CC;
        }
        .diff-table td { padding: 8px 12px; font-size: 0.8rem; border-bottom: 1px solid #F1F5F9; word-break: break-word; }
        .diff-key { font-family: monospace; font-weight: 700; color: #334155; width: 28%; }
        .diff-old { background: #FEF2F2; color: #991B1B; text-decoration: line-through; }
        .diff-new { background: #ECFDF5; color: #065F46; font-weight: 700; }
        .diff-same { color: #64748B; }

        /* ── Timeline ── */
        .timeline-wrap { padding: 16px 22px; }
        .tl-header-info {
          font-size: 0.8rem; color: #4A2518; background: #FAF6F0;
          padding: 10px 14px; border-radius: 10px; border: 1px solid #E5D8CC; margin-bottom: 14px;
        }
        .tl-list { display: flex; flex-direction: column; gap: 10px; position: relative; }
        .tl-item {
          display: flex; gap: 12px; align-items: flex-start; padding: 10px 12px;
          border: 1px solid #E5D8CC; border-radius: 11px; cursor: pointer; background: #fff;
        }
        .tl-item:hover { background: #FAF6F0; }
        .tl-item.current { border: 2px solid #3D2314; background: #FAF6F0; }
        .tl-dot {
          width: 34px; height: 34px; border-radius: 10px; border: 1px solid;
          display: flex; align-items: center; justify-content: center; flex-shrink: 0;
        }
        .tl-content { flex: 1; min-width: 0; }
        .tl-top { display: flex; justify-content: space-between; gap: 8px; margin-bottom: 3px; }
        .tl-act { font-size: 0.76rem; font-weight: 800; }
        .tl-date { font-size: 0.72rem; color: #64748B; font-weight: 600; }
        .tl-desc { font-size: 0.83rem; color: #0F172A; font-weight: 600; margin-bottom: 3px; }
        .tl-meta { font-size: 0.73rem; color: #64748B; }

        .detail-footer { padding: 13px 22px; border-top: 1px solid #F1F5F9; background: #F8FAFC; }
        .btn-ver-registro {
          width: 100%; display: flex; align-items: center; justify-content: center; gap: 8px;
          border: none; background: #3D2314; color: #FFFFFF;
          border-radius: 10px; padding: 11px; font-size: 0.85rem; font-weight: 700; cursor: pointer;
        }
        .btn-close-sm {
          background: rgba(255,255,255,0.15); border: none; font-size: 1rem; color: #fff;
          cursor: pointer; width: 32px; height: 32px; border-radius: 8px;
          display: flex; align-items: center; justify-content: center; flex-shrink: 0;
        }
        .btn-close-dark {
          background: #F1F5F9; border: none; font-size: 0.95rem; color: #334155;
          cursor: pointer; width: 30px; height: 30px; border-radius: 8px;
        }

        /* ── States ── */
        .state-box {
          display: flex; flex-direction: column; align-items: center; justify-content: center;
          padding: 56px 24px; text-align: center; gap: 12px;
        }
        .spinner {
          width: 34px; height: 34px; border: 3px solid #E5D8CC;
          border-top: 3px solid #3D2314; border-radius: 50%; animation: spin 0.9s linear infinite;
        }
        @keyframes spin { 100% { transform: rotate(360deg); } }
        .btn-retry {
          background: #3D2314; color: #fff; border: none; padding: 9px 18px;
          border-radius: 8px; font-weight: 700; cursor: pointer;
        }

        /* ── Mobile ── */
        .mobile-list { display: none; flex-direction: column; }
        .mobile-card {
          display: flex; align-items: flex-start; gap: 14px;
          padding: 15px; border-bottom: 1px solid #F1F5F9; cursor: pointer; background: #fff;
        }
        .mc-icon {
          width: 40px; height: 40px; border-radius: 11px;
          display: flex; align-items: center; justify-content: center;
          font-size: 1.15rem; flex-shrink: 0;
        }
        .mc-body { flex: 1; min-width: 0; }
        .mc-top { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 4px; }
        .mc-title { font-size: 0.86rem; font-weight: 700; color: #0F172A; }
        .mc-time { font-size: 0.72rem; color: #16A34A; font-weight: 700; flex-shrink: 0; margin-left: 8px; }
        .mc-mid { display: flex; align-items: center; gap: 6px; margin-bottom: 6px; flex-wrap: wrap; }
        .mc-user { font-size: 0.8rem; color: #475569; font-weight: 600; }
        .role-badge { padding: 2px 7px; border-radius: 5px; font-size: 0.67rem; font-weight: 700; }
        .mc-bot { display: flex; align-items: center; justify-content: space-between; }
        .mc-device { font-size: 0.71rem; color: #94A3B8; }

        @media (max-width: 1150px) {
          .kpi-grid { grid-template-columns: repeat(3, 1fr); }
          .analytics-panel { grid-template-columns: 1fr; }
        }
        @media (max-width: 768px) {
          .audit-root { padding: 12px; }
          .kpi-grid { grid-template-columns: repeat(2, 1fr); }
          .filter-inline-row { display: none; }
          .table-card { display: none; }
          .fm-row-2 { grid-template-columns: 1fr; }
          .mobile-list { display: flex; border-radius: 14px; overflow: hidden; border: 1px solid #E5D8CC; }
        }
      `}</style>
    </div>
  );
}
