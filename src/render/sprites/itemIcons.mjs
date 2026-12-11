/**
 * Ordre des icônes de bonus dans public/assets/items.png, de haut en bas : la ligne
 * de chaque icône est son rang. items.mjs dessine les icônes dans cet ordre, et
 * ITEM_ICON_ROWS (src/render/renderers/ItemRenderer.ts) doit le suivre : un test
 * de l'ItemRenderer le vérifie. Ce fichier n'importe rien, pour pouvoir être lu
 * par les tests TypeScript sans le code Node du générateur.
 */
export const ITEM_ICON_ORDER = [
  'heart',
  'bombCapacity',
  'bombRange',
  'speed',
  'shield',
  'kick',
  'wallPass',
  'unknown',
]
