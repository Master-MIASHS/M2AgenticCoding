<!-- Svelte/Application — meilleurs temps d'un niveau, calculés sur l'historique (aucun second stockage) -->
<script lang="ts">
  import { history } from './historyStore.svelte'
  import { bestTimes, dailySeed, formatDuration } from './leaderboard'

  interface Props {
    levelId: string
    /** Appelé avec la seed d'une partie classée, pour la rejouer. */
    onPickSeed?: (seed: number) => void
  }

  let { levelId, onPickSeed }: Props = $props()

  let dailyOnly = $state(false)
  const todaySeed = dailySeed(new Date())
  const rows = $derived(bestTimes(history, levelId, dailyOnly ? { seed: todaySeed } : {}))
</script>

<section class="best-times" aria-labelledby="best-times-title">
  <div class="best-times__header">
    <h2 id="best-times-title">Meilleurs temps</h2>
    <label class="best-times__filter">
      <input type="checkbox" bind:checked={dailyOnly} />
      Défi du jour seulement
    </label>
  </div>

  {#if rows.length === 0}
    <p class="best-times__empty">Aucune victoire solo sur ce niveau{dailyOnly ? ' avec le défi du jour' : ''}.</p>
  {:else}
    <ol class="best-times__list">
      {#each rows as record, index (index)}
        <li>
          <strong>{formatDuration(record.durationMs)}</strong>
          {#if record.seed !== undefined}
            <span class="best-times__seed">seed <code>{record.seed}</code>{record.seed === todaySeed ? ' (défi du jour)' : ''}</span>
            <button
              type="button"
              class="best-times__replay"
              aria-label="Rejouer la seed {record.seed}"
              onclick={() => onPickSeed?.(record.seed as number)}
            >
              Rejouer
            </button>
          {:else}
            <span class="best-times__seed">seed inconnue</span>
          {/if}
        </li>
      {/each}
    </ol>
  {/if}
</section>

<style>
  .best-times {
    padding: 1rem 1.25rem;
    background: #fff;
    border: 1px solid #d7dce8;
    border-radius: 0.75rem;
  }

  .best-times__header {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.5rem;
  }

  h2 {
    margin: 0;
    font-size: 1.05rem;
  }

  .best-times__filter {
    font-size: 0.875rem;
    color: #57637a;
  }

  .best-times__empty {
    margin: 0.75rem 0 0;
    color: #57637a;
  }

  .best-times__list {
    margin: 0.75rem 0 0;
    padding-left: 1.5rem;
  }

  .best-times__seed,
  .best-times__replay {
    margin-left: 0.5rem;
  }

  .best-times__list li + li {
    margin-top: 0.35rem;
  }

  .best-times__seed {
    color: #57637a;
    font-size: 0.875rem;
  }

  .best-times__replay {
    padding: 0.15rem 0.6rem;
    font-size: 0.8rem;
  }
</style>
