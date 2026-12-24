const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const DB_PATH = path.join(process.cwd(), 'database', 'crepes.db');
const SCHEMA_PATH = path.join(process.cwd(), 'database', 'schema.sql');
const SEED_PATH = path.join(process.cwd(), 'database', 'seed.sql');

let db;

function getDb() {
  if (!db) {
    const dbDir = path.dirname(DB_PATH);
    if (!fs.existsSync(dbDir)) {
      fs.mkdirSync(dbDir, { recursive: true });
    }

    const isNew = !fs.existsSync(DB_PATH);
    db = new Database(DB_PATH);
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');
    db.pragma('secure_delete = ON'); // Sobreescribe los datos borrados con ceros
    db.pragma('trusted_schema = OFF'); // Evita ejecución de funciones en esquemas no confiables

    db.exec(`
      CREATE TABLE IF NOT EXISTS roles_permisos_adicionales (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        rol_id INTEGER NOT NULL,
        modulo TEXT NOT NULL,
        permitido INTEGER NOT NULL DEFAULT 1,
        otorgado_por TEXT,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(rol_id, modulo),
        FOREIGN KEY (rol_id) REFERENCES roles(id)
      )
    `);

    if (isNew) {
      console.log('🗄️ Inicializando base de datos...');
      const schema = fs.readFileSync(SCHEMA_PATH, 'utf-8');
      db.exec(schema);

      const bcrypt = require('bcryptjs');
      const seed = fs.readFileSync(SEED_PATH, 'utf-8');
      db.exec(seed);

      // Actualizar passwords con hash real
      const defaultPassword = bcrypt.hashSync('admin123', 10);
      db.prepare('UPDATE users SET password_hash = ?').run(defaultPassword);
      
      console.log('✅ Base de datos creada exitosamente');
      console.log('👤 Usuario: admin@crepesenpunto.com');
      console.log('🔑 Contraseña: admin123');
    }

    // Migraciones automáticas seguras (si la columna ya existe, SQLite ignorará o capturamos el error)
    try { db.exec('ALTER TABLE users ADD COLUMN deleted INTEGER DEFAULT 0'); } catch (e) {}
    try { db.exec('ALTER TABLE users ADD COLUMN debe_cambiar_password INTEGER DEFAULT 0'); } catch (e) {}
    try { db.exec('ALTER TABLE users ADD COLUMN firma TEXT'); } catch (e) {}
    try { db.exec("UPDATE users SET email = email || '_deleted_' || id WHERE deleted = 1 AND email NOT LIKE '%_deleted_%'"); } catch (e) {}
    try { db.exec('ALTER TABLE visitas ADD COLUMN version_checklist INTEGER DEFAULT 1'); } catch (e) {}
    try { db.exec('ALTER TABLE visitas ADD COLUMN campos_personalizados TEXT'); } catch (e) {}
    try { db.exec('ALTER TABLE visitas ADD COLUMN historial_versiones TEXT DEFAULT "[]"'); } catch (e) {}
    try { db.exec('ALTER TABLE plantillas ADD COLUMN descripcion TEXT'); } catch (e) {}
    try { db.exec('ALTER TABLE plantillas ADD COLUMN historial_versiones TEXT DEFAULT "[]"'); } catch (e) {}
    try { db.exec('ALTER TABLE mantenimientos ADD COLUMN firma_tecnico TEXT'); } catch (e) {}
    try { db.exec('ALTER TABLE mantenimientos ADD COLUMN firma_solicitante TEXT'); } catch (e) {}
    try { db.exec('ALTER TABLE mantenimientos ADD COLUMN checklist_tareas TEXT'); } catch (e) {}
    try { db.exec('ALTER TABLE mantenimientos ADD COLUMN firma_jefe TEXT'); } catch (e) {}
    try { db.exec('ALTER TABLE mantenimientos ADD COLUMN observaciones_aprobacion TEXT'); } catch (e) {}
    try { db.exec('ALTER TABLE mantenimientos ADD COLUMN fecha_aprobacion DATETIME'); } catch (e) {}
    try { db.exec('ALTER TABLE mantenimientos ADD COLUMN pdv_id INTEGER'); } catch (e) {}
    try { db.exec('ALTER TABLE mantenimientos ADD COLUMN categoria_id INTEGER'); } catch (e) {}
    try { db.exec("ALTER TABLE mantenimientos ADD COLUMN origen TEXT DEFAULT 'admin'"); } catch (e) {}
    try { db.exec('ALTER TABLE mantenimientos ADD COLUMN tipo_problema TEXT'); } catch (e) {}
    try { db.exec('ALTER TABLE mantenimientos ADD COLUMN fecha_actualizacion DATETIME'); } catch (e) {}
    try { db.exec('CREATE INDEX IF NOT EXISTS idx_mant_origen ON mantenimientos(origen)'); } catch (e) {}
    try { db.exec('ALTER TABLE solicitudes_visita ADD COLUMN mantenimiento_id TEXT'); } catch (e) {}
    try { db.exec('ALTER TABLE archivos_repositorio ADD COLUMN tipo_documento TEXT'); } catch (e) {}
    try { db.exec("UPDATE users SET nombre = TRIM(REPLACE(nombre, '|', '')) WHERE nombre LIKE '%|%'"); } catch (e) {}
    try { db.exec("UPDATE audit_logs SET usuario = TRIM(REPLACE(usuario, '|', '')) WHERE usuario LIKE '%|%'"); } catch (e) {}

    // ── Bitácora de auditoría: esquema ampliado ──
    try {
      db.exec(`
        CREATE TABLE IF NOT EXISTS audit_logs (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          usuario TEXT NOT NULL,
          rol TEXT NOT NULL,
          accion TEXT NOT NULL,
          modulo TEXT NOT NULL,
          descripcion TEXT NOT NULL,
          registro_afectado TEXT,
          ip TEXT,
          dispositivo TEXT,
          fecha DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `);
      try { db.exec("ALTER TABLE audit_logs ADD COLUMN severidad TEXT DEFAULT 'info'"); } catch (e) {}
      try { db.exec('ALTER TABLE audit_logs ADD COLUMN datos_antes TEXT'); } catch (e) {}
      try { db.exec('ALTER TABLE audit_logs ADD COLUMN datos_despues TEXT'); } catch (e) {}
      try { db.exec('ALTER TABLE audit_logs ADD COLUMN usuario_id INTEGER'); } catch (e) {}
      db.exec(`
        CREATE INDEX IF NOT EXISTS idx_audit_fecha ON audit_logs(fecha);
        CREATE INDEX IF NOT EXISTS idx_audit_usuario ON audit_logs(usuario);
        CREATE INDEX IF NOT EXISTS idx_audit_modulo ON audit_logs(modulo);
        CREATE INDEX IF NOT EXISTS idx_audit_accion ON audit_logs(accion);
        CREATE INDEX IF NOT EXISTS idx_audit_severidad ON audit_logs(severidad);
        CREATE INDEX IF NOT EXISTS idx_audit_registro ON audit_logs(registro_afectado);
        CREATE TABLE IF NOT EXISTS audit_logs_archive (
          id INTEGER PRIMARY KEY,
          usuario TEXT, rol TEXT, accion TEXT, modulo TEXT, descripcion TEXT,
          registro_afectado TEXT, ip TEXT, dispositivo TEXT, fecha DATETIME,
          severidad TEXT, datos_antes TEXT, datos_despues TEXT, usuario_id INTEGER,
          archivado_en DATETIME DEFAULT (datetime('now', 'localtime'))
        );
      `);
      // Backfill de severidad para registros antiguos (una sola vez: los que quedaron en NULL)
      db.exec(`
        UPDATE audit_logs SET severidad = CASE
          WHEN lower(accion) LIKE '%eliminar%' OR lower(accion) LIKE '%delete%' OR lower(accion) LIKE '%fallido%' THEN 'critico'
          WHEN lower(accion) LIKE '%rechaz%' OR lower(accion) LIKE '%exportar%' OR lower(accion) LIKE '%update user%' OR lower(accion) LIKE '%permis%' THEN 'advertencia'
          ELSE 'info' END
        WHERE severidad IS NULL
      `);
    } catch (e) { console.error('[AUDIT MIGRATION]', e.message); }

    // ── Tablas de seguridad ──

    // Rate limiting persistente para login
    try {
      db.exec(`
        CREATE TABLE IF NOT EXISTS login_attempts (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          ip TEXT NOT NULL,
          email TEXT,
          success INTEGER DEFAULT 0,
          created_at DATETIME DEFAULT (datetime('now', 'localtime'))
        )
      `);
      // Índice para consultas rápidas por IP
      db.exec('CREATE INDEX IF NOT EXISTS idx_login_attempts_ip ON login_attempts(ip, created_at)');
    } catch (e) {}

    // Tokens revocados (para invalidar sesiones en logout)
    try {
      db.exec(`
        CREATE TABLE IF NOT EXISTS revoked_tokens (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          token_hash TEXT NOT NULL UNIQUE,
          user_id INTEGER,
          revoked_at DATETIME DEFAULT (datetime('now', 'localtime')),
          expires_at DATETIME NOT NULL
        )
      `);
      db.exec('CREATE INDEX IF NOT EXISTS idx_revoked_tokens_hash ON revoked_tokens(token_hash)');
      // Limpiar tokens expirados automáticamente (no tiene sentido guardarlos después de que expiran)
      db.exec("DELETE FROM revoked_tokens WHERE expires_at < datetime('now', 'localtime')");
    } catch (e) {}

    // Tabla de calificaciones BPM (Matriz de frecuencia de verificación)
    try {
      db.exec(`
        CREATE TABLE IF NOT EXISTS bpm_calificaciones (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          area TEXT NOT NULL,
          row_number INTEGER NOT NULL,
          semana_numero INTEGER NOT NULL,
          valor INTEGER NOT NULL CHECK(valor BETWEEN 1 AND 5),
          user_id INTEGER NOT NULL,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          UNIQUE(area, row_number, semana_numero),
          FOREIGN KEY (user_id) REFERENCES users(id)
        )
      `);
    } catch (e) {}

    // Tabla de Actas de Entrega de Equipos
    try {
      db.exec(`
        CREATE TABLE IF NOT EXISTS actas_entrega (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          fecha TEXT NOT NULL,
          quien_recibe TEXT NOT NULL,
          cedula_recibe TEXT NOT NULL,
          cargo TEXT,
          area TEXT,
          ciudad TEXT,
          tipo_ubicacion TEXT DEFAULT 'pdv',
          equipos TEXT NOT NULL,
          observaciones TEXT,
          estado TEXT DEFAULT 'pendiente',
          creado_por INTEGER,
          nombre_entrega TEXT,
          cedula_entrega TEXT,
          firma_entrega TEXT,
          firma_recibe TEXT,
          fecha_firma TEXT,
          firmado_por INTEGER,
          created_at TEXT DEFAULT (datetime('now', 'localtime')),
          updated_at TEXT DEFAULT (datetime('now', 'localtime')),
          FOREIGN KEY (creado_por) REFERENCES users(id),
          FOREIGN KEY (firmado_por) REFERENCES users(id)
        )
      `);
    } catch (e) {}

    // Migración para columnas de firma remota en actas_entrega
    for (const colDef of [
      'remote_token TEXT',
      'remote_url TEXT',
      'remote_status TEXT',
      'remote_sent_at TEXT',
      'remote_expires_at TEXT',
      'remote_entrega_token TEXT',
      'remote_entrega_url TEXT',
      'remote_entrega_status TEXT',
      'remote_entrega_sent_at TEXT',
      'remote_entrega_expires_at TEXT',
    ]) {
      try { db.exec(`ALTER TABLE actas_entrega ADD COLUMN ${colDef}`); } catch (e) {}
    }

    // Migración para separar Techos, Paredes y Pisos en plantillas existentes
    try {
      const plantillas = db.prepare("SELECT id, campos FROM plantillas WHERE campos LIKE '%techos, paredes%'").all();
      for (const p of plantillas) {
        if (p.campos) {
          let camposObj = JSON.parse(p.campos);
          let modificado = false;
          if (Array.isArray(camposObj)) {
            camposObj.forEach(c => {
              if (c && Array.isArray(c.secciones)) {
                c.secciones.forEach(sec => {
                  if (sec && Array.isArray(sec.filas)) {
                    const newFilas = [];
                    sec.filas.forEach(fila => {
                      if (typeof fila === 'string' && fila.includes('techos, paredes están libres de humedades')) {
                        newFilas.push('Los techos están libres de humedades, limpios y en buen estado.');
                        newFilas.push('Las paredes están completamente lisas, limpias y libres de humedades.');
                        newFilas.push('Los pisos están limpios, escurridos y en buen estado.');
                        modificado = true;
                      } else {
                        newFilas.push(fila);
                      }
                    });
                    sec.filas = newFilas;
                  }
                });
              }
            });
          }
          if (modificado) {
            db.prepare('UPDATE plantillas SET campos = ? WHERE id = ?').run(JSON.stringify(camposObj), p.id);
          }
        }
      }
    } catch (e) {
      console.error('Error migrando plantillas:', e);
    }

    // ── Índices de rendimiento para Mantenimiento ──────────────────
    try {
      db.exec(`
        CREATE INDEX IF NOT EXISTS idx_mant_estado ON mantenimientos(estado);
        CREATE INDEX IF NOT EXISTS idx_mant_tecnico ON mantenimientos(tecnico_id);
        CREATE INDEX IF NOT EXISTS idx_mant_fecha_reg ON mantenimientos(fecha_registro DESC);
        CREATE INDEX IF NOT EXISTS idx_mant_fecha_prog ON mantenimientos(fecha_programada);
        CREATE INDEX IF NOT EXISTS idx_mant_equipo ON mantenimientos(equipo_id);
        CREATE INDEX IF NOT EXISTS idx_mant_prefijo ON mantenimientos(prefijo);
        CREATE INDEX IF NOT EXISTS idx_mant_user_reg ON mantenimientos(user_id_registro);
        CREATE INDEX IF NOT EXISTS idx_mant_prioridad ON mantenimientos(prioridad);
        CREATE INDEX IF NOT EXISTS idx_mant_tipo ON mantenimientos(tipo_mantenimiento);
        CREATE INDEX IF NOT EXISTS idx_mant_area_reg ON mantenimientos(area_registro);
        CREATE INDEX IF NOT EXISTS idx_hist_mant_id ON historial_mantenimientos(mantenimiento_id);
        CREATE INDEX IF NOT EXISTS idx_hist_mant_fecha ON historial_mantenimientos(created_at);
      `);
      console.log('✅ Índices de mantenimiento creados/verificados');
    } catch (e) {
      console.error('Error creando índices de mantenimiento:', e);
    }

    // ── Tabla de Plantillas de Checklist para Mantenimiento ─────────
    try {
      db.exec(`
        CREATE TABLE IF NOT EXISTS checklist_plantillas (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          nombre TEXT NOT NULL,
          area_registro TEXT NOT NULL,
          tipo_mantenimiento TEXT NOT NULL,
          equipo_id TEXT,
          items TEXT NOT NULL,
          created_by INTEGER,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (created_by) REFERENCES users(id)
        )
      `);
      db.exec('CREATE INDEX IF NOT EXISTS idx_checklist_tpl_area_tipo ON checklist_plantillas(area_registro, tipo_mantenimiento)');
      console.log('✅ Tabla checklist_plantillas creada/verificada');
    } catch (e) {
      console.error('Error creando tabla checklist_plantillas:', e);
    }

    // ── Tabla de Notificaciones Enviadas (para evitar duplicados) ───
    try {
      db.exec(`
        CREATE TABLE IF NOT EXISTS notificaciones_enviadas (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          mantenimiento_id TEXT NOT NULL,
          tipo TEXT NOT NULL,
          destinatario_id INTEGER NOT NULL,
          enviado_en DATETIME DEFAULT CURRENT_TIMESTAMP,
          UNIQUE(mantenimiento_id, tipo, destinatario_id)
        )
      `);
      console.log('✅ Tabla notificaciones_enviadas creada/verificada');
    } catch (e) {
      console.error('Error creando tabla notificaciones_enviadas:', e);
    }

    // ── Tabla de Órdenes de Compra (Formato CP-F-CWB-01 - Administración) ───
    try {
      db.exec(`
        CREATE TABLE IF NOT EXISTS ordenes_compra (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          numero_oc TEXT NOT NULL,
          codigo_formato TEXT DEFAULT 'CP-F-CWB-01',
          fecha_formato TEXT DEFAULT '07-Dic-23',
          version_formato TEXT DEFAULT '01',
          proveedor_nombre TEXT NOT NULL,
          proveedor_nit TEXT,
          proveedor_direccion TEXT,
          proveedor_telefono TEXT,
          fecha_pedido TEXT NOT NULL,
          fecha_entrega TEXT,
          lugar_entrega TEXT,
          cotizacion_no TEXT,
          forma_pago TEXT,
          moneda TEXT DEFAULT 'Pesos',
          items TEXT NOT NULL,
          anexos TEXT DEFAULT '[]',
          incluir_miniaturas_tabla INTEGER DEFAULT 1,
          subtotal REAL DEFAULT 0,
          descuento_total REAL DEFAULT 0,
          iva_total REAL DEFAULT 0,
          total REAL DEFAULT 0,
          valor_letras TEXT,
          observaciones TEXT,
          area_solicitante TEXT,
          directora_nombre TEXT DEFAULT 'MARILUZ VILLARREAL VÁSQUEZ',
          directora_cargo TEXT DEFAULT 'DIRECTORA ADMINISTRATIVA',
          firma_autoriza TEXT,
          estado TEXT DEFAULT 'emitida',
          creado_por INTEGER,
          aprobado_por INTEGER,
          created_at TEXT DEFAULT (datetime('now', 'localtime')),
          updated_at TEXT DEFAULT (datetime('now', 'localtime')),
          FOREIGN KEY (creado_por) REFERENCES users(id),
          FOREIGN KEY (aprobado_por) REFERENCES users(id)
        );
        CREATE INDEX IF NOT EXISTS idx_oc_numero ON ordenes_compra(numero_oc);
        CREATE INDEX IF NOT EXISTS idx_oc_estado ON ordenes_compra(estado);
        CREATE INDEX IF NOT EXISTS idx_oc_created ON ordenes_compra(created_at DESC);
      `);
      for (const colDef of [
        'hoja_origen TEXT',
        'proveedor_id INTEGER',
        "tipo_calculo TEXT DEFAULT 'normal'",
        'descuento_global_pct REAL DEFAULT 0',
        'transporte REAL DEFAULT 0',
        'aiu_admin_pct REAL DEFAULT 0',
        'aiu_admin_val REAL DEFAULT 0',
        'aiu_imprev_pct REAL DEFAULT 0',
        'aiu_imprev_val REAL DEFAULT 0',
        'aiu_utilidad_pct REAL DEFAULT 0',
        'aiu_utilidad_val REAL DEFAULT 0',
        'aiu_iva_pct REAL DEFAULT 19',
        "base_iva_aiu TEXT DEFAULT 'utilidad'",
      ]) {
        try { db.exec(`ALTER TABLE ordenes_compra ADD COLUMN ${colDef}`); } catch (e) {}
      }
      db.exec(`
        CREATE INDEX IF NOT EXISTS idx_oc_proveedor_nombre ON ordenes_compra(proveedor_nombre);
        CREATE INDEX IF NOT EXISTS idx_oc_proveedor_nit ON ordenes_compra(proveedor_nit);
        CREATE INDEX IF NOT EXISTS idx_oc_hoja_origen ON ordenes_compra(hoja_origen);

        CREATE TABLE IF NOT EXISTS proveedores_oc (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          nombre TEXT NOT NULL,
          nit TEXT,
          nit_limpio TEXT,
          direccion TEXT,
          telefono TEXT,
          email TEXT,
          contacto TEXT,
          forma_pago TEXT,
          moneda TEXT DEFAULT 'Pesos',
          alias_busqueda TEXT,
          notas TEXT,
          activo INTEGER DEFAULT 1,
          total_ordenes INTEGER DEFAULT 0,
          monto_acumulado REAL DEFAULT 0,
          ultima_compra TEXT,
          created_at TEXT DEFAULT (datetime('now', 'localtime')),
          updated_at TEXT DEFAULT (datetime('now', 'localtime'))
        );
        CREATE INDEX IF NOT EXISTS idx_prov_oc_nombre ON proveedores_oc(nombre);
        CREATE INDEX IF NOT EXISTS idx_prov_oc_nit ON proveedores_oc(nit_limpio);
      `);
      for (const pCol of [
        "tipo_calculo TEXT DEFAULT 'normal'",
        'aiu_admin_pct REAL DEFAULT 0',
        'aiu_imprev_pct REAL DEFAULT 0',
        'aiu_utilidad_pct REAL DEFAULT 0',
        'aiu_iva_pct REAL DEFAULT 19',
        "base_iva_aiu TEXT DEFAULT 'utilidad'",
      ]) {
        try { db.exec(`ALTER TABLE proveedores_oc ADD COLUMN ${pCol}`); } catch (e) {}
      }

      // Auto-importar las 2,103 órdenes históricas y 249 proveedores desde data/oc-financieras-seed.json.gz si aún no están cargados
      try {
        const importedCount = db.prepare('SELECT COUNT(*) as c FROM ordenes_compra WHERE hoja_origen IS NOT NULL').get()?.c || 0;
        const seedGzPath = path.join(process.cwd(), 'data', 'oc-financieras-seed.json.gz');
        if (importedCount === 0 && fs.existsSync(seedGzPath)) {
          const zlib = require('zlib');
          const seedData = JSON.parse(zlib.gunzipSync(fs.readFileSync(seedGzPath)).toString('utf8'));
          const provIdMap = new Map();

          const insProv = db.prepare(`
            INSERT INTO proveedores_oc (
              nombre, nit, nit_limpio, direccion, telefono, email, contacto, forma_pago, moneda,
              alias_busqueda, notas, activo, total_ordenes, monto_acumulado, ultima_compra,
              tipo_calculo, aiu_admin_pct, aiu_imprev_pct, aiu_utilidad_pct, aiu_iva_pct, base_iva_aiu
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `);

          const insOc = db.prepare(`
            INSERT INTO ordenes_compra (
              numero_oc, hoja_origen, proveedor_id,
              codigo_formato, fecha_formato, version_formato,
              proveedor_nombre, proveedor_nit, proveedor_direccion, proveedor_telefono,
              fecha_pedido, fecha_entrega, lugar_entrega, cotizacion_no, forma_pago, moneda,
              items, anexos, incluir_miniaturas_tabla,
              tipo_calculo, descuento_global_pct, transporte,
              aiu_admin_pct, aiu_admin_val, aiu_imprev_pct, aiu_imprev_val,
              aiu_utilidad_pct, aiu_utilidad_val, aiu_iva_pct, base_iva_aiu,
              subtotal, descuento_total, iva_total, total, valor_letras,
              observaciones, area_solicitante, directora_nombre, directora_cargo,
              estado, creado_por
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `);

          const seedTx = db.transaction(() => {
            for (const p of seedData.proveedores || []) {
              const r = insProv.run(
                p.nombre, p.nit || '', p.nit_limpio || null, p.direccion || '', p.telefono || '',
                p.email || '', p.contacto || '', p.forma_pago || '', p.moneda || 'Pesos',
                p.alias_busqueda || '', p.notas || '', p.activo ?? 1,
                p.total_ordenes || 0, p.monto_acumulado || 0, p.ultima_compra || null,
                p.tipo_calculo || 'normal', p.aiu_admin_pct || 0, p.aiu_imprev_pct || 0,
                p.aiu_utilidad_pct || 0, p.aiu_iva_pct ?? 19, p.base_iva_aiu || 'utilidad'
              );
              provIdMap.set(p.id, r.lastInsertRowid);
            }

            for (const o of seedData.ordenes || []) {
              const mappedProvId = o.proveedor_id ? (provIdMap.get(o.proveedor_id) || null) : null;
              insOc.run(
                o.numero_oc, o.hoja_origen, mappedProvId,
                o.codigo_formato || 'CP-F-CWB-01', o.fecha_formato || '07-Dic-23', o.version_formato || '01',
                o.proveedor_nombre, o.proveedor_nit || '', o.proveedor_direccion || '', o.proveedor_telefono || '',
                o.fecha_pedido, o.fecha_entrega || '', o.lugar_entrega || '', o.cotizacion_no || '',
                o.forma_pago || '', o.moneda || 'Pesos',
                o.items || '[]', o.anexos || '[]', o.incluir_miniaturas_tabla ?? 1,
                o.tipo_calculo || 'normal', o.descuento_global_pct || 0, o.transporte || 0,
                o.aiu_admin_pct || 0, o.aiu_admin_val || 0, o.aiu_imprev_pct || 0, o.aiu_imprev_val || 0,
                o.aiu_utilidad_pct || 0, o.aiu_utilidad_val || 0, o.aiu_iva_pct ?? 19, o.base_iva_aiu || 'utilidad',
                o.subtotal || 0, o.descuento_total || 0, o.iva_total || 0, o.total || 0, o.valor_letras || '',
                o.observaciones || '', o.area_solicitante || '',
                o.directora_nombre || 'MARILUZ VILLARREAL VÁSQUEZ', o.directora_cargo || 'DIRECTORA ADMINISTRATIVA',
                o.estado || 'aprobada', 1
              );
            }
          });
          seedTx();
          console.log(`✅ Auto-importadas ${(seedData.ordenes || []).length} órdenes y ${(seedData.proveedores || []).length} proveedores desde semilla Git.`);
        }
        // Corregir dígito sobrante histórico en la pestaña 'OC 00899 COARDISEÑOS ' ('OC-008900' -> 'OC-00899B')
        db.prepare("UPDATE ordenes_compra SET numero_oc = 'OC-00899B' WHERE numero_oc = 'OC-008900' AND hoja_origen LIKE 'OC 00899%'").run();
      } catch (seedErr) {
        console.error('Error auto-importando semilla de Órdenes de Compra:', seedErr);
      }
    } catch (e) {
      console.error('Error creando tabla ordenes_compra:', e);
    }

    // Auto-importar activos fijos de Logika si aún no están en la BD
    try {
      const countLogika = db.prepare("SELECT count(*) as c FROM equipos WHERE pdv_id = 17").get();
      if (countLogika && countLogika.c < 50) {
        const excelPath = path.join(process.cwd(), 'MANTENIMIENTO', 'ACTIVOS FIJOS PLANTA LOGIKA (1).xlsx');
        if (fs.existsSync(excelPath)) {
          const XLSX = require('xlsx');
          const wb = XLSX.readFile(excelPath);
          const sheet = wb.Sheets['Sheet1'] || wb.Sheets[wb.SheetNames[0]];
          const rows = XLSX.utils.sheet_to_json(sheet, { header: 1 });
          const upsertStmt = db.prepare(`
            INSERT INTO equipos (id, nombre, pdv_id, marca, modelo, serie, datos_tecnicos, ultimo_mantenimiento, proximo_mantenimiento, activo)
            VALUES (@id, @nombre, 17, NULL, NULL, @serie, @datos_tecnicos, NULL, NULL, 1)
            ON CONFLICT(id) DO UPDATE SET
              nombre = excluded.nombre,
              pdv_id = excluded.pdv_id,
              serie = excluded.serie,
              datos_tecnicos = excluded.datos_tecnicos,
              activo = 1
          `);
          const runTx = db.transaction(() => {
            for (let i = 2; i < rows.length; i++) {
              const r = rows[i];
              if (!r || r.length === 0) continue;
              const activoFijo = r[0] != null ? String(r[0]).trim() : '';
              const co = r[1] != null ? String(r[1]).trim() : '';
              const referencia = r[2] != null ? String(r[2]).trim() : '';
              const descripcion = r[3] != null ? String(r[3]).trim() : '';
              const estadoNiif = r[4] != null ? String(r[4]).trim() : '';
              const estado = r[5] != null ? String(r[5]).trim() : '';
              const ubicacion = r[6] != null ? String(r[6]).trim() : '';
              const observacion = r[7] != null ? String(r[7]).trim() : '';
              if (!activoFijo && !referencia && !descripcion) continue;
              const id = activoFijo || referencia || `EQ-LOGIKA-${String(i).padStart(4, '0')}`;
              const nombre = descripcion || (referencia ? `ACTIVO REF. ${referencia}` : `ACTIVO ${id}`);
              const datosTecnicos = {
                activo_fijo: activoFijo,
                referencia: referencia,
                co: co,
                descripcion: descripcion,
                estado_niif: estadoNiif,
                estado: estado || 'OPERATIVO',
                ubicacion: ubicacion || 'PLANTA LOGIKA',
                observacion: observacion,
                sticker: activoFijo || referencia || id,
                hoja_origen: 'ACTIVOS FIJOS PLANTA LOGIKA'
              };
              upsertStmt.run({
                id,
                nombre,
                serie: referencia || null,
                datos_tecnicos: JSON.stringify(datosTecnicos)
              });
            }
          });
          runTx();
          console.log('✅ Activos fijos de Logika auto-importados exitosamente a la base de datos.');
        }
      }
    } catch (e) {
      console.error('Error auto-importando activos fijos de Logika:', e);
    }

    // Limpieza de caracteres '|' heredados en auditoría de permisos y usuarios y verificación de rol #8 (Administración y Compras)
    try {
      db.prepare("UPDATE roles_permisos_adicionales SET otorgado_por = TRIM(REPLACE(otorgado_por, '|', '')) WHERE otorgado_por LIKE '%|%'").run();
      db.prepare("UPDATE users SET nombre = TRIM(REPLACE(nombre, '|', '')) WHERE nombre LIKE '%|%'").run();
      db.prepare(`
        INSERT OR IGNORE INTO roles (id, nombre, descripcion, permisos, activo)
        VALUES (8, 'Administración y Compras', 'Gestión administrativa, órdenes de compra, proveedores y reportes financieros', '{}', 1)
      `).run();
    } catch (e) {}
  }
  return db;
}

module.exports = { getDb };
