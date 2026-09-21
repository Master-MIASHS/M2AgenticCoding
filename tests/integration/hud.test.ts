import { render, screen } from '@testing-library/svelte';
import Hud from '../../src/app/Hud.svelte';

// @vitest-environment jsdom

describe('Hud', () => {
  it('renders correctly', () => {
    render(Hud);
    expect(screen.getByText('HUD')).toBeInTheDocument();
  });
});