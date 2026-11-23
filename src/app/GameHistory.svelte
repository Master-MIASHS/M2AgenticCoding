<!-- Svelte/Application — historique des parties : bilan et dernières parties jouées -->
<script lang="ts">
  import { clearHistory, history, outcomeOf, summarize, type GameOutcome } from './historyStore.svelte'
  import { findLevel } from './levels'

  /** Nombre de parties affichées dans la liste (le bilan porte sur tout l'historique). */
  const SHOWN = 5

  // Un niveau supprimé depuis la partie affiche son id.
  function levelName(levelId: string): string {
    return findLevel(levelId)?.name ?? levelId
  }

  const OUTCOME_LABELS: Record<GameOutcome, string> = {
    victory: 'Victoire',
    defeat: 'Défaite',
    draw: 'Égalité',
  }

  const summary = $derived(summarize(history))
  const wins = $derived(Object.entries(summary.winsByPlayer).sort(([, a], [, b]) => b - a))

  function formatDuration(ms: number): string {
    const total = Math.round(ms / 1000)
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
  }

  const dateFormat = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' })
</script>

<section class="panel history" aria-labelledby="history-title">
  <h2 id="history-title">Historique</h2>

  {#if history.length === 0}
    <p class="history__empty">Aucune partie enregistrée pour l'instant.</p>
  {:else}
    <p class="history__summary">
      {summary.games} partie{summary.games > 1 ? 's' : ''}
      {#each wins as [playerId, count] (playerId)}
        · <strong>{playerId} : {count} victoire{count > 1 ? 's' : ''}</strong>
      {/each}
      {#if summary.defeats > 0}· {summary.defeats} défaite{summary.defeats > 1 ? 's' : ''}{/if}
      {#if summary.draws > 0}· {summary.draws} égalité{summary.draws > 1 ? 's' : ''}{/if}
    </p>

    <ol class="history__list">
      {#each history.slice(0, SHOWN) as game (game.endedAt)}
        {@const outcome = outcomeOf(game)}
        <li class="history__game">
          <span class="history__outcome history__outcome--{outcome}">
            {OUTCOME_LABELS[outcome]}{outcome === 'victory' ? ` de ${game.winnerId}` : ''}
          </span>
          <span>{levelName(game.levelId)}</span>
          <span class="history__meta">
            {game.playerCount} joueur{game.playerCount > 1 ? 's' : ''} · {formatDuration(game.durationMs)} ·
            {dateFormat.format(new Date(game.endedAt))}
          </span>
        </li>
      {/each}
    </ol>

    <button class="btn btn--ghost history__clear" type="button" onclick={clearHistory}>Effacer l'historique</button>
  {/if}
</section>

<style>
  .history {
    width: min(100%, 480px);
    text-align: left;
  }

  /* La section est alignée à gauche : le bouton est centré à part. */
  .history__clear {
    display: block;
    margin: 0.75rem auto 0;
  }

  .history h2 {
    margin: 0 0 0.75rem;
    font-size: 1.05rem;
    color: var(--color-accent-2);
  }

  .history__empty,
  .history__summary {
    margin: 0;
    color: var(--color-text-dim);
  }

  .history__summary strong {
    color: var(--color-text);
  }

  .history__list {
    margin: 0.75rem 0;
    padding: 0;
    list-style: none;
  }

  .history__game {
    display: grid;
    grid-template-columns: 9rem 1fr;
    gap: 0 0.75rem;
    padding: 0.5rem 0;
    border-top: 1px solid rgba(255, 255, 255, 0.08);
  }

  .history__meta {
    grid-column: 2;
    font-size: 0.85rem;
    color: var(--color-text-dim);
  }

  .history__outcome {
    grid-row: span 2;
    font-weight: 700;
  }

  .history__outcome--victory {
    color: var(--color-accent-2);
  }

  .history__outcome--defeat {
    color: var(--color-danger);
  }

  .history__outcome--draw {
    color: var(--color-text-dim);
  }
</style>
