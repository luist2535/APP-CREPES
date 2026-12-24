'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import { processSignatureImageFile, trimSignatureCanvas } from '@/lib/signatureUtils';
import { checkClientPermission, checkClientActionPermission } from '@/lib/permissions-config';

const ROUTE_MODULE_MAP = {
  '/dashboard': 'dashboard',
  '/territorial': 'territorial',
  '/calendario': 'calendario',
  '/visitas': 'visitas',
  '/bloqueos': 'bloqueos',
  '/equipos': 'equipos',
  '/solicitudes': 'solicitudes',
  '/reportes': 'reportes',
  '/archivos': 'archivos',
  '/admin': 'admin',
  '/mantenimiento': 'mantenimiento',
  '/sistemas': 'sistemas',
  '/auditoria': 'auditoria',
  '/calidad-bpm': 'calidad-bpm',
  '/actas_entrega': 'actas_entrega',
  '/equipos/entrega': 'actas_entrega',
  '/ordenes-compra': 'ordenes_compra',
  '/plantillas': 'plantillas'
};

function resolveModuleForRoute(pathname, searchStr = '') {
  if (!pathname) return 'dashboard';
  if (pathname === '/equipos/entrega' || pathname.startsWith('/equipos/entrega/')) {
    return 'actas_entrega';
  }
  if (pathname === '/visitas' && searchStr) {
    try {
      const params = new URLSearchParams(searchStr);
      if (params.get('tab') === 'templates') return 'plantillas';
    } catch (e) { }
  }
  if (ROUTE_MODULE_MAP[pathname]) return ROUTE_MODULE_MAP[pathname];
  const matchedPrefix = Object.keys(ROUTE_MODULE_MAP)
    .sort((a, b) => b.length - a.length)
    .find(prefix => prefix !== '/' && pathname.startsWith(prefix + '/'));
  return matchedPrefix ? ROUTE_MODULE_MAP[matchedPrefix] : null;
}

function resolveSidebarCategory(pathname, searchStr = '') {
  if (!pathname || pathname === '/dashboard') return 'inicio';
  if (pathname === '/ordenes-compra') {
    try {
      const params = new URLSearchParams(searchStr);
      if (params.get('tab') === 'reportes') return 'reportes';
    } catch (e) { }
    return 'compras';
  }
  if (pathname.startsWith('/territorial') || pathname.startsWith('/calendario') || pathname.startsWith('/bloqueos') || pathname.startsWith('/visitas') || pathname.startsWith('/solicitudes')) {
    return 'operacion';
  }
  if (pathname.startsWith('/equipos') || pathname.startsWith('/archivos')) {
    return 'activos';
  }
  if (pathname.startsWith('/mantenimiento') || pathname.startsWith('/sistemas')) {
    return 'soporte';
  }
  if (pathname.startsWith('/calidad-bpm')) {
    return 'calidad';
  }
  if (pathname.startsWith('/reportes')) {
    return 'reportes';
  }
  if (pathname.startsWith('/admin') || pathname.startsWith('/auditoria')) {
    return 'admin';
  }
  return 'inicio';
}

// =============================================
// CONFIGURACIÓN DE TIMEOUT POR INACTIVIDAD
// =============================================
const INACTIVITY_TIMEOUT_MS = 10 * 60 * 1000;  // 10 minutos de inactividad para cerrar sesión
const WARNING_BEFORE_MS = 2 * 60 * 1000;        // Mostrar aviso 2 minutos antes del cierre

export default function DashboardLayout({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [logoError, setLogoError] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [notifMenuOpen, setNotifMenuOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [allNotifications, setAllNotifications] = useState([]);
  const [notifDrawerOpen, setNotifDrawerOpen] = useState(false);
  const [notifDrawerFilter, setNotifDrawerFilter] = useState('todas');

  // Buscador Global Spotlight (Ctrl + K)
  const [spotlightOpen, setSpotlightOpen] = useState(false);
  const [spotlightQuery, setSpotlightQuery] = useState('');
  const [spotlightResults, setSpotlightResults] = useState([]);
  const [spotlightLoading, setSpotlightLoading] = useState(false);
  const spotlightInputRef = useRef(null);

  // Modal Cambiar mi Contraseña
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [pwLoading, setPwLoading] = useState(false);
  const [pwError, setPwError] = useState('');
  const [pwSuccess, setPwSuccess] = useState('');
  const [showSessionWarning, setShowSessionWarning] = useState(false);
  const [sessionCountdown, setSessionCountdown] = useState(0);
  const [avatarModalOpen, setAvatarModalOpen] = useState(false);
  const [selectedAvatarFile, setSelectedAvatarFile] = useState(null);
  const [avatarPreviewUrl, setAvatarPreviewUrl] = useState('');
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [avatarError, setAvatarError] = useState('');
  const [avatarSuccess, setAvatarSuccess] = useState('');
  const [isDraggingAvatar, setIsDraggingAvatar] = useState(false);

  // Estados de Firma Digital del Usuario (PNG transparente / Dibujo)
  const [signatureModalOpen, setSignatureModalOpen] = useState(false);
  const [sigTab, setSigTab] = useState('png'); // 'png' | 'draw'
  const [sigPreview, setSigPreview] = useState('');
  const [sigCleanBg, setSigCleanBg] = useState(true);
  const [isDraggingSig, setIsDraggingSig] = useState(false);
  const [savingSig, setSavingSig] = useState(false);
  const [sigError, setSigError] = useState('');
  const [sigSuccess, setSigSuccess] = useState('');
  const sigCanvasRef = useRef(null);
  const isDrawingSigRef = useRef(false);
  const [currentSearch, setCurrentSearch] = useState('');
  const [activeSidebarItem, setActiveSidebarItem] = useState('');
  const [modoVisitaOpen, setModoVisitaOpen] = useState(false);
  const [reportesAreaOpen, setReportesAreaOpen] = useState(false);
  const [openCategories, setOpenCategories] = useState({
    inicio: true,
    operacion: false,
    activos: false,
    soporte: false,
    calidad: false,
    compras: false,
    reportes: false,
    admin: false
  });
  const [visitasCounts, setVisitasCounts] = useState({ approval: 0, pending: 0 });
  const [reportesCounts, setReportesCounts] = useState({ general: 0 });
  const fileInputRef = useRef(null);
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    setSidebarOpen(false);
    if (pathname === '/visitas') {
      setModoVisitaOpen(true);
    }
    if (pathname === '/reportes') {
      setReportesAreaOpen(true);
    }
    const liveSearch = typeof window !== 'undefined' ? (window.location.search || '') : currentSearch;
    const activeCat = resolveSidebarCategory(pathname, liveSearch);
    if (activeCat) {
      setOpenCategories(prev => (prev[activeCat] ? prev : { ...prev, [activeCat]: true }));
    }
    if (typeof window !== 'undefined') {
      setCurrentSearch(liveSearch);
      const savedItem = sessionStorage.getItem('crepes_active_sidebar_item');
      if (savedItem) setActiveSidebarItem(savedItem);
    }
  }, [pathname]);

  useEffect(() => {
    const activeCat = resolveSidebarCategory(pathname, currentSearch);
    if (activeCat) {
      setOpenCategories(prev => (prev[activeCat] ? prev : { ...prev, [activeCat]: true }));
    }
  }, [pathname, currentSearch]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (sidebarOpen && window.innerWidth < 768) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && sidebarOpen) setSidebarOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [sidebarOpen]);

  useEffect(() => {
    const onUrlSearchSync = (ev) => {
      setCurrentSearch(ev?.detail?.search ?? (typeof window !== 'undefined' ? window.location.search || '' : ''));
    };
    const onOpenAvatar = () => setAvatarModalOpen(true);
    const onOpenPw = () => { setPwError(''); setPwSuccess(''); setPasswordModalOpen(true); };
    const onOpenNotifs = () => setNotifDrawerOpen(true);
    const onVisitasCounts = (ev) => {
      if (ev?.detail && typeof ev.detail === 'object') {
        setVisitasCounts({
          approval: Number(ev.detail.approval) || 0,
          pending: Number(ev.detail.pending) || 0,
        });
      }
    };
    const onReportesCounts = (ev) => {
      if (ev?.detail && typeof ev.detail === 'object') {
        setReportesCounts({
          general: Number(ev.detail.general) || 0,
        });
      }
    };
    window.addEventListener('crepes-url-search-sync', onUrlSearchSync);
    window.addEventListener('crepes-open-avatar', onOpenAvatar);
    window.addEventListener('crepes-open-password', onOpenPw);
    window.addEventListener('crepes-open-notifs', onOpenNotifs);
    window.addEventListener('crepes-visitas-counts', onVisitasCounts);
    window.addEventListener('crepes-reportes-counts', onReportesCounts);
    return () => {
      window.removeEventListener('crepes-url-search-sync', onUrlSearchSync);
      window.removeEventListener('crepes-open-avatar', onOpenAvatar);
      window.removeEventListener('crepes-open-password', onOpenPw);
      window.removeEventListener('crepes-open-notifs', onOpenNotifs);
      window.removeEventListener('crepes-visitas-counts', onVisitasCounts);
      window.removeEventListener('crepes-reportes-counts', onReportesCounts);
    };
  }, []);

  const handleAvatarFileChange = (e) => {
    const file = e.target.files && e.target.files[0];
    if (file) {
      if (!file.type.startsWith('image/')) {
        setAvatarError('Por favor selecciona un archivo de imagen válido (JPG, PNG, WEBP).');
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        setAvatarError('La imagen no debe superar los 5 MB.');
        return;
      }
      setAvatarError('');
      setAvatarSuccess('');
      setSelectedAvatarFile(file);
      setAvatarPreviewUrl(URL.createObjectURL(file));
    }
  };

  const handleAvatarDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingAvatar(false);
    if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const file = e.dataTransfer.files[0];
      if (!file.type.startsWith('image/')) {
        setAvatarError('Por favor arrastra un archivo de imagen válido (JPG, PNG, WEBP).');
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        setAvatarError('La imagen no debe superar los 5 MB.');
        return;
      }
      setAvatarError('');
      setAvatarSuccess('');
      setSelectedAvatarFile(file);
      setAvatarPreviewUrl(URL.createObjectURL(file));
    }
  };

  const handleSaveAvatar = async () => {
    if (!selectedAvatarFile) {
      setAvatarError('Por favor selecciona una imagen primero.');
      return;
    }
    setUploadingAvatar(true);
    setAvatarError('');
    setAvatarSuccess('');
    try {
      const formData = new FormData();
      formData.append('file', selectedAvatarFile);
      formData.append('categoria', 'avatar_usuario');
      formData.append('tipo_documento', 'Foto de Perfil');

      const uploadRes = await fetch('/api/uploads', {
        method: 'POST',
        body: formData
      });
      const uploadData = await uploadRes.json();
      if (!uploadRes.ok) throw new Error(uploadData.error || 'Error al subir la imagen al servidor');

      const avatarUrl = uploadData.url;
      const saveRes = await fetch('/api/auth/avatar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ avatar_url: avatarUrl })
      });
      const saveData = await saveRes.json();
      if (!saveRes.ok) throw new Error(saveData.error || 'Error al guardar foto en tu perfil');

      const updatedUser = { ...user, avatar: avatarUrl };
      setUser(updatedUser);
      localStorage.setItem('user', JSON.stringify(updatedUser));
      window.dispatchEvent(new CustomEvent('user-updated', { detail: updatedUser }));

      setAvatarSuccess('¡Foto de perfil actualizada exitosamente!');
      setTimeout(() => {
        setAvatarModalOpen(false);
        setSelectedAvatarFile(null);
        setAvatarPreviewUrl('');
        setAvatarSuccess('');
      }, 900);
    } catch (err) {
      setAvatarError(err.message || 'Ocurrió un error al guardar tu foto');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleRemoveAvatar = async () => {
    if (!confirm('¿Estás seguro de que deseas eliminar tu foto de perfil actual?')) return;
    setUploadingAvatar(true);
    setAvatarError('');
    setAvatarSuccess('');
    try {
      const saveRes = await fetch('/api/auth/avatar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ avatar_url: null })
      });
      const saveData = await saveRes.json();
      if (!saveRes.ok) throw new Error(saveData.error || 'Error al eliminar foto');

      const updatedUser = { ...user, avatar: null };
      setUser(updatedUser);
      localStorage.setItem('user', JSON.stringify(updatedUser));
      window.dispatchEvent(new CustomEvent('user-updated', { detail: updatedUser }));

      setAvatarSuccess('Foto de perfil eliminada.');
      setTimeout(() => {
        setAvatarModalOpen(false);
        setSelectedAvatarFile(null);
        setAvatarPreviewUrl('');
        setAvatarSuccess('');
      }, 700);
    } catch (err) {
      setAvatarError(err.message || 'Error al eliminar foto');
    } finally {
      setUploadingAvatar(false);
    }
  };

  // --- Handlers de Configuración de Firma Digital del Usuario ---
  const openSignatureSettings = () => {
    setSigError('');
    setSigSuccess('');
    setSigPreview(user?.firma || '');
    setSigTab('png');
    setSignatureModalOpen(true);
  };

  useEffect(() => {
    if (signatureModalOpen && sigTab === 'draw' && sigCanvasRef.current) {
      const canvas = sigCanvasRef.current;
      const dpr = window.devicePixelRatio || 2;
      const rect = canvas.getBoundingClientRect();
      canvas.width = (rect.width || 420) * dpr;
      canvas.height = (rect.height || 180) * dpr;
      const ctx = canvas.getContext('2d');
      ctx.scale(dpr, dpr);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = '#1E293B';
    }
  }, [signatureModalOpen, sigTab]);

  const getSigCoords = (e) => {
    const canvas = sigCanvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const touch = e.touches?.[0];
    const clientX = touch ? touch.clientX : e.clientX;
    const clientY = touch ? touch.clientY : e.clientY;
    return { x: clientX - rect.left, y: clientY - rect.top };
  };

  const startSigDraw = (e) => {
    if (!sigCanvasRef.current) return;
    isDrawingSigRef.current = true;
    const ctx = sigCanvasRef.current.getContext('2d');
    const { x, y } = getSigCoords(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
  };

  const moveSigDraw = (e) => {
    if (!isDrawingSigRef.current || !sigCanvasRef.current) return;
    if (e.cancelable) e.preventDefault();
    const ctx = sigCanvasRef.current.getContext('2d');
    const { x, y } = getSigCoords(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const stopSigDraw = () => {
    isDrawingSigRef.current = false;
  };

  const clearSigCanvas = () => {
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  };

  const handleSigFileProcess = async (file) => {
    if (!file) return;
    setSigError('');
    setSigSuccess('');
    try {
      const pngDataUrl = await processSignatureImageFile(file, { removeWhiteBg: sigCleanBg });
      setSigPreview(pngDataUrl);
    } catch (err) {
      setSigError(err.message || 'No se pudo procesar la imagen de firma.');
    }
  };

  const handleSaveUserSignature = async () => {
    setSigError('');
    setSigSuccess('');
    let finalDataUrl = sigPreview;

    if (sigTab === 'draw') {
      const trimmed = trimSignatureCanvas(sigCanvasRef.current, 10);
      if (!trimmed) {
        setSigError('Por favor dibuja tu firma en el recuadro antes de guardar.');
        return;
      }
      finalDataUrl = trimmed;
    }

    if (!finalDataUrl) {
      setSigError('Por favor selecciona un archivo PNG o dibuja tu firma primero.');
      return;
    }

    setSavingSig(true);
    try {
      const res = await fetch('/api/auth/firma', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ firma: finalDataUrl })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error al guardar la firma');

      const updatedUser = { ...user, firma: finalDataUrl };
      setUser(updatedUser);
      setSigPreview(finalDataUrl);
      localStorage.setItem('user', JSON.stringify(updatedUser));
      window.dispatchEvent(new CustomEvent('user-updated', { detail: updatedUser }));
      window.dispatchEvent(new CustomEvent('signature-updated', { detail: finalDataUrl }));

      setSigSuccess('¡Firma digital PNG guardada como predeterminada!');
      setTimeout(() => {
        setSignatureModalOpen(false);
        setSigSuccess('');
      }, 900);
    } catch (err) {
      setSigError(err.message || 'Error al guardar firma');
    } finally {
      setSavingSig(false);
    }
  };

  const handleRemoveUserSignature = async () => {
    if (!confirm('¿Deseas eliminar tu firma digital guardada?')) return;
    setSavingSig(true);
    setSigError('');
    try {
      const res = await fetch('/api/auth/firma', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ firma: null })
      });
      if (!res.ok) throw new Error('No se pudo eliminar la firma');
      const updatedUser = { ...user, firma: null };
      setUser(updatedUser);
      setSigPreview('');
      localStorage.setItem('user', JSON.stringify(updatedUser));
      window.dispatchEvent(new CustomEvent('user-updated', { detail: updatedUser }));
      window.dispatchEvent(new CustomEvent('signature-updated', { detail: null }));
      setSigSuccess('Firma eliminada de tu perfil.');
    } catch (err) {
      setSigError(err.message);
    } finally {
      setSavingSig(false);
    }
  };

  // Refs para los timers de inactividad
  const inactivityTimerRef = useRef(null);
  const warningTimerRef = useRef(null);
  const countdownIntervalRef = useRef(null);
  const isLoggingOutRef = useRef(false);

  const handleLogout = useCallback(async () => {
    if (isLoggingOutRef.current) return;
    isLoggingOutRef.current = true;
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
      localStorage.removeItem('user');
      router.push('/');
    } catch (err) {
      console.error('Logout error:', err);
    } finally {
      isLoggingOutRef.current = false;
    }
  }, [router]);

  // --- Sistema de cierre automático por inactividad ---
  const clearAllTimers = useCallback(() => {
    if (inactivityTimerRef.current) clearTimeout(inactivityTimerRef.current);
    if (warningTimerRef.current) clearTimeout(warningTimerRef.current);
    if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
  }, []);

  const resetInactivityTimer = useCallback(() => {
    if (!user) return;
    clearAllTimers();
    setShowSessionWarning(false);

    // Timer para mostrar el aviso (28 min)
    warningTimerRef.current = setTimeout(() => {
      setShowSessionWarning(true);
      setSessionCountdown(Math.floor(WARNING_BEFORE_MS / 1000));
      // Countdown visual
      countdownIntervalRef.current = setInterval(() => {
        setSessionCountdown(prev => {
          if (prev <= 1) {
            clearInterval(countdownIntervalRef.current);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    }, INACTIVITY_TIMEOUT_MS - WARNING_BEFORE_MS);

    // Timer para cerrar la sesión (30 min)
    inactivityTimerRef.current = setTimeout(() => {
      clearAllTimers();
      setShowSessionWarning(false);
      handleLogout();
    }, INACTIVITY_TIMEOUT_MS);
  }, [user, clearAllTimers, handleLogout]);

  const handleExtendSession = useCallback(() => {
    setShowSessionWarning(false);
    resetInactivityTimer();
  }, [resetInactivityTimer]);

  // Registrar eventos de actividad del usuario
  useEffect(() => {
    if (!user) return;

    const activityEvents = ['mousedown', 'keydown', 'scroll', 'touchstart', 'mousemove'];

    // Throttle para no reiniciar el timer en cada pixel de movimiento
    let lastActivity = Date.now();
    const throttledReset = () => {
      const now = Date.now();
      if (now - lastActivity > 30000) { // Solo reiniciar si pasaron 30s desde la última actividad registrada
        lastActivity = now;
        if (!showSessionWarning) {
          resetInactivityTimer();
        }
      }
    };

    activityEvents.forEach(event => {
      window.addEventListener(event, throttledReset, { passive: true });
    });

    // Iniciar el primer timer
    resetInactivityTimer();

    return () => {
      activityEvents.forEach(event => {
        window.removeEventListener(event, throttledReset);
      });
      clearAllTimers();
    };
  }, [user, showSessionWarning, resetInactivityTimer, clearAllTimers]);

  useEffect(() => {
    async function checkAuth() {
      try {
        const res = await fetch('/api/auth/me');
        if (!res.ok) {
          router.push('/');
          return;
        }
        const data = await res.json();
        if (data.user) {
          data.user.nombre = (data.user.nombre || '').replace(/\|/g, '').trim();
          setUser(data.user);
          localStorage.setItem('user', JSON.stringify(data.user));
          // Fetch notifications filtering out already-read ones per user ID/email in localStorage
          const readKey = `crepes_notifs_read_ids_${data.user.id || data.user.email || 'user'}`;
          const loadNotifs = () => {
            fetch(`/api/notifications?_t=${Date.now()}`, { cache: 'no-store' })
              .then(r => r.json())
              .then(nData => {
                const list = nData.notifications || [];
                let readSet = new Set();
                try {
                  const saved = JSON.parse(localStorage.getItem(readKey) || '[]');
                  if (Array.isArray(saved)) readSet = new Set(saved);
                } catch (e) { }
                setAllNotifications(list.map(n => ({ ...n, isRead: readSet.has(String(n.id || n.created_at)) })));
                const unread = list.filter(n => !readSet.has(String(n.id || n.created_at)));
                setNotifications(unread);
              })
              .catch(() => { });
          };
          loadNotifs();
          const loadVisitasCounters = async () => {
            if (!checkClientPermission(data.user, 'visitas')) return;
            try {
              const resV = await fetch(`/api/visitas?_t=${Date.now()}`, { cache: 'no-store' });
              if (!resV.ok) return;
              const dV = await resV.json();
              const vList = Array.isArray(dV.visitas) ? dV.visitas : [];
              const approvalCount = vList.filter(v => v.estado === 'finalizada').length;
              let pendingCount = vList.filter(v => ['pendiente', 'en_progreso', 'devuelta'].includes(v.estado)).length;

              if (checkClientPermission(data.user, 'mantenimiento') || checkClientPermission(data.user, 'sistemas')) {
                try {
                  const resMt = await fetch(`/api/mantenimientos?_t=${Date.now()}`, { cache: 'no-store' });
                  if (resMt.ok) {
                    const dMt = await resMt.json();
                    const mtList = dMt.mantenimientos || dMt.tickets || [];
                    pendingCount += mtList.filter(m => ['Pendiente', 'Asignado', 'En proceso', 'Por Aprobar'].includes(m.estado)).length;
                  }
                } catch (e) { }
              }

              setVisitasCounts({ approval: approvalCount, pending: pendingCount });
            } catch (e) { }
          };
          const loadReportesCounters = async () => {
            if (!checkClientPermission(data.user, 'reportes')) return;
            try {
              const resR = await fetch(`/api/reportes?_t=${Date.now()}`, { cache: 'no-store' });
              if (!resR.ok) return;
              const dR = await resR.json();
              const count = Array.isArray(dR.visitas) ? dR.visitas.length : 0;
              setReportesCounts({ general: count });
            } catch (e) { }
          };
          loadVisitasCounters();
          loadReportesCounters();
          const notifInterval = setInterval(() => {
            loadNotifs();
            loadVisitasCounters();
            loadReportesCounters();
          }, 25000);
          window.__crepesNotifInterval && clearInterval(window.__crepesNotifInterval);
          window.__crepesNotifInterval = notifInterval;
        } else {
          router.push('/');
        }
      } catch (err) {
        console.error('Auth verification error:', err);
        router.push('/');
      } finally {
        setLoading(false);
      }
    }
    checkAuth();
  }, [router]);

  useEffect(() => {
    const handleUserUpdated = (e) => {
      if (e.detail) {
        setUser(e.detail);
      }
    };
    const handleOpenAvatarModal = () => {
      setAvatarModalOpen(true);
    };
    const handleOpenSigModal = () => {
      setSignatureModalOpen(true);
    };
    window.addEventListener('user-updated', handleUserUpdated);
    window.addEventListener('open-avatar-modal', handleOpenAvatarModal);
    window.addEventListener('open-signature-modal', handleOpenSigModal);

    const handleGlobalKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSpotlightOpen(prev => !prev);
      } else if (e.key === 'Escape') {
        setSpotlightOpen(false);
      }
    };
    window.addEventListener('keydown', handleGlobalKeyDown);

    return () => {
      window.removeEventListener('user-updated', handleUserUpdated);
      window.removeEventListener('open-avatar-modal', handleOpenAvatarModal);
      window.removeEventListener('open-signature-modal', handleOpenSigModal);
      window.removeEventListener('keydown', handleGlobalKeyDown);
    };
  }, []);

  useEffect(() => {
    if (spotlightOpen) {
      setTimeout(() => spotlightInputRef.current?.focus(), 60);
    } else {
      setSpotlightQuery('');
      setSpotlightResults([]);
    }
  }, [spotlightOpen]);

  useEffect(() => {
    const q = spotlightQuery.trim();
    if (q.length < 2) {
      setSpotlightResults([]);
      setSpotlightLoading(false);
      return;
    }
    setSpotlightLoading(true);
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/global-search?q=${encodeURIComponent(q)}`);
        const data = await res.json();
        setSpotlightResults(data.results || []);
      } catch {
        setSpotlightResults([]);
      } finally {
        setSpotlightLoading(false);
      }
    }, 220);
    return () => clearTimeout(t);
  }, [spotlightQuery]);

  const handleChangeOwnPassword = async (e) => {
    e.preventDefault();
    setPwError('');
    setPwSuccess('');
    if (pwForm.newPassword !== pwForm.confirmPassword) {
      setPwError('La nueva contraseña y su confirmación no coinciden.');
      return;
    }
    setPwLoading(true);
    try {
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currentPassword: pwForm.currentPassword,
          newPassword: pwForm.newPassword
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo cambiar la contraseña');
      setPwSuccess(data.message || 'Contraseña actualizada.');
      setPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      setTimeout(() => {
        setPasswordModalOpen(false);
        setPwSuccess('');
      }, 1100);
    } catch (err) {
      setPwError(err.message);
    } finally {
      setPwLoading(false);
    }
  };

  const markAllNotificationsRead = () => {
    try {
      const readKey = `crepes_notifs_read_ids_${user?.id || user?.email || 'user'}`;
      const prev = JSON.parse(localStorage.getItem(readKey) || '[]');
      const nextIds = Array.from(new Set([...(Array.isArray(prev) ? prev : []), ...allNotifications.map(n => String(n.id || n.created_at))]));
      localStorage.setItem(readKey, JSON.stringify(nextIds.slice(-250)));
    } catch (e) { }
    setNotifications([]);
    setAllNotifications(prev => prev.map(n => ({ ...n, isRead: true })));
  };

  // Guardia de navegación directa por URL según rol y permisos personalizados
  useEffect(() => {
    if (loading || !user || !pathname || pathname === '/dashboard') return;
    const liveSearch = typeof window !== 'undefined' ? window.location.search : currentSearch;
    const modKey = resolveModuleForRoute(pathname, liveSearch);
    if (modKey && !checkClientPermission(user, modKey)) {
      router.replace('/dashboard');
    }
  }, [loading, user, pathname, currentSearch, router]);

  if (loading) {
    return (
      <div className="layout-loader">
        <div className="spinner"></div>
        <p>Verificando credenciales...</p>
        <style jsx>{`
          .layout-loader {
            min-height: 100vh;
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            background-color: var(--color-bg-primary);
            color: var(--color-primary-dark);
            gap: 15px;
          }
          .spinner {
            width: 50px;
            height: 50px;
            border: 5px solid var(--color-bg-secondary);
            border-top: 5px solid var(--color-primary);
            border-radius: 50%;
            animation: spin 1s linear infinite;
          }
          @keyframes spin {
            0% { transform: rotate(0deg); }
            100% { transform: rotate(360deg); }
          }
        `}</style>
      </div>
    );
  }

  if (!user) return null;

  // Permisos de módulos unificados con src/lib/permissions-config.js
  const hasAccess = (path) => {
    const modKey = resolveModuleForRoute(path, '');
    if (!modKey) return false;
    return checkClientPermission(user, modKey);
  };

  const activeRouteModKey = resolveModuleForRoute(pathname, currentSearch);
  const isCurrentRouteUnauthorized = pathname !== '/dashboard' && activeRouteModKey && !checkClientPermission(user, activeRouteModKey);

  const userRolInt = parseInt(user.rol_id);
  const isModoVisitaAuxiliar = [10, 11, 12, 13, 14, 15, 16].includes(userRolInt);
  const isModoVisitaJefe = [3, 4, 5, 6, 7, 9].includes(userRolInt);
  const defaultModoVisitaTab = isModoVisitaAuxiliar
    ? 'pending_tasks'
    : isModoVisitaJefe
      ? 'awaiting_approval'
      : 'list';

  const modoVisitaSubItems = [
    {
      name: 'Pendientes de Aprobación',
      path: '/visitas?tab=awaiting_approval',
      tab: 'awaiting_approval',
      visible: hasAccess('/visitas') && checkClientActionPermission(user, 'visitas', 'firmar_jefe'),
      showCounter: true,
      badgeCount: visitasCounts.approval,
      icon: (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M9 11l3 3L22 4" />
          <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
        </svg>
      )
    },
    {
      name: 'Tareas por Ejecutar',
      path: '/visitas?tab=pending_tasks',
      tab: 'pending_tasks',
      visible: hasAccess('/visitas') && checkClientActionPermission(user, 'visitas', 'evaluar'),
      showCounter: true,
      badgeCount: visitasCounts.pending,
      icon: (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
        </svg>
      )
    },
    {
      name: 'Historial de Visitas',
      path: '/visitas?tab=list',
      tab: 'list',
      visible: hasAccess('/visitas'),
      showCounter: false,
      icon: (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <polyline points="14 2 14 8 20 8" />
          <line x1="16" y1="13" x2="8" y2="13" />
          <line x1="16" y1="17" x2="8" y2="17" />
        </svg>
      )
    },
    {
      name: 'Registrar Visita',
      path: '/visitas?tab=new',
      tab: 'new',
      visible: hasAccess('/visitas') && checkClientActionPermission(user, 'visitas', 'crear'),
      showCounter: false,
      icon: (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="10" />
          <line x1="12" y1="8" x2="12" y2="16" />
          <line x1="8" y1="12" x2="16" y2="12" />
        </svg>
      )
    },
    {
      name: 'Configurar / Modificar Ítems',
      path: '/visitas?tab=templates',
      tab: 'templates',
      visible: hasAccess('/plantillas'),
      showCounter: false,
      icon: (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
          <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
        </svg>
      )
    }
  ].filter(sub => sub.visible);

  const reportesAreaSubItems = [
    {
      name: 'Reporte General y Operaciones',
      path: '/reportes?tab=general',
      tab: 'general',
      visible: hasAccess('/reportes'),
      showCounter: true,
      badgeCount: reportesCounts.general,
      icon: (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <polyline points="14 2 14 8 20 8" />
          <line x1="16" y1="13" x2="8" y2="13" />
          <line x1="16" y1="17" x2="8" y2="17" />
        </svg>
      )
    },
    {
      name: 'Analítica de Comportamiento e Histórico por Sub-Área (Calidad)',
      path: '/reportes?tab=calidad',
      tab: 'calidad',
      visible: hasAccess('/reportes') && checkClientActionPermission(user, 'reportes', 'calidad_avanzado'),
      showCounter: false,
      icon: (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 3v18h18" />
          <path d="M7 14l4-4 4 3 5-6" />
        </svg>
      )
    }
  ].filter(sub => sub.visible);

  const sections = [
    {
      id: 'inicio',
      title: 'Inicio',
      path: '/dashboard',
      isDirectLink: true,
      icon: (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
          <polyline points="9 22 9 12 15 12 15 22" />
        </svg>
      ),
      items: [
        {
          name: 'Inicio',
          path: '/dashboard',
          accessPath: '/dashboard'
        }
      ]
    },
    {
      id: 'operacion',
      title: 'OPERACIÓN',
      icon: (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="10" />
          <polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" />
        </svg>
      ),
      items: [
        {
          name: 'Gestión Territorial',
          path: '/territorial',
          accessPath: '/territorial',
          icon: (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
              <circle cx="12" cy="10" r="3" />
            </svg>
          )
        },
        {
          name: 'Calendario',
          path: '/calendario',
          accessPath: '/calendario',
          icon: (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
              <line x1="16" y1="2" x2="16" y2="6" />
              <line x1="8" y1="2" x2="8" y2="6" />
              <line x1="3" y1="10" x2="21" y2="10" />
            </svg>
          )
        },
        {
          name: 'Bloqueos Horario',
          path: '/bloqueos',
          accessPath: '/bloqueos',
          icon: (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
              <path d="M7 11V7a5 5 0 0 1 10 0v4" />
            </svg>
          )
        },
        {
          name: 'Modo Visita',
          path: '/visitas',
          accessPath: '/visitas',
          isCollapsible: true,
          children: modoVisitaSubItems,
          icon: (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
              <circle cx="12" cy="7" r="4" />
            </svg>
          )
        }
      ]
    },
    {
      id: 'activos',
      title: 'ACTIVOS Y DOCUMENTOS',
      icon: (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
        </svg>
      ),
      items: [
        {
          name: 'Inventario / Escáner',
          path: '/equipos',
          accessPath: '/equipos',
          icon: (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
              <circle cx="12" cy="13" r="4" />
            </svg>
          )
        },
        {
          name: 'Acta de Entrega',
          path: '/equipos/entrega',
          accessPath: '/actas_entrega',
          icon: (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <polyline points="14 2 14 8 20 8" />
              <line x1="16" y1="13" x2="8" y2="13" />
              <line x1="16" y1="17" x2="8" y2="17" />
              <polyline points="10 9 9 9 8 9" />
            </svg>
          )
        },
        {
          name: 'Repositorio Archivos',
          path: '/archivos',
          accessPath: '/archivos',
          icon: (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
            </svg>
          )
        }
      ]
    },
    {
      id: 'soporte',
      title: 'SOPORTE',
      icon: (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
        </svg>
      ),
      items: [
        {
          name: 'Mantenimiento (MT)',
          path: '/mantenimiento',
          accessPath: '/mantenimiento',
          icon: (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
            </svg>
          )
        },
        {
          name: 'Sistemas (ST)',
          path: '/sistemas',
          accessPath: '/sistemas',
          icon: (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="2" y="3" width="20" height="14" rx="2" ry="2" />
              <line x1="8" y1="21" x2="16" y2="21" />
              <line x1="12" y1="17" x2="12" y2="21" />
            </svg>
          )
        }
      ]
    },
    {
      id: 'calidad',
      title: 'CALIDAD',
      icon: (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
          <path d="M9 12l2 2 4-4" />
        </svg>
      ),
      items: [
        {
          name: 'Matriz BPM',
          path: '/calidad-bpm',
          accessPath: '/calidad-bpm',
          icon: (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="3" width="18" height="18" rx="2" />
              <line x1="3" y1="9" x2="21" y2="9" />
              <line x1="3" y1="15" x2="21" y2="15" />
              <line x1="9" y1="3" x2="9" y2="21" />
              <line x1="15" y1="3" x2="15" y2="21" />
            </svg>
          )
        }
      ]
    },
    {
      id: 'compras',
      title: 'COMPRAS',
      icon: (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" />
          <line x1="3" y1="6" x2="21" y2="6" />
          <path d="M16 10a4 4 0 0 1-8 0" />
        </svg>
      ),
      items: [
        {
          name: 'Órdenes de Compra',
          path: '/ordenes-compra',
          accessPath: '/ordenes-compra',
          icon: (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M14 2H6a2 2 0 0 0-2 2v16l3-2 3 2 3-2 3 2 3-2V8z" />
              <polyline points="14 2 14 8 20 8" />
              <line x1="8" y1="13" x2="16" y2="13" />
              <line x1="8" y1="17" x2="13" y2="17" />
            </svg>
          )
        }
      ]
    },
    {
      id: 'reportes',
      title: 'REPORTES',
      icon: (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <line x1="18" y1="20" x2="18" y2="10" />
          <line x1="12" y1="20" x2="12" y2="4" />
          <line x1="6" y1="20" x2="6" y2="14" />
        </svg>
      ),
      items: [
        {
          name: 'Reportes por Área',
          path: '/reportes',
          accessPath: '/reportes',
          isCollapsible: true,
          subMenuKey: 'reportesArea',
          defaultTab: 'general',
          children: reportesAreaSubItems,
          icon: (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="18" y1="20" x2="18" y2="10" />
              <line x1="12" y1="20" x2="12" y2="4" />
              <line x1="6" y1="20" x2="6" y2="14" />
            </svg>
          )
        },
        {
          name: 'Reporte Órdenes de Compra',
          path: '/ordenes-compra?tab=reportes',
          accessPath: '/ordenes-compra',
          requiredAction: ['ordenes_compra', 'ver_reportes'],
          icon: (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 3v18h18" />
              <path d="M18 17V9" />
              <path d="M13 17V5" />
              <path d="M8 17v-3" />
            </svg>
          )
        }
      ]
    },
    {
      id: 'admin',
      title: 'ADMINISTRACIÓN DEL SISTEMA',
      icon: (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      ),
      items: [
        {
          name: 'Gestión de Usuarios',
          path: '/admin?tab=usuarios',
          accessPath: '/admin',
          icon: (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
              <circle cx="9" cy="7" r="4" />
              <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
              <path d="M16 3.13a4 4 0 0 1 0 7.75" />
            </svg>
          )
        },
        {
          name: 'Gestión de Cargos',
          path: '/admin?tab=cargos',
          accessPath: '/admin',
          icon: (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="2" y="7" width="20" height="14" rx="2" ry="2" />
              <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
            </svg>
          )
        },
        {
          name: 'Matriz de Permisos',
          path: '/admin?tab=roles',
          accessPath: '/admin',
          icon: (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
              <path d="M9 12l2 2 4-4" />
            </svg>
          )
        },
        {
          name: 'Gestión PDVs',
          path: '/admin?tab=pdvs',
          accessPath: '/admin',
          icon: (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 9l2-4h14l2 4" />
              <path d="M3 9v10a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V9" />
              <path d="M9 21V13h6v8" />
            </svg>
          )
        },
        {
          name: 'Ciudades',
          path: '/admin?tab=ciudades',
          accessPath: '/admin',
          icon: (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
              <circle cx="12" cy="10" r="3" />
            </svg>
          )
        },
        {
          name: 'Áreas de Inspección',
          path: '/admin?tab=areas',
          accessPath: '/admin',
          icon: (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
            </svg>
          )
        },
        {
          name: 'Configuración de Correo',
          path: '/admin?tab=correo',
          accessPath: '/admin',
          icon: (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
              <polyline points="22,6 12,13 2,6" />
            </svg>
          )
        },
        {
          name: 'Bitácora del Sistema',
          path: '/auditoria',
          accessPath: '/auditoria',
          icon: (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <polyline points="14 2 14 8 20 8" />
              <line x1="16" y1="13" x2="8" y2="13" />
              <line x1="16" y1="17" x2="8" y2="17" />
            </svg>
          )
        }
      ]
    }
  ];

  // Filter sections by access permissions
  const filteredSections = sections.map(section => {
    const visibleItems = section.items.filter(item => {
      if (item.isCollapsible) {
        return Array.isArray(item.children) && item.children.length > 0;
      }
      if (!hasAccess(item.accessPath)) return false;
      if (Array.isArray(item.requiredAction) && item.requiredAction.length === 2) {
        return checkClientActionPermission(user, item.requiredAction[0], item.requiredAction[1]);
      }
      return true;
    });
    return { ...section, items: visibleItems };
  }).filter(section => section.items.length > 0);

  const getPageTitle = () => {
    if (pathname === '/dashboard') return 'Resumen Operativo';
    if (pathname === '/territorial') return 'Estado Territorial de PDV';
    if (pathname === '/calendario') return 'Calendario de Visitas';
    if (pathname === '/visitas') return 'Modo Visita Inteligente';
    if (pathname === '/solicitudes') return 'Solicitudes de Soporte Técnico';
    if (pathname === '/equipos/entrega') return 'Acta de Entrega de Equipos';
    if (pathname === '/ordenes-compra') {
      return currentSearch.includes('tab=reportes')
        ? 'Reporte de Órdenes de Compra'
        : 'Órdenes de Compra — Administración';
    }
    if (pathname === '/equipos') return 'Equipos & Escaneo QR';
    if (pathname === '/bloqueos') return 'Gestión de Bloqueos de Horario';
    if (pathname === '/archivos') return 'Repositorio Central de Archivos';
    if (pathname === '/admin') return 'Panel de Administración';
    if (pathname === '/mantenimiento') return 'Módulo de Mantenimiento (MT)';
    if (pathname === '/sistemas') return 'Sistemas y Soporte TI (ST)';
    if (pathname === '/auditoria') return 'Bitácora del Sistema y Auditoría';
    if (pathname === '/calidad-bpm') return 'Matriz BPM — Calidad';
    return 'Crepes en Punto';
  };

  return (
    <div className="app-layout">
      {/* Sidebar Overlay for Mobile */}
      <div
        className={`sidebar-overlay ${sidebarOpen ? 'active' : ''}`}
        onClick={() => setSidebarOpen(false)}
      ></div>

      {/* Sidebar */}
      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="sidebar-header">
          <div className="sidebar-logo" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
            {!logoError ? (
              <img
                src="/images/logo-crepes-round-brown.png"
                alt="Crepes & Waffles"
                onError={() => setLogoError(true)}
                style={{ width: '100%', height: '100%', objectFit: 'contain' }}
              />
            ) : (
              "🥞"
            )}
          </div>
          <div className="sidebar-brand" style={{ flex: 1, minWidth: 0 }}>
            <h2>Crepes &amp; Waffles</h2>
            <p>Crepes en Punto</p>
          </div>
          <button
            type="button"
            className="sidebar-mobile-close"
            onClick={() => setSidebarOpen(false)}
            aria-label="Cerrar menú lateral"
            title="Cerrar menú"
          >
            ✕
          </button>
        </div>

        <nav className="sidebar-nav" style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          {filteredSections.map((section) => {
            if (section.isDirectLink) {
              const isDirectActive = pathname === section.path;
              return (
                <Link
                  key={section.id}
                  href={section.path}
                  scroll={false}
                  className={`sidebar-link sidebar-category-btn sidebar-direct-link ${isDirectActive ? 'active' : ''}`}
                  onClick={() => {
                    setSidebarOpen(false);
                    setActiveSidebarItem(section.title);
                    if (typeof window !== 'undefined') {
                      sessionStorage.setItem('crepes_active_sidebar_item', section.title);
                    }
                    setCurrentSearch('');
                  }}
                >
                  <span className="sidebar-link-icon" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '20px', height: '20px', color: 'currentColor' }}>
                    {section.icon}
                  </span>
                  <span className="sidebar-link-text sidebar-category-title">{section.title}</span>
                </Link>
              );
            }

            const isSectionOpen = Boolean(openCategories[section.id]);
            const activeCategoryId = resolveSidebarCategory(pathname, currentSearch);
            const isSectionActive = activeCategoryId === section.id;

            // Contador agregado para la categoría (ej. Modo Visita dentro de Operación)
            const sectionPendingBadge = section.items.reduce((acc, it) => {
              if (it.isCollapsible && Array.isArray(it.children)) {
                return acc + it.children.reduce((s, c) => s + (c.showCounter ? (Number(c.badgeCount) || 0) : 0), 0);
              }
              return acc;
            }, 0);

            return (
              <div key={section.id} className="sidebar-collapsible-group">
                <button
                  type="button"
                  className={`sidebar-link sidebar-collapsible-btn sidebar-category-btn ${isSectionActive ? 'parent-active' : ''} ${isSectionOpen ? 'expanded' : ''}`}
                  onClick={() => setOpenCategories(prev => ({ ...prev, [section.id]: !prev[section.id] }))}
                  aria-expanded={isSectionOpen}
                >
                  <span className="sidebar-link-icon" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '20px', height: '20px', color: 'currentColor' }}>
                    {section.icon}
                  </span>
                  <span className="sidebar-link-text sidebar-category-title">{section.title}</span>
                  {!isSectionOpen && sectionPendingBadge > 0 && (
                    <span className="sidebar-sublink-badge has-items" title="Tareas o aprobaciones pendientes">
                      {sectionPendingBadge}
                    </span>
                  )}
                  <span
                    className="sidebar-chevron"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      transform: isSectionOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                      transition: 'transform 0.22s ease',
                      opacity: 0.85
                    }}
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="6 9 12 15 18 9" />
                    </svg>
                  </span>
                </button>

                {isSectionOpen && (
                  <div className="sidebar-submenu">
                    {section.items.map((item) => {
                      if (item.isCollapsible && Array.isArray(item.children)) {
                        const isParentRoute = pathname === item.path;
                        const isSubOpen = item.subMenuKey === 'reportesArea' ? reportesAreaOpen : modoVisitaOpen;
                        const toggleSubOpen = () => {
                          if (item.subMenuKey === 'reportesArea') {
                            setReportesAreaOpen(prev => !prev);
                          } else {
                            setModoVisitaOpen(prev => !prev);
                          }
                        };
                        const fallbackTab = item.defaultTab || defaultModoVisitaTab;
                        const currentTabParam = isParentRoute
                          ? (new URLSearchParams(currentSearch).get('tab') || fallbackTab)
                          : null;
                        const collapsedTotalBadge = item.children.reduce(
                          (sum, c) => sum + (c.showCounter ? (Number(c.badgeCount) || 0) : 0),
                          0
                        );

                        return (
                          <div key={`${section.id}-${item.name}`} className="sidebar-collapsible-group">
                            <button
                              type="button"
                              className={`sidebar-sublink sidebar-collapsible-btn ${isParentRoute ? 'parent-active' : ''} ${isSubOpen ? 'expanded' : ''}`}
                              onClick={toggleSubOpen}
                              aria-expanded={isSubOpen}
                              style={{ width: '100%', border: 'none', background: isParentRoute ? 'rgba(107, 58, 42, 0.45)' : 'transparent', textAlign: 'left', cursor: 'pointer' }}
                            >
                              <span className="sidebar-sublink-icon">{item.icon}</span>
                              <span className="sidebar-sublink-text">{item.name}</span>
                              {!isSubOpen && collapsedTotalBadge > 0 && (
                                <span className="sidebar-sublink-badge has-items" title="Registros / Pendientes">
                                  {collapsedTotalBadge}
                                </span>
                              )}
                              <span
                                className="sidebar-chevron"
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  transform: isSubOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                                  transition: 'transform 0.22s ease',
                                  opacity: 0.85
                                }}
                              >
                                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                                  <polyline points="6 9 12 15 18 9" />
                                </svg>
                              </span>
                            </button>

                            {isSubOpen && (
                              <div className="sidebar-submenu nested">
                                {item.children.map((sub) => {
                                  const isSubActive = isParentRoute && currentTabParam === sub.tab;
                                  return (
                                    <Link
                                      key={sub.path}
                                      href={sub.path}
                                      scroll={false}
                                      className={`sidebar-sublink ${isSubActive ? 'active' : ''}`}
                                      onClick={() => {
                                        setSidebarOpen(false);
                                        setActiveSidebarItem(sub.name);
                                        if (typeof window !== 'undefined') {
                                          sessionStorage.setItem('crepes_active_sidebar_item', sub.name);
                                        }
                                        setCurrentSearch(`?tab=${sub.tab}`);
                                        if (typeof window !== 'undefined') {
                                          window.dispatchEvent(new CustomEvent('crepes-sidebar-nav', {
                                            detail: { path: sub.path, base: item.path, tab: sub.tab, name: sub.name }
                                          }));
                                        }
                                      }}
                                    >
                                      <span className="sidebar-sublink-icon">{sub.icon}</span>
                                      <span className="sidebar-sublink-text">{sub.name}</span>
                                      {sub.showCounter && (
                                        <span className={`sidebar-sublink-badge ${sub.badgeCount > 0 ? 'has-items' : ''}`}>
                                          {sub.badgeCount}
                                        </span>
                                      )}
                                    </Link>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      }

                      const [itemBase, itemQuery] = item.path.split('?');
                      const isSameBase = pathname === itemBase;
                      let isActive = false;

                      if (isSameBase) {
                        const currentParams = new URLSearchParams(currentSearch);
                        const currentTab = currentParams.get('tab');
                        const itemParams = new URLSearchParams(itemQuery || '');
                        const itemTab = itemParams.get('tab');

                        let queryMatches = false;
                        if (itemTab) {
                          if (itemBase === '/admin' && itemTab === 'usuarios') {
                            queryMatches = !currentTab || currentTab === 'usuarios';
                          } else {
                            queryMatches = currentTab === itemTab;
                          }
                        } else {
                          queryMatches = !currentTab;
                        }

                        if (queryMatches) {
                          const duplicateItems = filteredSections
                            .flatMap(s => s.items)
                            .filter(i => i.path === item.path);

                          if (duplicateItems.length > 1) {
                            if (activeSidebarItem && duplicateItems.some(i => i.name === activeSidebarItem)) {
                              isActive = activeSidebarItem === item.name;
                            } else {
                              isActive = duplicateItems[0].name === item.name;
                            }
                          } else {
                            isActive = true;
                          }
                        }
                      }

                      return (
                        <Link
                          key={`${section.id}-${item.name}`}
                          href={item.path}
                          scroll={false}
                          className={`sidebar-sublink ${isActive ? 'active' : ''}`}
                          onClick={() => {
                            setSidebarOpen(false);
                            setActiveSidebarItem(item.name);
                            if (typeof window !== 'undefined') {
                              sessionStorage.setItem('crepes_active_sidebar_item', item.name);
                            }
                            const nextQuery = itemQuery ? `?${itemQuery}` : '';
                            setCurrentSearch(nextQuery);
                            if (typeof window !== 'undefined') {
                              const nextTab = new URLSearchParams(itemQuery || '').get('tab') || null;
                              window.dispatchEvent(new CustomEvent('crepes-sidebar-nav', {
                                detail: { path: item.path, base: itemBase, tab: nextTab, name: item.name }
                              }));
                            }
                          }}
                        >
                          <span className="sidebar-sublink-icon">{item.icon}</span>
                          <span className="sidebar-sublink-text">{item.name}</span>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <div
            className="sidebar-user"
            onClick={() => setAvatarModalOpen(true)}
            style={{ cursor: 'pointer', transition: 'all 0.2s' }}
            title="Haz clic para cambiar tu foto de perfil"
          >
            <div className="sidebar-user-avatar" style={{ overflow: 'hidden', padding: 0, position: 'relative' }}>
              {user.avatar ? (
                <img src={user.avatar} alt={user.nombre} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              ) : (
                user.nombre.substring(0, 2).toUpperCase()
              )}
              <div className="avatar-edit-badge" title="Cambiar foto">📷</div>
            </div>
            <div className="sidebar-user-info">
              <div className="sidebar-user-name" title={(user.nombre || '').replace(/\|/g, '').trim()}>{(user.nombre || '').replace(/\|/g, '').trim()}</div>
              <div className="sidebar-user-role">{user.rol_nombre || 'Usuario'}</div>
            </div>
            <div style={{ color: 'rgba(255,255,255,0.7)', fontSize: '0.75rem', padding: '3px 6px', background: 'rgba(255,255,255,0.08)', borderRadius: '6px', border: '1px solid rgba(255,255,255,0.1)' }} title="Cambiar foto">
              📷
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="main-content">
        <a href="#main-content" className="skip-link">Saltar al contenido principal</a>
        <header className={`header ${pathname === '/mantenimiento' || pathname === '/sistemas' ? 'header-mant-mobile' : ''}`}>
          <button
            type="button"
            className="header-menu-btn"
            onClick={() => setSidebarOpen((prev) => !prev)}
            aria-label="Abrir menú general del sistema"
            aria-expanded={sidebarOpen}
          >
            <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
              <line x1="3" y1="6" x2="21" y2="6" />
              <line x1="3" y1="12" x2="21" y2="12" />
              <line x1="3" y1="18" x2="21" y2="18" />
            </svg>
          </button>

          {/* Desktop Title & Date */}
          <div className="header-title desktop-only-header">
            <h1>{getPageTitle()}</h1>
            <p className="header-date">
              {new Date().toLocaleDateString('es-ES', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
            </p>
          </div>

          {/* Mobile Logo & Brand (Crepes & Waffles) */}
          <div className="header-brand-mobile-custom align-left">
            <img
              src="/logo_crepes_waffles.svg"
              alt="Crepes & Waffles"
              style={{ height: '17px', width: 'auto', objectFit: 'contain', filter: 'brightness(0) invert(0.95)' }}
            />
          </div>

          <div className="header-actions">
            {/* Botón Buscador Global Ctrl + K (Desktop) */}
            <button
              type="button"
              onClick={() => setSpotlightOpen(true)}
              className="desktop-only-header"
              style={{
                display: 'flex', alignItems: 'center', gap: '10px',
                background: '#FAF6F0', border: '1px solid #E5D8CC', borderRadius: '10px',
                padding: '7px 12px', cursor: 'pointer', color: '#6B5B52', fontSize: '0.78rem',
                fontWeight: 600, marginRight: '8px', transition: 'all 0.15s'
              }}
              title="Búsqueda rápida en todo el sistema (Ctrl + K)"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3"><circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" /></svg>
              <span>Buscar ticket, equipo, PDV...</span>
              <kbd style={{ background: '#fff', border: '1px solid #D1C7BD', borderRadius: '5px', padding: '1px 6px', fontSize: '0.66rem', fontWeight: 800, color: '#3D2314' }}>Ctrl K</kbd>
            </button>

            {pathname !== '/dashboard' && (
              <div className="header-logo-container desktop-only-header" style={{ marginRight: '15px', display: 'flex', alignItems: 'center' }}>
                <img src="/logo_crepes_waffles.svg" alt="Crepes & Waffles" style={{ height: '26px', width: 'auto', objectFit: 'contain' }} />
              </div>
            )}
            {/* Notification Bell */}
            <div className="desktop-only-header" style={{ position: 'relative' }}>
              <button
                style={{ cursor: 'pointer', position: 'relative', background: 'none', border: 'none', padding: '8px', borderRadius: 'var(--radius-md)', display: 'flex', alignItems: 'center', justifyContent: 'center', minWidth: '44px', minHeight: '44px' }}
                onClick={() => { setNotifMenuOpen(prev => !prev); setProfileMenuOpen(false); }}
                aria-label={notifications.length > 0 ? `Notificaciones, ${notifications.length} nuevas` : 'Notificaciones'}
                className="touch-target-min"
              >
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: '#6B5B52' }}>
                  <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                  <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                </svg>
                {notifications.length > 0 && (
                  <span style={{ position: 'absolute', top: '-6px', right: '-6px', background: '#EF4444', color: '#fff', borderRadius: '50%', width: '16px', height: '16px', fontSize: '0.55rem', fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    {notifications.length}
                  </span>
                )}
              </button>

              {/* Notifications Dropdown */}
              {notifMenuOpen && (
                <>
                  <div onClick={() => setNotifMenuOpen(false)} style={{ position: 'fixed', inset: 0, zIndex: 9998 }} />
                  <div style={{
                    position: 'absolute', top: 'calc(100% + 15px)', right: '-10px',
                    background: '#fff', borderRadius: '12px', border: '1px solid #E8DDD4',
                    boxShadow: '0 8px 24px rgba(107,58,42,0.14)', minWidth: '280px',
                    zIndex: 9999, overflow: 'hidden', animation: 'dropDown 0.15s ease'
                  }}>
                    <div style={{ padding: '14px 16px', borderBottom: '1px solid #F0EAE1', background: '#FDFAF7', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div style={{ fontWeight: 700, fontSize: '0.85rem', color: '#2C1810' }}>Notificaciones</div>
                      <button
                        onClick={() => {
                          try {
                            const readKey = `crepes_notifs_read_ids_${user?.id || user?.email || 'user'}`;
                            const prev = JSON.parse(localStorage.getItem(readKey) || '[]');
                            const nextIds = Array.from(new Set([...(Array.isArray(prev) ? prev : []), ...notifications.map(n => String(n.id || n.created_at))]));
                            localStorage.setItem(readKey, JSON.stringify(nextIds.slice(-200)));
                          } catch (e) { }
                          setNotifications([]);
                        }}
                        style={{
                          fontSize: '0.65rem', color: '#6B3A2A', fontWeight: 600,
                          background: 'none', border: 'none', padding: '8px 12px',
                          borderRadius: '6px', cursor: 'pointer',
                          minHeight: '44px', minWidth: '44px'
                        }}
                        className="touch-target-min"
                        aria-label="Marcar todas las notificaciones como leídas"
                      >
                        Marcar leídas
                      </button>
                    </div>
                    <div style={{ maxHeight: '300px', overflowY: 'auto', display: 'flex', flexDirection: 'column' }}>

                      {notifications.length === 0 ? (
                        <div style={{ padding: '20px', textAlign: 'center', color: '#9CA3AF', fontSize: '0.75rem' }}>No tienes notificaciones nuevas.</div>
                      ) : (
                        notifications.map((notif, idx) => {
                          const isWarning = notif.estado_color === 'yellow' || notif.estado_color === 'orange';
                          const isCritical = notif.estado_color === 'red';
                          const bgColor = isCritical ? '#EF4444' : isWarning ? '#EAB308' : '#22C55E';

                          const timeString = new Date(notif.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

                          return (
                            <div
                              key={idx}
                              className="notif-item"
                              onClick={() => {
                                setNotifMenuOpen(false);
                                if (notif.link) router.push(notif.link);
                              }}
                              style={{ padding: '12px 16px', borderBottom: '1px solid #F9F7F5', cursor: 'pointer', display: 'flex', gap: '12px', alignItems: 'flex-start' }}
                            >
                              <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: bgColor, marginTop: '6px', flexShrink: 0 }}></div>
                              <div>
                                <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#2C1810', marginBottom: '2px' }}>
                                  {notif.titulo || `Cambio de estado: ${notif.ciudad_nombre}`}
                                </div>
                                <div style={{ fontSize: '0.7rem', color: '#6B5B52' }}>
                                  {notif.mensaje ? (
                                    <>{notif.mensaje} — <strong>{notif.pdv_nombre}</strong> (Por {notif.usuario})</>
                                  ) : (
                                    <>El PDV <strong>{notif.pdv_nombre}</strong> pasó a estado <span style={{ color: bgColor, fontWeight: 700 }}>{notif.estado_nombre}</span>. (Por {notif.usuario})</>
                                  )}
                                </div>
                                <div style={{ fontSize: '0.65rem', color: '#9CA3AF', marginTop: '4px' }}>Hoy a las {timeString}</div>
                              </div>
                            </div>
                          );
                        })
                      )}

                    </div>
                    <div style={{ padding: '10px 16px', borderTop: '1px solid #F0EAE1', textAlign: 'center', background: '#F8F6F2' }}>
                      <button
                        style={{
                          fontSize: '0.75rem', color: '#6B3A2A', fontWeight: 600,
                          background: 'none', border: 'none', padding: '10px 16px',
                          borderRadius: '8px', cursor: 'pointer', textDecoration: 'none',
                          minHeight: '44px', width: '100%'
                        }}
                        className="touch-target-min"
                        onClick={() => { setNotifMenuOpen(false); setNotifDrawerOpen(true); }}
                        aria-label="Ver todas las notificaciones"
                      >
                        Ver centro de notificaciones ({allNotifications.length}) →
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
            {/* Admin Profile with dropdown */}
            <div style={{ position: 'relative' }} className="desktop-only-header">
              <button
                className="header-admin-profile touch-target-min"
                onClick={() => { setProfileMenuOpen(prev => !prev); setNotifMenuOpen(false); }}
                aria-label={`Menú de usuario, ${user?.nombre || 'Administrador'}`}
                style={{ background: 'none', border: 'none', padding: '6px 10px', borderRadius: 'var(--radius-md)', display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', minWidth: '44px', minHeight: '44px' }}
              >
                <div className="header-admin-avatar" style={{ overflow: 'hidden', padding: 0, flexShrink: 0, width: '32px', height: '32px', borderRadius: '50%', background: 'linear-gradient(135deg, var(--color-primary-dark), var(--color-primary))', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-text-on-primary)', fontWeight: 700, fontSize: '0.75rem' }}>
                  {user.avatar ? (
                    <img src={user.avatar} alt={user.nombre} style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%' }} />
                  ) : (
                    user.nombre.substring(0, 2).toUpperCase()
                  )}
                </div>
                <div className="header-admin-info" style={{ display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0 }}>
                  <span className="header-admin-name" style={{ fontSize: '0.78rem', fontWeight: 600, color: '#2C1810', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{(user.nombre || '').replace(/\|/g, '').trim()}</span>
                  <span className="header-admin-email" style={{ fontSize: '0.62rem', color: '#9CA3AF', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{user.email || user.correo || 'admin@crepes.com'}</span>
                </div>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"
                  style={{ color: '#9CA3AF', flexShrink: 0, transform: profileMenuOpen ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s' }}>
                  <polyline points="6 9 12 15 18 9" />
                </svg>
              </button>

              {/* Dropdown menu */}
              {profileMenuOpen && (
                <>
                  {/* backdrop */}
                  <div onClick={() => setProfileMenuOpen(false)} style={{ position: 'fixed', inset: 0, zIndex: 9998 }} />
                  <div style={{
                    position: 'absolute', top: 'calc(100% + 10px)', right: 0,
                    background: '#fff', borderRadius: '12px', border: '1px solid #E8DDD4',
                    boxShadow: '0 8px 24px rgba(107,58,42,0.14)', minWidth: '200px',
                    zIndex: 9999, overflow: 'hidden', animation: 'dropDown 0.15s ease'
                  }}>
                    {/* User info header */}
                    <div style={{ padding: '14px 16px', borderBottom: '1px solid #F0EAE1', background: '#FDFAF7' }}>
                      <div style={{ fontWeight: 700, fontSize: '0.85rem', color: '#2C1810' }}>{(user.nombre || '').replace(/\|/g, '').trim()}</div>
                      <div style={{ fontSize: '0.72rem', color: '#9CA3AF', marginTop: '2px' }}>{user.rol_nombre || 'Administrador'}</div>
                    </div>
                    {/* Options */}
                    <div style={{ padding: '6px' }}>
                      <button
                        onClick={() => { setProfileMenuOpen(false); setAvatarModalOpen(true); }}
                        style={{
                          width: '100%', display: 'flex', alignItems: 'center', gap: '10px',
                          padding: '10px 12px', border: 'none', background: 'transparent',
                          borderRadius: '8px', cursor: 'pointer', color: '#2C1810',
                          fontSize: '0.82rem', fontWeight: 600, textAlign: 'left',
                          transition: 'background 0.15s', marginBottom: '4px',
                          minHeight: '44px'
                        }}
                        onMouseEnter={e => e.currentTarget.style.background = '#F5ECE5'}
                        onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                        className="touch-target-min"
                      >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
                          <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                          <circle cx="12" cy="13" r="4" />
                        </svg>
                        Cambiar foto de perfil
                      </button>
                      <button
                        onClick={() => { setProfileMenuOpen(false); openSignatureSettings(); }}
                        style={{
                          width: '100%', display: 'flex', alignItems: 'center', gap: '10px',
                          padding: '10px 12px', border: 'none', background: 'transparent',
                          borderRadius: '8px', cursor: 'pointer', color: '#2C1810',
                          fontSize: '0.82rem', fontWeight: 600, textAlign: 'left',
                          transition: 'background 0.15s', marginBottom: '4px',
                          minHeight: '44px'
                        }}
                        onMouseEnter={e => e.currentTarget.style.background = '#F5ECE5'}
                        onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                        className="touch-target-min"
                      >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
                          <path d="M12 20h9" />
                          <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                        </svg>
                        Mi firma digital (PNG)
                      </button>
                      <button
                        onClick={() => { setProfileMenuOpen(false); setPwError(''); setPwSuccess(''); setPasswordModalOpen(true); }}
                        style={{
                          width: '100%', display: 'flex', alignItems: 'center', gap: '10px',
                          padding: '10px 12px', border: 'none', background: 'transparent',
                          borderRadius: '8px', cursor: 'pointer', color: '#2C1810',
                          fontSize: '0.82rem', fontWeight: 600, textAlign: 'left',
                          transition: 'background 0.15s', marginBottom: '4px',
                          minHeight: '44px'
                        }}
                        onMouseEnter={e => e.currentTarget.style.background = '#F5ECE5'}
                        onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                        className="touch-target-min"
                      >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
                          <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                          <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                        </svg>
                        Cambiar contraseña
                      </button>
                      <button
                        onClick={() => { setProfileMenuOpen(false); handleLogout(); }}
                        style={{
                          width: '100%', display: 'flex', alignItems: 'center', gap: '10px',
                          padding: '10px 12px', border: 'none', background: 'transparent',
                          borderRadius: '8px', cursor: 'pointer', color: '#DC2626',
                          fontSize: '0.82rem', fontWeight: 600, textAlign: 'left',
                          transition: 'background 0.15s',
                          minHeight: '44px'
                        }}
                        onMouseEnter={e => e.currentTarget.style.background = '#FEE2E2'}
                        onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                        className="touch-target-min"
                      >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
                          <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                          <polyline points="16 17 21 12 16 7" />
                          <line x1="21" y1="12" x2="9" y2="12" />
                        </svg>
                        Cerrar sesión
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Mobile Right Icons (Search + Bell + Profile) */}
            <div className="mobile-only-right-actions" style={{ display: 'none', alignItems: 'center', gap: '4px', position: 'relative' }}>
              <button
                type="button"
                style={{ cursor: 'pointer', background: 'none', border: 'none', padding: '8px', borderRadius: 'var(--radius-md)', display: 'flex', alignItems: 'center', justifyContent: 'center', minWidth: '40px', minHeight: '40px' }}
                onClick={() => setSpotlightOpen(true)}
                aria-label="Buscador global"
              >
                <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth="2.3"><circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" /></svg>
              </button>
              <button
                style={{ position: 'relative', cursor: 'pointer', background: 'none', border: 'none', padding: '8px', borderRadius: 'var(--radius-md)', display: 'flex', alignItems: 'center', justifyContent: 'center', minWidth: '44px', minHeight: '44px' }}
                onClick={() => { setNotifMenuOpen(prev => !prev); setProfileMenuOpen(false); }}
                aria-label={notifications.length > 0 ? `Notificaciones, ${notifications.length} nuevas` : 'Notificaciones'}
                className="touch-target-min"
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                  <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                </svg>
                {notifications.length > 0 && (
                  <span style={{ position: 'absolute', top: '4px', right: '4px', background: '#EF4444', color: '#fff', borderRadius: '50%', width: '16px', height: '16px', fontSize: '0.55rem', fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px solid #3D2314' }}>
                    {notifications.length}
                  </span>
                )}
              </button>

              {/* Mobile Dropdown Menu for Notifications */}
              {notifMenuOpen && (
                <>
                  <div onClick={(e) => { e.stopPropagation(); setNotifMenuOpen(false); }} style={{ position: 'fixed', inset: 0, zIndex: 9998, cursor: 'default' }} />
                  <div style={{
                    position: 'absolute', top: 'calc(100% + 15px)', right: '-60px',
                    background: '#fff', borderRadius: '12px', border: '1px solid #E8DDD4',
                    boxShadow: '0 8px 24px rgba(107,58,42,0.2)', width: '280px',
                    zIndex: 9999, overflow: 'hidden', animation: 'dropDown 0.15s ease', cursor: 'default'
                  }} onClick={(e) => e.stopPropagation()}>
                    <div style={{ padding: '14px 16px', borderBottom: '1px solid #F0EAE1', background: '#FDFAF7', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div style={{ fontWeight: 700, fontSize: '0.85rem', color: '#2C1810' }}>Notificaciones</div>
                      <button
                        onClick={() => {
                          try {
                            const readKey = `crepes_notifs_read_ids_${user?.id || user?.email || 'user'}`;
                            const prev = JSON.parse(localStorage.getItem(readKey) || '[]');
                            const nextIds = Array.from(new Set([...(Array.isArray(prev) ? prev : []), ...notifications.map(n => String(n.id || n.created_at))]));
                            localStorage.setItem(readKey, JSON.stringify(nextIds.slice(-200)));
                          } catch (e) { }
                          setNotifications([]);
                        }}
                        style={{
                          fontSize: '0.65rem', color: '#6B3A2A', fontWeight: 600,
                          background: 'none', border: 'none', padding: '8px 12px',
                          borderRadius: '6px', cursor: 'pointer',
                          minHeight: '44px', minWidth: '44px'
                        }}
                        className="touch-target-min"
                        aria-label="Marcar todas las notificaciones como leídas"
                      >
                        Marcar leídas
                      </button>
                    </div>
                    <div style={{ maxHeight: '250px', overflowY: 'auto', display: 'flex', flexDirection: 'column' }}>
                      {notifications.length === 0 ? (
                        <div style={{ padding: '20px', textAlign: 'center', color: '#9CA3AF', fontSize: '0.75rem' }}>No tienes notificaciones nuevas.</div>
                      ) : (
                        notifications.map((notif, idx) => {
                          const isWarning = notif.estado_color === 'yellow' || notif.estado_color === 'orange';
                          const isCritical = notif.estado_color === 'red';
                          const bgColor = isCritical ? '#EF4444' : isWarning ? '#EAB308' : '#22C55E';
                          const timeString = new Date(notif.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                          return (
                            <div
                              key={idx}
                              className="notif-item"
                              onClick={() => {
                                setNotifMenuOpen(false);
                                if (notif.link) router.push(notif.link);
                              }}
                              style={{ padding: '12px 16px', borderBottom: '1px solid #F9F7F5', cursor: 'pointer', display: 'flex', gap: '12px', alignItems: 'flex-start' }}
                            >
                              <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: bgColor, marginTop: '6px', flexShrink: 0 }}></div>
                              <div>
                                <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#2C1810', marginBottom: '2px' }}>{notif.titulo || `Cambio de estado: ${notif.ciudad_nombre}`}</div>
                                <div style={{ fontSize: '0.7rem', color: '#6B5B52' }}>
                                  {notif.mensaje ? (
                                    <>{notif.mensaje} — <strong>{notif.pdv_nombre}</strong></>
                                  ) : (
                                    <>El PDV <strong>{notif.pdv_nombre}</strong> pasó a <span style={{ color: bgColor, fontWeight: 700 }}>{notif.estado_nombre}</span>.</>
                                  )}
                                </div>
                                <div style={{ fontSize: '0.65rem', color: '#9CA3AF', marginTop: '4px' }}>Hoy a las {timeString}</div>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                    <div style={{ padding: '10px 16px', borderTop: '1px solid #F0EAE1', textAlign: 'center', background: '#F8F6F2' }}>
                      <button
                        style={{
                          fontSize: '0.75rem', color: '#6B3A2A', fontWeight: 600,
                          background: 'none', border: 'none', padding: '10px 16px',
                          borderRadius: '8px', cursor: 'pointer', textDecoration: 'none',
                          minHeight: '44px', width: '100%'
                        }}
                        className="touch-target-min"
                        onClick={() => { setNotifMenuOpen(false); setNotifDrawerOpen(true); }}
                        aria-label="Ver todas las notificaciones"
                      >
                        Ver centro de notificaciones ({allNotifications.length}) →
                      </button>
                    </div>
                  </div>
                </>
              )}
              <div style={{ position: 'relative' }}>
                <button
                  style={{ display: 'flex', alignItems: 'center', cursor: 'pointer', position: 'relative', background: 'none', border: 'none', padding: '8px', borderRadius: 'var(--radius-md)', gap: '8px', minWidth: '44px', minHeight: '44px' }}
                  onClick={() => { setProfileMenuOpen(prev => !prev); setNotifMenuOpen(false); }}
                  aria-label={`Menú de usuario, ${user?.nombre || 'Administrador'}`}
                  className="touch-target-min"
                >
                  <div
                    className="header-admin-avatar-mobile"
                    style={{ width: '28px', height: '28px', borderRadius: '50%', background: '#F5EBE1', color: '#3D2314', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.7rem', fontWeight: 800, overflow: 'hidden', flexShrink: 0 }}
                  >
                    {user?.avatar ? (
                      <img src={user.avatar} alt={user.nombre} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : (
                      user?.nombre?.substring(0, 2).toUpperCase() || 'AD'
                    )}
                  </div>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ transform: profileMenuOpen ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s', flexShrink: 0 }}>
                    <polyline points="6 9 12 15 18 9" />
                  </svg>
                </button>

                {/* Mobile Dropdown Menu */}
                {profileMenuOpen && (
                  <>
                    <div onClick={(e) => { e.stopPropagation(); setProfileMenuOpen(false); }} style={{ position: 'fixed', inset: 0, zIndex: 9998, cursor: 'default' }} />
                    <div style={{
                      position: 'absolute', top: 'calc(100% + 15px)', right: 0,
                      background: '#fff', borderRadius: '12px', border: '1px solid #E8DDD4',
                      boxShadow: '0 8px 24px rgba(107,58,42,0.14)', minWidth: '180px',
                      zIndex: 9999, overflow: 'hidden', animation: 'dropDown 0.15s ease', cursor: 'default'
                    }} onClick={(e) => e.stopPropagation()}>
                      <div style={{ padding: '12px 16px', borderBottom: '1px solid #F0EAE1', background: '#FDFAF7' }}>
                        <div style={{ fontWeight: 700, fontSize: '0.85rem', color: '#2C1810' }}>{(user?.nombre || 'Administrador').replace(/\|/g, '').trim()}</div>
                        <div style={{ fontSize: '0.72rem', color: '#9CA3AF', marginTop: '2px' }}>{user?.rol_nombre || 'Administrador'}</div>
                      </div>
                      <div style={{ padding: '6px' }}>
                        <button
                          onClick={() => { setProfileMenuOpen(false); setAvatarModalOpen(true); }}
                          style={{
                            width: '100%', display: 'flex', alignItems: 'center', gap: '10px',
                            padding: '10px 12px', border: 'none', background: 'transparent',
                            borderRadius: '8px', cursor: 'pointer', color: '#2C1810',
                            fontSize: '0.82rem', fontWeight: 600, textAlign: 'left',
                            marginBottom: '4px',
                            minHeight: '44px'
                          }}
                          className="touch-target-min"
                        >
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
                            <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                            <circle cx="12" cy="13" r="4" />
                          </svg>
                          Cambiar foto
                        </button>
                        <button
                          onClick={() => { setProfileMenuOpen(false); openSignatureSettings(); }}
                          style={{
                            width: '100%', display: 'flex', alignItems: 'center', gap: '10px',
                            padding: '10px 12px', border: 'none', background: 'transparent',
                            borderRadius: '8px', cursor: 'pointer', color: '#2C1810',
                            fontSize: '0.82rem', fontWeight: 600, textAlign: 'left',
                            marginBottom: '4px',
                            minHeight: '44px'
                          }}
                          className="touch-target-min"
                        >
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
                            <path d="M12 20h9" />
                            <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                          </svg>
                          Mi firma digital
                        </button>
                        <button
                          onClick={() => { setProfileMenuOpen(false); setPwError(''); setPwSuccess(''); setPasswordModalOpen(true); }}
                          style={{
                            width: '100%', display: 'flex', alignItems: 'center', gap: '10px',
                            padding: '10px 12px', border: 'none', background: 'transparent',
                            borderRadius: '8px', cursor: 'pointer', color: '#2C1810',
                            fontSize: '0.82rem', fontWeight: 600, textAlign: 'left',
                            marginBottom: '4px',
                            minHeight: '44px'
                          }}
                          className="touch-target-min"
                        >
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
                            <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                            <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                          </svg>
                          Cambiar contraseña
                        </button>
                        <button
                          onClick={() => { setProfileMenuOpen(false); handleLogout(); }}
                          style={{
                            width: '100%', display: 'flex', alignItems: 'center', gap: '10px',
                            padding: '10px 12px', border: 'none', background: 'transparent',
                            borderRadius: '8px', cursor: 'pointer', color: '#DC2626',
                            fontSize: '0.82rem', fontWeight: 600, textAlign: 'left',
                            minHeight: '44px'
                          }}
                          className="touch-target-min"
                        >
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
                            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                            <polyline points="16 17 21 12 16 7" />
                            <line x1="21" y1="12" x2="9" y2="12" />
                          </svg>
                          Cerrar sesión
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        </header>

        <main id="main-content" className="page-container animate-fade-in">
          {isCurrentRouteUnauthorized ? (
            <div style={{ padding: '48px 24px', textAlign: 'center', color: '#6B3A2A' }}>
              <div style={{ fontSize: '2.2rem', marginBottom: '10px' }}>🔒</div>
              <h3 style={{ margin: '0 0 6px 0', color: '#2C1810' }}>Módulo restringido para tu cargo</h3>
              <p style={{ margin: 0, color: '#6B5B52', fontSize: '0.9rem' }}>Redirigiendo al panel principal...</p>
            </div>
          ) : children}
        </main>

        {/* Bottom Navigation Bar for Mobile (Mantenimiento MT y Sistemas ST usan su propia barra inferior de 4 opciones) */}
        {pathname !== '/mantenimiento' && pathname !== '/sistemas' && (
        <div className="bottom-nav custom-bottom-nav">
          <Link href="/dashboard" className={`bottom-nav-item ${pathname === '/dashboard' ? 'active-custom' : ''}`}>
            <span className="bottom-nav-icon">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
              </svg>
            </span>
            <span className="bottom-nav-label">Inicio</span>
          </Link>

          {hasAccess('/territorial') ? (
            <Link href="/territorial" className={`bottom-nav-item ${pathname === '/territorial' ? 'active-custom' : ''}`}>
              <span className="bottom-nav-icon">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                  <circle cx="12" cy="10" r="3" />
                </svg>
              </span>
              <span className="bottom-nav-label">Operación</span>
            </Link>
          ) : hasAccess('/calendario') ? (
            <Link href="/calendario" className={`bottom-nav-item ${pathname === '/calendario' ? 'active-custom' : ''}`}>
              <span className="bottom-nav-icon">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
                  <line x1="16" y1="2" x2="16" y2="6" />
                  <line x1="8" y1="2" x2="8" y2="6" />
                  <line x1="3" y1="10" x2="21" y2="10" />
                </svg>
              </span>
              <span className="bottom-nav-label">Agenda</span>
            </Link>
          ) : null}

          {hasAccess('/visitas') && (
            <div className="bottom-nav-fab-wrapper">
              <button className="bottom-nav-fab" aria-label="Nueva Visita" onClick={() => router.push('/visitas')} title="Nueva Visita">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="12" y1="5" x2="12" y2="19" />
                  <line x1="5" y1="12" x2="19" y2="12" />
                </svg>
              </button>
            </div>
          )}

          {hasAccess('/reportes') ? (
            <Link href="/reportes" className={`bottom-nav-item ${pathname === '/reportes' ? 'active-custom' : ''}`}>
              <span className="bottom-nav-icon">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="18" y1="20" x2="18" y2="10" />
                  <line x1="12" y1="20" x2="12" y2="4" />
                  <line x1="6" y1="20" x2="6" y2="14" />
                </svg>
              </span>
              <span className="bottom-nav-label">Reportes</span>
            </Link>
          ) : hasAccess('/archivos') ? (
            <Link href="/archivos" className={`bottom-nav-item ${pathname === '/archivos' ? 'active-custom' : ''}`}>
              <span className="bottom-nav-icon">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
                </svg>
              </span>
              <span className="bottom-nav-label">Archivos</span>
            </Link>
          ) : null}

          <button onClick={() => setSidebarOpen(true)} className={`bottom-nav-item button-reset`}>
            <span className="bottom-nav-icon">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="1" />
                <circle cx="19" cy="12" r="1" />
                <circle cx="5" cy="12" r="1" />
              </svg>
            </span>
            <span className="bottom-nav-label">Más</span>
          </button>
        </div>
        )}
      </div>

      <style jsx global>{`
        /* Animation Utility */
        .animate-fade-in {
          animation: fadeIn 0.3s ease-in-out;
        }
        @keyframes fadeIn {
          from { opacity: 0; transform: translateY(5px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes dropDown {
          from { opacity: 0; transform: translateY(-8px); }
          to   { opacity: 1; transform: translateY(0); }
        }

        .header-city-badge {
          background-color: var(--color-bg-secondary);
          color: var(--color-primary-dark);
          padding: 6px 12px;
          border-radius: var(--radius-full);
          font-size: 0.8rem;
          font-weight: 600;
          border: 1px solid var(--color-border);
        }

        .header-admin-profile {
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 6px 12px;
          border-radius: var(--radius-lg);
          border: 1px solid var(--color-border-light);
          background: var(--color-bg-primary);
          cursor: pointer;
          transition: background 0.15s;
        }
        .header-admin-profile:hover {
          background: var(--color-bg-secondary);
        }
        .header-admin-avatar {
          width: 34px;
          height: 34px;
          border-radius: 50%;
          background: linear-gradient(135deg, #6B3A2A, #8B5E3C);
          color: #fff;
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 0.75rem;
          font-weight: 700;
          flex-shrink: 0;
        }
        .header-admin-info {
          display: flex;
          flex-direction: column;
          line-height: 1.2;
        }
        .header-admin-name {
          font-size: 0.8rem;
          font-weight: 700;
          color: var(--color-text-primary);
        }
        .header-admin-email {
          font-size: 0.65rem;
          color: var(--color-text-muted);
          font-weight: 500;
        }

        .header-date {
          text-transform: capitalize;
        }

        /* Adjust global padding and layout spacing */
        .app-layout {
          min-height: 100vh;
        }

        /* Header Brand Mobile styling */
        .header-brand-mobile {
          display: none;
          align-items: center;
          gap: var(--spacing-sm);
          flex: 1;
          justify-content: center;
        }

        .header-logo-mobile {
          width: 32px;
          height: 32px;
          display: flex;
          align-items: center;
          justify-content: center;
          background-color: var(--color-bg-secondary);
          border-radius: var(--radius-md);
          padding: 2px;
        }

        .header-text-mobile {
          display: flex;
          flex-direction: column;
          line-height: 1.1;
          font-family: var(--font-display);
          font-weight: 700;
          text-align: left;
        }

        .brand-line-1 {
          font-size: 0.85rem;
          color: var(--color-primary-dark);
        }

        .brand-line-2 {
          font-size: 0.65rem;
          color: var(--color-secondary-dark);
          text-transform: uppercase;
          letter-spacing: 0.5px;
        }

        .notif-item { transition: background 0.15s ease; }
        .notif-item:hover { background: #F3EFEA; }

        .sidebar-mobile-close {
          display: none;
        }

        /* Submenús desplegables en sidebar (todas las categorías + Modo Visita) */
        .sidebar-collapsible-group {
          display: flex;
          flex-direction: column;
          gap: 3px;
        }
        .sidebar-category-btn {
          display: flex;
          align-items: center;
          gap: 11px;
          padding: 9px 12px;
          border-radius: 10px;
          color: rgba(253, 248, 243, 0.85);
          border: 1px solid transparent;
          width: 100%;
          transition: all 0.18s ease;
        }
        .sidebar-category-btn:hover {
          background: rgba(255, 255, 255, 0.08);
          color: #FDF8F3;
        }
        .sidebar-direct-link.active {
          background: #6B3A2A;
          color: #FDF8F3 !important;
          border: 1px solid rgba(212, 168, 71, 0.35);
          box-shadow: 0 2px 8px rgba(30, 14, 7, 0.32);
        }
        .sidebar-category-title {
          flex: 1;
          text-align: left;
          font-size: 0.74rem;
          font-weight: 700;
          letter-spacing: 0.65px;
          text-transform: uppercase;
        }
        .sidebar-collapsible-btn.parent-active {
          background: rgba(107, 58, 42, 0.45);
          color: #FDF8F3 !important;
          border: 1px solid rgba(212, 168, 71, 0.28);
          font-weight: 600;
        }
        .sidebar-collapsible-btn.expanded:not(.parent-active) {
          background: rgba(255, 255, 255, 0.06);
          color: #FDF8F3 !important;
          border: 1px solid rgba(255, 255, 255, 0.06);
        }
        .sidebar-submenu {
          display: flex;
          flex-direction: column;
          gap: 3px;
          margin: 2px 0 6px 18px;
          padding-left: 10px;
          border-left: 1.5px solid rgba(212, 168, 71, 0.38);
          animation: dropDown 0.18s ease-out;
        }
        .sidebar-submenu.nested {
          margin: 2px 0 4px 12px;
          padding-left: 9px;
          border-left: 1.5px solid rgba(212, 168, 71, 0.28);
        }
        .sidebar-sublink {
          display: flex;
          align-items: center;
          gap: 9px;
          padding: 7px 10px;
          border-radius: 8px;
          font-size: 0.8rem;
          font-weight: 500;
          color: rgba(253, 248, 243, 0.72);
          text-decoration: none;
          transition: all 0.18s ease;
          line-height: 1.25;
        }
        .sidebar-sublink:hover {
          background: rgba(255, 255, 255, 0.09);
          color: #FDF8F3;
        }
        .sidebar-sublink.active {
          background: #6B3A2A;
          color: #FDF8F3;
          font-weight: 700;
          box-shadow: 0 2px 8px rgba(30, 14, 7, 0.32);
          border-left: 2.5px solid #D4A847;
        }
        .sidebar-sublink-icon {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 16px;
          height: 16px;
          flex-shrink: 0;
          opacity: 0.9;
        }
        .sidebar-sublink.active .sidebar-sublink-icon {
          color: #E8C56B;
          opacity: 1;
        }
        .sidebar-sublink-text {
          flex: 1;
          min-width: 0;
        }
        .sidebar-sublink-badge {
          margin-left: auto;
          min-width: 20px;
          height: 19px;
          padding: 0 6px;
          border-radius: 999px;
          font-size: 0.68rem;
          font-weight: 800;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          background: rgba(255, 255, 255, 0.12);
          color: rgba(253, 248, 243, 0.85);
          flex-shrink: 0;
        }
        .sidebar-sublink-badge.has-items {
          background: #D4A847;
          color: #2C1810;
        }
        .sidebar-sublink.active .sidebar-sublink-badge.has-items {
          background: #F3D27A;
          color: #2C1810;
        }

        /* Mobile: custom header redesign & global left drawer */
        @media (max-width: 767px) {
          .desktop-only-header {
            display: none !important;
          }
          .sidebar-overlay {
            z-index: 1240 !important;
            background: rgba(24, 12, 6, 0.58) !important;
            backdrop-filter: blur(2px);
          }
          .sidebar {
            width: min(292px, 82vw) !important;
            max-width: 310px;
            background: linear-gradient(180deg, #3D1F14 0%, #2C160E 100%) !important;
            z-index: 1250 !important;
            box-shadow: 12px 0 36px rgba(18, 9, 4, 0.48);
            padding-bottom: env(safe-area-inset-bottom, 14px);
            overscroll-behavior: contain;
            -webkit-overflow-scrolling: touch;
          }
          .sidebar-mobile-close {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            margin-left: auto;
            width: 36px;
            height: 36px;
            border-radius: 10px;
            border: 1px solid rgba(245, 230, 200, 0.22);
            background: rgba(255, 255, 255, 0.08);
            color: #FDF8F3;
            font-size: 1rem;
            font-weight: 700;
            cursor: pointer;
            flex-shrink: 0;
          }
          .sidebar-mobile-close:active {
            background: rgba(255, 255, 255, 0.18);
          }
          .sidebar-link {
            min-height: 42px;
          }
          .header {
            background-color: #3D2314 !important; /* Dark brown background */
            padding: 0 14px !important;
            justify-content: space-between;
            gap: 10px !important;
            box-shadow: none !important;
            border-bottom: none !important;
          }
          .header-menu-btn {
            display: inline-flex !important;
            align-items: center;
            justify-content: center;
            width: 38px;
            height: 38px;
            border-radius: 10px;
            background: rgba(255, 255, 255, 0.09);
            border: 1px solid rgba(245, 230, 200, 0.18);
            color: #FDF8F3 !important;
            padding: 0 !important;
            flex-shrink: 0;
            cursor: pointer;
          }
          .header-brand-mobile-custom {
            display: flex;
            align-items: center;
            justify-content: center;
            flex: 1;
            min-width: 0;
          }
          .header-brand-mobile-custom.align-left {
            justify-content: flex-start;
          }
          .header.header-mant-mobile {
            height: 56px !important;
          }
          .brand-custom-text {
            color: #FFFFFF;
            font-family: 'Outfit', 'Segoe UI', system-ui, sans-serif;
            font-weight: 800;
            font-size: 1.1rem;
            letter-spacing: 0.5px;
          }
          .mobile-only-right-actions {
            display: flex !important;
          }

          /* Bottom Nav overrides for redesign */
          .custom-bottom-nav {
            background-color: #FFFFFF !important;
            border-top: none !important;
            box-shadow: 0 -4px 20px rgba(61, 35, 20, 0.08) !important;
            height: 70px !important;
            display: flex;
            justify-content: space-around;
            align-items: center;
            padding: 0 10px;
          }
          .custom-bottom-nav .bottom-nav-item {
            color: #9CA3AF !important;
            flex: 1;
          }
          .custom-bottom-nav .bottom-nav-item.active-custom {
            color: #6B3A2A !important; /* Brown color */
          }
          .custom-bottom-nav .bottom-nav-label {
            font-size: 0.65rem !important;
            font-weight: 600 !important;
            margin-top: 4px;
          }
          .bottom-nav-fab-wrapper {
            position: relative;
            flex: 0 0 auto;
            width: 64px;
            display: flex;
            justify-content: center;
          }
          .bottom-nav-fab {
            position: absolute;
            bottom: -15px; /* Adjust to float above nav */
            background-color: #6B3A2A;
            border: none;
            width: 54px;
            height: 54px;
            border-radius: 50%;
            display: flex;
            align-items: center;
            justify-content: center;
            box-shadow: 0 6px 16px rgba(107, 58, 42, 0.35);
            cursor: pointer;
            z-index: 100;
            transition: transform 0.2s;
          }
          .bottom-nav-fab:active {
            transform: scale(0.95);
          }
        }

        /* --- Estilos para el Modal de Inactividad --- */
        .inactivity-modal-overlay {
          position: fixed;
          top: 0;
          left: 0;
          right: 0;
          bottom: 0;
          background-color: rgba(0, 0, 0, 0.6);
          display: flex;
          align-items: center;
          justify-content: center;
          z-index: 10000;
          backdrop-filter: blur(4px);
        }
        .inactivity-modal {
          background: white;
          padding: 30px;
          border-radius: 16px;
          width: 90%;
          max-width: 400px;
          text-align: center;
          box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04);
          animation: slideUp 0.3s ease-out;
        }
        @keyframes slideUp {
          from { opacity: 0; transform: translateY(20px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .inactivity-modal-icon {
          font-size: 48px;
          margin-bottom: 15px;
        }
        .inactivity-modal h3 {
          color: var(--color-primary-dark);
          margin: 0 0 10px 0;
          font-family: 'Outfit', sans-serif;
        }
        .inactivity-modal p {
          color: #4b5563;
          margin: 0 0 25px 0;
          font-size: 0.95rem;
          line-height: 1.5;
        }
        .inactivity-modal-actions {
          display: flex;
          gap: 12px;
          justify-content: center;
        }
        .btn-primary, .btn-secondary {
          padding: 10px 20px;
          border-radius: 8px;
          font-weight: 600;
          font-size: 0.9rem;
          cursor: pointer;
          transition: all 0.2s;
          border: none;
        }
        .btn-primary {
          background-color: var(--color-primary);
          color: white;
        }
        .btn-primary:hover {
          background-color: var(--color-primary-dark);
        }
        .btn-secondary {
          background-color: #f3f4f6;
          color: #4b5563;
        }
        .btn-secondary:hover {
          background-color: #e5e7eb;
        }
      `}</style>

      {/* Modal de Advertencia de Inactividad */}
      {showSessionWarning && (
        <div className="inactivity-modal-overlay">
          <div className="inactivity-modal">
            <div className="inactivity-modal-icon">⚠️</div>
            <h3>Tu sesión está a punto de expirar</h3>
            <p>Por seguridad, tu sesión se cerrará automáticamente en <strong>{sessionCountdown}</strong> segundos por inactividad.</p>
            <div className="inactivity-modal-actions">
              <button className="btn-secondary" onClick={handleLogout}>Cerrar Sesión</button>
              <button className="btn-primary" onClick={handleExtendSession}>Continuar Trabajando</button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Cambio de Foto de Perfil */}
      {avatarModalOpen && (
        <div className="inactivity-modal-overlay" style={{ zIndex: 10001 }} onClick={() => setAvatarModalOpen(false)}>
          <div className="inactivity-modal" style={{ maxWidth: '440px', textAlign: 'center', padding: '24px 28px', borderRadius: '18px' }} onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', borderBottom: '1px solid #F0EAE1', paddingBottom: '12px' }}>
              <h3 style={{ margin: 0, fontSize: '1.2rem', color: '#2C1810', display: 'flex', alignItems: 'center', gap: '8px' }}>
                📷 Foto de Perfil
              </h3>
              <button
                type="button"
                onClick={() => setAvatarModalOpen(false)}
                style={{ background: 'transparent', border: 'none', fontSize: '1.3rem', cursor: 'pointer', color: '#9CA3AF', padding: '4px 8px', borderRadius: '6px' }}
                title="Cerrar"
              >
                ✕
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '14px', margin: '15px 0' }}>
              {/* Previsualización Interactiva / Zona Drop */}
              <div
                onDragOver={(e) => { e.preventDefault(); setIsDraggingAvatar(true); }}
                onDragLeave={() => setIsDraggingAvatar(false)}
                onDrop={handleAvatarDrop}
                onClick={() => {
                  const input = document.getElementById('avatar-file-modal-input');
                  if (input) input.click();
                }}
                style={{
                  width: '130px', height: '130px', borderRadius: '50%',
                  border: isDraggingAvatar ? '3px dashed #16A34A' : '3px solid #6B3A2A',
                  overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center',
                  background: isDraggingAvatar ? '#F0FDF4' : '#FDF8F5', position: 'relative',
                  boxShadow: '0 6px 18px rgba(107,58,42,0.18)', cursor: 'pointer',
                  transition: 'all 0.2s ease',
                  transform: isDraggingAvatar ? 'scale(1.04)' : 'scale(1)'
                }}
                title="Haz clic o arrastra una imagen aquí para cambiar tu foto"
              >
                {avatarPreviewUrl ? (
                  <img src={avatarPreviewUrl} alt="Vista previa" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                ) : user?.avatar ? (
                  <img src={user.avatar} alt={user.nombre} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                ) : (
                  <span style={{ fontSize: '2.8rem', fontWeight: 800, color: '#6B3A2A' }}>
                    {user?.nombre ? user.nombre.substring(0, 2).toUpperCase() : '👤'}
                  </span>
                )}
                <div style={{
                  position: 'absolute', bottom: 0, left: 0, right: 0,
                  background: 'rgba(44, 24, 16, 0.75)', color: '#fff',
                  fontSize: '0.65rem', fontWeight: 600, padding: '4px 0',
                  backdropFilter: 'blur(2px)', transition: 'opacity 0.2s',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '3px'
                }}>
                  📷 Cambiar
                </div>
              </div>

              {selectedAvatarFile && (
                <div style={{ fontSize: '0.78rem', color: '#059669', background: '#ECFDF5', padding: '4px 10px', borderRadius: '20px', fontWeight: 600, border: '1px solid #A7F3D0' }}>
                  ✓ {selectedAvatarFile.name} ({(selectedAvatarFile.size / 1024).toFixed(0)} KB)
                </div>
              )}

              {/* Inputs ocultos pero vinculados */}
              <input
                id="avatar-file-modal-input"
                type="file"
                ref={fileInputRef}
                onChange={handleAvatarFileChange}
                accept="image/png, image/jpeg, image/jpg, image/webp"
                style={{ display: 'none' }}
              />

              <input
                id="avatar-camera-modal-input"
                type="file"
                onChange={handleAvatarFileChange}
                accept="image/*"
                capture="user"
                style={{ display: 'none' }}
              />

              {/* Botones de acción para seleccionar archivo */}
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', justifyContent: 'center', width: '100%' }}>
                <label
                  htmlFor="avatar-file-modal-input"
                  style={{
                    display: 'inline-flex', alignItems: 'center', gap: '6px',
                    padding: '8px 14px', borderRadius: '8px', background: '#F3F4F6',
                    color: '#374151', fontSize: '0.82rem', fontWeight: 600,
                    cursor: 'pointer', border: '1px solid #E5E7EB',
                    transition: 'all 0.15s'
                  }}
                  onMouseEnter={e => e.currentTarget.style.background = '#E5E7EB'}
                  onMouseLeave={e => e.currentTarget.style.background = '#F3F4F6'}
                >
                  📁 Seleccionar archivo
                </label>

                <label
                  htmlFor="avatar-camera-modal-input"
                  style={{
                    display: 'inline-flex', alignItems: 'center', gap: '6px',
                    padding: '8px 14px', borderRadius: '8px', background: '#F3F4F6',
                    color: '#374151', fontSize: '0.82rem', fontWeight: 600,
                    cursor: 'pointer', border: '1px solid #E5E7EB',
                    transition: 'all 0.15s'
                  }}
                  onMouseEnter={e => e.currentTarget.style.background = '#E5E7EB'}
                  onMouseLeave={e => e.currentTarget.style.background = '#F3F4F6'}
                >
                  📸 Tomar foto
                </label>

                {(user?.avatar || selectedAvatarFile) && (
                  <button
                    type="button"
                    onClick={selectedAvatarFile ? () => { setSelectedAvatarFile(null); setAvatarPreviewUrl(''); } : handleRemoveAvatar}
                    style={{
                      display: 'inline-flex', alignItems: 'center', gap: '4px',
                      padding: '8px 12px', borderRadius: '8px', background: '#FEF2F2',
                      color: '#DC2626', fontSize: '0.82rem', fontWeight: 600,
                      cursor: 'pointer', border: '1px solid #FECACA',
                      transition: 'all 0.15s'
                    }}
                    onMouseEnter={e => e.currentTarget.style.background = '#FEE2E2'}
                    onMouseLeave={e => e.currentTarget.style.background = '#FEF2F2'}
                    disabled={uploadingAvatar}
                  >
                    🗑️ {selectedAvatarFile ? 'Descartar' : 'Quitar foto'}
                  </button>
                )}
              </div>

              {avatarError && (
                <div style={{ color: '#DC2626', fontSize: '0.82rem', marginTop: '4px', background: '#FEF2F2', padding: '6px 12px', borderRadius: '6px', border: '1px solid #FCA5A5' }}>
                  ⚠️ {avatarError}
                </div>
              )}

              {avatarSuccess && (
                <div style={{ color: '#16A34A', fontSize: '0.82rem', marginTop: '4px', background: '#F0FDF4', padding: '6px 12px', borderRadius: '6px', border: '1px solid #86EFAC', fontWeight: 600 }}>
                  🎉 {avatarSuccess}
                </div>
              )}
            </div>

            <p style={{ fontSize: '0.75rem', color: '#6B7280', margin: '0 0 18px 0', lineHeight: 1.4 }}>
              Formatos: JPG, PNG, WEBP (máx. 5MB). Tu foto se mostrará en el encabezado, menú lateral y visitas operativas.
            </p>

            <div className="inactivity-modal-actions" style={{ gap: '10px' }}>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  setAvatarModalOpen(false);
                  setSelectedAvatarFile(null);
                  setAvatarPreviewUrl('');
                  setAvatarError('');
                  setAvatarSuccess('');
                }}
                disabled={uploadingAvatar}
                style={{ flex: 1 }}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="btn-primary"
                onClick={handleSaveAvatar}
                disabled={!selectedAvatarFile || uploadingAvatar}
                style={{
                  flex: 1.2,
                  opacity: !selectedAvatarFile || uploadingAvatar ? 0.6 : 1,
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px'
                }}
              >
                {uploadingAvatar ? '⏳ Guardando...' : '💾 Guardar Foto'}
              </button>
            </div>
            <div style={{ marginTop: '14px', paddingTop: '12px', borderTop: '1px solid #F0EAE1' }}>
              <button
                type="button"
                onClick={() => { setAvatarModalOpen(false); openSignatureSettings(); }}
                style={{ background: '#FAF6F0', border: '1px solid #E5D8CC', color: '#3D2314', width: '100%', padding: '9px', borderRadius: '9px', fontSize: '0.8rem', fontWeight: 700, cursor: 'pointer' }}
              >
                ✒️ Configurar mi Firma Digital (PNG transparente / Dibujo) →
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Configuración de Firma Digital del Usuario (PNG Transparente o Dibujo) */}
      {signatureModalOpen && (
        <div className="inactivity-modal-overlay" style={{ zIndex: 10002 }} onClick={() => setSignatureModalOpen(false)}>
          <div
            className="inactivity-modal"
            style={{ maxWidth: '500px', textAlign: 'left', padding: '24px 26px', borderRadius: '18px' }}
            onClick={e => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', borderBottom: '1px solid #F0EAE1', paddingBottom: '12px' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.15rem', color: '#2C1810', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  ✒️ Mi Firma Digital Predeterminada
                </h3>
                <p style={{ margin: '3px 0 0', fontSize: '0.75rem', color: '#6B5B52' }}>
                  Quedará lista para firmar Actas, Visitas y Tickets MT/ST en un clic.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSignatureModalOpen(false)}
                style={{ background: 'transparent', border: 'none', fontSize: '1.3rem', cursor: 'pointer', color: '#9CA3AF', padding: '4px 8px' }}
              >
                ✕
              </button>
            </div>

            {/* Selector de modo: Subir PNG o Dibujar */}
            <div style={{ display: 'flex', gap: '8px', background: '#FAF6F0', padding: '5px', borderRadius: '10px', marginBottom: '16px', border: '1px solid #E5D8CC' }}>
              <button
                type="button"
                onClick={() => { setSigTab('png'); setSigError(''); }}
                style={{
                  flex: 1, padding: '8px 12px', borderRadius: '8px', border: 'none', cursor: 'pointer',
                  fontSize: '0.82rem', fontWeight: 700,
                  background: sigTab === 'png' ? '#3D2314' : 'transparent',
                  color: sigTab === 'png' ? '#FFFFFF' : '#4A2518'
                }}
              >
                📁 Subir PNG / Transparente
              </button>
              <button
                type="button"
                onClick={() => { setSigTab('draw'); setSigError(''); }}
                style={{
                  flex: 1, padding: '8px 12px', borderRadius: '8px', border: 'none', cursor: 'pointer',
                  fontSize: '0.82rem', fontWeight: 700,
                  background: sigTab === 'draw' ? '#3D2314' : 'transparent',
                  color: sigTab === 'draw' ? '#FFFFFF' : '#4A2518'
                }}
              >
                ✍️ Dibujar en Pantalla
              </button>
            </div>

            {sigTab === 'png' ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div
                  onDragOver={(e) => { e.preventDefault(); setIsDraggingSig(true); }}
                  onDragLeave={() => setIsDraggingSig(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDraggingSig(false);
                    const f = e.dataTransfer?.files?.[0];
                    if (f) handleSigFileProcess(f);
                  }}
                  onClick={() => document.getElementById('user-sig-png-input')?.click()}
                  style={{
                    minHeight: '145px',
                    borderRadius: '12px',
                    border: isDraggingSig ? '2.5px dashed #16A34A' : '2px dashed #6B3A2A',
                    background: 'repeating-conic-gradient(#F1F5F9 0% 25%, #FFFFFF 0% 50%) 50% / 18px 18px',
                    display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                    padding: '16px', cursor: 'pointer', textAlign: 'center', gap: '8px'
                  }}
                >
                  {sigPreview ? (
                    <>
                      <img src={sigPreview} alt="Vista previa de firma" style={{ maxHeight: '95px', maxWidth: '100%', objectFit: 'contain' }} />
                      <span style={{ fontSize: '0.73rem', color: '#059669', fontWeight: 700, background: '#ECFDF5', padding: '2px 10px', borderRadius: '999px', border: '1px solid #A7F3D0' }}>
                        ✓ Firma con fondo transparente lista (clic para reemplazar)
                      </span>
                    </>
                  ) : (
                    <>
                      <span style={{ fontSize: '2rem' }}>✒️</span>
                      <strong style={{ fontSize: '0.86rem', color: '#2C1810' }}>
                        Haz clic o arrastra aquí tu firma en PNG transparente
                      </strong>
                      <span style={{ fontSize: '0.75rem', color: '#64748B' }}>
                        También admite WEBP o JPG sobre papel blanco (se limpiará el fondo automáticamente)
                      </span>
                    </>
                  )}
                </div>

                <input
                  id="user-sig-png-input"
                  type="file"
                  accept="image/png,image/webp,image/jpeg"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleSigFileProcess(f);
                    e.target.value = '';
                  }}
                />

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '7px', fontSize: '0.78rem', color: '#374151', cursor: 'pointer', fontWeight: 600 }}>
                    <input
                      type="checkbox"
                      checked={sigCleanBg}
                      onChange={e => setSigCleanBg(e.target.checked)}
                      style={{ accentColor: '#3D2314' }}
                    />
                    Quitar fondo blanco automáticamente
                  </label>

                  {user?.firma && (
                    <button
                      type="button"
                      onClick={handleRemoveUserSignature}
                      disabled={savingSig}
                      style={{ padding: '5px 10px', borderRadius: '7px', border: '1px solid #FECACA', background: '#FEF2F2', color: '#DC2626', fontSize: '0.76rem', fontWeight: 700, cursor: 'pointer' }}
                    >
                      🗑️ Eliminar firma guardada
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div style={{ border: '2px dashed #6B3A2A', borderRadius: '12px', background: '#FFFFFF', height: '185px', overflow: 'hidden' }}>
                  <canvas
                    ref={sigCanvasRef}
                    onMouseDown={startSigDraw}
                    onMouseMove={moveSigDraw}
                    onMouseUp={stopSigDraw}
                    onMouseLeave={stopSigDraw}
                    onTouchStart={startSigDraw}
                    onTouchMove={moveSigDraw}
                    onTouchEnd={stopSigDraw}
                    style={{ width: '100%', height: '100%', cursor: 'crosshair', touchAction: 'none' }}
                  />
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '0.75rem', color: '#64748B' }}>Se guardará recortada en formato PNG transparente.</span>
                  <button
                    type="button"
                    onClick={clearSigCanvas}
                    style={{ padding: '5px 12px', borderRadius: '7px', border: '1px solid #D1D5DB', background: '#F9FAFB', fontSize: '0.76rem', fontWeight: 600, cursor: 'pointer' }}
                  >
                    🧹 Limpiar trazo
                  </button>
                </div>
              </div>
            )}

            {sigError && (
              <div style={{ color: '#DC2626', fontSize: '0.8rem', marginTop: '12px', background: '#FEF2F2', padding: '8px 12px', borderRadius: '8px', border: '1px solid #FCA5A5' }}>
                ⚠️ {sigError}
              </div>
            )}
            {sigSuccess && (
              <div style={{ color: '#16A34A', fontSize: '0.8rem', marginTop: '12px', background: '#F0FDF4', padding: '8px 12px', borderRadius: '8px', border: '1px solid #86EFAC', fontWeight: 700 }}>
                ✅ {sigSuccess}
              </div>
            )}

            <div className="inactivity-modal-actions" style={{ gap: '10px', marginTop: '18px' }}>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setSignatureModalOpen(false)}
                disabled={savingSig}
                style={{ flex: 1 }}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="btn-primary"
                onClick={handleSaveUserSignature}
                disabled={savingSig}
                style={{ flex: 1.3 }}
              >
                {savingSig ? '⏳ Guardando...' : '💾 Guardar como mi Firma'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ══ MODAL BUSCADOR GLOBAL SPOTLIGHT (CTRL + K) ══ */}
      {spotlightOpen && (
        <div
          className="inactivity-modal-overlay"
          style={{ zIndex: 10005, alignItems: 'flex-start', paddingTop: '8vh' }}
          onClick={() => setSpotlightOpen(false)}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              background: '#fff', width: '100%', maxWidth: '600px', borderRadius: '18px',
              boxShadow: '0 25px 60px rgba(0,0,0,0.35)', overflow: 'hidden', border: '1px solid #E5D8CC'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '14px 18px', borderBottom: '1px solid #E5D8CC', background: '#FAF6F0' }}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#3D2314" strokeWidth="2.4"><circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" /></svg>
              |              <input
                ref={spotlightInputRef}
                type="text"
                value={spotlightQuery}
                onChange={e => setSpotlightQuery(e.target.value)}
                placeholder="Escribe un código (ST-1010, MT-1002, EQ-01, TK-00012), nombre de PDV o usuario..."
                style={{
                  flex: 1, border: 'none', background: 'transparent', outline: 'none',
                  fontSize: '0.95rem', color: '#2C1810', fontWeight: 600
                }}
              />
              <button
                type="button"
                onClick={() => setSpotlightOpen(false)}
                style={{ border: '1px solid #D1C7BD', background: '#fff', borderRadius: '6px', padding: '3px 8px', fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer', color: '#6B5B52' }}
              >
                ESC
              </button>
            </div>

            <div style={{ maxHeight: '390px', overflowY: 'auto', padding: '10px' }}>
              {spotlightQuery.trim().length < 2 ? (
                <div style={{ padding: '12px' }}>
                  <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase', marginBottom: '8px' }}>
                    Accesos rápidos
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: '8px' }}>
                    {[
                      { label: '🛠️ Mantenimiento (MT)', path: '/mantenimiento' },
                      { label: '💻 Sistemas (ST)', path: '/sistemas' },
                      { label: '📷 Escanear Equipo', path: '/equipos' },
                      { label: '📅 Calendario', path: '/calendario' },
                      { label: '📋 Modo Visita', path: '/visitas' },
                      { label: '🛡️ Bitácora Sistema', path: '/auditoria' },
                    ].filter(it => hasAccess(it.path)).map(it => (
                      <button
                        key={it.path}
                        type="button"
                        onClick={() => { setSpotlightOpen(false); router.push(it.path); }}
                        style={{
                          padding: '10px 12px', borderRadius: '10px', border: '1px solid #E5D8CC',
                          background: '#FDFBF9', color: '#2C1810', fontSize: '0.82rem', fontWeight: 700,
                          textAlign: 'left', cursor: 'pointer'
                        }}
                      >
                        {it.label}
                      </button>
                    ))}
                  </div>
                </div>
              ) : spotlightLoading ? (
                <div style={{ padding: '30px', textAlign: 'center', color: '#6B5B52', fontSize: '0.85rem' }}>
                  ⏳ Buscando en el sistema...
                </div>
              ) : spotlightResults.length === 0 ? (
                <div style={{ padding: '30px', textAlign: 'center', color: '#94A3B8', fontSize: '0.85rem' }}>
                  Sin coincidencias para &ldquo;{spotlightQuery}&rdquo;
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  {spotlightResults.map(item => (
                    <div
                      key={item.id}
                      onClick={() => { setSpotlightOpen(false); router.push(item.link); }}
                      style={{
                        display: 'flex', alignItems: 'center', gap: '12px', padding: '10px 12px',
                        borderRadius: '10px', cursor: 'pointer', border: '1px solid #F1ECE6', background: '#fff'
                      }}
                      onMouseEnter={e => e.currentTarget.style.background = '#FAF6F0'}
                      onMouseLeave={e => e.currentTarget.style.background = '#fff'}
                    >
                      <span style={{ fontSize: '1.35rem', width: '34px', textAlign: 'center' }}>{item.icon}</span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <span style={{ fontFamily: 'monospace', fontSize: '0.75rem', fontWeight: 800, background: '#FFFBEB', color: '#92400E', border: '1px solid #FDE68A', padding: '1px 6px', borderRadius: '5px' }}>
                            {item.code}
                          </span>
                          <strong style={{ fontSize: '0.85rem', color: '#1E293B', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {item.title}
                          </strong>
                        </div>
                        <div style={{ fontSize: '0.75rem', color: '#64748B', marginTop: '2px' }}>{item.subtitle}</div>
                      </div>
                      <span style={{ fontSize: '0.7rem', fontWeight: 700, background: '#F1F5F9', color: '#334155', padding: '3px 8px', borderRadius: '999px', whiteSpace: 'nowrap' }}>
                        {item.badge}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ══ MODAL CAMBIAR MI CONTRASEÑA ══ */}
      {passwordModalOpen && (
        <div className="inactivity-modal-overlay" style={{ zIndex: 10004 }} onClick={() => setPasswordModalOpen(false)}>
          <form
            className="inactivity-modal"
            style={{ maxWidth: '420px', textAlign: 'left', padding: '24px 26px', borderRadius: '18px' }}
            onClick={e => e.stopPropagation()}
            onSubmit={handleChangeOwnPassword}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', borderBottom: '1px solid #F0EAE1', paddingBottom: '10px' }}>
              <h3 style={{ margin: 0, fontSize: '1.12rem', color: '#2C1810' }}>🔑 Cambiar mi Contraseña</h3>
              <button type="button" onClick={() => setPasswordModalOpen(false)} style={{ background: 'transparent', border: 'none', fontSize: '1.3rem', cursor: 'pointer', color: '#9CA3AF' }}>✕</button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#475569', marginBottom: '4px' }}>Contraseña actual *</label>
                <input
                  type="password"
                  required
                  value={pwForm.currentPassword}
                  onChange={e => setPwForm(f => ({ ...f, currentPassword: e.target.value }))}
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '9px', border: '1px solid #E5D8CC', fontSize: '0.88rem' }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#475569', marginBottom: '4px' }}>Nueva contraseña *</label>
                <input
                  type="password"
                  required
                  placeholder="Mínimo 8 caracteres, mayúscula y número"
                  value={pwForm.newPassword}
                  onChange={e => setPwForm(f => ({ ...f, newPassword: e.target.value }))}
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '9px', border: '1px solid #E5D8CC', fontSize: '0.88rem' }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#475569', marginBottom: '4px' }}>Confirmar nueva contraseña *</label>
                <input
                  type="password"
                  required
                  value={pwForm.confirmPassword}
                  onChange={e => setPwForm(f => ({ ...f, confirmPassword: e.target.value }))}
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '9px', border: '1px solid #E5D8CC', fontSize: '0.88rem' }}
                />
              </div>
            </div>

            {pwError && (
              <div style={{ marginTop: '12px', padding: '8px 12px', borderRadius: '8px', background: '#FEF2F2', color: '#B91C1C', fontSize: '0.8rem', border: '1px solid #FCA5A5' }}>
                ⚠️ {pwError}
              </div>
            )}
            {pwSuccess && (
              <div style={{ marginTop: '12px', padding: '8px 12px', borderRadius: '8px', background: '#F0FDF4', color: '#166534', fontSize: '0.8rem', border: '1px solid #86EFAC', fontWeight: 700 }}>
                ✅ {pwSuccess}
              </div>
            )}

            <div className="inactivity-modal-actions" style={{ gap: '10px', marginTop: '18px' }}>
              <button type="button" className="btn-secondary" onClick={() => setPasswordModalOpen(false)} style={{ flex: 1 }}>Cancelar</button>
              <button type="submit" className="btn-primary" disabled={pwLoading} style={{ flex: 1.3 }}>
                {pwLoading ? 'Actualizando...' : 'Guardar Contraseña'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ══ PANEL DESLIZABLE: CENTRO DE NOTIFICACIONES ══ */}
      {notifDrawerOpen && (
        <div
          className="inactivity-modal-overlay"
          style={{ zIndex: 10003, justifyContent: 'flex-end', padding: 0 }}
          onClick={() => setNotifDrawerOpen(false)}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              background: '#fff', width: '100%', maxWidth: '420px', height: '100vh',
              display: 'flex', flexDirection: 'column', boxShadow: '-12px 0 35px rgba(0,0,0,0.22)'
            }}
          >
            <div style={{ padding: '18px 20px', background: '#2C1810', color: '#fff', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.05rem', color: '#fff' }}>🔔 Centro de Notificaciones</h3>
                <span style={{ fontSize: '0.74rem', color: '#E5D8CC' }}>{notifications.length} sin leer · {allNotifications.length} recientes</span>
              </div>
              <button type="button" onClick={() => setNotifDrawerOpen(false)} style={{ background: 'rgba(255,255,255,0.15)', border: 'none', color: '#fff', width: '32px', height: '32px', borderRadius: '8px', cursor: 'pointer' }}>✕</button>
            </div>

            <div style={{ padding: '10px 16px', background: '#FAF6F0', borderBottom: '1px solid #E5D8CC', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', gap: '5px' }}>
                {[
                  { id: 'todas', label: 'Todas' },
                  { id: 'noleidas', label: `Sin leer (${notifications.length})` },
                  { id: 'mantenimiento', label: 'Tickets' },
                ].map(f => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setNotifDrawerFilter(f.id)}
                    style={{
                      padding: '5px 10px', borderRadius: '999px', fontSize: '0.73rem', fontWeight: 700, cursor: 'pointer',
                      border: '1px solid #D1C7BD',
                      background: notifDrawerFilter === f.id ? '#3D2314' : '#fff',
                      color: notifDrawerFilter === f.id ? '#fff' : '#3D2314'
                    }}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              {notifications.length > 0 && (
                <button
                  type="button"
                  onClick={markAllNotificationsRead}
                  style={{ border: 'none', background: 'transparent', color: '#6B3A2A', fontSize: '0.74rem', fontWeight: 800, cursor: 'pointer' }}
                >
                  ✓ Marcar todo leído
                </button>
              )}
            </div>

            <div style={{ flex: 1, overflowY: 'auto', padding: '10px 14px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {allNotifications
                .filter(n => {
                  if (notifDrawerFilter === 'noleidas') return !n.isRead;
                  if (notifDrawerFilter === 'mantenimiento') return n.tipo === 'mantenimiento';
                  return true;
                })
                .map((notif, idx) => {
                  const isCritical = notif.estado_color === 'red';
                  const isWarning = notif.estado_color === 'yellow' || notif.estado_color === 'orange';
                  const dotColor = isCritical ? '#EF4444' : isWarning ? '#EAB308' : '#22C55E';
                  return (
                    <div
                      key={idx}
                      onClick={() => {
                        setNotifDrawerOpen(false);
                        if (notif.link) router.push(notif.link);
                      }}
                      style={{
                        padding: '12px 14px', borderRadius: '11px', cursor: 'pointer',
                        border: notif.isRead ? '1px solid #F1F5F9' : '1.5px solid #E5D8CC',
                        background: notif.isRead ? '#FFFFFF' : '#FDF8F3',
                        display: 'flex', gap: '10px', alignItems: 'flex-start'
                      }}
                    >
                      <span style={{ width: '9px', height: '9px', borderRadius: '50%', background: dotColor, marginTop: '6px', flexShrink: 0 }} />
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#2C1810' }}>
                          {notif.titulo || `Cambio de estado: ${notif.ciudad_nombre}`}
                        </div>
                        <div style={{ fontSize: '0.75rem', color: '#6B5B52', marginTop: '3px' }}>
                          {notif.mensaje ? `${notif.mensaje} — ${notif.pdv_nombre || ''}` : `${notif.pdv_nombre} → ${notif.estado_nombre}`}
                        </div>
                        <div style={{ fontSize: '0.68rem', color: '#94A3B8', marginTop: '4px' }}>
                          Por {notif.usuario || 'Sistema'} · {new Date(notif.created_at).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' })}
                        </div>
                      </div>
                    </div>
                  );
                })}
              {allNotifications.length === 0 && (
                <div style={{ padding: '40px 20px', textAlign: 'center', color: '#94A3B8', fontSize: '0.85rem' }}>
                  No hay notificaciones recientes para tu rol.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
