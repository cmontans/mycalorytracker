# MyCaloryTracker (PWA)

Aplicación web progresiva (PWA) alojada en **https://mycalorytracker.vercel.app/** para registrar comidas (por foto con IA o manualmente), peso corporal, sincronización persistente en la nube y analítica avanzada.

## Estructura

```
index.html
manifest.webmanifest
sw.js
icons/
  icon.svg
  icon-192.png
  icon-512.png
api/
  _lib.js
  analyze.js
  data.js
```

## Configuración en Vercel

### 1. Variables de entorno básicas
En **Vercel → Tu proyecto → Settings → Environment Variables**:
- `ANTHROPIC_API_KEY` = tu clave de `console.anthropic.com`
- `APP_PASSWORD` = tu contraseña personal de acceso
- `MODEL` *(opcional)* = modelo de Claude (por defecto `claude-haiku-5-5`)

### 2. Activar persistencia en la nube (Upstash Redis — gratis)
1. En el panel de tu proyecto en Vercel, abre la pestaña **Storage**.
2. Pulsa **Create Database → Upstash → Upstash for Redis** (plan gratuito).
3. Conéctala a tu proyecto `mycalorytracker` (Vercel añadirá automáticamente `UPSTASH_REDIS_REST_URL` y `UPSTASH_REDIS_REST_TOKEN` o `KV_REST_API_URL` y `KV_REST_API_TOKEN`).
4. Haz **Redeploy** (o `git push`).

La app funciona también **en modo local/offline** y sincroniza automáticamente tus datos locales con la nube en cuanto conectes Upstash Redis.

## Instalar como PWA

- **Android (Chrome):** abre `https://mycalorytracker.vercel.app/` y pulsa **Instalar** en el banner (o menú `⋮` → *Instalar aplicación*).
- **iPhone (Safari):** abre la URL → botón **Compartir** → **Añadir a pantalla de inicio**.

## Funcionalidades incluidas

- **Hoy:** selector de fecha, objetivos diarios de calorías/proteína, análisis de foto con Claude y entrada manual.
- **Peso:** registro de peso por fecha con notas, media móvil de 7 días y variación semanal/total.
- **Analítica:** selector de rango (`7d`, `14d`, `30d`, `90d`, `Todo`), ritmo semanal por regresión lineal (`kg/sem`), **TDEE estimado**, adherencia de calorías/proteína, racha de días, gráficas SVG (peso + media móvil + tendencia, calorías, proteína) y tabla de resumen semanal.
- **Ajustes y copias de seguridad:** edición de objetivos, sincronización manual y exportación/importación en JSON y CSV.
