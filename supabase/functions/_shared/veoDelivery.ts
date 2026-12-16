// How a finished Veo clip is fetched. The Gemini download URL needs the API key,
// and that key stays on Control Center. Base64 inline dies when the clip is larger
// than the edge response cap. A keyless deliveryUrl is the path that scales.

export const VEO_INLINE_LIMIT =
  "Veo clip was not saved. Control Center returned the file inline (base64) and the response exceeded the edge function size limit. " +
  "Control Center video-providers-job-result for provider=veo must download the clip with the Gemini API key and return deliveryUrl: an HTTPS URL AVT can GET without that key " +
  "(short-lived Control Center storage, or a PUT of the bytes to an upload URL AVT sends as uploadUrl). " +
  "Do not base64 a clip that can exceed about 4 MB. AVT does not hold the Gemini key, so it cannot fetch generativelanguage.googleapis.com itself.";

export function isGeminiDownloadUrl(url: string): boolean {
  return url.includes("generativelanguage.googleapis.com");
}

/** Prefer a keyless deliveryUrl. Otherwise keep resultUrl and say when it still needs the Gemini key. */
export function veoIngestTarget(meta: { resultUrl?: unknown; deliveryUrl?: unknown }): { url: string; needsGeminiKey: boolean } | { error: string } {
  const delivery = typeof meta.deliveryUrl === "string" ? meta.deliveryUrl.trim() : "";
  const result = typeof meta.resultUrl === "string" ? meta.resultUrl.trim() : "";
  if (delivery && !isGeminiDownloadUrl(delivery)) return { url: delivery, needsGeminiKey: false };
  if (!result) return { error: "no_result_url" };
  return { url: result, needsGeminiKey: isGeminiDownloadUrl(result) };
}

export function veoInlineExceeded(status: number, message: string): boolean {
  if (status === 546) return true;
  return /response limit|payload|too large|function_payload|exceed/i.test(message);
}
