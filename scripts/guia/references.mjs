// Referencias externas de la guía original (V01–V50) y galerías de terceros.
const PRO = 'https://prohandshandyman.com/solid-wood-interior-doors-installation-stain-finish-los-angeles/';
const TUCKER = 'https://www.tuckerdoor.com/products/interior-doors/wood/';
const RUAMA = 'https://www.woodenjoinery.co.nz/interior_timber_joinery.html';
const WW_CUSTOM = 'https://www.woodworkers.com.au/photo-gallery/door-galleries/internal-back-side-doors-gallery/custom-doors-gallery';
const CD_INT = 'https://completedoorsonline.com.au/collections/internal-doors';
const EPA = 'https://ve.epaenlinea.com/puertas-interior/puertas-solidas.html';
const WW_INT = 'https://www.woodworkers.com.au/timber-doors/internal-back-and-side-doors/woodworkers-doors';
const RC_HERR = 'https://realcraft.com/products/herringbone-pivot-door';
const WW_VERT = 'https://www.woodworkers.com.au/timber-doors/entrance-doors-and-pivots/contemporary-doors/vertical-plank';
const CD_ENT = 'https://completedoorsonline.com.au/collections/solid-timber-entrance';
const RC_TWO = 'https://realcraft.com/products/shaker-double-panel-front-door';
const WW_CONT = 'https://www.woodworkers.com.au/timber-doors/entrance-doors-and-pivots/contemporary-doors';
const FD_MOD = 'https://www.thefrontdoorco.com/modern-wood-door-gallery/';
const WW_ENTG = 'https://www.woodworkers.com.au/photo-gallery/door-galleries/entry-door-galleries/contemporary-doors-gallery/contemporary-single-door-entries-gallery';
const FD_SOLID = 'https://www.thefrontdoorco.com/solid-wood-door-gallery/';
const WW_HER = 'https://www.woodworkers.com.au/timber-doors/entrance-doors-and-pivots/heritage-doors';
const WW_PIV = 'https://www.woodworkers.com.au/photo-gallery/door-galleries/pivot-doors-gallery/contemporary-pivots-gallery/door-entries-gallery';

/** Enlace "Ver referencia" de cada modelo de la guía original, en orden V01…V50. */
const ORDER = [
  PRO, PRO, TUCKER, TUCKER, TUCKER, TUCKER,
  RUAMA, RUAMA, RUAMA, WW_CUSTOM, WW_CUSTOM, CD_INT,
  TUCKER, TUCKER, EPA, EPA, TUCKER, WW_CUSTOM,
  WW_INT, CD_INT, EPA, EPA, WW_CUSTOM, RC_HERR,
  WW_VERT, CD_ENT, RC_TWO, WW_CONT, WW_CONT, RC_HERR,
  FD_MOD, FD_MOD, WW_CONT, WW_ENTG, FD_SOLID, WW_HER,
  WW_HER, FD_SOLID, WW_ENTG, WW_PIV,
  PRO, CD_INT, TUCKER, WW_CUSTOM, RUAMA, WW_CUSTOM,
  PRO, CD_INT, WW_CUSTOM, TUCKER,
];
export const REFERENCES = Object.fromEntries(ORDER.map((url, i) => [`V${String(i + 1).padStart(2, '0')}`, url]));

export const GALLERIES = [
  ['ProHands · Proyecto residencial', PRO],
  ['Ruamahunga · Puertas instaladas', RUAMA],
  ['Tucker · Diseños de bastidor y panel', TUCKER],
  ['Woodworkers · Interior a medida', WW_CUSTOM],
  ['Woodworkers · Entradas contemporáneas', WW_ENTG],
  ['Woodworkers · Diseños de entrada', WW_CONT],
  ['The Front Door Company · Entradas', FD_SOLID],
  ['RealCraft · Espiga', RC_HERR],
  ['The Front Door Company · Modernas', FD_MOD],
  ['EPA Venezuela · Puertas sólidas', EPA],
  ['Woodworkers · Entradas pivotantes', WW_PIV],
  ['RealCraft · Dos paneles', RC_TWO],
  ['Woodworkers · Tablas verticales', WW_VERT],
  ['Complete Doors · Entrada de madera', CD_ENT],
  ['Complete Doors · Puertas interiores', CD_INT],
  ['Woodworkers · Estilos tradicionales', WW_HER],
  ['Woodworkers · Puertas interiores', WW_INT],
];
