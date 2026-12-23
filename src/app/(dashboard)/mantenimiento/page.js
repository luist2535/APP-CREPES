'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  Legend,
} from 'recharts';
import { checkClientActionPermission } from '@/lib/permissions-config';

const ESTADOS_META = {
  Pendiente: { label: 'Pendiente', bg: '#FEF3C7', color: '#B45309', border: '#F59E0B' },
  Asignado: { label: 'Asignado', bg: '#F3E8DC', color: '#6B3A2A', border: '#C08B5C' },
  'En proceso': { label: 'En proceso', bg: '#FDE68A', color: '#78350F', border: '#D4A847' },
  'En espera de repuestos': { label: 'En espera de repuestos', bg: '#FFEDD5', color: '#9A3412', border: '#EA580C' },
  Resuelto: { label: 'Resuelto', bg: '#DCFCE7', color: '#15803D', border: '#22C55E' },
  Cerrado: { label: 'Cerrado', bg: '#EFECE8', color: '#57534E', border: '#A8A29E' },
  // Compatibilidad con registros históricos
  Finalizado: { label: 'Resuelto', bg: '#DCFCE7', color: '#15803D', border: '#22C55E' },
  'Por Aprobar': { label: 'Resuelto', bg: '#DCFCE7', color: '#15803D', border: '#22C55E' },
  Cancelado: { label: 'Cerrado', bg: '#EFECE8', color: '#57534E', border: '#A8A29E' },
};

const PRIORIDADES_META = {
  Baja: { bg: '#DCFCE7', color: '#166534' },
  Media: { bg: '#FEF3C7', color: '#92400E' },
  Alta: { bg: '#FFEDD5', color: '#9A3412' },
  Urgente: { bg: '#FEE2E2', color: '#991B1B' },
  Crítica: { bg: '#FEE2E2', color: '#991B1B' },
};

const TIPOS_MANTENIMIENTO = ['Correctivo', 'Preventivo', 'Locativo', 'Instalación', 'Inspección'];
const TIPOS_PROBLEMA_NOVEDAD = [
  'Refrigeración / Cuartos Fríos',
  'Equipos de Cocina',
  'Eléctrico / Iluminación',
  'Plomería / Hidráulico',
  'Aire Acondicionado / Extracción',
  'Locativo / Infraestructura',
  'Sistemas / POS',
  'Otro',
];

function fmtDateTime(dt) {
  if (!dt) return '—';
  return String(dt).replace('T', ' ').slice(0, 16);
}

export default function MantenimientoPage() {
  const [user, setUser] = useState(null);
  const [mounted, setMounted] = useState(false);

  // 7 apartados: 'dashboard' | 'tickets' | 'crear' | 'novedad' | 'mis_tickets' | 'tecnicos' | 'reportes'
  const [activeTab, setActiveTab] = useState('dashboard');

  // Datos principales
  const [tickets, setTickets] = useState([]);
  const [stats, setStats] = useState({});
  const [novedadesSinAsignar, setNovedadesSinAsignar] = useState([]);
  const [actividadReciente, setActividadReciente] = useState([]);
  const [distribucionPdv, setDistribucionPdv] = useState([]);
  const [tecnicos, setTecnicos] = useState([]);
  const [pdvs, setPdvs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [initialized, setInitialized] = useState(false);
  const [toast, setToast] = useState(null);

  // Filtros de Gestión de Tickets
  const [fSearch, setFSearch] = useState('');
  const [fPdv, setFPdv] = useState('');
  const [fTecnico, setFTecnico] = useState('');
  const [fEstado, setFEstado] = useState('');
  const [fPrioridad, setFPrioridad] = useState('');
  const [fTipo, setFTipo] = useState('');
  const [fOrigen, setFOrigen] = useState('');
  const [fDesde, setFDesde] = useState('');
  const [fHasta, setFHasta] = useState('');

  // Formulario 3: Crear Ticket (Administrador)
  const [cPdvId, setCPdvId] = useState('');
  const [cTecnicoId, setCTecnicoId] = useState('');
  const [cTipo, setCTipo] = useState('Correctivo');
  const [cPrioridad, setCPrioridad] = useState('Media');
  const [cFechaProg, setCFechaProg] = useState('');
  const [cDesc, setCDesc] = useState('');
  const [cFiles, setCFiles] = useState([]);
  const [cSaving, setCSaving] = useState(false);

  // Formulario 4: Reportar Novedad (Técnicos) - SOLO 4 CAMPOS
  const [nPdvId, setNPdvId] = useState('');
  const [nTipoProblema, setNTipoProblema] = useState('');
  const [nDesc, setNDesc] = useState('');
  const [nFiles, setNFiles] = useState([]);
  const [nSaving, setNSaving] = useState(false);

  // Modales: Detalle, Asignar/Reasignar, Actualizar Trabajo Técnico
  const [detailModal, setDetailModal] = useState(null); // { ticket, historial }
  const [detailLoading, setDetailLoading] = useState(false);
  const [assignModal, setAssignModal] = useState(null); // ticket object
  const [assignForm, setAssignForm] = useState({ tecnico_id: '', prioridad: 'Media', fecha_programada: '', observaciones_asignacion: '' });
  const [workModal, setWorkModal] = useState(null); // ticket object for technician update
  const [workForm, setWorkForm] = useState({ estado: 'En proceso', observaciones: '', solucion_aplicada: '', files: [] });
  const [modalSaving, setModalSaving] = useState(false);

  // Reportes
  const [repData, setRepData] = useState(null);
  const [repLoading, setRepLoading] = useState(false);
  const [repDesde, setRepDesde] = useState('');
  const [repHasta, setRepHasta] = useState('');
  const [repPdv, setRepPdv] = useState('');
  const [repOrigen, setRepOrigen] = useState('');

  const abortRef = useRef(null);

  const showToast = (type, text) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 4200);
  };

  useEffect(() => {
    setMounted(true);
    try {
      const u = JSON.parse(localStorage.getItem('user') || 'null');
      if (u) {
        setUser(u);
        const r = parseInt(u.rol_id || 0);
        const isJefe = [1, 4, 9].includes(r) || checkClientActionPermission(u, 'mantenimiento', 'gestionar_tablero');
        if (!isJefe) {
          setActiveTab('mis_tickets');
        }
      }
    } catch {}
  }, []);

  const rolInt = parseInt(user?.rol_id || 0);
  const esAdmin =
    [1, 4, 9].includes(rolInt) ||
    (user && checkClientActionPermission(user, 'mantenimiento', 'gestionar_tablero')) ||
    (user && checkClientActionPermission(user, 'mantenimiento', 'asignar_tickets'));

  const loadData = useCallback(async () => {
    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    if (!initialized) setLoading(true);
    try {
      const sp = new URLSearchParams();
      if (fSearch.trim()) sp.set('search', fSearch.trim());
      if (fPdv) sp.set('pdv_id', fPdv);
      if (fTecnico) sp.set('tecnico_id', fTecnico);
      if (fEstado) sp.set('estado', fEstado);
      if (fPrioridad) sp.set('prioridad', fPrioridad);
      if (fTipo) sp.set('tipo', fTipo);
      if (fOrigen) sp.set('origen', fOrigen);
      if (fDesde) sp.set('fecha_desde', fDesde);
      if (fHasta) sp.set('fecha_hasta', fHasta);

      const res = await fetch(`/api/mantenimientos?${sp.toString()}`, { signal: controller.signal });
      if (!res.ok) return;
      const data = await res.json();
      if (controller.signal.aborted) return;

      setTickets(data.mantenimientos || []);
      setStats(data.stats || {});
      setNovedadesSinAsignar(data.novedadesSinAsignar || []);
      setActividadReciente(data.actividadReciente || []);
      setDistribucionPdv(data.distribucionPdv || []);
      setTecnicos(data.tecnicos || []);
      setPdvs(data.pdvs || []);
      setInitialized(true);
    } catch (e) {
      if (e?.name === 'AbortError') return;
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [fSearch, fPdv, fTecnico, fEstado, fPrioridad, fTipo, fOrigen, fDesde, fHasta, initialized]);

  useEffect(() => {
    const t = setTimeout(() => loadData(), initialized ? 200 : 0);
    return () => clearTimeout(t);
  }, [loadData, initialized]);

  const loadReportes = useCallback(async () => {
    setRepLoading(true);
    try {
      const sp = new URLSearchParams();
      if (repDesde) sp.set('fecha_desde', repDesde);
      if (repHasta) sp.set('fecha_hasta', repHasta);
      if (repPdv) sp.set('pdv_id', repPdv);
      if (repOrigen) sp.set('origen', repOrigen);
      const res = await fetch(`/api/mantenimientos/reportes?${sp.toString()}`);
      if (res.ok) setRepData(await res.json());
    } finally {
      setRepLoading(false);
    }
  }, [repDesde, repHasta, repPdv, repOrigen]);

  useEffect(() => {
    if (activeTab === 'reportes') loadReportes();
  }, [activeTab, loadReportes]);

  const openTicketDetail = async (ticketId) => {
    setDetailLoading(true);
    setDetailModal({ ticket: null, historial: [] });
    try {
      const res = await fetch(`/api/mantenimientos/${ticketId}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo cargar el ticket');
      setDetailModal({ ticket: data.mantenimiento, historial: data.historial || [] });
    } catch (err) {
      setDetailModal(null);
      showToast('error', err.message);
    } finally {
      setDetailLoading(false);
    }
  };

  // Crear Ticket (Administrador)
  const handleCreateAdminTicket = async (e) => {
    e.preventDefault();
    if (!cPdvId || !cDesc.trim()) {
      showToast('error', 'Selecciona el establecimiento e ingresa la descripción.');
      return;
    }
    setCSaving(true);
    try {
      const fd = new FormData();
      fd.append('origen', 'admin');
      fd.append('pdv_id', cPdvId);
      if (cTecnicoId) fd.append('tecnico_id', cTecnicoId);
      fd.append('tipo_mantenimiento', cTipo);
      fd.append('prioridad', cPrioridad);
      if (cFechaProg) fd.append('fecha_programada', cFechaProg);
      fd.append('descripcion', cDesc.trim());
      for (const f of cFiles) fd.append('evidencias', f);

      const res = await fetch('/api/mantenimientos', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error creando ticket');

      showToast('success', data.message || 'Ticket creado exitosamente');
      setCPdvId('');
      setCTecnicoId('');
      setCTipo('Correctivo');
      setCPrioridad('Media');
      setCFechaProg('');
      setCDesc('');
      setCFiles([]);
      await loadData();
      setActiveTab('tickets');
    } catch (err) {
      showToast('error', err.message);
    } finally {
      setCSaving(false);
    }
  };

  // Reportar Novedad (Técnicos)
  const handleReportNovedad = async (e) => {
    e.preventDefault();
    if (!nPdvId || !nTipoProblema || !nDesc.trim()) {
      showToast('error', 'Completa el establecimiento, el tipo de problema y la descripción.');
      return;
    }
    setNSaving(true);
    try {
      const fd = new FormData();
      fd.append('origen', 'novedad');
      fd.append('pdv_id', nPdvId);
      fd.append('tipo_problema', nTipoProblema);
      fd.append('descripcion', nDesc.trim());
      for (const f of nFiles) fd.append('evidencias', f);

      const res = await fetch('/api/mantenimientos', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error reportando novedad');

      showToast('success', data.message || 'Novedad reportada correctamente');
      setNPdvId('');
      setNTipoProblema('');
      setNDesc('');
      setNFiles([]);
      await loadData();
      setActiveTab(esAdmin ? 'dashboard' : 'mis_tickets');
    } catch (err) {
      showToast('error', err.message);
    } finally {
      setNSaving(false);
    }
  };

  // Asignar / Reasignar Técnico
  const handleAssignSubmit = async (e) => {
    e.preventDefault();
    if (!assignModal || !assignForm.tecnico_id) {
      showToast('error', 'Selecciona un técnico responsable.');
      return;
    }
    setModalSaving(true);
    try {
      const res = await fetch(`/api/mantenimientos/${assignModal.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accion: assignModal.tecnico_id ? 'reasignar' : 'asignar',
          ...assignForm,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error asignando ticket');
      showToast('success', data.message);
      setAssignModal(null);
      await loadData();
      if (detailModal?.ticket?.id === assignModal.id) openTicketDetail(assignModal.id);
    } catch (err) {
      showToast('error', err.message);
    } finally {
      setModalSaving(false);
    }
  };

  // Actualizar Trabajo / Estado (Técnico o Admin)
  const handleWorkSubmit = async (e) => {
    e.preventDefault();
    if (!workModal) return;
    if (workForm.estado === 'Resuelto' && !workForm.solucion_aplicada.trim()) {
      showToast('error', 'Describe la solución aplicada para marcar como Resuelto.');
      return;
    }
    setModalSaving(true);
    try {
      const fd = new FormData();
      fd.append('accion', 'cambiar_estado');
      fd.append('estado', workForm.estado);
      if (workForm.observaciones.trim()) fd.append('observaciones', workForm.observaciones.trim());
      if (workForm.solucion_aplicada.trim()) fd.append('solucion_aplicada', workForm.solucion_aplicada.trim());
      for (const f of workForm.files) fd.append('evidencias_cierre', f);

      const res = await fetch(`/api/mantenimientos/${workModal.id}`, { method: 'PATCH', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error actualizando estado');

      showToast('success', data.message);
      setWorkModal(null);
      await loadData();
      if (detailModal?.ticket?.id === workModal.id) openTicketDetail(workModal.id);
    } catch (err) {
      showToast('error', err.message);
    } finally {
      setModalSaving(false);
    }
  };

  const quickStartTicket = async (t) => {
    try {
      const res = await fetch(`/api/mantenimientos/${t.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accion: 'cambiar_estado', estado: 'En proceso', observaciones: 'Trabajo iniciado por el técnico.' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error al iniciar');
      showToast('success', data.message);
      await loadData();
    } catch (err) {
      showToast('error', err.message);
    }
  };

  const quickCloseTicket = async (t) => {
    try {
      const res = await fetch(`/api/mantenimientos/${t.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accion: 'cambiar_estado', estado: 'Cerrado', observaciones: 'Cierre verificado por administración.' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error al cerrar');
      showToast('success', data.message);
      await loadData();
      if (detailModal?.ticket?.id === t.id) openTicketDetail(t.id);
    } catch (err) {
      showToast('error', err.message);
    }
  };

  const handleExportExcel = async () => {
    const rows = repData?.detalleExport || tickets;
    if (!rows.length) return;
    const XLSX = await import('xlsx');
    const formatted = rows.map((t) => ({
      'Ticket': t.id,
      'Origen': t.origen === 'novedad' ? 'Novedad Técnico' : 'Administración',
      'Establecimiento': t.establecimiento || t.pdv_nombre || '—',
      'Tipo Mantenimiento': t.tipo_mantenimiento,
      'Tipo Problema': t.tipo_problema || '—',
      'Prioridad': t.prioridad,
      'Estado': ESTADOS_META[t.estado]?.label || t.estado,
      'Técnico Asignado': t.tecnico || t.tecnico_nombre || 'Sin asignar',
      'Reportado Por': t.reportado_por || t.usuario_registro_nombre || '—',
      'Descripción': t.descripcion,
      'Solución Aplicada': t.solucion_aplicada || '',
      'Fecha Creación': fmtDateTime(t.fecha_registro),
      'Fecha Programada': t.fecha_programada || '',
      'Fecha Finalización': fmtDateTime(t.fecha_real_finalizacion),
    }));
    const ws = XLSX.utils.json_to_sheet(formatted);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Mantenimiento_Crepes');
    XLSX.writeFile(wb, `Reporte_Mantenimiento_Crepes_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const misAsignados = tickets.filter((t) => t.tecnico_id === user?.id);
  const misNovedades = tickets.filter((t) => t.user_id_registro === user?.id && t.origen === 'novedad');

  const navTabs = esAdmin
    ? [
        { id: 'dashboard', label: '📊 Dashboard' },
        { id: 'tickets', label: `📋 Gestión de Tickets (${stats.total || 0})` },
        { id: 'crear', label: '➕ Crear Ticket' },
        { id: 'novedad', label: '⚠️ Reportar Novedad' },
        { id: 'mis_tickets', label: `🛠️ Mis Tickets (${misAsignados.length})` },
        { id: 'tecnicos', label: '👷 Asignación de Técnicos' },
        { id: 'reportes', label: '📈 Indicadores y Reportes' },
      ]
    : [
        { id: 'mis_tickets', label: `🛠️ Mis Tickets (${misAsignados.length})` },
        { id: 'novedad', label: '⚠️ Reportar Novedad' },
        { id: 'dashboard', label: '📊 Mi Resumen' },
        { id: 'reportes', label: '📈 Mi Historial e Indicadores' },
      ];

  const clearFilters = () => {
    setFSearch('');
    setFPdv('');
    setFTecnico('');
    setFEstado('');
    setFPrioridad('');
    setFTipo('');
    setFOrigen('');
    setFDesde('');
    setFHasta('');
  };

  const parseEvidencias = (evStr) => {
    if (!evStr) return [];
    try {
      const arr = JSON.parse(evStr);
      return Array.isArray(arr) ? arr : [];
    } catch {
      return [];
    }
  };

  return (
    <div className="cw-mant">
      {toast && (
        <div className={`cw-toast ${toast.type === 'error' ? 'err' : 'ok'}`}>
          {toast.type === 'error' ? '⚠️ ' : '✅ '}
          {toast.text}
        </div>
      )}

      {/* HEADER EMPRESARIAL CREPES & WAFFLES */}
      <header className="cw-hero">
        <div className="cw-hero-left">
          <div className="cw-badge">CREPES &amp; WAFFLES · GESTIÓN TÉCNICA Y MANTENIMIENTO</div>
          <h1>🛠️ Gestión de Mantenimiento</h1>
          <p>Controla los tickets, reportes de novedades en campo y mantiene cada establecimiento en óptimas condiciones.</p>
        </div>
        <div className="cw-hero-meta">
          <span>👤 {user?.nombre || 'Equipo'}</span>
          <small>{esAdmin ? 'Administración / Jefatura' : 'Técnico / Operación'}</small>
        </div>
      </header>

      {/* NAVEGACIÓN DE LOS 7 APARTADOS */}
      <nav className="cw-tabs" aria-label="Secciones de mantenimiento">
        {navTabs.map((t) => (
          <button
            key={t.id}
            type="button"
            className={`cw-tab ${activeTab === t.id ? 'active' : ''}`}
            onClick={() => setActiveTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </nav>

      {/* =====================================================================
          1. DASHBOARD PRINCIPAL
      ===================================================================== */}
      {activeTab === 'dashboard' && (
        <div className="cw-stack">
          {/* Accesos rápidos estilo Crepes & Waffles */}
          <div className="cw-quick-banners">
            {esAdmin && (
              <button type="button" className="cw-qbanner" onClick={() => setActiveTab('crear')}>
                <div className="cw-qb-icon">➕</div>
                <div className="cw-qb-text">
                  <strong>Crear Ticket</strong>
                  <span>Asigna un técnico, establecimiento y prioridad para el mantenimiento.</span>
                </div>
                <span className="cw-qb-arrow">›</span>
              </button>
            )}
            <button type="button" className="cw-qbanner warm" onClick={() => setActiveTab('novedad')}>
              <div className="cw-qb-icon">⚠️</div>
              <div className="cw-qb-text">
                <strong>Reportar Novedad</strong>
                <span>Informa un problema encontrado directamente en el establecimiento.</span>
              </div>
              <span className="cw-qb-arrow">›</span>
            </button>
          </div>

          {/* 6 Tarjetas KPI */}
          <div className="cw-kpi-grid">
            <div className="cw-kpi" onClick={() => { clearFilters(); if (esAdmin) setActiveTab('tickets'); }}>
              <span className="cw-kpi-lbl">🎫 Total de Tickets</span>
              <strong className="cw-kpi-val">{stats.total || 0}</strong>
              <span className="cw-kpi-sub">Histórico registrado</span>
            </div>
            <div className="cw-kpi warn" onClick={() => { clearFilters(); setFEstado('Pendiente'); if (esAdmin) setActiveTab('tickets'); }}>
              <span className="cw-kpi-lbl">⏳ Pendientes</span>
              <strong className="cw-kpi-val" style={{ color: '#B45309' }}>{stats.pendientes || 0}</strong>
              <span className="cw-kpi-sub">Por asignar o iniciar</span>
            </div>
            <div className="cw-kpi" onClick={() => { clearFilters(); setFEstado('Asignado'); if (esAdmin) setActiveTab('tickets'); }}>
              <span className="cw-kpi-lbl">👷 Asignados</span>
              <strong className="cw-kpi-val" style={{ color: '#6B3A2A' }}>{stats.asignados || 0}</strong>
              <span className="cw-kpi-sub">Con técnico responsable</span>
            </div>
            <div className="cw-kpi" onClick={() => { clearFilters(); setFEstado('En proceso'); if (esAdmin) setActiveTab('tickets'); }}>
              <span className="cw-kpi-lbl">⚙️ En Proceso</span>
              <strong className="cw-kpi-val" style={{ color: '#92400E' }}>{(stats.en_proceso || 0) + (stats.en_espera_repuestos || 0)}</strong>
              <span className="cw-kpi-sub">{stats.en_espera_repuestos || 0} en espera de repuestos</span>
            </div>
            <div className="cw-kpi ok" onClick={() => { clearFilters(); setFEstado('Resuelto'); if (esAdmin) setActiveTab('tickets'); }}>
              <span className="cw-kpi-lbl">✅ Resueltos</span>
              <strong className="cw-kpi-val" style={{ color: '#15803D' }}>{(stats.resueltos || 0) + (stats.cerrados || 0)}</strong>
              <span className="cw-kpi-sub">{stats.cerrados || 0} cerrados</span>
            </div>
            <div className="cw-kpi danger">
              <span className="cw-kpi-lbl">🚨 Vencidos</span>
              <strong className="cw-kpi-val" style={{ color: '#991B1B' }}>{stats.vencidos || 0}</strong>
              <span className="cw-kpi-sub">Fecha programada superada</span>
            </div>
          </div>

          {/* Novedades sin asignar (Solo Admin) */}
          {esAdmin && (
            <section className="cw-card">
              <div className="cw-card-head">
                <div>
                  <h2>⚠️ Reportes de Novedades sin Asignar ({novedadesSinAsignar.length})</h2>
                  <p>Novedades reportadas en campo por los técnicos pendientes de revisión y asignación.</p>
                </div>
              </div>
              <div className="cw-card-body">
                {novedadesSinAsignar.length === 0 ? (
                  <div className="cw-empty">🎉 No hay novedades pendientes por asignar en este momento.</div>
                ) : (
                  <div className="cw-nov-grid">
                    {novedadesSinAsignar.map((nv) => (
                      <div key={nv.id} className="cw-nov-card">
                        <div className="cw-nov-top">
                          <strong>{nv.id}</strong>
                          <span className="cw-pill" style={{ background: '#FEF3C7', color: '#B45309' }}>Novedad Técnica</span>
                        </div>
                        <div className="cw-nov-pdv">📍 {nv.pdv_nombre || 'Sin establecimiento'}</div>
                        <div className="cw-nov-prob">🔧 {nv.tipo_problema || nv.tipo_mantenimiento}</div>
                        <p className="cw-nov-desc">{nv.descripcion}</p>
                        <div className="cw-nov-meta">
                          <span>👤 {nv.usuario_registro_nombre}</span>
                          <span>🕒 {fmtDateTime(nv.fecha_registro)}</span>
                        </div>
                        <div className="cw-nov-actions">
                          <button type="button" className="cw-btn-xs" onClick={() => openTicketDetail(nv.id)}>👁️ Ver detalle</button>
                          <button
                            type="button"
                            className="cw-btn-xs primary"
                            onClick={() => {
                              setAssignModal(nv);
                              setAssignForm({
                                tecnico_id: '',
                                prioridad: nv.prioridad || 'Media',
                                fecha_programada: '',
                                observaciones_asignacion: '',
                              });
                            }}
                          >
                            👷 Asignar Técnico
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          )}

          {/* Grid inferior: Tickets Recientes + Carga de Técnicos + Distribución PDV + Actividad Reciente */}
          <div className="cw-dash-grid">
            <section className="cw-card">
              <div className="cw-card-head">
                <div>
                  <h2>🕒 Tickets Recientes</h2>
                  <p>Últimos movimientos registrados en la base de datos.</p>
                </div>
                {esAdmin && (
                  <button type="button" className="cw-btn-xs" onClick={() => setActiveTab('tickets')}>Ver todos →</button>
                )}
              </div>
              <div className="cw-card-body">
                {tickets.length === 0 ? (
                  <div className="cw-empty">No hay tickets registrados.</div>
                ) : (
                  <div className="cw-list">
                    {tickets.slice(0, 6).map((t) => {
                      const st = ESTADOS_META[t.estado] || ESTADOS_META.Pendiente;
                      return (
                        <div key={t.id} className="cw-list-row" onClick={() => openTicketDetail(t.id)}>
                          <div>
                            <div className="cw-row-title">
                              <strong>{t.id}</strong> · {t.pdv_nombre || 'Sin punto'}
                              {t.origen === 'novedad' && <span className="cw-tag-nov">Novedad</span>}
                            </div>
                            <div className="cw-row-sub">{t.descripcion}</div>
                          </div>
                          <span className="cw-pill" style={{ background: st.bg, color: st.color }}>{st.label}</span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>

            {esAdmin && (
              <section className="cw-card">
                <div className="cw-card-head">
                  <div>
                    <h2>👷 Técnicos con Trabajos Pendientes</h2>
                    <p>Carga operativa activa por técnico.</p>
                  </div>
                  <button type="button" className="cw-btn-xs" onClick={() => setActiveTab('tecnicos')}>Administrar →</button>
                </div>
                <div className="cw-card-body">
                  <div className="cw-list">
                    {tecnicos
                      .slice()
                      .sort((a, b) => (b.pendientes + b.en_proceso) - (a.pendientes + a.en_proceso))
                      .slice(0, 6)
                      .map((tec) => {
                        const activos = (tec.pendientes || 0) + (tec.en_proceso || 0) + (tec.en_espera_repuestos || 0);
                        return (
                          <div key={tec.id} className="cw-list-row">
                            <div>
                              <div className="cw-row-title"><strong>{tec.nombre}</strong></div>
                              <div className="cw-row-sub">{tec.rol_nombre} · {tec.resueltos || 0} resuelto(s)</div>
                            </div>
                            <span className="cw-pill" style={{ background: activos > 0 ? '#FEF3C7' : '#EFECE8', color: activos > 0 ? '#92400E' : '#57534E' }}>
                              {activos} activo(s)
                            </span>
                          </div>
                        );
                      })}
                  </div>
                </div>
              </section>
            )}

            {esAdmin && (
              <section className="cw-card">
                <div className="cw-card-head">
                  <div>
                    <h2>📍 Distribución por Establecimiento</h2>
                    <p>Puntos con mayor volumen de tickets.</p>
                  </div>
                </div>
                <div className="cw-card-body">
                  {distribucionPdv.length === 0 ? (
                    <div className="cw-empty">Sin datos por establecimiento.</div>
                  ) : (
                    <div className="cw-list">
                      {distribucionPdv.slice(0, 6).map((d) => (
                        <div key={d.pdv_nombre} className="cw-list-row">
                          <div>
                            <div className="cw-row-title"><strong>{d.pdv_nombre}</strong></div>
                            <div className="cw-row-sub">{d.abiertos || 0} abierto(s) actualmente</div>
                          </div>
                          <span className="cw-pill" style={{ background: '#F3E8DC', color: '#3D1F14' }}>{d.total} ticket(s)</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </section>
            )}

            <section className="cw-card">
              <div className="cw-card-head">
                <div>
                  <h2>📜 Actividad Reciente</h2>
                  <p>Historial de cambios de estado, asignaciones y reportes.</p>
                </div>
              </div>
              <div className="cw-card-body">
                {actividadReciente.length === 0 ? (
                  <div className="cw-empty">Sin actividad reciente.</div>
                ) : (
                  <div className="cw-list">
                    {actividadReciente.slice(0, 6).map((a) => (
                      <div key={a.id} className="cw-list-row" onClick={() => openTicketDetail(a.mantenimiento_id)}>
                        <div>
                          <div className="cw-row-title">
                            <strong>{a.mantenimiento_id}</strong> · {a.accion}
                          </div>
                          <div className="cw-row-sub">
                            {a.user_nombre || 'Sistema'} {a.estado_nuevo ? `→ ${a.estado_nuevo}` : ''} · {fmtDateTime(a.created_at)}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </div>
        </div>
      )}

      {/* =====================================================================
          2. GESTIÓN Y SEGUIMIENTO DE TICKETS
      ===================================================================== */}
      {activeTab === 'tickets' && esAdmin && (
        <section className="cw-card">
          <div className="cw-card-head">
            <div>
              <h2>📋 Gestión y Seguimiento de Tickets</h2>
              <p>Consulta, filtra, asigna y realiza seguimiento completo a todos los tickets y novedades.</p>
            </div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button type="button" className="cw-btn sec" onClick={clearFilters}>✖ Limpiar</button>
              <button type="button" className="cw-btn primary" onClick={() => setActiveTab('crear')}>➕ Crear Ticket</button>
            </div>
          </div>

          <div className="cw-card-body">
            {/* Barra de búsqueda + filtros */}
            <div className="cw-filters">
              <input
                type="search"
                className="cw-search-main"
                placeholder="🔎 Buscar por número de ticket (MT-1015), establecimiento o descripción..."
                value={fSearch}
                onChange={(e) => setFSearch(e.target.value)}
              />
              <div className="cw-filters-grid">
                <select value={fPdv} onChange={(e) => setFPdv(e.target.value)}>
                  <option value="">Todos los establecimientos</option>
                  {pdvs.map((p) => (
                    <option key={p.id} value={p.id}>{p.nombre}</option>
                  ))}
                </select>
                <select value={fTecnico} onChange={(e) => setFTecnico(e.target.value)}>
                  <option value="">Todos los técnicos</option>
                  {tecnicos.map((t) => (
                    <option key={t.id} value={t.id}>{t.nombre}</option>
                  ))}
                </select>
                <select value={fEstado} onChange={(e) => setFEstado(e.target.value)}>
                  <option value="">Todos los estados</option>
                  <option value="Pendiente">Pendiente</option>
                  <option value="Asignado">Asignado</option>
                  <option value="En proceso">En proceso</option>
                  <option value="En espera de repuestos">En espera de repuestos</option>
                  <option value="Resuelto">Resuelto</option>
                  <option value="Cerrado">Cerrado</option>
                </select>
                <select value={fPrioridad} onChange={(e) => setFPrioridad(e.target.value)}>
                  <option value="">Todas las prioridades</option>
                  <option value="Baja">Baja</option>
                  <option value="Media">Media</option>
                  <option value="Alta">Alta</option>
                  <option value="Urgente">Urgente</option>
                </select>
                <select value={fTipo} onChange={(e) => setFTipo(e.target.value)}>
                  <option value="">Todos los tipos</option>
                  {TIPOS_MANTENIMIENTO.map((tp) => (
                    <option key={tp} value={tp}>{tp}</option>
                  ))}
                </select>
                <select value={fOrigen} onChange={(e) => setFOrigen(e.target.value)}>
                  <option value="">Todo origen (Admin + Novedades)</option>
                  <option value="admin">Creado por Administración</option>
                  <option value="novedad">Reportado como Novedad</option>
                </select>
                <input type="date" value={fDesde} onChange={(e) => setFDesde(e.target.value)} title="Fecha desde" />
                <input type="date" value={fHasta} onChange={(e) => setFHasta(e.target.value)} title="Fecha hasta" />
              </div>
            </div>

            {!initialized && loading ? (
              <div className="cw-empty">Cargando tickets de mantenimiento...</div>
            ) : tickets.length === 0 ? (
              <div className="cw-empty">No se encontraron tickets con esos filtros.</div>
            ) : (
              <div className="cw-table-wrap">
                <table className="cw-table">
                  <thead>
                    <tr>
                      <th># Ticket</th>
                      <th>Establecimiento</th>
                      <th>Descripción del Problema</th>
                      <th>Tipo</th>
                      <th>Prioridad</th>
                      <th>Técnico Asignado</th>
                      <th>Fecha Creación</th>
                      <th>Estado</th>
                      <th style={{ textAlign: 'center' }}>Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tickets.map((t) => {
                      const st = ESTADOS_META[t.estado] || ESTADOS_META.Pendiente;
                      const pr = PRIORIDADES_META[t.prioridad] || PRIORIDADES_META.Media;
                      return (
                        <tr key={t.id}>
                          <td style={{ whiteSpace: 'nowrap' }}>
                            <strong className="cw-link" onClick={() => openTicketDetail(t.id)}>{t.id}</strong>
                            {t.origen === 'novedad' && <div className="cw-tag-nov">Novedad</div>}
                          </td>
                          <td>{t.pdv_nombre || '—'}</td>
                          <td style={{ maxWidth: '240px' }}>
                            <div className="cw-ellipsis" title={t.descripcion}>{t.descripcion}</div>
                            {t.tipo_problema && <div className="cw-sub">{t.tipo_problema}</div>}
                          </td>
                          <td>{t.tipo_mantenimiento}</td>
                          <td>
                            <span className="cw-pill" style={{ background: pr.bg, color: pr.color }}>{t.prioridad}</span>
                          </td>
                          <td>{t.tecnico_nombre || <span className="cw-sub">Sin asignar</span>}</td>
                          <td style={{ whiteSpace: 'nowrap' }}>{fmtDateTime(t.fecha_registro)}</td>
                          <td>
                            <span className="cw-pill" style={{ background: st.bg, color: st.color }}>{st.label}</span>
                          </td>
                          <td>
                            <div className="cw-actions">
                              <button type="button" className="cw-btn-xs" title="Ver detalle e historial" onClick={() => openTicketDetail(t.id)}>👁️</button>
                              <button
                                type="button"
                                className="cw-btn-xs"
                                title={t.tecnico_id ? 'Reasignar técnico' : 'Asignar técnico'}
                                onClick={() => {
                                  setAssignModal(t);
                                  setAssignForm({
                                    tecnico_id: t.tecnico_id ? String(t.tecnico_id) : '',
                                    prioridad: t.prioridad || 'Media',
                                    fecha_programada: t.fecha_programada || '',
                                    observaciones_asignacion: t.observaciones_asignacion || '',
                                  });
                                }}
                              >
                                👷
                              </button>
                              <button
                                type="button"
                                className="cw-btn-xs"
                                title="Actualizar estado"
                                onClick={() => {
                                  setWorkModal(t);
                                  setWorkForm({
                                    estado: ESTADOS_META[t.estado]?.label === 'Resuelto' ? 'Cerrado' : (t.estado === 'Pendiente' || t.estado === 'Asignado' ? 'En proceso' : t.estado),
                                    observaciones: '',
                                    solucion_aplicada: t.solucion_aplicada || '',
                                    files: [],
                                  });
                                }}
                              >
                                🔄
                              </button>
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
          3. CREAR TICKET – ADMINISTRADOR
      ===================================================================== */}
      {activeTab === 'crear' && esAdmin && (
        <section className="cw-card cw-form-card">
          <div className="cw-card-head">
            <div>
              <h2>➕ Crear Ticket de Mantenimiento (Administración)</h2>
              <p>Registra una orden de mantenimiento y asígnala directamente a un técnico. Fecha, hora y consecutivo se generan automáticamente.</p>
            </div>
          </div>
          <form className="cw-card-body cw-form" onSubmit={handleCreateAdminTicket}>
            <div className="cw-form-grid">
              <div className="cw-field">
                <label>Punto o Establecimiento *</label>
                <select value={cPdvId} onChange={(e) => setCPdvId(e.target.value)} required>
                  <option value="">Selecciona el establecimiento...</option>
                  {pdvs.map((p) => (
                    <option key={p.id} value={p.id}>{p.nombre} {p.ciudad_nombre ? `(${p.ciudad_nombre})` : ''}</option>
                  ))}
                </select>
              </div>
              <div className="cw-field">
                <label>Técnico Asignado (Opcional)</label>
                <select value={cTecnicoId} onChange={(e) => setCTecnicoId(e.target.value)}>
                  <option value="">Dejar pendiente sin asignar</option>
                  {tecnicos.map((t) => (
                    <option key={t.id} value={t.id}>{t.nombre} ({t.rol_nombre})</option>
                  ))}
                </select>
              </div>
              <div className="cw-field">
                <label>Tipo de Mantenimiento *</label>
                <select value={cTipo} onChange={(e) => setCTipo(e.target.value)} required>
                  {TIPOS_MANTENIMIENTO.map((tp) => (
                    <option key={tp} value={tp}>{tp}</option>
                  ))}
                </select>
              </div>
              <div className="cw-field">
                <label>Prioridad *</label>
                <select value={cPrioridad} onChange={(e) => setCPrioridad(e.target.value)} required>
                  <option value="Baja">Baja</option>
                  <option value="Media">Media</option>
                  <option value="Alta">Alta</option>
                  <option value="Urgente">Urgente</option>
                </select>
              </div>
              <div className="cw-field">
                <label>Fecha Programada (Opcional)</label>
                <input type="date" value={cFechaProg} onChange={(e) => setCFechaProg(e.target.value)} />
              </div>
              <div className="cw-field">
                <label>Fotografías / Evidencias (Opcional)</label>
                <input type="file" accept="image/*" multiple onChange={(e) => setCFiles(Array.from(e.target.files || []))} />
              </div>
            </div>
            <div className="cw-field" style={{ marginTop: '12px' }}>
              <label>Descripción Detallada del Trabajo Solicitado *</label>
              <textarea
                rows={4}
                required
                placeholder="Describe detalladamente la falla o el mantenimiento requerido..."
                value={cDesc}
                onChange={(e) => setCDesc(e.target.value)}
              />
            </div>
            <div className="cw-form-actions">
              <button type="button" className="cw-btn sec" onClick={() => setActiveTab('dashboard')}>Cancelar</button>
              <button type="submit" className="cw-btn primary" disabled={cSaving}>
                {cSaving ? 'Guardando...' : '💾 Crear y Guardar Ticket'}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* =====================================================================
          4. REPORTAR NOVEDAD – TÉCNICOS (SIN FECHA, SIN HORA, SIN TÉCNICO)
      ===================================================================== */}
      {activeTab === 'novedad' && (
        <section className="cw-card cw-form-card">
          <div className="cw-card-head">
            <div>
              <h2>⚠️ Reportar Novedad en Establecimiento</h2>
              <p>Informa cualquier falla o daño encontrado durante tu visita. Tu usuario, la fecha/hora (Bogotá) y el número de ticket se registran automáticamente.</p>
            </div>
          </div>
          <form className="cw-card-body cw-form" onSubmit={handleReportNovedad}>
            <div className="cw-form-grid">
              <div className="cw-field">
                <label>Punto o Establecimiento donde encontró el problema *</label>
                <select value={nPdvId} onChange={(e) => setNPdvId(e.target.value)} required>
                  <option value="">Selecciona el establecimiento...</option>
                  {pdvs.map((p) => (
                    <option key={p.id} value={p.id}>{p.nombre} {p.ciudad_nombre ? `(${p.ciudad_nombre})` : ''}</option>
                  ))}
                </select>
              </div>
              <div className="cw-field">
                <label>Tipo de Problema *</label>
                <select value={nTipoProblema} onChange={(e) => setNTipoProblema(e.target.value)} required>
                  <option value="">Selecciona el tipo de problema...</option>
                  {TIPOS_PROBLEMA_NOVEDAD.map((tp) => (
                    <option key={tp} value={tp}>{tp}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="cw-field" style={{ marginTop: '12px' }}>
              <label>Descripción Detallada de la Novedad *</label>
              <textarea
                rows={4}
                required
                placeholder="Explica qué daño o anomalía encontraste en el establecimiento..."
                value={nDesc}
                onChange={(e) => setNDesc(e.target.value)}
              />
            </div>
            <div className="cw-field" style={{ marginTop: '12px' }}>
              <label>Fotografías o Evidencias (Opcional)</label>
              <input type="file" accept="image/*" multiple onChange={(e) => setNFiles(Array.from(e.target.files || []))} />
            </div>
            <div className="cw-form-actions">
              <button type="submit" className="cw-btn primary" disabled={nSaving}>
                {nSaving ? 'Enviando reporte...' : '📤 Enviar Reporte de Novedad'}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* =====================================================================
          5. MIS TICKETS (TRABAJOS ASIGNADOS AL TÉCNICO)
      ===================================================================== */}
      {activeTab === 'mis_tickets' && (
        <div className="cw-stack">
          <section className="cw-card">
            <div className="cw-card-head">
              <div>
                <h2>🛠️ Mis Tickets Asignados ({misAsignados.length})</h2>
                <p>Consulta tus trabajos asignados, inicia la ejecución, registra observaciones, fotos del trabajo terminado y marca como resuelto.</p>
              </div>
              <button type="button" className="cw-btn primary" onClick={() => setActiveTab('novedad')}>⚠️ Reportar Novedad</button>
            </div>
            <div className="cw-card-body">
              {misAsignados.length === 0 ? (
                <div className="cw-empty">No tienes tickets asignados actualmente.</div>
              ) : (
                <div className="cw-nov-grid">
                  {misAsignados.map((t) => {
                    const st = ESTADOS_META[t.estado] || ESTADOS_META.Asignado;
                    const pr = PRIORIDADES_META[t.prioridad] || PRIORIDADES_META.Media;
                    const isClosed = ['Resuelto', 'Cerrado', 'Finalizado', 'Cancelado'].includes(t.estado);
                    return (
                      <div key={t.id} className="cw-nov-card">
                        <div className="cw-nov-top">
                          <strong className="cw-link" onClick={() => openTicketDetail(t.id)}>{t.id}</strong>
                          <div style={{ display: 'flex', gap: '6px' }}>
                            <span className="cw-pill" style={{ background: pr.bg, color: pr.color }}>{t.prioridad}</span>
                            <span className="cw-pill" style={{ background: st.bg, color: st.color }}>{st.label}</span>
                          </div>
                        </div>
                        <div className="cw-nov-pdv">📍 {t.pdv_nombre || 'Sin establecimiento'}</div>
                        <div className="cw-nov-prob">🔧 {t.tipo_mantenimiento} {t.fecha_programada ? `· Prog: ${t.fecha_programada}` : ''}</div>
                        <p className="cw-nov-desc">{t.descripcion}</p>
                        {t.observaciones_asignacion && (
                          <div className="cw-sub" style={{ marginBottom: '6px' }}>📌 Indicaciones: {t.observaciones_asignacion}</div>
                        )}
                        <div className="cw-nov-actions">
                          <button type="button" className="cw-btn-xs" onClick={() => openTicketDetail(t.id)}>👁️ Ver / Historial</button>
                          {t.estado === 'Asignado' && (
                            <button type="button" className="cw-btn-xs primary" onClick={() => quickStartTicket(t)}>▶️ Iniciar Trabajo</button>
                          )}
                          {!isClosed && (
                            <button
                              type="button"
                              className="cw-btn-xs ok"
                              onClick={() => {
                                setWorkModal(t);
                                setWorkForm({
                                  estado: t.estado === 'Asignado' ? 'En proceso' : t.estado,
                                  observaciones: '',
                                  solucion_aplicada: t.solucion_aplicada || '',
                                  files: [],
                                });
                              }}
                            >
                              ✏️ Actualizar / Resolver
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          <section className="cw-card">
            <div className="cw-card-head">
              <div>
                <h2>⚠️ Novedades Reportadas por Mí ({misNovedades.length})</h2>
                <p>Seguimiento de las novedades que has reportado en los establecimientos.</p>
              </div>
            </div>
            <div className="cw-card-body">
              {misNovedades.length === 0 ? (
                <div className="cw-empty">Aún no has reportado novedades.</div>
              ) : (
                <div className="cw-list">
                  {misNovedades.map((nv) => {
                    const st = ESTADOS_META[nv.estado] || ESTADOS_META.Pendiente;
                    return (
                      <div key={nv.id} className="cw-list-row" onClick={() => openTicketDetail(nv.id)}>
                        <div>
                          <div className="cw-row-title"><strong>{nv.id}</strong> · {nv.pdv_nombre} ({nv.tipo_problema})</div>
                          <div className="cw-row-sub">{nv.descripcion} · Técnico: {nv.tecnico_nombre || 'Pendiente de asignación'}</div>
                        </div>
                        <span className="cw-pill" style={{ background: st.bg, color: st.color }}>{st.label}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      {/* =====================================================================
          6. ASIGNACIÓN DE TÉCNICOS (ADMIN / JEFE)
      ===================================================================== */}
      {activeTab === 'tecnicos' && esAdmin && (
        <section className="cw-card">
          <div className="cw-card-head">
            <div>
              <h2>👷 Administración y Carga de Técnicos</h2>
              <p>Consulta la carga de trabajo de cada técnico registrado, revisa su historial y reasigna tickets cuando sea necesario.</p>
            </div>
          </div>
          <div className="cw-card-body">
            <div className="cw-table-wrap">
              <table className="cw-table">
                <thead>
                  <tr>
                    <th>Técnico</th>
                    <th>Rol</th>
                    <th style={{ textAlign: 'center' }}>Total Asignados</th>
                    <th style={{ textAlign: 'center' }}>Pendientes / Asignados</th>
                    <th style={{ textAlign: 'center' }}>En Proceso</th>
                    <th style={{ textAlign: 'center' }}>Espera Repuestos</th>
                    <th style={{ textAlign: 'center' }}>Resueltos / Cerrados</th>
                    <th style={{ textAlign: 'center' }}>Acción</th>
                  </tr>
                </thead>
                <tbody>
                  {tecnicos.map((tec) => (
                    <tr key={tec.id}>
                      <td>
                        <strong>{tec.nombre}</strong>
                        <div className="cw-sub">{tec.email}</div>
                      </td>
                      <td>{tec.rol_nombre}</td>
                      <td style={{ textAlign: 'center', fontWeight: 700 }}>{tec.total_asignados || 0}</td>
                      <td style={{ textAlign: 'center' }}>{tec.pendientes || 0}</td>
                      <td style={{ textAlign: 'center', color: '#92400E', fontWeight: 700 }}>{tec.en_proceso || 0}</td>
                      <td style={{ textAlign: 'center' }}>{tec.en_espera_repuestos || 0}</td>
                      <td style={{ textAlign: 'center', color: '#15803D', fontWeight: 700 }}>{tec.resueltos || 0}</td>
                      <td style={{ textAlign: 'center' }}>
                        <button
                          type="button"
                          className="cw-btn-xs"
                          onClick={() => {
                            clearFilters();
                            setFTecnico(String(tec.id));
                            setActiveTab('tickets');
                          }}
                        >
                          📋 Ver Historial / Reasignar
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      {/* =====================================================================
          7. INDICADORES Y REPORTES
      ===================================================================== */}
      {activeTab === 'reportes' && (
        <div className="cw-stack">
          <section className="cw-card">
            <div className="cw-card-head">
              <div>
                <h2>📈 Indicadores y Reportes de Mantenimiento</h2>
                <p>Métricas reales de cumplimiento, tiempos, novedades reportadas y distribución por establecimiento.</p>
              </div>
              <button type="button" className="cw-btn primary" onClick={handleExportExcel}>
                📗 Exportar a Excel (.xlsx)
              </button>
            </div>
            <div className="cw-card-body">
              <div className="cw-filters-grid" style={{ marginBottom: '16px' }}>
                <input type="date" value={repDesde} onChange={(e) => setRepDesde(e.target.value)} title="Desde" />
                <input type="date" value={repHasta} onChange={(e) => setRepHasta(e.target.value)} title="Hasta" />
                <select value={repPdv} onChange={(e) => setRepPdv(e.target.value)}>
                  <option value="">Todos los establecimientos</option>
                  {pdvs.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
                </select>
                <select value={repOrigen} onChange={(e) => setRepOrigen(e.target.value)}>
                  <option value="">Todo origen</option>
                  <option value="admin">Tickets Administración</option>
                  <option value="novedad">Novedades de Técnicos</option>
                </select>
              </div>

              {repLoading && !repData ? (
                <div className="cw-empty">Calculando indicadores...</div>
              ) : repData && (
                <>
                  <div className="cw-kpi-grid" style={{ marginBottom: '18px' }}>
                    <div className="cw-kpi">
                      <span className="cw-kpi-lbl">Total Analizado</span>
                      <strong className="cw-kpi-val">{repData.resumen?.total || 0}</strong>
                    </div>
                    <div className="cw-kpi">
                      <span className="cw-kpi-lbl">Creados por Admin</span>
                      <strong className="cw-kpi-val">{repData.resumen?.total_admin || 0}</strong>
                    </div>
                    <div className="cw-kpi warn">
                      <span className="cw-kpi-lbl">Novedades de Técnicos</span>
                      <strong className="cw-kpi-val" style={{ color: '#B45309' }}>{repData.resumen?.total_novedades || 0}</strong>
                    </div>
                    <div className="cw-kpi ok">
                      <span className="cw-kpi-lbl">Resueltos + Cerrados</span>
                      <strong className="cw-kpi-val" style={{ color: '#15803D' }}>
                        {(repData.resumen?.resueltos || 0) + (repData.resumen?.cerrados || 0)}
                      </strong>
                    </div>
                  </div>

                  {mounted && (repData.porMes || []).length > 0 && (
                    <div style={{ width: '100%', height: 290, marginBottom: '18px' }}>
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={repData.porMes}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#EFE6DD" />
                          <XAxis dataKey="mes" tick={{ fontSize: 12, fill: '#3D1F14' }} />
                          <YAxis tick={{ fontSize: 12, fill: '#3D1F14' }} />
                          <RechartsTooltip />
                          <Legend />
                          <Bar dataKey="total" name="Total Tickets" fill="#6B3A2A" radius={[4, 4, 0, 0]} />
                          <Bar dataKey="resueltos" name="Resueltos / Cerrados" fill="#15803D" radius={[4, 4, 0, 0]} />
                          <Bar dataKey="novedades" name="Novedades Técnicos" fill="#D4A847" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}

                  <div className="cw-dash-grid">
                    <div className="cw-table-wrap">
                      <h3 style={{ margin: '0 0 8px', fontSize: '0.94rem', color: '#3D1F14' }}>Por Establecimiento</h3>
                      <table className="cw-table">
                        <thead><tr><th>Establecimiento</th><th style={{ textAlign: 'center' }}>Total</th><th style={{ textAlign: 'center' }}>Resueltos</th></tr></thead>
                        <tbody>
                          {(repData.porPdv || []).map((r) => (
                            <tr key={r.establecimiento}><td>{r.establecimiento}</td><td style={{ textAlign: 'center' }}>{r.cantidad}</td><td style={{ textAlign: 'center' }}>{r.resueltos}</td></tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <div className="cw-table-wrap">
                      <h3 style={{ margin: '0 0 8px', fontSize: '0.94rem', color: '#3D1F14' }}>Por Técnico</h3>
                      <table className="cw-table">
                        <thead><tr><th>Técnico</th><th style={{ textAlign: 'center' }}>Total</th><th style={{ textAlign: 'center' }}>Activos</th><th style={{ textAlign: 'center' }}>Resueltos</th></tr></thead>
                        <tbody>
                          {(repData.porTecnico || []).map((r) => (
                            <tr key={r.tecnico}><td>{r.tecnico}</td><td style={{ textAlign: 'center' }}>{r.cantidad}</td><td style={{ textAlign: 'center' }}>{r.activos}</td><td style={{ textAlign: 'center' }}>{r.resueltos}</td></tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              )}
            </div>
          </section>
        </div>
      )}

      {/* =====================================================================
          MODAL: DETALLE E HISTORIAL COMPLETO DEL TICKET
      ===================================================================== */}
      {detailModal && (
        <div className="cw-modal-bg" onClick={() => setDetailModal(null)}>
          <div className="cw-modal" onClick={(e) => e.stopPropagation()}>
            <div className="cw-card-head">
              <h2>{detailModal.ticket ? `🎫 Ticket ${detailModal.ticket.id}` : 'Cargando ticket...'}</h2>
              <button type="button" className="cw-close" onClick={() => setDetailModal(null)}>×</button>
            </div>
            <div className="cw-card-body">
              {detailLoading || !detailModal.ticket ? (
                <div className="cw-empty">Cargando información...</div>
              ) : (() => {
                const tk = detailModal.ticket;
                const st = ESTADOS_META[tk.estado] || ESTADOS_META.Pendiente;
                const pr = PRIORIDADES_META[tk.prioridad] || PRIORIDADES_META.Media;
                const imgs = parseEvidencias(tk.evidencias);
                return (
                  <div className="cw-stack">
                    <div className="cw-detail-grid">
                      <div><strong>Establecimiento:</strong> {tk.pdv_nombre || '—'}</div>
                      <div><strong>Origen:</strong> {tk.origen === 'novedad' ? '⚠️ Novedad de Técnico' : '🏢 Administración'}</div>
                      <div><strong>Tipo:</strong> {tk.tipo_mantenimiento} {tk.tipo_problema ? `(${tk.tipo_problema})` : ''}</div>
                      <div><strong>Prioridad:</strong> <span className="cw-pill" style={{ background: pr.bg, color: pr.color }}>{tk.prioridad}</span></div>
                      <div><strong>Estado:</strong> <span className="cw-pill" style={{ background: st.bg, color: st.color }}>{st.label}</span></div>
                      <div><strong>Técnico:</strong> {tk.tecnico_nombre || 'Sin asignar'}</div>
                      <div><strong>Reportado por:</strong> {tk.usuario_registro_nombre || '—'}</div>
                      <div><strong>Fecha Creación:</strong> {fmtDateTime(tk.fecha_registro)}</div>
                    </div>

                    <div className="cw-detail-box">
                      <strong>Descripción del Problema:</strong>
                      <p style={{ margin: '4px 0 0', whiteSpace: 'pre-line' }}>{tk.descripcion}</p>
                    </div>

                    {tk.solucion_aplicada && (
                      <div className="cw-detail-box ok">
                        <strong>✅ Solución Aplicada:</strong>
                        <p style={{ margin: '4px 0 0', whiteSpace: 'pre-line' }}>{tk.solucion_aplicada}</p>
                      </div>
                    )}

                    {tk.observaciones && (
                      <div className="cw-detail-box">
                        <strong>📝 Observaciones:</strong>
                        <p style={{ margin: '4px 0 0', whiteSpace: 'pre-line', fontSize: '0.82rem' }}>{tk.observaciones}</p>
                      </div>
                    )}

                    {imgs.length > 0 && (
                      <div>
                        <strong style={{ fontSize: '0.84rem' }}>📷 Fotografías / Evidencias ({imgs.length}):</strong>
                        <div className="cw-photos">
                          {imgs.map((u, idx) => (
                            <a key={idx} href={u} target="_blank" rel="noreferrer">
                              <img src={u} alt={`Evidencia ${idx + 1}`} />
                            </a>
                          ))}
                        </div>
                      </div>
                    )}

                    <div>
                      <strong style={{ fontSize: '0.84rem' }}>📜 Historial de Modificaciones:</strong>
                      <div className="cw-timeline">
                        {detailModal.historial.map((h) => (
                          <div key={h.id} className="cw-tl-item">
                            <span className="cw-tl-dot" />
                            <div>
                              <strong>{h.accion}</strong> {h.estado_anterior ? `(${h.estado_anterior} → ${h.estado_nuevo})` : h.estado_nuevo ? `(${h.estado_nuevo})` : ''}
                              <div className="cw-sub">{h.user_nombre || 'Sistema'} · {fmtDateTime(h.created_at)}</div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="cw-form-actions">
                      {esAdmin && (
                        <>
                          <button
                            type="button"
                            className="cw-btn sec"
                            onClick={() => {
                              setAssignModal(tk);
                              setAssignForm({
                                tecnico_id: tk.tecnico_id ? String(tk.tecnico_id) : '',
                                prioridad: tk.prioridad || 'Media',
                                fecha_programada: tk.fecha_programada || '',
                                observaciones_asignacion: tk.observaciones_asignacion || '',
                              });
                            }}
                          >
                            👷 {tk.tecnico_id ? 'Reasignar Técnico' : 'Asignar Técnico'}
                          </button>
                          {(tk.estado === 'Resuelto' || tk.estado === 'Finalizado') && (
                            <button type="button" className="cw-btn primary" onClick={() => quickCloseTicket(tk)}>
                              🔒 Cerrar Ticket
                            </button>
                          )}
                        </>
                      )}
                      {(esAdmin || tk.tecnico_id === user?.id) && tk.estado !== 'Cerrado' && (
                        <button
                          type="button"
                          className="cw-btn primary"
                          onClick={() => {
                            setWorkModal(tk);
                            setWorkForm({
                              estado: tk.estado === 'Pendiente' || tk.estado === 'Asignado' ? 'En proceso' : tk.estado,
                              observaciones: '',
                              solucion_aplicada: tk.solucion_aplicada || '',
                              files: [],
                            });
                          }}
                        >
                          🔄 Actualizar Estado / Solución
                        </button>
                      )}
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL: ASIGNAR / REASIGNAR TÉCNICO (SOLO ADMIN)
      ===================================================================== */}
      {assignModal && esAdmin && (
        <div className="cw-modal-bg" onClick={() => setAssignModal(null)}>
          <div className="cw-modal" style={{ maxWidth: '500px' }} onClick={(e) => e.stopPropagation()}>
            <div className="cw-card-head">
              <h2>👷 {assignModal.tecnico_id ? 'Reasignar' : 'Asignar'} Ticket {assignModal.id}</h2>
              <button type="button" className="cw-close" onClick={() => setAssignModal(null)}>×</button>
            </div>
            <form className="cw-card-body cw-form" onSubmit={handleAssignSubmit}>
              <div className="cw-field">
                <label>Técnico Responsable *</label>
                <select value={assignForm.tecnico_id} onChange={(e) => setAssignForm({ ...assignForm, tecnico_id: e.target.value })} required>
                  <option value="">Selecciona un técnico...</option>
                  {tecnicos.map((t) => (
                    <option key={t.id} value={t.id}>{t.nombre} ({t.rol_nombre})</option>
                  ))}
                </select>
              </div>
              <div className="cw-form-grid" style={{ marginTop: '10px' }}>
                <div className="cw-field">
                  <label>Prioridad</label>
                  <select value={assignForm.prioridad} onChange={(e) => setAssignForm({ ...assignForm, prioridad: e.target.value })}>
                    <option value="Baja">Baja</option>
                    <option value="Media">Media</option>
                    <option value="Alta">Alta</option>
                    <option value="Urgente">Urgente</option>
                  </select>
                </div>
                <div className="cw-field">
                  <label>Fecha Programada (Opcional)</label>
                  <input type="date" value={assignForm.fecha_programada} onChange={(e) => setAssignForm({ ...assignForm, fecha_programada: e.target.value })} />
                </div>
              </div>
              <div className="cw-field" style={{ marginTop: '10px' }}>
                <label>Indicaciones para el Técnico</label>
                <textarea rows={3} value={assignForm.observaciones_asignacion} onChange={(e) => setAssignForm({ ...assignForm, observaciones_asignacion: e.target.value })} />
              </div>
              <div className="cw-form-actions">
                <button type="button" className="cw-btn sec" onClick={() => setAssignModal(null)}>Cancelar</button>
                <button type="submit" className="cw-btn primary" disabled={modalSaving}>
                  {modalSaving ? 'Guardando...' : '✅ Guardar Asignación'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL: ACTUALIZAR ESTADO / REGISTRAR SOLUCIÓN (TÉCNICO / ADMIN)
      ===================================================================== */}
      {workModal && (
        <div className="cw-modal-bg" onClick={() => setWorkModal(null)}>
          <div className="cw-modal" style={{ maxWidth: '520px' }} onClick={(e) => e.stopPropagation()}>
            <div className="cw-card-head">
              <h2>🔄 Actualizar Ticket {workModal.id}</h2>
              <button type="button" className="cw-close" onClick={() => setWorkModal(null)}>×</button>
            </div>
            <form className="cw-card-body cw-form" onSubmit={handleWorkSubmit}>
              <div className="cw-field">
                <label>Nuevo Estado *</label>
                <select value={workForm.estado} onChange={(e) => setWorkForm({ ...workForm, estado: e.target.value })}>
                  <option value="En proceso">En proceso</option>
                  <option value="En espera de repuestos">En espera de repuestos</option>
                  <option value="Resuelto">Resuelto</option>
                  {esAdmin && <option value="Cerrado">Cerrado</option>}
                </select>
              </div>
              <div className="cw-field" style={{ marginTop: '10px' }}>
                <label>Observaciones del Avance</label>
                <textarea
                  rows={2}
                  placeholder="Ej: Se revisó compresor, se requiere cambio de empaque..."
                  value={workForm.observaciones}
                  onChange={(e) => setWorkForm({ ...workForm, observaciones: e.target.value })}
                />
              </div>
              <div className="cw-field" style={{ marginTop: '10px' }}>
                <label>Solución Aplicada {workForm.estado === 'Resuelto' ? '*' : '(Opcional hasta resolver)'}</label>
                <textarea
                  rows={3}
                  required={workForm.estado === 'Resuelto'}
                  placeholder="Describe exactamente el trabajo realizado y la solución aplicada..."
                  value={workForm.solucion_aplicada}
                  onChange={(e) => setWorkForm({ ...workForm, solucion_aplicada: e.target.value })}
                />
              </div>
              <div className="cw-field" style={{ marginTop: '10px' }}>
                <label>Fotografías del Trabajo Terminado / Avance</label>
                <input type="file" accept="image/*" multiple onChange={(e) => setWorkForm({ ...workForm, files: Array.from(e.target.files || []) })} />
              </div>
              <div className="cw-form-actions">
                <button type="button" className="cw-btn sec" onClick={() => setWorkModal(null)}>Cancelar</button>
                <button type="submit" className="cw-btn primary" disabled={modalSaving}>
                  {modalSaving ? 'Actualizando...' : '💾 Guardar Actualización'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <style jsx>{`
        .cw-mant { max-width: 1320px; margin: 0 auto; padding-bottom: 48px; color: #2C1810; }
        .cw-stack { display: flex; flex-direction: column; gap: 16px; }

        .cw-toast {
          position: fixed; top: 18px; right: 18px; z-index: 1200;
          padding: 12px 18px; border-radius: 12px; font-weight: 600; font-size: 0.9rem;
          box-shadow: 0 10px 26px rgba(44,24,16,0.22);
        }
        .cw-toast.ok { background: #166534; color: #fff; }
        .cw-toast.err { background: #991B1B; color: #fff; }

        .cw-hero {
          background: linear-gradient(135deg, #3D1F14 0%, #5C3322 100%);
          color: #FDF8F3; border-radius: 16px; padding: 20px 24px;
          display: flex; justify-content: space-between; align-items: center; gap: 16px; flex-wrap: wrap;
          margin-bottom: 14px; box-shadow: 0 4px 18px rgba(44,24,16,0.12);
        }
        .cw-badge {
          display: inline-block; font-size: 0.7rem; font-weight: 700; letter-spacing: 0.06em;
          background: rgba(212,168,71,0.18); color: #E8C96A; border: 1px solid rgba(212,168,71,0.45);
          padding: 3px 10px; border-radius: 999px; margin-bottom: 6px;
        }
        .cw-hero h1 { margin: 0; font-size: 1.42rem; color: #fff; }
        .cw-hero p { margin: 4px 0 0; font-size: 0.85rem; color: #E8DDD4; }
        .cw-hero-meta { text-align: right; font-size: 0.84rem; display: flex; flex-direction: column; }
        .cw-hero-meta small { color: #E8C96A; font-size: 0.75rem; }

        .cw-tabs {
          display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 16px;
          background: #FAF5EF; padding: 8px; border-radius: 14px; border: 1px solid #E6D8C9;
        }
        .cw-tab {
          border: 1px solid transparent; background: transparent; color: #4A2518;
          padding: 8px 13px; border-radius: 10px; font-size: 0.83rem; font-weight: 700; cursor: pointer;
          transition: all 0.15s;
        }
        .cw-tab:hover { background: #EFE4D6; }
        .cw-tab.active { background: #3D1F14; color: #F5E6C8; box-shadow: 0 3px 10px rgba(61,31,20,0.2); }

        .cw-quick-banners { display: grid; grid-template-columns: repeat(auto-fit, minmax(290px, 1fr)); gap: 12px; }
        .cw-qbanner {
          display: flex; align-items: center; gap: 14px; text-align: left;
          background: #FAF5EF; border: 1px solid #E6D8C9; border-radius: 14px; padding: 14px 18px;
          cursor: pointer; transition: transform 0.12s, box-shadow 0.12s;
        }
        .cw-qbanner.warm { background: #F5EDE4; border-color: #DEC8B0; }
        .cw-qbanner:hover { transform: translateY(-1px); box-shadow: 0 6px 16px rgba(61,31,20,0.08); border-color: #D4A847; }
        .cw-qb-icon {
          width: 44px; height: 44px; border-radius: 50%; background: #3D1F14; color: #F5E6C8;
          display: flex; align-items: center; justify-content: center; font-size: 1.2rem; flex-shrink: 0;
        }
        .cw-qb-text { flex: 1; display: flex; flex-direction: column; }
        .cw-qb-text strong { font-size: 0.98rem; color: #2C1810; }
        .cw-qb-text span { font-size: 0.78rem; color: #6B5B52; }
        .cw-qb-arrow { font-size: 1.4rem; color: #B8922E; font-weight: 700; }

        .cw-kpi-grid { display: grid; grid-template-columns: repeat(6, 1fr); gap: 10px; }
        @media (max-width: 1100px) { .cw-kpi-grid { grid-template-columns: repeat(3, 1fr); } }
        @media (max-width: 600px) { .cw-kpi-grid { grid-template-columns: repeat(2, 1fr); } }
        .cw-kpi {
          background: #fff; border: 1px solid #E6D8C9; border-radius: 14px; padding: 13px 14px;
          display: flex; flex-direction: column; gap: 3px; cursor: pointer;
        }
        .cw-kpi.warn { background: #FFFDF7; border-color: #F3D99B; }
        .cw-kpi.ok { background: #FAFCF9; border-color: #CFE9D8; }
        .cw-kpi.danger { background: #FFF9F9; border-color: #F3C9C4; }
        .cw-kpi-lbl { font-size: 0.75rem; font-weight: 700; color: #6B5B52; }
        .cw-kpi-val { font-size: 1.45rem; color: #2C1810; line-height: 1.2; }
        .cw-kpi-sub { font-size: 0.72rem; color: #7A6A60; }

        .cw-card {
          background: #fff; border: 1px solid #E6D8C9; border-radius: 16px;
          overflow: hidden; box-shadow: 0 2px 10px rgba(44,24,16,0.04);
        }
        .cw-form-card { max-width: 860px; margin: 0 auto; width: 100%; }
        .cw-card-head {
          padding: 14px 18px; background: #FAF5EF; border-bottom: 1px solid #E6D8C9;
          display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap;
        }
        .cw-card-head h2 { margin: 0; font-size: 1.02rem; color: #3D1F14; }
        .cw-card-head p { margin: 3px 0 0; font-size: 0.78rem; color: #6B5B52; }
        .cw-card-body { padding: 16px 18px; }

        .cw-dash-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
        @media (max-width: 920px) { .cw-dash-grid { grid-template-columns: 1fr; } }

        .cw-list { display: flex; flex-direction: column; gap: 8px; }
        .cw-list-row {
          display: flex; justify-content: space-between; align-items: center; gap: 10px;
          padding: 10px 12px; border: 1px solid #EFE6DD; border-radius: 10px; background: #FDFBF8; cursor: pointer;
        }
        .cw-list-row:hover { border-color: #D4A847; background: #FAF5EF; }
        .cw-row-title { font-size: 0.84rem; color: #2C1810; display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
        .cw-row-sub { font-size: 0.75rem; color: #6B5B52; margin-top: 2px; }

        .cw-nov-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(290px, 1fr)); gap: 12px; }
        .cw-nov-card {
          border: 1px solid #E6D8C9; border-radius: 12px; padding: 13px 14px; background: #FDFBF8;
          display: flex; flex-direction: column; gap: 6px;
        }
        .cw-nov-top { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
        .cw-nov-pdv { font-size: 0.85rem; font-weight: 700; color: #3D1F14; }
        .cw-nov-prob { font-size: 0.78rem; font-weight: 600; color: #6B3A2A; }
        .cw-nov-desc { margin: 0; font-size: 0.81rem; color: #4A3A31; line-height: 1.4; }
        .cw-nov-meta { display: flex; justify-content: space-between; font-size: 0.73rem; color: #7A6A60; }
        .cw-nov-actions { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 4px; border-top: 1px solid #EFE6DD; padding-top: 8px; }

        .cw-filters { margin-bottom: 14px; display: flex; flex-direction: column; gap: 10px; }
        .cw-search-main {
          width: 100%; padding: 9px 12px; border: 1.5px solid #D4A847; border-radius: 10px;
          font-size: 0.86rem; background: #FFFDF9;
        }
        .cw-filters-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
        @media (max-width: 900px) { .cw-filters-grid { grid-template-columns: repeat(2, 1fr); } }
        @media (max-width: 520px) { .cw-filters-grid { grid-template-columns: 1fr; } }
        .cw-filters-grid select, .cw-filters-grid input {
          width: 100%; padding: 7px 9px; border: 1px solid #E6D8C9; border-radius: 8px;
          font-size: 0.8rem; background: #fff; color: #2C1810;
        }

        .cw-table-wrap { overflow-x: auto; }
        .cw-table { width: 100%; border-collapse: collapse; font-size: 0.81rem; }
        .cw-table th {
          background: #3D1F14; color: #fff; padding: 9px 8px; text-align: left; font-size: 0.76rem; white-space: nowrap;
        }
        .cw-table td { padding: 8px; border-bottom: 1px solid #EFE6DD; vertical-align: middle; }
        .cw-table tbody tr:hover { background: #FDF9F4; }
        .cw-link { color: #6B3A2A; cursor: pointer; text-decoration: underline; }
        .cw-ellipsis { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 230px; }
        .cw-sub { font-size: 0.72rem; color: #7A6A60; }

        .cw-pill {
          display: inline-block; padding: 3px 9px; border-radius: 999px;
          font-size: 0.73rem; font-weight: 700; white-space: nowrap;
        }
        .cw-tag-nov {
          display: inline-block; margin-top: 2px; background: #FEF3C7; color: #92400E;
          padding: 1px 6px; border-radius: 6px; font-size: 0.68rem; font-weight: 700;
        }

        .cw-actions { display: flex; gap: 4px; justify-content: center; }
        .cw-btn {
          border: none; border-radius: 10px; padding: 9px 15px; font-weight: 700; font-size: 0.84rem; cursor: pointer;
        }
        .cw-btn.primary { background: #6B3A2A; color: #fff; }
        .cw-btn.primary:hover { background: #4A2518; }
        .cw-btn.sec { background: #F5EDE4; color: #3D1F14; border: 1px solid #E6D8C9; }
        .cw-btn:disabled { opacity: 0.6; cursor: wait; }

        .cw-btn-xs {
          border: 1px solid #E6D8C9; background: #FAF5EF; color: #3D1F14;
          border-radius: 7px; padding: 4px 8px; font-size: 0.74rem; font-weight: 700; cursor: pointer;
        }
        .cw-btn-xs.primary { background: #6B3A2A; border-color: #6B3A2A; color: #fff; }
        .cw-btn-xs.ok { background: #DCFCE7; border-color: #86EFAC; color: #15803D; }

        .cw-form-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
        @media (max-width: 640px) { .cw-form-grid { grid-template-columns: 1fr; } }
        .cw-field label { display: block; font-size: 0.78rem; font-weight: 700; color: #3D1F14; margin-bottom: 4px; }
        .cw-field input, .cw-field select, .cw-field textarea {
          width: 100%; padding: 8px 10px; border: 1px solid #E6D8C9; border-radius: 9px;
          font-size: 0.85rem; background: #fff; color: #2C1810; font-family: inherit;
        }
        .cw-field input:focus, .cw-field select:focus, .cw-field textarea:focus { outline: none; border-color: #B8922E; }
        .cw-form-actions { display: flex; gap: 10px; justify-content: flex-end; margin-top: 16px; flex-wrap: wrap; }

        .cw-empty {
          text-align: center; padding: 28px 16px; color: #6B5B52; font-size: 0.88rem;
          background: #FAF5EF; border-radius: 12px; border: 1px dashed #E6D8C9;
        }

        .cw-modal-bg {
          position: fixed; inset: 0; background: rgba(30,18,10,0.6); z-index: 1100;
          display: flex; align-items: center; justify-content: center; padding: 16px; overflow-y: auto;
        }
        .cw-modal {
          background: #fff; border-radius: 16px; width: 100%; max-width: 720px; max-height: 90vh;
          overflow-y: auto; box-shadow: 0 24px 60px rgba(0,0,0,0.32);
        }
        .cw-close { border: none; background: transparent; font-size: 1.5rem; cursor: pointer; line-height: 1; color: #3D1F14; }
        .cw-detail-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 14px; font-size: 0.84rem; }
        @media (max-width: 560px) { .cw-detail-grid { grid-template-columns: 1fr; } }
        .cw-detail-box { background: #FAF5EF; border: 1px solid #E6D8C9; border-radius: 10px; padding: 10px 12px; font-size: 0.84rem; }
        .cw-detail-box.ok { background: #F0FDF4; border-color: #BBF7D0; }
        .cw-photos { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 6px; }
        .cw-photos img { width: 82px; height: 82px; object-fit: cover; border-radius: 8px; border: 1px solid #E6D8C9; }
        .cw-timeline { display: flex; flex-direction: column; gap: 8px; margin-top: 6px; border-left: 2px solid #D4A847; padding-left: 12px; }
        .cw-tl-item { position: relative; font-size: 0.81rem; }
        .cw-tl-dot {
          position: absolute; left: -17px; top: 5px; width: 8px; height: 8px;
          border-radius: 50%; background: #6B3A2A;
        }
      `}</style>
    </div>
  );
}
