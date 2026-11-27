import { render, screen } from '@testing-library/svelte';
import Hud from '../../src/app/Hud.svelte';

// @vitest-environment jsdom

describe('Hud', () => {
  it('renders correctly', () => {
    render(Hud);
    // Chrono du temps écoulé : il démarre à 0:00 (le Core n'a pas de limite de temps).
    expect(screen.getByText('0:00')).toBeTruthy();
  });
});
