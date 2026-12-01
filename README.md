# Dashboard Analítico Meta Ads & Ventas · Instituto para la Calidad PUCP

Proyecto organizado como **monorepo desacoplado** para que dos personas trabajen en paralelo sin conflictos en GitHub:

- **`frontend/`**: Interfaz visual en React 19 + Vite + Tailwind CSS + Recharts (Persona 1).
- **`backend/`**: Servidor Express, motor ETL en tiempo real (`chokidar` + SSE) y carpeta `backend/automation/` para los scripts que actualizan los archivos Excel (Persona 2).

---

## Estructura del Repositorio

```text
SystemDash/
├── frontend/                  # Persona 1: UI / Diseño / Gráficos
│   ├── src/
│   ├── index.html
│   ├── vite.config.js         # Proxy /api -> http://localhost:3080
│   └── package.json
├── backend/                   # Persona 2: API + ETL + Scripts de Excel
│   ├── server/
│   ├── data/                  # Archivos .xlsx incluidos para clonar y trabajar en local
│   ├── automation/            # Scripts que actualizan los .xlsx de backend/data/
│   ├── config/
│   │   ├── sources.config.json
│   │   └── sources.config.example.json
│   └── package.json
├── package.json               # Orquestador raíz (dev, build, start)
├── iniciar-dashboard.bat
└── .gitignore
```

---

## Cómo trabajar en equipo sin interferencias

1. **Instalación inicial (una sola vez):**
   ```bash
   npm install
   npm run install:all
   ```
2. **Persona 1 (Frontend / Diseño visual):**
   - Trabaja únicamente dentro de `frontend/` (rama sugerida: `feature/frontend-...`).
   - Para desarrollar en vivo con hot-reload en `http://localhost:5173`:
     ```bash
     npm --prefix backend start   # (en una terminal)
     npm --prefix frontend run dev # (en otra terminal)
     ```
   - O ambos a la vez desde la raíz: `npm run dev`.
3. **Persona 2 (Automatización de Excel / Backend):**
   - Trabaja únicamente dentro de `backend/` (`backend/automation/` para scripts, `backend/server/` para ETL/API; rama sugerida: `feature/backend-...`).
   - Cada vez que sus scripts actualicen los Excel en la carpeta configurada en `backend/config/sources.config.json`, el backend recarga el dataset automáticamente en tiempo real.
4. **Producción local (un solo puerto `3080`):**
   ```bash
   npm run build
   npm start
   ```
