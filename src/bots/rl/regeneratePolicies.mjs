// Régénère les politiques RL figées (src/bots/rl/policies/*.ts).
//
//   npm run rl:regen            réécrit les six fichiers
//   npm run rl:regen -- --check n'écrit rien, échoue si un fichier diffère
//
// À lancer après tout changement qui fait échouer « est reproductible à
// l'identique » dans src/bots/__tests__/rl.test.ts : récompense, scénario,
// discrétisation, ou règle du Core (l'entraînement joue le vrai Core).
// L'entraînement est déterministe : sans changement de code, les fichiers
// sont réécrits à l'octet près.
//
// Le module TypeScript (policyFile.ts) est chargé par Vite, déjà dépendance
// du projet : aucun outil supplémentaire (tsx, ts-node) n'est requis.

import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const root = resolve(fileURLToPath(new URL('.', import.meta.url)), '../../..')
const check = process.argv.includes('--check')

const server = await createServer({
  root,
  configFile: false,
  logLevel: 'error',
  appType: 'custom',
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
})

let differences = 0
try {
  const { renderAllPolicyFiles } = await server.ssrLoadModule('/src/bots/rl/policyFile.ts')
  for (const [path, content] of renderAllPolicyFiles()) {
    const absolute = resolve(root, path)
    const before = await readFile(absolute, 'utf8').catch(() => null)
    const same = before === content
    if (!same) differences += 1
    if (check) {
      console.log(`${same ? 'identique' : 'DIFFÉRENT'}  ${path}`)
    } else {
      if (!same) await writeFile(absolute, content)
      console.log(`${same ? 'inchangé ' : 'régénéré '}  ${path}`)
    }
  }
} finally {
  await server.close()
}

if (check && differences > 0) {
  console.error(`${differences} politique(s) à régénérer : npm run rl:regen`)
  process.exit(1)
}
