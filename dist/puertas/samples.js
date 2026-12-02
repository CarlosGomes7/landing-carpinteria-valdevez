import { serializeConfig } from './state.js';

// Fotografías de referencia ya generadas para estas configuraciones exactas.
// La región de la hoja está en píxeles sobre el WebP original de 896 × 1200.
export const PHOTO_SAMPLES = {
  V30: { config: 'm=V30', room: 'entrada', src: '/puertas/muestras/v30-espiga.webp?marca=1', leaf: [225, 102, 446, 978] },
  V46: { config: 'm=V46&p=relieve&g=esmerilado&hd=pomo&hc=acero&mi=1', room: 'entrada', src: '/puertas/muestras/v46-caoba.webp?marca=1', leaf: [238, 103, 420, 974] },
};

export function matchingSample(cfg) {
  const sample = PHOTO_SAMPLES[cfg.model];
  if (!sample) return null;
  const params = new URLSearchParams(serializeConfig(cfg));
  // Estos campos de la ficha y el color de pared del plano no modifican la hoja.
  for (const key of ['c', 'u', 'pa']) params.delete(key);
  return params.toString() === sample.config ? sample : null;
}
