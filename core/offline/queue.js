// Draft orders saved while the device had no connection. They wait in
// localStorage (small, survives closing the app) and are sent when the
// connection is back. Each one carries a device-made clientId, so the server
// never creates the same draft twice if a send is retried.
const KEY = "invento_draft_queue";
export const QUEUE_EVENT = "invento-queue-changed";

function read() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function write(list) {
  try { localStorage.setItem(KEY, JSON.stringify(list)); } catch {}
  try { window.dispatchEvent(new Event(QUEUE_EVENT)); } catch {}
}

export const listQueue = () => read();

export function newClientId() {
  try { return crypto.randomUUID(); } catch {}
  return `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

// draft: { customerId?, customerName, products }
export function enqueueDraft(draft) {
  const item = { ...draft, clientId: draft.clientId || newClientId(), createdAt: new Date().toISOString() };
  write([...read(), item]);
  return item;
}

export function removeDraft(clientId) {
  write(read().filter((d) => d.clientId !== clientId));
}

function markFailed(clientId, error) {
  write(read().map((d) => (d.clientId === clientId ? { ...d, error } : d)));
}

export function retryDraft(clientId) {
  write(read().map((d) => (d.clientId === clientId ? { ...d, error: undefined } : d)));
}

// Where to send a queued draft, and what to send.
export function requestFor(item) {
  const base = { products: item.products, taxRate: 0, clientId: item.clientId };
  return item.customerId
    ? { url: `/api/orders/${item.customerId}`, body: { ...base, asDraft: true } }
    : { url: "/api/orders/draft", body: { ...base, customerNameText: item.customerName } };
}

let flushing = false;

// Sends waiting drafts one by one with `send({ url, body })` (an axios post).
//  - sent                    -> removed from the queue
//  - no connection / 5xx     -> stop, try again later
//  - 401 (logged out)        -> stop, try again after logging in
//  - other 4xx               -> kept, marked with the server's reason
// Returns { sent, failed, left, stopped }.
export async function flushQueue(send) {
  if (flushing) return { sent: 0, failed: 0, left: read().length, stopped: "busy" };
  flushing = true;
  const result = { sent: 0, failed: 0, left: 0, stopped: null };
  try {
    for (const item of read()) {
      if (item.error) continue;
      const { url, body } = requestFor(item);
      try {
        await send({ url, body });
        removeDraft(item.clientId);
        result.sent++;
      } catch (err) {
        const status = err?.response?.status;
        if (!err?.response || status >= 500 || status === 408 || status === 429) { result.stopped = "network"; break; }
        if (status === 401) { result.stopped = "login"; break; }
        markFailed(item.clientId, err.response?.data?.message || `Error ${status}`);
        result.failed++;
      }
    }
  } finally {
    flushing = false;
  }
  result.left = read().length;
  return result;
}
