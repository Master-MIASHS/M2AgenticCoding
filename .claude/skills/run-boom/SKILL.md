---
name: run-boom
description: Launch the BOOM! app (Vite dev server), check it renders with a headless screenshot, and stop it. Use when asked to run, start, preview or screenshot the app.
---

# Lancer BOOM!

Application Vite statique, sans backend. Port par défaut : `5173`.

## Lancer

```bash
lsof -ti:5173 -sTCP:LISTEN | xargs -r kill 2>/dev/null   # libère le port si besoin
npm run dev > /tmp/boom-dev.log 2>&1 &
i=0; until curl -sf http://localhost:5173 >/dev/null || [ $i -ge 30 ]; do sleep 1; i=$((i+1)); done
curl -sf http://localhost:5173 >/dev/null && echo READY || cat /tmp/boom-dev.log
```

Ne pas utiliser `timeout` : absent de macOS. Ne pas faire `sleep 5` : poller le port.

## Vérifier visuellement

`chromium-cli` n'est pas installé. Utiliser Playwright via le cache npx :

```bash
npx --no-install playwright screenshot http://localhost:5173 /tmp/boom-screenshot.png
```

Puis lire l'image. Une page blanche est normale tant que `src/app/App.svelte` ne monte aucun écran (placeholder). Regarder aussi `/tmp/boom-dev.log` pour les erreurs Vite.

## Arrêter

```bash
lsof -ti:5173 -sTCP:LISTEN | xargs -r kill
```

Ne pas utiliser `pkill -f` (peut tuer la session).

## Vérifications avant PR

`npm run check` et `npm run build` doivent passer. `npm run lint` et `npm run test` peuvent échouer pour des raisons de setup connues (voir skill `boom-pr-workflow`).
