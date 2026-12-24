'use client';

import { useState, useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { processSignatureImageFile } from '@/lib/signatureUtils';
import { checkDefaultActionPermission } from '@/lib/permissions-config';

function AdminContent() {
  const searchParams = useSearchParams();
  const tabParam = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState(tabParam || 'usuarios');

  useEffect(() => {
    if (tabParam) {
      setActiveTab(tabParam);
    } else {
      setActiveTab('usuarios');
    }
  }, [tabParam]);

  useEffect(() => {
    const handleSidebarNav = (e) => {
      if (e.detail && e.detail.base === '/admin') {
        setActiveTab(e.detail.tab || 'usuarios');
        setShowAddForm(false);
        setShowCargoForm(false);
        setEditingUser(null);
        setEditingPdv(null);
      }
    };
    window.addEventListener('crepes-sidebar-nav', handleSidebarNav);
    return () => window.removeEventListener('crepes-sidebar-nav', handleSidebarNav);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !activeTab) return;
    const currentUrl = new URL(window.location.href);
    if (currentUrl.searchParams.get('tab') !== activeTab) {
      currentUrl.searchParams.set('tab', activeTab);
      window.history.replaceState({}, '', `${currentUrl.pathname}${currentUrl.search}`);
    }
    window.dispatchEvent(new CustomEvent('crepes-url-search-sync', {
      detail: { search: `?tab=${activeTab}` }
    }));
  }, [activeTab]);

  // Mockup redesign states
  const [activeActionMenuUserId, setActiveActionMenuUserId] = useState(null);
  const [roleFilterDropdownOpen, setRoleFilterDropdownOpen] = useState(false);

  useEffect(() => {
    const handleDocumentClick = (e) => {
      if (!e.target.closest('.action-menu-container')) {
        setActiveActionMenuUserId(null);
      }
      if (!e.target.closest('.mobile-role-filter-container')) {
        setRoleFilterDropdownOpen(false);
      }
    };
    document.addEventListener('click', handleDocumentClick);
    return () => document.removeEventListener('click', handleDocumentClick);
  }, []);
  
  // Lists
  const [users, setUsers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [pdvs, setPdvs] = useState([]);
  const [ciudades, setCiudades] = useState([]);
  const [areas, setAreas] = useState([]);
  const [searchTermUser, setSearchTermUser] = useState('');
  const [selectedRoleFilter, setSelectedRoleFilter] = useState('all');
  const [usersPage, setUsersPage] = useState(1);
  const USERS_PAGE_SIZE = 15;

  useEffect(() => {
    setUsersPage(1);
  }, [searchTermUser, selectedRoleFilter]);
  
  // Custom Role Permissions States
  const [rolesPermisosData, setRolesPermisosData] = useState({
    defaultPermissions: {},
    customPermissions: [],
    modules: [],
    granularActions: {}
  });
  const [selectedRoleForPermissions, setSelectedRoleForPermissions] = useState(null);
  const [savingPermissionKey, setSavingPermissionKey] = useState(null);

  // Cargos CRUD States
  const [cargosList, setCargosList] = useState([]);
  const [showCargoForm, setShowCargoForm] = useState(false);
  const [cargoFormMode, setCargoFormMode] = useState('create'); // 'create' | 'duplicate' | 'edit'
  const [cargoFormId, setCargoFormId] = useState(null);
  const [cargoFormName, setCargoFormName] = useState('');
  const [cargoFormDesc, setCargoFormDesc] = useState('');
  const [cargoFormSourceId, setCargoFormSourceId] = useState('');
  const [cargoFormActivo, setCargoFormActivo] = useState(1);
  
  // Custom Confirm & Alert Modal States
  const [confirmModal, setConfirmModal] = useState({
    isOpen: false,
    title: '',
    message: '',
    onConfirm: null,
  });

  const [alertModal, setAlertModal] = useState({
    isOpen: false,
    title: '',
    message: '',
    type: 'info'
  });

  const triggerConfirm = (title, message, callback) => {
    setConfirmModal({
      isOpen: true,
      title,
      message,
      onConfirm: () => {
        callback();
        setConfirmModal(prev => ({ ...prev, isOpen: false }));
      }
    });
  };

  const triggerAlert = (title, message, type = 'info') => {
    setAlertModal({
      isOpen: true,
      title,
      message,
      type
    });
  };
  
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Form Toggles
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [editingPdv, setEditingPdv] = useState(null);
  const [formLoading, setFormLoading] = useState(false);
  const [formError, setFormError] = useState('');
  const [formSuccess, setFormSuccess] = useState('');

  // SMTP Mail Server States
  const [smtpHost, setSmtpHost] = useState('smtp.gmail.com');
  const [smtpPort, setSmtpPort] = useState(587);
  const [smtpUser, setSmtpUser] = useState('');
  const [smtpPass, setSmtpPass] = useState('');
  const [smtpSuccess, setSmtpSuccess] = useState('');
  const [smtpError, setSmtpError] = useState('');
  const [smtpLoading, setSmtpLoading] = useState(false);
  const [testEmailTarget, setTestEmailTarget] = useState('luistapias432@gmail.com');
  const [testEmailLoading, setTestEmailLoading] = useState(false);
  const [testEmailResult, setTestEmailResult] = useState(null);

  // Form Fields - User
  const [userName, setUserName] = useState('');
  const [userEmail, setUserEmail] = useState('');
  const [userPassword, setUserPassword] = useState('');
  const [userRolId, setUserRolId] = useState('');
  const [userCiudadId, setUserCiudadId] = useState('');
  const [userPdvId, setUserPdvId] = useState('');
  const [userFirma, setUserFirma] = useState(null);
  const [userFirmaChanged, setUserFirmaChanged] = useState(false);
  const [userFirmaCleanBg, setUserFirmaCleanBg] = useState(true);

  // Form Fields - PDV
  const [pdvName, setPdvName] = useState('');
  const [pdvCiudadId, setPdvCiudadId] = useState('');
  const [pdvDireccion, setPdvDireccion] = useState('');
  const [pdvApertura, setPdvApertura] = useState('08:00');
  const [pdvCierre, setPdvCierre] = useState('22:00');

  // Form Fields - Ciudad
  const [ciudadName, setCiudadName] = useState('');

  // Form Fields - Area
  const [areaName, setAreaName] = useState('');
  const [areaDesc, setAreaDesc] = useState('');
  const [areaColor, setAreaColor] = useState('#8B6914');

  const loadAllData = async () => {
    try {
      setLoading(true);
      setError('');
      
      // Load users, roles, cities
      const resUsers = await fetch('/api/users');
      if (!resUsers.ok) throw new Error('Error al cargar datos administrativos');
      const dataUsers = await resUsers.json();
      setUsers(dataUsers.users);
      setRoles(dataUsers.roles);
      setCiudades(dataUsers.ciudades);
      
      if (dataUsers.roles.length > 0) setUserRolId(String(dataUsers.roles[0].id));
      if (dataUsers.ciudades.length > 0) {
        setUserCiudadId(String(dataUsers.ciudades[0].id));
        setPdvCiudadId(String(dataUsers.ciudades[0].id));
      }

      // Load PDVs
      const resPdvs = await fetch('/api/pdv');
      if (resPdvs.ok) {
        const dataPdvs = await resPdvs.json();
        setPdvs(dataPdvs.pdvs);
      }

      // Load Areas
      const resVisitas = await fetch('/api/visitas');
      if (resVisitas.ok) {
        const dataVisitas = await resVisitas.json();
        setAreas(dataVisitas.areas);
      }

      // Load Cargos list
      const resCargos = await fetch('/api/cargos');
      if (resCargos.ok) {
        const dataCargos = await resCargos.json();
        setCargosList(dataCargos.cargos || []);
        if (dataCargos.cargos && dataCargos.cargos.length > 0 && !selectedRoleForPermissions) {
          const defaultRole = dataCargos.cargos.find(r => r.id !== 1) || dataCargos.cargos[0];
          setSelectedRoleForPermissions(defaultRole.id);
        }
      }

      // Load Roles & Permisos Adicionales
      const resRolesPerm = await fetch('/api/roles-permisos');
      if (resRolesPerm.ok) {
        const dataRP = await resRolesPerm.json();
        setRolesPermisosData({
          defaultPermissions: dataRP.defaultPermissions || {},
          customPermissions: dataRP.customPermissions || [],
          modules: dataRP.modules || [],
          granularActions: dataRP.granularActions || {}
        });
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleToggleCustomPermission = async (rolId, moduloKey, newStatus) => {
    try {
      setSavingPermissionKey(`${rolId}-${moduloKey}`);
      const res = await fetch('/api/roles-permisos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rol_id: rolId, modulo: moduloKey, permitido: newStatus })
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Error al guardar permiso');
      }
      // Refresh custom permissions & sync current user session permissions immediately
      const resRolesPerm = await fetch('/api/roles-permisos');
      if (resRolesPerm.ok) {
        const dataRP = await resRolesPerm.json();
        setRolesPermisosData({
          defaultPermissions: dataRP.defaultPermissions || {},
          customPermissions: dataRP.customPermissions || [],
          modules: dataRP.modules || [],
          granularActions: dataRP.granularActions || {}
        });
      }
      try {
        const meRes = await fetch('/api/auth/me', { cache: 'no-store' });
        if (meRes.ok) {
          const meData = await meRes.json();
          if (meData?.user) {
            localStorage.setItem('user', JSON.stringify(meData.user));
            window.dispatchEvent(new CustomEvent('user-updated', { detail: meData.user }));
          }
        }
      } catch (e) {}
      setAlertModal({
        isOpen: true,
        title: '✅ Permiso actualizado',
        message: `El permiso ha sido ${newStatus ? 'habilitado' : 'desactivado'} para este rol.`,
        type: 'success'
      });
    } catch (err) {
      setAlertModal({
        isOpen: true,
        title: '❌ Error',
        message: err.message,
        type: 'error'
      });
    } finally {
      setSavingPermissionKey(null);
    }
  };

  const loadCargosOnly = async () => {
    try {
      const res = await fetch('/api/cargos');
      if (res.ok) {
        const data = await res.json();
        setCargosList(data.cargos || []);
      }
      const resUsers = await fetch('/api/users');
      if (resUsers.ok) {
        const dataUsers = await resUsers.json();
        setRoles(dataUsers.roles || []);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleOpenCargoForm = (mode = 'create', cargo = null) => {
    setFormError('');
    setFormSuccess('');
    setCargoFormMode(mode);
    if (cargo) {
      setCargoFormId(cargo.id);
      setCargoFormName(mode === 'duplicate' ? `${cargo.nombre} (Copia)` : cargo.nombre);
      setCargoFormDesc(mode === 'duplicate' ? `Copia de ${cargo.nombre}` : (cargo.descripcion || ''));
      setCargoFormSourceId(cargo.id);
      setCargoFormActivo(cargo.activo !== undefined ? cargo.activo : 1);
    } else {
      setCargoFormId(null);
      setCargoFormName('');
      setCargoFormDesc('');
      setCargoFormSourceId('');
      setCargoFormActivo(1);
    }
    setShowCargoForm(true);
  };

  const handleSaveCargo = async (e) => {
    e.preventDefault();
    setFormLoading(true);
    setFormError('');
    setFormSuccess('');
    try {
      if (cargoFormMode === 'create' || cargoFormMode === 'duplicate') {
        const res = await fetch('/api/cargos', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: cargoFormMode,
            nombre: cargoFormName,
            descripcion: cargoFormDesc,
            sourceRolId: cargoFormSourceId
          })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Error al guardar el cargo');
        setFormSuccess(data.message || 'Cargo creado/duplicado con éxito');
      } else if (cargoFormMode === 'edit') {
        const res = await fetch('/api/cargos', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: cargoFormId,
            nombre: cargoFormName,
            descripcion: cargoFormDesc,
            activo: cargoFormActivo
          })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Error al modificar el cargo');
        setFormSuccess(data.message || 'Cargo actualizado con éxito');
      }
      await loadCargosOnly();
      setTimeout(() => {
        setShowCargoForm(false);
        setFormSuccess('');
      }, 1200);
    } catch (err) {
      setFormError(err.message);
    } finally {
      setFormLoading(false);
    }
  };

  const handleDeleteCargo = (cargo) => {
    triggerConfirm(
      '¿Deshabilitar / Eliminar Cargo?',
      `¿Estás seguro de que deseas eliminar o deshabilitar el cargo "${cargo.nombre}"? Si tiene usuarios asignados, no se podrá borrar.`,
      async () => {
        try {
          const res = await fetch(`/api/cargos?id=${cargo.id}`, { method: 'DELETE' });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'Error al eliminar');
          triggerAlert('Éxito', data.message || 'Cargo eliminado', 'success');
          await loadCargosOnly();
        } catch (err) {
          triggerAlert('No se pudo eliminar', err.message, 'error');
        }
      }
    );
  };



  const fetchSmtpSettings = async () => {
    try {
      const res = await fetch('/api/admin/email-settings');
      if (res.ok) {
        const data = await res.json();
        if (data.settings) {
          setSmtpHost(data.settings.smtp_host || 'smtp.gmail.com');
          setSmtpPort(parseInt(data.settings.smtp_port) || 587);
          setSmtpUser(data.settings.smtp_user || '');
          setSmtpPass(data.settings.smtp_pass || '');
        }
      }
    } catch (e) {
      console.error('Error fetching SMTP settings:', e);
    }
  };

  const handleSaveSmtp = async (e) => {
    e.preventDefault();
    setSmtpError('');
    setSmtpSuccess('');
    setSmtpLoading(true);

    try {
      const res = await fetch('/api/admin/email-settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          smtp_host: smtpHost,
          smtp_port: smtpPort,
          smtp_user: smtpUser,
          smtp_pass: smtpPass
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error al guardar configuraciones');

      setSmtpSuccess('Configuración de correo guardada con éxito.');
      setTimeout(() => setSmtpSuccess(''), 3000);
    } catch (err) {
      setSmtpError(err.message);
    } finally {
      setSmtpLoading(false);
    }
  };

  const handleTestEmail = async () => {
    if (!testEmailTarget) {
      setTestEmailResult({ ok: false, msg: 'Por favor ingresa un correo destinatario.' });
      return;
    }
    setTestEmailLoading(true);
    setTestEmailResult(null);

    try {
      const res = await fetch('/api/admin/email-settings/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: testEmailTarget,
          smtp_host: smtpHost,
          smtp_port: smtpPort,
          smtp_user: smtpUser,
          smtp_pass: smtpPass
        })
      });

      const data = await res.json();
      if (!res.ok) {
        setTestEmailResult({ ok: false, msg: data.error || 'Error al conectar con el servidor de correo.' });
      } else {
        setTestEmailResult({ ok: true, msg: data.message });
      }
    } catch (err) {
      setTestEmailResult({ ok: false, msg: 'Error de conexión: ' + err.message });
    } finally {
      setTestEmailLoading(false);
    }
  };

  useEffect(() => {
    loadAllData();
    fetchSmtpSettings();
  }, []);

  const handleToggleActive = async (entity, id, currentStatus) => {
    try {
      const field = entity === 'ciudad' || entity === 'area' ? 'activa' : 'activo';
      const res = await fetch('/api/admin', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entity,
          id,
          data: { [field]: !currentStatus },
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Error al actualizar registro');
      }

      loadAllData();
    } catch (err) {
      triggerAlert('Error', err.message, 'error');
    }
  };

  const handleCloseForm = () => {
    setShowAddForm(false);
    setEditingUser(null);
    setEditingPdv(null);
    setUserName('');
    setUserEmail('');
    setUserPassword('');
    setUserPdvId('');
    setUserFirma(null);
    setUserFirmaChanged(false);
    setPdvName('');
    setPdvCiudadId(ciudades.length > 0 ? String(ciudades[0].id) : '');
    setPdvDireccion('');
    setPdvApertura('08:00');
    setPdvCierre('22:00');
    setFormError('');
    setFormSuccess('');
  };

  const handleEditUserClick = (user) => {
    setEditingUser(user);
    setUserName(user.nombre);
    setUserEmail(user.email);
    setUserPassword('');
    setUserRolId(String(user.rol_id));
    setUserCiudadId(user.ciudad_id ? String(user.ciudad_id) : '');
    setUserPdvId(user.pdv_id ? String(user.pdv_id) : '');
    setUserFirma(user.firma || null);
    setUserFirmaChanged(false);
    setActiveTab('usuarios');
    setShowAddForm(true);
  };

  const handleEditPdvClick = (pdv) => {
    setEditingPdv(pdv);
    setPdvName(pdv.nombre);
    setPdvCiudadId(String(pdv.ciudad_id));
    setPdvDireccion(pdv.direccion || '');
    setPdvApertura(pdv.hora_apertura || '08:00');
    setPdvCierre(pdv.hora_cierre || '22:00');
    setActiveTab('pdvs');
    setShowAddForm(true);
  };

  const proceedDeletePdv = async (id) => {
    try {
      setLoading(true);
      const res = await fetch(`/api/admin?entity=pdv&id=${id}`, {
        method: 'DELETE',
      });
      
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error al eliminar Punto de Venta');
      
      triggerAlert('Éxito', data.message || 'Punto de Venta eliminado con éxito', 'success');
      loadAllData();
    } catch (err) {
      triggerAlert('Error', err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleDeletePdv = (id, name) => {
    triggerConfirm(
      'Eliminar Punto de Venta',
      `¿Estás seguro de que deseas eliminar permanentemente el Punto de Venta "${name}"? Esta acción no se puede deshacer.`,
      () => proceedDeletePdv(id)
    );
  };

  const proceedDeleteUser = async (id, force = false) => {
    try {
      setLoading(true);
      const res = await fetch(`/api/admin?entity=user&id=${id}${force ? '&force=true' : ''}`, {
        method: 'DELETE',
      });
      
      const data = await res.json();
      if (!res.ok) {
        if (data.needsForceDelete) {
          triggerConfirm(
            '⚠️ Forzar Eliminación de Usuario',
            'Este usuario tiene tareas, visitas o historial asociado. ¿Estás seguro de que deseas forzar su eliminación? (Se ocultará del sistema permanentemente sin destruir los registros históricos).',
            () => proceedDeleteUser(id, true)
          );
          return;
        }
        throw new Error(data.error || 'Error al eliminar usuario');
      }
      
      triggerAlert('Éxito', data.message || 'Usuario eliminado con éxito', 'success');
      loadAllData();
    } catch (err) {
      triggerAlert('Error', err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteUser = (id, name) => {
    triggerConfirm(
      'Eliminar Usuario',
      `¿Estás seguro de que deseas eliminar permanentemente al usuario "${name}"? Esta acción no se puede deshacer.`,
      () => proceedDeleteUser(id)
    );
  };

  const handleCreateEntity = async (e) => {
    e.preventDefault();
    setFormError('');
    setFormSuccess('');
    setFormLoading(true);

    try {
      let payloadData = {};
      if (activeTab === 'usuarios') {
        if (editingUser) {
          payloadData = {
            nombre: userName,
            email: userEmail,
            rol_id: parseInt(userRolId),
            ciudad_id: userCiudadId ? parseInt(userCiudadId) : null,
            pdv_id: userPdvId ? parseInt(userPdvId) : null,
          };
          if (userPassword) {
            payloadData.password = userPassword;
          }
          if (userFirmaChanged) {
            payloadData.firma = userFirma;
          }
        } else {
          payloadData = {
            nombre: userName,
            email: userEmail,
            password: userPassword,
            rol_id: parseInt(userRolId),
            ciudad_id: userCiudadId ? parseInt(userCiudadId) : null,
            pdv_id: userPdvId ? parseInt(userPdvId) : null,
            firma: userFirma || null,
          };
        }
      } else if (activeTab === 'pdvs') {
        payloadData = {
          nombre: pdvName,
          ciudad_id: parseInt(pdvCiudadId),
          direccion: pdvDireccion,
          hora_apertura: pdvApertura,
          hora_cierre: pdvCierre,
        };
      } else if (activeTab === 'ciudades') {
        payloadData = {
          nombre: ciudadName,
        };
      } else if (activeTab === 'areas') {
        payloadData = {
          nombre: areaName,
          descripcion: areaDesc,
          color: areaColor,
        };
      }

      const isEditing = (activeTab === 'usuarios' && editingUser) || (activeTab === 'pdvs' && editingPdv);
      const entityName = activeTab === 'pdvs' ? 'pdv' : activeTab.slice(0, -1); // 'usuarios' -> 'user', 'ciudades' -> 'ciudad'
      
      const body = {
        entity: entityName === 'usuario' ? 'user' : entityName,
        data: payloadData,
      };
      if (isEditing) {
        body.id = activeTab === 'usuarios' ? editingUser.id : editingPdv.id;
      }

      const res = await fetch('/api/admin', {
        method: isEditing ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      const resData = await res.json();
      if (!res.ok) throw new Error(resData.error || 'Error al guardar registro');

      setFormSuccess(resData.message || 'Registro guardado exitosamente');
      
      // Reset fields
      handleCloseForm();
      loadAllData();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setFormLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="loader-container">
        <div className="spinner"></div>
        <p>Cargando panel de administración...</p>
        <style jsx>{`
          .loader-container { display: flex; flex-direction: column; align-items: center; justify-content: center; min-height: 400px; }
          .spinner { width: 40px; height: 40px; border: 4px solid var(--color-bg-secondary); border-top: 4px solid var(--color-primary); border-radius: 50%; animation: spin 1s linear infinite; margin-bottom: 15px; }
          @keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }
        `}</style>
      </div>
    );
  }

  const filteredUsers = users.filter((u) => {
    const matchesSearch = 
      (u.nombre || '').toLowerCase().includes(searchTermUser.toLowerCase()) ||
      (u.email || '').toLowerCase().includes(searchTermUser.toLowerCase());
    const matchesRole = selectedRoleFilter === 'all' || String(u.rol_id) === selectedRoleFilter;
    return matchesSearch && matchesRole;
  });

  const totalUsersPages = Math.max(1, Math.ceil(filteredUsers.length / USERS_PAGE_SIZE));
  const safeUsersPage = Math.min(usersPage, totalUsersPages);
  const usersStartIdx = (safeUsersPage - 1) * USERS_PAGE_SIZE;
  const paginatedUsers = filteredUsers.slice(usersStartIdx, usersStartIdx + USERS_PAGE_SIZE);

  const adminSectionMeta = {
    usuarios: {
      title: 'Gestión de Usuarios',
      subtitle: 'Administra cuentas, roles asignados, ciudades de cobertura y estados de acceso en la plataforma.',
      count: `${filteredUsers.length} usuario${filteredUsers.length === 1 ? '' : 's'}`
    },
    cargos: {
      title: 'Gestión de Cargos',
      subtitle: 'Crea, edita o duplica cargos organizacionales de la empresa.',
      count: `${cargosList.length} cargo${cargosList.length === 1 ? '' : 's'}`
    },
    roles: {
      title: 'Matriz de Permisos',
      subtitle: 'Configura permisos granulares de módulos y acciones por cada cargo.',
      count: `${roles.length} cargos`
    },
    pdvs: {
      title: 'Gestión de Puntos de Venta (PDVs)',
      subtitle: 'Administra los establecimientos, direcciones, horarios y ciudades asociadas.',
      count: `${pdvs.length} PDV${pdvs.length === 1 ? '' : 's'}`
    },
    ciudades: {
      title: 'Gestión de Ciudades',
      subtitle: 'Administra las ciudades disponibles para asignación de usuarios y puntos de venta.',
      count: `${ciudades.length} ciudad${ciudades.length === 1 ? '' : 'es'}`
    },
    areas: {
      title: 'Áreas de Inspección',
      subtitle: 'Configura las áreas funcionales, colores distintivos y flujos operativos.',
      count: `${areas.length} área${areas.length === 1 ? '' : 's'}`
    },
    correo: {
      title: 'Configuración de Correo (SMTP)',
      subtitle: 'Administra el servidor de salida, credenciales y notificaciones automáticas por correo.'
    }
  };
  const currentAdminMeta = adminSectionMeta[activeTab] || adminSectionMeta.usuarios;

  const getSelectedRoleName = () => {
    if (selectedRoleFilter === 'all') return `Todos (${users.length})`;
    const activeRole = roles.find(r => String(r.id) === selectedRoleFilter);
    const count = users.filter(u => String(u.rol_id) === selectedRoleFilter).length;
    return activeRole ? `${activeRole.nombre} (${count})` : 'Filtrar por Rol';
  };

  return (
    <div className="admin-page-container">
      {error && <div className="card error-card"><div className="card-body">❌ {error}</div></div>}

      {/* Encabezado limpio de la sección (navegación integrada en el menú lateral) */}
      <div className="admin-section-banner">
        <div className="admin-section-banner-text">
          <div className="admin-section-title-row">
            <h2 className="admin-section-title">{currentAdminMeta.title}</h2>
            {currentAdminMeta.count && (
              <span className="admin-section-count-pill">{currentAdminMeta.count}</span>
            )}
          </div>
          <p className="admin-section-subtitle">{currentAdminMeta.subtitle}</p>
        </div>

        {!showAddForm && !showCargoForm && activeTab !== 'correo' && activeTab !== 'roles' && (
          <button
            type="button"
            className="admin-primary-add-btn"
            onClick={() => {
              if (activeTab === 'cargos') {
                handleOpenCargoForm('create');
              } else {
                setEditingUser(null);
                setEditingPdv(null);
                setShowAddForm(true);
              }
            }}
          >
            <span>+</span>
            <span>
              {activeTab === 'usuarios' ? 'Agregar Usuario' :
               activeTab === 'cargos' ? 'Agregar Cargo' :
               activeTab === 'pdvs' ? 'Agregar PDV' :
               activeTab === 'ciudades' ? 'Agregar Ciudad' :
               activeTab === 'areas' ? 'Agregar Área' : 'Agregar Nuevo'}
            </span>
          </button>
        )}
      </div>

      {activeTab !== 'correo' && (
        <div className="admin-layout-grid">
          
          {/* Left/Main Column: Data table list */}
          <div className="admin-list-col">
            <div className="card shadow-md" style={{ overflow: 'visible' }}>
              <div className="card-body px-0 py-0" style={{ overflow: 'visible' }}>
                               {activeTab === 'usuarios' && (
                  <div>
                    {/* Search & Filter Bar */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-md)', padding: 'var(--spacing-md)', borderBottom: '1px solid var(--color-border-light)', backgroundColor: 'var(--color-bg-primary)' }}>
                      <div className="search-input-wrapper">
                        <span className="search-icon-left">
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#6B3A2A" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                            <circle cx="11" cy="11" r="8" />
                            <line x1="21" y1="21" x2="16.65" y2="16.65" />
                          </svg>
                        </span>
                        <input
                          type="text"
                          className="form-input search-input-styled"
                          placeholder="Buscar usuario por nombre o correo..."
                          value={searchTermUser}
                          onChange={(e) => setSearchTermUser(e.target.value)}
                        />
                      </div>

                      {/* Desktop chips filter */}
                      <div className="desktop-role-filter" style={{ gap: '6px', flexWrap: 'wrap', alignItems: 'center', marginTop: '4px' }}>
                        <span style={{ fontSize: '0.72rem', fontWeight: 'bold', color: 'var(--color-text-secondary)', textTransform: 'uppercase', marginRight: '4px' }}>Filtrar por Rol:</span>
                        <button
                          type="button"
                          className={`filter-chip ${selectedRoleFilter === 'all' ? 'active' : ''}`}
                          onClick={() => setSelectedRoleFilter('all')}
                          style={{ padding: '6px 12px', fontSize: '0.75rem' }}
                        >
                          Todos ({users.length})
                        </button>
                        {roles.map(r => {
                          const count = users.filter(u => u.rol_id === r.id).length;
                          return (
                            <button
                              key={r.id}
                              type="button"
                              className={`filter-chip ${selectedRoleFilter === String(r.id) ? 'active' : ''}`}
                              onClick={() => setSelectedRoleFilter(String(r.id))}
                              style={{ padding: '6px 12px', fontSize: '0.75rem' }}
                            >
                              {r.nombre} <span className="filter-chip-count">{count}</span>
                            </button>
                          );
                        })}
                      </div>

                      {/* Mobile custom role filter accordion */}
                      <div className="mobile-role-filter">
                        <div className="mobile-role-filter-container">
                          <span className="mobile-role-filter-label">Filtrar por Rol:</span>
                          <button 
                            type="button" 
                            className="mobile-role-filter-trigger"
                            onClick={(e) => {
                              e.stopPropagation();
                              setRoleFilterDropdownOpen(!roleFilterDropdownOpen);
                            }}
                          >
                            <span>{getSelectedRoleName()}</span>
                            <span className="chevron-icon">
                              {roleFilterDropdownOpen ? (
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                  <polyline points="18 15 12 9 6 15" />
                                </svg>
                              ) : (
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                  <polyline points="6 9 12 15 18 9" />
                                </svg>
                              )}
                            </span>
                          </button>
                          {roleFilterDropdownOpen && (
                            <div className="mobile-role-filter-dropdown">
                              <button
                                type="button"
                                className={`mobile-role-filter-option ${selectedRoleFilter === 'all' ? 'active' : ''}`}
                                onClick={() => {
                                  setSelectedRoleFilter('all');
                                  setRoleFilterDropdownOpen(false);
                                }}
                              >
                                <span>Todos</span>
                                <span className="mobile-role-filter-count">{users.length}</span>
                              </button>
                              {roles.map(r => {
                                const count = users.filter(u => u.rol_id === r.id).length;
                                return (
                                  <button
                                    key={r.id}
                                    type="button"
                                    className={`mobile-role-filter-option ${selectedRoleFilter === String(r.id) ? 'active' : ''}`}
                                    onClick={() => {
                                      setSelectedRoleFilter(String(r.id));
                                      setRoleFilterDropdownOpen(false);
                                    }}
                                  >
                                    <span>{r.nombre}</span>
                                    <span className="mobile-role-filter-count">{count}</span>
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Desktop View: Table */}
                    <div className="desktop-only-table table-responsive">
                      <table className="admin-table">
                        <thead>
                          <tr>
                            <th>Nombre</th>
                            <th>Email</th>
                            <th>Rol</th>
                            <th>Ciudad Asignada</th>
                            <th>Estado</th>
                            <th>Acción</th>
                          </tr>
                        </thead>
                        <tbody>
                          {paginatedUsers.length > 0 ? (
                            paginatedUsers.map((u) => (
                              <tr key={u.id} className={!u.activo ? 'row-inactive' : ''}>
                                <td className="font-semibold">
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                    <div style={{
                                      width: '32px', height: '32px', borderRadius: '50%',
                                      background: '#F5ECE5', color: '#6B3A2A', display: 'flex',
                                      alignItems: 'center', justifyContent: 'center', fontWeight: 700,
                                      fontSize: '0.75rem', overflow: 'hidden', flexShrink: 0,
                                      border: '1px solid #E8DDD4'
                                    }}>
                                      {u.avatar ? (
                                        <img src={u.avatar} alt={u.nombre} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                      ) : (
                                        u.nombre.substring(0, 2).toUpperCase()
                                      )}
                                    </div>
                                    <span>{u.nombre}</span>
                                  </div>
                                </td>
                                <td>{u.email}</td>
                                <td><span className="admin-role-badge">{u.rol_nombre}</span></td>
                                <td>{u.ciudad_nombre || 'Nivel Nacional'}</td>
                                <td>
                                  <span className={`status-dot-pill ${u.activo ? 'active' : 'inactive'}`}>
                                    <span className="dot"></span>
                                    {u.activo ? 'Activo' : 'Inactivo'}
                                  </span>
                                </td>
                                <td>
                                  <div className="action-menu-container">
                                    <button 
                                      type="button" 
                                      className="action-menu-trigger" 
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setActiveActionMenuUserId(activeActionMenuUserId === u.id ? null : u.id);
                                      }}
                                    >
                                      •••
                                    </button>
                                    {activeActionMenuUserId === u.id && (
                                      <div className="action-menu-dropdown">
                                        <button 
                                          type="button" 
                                          className="action-menu-item"
                                          onClick={() => {
                                            handleEditUserClick(u);
                                            setActiveActionMenuUserId(null);
                                          }}
                                        >
                                          <svg viewBox="0 0 24 24">
                                            <path d="M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
                                          </svg>
                                          Editar
                                        </button>
                                        <button 
                                          type="button" 
                                          className="action-menu-item"
                                          onClick={() => {
                                            handleToggleActive('user', u.id, u.activo);
                                            setActiveActionMenuUserId(null);
                                          }}
                                          disabled={u.id === 1}
                                        >
                                          <svg viewBox="0 0 24 24">
                                            {u.activo ? (
                                              <>
                                                <circle cx="12" cy="12" r="10" />
                                                <line x1="15" y1="9" x2="9" y2="15" />
                                                <line x1="9" y1="9" x2="15" y2="15" />
                                              </>
                                            ) : (
                                              <>
                                                <circle cx="12" cy="12" r="10" />
                                                <polyline points="12 6 12 12 16 14" />
                                              </>
                                            )}
                                          </svg>
                                          {u.activo ? 'Desactivar' : 'Activar'}
                                        </button>
                                        <button 
                                          type="button" 
                                          className="action-menu-item danger"
                                          onClick={() => {
                                            handleDeleteUser(u.id, u.nombre);
                                            setActiveActionMenuUserId(null);
                                          }}
                                          disabled={u.id === 1}
                                        >
                                          <svg viewBox="0 0 24 24">
                                            <path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M10 11v6M14 11v6" />
                                          </svg>
                                          Eliminar
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            ))
                          ) : (
                            <tr>
                              <td colSpan="6" className="text-center text-muted" style={{ padding: 'var(--spacing-xl)' }}>
                                No se encontraron usuarios que coincidan con la búsqueda.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>

                    {/* Mobile View: Cards */}
                    <div className="mobile-only-cards" style={{ padding: 'var(--spacing-md)' }}>
                      {paginatedUsers.length > 0 ? (
                        paginatedUsers.map((u) => (
                          <div key={u.id} className={`user-mobile-card ${!u.activo ? 'row-inactive' : ''}`}>
                            <div className="user-mobile-card-header">
                              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                <div style={{
                                  width: '36px', height: '36px', borderRadius: '50%',
                                  background: '#F5ECE5', color: '#6B3A2A', display: 'flex',
                                  alignItems: 'center', justifyContent: 'center', fontWeight: 700,
                                  fontSize: '0.8rem', overflow: 'hidden', flexShrink: 0,
                                  border: '1px solid #E8DDD4'
                                }}>
                                  {u.avatar ? (
                                    <img src={u.avatar} alt={u.nombre} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                  ) : (
                                    u.nombre.substring(0, 2).toUpperCase()
                                  )}
                                </div>
                                <div>
                                  <div className="user-mobile-card-title">{u.nombre}</div>
                                  <div className="user-mobile-card-badges">
                                    <span className="admin-role-badge">{u.rol_nombre}</span>
                                    <span style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)' }}>
                                      {u.ciudad_nombre || 'Nivel Nacional'}
                                    </span>
                                  </div>
                                </div>
                              </div>
                              
                              {/* Actions Dropdown for Mobile Card */}
                              <div className="action-menu-container">
                                <button 
                                  type="button" 
                                  className="action-menu-trigger" 
                                  style={{ border: 'none', background: 'transparent', width: '24px', height: '24px', fontSize: '1.2rem' }}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setActiveActionMenuUserId(activeActionMenuUserId === u.id ? null : u.id);
                                  }}
                                >
                                  ⋮
                                </button>
                                {activeActionMenuUserId === u.id && (
                                  <div className="action-menu-dropdown" style={{ right: 0, top: '24px' }}>
                                    <button 
                                      type="button" 
                                      className="action-menu-item"
                                      onClick={() => {
                                        handleEditUserClick(u);
                                        setActiveActionMenuUserId(null);
                                      }}
                                    >
                                      <svg viewBox="0 0 24 24">
                                        <path d="M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
                                      </svg>
                                      Editar
                                    </button>
                                    <button 
                                      type="button" 
                                      className="action-menu-item"
                                      onClick={() => {
                                        handleToggleActive('user', u.id, u.activo);
                                        setActiveActionMenuUserId(null);
                                      }}
                                      disabled={u.id === 1}
                                    >
                                      <svg viewBox="0 0 24 24">
                                        {u.activo ? (
                                          <>
                                            <circle cx="12" cy="12" r="10" />
                                            <line x1="15" y1="9" x2="9" y2="15" />
                                            <line x1="9" y1="9" x2="15" y2="15" />
                                          </>
                                        ) : (
                                          <>
                                            <circle cx="12" cy="12" r="10" />
                                            <polyline points="12 6 12 12 16 14" />
                                          </>
                                        )}
                                      </svg>
                                      {u.activo ? 'Desactivar' : 'Activar'}
                                    </button>
                                    <button 
                                      type="button" 
                                      className="action-menu-item danger"
                                      onClick={() => {
                                        handleDeleteUser(u.id, u.nombre);
                                        setActiveActionMenuUserId(null);
                                      }}
                                      disabled={u.id === 1}
                                    >
                                      <svg viewBox="0 0 24 24">
                                        <path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M10 11v6M14 11v6" />
                                      </svg>
                                      Eliminar
                                    </button>
                                  </div>
                                )}
                              </div>
                            </div>
                            
                            <div className="user-mobile-card-info">
                              <div><strong>Email:</strong> {u.email}</div>
                            </div>
                            
                            <div className="user-mobile-card-status-row">
                              <div>Estado:</div>
                              <span className={`status-dot-pill ${u.activo ? 'active' : 'inactive'}`}>
                                <span className="dot"></span>
                                {u.activo ? 'Activo' : 'Inactivo'}
                              </span>
                            </div>
                          </div>
                        ))
                      ) : (
                        <div style={{ textAlign: 'center', padding: 'var(--spacing-xl)', color: 'var(--color-text-muted)' }}>
                          No se encontraron usuarios que coincidan con la búsqueda.
                        </div>
                      )}
                    </div>

                    {/* Paginación de Usuarios */}
                    {filteredUsers.length > 0 && (
                      <div className="admin-pagination-bar">
                        <div className="admin-pagination-info">
                          Mostrando <strong>{usersStartIdx + 1}</strong>–<strong>{Math.min(usersStartIdx + USERS_PAGE_SIZE, filteredUsers.length)}</strong> de <strong>{filteredUsers.length}</strong> usuarios
                        </div>
                        <div className="admin-pagination-controls">
                          <button
                            type="button"
                            className="admin-page-btn"
                            disabled={safeUsersPage <= 1}
                            onClick={() => setUsersPage(p => Math.max(1, p - 1))}
                          >
                            ← Anterior
                          </button>
                          <span className="admin-page-indicator">
                            Página <strong>{safeUsersPage}</strong> de <strong>{totalUsersPages}</strong>
                          </span>
                          <button
                            type="button"
                            className="admin-page-btn"
                            disabled={safeUsersPage >= totalUsersPages}
                            onClick={() => setUsersPage(p => Math.min(totalUsersPages, p + 1))}
                          >
                            Siguiente →
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
                {activeTab === 'pdvs' && (
                  <div className="table-responsive">
                    <table className="admin-table">
                      <thead>
                        <tr>
                          <th>Nombre PDV</th>
                          <th>Ciudad</th>
                          <th>Dirección</th>
                          <th>Horario</th>
                          <th>Estado</th>
                          <th>Acción</th>
                        </tr>
                      </thead>
                      <tbody>
                        {pdvs.map((p) => (
                          <tr key={p.id} className={!p.activo ? 'row-inactive' : ''}>
                            <td className="font-semibold">{p.nombre}</td>
                            <td>{p.ciudad_nombre}</td>
                            <td>{p.direccion || 'Sin dirección'}</td>
                            <td>{p.hora_apertura} - {p.hora_cierre}</td>
                            <td>
                              <span className={`status-dot-pill ${p.activo ? 'active' : 'inactive'}`}>
                                <span className="dot"></span>
                                {p.activo ? 'Activo' : 'Inactivo'}
                              </span>
                            </td>
                            <td style={{ display: 'flex', gap: '5px', flexWrap: 'wrap' }}>
                              <button 
                                className={`btn btn-sm ${p.activo ? 'btn-danger' : 'btn-success'}`}
                                onClick={() => handleToggleActive('pdv', p.id, p.activo)}
                                title={p.activo ? 'Desactivar Punto de Venta' : 'Activar Punto de Venta'}
                              >
                                {p.activo ? 'Desactivar 🔒' : 'Activar 🔓'}
                              </button>
                              <button 
                                className="btn btn-sm btn-primary"
                                onClick={() => handleEditPdvClick(p)}
                                title="Editar datos del PDV"
                              >
                                Editar ✏️
                              </button>
                              <button 
                                className="btn btn-sm btn-danger"
                                onClick={() => handleDeletePdv(p.id, p.nombre)}
                                title="Eliminar permanentemente"
                              >
                                Eliminar 🗑️
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Cities Table */}
                {activeTab === 'ciudades' && (
                  <div className="table-responsive">
                    <table className="admin-table">
                      <thead>
                        <tr>
                          <th>ID</th>
                          <th>Ciudad</th>
                          <th>Estado</th>
                          <th>Acción</th>
                        </tr>
                      </thead>
                      <tbody>
                        {ciudades.map((c) => (
                          <tr key={c.id} className={!c.activa ? 'row-inactive' : ''}>
                            <td>{c.id}</td>
                            <td className="font-semibold">{c.nombre}</td>
                            <td>
                              <span className={`status-dot-pill ${c.activa ? 'active' : 'inactive'}`}>
                                <span className="dot"></span>
                                {c.activa ? 'Activa' : 'Inactiva'}
                              </span>
                            </td>
                            <td>
                              <button 
                                className={`btn btn-sm ${c.activa ? 'btn-danger' : 'btn-success'}`}
                                onClick={() => handleToggleActive('ciudad', c.id, c.activa)}
                              >
                                {c.activa ? 'Desactivar' : 'Activar'}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Areas Table */}
                {activeTab === 'areas' && (
                  <div className="table-responsive">
                    <table className="admin-table">
                      <thead>
                        <tr>
                          <th>Nombre Área</th>
                          <th>Descripción</th>
                          <th>Tipo Flujo</th>
                          <th>Estado</th>
                          <th>Acción</th>
                        </tr>
                      </thead>
                      <tbody>
                        {areas.map((a) => (
                          <tr key={a.id} className={!a.activa ? 'row-inactive' : ''}>
                            <td className="font-semibold">
                              <span className="area-indicator-color-dot" style={{ backgroundColor: a.color }}></span>
                              {a.nombre}
                            </td>
                            <td>{a.descripcion || 'Sin descripción'}</td>
                            <td>
                              <span className={`admin-role-badge`} style={{ backgroundColor: a.tipo_flujo === 'tecnico' ? '#E0F2FE' : '#F3E8FF' }}>
                                {a.tipo_flujo.toUpperCase()}
                              </span>
                            </td>
                            <td>
                              <span className={`status-dot-pill ${a.activa ? 'active' : 'inactive'}`}>
                                <span className="dot"></span>
                                {a.activa ? 'Activa' : 'Inactiva'}
                              </span>
                            </td>
                            <td>
                              <button 
                                className={`btn btn-sm ${a.activa ? 'btn-danger' : 'btn-success'}`}
                                onClick={() => handleToggleActive('area', a.id, a.activa)}
                              >
                                {a.activa ? 'Desactivar' : 'Activar'}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

              </div>
            </div>
          </div>

          {/* Right/Secondary Column: Add New Form */}
          {showAddForm && (
            <div className="admin-form-col">
              <div className="card shadow-md">
                <div className="card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <h4>
                    {activeTab === 'usuarios' && editingUser ? '✏️ Editar USUARIO' : 
                     activeTab === 'pdvs' && editingPdv ? '✏️ Editar PUNTO DE VENTA' : 
                     `➕ Crear ${activeTab.slice(0, -1).toUpperCase()}`}
                  </h4>
                  <button className="modal-close-btn" style={{ fontSize: '1.2rem' }} onClick={handleCloseForm}>×</button>
                </div>
                <div className="card-body">
                  {formError && <div className="error-alert">{formError}</div>}
                  {formSuccess && <div className="success-alert">{formSuccess}</div>}

                  <form onSubmit={handleCreateEntity} className="admin-create-form">
                    
                    {/* User fields */}
                    {activeTab === 'usuarios' && (
                      <>
                        <div className="form-group">
                          <label className="form-label" htmlFor="user-name">Nombre Completo</label>
                          <input
                            id="user-name"
                            type="text"
                            className="form-input"
                            value={userName}
                            onChange={(e) => setUserName(e.target.value)}
                            required
                          />
                        </div>
                        <div className="form-group">
                          <label className="form-label" htmlFor="user-email">Correo Electrónico</label>
                          <input
                            id="user-email"
                            type="email"
                            className="form-input"
                            value={userEmail}
                            onChange={(e) => setUserEmail(e.target.value)}
                            required
                          />
                        </div>
                        {!editingUser ? (
                          <div className="form-group">
                            <label className="form-label" htmlFor="user-pass">
                              Contraseña 
                              <span style={{ fontSize: '0.8rem', color: 'var(--color-primary)', marginLeft: '8px' }}>
                                (Si está en blanco, será <strong>crepes.2026</strong>)
                              </span>
                            </label>
                            <input
                              id="user-pass"
                              type="password"
                              className="form-input"
                              value={userPassword}
                              onChange={(e) => setUserPassword(e.target.value)}
                              placeholder="crepes.2026 (por defecto)"
                            />
                          </div>
                        ) : (
                          <div className="form-group">
                            <label className="form-label" htmlFor="user-pass">Contraseña (dejar en blanco para mantener la actual)</label>
                            <input
                              id="user-pass"
                              type="password"
                              className="form-input"
                              value={userPassword}
                              onChange={(e) => setUserPassword(e.target.value)}
                              placeholder="Nueva contraseña..."
                            />
                          </div>
                        )}
                        <div className="form-group">
                          <label className="form-label" htmlFor="user-rol">Rol asignado</label>
                          <select
                            id="user-rol"
                            className="form-select"
                            value={userRolId}
                            onChange={(e) => setUserRolId(e.target.value)}
                            required
                          >
                            {roles.map(r => (
                              <option key={r.id} value={r.id}>{r.nombre}</option>
                            ))}
                          </select>
                        </div>
                        <div className="form-group">
                          <label className="form-label" htmlFor="user-ciudad">Ciudad de Operación (Opcional)</label>
                          <select
                            id="user-ciudad"
                            className="form-select"
                            value={userCiudadId}
                            onChange={(e) => setUserCiudadId(e.target.value)}
                          >
                            <option value="">Nivel Nacional</option>
                            {ciudades.map(c => (
                              <option key={c.id} value={c.id}>{c.nombre}</option>
                            ))}
                          </select>
                        </div>
                        <div className="form-group">
                          <label className="form-label" htmlFor="user-pdv">Punto de Venta Asignado (Opcional)</label>
                          <select
                            id="user-pdv"
                            className="form-select"
                            value={userPdvId}
                            onChange={(e) => setUserPdvId(e.target.value)}
                          >
                            <option value="">Ninguno</option>
                            {pdvs.map(p => (
                              <option key={p.id} value={p.id}>{p.nombre}</option>
                            ))}
                          </select>
                        </div>

                        <div className="form-group">
                          <label className="form-label">✒️ Firma Digital del Usuario (PNG / Transparente — Opcional)</label>
                          <div style={{
                            border: '1.5px dashed #C7B9AE', borderRadius: '10px', padding: '12px',
                            background: 'repeating-conic-gradient(#F8FAFC 0% 25%, #FFFFFF 0% 50%) 50% / 16px 16px',
                            display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px'
                          }}>
                            {userFirma ? (
                              <>
                                <img src={userFirma} alt="Firma del usuario" style={{ maxHeight: '76px', maxWidth: '100%', objectFit: 'contain' }} />
                                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                                  <label style={{ padding: '5px 12px', borderRadius: '7px', background: '#3D2314', color: '#fff', fontSize: '0.76rem', fontWeight: 700, cursor: 'pointer' }}>
                                    📁 Cambiar PNG
                                    <input
                                      type="file"
                                      accept="image/png,image/webp,image/jpeg"
                                      style={{ display: 'none' }}
                                      onChange={async (e) => {
                                        const f = e.target.files?.[0];
                                        if (!f) return;
                                        try {
                                          const url = await processSignatureImageFile(f, { removeWhiteBg: userFirmaCleanBg });
                                          setUserFirma(url);
                                          setUserFirmaChanged(true);
                                        } catch (err) {
                                          setFormError(err.message);
                                        }
                                        e.target.value = '';
                                      }}
                                    />
                                  </label>
                                  <button
                                    type="button"
                                    onClick={() => { setUserFirma(null); setUserFirmaChanged(true); }}
                                    style={{ padding: '5px 12px', borderRadius: '7px', border: '1px solid #FECACA', background: '#FEF2F2', color: '#B91C1C', fontSize: '0.76rem', fontWeight: 700, cursor: 'pointer' }}
                                  >
                                    🗑️ Quitar firma
                                  </button>
                                </div>
                              </>
                            ) : (
                              <>
                                <span style={{ fontSize: '0.78rem', color: '#64748B', textAlign: 'center' }}>
                                  Sube la firma en formato <strong>PNG transparente</strong> (o imagen sobre papel blanco)
                                </span>
                                <label style={{ padding: '7px 14px', borderRadius: '8px', background: '#FAF6F0', border: '1px solid #6B3A2A', color: '#3D2314', fontSize: '0.8rem', fontWeight: 700, cursor: 'pointer' }}>
                                  📁 Cargar firma PNG
                                  <input
                                    type="file"
                                    accept="image/png,image/webp,image/jpeg"
                                    style={{ display: 'none' }}
                                    onChange={async (e) => {
                                      const f = e.target.files?.[0];
                                      if (!f) return;
                                      try {
                                        const url = await processSignatureImageFile(f, { removeWhiteBg: userFirmaCleanBg });
                                        setUserFirma(url);
                                        setUserFirmaChanged(true);
                                      } catch (err) {
                                        setFormError(err.message);
                                      }
                                      e.target.value = '';
                                    }}
                                  />
                                </label>
                              </>
                            )}
                            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.73rem', color: '#475569', cursor: 'pointer' }}>
                              <input
                                type="checkbox"
                                checked={userFirmaCleanBg}
                                onChange={e => setUserFirmaCleanBg(e.target.checked)}
                              />
                              Convertir fondo blanco a transparente automáticamente
                            </label>
                          </div>
                        </div>
                      </>
                    )}

                    {/* PDV Fields */}
                    {activeTab === 'pdvs' && (
                      <>
                        <div className="form-group">
                          <label className="form-label" htmlFor="pdv-name">Nombre del PDV</label>
                          <input
                            id="pdv-name"
                            type="text"
                            className="form-input"
                            value={pdvName}
                            onChange={(e) => setPdvName(e.target.value)}
                            required
                          />
                        </div>
                        <div className="form-group">
                          <label className="form-label" htmlFor="pdv-ciudad">Ciudad</label>
                          <select
                            id="pdv-ciudad"
                            className="form-select"
                            value={pdvCiudadId}
                            onChange={(e) => setPdvCiudadId(e.target.value)}
                            required
                          >
                            {ciudades.map(c => (
                              <option key={c.id} value={c.id}>{c.nombre}</option>
                            ))}
                          </select>
                        </div>
                        <div className="form-group">
                          <label className="form-label" htmlFor="pdv-dir">Dirección física</label>
                          <input
                            id="pdv-dir"
                            type="text"
                            className="form-input"
                            value={pdvDireccion}
                            onChange={(e) => setPdvDireccion(e.target.value)}
                          />
                        </div>
                        <div className="form-row-split">
                          <div className="form-group">
                            <label className="form-label" htmlFor="pdv-apertura">Apertura</label>
                            <input
                              id="pdv-apertura"
                              type="time"
                              className="form-input"
                              value={pdvApertura}
                              onChange={(e) => setPdvApertura(e.target.value)}
                            />
                          </div>
                          <div className="form-group">
                            <label className="form-label" htmlFor="pdv-cierre">Cierre</label>
                            <input
                              id="pdv-cierre"
                              type="time"
                              className="form-input"
                              value={pdvCierre}
                              onChange={(e) => setPdvCierre(e.target.value)}
                            />
                          </div>
                        </div>
                      </>
                    )}

                    {/* Ciudad Fields */}
                    {activeTab === 'ciudades' && (
                      <div className="form-group">
                        <label className="form-label" htmlFor="ciudad-name">Nombre de la Ciudad</label>
                        <input
                          id="ciudad-name"
                          type="text"
                          className="form-input"
                          placeholder="Ej: Barranquilla"
                          value={ciudadName}
                          onChange={(e) => setCiudadName(e.target.value)}
                          required
                        />
                      </div>
                    )}

                    {/* Area Fields */}
                    {activeTab === 'areas' && (
                      <>
                        <div className="form-group">
                          <label className="form-label" htmlFor="area-name">Nombre del Área</label>
                          <input
                            id="area-name"
                            type="text"
                            className="form-input"
                            placeholder="Ej: Sistemas"
                            value={areaName}
                            onChange={(e) => setAreaName(e.target.value)}
                            required
                          />
                        </div>
                        <div className="form-group">
                          <label className="form-label" htmlFor="area-desc">Descripción</label>
                          <textarea
                            id="area-desc"
                            className="form-textarea"
                            placeholder="Breve descripción de las funciones..."
                            value={areaDesc}
                            onChange={(e) => setAreaDesc(e.target.value)}
                          ></textarea>
                        </div>
                        <div className="form-group">
                          <label className="form-label" htmlFor="area-color">Color identificativo</label>
                          <input
                            id="area-color"
                            type="color"
                            className="form-input"
                            value={areaColor}
                            onChange={(e) => setAreaColor(e.target.value)}
                          />
                        </div>
                      </>
                    )}

                    <button type="submit" className="btn btn-primary btn-block" disabled={formLoading}>
                      {formLoading ? 'Guardando...' : 
                       (activeTab === 'usuarios' && editingUser ? 'Actualizar Usuario' : 
                        activeTab === 'pdvs' && editingPdv ? 'Actualizar Punto de Venta' : 
                        `Guardar ${activeTab.slice(0, -1)}`)}
                    </button>
                  </form>
                </div>
              </div>
            </div>
          )}

        </div>
      )}

      {/* SMTP Email Settings Form */}
      {activeTab === 'correo' && (
        <div className="card shadow-md animate-fade-in" style={{ maxWidth: '600px', margin: '0 auto' }}>
          <div className="card-header">
            <h4>📧 Servidor de Correo Saliente (SMTP)</h4>
          </div>
          <div className="card-body">
            {smtpSuccess && <div className="success-alert">{smtpSuccess}</div>}
            {smtpError && <div className="error-alert">{smtpError}</div>}

            <form onSubmit={handleSaveSmtp} className="smtp-form" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-md)' }}>
              <div className="form-group">
                <label className="form-label" htmlFor="smtp-host">Host Servidor SMTP</label>
                <input
                  id="smtp-host"
                  type="text"
                  className="form-input"
                  placeholder="Ej: smtp.gmail.com o smtp.office365.com"
                  value={smtpHost}
                  onChange={(e) => setSmtpHost(e.target.value)}
                  required
                />
              </div>

              <div className="form-row-split">
                <div className="form-group">
                  <label className="form-label" htmlFor="smtp-port">Puerto SMTP</label>
                  <input
                    id="smtp-port"
                    type="number"
                    className="form-input"
                    placeholder="Ej: 587"
                    value={smtpPort}
                    onChange={(e) => setSmtpPort(parseInt(e.target.value) || 587)}
                    required
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Cifrado</label>
                  <select className="form-select" disabled value={smtpPort === 465 ? 'ssl' : 'tls'}>
                    <option value="tls">TLS / STARTTLS (Recomendado - 587)</option>
                    <option value="ssl">SSL implícito (Puerto 465)</option>
                  </select>
                </div>
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="smtp-user">Correo Emisor (Cuenta de Envío)</label>
                <input
                  id="smtp-user"
                  type="email"
                  className="form-input"
                  placeholder="Ej: notificaciones@crepesenpunto.com"
                  value={smtpUser}
                  onChange={(e) => setSmtpUser(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="smtp-pass">Contraseña o Token de Aplicación</label>
                <input
                  id="smtp-pass"
                  type="password"
                  className="form-input"
                  placeholder="••••••••••••••••"
                  value={smtpPass}
                  onChange={(e) => setSmtpPass(e.target.value)}
                />
                <span className="text-muted italic" style={{ fontSize: '0.72rem', display: 'block', marginTop: '4px' }}>
                  Nota: Si utilizas cuentas de Outlook o Gmail con doble factor de autenticación (2FA), debes configurar una <strong>Contraseña de Aplicación</strong> y no tu contraseña personal regular.
                </span>
              </div>

              <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={smtpLoading}>
                {smtpLoading ? 'Guardando...' : 'Guardar Configuración 💾'}
              </button>
            </form>
          </div>

          {/* Tarjeta de Prueba de Envío en Vivo */}
          <div className="card" style={{ maxWidth: '650px', margin: '0 auto', width: '100%', border: '1px solid var(--border-color)', borderRadius: '12px' }}>
            <h3 style={{ borderBottom: '1px solid var(--border-color)', paddingBottom: 'var(--spacing-sm)', marginBottom: 'var(--spacing-md)', display: 'flex', alignItems: 'center', gap: '8px' }}>
              🧪 Probar Envío de Correo en Vivo
            </h3>
            <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary, #64748B)', marginBottom: '16px' }}>
              Envía un correo de verificación en tiempo real para confirmar que las credenciales SMTP funcionan y que los correos llegan correctamente a tu bandeja de entrada.
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" htmlFor="test-email-target">Enviar correo de prueba a:</label>
                <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                  <input
                    id="test-email-target"
                    type="email"
                    className="form-input"
                    placeholder="tucorreo@gmail.com"
                    value={testEmailTarget}
                    onChange={(e) => setTestEmailTarget(e.target.value)}
                    style={{ flex: '1 1 240px' }}
                  />
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={handleTestEmail}
                    disabled={testEmailLoading}
                    style={{ whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', gap: '6px' }}
                  >
                    {testEmailLoading ? 'Enviando...' : '📨 Enviar Prueba'}
                  </button>
                </div>
              </div>

              {testEmailResult && (
                <div
                  style={{
                    padding: '12px 16px',
                    borderRadius: '8px',
                    fontSize: '0.85rem',
                    lineHeight: '1.5',
                    background: testEmailResult.ok ? '#F0FDF4' : '#FEF2F2',
                    border: `1px solid ${testEmailResult.ok ? '#86EFAC' : '#FECACA'}`,
                    color: testEmailResult.ok ? '#166534' : '#991B1B'
                  }}
                >
                  <div style={{ fontWeight: '600', marginBottom: '4px' }}>
                    {testEmailResult.ok ? '✅ Correo Enviado con Éxito' : '⚠️ Aviso de Envío'}
                  </div>
                  <div>{testEmailResult.msg}</div>
                </div>
              )}
            </div>

            {/* Respaldo Seguro de Base de Datos SQLite en Caliente */}
            <div style={{ marginTop: '24px', paddingTop: '20px', borderTop: '1px solid #E5D8CC' }}>
              <h5 style={{ margin: '0 0 6px', fontSize: '0.96rem', color: '#2C1810', display: 'flex', alignItems: 'center', gap: '8px' }}>
                💾 Respaldo en Caliente de Base de Datos (SQLite)
              </h5>
              <p style={{ margin: '0 0 12px', fontSize: '0.82rem', color: '#64748B', lineHeight: 1.45 }}>
                Genera una copia íntegra (<code>.sqlite</code>) en caliente sin interrumpir a los usuarios conectados y conserva las últimas 10 copias locales en el servidor.
              </p>
              <a
                href="/api/admin/backup"
                download
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: '8px',
                  padding: '10px 18px', borderRadius: '10px', background: '#3D2314', color: '#FFFFFF',
                  fontSize: '0.84rem', fontWeight: 700, textDecoration: 'none',
                  boxShadow: '0 4px 10px rgba(61,35,20,0.18)'
                }}
              >
                📥 Descargar Respaldo Completo (.sqlite)
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Gestión de Cargos CRUD Section */}
      {activeTab === 'cargos' && (
        <div className="cargos-management-section animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* Modal / Inline Form for Create / Duplicate / Edit */}
          {showCargoForm && (
            <div className="card" style={{ border: '2px solid #8B6914', borderRadius: '14px', background: '#FFF9F0', padding: '20px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                <h4 style={{ margin: 0, color: '#4A2518', fontSize: '1.15rem' }}>
                  {cargoFormMode === 'create' && '➕ Crear Nuevo Cargo'}
                  {cargoFormMode === 'duplicate' && '📄 Duplicar Cargo Existente'}
                  {cargoFormMode === 'edit' && '✏️ Editar Cargo'}
                </h4>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowCargoForm(false)}>
                  ✕ Cerrar
                </button>
              </div>
              <form onSubmit={handleSaveCargo} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div className="form-group">
                  <label className="form-label">Nombre del Cargo *</label>
                  <input
                    type="text"
                    className="form-input"
                    value={cargoFormName}
                    onChange={(e) => setCargoFormName(e.target.value)}
                    placeholder="Ej: Supervisor Logístico, Auxiliar de Archivo..."
                    required
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Descripción o Misión del Cargo</label>
                  <textarea
                    className="form-input"
                    rows="2"
                    value={cargoFormDesc}
                    onChange={(e) => setCargoFormDesc(e.target.value)}
                    placeholder="Describe las funciones principales y alcance del cargo..."
                  />
                </div>
                {cargoFormMode === 'edit' && cargoFormId !== 1 && (
                  <div className="form-group" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <input
                      type="checkbox"
                      id="cargo-activo"
                      checked={cargoFormActivo === 1}
                      onChange={(e) => setCargoFormActivo(e.target.checked ? 1 : 0)}
                      style={{ width: '18px', height: '18px' }}
                    />
                    <label htmlFor="cargo-activo" style={{ fontWeight: 'bold', cursor: 'pointer' }}>
                      Cargo Activo en el Sistema (Visible en formularios de usuarios y registros)
                    </label>
                  </div>
                )}
                {formError && <div style={{ color: '#DC2626', fontSize: '0.9rem', fontWeight: 'bold' }}>❌ {formError}</div>}
                {formSuccess && <div style={{ color: '#16A34A', fontSize: '0.9rem', fontWeight: 'bold' }}>✅ {formSuccess}</div>}
                <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '6px' }}>
                  <button type="button" className="btn btn-secondary" onClick={() => setShowCargoForm(false)}>
                    Cancelar
                  </button>
                  <button type="submit" className="btn btn-primary" disabled={formLoading}>
                    {formLoading ? 'Guardando...' : (cargoFormMode === 'edit' ? 'Actualizar Cargo' : 'Guardar Cargo')}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Table of Cargos */}
          <div className="table-responsive card">
            <table className="table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Nombre del Cargo</th>
                  <th>Descripción</th>
                  <th style={{ textAlign: 'center' }}>Usuarios Asignados</th>
                  <th style={{ textAlign: 'center' }}>Estado</th>
                  <th style={{ textAlign: 'right' }}>Acciones de Gestión</th>
                </tr>
              </thead>
              <tbody>
                {(cargosList.length > 0 ? cargosList : roles).map((cargo) => {
                  const usersCount = cargo.total_usuarios !== undefined ? cargo.total_usuarios : users.filter(u => u.rol_id === cargo.id).length;
                  const isMaster = cargo.id === 1;
                  const isActive = cargo.activo !== 0;

                  return (
                    <tr key={cargo.id} style={{ opacity: isActive ? 1 : 0.6, background: !isActive ? '#F9FAFB' : 'inherit' }}>
                      <td><strong>#{cargo.id}</strong></td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <span style={{ fontWeight: '600', color: '#1E293B' }}>{cargo.nombre}</span>
                          {isMaster && <span style={{ background: '#FEF3C7', color: '#92400E', padding: '2px 8px', borderRadius: '12px', fontSize: '0.72rem', fontWeight: 'bold' }}>👑 Maestro</span>}
                        </div>
                      </td>
                      <td style={{ color: '#64748B', fontSize: '0.88rem' }}>{cargo.descripcion || 'Sin descripción'}</td>
                      <td style={{ textAlign: 'center' }}>
                        <span style={{ background: '#F1F5F9', color: '#334155', padding: '4px 10px', borderRadius: '14px', fontWeight: 'bold', fontSize: '0.85rem' }}>
                          👥 {usersCount}
                        </span>
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <span style={{
                          background: isActive ? '#DCFCE7' : '#FEE2E2',
                          color: isActive ? '#15803D' : '#991B1B',
                          padding: '4px 10px',
                          borderRadius: '14px',
                          fontSize: '0.78rem',
                          fontWeight: 'bold'
                        }}>
                          {isActive ? '🟢 Activo' : '🔴 Deshabilitado'}
                        </span>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            title="Ver y configurar matriz de permisos para este cargo"
                            onClick={() => {
                              setSelectedRoleForPermissions(cargo.id);
                              setActiveTab('roles');
                            }}
                            style={{ background: '#FAF5EF', color: '#6B3A2A', border: '1px solid #E2CEBA', fontWeight: 700 }}
                          >
                            🛡️ Permisos
                          </button>

                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            title="Duplicar este cargo con todos sus permisos"
                            onClick={() => handleOpenCargoForm('duplicate', cargo)}
                          >
                            📄 Duplicar
                          </button>

                          {!isMaster && (
                            <>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                title="Editar nombre o descripción"
                                onClick={() => handleOpenCargoForm('edit', cargo)}
                              >
                                ✏️ Editar
                              </button>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                title={isActive ? 'Deshabilitar cargo' : 'Eliminar cargo'}
                                onClick={() => handleDeleteCargo(cargo)}
                                style={{ color: '#DC2626' }}
                              >
                                🗑️ {isActive ? 'Desactivar' : 'Eliminar'}
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Roles & Custom Permissions Management Section */}
      {activeTab === 'roles' && (
        <div className="roles-permissions-section animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div className="card" style={{ background: 'linear-gradient(135deg, #FAF6F0 0%, #F5EDE4 100%)', border: '1px solid #E8DDD4', borderRadius: '14px', padding: '18px 22px' }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '14px' }}>
              <div style={{ fontSize: '1.8rem' }}>🛡️</div>
              <div>
                <h4 style={{ margin: '0 0 6px 0', color: '#4A2518', fontSize: '1.1rem', fontWeight: 'bold' }}>
                  Matriz de Permisos por Cargo
                </h4>
                <p style={{ margin: 0, color: '#555', fontSize: '0.9rem', lineHeight: '1.45' }}>
                  Selecciona un cargo del sistema para administrar de manera granular y flexible sus funciones. Además de los <strong>módulos predefinidos</strong> de cada cargo, puedes usar las casillas y botones para <strong>habilitar o retirar accesos a acciones específicas</strong> (subir fotos, eliminar documentos, ver reportes, etc.) sin necesidad de duplicar o programar nuevos roles.
                </p>
              </div>
            </div>
          </div>

          <div className="roles-permissions-grid" style={{ display: 'grid', gridTemplateColumns: 'minmax(260px, 320px) 1fr', gap: '24px', alignItems: 'start' }}>
            {/* Left Column: Roles Selector */}
            <div className="card" style={{ borderRadius: '14px', border: '1px solid #E8DDD4', overflow: 'hidden' }}>
              <div className="card-header" style={{ background: '#F8F4EE', padding: '14px 18px', borderBottom: '1px solid #E8DDD4' }}>
                <h5 style={{ margin: 0, color: '#4A2518', fontWeight: 'bold', fontSize: '0.95rem' }}>👥 Seleccionar Cargo</h5>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', maxHeight: '650px', overflowY: 'auto' }}>
                {roles.map((r) => {
                  const isSelected = selectedRoleForPermissions === r.id;
                  const isAdmin = r.id === 1;
                  const activeCustomCount = rolesPermisosData.customPermissions.filter(cp => cp.rol_id === r.id && cp.permitido).length;
                  return (
                    <button
                      key={r.id}
                      onClick={() => setSelectedRoleForPermissions(r.id)}
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'flex-start',
                        padding: '12px 16px',
                        background: isSelected ? '#F2ECE6' : 'transparent',
                        border: 'none',
                        borderBottom: '1px solid #F0EAE1',
                        borderLeft: isSelected ? '4px solid #6B3A2A' : '4px solid transparent',
                        cursor: 'pointer',
                        textAlign: 'left',
                        transition: 'all 0.15s ease'
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', alignItems: 'center' }}>
                        <span style={{ fontWeight: isSelected ? 'bold' : '600', color: isSelected ? '#4A2518' : '#333', fontSize: '0.92rem' }}>
                          {r.nombre}
                        </span>
                        {isAdmin ? (
                          <span style={{ fontSize: '0.68rem', background: '#FEF3C7', color: '#92400E', padding: '2px 6px', borderRadius: '10px', fontWeight: 'bold' }}>Master</span>
                        ) : activeCustomCount > 0 ? (
                          <span style={{ fontSize: '0.68rem', background: '#DCFCE7', color: '#15803D', padding: '2px 6px', borderRadius: '10px', fontWeight: 'bold' }}>
                            +{activeCustomCount} extra
                          </span>
                        ) : null}
                      </div>
                      <span style={{ fontSize: '0.78rem', color: '#777', marginTop: '2px', display: '-webkit-box', WebkitLineClamp: '1', WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                        {r.descripcion || 'Sin descripción'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Right Column: Permission Modules List */}
            <div className="card" style={{ borderRadius: '14px', border: '1px solid #E8DDD4', overflow: 'hidden' }}>
              {(() => {
                const currentRole = roles.find(r => r.id === selectedRoleForPermissions) || roles[0];
                if (!currentRole) return <div style={{ padding: '30px', textAlign: 'center', color: '#888' }}>Selecciona un rol para ver sus permisos</div>;
                const isAdmin = currentRole.id === 1;
                const defaultModules = rolesPermisosData.defaultPermissions[currentRole.id] || [];

                return (
                  <>
                    <div className="card-header" style={{ background: '#F8F4EE', padding: '16px 20px', borderBottom: '1px solid #E8DDD4', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                      <div>
                        <h4 style={{ margin: 0, color: '#4A2518', fontSize: '1.1rem', fontWeight: 'bold' }}>
                          Permisos del Rol: <span style={{ color: '#8B6914' }}>{currentRole.nombre}</span>
                        </h4>
                        <span style={{ fontSize: '0.82rem', color: '#666' }}>{currentRole.descripcion}</span>
                      </div>
                      {isAdmin && (
                        <span style={{ background: '#FEE2E2', color: '#991B1B', padding: '4px 10px', borderRadius: '12px', fontSize: '0.8rem', fontWeight: 'bold' }}>
                          👑 Acceso Total del Sistema
                        </span>
                      )}
                    </div>

                    <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
                      {rolesPermisosData.modules.map((mod) => {
                        const isDefault = defaultModules.includes(mod.key);
                        const customEntry = rolesPermisosData.customPermissions.find(cp => cp.rol_id === currentRole.id && cp.modulo === mod.key);
                        const isCustomAllowed = customEntry ? Boolean(customEntry.permitido) : null;
                        
                        // Effective permission: if custom override exists, use it. Otherwise use default.
                        const isEffectiveAllowed = isAdmin ? true : (isCustomAllowed !== null ? isCustomAllowed : isDefault);
                        const isSavingThis = savingPermissionKey === `${currentRole.id}-${mod.key}`;

                        return (
                          <div
                            key={mod.key}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              padding: '16px 18px',
                              borderRadius: '12px',
                              border: isEffectiveAllowed ? '1px solid #86EFAC' : '1px solid #E5E7EB',
                              background: isEffectiveAllowed ? (isDefault && isCustomAllowed === null ? '#F9FAFBF6' : '#F0FDF4') : '#FAFAFA',
                              transition: 'all 0.2s ease',
                              gap: '16px',
                              flexWrap: 'wrap'
                            }}
                          >
                            {/* Module Info */}
                            <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flex: '1 1 240px' }}>
                              <div style={{ fontSize: '1.6rem', background: '#FFF', width: '46px', height: '46px', borderRadius: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px solid #E8DDD4', flexShrink: 0 }}>
                                {mod.icon}
                              </div>
                              <div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                                  <span style={{ fontWeight: 'bold', color: '#333', fontSize: '0.98rem' }}>{mod.nombre}</span>
                                  {isDefault && (
                                    <span style={{ fontSize: '0.7rem', background: '#FAF5EF', color: '#6B3A2A', border: '1px solid #E2CEBA', padding: '2px 8px', borderRadius: '10px', fontWeight: '700' }}>
                                      🛡️ Predefinido
                                    </span>
                                  )}
                                  {isCustomAllowed === true && !isDefault && (
                                    <span style={{ fontSize: '0.7rem', background: '#DCFCE7', color: '#15803D', padding: '2px 8px', borderRadius: '10px', fontWeight: 'bold' }}>
                                      ➕ Concedido adicional
                                    </span>
                                  )}
                                  {isCustomAllowed === false && isDefault && (
                                    <span style={{ fontSize: '0.7rem', background: '#FEE2E2', color: '#991B1B', padding: '2px 8px', borderRadius: '10px', fontWeight: 'bold' }}>
                                      🚫 Retirado
                                    </span>
                                  )}
                                </div>
                                <span style={{ fontSize: '0.8rem', color: '#666', display: 'block', marginTop: '3px' }}>{mod.desc}</span>
                              </div>
                            </div>

                            {/* Audit & Switch Actions */}
                            <div style={{ display: 'flex', alignItems: 'center', gap: '18px', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                              {/* Audit info */}
                              <div style={{ textAlign: 'right', fontSize: '0.75rem', color: '#777', minWidth: '160px' }}>
                                {customEntry ? (
                                  <>
                                    <div style={{ color: '#4A2518', fontWeight: '600' }}>👤 {customEntry.otorgado_por}</div>
                                    <div>🕒 {new Date(customEntry.updated_at).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' })}</div>
                                  </>
                                ) : isDefault ? (
                                  <span style={{ fontStyle: 'italic' }}>Nativo del cargo</span>
                                ) : (
                                  <span style={{ color: '#AAA' }}>Sin acceso</span>
                                )}
                              </div>

                              {/* Toggle Switch / Checkbox */}
                              {!isAdmin ? (
                                <label style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: isSavingThis ? 'not-allowed' : 'pointer', userSelect: 'none' }}>
                                  <div style={{ position: 'relative', width: '48px', height: '26px' }}>
                                    <input
                                      type="checkbox"
                                      checked={isEffectiveAllowed}
                                      disabled={isSavingThis}
                                      onChange={(e) => handleToggleCustomPermission(currentRole.id, mod.key, e.target.checked)}
                                      style={{ opacity: 0, width: 0, height: 0, position: 'absolute' }}
                                    />
                                    <div style={{
                                      position: 'absolute',
                                      top: 0, left: 0, right: 0, bottom: 0,
                                      background: isEffectiveAllowed ? '#15803D' : '#D1D5DB',
                                      borderRadius: '26px',
                                      transition: 'background 0.2s ease'
                                    }}>
                                      <div style={{
                                        position: 'absolute',
                                        top: '3px',
                                        left: isEffectiveAllowed ? '25px' : '3px',
                                        width: '20px',
                                        height: '20px',
                                        background: '#FFF',
                                        borderRadius: '50%',
                                        boxShadow: '0 1px 3px rgba(0,0,0,0.3)',
                                        transition: 'left 0.2s ease'
                                      }} />
                                    </div>
                                  </div>
                                  <span style={{ fontSize: '0.85rem', fontWeight: 'bold', color: isEffectiveAllowed ? '#15803D' : '#6B7280', minWidth: '76px' }}>
                                    {isSavingThis ? '⏳...' : (isEffectiveAllowed ? 'Habilitado' : 'Desactivado')}
                                  </span>
                                </label>
                              ) : (
                                <span style={{ fontSize: '0.82rem', color: '#92400E', fontWeight: 'bold', background: '#FEF3C7', padding: '4px 12px', borderRadius: '8px' }}>
                                  Siempre activo
                                </span>
                              )}
                            </div>

                            {/* Granular Action Checkboxes List */}
                            {isEffectiveAllowed && rolesPermisosData.granularActions && rolesPermisosData.granularActions[mod.key] && (
                              <div style={{ width: '100%', marginTop: '12px', paddingTop: '12px', borderTop: '1px dashed #CBD5E1', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                <div style={{ fontSize: '0.82rem', fontWeight: 'bold', color: '#4A2518', display: 'flex', alignItems: 'center', gap: '6px' }}>
                                  <span>🔧 Permisos Granulares de Acción ({mod.nombre}):</span>
                                  {isAdmin && <span style={{ fontSize: '0.72rem', color: '#64748B', fontWeight: 'normal' }}>(El Administrador maestro tiene acceso total por defecto)</span>}
                                </div>
                                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: '8px', background: '#FFF', padding: '12px', borderRadius: '8px', border: '1px solid #E2E8F0' }}>
                                  {rolesPermisosData.granularActions[mod.key].map(action => {
                                    const actionKey = `${mod.key}.${action.key}`;
                                    const customActionEntry = rolesPermisosData.customPermissions.find(cp => cp.rol_id === currentRole.id && cp.modulo === actionKey);
                                    const isDefaultActionAllowed = checkDefaultActionPermission(currentRole.id, mod.key, action.key);
                                    const isActionAllowed = isAdmin ? true : (customActionEntry !== undefined ? Boolean(customActionEntry.permitido) : isDefaultActionAllowed);

                                    return (
                                      <label key={action.key} style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem', color: isActionAllowed ? '#1E293B' : '#94A3B8', cursor: isAdmin ? 'default' : 'pointer' }}>
                                        <input
                                          type="checkbox"
                                          checked={isActionAllowed}
                                          disabled={isAdmin || savingPermissionKey === `${currentRole.id}-${actionKey}`}
                                          onChange={(e) => handleToggleCustomPermission(currentRole.id, actionKey, e.target.checked)}
                                          style={{ accentColor: '#16A34A', width: '15px', height: '15px', cursor: isAdmin ? 'default' : 'pointer' }}
                                        />
                                        <span style={{ textDecoration: !isActionAllowed && !isAdmin ? 'line-through' : 'none', fontWeight: isActionAllowed ? '600' : 'normal' }}>
                                          {action.label}
                                        </span>
                                      </label>
                                    );
                                  })}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      <style jsx>{`
        .admin-page-container {
          display: flex;
          flex-direction: column;
          gap: 16px;
        }

        .admin-section-banner {
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 14px;
          padding: 16px 22px;
          background: linear-gradient(135deg, #FDF8F3 0%, #FAF3EB 100%);
          border: 1px solid #E8DDD4;
          border-left: 4px solid #6B3A2A;
          border-radius: 14px;
          box-shadow: 0 2px 10px rgba(61, 31, 20, 0.04);
        }

        .admin-section-banner-text {
          display: flex;
          flex-direction: column;
          gap: 3px;
          min-width: 0;
          flex: 1;
        }

        .admin-section-title-row {
          display: flex;
          align-items: center;
          gap: 10px;
          flex-wrap: wrap;
        }

        .admin-section-title {
          margin: 0;
          font-size: 1.25rem;
          font-weight: 800;
          color: #2C1810;
          font-family: var(--font-display);
        }

        .admin-section-count-pill {
          display: inline-flex;
          align-items: center;
          padding: 3px 11px;
          border-radius: 999px;
          background: #F3E6D8;
          color: #6B3A2A;
          border: 1px solid #E2CEBA;
          font-size: 0.74rem;
          font-weight: 800;
        }

        .admin-section-subtitle {
          margin: 0;
          font-size: 0.84rem;
          color: #6B5B52;
          line-height: 1.4;
        }

        .admin-primary-add-btn {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          padding: 10px 18px;
          border-radius: 10px;
          background: #6B3A2A;
          color: #FDF8F3;
          border: 1px solid #4A2518;
          font-size: 0.86rem;
          font-weight: 700;
          cursor: pointer;
          box-shadow: 0 3px 10px rgba(61, 31, 20, 0.18);
          transition: all 0.18s ease;
          white-space: nowrap;
        }

        .admin-primary-add-btn:hover {
          background: #3D1F14;
          transform: translateY(-1px);
        }

        .admin-pagination-bar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 12px;
          padding: 14px 20px;
          background: #FDF8F3;
          border-top: 1px solid #E8DDD4;
        }

        .admin-pagination-info {
          font-size: 0.8rem;
          color: #6B5B52;
        }

        .admin-pagination-controls {
          display: flex;
          align-items: center;
          gap: 10px;
        }

        .admin-page-btn {
          padding: 6px 14px;
          border-radius: 8px;
          border: 1px solid #D9C8B8;
          background: #FFFFFF;
          color: #3D1F14;
          font-size: 0.78rem;
          font-weight: 700;
          cursor: pointer;
          transition: all 0.15s ease;
        }

        .admin-page-btn:hover:not(:disabled) {
          background: #6B3A2A;
          color: #FDF8F3;
          border-color: #6B3A2A;
        }

        .admin-page-btn:disabled {
          opacity: 0.45;
          cursor: not-allowed;
        }

        .admin-page-indicator {
          font-size: 0.8rem;
          color: #4A2518;
        }

        /* Search input wrapper and custom styles */
        .search-input-wrapper {
          position: relative;
          display: flex;
          align-items: center;
          width: 100%;
        }

        .search-input-styled {
          padding-left: 38px !important;
          padding-right: 38px !important;
          height: 40px;
          font-size: 0.85rem !important;
          border-radius: var(--radius-md);
          border: 1.5px solid var(--color-border);
          background-color: var(--color-bg-card);
          width: 100%;
          outline: none;
          transition: border-color var(--transition-fast);
        }

        .search-input-styled:focus {
          border-color: var(--color-primary);
        }

        .search-icon-left {
          position: absolute;
          left: 12px;
          display: flex;
          align-items: center;
          pointer-events: none;
        }

        .search-chevron-right {
          position: absolute;
          right: 12px;
          display: flex;
          align-items: center;
          pointer-events: none;
        }

        /* View toggles */
        .desktop-only-table {
          display: block;
        }

        .mobile-only-cards {
          display: none;
        }

        .desktop-role-filter {
          display: flex;
        }

        .mobile-role-filter {
          display: none;
        }

        @media (max-width: 767px) {
          .desktop-only-table {
            display: none !important;
          }
          .mobile-only-cards {
            display: grid;
            gap: var(--spacing-sm);
          }
          .desktop-role-filter {
            display: none !important;
          }
          .mobile-role-filter {
            display: block;
          }
          .tabs-header {
            padding: 4px;
            border-radius: var(--radius-lg);
          }
          .tab-btn {
            padding: 8px 12px;
            font-size: 0.75rem;
          }
        }

        .admin-actions-row {
          display: flex;
          justify-content: space-between;
          align-items: center;
        }

        .admin-actions-row h3 {
          color: var(--color-primary-dark);
          font-family: var(--font-display);
        }

        .admin-layout-grid {
          display: grid;
          grid-template-columns: 1fr;
          gap: var(--spacing-lg);
          align-items: start;
        }

        @media (min-width: 992px) {
          .admin-layout-grid {
            grid-template-columns: ${showAddForm ? '1.1fr 0.9fr' : '1fr'};
          }
        }

        .admin-table {
          width: 100%;
          border-collapse: collapse;
          text-align: left;
          font-size: 0.85rem;
        }

        .admin-table th,
        .admin-table td {
          padding: 12px var(--spacing-md);
          border-bottom: 1px solid var(--color-border-light);
        }

        .admin-table th {
          background-color: var(--color-bg-secondary);
          color: var(--color-text-secondary);
          font-weight: 600;
        }

        .row-inactive {
          background-color: var(--color-bg-secondary);
          opacity: 0.6;
        }

        .admin-role-badge {
          background-color: var(--color-bg-secondary);
          color: var(--color-primary-dark);
          padding: 2px 8px;
          border-radius: var(--radius-sm);
          font-size: 0.75rem;
          font-weight: 600;
        }

        .status-dot-pill {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          font-size: 0.75rem;
          font-weight: 600;
        }

        .status-dot-pill.active { color: var(--color-success); }
        .status-dot-pill.inactive { color: var(--color-error); }

        .color-strip-badge {
          display: inline-block;
          padding: 2px 8px;
          border-radius: var(--radius-sm);
          font-size: 0.75rem;
          font-weight: 700;
          color: white;
          text-shadow: 0 1px 2px rgba(0,0,0,0.5);
        }

        .table-responsive {
          overflow: visible;
        }

        .px-0 { padding-left: 0 !important; padding-right: 0 !important; }
        .py-0 { padding-top: 0 !important; padding-bottom: 0 !important; }
        .font-semibold { font-weight: 600; }

        /* Form styling */
        .admin-create-form {
          display: flex;
          flex-direction: column;
          gap: var(--spacing-sm);
        }

        .form-row-split {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: var(--spacing-sm);
        }

        .error-alert {
          background-color: var(--color-red-bg);
          color: #991B1B;
          padding: var(--spacing-sm);
          border-radius: var(--radius-sm);
          font-size: 0.8rem;
          margin-bottom: var(--spacing-sm);
          border: 1px solid rgba(239, 68, 68, 0.2);
        }

        .success-alert {
          background-color: var(--color-green-bg);
          color: #166534;
          padding: var(--spacing-sm);
          border-radius: var(--radius-sm);
          font-size: 0.8rem;
          margin-bottom: var(--spacing-sm);
          border: 1px solid rgba(34, 197, 94, 0.2);
        }

        @media (max-width: 767px) {
          .desktop-only-table {
            display: none !important;
          }
          .mobile-only-cards {
            display: grid;
            gap: var(--spacing-sm);
          }
          .desktop-role-filter {
            display: none !important;
          }
          .mobile-role-filter {
            display: block;
          }
          .tabs-header {
            overflow-x: auto;
            -webkit-overflow-scrolling: touch;
            scrollbar-width: none;
            -ms-overflow-style: none;
            gap: 2px;
          }

          .tabs-header::-webkit-scrollbar {
            display: none;
          }

          .tab-btn {
            padding: 8px 10px;
            font-size: 0.72rem;
          }

          .admin-actions-row {
            flex-direction: column;
            gap: var(--spacing-sm);
            align-items: flex-start;
          }

          .admin-actions-row h3 {
            font-size: 1rem;
          }

          .admin-table {
            font-size: 0.72rem;
            min-width: 600px;
          }

          .admin-table th,
          .admin-table td {
            padding: 8px;
          }

          .admin-role-badge {
            font-size: 0.65rem;
            padding: 1px 6px;
          }

          .status-dot-pill {
            font-size: 0.65rem;
          }

          .admin-layout-grid {
            grid-template-columns: 1fr !important;
          }

          .form-row-split {
            grid-template-columns: 1fr;
          }

          /* ===== RESPONSIVE ROLES Y PERMISOS (CELULAR) ===== */
          /* Convierte la cuadrícula de 2 columnas en apilada */
          .roles-permissions-section > div[style*="grid-template-columns"],
          .roles-permissions-section [style*="grid-template-columns"] {
            grid-template-columns: 1fr !important;
          }

          /* Lista de cargos: scroll horizontal -> lista vertical compacta */
          .roles-permissions-section [style*="maxHeight: '650px'"],
          .roles-permissions-section [style*="max-height"] {
            max-height: 200px !important;
          }

          /* Botones de cargo: más compactos en celular */
          .roles-permissions-section button[style*="flexDirection: 'column'"] {
            padding: 10px 12px !important;
          }

          /* Área de táctil mínima 44px para toggles y checkboxes */
          .roles-permissions-section input[type="checkbox"],
          .roles-permissions-section button[style*="borderRadius: '50%'"] {
            min-width: 40px !important;
            min-height: 40px !important;
          }

          /* Header de la sección de permisos: apilar en celular */
          .roles-permissions-section [style*="display: 'flex'"][style*="justifyContent: 'space-between'"] {
            flex-direction: column !important;
            gap: 10px !important;
          }

          /* Fila de acciones granulares: envolver en celular */
          .roles-permissions-section [style*="flexWrap: 'wrap'"] {
            gap: 6px !important;
          }
        }

        @media (max-width: 479px) {
          .tab-btn {
            padding: 6px 8px;
            font-size: 0.68rem;
          }
        }
      `}</style>

      {/* Custom Confirm Modal */}
      {confirmModal.isOpen && (
        <div style={{
          position: 'fixed',
          inset: 0,
          backgroundColor: 'rgba(44, 24, 16, 0.45)',
          backdropFilter: 'blur(8px)',
          WebkitBackdropFilter: 'blur(8px)',
          zIndex: 99999,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 'var(--spacing-md)'
        }}>
          <div className="card animate-fade-in" style={{
            width: '100%',
            maxWidth: '400px',
            backgroundColor: 'var(--color-bg-card)',
            borderRadius: 'var(--radius-xl)',
            boxShadow: 'var(--shadow-xl)',
            overflow: 'hidden'
          }}>
            <div className="card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: 'var(--spacing-md) var(--spacing-lg)' }}>
              <h3 style={{ fontSize: '1.1rem', margin: 0, color: 'var(--color-primary-dark)' }}>{confirmModal.title || '¿Estás seguro?'}</h3>
              <button 
                type="button"
                onClick={() => setConfirmModal(prev => ({ ...prev, isOpen: false }))}
                style={{ background: 'none', border: 'none', fontSize: '1.5rem', color: 'var(--color-text-muted)', cursor: 'pointer' }}
              >×</button>
            </div>
            <div className="card-body" style={{ padding: 'var(--spacing-lg)' }}>
              <p style={{ fontSize: '0.875rem', color: 'var(--color-text-secondary)', margin: '0 0 var(--spacing-lg) 0', lineHeight: '1.5' }}>
                {confirmModal.message}
              </p>
              <div style={{ display: 'flex', gap: 'var(--spacing-sm)', justifyContent: 'flex-end' }}>
                <button 
                  type="button" 
                  className="btn btn-secondary btn-sm"
                  onClick={() => setConfirmModal(prev => ({ ...prev, isOpen: false }))}
                >
                  Cancelar
                </button>
                <button 
                  type="button" 
                  className="btn btn-danger btn-sm"
                  onClick={confirmModal.onConfirm}
                >
                  Aceptar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Custom Alert Modal */}
      {alertModal.isOpen && (
        <div style={{
          position: 'fixed',
          inset: 0,
          backgroundColor: 'rgba(44, 24, 16, 0.45)',
          backdropFilter: 'blur(8px)',
          WebkitBackdropFilter: 'blur(8px)',
          zIndex: 99999,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 'var(--spacing-md)'
        }}>
          <div className="card animate-fade-in" style={{
            width: '100%',
            maxWidth: '400px',
            backgroundColor: 'var(--color-bg-card)',
            borderRadius: 'var(--radius-xl)',
            boxShadow: 'var(--shadow-xl)',
            overflow: 'hidden'
          }}>
            <div className="card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: 'var(--spacing-md) var(--spacing-lg)' }}>
              <h3 style={{ fontSize: '1.1rem', margin: 0, color: 'var(--color-primary-dark)' }}>{alertModal.title || 'Aviso'}</h3>
              <button 
                type="button"
                onClick={() => setAlertModal(prev => ({ ...prev, isOpen: false }))}
                style={{ background: 'none', border: 'none', fontSize: '1.5rem', color: 'var(--color-text-muted)', cursor: 'pointer' }}
              >×</button>
            </div>
            <div className="card-body" style={{ padding: 'var(--spacing-lg)' }}>
              <p style={{ fontSize: '0.875rem', color: 'var(--color-text-secondary)', margin: '0 0 var(--spacing-lg) 0', lineHeight: '1.5' }}>
                {alertModal.type === 'error' && '❌ '}
                {alertModal.type === 'success' && '✅ '}
                {alertModal.message}
              </p>
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button 
                  type="button" 
                  className="btn btn-primary btn-sm"
                  onClick={() => setAlertModal(prev => ({ ...prev, isOpen: false }))}
                >
                  Aceptar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function AdminPage() {
  return (
    <Suspense fallback={<div style={{ padding: 'var(--spacing-xl)', color: 'var(--color-primary-dark)', fontWeight: '600' }}>Cargando administrador...</div>}>
      <AdminContent />
    </Suspense>
  );
}
