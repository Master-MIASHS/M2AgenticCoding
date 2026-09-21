import svelte from 'eslint-plugin-svelte';
import typescript from 'typescript-eslint';

export default [
  ...typescript.configs.recommended,
  ...svelte.configs['flat/recommended'],
  {
    rules: {
      // Ajoutez vos règles personnalisées ici
    }
  }
];