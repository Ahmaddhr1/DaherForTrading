// Opens a print page (labels...) in a new tab. If the browser blocks the popup
// (nothing opens), go there in the same tab instead - the page has a Back button.
export function openPrintPage(url) {
  const w = window.open(url, "_blank");
  if (!w || w.closed) window.location.assign(url);
}
