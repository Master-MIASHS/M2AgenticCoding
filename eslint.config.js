import svelte from 'eslint-plugin-svelte';
import typescript from 'typescript-eslint';

export default [
  { ignores: ['dist/**'] },
  ...typescript.configs.recommended,
  ...svelte.configs['flat/recommended'],
  {
    files: ['**/*.svelte'],
    languageOptions: {
      parserOptions: {
        parser: typescript.parser,
      },
    // Sans ça, <script lang="ts"> des .svelte est parsé en JS et `interface` plante.
    files: ['**/*.svelte'],
    languageOptions: {
      parserOptions: { parser: typescript.parser },
    },
  },
  {
    rules: {
      // Ajoutez vos règles personnalisées ici
    }
  }
];
