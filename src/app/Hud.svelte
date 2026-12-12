<!-- Svelte/Application — HUD en jeu : PV, bonus actifs et chrono, lus dans le GameState. -->
<script lang="ts" module>
  import type { Player } from '../../types/Player'
  import { BOMB_DEFAULT_RANGE, BOMB_MAX_PER_PLAYER, PLAYER_MAX_HEALTH } from '../objects/config'

  /** Bonus actif affiché à côté d'un joueur. */
  export interface HudBonus {
    id: 'speed' | 'range' | 'bombs' | 'wall-pass' | 'shield'
    label: string
  }

  /** Joueur tel que le HUD l'affiche. */
  export interface HudPlayer {
    id: string
    name: string
    alive: boolean
    health: number
    maxHealth: number
    bonuses: HudBonus[]
  }

  /**
   * Champs que le Core pose déjà sur un joueur sans qu'ils soient dans `types/Player.ts`
   * (bouclier de `Character`) ou qui arrivent (minuteries de boost) : lus s'ils existent.
   */
  type PlayerWithBoosts = Player & { shield?: number; boostTimers?: Record<string, number> }

  /** « 3 s » pour un nombre de ticks restants, arrondi à la seconde supérieure. */
  function remaining(ticks: number | undefined, tickMs: number): string {
    return ticks !== undefined && ticks > 0 ? ` ${Math.ceil((ticks * tickMs) / 1000)} s` : ''
  }

  /**
   * Données du HUD depuis les joueurs du GameState. N'applique aucune règle : compare
   * seulement chaque stat à sa valeur de départ (config Bombs/Objects, cf. createPlayers).
   */
  export function toHudPlayers(players: readonly Player[], tickMs: number): HudPlayer[] {
    return players.map((player) => {
      const p = player as PlayerWithBoosts
      const maxHealth = p.maxHealth ?? PLAYER_MAX_HEALTH
      const health = p.alive ? Math.max(0, Math.min(maxHealth, p.health ?? maxHealth)) : 0
      const bonuses: HudBonus[] = []
      if (p.speed > 1) bonuses.push({ id: 'speed', label: `vitesse${remaining(p.boostTimers?.speed, tickMs)}` })
      if (p.bombRange !== undefined && p.bombRange > BOMB_DEFAULT_RANGE) {
        bonuses.push({ id: 'range', label: `portée ${p.bombRange}` })
      }
      if (p.bombCapacity !== undefined && p.bombCapacity > BOMB_MAX_PER_PLAYER) {
        bonuses.push({ id: 'bombs', label: `bombes ${p.bombCapacity}` })
      }
      if (p.abilities?.canPassDestructible) {
        bonuses.push({
          id: 'wall-pass',
          label: `traverse-murs${remaining(p.abilityTimers?.canPassDestructible, tickMs)}`,
        })
      }
      if (p.shield !== undefined && p.shield > 0) {
        bonuses.push({ id: 'shield', label: `bouclier${remaining(p.boostTimers?.shield, tickMs)}` })
      }
      return { id: p.id, name: p.id, alive: p.alive, health, maxHealth, bonuses }
    })
  }
</script>

<script lang="ts">
  interface Props {
    players?: HudPlayer[]
    /** Temps de jeu écoulé, en secondes (le Core n'impose pas de limite de temps). */
    elapsedSeconds?: number
  }

  // Exemple affiché quand aucun joueur n'est fourni (aperçu du composant seul).
  const samplePlayers: HudPlayer[] = [
    { id: 'p1', name: 'Joueur 1', alive: true, health: 3, maxHealth: 3, bonuses: [] },
    { id: 'p2', name: 'Bot Alpha', alive: false, health: 0, maxHealth: 3, bonuses: [] },
  ]

  let { players = samplePlayers, elapsedSeconds = 0 }: Props = $props()

  // Secondes entières et jamais négatives, quelle que soit la valeur reçue.
  const total = $derived(Math.max(0, Math.floor(elapsedSeconds)))
  const minutes = $derived(Math.floor(total / 60))
  const seconds = $derived(total % 60)
</script>

<div class="hud">
  <ul class="hud__players">
    {#each players as player (player.id)}
      <li class="hud__player" class:hud__player--dead={!player.alive}>
        <span class="hud__player-name">{player.name}</span>
        <span class="hud__player-lives" role="img" aria-label="{player.health} PV sur {player.maxHealth}"
          >{'❤'.repeat(player.health)}{'♡'.repeat(player.maxHealth - player.health)}</span
        >
        <ul class="hud__bonuses" aria-label="Bonus actifs de {player.name}">
          {#each player.bonuses as bonus (bonus.id)}
            <li class="hud__bonus">{bonus.label}</li>
          {/each}
        </ul>
      </li>
    {/each}
  </ul>
  <div class="hud__timer" role="timer" aria-label="Temps écoulé">
    {minutes}:{seconds.toString().padStart(2, '0')}
  </div>
</div>

<style>
  .hud {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    padding: 0.5rem 1rem;
    background: #1e1e1e;
    color: #fff;
  }

  .hud__players {
    display: flex;
    flex-wrap: wrap;
    gap: 1rem;
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .hud__player {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
  }

  .hud__player-lives {
    color: #ff5a5f;
    letter-spacing: 0.1em;
  }

  .hud__bonuses {
    display: flex;
    gap: 0.25rem;
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .hud__bonus {
    padding: 0.1rem 0.4rem;
    border-radius: 999px;
    background: #2f3b52;
    font-size: 0.75rem;
  }

  .hud__player--dead {
    opacity: 0.4;
    text-decoration: line-through;
  }

  .hud__timer {
    font-variant-numeric: tabular-nums;
    font-weight: bold;
  }
</style>
