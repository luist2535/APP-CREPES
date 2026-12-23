'use client';

import { useState, useEffect, useRef } from 'react';
import { processSignatureImageFile, trimSignatureCanvas } from '@/lib/signatureUtils';

// Custom Interactive Signature Pad Component (Drawing + PNG Transparent Upload)
function SignaturePad({ onSave, onClear, label, value }) {
  const canvasRef = useRef(null);
  const fileInputRef = useRef(null);
  const isDrawing = useRef(false);
  const [isOpen, setIsOpen] = useState(false);
  const [padMode, setPadMode] = useState('draw'); // 'draw' | 'upload'
  const [uploadedPreview, setUploadedPreview] = useState('');
  const [cleanWhiteBg, setCleanWhiteBg] = useState(true);
  const [uploadErr, setUploadErr] = useState('');
  const [signatureData, setSignatureData] = useState(value || '');

  useEffect(() => {
    setSignatureData(value || '');
  }, [value]);

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || padMode !== 'draw') return;

    const timer = setTimeout(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      const rect = canvas.getBoundingClientRect();
      canvas.width = rect.width || canvas.offsetWidth || 500;
      canvas.height = rect.height || canvas.offsetHeight || 230;
      ctx.strokeStyle = '#2C1810';
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      const preventDefault = (e) => {
        if (e.target === canvas) e.preventDefault();
      };

      const handleTouchStart = (e) => {
        e.preventDefault();
        const coords = getCoordinates(e);
        ctx.beginPath();
        ctx.moveTo(coords.x, coords.y);
        isDrawing.current = true;
      };

      const handleTouchMove = (e) => {
        if (!isDrawing.current) return;
        e.preventDefault();
        const coords = getCoordinates(e);
        ctx.lineTo(coords.x, coords.y);
        ctx.stroke();
      };

      const handleTouchEnd = () => {
        isDrawing.current = false;
      };

      canvas.addEventListener('touchstart', handleTouchStart, { passive: false });
      canvas.addEventListener('touchmove', handleTouchMove, { passive: false });
      canvas.addEventListener('touchend', handleTouchEnd, { passive: false });
      canvas.addEventListener('gesturestart', preventDefault, { passive: false });

      return () => {
        canvas.removeEventListener('touchstart', handleTouchStart);
        canvas.removeEventListener('touchmove', handleTouchMove);
        canvas.removeEventListener('touchend', handleTouchEnd);
        canvas.removeEventListener('gesturestart', preventDefault);
      };
    }, 120);

    return () => clearTimeout(timer);
  }, [isOpen, padMode]);

  const getCoordinates = (e) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    if (e.touches && e.touches.length > 0) {
      return { x: e.touches[0].clientX - rect.left, y: e.touches[0].clientY - rect.top };
    }
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const startDrawing = (e) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const coords = getCoordinates(e);
    ctx.beginPath();
    ctx.moveTo(coords.x, coords.y);
    isDrawing.current = true;
  };

  const draw = (e) => {
    if (!isDrawing.current) return;
    e.preventDefault();
    const coords = getCoordinates(e);
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.lineTo(coords.x, coords.y);
    ctx.stroke();
  };

  const stopDrawing = () => {
    isDrawing.current = false;
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  };

  const [savedSignature, setSavedSignature] = useState(null);
  const [saveAsDefault, setSaveAsDefault] = useState(false);

  useEffect(() => {
    fetch('/api/auth/me')
      .then(res => res.json())
      .then(data => {
        if (data?.user?.firma) setSavedSignature(data.user.firma);
      })
      .catch(console.error);

    const onSigUpdated = (e) => setSavedSignature(e.detail || null);
    window.addEventListener('signature-updated', onSigUpdated);
    return () => window.removeEventListener('signature-updated', onSigUpdated);
  }, []);

  const handleUploadFile = async (file) => {
    if (!file) return;
    setUploadErr('');
    try {
      const pngUrl = await processSignatureImageFile(file, { removeWhiteBg: cleanWhiteBg });
      setUploadedPreview(pngUrl);
    } catch (err) {
      setUploadErr(err.message || 'Error al procesar imagen');
    }
  };

  const saveSignature = async () => {
    setUploadErr('');
    let dataUrl = '';

    if (padMode === 'upload') {
      if (!uploadedPreview) {
        setUploadErr('Selecciona una imagen PNG o transparente primero.');
        return;
      }
      dataUrl = uploadedPreview;
    } else {
      const canvas = canvasRef.current;
      if (!canvas) return;
      dataUrl = trimSignatureCanvas(canvas, 8) || canvas.toDataURL('image/png');
    }

    if (saveAsDefault && dataUrl) {
      try {
        await fetch('/api/auth/firma', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ firma: dataUrl })
        });
        setSavedSignature(dataUrl);
        window.dispatchEvent(new CustomEvent('signature-updated', { detail: dataUrl }));
      } catch (err) {
        console.error('Error saving default signature:', err);
      }
    }

    setSignatureData(dataUrl);
    onSave?.(dataUrl);
    setIsOpen(false);
  };

  const loadSavedSignature = () => {
    if (savedSignature) {
      setSignatureData(savedSignature);
      onSave?.(savedSignature);
      setIsOpen(false);
    }
  };

  const handleClear = () => {
    setSignatureData('');
    setUploadedPreview('');
    if (onClear) onClear();
    else onSave?.('');
  };

  return (
    <div className="signature-pad-wrapper">
      <span className="form-label">{label}</span>

      {signatureData ? (
        <div className="signature-preview-box">
          <div className="signature-preview-img-wrap" style={{ background: 'repeating-conic-gradient(#F8FAFC 0% 25%, #FFFFFF 0% 50%) 50% / 14px 14px' }}>
            <img src={signatureData} alt="Firma capturada" />
          </div>
          <div className="signature-preview-actions">
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setPadMode('draw'); setIsOpen(true); }}>
              ✍️ Dibujar
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setPadMode('upload'); setIsOpen(true); }}>
              📁 Subir PNG
            </button>
            <button type="button" className="btn btn-danger btn-sm" onClick={handleClear}>
              🗑️ Limpiar
            </button>
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-primary btn-block btn-lg drawing-trigger-btn" onClick={() => { setPadMode('draw'); setIsOpen(true); }} style={{ flex: 1, minWidth: '130px', margin: 0 }}>
            ✍️ Dibujar Firma
          </button>
          <button type="button" className="btn btn-block btn-lg drawing-trigger-btn" onClick={() => { setPadMode('upload'); setIsOpen(true); }} style={{ flex: 1, minWidth: '130px', margin: 0, background: '#FAF6F0', color: '#3D2314', border: '1.5px solid #6B3A2A' }}>
            📁 Subir PNG
          </button>
          {savedSignature && (
            <button type="button" className="btn btn-block btn-lg drawing-trigger-btn" onClick={loadSavedSignature} style={{ flex: 1, minWidth: '140px', margin: 0, background: 'var(--color-primary-dark)' }}>
              ✒️ Cargar mi firma
            </button>
          )}
        </div>
      )}

      {/* Modal Overlay for drawing or PNG upload */}
      {isOpen && (
        <div className="sig-modal-overlay">
          <div className="sig-modal-container">
            <div className="sig-modal-header">
              <h3>✒️ Firma Digital</h3>
              <button type="button" className="sig-modal-close" onClick={() => setIsOpen(false)}>×</button>
            </div>

            <div className="sig-modal-body">
              <div style={{ display: 'flex', gap: '6px', background: '#FAF6F0', padding: '4px', borderRadius: '9px', marginBottom: '12px', border: '1px solid #E5D8CC' }}>
                <button
                  type="button"
                  onClick={() => { setPadMode('draw'); setUploadErr(''); }}
                  style={{ flex: 1, padding: '7px 10px', borderRadius: '7px', border: 'none', cursor: 'pointer', fontSize: '0.8rem', fontWeight: 700, background: padMode === 'draw' ? '#3D2314' : 'transparent', color: padMode === 'draw' ? '#fff' : '#4A2518' }}
                >
                  ✍️ Dibujar en Pantalla
                </button>
                <button
                  type="button"
                  onClick={() => { setPadMode('upload'); setUploadErr(''); }}
                  style={{ flex: 1, padding: '7px 10px', borderRadius: '7px', border: 'none', cursor: 'pointer', fontSize: '0.8rem', fontWeight: 700, background: padMode === 'upload' ? '#3D2314' : 'transparent', color: padMode === 'upload' ? '#fff' : '#4A2518' }}
                >
                  📁 Subir PNG Transparente
                </button>
              </div>

              {padMode === 'draw' ? (
                <>
                  <p className="sig-instruction">Por favor dibuje su firma dentro del recuadro:</p>
                  <div className="sig-canvas-frame">
                    <canvas
                      ref={canvasRef}
                      onMouseDown={startDrawing}
                      onMouseMove={draw}
                      onMouseUp={stopDrawing}
                      onMouseLeave={stopDrawing}
                    />
                  </div>
                </>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <div
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      const f = e.dataTransfer?.files?.[0];
                      if (f) handleUploadFile(f);
                    }}
                    onClick={() => fileInputRef.current?.click()}
                    style={{
                      minHeight: '170px', border: '2px dashed #6B3A2A', borderRadius: '10px',
                      background: 'repeating-conic-gradient(#F1F5F9 0% 25%, #FFFFFF 0% 50%) 50% / 16px 16px',
                      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                      padding: '16px', cursor: 'pointer', textAlign: 'center', gap: '8px'
                    }}
                  >
                    {uploadedPreview ? (
                      <>
                        <img src={uploadedPreview} alt="Firma PNG" style={{ maxHeight: '110px', maxWidth: '100%', objectFit: 'contain' }} />
                        <span style={{ fontSize: '0.75rem', color: '#059669', fontWeight: 700 }}>✓ Firma cargada (clic para cambiar imagen)</span>
                      </>
                    ) : (
                      <>
                        <span style={{ fontSize: '1.9rem' }}>📁</span>
                        <strong style={{ fontSize: '0.85rem', color: '#2C1810' }}>Haz clic o arrastra una firma en PNG transparente</strong>
                        <span style={{ fontSize: '0.74rem', color: '#64748B' }}>Soporta PNG transparente, WEBP o JPG sobre fondo blanco</span>
                      </>
                    )}
                  </div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/webp,image/jpeg"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleUploadFile(f);
                      e.target.value = '';
                    }}
                  />
                  <label style={{ display: 'flex', alignItems: 'center', gap: '7px', fontSize: '0.78rem', color: '#374151', cursor: 'pointer' }}>
                    <input type="checkbox" checked={cleanWhiteBg} onChange={e => setCleanWhiteBg(e.target.checked)} />
                    Convertir fondo blanco a transparente automáticamente
                  </label>
                </div>
              )}

              {uploadErr && (
                <div style={{ marginTop: '10px', padding: '7px 10px', borderRadius: '7px', background: '#FEF2F2', color: '#B91C1C', fontSize: '0.78rem' }}>
                  ⚠️ {uploadErr}
                </div>
              )}

              <div style={{ marginTop: '14px' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '14px', color: '#4b5563', fontWeight: 600 }}>
                  <input
                    type="checkbox"
                    checked={saveAsDefault}
                    onChange={(e) => setSaveAsDefault(e.target.checked)}
                    style={{ width: '16px', height: '16px', cursor: 'pointer' }}
                  />
                  Guardar como mi firma predeterminada del usuario
                </label>
              </div>
            </div>

            <div className="sig-modal-footer">
              {padMode === 'draw' ? (
                <button type="button" className="btn btn-secondary btn-sm" onClick={clearCanvas}>
                  🧹 Limpiar
                </button>
              ) : <span />}
              <div style={{ display: 'flex', gap: '8px' }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setIsOpen(false)}>
                  Cancelar
                </button>
                <button type="button" className="btn btn-success btn-sm" onClick={saveSignature}>
                  Aceptar Firma
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <style jsx>{`
        .signature-pad-wrapper {
          display: flex;
          flex-direction: column;
          gap: var(--spacing-xs);
          margin-top: var(--spacing-sm);
          width: 100%;
        }
        .drawing-trigger-btn {
          background: linear-gradient(135deg, var(--color-primary-dark) 0%, var(--color-primary) 100%);
          color: white;
          border-radius: var(--radius-md);
          font-weight: 700;
          font-size: 0.95rem;
          padding: 14px;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          box-shadow: var(--shadow-sm);
        }
        .signature-preview-box {
          border: 1.5px solid var(--color-border);
          border-radius: var(--radius-lg);
          padding: var(--spacing-md);
          background: white;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: var(--spacing-sm);
        }
        .signature-preview-img-wrap {
          height: 100px;
          display: flex;
          align-items: center;
          justify-content: center;
          border-bottom: 1px dashed var(--color-border-light);
          width: 100%;
          padding-bottom: 8px;
        }
        .signature-preview-img-wrap img {
          max-height: 100%;
          max-width: 100%;
          object-fit: contain;
        }
        .signature-preview-actions {
          display: flex;
          gap: var(--spacing-sm);
          width: 100%;
          justify-content: center;
        }
        
        /* Modal Styles */
        .sig-modal-overlay {
          position: fixed;
          inset: 0;
          background-color: rgba(44, 24, 16, 0.6);
          backdrop-filter: blur(8px);
          WebkitBackdropFilter: blur(8px);
          z-index: 99999;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: var(--spacing-md);
        }
        
        .sig-modal-container {
          background: var(--color-bg-card);
          border-radius: var(--radius-xl);
          width: 100%;
          max-width: 500px;
          box-shadow: var(--shadow-xl);
          display: flex;
          flex-direction: column;
          overflow: hidden;
          animation: slideUpSig 0.25s ease-out;
        }

        @keyframes slideUpSig {
          from { transform: translateY(30px); opacity: 0; }
          to { transform: translateY(0); opacity: 1; }
        }

        .sig-modal-header {
          padding: var(--spacing-md) var(--spacing-lg);
          border-bottom: 1px solid var(--color-border-light);
          display: flex;
          justify-content: space-between;
          align-items: center;
          background-color: var(--color-bg-secondary);
        }
        .sig-modal-header h3 {
          font-size: 1.05rem;
          color: var(--color-primary-dark);
          margin: 0;
          font-weight: 700;
        }
        .sig-modal-close {
          background: none;
          border: none;
          font-size: 1.8rem;
          color: var(--color-text-muted);
          cursor: pointer;
          line-height: 1;
        }
        .sig-modal-body {
          padding: var(--spacing-lg);
          display: flex;
          flex-direction: column;
          gap: var(--spacing-sm);
          background-color: var(--color-bg-primary);
        }
        .sig-instruction {
          font-size: 0.825rem;
          color: var(--color-text-secondary);
          margin: 0;
        }
        .sig-canvas-frame {
          border: 2.5px dashed var(--color-primary-light);
          border-radius: var(--radius-lg);
          background-color: white;
          height: 250px;
          width: 100%;
          overflow: hidden;
          box-shadow: inset 0 2px 6px rgba(0,0,0,0.05);
        }
        canvas {
          display: block;
          width: 100%;
          height: 100%;
          cursor: crosshair;
          touch-action: none; /* Prevents default touch actions like scroll */
        }
        .sig-modal-footer {
          padding: var(--spacing-md) var(--spacing-lg);
          border-top: 1px solid var(--color-border-light);
          display: flex;
          justify-content: space-between;
          align-items: center;
          background-color: var(--color-bg-secondary);
        }
      `}</style>
    </div>
  );
}

// Helper function to calculate Quality Checklist score (Calificación)
const getInitials = (name) => {
  try {
    if (!name || typeof name !== 'string') return 'AX';
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return 'AX';
    return parts.map(n => n[0]).filter(Boolean).join('').slice(0, 2).toUpperCase() || 'AX';
  } catch (e) {
    return 'AX';
  }
};

// --- Module-level parse helpers (used by calculateVisitScore and inside the component) ---
const safeParseCampos = (data) => {
  if (!data) return [];
  if (Array.isArray(data)) return data;
  if (typeof data === 'object') return [data];
  if (typeof data === 'string') {
    try {
      const parsed = JSON.parse(data);
      return Array.isArray(parsed) ? parsed : (typeof parsed === 'object' ? [parsed] : []);
    } catch (e) {
      return [];
    }
  }
  return [];
};

const safeParseAnswers = (data) => {
  if (!data) return {};
  if (typeof data === 'object' && !Array.isArray(data)) return data;
  if (typeof data === 'string') {
    try {
      const parsed = JSON.parse(data);
      return typeof parsed === 'object' && parsed !== null ? parsed : {};
    } catch (e) {
      return {};
    }
  }
  return {};
};

const calculateVisitScore = (visit, plantillas) => {
  try {
    if (!visit || !visit.datos_formulario) return null;
    let data = safeParseAnswers(visit.datos_formulario);
    if (!data || typeof data !== 'object') return null;

    let template = null;
    let fields = null;
    if (visit.campos_personalizados) {
      fields = safeParseCampos(visit.campos_personalizados);
    } else if (visit.plantilla_id && plantillas) {
      template = plantillas.find(p => p.id === visit.plantilla_id);
      if (template) {
        fields = safeParseCampos(template.campos);
      }
    }

    if (!fields || !Array.isArray(fields) || !fields[0]) return null;
    const firstField = fields[0];
    if (firstField.tipo !== 'matrix' && firstField.tipo !== 'simple_checklist') return null;

    let totalAspectos = 0;
    let satisfactorios = 0;
    let noSatisfactorios = 0;
    let noAplica = 0;
    const seccionesScores = [];

    let hasSubareaTabs = false;
    const globalCols = Array.isArray(firstField.columnas) ? firstField.columnas : [];
    if (globalCols.length > 0 && !globalCols.some(c => {
      const cStr = String(c || '').toUpperCase();
      return cStr.includes('SATISFACTORIO') || cStr.includes('OBSERVACION') || cStr === 'NA' || cStr === 'N/A';
    })) {
      hasSubareaTabs = true;
    }
    
    const allTabs = new Set();
    if (hasSubareaTabs) {
      globalCols.forEach(c => allTabs.add(c));
    }

    if (Array.isArray(firstField.secciones)) {
      firstField.secciones.forEach(sec => {
        if (Array.isArray(sec.columnas) && sec.columnas.length > 0) {
          const secHasTabs = !sec.columnas.some(c => {
            const cStr = String(c || '').toUpperCase();
            return cStr.includes('SATISFACTORIO') || cStr.includes('OBSERVACION') || cStr === 'NA' || cStr === 'N/A';
          });
          if (secHasTabs) {
            hasSubareaTabs = true;
            sec.columnas.forEach(c => allTabs.add(c));
          }
        }
      });
    }

    // Detect BPM scale (1-5) from template columns
    // NOTE: Columns like ["SATISFACTORIO","NA","OBSERVACIONES"] are SI/NO/NA checklists, NOT BPM 1-5.
    // BPM is only detected by: template name containing 'BPM', specific BPM codes, or purely numeric columns (1-5).
    const templateName = template?.nombre || visit.plantilla_nombre || '';
    const templateCode = template?.code || visit.plantilla_code || '';
    const hasBPMName = String(templateName).toUpperCase().includes('BPM');
    const hasBPMCode = ['DCM-F-DPR-25'].includes(String(templateCode).toUpperCase());
    const hasNumericColumns = Array.isArray(firstField.columnas) && firstField.columnas.some(c => {
      const u = String(c || '').toUpperCase();
      return ['1','2','3','4','5'].includes(u);
    });
    const isBPMScaleGlobal = hasBPMName || hasBPMCode || hasNumericColumns;

    if (Array.isArray(firstField.secciones)) {
      if (hasSubareaTabs && allTabs.size > 0) {
        let idx = 0;
        Array.from(allTabs).forEach((col) => {
          let colTotal = 0;
          let colSi = 0;
          let colNo = 0;
          let colNa = 0;
          firstField.secciones.forEach((sec, sIdx) => {
            const hasMultiSec = firstField.secciones.length > 1;
            
            let secHasCol = false;
            if (Array.isArray(sec.columnas) && sec.columnas.length > 0) {
              secHasCol = sec.columnas.includes(col);
            } else if (globalCols.length > 0) {
              secHasCol = globalCols.includes(col);
            }

            if (secHasCol && sec && Array.isArray(sec.filas)) {
              sec.filas.forEach(fila => {
                const filaUpper = String(fila || '').trim().toUpperCase();
                if (filaUpper === 'ASPECTO' || filaUpper === 'ASPECTOS' || filaUpper === '') return;
                
                colTotal++;
                totalAspectos++;
                const baseKey = hasMultiSec ? `${fila}__sec_${sIdx}` : fila;
                const val = data[`${baseKey}__${col}`] || data[`${fila}__${col}`];
                const vUp = String(val || '').trim().toUpperCase();
                if (vUp === 'SI') { colSi++; satisfactorios++; }
                else if (vUp === 'NO') { colNo++; noSatisfactorios++; }
                else if (vUp === 'NA' || vUp === 'N/A') { colNa++; noAplica++; }
              });
            }
          });
          
          if (colTotal > 0) {
            const denom = colTotal - colNa;
            const por = denom > 0 ? Math.round((colSi / denom) * 100) : (colSi > 0 ? 100 : 0);
            let badgeCol = '#15803D';
            let badgeBgCol = '#DCFCE7';
            if (por < 70) { badgeCol = '#991B1B'; badgeBgCol = '#FEE2E2'; }
            else if (por < 90) { badgeCol = '#92400E'; badgeBgCol = '#FEF3C7'; }

            seccionesScores.push({
              nombre: String(col || `Área ${idx + 1}`),
              totalAspectos: colTotal,
              satisfactorios: colSi,
              noSatisfactorios: colNo,
              noAplica: colNa,
              porcentaje: por,
              badgeColor: badgeCol,
              badgeBg: badgeBgCol
            });
            idx++;
          }
        });
      } else {
        let sumPuntajeBPM = 0;
        let respondidosBPM = 0;

        firstField.secciones.forEach((sec, idx) => {
          let secTotal = 0;
          let secSi = 0;
          let secNo = 0;
          let secNa = 0;
          let secSumBPM = 0;
          let secRespondidosBPM = 0;
          const hasMultiSec = firstField.secciones.length > 1;
          if (sec && Array.isArray(sec.filas)) {
            sec.filas.forEach(fila => {
              const filaUpper = String(fila || '').trim().toUpperCase();
              if (filaUpper === 'ASPECTO' || filaUpper === 'ASPECTOS' || filaUpper === '') return;
              
              secTotal++;
              totalAspectos++;
              const baseKey = hasMultiSec ? `${fila}__sec_${idx}` : fila;
              const colKey = Array.isArray(firstField.columnas) && firstField.columnas[0] ? `${baseKey}__${firstField.columnas[0]}` : null;
              const val = (colKey ? (data[colKey] || data[`${fila}__${firstField.columnas[0]}`]) : null) || data[baseKey] || data[fila];
              const vUp = String(val || '').trim().toUpperCase();

              if (isBPMScaleGlobal) {
                if (vUp === 'NA' || vUp === 'N/A') { secNa++; noAplica++; }
                else {
                  const num = parseInt(vUp, 10);
                  if (!isNaN(num) && num >= 1 && num <= 5) {
                    secSumBPM += num; secRespondidosBPM++;
                    sumPuntajeBPM += num; respondidosBPM++;
                    secSi++; satisfactorios++;
                  }
                }
              } else {
                if (vUp === 'SI') { secSi++; satisfactorios++; }
                else if (vUp === 'NO') { secNo++; noSatisfactorios++; }
                else if (vUp === 'NA' || vUp === 'N/A') { secNa++; noAplica++; }
              }
            });
          }

          let secPor;
          if (isBPMScaleGlobal) {
            secPor = secRespondidosBPM > 0 ? Math.round((secSumBPM / secRespondidosBPM / 5) * 100) : 0;
          } else {
            const secDenom = secTotal - secNa;
            secPor = secDenom > 0 ? Math.round((secSi / secDenom) * 100) : (secSi > 0 ? 100 : 0);
          }
          let badgeCol = '#15803D';
          let badgeBgCol = '#DCFCE7';
          if (secPor < 70) { badgeCol = '#991B1B'; badgeBgCol = '#FEE2E2'; }
          else if (secPor < 90) { badgeCol = '#92400E'; badgeBgCol = '#FEF3C7'; }

          seccionesScores.push({
            nombre: String(sec?.nombre || `Formato ${idx + 1}`),
            totalAspectos: secTotal,
            satisfactorios: secSi,
            noSatisfactorios: secNo,
            noAplica: secNa,
            porcentaje: secPor,
            badgeColor: badgeCol,
            badgeBg: badgeBgCol,
            promedioBPM: secRespondidosBPM > 0 ? (secSumBPM / secRespondidosBPM).toFixed(1) : null,
            isBPMScale: isBPMScaleGlobal
          });
        });

        if (isBPMScaleGlobal) {
          const promGlobal = respondidosBPM > 0 ? sumPuntajeBPM / respondidosBPM : 0;
          const porcentaje = respondidosBPM > 0 ? Math.round((promGlobal / 5) * 100) : 0;
          let badgeColor = '#15803D';
          let badgeBg = '#DCFCE7';
          let stars = '⭐⭐⭐⭐⭐';
          if (porcentaje < 70) { badgeColor = '#991B1B'; badgeBg = '#FEE2E2'; stars = '⭐⭐'; }
          else if (porcentaje < 90) { badgeColor = '#92400E'; badgeBg = '#FEF3C7'; stars = '⭐⭐⭐⭐'; }
          return {
            totalAspectos,
            satisfactorios: respondidosBPM,
            noSatisfactorios: 0,
            noAplica,
            evaluados: respondidosBPM + noAplica,
            porcentaje,
            promedioBPM: respondidosBPM > 0 ? (sumPuntajeBPM / respondidosBPM).toFixed(1) : null,
            isBPMScale: true,
            badgeColor,
            badgeBg,
            stars,
            seccionesScores,
            isChecklist: true
          };
        }
      }
    }

    if (totalAspectos === 0) return null;
    const evaluados = satisfactorios + noSatisfactorios + noAplica;
    const denominador = totalAspectos - noAplica;
    const porcentaje = denominador > 0 ? Math.round((satisfactorios / denominador) * 100) : (evaluados > 0 ? 100 : 0);

    let badgeColor = '#15803D'; // Green
    let badgeBg = '#DCFCE7';
    let stars = '⭐⭐⭐⭐⭐';
    if (porcentaje < 70) {
      badgeColor = '#991B1B'; // Red
      badgeBg = '#FEE2E2';
      stars = '⭐⭐';
    } else if (porcentaje < 90) {
      badgeColor = '#92400E'; // Yellow/Orange
      badgeBg = '#FEF3C7';
      stars = '⭐⭐⭐⭐';
    }

    return {
      totalAspectos,
      satisfactorios,
      noSatisfactorios,
      noAplica,
      evaluados,
      porcentaje,
      badgeColor,
      badgeBg,
      stars,
      seccionesScores,
      isChecklist: true
    };
  } catch (err) {
    console.error('Error calculating visit score:', err);
    return null;
  }
};

// Matrix and Simple checklist helper components for Quality Area
const renderMatrixIcon = (colName, isActive) => {
  const name = (colName || '').toUpperCase();
  const color = isActive ? '#6B3A2A' : '#64748b';

  if (name.includes('CONO')) {
    return (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 2L6 14h12L12 2z" fill={isActive ? '#fde68a' : 'none'} />
        <path d="M12 14v8" />
        <path d="M9 14l3 8 3-8" />
        <line x1="8" y1="8" x2="16" y2="8" />
        <line x1="7" y1="11" x2="17" y2="11" />
      </svg>
    );
  }
  if (name.includes('REPOSTER')) {
    return (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M20 21v-8a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8" fill={isActive ? '#fbcfe8' : 'none'} />
        <path d="M4 16s.5-1 2-1 2.5 2 4 2 2.5-2 4-2 2.5 2 4 2 2-1 2-1" />
        <path d="M2 21h20" />
        <path d="M7 8v2" />
        <path d="M12 8v2" />
        <path d="M17 8v2" />
        <circle cx="7" cy="5" r="1" fill={color} />
        <circle cx="12" cy="5" r="1" fill={color} />
        <circle cx="17" cy="5" r="1" fill={color} />
      </svg>
    );
  }
  if (name.includes('FRUVER') || name.includes('FRUTA') || name.includes('VERDU')) {
    return (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16z" fill={isActive ? '#e9d5ff' : 'none'} />
        <path d="M12 4V2" />
        <path d="M13 2a3 3 0 0 1 3 3" />
        <path d="M12 20c-2.5-3-2.5-10 0-13" />
        <path d="M12 20c2.5-3 2.5-10 0-13" />
      </svg>
    );
  }
  if (name.includes('CARNE')) {
    return (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" fill={isActive ? '#fecaca' : 'none'} />
        <path d="M7 13.5c-2 0-4.5 1-4.5 3.5S5 21.5 8.5 21.5c2.5 0 3.5-2.5 3.5-4.5" fill={isActive ? '#fecaca' : 'none'} />
        <circle cx="8" cy="18" r="1" fill={color} />
      </svg>
    );
  }
  if (name.includes('FORMUL') || name.includes('FORM')) {
    return (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" fill={isActive ? '#e0f2fe' : 'none'} />
        <rect x="8" y="2" width="8" height="4" rx="1" ry="1" fill={isActive ? '#bae6fd' : 'none'} />
        <path d="M9 12h6" />
        <path d="M9 16h6" />
      </svg>
    );
  }
  if (name.includes('SALSA') || name.includes('ADEREZO')) {
    return (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M10 2v3a1 1 0 0 0 1 1h2a1 1 0 0 0 1-1V2" />
        <path d="M8.5 6h7l1.5 4v10a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V10L8.5 6z" fill={isActive ? '#fecaca' : 'none'} />
        <path d="M7 13h10" />
      </svg>
    );
  }
  if (name.includes('PLATERO') || name.includes('PLATO') || name.includes('LAVADO')) {
    return (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <ellipse cx="12" cy="12" rx="9" ry="5" fill={isActive ? '#e0f2fe' : 'none'} />
        <path d="M3 12v4c0 2.8 4 5 9 5s9-2.2 9-5v-4" fill={isActive ? '#bae6fd' : 'none'} />
        <path d="M3 16v2c0 2.8 4 5 9 5s9-2.2 9-5v-2" />
      </svg>
    );
  }
  if (name.includes('EMPAQUE') || name.includes('ENFRIAMIENTO') || name.includes('FRIO')) {
    return (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" fill={isActive ? '#e0e7ff' : 'none'} />
        <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
        <line x1="12" y1="22.08" x2="12" y2="12" />
        <path d="M12 2v4" stroke="#0284c7" />
        <path d="M10 4l2 2 2-2" stroke="#0284c7" />
      </svg>
    );
  }
  if (name.includes('HELAD')) {
    return (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M18 8a6 6 0 0 0-12 0c0 5 6 7 6 12s6-7 6-12z" fill={isActive ? '#fce7f3' : 'none'} />
        <circle cx="12" cy="5" r="1.5" fill={color} />
        <path d="M7 11h10" />
      </svg>
    );
  }
  if (name.includes('PASILLO') || name.includes('TRANSITO') || name.includes('TRÁNSITO')) {
    return (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M13 4v16" strokeDasharray="3 3" />
        <path d="M6 8l-4 4 4 4" />
        <path d="M18 8l4 4-4 4" />
        <rect x="3" y="3" width="18" height="18" rx="2" fill={isActive ? '#f3f4f6' : 'none'} />
      </svg>
    );
  }
  if (name.includes('PRODUCTO TERMINADO') || name.includes('TERMINADO')) {
    return (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="2" y="3" width="20" height="14" rx="2" fill={isActive ? '#dcfce7' : 'none'} />
        <path d="M8 21h8" />
        <path d="M12 17v4" />
        <path d="M9 10l2 2 4-4" stroke="#16a34a" strokeWidth="2.5" />
      </svg>
    );
  }
  if (name.includes('POLLO') || name.includes('AVE')) {
    return (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M17 11a5 5 0 0 0-10 0v4a5 5 0 0 0 10 0v-4z" fill={isActive ? '#ffedd5' : 'none'} />
        <path d="M15 15l3 3a2 2 0 0 0 3-3l-3-3" />
        <path d="M9 15l-3 3a2 2 0 0 1-3-3l3-3" />
      </svg>
    );
  }
  if (name.includes('LACTEO') || name.includes('LÁCTEO') || name.includes('QUESO') || name.includes('LECHE')) {
    return (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M8 2h8v4l2 3v11a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V9l2-3V2z" fill={isActive ? '#fef9c3' : 'none'} />
        <path d="M8 6h8" />
        <path d="M10 13h4" />
      </svg>
    );
  }
  if (name.includes('ALMACEN')) {
    return (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" fill={isActive ? '#fef3c7' : 'none'} />
        <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
        <line x1="12" y1="22.08" x2="12" y2="12" />
      </svg>
    );
  }
  if (name.includes('COMEDOR')) {
    return (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2" fill={isActive ? '#d1fae5' : 'none'} />
        <path d="M7 2v20" />
        <path d="M21 15V2v0a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7" />
      </svg>
    );
  }
  if (name.includes('BAÑO') || name.includes('LOCKER') || name.includes('MUJER') || name.includes('HOMBRE')) {
    return (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M9 6 6.5 3.5a1.5 1.5 0 0 0-1-.5C4.67 3 4 3.67 4 4.5V6a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-.5c0-.83-.67-1.5-1.5-1.5a1.5 1.5 0 0 0-1 .5L17 6" />
        <path d="M5 8v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8" fill={isActive ? '#e0f2fe' : 'none'} />
        <line x1="12" y1="12" x2="12" y2="16" />
      </svg>
    );
  }
  if (name.includes('COCINA')) {
    return (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M6 13.87A4 4 0 0 1 7.41 6a5.11 5.11 0 0 1 1.05-1.54 5 5 0 0 1 7.08 0A5.11 5.11 0 0 1 16.59 6 4 4 0 0 1 18 13.87V21H6Z" fill={isActive ? '#ffedd5' : 'none'} />
        <line x1="6" y1="17" x2="18" y2="17" />
      </svg>
    );
  }
  if (name.includes('DESPACHO')) {
    return (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="1" y="3" width="15" height="13" fill={isActive ? '#e0e7ff' : 'none'} />
        <polygon points="16 8 20 8 23 11 23 16 16 16 16 8" fill={isActive ? '#c7d2fe' : 'none'} />
        <circle cx="5.5" cy="18.5" r="2.5" />
        <circle cx="18.5" cy="18.5" r="2.5" />
      </svg>
    );
  }
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 11l3 3L22 4" />
      <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
    </svg>
  );
};

const MatrixChecklistForm = ({
  template,
  answers,
  onChange,
  activeTab,
  onTabChange,
  observaciones,
  onObservacionesChange,
  onSaveProgress,
  savingProgress,
  evidenciasList,
  onMultiFileUpload,
  onRemoveEvidencia,
  evidenciasUploading
}) => {
  const [collapsedSections, setCollapsedSections] = useState({});
  const [activeSectionTabs, setActiveSectionTabs] = useState({});

  const toggleSection = (sIdx) => {
    setCollapsedSections(prev => ({ ...prev, [sIdx]: !prev[sIdx] }));
  };

  const safeColumnas = Array.isArray(template?.columnas) ? template.columnas : [];
  const safeSecciones = Array.isArray(template?.secciones) ? template.secciones : [];

  // Detect BPM (1-5 scale):
  // 1) By template code (DCM-F-DPR-25 is the BPM checklist)
  // 2) By template name containing 'BPM'
  // 3) By columns containing purely numeric values 1-5
  // NOTE: Columns like ["SATISFACTORIO","NA","OBSERVACIONES"] are SI/NO/NA checklists, NOT BPM.
  const BPM_CODES = ['DCM-F-DPR-25'];
  const isBPMScale = (
    (template?.code && BPM_CODES.includes(String(template.code).toUpperCase())) ||
    (template?.nombre && String(template.nombre).toUpperCase().includes('BPM')) ||
    (safeColumnas.length > 0 && safeColumnas.some(c => {
      const u = String(c || '').toUpperCase();
      return ['1','2','3','4','5'].includes(u);
    }))
  );

  const hasSubareaTabs = !isBPMScale && safeColumnas.length > 0 &&
    !safeColumnas.some(c => String(c || '').toUpperCase().includes('SATISFACTORIO') || String(c || '').toUpperCase().includes('OBSERVACION') || c === 'NA' || c === 'N/A');

  const getAnswerKey = (fila, sec, sIdx) => {
    let base = fila;
    if (safeSecciones.length > 1 && sec !== undefined) {
      base = `${fila}__sec_${sIdx}`;
    }
    // BPM: answer stored directly on base key (no column suffix needed)
    if (isBPMScale) {
      return base;
    }
    
    // Check if section has its own columns
    const secCols = Array.isArray(sec?.columnas) ? sec.columnas : null;
    const isSectionTabs = secCols && secCols.length > 0 && !isBPMScale && !secCols.some(c => String(c || '').toUpperCase().includes('SATISFACTORIO') || String(c || '').toUpperCase().includes('OBSERVACION') || c === 'NA' || c === 'N/A');

    if (isSectionTabs) {
      const secActiveTab = activeSectionTabs[sIdx] || secCols[0];
      return `${base}__${secActiveTab}`;
    }

    if (hasSubareaTabs) {
      return `${base}__${activeTab}`;
    }
    if (template?.tipo === 'matrix' && safeColumnas.length > 0) {
      return `${base}__${safeColumnas[0]}`;
    }
    return base;
  };

  const handleRadioChange = (key, val, fila) => {
    onChange(key, val);
    if (!hasSubareaTabs && !isBPMScale && safeSecciones.length <= 1 && key !== fila) {
      onChange(fila, val);
    }
  };

  // BPM numeric score buttons config
  const BPM_LEVELS = [
    { value: '1', label: '1', color: '#c62828', bg: '#ffebee', title: '1 - Muy deficiente' },
    { value: '2', label: '2', color: '#e65100', bg: '#fff3e0', title: '2 - Deficiente' },
    { value: '3', label: '3', color: '#f9a825', bg: '#fffde7', title: '3 - Regular' },
    { value: '4', label: '4', color: '#2e7d32', bg: '#e8f5e9', title: '4 - Bueno' },
    { value: '5', label: '5', color: '#1565c0', bg: '#e3f2fd', title: '5 - Excelente' },
    { value: 'NA', label: 'N/A', color: '#616161', bg: '#f5f5f5', title: 'No aplica' },
  ];


  return (
    <div className="matrix-checklist-container" style={{ width: '100%', margin: '0 auto' }}>
      <style>{`
        /* BPM Responsive Styles */
        .bpm-header-desktop { display: flex; align-items: center; gap: 10px; }
        .bpm-header-mobile { display: none; }
        .bpm-header-container { background-color: #f8fafc; border-bottom-color: #e2e8f0; }
        .bpm-col-headers-desktop { display: flex; gap: 6px; padding-right: 4px; }
        .bpm-col-headers-mobile { display: none; }
        
        .bpm-item-container {
          display: flex;
          flex-direction: row;
          flex-wrap: wrap;
          align-items: center;
          justify-content: space-between;
        }
        .bpm-item-text {
          flex: 1;
          padding-right: 15px;
          font-size: 0.85rem;
          font-weight: 500;
          color: #334155;
          line-height: 1.3;
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
        }
        .bpm-icon-mobile { display: none; }
        .bpm-item-buttons {
          display: flex;
          gap: 6px;
          flex-shrink: 0;
          padding-right: 4px;
        }
        .bpm-item-buttons button {
          width: 30px;
          height: 30px;
          font-size: 0.82rem;
          border-radius: 8px;
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          transition: all 0.15s ease;
          padding: 0;
        }
        .bpm-item-buttons button.bpm-btn-na {
          width: 38px;
          font-size: 0.65rem;
        }
        .bpm-item-input-container {
          width: 100%;
          margin-top: 8px;
          order: 3;
        }
        .bpm-item-input-container input {
          width: 100%;
          padding: 6px 12px;
          font-size: 0.78rem;
          border-radius: 8px;
          border: 1px solid #e2e8f0;
          background-color: #f8fafc;
          outline: none;
          color: #334155;
          transition: all 0.15s ease;
        }
        .bpm-item-input-container input:focus {
          border-color: #6B3A2A;
        }

        @media (max-width: 768px) {
          .bpm-header-desktop { display: none; }
          .bpm-header-mobile { display: flex; align-items: center; gap: 10px; }
          .bpm-header-container.is-bpm { background-color: #f5f3ff !important; border-bottom-color: #ede9fe !important; }
          
          .bpm-col-headers-desktop { display: none; }
          .bpm-col-headers-mobile { display: flex; gap: 8px; width: 100%; flex-wrap: nowrap; }

          .bpm-item-container {
            flex-direction: column;
            align-items: flex-start;
            gap: 12px;
            flex-wrap: nowrap;
          }
          .bpm-item-text {
            width: 100%;
            padding-right: 0;
            font-size: 0.9rem;
            color: #1e293b;
            line-height: 1.4;
            order: 1;
          }
          .bpm-icon-mobile {
            display: flex;
            align-items: center;
            justify-content: center;
            width: 28px;
            height: 28px;
            background-color: #f3e8ff;
            border-radius: 6px;
            color: #8b5cf6;
            flex-shrink: 0;
          }
          .bpm-item-input-container {
            margin-top: 0;
            order: 2;
          }
          .bpm-item-input-container input {
            padding: 10px 14px;
            font-size: 0.85rem;
          }
          .bpm-item-input-container input:focus {
            border-color: #8b5cf6;
          }
          .bpm-item-buttons {
            width: 100%;
            order: 3;
            gap: 8px;
            padding-right: 0;
          }
          .bpm-item-buttons button {
            flex: 1;
            height: 38px;
            font-size: 0.9rem;
            box-shadow: none !important;
          }
          .bpm-item-buttons button.bpm-btn-na {
            flex: 0 0 auto;
            min-width: 50px;
            font-size: 0.9rem;
          }
          /* Override selected button backgrounds for mobile to be white */
          .bpm-item-buttons button.mobile-selected {
            background-color: #ffffff !important;
            box-shadow: 0 2px 6px rgba(0,0,0,0.1) !important;
          }
        }
      `}</style>
      {/* Scrollable sub-area tabs (only when checklist has actual sub-areas and NO per-section columns) */}
      {hasSubareaTabs && !safeSecciones.some(s => Array.isArray(s?.columnas) && s.columnas.length > 0) && (
        <div className="matrix-tabs-header" style={{ display: 'flex', gap: '10px', overflowX: 'auto', paddingBottom: '12px', marginBottom: '20px', borderBottom: '2px solid #E8DDD4', justifyContent: 'flex-start', flexWrap: 'nowrap' }}>
          {safeColumnas.map((col) => {
            const isActive = activeTab === col;
            const isFormulaciones = String(col || '').toUpperCase() === 'FORMULACIONES';
            return (
              <button
                key={col}
                type="button"
                className={`matrix-tab-btn ${isActive ? 'active' : ''}`}
                onClick={() => onTabChange(col)}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  padding: '12px 16px',
                  minWidth: '100px',
                  borderRadius: '12px',
                  border: isActive ? '2px solid #6B3A2A' : '1px solid #e2e8f0',
                  backgroundColor: isActive ? '#fdf8f5' : '#ffffff',
                  cursor: 'pointer',
                  transition: 'all 0.2s ease',
                  boxShadow: isActive ? '0 4px 12px rgba(107, 58, 42, 0.12)' : '0 1px 2px rgba(0,0,0,0.04)',
                  flexShrink: 0
                }}
              >
                <div className="tab-icon-wrapper">
                  {renderMatrixIcon(col, isActive)}
                </div>
                <span style={{
                  fontSize: '0.8rem',
                  fontWeight: isActive ? '700' : '600',
                  color: isActive ? '#6B3A2A' : '#64748b',
                  textTransform: 'uppercase',
                  letterSpacing: '0.03em',
                  whiteSpace: 'nowrap'
                }}>
                  {isFormulaciones ? (
                    <>
                      <span className="desktop-only-inline">FORMULACIONES</span>
                      <span className="mobile-only-inline">FORM.</span>
                    </>
                  ) : (
                    col
                  )}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Checklist items for the active sub-area or sections */}
      <div className="matrix-items-list" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        {safeSecciones.map((sec, sIdx) => {
          const isCollapsed = !!collapsedSections[sIdx];
          const safeFilas = Array.isArray(sec?.filas) ? sec.filas : [];
          const secCols = Array.isArray(sec?.columnas) ? sec.columnas : null;
          const hasSectionTabs = secCols && secCols.length > 0 && !isBPMScale && !secCols.some(c => String(c || '').toUpperCase().includes('SATISFACTORIO') || String(c || '').toUpperCase().includes('OBSERVACION') || c === 'NA' || c === 'N/A');
          const currentSecTab = hasSectionTabs ? (activeSectionTabs[sIdx] || secCols[0]) : null;

          return (
            <div key={sIdx} className="section-block shadow-sm" style={{ backgroundColor: '#ffffff', borderRadius: '12px', border: '1px solid #e2e8f0', overflow: 'hidden' }}>

              {/* Accordion Header */}
              <div
                className={`section-header-bar ${isBPMScale ? 'bpm-header-container is-bpm' : ''}`}
                onClick={() => toggleSection(sIdx)}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '14px 18px',
                  backgroundColor: '#f8fafc',
                  borderBottom: isCollapsed ? 'none' : '1px solid #e2e8f0',
                  cursor: 'pointer',
                  userSelect: 'none',
                  transition: 'background-color 0.15s'
                }}
              >
                {/* Desktop View (and fallback for non-BPM mobile) */}
                <div className={isBPMScale ? 'bpm-header-desktop' : ''} style={!isBPMScale ? { display: 'flex', alignItems: 'center', gap: '10px' } : {}}>
                  <span style={{ fontSize: '0.8rem', color: '#6B3A2A', fontWeight: 'bold' }}>
                    {isCollapsed ? '▶' : '▼'}
                  </span>
                  <h5 style={{ margin: 0, color: '#1e293b', fontSize: '0.88rem', fontWeight: '700', letterSpacing: '0.04em', textTransform: 'uppercase' }}>
                    {sec?.nombre || `Sección ${sIdx + 1}`}
                  </h5>
                </div>
                
                {/* Mobile View (BPM only) */}
                {isBPMScale && (
                  <>
                    <div className="bpm-header-mobile">
                      <span style={{ color: '#7c3aed', display: 'flex', alignItems: 'center' }}>
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <rect x="4" y="2" width="16" height="20" rx="2" ry="2"></rect>
                          <path d="M9 22v-4h6v4"></path>
                          <path d="M8 6h.01"></path>
                          <path d="M16 6h.01"></path>
                          <path d="M12 6h.01"></path>
                          <path d="M12 10h.01"></path>
                          <path d="M12 14h.01"></path>
                          <path d="M16 10h.01"></path>
                          <path d="M16 14h.01"></path>
                          <path d="M8 10h.01"></path>
                          <path d="M8 14h.01"></path>
                        </svg>
                      </span>
                      <h5 style={{ margin: 0, color: '#6d28d9', fontSize: '0.88rem', fontWeight: '800', letterSpacing: '0.04em', textTransform: 'uppercase' }}>
                        {sec?.nombre || `Sección ${sIdx + 1}`}
                      </h5>
                    </div>
                    <span className="bpm-header-mobile" style={{ color: '#6d28d9', fontWeight: 'bold', fontSize: '0.9rem' }}>
                      {isCollapsed ? '▼' : '▲'}
                    </span>
                  </>
                )}
              </div>

              {/* Column Headers + Rows (when not collapsed) */}
              {!isCollapsed && (
                <div className="section-content animate-fade-in">
                  {/* Per-section scrollable tabs */}
                  {hasSectionTabs && (
                    <div className="matrix-tabs-header-section" style={{ display: 'flex', gap: '8px', overflowX: 'auto', padding: '16px 18px', backgroundColor: '#fdfdfd', borderBottom: '1px solid #e2e8f0', justifyContent: 'flex-start', flexWrap: 'nowrap' }}>
                      {secCols.map((col) => {
                        const isActive = currentSecTab === col;
                        const isFormulaciones = String(col || '').toUpperCase() === 'FORMULACIONES';
                        return (
                          <button
                            key={col}
                            type="button"
                            className={`matrix-tab-btn ${isActive ? 'active' : ''}`}
                            onClick={() => setActiveSectionTabs(prev => ({ ...prev, [sIdx]: col }))}
                            style={{
                              display: 'flex',
                              flexDirection: 'column',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: '6px',
                              padding: '10px 14px',
                              minWidth: '85px',
                              borderRadius: '10px',
                              border: isActive ? '2px solid #6B3A2A' : '1px solid #e2e8f0',
                              backgroundColor: isActive ? '#fdf8f5' : '#ffffff',
                              cursor: 'pointer',
                              transition: 'all 0.2s ease',
                              boxShadow: isActive ? '0 2px 8px rgba(107, 58, 42, 0.1)' : '0 1px 2px rgba(0,0,0,0.04)',
                              flexShrink: 0
                            }}
                          >
                            <span style={{
                              fontSize: '0.75rem',
                              fontWeight: isActive ? '700' : '600',
                              color: isActive ? '#6B3A2A' : '#64748b',
                              textTransform: 'uppercase',
                              letterSpacing: '0.03em',
                              whiteSpace: 'nowrap'
                            }}>
                              {isFormulaciones ? (
                                <>
                                  <span className="desktop-only-inline">FORMULACIONES</span>
                                  <span className="mobile-only-inline">FORM.</span>
                                </>
                              ) : (
                                col
                              )}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Column Headers Badge Row */}
                  <div className="section-column-headers" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 18px', backgroundColor: '#ffffff', borderBottom: '1px solid #f1f5f9' }}>
                    <div style={{ flex: 1 }}></div>
                    {isBPMScale ? (
                      <>
                        {/* Desktop View */}
                        <div className="bpm-col-headers-desktop">
                          {BPM_LEVELS.map(lvl => (
                            <span key={lvl.value} style={{ backgroundColor: lvl.bg, color: lvl.color, padding: '2px 8px', borderRadius: '12px', fontSize: '0.72rem', fontWeight: '700', minWidth: '34px', textAlign: 'center' }}>{lvl.label}</span>
                          ))}
                        </div>
                        {/* Mobile View */}
                        <div className="bpm-col-headers-mobile">
                          {BPM_LEVELS.map(lvl => (
                            <span key={lvl.value} style={{ backgroundColor: lvl.bg, color: lvl.color, display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '12px', fontSize: '0.85rem', fontWeight: '700', flex: lvl.value === 'NA' ? '0 0 auto' : '1', minWidth: lvl.value === 'NA' ? '50px' : '36px', height: '32px' }}>{lvl.label}</span>
                          ))}
                        </div>
                      </>
                    ) : (
                      <div style={{ display: 'flex', width: '150px', justifyContent: 'space-between', paddingRight: '4px' }}>
                        <span style={{ backgroundColor: '#d4edda', color: '#155724', padding: '2px 10px', borderRadius: '12px', fontSize: '0.75rem', fontWeight: '700', width: '42px', textAlign: 'center' }}>SÍ</span>
                        <span style={{ backgroundColor: '#f8d7da', color: '#721c24', padding: '2px 10px', borderRadius: '12px', fontSize: '0.75rem', fontWeight: '700', width: '42px', textAlign: 'center' }}>NO</span>
                        <span style={{ backgroundColor: '#e2e3e5', color: '#383d41', padding: '2px 10px', borderRadius: '12px', fontSize: '0.75rem', fontWeight: '700', width: '42px', textAlign: 'center' }}>N/A</span>
                      </div>
                    )}
                  </div>


                  {/* Item Rows */}
                  <div className="section-rows">
                    {safeFilas.map((fila, fIdx) => {
                      const answerKey = getAnswerKey(fila, sec, sIdx);
                      const currentValue = answers ? (answers[answerKey] !== undefined ? answers[answerKey] : (!hasSubareaTabs && safeSecciones.length <= 1 ? (answers[fila] || '') : '')) : '';

                      return (
                        <div key={fIdx} className="checklist-row-item" style={{ display: 'flex', flexDirection: 'column', padding: '16px 18px', borderBottom: fIdx === safeFilas.length - 1 ? 'none' : '1px solid #f1f5f9', transition: 'background-color 0.15s', gap: isBPMScale ? '12px' : '0' }}>
                          {isBPMScale ? (
                            <div className="bpm-item-container">
                              <div className="bpm-item-text">
                                <span>{fila}</span>
                                <span className="bpm-icon-mobile">
                                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                                    <polyline points="14 2 14 8 20 8"></polyline>
                                    <line x1="16" y1="13" x2="8" y2="13"></line>
                                    <line x1="16" y1="17" x2="8" y2="17"></line>
                                    <polyline points="10 9 9 9 8 9"></polyline>
                                  </svg>
                                </span>
                              </div>
                              <div className="bpm-item-buttons">
                                {BPM_LEVELS.map(lvl => {
                                  const isSelected = currentValue === lvl.value;
                                  return (
                                    <button
                                      key={lvl.value}
                                      type="button"
                                      className={`${lvl.value === 'NA' ? 'bpm-btn-na' : ''} ${isSelected ? 'mobile-selected' : ''}`}
                                      onClick={() => handleRadioChange(answerKey, isSelected ? '' : lvl.value, fila)}
                                      title={lvl.title}
                                      style={{
                                        border: isSelected ? `2px solid ${lvl.color}` : '2px solid #cbd5e1',
                                        backgroundColor: isSelected ? lvl.bg : '#ffffff',
                                        color: isSelected ? lvl.color : '#94a3b8',
                                        boxShadow: isSelected ? `0 0 0 3px ${lvl.bg}` : 'none'
                                      }}
                                    >
                                      {lvl.label}
                                    </button>
                                  );
                                })}
                              </div>
                              <div className="bpm-item-input-container">
                                <input
                                  type="text"
                                  placeholder="💬 Observación o hallazgo para este ítem (opcional)..."
                                  value={answers ? (answers[`${answerKey}__obs`] !== undefined ? answers[`${answerKey}__obs`] : (!hasSubareaTabs && safeSecciones.length <= 1 ? (answers[`${fila}__obs`] || '') : '')) : ''}
                                  onChange={(e) => {
                                    onChange(`${answerKey}__obs`, e.target.value);
                                    if (!hasSubareaTabs && safeSecciones.length <= 1 && `${answerKey}__obs` !== `${fila}__obs`) {
                                      onChange(`${fila}__obs`, e.target.value);
                                    }
                                  }}
                                />
                              </div>
                            </div>
                          ) : (
                            <>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                                <span style={{ fontSize: '0.85rem', fontWeight: '500', color: '#334155', flex: '1', lineHeight: '1.3', paddingRight: '15px' }}>{fila}</span>

                                {/* Classic SÍ / NO / N/A Radio Buttons */}
                                <div className="radio-buttons-group" style={{ display: 'flex', width: '150px', justifyContent: 'space-between', flexShrink: 0, paddingRight: '4px' }}>
                                  
                                  {/* SÍ Radio Button */}
                                  <div style={{ width: '42px', display: 'flex', justifyContent: 'center' }}>
                                    <button
                                      type="button"
                                      onClick={() => handleRadioChange(answerKey, currentValue === 'SI' ? '' : 'SI', fila)}
                                      title="Sí: Cumple"
                                      style={{
                                        width: '24px',
                                        height: '24px',
                                        borderRadius: '50%',
                                        border: currentValue === 'SI' ? '2px solid #2e7d32' : '2px solid #cbd5e1',
                                        backgroundColor: currentValue === 'SI' ? '#e8f5e9' : '#ffffff',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        cursor: 'pointer',
                                        transition: 'all 0.15s ease',
                                        padding: 0
                                      }}
                                    >
                                      {currentValue === 'SI' && (
                                        <span style={{ width: '10px', height: '10px', borderRadius: '50%', backgroundColor: '#2e7d32', display: 'block' }}></span>
                                      )}
                                    </button>
                                  </div>

                                  {/* NO Radio Button */}
                                  <div style={{ width: '42px', display: 'flex', justifyContent: 'center' }}>
                                    <button
                                      type="button"
                                      onClick={() => handleRadioChange(answerKey, currentValue === 'NO' ? '' : 'NO', fila)}
                                      title="NO: No cumple"
                                      style={{
                                        width: '24px',
                                        height: '24px',
                                        borderRadius: '50%',
                                        border: currentValue === 'NO' ? '2px solid #c62828' : '2px solid #cbd5e1',
                                        backgroundColor: currentValue === 'NO' ? '#ffebee' : '#ffffff',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        cursor: 'pointer',
                                        transition: 'all 0.15s ease',
                                        padding: 0
                                      }}
                                    >
                                      {currentValue === 'NO' && (
                                        <span style={{ width: '10px', height: '10px', borderRadius: '50%', backgroundColor: '#c62828', display: 'block' }}></span>
                                      )}
                                    </button>
                                  </div>

                                  {/* N/A Radio Button */}
                                  <div style={{ width: '42px', display: 'flex', justifyContent: 'center' }}>
                                    <button
                                      type="button"
                                      onClick={() => handleRadioChange(answerKey, currentValue === 'NA' ? '' : 'NA', fila)}
                                      title="N/A: No aplica"
                                      style={{
                                        width: '24px',
                                        height: '24px',
                                        borderRadius: '50%',
                                        border: currentValue === 'NA' ? '2px solid #616161' : '2px solid #cbd5e1',
                                        backgroundColor: currentValue === 'NA' ? '#f5f5f5' : '#ffffff',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        cursor: 'pointer',
                                        transition: 'all 0.15s ease',
                                        padding: 0
                                      }}
                                    >
                                      {currentValue === 'NA' && (
                                        <span style={{ width: '10px', height: '10px', borderRadius: '50%', backgroundColor: '#616161', display: 'block' }}></span>
                                      )}
                                    </button>
                                  </div>

                                </div>
                              </div>

                              {/* Campo de observación independiente para cada ítem */}
                              <div style={{ marginTop: '8px', width: '100%' }}>
                                <input
                                  type="text"
                                  placeholder="💬 Observación o hallazgo para este ítem (opcional)..."
                                  value={answers ? (answers[`${answerKey}__obs`] !== undefined ? answers[`${answerKey}__obs`] : (!hasSubareaTabs && safeSecciones.length <= 1 ? (answers[`${fila}__obs`] || '') : '')) : ''}
                                  onChange={(e) => {
                                    onChange(`${answerKey}__obs`, e.target.value);
                                    if (!hasSubareaTabs && safeSecciones.length <= 1 && `${answerKey}__obs` !== `${fila}__obs`) {
                                      onChange(`${fila}__obs`, e.target.value);
                                    }
                                  }}
                                  style={{
                                    width: '100%',
                                    padding: '6px 12px',
                                    fontSize: '0.78rem',
                                    borderRadius: '8px',
                                    border: '1px solid #e2e8f0',
                                    backgroundColor: '#f8fafc',
                                    outline: 'none',
                                    color: '#334155',
                                    transition: 'all 0.15s ease'
                                  }}
                                  onFocus={(e) => e.target.style.borderColor = '#6B3A2A'}
                                  onBlur={(e) => e.target.style.borderColor = '#e2e8f0'}
                                />
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Legend Bar */}
      <div className="legend-bar" style={{ display: 'flex', justifyContent: 'center', gap: '16px', padding: '12px 20px', backgroundColor: '#f8fafc', borderRadius: '10px', border: '1px solid #e2e8f0', marginTop: '24px', flexWrap: 'wrap', fontSize: '0.82rem', color: '#4b5563', fontWeight: '600' }}>
        {isBPMScale ? (
          BPM_LEVELS.map(lvl => (
            <div key={lvl.value} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ width: '20px', height: '20px', borderRadius: '6px', border: `2px solid ${lvl.color}`, backgroundColor: lvl.bg, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.72rem', fontWeight: '700', color: lvl.color }}>{lvl.label}</span>
              <span style={{ fontSize: '0.75rem' }}>{lvl.title}</span>
            </div>
          ))
        ) : (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ width: '16px', height: '16px', borderRadius: '50%', border: '2px solid #2e7d32', backgroundColor: '#e8f5e9', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#2e7d32' }}></span>
              </span>
              <span>Sí: Cumple</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ width: '16px', height: '16px', borderRadius: '50%', border: '2px solid #c62828', backgroundColor: '#ffebee', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#c62828' }}></span>
              </span>
              <span>NO: No cumple</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ width: '16px', height: '16px', borderRadius: '50%', border: '2px solid #616161', backgroundColor: '#f5f5f5', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#616161' }}></span>
              </span>
              <span>N/A: No aplica</span>
            </div>
          </>
        )}
      </div>


      {/* Live Score Summary Card */}
      {(() => {
        let liveTotal = 0;
        const liveCategorias = [];

        if (template) {
          const hasGlobalSubTabs = hasSubareaTabs && !safeSecciones.some(s => Array.isArray(s?.columnas) && s.columnas.length > 0);
          
          if (hasGlobalSubTabs && template.columnas && template.columnas.length > 0) {
            // El checklist está dividido por columnas/áreas globales (Ej: Helados, Conos, Bebidas, etc.)
            template.columnas.forEach((col) => {
              let colTotal = 0;
              let colSi = 0; 
              let colNo = 0;
              let colNa = 0;
              let colPuntos = 0;
              let isBPM = false;
              if (template.secciones) {
                template.secciones.forEach((sec, sIdx) => {
                  if (sec.filas) {
                    sec.filas.forEach(fila => {
                      colTotal++;
                      let base = fila;
                      if (template.secciones.length > 1) base = `${fila}__sec_${sIdx}`;
                      const key = `${base}__${col}`;
                      const val = answers[key] || answers[`${fila}__${col}`];
                      if (val === 'SI') colSi++;
                      else if (val === 'NO') colNo++;
                      else if (val === 'NA' || val === 'N/A') colNa++;
                      else if (['1','2','3','4','5'].includes(val)) {
                        isBPM = true;
                        colSi++; // count as answered
                        colPuntos += parseInt(val);
                      }
                    });
                  }
                });
              }
              let denom = colTotal - colNa;
              let maxPoints = isBPM ? denom * 5 : denom;
              let scoreValue = isBPM ? colPuntos : colSi;
              const por = maxPoints > 0 ? Math.round((scoreValue / maxPoints) * 100) : (scoreValue > 0 ? 100 : 0);
              liveCategorias.push({
                nombre: col,
                total: colTotal,
                si: colSi,
                no: colNo,
                na: colNa,
                puntos: colPuntos,
                maxPoints: maxPoints,
                isBPM: isBPM,
                porcentaje: por
              });
            });
          } else if (template.secciones) {
            // El checklist está dividido por Formatos/Secciones o cada sección tiene sus propias columnas
            template.secciones.forEach((sec, idx) => {
              const secCols = Array.isArray(sec.columnas) ? sec.columnas : null;
              
              if (secCols && secCols.length > 0) {
                // Esta sección tiene sus propias columnas (pestañas), crear una categoría por cada pestaña
                secCols.forEach(col => {
                  let secColTotal = 0;
                  let secColSi = 0;
                  let secColNo = 0;
                  let secColNa = 0;
                  let secColPuntos = 0;
                  let isBPM = false;
                  
                  if (sec.filas) {
                    sec.filas.forEach(fila => {
                      secColTotal++;
                      const base = `${fila}__sec_${idx}`;
                      const key = `${base}__${col}`;
                      const val = answers[key];
                      
                      if (val === 'SI') secColSi++;
                      else if (val === 'NO') secColNo++;
                      else if (val === 'NA' || val === 'N/A') secColNa++;
                      else if (['1','2','3','4','5'].includes(val)) {
                        isBPM = true;
                        secColSi++;
                        secColPuntos += parseInt(val);
                      }
                    });
                  }
                  
                  let denom = secColTotal - secColNa;
                  let maxPoints = isBPM ? denom * 5 : denom;
                  let scoreValue = isBPM ? secColPuntos : secColSi;
                  const por = maxPoints > 0 ? Math.round((scoreValue / maxPoints) * 100) : (scoreValue > 0 ? 100 : 0);
                  
                  liveCategorias.push({
                    nombre: `${sec.nombre} — ${col}`,
                    total: secColTotal,
                    si: secColSi,
                    no: secColNo,
                    na: secColNa,
                    puntos: secColPuntos,
                    maxPoints: maxPoints,
                    isBPM: isBPM,
                    porcentaje: por
                  });
                });
              } else {
                // Sección normal sin pestañas
                let secTotal = 0;
                let secSi = 0;
                let secNo = 0;
                let secNa = 0;
                let secPuntos = 0;
                let isBPM = false;
                if (sec.filas) {
                sec.filas.forEach(fila => {
                  secTotal++;
                  let base = fila;
                  if (template.secciones.length > 1) base = `${fila}__sec_${idx}`;
                  let key = base;
                  if (template?.tipo === 'matrix' && template.columnas && template.columnas.length > 0) {
                    key = `${base}__${template.columnas[0]}`;
                  }
                  
                  const val = answers[key] || answers[fila] || (template.columnas && template.columnas[0] ? answers[`${fila}__${template.columnas[0]}`] : null);
                  
                  if (val === 'SI') secSi++;
                  else if (val === 'NO') secNo++;
                  else if (val === 'NA' || val === 'N/A') secNa++;
                  else if (['1','2','3','4','5'].includes(val)) {
                    isBPM = true;
                    secSi++; // count as answered
                    secPuntos += parseInt(val);
                  }
                });
              }
              let denom = secTotal - secNa;
              let maxPoints = isBPM ? denom * 5 : denom;
              let scoreValue = isBPM ? secPuntos : secSi;
              const por = maxPoints > 0 ? Math.round((scoreValue / maxPoints) * 100) : (scoreValue > 0 ? 100 : 0);
              liveCategorias.push({
                nombre: sec.nombre || `Formato / Área ${idx + 1}`,
                total: secTotal,
                si: secSi,
                no: secNo,
                na: secNa,
                puntos: secPuntos,
                maxPoints: maxPoints,
                isBPM: isBPM,
                porcentaje: por
              });
              }
            });
          }
        }

        return (
          <div className="live-score-container" style={{ marginTop: '24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#FAF6F0', padding: '14px 20px', borderRadius: '12px', border: '2px solid #6B3A2A', flexWrap: 'wrap', gap: '10px' }}>
              <div style={{ fontWeight: '900', color: '#6B3A2A', fontSize: '1.05rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '1.3rem' }}>📊</span> CALIFICACIÓN SEPARADA POR ÁREAS / FORMATOS (EN TIEMPO REAL)
              </div>
              <div style={{ fontSize: '0.82rem', color: '#6B3A2A', fontWeight: '700', backgroundColor: '#F3E9E0', padding: '6px 12px', borderRadius: '8px' }}>
                ✅ Evaluado por separado (sin sumar todo en un general)
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '16px' }}>
              {liveCategorias.map((cat, index) => {
                let col = '#15803D';
                let bg = '#DCFCE7';
                let borderCol = '#86EFAC';
                let badgeText = '🟢 Satisfactorio';
                if (cat.porcentaje < 70) { col = '#991B1B'; bg = '#FEE2E2'; borderCol = '#FECACA'; badgeText = '🔴 Crítico'; }
                else if (cat.porcentaje < 90) { col = '#92400E'; bg = '#FEF3C7'; borderCol = '#FDE68A'; badgeText = '🟡 Regular'; }

                return (
                  <div key={index} className="area-score-card animate-fade-in shadow-sm" style={{ backgroundColor: '#ffffff', borderRadius: '14px', border: `2px solid ${borderCol}`, padding: '18px', display: 'flex', flexDirection: 'column', gap: '14px', position: 'relative', overflow: 'hidden' }}>
                    {/* Header del Formato/Área */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px', borderBottom: '1px solid #f1f5f9', paddingBottom: '12px' }}>
                      <div>
                        <span style={{ fontSize: '0.75rem', fontWeight: '800', color: '#888', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                          ÁREA / FORMATO #{index + 1}
                        </span>
                        <h4 style={{ margin: '3px 0 0 0', fontSize: '1.15rem', fontWeight: '900', color: '#1e293b', wordBreak: 'break-word' }}>
                          {cat.nombre}
                        </h4>
                      </div>
                      <div style={{ backgroundColor: bg, color: col, fontWeight: '900', fontSize: '1.25rem', padding: '6px 16px', borderRadius: '25px', border: `2px solid ${col}`, flexShrink: 0, display: 'flex', alignItems: 'center' }}>
                        <span>{cat.porcentaje}%</span>
                      </div>
                    </div>

                    {/* Desglose numérico por separado */}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px', textAlign: 'center' }}>
                      <div style={{ backgroundColor: '#f8fafc', padding: '10px 4px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                        <div style={{ fontSize: '0.7rem', color: '#64748b', fontWeight: '700', textTransform: 'uppercase' }}>Items</div>
                        <div style={{ fontSize: '1.15rem', fontWeight: '800', color: '#1e293b', marginTop: '2px' }}>{cat.total}</div>
                      </div>
                      <div style={{ backgroundColor: '#f0fdf4', padding: '10px 4px', borderRadius: '8px', border: '1px solid #bbf7d0' }}>
                        <div style={{ fontSize: '0.7rem', color: '#166534', fontWeight: '700', textTransform: 'uppercase' }}>{cat.isBPM ? 'Puntos' : 'Cumple'}</div>
                        <div style={{ fontSize: '1.15rem', fontWeight: '800', color: '#15803d', marginTop: '2px' }}>{cat.isBPM ? cat.puntos : cat.si}</div>
                      </div>
                      <div style={{ backgroundColor: cat.isBPM ? '#fefce8' : '#fef2f2', padding: '10px 4px', borderRadius: '8px', border: cat.isBPM ? '1px solid #fef08a' : '1px solid #fecaca' }}>
                        <div style={{ fontSize: '0.7rem', color: cat.isBPM ? '#854d0e' : '#991b1b', fontWeight: '700', textTransform: 'uppercase' }}>{cat.isBPM ? 'Max Pts' : 'No Cumple'}</div>
                        <div style={{ fontSize: '1.15rem', fontWeight: '800', color: cat.isBPM ? '#a16207' : '#dc2626', marginTop: '2px' }}>{cat.isBPM ? cat.maxPoints : cat.no}</div>
                      </div>
                      <div style={{ backgroundColor: '#f1f5f9', padding: '10px 4px', borderRadius: '8px', border: '1px solid #cbd5e1' }}>
                        <div style={{ fontSize: '0.7rem', color: '#475569', fontWeight: '700', textTransform: 'uppercase' }}>N/A</div>
                        <div style={{ fontSize: '1.15rem', fontWeight: '800', color: '#64748b', marginTop: '2px' }}>{cat.na}</div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.78rem', color: '#64748b', fontStyle: 'italic', borderTop: '1px dashed #e2e8f0', paddingTop: '10px' }}>
                      <span>Evaluados en {cat.nombre}: {cat.si + cat.no} / {cat.total - cat.na}</span>
                      <span style={{ fontWeight: '800', color: col, fontSize: '0.85rem' }}>{badgeText}</span>
                    </div>
                  </div>
                );
              })}
            </div>

            <div style={{ fontSize: '0.75rem', color: '#64748b', fontStyle: 'italic', textAlign: 'right' }}>
              * Fórmula por Área/Formato: Satisfactorio × 100 / (Total Aspectos en esta Área - No Aplica en esta Área)
            </div>
          </div>
        );
      })()}

      {/* Sección Integrada de Evidencias Fotográficas Múltiples del Checklist */}
      {onMultiFileUpload && (
        <div className="matrix-evidencias-box" style={{ marginTop: '26px', padding: '18px', backgroundColor: '#EFF6FF', borderRadius: '14px', border: '2px dashed #3B82F6' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '14px' }}>
            <div>
              <h4 style={{ margin: 0, color: '#1E3A8A', fontSize: '1.05rem', fontWeight: '800', display: 'flex', alignItems: 'center', gap: '8px' }}>
                📸 Evidencias Fotográficas del Checklist ({evidenciasList?.length || 0} adjuntas)
              </h4>
              <p style={{ margin: '4px 0 0 0', fontSize: '0.82rem', color: '#3B82F6', fontWeight: '600' }}>
                Puedes adjuntar varias fotos simultáneamente (ej. 5 o más evidencias de hallazgos en este checklist).
              </p>
            </div>
            <div>
              <input
                id="upload-evidencias-matrix"
                type="file"
                accept=".png,.jpg,.jpeg,image/png,image/jpeg,application/pdf"
                multiple
                onChange={onMultiFileUpload}
                style={{ display: 'none' }}
              />
              <button
                type="button"
                onClick={() => document.getElementById('upload-evidencias-matrix')?.click()}
                disabled={evidenciasUploading}
                style={{
                  background: '#2563EB',
                  color: '#FFF',
                  border: 'none',
                  padding: '10px 18px',
                  borderRadius: '10px',
                  fontWeight: '800',
                  fontSize: '0.88rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  boxShadow: '0 2px 6px rgba(37,99,235,0.3)',
                  transition: 'all 0.2s'
                }}
              >
                {evidenciasUploading ? '⌛ Cargando...' : '➕ Adjuntar Evidencias (Subir 5+ fotos)'}
              </button>
            </div>
          </div>

          {Array.isArray(evidenciasList) && evidenciasList.length > 0 ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))', gap: '12px', marginTop: '14px' }}>
              {evidenciasList.map((ev, idx) => (
                <div key={ev.id || idx} style={{ backgroundColor: '#FFF', border: '1px solid #BFDBFE', borderRadius: '10px', padding: '8px', display: 'flex', flexDirection: 'column', alignItems: 'center', position: 'relative', boxShadow: '0 1px 3px rgba(0,0,0,0.05)' }}>
                  <button
                    type="button"
                    onClick={() => onRemoveEvidencia && onRemoveEvidencia(idx)}
                    style={{ position: 'absolute', top: '4px', right: '4px', background: '#EF4444', color: '#FFF', border: 'none', borderRadius: '50%', width: '22px', height: '22px', fontSize: '0.75rem', fontWeight: 'bold', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 2 }}
                    title="Eliminar evidencia"
                  >
                    ×
                  </button>
                  {ev.url && (ev.url.match(/\.(jpeg|jpg|gif|png|webp|bmp)$/i) || ev.url.includes('/uploads/')) ? (
                    <div style={{ width: '100%', height: '80px', borderRadius: '6px', overflow: 'hidden', marginBottom: '6px', backgroundColor: '#F1F5F9' }}>
                      <img src={ev.url} alt={`Evidencia ${idx + 1}`} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    </div>
                  ) : (
                    <div style={{ width: '100%', height: '80px', borderRadius: '6px', backgroundColor: '#E2E8F0', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.8rem', marginBottom: '6px' }}>
                      📄
                    </div>
                  )}
                  <span style={{ fontSize: '0.72rem', fontWeight: '700', color: '#1E293B', width: '100%', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', textAlign: 'center' }}>
                    {ev.nombre || `Foto ${idx + 1}`}
                  </span>
                  <a href={ev.url} target="_blank" rel="noreferrer" style={{ fontSize: '0.7rem', color: '#2563EB', textDecoration: 'underline', marginTop: '2px', fontWeight: '600' }}>
                    Ver foto
                  </a>
                </div>
              ))}
            </div>
          ) : (
            <div style={{ textAlign: 'center', padding: '16px 10px', color: '#60A5FA', fontSize: '0.85rem', fontWeight: '600' }}>
              No hay fotografías adjuntas al checklist. Pulsa en "➕ Adjuntar Evidencias (Subir 5+ fotos)" para cargar múltiples evidencias.
            </div>
          )}
        </div>
      )}

      {/* General Observations & Save Progress Button */}
      <div className="observations-save-section" style={{ marginTop: '24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <div className="form-group" style={{ margin: 0 }}>
          <label htmlFor="matrix-observaciones" style={{ display: 'block', fontSize: '0.88rem', fontWeight: '700', color: '#1e293b', marginBottom: '8px' }}>
            Observaciones generales (opcional)
          </label>
          <textarea
            id="matrix-observaciones"
            className="form-textarea"
            rows={3}
            placeholder="Escriba aquí tus observaciones..."
            value={observaciones || ''}
            onChange={(e) => onObservacionesChange && onObservacionesChange(e.target.value)}
            style={{ width: '100%', padding: '12px', borderRadius: '10px', border: '1px solid #cbd5e1', fontSize: '0.88rem', outline: 'none', transition: 'border-color 0.2s', fontFamily: 'inherit' }}
          />
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '4px' }}>
          <button
            type="button"
            onClick={onSaveProgress}
            disabled={savingProgress}
            className="btn-guardar-progreso"
            style={{
              backgroundColor: '#6B3A2A',
              color: '#ffffff',
              border: 'none',
              padding: '12px 28px',
              borderRadius: '10px',
              fontSize: '0.9rem',
              fontWeight: '700',
              cursor: savingProgress ? 'not-allowed' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              boxShadow: '0 4px 12px rgba(107, 58, 42, 0.2)',
              transition: 'all 0.2s ease',
              justifyContent: 'center',
              opacity: savingProgress ? 0.7 : 1
            }}
          >
            <span>💾</span> {savingProgress ? 'Guardando...' : 'Guardar en Celular / Servidor'}
          </button>
        </div>
      </div>

      <style jsx>{`
        .checklist-row-item:hover {
          background-color: #f8fafc;
        }
        .section-header-bar:hover {
          background-color: #f1f5f9 !important;
        }
        @media (max-width: 600px) {
          .btn-guardar-progreso {
            width: 100% !important;
          }
          .matrix-tab-btn {
            min-width: 80px !important;
            padding: 10px 12px !important;
          }
          .section-column-headers, .checklist-row-item {
            padding-left: 12px !important;
            padding-right: 12px !important;
          }
        }
      `}</style>
    </div>
  );
};

const SimpleChecklistForm = ({ template, answers, onChange }) => {
  return null;
};

function SearchableCategorySelect({ categories, selectedId, onChange, areaId }) {
  const [searchTerm, setSearchTerm] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [activeParentId, setActiveParentId] = useState(null);
  const containerRef = useRef(null);

  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  // Reset drill-down level when area changes
  useEffect(() => {
    setActiveParentId(null);
  }, [areaId]);

  // Filter categories by area inspectora
  const safeCategories = Array.isArray(categories) ? categories : [];
  const filtered = safeCategories.filter(c => c && c.area_id === parseInt(areaId));

  // Helper to build full hierarchical path
  const getCategoryFullPath = (catId) => {
    const path = [];
    let current = filtered.find(c => c && c.id === catId);
    while (current) {
      path.unshift(current.nombre || 'Sin nombre');
      current = filtered.find(c => c && c.id === current.padre_id);
    }
    return path.join(' › ');
  };

  // Find currently selected option
  const selectedCat = filtered.find(c => c && String(c.id) === String(selectedId));
  const selectedFullPath = selectedCat ? getCategoryFullPath(selectedCat.id) : '';

  // Breadcrumbs for drill-down navigation
  const crumbs = [];
  let curr = filtered.find(c => c && c.id === activeParentId);
  while (curr) {
    crumbs.unshift(curr);
    curr = filtered.find(c => c && c.id === curr.padre_id);
  }

  // Determine which options to show
  let visibleOptions = [];
  if (searchTerm) {
    // Search mode: Flat list of matching categories
    visibleOptions = filtered
      .filter(c => c && (c.nombre || '').toLowerCase().includes(searchTerm.toLowerCase()))
      .map(c => ({
        ...c,
        fullPath: getCategoryFullPath(c.id),
        hasChildren: filtered.some(child => child && child.padre_id === c.id)
      }));
  } else {
    // Drill-down mode: direct children of activeParentId
    visibleOptions = filtered
      .filter(c => c && (activeParentId ? c.padre_id === activeParentId : !c.padre_id))
      .map(c => ({
        ...c,
        fullPath: c.nombre || 'Sin nombre',
        hasChildren: filtered.some(child => child && child.padre_id === c.id)
      }));
  }

  return (
    <div className="searchable-select-container" ref={containerRef} style={{ position: 'relative' }}>
      <div
        className="searchable-select-trigger"
        onClick={() => {
          setIsOpen(!isOpen);
          if (!isOpen) {
            // When opening, show either parent of selected or root
            if (selectedCat && selectedCat.padre_id) {
              setActiveParentId(selectedCat.padre_id);
            } else {
              setActiveParentId(null);
            }
          }
        }}
        style={{
          padding: '10px 14px',
          border: '1px solid var(--color-border)',
          borderRadius: 'var(--radius-md)',
          backgroundColor: '#fff',
          cursor: 'pointer',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontSize: '0.85rem',
          minHeight: '38px',
          boxSizing: 'border-box'
        }}
      >
        <span style={{ color: selectedCat ? '#333' : '#777' }}>
          {selectedCat ? selectedFullPath : '-- Seleccionar Categoría --'}
        </span>
        <span style={{ fontSize: '0.75rem', color: '#999' }}>{isOpen ? '▲' : '▼'}</span>
      </div>

      {isOpen && (
        <div
          className="searchable-select-dropdown"
          style={{
            position: 'absolute',
            top: '100%',
            left: 0,
            right: 0,
            zIndex: 9999,
            backgroundColor: '#fff',
            border: '1px solid var(--color-border)',
            borderRadius: 'var(--radius-md)',
            marginTop: '4px',
            boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
            maxHeight: '300px',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden'
          }}
        >
          <input
            type="text"
            className="searchable-select-input"
            placeholder="Escribe para buscar..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            autoFocus
            onClick={e => e.stopPropagation()}
            style={{
              padding: '10px 12px',
              border: 'none',
              borderBottom: '1px solid var(--color-border-light)',
              outline: 'none',
              fontSize: '0.85rem',
              width: '100%',
              boxSizing: 'border-box'
            }}
          />

          {/* Breadcrumbs for easy drill-down navigation */}
          {!searchTerm && (
            <div
              className="maint-breadcrumbs"
              style={{
                padding: '8px 12px',
                backgroundColor: '#fafafa',
                borderBottom: '1px solid #eee',
                fontSize: '0.72rem',
                color: '#666',
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
                flexWrap: 'wrap',
                textAlign: 'left'
              }}
            >
              <span
                style={{ cursor: 'pointer', color: 'var(--color-primary)', fontWeight: !activeParentId ? 'bold' : 'normal' }}
                onClick={() => setActiveParentId(null)}
              >
                Categorías
              </span>
              {crumbs.map((c, idx) => (
                <span key={c.id} style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <span>›</span>
                  <span
                    style={{
                      cursor: 'pointer',
                      color: idx === crumbs.length - 1 ? '#333' : 'var(--color-primary)',
                      fontWeight: idx === crumbs.length - 1 ? 'bold' : 'normal'
                    }}
                    onClick={() => setActiveParentId(c.id)}
                  >
                    {c.nombre}
                  </span>
                </span>
              ))}
            </div>
          )}

          <div className="searchable-select-options" style={{ overflowY: 'auto', flex: 1, maxHeight: '200px' }}>
            {visibleOptions.length === 0 ? (
              <div style={{ padding: '12px', fontSize: '0.8rem', color: '#999', textAlign: 'center' }}>
                No se encontraron categorías
              </div>
            ) : (
              visibleOptions.map(cat => (
                <div
                  key={cat.id}
                  onClick={() => {
                    if (searchTerm) {
                      // Select directly in search mode
                      onChange(String(cat.id));
                      setIsOpen(false);
                      setSearchTerm('');
                    } else if (cat.hasChildren) {
                      // Drill down if it has children
                      setActiveParentId(cat.id);
                    } else {
                      // Select leaf node
                      onChange(String(cat.id));
                      setIsOpen(false);
                    }
                  }}
                  style={{
                    padding: '10px 12px',
                    cursor: 'pointer',
                    fontSize: '0.82rem',
                    backgroundColor: String(selectedId) === String(cat.id) ? '#fdf8f3' : 'transparent',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    borderBottom: '1px solid #f0f0f0',
                    textAlign: 'left'
                  }}
                  className="searchable-option"
                  onMouseEnter={e => e.currentTarget.style.backgroundColor = '#fdf8f3'}
                  onMouseLeave={e => e.currentTarget.style.backgroundColor = String(selectedId) === String(cat.id) ? '#fdf8f3' : 'transparent'}
                >
                  <span style={{ fontWeight: String(selectedId) === String(cat.id) ? 'bold' : 'normal', color: '#333' }}>
                    {cat.fullPath}
                  </span>
                  {!searchTerm && cat.hasChildren && (
                    <span style={{ fontSize: '0.72rem', color: '#999', backgroundColor: '#f0f0f0', padding: '2px 6px', borderRadius: '10px' }}>
                      ver subcategorías »
                    </span>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function VisitasPage() {
  const [visitas, setVisitas] = useState([]);
  const [areas, setAreas] = useState([]);
  const [tiposVisita, setTiposVisita] = useState([]);
  const [plantillas, setPlantillas] = useState([]);
  const [pdvs, setPdvs] = useState([]);
  const [users, setUsers] = useState([]);
  const [categorias, setCategorias] = useState([]);
  const [selectedCategoriaId, setSelectedCategoriaId] = useState('');
  const [searchTermVisita, setSearchTermVisita] = useState('');
  const [selectedAreaFilter, setSelectedAreaFilter] = useState('all');
  const [fechaDesdeVisita, setFechaDesdeVisita] = useState('');
  const [fechaHastaVisita, setFechaHastaVisita] = useState('');
  const [histPage, setHistPage] = useState(1);
  const HIST_PAGE_SIZE = 15;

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

  // safeParseCampos and safeParseAnswers are now defined at module level (before calculateVisitScore)
  // so they can be used both here inside the component and by module-level helper functions.

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [currentUser, setCurrentUser] = useState(null);
  const [userRole, setUserRole] = useState(null);
  const [offlineQueueCount, setOfflineQueueCount] = useState(0);
  const [isSyncingOffline, setIsSyncingOffline] = useState(false);

  // Active navigation tab: 'pending_tasks', 'awaiting_approval', 'list', 'new'
  const [activeTab, setActiveTab] = useState('list');

  // Form states (Creating directly)
  const [selectedPdvId, setSelectedPdvId] = useState('');
  const [selectedAreaId, setSelectedAreaId] = useState('');
  const [selectedTipoId, setSelectedTipoId] = useState('');
  const [activePlantilla, setActivePlantilla] = useState(null);
  const [activeMatrixTab, setActiveMatrixTab] = useState('');

  // Execution states
  const [activeExecutionVisit, setActiveExecutionVisit] = useState(null);
  const [formAnswers, setFormAnswers] = useState({});
  const [formObservaciones, setFormObservaciones] = useState('');
  const [formRepuestos, setFormRepuestos] = useState('');
  const [formHallazgos, setFormHallazgos] = useState('');
  const [formAccionesCorrectivas, setFormAccionesCorrectivas] = useState('');
  const [auxiliarSignature, setAuxiliarSignature] = useState('');
  const [savingProgress, setSavingProgress] = useState(false);

  // Applicant details and PDV signature states
  const [solicitanteNombre, setSolicitanteNombre] = useState('');
  const [solicitanteDocumento, setSolicitanteDocumento] = useState('');
  const [solicitanteTelefono, setSolicitanteTelefono] = useState('');
  const [firmaPdv, setFirmaPdv] = useState('');

  // Jefe Approval states
  const [jefeComments, setJefeComments] = useState('');
  const [jefeSignature, setJefeSignature] = useState('');
  const [isApproving, setIsApproving] = useState(false);

  // Checklist Template Editor states
  const [editingTemplateId, setEditingTemplateId] = useState('');
  const [templateFields, setTemplateFields] = useState([]);
  const [templateNombre, setTemplateNombre] = useState('');
  const [templateDescripcion, setTemplateDescripcion] = useState('');
  const [templateHistorial, setTemplateHistorial] = useState([]);
  const [guardarComoNuevaVersion, setGuardarComoNuevaVersion] = useState(true);
  const [notaVersion, setNotaVersion] = useState('');
  const [showVersionModal, setShowVersionModal] = useState(false);
  const [isSavingTemplate, setIsSavingTemplate] = useState(false);
  const [newFieldType, setNewFieldType] = useState('checkbox');
  const [newFieldRequired, setNewFieldRequired] = useState(true);
  const [newFieldLabel, setNewFieldLabel] = useState('');
  const [showVisitChecklistModal, setShowVisitChecklistModal] = useState(false);
  const [editingVisitCampos, setEditingVisitCampos] = useState([]);

  // File Upload states
  const [antesFile, setAntesFile] = useState(null);
  const [antesUrl, setAntesUrl] = useState('');
  const [antesUploading, setAntesUploading] = useState(false);

  const [despuesFile, setDespuesFile] = useState(null);
  const [despuesUrl, setDespuesUrl] = useState('');
  const [despuesUploading, setDespuesUploading] = useState(false);

  const [soporteFile, setSoporteFile] = useState(null);
  const [soporteUrl, setSoporteUrl] = useState('');
  const [soporteUploading, setSoporteUploading] = useState(false);

  const [evidenciasList, setEvidenciasList] = useState([]); // Lista multi-imagen para Calidad e Inspecciones
  const [evidenciasUploading, setEvidenciasUploading] = useState(false);

  // Equipment selection and scanning states
  const [equipoId, setEquipoId] = useState('');
  const [equipoData, setEquipoData] = useState(null);
  const [equipoSearchLoading, setEquipoSearchLoading] = useState(false);
  const [equipoSearchError, setEquipoSearchError] = useState('');
  const [equiposSugeridosVisita, setEquiposSugeridosVisita] = useState([]);
  const [isScanningEquipo, setIsScanningEquipo] = useState(false);
  const [scannerInstance, setScannerInstance] = useState(null);
  const [scannerLoaded, setScannerLoaded] = useState(false);

  const [submitLoading, setSubmitLoading] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submitSuccess, setSubmitSuccess] = useState('');

  // Selected visit details modal
  const [selectedVisit, setSelectedVisit] = useState(null);
  const [modalTab, setModalTab] = useState('general');

  const checkOfflineQueue = () => {
    try {
      const q = JSON.parse(localStorage.getItem('crepes_offline_sync_queue') || '[]');
      setOfflineQueueCount(Array.isArray(q) ? q.length : 0);
    } catch (e) {
      setOfflineQueueCount(0);
    }
  };

  const syncOfflineQueue = async () => {
    try {
      const q = JSON.parse(localStorage.getItem('crepes_offline_sync_queue') || '[]');
      if (!Array.isArray(q) || q.length === 0) return;
      setIsSyncingOffline(true);
      let syncedCount = 0;
      const remainingQueue = [];
      for (const item of q) {
        try {
          const isCreation = Boolean(item.is_creation_direct);
          const method = isCreation ? 'POST' : 'PUT';
          const { is_creation_direct, ...cleanPayload } = item;
          const res = await fetch('/api/visitas', {
            method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(cleanPayload),
          });
          if (res.ok) {
            syncedCount++;
          } else {
            remainingQueue.push(item);
          }
        } catch (err) {
          remainingQueue.push(item);
        }
      }
      localStorage.setItem('crepes_offline_sync_queue', JSON.stringify(remainingQueue));
      setOfflineQueueCount(remainingQueue.length);
      if (syncedCount > 0) {
        triggerAlert('🟢 Sincronización Exitosa', `Se han enviado y guardado en el servidor ${syncedCount} auditoría(s) que tenías en memoria offline.`, 'success');
        loadData();
      } else if (remainingQueue.length > 0) {
        triggerAlert('⚠️ Sin Conexión al Servidor', 'No se pudo contactar al servidor en este intento. Tus auditorías siguen guardadas de forma segura y podrás sincronizar cuando recuperes el internet.', 'info');
      }
    } catch (e) {
      console.error('Error syncing offline queue:', e);
    } finally {
      setIsSyncingOffline(false);
    }
  };

  const saveToOfflineQueue = (payload) => {
    try {
      const q = JSON.parse(localStorage.getItem('crepes_offline_sync_queue') || '[]');
      q.push({ ...payload, offline_saved_at: new Date().toISOString() });
      localStorage.setItem('crepes_offline_sync_queue', JSON.stringify(q));
      setOfflineQueueCount(q.length);
      if (activeExecutionVisit) {
        localStorage.removeItem(`crepes_offline_draft_${activeExecutionVisit.id}`);
      }
      setActiveExecutionVisit(null);
      triggerAlert(
        '📱 Auditoría Guardada Sin Conexión (Offline)',
        'Tu teléfono no tiene conexión a Internet o el servidor no responde en este momento. Hemos guardado tu auditoría completa, firmas y fotos en la cola offline de tu celular de manera 100% segura. En cuanto recuperes señal de Wi-Fi o red móvil, pulsa el botón naranja "🔄 Sincronizar Ahora" arriba para subirla al servidor.',
        'info'
      );
    } catch (e) {
      triggerAlert('Error Crítico', 'La memoria de tu teléfono está llena o bloqueó el almacenamiento de borrador sin conexión. ' + e.message, 'error');
    }
  };

  const isTechnicalArea = (areaId) => {
    const area = areas.find(a => a.id === parseInt(areaId));
    return area ? area.tipo_flujo === 'tecnico' : false;
  };

  const getAreaIdFromRol = (rolId) => {
    const rol = parseInt(rolId);
    if (rol === 1) return 'admin'; // Admin has master override
    if (rol === 2 || rol === 10) return 1; // Coordinator / Auxiliar Operaciones -> Operaciones
    if (rol === 3 || rol === 11) return 2; // SST / Auxiliar SST -> SST
    if (rol === 4 || rol === 12) return 3; // Mantenimiento / Auxiliar Mantenimiento -> Mantenimiento
    if (rol === 5 || rol === 13) return 4; // Calidad / Auxiliar Calidad -> Calidad
    if (rol === 6 || rol === 14) return 5; // VRH / Auxiliar VRH -> VRH
    if (rol === 7 || rol === 15) return 6; // Formación / Auxiliar Formación -> Formación
    if (rol === 9 || rol === 16) return 7; // Jefe Sistemas / Auxiliar Sistemas -> Sistemas
    return null;
  };

  const isUserAuxiliar = (rolId) => {
    return [10, 11, 12, 13, 14, 15, 16].includes(parseInt(rolId));
  };

  const isUserJefe = (rolId) => {
    return [3, 4, 5, 6, 7, 9].includes(parseInt(rolId));
  };

  const loadData = async () => {
    try {
      setLoading(true);
      setError('');

      const resVisitas = await fetch('/api/visitas');
      if (!resVisitas.ok) throw new Error('Error al cargar visitas');
      const dataVisitas = await resVisitas.json();

      let combinedVisitas = [...(dataVisitas.visitas || [])];

      // Cargar también los tickets de mantenimiento/sistemas asignados para el área "Modo Visita"
      try {
        const resMt = await fetch('/api/mantenimientos');
        if (resMt.ok) {
          const dataMt = await resMt.json();
          const mtList = dataMt.mantenimientos || dataMt.tickets || [];
          const mappedMt = mtList
            .filter(m => ['Pendiente', 'Asignado', 'En proceso', 'Por Aprobar'].includes(m.estado))
            .map(m => {
              let stMap = 'pendiente';
              if (m.estado === 'En proceso' || m.estado === 'Por Aprobar') stMap = 'en_progreso';

              return {
                ...m,
                id: m.id, // MT-xxxx o ST-xxxx
                fecha: m.fecha_programada || (m.fecha_registro ? m.fecha_registro.split(' ')[0] : (m.created_at ? m.created_at.split(' ')[0] : '')),
                pdv_nombre: m.pdv_nombre || (m.equipo_nombre ? `Equipo: ${m.equipo_nombre}` : 'Soporte / Visita Técnica'),
                ciudad_nombre: m.ciudad_nombre || 'N/A',
                area_nombre: m.prefijo === 'ST' ? 'Sistemas / Tecnología (ST)' : 'Mantenimiento Técnico (MT)',
                area_color: m.prefijo === 'ST' ? '#6B3A2A' : '#D97706',
                tipo_visita_nombre: `Ticket ${m.id} · ${m.tipo_mantenimiento || 'Soporte Correctivo'}`,
                observaciones: m.descripcion || m.observaciones || 'Visita asignada para atención en punto',
                estado: stMap,
                estado_original: m.estado,
                origen: 'mantenimiento'
              };
            });
          combinedVisitas = [...combinedVisitas, ...mappedMt];
        }
      } catch (errMt) {
        console.warn('Error cargando mantenimientos asignados en Modo Visita:', errMt);
      }

      setVisitas(combinedVisitas);
      setAreas(dataVisitas.areas);
      setTiposVisita(dataVisitas.tiposVisita);
      setPlantillas(dataVisitas.plantillas);
      setCategorias(dataVisitas.categorias || []);

      // Load PDVs
      const resPdvs = await fetch('/api/pdv');
      if (resPdvs.ok) {
        const dataPdvs = await resPdvs.json();
        setPdvs(dataPdvs.pdvs);
        if (dataPdvs.pdvs.length > 0) {
          setSelectedPdvId(String(dataPdvs.pdvs[0].id));
        }
      }

      // Load Users for responsible list
      const resUsers = await fetch('/api/users');
      if (resUsers.ok) {
        const dataUsers = await resUsers.json();
        setUsers(dataUsers.users);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    const storedUser = localStorage.getItem('user');
    if (storedUser) {
      try {
        const u = JSON.parse(storedUser);
        setCurrentUser(u);
        setUserRole(parseInt(u.rol_id));

        // Determinate active tab based on role or URL parameter
        const queryTab = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('tab') : null;
        if (queryTab) {
          setActiveTab(queryTab);
        } else if (isUserAuxiliar(u.rol_id)) {
          setActiveTab('pending_tasks');
        } else if (isUserJefe(u.rol_id)) {
          setActiveTab('awaiting_approval');
        } else {
          setActiveTab('list');
        }

        // Pre-select area
        const mappedArea = getAreaIdFromRol(u.rol_id);
        if (mappedArea && mappedArea !== 'admin') {
          setSelectedAreaId(String(mappedArea));
        }
      } catch (e) { }
    }

    const handleSidebarNav = (e) => {
      if (e.detail && e.detail.base === '/visitas') {
        setActiveExecutionVisit(null);
        if (e.detail.tab) {
          setActiveTab(e.detail.tab);
        } else {
          try {
            const u = JSON.parse(localStorage.getItem('user') || '{}');
            if (isUserAuxiliar(u.rol_id)) setActiveTab('pending_tasks');
            else if (isUserJefe(u.rol_id)) setActiveTab('awaiting_approval');
            else setActiveTab('list');
          } catch (err) {
            setActiveTab('list');
          }
        }
      }
    };
    const handlePopState = () => {
      const qTab = new URLSearchParams(window.location.search).get('tab');
      if (qTab) {
        setActiveExecutionVisit(null);
        setActiveTab(qTab);
      }
    };
    window.addEventListener('crepes-sidebar-nav', handleSidebarNav);
    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('crepes-sidebar-nav', handleSidebarNav);
      window.removeEventListener('popstate', handlePopState);
    };
  }, []);

  useEffect(() => {
    setHistPage(1);
  }, [searchTermVisita, selectedAreaFilter, fechaDesdeVisita, fechaHastaVisita]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const pendingCnt = visitas.filter(v => ['pendiente', 'en_progreso', 'devuelta'].includes(v.estado)).length;
    const approvalCnt = visitas.filter(v => v.estado === 'finalizada').length;
    window.dispatchEvent(new CustomEvent('crepes-visitas-counts', {
      detail: { approval: approvalCnt, pending: pendingCnt }
    }));
  }, [visitas]);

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

  useEffect(() => {
    checkOfflineQueue();
    const handleOnline = () => {
      syncOfflineQueue();
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, []);

  // Auto-guardado en borrador de respuestas en el dispositivo móvil (para protección offline o pérdida accidental de señal)
  useEffect(() => {
    if (activeExecutionVisit && Object.keys(formAnswers).length > 0) {
      const draftKey = `crepes_offline_draft_${activeExecutionVisit.id}`;
      try {
        localStorage.setItem(draftKey, JSON.stringify({
          formAnswers,
          formObservaciones,
          formRepuestos,
          formHallazgos,
          formAccionesCorrectivas,
          evidenciasList,
          solicitanteNombre,
          solicitanteDocumento,
          solicitanteTelefono,
          timestamp: new Date().toISOString()
        }));
      } catch (e) { }
    }
  }, [activeExecutionVisit, formAnswers, formObservaciones, formRepuestos, formHallazgos, formAccionesCorrectivas, solicitanteNombre, solicitanteDocumento, solicitanteTelefono]);

  // Auto-open visit details if redirected from Reports or another module
  useEffect(() => {
    const targetId = localStorage.getItem('target_visita_id');
    if (targetId && visitas.length > 0 && plantillas.length > 0) {
      const found = visitas.find(v => String(v.id) === String(targetId));
      if (found) {
        handleOpenVisitDetails(found);
        localStorage.removeItem('target_visita_id');
      }
    }
  }, [visitas, plantillas]);

  // Dynamically load the CDN html5-qrcode scanner library
  useEffect(() => {
    if (window.Html5QrcodeScanner) {
      setScannerLoaded(true);
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://unpkg.com/html5-qrcode';
    script.async = true;
    script.onload = () => {
      setScannerLoaded(true);
      console.log('📷 Html5Qrcode library loaded successfully on Visitas.');
    };
    script.onerror = () => {
      console.error('Failed to load Html5Qrcode on Visitas.');
    };
    document.body.appendChild(script);

    return () => {
      if (script.parentNode) {
        document.body.removeChild(script);
      }
    };
  }, []);

  // Clean up scanner on unmount
  useEffect(() => {
    return () => {
      if (scannerInstance) {
        scannerInstance.clear().catch(e => console.error('Error clearing scanner:', e));
      }
    };
  }, [scannerInstance]);

  // Pre-select first type of visit when area changes
  useEffect(() => {
    if (selectedAreaId && tiposVisita.length > 0) {
      const filtered = tiposVisita.filter(t => t.area_id === parseInt(selectedAreaId));
      if (filtered.length > 0) {
        const exists = filtered.some(t => String(t.id) === selectedTipoId);
        if (!exists) {
          setSelectedTipoId(String(filtered[0].id));
        }
      } else {
        setSelectedTipoId('');
      }
    }
  }, [selectedAreaId, tiposVisita]);

  // Load template fields for editing in the checklist designer
  useEffect(() => {
    if (activeTab === 'templates') {
      let targetTemp = null;

      // For non-admin roles with a specific area, auto-select their area's template ONLY on first load
      if (!editingTemplateId && (isUserJefe(userRole) || isUserAuxiliar(userRole) || userRole === 5 || userRole === 13)) {
        const userAreaId = getAreaIdFromRol(userRole);
        if (userAreaId) {
          targetTemp = plantillas.find(p => p.area_id === parseInt(userAreaId));
          if (targetTemp) {
            setEditingTemplateId(String(targetTemp.id));
          }
        }
      }

      // If a template is already selected by the user, load that one
      if (!targetTemp && editingTemplateId) {
        targetTemp = plantillas.find(p => String(p.id) === editingTemplateId);
      }

      // Fallback: if nothing selected and no area-specific default, pick the first available
      if (!targetTemp && !editingTemplateId && plantillas.length > 0) {
        // For area-specific roles, pick the first template of their area
        const userAreaId = getAreaIdFromRol(userRole);
        if (userAreaId && userAreaId !== 'admin') {
          targetTemp = plantillas.find(p => p.area_id === parseInt(userAreaId));
        }
        if (!targetTemp) {
          targetTemp = plantillas[0];
        }
        if (targetTemp) {
          setEditingTemplateId(String(targetTemp.id));
        }
      }

      if (targetTemp) {
        setTemplateNombre(targetTemp.nombre || '');
        setTemplateDescripcion(targetTemp.descripcion || '');
        const parsedCampos = safeParseCampos(targetTemp.campos);
        const sanitizedFields = parsedCampos.map(field => {
          if (field && (field.tipo === 'matrix' || field.tipo === 'simple_checklist')) {
            return {
              ...field,
              secciones: Array.isArray(field.secciones) ? field.secciones.map(sec => ({
                ...sec,
                filas: Array.isArray(sec.filas) ? sec.filas : []
              })) : []
            };
          }
          return field;
        });
        setTemplateFields(sanitizedFields);
        setTemplateHistorial(safeParseCampos(targetTemp.historial_versiones));
      }
    }
  }, [activeTab, editingTemplateId, plantillas, userRole]);

  const handleAddField = () => {
    if (!newFieldLabel.trim()) {
      triggerAlert('Campo Requerido', 'Debe ingresar una etiqueta para el nuevo elemento.', 'warning');
      return;
    }

    const isComplex = templateFields.length > 0 && (templateFields[0].tipo === 'matrix' || templateFields[0].tipo === 'simple_checklist');
    if (isComplex) {
      triggerAlert('Acción no permitida', 'No se pueden añadir campos individuales a plantillas de tipo matriz.', 'warning');
      return;
    }

    const newField = {
      nombre: 'field_' + Math.random().toString(36).substring(2, 9),
      tipo: newFieldType,
      label: newFieldLabel,
      requerido: newFieldRequired
    };

    setTemplateFields([...templateFields, newField]);
    setNewFieldLabel('');
    setNewFieldRequired(true);
  };

  const handleDeleteField = (index) => {
    const isComplex = templateFields.length > 0 && (templateFields[0].tipo === 'matrix' || templateFields[0].tipo === 'simple_checklist');
    if (isComplex) {
      triggerAlert('Acción no permitida', 'No se pueden eliminar campos individuales en plantillas de tipo matriz.', 'warning');
      return;
    }
    const updated = [...templateFields];
    updated.splice(index, 1);
    setTemplateFields(updated);
  };

  const handleFieldChange = (index, key, val) => {
    const updated = [...templateFields];
    updated[index][key] = val;
    setTemplateFields(updated);
  };

  const handleMoveField = (index, direction) => {
    if (direction === 'up' && index === 0) return;
    if (direction === 'down' && index === templateFields.length - 1) return;

    const updated = [...templateFields];
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    const temp = updated[index];
    updated[index] = updated[targetIndex];
    updated[targetIndex] = temp;
    setTemplateFields(updated);
  };

  const handleMatrixRowChange = (sectionIdx, rowIdx, val) => {
    const updated = JSON.parse(JSON.stringify(templateFields));
    if (updated?.[0]?.secciones?.[sectionIdx]?.filas) {
      updated[0].secciones[sectionIdx].filas[rowIdx] = val;
      setTemplateFields(updated);
    }
  };

  const handleSaveTemplate = async () => {
    if (!editingTemplateId) return;
    setIsSavingTemplate(true);

    try {
      const res = await fetch('/api/plantillas', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: parseInt(editingTemplateId),
          nombre: templateNombre,
          descripcion: templateDescripcion,
          campos: templateFields,
          guardarComoNuevaVersion,
          notaVersion
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error al guardar la plantilla');

      triggerAlert('Éxito', data.message || 'Plantilla de checklist guardada exitosamente.', 'success');
      setNotaVersion('');
      loadData();
    } catch (err) {
      triggerAlert('Error', 'Error: ' + err.message, 'error');
    } finally {
      setIsSavingTemplate(false);
    }
  };

  const handleRestoreTemplateVersion = async (targetVer) => {
    const targetVisit = activeExecutionVisit || selectedVisit;
    if (targetVisit && !editingTemplateId) {
      if (!confirm(`¿Está seguro de restaurar el checklist de esta visita a la versión v${targetVer}?`)) return;
      setIsSavingTemplate(true);
      try {
        const hist = safeParseCampos(targetVisit.historial_versiones);
        const targetEntry = hist.find(h => Number(h.version) === Number(targetVer));
        if (!targetEntry || !targetEntry.campos) throw new Error('No se encontraron los ítems de la versión seleccionada');
        const restoredCampos = targetEntry.campos;
        const res = await fetch('/api/visitas', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: targetVisit.id,
            action: 'editar_checklist_visita',
            campos_personalizados: restoredCampos,
            version_checklist: (targetVisit.version_checklist || 1) + 1,
            nota_version: `Restaurado a versión v${targetVer}`
          })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Error al restaurar');
        triggerAlert('Éxito', `Checklist de la visita restaurado al estado v${targetVer} como versión v${data.version}.`, 'success');
        setShowVersionModal(false);
        const updatedVisit = {
          ...targetVisit,
          campos_personalizados: JSON.stringify(restoredCampos),
          fields: restoredCampos,
          version_checklist: data.version || (targetVisit.version_checklist || 1) + 1
        };
        if (activeExecutionVisit && activeExecutionVisit.id === targetVisit.id) setActiveExecutionVisit(updatedVisit);
        if (selectedVisit && selectedVisit.id === targetVisit.id) setSelectedVisit(updatedVisit);
        loadData();
      } catch (e) {
        triggerAlert('Error', e.message, 'error');
      } finally {
        setIsSavingTemplate(false);
      }
      return;
    }

    if (!editingTemplateId) return;
    if (!confirm(`¿Está seguro de restaurar el checklist a la versión v${targetVer}? Se creará una nueva versión activa con los ítems previos.`)) return;
    setIsSavingTemplate(true);
    try {
      const res = await fetch('/api/plantillas', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: parseInt(editingTemplateId),
          accion: 'restaurar',
          targetVersion: targetVer
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error al restaurar la versión');
      triggerAlert('Éxito', data.message || `Checklist restaurado a versión v${targetVer}.`, 'success');
      setShowVersionModal(false);
      loadData();
    } catch (err) {
      triggerAlert('Error', 'Error: ' + err.message, 'error');
    } finally {
      setIsSavingTemplate(false);
    }
  };

  const handleSaveVisitChecklistCustom = async () => {
    const targetVisit = activeExecutionVisit || selectedVisit;
    if (!targetVisit) return;
    setIsSavingTemplate(true);
    try {
      const res = await fetch('/api/visitas', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: targetVisit.id,
          action: 'editar_checklist_visita',
          campos_personalizados: editingVisitCampos,
          version_checklist: (targetVisit.version_checklist || activePlantilla?.version || 1) + 1,
          nota_version: 'Personalización de ítems'
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error al guardar el checklist personalizado de la visita');
      triggerAlert('Éxito', data.message || 'Checklist personalizado guardado.', 'success');
      setShowVisitChecklistModal(false);
      const updatedVisit = {
        ...targetVisit,
        campos_personalizados: JSON.stringify(editingVisitCampos),
        fields: editingVisitCampos,
        version_checklist: data.version || (targetVisit.version_checklist || 1) + 1
      };
      if (activeExecutionVisit && activeExecutionVisit.id === targetVisit.id) {
        setActiveExecutionVisit(updatedVisit);
      }
      if (selectedVisit && selectedVisit.id === targetVisit.id) {
        setSelectedVisit(updatedVisit);
      }
      loadData();
    } catch (e) {
      triggerAlert('Error', 'Error: ' + e.message, 'error');
    } finally {
      setIsSavingTemplate(false);
    }
  };

  // Update dynamic fields when Area / Type changes (Direct creation or Execution)
  const syncPlantillaFields = (areaId, tipoId) => {
    if (areaId && tipoId) {
      const template = plantillas.find(
        (p) => p.area_id === parseInt(areaId) && p.tipo_visita_id === parseInt(tipoId)
      );
      if (template) {
        setActivePlantilla(template);
        try {
          const fields = safeParseCampos(template.campos);
          const initialAnswers = {};
          if (fields[0] && (fields[0].tipo === 'matrix' || fields[0].tipo === 'simple_checklist')) {
            const hasSubTabs = fields[0].columnas && fields[0].columnas.length > 0 && !fields[0].columnas.some(c => String(c || '').toUpperCase().includes('SATISFACTORIO') || String(c || '').toUpperCase().includes('OBSERVACION') || c === 'NA' || c === 'N/A');
            if (hasSubTabs && fields[0].columnas[0]) {
              setActiveMatrixTab(fields[0].columnas[0]);
            }
            fields[0].secciones.forEach((sec) => {
              sec.filas.forEach((fila) => {
                initialAnswers[fila] = '';
                initialAnswers[`${fila}__obs`] = '';
                if (fields[0].columnas) {
                  fields[0].columnas.forEach((col) => {
                    const key = `${fila}__${col}`;
                    initialAnswers[key] = '';
                    initialAnswers[`${key}__obs`] = '';
                  });
                }
              });
            });
          } else {
            fields.forEach((f) => {
              if (f.tipo === 'checkbox') initialAnswers[f.nombre] = false;
              else if (f.tipo === 'number') initialAnswers[f.nombre] = 0;
              else initialAnswers[f.nombre] = '';
            });
          }
          setFormAnswers(initialAnswers);
        } catch (e) {
          setActivePlantilla(null);
          setFormAnswers({});
        }
      } else {
        setActivePlantilla(null);
        setFormAnswers({});
      }
    } else {
      setActivePlantilla(null);
      setFormAnswers({});
    }
  };

  useEffect(() => {
    if (!activeExecutionVisit) {
      syncPlantillaFields(selectedAreaId, selectedTipoId);
    }
  }, [selectedAreaId, selectedTipoId, plantillas, activeExecutionVisit]);

  const handleAreaChange = (areaId) => {
    setSelectedAreaId(areaId);
    setSelectedTipoId(''); // Reset type when area changes
  };

  const handleInputChange = (fieldName, value) => {
    setFormAnswers((prev) => ({
      ...prev,
      [fieldName]: value,
    }));
  };

  const handleFileUpload = async (e, etiqueta, setFileState, setUrlState, setUploadingState) => {
    const file = e.target.files[0];
    if (!file) return;

    setFileState(file);
    setUploadingState(true);

    const formData = new FormData();
    formData.append('file', file);
    formData.append('etiqueta', etiqueta);

    try {
      const res = await fetch('/api/uploads', {
        method: 'POST',
        body: formData
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error al subir archivo');

      setUrlState(data.url);
    } catch (err) {
      triggerAlert('Error de Carga', 'Error en la subida: ' + err.message, 'error');
      setFileState(null);
    } finally {
      setUploadingState(false);
    }
  };

  const handleMultiFileUpload = async (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    setEvidenciasUploading(true);
    const newEvidencias = [];

    for (const file of files) {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('etiqueta', 'calidad_inspeccion');

      try {
        const res = await fetch('/api/uploads', {
          method: 'POST',
          body: formData
        });
        const data = await res.json();
        if (res.ok && data.url) {
          newEvidencias.push({
            id: Date.now() + Math.random(),
            url: data.url,
            nombre: file.name,
            fecha: new Date().toISOString().split('T')[0],
            etiqueta: 'calidad_inspeccion'
          });
        }
      } catch (err) {
        console.error('Error cargando evidencia múltiple:', err);
      }
    }

    setEvidenciasList(prev => [...prev, ...newEvidencias]);
    setEvidenciasUploading(false);
    e.target.value = '';
  };

  const handleRemoveEvidencia = (idx) => {
    setEvidenciasList(prev => prev.filter((_, i) => i !== idx));
  };

  // Equipment integration helper functions
  const loadEquipmentDetails = async (code) => {
    if (!code || !code.trim()) return;
    setEquipoSearchLoading(true);
    setEquipoSearchError('');
    setEquiposSugeridosVisita([]);
    try {
      const res = await fetch(`/api/equipos?id=${code.trim().toUpperCase()}`);
      const data = await res.json();
      if (!res.ok) {
        if (data.equipos_sugeridos && Array.isArray(data.equipos_sugeridos)) {
          setEquiposSugeridosVisita(data.equipos_sugeridos);
        }
        throw new Error(data.error || 'Equipo no registrado o inactivo');
      }
      setEquipoData(data.equipo);
      setEquipoId(data.equipo.id);
    } catch (err) {
      setEquipoSearchError(err.message);
      setEquipoData(null);
    } finally {
      setEquipoSearchLoading(false);
    }
  };

  const startCameraScanEquipo = () => {
    if (!scannerLoaded) {
      setEquipoSearchError('La cámara no está lista aún. Por favor espera un momento.');
      return;
    }

    setIsScanningEquipo(true);
    setEquipoSearchError('');

    // Wait a tick for the container #reader-equipo to render in the DOM
    setTimeout(() => {
      try {
        const scanner = new window.Html5QrcodeScanner("reader-equipo", {
          fps: 10,
          qrbox: { width: 250, height: 250 },
          aspectRatio: 1.0
        }, false);

        scanner.render(
          (decodedText) => {
            loadEquipmentDetails(decodedText);
            scanner.clear().catch(e => console.error(e));
            setIsScanningEquipo(false);
            setScannerInstance(null);
          },
          (errorMessage) => {
            // Silent
          }
        );
        setScannerInstance(scanner);
      } catch (e) {
        console.error('Error starting scanner:', e);
        setEquipoSearchError('No se pudo acceder a la cámara. Revisa los permisos.');
        setIsScanningEquipo(false);
      }
    }, 150);
  };

  const stopCameraScanEquipo = () => {
    if (scannerInstance) {
      scannerInstance.clear().catch(e => console.error(e));
      setScannerInstance(null);
    }
    setIsScanningEquipo(false);
  };

  const handleFileChangeEquipo = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    setEquipoSearchLoading(true);
    setEquipoSearchError('');
    setEquipoData(null);

    if (!window.Html5Qrcode) {
      setEquipoSearchError('El decodificador de imagen no está listo aún. Por favor intenta de nuevo.');
      setEquipoSearchLoading(false);
      return;
    }

    try {
      const html5QrCode = new window.Html5Qrcode("reader-equipo-hidden");
      html5QrCode.scanFile(file, true)
        .then(decodedText => {
          loadEquipmentDetails(decodedText);
        })
        .catch(err => {
          console.error("Error scanning file:", err);
          setEquipoSearchError("No se pudo detectar un código QR o de barras en la imagen. Intenta tomar una foto más nítida de cerca o ingresa el código manualmente.");
          setEquipoSearchLoading(false);
        });
    } catch (err) {
      console.error("Failed to initialize scanner for file:", err);
      setEquipoSearchError("Error al iniciar el decodificador de archivo.");
      setEquipoSearchLoading(false);
    }
  };

  // Execution flow actions
  const handleStartWork = async (visitId) => {
    try {
      setSubmitError('');
      const res = await fetch('/api/visitas', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: visitId, action: 'iniciar' })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error al iniciar trabajo');

      triggerAlert('Éxito', 'Trabajo iniciado. Se ha registrado la hora de inicio.', 'success');
      loadData();
    } catch (err) {
      triggerAlert('Error', err.message, 'error');
    }
  };

  const handleOpenExecutionForm = (visit) => {
    setActiveExecutionVisit(visit);
    setFormObservaciones(visit.observaciones || '');
    setFormRepuestos(visit.repuestos || '');
    setFormHallazgos(visit.hallazgos || '');
    setFormAccionesCorrectivas(visit.acciones_correctivas || '');
    setAuxiliarSignature('');
    setAntesUrl('');
    setAntesFile(null);
    setDespuesUrl('');
    setDespuesFile(null);
    setSoporteUrl('');
    setSoporteFile(null);
    const existingAnswersData = safeParseAnswers(visit.datos_formulario);
    setEvidenciasList(visit.evidencias || existingAnswersData?.evidencias_lista || []);

    setEquipoId(visit.equipo_id || '');
    setEquipoData(null);
    setEquipoSearchError('');
    setIsScanningEquipo(false);
    setSelectedCategoriaId(visit.categoria_id || '');

    if (visit.equipo_id) {
      loadEquipmentDetails(visit.equipo_id);
    }

    setSolicitanteNombre(visit.solicitante_nombre || '');
    setSolicitanteDocumento(visit.solicitante_documento || '');
    setSolicitanteTelefono(visit.solicitante_telefono || '');
    setFirmaPdv(visit.firma_pdv || '');

    // Load visit template fields
    let areaId = visit.area_id;
    let tipoId = visit.tipo_visita_id;

    if (visit.campos_personalizados) {
      try {
        const fields = safeParseCampos(visit.campos_personalizados);
        const existingAnswers = safeParseAnswers(visit.datos_formulario);
        const initialAnswers = {};
        fields.forEach((f) => {
          if (f && f.nombre in existingAnswers) {
            initialAnswers[f.nombre] = existingAnswers[f.nombre];
          } else if (f) {
            if (f.tipo === 'checkbox') initialAnswers[f.nombre] = false;
            else if (f.tipo === 'number') initialAnswers[f.nombre] = 0;
            else initialAnswers[f.nombre] = '';
          }
        });
        setFormAnswers(initialAnswers);
        setActivePlantilla({
          id: null,
          nombre: 'Tareas Personalizadas',
          campos: visit.campos_personalizados,
          area_id: visit.area_id
        });
        return;
      } catch (e) {
        console.error("Error parsing campos_personalizados:", e);
      }
    }

    // If tipo_visita_id is null (created without template in calendar),
    // default to the first one available for the area
    if (!tipoId && tiposVisita.length > 0) {
      const filtered = tiposVisita.filter(t => t.area_id === parseInt(areaId));
      if (filtered.length > 0) {
        tipoId = filtered[0].id;
      }
    }

    if (areaId && tipoId) {
      const template = plantillas.find(
        (p) => p.area_id === parseInt(areaId) && p.tipo_visita_id === parseInt(tipoId)
      );
      if (template) {
        setActivePlantilla(template);
        try {
          // Prefill from existing answers if any, otherwise prefill blank
          const existingAnswers = safeParseAnswers(visit.datos_formulario);
          const fields = safeParseCampos(template.campos);
          const initialAnswers = {};
          if (fields[0] && (fields[0].tipo === 'matrix' || fields[0].tipo === 'simple_checklist')) {
            const hasSubTabs = fields[0].columnas && fields[0].columnas.length > 0 && !fields[0].columnas.some(c => String(c || '').toUpperCase().includes('SATISFACTORIO') || String(c || '').toUpperCase().includes('OBSERVACION') || c === 'NA' || c === 'N/A');
            if (hasSubTabs && fields[0].columnas[0]) {
              setActiveMatrixTab(fields[0].columnas[0]);
            }
            fields[0].secciones.forEach((sec, sIdx) => {
              const hasMultiSec = fields[0].secciones.length > 1;
              sec.filas.forEach((fila) => {
                const baseKey = hasMultiSec ? `${fila}__sec_${sIdx}` : fila;
                initialAnswers[baseKey] = existingAnswers[baseKey] !== undefined ? existingAnswers[baseKey] : (existingAnswers[fila] || '');
                initialAnswers[`${baseKey}__obs`] = existingAnswers[`${baseKey}__obs`] !== undefined ? existingAnswers[`${baseKey}__obs`] : (existingAnswers[`${fila}__obs`] || existingAnswers[`${fila}_obs`] || '');
                if (fields[0].columnas) {
                  fields[0].columnas.forEach((col) => {
                    const key = `${baseKey}__${col}`;
                    const oldKey = `${fila}__${col}`;
                    initialAnswers[key] = existingAnswers[key] !== undefined ? existingAnswers[key] : (existingAnswers[oldKey] || '');
                    initialAnswers[`${key}__obs`] = existingAnswers[`${key}__obs`] !== undefined ? existingAnswers[`${key}__obs`] : (existingAnswers[`${oldKey}__obs`] || existingAnswers[`${oldKey}_obs`] || '');
                  });
                }
              });
            });
          } else {
            fields.forEach((f) => {
              if (f.nombre in existingAnswers) {
                initialAnswers[f.nombre] = existingAnswers[f.nombre];
              } else {
                if (f.tipo === 'checkbox') initialAnswers[f.nombre] = false;
                else if (f.tipo === 'number') initialAnswers[f.nombre] = 0;
                else initialAnswers[f.nombre] = '';
              }
            });
          }
          setFormAnswers(initialAnswers);
        } catch (e) {
          setActivePlantilla(null);
          setFormAnswers({});
        }
      } else {
        setActivePlantilla(null);
        setFormAnswers({});
      }
    }

    // Offline draft restoration check
    try {
      const savedDraftStr = localStorage.getItem(`crepes_offline_draft_${visit.id}`);
      if (savedDraftStr) {
        const draft = JSON.parse(savedDraftStr);
        if (draft && draft.formAnswers && Object.keys(draft.formAnswers).length > 0) {
          setTimeout(() => {
            triggerConfirm(
              '📱 Borrador Offline Encontrado',
              `Detectamos respuestas guardadas sin conexión de tu última sesión en este teléfono (${new Date(draft.timestamp || Date.now()).toLocaleTimeString()}). ¿Deseas restaurar ese borrador?`,
              () => {
                setFormAnswers(draft.formAnswers || {});
                if (draft.formObservaciones) setFormObservaciones(draft.formObservaciones);
                if (draft.formRepuestos) setFormRepuestos(draft.formRepuestos);
                if (draft.formHallazgos) setFormHallazgos(draft.formHallazgos);
                if (draft.formAccionesCorrectivas) setFormAccionesCorrectivas(draft.formAccionesCorrectivas);
                if (draft.evidenciasList && Array.isArray(draft.evidenciasList)) setEvidenciasList(draft.evidenciasList);
                if (draft.solicitanteNombre) setSolicitanteNombre(draft.solicitanteNombre);
                if (draft.solicitanteDocumento) setSolicitanteDocumento(draft.solicitanteDocumento);
                if (draft.solicitanteTelefono) setSolicitanteTelefono(draft.solicitanteTelefono);
                triggerAlert('Borrador Cargado', 'Se han restaurado tus respuestas desde la memoria local.', 'success');
              }
            );
          }, 300);
        }
      }
    } catch (e) { }
  };

  const handleSaveProgress = async () => {
    if (!activeExecutionVisit) return;
    setSavingProgress(true);
    setSubmitError('');
    setSubmitSuccess('');

    // Si el dispositivo está sin internet, guardamos directamente el borrador en memoria local
    if (!navigator.onLine) {
      const draftKey = `crepes_offline_draft_${activeExecutionVisit.id}`;
      try {
        localStorage.setItem(draftKey, JSON.stringify({
          formAnswers, formObservaciones, formRepuestos, formHallazgos, formAccionesCorrectivas,
          evidenciasList,
          solicitanteNombre, solicitanteDocumento, solicitanteTelefono, timestamp: new Date().toISOString()
        }));
        setSubmitSuccess('📶 Sin conexión: Tu progreso se ha guardado de forma segura en la memoria interna de este dispositivo.');
        setTimeout(() => setSubmitSuccess(''), 4000);
      } catch (e) {
        setSubmitError('No fue posible guardar en la memoria local.');
      } finally {
        setSavingProgress(false);
      }
      return;
    }

    try {
      const datosFormConEvidencias = { ...formAnswers, evidencias_lista: evidenciasList };
      const res = await fetch('/api/visitas', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: activeExecutionVisit.id,
          action: 'guardar_progreso',
          datos_formulario: datosFormConEvidencias,
          observaciones: formObservaciones
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error al guardar progreso');
      setSubmitSuccess('Progreso guardado exitosamente.');
      setTimeout(() => setSubmitSuccess(''), 3000);
    } catch (err) {
      if (!navigator.onLine || err.message.includes('Failed to fetch') || err.message.includes('NetworkError')) {
        const draftKey = `crepes_offline_draft_${activeExecutionVisit.id}`;
        try {
          const datosFormConEvidencias = { ...formAnswers, evidencias_lista: evidenciasList };
          localStorage.setItem(draftKey, JSON.stringify({
            formAnswers: datosFormConEvidencias, formObservaciones, formRepuestos, formHallazgos, formAccionesCorrectivas,
            solicitanteNombre, solicitanteDocumento, solicitanteTelefono, evidenciasList, timestamp: new Date().toISOString()
          }));
          setSubmitSuccess('📶 Sin conexión: Tu progreso ha sido guardado de manera segura en la memoria interna de tu celular.');
          setTimeout(() => setSubmitSuccess(''), 4000);
        } catch (e) {
          setSubmitError('No fue posible guardar en la memoria local del celular.');
        }
      } else {
        setSubmitError(err.message);
      }
    } finally {
      setSavingProgress(false);
    }
  };

  const handleFinishWork = async (e) => {
    e.preventDefault();
    setSubmitError('');
    setSubmitSuccess('');
    setSubmitLoading(true);

    const isTech = activeExecutionVisit.area_tipo_flujo === 'tecnico';

    // Validations for Technical / Systems Flow
    if (isTech) {
      if (!equipoData) {
        setSubmitError('Debe ingresar y verificar un equipo registrado (ID, QR o código de barras) antes de finalizar el trabajo.');
        setSubmitLoading(false);
        return;
      }
      if (!antesUrl) {
        setSubmitError('La fotografía del ANTES es obligatoria en trabajos técnicos.');
        setSubmitLoading(false);
        return;
      }
      if (!despuesUrl) {
        setSubmitError('La fotografía del DESPUÉS es obligatoria en trabajos técnicos.');
        setSubmitLoading(false);
        return;
      }
      if (!auxiliarSignature) {
        setSubmitError('La firma digital del Auxiliar es obligatoria para certificar la ejecución.');
        setSubmitLoading(false);
        return;
      }
      if (!solicitanteNombre.trim()) {
        setSubmitError('El nombre del funcionario del Punto de Venta es obligatorio.');
        setSubmitLoading(false);
        return;
      }
      if (!firmaPdv) {
        setSubmitError('La firma del funcionario del Punto de Venta es obligatoria.');
        setSubmitLoading(false);
        return;
      }
    }

    // Validation: Category is mandatory for systems/maintenance roles when area is Sistemas/Mantenimiento
    if ([1, 4, 9, 12, 16].includes(userRole) && (activeExecutionVisit.area_id === 3 || activeExecutionVisit.area_id === 7)) {
      if (!selectedCategoriaId) {
        setSubmitError('Debe clasificar el soporte en una categoría antes de finalizar el trabajo.');
        setSubmitLoading(false);
        return;
      }
    }

    try {
      const evidenciasArray = [];
      if (antesUrl) evidenciasArray.push({ url: antesUrl, nombre: antesFile?.name || 'Antes', etiqueta: 'antes' });
      if (despuesUrl) evidenciasArray.push({ url: despuesUrl, nombre: despuesFile?.name || 'Después', etiqueta: 'despues' });
      if (soporteUrl) evidenciasArray.push({ url: soporteUrl, nombre: soporteFile?.name || 'Soporte', etiqueta: 'soporte' });
      if (Array.isArray(evidenciasList)) {
        evidenciasList.forEach(ev => {
          if (ev.url) evidenciasArray.push({ url: ev.url, nombre: ev.nombre || 'Evidencia Inspección', etiqueta: ev.etiqueta || 'calidad_inspeccion' });
        });
      }
      const datosFormConEvidencias = { ...formAnswers, evidencias_lista: evidenciasList };

      // Determine template/visit type IDs to link if they were null
      let areaId = activeExecutionVisit.area_id;
      let tipoId = activeExecutionVisit.tipo_visita_id;
      if (!tipoId && tiposVisita.length > 0) {
        const filtered = tiposVisita.filter(t => t.area_id === parseInt(areaId));
        if (filtered.length > 0) {
          tipoId = filtered[0].id;
        }
      }
      const templateId = activePlantilla ? activePlantilla.id : null;

      const payload = {
        id: activeExecutionVisit.id,
        action: 'finalizar',
        datos_formulario: datosFormConEvidencias,
        observaciones: formObservaciones,
        repuestos: isTech ? formRepuestos : null,
        firma_auxiliar: isTech ? auxiliarSignature : null,
        hallazgos: !isTech ? formHallazgos : null,
        acciones_correctivas: !isTech ? formAccionesCorrectivas : null,
        tipo_visita_id: tipoId,
        plantilla_id: templateId,
        evidencias: evidenciasArray,
        solicitante_nombre: solicitanteNombre.trim(),
        solicitante_documento: solicitanteDocumento.trim(),
        solicitante_telefono: solicitanteTelefono.trim(),
        firma_pdv: firmaPdv,
        equipo_id: isTech && equipoData ? equipoData.id : null,
        categoria_id: selectedCategoriaId ? parseInt(selectedCategoriaId) : null
      };

      if (!navigator.onLine) {
        saveToOfflineQueue(payload);
        return;
      }

      const res = await fetch('/api/visitas', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error al guardar la visita');

      setSubmitSuccess('Trabajo finalizado y enviado al Jefe de Área para aprobación.');
      setActiveExecutionVisit(null);
      loadData();

      setTimeout(() => {
        setSubmitSuccess('');
        setActiveTab(isUserAuxiliar(userRole) ? 'pending_tasks' : 'list');
      }, 2000);
    } catch (err) {
      if (!navigator.onLine || err.message.includes('Failed to fetch') || err.message.includes('NetworkError')) {
        saveToOfflineQueue(payload);
      } else {
        setSubmitError(err.message);
      }
    } finally {
      setSubmitLoading(false);
    }
  };

  // Jefe approval actions
  const handleApproveVisit = async (visitId) => {
    setIsApproving(true);
    setSubmitError('');
    setSubmitSuccess('');

    if (!jefeSignature) {
      triggerAlert('Firma Requerida', 'La firma digital del Jefe es obligatoria para aprobar y cerrar esta visita.', 'warning');
      setIsApproving(false);
      return;
    }

    try {
      const res = await fetch('/api/visitas', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: visitId,
          action: 'aprobar',
          comentarios_jefe: jefeComments,
          firma_jefe: jefeSignature
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error al aprobar visita');

      triggerAlert('Éxito', 'Visita aprobada y cerrada exitosamente.', 'success');
      setSelectedVisit(null);
      setJefeComments('');
      setJefeSignature('');
      setModalTab('general');
      loadData();
    } catch (err) {
      triggerAlert('Error', 'Error: ' + err.message, 'error');
    } finally {
      setIsApproving(false);
    }
  };

  const handleReturnVisit = async (visitId) => {
    if (!jefeComments) {
      triggerAlert('Comentario Requerido', 'Debe escribir comentarios u observaciones explicando qué corregir al devolver la tarea.', 'warning');
      return;
    }

    setIsApproving(true);
    try {
      const res = await fetch('/api/visitas', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: visitId,
          action: 'devolver',
          comentarios_jefe: jefeComments
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error al devolver visita');

      triggerAlert('Éxito', 'Visita devuelta al Auxiliar para corregir.', 'success');
      setSelectedVisit(null);
      setJefeComments('');
      setModalTab('general');
      loadData();
    } catch (err) {
      triggerAlert('Error', 'Error: ' + err.message, 'error');
    } finally {
      setIsApproving(false);
    }
  };

  // Direct Creation form submit (Admins / Coordinadores)
  const handleSubmitVisitaDirect = async (e) => {
    e.preventDefault();
    setSubmitError('');
    setSubmitSuccess('');
    setSubmitLoading(true);

    // Validation: Category is mandatory for systems/maintenance roles when area is Sistemas/Mantenimiento
    const isSistemasOrMantenimiento = parseInt(selectedAreaId) === 3 || parseInt(selectedAreaId) === 7;
    if (isSistemasOrMantenimiento && [1, 4, 9, 12, 16].includes(userRole)) {
      if (!selectedCategoriaId) {
        setSubmitError('Debe clasificar la visita en una categoría.');
        setSubmitLoading(false);
        return;
      }
    }

    try {
      const evidenciasArray = [];
      if (antesUrl) evidenciasArray.push({ url: antesUrl, nombre: antesFile.name, etiqueta: 'antes' });
      if (despuesUrl) evidenciasArray.push({ url: despuesUrl, nombre: despuesFile.name, etiqueta: 'despues' });
      if (soporteUrl) evidenciasArray.push({ url: soporteUrl, nombre: soporteFile.name, etiqueta: 'soporte' });

      const payload = {
        pdv_id: parseInt(selectedPdvId),
        area_id: parseInt(selectedAreaId),
        tipo_visita_id: parseInt(selectedTipoId),
        plantilla_id: activePlantilla ? activePlantilla.id : null,
        fecha: new Date().toISOString().split('T')[0],
        hora_inicio: new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', hour12: false }),
        hora_fin: new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', hour12: false }),
        datos_formulario: formAnswers,
        observaciones: formObservaciones,
        evidencias: evidenciasArray,
        categoria_id: selectedCategoriaId ? parseInt(selectedCategoriaId) : null
      };

      if (!navigator.onLine) {
        saveToOfflineQueue({ ...payload, is_creation_direct: true });
        setAntesFile(null); setSelectedCategoriaId(''); setAntesUrl('');
        setDespuesFile(null); setDespuesUrl(''); setSoporteFile(null); setSoporteUrl(''); setFormObservaciones('');
        setSubmitLoading(false);
        return;
      }

      const res = await fetch('/api/visitas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error al guardar la visita');

      setSubmitSuccess('Visita operativa registrada correctamente.');

      // Reset form
      setAntesFile(null);
      setSelectedCategoriaId('');
      setAntesUrl('');
      setDespuesFile(null);
      setDespuesUrl('');
      setSoporteFile(null);
      setSoporteUrl('');
      setFormObservaciones('');

      loadData();

      setTimeout(() => {
        setActiveTab('list');
        setSubmitSuccess('');
      }, 1500);
    } catch (err) {
      if (!navigator.onLine || err.message.includes('Failed to fetch') || err.message.includes('NetworkError')) {
        saveToOfflineQueue({ ...payload, is_creation_direct: true });
        setAntesFile(null); setSelectedCategoriaId(''); setAntesUrl('');
        setDespuesFile(null); setDespuesUrl(''); setSoporteFile(null); setSoporteUrl(''); setFormObservaciones('');
      } else {
        setSubmitError(err.message);
      }
    } finally {
      setSubmitLoading(false);
    }
  };

  const handleOpenVisitDetails = async (visit) => {
    let parsedFields = [];
    let parsedData = {};

    if (visit.campos_personalizados) {
      try {
        parsedFields = safeParseCampos(visit.campos_personalizados);
      } catch (e) {
        console.error("Error parsing campos_personalizados in details:", e);
      }
    } else {
      const template = plantillas.find((p) => p.id === visit.plantilla_id);
      if (template) {
        try {
          parsedFields = safeParseCampos(template.campos);
        } catch (e) { }
      }
    }

    try {
      parsedData = safeParseAnswers(visit.datos_formulario);
    } catch (e) { }

    // Fetch evidences dynamically
    let visitEvidences = [];
    try {
      const res = await fetch(`/api/visitas?visita_id=${visit.id}`);
      if (res.ok) {
        const evData = await res.json();
        visitEvidences = evData.evidencias;
      }
    } catch (e) {
      console.error('Error cargando evidencias:', e);
    }

    console.log('Abriendo modal de visita:', { id: visit.id, estado: visit.estado, userRole, isJefe: isUserJefe(userRole) });

    setSelectedVisit({
      ...visit,
      fields: parsedFields,
      data: parsedData,
      evidencias: visitEvidences,
    });
    setModalTab('general');
  };

  const handlePrint = async () => {
    if (selectedVisit) {
      try {
        let formAnswers = {};
        try { formAnswers = safeParseAnswers(selectedVisit.datos_formulario); } catch (e) { }
        const respuestasStr = Object.entries(formAnswers)
          .map(([k, v]) => `• ${k}: ${typeof v === 'object' && v !== null ? (v.valor || v.respuesta || JSON.stringify(v)) : v}`)
          .join('\n');

        const content = `REPORTE DE VISITA Y CHECKLIST DE CALIDAD
==================================================
ID Visita: #${selectedVisit.id}
Punto de Venta (PDV): ${selectedVisit.pdv_nombre || 'N/A'} (${selectedVisit.ciudad_nombre || ''})
Plantilla / Formato: ${selectedVisit.plantilla_nombre || selectedVisit.area_nombre || 'Calidad'}
Fecha Inspección: ${selectedVisit.fecha || 'N/A'}
Auditor / Evaluador: ${selectedVisit.auditor_nombre || 'Auditor'}
Estado de la Visita: ${selectedVisit.estado ? selectedVisit.estado.toUpperCase() : 'FINALIZADA'}
Puntaje de Cumplimiento: ${selectedVisit.puntaje || 0}%

OBSERVACIONES GENERALES:
${selectedVisit.observaciones || 'Sin observaciones generales registradas.'}

RESPUESTAS DEL FORMULARIO / CHECKLIST:
${respuestasStr || 'No hay respuestas detalladas en el JSON.'}
==================================================
Generado e impreso el ${new Date().toLocaleString('es-ES')}
`;
        const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
        const fileName = `Checklist_Impreso_ID${selectedVisit.id}_${(selectedVisit.pdv_nombre || 'Visita').replace(/\s+/g, '_')}_${selectedVisit.fecha || ''}.txt`;
        const file = new File([blob], fileName, { type: 'text/plain' });
        const formData = new FormData();
        formData.append('file', file);
        formData.append('visita_id', selectedVisit.id);
        formData.append('categoria', 'evidencia_visita');
        formData.append('tipo_documento', 'Reporte Checklist Impreso (Soporte)');
        formData.append('observaciones', `Copia automática del checklist al imprimir/exportar la visita #${selectedVisit.id}`);
        await fetch('/api/uploads', { method: 'POST', body: formData });
      } catch (err) {
        console.warn('Error respaldando reporte de impresión en repositorio:', err);
      }
    }
    window.print();
  };

  if (loading) {
    return (
      <div className="loader-container">
        <div className="spinner"></div>
        <p>Cargando datos de visitas...</p>
        <style jsx>{`
          .loader-container { display: flex; flex-direction: column; align-items: center; justify-content: center; min-height: 400px; }
          .spinner { width: 40px; height: 40px; border: 4px solid var(--color-bg-secondary); border-top: 4px solid var(--color-primary); border-radius: 50%; animation: spin 1s linear infinite; margin-bottom: 15px; }
          @keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }
        `}</style>
      </div>
    );
  }

  // Filter listings based on role
  const pendingVisits = visitas.filter(
    v => ['pendiente', 'en_progreso', 'devuelta'].includes(v.estado)
  );

  const approvalRequiredVisits = visitas.filter(
    v => v.estado === 'finalizada'
  );

  const completedVisits = visitas.filter(
    v => ['cerrada', 'completada'].includes(v.estado)
  );

  const filteredVisitas = visitas.filter((v) => {
    const q = searchTermVisita.trim().toLowerCase();
    const matchesSearch = !q ||
      (v.pdv_nombre || '').toLowerCase().includes(q) ||
      (v.ciudad_nombre || '').toLowerCase().includes(q) ||
      (v.area_nombre || '').toLowerCase().includes(q) ||
      (v.usuario_nombre || '').toLowerCase().includes(q) ||
      (v.responsable_nombre || '').toLowerCase().includes(q) ||
      (v.tipo_visita_nombre || '').toLowerCase().includes(q) ||
      (v.estado || '').toLowerCase().includes(q);

    const matchesArea = selectedAreaFilter === 'all' || String(v.area_id) === selectedAreaFilter;
    const visitDate = (v.fecha || '').slice(0, 10);
    const matchesDesde = !fechaDesdeVisita || (visitDate && visitDate >= fechaDesdeVisita);
    const matchesHasta = !fechaHastaVisita || (visitDate && visitDate <= fechaHastaVisita);

    return matchesSearch && matchesArea && matchesDesde && matchesHasta;
  });

  const totalHistPages = Math.max(1, Math.ceil(filteredVisitas.length / HIST_PAGE_SIZE));
  const safeHistPage = Math.min(histPage, totalHistPages);
  const histStartIdx = (safeHistPage - 1) * HIST_PAGE_SIZE;
  const paginatedVisitas = filteredVisitas.slice(histStartIdx, histStartIdx + HIST_PAGE_SIZE);
  const hasActiveHistoryFilters = Boolean(searchTermVisita.trim() || selectedAreaFilter !== 'all' || fechaDesdeVisita || fechaHastaVisita);
  const exportHistoryUrl = `/api/visitas/export-general?area_id=${selectedAreaFilter}&pdv_id=all${fechaDesdeVisita ? `&fecha_desde=${encodeURIComponent(fechaDesdeVisita)}` : ''}${fechaHastaVisita ? `&fecha_hasta=${encodeURIComponent(fechaHastaVisita)}` : ''}`;

  const sectionMetaMap = {
    awaiting_approval: {
      title: 'Pendientes de Aprobación',
      subtitle: 'Revisa las visitas finalizadas por tu equipo, verifica evidencias y autoriza el cierre con tu firma.',
      badge: `${approvalRequiredVisits.length} por aprobar`
    },
    pending_tasks: {
      title: 'Tareas por Ejecutar',
      subtitle: 'Visitas programadas y atenciones técnicas asignadas listas para iniciar o diligenciar en el punto de venta.',
      badge: `${pendingVisits.length} asignadas`
    },
    list: {
      title: 'Historial de Visitas',
      subtitle: 'Consulta consolidada de inspecciones realizadas, calificaciones obtenidas, respuestas y exportación a Excel.',
      badge: `${filteredVisitas.length} registro${filteredVisitas.length === 1 ? '' : 's'}`
    },
    new: {
      title: 'Registrar Visita',
      subtitle: 'Registra una inspección operativa directa seleccionando punto de venta, área inspectora y checklist.'
    },
    templates: {
      title: 'Configurar / Modificar Ítems',
      subtitle: 'Administra las preguntas, categorías y versiones de los checklists operativos por área.'
    }
  };
  const currentSectionMeta = sectionMetaMap[activeTab] || sectionMetaMap.list;

  return (
    <div className="visitas-page-container">
      {/* Offline Sync Banner */}
      {offlineQueueCount > 0 && (
        <div className="no-print animate-fade-in" style={{
          background: 'linear-gradient(135deg, #FFF7ED, #FFEDD5)',
          border: '2px solid #F97316',
          borderRadius: '12px',
          padding: '14px 20px',
          marginBottom: '20px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '12px',
          boxShadow: '0 4px 12px rgba(249, 115, 22, 0.15)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <span style={{ fontSize: '1.6rem' }}>📶</span>
            <div>
              <h4 style={{ margin: 0, color: '#C2410C', fontSize: '1rem', fontWeight: 'bold' }}>
                Auditorías guardadas sin conexión ({offlineQueueCount})
              </h4>
              <p style={{ margin: '2px 0 0 0', color: '#9A3412', fontSize: '0.85rem' }}>
                Tienes auditorías en memoria esperando señal de Internet para subir al servidor.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={syncOfflineQueue}
            disabled={isSyncingOffline}
            style={{
              background: '#EA580C',
              color: '#fff',
              border: 'none',
              padding: '10px 20px',
              borderRadius: '8px',
              fontWeight: 'bold',
              cursor: isSyncingOffline ? 'not-allowed' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              boxShadow: '0 2px 8px rgba(234, 88, 12, 0.3)'
            }}
          >
            <span>🔄</span> {isSyncingOffline ? 'Sincronizando...' : 'Sincronizar Ahora'}
          </button>
        </div>
      )}

      {/* Encabezado limpio de la sección activa (navegación integrada en el menú lateral) */}
      {!activeExecutionVisit && (
        <div className="visitas-section-banner no-print">
          <div className="visitas-section-banner-text">
            <div className="visitas-section-title-row">
              <h2 className="visitas-section-title">{currentSectionMeta.title}</h2>
              {currentSectionMeta.badge && (
                <span className="visitas-section-count-pill">{currentSectionMeta.badge}</span>
              )}
            </div>
            <p className="visitas-section-subtitle">{currentSectionMeta.subtitle}</p>
          </div>

          {activeTab === 'list' && visitas.length > 0 && (
            <div className="visitas-section-banner-actions">
              <a
                href={exportHistoryUrl}
                className="visitas-excel-export-btn"
                title="Exportar listado filtrado a Excel"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                  <polyline points="7 10 12 15 17 10" />
                  <line x1="12" y1="15" x2="12" y2="3" />
                </svg>
                <span>Exportar a Excel</span>
              </a>
            </div>
          )}
        </div>
      )}

      {/* Execution Form View (Active when Auxiliar has opened a task) */}
      {activeExecutionVisit ? (
        <div className="new-visita-tab animate-fade-in no-print">
          <div className="card shadow-md">
            <div className="card-header execution-header" style={{ borderLeftColor: activeExecutionVisit.area_color || '#6B3A2A', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
              <div className="exec-title">
                <h3 style={{ margin: 0, fontSize: '1.2rem' }}>🛠️ Ejecución de Visita / Tarea</h3>
                <p style={{ margin: '4px 0 0 0', fontSize: '0.85rem' }}><strong>Punto de Venta:</strong> {activeExecutionVisit.pdv_nombre} | <strong>Área:</strong> {activeExecutionVisit.area_nombre} ({activeExecutionVisit.area_tipo_flujo === 'tecnico' ? 'Flujo Técnico' : 'Flujo Administrativo'})</p>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setActiveExecutionVisit(null)} style={{ fontWeight: 'bold', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                  Volver a la lista ⬅
                </button>
                <button
                  type="button"
                  onClick={() => setActiveExecutionVisit(null)}
                  style={{ backgroundColor: '#EF4444', color: '#FFF', border: 'none', width: '34px', height: '34px', borderRadius: '50%', fontSize: '1.2rem', fontWeight: 'bold', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 2px 5px rgba(239, 68, 68, 0.3)' }}
                  title="Cerrar vista de ejecución (×)"
                >
                  ×
                </button>
              </div>
            </div>
            <div className="card-body">
              {submitSuccess && <div className="success-alert">{submitSuccess}</div>}
              {submitError && <div className="error-alert">{submitError}</div>}

              <form onSubmit={handleFinishWork} className="visita-form">

                {/* 0. Equipment Verification for Technical Flow */}
                {activeExecutionVisit.area_tipo_flujo === 'tecnico' && (
                  <div className="equipment-association-section card shadow-sm" style={{ marginBottom: '20px', borderLeft: '4px solid #6B3A2A' }}>
                    <div className="card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 20px', backgroundColor: 'var(--color-bg-secondary)', borderBottom: '1px solid var(--color-border-light)' }}>
                      <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 'bold', color: 'var(--color-primary-dark)' }}>🖥️ Identificación de Equipo (Obligatorio)</h4>
                      {equipoData && (
                        <span className="badge" style={{ backgroundColor: '#2e7d32', color: '#fff', padding: '4px 8px', borderRadius: '4px', fontSize: '0.75rem', fontWeight: 'bold' }}>
                          ✓ Vinculado
                        </span>
                      )}
                    </div>
                    <div className="card-body" style={{ padding: '15px' }}>
                      <p style={{ fontSize: '0.85rem', color: '#666', marginBottom: '12px', marginTop: 0 }}>
                        Ingresa el ID del equipo, sticker o escanea su código QR/barra para vincular el equipo a esta visita de soporte técnico.
                      </p>

                      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                        <div className="form-group" style={{ margin: 0 }}>
                          <label className="form-label" htmlFor="exec-equipo-id" style={{ fontSize: '0.8rem', fontWeight: 'bold', marginBottom: '4px', display: 'block' }}>Código, Serial o Últimos 4 o 5 Dígitos del Sticker</label>
                          <div style={{ fontSize: '0.74rem', color: '#166534', backgroundColor: '#F0FDF4', padding: '4px 8px', borderRadius: '4px', marginBottom: '6px' }}>
                            ✨ Puedes escribir solamente los <strong>últimos 4 o 5 dígitos</strong> (Ej: <code>0144</code> o <code>2539</code>)
                          </div>
                          <div style={{ display: 'flex', gap: '8px' }}>
                            <input
                              id="exec-equipo-id"
                              type="text"
                              className="form-input"
                              style={{ textTransform: 'uppercase', flex: 1, padding: '8px 12px', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-md)' }}
                              placeholder="Ej: 0144, 2539 o EQ-1002"
                              value={equipoId}
                              onChange={(e) => setEquipoId(e.target.value)}
                            />
                            <button
                              type="button"
                              className="btn btn-secondary"
                              style={{ whiteSpace: 'nowrap', padding: '8px 16px' }}
                              onClick={() => loadEquipmentDetails(equipoId)}
                              disabled={equipoSearchLoading || !equipoId.trim()}
                            >
                              {equipoSearchLoading ? 'Buscando...' : '🔍 Buscar'}
                            </button>
                          </div>
                        </div>

                        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginTop: '4px' }}>
                          {isScanningEquipo ? (
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              onClick={stopCameraScanEquipo}
                              style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '6px 12px', fontSize: '0.8rem' }}
                            >
                              🛑 Detener Cámara
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={startCameraScanEquipo}
                              style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '6px 12px', fontSize: '0.8rem', background: 'linear-gradient(135deg, var(--color-primary-dark) 0%, var(--color-primary) 100%)', border: 'none' }}
                            >
                              📷 Escanear QR / Código de Barras
                            </button>
                          )}

                          <label className="btn btn-secondary btn-sm" style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', margin: 0, padding: '6px 12px', fontSize: '0.8rem' }}>
                            📁 Subir Imagen QR
                            <input
                              type="file"
                              accept=".png,.jpg,.jpeg,image/png,image/jpeg"
                              style={{ display: 'none' }}
                              onChange={handleFileChangeEquipo}
                            />
                          </label>
                        </div>
                      </div>

                      {/* Error Alert */}
                      {equipoSearchError && (
                        <div className="error-alert" style={{ marginTop: '12px', padding: '10px', fontSize: '0.85rem', borderRadius: 'var(--radius-md)', backgroundColor: '#ffebee', color: '#c62828', border: '1px solid #ffcdd2' }}>
                          <div style={{ marginBottom: '6px' }}>⚠️ {equipoSearchError}</div>
                          {equiposSugeridosVisita && equiposSugeridosVisita.length > 0 && (
                            <div style={{ marginTop: '10px', background: '#FFF7ED', border: '1px solid #FDBA74', borderRadius: '8px', padding: '10px' }}>
                              <strong style={{ display: 'block', marginBottom: '6px', color: '#9A3412', fontSize: '0.82rem' }}>🎯 Coincidencias encontradas con esos dígitos - Selecciona uno:</strong>
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '200px', overflowY: 'auto' }}>
                                {equiposSugeridosVisita.map((eq, i) => (
                                  <button
                                    key={eq.id || i}
                                    type="button"
                                    onClick={() => loadEquipmentDetails(eq.id)}
                                    style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#FFF', border: '1px solid #FED7AA', padding: '8px 10px', borderRadius: '6px', cursor: 'pointer', textAlign: 'left' }}
                                  >
                                    <div>
                                      <strong style={{ color: '#1E293B', display: 'block', fontSize: '0.85rem' }}>{eq.nombre}</strong>
                                      <span style={{ fontSize: '0.75rem', color: '#64748B' }}>Sticker/ID: <strong style={{ color: '#C2410C' }}>{eq.id}</strong> | Serie: {eq.serie || 'N/A'}</span>
                                    </div>
                                    <span style={{ background: '#FFEDD5', color: '#C2410C', fontWeight: 'bold', padding: '2px 8px', borderRadius: '10px', fontSize: '0.72rem', marginLeft: '6px' }}>
                                      📍 {eq.pdv_nombre}
                                    </span>
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Camera Container */}
                      {isScanningEquipo && (
                        <div style={{ marginTop: '15px', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-lg)', overflow: 'hidden', backgroundColor: '#000', padding: '10px' }}>
                          <div id="reader-equipo" style={{ width: '100%', maxWidth: '350px', margin: '0 auto' }}></div>
                        </div>
                      )}

                      {/* Hidden helper for file scanning */}
                      <div id="reader-equipo-hidden" style={{ display: 'none' }}></div>

                      {/* Equipment Details Display */}
                      {equipoData && (
                        <div className="equipment-details-box" style={{ marginTop: '15px', padding: '12px', borderRadius: 'var(--radius-md)', border: '1px solid #c8e6c9', backgroundColor: '#e8f5e9', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                          <h5 style={{ margin: 0, color: '#2e7d32', fontWeight: 'bold', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '5px' }}>🖥️ Equipo Vinculado:</h5>
                          <div style={{ fontSize: '0.8rem', color: '#2e7d32', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px', paddingLeft: '4px' }}>
                            <div><strong>Nombre:</strong> <span style={{ color: '#333' }}>{equipoData.nombre}</span></div>
                            <div><strong>ID/QR:</strong> <span style={{ color: '#333' }}>{equipoData.id}</span></div>
                            <div><strong>Marca:</strong> <span style={{ color: '#333' }}>{equipoData.marca || 'N/A'}</span></div>
                            <div><strong>Modelo:</strong> <span style={{ color: '#333' }}>{equipoData.modelo || 'N/A'}</span></div>
                            <div><strong>Serie:</strong> <span style={{ color: '#333' }}>{equipoData.serie || 'N/A'}</span></div>
                            <div><strong>PDV:</strong> <span style={{ color: '#333' }}>{equipoData.pdv_nombre}</span></div>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Check list Renderer (conditional on template existance) */}
                {(activePlantilla || (activeExecutionVisit && activeExecutionVisit.campos_personalizados)) && (
                  <div className="dynamic-template-section card shadow-sm">
                    <div className="card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <h4 style={{ margin: 0, color: '#1E293B', fontWeight: 'bold' }}>
                          📋 Checklist Formulario: {activeExecutionVisit.campos_personalizados ? 'Tareas Personalizadas de la Visita' : (activePlantilla ? activePlantilla.nombre : 'Checklist')}
                        </h4>
                        <span className="badge" style={{ background: '#7C3AED', color: '#FFF', fontSize: '0.78rem', fontWeight: '900', padding: '4px 10px', borderRadius: '14px' }}>
                          v{activeExecutionVisit.version_checklist || activePlantilla?.version || 1}
                        </span>
                      </div>
                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          onClick={() => {
                            if (!confirm('¿Desea personalizar o editar los ítems del checklist únicamente para esta visita? Podrá añadir/quitar preguntas sin afectar la plantilla general o restaurar el original.')) return;
                            const currentCampos = safeParseCampos(activeExecutionVisit.campos_personalizados || activePlantilla?.campos);
                            setEditingVisitCampos(currentCampos);
                            setShowVisitChecklistModal(true);
                          }}
                          className="btn btn-secondary btn-sm"
                          style={{ background: '#F8FAFC', color: '#334155', border: '1px solid #CBD5E1', fontWeight: 'bold', padding: '6px 14px', borderRadius: '8px', cursor: 'pointer', boxShadow: '0 1px 2px rgba(0,0,0,0.05)' }}
                        >
                          ✏️ Modificar Ítems (v{activeExecutionVisit.version_checklist || activePlantilla?.version || 1})
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingTemplateId(null);
                            setShowVersionModal(true);
                          }}
                          className="btn btn-secondary btn-sm"
                          style={{ background: '#F5F3FF', color: '#6D28D9', border: '1px solid #DDD6FE', fontWeight: 'bold', padding: '6px 14px', borderRadius: '8px', cursor: 'pointer' }}
                        >
                          🕒 Historial v{activeExecutionVisit.version_checklist || activePlantilla?.version || 1}
                        </button>
                      </div>
                    </div>
                    <div className="card-body">
                      {(() => {
                        const parsedCampos = safeParseCampos(activeExecutionVisit.campos_personalizados || activePlantilla?.campos);
                        const firstField = parsedCampos[0];
                        if (firstField && (firstField.tipo === 'matrix' || firstField.tipo === 'simple_checklist')) {
                          return (
                            <MatrixChecklistForm
                              template={{
                                ...firstField,
                                code: firstField.code || activePlantilla?.code || activePlantilla?.codigo || '',
                                nombre: firstField.nombre || activePlantilla?.nombre || ''
                              }}
                              answers={formAnswers}
                              onChange={handleInputChange}
                              activeTab={activeMatrixTab}
                              onTabChange={setActiveMatrixTab}
                              observaciones={formObservaciones}
                              onObservacionesChange={(val) => setFormObservaciones(val)}
                              onSaveProgress={handleSaveProgress}
                              savingProgress={savingProgress}
                              evidenciasList={evidenciasList}
                              onMultiFileUpload={handleMultiFileUpload}
                              onRemoveEvidencia={handleRemoveEvidencia}
                              evidenciasUploading={evidenciasUploading}
                            />
                          );
                        } else {
                          return parsedCampos.map((field, idx) => (
                            <div key={idx} className="form-group">
                              {field.tipo === 'checkbox' && (
                                <div className="checkbox-field-group">
                                  <input
                                    id={`exec-field-${field.nombre}`}
                                    type="checkbox"
                                    className="form-checkbox"
                                    checked={!!formAnswers[field.nombre]}
                                    onChange={(e) => handleInputChange(field.nombre, e.target.checked)}
                                  />
                                  <label htmlFor={`exec-field-${field.nombre}`} className="checkbox-field-label">
                                    {field.label} {field.requerido && <span className="req-star">*</span>}
                                  </label>
                                </div>
                              )}

                              {field.tipo === 'textarea' && (
                                <>
                                  <label className="form-label" htmlFor={`exec-field-${field.nombre}`}>
                                    {field.label} {field.requerido && <span className="req-star">*</span>}
                                  </label>
                                  <textarea
                                    id={`exec-field-${field.nombre}`}
                                    className="form-textarea"
                                    value={formAnswers[field.nombre] || ''}
                                    onChange={(e) => handleInputChange(field.nombre, e.target.value)}
                                    required={field.requerido}
                                  ></textarea>
                                </>
                              )}

                              {field.tipo === 'text' && (
                                <>
                                  <label className="form-label" htmlFor={`exec-field-${field.nombre}`}>
                                    {field.label} {field.requerido && <span className="req-star">*</span>}
                                  </label>
                                  <input
                                    id={`exec-field-${field.nombre}`}
                                    type="text"
                                    className="form-input"
                                    value={formAnswers[field.nombre] || ''}
                                    onChange={(e) => handleInputChange(field.nombre, e.target.value)}
                                    required={field.requerido}
                                  />
                                </>
                              )}

                              {field.tipo === 'number' && (
                                <>
                                  <label className="form-label" htmlFor={`exec-field-${field.nombre}`}>
                                    {field.label} {field.requerido && <span className="req-star">*</span>}
                                  </label>
                                  <input
                                    id={`exec-field-${field.nombre}`}
                                    type="number"
                                    className="form-input"
                                    value={formAnswers[field.nombre] || 0}
                                    onChange={(e) => handleInputChange(field.nombre, parseInt(e.target.value) || 0)}
                                    required={field.requerido}
                                  />
                                </>
                              )}

                              {field.tipo === 'date' && (
                                <>
                                  <label className="form-label" htmlFor={`exec-field-${field.nombre}`}>
                                    {field.label} {field.requerido && <span className="req-star">*</span>}
                                  </label>
                                  <input
                                    id={`exec-field-${field.nombre}`}
                                    type="date"
                                    className="form-input"
                                    value={formAnswers[field.nombre] || ''}
                                    onChange={(e) => handleInputChange(field.nombre, e.target.value)}
                                    required={field.requerido}
                                  />
                                </>
                              )}
                            </div>
                          ));
                        }
                      })()}
                    </div>
                  </div>
                )}

                {/* Modal para Editar/Personalizar los Ítems de la Visita actual */}
                {showVisitChecklistModal && (
                  <div
                    className="modal-overlay animate-fade-in"
                    style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.65)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1100, padding: '20px' }}
                    onClick={(e) => {
                      if (e.target && e.target.className && typeof e.target.className === 'string' && e.target.className.includes('modal-overlay')) {
                        setShowVisitChecklistModal(false);
                      }
                    }}
                  >
                    <div className="card shadow-xl" style={{ width: '100%', maxWidth: '850px', maxHeight: '85vh', overflowY: 'auto', background: '#FFF', borderRadius: '18px', padding: '26px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '2px solid #E2E8F0', paddingBottom: '16px', marginBottom: '20px' }}>
                        <div>
                          <h3 style={{ margin: 0, color: '#1E293B', fontSize: '1.25rem', fontWeight: '900', display: 'flex', alignItems: 'center', gap: '8px' }}>
                            ✏️ Personalización del Checklist de la Visita ID #{(activeExecutionVisit || selectedVisit)?.id}
                          </h3>
                          <p style={{ margin: '4px 0 0 0', fontSize: '0.85rem', color: '#64748B' }}>
                            Modifica o adapta las tareas y preguntas exclusivamente para esta visita. Se creará un registro de versión sin alterar la plantilla global de tu área.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setShowVisitChecklistModal(false)}
                          style={{ background: '#EF4444', border: 'none', width: '38px', height: '38px', borderRadius: '50%', fontSize: '1.4rem', fontWeight: '900', cursor: 'pointer', color: '#FFF', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 2px 6px rgba(239, 68, 68, 0.4)' }}
                          title="Cerrar (✕)"
                        >
                          ✕
                        </button>
                      </div>

                      {Array.isArray(editingVisitCampos) && editingVisitCampos.length > 0 && (editingVisitCampos[0].tipo === 'matrix' || editingVisitCampos[0].tipo === 'simple_checklist') && Array.isArray(editingVisitCampos[0].secciones) ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
                          <div className="warning-alert" style={{ backgroundColor: '#FFFBEB', color: '#B45309', borderLeft: '4px solid #F59E0B', padding: '12px', borderRadius: '8px', fontSize: '0.85rem' }}>
                            💡 <strong>Matriz de Calidad / Fija:</strong> Puedes adaptar el texto de cada aspecto o pregunta de evaluación abajo. La estructura de secciones y columnas se conserva para la exportación a Excel/PDF.
                          </div>
                          {(Array.isArray(editingVisitCampos[0]?.secciones) ? editingVisitCampos[0].secciones : []).map((sec, sIdx) => (
                            <div key={sIdx} style={{ background: '#F8FAFC', padding: '15px', borderRadius: '12px', border: '1px solid #E2E8F0' }}>
                              <h5 style={{ fontWeight: '800', marginBottom: '10px', color: '#3B82F6', fontSize: '0.9rem' }}>📁 {sec?.nombre || `Sección ${sIdx + 1}`}</h5>
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                                {(Array.isArray(sec?.filas) ? sec.filas : []).map((fila, rIdx) => (
                                  <div key={rIdx} style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                                    <span style={{ fontSize: '0.75rem', color: '#64748B', minWidth: '25px', fontWeight: 'bold' }}>{rIdx + 1}.</span>
                                    <input
                                      type="text"
                                      className="form-input"
                                      value={fila || ''}
                                      onChange={(e) => {
                                        const updated = JSON.parse(JSON.stringify(editingVisitCampos));
                                        if (updated[0]?.secciones?.[sIdx]?.filas) {
                                          updated[0].secciones[sIdx].filas[rIdx] = e.target.value;
                                          setEditingVisitCampos(updated);
                                        }
                                      }}
                                      style={{ flex: 1, fontWeight: '600' }}
                                    />
                                  </div>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
                          {Array.isArray(editingVisitCampos) && editingVisitCampos.map((field, idx) => (
                            <div key={idx} className="card shadow-sm" style={{ padding: '15px', background: '#F8FAFC', border: '1px solid #CBD5E1', borderRadius: '10px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                <span className="badge" style={{ background: '#E2E8F0', color: '#334155', fontSize: '0.72rem', fontWeight: 'bold' }}>
                                  {field?.tipo === 'checkbox' && '☑️ Checkbox / Sí - No'}
                                  {field?.tipo === 'textarea' && '📝 Texto Largo / Observaciones'}
                                  {field?.tipo === 'text' && '✍️ Texto Corto'}
                                  {field?.tipo === 'number' && '🔢 Número'}
                                </span>
                                <div style={{ display: 'flex', gap: '6px' }}>
                                  <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    disabled={idx === 0}
                                    onClick={() => {
                                      const updated = [...editingVisitCampos];
                                      [updated[idx - 1], updated[idx]] = [updated[idx], updated[idx - 1]];
                                      setEditingVisitCampos(updated);
                                    }}
                                    style={{ padding: '2px 8px' }}
                                  >▲</button>
                                  <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    disabled={idx === editingVisitCampos.length - 1}
                                    onClick={() => {
                                      const updated = [...editingVisitCampos];
                                      [updated[idx + 1], updated[idx]] = [updated[idx], updated[idx + 1]];
                                      setEditingVisitCampos(updated);
                                    }}
                                    style={{ padding: '2px 8px' }}
                                  >▼</button>
                                  <button
                                    type="button"
                                    className="btn btn-danger btn-sm"
                                    onClick={() => {
                                      const updated = editingVisitCampos.filter((_, i) => i !== idx);
                                      setEditingVisitCampos(updated);
                                    }}
                                    style={{ padding: '2px 8px' }}
                                  >🗑️ Eliminar</button>
                                </div>
                              </div>
                              <div>
                                <label className="form-label" style={{ fontSize: '0.75rem', color: '#475569' }}>Etiqueta o Pregunta</label>
                                <input
                                  type="text"
                                  className="form-input"
                                  value={field?.label || ''}
                                  onChange={(e) => {
                                    const updated = [...editingVisitCampos];
                                    if (updated[idx]) {
                                      updated[idx].label = e.target.value;
                                      setEditingVisitCampos(updated);
                                    }
                                  }}
                                  style={{ fontWeight: 'bold' }}
                                />
                              </div>
                            </div>
                          ))}

                          <div className="card shadow-sm" style={{ padding: '16px', border: '1.5px dashed #94A3B8', background: '#FFF' }}>
                            <h5 style={{ margin: '0 0 10px 0', color: '#1E293B', fontSize: '0.88rem', fontWeight: 'bold' }}>➕ Añadir Nuevo Ítem a la Visita</h5>
                            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                              <select id="new-visit-field-type" className="form-select" style={{ width: '180px' }}>
                                <option value="checkbox">☑️ Sí / No</option>
                                <option value="textarea">📝 Observación Largo</option>
                                <option value="text">✍️ Respuesta Corta</option>
                              </select>
                              <input id="new-visit-field-label" type="text" className="form-input" placeholder="Pregunta o tarea nueva..." style={{ flex: 1, minWidth: '200px' }} />
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={() => {
                                  const labelEl = document.getElementById('new-visit-field-label');
                                  const typeEl = document.getElementById('new-visit-field-type');
                                  if (!labelEl || !labelEl.value.trim()) return alert('Ingrese la etiqueta del ítem');
                                  const labelVal = labelEl.value.trim();
                                  const newField = {
                                    nombre: `item_custom_${Date.now()}`,
                                    label: labelVal,
                                    tipo: typeEl ? typeEl.value : 'checkbox',
                                    requerido: false
                                  };
                                  setEditingVisitCampos(Array.isArray(editingVisitCampos) ? [...editingVisitCampos, newField] : [newField]);
                                  labelEl.value = '';
                                }}
                              >
                                Añadir
                              </button>
                            </div>
                          </div>
                        </div>
                      )}

                      <div style={{ marginTop: '24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '2px solid #E2E8F0', paddingTop: '16px', flexWrap: 'wrap', gap: '10px' }}>
                        <button
                          type="button"
                          onClick={() => {
                            if (!confirm('¿Está seguro de restaurar los ítems a la plantilla original? Se eliminarán las personalizaciones de esta visita.')) return;
                            const originalCampos = safeParseCampos(activePlantilla?.campos);
                            setEditingVisitCampos(originalCampos);
                          }}
                          style={{ background: '#FEF2F2', color: '#DC2626', border: '1px solid #FECACA', padding: '10px 18px', borderRadius: '10px', fontWeight: 'bold', cursor: 'pointer' }}
                        >
                          🔄 Restaurar Plantilla Original
                        </button>

                        <div style={{ display: 'flex', gap: '12px' }}>
                          <button
                            type="button"
                            onClick={() => setShowVisitChecklistModal(false)}
                            style={{ background: '#F1F5F9', color: '#475569', border: 'none', padding: '10px 20px', borderRadius: '10px', fontWeight: 'bold', cursor: 'pointer' }}
                          >
                            Cancelar
                          </button>
                          <button
                            type="button"
                            disabled={isSavingTemplate}
                            onClick={handleSaveVisitChecklistCustom}
                            className="btn btn-success"
                            style={{ padding: '10px 24px', fontWeight: '900', fontSize: '0.95rem' }}
                          >
                            {isSavingTemplate ? 'Guardando...' : '💾 Guardar Ítems para esta Visita'}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Category Selection for Sistemas / Mantenimiento in Execution Form */}
                {[1, 4, 9, 12, 16].includes(userRole) && (activeExecutionVisit.area_id === 3 || activeExecutionVisit.area_id === 7) && (
                  <div className="category-selection-section card shadow-sm" style={{ marginBottom: '20px', borderLeft: '4px solid #8B6914' }}>
                    <div className="card-header" style={{ padding: '12px 20px', backgroundColor: 'var(--color-bg-secondary)', borderBottom: '1px solid var(--color-border-light)' }}>
                      <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 'bold', color: 'var(--color-primary-dark)' }}>📋 Categoría del Soporte (Obligatorio)</h4>
                    </div>
                    <div className="card-body" style={{ padding: '15px' }}>
                      <div className="form-group" style={{ margin: 0 }}>
                        <label className="form-label" htmlFor="exec-categoria-id" style={{ fontSize: '0.8rem', fontWeight: 'bold', marginBottom: '4px', display: 'block' }}>Seleccionar Categoría / Subcategoría</label>
                        <SearchableCategorySelect
                          categories={categorias}
                          selectedId={selectedCategoriaId}
                          onChange={(val) => setSelectedCategoriaId(val)}
                          areaId={activeExecutionVisit.area_id}
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* Additional inputs based on workflow type */}
                <div className="additional-form-block card shadow-sm">
                  <div className="card-header">
                    <h4>📝 Datos Adicionales de la Ejecución</h4>
                  </div>
                  <div className="card-body">

                    {(!activePlantilla || !activePlantilla.campos || (() => {
                      try { return safeParseCampos(activePlantilla.campos)[0]?.tipo !== 'matrix'; } catch (e) { return true; }
                    })()) && (
                        <div className="form-group">
                          <label className="form-label" htmlFor="exec-observaciones">Observaciones Generales</label>
                          <textarea
                            id="exec-observaciones"
                            className="form-textarea"
                            placeholder="Escriba aquí anotaciones del trabajo realizado..."
                            value={formObservaciones}
                            onChange={(e) => setFormObservaciones(e.target.value)}
                          ></textarea>
                        </div>
                      )}

                    {/* Specific Fields for Administrative Flow */}
                    {activeExecutionVisit.area_tipo_flujo !== 'tecnico' && (
                      <>
                        <div className="form-group">
                          <label className="form-label" htmlFor="exec-hallazgos">Hallazgos Registrados</label>
                          <textarea
                            id="exec-hallazgos"
                            className="form-textarea"
                            placeholder="Describa los hallazgos críticos detectados..."
                            value={formHallazgos}
                            onChange={(e) => setFormHallazgos(e.target.value)}
                          ></textarea>
                        </div>
                        <div className="form-group">
                          <label className="form-label" htmlFor="exec-acciones">Acciones Correctivas Recomendadas</label>
                          <textarea
                            id="exec-acciones"
                            className="form-textarea"
                            placeholder="Acciones sugeridas a tomar..."
                            value={formAccionesCorrectivas}
                            onChange={(e) => setFormAccionesCorrectivas(e.target.value)}
                          ></textarea>
                        </div>
                      </>
                    )}

                    {/* Specific Fields for Technical Flow */}
                    {activeExecutionVisit.area_tipo_flujo === 'tecnico' && (
                      <div className="form-group">
                        <label className="form-label" htmlFor="exec-repuestos">Materiales / Repuestos Utilizados (Opcional)</label>
                        <textarea
                          id="exec-repuestos"
                          className="form-textarea"
                          placeholder="Disco duro SSD 500GB, Ram 8GB, Conector RJ45, etc..."
                          value={formRepuestos}
                          onChange={(e) => setFormRepuestos(e.target.value)}
                        ></textarea>
                      </div>
                    )}

                    {/* Evidencias Múltiples (Solo se muestra aquí si no hay checklist integrado visible) */}
                    {(() => {
                      const parsedCampos = safeParseCampos(activeExecutionVisit.campos_personalizados || activePlantilla?.campos);
                      const firstField = parsedCampos[0];
                      const hasChecklist = firstField && (firstField.tipo === 'matrix' || firstField.tipo === 'simple_checklist');
                      return !hasChecklist;
                    })() && (
                      <div className="evidencias-upload-section" style={{ marginTop: '24px' }}>
                        <h5 style={{ fontSize: '1.08rem', fontWeight: '800', color: '#1E293B', marginBottom: '14px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                          📸 Registro de Evidencias Fotográficas y Hallazgos ({evidenciasList.length} adjuntas)
                        </h5>

                        {/* Galería de Evidencias Múltiples */}
                        <div style={{ padding: '20px', backgroundColor: '#EFF6FF', borderRadius: '14px', border: '2px dashed #3B82F6', marginBottom: '20px' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '16px' }}>
                            <div>
                              <strong style={{ display: 'block', color: '#1E3A8A', fontSize: '0.95rem' }}>Adjuntar Evidencias Fotográficas al Checklist</strong>
                              <span style={{ fontSize: '0.82rem', color: '#3B82F6', fontWeight: '600' }}>
                                {activeExecutionVisit.area_tipo_flujo !== 'tecnico'
                                  ? 'Puedes subir varias fotos al mismo tiempo (ej. 5 o más evidencias de la inspección de calidad). No requiere foto antes/después.'
                                  : 'Adjunta evidencias adicionales, documentos técnicos o fotografías complementarias.'}
                              </span>
                            </div>
                            <div>
                              <input
                                id="exec-upload-evidencias-multi"
                                type="file"
                                accept=".png,.jpg,.jpeg,image/png,image/jpeg,application/pdf"
                                multiple
                                onChange={handleMultiFileUpload}
                                style={{ display: 'none' }}
                              />
                              <button
                                type="button"
                                onClick={() => document.getElementById('exec-upload-evidencias-multi').click()}
                                disabled={evidenciasUploading}
                                style={{
                                  background: '#2563EB',
                                  color: '#FFF',
                                  border: 'none',
                                  padding: '12px 20px',
                                  borderRadius: '10px',
                                  fontWeight: '800',
                                  fontSize: '0.88rem',
                                  cursor: 'pointer',
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '8px',
                                  boxShadow: '0 2px 6px rgba(37,99,235,0.3)',
                                  transition: 'all 0.2s'
                                }}
                              >
                                {evidenciasUploading ? '⌛ Subiendo evidencias...' : '➕ Adjuntar Evidencias (Subir 5+ fotos)'}
                              </button>
                            </div>
                          </div>

                          {evidenciasList.length > 0 ? (
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: '14px', marginTop: '14px' }}>
                              {evidenciasList.map((ev, idx) => (
                                <div key={ev.id || idx} style={{ backgroundColor: '#FFF', border: '1px solid #BFDBFE', borderRadius: '10px', padding: '10px', display: 'flex', flexDirection: 'column', alignItems: 'center', position: 'relative', boxShadow: '0 1px 3px rgba(0,0,0,0.05)' }}>
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveEvidencia(idx)}
                                    style={{ position: 'absolute', top: '6px', right: '6px', background: '#EF4444', color: '#FFF', border: 'none', borderRadius: '50%', width: '24px', height: '24px', fontSize: '0.8rem', fontWeight: 'bold', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 2 }}
                                    title="Eliminar evidencia"
                                  >
                                    ×
                                  </button>
                                  {ev.url && (ev.url.match(/\.(jpeg|jpg|gif|png|webp|bmp)$/i) || ev.url.includes('/uploads/')) ? (
                                    <div style={{ width: '100%', height: '90px', borderRadius: '8px', overflow: 'hidden', marginBottom: '8px', backgroundColor: '#F1F5F9' }}>
                                      <img src={ev.url} alt={`Evidencia ${idx + 1}`} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                    </div>
                                  ) : (
                                    <div style={{ width: '100%', height: '90px', borderRadius: '8px', backgroundColor: '#E2E8F0', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '2rem', marginBottom: '8px' }}>
                                      📄
                                    </div>
                                  )}
                                  <span style={{ fontSize: '0.75rem', fontWeight: '700', color: '#1E293B', width: '100%', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', textAlign: 'center' }}>
                                    {ev.nombre || `Foto ${idx + 1}`}
                                  </span>
                                  <a href={ev.url} target="_blank" rel="noreferrer" style={{ fontSize: '0.72rem', color: '#6B3A2A', textDecoration: 'underline', marginTop: '4px', fontWeight: '600' }}>
                                    Ver foto
                                  </a>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <div style={{ textAlign: 'center', padding: '24px 10px', color: '#785A46', fontSize: '0.88rem', fontWeight: '600' }}>
                              No hay fotografías adjuntas aún. Haz clic en "➕ Adjuntar Evidencias (Subir 5+ fotos)" para cargar múltiples fotos de la inspección.
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    <div className="evidencias-upload-section" style={{ marginTop: (() => {
                      const pc = safeParseCampos(activeExecutionVisit.campos_personalizados || activePlantilla?.campos);
                      const ff = pc[0];
                      return (ff && (ff.tipo === 'matrix' || ff.tipo === 'simple_checklist')) ? '0px' : '24px';
                    })() }}>
                      {/* Solo mostrar Antes y Después si es Flujo Técnico (Mantenimiento / Sistemas / Soporte Técnico) */}
                      {activeExecutionVisit.area_tipo_flujo === 'tecnico' && (
                        <div style={{ marginTop: '20px' }}>
                          <h6 style={{ fontSize: '0.95rem', fontWeight: '700', color: '#334155', marginBottom: '12px' }}>
                            📸 Registro Técnico Comparativo (Obligatorio en Mantenimiento / Sistemas)
                          </h6>
                          <div className="upload-fields-grid">
                            {/* 1. Foto del ANTES */}
                            <div className="upload-card" style={{ backgroundColor: '#F8FAFC', padding: '14px', borderRadius: '12px', border: '1px solid #E2E8F0' }}>
                              <label className="form-label" style={{ fontWeight: '700', color: '#334155' }}>
                                Foto del ANTES <span className="req-star">*</span>
                              </label>
                              <div className="real-upload-control" style={{ marginTop: '8px' }}>
                                <input
                                  id="exec-upload-antes"
                                  type="file"
                                  accept=".png,.jpg,.jpeg,image/png,image/jpeg"
                                  onChange={(e) => handleFileUpload(e, 'antes', setAntesFile, setAntesUrl, setAntesUploading)}
                                  style={{ display: 'none' }}
                                />
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm btn-block"
                                  onClick={() => document.getElementById('exec-upload-antes').click()}
                                  disabled={antesUploading}
                                  style={{ width: '100%' }}
                                >
                                  {antesUploading ? 'Subiendo...' : '📸 Cargar Foto Antes'}
                                </button>
                                {antesUrl && (
                                  <div className="upload-success-badge" style={{ marginTop: '8px', fontSize: '0.78rem', color: '#15803D' }}>
                                    ✓ Subido: <a href={antesUrl} target="_blank" rel="noreferrer" style={{ fontWeight: 'bold' }}>Ver imagen</a>
                                  </div>
                                )}
                              </div>
                            </div>

                            {/* 2. Foto del DESPUÉS */}
                            <div className="upload-card" style={{ backgroundColor: '#F8FAFC', padding: '14px', borderRadius: '12px', border: '1px solid #E2E8F0' }}>
                              <label className="form-label" style={{ fontWeight: '700', color: '#334155' }}>
                                Foto del DESPUÉS <span className="req-star">*</span>
                              </label>
                              <div className="real-upload-control" style={{ marginTop: '8px' }}>
                                <input
                                  id="exec-upload-despues"
                                  type="file"
                                  accept=".png,.jpg,.jpeg,image/png,image/jpeg"
                                  onChange={(e) => handleFileUpload(e, 'despues', setDespuesFile, setDespuesUrl, setDespuesUploading)}
                                  style={{ display: 'none' }}
                                />
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm btn-block"
                                  onClick={() => document.getElementById('exec-upload-despues').click()}
                                  disabled={despuesUploading}
                                  style={{ width: '100%' }}
                                >
                                  {despuesUploading ? 'Subiendo...' : '📸 Cargar Foto Después'}
                                </button>
                                {despuesUrl && (
                                  <div className="upload-success-badge" style={{ marginTop: '8px', fontSize: '0.78rem', color: '#15803D' }}>
                                    ✓ Subido: <a href={despuesUrl} target="_blank" rel="noreferrer" style={{ fontWeight: 'bold' }}>Ver imagen</a>
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Applicant Info and Signature for Technical/Systems Flow */}
                    {activeExecutionVisit.area_tipo_flujo === 'tecnico' && (
                      <div className="applicant-info-section card shadow-sm" style={{ marginTop: '20px', padding: '15px', backgroundColor: 'var(--color-bg-secondary)', border: '1px solid var(--color-border-light)' }}>
                        <h4 style={{ color: 'var(--color-primary-dark)', fontSize: '0.9rem', fontWeight: 'bold', marginBottom: '15px', borderBottom: '1px solid var(--color-border-light)', paddingBottom: '6px' }}>
                          👤 Información del Solicitante (Funcionario PDV)
                        </h4>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                          <div className="form-group">
                            <label className="form-label" htmlFor="solic-name">Nombre Completo del Solicitante *</label>
                            <input
                              id="solic-name"
                              type="text"
                              className="form-input"
                              placeholder="Ej. Kelly Marrugo"
                              value={solicitanteNombre}
                              onChange={(e) => setSolicitanteNombre(e.target.value)}
                              required
                            />
                          </div>

                          <div className="signature-section" style={{ marginTop: '10px' }}>
                            <SignaturePad
                              label="Firma del Funcionario de Punto de Venta *"
                              value={firmaPdv}
                              onSave={(base64) => setFirmaPdv(base64)}
                              onClear={() => setFirmaPdv('')}
                            />
                            {firmaPdv && (
                              <div className="upload-success-badge" style={{ marginTop: '8px' }}>
                                ✓ Firma del funcionario capturada
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Auxiliar Digital Signature for Technical Flow */}
                    {activeExecutionVisit.area_tipo_flujo === 'tecnico' && (
                      <div className="signature-section" style={{ marginTop: '20px' }}>
                        <SignaturePad
                          label="Firma de Conformidad de Ejecución (Auxiliar / Funcionario Tecnología) *"
                          value={auxiliarSignature}
                          onSave={(base64) => setAuxiliarSignature(base64)}
                          onClear={() => setAuxiliarSignature('')}
                        />
                        {auxiliarSignature && (
                          <div className="upload-success-badge" style={{ marginTop: '8px' }}>
                            ✓ Firma digital capturada
                          </div>
                        )}
                      </div>
                    )}

                  </div>
                </div>

                <div style={{ display: 'flex', gap: '14px', flexWrap: 'wrap', marginTop: '20px' }}>
                  <button
                    type="button"
                    onClick={handleSaveProgress}
                    disabled={savingProgress || submitLoading}
                    className="btn btn-secondary btn-lg"
                    style={{ flex: '1 1 220px', background: '#F3EFEA', color: '#6B3A2A', border: '2px solid #D6C7B8', fontWeight: 'bold' }}
                  >
                    <span>💾</span> {savingProgress ? 'Guardando en celular...' : 'Guardar Borrador en Celular / Servidor'}
                  </button>
                  <button
                    type="submit"
                    className="btn btn-primary btn-lg"
                    style={{ flex: '2 1 300px' }}
                    disabled={submitLoading || antesUploading || despuesUploading || soporteUploading}
                  >
                    {submitLoading ? 'Procesando...' : 'Finalizar y Guardar Visita'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      ) : null}

      {/* Tab 1: Auxiliar Tasks list */}
      {(!activeExecutionVisit && activeTab === 'pending_tasks') && (
        <div className="visitas-list-tab animate-fade-in no-print" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div className="card shadow-md" style={{ border: '1px solid #E8DDD4', overflow: 'hidden' }}>
            <div className="card-body px-0 py-0">
              {pendingVisits.length > 0 ? (
                <>
                  {/* Desktop Table View */}
                  <div className="table-responsive desktop-only-table">
                    <table className="visitas-table">
                      <thead>
                        <tr>
                          <th style={{ width: '115px' }}>Fecha</th>
                          <th>Punto de Venta</th>
                          <th>Área</th>
                          <th>Tipo / Referencia</th>
                          <th>Observaciones</th>
                          <th style={{ width: '135px' }}>Estado</th>
                          <th style={{ width: '210px', textAlign: 'right' }}>Acciones</th>
                        </tr>
                      </thead>
                      <tbody>
                        {pendingVisits.map((v) => (
                          <tr key={v.id}>
                            <td style={{ whiteSpace: 'nowrap', color: '#5C4033', fontWeight: 500 }}>{v.fecha}</td>
                            <td className="font-semibold" style={{ color: '#2C1810' }}>{v.pdv_nombre} <span style={{ color: '#8C7365', fontWeight: 500, fontSize: '0.8rem' }}>({v.ciudad_nombre})</span></td>
                            <td>
                              <span className="area-color-tag" style={{ borderLeftColor: v.area_color || '#6B3A2A' }}>
                                {v.area_nombre}
                              </span>
                            </td>
                            <td style={{ color: '#4A3528' }}>{v.tipo_visita_nombre || 'Visita Operativa'}</td>
                            <td style={{ maxWidth: '280px', color: '#6B5B52' }}>{v.observaciones || 'Sin detalles adicionales'}</td>
                            <td>
                              <span className={`status-pill ${v.estado}`}>
                                {v.estado === 'pendiente' && '⏳ Pendiente'}
                                {v.estado === 'en_progreso' && '⚙️ En Progreso'}
                                {v.estado === 'devuelta' && '❌ Devuelta'}
                              </span>
                            </td>
                            <td style={{ textAlign: 'right' }}>
                              <div className="action-buttons-group" style={{ justifyContent: 'flex-end' }}>
                                {v.origen === 'mantenimiento' ? (
                                  <button
                                    className="btn btn-primary btn-sm"
                                    style={{ background: v.area_color || '#6B3A2A', border: 'none', color: '#fff', fontWeight: 'bold' }}
                                    onClick={() => {
                                      const isSt = v.prefijo === 'ST' || String(v.id || '').startsWith('ST-');
                                      window.location.href = `${isSt ? '/sistemas' : '/mantenimiento'}?openTicket=${encodeURIComponent(v.id)}`;
                                    }}
                                  >
                                    {v.estado === 'en_progreso'
                                      ? `📋 Continuar ${String(v.id || '').startsWith('ST-') ? 'Ticket ST' : 'Ticket MT'}`
                                      : `🚀 Abrir ${String(v.id || '').startsWith('ST-') ? 'Ticket ST' : 'Ticket MT'}`}
                                  </button>
                                ) : (
                                  <>
                                    {v.estado === 'pendiente' && (
                                      <button className="btn btn-primary btn-sm" onClick={() => handleStartWork(v.id)}>
                                        Iniciar Trabajo 🚀
                                      </button>
                                    )}
                                    {v.estado === 'devuelta' && (
                                      <button className="btn btn-warning btn-sm" onClick={() => handleOpenExecutionForm(v)}>
                                        Corregir y Abrir ⚙️
                                      </button>
                                    )}
                                    {v.estado === 'en_progreso' && (
                                      <button className="btn btn-success btn-sm" onClick={() => handleOpenExecutionForm(v)}>
                                        Diligenciar Formulario 📋
                                      </button>
                                    )}
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile Card-based list */}
                  <div className="visitas-cards-grid mobile-only-cards" style={{ padding: '16px', flexDirection: 'column', gap: '14px' }}>
                    {pendingVisits.map((v) => {
                      const statusConfig = {
                        pendiente: { label: '⏳ PENDIENTE', bg: '#FEF3C7', color: '#92400E' },
                        en_progreso: { label: '⚙️ EN PROGRESO', bg: '#FDE68A', color: '#78350F' },
                        devuelta: { label: '❌ DEVUELTA', bg: '#FEE2E2', color: '#991B1B' }
                      };
                      const st = statusConfig[v.estado] || statusConfig.pendiente;

                      return (
                        <div
                          key={v.id}
                          className="visita-pending-card"
                          style={{
                            backgroundColor: '#fff',
                            border: '1.5px solid #e8ddd4',
                            borderRadius: '12px',
                            padding: '20px',
                            boxShadow: '0 2px 8px rgba(44, 24, 16, 0.05)',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '12px',
                            position: 'relative'
                          }}
                        >
                          {/* Card Top: PDV */}
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: '800', color: 'var(--color-primary-dark)', fontSize: '1rem' }}>
                              <span>📍</span> {v.pdv_nombre} ({v.ciudad_nombre})
                            </div>
                            <span
                              style={{
                                backgroundColor: st.bg,
                                color: st.color,
                                fontWeight: 'bold',
                                fontSize: '0.72rem',
                                padding: '4px 10px',
                                borderRadius: '20px',
                                whiteSpace: 'nowrap'
                              }}
                            >
                              {st.label}
                            </span>
                          </div>

                          {/* Card Content */}
                          <div className="pending-card-content-row" style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', flex: '1', minWidth: '150px' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.85rem', color: '#555' }}>
                                <span>📋</span> {v.area_nombre}
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.85rem', color: '#555' }}>
                                <span>📋</span> {v.tipo_visita_nombre || 'Soporte General'}
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem', color: '#888', fontStyle: 'italic' }}>
                                <span>📅</span> Programada: {v.fecha}
                              </div>
                            </div>

                            {v.observaciones && (
                              <div style={{ flex: '1', minWidth: '150px', backgroundColor: '#FAF6F0', borderRadius: '8px', padding: '10px', fontSize: '0.8rem', color: '#555', fontStyle: 'italic' }}>
                                <strong style={{ color: '#4A2518', fontStyle: 'normal' }}>Observaciones:</strong><br />
                                "{v.observaciones}"
                              </div>
                            )}
                          </div>

                          {/* Devuelta warning note */}
                          {v.estado === 'devuelta' && v.comentarios_jefe && (
                            <div style={{ backgroundColor: '#FEE2E2', borderRadius: '8px', padding: '10px', fontSize: '0.8rem', color: '#991B1B' }}>
                              <strong>⚠️ Nota del Jefe:</strong> "{v.comentarios_jefe}"
                            </div>
                          )}

                          {/* Card Footer Actions */}
                          <div className="pending-card-actions" style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', borderTop: '1px solid #f2ece6', paddingTop: '12px' }}>
                            {v.origen === 'mantenimiento' ? (
                              <button
                                className="btn btn-primary"
                                style={{
                                  backgroundColor: v.area_color || '#6B3A2A',
                                  color: '#fff',
                                  fontWeight: 'bold',
                                  fontSize: '0.82rem',
                                  padding: '10px 20px',
                                  borderRadius: '6px',
                                  cursor: 'pointer',
                                  width: '100%'
                                }}
                                onClick={() => {
                                  const isSt = v.prefijo === 'ST' || String(v.id || '').startsWith('ST-');
                                  window.location.href = `${isSt ? '/sistemas' : '/mantenimiento'}?openTicket=${encodeURIComponent(v.id)}`;
                                }}
                              >
                                {v.estado === 'en_progreso'
                                  ? `📋 Continuar ${String(v.id || '').startsWith('ST-') ? 'Ticket ST' : 'Ticket MT'}`
                                  : `🚀 Abrir ${String(v.id || '').startsWith('ST-') ? 'Ticket ST' : 'Ticket MT'}`}
                              </button>
                            ) : (
                              <>
                                {v.estado === 'pendiente' && (
                                  <button
                                    className="btn btn-primary"
                                    onClick={() => handleStartWork(v.id)}
                                    style={{
                                      backgroundColor: '#6B3A2A',
                                      color: '#fff',
                                      fontWeight: 'bold',
                                      fontSize: '0.82rem',
                                      padding: '10px 20px',
                                      borderRadius: '6px',
                                      cursor: 'pointer'
                                    }}
                                  >
                                    Iniciar Trabajo 🚀
                                  </button>
                                )}
                                {v.estado === 'devuelta' && (
                                  <button
                                    className="btn btn-warning"
                                    onClick={() => handleOpenExecutionForm(v)}
                                    style={{
                                      backgroundColor: '#F59E0B',
                                      color: '#fff',
                                      fontWeight: 'bold',
                                      fontSize: '0.82rem',
                                      padding: '10px 20px',
                                      borderRadius: '6px',
                                      cursor: 'pointer'
                                    }}
                                  >
                                    Corregir y Reenviar ⚙️
                                  </button>
                                )}
                                {v.estado === 'en_progreso' && (
                                  <button
                                    className="btn btn-success"
                                    onClick={() => handleOpenExecutionForm(v)}
                                    style={{
                                      backgroundColor: '#15803D',
                                      color: '#fff',
                                      fontWeight: 'bold',
                                      fontSize: '0.82rem',
                                      padding: '10px 20px',
                                      borderRadius: '6px',
                                      cursor: 'pointer'
                                    }}
                                  >
                                    Diligenciar Formulario 📋
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              ) : (
                <div className="card text-center text-muted py-8 shadow-sm" style={{ border: 'none', margin: '20px' }}>
                  <p>No tienes tareas asignadas pendientes de ejecutar.</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Jefe Awaiting Approval list */}
      {(!activeExecutionVisit && activeTab === 'awaiting_approval') && (
        <div className="visitas-list-tab animate-fade-in no-print" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div className="card shadow-md" style={{ border: '1px solid #E8DDD4', overflow: 'hidden' }}>
            <div className="card-body px-0 py-0">
              {approvalRequiredVisits.length > 0 ? (
                <>
                  {/* Desktop Table View */}
                  <div className="table-responsive desktop-only-table">
                    <table className="visitas-table">
                      <thead>
                        <tr>
                          <th style={{ width: '115px' }}>Fecha</th>
                          <th>Punto de Venta</th>
                          <th>Área</th>
                          <th>Tipo de Visita</th>
                          <th>Ejecutado Por</th>
                          <th style={{ width: '130px' }}>Calificación</th>
                          <th style={{ width: '135px' }}>Estado</th>
                          <th style={{ width: '240px', textAlign: 'right' }}>Acciones</th>
                        </tr>
                      </thead>
                      <tbody>
                        {approvalRequiredVisits.map((v) => (
                          <tr key={v.id}>
                            <td style={{ whiteSpace: 'nowrap', color: '#5C4033', fontWeight: 500 }}>{v.fecha}</td>
                            <td className="font-semibold" style={{ color: '#2C1810' }}>{v.pdv_nombre} <span style={{ color: '#8C7365', fontWeight: 500, fontSize: '0.8rem' }}>({v.ciudad_nombre})</span></td>
                            <td>
                              <span className="area-color-tag" style={{ borderLeftColor: v.area_color || '#6B3A2A' }}>
                                {v.area_nombre}
                              </span>
                            </td>
                            <td>{v.tipo_visita_nombre || 'Sin definir'}</td>
                            <td style={{ fontWeight: 600, color: '#3D1F14' }}>{v.responsable_nombre || v.usuario_nombre || 'No asignado'}</td>
                            <td>
                              {(() => {
                                const score = calculateVisitScore(v, plantillas);
                                if (!score) return <span className="text-muted" style={{ fontSize: '0.8rem' }}>—</span>;
                                return (
                                  <span style={{ backgroundColor: score.badgeBg, color: score.badgeColor, fontWeight: '800', fontSize: '0.78rem', padding: '4px 10px', borderRadius: '20px', border: '1px solid currentColor', display: 'inline-block', whiteSpace: 'nowrap' }}>
                                    {score.porcentaje}% ({score.satisfactorios}/{score.totalAspectos - score.noAplica})
                                  </span>
                                );
                              })()}
                            </td>
                            <td>
                              <span className="status-pill finalizada">⏳ Por Aprobar</span>
                            </td>
                            <td style={{ textAlign: 'right' }}>
                              <div style={{ display: 'inline-flex', gap: '8px', alignItems: 'center', justifyContent: 'flex-end' }}>
                                <button
                                  type="button"
                                  className="visita-action-btn secondary"
                                  onClick={() => handleOpenVisitDetails(v)}
                                >
                                  Ver Respuestas
                                </button>
                                <button
                                  type="button"
                                  className="visita-action-btn primary"
                                  onClick={() => handleOpenVisitDetails(v)}
                                >
                                  Revisar y Aprobar ✍️
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile Card-based detailed list */}
                  <div className="visitas-cards-grid mobile-only-cards" style={{ padding: '16px', flexDirection: 'column', gap: '14px' }}>
                    {approvalRequiredVisits.map((v) => {
                      // Custom role translation
                      const getTechRoleName = (roleId, areaName) => {
                        const rol = parseInt(roleId);
                        if (rol === 16) return 'Auxiliar de Sistemas';
                        if (rol === 12) return 'Auxiliar de Mantenimiento';
                        if (rol === 10) return 'Auxiliar de Operaciones';
                        if (rol === 11) return 'Auxiliar SST';
                        if (rol === 13) return 'Auxiliar de Calidad';
                        if (rol === 14) return 'Auxiliar DRH';
                        if (rol === 15) return 'Auxiliar de Formación';
                        return `Auxiliar ${areaName || ''}`;
                      };
                      const techRole = getTechRoleName(v.responsable_rol_id, v.area_nombre);

                      return (
                        <div
                          key={v.id}
                          className="visita-pending-card"
                          style={{
                            backgroundColor: '#fff',
                            border: '1.5px solid #e8ddd4',
                            borderRadius: '12px',
                            padding: '20px',
                            boxShadow: '0 2px 8px rgba(44, 24, 16, 0.05)',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '15px',
                            position: 'relative'
                          }}
                        >
                          {/* Card Top: PDV and Options */}
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: '800', color: 'var(--color-primary-dark)', fontSize: '1rem' }}>
                              <span>📍</span> {v.pdv_nombre} ({v.ciudad_nombre})
                            </div>
                            <span style={{ color: '#aaa', cursor: 'pointer', fontSize: '1.2rem' }}>•••</span>
                          </div>

                          {/* Card Content Row */}
                          <div className="pending-card-content-row" style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '15px' }}>
                            {/* Left block: details list */}
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', minWidth: '150px', flex: '1' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.85rem', color: '#555' }}>
                                <span>📋</span> Visita {v.area_nombre}
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.85rem', color: '#555' }}>
                                <span>📋</span> {v.tipo_visita_nombre || 'Soporte General'}
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem', color: '#888', fontStyle: 'italic' }}>
                                <span>📅</span> Realizada el: {v.fecha}
                              </div>
                            </div>

                            {/* Right block: Technician & Status badge */}
                            <div className="pending-card-tech-row" style={{ display: 'flex', alignItems: 'center', gap: '20px', flexWrap: 'wrap' }}>
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                                <span style={{ fontSize: '0.72rem', color: '#888', textTransform: 'uppercase', fontWeight: 'bold' }}>Técnico Ejecutor</span>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                  {v.responsable_avatar ? (
                                    <img
                                      src={v.responsable_avatar}
                                      alt={v.responsable_nombre}
                                      style={{ width: '36px', height: '36px', borderRadius: '50%', objectFit: 'cover', border: '1px solid #ddd' }}
                                    />
                                  ) : (
                                    <div style={{ width: '36px', height: '36px', borderRadius: '50%', backgroundColor: '#FAF6F0', color: '#6B3A2A', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 'bold', fontSize: '0.85rem', border: '1px solid #e8ddd4' }}>
                                      {getInitials(v.responsable_nombre)}
                                    </div>
                                  )}
                                  <div style={{ display: 'flex', flexDirection: 'column' }}>
                                    <span style={{ fontSize: '0.82rem', fontWeight: 'bold', color: '#4A2518' }}>{techRole}</span>
                                    <span style={{ fontSize: '0.78rem', color: '#555' }}>{v.responsable_nombre}</span>
                                  </div>
                                </div>
                              </div>

                              <span
                                className="status-pill finalizada"
                                style={{
                                  backgroundColor: '#F5EDE4',
                                  color: '#6B3A2A',
                                  border: '1px solid #DECDBB',
                                  fontWeight: 'bold',
                                  fontSize: '0.74rem',
                                  padding: '5px 12px',
                                  borderRadius: '20px',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px'
                                }}
                              >
                                🏆 POR APROBAR
                              </span>
                            </div>
                          </div>

                          {/* Card Footer Actions */}
                          <div className="pending-card-actions" style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', borderTop: '1px solid #f2ece6', paddingTop: '12px' }}>
                            <button
                              className="btn btn-secondary"
                              onClick={() => handleOpenVisitDetails(v)}
                              style={{
                                backgroundColor: '#FAF6F0',
                                color: '#6B3A2A',
                                border: '1px solid #e8ddd4',
                                fontWeight: 'bold',
                                fontSize: '0.82rem',
                                padding: '8px 16px',
                                borderRadius: '6px',
                                cursor: 'pointer'
                              }}
                            >
                              Ver Detalles
                            </button>
                            <button
                              className="btn btn-primary"
                              onClick={() => handleOpenVisitDetails(v)}
                              style={{
                                backgroundColor: '#6B3A2A',
                                color: '#fff',
                                fontWeight: 'bold',
                                fontSize: '0.82rem',
                                padding: '8px 16px',
                                borderRadius: '6px',
                                cursor: 'pointer'
                              }}
                            >
                              Revisar y Aprobar ✍️
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              ) : (
                <div className="card text-center text-muted py-8 shadow-sm" style={{ border: 'none', margin: '20px' }}>
                  <p>No hay visitas en tu área pendientes de aprobación en este momento.</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: History list */}
      {(!activeExecutionVisit && activeTab === 'list') && (
        <div className="visitas-list-tab animate-fade-in no-print">
          <div className="visitas-table-card card shadow-md" style={{ border: '1px solid #E8DDD4', overflow: 'hidden' }}>
            {visitas.length > 0 ? (
              <div>
                {/* Zona unificada de búsqueda y filtros */}
                <div className="visitas-filter-zone">
                  <div className="visitas-filter-top-row">
                    <div className="visitas-search-box">
                      <span className="visitas-search-icon">🔍</span>
                      <input
                        type="text"
                        className="form-input visitas-search-input"
                        placeholder="Buscar por punto de venta, ciudad, área, inspector, tipo o estado..."
                        value={searchTermVisita}
                        onChange={(e) => setSearchTermVisita(e.target.value)}
                      />
                    </div>

                    <div className="visitas-date-filters">
                      <div className="visitas-date-field">
                        <label htmlFor="hist-fecha-desde">Desde</label>
                        <input
                          id="hist-fecha-desde"
                          type="date"
                          className="form-input visitas-date-input"
                          value={fechaDesdeVisita}
                          onChange={(e) => setFechaDesdeVisita(e.target.value)}
                        />
                      </div>
                      <div className="visitas-date-field">
                        <label htmlFor="hist-fecha-hasta">Hasta</label>
                        <input
                          id="hist-fecha-hasta"
                          type="date"
                          className="form-input visitas-date-input"
                          value={fechaHastaVisita}
                          onChange={(e) => setFechaHastaVisita(e.target.value)}
                        />
                      </div>
                      {hasActiveHistoryFilters && (
                        <button
                          type="button"
                          className="visitas-clear-filters-btn"
                          onClick={() => {
                            setSearchTermVisita('');
                            setSelectedAreaFilter('all');
                            setFechaDesdeVisita('');
                            setFechaHastaVisita('');
                          }}
                        >
                          Limpiar filtros
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="visitas-area-chips-row">
                    <span className="visitas-filter-label">Área:</span>
                    <button
                      type="button"
                      className={`filter-chip ${selectedAreaFilter === 'all' ? 'active' : ''}`}
                      onClick={() => setSelectedAreaFilter('all')}
                      style={{ padding: '5px 12px', fontSize: '0.75rem' }}
                    >
                      Todas <span className="filter-chip-count">{visitas.length}</span>
                    </button>
                    {areas.map(a => {
                      const count = visitas.filter(v => v.area_id === a.id).length;
                      return (
                        <button
                          key={a.id}
                          type="button"
                          className={`filter-chip ${selectedAreaFilter === String(a.id) ? 'active' : ''}`}
                          onClick={() => setSelectedAreaFilter(String(a.id))}
                          style={{ padding: '5px 12px', fontSize: '0.75rem', borderLeft: `3px solid ${a.color || '#6B3A2A'}` }}
                        >
                          {a.nombre} <span className="filter-chip-count">{count}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="table-responsive desktop-only-table">
                  <table className="visitas-table">
                    <thead>
                      <tr>
                        <th style={{ width: '108px' }}>Fecha</th>
                        <th>Punto de Venta</th>
                        <th>Área</th>
                        <th>Tipo de Visita</th>
                        <th>Inspector</th>
                        <th>Responsable</th>
                        <th style={{ width: '125px' }}>Calificación</th>
                        <th style={{ width: '132px' }}>Estado</th>
                        <th style={{ width: '250px', textAlign: 'right' }}>Acciones</th>
                      </tr>
                    </thead>
                    <tbody>
                      {paginatedVisitas.length > 0 ? (
                        paginatedVisitas.map((v) => (
                          <tr key={v.id}>
                            <td style={{ whiteSpace: 'nowrap', color: '#5C4033', fontWeight: 500 }}>{v.fecha}</td>
                            <td className="font-semibold" style={{ color: '#2C1810' }}>
                              {v.pdv_nombre} <span style={{ color: '#8C7365', fontWeight: 500, fontSize: '0.8rem' }}>({v.ciudad_nombre})</span>
                            </td>
                            <td>
                              <span className="area-color-tag" style={{ borderLeftColor: v.area_color || '#6B3A2A' }}>
                                {v.area_nombre}
                              </span>
                            </td>
                            <td>{v.tipo_visita_nombre || 'Sin definir'}</td>
                            <td>{v.usuario_nombre}</td>
                            <td>{v.responsable_nombre || 'No asignado'}</td>
                            <td>
                              {(() => {
                                const score = calculateVisitScore(v, plantillas);
                                if (!score) return <span className="text-muted" style={{ fontSize: '0.8rem' }}>—</span>;
                                return (
                                  <span style={{ backgroundColor: score.badgeBg, color: score.badgeColor, fontWeight: '800', fontSize: '0.78rem', padding: '4px 10px', borderRadius: '20px', border: '1px solid currentColor', display: 'inline-block', whiteSpace: 'nowrap' }}>
                                    {score.porcentaje}% ({score.satisfactorios}/{score.totalAspectos - score.noAplica})
                                  </span>
                                );
                              })()}
                            </td>
                            <td>
                              <span className={`status-pill ${v.estado}`}>
                                {v.estado === 'pendiente' && '⏳ Pendiente'}
                                {v.estado === 'en_progreso' && '⚙️ En Progreso'}
                                {v.estado === 'finalizada' && '⏳ Por Aprobar'}
                                {v.estado === 'devuelta' && '❌ Devuelta'}
                                {v.estado === 'completada' && '✔ Completada'}
                                {v.estado === 'cerrada' && '🔒 Cerrada'}
                              </span>
                            </td>
                            <td style={{ textAlign: 'right' }}>
                              <div style={{ display: 'inline-flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                                {v.estado === 'pendiente' && (
                                  <button className="visita-action-btn primary" onClick={() => handleStartWork(v.id)}>
                                    Iniciar 🚀
                                  </button>
                                )}
                                {v.estado === 'devuelta' && (
                                  <button className="visita-action-btn warning" onClick={() => handleOpenExecutionForm(v)}>
                                    Corregir ⚙️
                                  </button>
                                )}
                                {v.estado === 'en_progreso' && (
                                  <button className="visita-action-btn primary" onClick={() => handleOpenExecutionForm(v)}>
                                    Diligenciar 📋
                                  </button>
                                )}
                                <button
                                  className="visita-action-btn secondary"
                                  onClick={() => handleOpenVisitDetails(v)}
                                >
                                  Respuestas 👁️
                                </button>
                                {['completada', 'cerrada', 'finalizada'].includes(v.estado) && v.plantilla_id && (
                                  <a
                                    href={`/api/visitas/export?id=${v.id}`}
                                    className="visita-action-btn excel"
                                    title="Exportar esta visita a Excel"
                                  >
                                    📥 Excel
                                  </a>
                                )}
                                {(parseInt(currentUser?.rol_id) === 1 || parseInt(currentUser?.rol_id) > 9 || parseInt(v.user_id) === parseInt(currentUser?.id)) && (
                                  <button
                                    className="visita-action-btn danger-icon"
                                    onClick={() => {
                                      triggerConfirm(
                                        '¿Eliminar Visita?',
                                        `¿Estás seguro de que deseas eliminar la visita del ${v.fecha} en ${v.pdv_nombre}? Esta acción no se puede deshacer.`,
                                        async () => {
                                          try {
                                            const res = await fetch(`/api/visitas?id=${v.id}`, { method: 'DELETE' });
                                            const data = await res.json();
                                            if (res.ok) {
                                              triggerAlert('Visita Eliminada', 'La visita y todas sus evidencias se han eliminado correctamente.', 'success');
                                              loadData();
                                            } else {
                                              triggerAlert('Error al eliminar', data.error || 'Ocurrió un error en el servidor al intentar eliminar la visita.', 'error');
                                            }
                                          } catch (err) {
                                            triggerAlert('Error de Conexión', 'No se pudo contactar con el servidor para eliminar la visita.', 'error');
                                          }
                                        }
                                      );
                                    }}
                                    title="Eliminar visita"
                                  >
                                    🗑️
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan="9" style={{ textAlign: 'center', padding: 'var(--spacing-xl)', color: 'var(--color-text-muted)' }}>
                            No se encontraron visitas que coincidan con los filtros seleccionados.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Mobile cards for history list */}
                <div className="visitas-cards-grid mobile-only-cards" style={{ padding: '16px', flexDirection: 'column', gap: '14px' }}>
                  {paginatedVisitas.length > 0 ? paginatedVisitas.map((v) => {
                    const stateMap = {
                      pendiente: { label: '⏳ PENDIENTE', bg: '#FEF3C7', color: '#92400E' },
                      en_progreso: { label: '⚙️ EN PROGRESO', bg: '#FDE68A', color: '#78350F' },
                      finalizada: { label: '📋 POR APROBAR', bg: '#F5EDE4', color: '#6B3A2A' },
                      devuelta: { label: '❌ DEVUELTA', bg: '#FEE2E2', color: '#991B1B' },
                      completada: { label: '✔ COMPLETADA', bg: '#DCFCE7', color: '#15803D' },
                      cerrada: { label: '🔒 CERRADA', bg: '#E7E5E4', color: '#44403C' },
                    };
                    const st = stateMap[v.estado] || stateMap.pendiente;
                    return (
                      <div key={v.id} className="visita-pending-card" style={{ backgroundColor: '#fff', border: '1.5px solid #e8ddd4', borderRadius: '12px', padding: '16px', boxShadow: '0 2px 8px rgba(44,24,16,0.05)', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                        {/* Top: PDV + Badge */}
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                          <div style={{ fontWeight: '800', color: 'var(--color-primary-dark)', fontSize: '0.95rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span>📍</span> {v.pdv_nombre} ({v.ciudad_nombre})
                          </div>
                          <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                            {(() => {
                              const score = calculateVisitScore(v, plantillas);
                              if (!score) return null;
                              return (
                                <span style={{ backgroundColor: score.badgeBg, color: score.badgeColor, fontWeight: '800', fontSize: '0.72rem', padding: '4px 8px', borderRadius: '20px', border: '1px solid currentColor', whiteSpace: 'nowrap' }}>
                                  🏆 {score.porcentaje}%
                                </span>
                              );
                            })()}
                            <span style={{ backgroundColor: st.bg, color: st.color, fontWeight: 'bold', fontSize: '0.72rem', padding: '4px 10px', borderRadius: '20px', whiteSpace: 'nowrap' }}>
                              {st.label}
                            </span>
                          </div>
                        </div>

                        {/* Content */}
                        <div className="pending-card-content-row" style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', flex: '1', minWidth: '140px' }}>
                            <div style={{ fontSize: '0.82rem', color: '#555', display: 'flex', gap: '6px', alignItems: 'center' }}><span>🏷️</span> {v.area_nombre}</div>
                            <div style={{ fontSize: '0.82rem', color: '#555', display: 'flex', gap: '6px', alignItems: 'center' }}><span>📋</span> {v.tipo_visita_nombre || 'Soporte General'}</div>
                            <div style={{ fontSize: '0.78rem', color: '#888', fontStyle: 'italic', display: 'flex', gap: '6px', alignItems: 'center' }}><span>📅</span> {v.fecha} · {v.usuario_nombre || 'Inspector'}</div>
                          </div>
                          {v.responsable_nombre && (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                              <div style={{ width: '34px', height: '34px', borderRadius: '50%', backgroundColor: '#FAF6F0', color: '#6B3A2A', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 'bold', fontSize: '0.8rem', border: '1px solid #e8ddd4', flexShrink: 0 }}>
                                {getInitials(v.responsable_nombre)}
                              </div>
                              <div style={{ display: 'flex', flexDirection: 'column' }}>
                                <span style={{ fontSize: '0.7rem', color: '#888', textTransform: 'uppercase', fontWeight: 'bold' }}>Responsable</span>
                                <span style={{ fontSize: '0.8rem', fontWeight: 'bold', color: '#4A2518' }}>{v.responsable_nombre}</span>
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Footer */}
                        <div className="pending-card-actions" style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', flexWrap: 'wrap', borderTop: '1px solid #f2ece6', paddingTop: '10px' }}>
                          {v.estado === 'pendiente' && (
                            <button className="visita-action-btn primary" onClick={() => handleStartWork(v.id)}>
                              Iniciar 🚀
                            </button>
                          )}
                          {v.estado === 'devuelta' && (
                            <button className="visita-action-btn warning" onClick={() => handleOpenExecutionForm(v)}>
                              Corregir ⚙️
                            </button>
                          )}
                          {v.estado === 'en_progreso' && (
                            <button className="visita-action-btn primary" onClick={() => handleOpenExecutionForm(v)}>
                              Diligenciar 📋
                            </button>
                          )}
                          <button
                            type="button"
                            className="visita-action-btn secondary"
                            onClick={() => handleOpenVisitDetails(v)}
                          >
                            Respuestas 👁️
                          </button>
                          {['completada', 'cerrada', 'finalizada'].includes(v.estado) && v.plantilla_id && (
                            <a
                              href={`/api/visitas/export?id=${v.id}`}
                              className="visita-action-btn excel"
                              title="Exportar a Excel"
                            >
                              📥 Excel
                            </a>
                          )}
                          {(parseInt(currentUser?.rol_id) === 1 || parseInt(currentUser?.rol_id) > 9 || parseInt(v.user_id) === parseInt(currentUser?.id)) && (
                            <button
                              type="button"
                              className="visita-action-btn danger-icon"
                              onClick={() => {
                                triggerConfirm(
                                  '¿Eliminar Visita?',
                                  `¿Estás seguro de que deseas eliminar la visita del ${v.fecha} en ${v.pdv_nombre}? Esta acción no se puede deshacer.`,
                                  async () => {
                                    try {
                                      const res = await fetch(`/api/visitas?id=${v.id}`, { method: 'DELETE' });
                                      const data = await res.json();
                                      if (res.ok) {
                                        triggerAlert('Visita Eliminada', 'La visita y todas sus evidencias se han eliminado correctamente.', 'success');
                                        loadData();
                                      } else {
                                        triggerAlert('Error al eliminar', data.error || 'Ocurrió un error en el servidor al intentar eliminar la visita.', 'error');
                                      }
                                    } catch (err) {
                                      triggerAlert('Error de Conexión', 'No se pudo contactar con el servidor para eliminar la visita.', 'error');
                                    }
                                  }
                                );
                              }}
                              title="Eliminar visita"
                            >
                              🗑️
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  }) : (
                    <div className="card text-center text-muted" style={{ border: 'none', padding: '20px' }}>
                      <p>No se encontraron visitas que coincidan con los filtros seleccionados.</p>
                    </div>
                  )}
                </div>

                {/* Paginación del Historial */}
                {filteredVisitas.length > 0 && (
                  <div className="visitas-pagination-bar">
                    <div className="visitas-pagination-info">
                      Mostrando <strong>{histStartIdx + 1}</strong>–<strong>{Math.min(histStartIdx + HIST_PAGE_SIZE, filteredVisitas.length)}</strong> de <strong>{filteredVisitas.length}</strong> visitas
                    </div>
                    <div className="visitas-pagination-controls">
                      <button
                        type="button"
                        className="visitas-page-btn"
                        disabled={safeHistPage <= 1}
                        onClick={() => setHistPage(p => Math.max(1, p - 1))}
                      >
                        ← Anterior
                      </button>
                      <span className="visitas-page-indicator">
                        Página <strong>{safeHistPage}</strong> de <strong>{totalHistPages}</strong>
                      </span>
                      <button
                        type="button"
                        className="visitas-page-btn"
                        disabled={safeHistPage >= totalHistPages}
                        onClick={() => setHistPage(p => Math.min(totalHistPages, p + 1))}
                      >
                        Siguiente →
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="card text-center text-muted py-8 shadow-sm">
                <p>No se registran visitas previas en el sistema.</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 4: Direct Create Visit (Admin / Coordinator) */}
      {(!activeExecutionVisit && activeTab === 'new') && (
        <div className="new-visita-tab animate-fade-in no-print">
          <div className="card shadow-md">
            <div className="card-header">
              <h3>📝 Registrar Visita Operativa Directa</h3>
            </div>
            <div className="card-body">
              {submitSuccess && <div className="success-alert">{submitSuccess}</div>}
              {submitError && <div className="error-alert">{submitError}</div>}

              <form onSubmit={handleSubmitVisitaDirect} className="visita-form">
                <div className="form-group">
                  <label className="form-label" htmlFor="visita-pdv">1. Seleccionar Punto de Venta (PDV)</label>
                  <select
                    id="visita-pdv"
                    className="form-select"
                    value={selectedPdvId}
                    onChange={(e) => setSelectedPdvId(e.target.value)}
                    required
                  >
                    {pdvs.map(p => (
                      <option key={p.id} value={p.id}>{p.nombre} ({p.ciudad_nombre})</option>
                    ))}
                  </select>
                </div>

                <div className="form-group">
                  <label className="form-label" htmlFor="visita-area">2. Seleccionar Área Inspectora</label>
                  <select
                    id="visita-area"
                    className="form-select"
                    value={selectedAreaId}
                    onChange={(e) => handleAreaChange(e.target.value)}
                    required
                  >
                    <option value="">-- Seleccionar Área --</option>
                    {areas.map(a => (
                      <option key={a.id} value={a.id}>{a.nombre}</option>
                    ))}
                  </select>
                </div>

                {selectedAreaId && (
                  <div className="form-group animate-fade-in">
                    <label className="form-label" htmlFor="visita-tipo">3. Seleccionar Tipo de Visita</label>
                    <select
                      id="visita-tipo"
                      className="form-select"
                      value={selectedTipoId}
                      onChange={(e) => setSelectedTipoId(e.target.value)}
                      required
                    >
                      <option value="">-- Seleccionar Tipo --</option>
                      {tiposVisita.filter(t => t.area_id === parseInt(selectedAreaId)).map(t => (
                        <option key={t.id} value={t.id}>{t.nombre}</option>
                      ))}
                    </select>
                  </div>
                )}

                {selectedAreaId && (parseInt(selectedAreaId) === 3 || parseInt(selectedAreaId) === 7) && [1, 4, 9, 12, 16].includes(userRole) && (
                  <div className="form-group animate-fade-in">
                    <label className="form-label" htmlFor="visita-categoria">4. Seleccionar Categoría del Soporte</label>
                    <SearchableCategorySelect
                      categories={categorias}
                      selectedId={selectedCategoriaId}
                      onChange={(val) => setSelectedCategoriaId(val)}
                      areaId={selectedAreaId}
                    />
                  </div>
                )}

                {activePlantilla && (
                  <div className="dynamic-template-section card shadow-sm animate-fade-in">
                    <div className="card-header">
                      <h4>📋 Formulario Checklist: {activePlantilla.nombre}</h4>
                    </div>
                    <div className="card-body">
                      {(() => {
                        const parsedCampos = safeParseCampos(activePlantilla.campos);
                        const firstField = parsedCampos[0];
                        if (firstField && (firstField.tipo === 'matrix' || firstField.tipo === 'simple_checklist')) {
                          return (
                            <MatrixChecklistForm
                              template={firstField}
                              answers={formAnswers}
                              onChange={handleInputChange}
                              activeTab={activeMatrixTab}
                              onTabChange={setActiveMatrixTab}
                              observaciones={formObservaciones}
                              onObservacionesChange={(val) => setFormObservaciones(val)}
                              onSaveProgress={handleSaveProgress}
                              savingProgress={savingProgress}
                              evidenciasList={evidenciasList}
                              onMultiFileUpload={handleMultiFileUpload}
                              onRemoveEvidencia={handleRemoveEvidencia}
                              evidenciasUploading={evidenciasUploading}
                            />
                          );
                        } else {
                          return parsedCampos.map((field, idx) => (
                            <div key={idx} className="form-group">
                              {field.tipo === 'checkbox' && (
                                <div className="checkbox-field-group">
                                  <input
                                    id={`field-${field.nombre}`}
                                    type="checkbox"
                                    className="form-checkbox"
                                    checked={!!formAnswers[field.nombre]}
                                    onChange={(e) => handleInputChange(field.nombre, e.target.checked)}
                                  />
                                  <label htmlFor={`field-${field.nombre}`} className="checkbox-field-label">
                                    {field.label} {field.requerido && <span className="req-star">*</span>}
                                  </label>
                                </div>
                              )}

                              {field.tipo === 'textarea' && (
                                <>
                                  <label className="form-label" htmlFor={`field-${field.nombre}`}>
                                    {field.label} {field.requerido && <span className="req-star">*</span>}
                                  </label>
                                  <textarea
                                    id={`field-${field.nombre}`}
                                    className="form-textarea"
                                    value={formAnswers[field.nombre] || ''}
                                    onChange={(e) => handleInputChange(field.nombre, e.target.value)}
                                    required={field.requerido}
                                  ></textarea>
                                </>
                              )}

                              {field.tipo === 'text' && (
                                <>
                                  <label className="form-label" htmlFor={`field-${field.nombre}`}>
                                    {field.label} {field.requerido && <span className="req-star">*</span>}
                                  </label>
                                  <input
                                    id={`field-${field.nombre}`}
                                    type="text"
                                    className="form-input"
                                    value={formAnswers[field.nombre] || ''}
                                    onChange={(e) => handleInputChange(field.nombre, e.target.value)}
                                    required={field.requerido}
                                  />
                                </>
                              )}

                              {field.tipo === 'number' && (
                                <>
                                  <label className="form-label" htmlFor={`field-${field.nombre}`}>
                                    {field.label} {field.requerido && <span className="req-star">*</span>}
                                  </label>
                                  <input
                                    id={`field-${field.nombre}`}
                                    type="number"
                                    className="form-input"
                                    value={formAnswers[field.nombre] || 0}
                                    onChange={(e) => handleInputChange(field.nombre, parseInt(e.target.value) || 0)}
                                    required={field.requerido}
                                  />
                                </>
                              )}

                              {field.tipo === 'date' && (
                                <>
                                  <label className="form-label" htmlFor={`field-${field.nombre}`}>
                                    {field.label} {field.requerido && <span className="req-star">*</span>}
                                  </label>
                                  <input
                                    id={`field-${field.nombre}`}
                                    type="date"
                                    className="form-input"
                                    value={formAnswers[field.nombre] || ''}
                                    onChange={(e) => handleInputChange(field.nombre, e.target.value)}
                                    required={field.requerido}
                                  />
                                </>
                              )}
                            </div>
                          ));
                        }
                      })()}
                    </div>
                  </div>
                )}

                <div className="additional-form-block card shadow-sm animate-fade-in">
                  <div className="card-header">
                    <h4>🛠️ Seguimiento y Evidencias</h4>
                  </div>
                  <div className="card-body">
                    <div className="form-group">
                      <label className="form-label" htmlFor="form-observaciones">Observaciones Generales</label>
                      <textarea
                        id="form-observaciones"
                        className="form-textarea"
                        placeholder="Observaciones adicionales, hallazgos críticos..."
                        value={formObservaciones}
                        onChange={(e) => setFormObservaciones(e.target.value)}
                      ></textarea>
                    </div>

                    {/* Galería de Evidencias Múltiples (Solo si no hay checklist integrado visible) */}
                    {!activePlantilla && (
                      <div className="evidencias-upload-section" style={{ marginTop: '20px' }}>
                        <h5 style={{ fontSize: '1.05rem', fontWeight: '800', color: '#1E293B', marginBottom: '14px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                          📸 Registro de Evidencias de Inspección (Múltiples Fotos y Archivos)
                        </h5>

                        <div style={{ padding: '18px', backgroundColor: '#F8FAFC', borderRadius: '14px', border: '1.5px dashed #CBD5E1', marginBottom: '20px' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '16px' }}>
                            <div>
                              <strong style={{ display: 'block', color: '#334155', fontSize: '0.92rem' }}>Evidencias Adjuntas ({evidenciasList.length})</strong>
                              <span style={{ fontSize: '0.78rem', color: '#64748B' }}>Puede adjuntar varias fotografías, documentos o capturas para respaldar los hallazgos.</span>
                            </div>
                            <div>
                              <input
                                id="upload-evidencias-multi"
                                type="file"
                                accept=".png,.jpg,.jpeg,image/png,image/jpeg,application/pdf"
                                multiple
                                onChange={handleMultiFileUpload}
                                style={{ display: 'none' }}
                              />
                              <button
                                type="button"
                                onClick={() => document.getElementById('upload-evidencias-multi').click()}
                                disabled={evidenciasUploading}
                                style={{
                                  background: '#2563EB',
                                  color: '#FFF',
                                  border: 'none',
                                  padding: '10px 18px',
                                  borderRadius: '10px',
                                  fontWeight: '800',
                                  fontSize: '0.85rem',
                                  cursor: 'pointer',
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '8px',
                                  boxShadow: '0 2px 5px rgba(37,99,235,0.25)',
                                  transition: 'all 0.2s'
                                }}
                              >
                                {evidenciasUploading ? '⌛ Subiendo evidencias...' : '➕ Adjuntar Evidencias (Múltiple)'}
                              </button>
                            </div>
                          </div>

                          {evidenciasList.length > 0 ? (
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: '14px', marginTop: '12px' }}>
                              {evidenciasList.map((ev, idx) => (
                                <div key={ev.id || idx} style={{ backgroundColor: '#FFF', border: '1px solid #E2E8F0', borderRadius: '10px', padding: '10px', display: 'flex', flexDirection: 'column', alignItems: 'center', position: 'relative', boxShadow: '0 1px 3px rgba(0,0,0,0.05)' }}>
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveEvidencia(idx)}
                                    style={{ position: 'absolute', top: '6px', right: '6px', background: '#EF4444', color: '#FFF', border: 'none', borderRadius: '50%', width: '22px', height: '22px', fontSize: '0.75rem', fontWeight: 'bold', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                                    title="Eliminar evidencia"
                                  >
                                    ×
                                  </button>
                                  {ev.url && (ev.url.match(/\.(jpeg|jpg|gif|png|webp|bmp)$/i) || ev.url.includes('/uploads/')) ? (
                                    <div style={{ width: '100%', height: '85px', borderRadius: '8px', overflow: 'hidden', marginBottom: '8px', backgroundColor: '#F1F5F9' }}>
                                      <img src={ev.url} alt={`Evidencia ${idx + 1}`} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                    </div>
                                  ) : (
                                    <div style={{ width: '100%', height: '85px', borderRadius: '8px', backgroundColor: '#E2E8F0', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '2rem', marginBottom: '8px' }}>
                                      📄
                                    </div>
                                  )}
                                  <span style={{ fontSize: '0.75rem', fontWeight: '600', color: '#334155', width: '100%', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', textAlign: 'center' }}>
                                    {ev.nombre || `Evidencia ${idx + 1}`}
                                  </span>
                                  <a href={ev.ruta_archivo || ev.url || '#'} onClick={(e) => { e.preventDefault(); const url = ev.ruta_archivo || ev.url || ''; if (url && (url.match(/\.(jpeg|jpg|gif|png|webp|bmp)$/i) || url.includes('/uploads/'))) { const overlay = document.createElement('div'); overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.95);z-index:9999999;display:flex;flex-direction:column;align-items:center;justify-content:center'; const img = document.createElement('img'); img.src = url; img.style.cssText = 'max-width:100%;max-height:85%;object-fit:contain'; const btn = document.createElement('button'); btn.innerText = 'Cerrar Imagen'; btn.style.cssText = 'margin-top:20px;padding:12px 24px;background:#fff;color:#000;border:none;border-radius:12px;font-weight:bold;cursor:pointer'; btn.onclick = () => document.body.removeChild(overlay); overlay.appendChild(img); overlay.appendChild(btn); document.body.appendChild(overlay); } else if (url) { window.open(url, '_blank') || (window.location.href = url); } }} style={{ fontSize: '0.72rem', color: '#2563EB', textDecoration: 'underline', marginTop: '4px', cursor: 'pointer' }}>
                                    Ver archivo
                                  </a>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <div style={{ textAlign: 'center', padding: '24px 10px', color: '#94A3B8', fontSize: '0.85rem' }}>
                              No hay evidencias adjuntas aún. Haga clic en "Adjuntar Evidencias (Múltiple)" para cargar imágenes de la inspección.
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    <div className="evidencias-upload-section" style={{ marginTop: activePlantilla ? '0px' : '20px' }}>
                      {/* Campos opcionales de Antes y Después solo para áreas técnicas (Mantenimiento o Sistemas) */}
                      {(parseInt(selectedAreaId) === 3 || parseInt(selectedAreaId) === 7) && (
                        <div style={{ marginTop: '20px' }}>
                          <h6 style={{ fontSize: '0.92rem', fontWeight: '700', color: '#334155', marginBottom: '12px' }}>
                            📸 Registro Técnico Comparativo (Mantenimiento / Sistemas)
                          </h6>
                          <div className="upload-fields-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px' }}>
                            <div className="upload-card" style={{ backgroundColor: '#F8FAFC', padding: '14px', borderRadius: '12px', border: '1px solid #E2E8F0' }}>
                              <label className="form-label" style={{ fontWeight: '700', color: '#334155', fontSize: '0.85rem' }}>Foto del ANTES (Requerido en Mantenimiento)</label>
                              <div className="real-upload-control" style={{ marginTop: '8px' }}>
                                <input
                                  id="upload-antes"
                                  type="file"
                                  accept=".png,.jpg,.jpeg,image/png,image/jpeg"
                                  onChange={(e) => handleFileUpload(e, 'antes', setAntesFile, setAntesUrl, setAntesUploading)}
                                  style={{ display: 'none' }}
                                />
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm btn-block"
                                  onClick={() => document.getElementById('upload-antes').click()}
                                  disabled={antesUploading}
                                  style={{ width: '100%' }}
                                >
                                  {antesUploading ? 'Subiendo...' : '📸 Cargar Foto Antes'}
                                </button>
                                {antesUrl && (
                                  <div className="upload-success-badge" style={{ marginTop: '8px', fontSize: '0.78rem', color: '#15803D' }}>
                                    ✓ Subido: <a href={antesUrl} target="_blank" rel="noreferrer" style={{ fontWeight: 'bold' }}>Ver imagen</a>
                                  </div>
                                )}
                              </div>
                            </div>

                            <div className="upload-card" style={{ backgroundColor: '#F8FAFC', padding: '14px', borderRadius: '12px', border: '1px solid #E2E8F0' }}>
                              <label className="form-label" style={{ fontWeight: '700', color: '#334155', fontSize: '0.85rem' }}>Foto del DESPUÉS (Requerido en Mantenimiento)</label>
                              <div className="real-upload-control" style={{ marginTop: '8px' }}>
                                <input
                                  id="upload-despues"
                                  type="file"
                                  accept=".png,.jpg,.jpeg,image/png,image/jpeg"
                                  onChange={(e) => handleFileUpload(e, 'despues', setDespuesFile, setDespuesUrl, setDespuesUploading)}
                                  style={{ display: 'none' }}
                                />
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm btn-block"
                                  onClick={() => document.getElementById('upload-despues').click()}
                                  disabled={despuesUploading}
                                  style={{ width: '100%' }}
                                >
                                  {despuesUploading ? 'Subiendo...' : '📸 Cargar Foto Después'}
                                </button>
                                {despuesUrl && (
                                  <div className="upload-success-badge" style={{ marginTop: '8px', fontSize: '0.78rem', color: '#15803D' }}>
                                    ✓ Subido: <a href={despuesUrl} target="_blank" rel="noreferrer" style={{ fontWeight: 'bold' }}>Ver imagen</a>
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <button
                  type="submit"
                  className="btn btn-primary btn-block btn-lg"
                  disabled={submitLoading || antesUploading || despuesUploading || soporteUploading}
                >
                  {submitLoading ? 'Registrando Visita...' : 'Finalizar y Guardar Visita'}
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Tab 5: Configure Checklist Template (Admins / Coordinadores / Jefes) */}
      {(!activeExecutionVisit && activeTab === 'templates') && (
        <div className="visitas-list-tab animate-fade-in no-print" style={{ width: '100%' }}>
          <div className="card shadow-md">
            <div className="card-header">
              <h3>⚙️ Configuración del Checklist</h3>
            </div>
            <div className="card-body">
              {/* Area selector for Admin/Coordinator. Read-only area for Jefes */}
              <div className="form-group" style={{ marginBottom: '20px' }}>
                <label className="form-label" style={{ fontWeight: 'bold' }}>Seleccionar Checklist</label>
                {userRole === 1 || userRole === 2 || userRole === 5 || userRole === 13 || isUserJefe(userRole) || isUserAuxiliar(userRole) ? (
                  <select
                    className="form-select"
                    value={editingTemplateId}
                    onChange={(e) => {
                      setEditingTemplateId(e.target.value);
                    }}
                  >
                    <option value="">-- Seleccionar Checklist de Área --</option>
                    {(Array.isArray(plantillas) ? plantillas : []).filter(p => {
                      // Admin (1) and Coordinator (2) see all checklists
                      if (userRole === 1 || userRole === 2) return true;
                      // Other roles only see checklists from their own area
                      const userAreaId = getAreaIdFromRol(userRole);
                      if (userAreaId && userAreaId !== 'admin') {
                        return p.area_id === parseInt(userAreaId);
                      }
                      return true;
                    }).map(p => (
                      <option key={p.id} value={p.id}>{p.nombre} ({(Array.isArray(areas) ? areas : []).find(a => a.id === p.area_id)?.nombre || 'Área indefinida'})</option>
                    ))}
                  </select>
                ) : (
                  <div style={{ padding: '12px 14px', background: 'var(--color-bg-secondary)', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border-light)', fontWeight: 'bold', color: 'var(--color-primary-dark)' }}>
                    Checklist de Área: {(Array.isArray(plantillas) ? plantillas : []).find(p => String(p.id) === editingTemplateId)?.nombre || 'Cargando...'}
                  </div>
                )}
              </div>

              {editingTemplateId ? (
                <div className="template-editor-panel animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                  {/* Panel Superior de Información y Versiones del Checklist */}
                  <div className="card shadow-sm" style={{ padding: '20px', background: '#F8FAFC', border: '1px solid #CBD5E1', borderRadius: '14px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', borderBottom: '1px solid #E2E8F0', paddingBottom: '12px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <h4 style={{ margin: 0, color: '#1E293B', fontWeight: '800', fontSize: '1.1rem' }}>
                          📋 Datos General y Versión del Checklist
                        </h4>
                        <span style={{ background: '#3B82F6', color: '#FFF', padding: '4px 12px', borderRadius: '20px', fontWeight: '900', fontSize: '0.8rem' }}>
                          Versión Activa: v{(Array.isArray(plantillas) ? plantillas : []).find(p => String(p.id) === editingTemplateId)?.version || 1}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowVersionModal(true)}
                        style={{ background: '#7C3AED', color: '#FFF', border: 'none', padding: '8px 16px', borderRadius: '10px', fontWeight: 'bold', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}
                      >
                        🕒 Historial de Versiones ({(Array.isArray(templateHistorial) ? templateHistorial : []).length})
                      </button>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '16px' }}>
                      <div>
                        <label className="form-label" style={{ fontWeight: 'bold', fontSize: '0.82rem', color: '#334155' }}>
                          Nombre Oficial del Checklist
                        </label>
                        <input
                          type="text"
                          className="form-input"
                          value={templateNombre}
                          onChange={(e) => setTemplateNombre(e.target.value)}
                          placeholder="Ej: Inspección de Calidad y BPM..."
                          style={{ fontWeight: 'bold' }}
                        />
                      </div>
                      <div>
                        <label className="form-label" style={{ fontWeight: 'bold', fontSize: '0.82rem', color: '#334155' }}>
                          Descripción / Alcance
                        </label>
                        <input
                          type="text"
                          className="form-input"
                          value={templateDescripcion}
                          onChange={(e) => setTemplateDescripcion(e.target.value)}
                          placeholder="Ej: Evaluación quincenal de áreas operativas..."
                        />
                      </div>
                    </div>
                  </div>

                  {/* Warning for matrix or complex templates */}
                  {templateFields.length > 0 && (templateFields[0].tipo === 'matrix' || templateFields[0].tipo === 'simple_checklist') ? (
                    <div className="warning-alert" style={{ backgroundColor: '#FFFBEB', color: '#B45309', borderLeft: '4px solid #F59E0B', padding: '12px', borderRadius: 'var(--radius-md)', fontSize: '0.85rem' }}>
                      <strong>💡 Diseño de Matriz Fija:</strong> Esta plantilla contiene una estructura de matriz fija. Puedes renombrar el texto de las preguntas de evaluación abajo para adaptarlas a tu área, pero la estructura de columnas y secciones se mantiene para mantener la compatibilidad con el reporte Excel y PDF.
                    </div>
                  ) : null}

                  {/* List of Fields */}
                  <div className="fields-editor-list" style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
                    <h4 style={{ borderBottom: '1px solid var(--color-border-light)', paddingBottom: '8px', fontWeight: 'bold', color: 'var(--color-text-secondary)' }}>Elementos del Checklist</h4>

                    {/* Matrix Row Editor */}
                    {Array.isArray(templateFields) && templateFields.length > 0 && (templateFields[0]?.tipo === 'matrix' || templateFields[0]?.tipo === 'simple_checklist') ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
                        {(Array.isArray(templateFields[0]?.secciones) ? templateFields[0].secciones : []).map((sec, sIdx) => (
                          <div key={sIdx} style={{ background: 'var(--color-bg-secondary)', padding: '15px', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border-light)' }}>
                            <h5 style={{ fontWeight: 'bold', marginBottom: '10px', color: 'var(--color-primary-dark)', fontSize: '0.88rem' }}>📁 Sección: {sec?.nombre || `Sección ${sIdx + 1}`}</h5>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                              {(Array.isArray(sec?.filas) ? sec.filas : []).map((fila, rIdx) => (
                                <div key={rIdx} style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                                  <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', minWidth: '25px' }}>{rIdx + 1}.</span>
                                  <input
                                    type="text"
                                    className="form-input"
                                    value={fila || ''}
                                    onChange={(e) => handleMatrixRowChange(sIdx, rIdx, e.target.value)}
                                    placeholder="Nombre de la pregunta/tarea..."
                                    style={{ flex: 1 }}
                                  />
                                </div>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      /* Simple checklist fields editor */
                      (Array.isArray(templateFields) ? templateFields : []).map((field, idx) => (
                        <div key={field.nombre || idx} className="field-editor-row card shadow-sm" style={{ display: 'flex', flexDirection: 'column', padding: '15px', gap: '10px', backgroundColor: 'var(--color-bg-primary)', borderLeft: '4px solid var(--color-primary)' }}>
                          <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
                            <span className="badge" style={{ backgroundColor: 'var(--color-bg-secondary)', color: 'var(--color-primary-dark)', fontSize: '0.7rem', fontWeight: 'bold', padding: '4px 8px', borderRadius: '4px' }}>
                              {field.tipo === 'checkbox' && '☑️ Casilla de Verificación (Sí / No)'}
                              {field.tipo === 'textarea' && '📝 Observaciones / Texto Largo'}
                              {field.tipo === 'text' && '✍️ Respuesta / Texto Corto'}
                              {field.tipo === 'number' && '🔢 Número'}
                              {field.tipo === 'date' && '📅 Fecha'}
                            </span>
                            <div style={{ display: 'flex', gap: '5px', marginLeft: 'auto' }}>
                              <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleMoveField(idx, 'up')} disabled={idx === 0} style={{ padding: '2px 8px' }}>▲</button>
                              <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleMoveField(idx, 'down')} disabled={idx === templateFields.length - 1} style={{ padding: '2px 8px' }}>▼</button>
                              <button type="button" className="btn btn-danger btn-sm" onClick={() => handleDeleteField(idx)} style={{ padding: '2px 8px' }}>🗑️ Eliminar</button>
                            </div>
                          </div>
                          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
                            <div style={{ flex: 1, minWidth: '200px' }}>
                              <label className="form-label" style={{ fontSize: '0.72rem', color: 'var(--color-text-secondary)' }}>Etiqueta de la Pregunta / Ítem</label>
                              <input
                                type="text"
                                className="form-input"
                                value={field.label || ''}
                                onChange={(e) => handleFieldChange(idx, 'label', e.target.value)}
                                placeholder="Escriba la pregunta o tarea..."
                              />
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', paddingTop: '15px' }}>
                              <input
                                id={`field-req-${idx}`}
                                type="checkbox"
                                className="form-checkbox"
                                checked={!!field.requerido}
                                onChange={(e) => handleFieldChange(idx, 'requerido', e.target.checked)}
                              />
                              <label htmlFor={`field-req-${idx}`} style={{ fontSize: '0.75rem', fontWeight: 'bold', color: 'var(--color-text-secondary)', cursor: 'pointer' }}>Obligatorio</label>
                            </div>
                          </div>
                        </div>
                      ))
                    )}

                    {templateFields.length === 0 && (
                      <p style={{ textAlign: 'center', padding: '20px', color: 'var(--color-text-muted)' }}>Esta plantilla no contiene campos.</p>
                    )}
                  </div>

                  {/* Add New Field section (only for simple templates like Sistemas) */}
                  {!(templateFields.length > 0 && (templateFields[0].tipo === 'matrix' || templateFields[0].tipo === 'simple_checklist')) && (
                    <div className="card shadow-sm" style={{ padding: '20px', border: '1.5px dashed var(--color-border)', backgroundColor: 'var(--color-bg-secondary)' }}>
                      <h4 style={{ fontWeight: 'bold', color: 'var(--color-primary-dark)', marginBottom: '15px' }}>➕ Agregar Nuevo Elemento al Checklist</h4>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                          <div style={{ flex: 1, minWidth: '150px' }}>
                            <label className="form-label">Tipo de Campo</label>
                            <select
                              className="form-select"
                              value={newFieldType}
                              onChange={(e) => setNewFieldType(e.target.value)}
                            >
                              <option value="checkbox">☑️ Checkbox / Sí o No</option>
                              <option value="textarea">📝 Texto Largo / Observaciones</option>
                              <option value="text">✍️ Texto Corto / Respuesta</option>
                              <option value="number">🔢 Número</option>
                            </select>
                          </div>
                          <div style={{ flex: 2, minWidth: '200px' }}>
                            <label className="form-label">Etiqueta o Pregunta</label>
                            <input
                              type="text"
                              className="form-input"
                              value={newFieldLabel}
                              onChange={(e) => setNewFieldLabel(e.target.value)}
                              placeholder="Ej. ¿Limpiaste el CPU del equipo?, ¿Verificaste puertos?..."
                            />
                          </div>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '5px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <input
                              id="new-field-req"
                              type="checkbox"
                              className="form-checkbox"
                              checked={newFieldRequired}
                              onChange={(e) => setNewFieldRequired(e.target.checked)}
                            />
                            <label htmlFor="new-field-req" style={{ fontSize: '0.8rem', fontWeight: 'bold', color: 'var(--color-text-secondary)', cursor: 'pointer' }}>Es obligatorio completar</label>
                          </div>
                          <button
                            type="button"
                            className="btn btn-primary"
                            onClick={handleAddField}
                          >
                            ➕ Añadir al Checklist
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Save options and button */}
                  <div style={{ marginTop: '20px', paddingTop: '20px', display: 'flex', flexDirection: 'column', gap: '16px', background: '#FAF5EF', padding: '20px', borderRadius: '14px', border: '1px solid #E5D5C5' }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '20px', alignItems: 'center', justifyContent: 'space-between' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <input
                          id="guardar-nueva-version-chk"
                          type="checkbox"
                          checked={guardarComoNuevaVersion}
                          onChange={(e) => setGuardarComoNuevaVersion(e.target.checked)}
                          style={{ width: '18px', height: '18px', cursor: 'pointer', accentColor: '#6B3A2A' }}
                        />
                        <label htmlFor="guardar-nueva-version-chk" style={{ fontWeight: 'bold', fontSize: '0.92rem', color: '#3D1F14', cursor: 'pointer' }}>
                          ☑️ Guardar como Nueva Versión (v{(plantillas.find(p => String(p.id) === editingTemplateId)?.version || 1) + 1}) y mantener respaldo del historial
                        </label>
                      </div>
                      <div style={{ flex: 1, minWidth: '240px' }}>
                        <input
                          type="text"
                          className="form-input"
                          value={notaVersion}
                          onChange={(e) => setNotaVersion(e.target.value)}
                          placeholder="Nota / Motivo de esta versión (Ej: Actualización de ítems 2026)..."
                          style={{ background: '#FFF' }}
                        />
                      </div>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                      <button
                        type="button"
                        className="btn btn-success btn-lg"
                        onClick={handleSaveTemplate}
                        disabled={isSavingTemplate}
                        style={{ padding: '12px 28px', fontWeight: '900', fontSize: '1rem', boxShadow: '0 4px 6px -1px rgba(16, 185, 129, 0.3)' }}
                      >
                        {isSavingTemplate ? 'Guardando...' : `💾 Guardar y Publicar Checklist (v${(plantillas.find(p => String(p.id) === editingTemplateId)?.version || 1) + (guardarComoNuevaVersion ? 1 : 0)})`}
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div style={{ textAlign: 'center', padding: '40px', color: 'var(--color-text-muted)' }}>
                  Por favor selecciona un checklist de área para comenzar a editarlo.
                </div>
              )}
            </div>
          </div>

          {/* Modal de Historial y Restauración de Versiones del Checklist */}
          {showVersionModal && (() => {
            const rawHist = Array.isArray(templateHistorial) && templateHistorial.length > 0
              ? templateHistorial
              : safeParseCampos((activeExecutionVisit || selectedVisit)?.historial_versiones);
            const activeHistList = Array.isArray(rawHist) ? rawHist : [];
            return (
              <div
                className="modal-overlay animate-fade-in"
                style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '20px' }}
                onClick={(e) => {
                  if (e.target && e.target.className && typeof e.target.className === 'string' && e.target.className.includes('modal-overlay')) {
                    setShowVersionModal(false);
                  }
                }}
              >
                <div className="card shadow-xl" style={{ width: '100%', maxWidth: '800px', maxHeight: '85vh', overflowY: 'auto', background: '#FFF', borderRadius: '18px', padding: '26px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '2px solid #E2E8F0', paddingBottom: '16px', marginBottom: '20px' }}>
                    <div>
                      <h3 style={{ margin: 0, color: '#5B21B6', fontSize: '1.3rem', fontWeight: '900', display: 'flex', alignItems: 'center', gap: '8px' }}>
                        🕒 Historial de Versiones del Checklist
                      </h3>
                      <p style={{ margin: '4px 0 0 0', fontSize: '0.85rem', color: '#64748B' }}>
                        Aquí puedes auditar cada modificación realizada a este checklist y restaurar cualquier versión anterior como la versión activa.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowVersionModal(false)}
                      style={{ background: '#EF4444', border: 'none', width: '38px', height: '38px', borderRadius: '50%', fontSize: '1.4rem', fontWeight: '900', cursor: 'pointer', color: '#FFF', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 2px 6px rgba(239, 68, 68, 0.4)' }}
                      title="Cerrar (✕)"
                    >
                      ✕
                    </button>
                  </div>

                  {activeHistList.length === 0 ? (
                    <div style={{ padding: '30px', textAlign: 'center', color: '#64748B', fontStyle: 'italic', background: '#F8FAFC', borderRadius: '12px' }}>
                      No hay versiones históricas guardadas aún. Al guardar modificaciones, se irá registrando el historial cronológico v1, v2, etc.
                    </div>
                  ) : (
                    <div className="table-responsive">
                      <table className="table">
                        <thead>
                          <tr>
                            <th style={{ width: '80px', textAlign: 'center' }}>Versión</th>
                            <th>Fecha / Hora</th>
                            <th>Modificado por</th>
                            <th>Nota / Descripción del Cambio</th>
                            <th style={{ textAlign: 'center' }}>Acción</th>
                          </tr>
                        </thead>
                        <tbody>
                          {activeHistList.slice().reverse().map((hist, idx) => (
                            <tr key={idx} style={{ background: idx === 0 ? '#F5F3FF' : 'inherit' }}>
                              <td style={{ textAlign: 'center' }}>
                                <span style={{ background: '#7C3AED', color: '#FFF', padding: '4px 10px', borderRadius: '14px', fontWeight: '900', fontSize: '0.85rem' }}>
                                  v{hist?.version || 1}
                                </span>
                              </td>
                              <td style={{ fontSize: '0.85rem', fontWeight: '600', color: '#334155' }}>
                                {hist?.fecha ? new Date(hist.fecha).toLocaleString('es-ES') : 'Fecha reciente'}
                              </td>
                              <td><strong style={{ color: '#1E293B' }}>{hist?.usuario || 'Sistema'}</strong></td>
                              <td style={{ fontSize: '0.88rem', color: '#475569' }}>
                                {hist?.nota || 'Actualización de versión'}
                                {hist?.nombre && <div style={{ fontSize: '0.78rem', color: '#64748B' }}>Nombre: {hist.nombre}</div>}
                              </td>
                              <td style={{ textAlign: 'center' }}>
                                <button
                                  type="button"
                                  onClick={() => handleRestoreTemplateVersion(hist?.version || 1)}
                                  disabled={isSavingTemplate}
                                  style={{ background: '#2563EB', color: '#FFF', border: 'none', padding: '6px 14px', borderRadius: '8px', fontWeight: 'bold', fontSize: '0.8rem', cursor: 'pointer', boxShadow: '0 2px 4px rgba(37,99,235,0.2)' }}
                                >
                                  🔄 Restaurar v{hist?.version || 1}
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  <div style={{ marginTop: '24px', display: 'flex', justifyContent: 'flex-end', borderTop: '1px solid #E2E8F0', paddingTop: '16px' }}>
                    <button
                      type="button"
                      onClick={() => setShowVersionModal(false)}
                      style={{ background: '#64748B', color: '#FFF', border: 'none', padding: '10px 22px', borderRadius: '10px', fontWeight: 'bold', cursor: 'pointer' }}
                    >
                      Cerrar Historial
                    </button>
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* Details / Print modal & Jefe Approval actions */}
      {selectedVisit && (
        <div
          className="modal-backdrop"
          onClick={(e) => {
            if (e.target && e.target.className && typeof e.target.className === 'string' && e.target.className.includes('modal-backdrop')) {
              setSelectedVisit(null);
              setJefeComments('');
              setJefeSignature('');
              setModalTab('general');
            }
          }}
        >
          <div className="modal-content card animate-fade-in printable-modal" style={{ position: 'relative' }}>

            {/* Botón flotante de cierre siempre visible en la esquina superior derecha */}
            <button
              type="button"
              className="no-print"
              onClick={() => { setSelectedVisit(null); setJefeComments(''); setJefeSignature(''); setModalTab('general'); }}
              style={{
                position: 'absolute',
                top: '14px',
                right: '16px',
                width: '38px',
                height: '38px',
                borderRadius: '50%',
                backgroundColor: '#EF4444',
                color: '#FFFFFF',
                border: '2px solid #FFFFFF',
                boxShadow: '0 4px 10px rgba(239, 68, 68, 0.4)',
                fontSize: '1.4rem',
                fontWeight: '900',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                zIndex: 1000,
                transition: 'transform 0.2s, background-color 0.2s'
              }}
              title="Cerrar ventana (×)"
            >
              ×
            </button>

            {/* Modal actions (hide on printing) */}
            <div className="card-header no-print" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '14px', paddingRight: '60px' }}>
              <h3 style={{ margin: 0, fontSize: '1.25rem', fontWeight: '800', color: '#1E293B' }}>Auditoría Operativa de Punto de Venta</h3>
              <div className="modal-header-actions" style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                {(parseInt(currentUser?.rol_id) === 1 || parseInt(currentUser?.rol_id) > 9 || parseInt(selectedVisit.user_id) === parseInt(currentUser?.id)) && (
                  <button
                    className="btn btn-sm"
                    style={{ backgroundColor: '#FEE2E2', color: '#991B1B', border: '1px solid #FECACA', padding: '6px 12px', borderRadius: '6px', cursor: 'pointer', fontWeight: 'bold' }}
                    onClick={() => {
                      triggerConfirm(
                        '¿Eliminar Visita?',
                        `¿Estás seguro de que deseas eliminar la visita del ${selectedVisit.fecha} en ${selectedVisit.pdv_nombre}? Esta acción no se puede deshacer.`,
                        async () => {
                          try {
                            const res = await fetch(`/api/visitas?id=${selectedVisit.id}`, { method: 'DELETE' });
                            const data = await res.json();
                            if (res.ok) {
                              triggerAlert('Visita Eliminada', 'La visita se ha eliminado correctamente.', 'success');
                              setSelectedVisit(null);
                              loadData();
                            } else {
                              triggerAlert('Error al eliminar', data.error || 'Ocurrió un error en el servidor al intentar eliminar la visita.', 'error');
                            }
                          } catch (err) {
                            triggerAlert('Error de Conexión', 'No se pudo contactar con el servidor para eliminar la visita.', 'error');
                          }
                        }
                      );
                    }}
                    title="Eliminar visita por error o arrepentimiento"
                  >
                    🗑️ Eliminar Visita
                  </button>
                )}
                {Array.isArray(selectedVisit.fields) && selectedVisit.fields[0] && selectedVisit.fields[0].code && (
                  <a
                    href={`/api/visitas/export?id=${selectedVisit.id}`}
                    className="btn btn-success btn-sm"
                    download
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', textDecoration: 'none', padding: '6px 12px' }}
                  >
                    📥 Exportar Excel
                  </a>
                )}
                {(userRole === 1 || userRole === 2 || isUserJefe(userRole)) && (
                  <>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      style={{ background: '#F8FAFC', color: '#334155', border: '1px solid #CBD5E1', fontWeight: 'bold', padding: '6px 12px' }}
                      onClick={() => {
                        const currentCampos = safeParseCampos(selectedVisit.campos_personalizados || selectedVisit.fields);
                        setEditingVisitCampos(currentCampos);
                        setShowVisitChecklistModal(true);
                      }}
                    >
                      ✏️ Modificar Ítems (v{selectedVisit.version_checklist || 1})
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      style={{ background: '#F5F3FF', color: '#6D28D9', border: '1px solid #DDD6FE', fontWeight: 'bold', padding: '6px 12px' }}
                      onClick={() => {
                        setEditingTemplateId(null);
                        setShowVersionModal(true);
                      }}
                    >
                      🕒 Historial v{selectedVisit.version_checklist || 1}
                    </button>
                  </>
                )}
                <button className="btn btn-primary btn-sm" style={{ padding: '6px 12px' }} onClick={handlePrint}>
                  🖨️ Imprimir / PDF
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ backgroundColor: '#475569', color: '#FFF', border: 'none', padding: '6px 14px', borderRadius: '8px', fontWeight: 'bold', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                  onClick={() => { setSelectedVisit(null); setJefeComments(''); setJefeSignature(''); setModalTab('general'); }}
                >
                  ✖ Cerrar Ventana
                </button>
              </div>
            </div>

            {/* Modal Sub-Tabs (hide on printing) */}
            <div className="tabs-header no-print" style={{ display: 'flex', padding: '0 20px', borderBottom: '1px solid var(--color-border-light)', backgroundColor: 'var(--color-bg-secondary)', gap: '10px' }}>
              <button
                type="button"
                className={`tab-btn ${modalTab === 'general' ? 'active' : ''}`}
                onClick={() => setModalTab('general')}
              >
                📋 Resumen y Aprobación
              </button>
              <button
                type="button"
                className={`tab-btn ${modalTab === 'checklist' ? 'active' : ''}`}
                onClick={() => setModalTab('checklist')}
              >
                📊 Checklist Respuestas
              </button>
              <button
                type="button"
                className={`tab-btn ${modalTab === 'evidence' ? 'active' : ''}`}
                onClick={() => setModalTab('evidence')}
              >
                📸 Evidencias ({selectedVisit.evidencias ? selectedVisit.evidencias.length : 0})
              </button>
            </div>

            {/* Content to display and print */}
            <div className="card-body modal-scrollable-body print-layout">

              {/* Logo / Header for print */}
              {selectedVisit.area_tipo_flujo !== 'tecnico' && (
                <div className="print-only-header">
                  <h2>🥞 Crepes en Punto</h2>
                  <p>Reporte de Auditoría Operativa Interna ({selectedVisit.area_tipo_flujo === 'tecnico' ? 'Técnico' : 'Administrativo'})</p>
                  <hr className="print-divider" />
                </div>
              )}

              {/* Score Executive Banner for Quality Checklists */}
              {modalTab === 'general' && (() => {
                const score = calculateVisitScore(selectedVisit, plantillas);
                if (!score) return null;
                return (
                  <div className="modal-score-container" style={{ marginBottom: '20px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#FAF6F0', padding: '14px 20px', borderRadius: '12px', border: '2px solid #6B3A2A', flexWrap: 'wrap', gap: '10px' }}>
                      <div style={{ fontWeight: '900', color: '#6B3A2A', fontSize: '1.05rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span style={{ fontSize: '1.3rem' }}>🏆</span> CALIFICACIÓN SEPARADA POR ÁREAS / FORMATOS
                      </div>
                      <div style={{ fontSize: '0.82rem', color: '#6B3A2A', fontWeight: '700', backgroundColor: '#F3E9E0', padding: '6px 12px', borderRadius: '8px' }}>
                        ✅ Evaluado de forma independiente por cada área
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '16px' }}>
                      {(score.seccionesScores && score.seccionesScores.length > 0 ? score.seccionesScores : [{
                        nombre: 'Evaluación General',
                        totalAspectos: score.totalAspectos,
                        satisfactorios: score.satisfactorios,
                        noSatisfactorios: score.noSatisfactorios,
                        noAplica: score.noAplica,
                        porcentaje: score.porcentaje,
                        badgeBg: score.badgeBg,
                        badgeColor: score.badgeColor
                      }]).map((ls, index) => {
                        return (
                          <div key={index} className="area-score-card shadow-sm" style={{ backgroundColor: '#ffffff', borderRadius: '14px', border: `2px solid ${ls.badgeColor || '#6B3A2A'}`, padding: '18px', display: 'flex', flexDirection: 'column', gap: '14px', position: 'relative', overflow: 'hidden' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px', borderBottom: '1px solid #f1f5f9', paddingBottom: '12px' }}>
                              <div>
                                <span style={{ fontSize: '0.75rem', fontWeight: '800', color: '#888', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                                  ÁREA / FORMATO #{index + 1}
                                </span>
                                <h4 style={{ margin: '3px 0 0 0', fontSize: '1.15rem', fontWeight: '900', color: '#1e293b', wordBreak: 'break-word' }}>
                                  {ls.nombre}
                                </h4>
                              </div>
                              <div style={{ backgroundColor: ls.badgeBg || '#DCFCE7', color: ls.badgeColor || '#15803D', fontWeight: '900', fontSize: '1.25rem', padding: '6px 16px', borderRadius: '25px', border: `2px solid ${ls.badgeColor || '#15803D'}`, flexShrink: 0, display: 'flex', alignItems: 'center' }}>
                                <span>{ls.porcentaje}%</span>
                              </div>
                            </div>

                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px', textAlign: 'center' }}>
                              <div style={{ backgroundColor: '#f8fafc', padding: '10px 4px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                                <div style={{ fontSize: '0.7rem', color: '#64748b', fontWeight: '700', textTransform: 'uppercase' }}>Items</div>
                                <div style={{ fontSize: '1.15rem', fontWeight: '800', color: '#1e293b', marginTop: '2px' }}>{ls.totalAspectos}</div>
                              </div>
                              <div style={{ backgroundColor: '#f0fdf4', padding: '10px 4px', borderRadius: '8px', border: '1px solid #bbf7d0' }}>
                                <div style={{ fontSize: '0.7rem', color: '#166534', fontWeight: '700', textTransform: 'uppercase' }}>Cumple</div>
                                <div style={{ fontSize: '1.15rem', fontWeight: '800', color: '#15803d', marginTop: '2px' }}>{ls.satisfactorios}</div>
                              </div>
                              <div style={{ backgroundColor: '#fef2f2', padding: '10px 4px', borderRadius: '8px', border: '1px solid #fecaca' }}>
                                <div style={{ fontSize: '0.7rem', color: '#991b1b', fontWeight: '700', textTransform: 'uppercase' }}>No Cumple</div>
                                <div style={{ fontSize: '1.15rem', fontWeight: '800', color: '#dc2626', marginTop: '2px' }}>{ls.noSatisfactorios}</div>
                              </div>
                              <div style={{ backgroundColor: '#f1f5f9', padding: '10px 4px', borderRadius: '8px', border: '1px solid #cbd5e1' }}>
                                <div style={{ fontSize: '0.7rem', color: '#475569', fontWeight: '700', textTransform: 'uppercase' }}>N/A</div>
                                <div style={{ fontSize: '1.15rem', fontWeight: '800', color: '#64748b', marginTop: '2px' }}>{ls.noAplica}</div>
                              </div>
                            </div>

                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.78rem', color: '#64748b', fontStyle: 'italic', borderTop: '1px dashed #e2e8f0', paddingTop: '10px' }}>
                              <span>Evaluados en {ls.nombre}: {ls.satisfactorios + ls.noSatisfactorios} / {ls.totalAspectos - ls.noAplica}</span>
                              <span style={{ fontWeight: '800', color: ls.badgeColor || '#15803D', fontSize: '0.85rem' }}>{ls.porcentaje >= 90 ? '🟢 Excelente' : (ls.porcentaje >= 70 ? '🟡 Regular' : '🔴 Crítico')}</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div style={{ fontSize: '0.75rem', color: '#64748b', fontStyle: 'italic', textAlign: 'right' }}>
                      * Fórmula por Área/Formato: Satisfactorio × 100 / (Total Aspectos en esta Área - No Aplica en esta Área)
                    </div>
                  </div>
                );
              })()}

              {/* TAB 1: GENERAL INFO & APPROVAL */}
              <div className={`tab-content-general ${modalTab === 'general' ? 'active-tab' : ''}`} style={{ width: '100%' }}>
                {selectedVisit.area_tipo_flujo === 'tecnico' ? (
                  /* Custom Visita Técnica Tecnología report sheet */
                  (() => {
                    const getVal = (keys, fallback = 'N/A') => {
                      const dataKeys = Object.keys(selectedVisit.data || {});
                      for (const key of keys) {
                        const found = dataKeys.find(k => k.toLowerCase() === key || k.toLowerCase().includes(key));
                        if (found && selectedVisit.data[found]) {
                          return String(selectedVisit.data[found]);
                        }
                      }
                      return fallback;
                    };

                    const eqTipo = selectedVisit.equipo_nombre || getVal(['tipo', 'equipo', 'elemento', 'tipo_equipo'], selectedVisit.tipo_visita_nombre || 'N/A');
                    const eqMarca = selectedVisit.equipo_marca || selectedVisit.equipo_modelo ? `${selectedVisit.equipo_marca || ''} ${selectedVisit.equipo_modelo || ''}`.trim() : getVal(['marca', 'modelo', 'marca_equipo']);
                    const eqSerial = selectedVisit.equipo_serie || getVal(['serial', 'serie', 'serie_equipo', 'n/s']);
                    const eqSticker = selectedVisit.equipo_id || getVal(['sticker', 'placa', 'nro_sticker']);

                    return (
                      <div className="visita-tecnica-tech-sheet" style={{ fontFamily: 'Arial, sans-serif', color: '#000', padding: '0', fontSize: '0.82rem', border: '2px solid #2C1810', width: '100%', margin: '0 auto', backgroundColor: '#fff', borderRadius: '4px', overflow: 'hidden', boxShadow: '0 2px 8px rgba(0,0,0,0.05)' }}>
                        {/* Header Table */}
                        <table style={{ width: '100%', borderCollapse: 'collapse', borderBottom: '2px solid #2C1810' }}>
                          <tbody>
                            <tr>
                              <td style={{ width: '22%', borderRight: '1.5px solid #2C1810', padding: '8px', textAlign: 'center', verticalAlign: 'middle', backgroundColor: '#faf6f2' }}>
                                <img src="/images/logo-crepes-round-brown.png" alt="Logo" style={{ maxHeight: '42px', objectFit: 'contain', display: 'block', margin: '0 auto 4px auto' }} onError={(e) => { e.target.style.display = 'none'; }} />
                                <div style={{ fontSize: '0.58rem', fontWeight: 'bold', color: '#4A2518' }}>CREPES CARIBE S.A</div>
                              </td>
                              <td style={{ width: '56%', borderRight: '1.5px solid #2C1810', padding: '8px', textAlign: 'center', verticalAlign: 'middle', fontWeight: 'bold', fontSize: '1.05rem', color: '#4A2518', fontFamily: 'serif' }}>
                                VISITA TÉCNICA TECNOLOGÍA.
                              </td>
                              <td style={{ width: '22%', padding: '8px', fontSize: '0.68rem', lineHeight: '1.4', backgroundColor: '#faf6f2' }}>
                                <div><strong>Código:</strong> TEC-F-04</div>
                                <hr style={{ margin: '4px 0', border: 'none', borderTop: '1.5px solid #2C1810' }} />
                                <div><strong>Fecha:</strong> 22 de Agosto 2022</div>
                                <div><strong>Versión:</strong> 01</div>
                              </td>
                            </tr>
                          </tbody>
                        </table>

                        {/* General Metadata */}
                        <table style={{ width: '100%', borderCollapse: 'collapse', borderBottom: '1.5px solid #2C1810' }}>
                          <tbody>
                            <tr style={{ borderBottom: '1.5px solid #2C1810' }}>
                              <td style={{ width: '50%', padding: '6px 10px', borderRight: '1.5px solid #2C1810' }}>
                                <strong>FECHA DE SOPORTE:</strong> <span style={{ padding: '2px 8px', border: '1px solid #2C1810', borderRadius: '3px', marginLeft: '6px', fontFamily: 'monospace', fontWeight: 'bold', backgroundColor: '#fcfaf7' }}>{selectedVisit.fecha}</span>
                              </td>
                              <td style={{ width: '50%', padding: '6px 10px' }}>
                                <strong>HORA REGISTRADA:</strong> <span style={{ marginLeft: '6px', fontWeight: 'bold' }}>{selectedVisit.hora_inicio || '--:--'} a {selectedVisit.hora_fin || '--:--'}</span>
                              </td>
                            </tr>
                            <tr>
                              <td style={{ width: '50%', padding: '6px 10px', borderRight: '1.5px solid #2C1810' }}>
                                <strong>PUNTO DE VENTA:</strong> <span style={{ marginLeft: '6px', textTransform: 'uppercase', fontWeight: 'bold', color: '#4A2518' }}>{selectedVisit.pdv_nombre}</span>
                              </td>
                              <td style={{ width: '50%', padding: '6px 10px' }}>
                                <strong>NRO. TICKET / CASO:</strong> <span style={{ marginLeft: '6px', fontWeight: 'bold' }}>{selectedVisit.evento_id ? `EV-${selectedVisit.evento_id}` : 'Soporte Directo'}</span>
                              </td>
                            </tr>
                          </tbody>
                        </table>

                        {/* Applicant Info */}
                        <div style={{ backgroundColor: '#2C1810', color: '#fff', padding: '5px', fontWeight: 'bold', textTransform: 'uppercase', fontSize: '0.72rem', letterSpacing: '0.5px', borderBottom: '1.5px solid #2C1810', textAlign: 'center' }}>
                          INFORMACIÓN DEL SOLICITANTE (PUNTO DE VENTA)
                        </div>
                        <table style={{ width: '100%', borderCollapse: 'collapse', borderBottom: '1.5px solid #2C1810' }}>
                          <tbody>
                            <tr>
                              <td style={{ width: '100%', padding: '8px 10px' }}>
                                <strong>NOMBRE SOLICITANTE:</strong> <span style={{ marginLeft: '6px', fontWeight: 'bold' }}>{selectedVisit.solicitante_nombre || 'N/A'}</span>
                              </td>
                            </tr>
                          </tbody>
                        </table>

                        {/* Tech Staff Info */}
                        <div style={{ backgroundColor: '#2C1810', color: '#fff', padding: '5px', fontWeight: 'bold', textTransform: 'uppercase', fontSize: '0.72rem', letterSpacing: '0.5px', borderBottom: '1.5px solid #2C1810', textAlign: 'center' }}>
                          INFORMACIÓN FUNCIONARIO DE TECNOLOGÍA (AUXILIAR)
                        </div>
                        <table style={{ width: '100%', borderCollapse: 'collapse', borderBottom: '1.5px solid #2C1810' }}>
                          <tbody>
                            <tr style={{ borderBottom: '1px solid #ddd' }}>
                              <td style={{ width: '100%', padding: '6px 10px' }} colSpan="2">
                                <strong>NOMBRE AUXILIAR:</strong> <span style={{ marginLeft: '6px', fontWeight: 'bold' }}>{selectedVisit.responsable_nombre || 'N/A'}</span>
                              </td>
                            </tr>
                            <tr>
                              <td style={{ width: '50%', padding: '6px 10px', borderRight: '1.5px solid #ddd' }}>
                                <strong>CARGO:</strong> <span style={{ marginLeft: '6px' }}>Auxiliar de Sistemas de Tecnología</span>
                              </td>
                              <td style={{ width: '50%', padding: '6px 10px' }}>
                                <strong>ESTADO DE REVISIÓN:</strong> <span style={{ marginLeft: '6px', textTransform: 'uppercase', fontWeight: 'bold', color: selectedVisit.estado === 'cerrada' ? 'green' : 'orange' }}>{selectedVisit.estado}</span>
                              </td>
                            </tr>
                          </tbody>
                        </table>

                        {/* Equipment Data */}
                        <div style={{ backgroundColor: '#2C1810', color: '#fff', padding: '5px', fontWeight: 'bold', textTransform: 'uppercase', fontSize: '0.72rem', letterSpacing: '0.5px', borderBottom: '1.5px solid #2C1810', textAlign: 'center' }}>
                          DATOS DEL EQUIPO
                        </div>
                        <table style={{ width: '100%', borderCollapse: 'collapse', borderBottom: '1.5px solid #2C1810' }}>
                          <tbody>
                            <tr style={{ borderBottom: '1px solid #ddd' }}>
                              <td style={{ width: '50%', padding: '6px 10px', borderRight: '1.5px solid #ddd' }}>
                                <strong>TIPO ELEMENTO:</strong> <span style={{ marginLeft: '6px', fontWeight: 'bold' }}>{eqTipo}</span>
                              </td>
                              <td style={{ width: '50%', padding: '6px 10px' }}>
                                <strong>MARCA / MODELO:</strong> <span style={{ marginLeft: '6px', fontWeight: 'bold' }}>{eqMarca}</span>
                              </td>
                            </tr>
                            <tr>
                              <td style={{ width: '50%', padding: '6px 10px', borderRight: '1.5px solid #ddd' }}>
                                <strong>SERIAL:</strong> <span style={{ marginLeft: '6px', fontWeight: 'bold' }}>{eqSerial}</span>
                              </td>
                              <td style={{ width: '50%', padding: '6px 10px' }}>
                                <strong>NRO. PLACA / STICKER:</strong> <span style={{ marginLeft: '6px', fontWeight: 'bold' }}>{eqSticker}</span>
                              </td>
                            </tr>
                          </tbody>
                        </table>

                        {/* Category Data */}
                        {selectedVisit.categoria_nombre && (
                          <>
                            <div style={{ backgroundColor: '#2C1810', color: '#fff', padding: '5px', fontWeight: 'bold', textTransform: 'uppercase', fontSize: '0.72rem', letterSpacing: '0.5px', borderBottom: '1.5px solid #2C1810', textAlign: 'center' }}>
                              CATEGORÍA DEL SOPORTE
                            </div>
                            <div style={{ padding: '8px 10px', borderBottom: '1.5px solid #2C1810', backgroundColor: '#faf6f2', fontSize: '0.85rem' }}>
                              <strong>{selectedVisit.categoria_padre_nombre ? `${selectedVisit.categoria_padre_nombre} › ` : ''}{selectedVisit.categoria_nombre}</strong>
                            </div>
                          </>
                        )}

                        {/* Reason of Visit */}
                        <div style={{ backgroundColor: '#2C1810', color: '#fff', padding: '5px', fontWeight: 'bold', textTransform: 'uppercase', fontSize: '0.72rem', letterSpacing: '0.5px', borderBottom: '1.5px solid #2C1810', textAlign: 'center' }}>
                          MOTIVO DE LA VISITA / TRABAJO SOLICITADO
                        </div>
                        <div style={{ padding: '12px 15px', minHeight: '65px', borderBottom: '1.5px solid #2C1810', backgroundColor: '#fff', fontSize: '0.85rem', whiteSpace: 'pre-wrap', lineHeight: '1.4' }}>
                          {selectedVisit.observaciones || 'No se registraron observaciones iniciales.'}
                        </div>

                        {/* Checklist and Answers */}
                        <div style={{ backgroundColor: '#2C1810', color: '#fff', padding: '5px', fontWeight: 'bold', textTransform: 'uppercase', fontSize: '0.72rem', letterSpacing: '0.5px', borderBottom: '1.5px solid #2C1810', textAlign: 'center' }}>
                          TAREAS EJECUTADAS / RESULTADOS DEL SOPORTE
                        </div>
                        <div style={{ padding: '8px 12px', backgroundColor: '#fff', borderBottom: '1.5px solid #2C1810' }}>
                          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.75rem' }}>
                            <thead>
                              <tr style={{ borderBottom: '1.5px solid #2C1810', fontWeight: 'bold', color: '#2C1810' }}>
                                <th style={{ textAlign: 'left', padding: '6px 4px' }}>Descripción de la Tarea / Ítem</th>
                                <th style={{ width: '100px', textAlign: 'center', padding: '6px 4px' }}>Estado</th>
                              </tr>
                            </thead>
                            <tbody>
                              {Array.isArray(selectedVisit.fields) && selectedVisit.fields.map((field, idx) => {
                                const val = selectedVisit.data[field.nombre];
                                return (
                                  <tr key={idx} style={{ borderBottom: '1px solid #f4f4f4' }}>
                                    <td style={{ padding: '6px 4px', color: '#333' }}>{field.label}</td>
                                    <td style={{ textAlign: 'center', padding: '6px 4px', fontWeight: 'bold', color: val === true || val === 'SI' ? 'green' : 'red' }}>
                                      {val === true || val === 'SI' ? '✓ CUMPLIDO' : (val === false || val === 'NO' ? '✗ NO CUMPLIDO' : 'N/A')}
                                    </td>
                                  </tr>
                                );
                              })}
                              {(!Array.isArray(selectedVisit.fields) || selectedVisit.fields.length === 0) && (
                                <tr>
                                  <td colSpan="2" style={{ padding: '10px', textAlign: 'center', color: '#aaa', fontStyle: 'italic' }}>No hay tareas registradas en esta visita.</td>
                                </tr>
                              )}
                            </tbody>
                          </table>
                        </div>

                        {/* Solutions and Materials */}
                        {selectedVisit.repuestos && (
                          <>
                            <div style={{ backgroundColor: '#2C1810', color: '#fff', padding: '5px', fontWeight: 'bold', textTransform: 'uppercase', fontSize: '0.72rem', letterSpacing: '0.5px', borderBottom: '1.5px solid #2C1810', textAlign: 'center' }}>
                              SOLUCIÓN APLICADA Y REPUESTOS / MATERIALES UTILIZADOS
                            </div>
                            <div style={{ padding: '12px 15px', minHeight: '55px', borderBottom: '1.5px solid #2C1810', backgroundColor: '#fff', fontSize: '0.85rem', whiteSpace: 'pre-wrap', lineHeight: '1.4' }}>
                              {selectedVisit.repuestos}
                            </div>
                          </>
                        )}

                        {(() => {
                          const ansData = safeParseAnswers(selectedVisit.datos_formulario);
                       const evs = selectedVisit.evidencias || ansData?.evidencias_lista || [];
                          if (!Array.isArray(evs) || evs.length === 0) return null;
                          const getEvUrl = (ev) => ev.ruta_archivo || ev.url || '';
                          return (
                            <>
                              <div style={{ backgroundColor: '#2C1810', color: '#fff', padding: '5px', fontWeight: 'bold', textTransform: 'uppercase', fontSize: '0.72rem', letterSpacing: '0.5px', borderBottom: '1.5px solid #2C1810', textAlign: 'center' }}>
                                EVIDENCIAS Y REGISTRO FOTOGRÁFICO ({evs.length})
                              </div>
                              <div style={{ padding: '12px', borderBottom: '1.5px solid #2C1810', backgroundColor: '#fff', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))', gap: '10px' }}>
                                {evs.map((ev, idx) => (
                                  <div key={idx} style={{ border: '1px solid #ddd', borderRadius: '6px', padding: '6px', textAlign: 'center' }}>
                                    {getEvUrl(ev) && (getEvUrl(ev).match(/\.(jpeg|jpg|gif|png|webp|bmp)$/i) || getEvUrl(ev).includes('/uploads/')) ? (
                                      <img src={getEvUrl(ev)} alt={`Evidencia ${idx + 1}`} style={{ width: '100%', height: '75px', objectFit: 'cover', borderRadius: '4px' }} />
                                    ) : (
                                      <div style={{ width: '100%', height: '75px', backgroundColor: '#eee', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.5rem', borderRadius: '4px' }}>📄</div>
                                    )}
                                    <div style={{ fontSize: '0.68rem', fontWeight: '600', color: '#333', marginTop: '4px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{ev.nombre_archivo || ev.nombre || ev.etiqueta || `Evidencia ${idx + 1}`}</div>
                                    <a href={getEvUrl(ev)} onClick={(e) => { e.preventDefault(); const url = getEvUrl(ev); if (url && (url.match(/\.(jpeg|jpg|gif|png|webp|bmp)$/i) || url.includes('/uploads/'))) { const overlay = document.createElement('div'); overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.95);z-index:9999999;display:flex;flex-direction:column;align-items:center;justify-content:center'; const img = document.createElement('img'); img.src = url; img.style.cssText = 'max-width:100%;max-height:85%;object-fit:contain'; const btn = document.createElement('button'); btn.innerText = 'Cerrar Imagen'; btn.style.cssText = 'margin-top:20px;padding:12px 24px;background:#fff;color:#000;border:none;border-radius:12px;font-weight:bold;cursor:pointer'; btn.onclick = () => document.body.removeChild(overlay); overlay.appendChild(img); overlay.appendChild(btn); document.body.appendChild(overlay); } else if (url) { window.open(url, '_blank') || (window.location.href = url); } }} style={{ fontSize: '0.65rem', color: '#0066cc', textDecoration: 'underline', cursor: 'pointer' }}>Ver archivo</a>
                                  </div>
                                ))}
                              </div>
                            </>
                          );
                        })()}

                        {/* 3 Signatures block */}
                        <div style={{ backgroundColor: '#2C1810', color: '#fff', padding: '5px', fontWeight: 'bold', textTransform: 'uppercase', fontSize: '0.72rem', letterSpacing: '0.5px', borderBottom: '1.5px solid #2C1810', textAlign: 'center' }}>
                          FIRMAS Y APROBACIONES DEL SERVICIO
                        </div>
                        <table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed' }}>
                          <tbody>
                            <tr>
                              {/* Signature 1: Funcionario Tecnologia */}
                              <td style={{ width: '33.3%', borderRight: '1.5px solid #2C1810', padding: '12px 8px', textAlign: 'center', verticalAlign: 'bottom', height: '150px', backgroundColor: '#fff' }}>
                                {selectedVisit.firma_auxiliar ? (
                                  <div style={{ maxHeight: '75px', overflow: 'hidden', display: 'flex', justifyContent: 'center', alignItems: 'center', marginBottom: '8px' }}>
                                    <img src={selectedVisit.firma_auxiliar} alt="Firma Auxiliar" style={{ maxHeight: '75px', maxWidth: '90%', objectFit: 'contain' }} />
                                  </div>
                                ) : (
                                  <div style={{ height: '75px', color: '#aaa', fontStyle: 'italic', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.7rem', marginBottom: '8px' }}>Firma pendiente</div>
                                )}
                                <hr style={{ width: '85%', border: 'none', borderTop: '1px solid #2C1810', margin: '4px auto' }} />
                                <div style={{ fontSize: '0.68rem', fontWeight: 'bold', color: '#4A2518' }}>FUNCIONARIO TECNOLOGÍA</div>
                                <div style={{ fontSize: '0.62rem', color: '#666', marginTop: '2px' }}>{selectedVisit.responsable_nombre}</div>
                              </td>

                              {/* Signature 2: Funcionario Punto de Venta */}
                              <td style={{ width: '33.3%', borderRight: '1.5px solid #2C1810', padding: '12px 8px', textAlign: 'center', verticalAlign: 'bottom', height: '150px', backgroundColor: '#fff' }}>
                                {selectedVisit.firma_pdv ? (
                                  <div style={{ maxHeight: '75px', overflow: 'hidden', display: 'flex', justifyContent: 'center', alignItems: 'center', marginBottom: '8px' }}>
                                    <img src={selectedVisit.firma_pdv} alt="Firma PDV" style={{ maxHeight: '75px', maxWidth: '90%', objectFit: 'contain' }} />
                                  </div>
                                ) : (
                                  <div style={{ height: '75px', color: '#aaa', fontStyle: 'italic', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.7rem', marginBottom: '8px' }}>Firma pendiente</div>
                                )}
                                <hr style={{ width: '85%', border: 'none', borderTop: '1px solid #2C1810', margin: '4px auto' }} />
                                <div style={{ fontSize: '0.68rem', fontWeight: 'bold', color: '#4A2518' }}>FUNCIONARIO PUNTO DE VENTA</div>
                                <div style={{ fontSize: '0.62rem', color: '#666', marginTop: '2px' }}>{selectedVisit.solicitante_nombre || 'N/A'}</div>
                              </td>

                              {/* Signature 3: Jefe Autorizador */}
                              <td style={{ width: '33.3%', padding: '12px 8px', textAlign: 'center', verticalAlign: 'bottom', height: '150px', backgroundColor: '#fff' }}>
                                {selectedVisit.firma_jefe ? (
                                  <div style={{ maxHeight: '75px', overflow: 'hidden', display: 'flex', justifyContent: 'center', alignItems: 'center', marginBottom: '8px' }}>
                                    <img src={selectedVisit.firma_jefe} alt="Firma Jefe" style={{ maxHeight: '75px', maxWidth: '90%', objectFit: 'contain' }} />
                                  </div>
                                ) : (
                                  <div style={{ height: '75px', color: '#aaa', fontStyle: 'italic', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.7rem', marginBottom: '8px' }}>Pendiente de aprobación</div>
                                )}
                                <hr style={{ width: '85%', border: 'none', borderTop: '1px solid #2C1810', margin: '4px auto' }} />
                                <div style={{ fontSize: '0.68rem', fontWeight: 'bold', color: '#4A2518' }}>JEFE / SUPERVISOR AUTORIZADOR</div>
                                <div style={{ fontSize: '0.62rem', color: '#666', marginTop: '2px' }}>{selectedVisit.firma_jefe ? 'AUTORIZADO ✓' : 'Esperando Autorización'}</div>
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    );
                  })()
                ) : (
                  <>
                    <div className="visit-meta-grid">
                      <p><strong>Punto de Venta (PDV):</strong> {selectedVisit.pdv_nombre} ({selectedVisit.ciudad_nombre})</p>
                      <p><strong>Programado por:</strong> {selectedVisit.usuario_nombre}</p>
                      <p><strong>Ejecutado por (Auxiliar):</strong> {selectedVisit.responsable_nombre || 'No asignado'}</p>
                      <p><strong>Fecha:</strong> {selectedVisit.fecha}</p>
                      <p><strong>Hora Inicio/Fin:</strong> {selectedVisit.hora_inicio || '--:--'} a {selectedVisit.hora_fin || '--:--'}</p>
                      <p><strong>Área Inspectora:</strong> {selectedVisit.area_nombre}</p>
                      <p><strong>Tipo de Visita:</strong> {selectedVisit.tipo_visita_nombre || 'Sin definir'}</p>
                      {selectedVisit.categoria_nombre && (
                        <p><strong>Categoría:</strong> {selectedVisit.categoria_padre_nombre ? `${selectedVisit.categoria_padre_nombre} › ` : ''}{selectedVisit.categoria_nombre}</p>
                      )}
                      <p><strong>Estado:</strong> <span className={`status-pill ${selectedVisit.estado}`}>{selectedVisit.estado.toUpperCase()}</span></p>
                    </div>

                    {selectedVisit.observaciones && (
                      <div className="visit-obs-section">
                        <h4>📝 Observaciones Generales</h4>
                        <p className="obs-content">"{selectedVisit.observaciones}"</p>
                      </div>
                    )}

                    {/* Specific fields depending on flow */}
                    {selectedVisit.area_tipo_flujo !== 'tecnico' && (
                      <>
                        {selectedVisit.hallazgos && (
                          <div className="visit-obs-section">
                            <h4>🔎 Hallazgos Registrados</h4>
                            <p className="obs-content" style={{ borderColor: 'var(--color-warning)' }}>"{selectedVisit.hallazgos}"</p>
                          </div>
                        )}
                        {selectedVisit.acciones_correctivas && (
                          <div className="visit-obs-section">
                            <h4>🛠️ Acciones Correctivas Recomendadas</h4>
                            <p className="obs-content" style={{ borderColor: 'var(--color-primary)' }}>"{selectedVisit.acciones_correctivas}"</p>
                          </div>
                        )}
                      </>
                    )}

                    {selectedVisit.area_tipo_flujo === 'tecnico' && selectedVisit.repuestos && (
                      <div className="visit-obs-section">
                        <h4>⚙️ Materiales / Repuestos Utilizados</h4>
                        <p className="obs-content" style={{ borderColor: 'var(--color-secondary)' }}>{selectedVisit.repuestos}</p>
                      </div>
                    )}

                    {/* Evidencias de Inspección y Hallazgos */}
                    {(() => {
                      const ansData = safeParseAnswers(selectedVisit.datos_formulario);
                      const evs = selectedVisit.evidencias || ansData?.evidencias_lista || [];
                      const getEvUrl = (ev) => ev.ruta_archivo || ev.url || '';
                      if (!Array.isArray(evs) || evs.length === 0) return null;
                      return (
                        <div className="visit-obs-section" style={{ marginTop: '16px' }}>
                          <h4 style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>📸 Evidencias Fotográficas y Archivos Adjuntos ({evs.length})</h4>
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))', gap: '12px', marginTop: '10px' }}>
                            {evs.map((ev, idx) => (
                              <div key={idx} style={{ border: '1px solid #E2E8F0', borderRadius: '8px', padding: '8px', backgroundColor: '#FFF', textAlign: 'center', boxShadow: '0 1px 2px rgba(0,0,0,0.05)' }}>
                                {getEvUrl(ev) && (getEvUrl(ev).match(/\.(jpeg|jpg|gif|png|webp|bmp)$/i) || getEvUrl(ev).includes('/uploads/')) ? (
                                  <div style={{ width: '100%', height: '80px', borderRadius: '6px', overflow: 'hidden', marginBottom: '6px' }}>
                                    <img src={getEvUrl(ev)} alt={ev.nombre || `Evidencia ${idx + 1}`} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                  </div>
                                ) : (
                                  <div style={{ width: '100%', height: '80px', borderRadius: '6px', backgroundColor: '#F1F5F9', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.8rem', marginBottom: '6px' }}>
                                    📄
                                  </div>
                                )}
                                <div style={{ fontSize: '0.72rem', fontWeight: '600', color: '#334155', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{ev.nombre || ev.etiqueta || `Evidencia ${idx + 1}`}</div>
                                <a href={getEvUrl(ev)} onClick={(e) => { e.preventDefault(); const url = getEvUrl(ev); if (url && (url.match(/\.(jpeg|jpg|gif|png|webp|bmp)$/i) || url.includes('/uploads/'))) { const overlay = document.createElement('div'); overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.95);z-index:9999999;display:flex;flex-direction:column;align-items:center;justify-content:center'; const img = document.createElement('img'); img.src = url; img.style.cssText = 'max-width:100%;max-height:85%;object-fit:contain'; const btn = document.createElement('button'); btn.innerText = 'Cerrar Imagen'; btn.style.cssText = 'margin-top:20px;padding:12px 24px;background:#fff;color:#000;border:none;border-radius:12px;font-weight:bold;cursor:pointer'; btn.onclick = () => document.body.removeChild(overlay); overlay.appendChild(img); overlay.appendChild(btn); document.body.appendChild(overlay); } else if (url) { window.open(url, '_blank') || (window.location.href = url); } }} style={{ fontSize: '0.7rem', color: '#2563EB', textDecoration: 'underline', display: 'block', marginTop: '4px', cursor: 'pointer' }}>Ver archivo</a>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })()}

                    {/* Display Signatures */}
                    {(selectedVisit.firma_auxiliar || selectedVisit.firma_jefe || selectedVisit.area_tipo_flujo === 'tecnico') && (
                      <div className="signatures-view-grid">
                        <div className="signature-view-card">
                          <h5>Firma Auxiliar (Ejecutor)</h5>
                          {selectedVisit.firma_auxiliar ? (
                            <div className="sig-img-container">
                              <img src={selectedVisit.firma_auxiliar} alt="Firma Auxiliar" />
                            </div>
                          ) : (
                            <p className="text-muted italic">Pendiente de firma</p>
                          )}
                        </div>
                        <div className="signature-view-card">
                          <h5>Firma Jefe de Área (Aprobador)</h5>
                          {selectedVisit.firma_jefe ? (
                            <div className="sig-img-container">
                              <img src={selectedVisit.firma_jefe} alt="Firma Jefe" />
                            </div>
                          ) : (
                            <p className="text-muted italic">Pendiente de firma</p>
                          )}
                        </div>
                      </div>
                    )}
                  </>
                )}

                {/* Comments from Jefe if returned or closed */}
                {selectedVisit.comentarios_jefe && (
                  <div className="visit-obs-section">
                    <h4>💬 Comentarios del Jefe / Supervisor</h4>
                    <p className="obs-content" style={{ borderLeftColor: '#DC2626', backgroundColor: '#FEF2F2' }}>
                      "{selectedVisit.comentarios_jefe}"
                    </p>
                  </div>
                )}

                {/* Jefe Review / Approval action panel (no-print) */}
                {(selectedVisit.estado === 'finalizada' && (isUserJefe(userRole) || userRole === 1 || userRole === 2)) && (
                  <div className="jefe-approval-panel card shadow-sm no-print" style={{ marginTop: '20px', borderTop: '2px solid var(--color-warning)' }}>
                    <div className="card-header">
                      <h4>🛠️ Panel de Aprobación de Visita</h4>
                    </div>
                    <div className="card-body">
                      <div className="form-group">
                        <label className="form-label" htmlFor="jefe-comments">Observaciones / Comentarios del Jefe</label>
                        <textarea
                          id="jefe-comments"
                          className="form-textarea"
                          placeholder="Escriba comentarios para aprobar o la razón de devolución si rechaza..."
                          value={jefeComments}
                          onChange={(e) => setJefeComments(e.target.value)}
                        ></textarea>
                      </div>

                      <SignaturePad
                        label="Firma de Aprobación y Cierre (Jefe de Área) *"
                        value={jefeSignature}
                        onSave={(base64) => setJefeSignature(base64)}
                        onClear={() => setJefeSignature('')}
                      />

                      <div className="approval-actions" style={{ display: 'flex', gap: '10px', marginTop: '20px' }}>
                        <button
                          type="button"
                          className="btn btn-success"
                          style={{ flex: 1 }}
                          onClick={() => handleApproveVisit(selectedVisit.id)}
                          disabled={isApproving}
                        >
                          ✔ Aprobar y Cerrar Visita
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger"
                          style={{ flex: 1 }}
                          onClick={() => handleReturnVisit(selectedVisit.id)}
                          disabled={isApproving}
                        >
                          ✖ Devolver para Corregir
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Signature block for PDF printing */}
                <div className="print-signature-block">
                  <div className="sig-line">
                    {selectedVisit.firma_auxiliar ? (
                      <div className="print-sig-img" style={{ height: '50px', display: 'flex', justifyContent: 'center', alignItems: 'center', marginBottom: '5px' }}>
                        <img src={selectedVisit.firma_auxiliar} alt="Firma Auxiliar" style={{ maxHeight: '100%', maxWidth: '150px', objectFit: 'contain' }} />
                      </div>
                    ) : (
                      <div className="line"></div>
                    )}
                    <p>Firma Inspector / Auxiliar</p>
                  </div>
                  <div className="sig-line">
                    {selectedVisit.firma_jefe ? (
                      <div className="print-sig-img" style={{ height: '50px', display: 'flex', justifyContent: 'center', alignItems: 'center', marginBottom: '5px' }}>
                        <img src={selectedVisit.firma_jefe} alt="Firma Jefe" style={{ maxHeight: '100%', maxWidth: '150px', objectFit: 'contain' }} />
                      </div>
                    ) : (
                      <div className="line"></div>
                    )}
                    <p>Firma Jefe / Aprobador</p>
                  </div>
                </div>
              </div>

              {/* TAB 2: DETAILED CHECKLIST RESPONSES */}
              <div className={`tab-content-checklist ${modalTab === 'checklist' ? 'active-tab' : ''}`}>
                <div className="visit-responses-section">
                  <h4>📋 Checklist Respuestas de Evaluación</h4>
                  <div className="responses-grid">
                    {(() => {
                      const firstField = Array.isArray(selectedVisit.fields) && selectedVisit.fields[0];
                      if (firstField && (firstField.tipo === 'matrix' || firstField.tipo === 'simple_checklist')) {
                        const hasGlobalSubTabs = firstField.columnas && firstField.columnas.length > 0 && !firstField.columnas.some(c => String(c || '').toUpperCase().includes('SATISFACTORIO') || String(c || '').toUpperCase().includes('OBSERVACION') || c === 'NA' || c === 'N/A');

                        return (
                          <div className="matrix-results">
                            {firstField.secciones.map((sec, sIdx) => {
                              const secCols = sec.columnas && sec.columnas.length > 0 ? sec.columnas : (hasGlobalSubTabs ? firstField.columnas : null);

                              if (secCols && secCols.length > 0) {
                                return (
                                  <div key={sIdx} className="matrix-col-section" style={{ marginBottom: '18px', backgroundColor: '#fdf8f5', padding: '12px', borderRadius: '10px', border: '1px solid #E8DDD4' }}>
                                    <h5 style={{ color: '#1e293b', borderBottom: '2px solid #cbd5e1', paddingBottom: '6px', marginBottom: '10px', fontWeight: 'bold', fontSize: '0.9rem', display: 'flex', alignItems: 'center', gap: '6px', textTransform: 'uppercase' }}>
                                      <span>📁</span> {sec.nombre}
                                    </h5>
                                    {secCols.map(col => (
                                      <div key={col} style={{ marginBottom: '12px' }}>
                                        <h6 style={{ color: '#6B3A2A', fontWeight: 'bold', fontSize: '0.85rem', marginBottom: '6px' }}>📍 Sub-área: {col}</h6>
                                        <div className="responses-grid" style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                          {sec.filas.filter(fila => {
                                            const fUp = String(fila || '').trim().toUpperCase();
                                            return fUp !== 'ASPECTO' && fUp !== 'ASPECTOS' && fUp !== '';
                                          }).map((fila, fIdx) => {
                                            let base = fila;
                                            if (firstField.secciones.length > 1) base = `${fila}__sec_${sIdx}`;
                                            const answer = selectedVisit.data[`${base}__${col}`] || selectedVisit.data[`${fila}__${col}`];
                                            const obs = selectedVisit.data[`${base}__${col}__obs`] || selectedVisit.data[`${base}__${col}_obs`] || selectedVisit.data[`${fila}__${col}__obs`] || selectedVisit.data[`${fila}__${col}_obs`];
                                            let colorClass = 'text-muted';
                                            let emoji = '⚪';
                                            if (answer === 'SI') { colorClass = 'green-text'; emoji = '🟢'; }
                                            else if (answer === 'NO') { colorClass = 'red-text'; emoji = '❌'; }
                                            else if (answer === 'NA') { colorClass = 'text-muted'; emoji = '🔘'; }
                                            
                                            return (
                                              <div key={`${sIdx}-${fIdx}`} className="response-row" style={{ display: 'flex', flexDirection: 'column', gap: '2px', paddingBottom: '6px', borderBottom: '1px solid #e2e8f0' }}>
                                                <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', alignItems: 'center' }}>
                                                  <span className="response-label" style={{ fontWeight: '500', color: '#334155' }}>{fila}</span>
                                                  <span className={`response-value ${colorClass}`} style={{ fontWeight: '700' }}>
                                                    {emoji} {answer || 'Sin responder'}
                                                  </span>
                                                </div>
                                                {obs && (
                                                  <span style={{ fontSize: '0.78rem', color: '#64748b', fontStyle: 'italic', paddingLeft: '8px', backgroundColor: '#ffffff', padding: '4px 8px', borderRadius: '4px', borderLeft: '3px solid #6B3A2A', marginTop: '2px' }}>
                                                    💬 {obs}
                                                  </span>
                                                )}
                                              </div>
                                            );
                                          })}
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                );
                              } else {
                                // NO COLUMNS (Standard)
                                return (
                                  <div key={sIdx} className="matrix-col-section" style={{ marginBottom: '18px', backgroundColor: '#f8fafc', padding: '12px', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                                    <h5 style={{ color: '#1e293b', borderBottom: '2px solid #cbd5e1', paddingBottom: '6px', marginBottom: '10px', fontWeight: 'bold', fontSize: '0.9rem', display: 'flex', alignItems: 'center', gap: '6px', textTransform: 'uppercase' }}>
                                      <span>📁</span> {sec.nombre}
                                    </h5>
                                    <div className="responses-grid" style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                      {sec.filas.filter(fila => {
                                        const fUp = String(fila || '').trim().toUpperCase();
                                        return fUp !== 'ASPECTO' && fUp !== 'ASPECTOS' && fUp !== '';
                                      }).map((fila, fIdx) => {
                                        let base = fila;
                                        if (firstField.secciones.length > 1) base = `${fila}__sec_${sIdx}`;
                                        let defaultColKey = base;
                                        if (firstField.tipo === 'matrix' && firstField.columnas && firstField.columnas[0]) {
                                          defaultColKey = `${base}__${firstField.columnas[0]}`;
                                        }
                                        const fallbackColKey = (firstField.tipo === 'matrix' && firstField.columnas && firstField.columnas[0]) ? `${fila}__${firstField.columnas[0]}` : fila;
                                        
                                        const answer = selectedVisit.data[defaultColKey] || selectedVisit.data[base] || selectedVisit.data[fallbackColKey] || selectedVisit.data[fila] || selectedVisit.data[`${fila}__SATISFACTORIO`];
                                        const obs = selectedVisit.data[`${defaultColKey}__obs`] || selectedVisit.data[`${base}__obs`] || selectedVisit.data[`${base}_obs`] || selectedVisit.data[`${fallbackColKey}__obs`] || selectedVisit.data[`${fila}__obs`] || selectedVisit.data[`${fila}_obs`];
                                        let colorClass = 'text-muted';
                                        let emoji = '⚪';
                                        if (answer === 'SI') { colorClass = 'green-text'; emoji = '🟢'; }
                                        else if (answer === 'NO') { colorClass = 'red-text'; emoji = '❌'; }
                                        else if (answer === 'NA') { colorClass = 'text-muted'; emoji = '🔘'; }

                                        return (
                                          <div key={fIdx} className="response-row" style={{ display: 'flex', flexDirection: 'column', gap: '2px', paddingBottom: '6px', borderBottom: '1px solid #e2e8f0' }}>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', alignItems: 'center' }}>
                                              <span className="response-label" style={{ fontWeight: '500', color: '#334155' }}>{fila}</span>
                                              <span className={`response-value ${colorClass}`} style={{ fontWeight: '700' }}>
                                                {emoji} {answer || 'Sin responder'}
                                              </span>
                                            </div>
                                            {obs && (
                                              <span style={{ fontSize: '0.78rem', color: '#64748b', fontStyle: 'italic', paddingLeft: '8px', backgroundColor: '#ffffff', padding: '4px 8px', borderRadius: '4px', borderLeft: '3px solid #6B3A2A', marginTop: '2px' }}>
                                                💬 {obs}
                                              </span>
                                            )}
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </div>
                                );
                              }
                            })}
                          </div>
                        );
                      } else {
                        return (
                          <div className="responses-grid">
                            {Array.isArray(selectedVisit.fields) && selectedVisit.fields.map((f, idx) => {
                              const answer = selectedVisit.data[f.nombre];
                              let displayAnswer = String(answer !== undefined && answer !== null ? answer : 'No responde');
                              if (f.tipo === 'checkbox') {
                                displayAnswer = answer ? '🟢 CUMPLE / SÍ' : '❌ NO CUMPLE / NO';
                              }

                              return (
                                <div key={idx} className="response-row">
                                  <span className="response-label">{f.label}:</span>
                                  <span className={`response-value ${f.tipo === 'checkbox' ? (answer ? 'green-text' : 'red-text') : ''}`}>
                                    {displayAnswer}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        );
                      }
                    })()}
                  </div>
                </div>
              </div>

              {/* TAB 3: EVIDENCES */}
              <div className={`tab-content-evidence ${modalTab === 'evidence' ? 'active-tab' : ''}`}>
                {selectedVisit.evidencias && selectedVisit.evidencias.length > 0 ? (
                  <div className="visit-evidence-section">
                    <h4>📸 Evidencias Registradas</h4>

                    {selectedVisit.evidencias.some(e => e.etiqueta === 'antes' || e.etiqueta === 'despues') && (
                      <div className="antes-despues-grid">
                        <div className="evidence-preview-card">
                          <span className="evidence-badge red-badge">FOTO DEL ANTES</span>
                          {selectedVisit.evidencias.filter(e => e.etiqueta === 'antes').map((e, idx) => (
                            <div key={idx} className="img-container">
                              <img src={e.ruta_archivo} alt="Antes" className="img-evidence" />
                            </div>
                          ))}
                          {selectedVisit.evidencias.filter(e => e.etiqueta === 'antes').length === 0 && (
                            <div className="no-img-placeholder">Sin foto registrada del antes.</div>
                          )}
                        </div>

                        <div className="evidence-preview-card">
                          <span className="evidence-badge green-badge">FOTO DEL DESPUÉS</span>
                          {selectedVisit.evidencias.filter(e => e.etiqueta === 'despues').map((e, idx) => (
                            <div key={idx} className="img-container">
                              <img src={e.ruta_archivo} alt="Después" className="img-evidence" />
                            </div>
                          ))}
                          {selectedVisit.evidencias.filter(e => e.etiqueta === 'despues').length === 0 && (
                            <div className="no-img-placeholder">Sin foto registrada del después.</div>
                          )}
                        </div>
                      </div>
                    )}

                    {selectedVisit.evidencias.some(e => e.etiqueta === 'soporte') && (
                      <div className="soporte-docs-container">
                        <h5>Otros Documentos Adjuntos:</h5>
                        {selectedVisit.evidencias.filter(e => e.etiqueta === 'soporte').map((e) => (
                          <div key={e.id} className="soporte-doc-item">
                            <span>📄 {e.nombre_archivo}</span>
                            <a href={e.ruta_archivo} target="_blank" rel="noreferrer" className="no-print">
                              Descargar / Ver 📥
                            </a>
                          </div>
                        ))}
                      </div>
                    )}

                    {selectedVisit.evidencias.some(e => e.etiqueta !== 'antes' && e.etiqueta !== 'despues' && e.etiqueta !== 'soporte') && (
                      <div className="otras-evidencias-container" style={{ marginTop: '20px' }}>
                        <h5 style={{ borderBottom: '2px solid #E2E8F0', paddingBottom: '8px', marginBottom: '12px', color: '#334155' }}>Otras Evidencias Fotográficas:</h5>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '15px' }}>
                          {selectedVisit.evidencias.filter(e => e.etiqueta !== 'antes' && e.etiqueta !== 'despues' && e.etiqueta !== 'soporte').map((e, idx) => (
                            <div key={e.id || idx} className="evidence-preview-card" style={{ flex: '1 1 200px', maxWidth: '250px', display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '10px' }}>
                              <span className="evidence-badge" style={{ backgroundColor: '#E2E8F0', color: '#475569', marginBottom: '10px', width: '100%', textAlign: 'center', boxSizing: 'border-box', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', padding: '4px 8px' }} title={e.etiqueta || e.nombre_archivo}>
                                {(e.etiqueta || e.nombre_archivo || 'Evidencia').toUpperCase()}
                              </span>
                              <div className="img-container" style={{ width: '100%', display: 'flex', justifyContent: 'center', backgroundColor: '#F8FAFC', borderRadius: '8px', padding: '4px' }}>
                                <img src={e.ruta_archivo} alt={e.etiqueta} className="img-evidence" style={{ maxWidth: '100%', height: '140px', objectFit: 'contain' }} />
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="visit-evidence-section">
                    <h4>📸 Evidencias Registradas</h4>
                    <p className="text-muted italic" style={{ padding: '15px 0', fontSize: '0.85rem' }}>No se registraron evidencias fotográficas ni documentos de soporte para esta visita.</p>
                  </div>
                )}
              </div>

            </div>
          </div>
        </div>
      )}

      <style jsx>{`
        .visitas-page-container {
          display: flex;
          flex-direction: column;
          gap: 16px;
        }

        .tabs-header {
          display: flex;
          gap: var(--spacing-sm);
          border-bottom: 2px solid var(--color-border-light);
          padding-bottom: 2px;
        }

        .tab-btn {
          background: none;
          border: none;
          padding: 10px 18px;
          font-size: 0.86rem;
          font-weight: 700;
          color: var(--color-text-secondary);
          border-bottom: 3px solid transparent;
          cursor: pointer;
          transition: all var(--transition-fast);
          white-space: nowrap;
        }

        .tab-btn:hover { color: var(--color-primary); }
        .tab-btn.active { color: var(--color-primary); border-bottom-color: var(--color-primary); }

        .visitas-section-banner {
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

        .visitas-section-banner-text {
          display: flex;
          flex-direction: column;
          gap: 3px;
          min-width: 0;
          flex: 1;
        }

        .visitas-section-title-row {
          display: flex;
          align-items: center;
          gap: 10px;
          flex-wrap: wrap;
        }

        .visitas-section-title {
          margin: 0;
          font-size: 1.25rem;
          font-weight: 800;
          color: #2C1810;
          font-family: var(--font-display);
        }

        .visitas-section-count-pill {
          display: inline-flex;
          align-items: center;
          padding: 3px 11px;
          border-radius: 999px;
          background: #F3E6D8;
          color: #6B3A2A;
          border: 1px solid #E2CEBA;
          font-size: 0.74rem;
          font-weight: 800;
          letter-spacing: 0.2px;
        }

        .visitas-section-subtitle {
          margin: 0;
          font-size: 0.84rem;
          color: #6B5B52;
          line-height: 1.4;
        }

        .visitas-excel-export-btn {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          padding: 9px 16px;
          border-radius: 10px;
          background: #6B3A2A;
          color: #FDF8F3;
          font-size: 0.82rem;
          font-weight: 700;
          text-decoration: none;
          border: 1px solid #4A2518;
          box-shadow: 0 2px 8px rgba(61, 31, 20, 0.16);
          transition: all 0.18s ease;
          white-space: nowrap;
        }

        .visitas-excel-export-btn:hover {
          background: #3D1F14;
          transform: translateY(-1px);
        }

        .visitas-filter-zone {
          display: flex;
          flex-direction: column;
          gap: 12px;
          padding: 16px 20px;
          background: #FAF5EF;
          border-bottom: 1px solid #E8DDD4;
        }

        .visitas-filter-top-row {
          display: flex;
          align-items: center;
          gap: 12px;
          flex-wrap: wrap;
        }

        .visitas-search-box {
          position: relative;
          flex: 1 1 260px;
          min-width: 220px;
        }

        .visitas-search-icon {
          position: absolute;
          left: 12px;
          top: 50%;
          transform: translateY(-50%);
          font-size: 0.88rem;
          pointer-events: none;
          opacity: 0.7;
        }

        .visitas-search-input {
          width: 100%;
          padding: 9px 12px 9px 36px !important;
          font-size: 0.84rem !important;
          background: #FFFFFF !important;
          border: 1px solid #DFD0C3 !important;
          border-radius: 10px !important;
        }

        .visitas-date-filters {
          display: flex;
          align-items: center;
          gap: 10px;
          flex-wrap: wrap;
        }

        .visitas-date-field {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          background: #FFFFFF;
          border: 1px solid #DFD0C3;
          border-radius: 10px;
          padding: 4px 10px;
        }

        .visitas-date-field label {
          font-size: 0.72rem;
          font-weight: 700;
          color: #6B5B52;
          text-transform: uppercase;
          letter-spacing: 0.4px;
        }

        .visitas-date-input {
          border: none !important;
          background: transparent !important;
          padding: 4px 2px !important;
          font-size: 0.82rem !important;
          color: #2C1810 !important;
          outline: none !important;
          box-shadow: none !important;
        }

        .visitas-clear-filters-btn {
          padding: 8px 13px;
          border-radius: 9px;
          border: 1px solid #D9C3B0;
          background: #F3E6D8;
          color: #5C3020;
          font-size: 0.78rem;
          font-weight: 700;
          cursor: pointer;
          transition: background 0.15s ease;
        }

        .visitas-clear-filters-btn:hover {
          background: #EAD6C0;
        }

        .visitas-area-chips-row {
          display: flex;
          align-items: center;
          gap: 6px;
          flex-wrap: wrap;
        }

        .visitas-filter-label {
          font-size: 0.72rem;
          font-weight: 800;
          color: #6B5B52;
          text-transform: uppercase;
          letter-spacing: 0.5px;
          margin-right: 4px;
        }

        .visitas-table {
          width: 100%;
          border-collapse: collapse;
          text-align: left;
          font-size: 0.84rem;
        }

        .visitas-table th, .visitas-table td {
          padding: 13px 16px;
          border-bottom: 1px solid #EFE6DD;
          vertical-align: middle;
        }

        .visitas-table tbody tr:hover {
          background-color: #FDF9F5;
        }

        .visitas-table th {
          background-color: #F5EDE4;
          color: #4A2518;
          font-weight: 700;
          font-size: 0.76rem;
          text-transform: uppercase;
          letter-spacing: 0.4px;
        }

        .table-responsive { overflow-x: auto; }
        .px-0 { padding-left: 0 !important; padding-right: 0 !important; }
        .py-0 { padding-top: 0 !important; padding-bottom: 0 !important; }
        .font-semibold { font-weight: 600; }

        .area-color-tag {
          border-left: 4px solid #6B3A2A;
          padding-left: 8px;
          font-weight: 600;
          color: #3D1F14;
        }

        .status-pill {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          padding: 4px 10px;
          border-radius: var(--radius-full);
          font-size: 0.72rem;
          font-weight: 700;
          white-space: nowrap;
        }

        .status-pill.pendiente { background-color: #FEF3C7; color: #92400E; border: 1px solid #FDE68A; }
        .status-pill.en_progreso { background-color: #FDE68A; color: #78350F; border: 1px solid #FCD34D; }
        .status-pill.finalizada { background-color: #F5EDE4; color: #6B3A2A; border: 1px solid #DECDBB; }
        .status-pill.devuelta { background-color: #FEE2E2; color: #991B1B; border: 1px solid #FECACA; }
        .status-pill.completada { background-color: #DCFCE7; color: #166534; border: 1px solid #BBF7D0; }
        .status-pill.cerrada { background-color: #E7E5E4; color: #44403C; border: 1px solid #D6D3D1; }

        .visita-action-btn {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 4px;
          padding: 6px 11px;
          border-radius: 8px;
          font-size: 0.76rem;
          font-weight: 700;
          cursor: pointer;
          text-decoration: none;
          transition: all 0.16s ease;
          white-space: nowrap;
          border: 1px solid transparent;
        }

        .visita-action-btn.primary {
          background: #6B3A2A;
          color: #FDF8F3;
          border-color: #542C1F;
        }
        .visita-action-btn.primary:hover {
          background: #3D1F14;
        }

        .visita-action-btn.secondary {
          background: #FAF5EF;
          color: #4A2518;
          border-color: #DECDBB;
        }
        .visita-action-btn.secondary:hover {
          background: #EFE4D8;
        }

        .visita-action-btn.warning {
          background: #FEF3C7;
          color: #92400E;
          border-color: #FCD34D;
        }
        .visita-action-btn.warning:hover {
          background: #FDE68A;
        }

        .visita-action-btn.excel {
          background: #F0FDF4;
          color: #166534;
          border-color: #BBF7D0;
        }
        .visita-action-btn.excel:hover {
          background: #DCFCE7;
        }

        .visita-action-btn.danger-icon {
          background: #FEF2F2;
          color: #991B1B;
          border-color: #FECACA;
          padding: 6px 8px;
        }
        .visita-action-btn.danger-icon:hover {
          background: #FEE2E2;
        }

        .visitas-pagination-bar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 12px;
          padding: 14px 20px;
          background: #FDF8F3;
          border-top: 1px solid #E8DDD4;
        }

        .visitas-pagination-info {
          font-size: 0.8rem;
          color: #6B5B52;
        }

        .visitas-pagination-controls {
          display: flex;
          align-items: center;
          gap: 10px;
        }

        .visitas-page-btn {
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

        .visitas-page-btn:hover:not(:disabled) {
          background: #6B3A2A;
          color: #FDF8F3;
          border-color: #6B3A2A;
        }

        .visitas-page-btn:disabled {
          opacity: 0.45;
          cursor: not-allowed;
        }

        .visitas-page-indicator {
          font-size: 0.8rem;
          color: #4A2518;
        }

        .mobile-only-cards {
          display: none;
        }

        .visita-form {
          display: flex;
          flex-direction: column;
          gap: var(--spacing-md);
        }

        .dynamic-template-section,
        .additional-form-block {
          border: 1px solid var(--color-border-light);
        }

        .dynamic-template-section h4,
        .additional-form-block h4 {
          color: var(--color-primary-dark);
          font-size: 0.95rem;
          font-weight: 700;
        }

        .checkbox-field-group {
          display: flex;
          align-items: center;
          gap: var(--spacing-sm);
        }

        .checkbox-field-label {
          font-size: 0.85rem;
          color: var(--color-text-primary);
        }

        .req-star { color: var(--color-error); }

        .evidencias-upload-section {
          margin-top: var(--spacing-md);
          border-top: 1.5px solid var(--color-border-light);
          padding-top: var(--spacing-md);
        }

        .evidencias-upload-section h5 {
          color: var(--color-primary-dark);
          font-size: 0.85rem;
          font-weight: 700;
          margin-bottom: var(--spacing-sm);
        }

        .upload-fields-grid {
          display: grid;
          grid-template-columns: 1fr;
          gap: var(--spacing-sm);
        }

        @media (min-width: 768px) {
          .upload-fields-grid {
            grid-template-columns: repeat(3, 1fr);
          }
        }

        .upload-card {
          background-color: var(--color-bg-primary);
          padding: var(--spacing-sm);
          border-radius: var(--radius-md);
          border: 1px solid var(--color-border-light);
        }

        .real-upload-control {
          display: flex;
          flex-direction: column;
          gap: 6px;
        }

        .upload-success-badge {
          font-size: 0.7rem;
          color: #166534;
          font-weight: 600;
          background-color: #DCFCE7;
          padding: 4px 8px;
          border-radius: var(--radius-sm);
          text-align: center;
        }

        .upload-success-badge a {
          text-decoration: underline;
        }

        /* Modal styling */
        .modal-backdrop {
          position: fixed;
          inset: 0;
          background-color: rgba(44, 24, 16, 0.45);
          backdrop-filter: blur(10px);
          -webkit-backdrop-filter: blur(10px);
          z-index: 100;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: var(--spacing-md);
          overflow-y: auto;
        }

        .tab-content-general:not(.active-tab),
        .tab-content-checklist:not(.active-tab),
        .tab-content-evidence:not(.active-tab) {
          display: none !important;
        }

        .modal-content {
          width: 100%;
          max-width: 700px;
          max-height: 90vh;
          background-color: var(--color-bg-card);
          border-radius: var(--radius-xl);
          box-shadow: var(--shadow-xl);
          display: flex;
          flex-direction: column;
        }

        .modal-scrollable-body {
          overflow-y: auto;
          flex: 1;
          display: flex;
          flex-direction: column;
          gap: var(--spacing-lg);
        }

        .modal-close-btn {
          background: none;
          border: none;
          font-size: 1.75rem;
          cursor: pointer;
          color: var(--color-text-muted);
        }

        .modal-header-actions {
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: var(--spacing-md);
        }

        .visit-meta-grid {
          display: grid;
          grid-template-columns: repeat(2, 1fr);
          gap: var(--spacing-sm);
          font-size: 0.8rem;
          background-color: var(--color-bg-secondary);
          padding: var(--spacing-md);
          border-radius: var(--radius-md);
        }

        .visit-responses-section h4,
        .visit-obs-section h4,
        .visit-evidence-section h4,
        .jefe-approval-panel h4 {
          font-size: 0.9rem;
          color: var(--color-primary-dark);
          margin-bottom: var(--spacing-sm);
          font-weight: 700;
          border-bottom: 1.5px solid var(--color-border-light);
          padding-bottom: 4px;
        }

        .responses-grid {
          display: flex;
          flex-direction: column;
          gap: var(--spacing-xs);
        }

        .response-row {
          display: flex;
          justify-content: space-between;
          font-size: 0.8rem;
          padding: var(--spacing-xs) 0;
          border-bottom: 1px dashed var(--color-border-light);
        }

        .response-row:last-child { border-bottom: none; }
        .response-label { font-weight: 600; color: var(--color-text-secondary); }
        .response-value.green-text { color: #166534; font-weight: 700; }
        .response-value.red-text { color: #991B1B; font-weight: 700; }

        .obs-content {
          font-size: 0.8rem;
          font-style: italic;
          color: var(--color-text-primary);
          background-color: var(--color-bg-primary);
          padding: var(--spacing-sm);
          border-radius: var(--radius-sm);
          border-left: 3px solid var(--color-primary-light);
        }

        .antes-despues-grid {
          display: grid;
          grid-template-columns: 1fr;
          gap: var(--spacing-md);
        }

        @media (min-width: 600px) {
          .antes-despues-grid {
            grid-template-columns: 1fr 1fr;
          }
        }

        .evidence-preview-card {
          border: 1px solid var(--color-border-light);
          border-radius: var(--radius-md);
          padding: var(--spacing-sm);
          background-color: var(--color-bg-primary);
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 6px;
        }

        .evidence-badge {
          font-size: 0.65rem;
          font-weight: 700;
          color: white;
          padding: 2px 8px;
          border-radius: var(--radius-sm);
        }

        .red-badge { background-color: var(--color-error); }
        .green-badge { background-color: var(--color-success); }

        .img-container {
          width: 100%;
          height: 180px;
          border-radius: var(--radius-sm);
          overflow: hidden;
          border: 1px solid var(--color-border-light);
        }

        .img-evidence {
          width: 100%;
          height: 100%;
          object-fit: cover;
        }

        .no-img-placeholder {
          font-size: 0.75rem;
          color: var(--color-text-muted);
          height: 180px;
          display: flex;
          align-items: center;
          justify-content: center;
        }

        .soporte-docs-container {
          margin-top: var(--spacing-md);
          border-top: 1px solid var(--color-border-light);
          padding-top: var(--spacing-sm);
        }

        .soporte-docs-container h5 {
          font-size: 0.8rem;
          color: var(--color-text-secondary);
          margin-bottom: 6px;
        }

        .soporte-doc-item {
          display: flex;
          justify-content: space-between;
          font-size: 0.75rem;
          background-color: var(--color-bg-secondary);
          padding: 6px 12px;
          border-radius: var(--radius-sm);
          margin-bottom: 4px;
        }

        .soporte-doc-item a {
          color: var(--color-primary);
          font-weight: 600;
          text-decoration: underline;
        }

        /* Signatures list view */
        .signatures-view-grid {
          display: grid;
          grid-template-columns: 1fr;
          gap: var(--spacing-md);
          margin-top: var(--spacing-md);
        }

        @media (min-width: 600px) {
          .signatures-view-grid {
            grid-template-columns: 1fr 1fr;
          }
        }

        .signature-view-card {
          border: 1px dashed var(--color-border);
          border-radius: var(--radius-md);
          padding: var(--spacing-sm);
          background-color: var(--color-bg-primary);
          text-align: center;
        }

        .signature-view-card h5 {
          font-size: 0.8rem;
          color: var(--color-text-secondary);
          margin-bottom: 6px;
          font-weight: 600;
        }

        .sig-img-container {
          width: 100%;
          height: 80px;
          background-color: white;
          border: 1px solid var(--color-border-light);
          border-radius: var(--radius-sm);
          overflow: hidden;
        }

        .sig-img-container img {
          width: 100%;
          height: 100%;
          object-fit: contain;
        }

        .action-buttons-group {
          display: flex;
          gap: var(--spacing-xs);
        }

        .execution-header {
          border-left: 5px solid #6B3A2A;
          display: flex;
          justify-content: space-between;
          align-items: center;
        }

        .exec-title h3 {
          margin-bottom: 2px;
        }

        .exec-title p {
          font-size: 0.75rem;
          color: var(--color-text-muted);
        }

        .print-only-header { display: none; }
        .print-signature-block { display: none; }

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

        /* PRINT STYLES */
        @media print {
          body * {
            visibility: hidden;
          }
          
          .no-print, .no-print * {
            display: none !important;
            visibility: hidden !important;
          }

          .printable-modal, .printable-modal * {
            visibility: visible;
          }

          .printable-modal {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
            height: auto;
            max-height: none;
            box-shadow: none;
            border: none;
            background: white;
            padding: 0;
            margin: 0;
          }

          .modal-scrollable-body {
            overflow: visible;
            max-height: none;
          }

          .print-only-header {
            display: block;
            text-align: center;
            margin-bottom: 20px;
          }

          .print-only-header h2 {
            font-family: var(--font-display);
            color: #4A2518;
          }

          .print-divider {
            border: 0;
            border-top: 2px solid #6B3A2A;
            margin-top: 8px;
          }

          .visit-meta-grid {
            grid-template-columns: repeat(2, 1fr);
            background-color: #F5EDE4 !important;
            border: 1px solid #E8DDD4;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
            margin-bottom: 20px;
          }

          .response-row {
            page-break-inside: avoid;
          }

          .antes-despues-grid {
            grid-template-columns: 1fr 1fr;
            page-break-inside: avoid;
          }

          .img-container {
            height: 250px;
          }

          .print-signature-block {
            display: flex;
            justify-content: space-around;
            margin-top: 50px;
            page-break-inside: avoid;
          }

          .sig-line {
            text-align: center;
            width: 200px;
          }

          .sig-line .line {
            border-bottom: 1px solid #2C1810;
            height: 40px;
            margin-bottom: 8px;
          }

          .sig-line p {
            font-size: 0.8rem;
            font-weight: 600;
          }
        }

        /* Mobile responsive overrides for visitas */
        @media (max-width: 767px) {
          .tabs-header {
            overflow-x: auto;
            -webkit-overflow-scrolling: touch;
            scrollbar-width: none;
            -ms-overflow-style: none;
          }

          .tabs-header::-webkit-scrollbar {
            display: none;
          }

          .tab-btn {
            padding: 8px 10px;
            font-size: 0.72rem;
          }

          .visitas-table {
            font-size: 0.72rem;
            min-width: 600px;
          }

          .visitas-table th,
          .visitas-table td {
            padding: 8px;
          }

          .table-responsive {
            overflow-x: auto;
            -webkit-overflow-scrolling: touch;
          }

          .modal-backdrop {
            align-items: flex-start;
            padding: var(--spacing-xs);
          }

          .modal-content {
            max-width: 100% !important;
            margin: 10px 0;
            max-height: 95vh;
            display: flex;
            flex-direction: column;
          }

          .modal-scrollable-body {
            flex: 1;
            padding: var(--spacing-md);
            gap: var(--spacing-md);
          }

          .visit-meta-grid {
            grid-template-columns: 1fr;
            font-size: 0.75rem;
          }

          .upload-fields-grid {
            grid-template-columns: 1fr;
          }

          .antes-despues-grid {
            grid-template-columns: 1fr;
          }

          .response-row {
            flex-direction: column;
            gap: 2px;
          }

          .visita-form {
            gap: var(--spacing-sm);
          }

          .form-row-split {
            grid-template-columns: 1fr;
          }

          .status-pill {
            font-size: 0.62rem;
            padding: 1px 6px;
          }

          .desktop-only-table {
            display: none !important;
          }

          .mobile-only-cards {
            display: flex !important;
          }

          .visitas-section-banner {
            padding: 13px 15px;
          }

          .visitas-section-title {
            font-size: 1.08rem;
          }

          .visitas-excel-export-btn {
            width: 100%;
            justify-content: center;
          }

          .visitas-section-banner-actions {
            width: 100%;
          }

          .visitas-filter-zone {
            padding: 13px 14px;
          }

          .visitas-date-filters {
            width: 100%;
          }

          .visitas-date-field {
            flex: 1 1 135px;
          }

          .visitas-pagination-bar {
            flex-direction: column;
            align-items: stretch;
            text-align: center;
            padding: 12px 14px;
          }

          .visitas-pagination-controls {
            justify-content: space-between;
          }
          
          .desktop-only-inline {
            display: none !important;
          }

          .mobile-only-inline {
            display: inline !important;
          }

          .visitas-cards-grid {
            padding: 10px !important;
          }

          .visita-pending-card {
            padding: 12px !important;
          }

          .pending-card-content-row {
            flex-direction: column !important;
          }

          .pending-card-tech-row {
            flex-direction: row !important;
            gap: 10px !important;
          }

          .pending-card-actions {
            flex-direction: row !important;
            justify-content: stretch !important;
          }

          .pending-card-actions button {
            flex: 1 !important;
            text-align: center !important;
            padding: 10px 8px !important;
            font-size: 0.78rem !important;
          }
        }

        .desktop-only-inline {
          display: inline;
        }

        .mobile-only-inline {
          display: none;
        }

        .desktop-only-table {
          display: block;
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

