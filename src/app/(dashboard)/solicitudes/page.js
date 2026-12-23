'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { checkClientPermission } from '@/lib/permissions-config';

export default function SolicitudesRedirectPage() {
  const router = useRouter();

  useEffect(() => {
    try {
      const u = JSON.parse(localStorage.getItem('user') || 'null');
      const rolInt = parseInt(u?.rol_id || 0);
      if (rolInt === 4 || rolInt === 12) {
        router.replace('/mantenimiento');
      } else if (u && checkClientPermission(u, 'sistemas')) {
        router.replace('/sistemas');
      } else if (u && checkClientPermission(u, 'mantenimiento')) {
        router.replace('/mantenimiento');
      } else {
        router.replace('/dashboard');
      }
    } catch {
      router.replace('/sistemas');
    }
  }, [router]);

  return (
    <div style={{ padding: '48px 20px', textAlign: 'center', color: '#3D2114', fontWeight: 700 }}>
      Redirigiendo al módulo unificado de Tickets...
    </div>
  );
}
