<!-- Svelte/Application — écran d'accueil -->
<script lang="ts">
  interface Props {
    /** Appelé quand le joueur veut passer au lobby. */
    onPlay: () => void
  }

  let { onPlay }: Props = $props()

  let showRules = $state(false)
</script>

<main class="home">
  <h1 class="home__title">BOOM!</h1>
  <p class="home__tagline">Pose ta bombe. Cours. Survis.</p>

  <div class="home__actions">
    <button class="home__play" type="button" onclick={onPlay}>Jouer</button>
    <button
      class="home__toggle"
      type="button"
      aria-expanded={showRules}
      onclick={() => (showRules = !showRules)}
    >
      {showRules ? 'Masquer' : 'Règles & crédits'}
    </button>
  </div>

  {#if showRules}
    <section class="home__panel">
      <h2>Règles</h2>
      <ul>
        <li>Déplace-toi dans le labyrinthe et pose des bombes.</li>
        <li>Une bombe explose en croix et détruit les blocs fragiles.</li>
        <li>Sois le dernier en vie — attention aux explosions en chaîne.</li>
      </ul>
      <h2>Crédits</h2>
      <p>Projet M2 — BOOM!, un clone de Bomberman. Svelte + Phaser.</p>
    </section>
  {/if}
</main>

<style>
  .home {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 1rem;
    padding: 3rem 1rem;
    text-align: center;
  }

  .home__title {
    margin: 0;
    font-size: clamp(3rem, 12vw, 6rem);
    letter-spacing: 0.05em;
  }

  .home__tagline {
    margin: 0;
    opacity: 0.75;
  }

  .home__actions {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    margin-top: 1rem;
  }

  .home__play {
    font-size: 1.25rem;
    padding: 0.75rem 2.5rem;
    cursor: pointer;
  }

  .home__toggle {
    background: none;
    border: none;
    text-decoration: underline;
    cursor: pointer;
    opacity: 0.8;
  }

  .home__panel {
    max-width: 42ch;
    text-align: left;
    opacity: 0.9;
  }
</style>
