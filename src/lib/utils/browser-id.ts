export const browserIdHeader = "x-browser-id";

const storageKey = "papersBrowserId";
const uuidShape = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isBrowserId(value: string | null): value is string {
  return value !== null && uuidShape.test(value);
}

// rate limits count per browser, so people on the same wifi don't share one.
// without localStorage no header is sent and the stricter per IP limit applies
export function browserIdHeaders(): Record<string, string> {
  try {
    const saved = window.localStorage.getItem(storageKey);
    if (isBrowserId(saved)) return { [browserIdHeader]: saved };
    const fresh = window.crypto.randomUUID();
    window.localStorage.setItem(storageKey, fresh);
    return { [browserIdHeader]: fresh };
  } catch {
    return {};
  }
}
