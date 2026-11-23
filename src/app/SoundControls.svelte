<!-- Svelte/Application — réglages du son (volume + couper le son) -->
<script lang="ts">
  import { sound, setVolume, toggleMuted } from './soundSettings.svelte'

  const silent = $derived(sound.muted || sound.volume === 0)
  const percent = $derived(Math.round(sound.volume * 100))
</script>

<div class="sound" role="group" aria-label="Réglages du son">
  <button
    class="sound__mute"
    type="button"
    aria-label="Couper le son"
    aria-pressed={sound.muted}
    onclick={toggleMuted}
  >
    <span aria-hidden="true">{silent ? '🔇' : sound.volume < 0.5 ? '🔉' : '🔊'}</span>
  </button>
  <input
    class="sound__slider"
    type="range"
    min="0"
    max="100"
    step="5"
    aria-label="Volume"
    aria-valuetext={sound.muted ? 'Son coupé' : `${percent} %`}
    value={percent}
    oninput={(event) => setVolume(event.currentTarget.valueAsNumber / 100)}
  />
  <span class="sound__value" aria-hidden="true">{sound.muted ? 'Muet' : `${percent} %`}</span>
</div>

<style>
  .sound {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.35rem 0.75rem 0.35rem 0.35rem;
    background: rgba(28, 24, 38, 0.85);
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 999px;
    box-shadow: var(--shadow-lg);
    backdrop-filter: blur(6px);
  }

  .sound__mute {
    display: grid;
    place-items: center;
    width: 2.25rem;
    height: 2.25rem;
    font-size: 1.1rem;
    background: rgba(255, 255, 255, 0.08);
    border: none;
    border-radius: 50%;
    cursor: pointer;
    transition: background 0.15s ease;
  }

  .sound__mute:hover {
    background: rgba(255, 255, 255, 0.16);
  }

  .sound__mute[aria-pressed='true'] {
    background: rgba(239, 35, 60, 0.25);
  }

  .sound__slider {
    width: 7rem;
    accent-color: var(--color-accent);
    cursor: pointer;
  }

  .sound__value {
    min-width: 3.2rem;
    font-size: 0.8rem;
    font-variant-numeric: tabular-nums;
    color: var(--color-text-dim);
    text-align: right;
  }
</style>
