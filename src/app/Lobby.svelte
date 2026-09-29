<!--
  Composant volontairement autonome : ses choix et ses données restent locaux.
  L'intégration avec App.svelte sera réalisée dans le lot Accueil + navigation.
-->
<script lang="ts">
  type Props = {
    onStart?: (config: { levelId: string; playerCount: 1 | 2 }) => void;
  };

  let { onStart = () => undefined }: Props = $props();

  type Level = {
    id: string;
    name: string;
    difficulty: string;
    description: string;
  };

  const levels: Level[] = [
    {
      id: 'training-ground',
      name: "Terrain d'entraînement",
      difficulty: 'Facile',
      description: 'Une petite arène ouverte pour prendre en main les commandes.',
    },
    {
      id: 'abandoned-factory',
      name: 'Usine abandonnée',
      difficulty: 'Moyen',
      description: 'Des couloirs serrés et davantage de blocs à détruire.',
    },
    {
      id: 'volcanic-labyrinth',
      name: 'Labyrinthe volcanique',
      difficulty: 'Difficile',
      description: 'Une arène complexe réservée aux bombardiers expérimentés.',
    },
  ];

  const playerCounts = [1, 2] as const;

  let selectedLevel = $state(levels[0].id);
  let selectedPlayerCount = $state<1 | 2>(1);
  let isReady = $state(false);

  function getSelectedLevel(): Level {
    return levels.find((level) => level.id === selectedLevel) ?? levels[0];
  }

  function handleSelectionChange(): void {
    isReady = false;
  }

  function handleStart(): void {
    isReady = true;
    onStart({ levelId: selectedLevel, playerCount: selectedPlayerCount });
  }
</script>

<section class="lobby" aria-labelledby="lobby-title">
  <header class="lobby__header">
    <p class="lobby__eyebrow">Configuration de partie</p>
    <h1 id="lobby-title">Lobby</h1>
    <p>Choisis le niveau et le nombre de joueurs avant de commencer.</p>
  </header>

  <div class="lobby__content">
    <div class="lobby__selectors">
      <section aria-labelledby="level-selection-title">
        <fieldset class="lobby__fieldset">
          <legend id="level-selection-title">Choisir un niveau</legend>

          <div class="lobby__level-grid">
            {#each levels as level (level.id)}
              <label
                class="lobby__option lobby__level-card"
                class:lobby__option--selected={selectedLevel === level.id}
              >
                <input
                  type="radio"
                  name="level"
                  value={level.id}
                  bind:group={selectedLevel}
                  onchange={handleSelectionChange}
                />
                <span class="lobby__level-heading">
                  <strong>{level.name}</strong>
                  <span>{level.difficulty}</span>
                </span>
                <span class="lobby__level-description">{level.description}</span>
              </label>
            {/each}
          </div>
        </fieldset>
      </section>

      <section aria-labelledby="player-selection-title">
        <fieldset class="lobby__fieldset">
          <legend id="player-selection-title">Nombre de joueurs</legend>

          <div class="lobby__player-options">
            {#each playerCounts as playerCount}
              <label
                class="lobby__option lobby__player-option"
                class:lobby__option--selected={selectedPlayerCount === playerCount}
              >
                <input
                  type="radio"
                  name="player-count"
                  value={playerCount}
                  bind:group={selectedPlayerCount}
                  onchange={handleSelectionChange}
                />
                <strong>{playerCount}</strong>
                <span>{playerCount === 1 ? 'joueur' : 'joueurs'}</span>
              </label>
            {/each}
          </div>
        </fieldset>
      </section>
    </div>

    <aside class="lobby__summary" aria-labelledby="summary-title">
      <p class="lobby__eyebrow">Configuration actuelle</p>
      <h2 id="summary-title">Récapitulatif</h2>

      <dl>
        <div>
          <dt>Niveau</dt>
          <dd>{getSelectedLevel().name}</dd>
        </div>
        <div>
          <dt>Difficulté</dt>
          <dd>{getSelectedLevel().difficulty}</dd>
        </div>
        <div>
          <dt>Joueurs</dt>
          <dd>{selectedPlayerCount}</dd>
        </div>
      </dl>

      <button class="lobby__start" type="button" onclick={handleStart}>Démarrer la partie</button>

      {#if isReady}
        <p class="lobby__ready" role="status">Configuration prête.</p>
      {/if}
    </aside>
  </div>
</section>

<style>
  .lobby {
    max-width: 60rem;
    margin: 0 auto;
    padding: 3rem 1.5rem;
    color: #172033;
  }

  .lobby__header {
    text-align: center;
  }

  .lobby__eyebrow {
    margin: 0;
    font-size: 0.875rem;
    font-weight: 700;
    color: #57637a;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }

  h1 {
    margin: 0.25rem 0;
  }

  .lobby__header > p:last-child {
    margin: 0;
    color: #57637a;
  }

  .lobby__content {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(15rem, 20rem);
    gap: 2rem;
    align-items: start;
    margin-top: 2.5rem;
  }

  .lobby__selectors {
    display: grid;
    gap: 2rem;
  }

  .lobby__fieldset {
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;
  }

  .lobby__fieldset legend {
    margin-bottom: 0.875rem;
    font-size: 1.125rem;
    font-weight: 700;
  }

  .lobby__level-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.75rem;
  }

  .lobby__option {
    position: relative;
    display: block;
    cursor: pointer;
    border: 2px solid #d8dfeb;
    border-radius: 0.75rem;
    background: #fff;
    transition: border-color 150ms ease, box-shadow 150ms ease, transform 150ms ease;
  }

  .lobby__option:hover {
    border-color: #7889a6;
    transform: translateY(-2px);
  }

  .lobby__option--selected {
    border-color: #2e6ce6;
    box-shadow: 0 0 0 3px #dbe8ff;
  }

  .lobby__option:focus-within {
    outline: 3px solid #1d4ed8;
    outline-offset: 3px;
  }

  .lobby__option input {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }

  .lobby__level-card {
    min-height: 10rem;
    padding: 1rem;
  }

  .lobby__level-heading {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }

  .lobby__level-heading span {
    width: fit-content;
    padding: 0.2rem 0.5rem;
    border-radius: 999px;
    background: #edf2fb;
    color: #41516e;
    font-size: 0.75rem;
    font-weight: 700;
  }

  .lobby__level-description {
    display: block;
    margin-top: 0.875rem;
    color: #57637a;
    font-size: 0.9rem;
    line-height: 1.45;
  }

  .lobby__player-options {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.75rem;
  }

  .lobby__player-option {
    padding: 1rem;
    text-align: center;
  }

  .lobby__player-option strong,
  .lobby__player-option span {
    display: block;
  }

  .lobby__player-option strong {
    font-size: 1.5rem;
  }

  .lobby__player-option span {
    margin-top: 0.25rem;
    color: #57637a;
    font-size: 0.875rem;
  }

  .lobby__summary {
    padding: 1.5rem;
    border-radius: 1rem;
    background: #172033;
    color: #f8fbff;
  }

  .lobby__summary .lobby__eyebrow {
    color: #a9c2ff;
  }

  .lobby__summary h2 {
    margin: 0.25rem 0 1.25rem;
  }

  dl {
    display: grid;
    gap: 0.875rem;
    margin: 0;
  }

  dl div {
    display: flex;
    justify-content: space-between;
    gap: 1rem;
    padding-bottom: 0.875rem;
    border-bottom: 1px solid #33415e;
  }

  dt {
    color: #b8c5dc;
  }

  dd {
    margin: 0;
    font-weight: 700;
    text-align: right;
  }

  .lobby__start {
    width: 100%;
    margin-top: 1.5rem;
    padding: 0.875rem 1rem;
    cursor: pointer;
    border: 0;
    border-radius: 0.625rem;
    background: #79a9ff;
    color: #10203f;
    font: inherit;
    font-weight: 800;
  }

  .lobby__start:hover {
    background: #a9c7ff;
  }

  .lobby__start:focus-visible {
    outline: 3px solid #fff;
    outline-offset: 3px;
  }

  .lobby__ready {
    margin: 1rem 0 0;
    color: #b8f7d0;
    font-size: 0.875rem;
    text-align: center;
  }

  @media (max-width: 46rem) {
    .lobby__content {
      grid-template-columns: 1fr;
    }

    .lobby__level-grid {
      grid-template-columns: 1fr;
    }
  }

  @media (max-width: 30rem) {
    .lobby {
      padding: 2rem 1rem;
    }
  }
</style>
