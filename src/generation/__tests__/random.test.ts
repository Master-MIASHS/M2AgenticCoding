import { generateRandomMap } from '../algorithms/random';
import { testAlgorithmContract } from './testAlgorithmContract';

// Applique le harnais commun à l'algo "Aléatoire". Même genre d'appel,
// une ligne, pour Omia (prim), Akil (dfs) et Moustapha (cellularAutomata)
// une fois que testAlgorithmContract existe sur main.
testAlgorithmContract('random', generateRandomMap);
