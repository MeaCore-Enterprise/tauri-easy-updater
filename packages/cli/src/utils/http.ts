export interface HttpRequestOptions {
  method?: string;
  headers?: Record<string, string>;
  body?: BodyInit | null;
  timeoutMs?: number;
  retries?: number;
}

const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504]);

/**
 * Executes an HTTP request via Node's native `fetch` with explicit timeout and backoff retries.
 */
export async function fetchWithRetry(
  url: string,
  options: HttpRequestOptions = {},
): Promise<Response> {
  const { method = 'GET', headers = {}, body = null, timeoutMs = 30_000, retries = 2 } = options;

  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(url, {
        method,
        headers,
        body,
        signal: controller.signal,
      });

      if (RETRYABLE_STATUSES.has(response.status) && attempt < retries) {
        const delayMs = 250 * 2 ** attempt;
        await new Promise((r) => setTimeout(r, delayMs));
        continue;
      }

      return response;
    } catch (err) {
      lastError = err;
      if (attempt < retries) {
        const delayMs = 250 * 2 ** attempt;
        await new Promise((r) => setTimeout(r, delayMs));
        continue;
      }
    } finally {
      clearTimeout(timer);
    }
  }

  if (lastError instanceof Error && lastError.name === 'AbortError') {
    throw new Error(`Request to ${url} timed out after ${timeoutMs}ms`);
  }
  throw lastError instanceof Error ? lastError : new Error(`HTTP request failed for ${url}`);
}
