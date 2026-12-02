// Cliente de OpenRouter para generación/edición de imágenes (modelos con salida de imagen).

const ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions';

export class ProviderError extends Error {}

/**
 * Pide una imagen al modelo a partir de un prompt y una o más imágenes de referencia (en orden).
 * @returns {Promise<{ image: string, model: string }>} image = data URL
 */
export async function generateImage({ apiKey, model, prompt, images = [], aspectRatio = '4:3', imageSize, siteUrl, fetchImpl = fetch, timeoutMs = 150_000 }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(ENDPOINT, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        ...(siteUrl ? { 'HTTP-Referer': siteUrl } : {}),
        'X-Title': 'Carpinteria Valdevez - Configurador',
      },
      body: JSON.stringify({
        model,
        modalities: ['image', 'text'],
        image_config: { aspect_ratio: aspectRatio, ...(imageSize ? { image_size: imageSize } : {}) },
        messages: [{
          role: 'user',
          content: [
            { type: 'text', text: prompt },
            ...images.map(url => ({ type: 'image_url', image_url: { url } })),
          ],
        }],
      }),
    });
    if (!res.ok) {
      const detail = (await res.text().catch(() => '')).slice(0, 300);
      throw new ProviderError(`OpenRouter respondió ${res.status}: ${detail}`);
    }
    const data = await res.json();
    const message = data.choices?.[0]?.message;
    const image = message?.images?.[0]?.image_url?.url;
    if (!image || !/^data:image\/(png|jpeg|webp);base64,/.test(image)) {
      throw new ProviderError(`El modelo no devolvió una imagen. ${String(message?.content || '').slice(0, 200)}`);
    }
    return { image, model: data.model || model };
  } catch (error) {
    if (error.name === 'AbortError') throw new ProviderError('El proveedor de IA tardó demasiado.');
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
