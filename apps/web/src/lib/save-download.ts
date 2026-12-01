/**
 * Hand a download URL to the browser. The server answers with `Content-Disposition: attachment` and the name, so
 * the page stays where it is and nothing is read into memory: a video saves as a stream, not a blob.
 */
export function saveDownload(url: string): void {
  const link = document.createElement("a");
  link.href = url;
  link.rel = "noopener";
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
}
