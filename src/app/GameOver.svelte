<!-- Svelte/Application — écran de fin de partie : <GameOver winnerId={...} onReplay={...} onMenu={...} /> -->
<script lang="ts">
  interface Props {
    /** Vainqueur transmis par <BomberGame onGameOver> ; `null` si personne n'est seul survivant. */
    winnerId: string | null
    /** Relance une partie avec la même configuration. */
    onReplay: () => void
    /** Retour à l'écran d'accueil. */
    onMenu: () => void
  }

  let { winnerId, onReplay, onMenu }: Props = $props()

  // TODO(Core/Rules): Player n'expose pas de `name` : on affiche l'id du vainqueur.
  const title = $derived(winnerId === null ? 'Égalité !' : `${winnerId} a gagné !`)
</script>

<main class="screen game-over">
  <p class="game-over__badge">Fin de partie</p>
  <p class="game-over__icon" aria-hidden="true">{winnerId === null ? '💥' : '🏆'}</p>
  <h1 class="game-over__title">{title}</h1>
  <p class="game-over__note">
    {winnerId === null ? "Personne n'a survécu aux explosions." : 'Dernier survivant de la partie.'}
  </p>

  <div class="game-over__actions">
    <button class="btn btn--primary" type="button" onclick={onReplay}>Rejouer</button>
    <button class="btn btn--ghost" type="button" onclick={onMenu}>Retour au menu</button>
  </div>
</main>

<style>
  .game-over__badge {
    margin: 0;
    text-transform: uppercase;
    letter-spacing: 0.2em;
    font-size: 0.75rem;
    color: var(--color-text-dim);
  }

  .game-over__icon {
    margin: 0;
    font-size: 4rem;
    line-height: 1;
  }

  .game-over__title {
    margin: 0;
    font-size: clamp(2.25rem, 8vw, 4rem);
    font-weight: 900;
    background: linear-gradient(135deg, var(--color-accent-2), var(--color-accent) 55%, var(--color-danger));
    background-clip: text;
    -webkit-background-clip: text;
    color: transparent;
  }

  .game-over__note {
    margin: 0;
    color: var(--color-text-dim);
    font-size: 1.1rem;
  }

  .game-over__actions {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.4rem;
    margin-top: 0.75rem;
  }
</style>
