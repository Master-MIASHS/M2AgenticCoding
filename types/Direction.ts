/**
 * Direction logique d'un joueur sur la grille.
 *
 * Le Core raisonne en déplacements cardinaux discrets ; le rendu pourra
 * ensuite traduire ces valeurs en contrôles ou animations Phaser.
 */
export type Direction = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';
