<!-- Svelte/Application — écran d'accueil -->
<script lang="ts">
  import { preferences, setLook, setPlayerSpeed, type PlayerLook, type PlayerSpeed } from './preferences.svelte'

  const LOOK_OPTIONS: readonly { id: PlayerLook; label: string }[] = [
    { id: 'classic', label: 'Classique' },
    { id: 'alt', label: 'Alternatif' },
  ]
  const SPEED_OPTIONS: readonly { id: PlayerSpeed; label: string }[] = [
    { id: 'normal', label: 'Normale' },
    { id: 'slow', label: 'Réduite' },
  ]

  interface Props {
    /** Appelé quand le joueur veut passer au lobby. */
    onPlay: () => void
  }

  let { onPlay }: Props = $props()

  let showRules = $state(false)
</script>

<main class="screen home">
  <p class="home__badge">💣 BOOM! — projet M2</p>
  <h1 class="home__title" aria-label="BOOM!">BOOM<span class="home__bang" aria-hidden="true">!</span></h1>
  <p class="home__tagline">Pose ta bombe. Cours. Survis.</p>

  <div class="home__actions">
    <button class="btn btn--primary" type="button" onclick={onPlay}>Jouer</button>
    <button
      class="btn btn--ghost"
      type="button"
      aria-expanded={showRules}
      onclick={() => (showRules = !showRules)}
    >
      {showRules ? 'Masquer' : 'Règles & crédits'}
    </button>
  </div>

  <section class="panel home__settings" aria-label="Réglages du joueur">
    <div class="home__choice" role="radiogroup" aria-labelledby="home-look-title">
      <span id="home-look-title" class="home__choice-title">Personnage</span>
      {#each LOOK_OPTIONS as option (option.id)}
        <label class="home__option" class:home__option--selected={preferences.look === option.id}>
          <input
            type="radio"
            name="home-look"
            value={option.id}
            checked={preferences.look === option.id}
            onchange={() => setLook(option.id)}
          />
          <span class="home__swatch home__swatch--{option.id}" aria-hidden="true"></span>
          {option.label}
        </label>
      {/each}
    </div>
    <div class="home__choice" role="radiogroup" aria-labelledby="home-speed-title">
      <span id="home-speed-title" class="home__choice-title">Vitesse du joueur</span>
      {#each SPEED_OPTIONS as option (option.id)}
        <label class="home__option" class:home__option--selected={preferences.playerSpeed === option.id}>
          <input
            type="radio"
            name="home-speed"
            value={option.id}
            checked={preferences.playerSpeed === option.id}
            onchange={() => setPlayerSpeed(option.id)}
          />
          {option.label}
        </label>
      {/each}
    </div>
  </section>

  {#if showRules}
    <section class="panel home__panel">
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
  .home__badge {
    margin: 0;
    text-transform: uppercase;
    letter-spacing: 0.2em;
    font-size: 0.75rem;
    color: var(--color-text-dim);
  }

  .home__title {
    position: relative;
    margin: 0;
    font-size: clamp(3.5rem, 14vw, 7.5rem);
    font-weight: 900;
    letter-spacing: 0.03em;
    line-height: 1;
    background: linear-gradient(135deg, var(--color-accent-2), var(--color-accent) 55%, var(--color-danger));
    background-clip: text;
    -webkit-background-clip: text;
    color: transparent;
    filter: drop-shadow(0 0 45px rgba(255, 107, 53, 0.35));
  }

  .home__bang {
    /* Calque propre (inline-block + transform) : le dégradé clippé du h1 ne s'y peint pas. */
    color: var(--color-danger);
    -webkit-text-fill-color: var(--color-danger);
    display: inline-block;
    animation: bang 1.8s ease-in-out infinite;
    transform-origin: 60% 80%;
  }

  @keyframes bang {
    0%,
    100% {
      transform: scale(1) rotate(0deg);
    }
    50% {
      transform: scale(1.18) rotate(-6deg);
    }
  }

  .home__tagline {
    margin: 0;
    color: var(--color-text-dim);
    font-size: 1.1rem;
  }

  .home__actions {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.4rem;
    margin-top: 0.75rem;
  }

  .home__settings {
    display: grid;
    gap: 0.75rem;
    margin-top: 1rem;
  }

  .home__choice {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
  }

  .home__choice-title {
    min-width: 9rem;
    color: var(--color-text-dim);
    font-size: 0.9rem;
  }

  .home__option {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    padding: 0.3rem 0.75rem;
    border: 1px solid rgba(255, 255, 255, 0.18);
    border-radius: 999px;
    cursor: pointer;
  }

  .home__option--selected {
    border-color: var(--color-accent-2);
    color: var(--color-accent-2);
  }

  .home__option input {
    margin: 0;
  }

  .home__swatch {
    width: 0.8rem;
    height: 0.8rem;
    border-radius: 50%;
  }

  .home__swatch--classic {
    background: var(--color-accent);
  }

  .home__swatch--alt {
    background: #4fc3f7;
  }

  .home__panel {
    margin-top: 1rem;
    text-align: left;
  }

  .home__panel h2 {
    margin: 0 0 0.5rem;
    font-size: 1.05rem;
    color: var(--color-accent-2);
  }

  .home__panel h2:not(:first-child) {
    margin-top: 1.25rem;
  }

  .home__panel ul {
    margin: 0;
    padding-left: 1.2rem;
    color: var(--color-text-dim);
  }

  .home__panel li + li {
    margin-top: 0.35rem;
  }

  .home__panel p {
    margin: 0;
    color: var(--color-text-dim);
  }
</style>
