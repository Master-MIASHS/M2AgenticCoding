<!-- Svelte/Application — écran de fin de partie -->
<script lang="ts">
  import type { Snippet } from 'svelte'
  import { deathCauseLabel, type PlayerReport } from './gameReport'

  interface Props {
    /** Id du joueur gagnant, `null` en cas d'égalité ou si tous les joueurs sont éliminés. */
    winnerId: string | null
    /** Partie à un joueur : sans gagnant possible, la fin est une défaite. */
    solo?: boolean
    onReplay: () => void
    onChangeLevel: () => void
    onHome: () => void
    /** Bilan par joueur, lu dans le GameState final ; absent ou vide : pas de section. */
    report?: PlayerReport[]
    /** Contenu affiché sous les actions (ex. l'historique des parties). */
    children?: Snippet
  }

  let { winnerId, solo = false, report = [], onReplay, onChangeLevel, onHome, children }: Props = $props()
</script>

<main class="screen gameover">
  <p class="gameover__icon" aria-hidden="true">{winnerId === null ? '💥' : '🏆'}</p>
  <p class="gameover__eyebrow">Fin de partie</p>
  {#if winnerId === null && solo}
    <h1 class="gameover__title gameover__title--draw">Défaite…</h1>
    <p class="gameover__subtitle">Tu as été éliminé. Retente ta chance !</p>
  {:else if winnerId === null}
    <h1 class="gameover__title gameover__title--draw">Égalité !</h1>
    <p class="gameover__subtitle">Aucun survivant cette fois.</p>
  {:else}
    <h1 class="gameover__title">Victoire !</h1>
    <!-- TODO(Core/Rules): Player n'a pas encore de `name`, on affiche son id. -->
    <p class="gameover__subtitle">
      Le joueur <strong class="gameover__winner">{winnerId}</strong> remporte la partie.
    </p>
  {/if}

  {#if report.length > 0}
    <section class="panel gameover__report" aria-labelledby="gameover-report-title">
      <h2 id="gameover-report-title">Bilan</h2>
      <div class="gameover__report-players">
        {#each report as player (player.playerId)}
          {@const cause = deathCauseLabel(player)}
          <div class="gameover__report-player">
            {#if report.length > 1}
              <h3>{player.playerId}</h3>
            {/if}
            {#if cause}
              <p class="gameover__cause">{cause}</p>
            {/if}
            <dl>
              <div><dt>Ennemis éliminés</dt><dd>{player.enemiesKilled}</dd></div>
              <div><dt>Caisses détruites</dt><dd>{player.cratesDestroyed}</dd></div>
              <div><dt>Bonus ramassés</dt><dd>{player.itemsPicked}</dd></div>
            </dl>
          </div>
        {/each}
      </div>
    </section>
  {/if}

  <div class="gameover__actions">
    <button class="btn btn--primary" type="button" onclick={onReplay}>Rejouer</button>
    <button class="btn btn--secondary" type="button" onclick={onChangeLevel}>Changer de niveau</button>
    <button class="btn btn--ghost" type="button" onclick={onHome}>Accueil</button>
  </div>

  {@render children?.()}
</main>

<style>
  .gameover__icon {
    margin: 0;
    font-size: 3.5rem;
    line-height: 1;
    animation: pop 0.45s cubic-bezier(0.34, 1.56, 0.64, 1) both;
  }

  @keyframes pop {
    from {
      transform: scale(0.3);
      opacity: 0;
    }
  }

  .gameover__eyebrow {
    margin: 0;
    text-transform: uppercase;
    letter-spacing: 0.2em;
    font-size: 0.75rem;
    color: var(--color-text-dim);
  }

  .gameover__title {
    margin: 0;
    font-size: clamp(3rem, 11vw, 5.5rem);
    font-weight: 900;
    line-height: 1.1;
    /* Le dégradé clippé est coupé à la boîte : sans marge, le jambage du « g » disparaît. */
    padding-bottom: 0.08em;
    background: linear-gradient(135deg, var(--color-accent-2), var(--color-accent) 55%, var(--color-danger));
    background-clip: text;
    -webkit-background-clip: text;
    color: transparent;
    filter: drop-shadow(0 0 40px rgba(255, 107, 53, 0.35));
  }

  .gameover__title--draw {
    background: linear-gradient(135deg, #f4f4f5, var(--color-text-dim));
    background-clip: text;
    -webkit-background-clip: text;
    filter: none;
  }

  .gameover__subtitle {
    margin: 0;
    color: var(--color-text-dim);
    font-size: 1.1rem;
  }

  .gameover__winner {
    color: var(--color-accent-2);
  }

  .gameover__report h2 {
    margin: 0 0 0.5rem;
    font-size: 1.05rem;
    color: var(--color-accent-2);
  }

  .gameover__report-players {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 1.5rem;
  }

  .gameover__report h3 {
    margin: 0 0 0.25rem;
    font-size: 0.95rem;
  }

  .gameover__cause {
    margin: 0 0 0.35rem;
    color: var(--color-danger);
  }

  .gameover__report dl {
    display: grid;
    gap: 0.2rem;
    margin: 0;
  }

  .gameover__report dl div {
    display: flex;
    justify-content: space-between;
    gap: 1rem;
  }

  .gameover__report dt {
    color: var(--color-text-dim);
  }

  .gameover__report dd {
    margin: 0;
    font-weight: 700;
  }

  .gameover__actions {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.5rem;
    margin-top: 0.75rem;
  }
</style>
