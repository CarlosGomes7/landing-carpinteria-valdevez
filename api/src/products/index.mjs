// Registro de productos con foto realista por IA. Para sumar cocinas, camas, etc.,
// crear server/products/<producto>.mjs con { id, scenes, parse, cacheKey, prompt } y agregarlo aquí.
import { puertas } from './puertas.mjs';

export const PRODUCTS = new Map([[puertas.id, puertas]]);
