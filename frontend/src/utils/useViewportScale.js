import { useEffect, useState } from 'react';

function computeViewportScale() {
  if (typeof window === 'undefined') {
    return {
      scale: 1,
      tickFont: 10.5,
      smallFont: 9.5,
      legendFont: 11,
      yAxisWidth: 42,
      yAxisRightWidth: 34
    };
  }
  const w = window.innerWidth;
  const h = window.innerHeight;
  const rootPx = w >= 1024 ? Math.max(13.5, Math.min(36, Math.min(w * 0.0092, h * 0.0166))) : 15;
  const scale = rootPx / 15;
  return {
    scale,
    tickFont: Math.round(10.5 * scale),
    smallFont: Math.round(9.5 * scale),
    legendFont: Math.round(11 * scale),
    yAxisWidth: Math.round(42 * scale),
    yAxisRightWidth: Math.round(34 * scale)
  };
}

/**
 * Escala dinámica para ejes, leyendas y etiquetas SVG de Recharts según el tamaño real de pantalla
 * (laptop, monitor PC FullHD, 2K o pizarra interactiva 4K).
 */
export default function useViewportScale() {
  const [metrics, setMetrics] = useState(computeViewportScale);

  useEffect(() => {
    const onResize = () => setMetrics(computeViewportScale());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  return metrics;
}
