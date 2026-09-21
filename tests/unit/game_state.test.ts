import { render } from "@testing-library/svelte";
import Hud from "../../src/app/Hud.svelte";

// @vitest-environment jsdom

// Test de fumée : le composant Hud (placeholder pour l'instant) doit monter
// sans crasher. Les assertions sur le contenu attendent l'implémentation
// réelle de l'équipe Svelte/Application.
describe("Hud", () => {
  it("mounts without crashing", () => {
    const { container } = render(Hud);
    expect(container).toBeTruthy();
  });
});
