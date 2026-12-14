// Wikimedia Commons serves a resized copy of a file through Special:FilePath.
export function imageSrc(page: string, width: number): string | null {
  const i = page.indexOf("/wiki/File:");
  if (i < 0) return null;
  const name = page.slice(i + "/wiki/File:".length);
  return `https://commons.wikimedia.org/wiki/Special:FilePath/${name}?width=${width}`;
}
