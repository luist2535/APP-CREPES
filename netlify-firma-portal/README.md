# Portal de Firma Remota (Netlify)

Mini-portal aislado para que personas externas a la red local firmen únicamente su Acta de Entrega.

## Despliegue rápido en Netlify

1. Instala dependencias dentro de esta carpeta:
   ```bash
   cd netlify-firma-portal
   npm install
   ```

2. Despliega esta carpeta `netlify-firma-portal` en Netlify (conectando a un repo, o con `npx netlify-cli deploy --prod`).

3. Configura la variable de entorno en Netlify (**Site configuration → Environment variables**):
   - `REMOTE_SIGN_SECRET`: una clave secreta larga (ej. generada con `openssl rand -hex 24`). Debe ser la **misma** que pongas en el `.env` de `APP-CREPES`.

4. En el `.env` de `APP-CREPES` agrega:
   ```env
   REMOTE_SIGN_PORTAL_URL=https://tu-sitio.netlify.app
   REMOTE_SIGN_SECRET=la-misma-clave-secreta
   ```

## Prueba local sin desplegar

En una terminal aparte:
```bash
cd netlify-firma-portal
npm install
npx netlify-cli dev --port 8888
```
Y en `.env` de `APP-CREPES`:
```env
REMOTE_SIGN_PORTAL_URL=http://localhost:8888
REMOTE_SIGN_SECRET=clave-de-prueba-local
```
