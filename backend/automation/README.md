# Scripts de Automatización de Excel

Esta carpeta pertenece exclusivamente al flujo de **Backend / Datos**.

Aquí se colocan los scripts (Python, Node, PowerShell, etc.) que actualizan los archivos Excel fuente (`CONVERSIONES META 4 - V2.xlsx`, `IQ PUCP - LEADS Programa activos 2026.xlsx`, `FOR - Histórico de resultado.xlsx`, `Productos con temáticas.xlsx`).

- El servidor `backend/server/index.js` vigila en tiempo real (`chokidar`) la carpeta configurada en `backend/config/sources.config.json`.
- Cada vez que un script de esta carpeta guarde un `.xlsx`, el dashboard recalcula el ETL y actualiza el navegador automáticamente vía SSE (`/api/events`) sin tocar nada en `frontend/`.
