import type { GameStats } from '../../types/GameState';
import type { Player } from '../../types/Player';

/**
 * Ajoute `amount` au compteur `counter` du joueur `ownerId` (contrat :
 * `GameStats` dans `types/GameState.ts`). Ne fait rien — même référence
 * retournée — si les statistiques ne sont pas suivies (`stats` absent), si
 * `amount` est nul ou si `ownerId` n'est pas un joueur de la partie (bombe
 * d'ennemi, caisse piégée).
 */
export function creditStat(
  stats: GameStats | undefined,
  counter: keyof GameStats,
  ownerId: string | undefined,
  players: readonly Player[],
  amount = 1,
): GameStats | undefined {
  if (!stats || amount <= 0 || ownerId === undefined || !players.some((player) => player.id === ownerId)) {
    return stats;
  }
  const table = stats[counter];
  return { ...stats, [counter]: { ...table, [ownerId]: (table[ownerId] ?? 0) + amount } };
}
