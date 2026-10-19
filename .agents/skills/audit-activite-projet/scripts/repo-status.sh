#!/usr/bin/env bash
# repo-status.sh — instantané du dépôt (à exécuter en DÉBUT d'audit, et à ré-exécuter en cas de doute).
# Usage: repo-status.sh [owner/repo]
set -euo pipefail
source "$(cd "$(dirname "$0")" && pwd)/lib.sh"

usage() {
  echo "Usage: repo-status.sh [owner/repo]"
  echo "  default_branch, dernier push (pushed_at), et heure UTC actuelle."
  echo "  Repo par défaut: détecté depuis git remote origin."
  echo ""
  echo "  À exécuter en tout DÉBUT d'audit pour dater le rapport, et à ré-exécuter si deux appels"
  echo "  successifs d'un même script d'agrégation donnent des chiffres différents: si pushed_at a"
  echo "  changé entre les deux, le dépôt est actif EN CE MOMENT (des étudiants poussent pendant l'audit)"
  echo "  — la divergence est réelle, ce n'est pas un bug du script. Dans ce cas: garder le DERNIER"
  echo "  instantané comme référence du rapport, mentionner l'heure du snapshot, et ne pas perdre de"
  echo "  temps à débugger le script ou à reconstruire la commande gh/jq à la main."
}

if [[ "${1:-}" == "-h" || "${1:-}" == "--help" ]]; then
  usage
  exit 0
fi
require_gh
OWNER_ARG="${1:-}"; REPO_ARG="${2:-}"
resolve_repo "$OWNER_ARG" "$REPO_ARG"
now="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
gh api "repos/$OWNER/$REPO" --jq '{owner: .owner.login, repo: .name, default_branch, pushed_at}'
echo "checked_at (UTC): $now"
