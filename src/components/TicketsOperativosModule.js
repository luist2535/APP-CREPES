'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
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
import { checkClientPermission, checkClientActionPermission } from '@/lib/permissions-config';

const ESTADOS_META = {
  Pendiente: { label: 'Pendiente', bg: '#F9E8C9', color: '#8C4A08' },
  Asignado: { label: 'Asignado', bg: '#EFE3D5', color: '#5C3322' },
  'En proceso': { label: 'En proceso', bg: '#FCE4B4', color: '#7A4100' },
  'En espera de repuestos': { label: 'Espera repuestos', bg: '#FAD9C1', color: '#8A2C0D' },
  Resuelto: { label: 'Resuelto', bg: '#DCEEE0', color: '#1B6535' },
  Cerrado: { label: 'Cerrado', bg: '#E8E3DD', color: '#524B45' },
  Finalizado: { label: 'Resuelto', bg: '#DCEEE0', color: '#1B6535' },
  'Por Aprobar': { label: 'Resuelto', bg: '#DCEEE0', color: '#1B6535' },
  Cancelado: { label: 'Cerrado', bg: '#E8E3DD', color: '#524B45' },
};

const PRIORIDADES_META = {
  Baja: { bg: '#E1EFE4', color: '#1E6234' },
  Media: { bg: '#F9E8C9', color: '#8C4A08' },
  Alta: { bg: '#FAD9C1', color: '#8A2C0D' },
  Urgente: { bg: '#F8D7D5', color: '#8E1F1B' },
  Crítica: { bg: '#F8D7D5', color: '#8E1F1B' },
};

const MODULE_CONFIG = {
  MT: {
    prefijo: 'MT',
    modKey: 'mantenimiento',
    adminRoles: [1, 4],
    techRoles: [4, 12],
    title: 'Mantenimiento (MT)',
    subtitle: 'Gestión de tickets MT, mantenimiento físico, equipos y novedades en punto',
    techSubtitle: 'Tus órdenes MT asignadas y reporte de novedades en punto',
    requesterSubtitle: 'Solicita soporte de mantenimiento físico y consulta el estado de tus tickets MT',
    createBtnLabel: 'Crear ticket MT',
    novedadBtnLabel: 'Reportar novedad',
    requesterCtaLabel: 'Solicitar soporte MT',
    requesterCtaSub: 'Genera un ticket MT directo para tu establecimiento',
    createHeading: 'Crear ticket de Mantenimiento (MT)',
    novedadHeading: 'Reportar novedad de Mantenimiento (MT)',
    requesterHeading: 'Solicitar soporte de Mantenimiento (MT)',
    excelSheet: 'Mantenimiento_MT',
    excelFilePrefix: 'Tickets_MT_Crepes',
    tiposTrabajo: ['Correctivo', 'Preventivo', 'Locativo', 'Instalación', 'Inspección'],
    tiposProblema: [
      'Refrigeración / Cuartos Fríos',
      'Equipos de Cocina',
      'Eléctrico / Iluminación',
      'Plomería / Hidráulico',
      'Aire Acondicionado / Extracción',
      'Locativo / Infraestructura',
      'Otro',
    ],
  },
  ST: {
    prefijo: 'ST',
    modKey: 'sistemas',
    adminRoles: [1, 9],
    techRoles: [9, 16],
    title: 'Sistemas y Soporte TI (ST)',
    subtitle: 'Tickets ST, soporte POS/Aloha, redes, servidores, equipos TI y solicitudes de puntos',
    techSubtitle: 'Tus tickets ST asignados, soporte en punto y reporte de novedades TI',
    requesterSubtitle: 'Solicita soporte de Sistemas TI (POS, red, impresoras, equipos) y sigue tus tickets ST',
    createBtnLabel: 'Crear ticket ST',
    novedadBtnLabel: 'Reportar / Solicitar ST',
    requesterCtaLabel: 'Solicitar soporte Sistemas (ST)',
    requesterCtaSub: 'Genera un ticket ST directo para POS, red, equipos o Aloha',
    createHeading: 'Crear ticket de Sistemas (ST)',
    novedadHeading: 'Reportar novedad / Solicitar soporte Sistemas (ST)',
    requesterHeading: 'Solicitar soporte de Sistemas TI (ST)',
    excelSheet: 'Sistemas_ST',
    excelFilePrefix: 'Tickets_ST_Crepes',
    tiposTrabajo: [
      'Soporte Correctivo',
      'Preventivo TI',
      'POS / Aloha / Facturación',
      'Redes y Conectividad',
      'Instalación / Configuración',
      'Accesos / Software',
    ],
    tiposProblema: [
      'POS / Caja / Aloha',
      'Tomapedido / Tablet / KDS',
      'Impresora Fiscal / Comandas',
      'Internet / Red / Wi-Fi / VPN',
      'Servidor / Computador Administrativo',
      'Correo / Cuentas / Accesos',
      'Cámaras / CCTV / Audio',
      'Otro requerimiento TI',
    ],
  },
};

function fmtDateShort(dt) {
  if (!dt) return '—';
  const s = String(dt).replace('T', ' ');
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:\s+(\d{2}:\d{2}))?/);
  if (!m) return s.slice(0, 16);
  return `${m[3]}/${m[2]}/${m[1]}${m[4] ? ` · ${m[4]}` : ''}`;
}

function fmtRelativeDate(dt) {
  if (!dt) return 'Reciente';
  const clean = String(dt).replace(' ', 'T');
  const parsed = new Date(clean);
  if (Number.isNaN(parsed.getTime())) return fmtDateShort(dt);
  const diffMs = Date.now() - parsed.getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 2) return 'Hace un momento';
  if (mins < 60) return `Hace ${mins} min`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `Hace ${hours} h`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'Hace 1 día';
  if (days < 15) return `Hace ${days} días`;
  return fmtDateShort(dt);
}

function parseEvidencias(evStr) {
  if (!evStr) return [];
  try {
    const arr = JSON.parse(evStr);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export default function TicketsOperativosModule({ mode = 'MT' }) {
  const cfg = MODULE_CONFIG[mode === 'ST' ? 'ST' : 'MT'];
  const isST = cfg.prefijo === 'ST';
  const router = useRouter();

  const [user, setUser] = useState(null);
  const [mounted, setMounted] = useState(false);

  // Vistas: 'inicio' | 'tickets' | 'crear' | 'novedad' | 'tecnicos' | 'reportes' | 'perfil'
  const [view, setView] = useState('inicio');

  // Datos conectados a SQLite filtrados por prefijo (MT o ST)
  const [tickets, setTickets] = useState([]);
  const [stats, setStats] = useState({});
  const [novedadesSinAsignar, setNovedadesSinAsignar] = useState([]);
  const [actividadReciente, setActividadReciente] = useState([]);
  const [distribucionPdv, setDistribucionPdv] = useState([]);
  const [tecnicos, setTecnicos] = useState([]);
  const [pdvs, setPdvs] = useState([]);
  const [equipos, setEquipos] = useState([]);
  const [userPdvId, setUserPdvId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [initialized, setInitialized] = useState(false);
  const [toast, setToast] = useState(null);

  // Filtros de Tickets
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [ticketScope, setTicketScope] = useState('todos'); // 'todos' | 'mios' | 'novedades'
  const [fSearch, setFSearch] = useState('');
  const [fPdv, setFPdv] = useState('');
  const [fTecnico, setFTecnico] = useState('');
  const [fEstado, setFEstado] = useState('');
  const [fPrioridad, setFPrioridad] = useState('');
  const [fTipo, setFTipo] = useState('');
  const [fDesde, setFDesde] = useState('');
  const [fHasta, setFHasta] = useState('');

  // Crear Ticket (Administrador / Jefe del área)
  const [cPdvId, setCPdvId] = useState('');
  const [cEquipoId, setCEquipoId] = useState('');
  const [cTecnicoId, setCTecnicoId] = useState('');
  const [cTipo, setCTipo] = useState(cfg.tiposTrabajo[0]);
  const [cPrioridad, setCPrioridad] = useState('Media');
  const [cFechaProg, setCFechaProg] = useState('');
  const [cDesc, setCDesc] = useState('');
  const [cFiles, setCFiles] = useState([]);
  const [cSaving, setCSaving] = useState(false);

  // Reportar Novedad / Solicitar Soporte
  const [nPdvId, setNPdvId] = useState('');
  const [nEquipoId, setNEquipoId] = useState('');
  const [nTipoProblema, setNTipoProblema] = useState('');
  const [nPrioridad, setNPrioridad] = useState('Media');
  const [nDesc, setNDesc] = useState('');
  const [nFiles, setNFiles] = useState([]);
  const [nSaving, setNSaving] = useState(false);

  // Modales adaptados a móvil (bottom-sheet) y escritorio
  const [detailModal, setDetailModal] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [assignModal, setAssignModal] = useState(null);
  const [assignForm, setAssignForm] = useState({
    tecnico_id: '',
    prioridad: 'Media',
    fecha_programada: '',
    observaciones_asignacion: '',
  });
  const [workModal, setWorkModal] = useState(null);
  const [workForm, setWorkForm] = useState({
    estado: 'En proceso',
    observaciones: '',
    solucion_aplicada: '',
    files: [],
  });
  const [modalSaving, setModalSaving] = useState(false);

  // Reportes
  const [repData, setRepData] = useState(null);
  const [repLoading, setRepLoading] = useState(false);
  const [repDesde, setRepDesde] = useState('');
  const [repHasta, setRepHasta] = useState('');
  const [repPdv, setRepPdv] = useState('');
  const [repOrigen, setRepOrigen] = useState('');

  const abortRef = useRef(null);
  const openedQueryTicketRef = useRef(null);

  const notify = (type, text) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 4000);
  };

  useEffect(() => {
    setMounted(true);
    try {
      const u = JSON.parse(localStorage.getItem('user') || 'null');
      if (u) setUser(u);
    } catch {}
    const onUserUpd = (ev) => {
      if (ev?.detail) setUser(ev.detail);
    };
    window.addEventListener('user-updated', onUserUpd);
    return () => window.removeEventListener('user-updated', onUserUpd);
  }, []);

  const rolInt = parseInt(user?.rol_id || 0);
  const esAdmin =
    cfg.adminRoles.includes(rolInt) ||
    (user && checkClientActionPermission(user, cfg.modKey, 'gestionar_tablero')) ||
    (user && checkClientActionPermission(user, cfg.modKey, 'asignar_tickets'));
  const esTecnicoArea = cfg.techRoles.includes(rolInt);
  const esPdv = rolInt === 17;
  const canSeeEquipos = Boolean(user && checkClientPermission(user, 'equipos'));
  const canSeeActas = Boolean(user && checkClientPermission(user, 'actas_entrega'));
  const canSeeIndicadores = esAdmin || (user && checkClientActionPermission(user, cfg.modKey, 'ver_indicadores'));

  const openTicketDetail = useCallback(async (ticketId) => {
    setDetailLoading(true);
    setDetailModal({ ticket: null, historial: [] });
    try {
      const res = await fetch(`/api/mantenimientos/${encodeURIComponent(ticketId)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo cargar el ticket');
      setDetailModal({ ticket: data.mantenimiento, historial: data.historial || [] });
    } catch (err) {
      setDetailModal(null);
      notify('error', err.message);
    } finally {
      setDetailLoading(false);
    }
  }, []);

  // Soporte de enlaces directos (?openTicket=ST-1001, ?view=novedad, ?equipo_id=EQ-4001)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sp = new URLSearchParams(window.location.search);
    const qTicket = sp.get('openTicket');
    const qView = sp.get('view');
    const qEquipo = sp.get('equipo_id');
    const qPdv = sp.get('pdv_id');
    if (qView && ['inicio', 'tickets', 'crear', 'novedad', 'tecnicos', 'reportes', 'perfil'].includes(qView)) {
      setView(qView);
    }
    if (qPdv) {
      setCPdvId(qPdv);
      setNPdvId(qPdv);
    }
    if (qEquipo) {
      setCEquipoId(qEquipo);
      setNEquipoId(qEquipo);
    }
    if (qTicket && openedQueryTicketRef.current !== qTicket) {
      openedQueryTicketRef.current = qTicket;
      openTicketDetail(qTicket);
    }
  }, [openTicketDetail]);

  const loadData = useCallback(async () => {
    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    if (!initialized) setLoading(true);
    try {
      const sp = new URLSearchParams();
      sp.set('prefijo', cfg.prefijo);
      if (fSearch.trim()) sp.set('search', fSearch.trim());
      if (fPdv) sp.set('pdv_id', fPdv);
      if (fTecnico) sp.set('tecnico_id', fTecnico);
      if (fEstado) sp.set('estado', fEstado);
      if (fPrioridad) sp.set('prioridad', fPrioridad);
      if (fTipo) sp.set('tipo', fTipo);
      if (ticketScope === 'novedades') sp.set('origen', 'novedad');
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
      setEquipos(data.equipos || []);
      if (data.userPdvId) {
        setUserPdvId(data.userPdvId);
        setNPdvId((prev) => prev || String(data.userPdvId));
      }
      setInitialized(true);
    } catch (e) {
      if (e?.name === 'AbortError') return;
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [cfg.prefijo, fSearch, fPdv, fTecnico, fEstado, fPrioridad, fTipo, ticketScope, fDesde, fHasta, initialized]);

  useEffect(() => {
    const t = setTimeout(() => loadData(), initialized ? 200 : 0);
    return () => clearTimeout(t);
  }, [loadData, initialized]);

  const loadReportes = useCallback(async () => {
    setRepLoading(true);
    try {
      const sp = new URLSearchParams();
      sp.set('prefijo', cfg.prefijo);
      if (repDesde) sp.set('fecha_desde', repDesde);
      if (repHasta) sp.set('fecha_hasta', repHasta);
      if (repPdv) sp.set('pdv_id', repPdv);
      if (repOrigen) sp.set('origen', repOrigen);
      const res = await fetch(`/api/mantenimientos/reportes?${sp.toString()}`);
      if (res.ok) setRepData(await res.json());
    } finally {
      setRepLoading(false);
    }
  }, [cfg.prefijo, repDesde, repHasta, repPdv, repOrigen]);

  useEffect(() => {
    if (view === 'reportes') loadReportes();
  }, [view, loadReportes]);

  const clearFilters = () => {
    setFSearch('');
    setFPdv('');
    setFTecnico('');
    setFEstado('');
    setFPrioridad('');
    setFTipo('');
    setTicketScope('todos');
    setFDesde('');
    setFHasta('');
  };

  const activeFilterCount = [fPdv, fTecnico, fEstado, fPrioridad, fTipo, fDesde, fHasta].filter(Boolean).length;

  const openAssignFor = (t, e) => {
    if (e) e.stopPropagation();
    setAssignModal(t);
    setAssignForm({
      tecnico_id: t.tecnico_id ? String(t.tecnico_id) : '',
      prioridad: ['Baja', 'Media', 'Alta', 'Urgente'].includes(t.prioridad) ? t.prioridad : 'Media',
      fecha_programada: t.fecha_programada || '',
      observaciones_asignacion: t.observaciones_asignacion || '',
    });
  };

  const openWorkFor = (t, e) => {
    if (e) e.stopPropagation();
    const curLabel = ESTADOS_META[t.estado]?.label;
    const defaultNext =
      esAdmin && curLabel === 'Resuelto'
        ? 'Cerrado'
        : t.estado === 'Pendiente' || t.estado === 'Asignado'
        ? 'En proceso'
        : ['En proceso', 'En espera de repuestos', 'Resuelto'].includes(t.estado)
        ? t.estado
        : 'En proceso';

    setWorkModal(t);
    setWorkForm({
      estado: defaultNext,
      observaciones: '',
      solucion_aplicada: t.solucion_aplicada || '',
      files: [],
    });
  };

  // Crear Ticket (Administrador / Jefe del módulo)
  const handleCreateAdminTicket = async (e) => {
    e.preventDefault();
    if (!cPdvId || !cDesc.trim()) {
      notify('error', 'Selecciona el establecimiento y escribe la descripción del trabajo.');
      return;
    }
    setCSaving(true);
    try {
      const fd = new FormData();
      fd.append('prefijo', cfg.prefijo);
      fd.append('area_registro', isST ? 'Sistemas' : 'Mantenimiento');
      fd.append('origen', 'admin');
      fd.append('pdv_id', cPdvId);
      if (isST && cEquipoId) fd.append('equipo_id', cEquipoId);
      if (cTecnicoId) fd.append('tecnico_id', cTecnicoId);
      fd.append('tipo_mantenimiento', cTipo);
      fd.append('prioridad', cPrioridad);
      if (cFechaProg) fd.append('fecha_programada', cFechaProg);
      fd.append('descripcion', cDesc.trim());
      for (const f of cFiles) fd.append('evidencias', f);

      const res = await fetch('/api/mantenimientos', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error al crear el ticket');

      notify('success', data.message || `Ticket ${cfg.prefijo} creado correctamente`);
      setCPdvId('');
      setCEquipoId('');
      setCTecnicoId('');
      setCTipo(cfg.tiposTrabajo[0]);
      setCPrioridad('Media');
      setCFechaProg('');
      setCDesc('');
      setCFiles([]);
      await loadData();
      setView('tickets');
    } catch (err) {
      notify('error', err.message);
    } finally {
      setCSaving(false);
    }
  };

  // Reportar Novedad / Solicitar Soporte (genera ST-xxxx en Sistemas y MT-xxxx en Mantenimiento)
  const handleReportNovedad = async (e) => {
    e.preventDefault();
    const effectivePdv = nPdvId || (userPdvId ? String(userPdvId) : '');
    if (!effectivePdv || !nTipoProblema || !nDesc.trim()) {
      notify('error', 'Selecciona el establecimiento, la categoría del problema y describe lo ocurrido.');
      return;
    }
    setNSaving(true);
    try {
      const fd = new FormData();
      fd.append('prefijo', cfg.prefijo);
      fd.append('area_registro', isST ? 'Sistemas' : 'Mantenimiento');
      fd.append('origen', 'novedad');
      fd.append('pdv_id', effectivePdv);
      if (isST && nEquipoId) fd.append('equipo_id', nEquipoId);
      fd.append('tipo_problema', nTipoProblema);
      fd.append('prioridad', nPrioridad || 'Media');
      fd.append('descripcion', nDesc.trim());
      for (const f of nFiles) fd.append('evidencias', f);

      const res = await fetch('/api/mantenimientos', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error al registrar reporte');

      notify('success', data.message || `Ticket ${cfg.prefijo} registrado correctamente`);
      if (!esPdv) setNPdvId('');
      setNEquipoId('');
      setNTipoProblema('');
      setNPrioridad('Media');
      setNDesc('');
      setNFiles([]);
      await loadData();
      setView('inicio');
    } catch (err) {
      notify('error', err.message);
    } finally {
      setNSaving(false);
    }
  };

  const handleAssignSubmit = async (e) => {
    e.preventDefault();
    if (!assignModal || !assignForm.tecnico_id) {
      notify('error', 'Selecciona un técnico responsable.');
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
      if (!res.ok) throw new Error(data.error || 'Error asignando técnico');
      notify('success', data.message);
      setAssignModal(null);
      await loadData();
      if (detailModal?.ticket?.id === assignModal.id) openTicketDetail(assignModal.id);
    } catch (err) {
      notify('error', err.message);
    } finally {
      setModalSaving(false);
    }
  };

  const handleWorkSubmit = async (e) => {
    e.preventDefault();
    if (!workModal) return;
    if (workForm.estado === 'Resuelto' && !workForm.solucion_aplicada.trim()) {
      notify('error', 'Describe la solución aplicada para marcar el trabajo como Resuelto.');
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
      if (!res.ok) throw new Error(data.error || 'Error actualizando ticket');

      notify('success', data.message);
      setWorkModal(null);
      await loadData();
      if (detailModal?.ticket?.id === workModal.id) openTicketDetail(workModal.id);
    } catch (err) {
      notify('error', err.message);
    } finally {
      setModalSaving(false);
    }
  };

  const quickStartTicket = async (t, e) => {
    if (e) e.stopPropagation();
    try {
      const res = await fetch(`/api/mantenimientos/${t.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accion: 'cambiar_estado',
          estado: 'En proceso',
          observaciones: 'Atención iniciada por el técnico.',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo iniciar');
      notify('success', data.message);
      await loadData();
    } catch (err) {
      notify('error', err.message);
    }
  };

  const quickCloseTicket = async (t) => {
    try {
      const res = await fetch(`/api/mantenimientos/${t.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accion: 'cambiar_estado',
          estado: 'Cerrado',
          observaciones: `Ticket verificado y cerrado por ${isST ? 'Jefatura de Sistemas' : 'Jefatura de Mantenimiento'}.`,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo cerrar');
      notify('success', data.message);
      await loadData();
      if (detailModal?.ticket?.id === t.id) openTicketDetail(t.id);
    } catch (err) {
      notify('error', err.message);
    }
  };

  const handleExportExcel = async () => {
    const rows = repData?.detalleExport || tickets;
    if (!rows.length) return;
    const XLSX = await import('xlsx');
    const formatted = rows.map((t) => ({
      'Ticket': t.id,
      'Módulo': cfg.prefijo,
      'Origen': t.origen === 'novedad' ? 'Solicitud / Novedad' : 'Administración',
      'Establecimiento': t.establecimiento || t.pdv_nombre || '—',
      ...(isST ? { 'Equipo TI': t.equipo_id ? `${t.equipo_id}${t.equipo_nombre ? ` - ${t.equipo_nombre}` : ''}` : 'General / Red' } : {}),
      'Tipo': t.tipo_mantenimiento,
      'Categoría / Problema': t.tipo_problema || '—',
      'Prioridad': t.prioridad,
      'Estado': ESTADOS_META[t.estado]?.label || t.estado,
      'Técnico Asignado': t.tecnico || t.tecnico_nombre || 'Sin asignar',
      'Reportado Por': t.reportado_por || t.usuario_registro_nombre || '—',
      'Descripción': t.descripcion,
      'Solución Aplicada': t.solucion_aplicada || '',
      'Fecha Creación': fmtDateShort(t.fecha_registro),
      'Fecha Programada': t.fecha_programada || '',
      'Fecha Finalización': fmtDateShort(t.fecha_real_finalizacion),
    }));
    const ws = XLSX.utils.json_to_sheet(formatted);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, cfg.excelSheet);
    XLSX.writeFile(wb, `${cfg.excelFilePrefix}_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch {}
    localStorage.removeItem('user');
    router.push('/');
  };

  // Subconjuntos para técnicos, solicitantes/PDV y jefatura
  const misAsignados = tickets.filter((t) => t.tecnico_id === user?.id);
  const misReportados = tickets.filter((t) => t.user_id_registro === user?.id || (esPdv && userPdvId && parseInt(t.pdv_id) === parseInt(userPdvId)));
  const listaNoAdmin = esTecnicoArea ? misAsignados : tickets;

  const misPendientes = listaNoAdmin.filter((t) => t.estado === 'Pendiente' || t.estado === 'Asignado');
  const misEnProceso = listaNoAdmin.filter((t) => t.estado === 'En proceso' || t.estado === 'En espera de repuestos');
  const misResueltos = listaNoAdmin.filter((t) => ['Resuelto', 'Cerrado', 'Finalizado', 'Por Aprobar'].includes(t.estado));
  const misNovedadesReportadas = tickets.filter((t) => t.user_id_registro === user?.id && t.origen === 'novedad');

  const visibleTickets =
    esAdmin && ticketScope === 'mios'
      ? misAsignados
      : tickets;

  const equiposCrearFiltrados = isST
    ? equipos.filter((eq) => !cPdvId || String(eq.pdv_id) === String(cPdvId))
    : [];
  const effectiveNPdv = nPdvId || (userPdvId ? String(userPdvId) : '');
  const equiposNovedadFiltrados = isST
    ? equipos.filter((eq) => !effectiveNPdv || String(eq.pdv_id) === String(effectiveNPdv))
    : [];

  const primerNombre = String(user?.nombre || 'Equipo').replace(/\|/g, '').trim().split(' ')[0];
  const enProcesoTotal = (stats.en_proceso || 0) + (stats.en_espera_repuestos || 0);
  const resueltosTotal = (stats.resueltos || 0) + (stats.cerrados || 0);
  const pendientesTotal = (stats.pendientes || 0) + (stats.asignados || 0);

  return (
    <div className="m-shell">
      {toast && (
        <div className={`m-toast ${toast.type === 'error' ? 'err' : 'ok'}`} role="status">
          <span>{toast.type === 'error' ? '⚠️' : '✅'}</span>
          <span>{toast.text}</span>
        </div>
      )}

      {/* =====================================================================
          BARRA SUPERIOR COMPACTA (ESCRITORIO + ENCABEZADO DE SECCIÓN MÓVIL)
      ===================================================================== */}
      <div className="m-topbar">
        <div className="m-brand-title">
          <div className="m-wrench-circle" aria-hidden="true">
            {isST ? (
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="2" y="3" width="20" height="14" rx="2" ry="2" />
                <line x1="8" y1="21" x2="16" y2="21" />
                <line x1="12" y1="17" x2="12" y2="21" />
              </svg>
            ) : (
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
              </svg>
            )}
          </div>
          <div>
            <h1>{!esAdmin && view === 'inicio' ? `Hola, ${primerNombre} · ${cfg.prefijo}` : cfg.title}</h1>
            <p>
              {esAdmin
                ? cfg.subtitle
                : esTecnicoArea
                ? cfg.techSubtitle
                : cfg.requesterSubtitle}
            </p>
            <span className="m-gold-line" />
          </div>
        </div>

        {/* Navegación limpia exclusiva de Escritorio */}
        <div className="m-desktop-bar">
          <nav className="m-desk-nav" aria-label={`Vistas de ${cfg.title}`}>
            <button type="button" className={view === 'inicio' ? 'active' : ''} onClick={() => setView('inicio')}>
              Inicio
            </button>
            <button
              type="button"
              className={view === 'tickets' ? 'active' : ''}
              onClick={() => {
                setTicketScope(esAdmin ? 'todos' : 'mios');
                setView('tickets');
              }}
            >
              {esAdmin
                ? `Tickets ${cfg.prefijo} (${stats.total || 0})`
                : esTecnicoArea
                ? `Mis Tickets (${misAsignados.length})`
                : `Mis Solicitudes (${tickets.length})`}
            </button>
            {esAdmin && (
              <button type="button" className={view === 'tecnicos' ? 'active' : ''} onClick={() => setView('tecnicos')}>
                {isST ? 'Técnicos TI' : 'Técnicos'}
              </button>
            )}
            {canSeeIndicadores && (
              <button type="button" className={view === 'reportes' ? 'active' : ''} onClick={() => setView('reportes')}>
                Indicadores
              </button>
            )}
          </nav>

          <div className="m-desk-actions">
            {esAdmin && (
              <button
                type="button"
                className={`m-desk-cta dark ${view === 'crear' ? 'ring' : ''}`}
                onClick={() => setView('crear')}
              >
                <span>＋</span> {cfg.createBtnLabel}
              </button>
            )}
            <button
              type="button"
              className={`m-desk-cta ${esAdmin ? 'beige' : 'dark'} ${view === 'novedad' ? 'ring' : ''}`}
              onClick={() => setView('novedad')}
            >
              <span>{esAdmin || esTecnicoArea ? '⚠' : '＋'}</span>{' '}
              {esAdmin || esTecnicoArea ? cfg.novedadBtnLabel : cfg.requesterCtaLabel}
            </button>
          </div>
        </div>
      </div>

      {/* Barra rápida de herramientas propias de Sistemas TI (Inventario QR + Actas de Entrega) */}
      {isST && (canSeeEquipos || canSeeActas) && view === 'inicio' && (
        <div className="m-st-tools-strip">
          <span className="m-st-tools-lbl">💻 Herramientas de Sistemas TI:</span>
          <div className="m-st-tools-btns">
            {canSeeEquipos && (
              <button type="button" className="m-st-tool-pill" onClick={() => router.push('/equipos')}>
                📷 Inventario / Escáner QR de Equipos TI
              </button>
            )}
            {canSeeActas && (
              <button type="button" className="m-st-tool-pill" onClick={() => router.push('/equipos/entrega')}>
                📄 Actas de Entrega TI (TEC-F-03)
              </button>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          VISTA 1: INICIO — DIFERENCIADA PARA ADMINISTRADOR VS TÉCNICO / PDV
      ===================================================================== */}
      {view === 'inicio' && (
        <div className="m-view">
          {/* BOTONES PRINCIPALES TÁCTILES (MÓVIL / TABLET COMPACTA) */}
          <div className="m-mobile-ctas">
            {esAdmin && (
              <button type="button" className="m-big-cta dark" onClick={() => setView('crear')}>
                <span className="m-cta-ico circle-light" aria-hidden="true">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#3D2114" strokeWidth="2.8" strokeLinecap="round">
                    <line x1="12" y1="5" x2="12" y2="19" />
                    <line x1="5" y1="12" x2="19" y2="12" />
                  </svg>
                </span>
                <span className="m-cta-div" />
                <span className="m-cta-copy">
                  <strong>{cfg.createBtnLabel}</strong>
                  <small>Asigna un técnico {isST ? 'de Sistemas' : ''} y un establecimiento</small>
                </span>
                <span className="m-cta-chev">›</span>
              </button>
            )}

            <button type="button" className={`m-big-cta ${esAdmin ? 'sand' : 'dark'}`} onClick={() => setView('novedad')}>
              <span className={`m-cta-ico ${esAdmin ? 'tri-dark' : 'circle-light'}`} aria-hidden="true">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="#3D2114" stroke={esAdmin ? '#EAD8C3' : '#3D2114'} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                  <line x1="12" y1="9" x2="12" y2="13" stroke="#FDF8F3" strokeWidth="2.2" />
                  <line x1="12" y1="17" x2="12.01" y2="17" stroke="#FDF8F3" strokeWidth="2.4" />
                </svg>
              </span>
              <span className="m-cta-div" />
              <span className="m-cta-copy">
                <strong>{esAdmin || esTecnicoArea ? cfg.novedadBtnLabel : cfg.requesterCtaLabel}</strong>
                <small>
                  {esAdmin || esTecnicoArea
                    ? `Genera un ticket ${cfg.prefijo} pendiente de asignación`
                    : cfg.requesterCtaSub}
                </small>
              </span>
              <span className="m-cta-chev">›</span>
            </button>
          </div>

          {/* ================= PANTALLA PRINCIPAL DEL ADMINISTRADOR / JEFE ================= */}
          {esAdmin ? (
            <>
              <div className="m-kpi-grid">
                <button
                  type="button"
                  className="m-kpi-card"
                  onClick={() => { clearFilters(); setView('tickets'); }}
                >
                  <div className="m-kpi-ico brown">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                      <path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z" />
                    </svg>
                  </div>
                  <div className="m-kpi-data">
                    <span>Tickets {cfg.prefijo}</span>
                    <strong>{stats.total || 0}</strong>
                  </div>
                </button>

                <button
                  type="button"
                  className="m-kpi-card warm"
                  onClick={() => { clearFilters(); setFEstado('Pendiente'); setView('tickets'); }}
                >
                  <div className="m-kpi-ico amber">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                      <circle cx="12" cy="12" r="9" />
                      <polyline points="12 7 12 12 15 14" />
                    </svg>
                  </div>
                  <div className="m-kpi-data">
                    <span>Pendientes</span>
                    <strong>{pendientesTotal}</strong>
                  </div>
                </button>

                <button
                  type="button"
                  className="m-kpi-card sand"
                  onClick={() => { clearFilters(); setFEstado('En proceso'); setView('tickets'); }}
                >
                  <div className="m-kpi-ico gold">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                      <circle cx="12" cy="12" r="3" />
                      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
                    </svg>
                  </div>
                  <div className="m-kpi-data">
                    <span>En proceso</span>
                    <strong>{enProcesoTotal}</strong>
                  </div>
                </button>

                <button
                  type="button"
                  className="m-kpi-card sage"
                  onClick={() => { clearFilters(); setFEstado('Resuelto'); setView('tickets'); }}
                >
                  <div className="m-kpi-ico green">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  </div>
                  <div className="m-kpi-data">
                    <span>Resueltos</span>
                    <strong>{resueltosTotal}</strong>
                  </div>
                </button>
              </div>

              {stats.vencidos > 0 && (
                <div className="m-overdue-banner" onClick={() => setView('tickets')}>
                  <span>🚨 Tienes <strong>{stats.vencidos} ticket(s) {cfg.prefijo} vencido(s)</strong> con fecha programada superada.</span>
                  <strong>Revisar ›</strong>
                </div>
              )}

              <div className="m-home-columns">
                <div className="m-col-main">
                  {/* SOLICITUDES Y NOVEDADES POR ASIGNAR */}
                  <section className="m-section">
                    <div className="m-sec-head">
                      <div className="m-sec-title">
                        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="#3D2114" strokeWidth="2.2">
                          <path d="M3 11l18-5v12L3 14v-3z" />
                          <path d="M11.6 16.8a3 3 0 1 1-5.8-1.6" />
                        </svg>
                        <h2>{isST ? 'Solicitudes y novedades TI por asignar' : 'Novedades por asignar'}</h2>
                      </div>
                      <span className="m-count-badge">{novedadesSinAsignar.length}</span>
                    </div>

                    {novedadesSinAsignar.length === 0 ? (
                      <div className="m-empty-compact">
                        No hay {isST ? 'solicitudes o novedades TI' : 'novedades'} pendientes de asignación en este momento.
                      </div>
                    ) : (
                      <div className="m-nov-list">
                        {novedadesSinAsignar.map((nv) => {
                          const imgs = parseEvidencias(nv.evidencias);
                          return (
                            <article
                              key={nv.id}
                              className="m-nov-item"
                              onClick={() => openTicketDetail(nv.id)}
                            >
                              <div className="m-nov-thumb">
                                {imgs.length > 0 ? (
                                  <img src={imgs[0]} alt={`Evidencia ${nv.id}`} />
                                ) : (
                                  <div className="m-nov-placeholder" aria-hidden="true">
                                    {isST ? (
                                      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#7C5842" strokeWidth="1.9">
                                        <rect x="2" y="3" width="20" height="14" rx="2" ry="2" />
                                        <line x1="8" y1="21" x2="16" y2="21" />
                                        <line x1="12" y1="17" x2="12" y2="21" />
                                      </svg>
                                    ) : (
                                      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#7C5842" strokeWidth="1.9">
                                        <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
                                      </svg>
                                    )}
                                  </div>
                                )}
                              </div>

                              <div className="m-nov-info">
                                <div className="m-nov-pdv">
                                  {nv.id} · {nv.pdv_nombre || 'Sin establecimiento'}
                                </div>
                                <p className="m-nov-desc">{nv.descripcion}</p>
                                <div className="m-nov-meta">
                                  {nv.tipo_problema && <span>🏷️ {nv.tipo_problema} ·</span>}
                                  {nv.equipo_id && <span>💻 {nv.equipo_id}{nv.equipo_nombre ? ` (${nv.equipo_nombre})` : ''} ·</span>}
                                  <span>📅 {fmtRelativeDate(nv.fecha_registro)}</span>
                                  <span>· 👤 {nv.usuario_registro_nombre || 'Usuario'}</span>
                                </div>
                              </div>

                              <div className="m-nov-cta">
                                <button
                                  type="button"
                                  className="m-btn-assign"
                                  onClick={(e) => openAssignFor(nv, e)}
                                >
                                  Asignar técnico
                                </button>
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    )}
                  </section>

                  {/* TICKETS RECIENTES */}
                  <section className="m-section">
                    <div className="m-sec-head">
                      <div className="m-sec-title">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#3D2114" strokeWidth="2.2">
                          <rect x="3" y="4" width="18" height="16" rx="2" />
                          <line x1="7" y1="9" x2="17" y2="9" />
                          <line x1="7" y1="13" x2="17" y2="13" />
                        </svg>
                        <h2>Tickets {cfg.prefijo} recientes</h2>
                      </div>
                      <button type="button" className="m-text-link" onClick={() => setView('tickets')}>
                        Ver todos ›
                      </button>
                    </div>

                    {!initialized && loading ? (
                      <div className="m-empty-compact">Cargando tickets {cfg.prefijo}...</div>
                    ) : tickets.length === 0 ? (
                      <div className="m-empty-compact">Aún no hay tickets {cfg.prefijo} registrados.</div>
                    ) : (
                      <div className="m-recent-list">
                        {tickets.slice(0, 6).map((t) => {
                          const st = ESTADOS_META[t.estado] || ESTADOS_META.Pendiente;
                          return (
                            <div
                              key={t.id}
                              className="m-recent-row"
                              onClick={() => openTicketDetail(t.id)}
                            >
                              <div className="m-rec-left">
                                <strong>{t.id}</strong>
                                <span>{t.pdv_nombre || 'Sin punto'}</span>
                              </div>
                              <div className="m-rec-mid">
                                <div className="m-rec-desc">{t.descripcion}</div>
                                <div className="m-rec-tech">
                                  {t.equipo_id ? `💻 ${t.equipo_id} · ` : ''}👤 {t.tecnico_nombre || 'Sin asignar'} · {fmtDateShort(t.fecha_registro).split(' · ')[0]}
                                </div>
                              </div>
                              <span className="m-badge" style={{ background: st.bg, color: st.color }}>
                                {st.label}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </section>
                </div>

                {/* Columna lateral: Carga de Técnicos del área */}
                <aside className="m-col-side">
                  <section className="m-section m-side-box">
                    <div className="m-sec-head">
                      <div className="m-sec-title">
                        <h2>{isST ? '👨‍💻 Técnicos de Sistemas' : '👷 Carga de técnicos'}</h2>
                      </div>
                      <button type="button" className="m-text-link" onClick={() => setView('tecnicos')}>
                        Gestionar ›
                      </button>
                    </div>

                    <div className="m-tech-mini-list">
                      {tecnicos.slice(0, 6).map((tec) => {
                        const activos = (tec.pendientes || 0) + (tec.en_proceso || 0) + (tec.en_espera_repuestos || 0);
                        return (
                          <div
                            key={tec.id}
                            className="m-tech-mini-row"
                            onClick={() => {
                              clearFilters();
                              setFTecnico(String(tec.id));
                              setView('tickets');
                            }}
                          >
                            <div className="m-tech-avatar">{String(tec.nombre || 'T').slice(0, 2).toUpperCase()}</div>
                            <div className="m-tech-mini-info">
                              <strong>{tec.nombre}</strong>
                              <span>{tec.resueltos || 0} resueltos</span>
                            </div>
                            <span className={`m-load-pill ${activos > 0 ? 'busy' : 'free'}`}>
                              {activos} activo{activos === 1 ? '' : 's'}
                            </span>
                          </div>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      className="m-btn-outline-full"
                      onClick={() => setView('tecnicos')}
                    >
                      Ir a asignación de técnicos →
                    </button>
                  </section>
                </aside>
              </div>
            </>
          ) : (
            /* ================= PANTALLA PRINCIPAL DE TÉCNICO O SOLICITANTE / PDV ================= */
            <>
              <div className="m-tech-kpis">
                <div className="m-kpi-card">
                  <div className="m-kpi-data">
                    <span>{esTecnicoArea ? 'Asignados' : `Tickets ${cfg.prefijo}`}</span>
                    <strong>{listaNoAdmin.length}</strong>
                  </div>
                </div>
                <div className="m-kpi-card warm">
                  <div className="m-kpi-data">
                    <span>Pendientes</span>
                    <strong>{misPendientes.length}</strong>
                  </div>
                </div>
                <div className="m-kpi-card sand">
                  <div className="m-kpi-data">
                    <span>En proceso</span>
                    <strong>{misEnProceso.length}</strong>
                  </div>
                </div>
                <div className="m-kpi-card sage">
                  <div className="m-kpi-data">
                    <span>Resueltos</span>
                    <strong>{misResueltos.length}</strong>
                  </div>
                </div>
              </div>

              <section className="m-section">
                <div className="m-sec-head">
                  <div className="m-sec-title">
                    <h2>{esTecnicoArea ? `🛠️ Mis trabajos ${cfg.prefijo} asignados` : `🎫 Mis solicitudes y tickets ${cfg.prefijo}`}</h2>
                  </div>
                  <button type="button" className="m-text-link" onClick={() => { setTicketScope('mios'); setView('tickets'); }}>
                    Ver historial ›
                  </button>
                </div>

                {!initialized && loading ? (
                  <div className="m-empty-compact">Cargando tickets {cfg.prefijo}...</div>
                ) : listaNoAdmin.length === 0 ? (
                  <div className="m-empty-compact">
                    {esTecnicoArea
                      ? `No tienes trabajos ${cfg.prefijo} pendientes asignados en este momento.`
                      : `Aún no has registrado solicitudes en ${cfg.title}. Usa el botón "${cfg.requesterCtaLabel}" para crear un ticket ${cfg.prefijo}.`}
                  </div>
                ) : (
                  <div className="m-cards-grid">
                    {listaNoAdmin.map((t) => {
                      const st = ESTADOS_META[t.estado] || ESTADOS_META.Asignado;
                      const pr = PRIORIDADES_META[t.prioridad] || PRIORIDADES_META.Media;
                      const isAssignedToMe = t.tecnico_id === user?.id;
                      const isDone = ['Resuelto', 'Cerrado', 'Finalizado', 'Cancelado'].includes(t.estado);
                      return (
                        <article key={t.id} className="m-tcard" onClick={() => openTicketDetail(t.id)}>
                          <div className="m-tcard-top">
                            <div className="m-tcard-id">
                              <strong>{t.id}</strong>
                              <span className="m-badge" style={{ background: pr.bg, color: pr.color }}>{t.prioridad}</span>
                            </div>
                            <span className="m-badge" style={{ background: st.bg, color: st.color }}>{st.label}</span>
                          </div>

                          <div className="m-tcard-pdv">📍 {t.pdv_nombre || 'Establecimiento'}</div>
                          {t.equipo_id && (
                            <div className="m-eq-chip">
                              💻 {t.equipo_id}{t.equipo_nombre ? ` · ${t.equipo_nombre}` : ''}
                            </div>
                          )}
                          <p className="m-tcard-desc">{t.descripcion}</p>

                          <div className="m-tcard-meta">
                            <span>🔧 {t.tipo_problema || t.tipo_mantenimiento}</span>
                            <span>👷 {t.tecnico_nombre || 'Por asignar'}</span>
                            <span>📅 {fmtDateShort(t.fecha_registro).split(' · ')[0]}</span>
                          </div>

                          <div className="m-tcard-actions" onClick={(e) => e.stopPropagation()}>
                            <button type="button" className="m-btn-touch sec" onClick={() => openTicketDetail(t.id)}>
                              Ver detalle
                            </button>
                            {isAssignedToMe && t.estado === 'Asignado' && (
                              <button type="button" className="m-btn-touch primary" onClick={(e) => quickStartTicket(t, e)}>
                                Iniciar trabajo
                              </button>
                            )}
                            {isAssignedToMe && !isDone && t.estado !== 'Asignado' && (
                              <button type="button" className="m-btn-touch primary" onClick={(e) => openWorkFor(t, e)}>
                                Actualizar / Resolver
                              </button>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      )}

      {/* =====================================================================
          VISTA 2: LISTADO DE TICKETS (TABLA EN ESCRITORIO / TARJETAS EN MÓVIL)
      ===================================================================== */}
      {view === 'tickets' && (
        <div className="m-view">
          <div className="m-list-toolbar">
            {esAdmin && (
              <div className="m-scope-pills">
                <button
                  type="button"
                  className={ticketScope === 'todos' ? 'active' : ''}
                  onClick={() => setTicketScope('todos')}
                >
                  Todos ({stats.total || 0})
                </button>
                <button
                  type="button"
                  className={ticketScope === 'novedades' ? 'active' : ''}
                  onClick={() => setTicketScope('novedades')}
                >
                  {isST ? 'Solicitudes / Novedades' : 'Novedades'}
                </button>
                <button
                  type="button"
                  className={ticketScope === 'mios' ? 'active' : ''}
                  onClick={() => setTicketScope('mios')}
                >
                  Mis asignados ({misAsignados.length})
                </button>
              </div>
            )}

            <div className="m-search-row">
              <div className="m-search-box">
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#7A6A60" strokeWidth="2.2">
                  <circle cx="11" cy="11" r="8" />
                  <line x1="21" y1="21" x2="16.65" y2="16.65" />
                </svg>
                <input
                  type="search"
                  placeholder={isST ? 'Buscar por ST-xxxx, equipo EQ-xxxx, descripción o punto...' : 'Buscar por MT-xxxx, descripción o punto...'}
                  value={fSearch}
                  onChange={(e) => setFSearch(e.target.value)}
                />
              </div>

              <button
                type="button"
                className={`m-filter-toggle ${filtersOpen || activeFilterCount > 0 ? 'active' : ''}`}
                onClick={() => setFiltersOpen((v) => !v)}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                  <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
                </svg>
                <span>Filtros{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
              </button>
            </div>

            {filtersOpen && (
              <div className="m-filters-drawer">
                <div className="m-fgrid">
                  <div className="m-fg">
                    <label>Establecimiento</label>
                    <select value={fPdv} onChange={(e) => setFPdv(e.target.value)}>
                      <option value="">Todos los puntos</option>
                      {pdvs.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
                    </select>
                  </div>

                  {esAdmin && (
                    <div className="m-fg">
                      <label>Técnico {cfg.prefijo}</label>
                      <select value={fTecnico} onChange={(e) => setFTecnico(e.target.value)}>
                        <option value="">Todos los técnicos</option>
                        {tecnicos.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
                      </select>
                    </div>
                  )}

                  <div className="m-fg">
                    <label>Estado</label>
                    <select value={fEstado} onChange={(e) => setFEstado(e.target.value)}>
                      <option value="">Todos los estados</option>
                      <option value="Pendiente">Pendiente</option>
                      <option value="Asignado">Asignado</option>
                      <option value="En proceso">En proceso</option>
                      <option value="En espera de repuestos">En espera de repuestos</option>
                      <option value="Resuelto">Resuelto</option>
                      <option value="Cerrado">Cerrado</option>
                    </select>
                  </div>

                  <div className="m-fg">
                    <label>Prioridad</label>
                    <select value={fPrioridad} onChange={(e) => setFPrioridad(e.target.value)}>
                      <option value="">Todas</option>
                      <option value="Baja">Baja</option>
                      <option value="Media">Media</option>
                      <option value="Alta">Alta</option>
                      <option value="Urgente">Urgente</option>
                    </select>
                  </div>

                  <div className="m-fg">
                    <label>Tipo de servicio</label>
                    <select value={fTipo} onChange={(e) => setFTipo(e.target.value)}>
                      <option value="">Todos</option>
                      {cfg.tiposTrabajo.map((tp) => <option key={tp} value={tp}>{tp}</option>)}
                    </select>
                  </div>

                  <div className="m-fg">
                    <label>Desde</label>
                    <input type="date" value={fDesde} onChange={(e) => setFDesde(e.target.value)} />
                  </div>

                  <div className="m-fg">
                    <label>Hasta</label>
                    <input type="date" value={fHasta} onChange={(e) => setFHasta(e.target.value)} />
                  </div>
                </div>

                {activeFilterCount > 0 && (
                  <div style={{ marginTop: '10px', display: 'flex', justifyContent: 'flex-end' }}>
                    <button type="button" className="m-btn-clear" onClick={clearFilters}>
                      Limpiar filtros
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {!initialized && loading ? (
            <div className="m-empty-compact">Cargando listado de tickets {cfg.prefijo}...</div>
          ) : visibleTickets.length === 0 ? (
            <div className="m-empty-compact">No se encontraron tickets {cfg.prefijo} con los criterios seleccionados.</div>
          ) : (
            <>
              {/* TABLA PROFESIONAL — SOLO ESCRITORIO (>= 900px) */}
              <div className="m-desk-table-box">
                <table className="m-table">
                  <thead>
                    <tr>
                      <th># Ticket</th>
                      <th>Establecimiento</th>
                      {isST && <th>Equipo TI</th>}
                      <th>Descripción</th>
                      <th>Tipo</th>
                      <th>Prioridad</th>
                      <th>Técnico</th>
                      <th>Fecha</th>
                      <th>Estado</th>
                      <th style={{ textAlign: 'right' }}>Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleTickets.map((t) => {
                      const st = ESTADOS_META[t.estado] || ESTADOS_META.Pendiente;
                      const pr = PRIORIDADES_META[t.prioridad] || PRIORIDADES_META.Media;
                      return (
                        <tr key={t.id} onClick={() => openTicketDetail(t.id)}>
                          <td style={{ whiteSpace: 'nowrap' }}>
                            <strong className="m-id-link">{t.id}</strong>
                            {t.origen === 'novedad' && <span className="m-nov-tag">{isST ? 'Solicitud' : 'Novedad'}</span>}
                          </td>
                          <td><strong>{t.pdv_nombre || '—'}</strong></td>
                          {isST && (
                            <td style={{ whiteSpace: 'nowrap' }}>
                              {t.equipo_id ? (
                                <span className="m-eq-chip">💻 {t.equipo_id}{t.equipo_nombre ? ` · ${t.equipo_nombre}` : ''}</span>
                              ) : (
                                <span className="m-muted">General / Red</span>
                              )}
                            </td>
                          )}
                          <td className="m-td-desc">
                            <div className="m-clamp-1" title={t.descripcion}>{t.descripcion}</div>
                            {t.tipo_problema && <small>{t.tipo_problema}</small>}
                          </td>
                          <td>{t.tipo_mantenimiento}</td>
                          <td>
                            <span className="m-badge" style={{ background: pr.bg, color: pr.color }}>{t.prioridad}</span>
                          </td>
                          <td>{t.tecnico_nombre || <span className="m-muted">Sin asignar</span>}</td>
                          <td style={{ whiteSpace: 'nowrap' }}>{fmtDateShort(t.fecha_registro).split(' · ')[0]}</td>
                          <td>
                            <span className="m-badge" style={{ background: st.bg, color: st.color }}>{st.label}</span>
                          </td>
                          <td style={{ textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
                            <div className="m-row-btns">
                              <button type="button" className="m-sm-btn" onClick={() => openTicketDetail(t.id)}>
                                Ver detalle
                              </button>
                              {esAdmin ? (
                                <button type="button" className="m-sm-btn coffee" onClick={(e) => openAssignFor(t, e)}>
                                  {t.tecnico_id ? 'Reasignar' : 'Asignar'}
                                </button>
                              ) : (
                                t.tecnico_id === user?.id &&
                                !['Resuelto', 'Cerrado', 'Finalizado'].includes(t.estado) && (
                                  <button type="button" className="m-sm-btn coffee" onClick={(e) => openWorkFor(t, e)}>
                                    Actualizar
                                  </button>
                                )
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* TARJETAS NATIVAS — MÓVIL Y TABLET (< 900px) */}
              <div className="m-mob-cards">
                {visibleTickets.map((t) => {
                  const st = ESTADOS_META[t.estado] || ESTADOS_META.Pendiente;
                  const pr = PRIORIDADES_META[t.prioridad] || PRIORIDADES_META.Media;
                  const canTechUpdate =
                    t.tecnico_id === user?.id && !['Resuelto', 'Cerrado', 'Finalizado', 'Cancelado'].includes(t.estado);

                  return (
                    <article key={t.id} className="m-tcard" onClick={() => openTicketDetail(t.id)}>
                      <div className="m-tcard-top">
                        <div className="m-tcard-id">
                          <strong>{t.id}</strong>
                          {t.origen === 'novedad' && <span className="m-nov-tag">{isST ? 'Solicitud' : 'Novedad'}</span>}
                        </div>
                        <span className="m-badge" style={{ background: st.bg, color: st.color }}>{st.label}</span>
                      </div>

                      <div className="m-tcard-pdv">📍 {t.pdv_nombre || 'Sin establecimiento'}</div>
                      {isST && t.equipo_id && (
                        <div className="m-eq-chip">💻 {t.equipo_id}{t.equipo_nombre ? ` · ${t.equipo_nombre}` : ''}</div>
                      )}
                      <p className="m-tcard-desc">{t.descripcion}</p>

                      <div className="m-tcard-meta">
                        <span className="m-badge" style={{ background: pr.bg, color: pr.color }}>
                          Prioridad {t.prioridad}
                        </span>
                        <span>👷 {t.tecnico_nombre || 'Sin asignar'}</span>
                        <span>📅 {fmtDateShort(t.fecha_registro).split(' · ')[0]}</span>
                      </div>

                      <div className="m-tcard-actions" onClick={(e) => e.stopPropagation()}>
                        <button type="button" className="m-btn-touch sec" onClick={() => openTicketDetail(t.id)}>
                          Ver detalle
                        </button>
                        {esAdmin && (
                          <button type="button" className="m-btn-touch primary" onClick={(e) => openAssignFor(t, e)}>
                            {t.tecnico_id ? 'Reasignar' : 'Asignar técnico'}
                          </button>
                        )}
                        {!esAdmin && canTechUpdate && (
                          <button type="button" className="m-btn-touch primary" onClick={(e) => openWorkFor(t, e)}>
                            Actualizar estado
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* =====================================================================
          VISTA 3: CREAR TICKET (SOLO ADMINISTRADOR / JEFE DEL MÓDULO)
      ===================================================================== */}
      {view === 'crear' && esAdmin && (
        <div className="m-view m-narrow">
          <div className="m-panel">
            <div className="m-panel-head">
              <div>
                <h2>{cfg.createHeading}</h2>
                <p>Genera el consecutivo {cfg.prefijo}-xxxx, fecha, hora (Bogotá) y usuario creador automáticamente.</p>
              </div>
              <button type="button" className="m-back-btn" onClick={() => setView('inicio')}>
                ← Volver
              </button>
            </div>

            <form className="m-vform" onSubmit={handleCreateAdminTicket}>
              <div className="m-fg">
                <label htmlFor="c-pdv">Punto o establecimiento *</label>
                <select
                  id="c-pdv"
                  value={cPdvId}
                  onChange={(e) => {
                    setCPdvId(e.target.value);
                    setCEquipoId('');
                  }}
                  required
                >
                  <option value="">Seleccionar establecimiento...</option>
                  {pdvs.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nombre}{p.ciudad_nombre ? ` (${p.ciudad_nombre})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              {isST && (
                <div className="m-fg">
                  <label htmlFor="c-eq">Equipo de Cómputo / POS / Servidor (opcional)</label>
                  <select id="c-eq" value={cEquipoId} onChange={(e) => setCEquipoId(e.target.value)}>
                    <option value="">General / Red / Software (sin equipo específico)</option>
                    {equiposCrearFiltrados.map((eq) => (
                      <option key={eq.id} value={eq.id}>
                        {eq.id} — {eq.nombre} {[eq.marca, eq.modelo].filter(Boolean).join(' ')}{eq.serie ? ` (Serie: ${eq.serie})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="m-fg">
                <label htmlFor="c-tec">Técnico {isST ? 'de Sistemas ' : ''}asignado</label>
                <select id="c-tec" value={cTecnicoId} onChange={(e) => setCTecnicoId(e.target.value)}>
                  <option value="">Dejar pendiente por asignar</option>
                  {tecnicos.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.nombre} — {t.rol_nombre}
                    </option>
                  ))}
                </select>
              </div>

              <div className="m-form-row2">
                <div className="m-fg">
                  <label htmlFor="c-tipo">{isST ? 'Tipo de servicio TI *' : 'Tipo de mantenimiento *'}</label>
                  <select id="c-tipo" value={cTipo} onChange={(e) => setCTipo(e.target.value)} required>
                    {cfg.tiposTrabajo.map((tp) => <option key={tp} value={tp}>{tp}</option>)}
                  </select>
                </div>

                <div className="m-fg">
                  <label htmlFor="c-prio">Prioridad *</label>
                  <select id="c-prio" value={cPrioridad} onChange={(e) => setCPrioridad(e.target.value)} required>
                    <option value="Baja">Baja</option>
                    <option value="Media">Media</option>
                    <option value="Alta">Alta</option>
                    <option value="Urgente">Urgente</option>
                  </select>
                </div>
              </div>

              <div className="m-fg">
                <label htmlFor="c-fprog">Fecha programada (opcional — sincroniza con Calendario)</label>
                <input id="c-fprog" type="date" value={cFechaProg} onChange={(e) => setCFechaProg(e.target.value)} />
              </div>

              <div className="m-fg">
                <label htmlFor="c-desc">Descripción detallada del requerimiento *</label>
                <textarea
                  id="c-desc"
                  rows={4}
                  required
                  placeholder={isST ? 'Describe la falla de POS, red, impresora, servidor o soporte requerido...' : 'Describe el requerimiento o falla que debe atender el técnico...'}
                  value={cDesc}
                  onChange={(e) => setCDesc(e.target.value)}
                />
              </div>

              <div className="m-fg">
                <label>Fotografías o capturas de evidencia (opcional)</label>
                <label className="m-file-drop">
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={(e) => setCFiles(Array.from(e.target.files || []))}
                  />
                  <span>📷 {cFiles.length > 0 ? `${cFiles.length} imagen(es) seleccionada(s)` : 'Toca aquí para adjuntar fotografías o capturas'}</span>
                </label>
              </div>

              <div className="m-vform-actions">
                <button type="button" className="m-btn-touch sec" onClick={() => setView('inicio')}>
                  Cancelar
                </button>
                <button type="submit" className="m-btn-touch primary" disabled={cSaving}>
                  {cSaving ? `Guardando ${cfg.prefijo}...` : `Crear ticket ${cfg.prefijo}`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =====================================================================
          VISTA 4: REPORTAR NOVEDAD / SOLICITAR SOPORTE (GENERA TICKET ST O MT)
      ===================================================================== */}
      {view === 'novedad' && (
        <div className="m-view m-narrow">
          <div className="m-panel">
            <div className="m-panel-head">
              <div>
                <h2>{esAdmin || esTecnicoArea ? cfg.novedadHeading : cfg.requesterHeading}</h2>
                <p>
                  Se generará automáticamente un número de ticket <strong>{cfg.prefijo}-xxxx</strong> y notificará al área encargada para asignar técnico.
                </p>
              </div>
              <button type="button" className="m-back-btn" onClick={() => setView('inicio')}>
                ← Volver
              </button>
            </div>

            <form className="m-vform" onSubmit={handleReportNovedad}>
              <div className="m-fg">
                <label htmlFor="n-pdv">Punto o establecimiento *</label>
                {esPdv && userPdvId ? (
                  <div className="m-pdv-locked">
                    📍 {pdvs.find((p) => String(p.id) === String(userPdvId))?.nombre || 'Tu Punto de Venta'}
                  </div>
                ) : (
                  <select
                    id="n-pdv"
                    value={nPdvId}
                    onChange={(e) => {
                      setNPdvId(e.target.value);
                      setNEquipoId('');
                    }}
                    required
                  >
                    <option value="">Seleccionar establecimiento...</option>
                    {pdvs.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nombre}{p.ciudad_nombre ? ` (${p.ciudad_nombre})` : ''}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {isST && (
                <div className="m-fg">
                  <label htmlFor="n-eq">Equipo afectado (opcional — Caja, Tomapedido, Servidor, Impresora)</label>
                  <select id="n-eq" value={nEquipoId} onChange={(e) => setNEquipoId(e.target.value)}>
                    <option value="">Sin equipo específico (Internet / Red / Aloha / Cuenta / Otro)</option>
                    {equiposNovedadFiltrados.map((eq) => (
                      <option key={eq.id} value={eq.id}>
                        {eq.id} — {eq.nombre} {[eq.marca, eq.modelo].filter(Boolean).join(' ')}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className={esTecnicoArea ? '' : 'm-form-row2'}>
                <div className="m-fg">
                  <label htmlFor="n-prob">{isST ? 'Categoría de Sistemas TI *' : 'Tipo de problema *'}</label>
                  <select id="n-prob" value={nTipoProblema} onChange={(e) => setNTipoProblema(e.target.value)} required>
                    <option value="">Seleccionar categoría...</option>
                    {cfg.tiposProblema.map((tp) => <option key={tp} value={tp}>{tp}</option>)}
                  </select>
                </div>

                {!esTecnicoArea && (
                  <div className="m-fg">
                    <label htmlFor="n-prio">Nivel de urgencia</label>
                    <select id="n-prio" value={nPrioridad} onChange={(e) => setNPrioridad(e.target.value)}>
                      <option value="Media">Normal / Media</option>
                      <option value="Alta">Alta (afecta operación)</option>
                      <option value="Urgente">Urgente (punto detenido)</option>
                    </select>
                  </div>
                )}
              </div>

              <div className="m-fg">
                <label htmlFor="n-desc">Descripción detallada *</label>
                <textarea
                  id="n-desc"
                  rows={4}
                  required
                  placeholder={isST ? 'Explica qué ocurre (ej. Caja 1 no imprime comanda, error en Aloha, caída de red)...' : 'Explica claramente el daño o situación encontrada...'}
                  value={nDesc}
                  onChange={(e) => setNDesc(e.target.value)}
                />
              </div>

              <div className="m-fg">
                <label>Fotografías o capturas de pantalla (opcional)</label>
                <label className="m-file-drop">
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={(e) => setNFiles(Array.from(e.target.files || []))}
                  />
                  <span>📷 {nFiles.length > 0 ? `${nFiles.length} imagen(es) adjunta(s)` : 'Tomar foto o adjuntar captura del error'}</span>
                </label>
              </div>

              <div className="m-vform-actions">
                <button type="submit" className="m-btn-touch primary full" disabled={nSaving}>
                  {nSaving ? `Generando ticket ${cfg.prefijo}...` : `Enviar y generar ticket ${cfg.prefijo}`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =====================================================================
          VISTA 5: ADMINISTRACIÓN Y ASIGNACIÓN DE TÉCNICOS DEL MÓDULO
      ===================================================================== */}
      {view === 'tecnicos' && esAdmin && (
        <div className="m-view">
          <div className="m-sec-head">
            <div className="m-sec-title">
              <h2>{isST ? '👨‍💻 Técnicos de Sistemas (ST) y carga de trabajo' : '👷 Técnicos de Mantenimiento (MT) y carga de trabajo'}</h2>
            </div>
            <button type="button" className="m-back-btn" onClick={() => setView('inicio')}>
              ← Inicio
            </button>
          </div>

          <div className="m-tech-cards-grid">
            {tecnicos.map((tec) => {
              const activos = (tec.pendientes || 0) + (tec.en_proceso || 0) + (tec.en_espera_repuestos || 0);
              return (
                <article key={tec.id} className="m-tech-card">
                  <div className="m-tech-card-head">
                    <div className="m-tech-avatar lg">{String(tec.nombre || 'T').slice(0, 2).toUpperCase()}</div>
                    <div>
                      <strong>{tec.nombre}</strong>
                      <span>{tec.rol_nombre}</span>
                    </div>
                  </div>

                  <div className="m-tech-metrics">
                    <div><span>Asignados</span><strong>{tec.total_asignados || 0}</strong></div>
                    <div><span>Pendientes</span><strong>{tec.pendientes || 0}</strong></div>
                    <div><span>En proceso</span><strong>{tec.en_proceso || 0}</strong></div>
                    <div><span>Resueltos</span><strong style={{ color: '#1B6535' }}>{tec.resueltos || 0}</strong></div>
                  </div>

                  <button
                    type="button"
                    className="m-btn-touch sec full"
                    onClick={() => {
                      clearFilters();
                      setFTecnico(String(tec.id));
                      setView('tickets');
                    }}
                  >
                    Ver tickets {cfg.prefijo} y reasignar ({activos} activos)
                  </button>
                </article>
              );
            })}
          </div>
        </div>
      )}

      {/* =====================================================================
          VISTA 6: INDICADORES Y REPORTES DEL MÓDULO
      ===================================================================== */}
      {view === 'reportes' && (
        <div className="m-view">
          <div className="m-panel">
            <div className="m-panel-head">
              <div>
                <h2>📈 Indicadores y reportes · {cfg.prefijo}</h2>
                <p>Métricas exclusivas de {cfg.title} en tiempo real.</p>
              </div>
              <button type="button" className="m-btn-assign" onClick={handleExportExcel}>
                Exportar Excel
              </button>
            </div>

            <div className="m-fgrid" style={{ marginBottom: '16px' }}>
              <div className="m-fg">
                <label>Desde</label>
                <input type="date" value={repDesde} onChange={(e) => setRepDesde(e.target.value)} />
              </div>
              <div className="m-fg">
                <label>Hasta</label>
                <input type="date" value={repHasta} onChange={(e) => setRepHasta(e.target.value)} />
              </div>
              <div className="m-fg">
                <label>Establecimiento</label>
                <select value={repPdv} onChange={(e) => setRepPdv(e.target.value)}>
                  <option value="">Todos</option>
                  {pdvs.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
                </select>
              </div>
              <div className="m-fg">
                <label>Origen</label>
                <select value={repOrigen} onChange={(e) => setRepOrigen(e.target.value)}>
                  <option value="">Todos</option>
                  <option value="admin">Administración</option>
                  <option value="novedad">{isST ? 'Solicitudes / Novedades' : 'Novedades técnicos'}</option>
                </select>
              </div>
            </div>

            {repLoading && !repData ? (
              <div className="m-empty-compact">Calculando indicadores {cfg.prefijo}...</div>
            ) : repData && (
              <>
                <div className="m-kpi-grid" style={{ marginBottom: '18px' }}>
                  <div className="m-kpi-card"><div className="m-kpi-data"><span>Total {cfg.prefijo}</span><strong>{repData.resumen?.total || 0}</strong></div></div>
                  <div className="m-kpi-card"><div className="m-kpi-data"><span>Por Jefatura</span><strong>{repData.resumen?.total_admin || 0}</strong></div></div>
                  <div className="m-kpi-card warm"><div className="m-kpi-data"><span>{isST ? 'Solicitudes' : 'Novedades'}</span><strong>{repData.resumen?.total_novedades || 0}</strong></div></div>
                  <div className="m-kpi-card sage"><div className="m-kpi-data"><span>Resueltos</span><strong>{(repData.resumen?.resueltos || 0) + (repData.resumen?.cerrados || 0)}</strong></div></div>
                </div>

                {mounted && (repData.porMes || []).length > 0 && (
                  <div style={{ width: '100%', height: 260, marginBottom: '18px' }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={repData.porMes}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#EDE2D5" />
                        <XAxis dataKey="mes" tick={{ fontSize: 12, fill: '#3D2114' }} />
                        <YAxis tick={{ fontSize: 12, fill: '#3D2114' }} />
                        <RechartsTooltip />
                        <Legend />
                        <Bar dataKey="total" name={`Total ${cfg.prefijo}`} fill="#6B3A2A" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="resueltos" name="Resueltos" fill="#2E7D47" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="novedades" name={isST ? 'Solicitudes' : 'Novedades'} fill="#D4A847" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}

                <div className="m-rep-lists">
                  <div>
                    <h3 className="m-subhead">Por establecimiento</h3>
                    {(repData.porPdv || []).map((r) => (
                      <div key={r.establecimiento} className="m-stat-line">
                        <span>{r.establecimiento}</span>
                        <strong>{r.cantidad} ({r.resueltos} resueltos)</strong>
                      </div>
                    ))}
                  </div>
                  <div>
                    <h3 className="m-subhead">Por técnico {cfg.prefijo}</h3>
                    {(repData.porTecnico || []).map((r) => (
                      <div key={r.tecnico} className="m-stat-line">
                        <span>{r.tecnico}</span>
                        <strong>{r.cantidad} ({r.resueltos} resueltos)</strong>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          VISTA 7: PERFIL (4ª OPCIÓN DE LA BARRA INFERIOR MÓVIL)
      ===================================================================== */}
      {view === 'perfil' && (
        <div className="m-view m-narrow">
          <div className="m-panel">
            <div className="m-profile-header">
              <div className="m-profile-avatar">
                {user?.avatar ? (
                  <img src={user.avatar} alt={user.nombre} />
                ) : (
                  String(user?.nombre || 'CW').slice(0, 2).toUpperCase()
                )}
              </div>
              <div>
                <h2>{String(user?.nombre || 'Usuario').replace(/\|/g, '').trim()}</h2>
                <p>{user?.rol_nombre || (esAdmin ? `Jefatura ${cfg.prefijo}` : `Equipo ${cfg.prefijo}`)}</p>
                <small>{user?.email || ''}</small>
              </div>
            </div>

            <div className="m-tech-metrics" style={{ margin: '16px 0' }}>
              <div><span>{esTecnicoArea ? 'Mis asignados' : 'Reportados'}</span><strong>{esTecnicoArea ? misAsignados.length : misReportados.length}</strong></div>
              <div><span>En proceso</span><strong>{misEnProceso.length}</strong></div>
              <div><span>Resueltos</span><strong>{misResueltos.length}</strong></div>
              <div><span>Novedades</span><strong>{misNovedadesReportadas.length}</strong></div>
            </div>

            <div className="m-profile-links">
              {esAdmin && (
                <button type="button" className="m-prof-item" onClick={() => setView('tecnicos')}>
                  <span>{isST ? '👨‍💻 Asignación y carga de técnicos TI' : '👷 Asignación y carga de técnicos'}</span>
                  <span>›</span>
                </button>
              )}
              {canSeeIndicadores && (
                <button type="button" className="m-prof-item" onClick={() => setView('reportes')}>
                  <span>📈 Indicadores {cfg.prefijo} y exportación Excel</span>
                  <span>›</span>
                </button>
              )}
              {isST && canSeeEquipos && (
                <button type="button" className="m-prof-item" onClick={() => router.push('/equipos')}>
                  <span>📷 Inventario y Escáner QR de Equipos TI</span>
                  <span>›</span>
                </button>
              )}
              {isST && canSeeActas && (
                <button type="button" className="m-prof-item" onClick={() => router.push('/equipos/entrega')}>
                  <span>📄 Actas de Entrega TI (TEC-F-03)</span>
                  <span>›</span>
                </button>
              )}
              <button
                type="button"
                className="m-prof-item"
                onClick={() => window.dispatchEvent(new CustomEvent('crepes-open-avatar'))}
              >
                <span>📷 Cambiar foto de perfil</span>
                <span>›</span>
              </button>
              <button
                type="button"
                className="m-prof-item"
                onClick={() => window.dispatchEvent(new CustomEvent('crepes-open-password'))}
              >
                <span>🔒 Cambiar mi contraseña</span>
                <span>›</span>
              </button>
              <button type="button" className="m-prof-item" onClick={() => router.push('/dashboard')}>
                <span>🏠 Ir al panel general Crepes en Punto</span>
                <span>›</span>
              </button>
              <button type="button" className="m-prof-item danger" onClick={handleLogout}>
                <span>🚪 Cerrar sesión</span>
                <span>›</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          BARRA DE NAVEGACIÓN INFERIOR FIJA EN MÓVIL (4 OPCIONES)
      ===================================================================== */}
      <nav className="m-bottom-nav" aria-label={`Navegación móvil de ${cfg.title}`}>
        <button
          type="button"
          className={`m-bnav-btn ${view === 'inicio' ? 'active' : ''}`}
          onClick={() => setView('inicio')}
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill={view === 'inicio' ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2">
            <path d="M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6h-5v6H4a1 1 0 0 1-1-1v-9.5z" />
          </svg>
          <span>Inicio</span>
        </button>

        <button
          type="button"
          className={`m-bnav-btn ${view === 'tickets' || view === 'crear' ? 'active' : ''}`}
          onClick={() => setView('tickets')}
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z" />
            <line x1="9" y1="10" x2="15" y2="10" />
            <line x1="9" y1="14" x2="15" y2="14" />
          </svg>
          <span>Tickets {cfg.prefijo}</span>
        </button>

        <button
          type="button"
          className={`m-bnav-btn ${view === 'novedad' ? 'active' : ''}`}
          onClick={() => setView('novedad')}
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M3 11l18-5v12L3 14v-3z" />
            <path d="M11.6 16.8a3 3 0 1 1-5.8-1.6" />
          </svg>
          <span>{esAdmin || esTecnicoArea ? 'Novedad' : 'Solicitar'}</span>
        </button>

        <button
          type="button"
          className={`m-bnav-btn ${view === 'perfil' || view === 'tecnicos' || view === 'reportes' ? 'active' : ''}`}
          onClick={() => setView('perfil')}
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
            <circle cx="12" cy="7" r="4" />
          </svg>
          <span>Perfil</span>
        </button>
      </nav>

      {/* =====================================================================
          MODAL / BOTTOM-SHEET: DETALLE DEL TICKET E HISTORIAL
      ===================================================================== */}
      {detailModal && (
        <div className="m-sheet-backdrop" onClick={() => setDetailModal(null)}>
          <div className="m-sheet lg" onClick={(e) => e.stopPropagation()}>
            <div className="m-sheet-handle" />
            <div className="m-sheet-head">
              <h3>{detailModal.ticket ? `Ticket ${detailModal.ticket.id}` : 'Cargando...'}</h3>
              <button type="button" className="m-sheet-close" onClick={() => setDetailModal(null)} aria-label="Cerrar">✕</button>
            </div>

            <div className="m-sheet-body">
              {detailLoading || !detailModal.ticket ? (
                <div className="m-empty-compact">Cargando detalle...</div>
              ) : (() => {
                const tk = detailModal.ticket;
                const st = ESTADOS_META[tk.estado] || ESTADOS_META.Pendiente;
                const pr = PRIORIDADES_META[tk.prioridad] || PRIORIDADES_META.Media;
                const imgs = parseEvidencias(tk.evidencias);
                return (
                  <div className="m-det-stack">
                    <div className="m-det-badges">
                      <span className="m-badge" style={{ background: st.bg, color: st.color }}>{st.label}</span>
                      <span className="m-badge" style={{ background: pr.bg, color: pr.color }}>Prioridad {tk.prioridad}</span>
                      {tk.origen === 'novedad' && <span className="m-nov-tag">{isST ? 'Solicitud / Novedad TI' : 'Novedad de Campo'}</span>}
                    </div>

                    <div className="m-det-grid">
                      <div><span>Establecimiento</span><strong>{tk.pdv_nombre || '—'}</strong></div>
                      <div><span>Técnico asignado</span><strong>{tk.tecnico_nombre || 'Sin asignar'}</strong></div>
                      <div><span>Tipo</span><strong>{tk.tipo_mantenimiento}{tk.tipo_problema ? ` · ${tk.tipo_problema}` : ''}</strong></div>
                      <div><span>Fecha creación</span><strong>{fmtDateShort(tk.fecha_registro)}</strong></div>
                      <div><span>Registrado por</span><strong>{tk.usuario_registro_nombre || '—'}</strong></div>
                      {tk.fecha_programada && <div><span>Programado</span><strong>{tk.fecha_programada}</strong></div>}
                    </div>

                    {tk.equipo_id && (
                      <div className="m-det-equipo-card">
                        <div>
                          <span>💻 Equipo TI vinculado</span>
                          <strong>{tk.equipo_id} · {tk.equipo_nombre || 'Equipo'}</strong>
                          <small>{[tk.equipo_marca, tk.equipo_modelo, tk.equipo_serie ? `Serie: ${tk.equipo_serie}` : ''].filter(Boolean).join(' · ')}</small>
                        </div>
                        {canSeeEquipos && (
                          <button
                            type="button"
                            className="m-sm-btn coffee"
                            onClick={() => router.push(`/equipos?id=${encodeURIComponent(tk.equipo_id)}`)}
                          >
                            Hoja de Vida →
                          </button>
                        )}
                      </div>
                    )}

                    <div className="m-det-box">
                      <span>Descripción del requerimiento</span>
                      <p>{tk.descripcion}</p>
                    </div>

                    {tk.solucion_aplicada && (
                      <div className="m-det-box ok">
                        <span>✅ Solución aplicada</span>
                        <p>{tk.solucion_aplicada}</p>
                      </div>
                    )}

                    {tk.observaciones && (
                      <div className="m-det-box">
                        <span>Observaciones</span>
                        <p style={{ fontSize: '0.84rem' }}>{tk.observaciones}</p>
                      </div>
                    )}

                    {imgs.length > 0 && (
                      <div>
                        <div className="m-det-lbl">Evidencias adjuntas ({imgs.length})</div>
                        <div className="m-photo-strip">
                          {imgs.map((url, idx) => (
                            <a key={idx} href={url} target="_blank" rel="noreferrer">
                              <img src={url} alt={`Evidencia ${idx + 1}`} />
                            </a>
                          ))}
                        </div>
                      </div>
                    )}

                    <div>
                      <div className="m-det-lbl">Historial del ticket</div>
                      <div className="m-timeline">
                        {detailModal.historial.map((h) => (
                          <div key={h.id} className="m-tl-row">
                            <span className="m-tl-dot" />
                            <div>
                              <strong>{h.accion}</strong>
                              {h.estado_nuevo ? ` → ${h.estado_nuevo}` : ''}
                              <small>{h.user_nombre || 'Sistema'} · {fmtDateShort(h.created_at)}</small>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="m-sheet-actions">
                      {esAdmin && (
                        <button type="button" className="m-btn-touch sec" onClick={() => openAssignFor(tk)}>
                          {tk.tecnico_id ? 'Reasignar técnico' : 'Asignar técnico'}
                        </button>
                      )}
                      {esAdmin && (tk.estado === 'Resuelto' || tk.estado === 'Finalizado') && (
                        <button type="button" className="m-btn-touch primary" onClick={() => quickCloseTicket(tk)}>
                          Cerrar ticket
                        </button>
                      )}
                      {(esAdmin || tk.tecnico_id === user?.id) && tk.estado !== 'Cerrado' && (
                        <button type="button" className="m-btn-touch primary" onClick={() => openWorkFor(tk)}>
                          Actualizar estado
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
          MODAL / BOTTOM-SHEET: ASIGNAR O REASIGNAR TÉCNICO
      ===================================================================== */}
      {assignModal && esAdmin && (
        <div className="m-sheet-backdrop" onClick={() => setAssignModal(null)}>
          <div className="m-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="m-sheet-handle" />
            <div className="m-sheet-head">
              <h3>{assignModal.tecnico_id ? 'Reasignar técnico' : 'Asignar técnico'} · {assignModal.id}</h3>
              <button type="button" className="m-sheet-close" onClick={() => setAssignModal(null)} aria-label="Cerrar">✕</button>
            </div>

            <form className="m-sheet-body m-vform" onSubmit={handleAssignSubmit}>
              <div className="m-det-box" style={{ marginBottom: '4px' }}>
                <span>{assignModal.pdv_nombre || 'Establecimiento'}{assignModal.equipo_id ? ` · 💻 ${assignModal.equipo_id}` : ''}</span>
                <p style={{ fontSize: '0.85rem' }}>{assignModal.descripcion}</p>
              </div>

              <div className="m-fg">
                <label>Seleccionar técnico {isST ? 'de Sistemas ' : ''}responsable *</label>
                <select
                  value={assignForm.tecnico_id}
                  onChange={(e) => setAssignForm({ ...assignForm, tecnico_id: e.target.value })}
                  required
                >
                  <option value="">Elegir técnico...</option>
                  {tecnicos.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.nombre} ({(t.pendientes || 0) + (t.en_proceso || 0)} activos)
                    </option>
                  ))}
                </select>
              </div>

              <div className="m-form-row2">
                <div className="m-fg">
                  <label>Prioridad</label>
                  <select
                    value={assignForm.prioridad}
                    onChange={(e) => setAssignForm({ ...assignForm, prioridad: e.target.value })}
                  >
                    <option value="Baja">Baja</option>
                    <option value="Media">Media</option>
                    <option value="Alta">Alta</option>
                    <option value="Urgente">Urgente</option>
                  </select>
                </div>

                <div className="m-fg">
                  <label>Fecha programada</label>
                  <input
                    type="date"
                    value={assignForm.fecha_programada}
                    onChange={(e) => setAssignForm({ ...assignForm, fecha_programada: e.target.value })}
                  />
                </div>
              </div>

              <div className="m-fg">
                <label>Indicaciones (opcional)</label>
                <textarea
                  rows={2}
                  placeholder="Instrucciones o notas para el técnico..."
                  value={assignForm.observaciones_asignacion}
                  onChange={(e) => setAssignForm({ ...assignForm, observaciones_asignacion: e.target.value })}
                />
              </div>

              <div className="m-sheet-actions">
                <button type="button" className="m-btn-touch sec" onClick={() => setAssignModal(null)}>
                  Cancelar
                </button>
                <button type="submit" className="m-btn-touch primary" disabled={modalSaving}>
                  {modalSaving ? 'Asignando...' : 'Confirmar asignación'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL / BOTTOM-SHEET: ACTUALIZAR ESTADO Y SOLUCIÓN
      ===================================================================== */}
      {workModal && (
        <div className="m-sheet-backdrop" onClick={() => setWorkModal(null)}>
          <div className="m-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="m-sheet-handle" />
            <div className="m-sheet-head">
              <h3>Actualizar trabajo · {workModal.id}</h3>
              <button type="button" className="m-sheet-close" onClick={() => setWorkModal(null)} aria-label="Cerrar">✕</button>
            </div>

            <form className="m-sheet-body m-vform" onSubmit={handleWorkSubmit}>
              <div className="m-fg">
                <label>Estado del trabajo *</label>
                <select
                  value={workForm.estado}
                  onChange={(e) => setWorkForm({ ...workForm, estado: e.target.value })}
                >
                  <option value="En proceso">En proceso</option>
                  <option value="En espera de repuestos">{isST ? 'En espera de repuesto / proveedor' : 'En espera de repuestos'}</option>
                  <option value="Resuelto">Resuelto</option>
                  {esAdmin && <option value="Cerrado">Cerrado</option>}
                </select>
              </div>

              <div className="m-fg">
                <label>Observaciones</label>
                <textarea
                  rows={2}
                  placeholder="Registra avances, diagnóstico o notas..."
                  value={workForm.observaciones}
                  onChange={(e) => setWorkForm({ ...workForm, observaciones: e.target.value })}
                />
              </div>

              <div className="m-fg">
                <label>Solución aplicada {workForm.estado === 'Resuelto' ? '*' : '(requerida al resolver)'}</label>
                <textarea
                  rows={3}
                  required={workForm.estado === 'Resuelto'}
                  placeholder={isST ? 'Describe la configuración, reparación o soporte TI realizado...' : 'Describe el arreglo o mantenimiento realizado...'}
                  value={workForm.solucion_aplicada}
                  onChange={(e) => setWorkForm({ ...workForm, solucion_aplicada: e.target.value })}
                />
              </div>

              <div className="m-fg">
                <label>Fotografías o evidencias del trabajo realizado (opcional)</label>
                <label className="m-file-drop">
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={(e) => setWorkForm({ ...workForm, files: Array.from(e.target.files || []) })}
                  />
                  <span>📷 {workForm.files.length > 0 ? `${workForm.files.length} imagen(es) lista(s)` : 'Adjuntar evidencias del trabajo'}</span>
                </label>
              </div>

              <div className="m-sheet-actions">
                <button type="button" className="m-btn-touch sec" onClick={() => setWorkModal(null)}>
                  Cancelar
                </button>
                <button type="submit" className="m-btn-touch primary" disabled={modalSaving}>
                  {modalSaving ? 'Guardando...' : 'Guardar actualización'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <style jsx>{`
        .m-shell {
          max-width: 1260px;
          margin: 0 auto;
          color: #2C1810;
          padding-bottom: calc(96px + env(safe-area-inset-bottom, 0px));
          overflow-x: hidden;
        }
        @media (min-width: 768px) {
          .m-shell { padding-bottom: 36px; }
        }

        .m-toast {
          position: fixed;
          top: 68px;
          left: 16px;
          right: 16px;
          max-width: 440px;
          margin: 0 auto;
          z-index: 1300;
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 13px 16px;
          border-radius: 14px;
          font-size: 0.88rem;
          font-weight: 700;
          box-shadow: 0 12px 28px rgba(44, 24, 16, 0.24);
        }
        .m-toast.ok { background: #1B6535; color: #fff; }
        .m-toast.err { background: #8E1F1B; color: #fff; }

        .m-topbar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 16px;
          margin-bottom: 14px;
          flex-wrap: wrap;
        }
        .m-brand-title {
          display: flex;
          align-items: center;
          gap: 13px;
        }
        .m-wrench-circle {
          width: 48px;
          height: 48px;
          border-radius: 50%;
          background: #EDE0D1;
          color: #3D2114;
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }
        .m-brand-title h1 {
          margin: 0;
          font-size: 1.38rem;
          font-weight: 800;
          color: #3D2114;
          line-height: 1.15;
        }
        .m-brand-title p {
          margin: 2px 0 5px;
          font-size: 0.84rem;
          color: #6B5B52;
        }
        .m-gold-line {
          display: block;
          width: 38px;
          height: 3px;
          border-radius: 99px;
          background: #D4A847;
        }

        .m-st-tools-strip {
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 10px;
          padding: 10px 14px;
          margin-bottom: 16px;
          background: #FAF5EE;
          border: 1px solid #E5D7C7;
          border-radius: 13px;
        }
        .m-st-tools-lbl {
          font-size: 0.8rem;
          font-weight: 800;
          color: #3D2114;
        }
        .m-st-tools-btns {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
        }
        .m-st-tool-pill {
          border: 1px solid #DAC7B2;
          background: #FFFFFF;
          color: #3D2114;
          padding: 7px 12px;
          border-radius: 9px;
          font-size: 0.79rem;
          font-weight: 700;
          cursor: pointer;
          transition: all 0.15s;
        }
        .m-st-tool-pill:hover {
          background: #3D2114;
          color: #FDF8F3;
          border-color: #3D2114;
        }

        .m-eq-chip {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          background: #F4ECE1;
          color: #4A2B1D;
          border: 1px solid #E2D3C1;
          padding: 3px 9px;
          border-radius: 8px;
          font-size: 0.75rem;
          font-weight: 700;
          width: fit-content;
        }

        .m-pdv-locked {
          padding: 12px 14px;
          border-radius: 12px;
          background: #FAF5EE;
          border: 1.5px solid #DECDBB;
          font-weight: 700;
          color: #3D2114;
          font-size: 0.9rem;
        }

        .m-det-equipo-card {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          flex-wrap: wrap;
          padding: 12px 14px;
          border-radius: 13px;
          background: #F6EFE6;
          border: 1px solid #DFCEBC;
        }
        .m-det-equipo-card span {
          display: block;
          font-size: 0.73rem;
          font-weight: 700;
          color: #6B5B52;
        }
        .m-det-equipo-card strong {
          display: block;
          font-size: 0.9rem;
          color: #2C1810;
        }
        .m-det-equipo-card small {
          display: block;
          font-size: 0.75rem;
          color: #6B5B52;
        }

        .m-desktop-bar {
          display: none;
          align-items: center;
          gap: 14px;
          flex-wrap: wrap;
        }
        @media (min-width: 768px) {
          .m-desktop-bar { display: flex; }
        }
        .m-desk-nav {
          display: flex;
          background: #F4ECE1;
          padding: 4px;
          border-radius: 12px;
          border: 1px solid #E5D8C8;
          gap: 4px;
        }
        .m-desk-nav button {
          border: none;
          background: transparent;
          color: #4A2B1D;
          font-size: 0.83rem;
          font-weight: 700;
          padding: 8px 14px;
          border-radius: 9px;
          cursor: pointer;
          transition: all 0.15s;
        }
        .m-desk-nav button:hover { background: #EAE0D3; }
        .m-desk-nav button.active {
          background: #3D2114;
          color: #FDF8F3;
        }
        .m-desk-actions { display: flex; gap: 8px; }
        .m-desk-cta {
          border: none;
          border-radius: 11px;
          padding: 9px 15px;
          font-size: 0.84rem;
          font-weight: 700;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          gap: 7px;
          transition: transform 0.12s, box-shadow 0.12s;
        }
        .m-desk-cta.dark { background: #3D2114; color: #FDF8F3; }
        .m-desk-cta.dark:hover { background: #542F1E; }
        .m-desk-cta.beige { background: #EAD8C3; color: #3D2114; border: 1px solid #DAC2A7; }
        .m-desk-cta.beige:hover { background: #E2CCB2; }
        .m-desk-cta.ring { box-shadow: 0 0 0 2px #D4A847; }

        .m-view { display: flex; flex-direction: column; gap: 18px; }
        .m-narrow { max-width: 680px; margin: 0 auto; width: 100%; }

        .m-mobile-ctas {
          display: flex;
          flex-direction: column;
          gap: 11px;
        }
        @media (min-width: 768px) {
          .m-mobile-ctas { display: none; }
        }
        .m-big-cta {
          width: 100%;
          min-height: 68px;
          border-radius: 16px;
          padding: 12px 16px;
          display: flex;
          align-items: center;
          gap: 13px;
          text-align: left;
          cursor: pointer;
          border: none;
          transition: transform 0.12s;
        }
        .m-big-cta:active { transform: scale(0.985); }
        .m-big-cta.dark {
          background: #3D2114;
          color: #FDF8F3;
          box-shadow: 0 6px 16px rgba(61, 33, 20, 0.18);
        }
        .m-big-cta.sand {
          background: #EAD8C3;
          color: #2C1810;
          border: 1px solid #DEC7AC;
        }
        .m-cta-ico {
          width: 38px;
          height: 38px;
          border-radius: 50%;
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }
        .m-cta-ico.circle-light { background: #FDF8F3; }
        .m-cta-ico.tri-dark { background: transparent; }
        .m-cta-div {
          width: 1px;
          height: 34px;
          background: currentColor;
          opacity: 0.22;
          flex-shrink: 0;
        }
        .m-cta-copy {
          flex: 1;
          display: flex;
          flex-direction: column;
          min-width: 0;
        }
        .m-cta-copy strong { font-size: 1.02rem; font-weight: 800; line-height: 1.2; }
        .m-cta-copy small { font-size: 0.78rem; opacity: 0.85; margin-top: 2px; }
        .m-cta-chev { font-size: 1.5rem; line-height: 1; opacity: 0.8; }

        .m-kpi-grid, .m-tech-kpis {
          display: grid;
          grid-template-columns: repeat(2, 1fr);
          gap: 10px;
        }
        @media (min-width: 880px) {
          .m-kpi-grid, .m-tech-kpis { grid-template-columns: repeat(4, 1fr); gap: 12px; }
        }
        .m-kpi-card {
          background: #FFFFFF;
          border: 1px solid #E8DDD0;
          border-radius: 15px;
          padding: 13px 14px;
          display: flex;
          align-items: center;
          gap: 11px;
          text-align: left;
          cursor: pointer;
          transition: border-color 0.15s, transform 0.12s;
        }
        .m-kpi-card:hover { border-color: #D4A847; }
        .m-kpi-card.warm { background: #FBF1DF; border-color: #EED7B2; }
        .m-kpi-card.sand { background: #F7EFE4; border-color: #E6D6C3; }
        .m-kpi-card.sage { background: #EEF5EE; border-color: #D2E4D4; }
        .m-kpi-ico {
          width: 36px;
          height: 36px;
          border-radius: 10px;
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }
        .m-kpi-ico.brown { background: #EFE5DA; color: #3D2114; }
        .m-kpi-ico.amber { background: #F6DFB7; color: #9A5208; }
        .m-kpi-ico.gold { background: #EFE0C4; color: #7C5214; }
        .m-kpi-ico.green { background: #D7EAD9; color: #1B6535; }
        .m-kpi-data { display: flex; flex-direction: column; min-width: 0; }
        .m-kpi-data span { font-size: 0.77rem; font-weight: 600; color: #6B5B52; }
        .m-kpi-data strong { font-size: 1.42rem; font-weight: 800; color: #2C1810; line-height: 1.15; }

        .m-overdue-banner {
          background: #FCECEB;
          border: 1px solid #F2C6C3;
          color: #8E1F1B;
          border-radius: 13px;
          padding: 11px 15px;
          font-size: 0.84rem;
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 10px;
          cursor: pointer;
        }

        .m-home-columns {
          display: grid;
          grid-template-columns: 1fr;
          gap: 18px;
          align-items: start;
        }
        @media (min-width: 1024px) {
          .m-home-columns { grid-template-columns: 1.65fr 1fr; }
        }
        .m-col-main { display: flex; flex-direction: column; gap: 18px; min-width: 0; }
        .m-col-side { min-width: 0; }

        .m-section { display: flex; flex-direction: column; gap: 11px; }
        .m-side-box {
          background: #FAF5EE;
          border: 1px solid #E7DBCD;
          border-radius: 16px;
          padding: 16px;
        }
        .m-sec-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
        }
        .m-sec-title {
          display: flex;
          align-items: center;
          gap: 8px;
        }
        .m-sec-title h2 {
          margin: 0;
          font-size: 1.05rem;
          font-weight: 800;
          color: #3D2114;
        }
        .m-count-badge {
          background: #3D2114;
          color: #FDF8F3;
          font-size: 0.78rem;
          font-weight: 800;
          min-width: 26px;
          height: 26px;
          padding: 0 8px;
          border-radius: 99px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
        }
        .m-text-link {
          border: none;
          background: none;
          color: #5C3322;
          font-size: 0.85rem;
          font-weight: 700;
          cursor: pointer;
          padding: 6px 4px;
        }

        .m-nov-list { display: flex; flex-direction: column; gap: 10px; }
        .m-nov-item {
          background: #FFFFFF;
          border: 1px solid #E7DBCD;
          border-radius: 15px;
          padding: 12px;
          display: flex;
          align-items: center;
          gap: 12px;
          cursor: pointer;
          transition: border-color 0.15s, box-shadow 0.15s;
        }
        .m-nov-item:hover {
          border-color: #D4A847;
          box-shadow: 0 4px 14px rgba(61, 33, 20, 0.06);
        }
        .m-nov-thumb {
          width: 66px;
          height: 60px;
          border-radius: 11px;
          overflow: hidden;
          flex-shrink: 0;
          background: #F3EAE0;
          border: 1px solid #E5D7C7;
        }
        .m-nov-thumb img { width: 100%; height: 100%; object-fit: cover; }
        .m-nov-placeholder {
          width: 100%;
          height: 100%;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        .m-nov-info { flex: 1; min-width: 0; }
        .m-nov-pdv { font-size: 0.92rem; font-weight: 800; color: #2C1810; }
        .m-nov-desc {
          margin: 2px 0 4px;
          font-size: 0.83rem;
          color: #5C4B42;
          display: -webkit-box;
          -webkit-line-clamp: 2;
          -webkit-box-orient: vertical;
          overflow: hidden;
        }
        .m-nov-meta {
          font-size: 0.74rem;
          color: #7D6C62;
          display: flex;
          flex-wrap: wrap;
          gap: 4px;
        }
        .m-btn-assign {
          background: #542E1D;
          color: #FDF8F3;
          border: none;
          border-radius: 11px;
          padding: 10px 14px;
          min-height: 42px;
          font-size: 0.8rem;
          font-weight: 700;
          cursor: pointer;
          white-space: nowrap;
        }
        .m-btn-assign:hover { background: #3D2114; }
        @media (max-width: 430px) {
          .m-nov-item { flex-wrap: wrap; }
          .m-nov-cta { width: 100%; }
          .m-btn-assign { width: 100%; }
        }

        .m-recent-list { display: flex; flex-direction: column; gap: 8px; }
        .m-recent-row {
          background: #FFFFFF;
          border: 1px solid #E7DBCD;
          border-radius: 14px;
          padding: 12px 14px;
          display: flex;
          align-items: center;
          gap: 12px;
          cursor: pointer;
          transition: border-color 0.15s;
        }
        .m-recent-row:hover { border-color: #D4A847; }
        .m-rec-left {
          min-width: 84px;
          padding-right: 11px;
          border-right: 1px solid #EAE0D4;
          display: flex;
          flex-direction: column;
        }
        .m-rec-left strong { font-size: 0.88rem; color: #2C1810; }
        .m-rec-left span {
          font-size: 0.74rem;
          color: #7A6A60;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
          max-width: 96px;
        }
        .m-rec-mid { flex: 1; min-width: 0; }
        .m-rec-desc {
          font-size: 0.86rem;
          font-weight: 600;
          color: #2C1810;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .m-rec-tech { font-size: 0.75rem; color: #7A6A60; margin-top: 2px; }
        @media (max-width: 395px) {
          .m-recent-row { padding: 11px 11px; gap: 9px; }
          .m-rec-left { min-width: 68px; padding-right: 8px; }
          .m-rec-left span { max-width: 72px; }
        }

        .m-tech-mini-list { display: flex; flex-direction: column; gap: 8px; }
        .m-tech-mini-row {
          display: flex;
          align-items: center;
          gap: 10px;
          background: #FFFFFF;
          border: 1px solid #E8DDD0;
          border-radius: 12px;
          padding: 9px 11px;
          cursor: pointer;
        }
        .m-tech-avatar {
          width: 34px;
          height: 34px;
          border-radius: 50%;
          background: #3D2114;
          color: #F5E6C8;
          font-size: 0.76rem;
          font-weight: 800;
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }
        .m-tech-avatar.lg { width: 44px; height: 44px; font-size: 0.9rem; }
        .m-tech-mini-info { flex: 1; min-width: 0; display: flex; flex-direction: column; }
        .m-tech-mini-info strong { font-size: 0.84rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .m-tech-mini-info span { font-size: 0.73rem; color: #7A6A60; }
        .m-load-pill {
          font-size: 0.73rem;
          font-weight: 700;
          padding: 4px 9px;
          border-radius: 99px;
          white-space: nowrap;
        }
        .m-load-pill.busy { background: #F9E8C9; color: #8C4A08; }
        .m-load-pill.free { background: #EAE4DC; color: #6B5B52; }
        .m-btn-outline-full {
          margin-top: 4px;
          width: 100%;
          min-height: 44px;
          border-radius: 11px;
          border: 1px solid #D8C7B4;
          background: #FFFFFF;
          color: #3D2114;
          font-size: 0.83rem;
          font-weight: 700;
          cursor: pointer;
        }

        .m-list-toolbar { display: flex; flex-direction: column; gap: 10px; }
        .m-scope-pills { display: flex; gap: 6px; overflow-x: auto; padding-bottom: 2px; }
        .m-scope-pills button {
          border: 1px solid #E2D5C6;
          background: #FAF5EE;
          color: #4A2B1D;
          padding: 8px 14px;
          min-height: 40px;
          border-radius: 99px;
          font-size: 0.81rem;
          font-weight: 700;
          white-space: nowrap;
          cursor: pointer;
        }
        .m-scope-pills button.active {
          background: #3D2114;
          border-color: #3D2114;
          color: #FDF8F3;
        }
        .m-search-row { display: flex; gap: 8px; }
        .m-search-box {
          flex: 1;
          display: flex;
          align-items: center;
          gap: 9px;
          background: #FFFFFF;
          border: 1.5px solid #DECDBB;
          border-radius: 13px;
          padding: 0 13px;
          min-height: 48px;
        }
        .m-search-box input {
          border: none;
          outline: none;
          width: 100%;
          font-size: 16px;
          background: transparent;
          color: #2C1810;
        }
        .m-filter-toggle {
          display: inline-flex;
          align-items: center;
          gap: 7px;
          padding: 0 15px;
          min-height: 48px;
          border-radius: 13px;
          border: 1.5px solid #DECDBB;
          background: #FAF5EE;
          color: #3D2114;
          font-size: 0.84rem;
          font-weight: 700;
          cursor: pointer;
          white-space: nowrap;
        }
        .m-filter-toggle.active {
          background: #3D2114;
          border-color: #3D2114;
          color: #FDF8F3;
        }
        .m-filters-drawer {
          background: #FAF5EE;
          border: 1px solid #E5D7C7;
          border-radius: 15px;
          padding: 14px;
        }
        .m-fgrid {
          display: grid;
          grid-template-columns: 1fr;
          gap: 10px;
        }
        @media (min-width: 600px) { .m-fgrid { grid-template-columns: repeat(2, 1fr); } }
        @media (min-width: 960px) { .m-fgrid { grid-template-columns: repeat(4, 1fr); } }
        .m-btn-clear {
          border: none;
          background: #EAD8C3;
          color: #3D2114;
          padding: 8px 14px;
          border-radius: 9px;
          font-size: 0.8rem;
          font-weight: 700;
          cursor: pointer;
        }

        .m-desk-table-box {
          display: none;
          background: #FFFFFF;
          border: 1px solid #E6D9C9;
          border-radius: 16px;
          overflow: hidden;
        }
        .m-mob-cards, .m-cards-grid {
          display: grid;
          grid-template-columns: 1fr;
          gap: 11px;
        }
        @media (min-width: 640px) {
          .m-cards-grid { grid-template-columns: repeat(2, 1fr); }
        }
        @media (min-width: 900px) {
          .m-desk-table-box { display: block; }
          .m-mob-cards { display: none; }
        }

        .m-table { width: 100%; border-collapse: collapse; font-size: 0.84rem; }
        .m-table th {
          background: #F4ECE1;
          color: #3D2114;
          font-weight: 800;
          font-size: 0.78rem;
          padding: 12px 13px;
          text-align: left;
          border-bottom: 1px solid #E5D7C7;
        }
        .m-table td {
          padding: 12px 13px;
          border-bottom: 1px solid #F1E9DF;
          vertical-align: middle;
        }
        .m-table tbody tr { cursor: pointer; transition: background 0.12s; }
        .m-table tbody tr:hover { background: #FCF8F3; }
        .m-id-link { color: #5C3322; }
        .m-td-desc { max-width: 250px; }
        .m-clamp-1 {
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .m-td-desc small { color: #7D6C62; font-size: 0.74rem; }
        .m-muted { color: #9A8B80; font-size: 0.8rem; }
        .m-row-btns { display: inline-flex; gap: 6px; }
        .m-sm-btn {
          border: 1px solid #DECDBB;
          background: #FAF5EE;
          color: #3D2114;
          padding: 6px 11px;
          border-radius: 8px;
          font-size: 0.77rem;
          font-weight: 700;
          cursor: pointer;
        }
        .m-sm-btn.coffee { background: #5C3322; border-color: #5C3322; color: #fff; }

        .m-tcard {
          background: #FFFFFF;
          border: 1px solid #E6D9C9;
          border-radius: 16px;
          padding: 14px;
          display: flex;
          flex-direction: column;
          gap: 9px;
          box-shadow: 0 2px 8px rgba(44, 24, 16, 0.03);
        }
        .m-tcard-top {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 8px;
        }
        .m-tcard-id { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }
        .m-tcard-id strong { font-size: 0.96rem; color: #3D2114; }
        .m-tcard-pdv { font-size: 0.9rem; font-weight: 800; color: #2C1810; }
        .m-tcard-desc {
          margin: 0;
          font-size: 0.86rem;
          color: #4F3F36;
          line-height: 1.42;
          display: -webkit-box;
          -webkit-line-clamp: 2;
          -webkit-box-orient: vertical;
          overflow: hidden;
        }
        .m-tcard-meta {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 8px 12px;
          font-size: 0.78rem;
          color: #6E5D53;
        }
        .m-tcard-actions {
          display: flex;
          gap: 8px;
          padding-top: 8px;
          border-top: 1px solid #F1E9DF;
        }

        .m-badge {
          display: inline-flex;
          align-items: center;
          padding: 4px 10px;
          border-radius: 99px;
          font-size: 0.75rem;
          font-weight: 800;
          white-space: nowrap;
        }
        .m-nov-tag {
          display: inline-block;
          margin-left: 5px;
          background: #F9E8C9;
          color: #8C4A08;
          padding: 2px 7px;
          border-radius: 6px;
          font-size: 0.69rem;
          font-weight: 800;
        }

        .m-panel {
          background: #FFFFFF;
          border: 1px solid #E6D9C9;
          border-radius: 18px;
          padding: 18px;
        }
        .m-panel-head {
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          gap: 12px;
          padding-bottom: 14px;
          margin-bottom: 16px;
          border-bottom: 1px solid #EFE6DB;
        }
        .m-panel-head h2 { margin: 0; font-size: 1.12rem; color: #3D2114; }
        .m-panel-head p { margin: 4px 0 0; font-size: 0.82rem; color: #6B5B52; }
        .m-back-btn {
          border: 1px solid #E2D4C3;
          background: #FAF5EE;
          color: #3D2114;
          min-height: 40px;
          padding: 0 13px;
          border-radius: 10px;
          font-size: 0.82rem;
          font-weight: 700;
          cursor: pointer;
          white-space: nowrap;
        }

        .m-vform { display: flex; flex-direction: column; gap: 14px; }
        .m-form-row2 {
          display: grid;
          grid-template-columns: 1fr;
          gap: 14px;
        }
        @media (min-width: 600px) {
          .m-form-row2 { grid-template-columns: 1fr 1fr; }
        }
        .m-fg { display: flex; flex-direction: column; gap: 6px; }
        .m-fg label { font-size: 0.83rem; font-weight: 700; color: #3D2114; }
        .m-fg select,
        .m-fg input,
        .m-fg textarea {
          width: 100%;
          min-height: 48px;
          padding: 11px 13px;
          border: 1.5px solid #DECDBB;
          border-radius: 12px;
          background: #FFFDF9;
          color: #2C1810;
          font-size: 16px;
          font-family: inherit;
        }
        .m-fg textarea { min-height: 108px; resize: vertical; }
        .m-fg select:focus,
        .m-fg input:focus,
        .m-fg textarea:focus {
          outline: none;
          border-color: #B8892E;
          background: #FFFFFF;
        }
        .m-file-drop {
          display: flex;
          align-items: center;
          justify-content: center;
          text-align: center;
          min-height: 56px;
          padding: 12px 16px;
          border: 1.5px dashed #CBB59D;
          border-radius: 13px;
          background: #FAF5EE;
          color: #4A2B1D;
          font-size: 0.86rem;
          font-weight: 700;
          cursor: pointer;
        }
        .m-file-drop input { display: none; }
        .m-vform-actions {
          display: flex;
          gap: 10px;
          margin-top: 4px;
        }

        .m-btn-touch {
          flex: 1;
          min-height: 46px;
          padding: 10px 16px;
          border-radius: 12px;
          font-size: 0.88rem;
          font-weight: 800;
          cursor: pointer;
          border: none;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          text-align: center;
        }
        .m-btn-touch.full { width: 100%; }
        .m-btn-touch.primary { background: #5C3322; color: #FDF8F3; }
        .m-btn-touch.primary:hover { background: #3D2114; }
        .m-btn-touch.sec { background: #F4ECE1; color: #3D2114; border: 1px solid #E2D4C3; }
        .m-btn-touch:disabled { opacity: 0.6; cursor: wait; }

        .m-tech-cards-grid {
          display: grid;
          grid-template-columns: 1fr;
          gap: 12px;
        }
        @media (min-width: 680px) { .m-tech-cards-grid { grid-template-columns: repeat(2, 1fr); } }
        @media (min-width: 1040px) { .m-tech-cards-grid { grid-template-columns: repeat(3, 1fr); } }
        .m-tech-card {
          background: #FFFFFF;
          border: 1px solid #E6D9C9;
          border-radius: 16px;
          padding: 16px;
          display: flex;
          flex-direction: column;
          gap: 14px;
        }
        .m-tech-card-head { display: flex; align-items: center; gap: 12px; }
        .m-tech-card-head strong { display: block; font-size: 0.96rem; color: #2C1810; }
        .m-tech-card-head span { font-size: 0.78rem; color: #7A6A60; }
        .m-tech-metrics {
          display: grid;
          grid-template-columns: repeat(2, 1fr);
          gap: 8px;
        }
        @media (min-width: 420px) { .m-tech-metrics { grid-template-columns: repeat(4, 1fr); } }
        .m-tech-metrics div {
          background: #FAF5EE;
          border-radius: 11px;
          padding: 9px 10px;
          text-align: center;
        }
        .m-tech-metrics span { display: block; font-size: 0.72rem; color: #7A6A60; }
        .m-tech-metrics strong { font-size: 1.08rem; color: #2C1810; }

        .m-profile-header { display: flex; align-items: center; gap: 14px; }
        .m-profile-avatar {
          width: 60px;
          height: 60px;
          border-radius: 50%;
          background: #3D2114;
          color: #F5E6C8;
          font-size: 1.2rem;
          font-weight: 800;
          display: flex;
          align-items: center;
          justify-content: center;
          overflow: hidden;
          flex-shrink: 0;
        }
        .m-profile-avatar img { width: 100%; height: 100%; object-fit: cover; }
        .m-profile-header h2 { margin: 0; font-size: 1.12rem; color: #2C1810; }
        .m-profile-header p { margin: 2px 0; font-size: 0.84rem; font-weight: 700; color: #6B3A2A; }
        .m-profile-header small { font-size: 0.77rem; color: #7A6A60; }
        .m-profile-links { display: flex; flex-direction: column; gap: 8px; }
        .m-prof-item {
          width: 100%;
          min-height: 50px;
          padding: 12px 15px;
          border-radius: 13px;
          border: 1px solid #E7DBCD;
          background: #FAF5EE;
          color: #2C1810;
          font-size: 0.88rem;
          font-weight: 700;
          display: flex;
          justify-content: space-between;
          align-items: center;
          cursor: pointer;
          text-align: left;
        }
        .m-prof-item.danger { background: #FCECEB; border-color: #F3C9C6; color: #8E1F1B; }

        .m-rep-lists {
          display: grid;
          grid-template-columns: 1fr;
          gap: 16px;
        }
        @media (min-width: 768px) { .m-rep-lists { grid-template-columns: 1fr 1fr; } }
        .m-subhead { margin: 0 0 8px; font-size: 0.92rem; color: #3D2114; }
        .m-stat-line {
          display: flex;
          justify-content: space-between;
          padding: 9px 0;
          border-bottom: 1px solid #F1E9DF;
          font-size: 0.84rem;
        }

        .m-empty-compact {
          background: #FAF5EE;
          border: 1px dashed #DECDBB;
          border-radius: 14px;
          padding: 22px 16px;
          text-align: center;
          font-size: 0.86rem;
          color: #6B5B52;
        }

        .m-bottom-nav {
          position: fixed;
          left: 0;
          right: 0;
          bottom: 0;
          z-index: 90;
          background: #3D2114;
          border-radius: 20px 20px 0 0;
          padding: 6px 8px calc(8px + env(safe-area-inset-bottom, 0px));
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          box-shadow: 0 -6px 24px rgba(30, 16, 8, 0.25);
        }
        @media (min-width: 768px) {
          .m-bottom-nav { display: none; }
        }
        .m-bnav-btn {
          border: none;
          background: transparent;
          color: #C9B7A7;
          min-height: 52px;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 3px;
          font-size: 0.73rem;
          font-weight: 700;
          cursor: pointer;
          position: relative;
        }
        .m-bnav-btn.active {
          color: #FDF8F3;
        }
        .m-bnav-btn.active::after {
          content: '';
          position: absolute;
          bottom: 0;
          width: 34px;
          height: 3px;
          border-radius: 99px;
          background: #D4A847;
        }

        .m-sheet-backdrop {
          position: fixed;
          inset: 0;
          background: rgba(28, 15, 8, 0.58);
          z-index: 1200;
          display: flex;
          align-items: flex-end;
          justify-content: center;
        }
        .m-sheet {
          background: #FFFFFF;
          width: 100%;
          max-width: 540px;
          max-height: 90vh;
          border-radius: 22px 22px 0 0;
          display: flex;
          flex-direction: column;
          overflow: hidden;
          animation: sheetUp 0.2s ease-out;
        }
        .m-sheet.lg { max-width: 680px; }
        @media (min-width: 768px) {
          .m-sheet-backdrop { align-items: center; padding: 20px; }
          .m-sheet { border-radius: 18px; max-height: 86vh; }
          .m-sheet-handle { display: none; }
        }
        @keyframes sheetUp {
          from { transform: translateY(28px); opacity: 0.7; }
          to { transform: translateY(0); opacity: 1; }
        }
        .m-sheet-handle {
          width: 42px;
          height: 4px;
          border-radius: 99px;
          background: #D8C7B4;
          margin: 10px auto 2px;
          flex-shrink: 0;
        }
        .m-sheet-head {
          padding: 13px 18px;
          border-bottom: 1px solid #EFE6DB;
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 10px;
        }
        .m-sheet-head h3 { margin: 0; font-size: 1.02rem; color: #3D2114; }
        .m-sheet-close {
          width: 36px;
          height: 36px;
          border-radius: 50%;
          border: none;
          background: #F4ECE1;
          color: #3D2114;
          font-size: 1rem;
          cursor: pointer;
        }
        .m-sheet-body {
          padding: 16px 18px calc(20px + env(safe-area-inset-bottom, 0px));
          overflow-y: auto;
        }
        .m-sheet-actions {
          display: flex;
          gap: 10px;
          margin-top: 8px;
          flex-wrap: wrap;
        }

        .m-det-stack { display: flex; flex-direction: column; gap: 14px; }
        .m-det-badges { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
        .m-det-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 10px;
          background: #FAF5EE;
          border-radius: 13px;
          padding: 12px;
        }
        @media (max-width: 420px) { .m-det-grid { grid-template-columns: 1fr; } }
        .m-det-grid span { display: block; font-size: 0.73rem; color: #7A6A60; }
        .m-det-grid strong { font-size: 0.86rem; color: #2C1810; }
        .m-det-box {
          background: #FAF5EE;
          border: 1px solid #E7DBCD;
          border-radius: 13px;
          padding: 12px 14px;
        }
        .m-det-box.ok { background: #EEF5EE; border-color: #CBE0CE; }
        .m-det-box span { display: block; font-size: 0.75rem; font-weight: 700; color: #6B5B52; margin-bottom: 4px; }
        .m-det-box p { margin: 0; font-size: 0.88rem; white-space: pre-line; line-height: 1.45; }
        .m-det-lbl { font-size: 0.8rem; font-weight: 800; color: #3D2114; margin-bottom: 6px; }
        .m-photo-strip { display: flex; gap: 8px; flex-wrap: wrap; }
        .m-photo-strip img { width: 84px; height: 84px; object-fit: cover; border-radius: 10px; border: 1px solid #E5D7C7; }
        .m-timeline {
          border-left: 2px solid #D4A847;
          padding-left: 12px;
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .m-tl-row { position: relative; font-size: 0.83rem; }
        .m-tl-row small { display: block; font-size: 0.73rem; color: #7A6A60; margin-top: 1px; }
        .m-tl-dot {
          position: absolute;
          left: -17px;
          top: 5px;
          width: 8px;
          height: 8px;
          border-radius: 50%;
          background: #5C3322;
        }
      `}</style>
    </div>
  );
}
