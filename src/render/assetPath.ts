/**
 * Construit un chemin vers un fichier de `public/assets/` portable entre le
 * dev (`BASE_URL` = `/`) et un site de projet GitHub Pages
 * (`BASE_URL` = `/M2AgenticCoding/`).
 */
export function assetPath(fileName: string): string {
  return `${import.meta.env.BASE_URL}assets/${fileName}`.replace(/([^:]\/)\/+/g, '$1')
}
