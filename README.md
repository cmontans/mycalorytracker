# Contador de comidas por foto

Estructura (debe quedar así):

```
index.html
api/analyze.js
```

## Pasos para publicarla

1. **Clave de la API:** entra en console.anthropic.com, crea una cuenta, añade saldo y genera una API key. En la sección de límites de gasto, pon un tope mensual bajo (por ejemplo 5 o 10 dólares).
2. **Subir los archivos a GitHub:** crea un repositorio nuevo. Pulsa "Add file > Create new file", escribe el nombre `index.html` y pega el contenido. Repite con el nombre `api/analyze.js` (al escribir la barra se crea la carpeta).
3. **Vercel:** entra en vercel.com con tu cuenta de GitHub, pulsa "Add New > Project" e importa ese repositorio.
4. **Variables de entorno** (antes de pulsar Deploy, en "Environment Variables"):
   - `ANTHROPIC_API_KEY` = tu clave
   - `APP_PASSWORD` = una contraseña que te inventes
5. Pulsa **Deploy**. Vercel te dará una dirección tipo `tu-proyecto.vercel.app`.
6. Abre la dirección, haz una foto, pulsa Analizar e introduce tu contraseña la primera vez. Se queda guardada en ese dispositivo.

## Notas

- El modelo por defecto es `claude-haiku-5-5`. Para cambiarlo, añade la variable `MODEL` con otro nombre de modelo.
- El historial del día se guarda en el navegador de cada dispositivo.
- Nunca pegues la API key dentro de `index.html`.
