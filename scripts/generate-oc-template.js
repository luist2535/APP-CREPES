const path = require('path');
const fs = require('fs');
const { buildOrdenCompraWorkbook } = require('../src/lib/ocExcelGenerator');

async function main() {
  const wb = await buildOrdenCompraWorkbook({
    codigo_formato: 'CP-F-CWB-01',
    fecha_formato: '07-Dic-23',
    version_formato: '01',
    moneda: 'Pesos',
    items: [],
  });

  const tplDir = path.join(process.cwd(), 'public', 'templates');
  fs.mkdirSync(tplDir, { recursive: true });
  const tplPath = path.join(tplDir, 'CP-F-CWB-01.xlsx');
  await wb.xlsx.writeFile(tplPath);

  const origDir = path.join(process.cwd(), 'formatos_originales');
  fs.mkdirSync(origDir, { recursive: true });
  const origPath = path.join(origDir, 'CP-F-CWB-01 Orden de Compra.xlsx');
  await wb.xlsx.writeFile(origPath);

  console.log('Generated:', tplPath, fs.statSync(tplPath).size, 'bytes');
  console.log('Generated:', origPath, fs.statSync(origPath).size, 'bytes');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
