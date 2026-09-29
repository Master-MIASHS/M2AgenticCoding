#!/usr/bin/env bash
# issue-comments-all.sh — commentaires de TOUTES les issues, auteur + numéro d'issue inclus.
# Usage: issue-comments-all.sh [owner/repo] [--login LOGIN] [--limit N]
set -euo pipefail
source "$(cd "$(dirname "$0")" && pwd)/lib.sh"

usage() {
  echo "Usage: issue-comments-all.sh [owner/repo] [--login LOGIN] [--limit N]"
  echo "  Boucle sur toutes les issues (PRs exclues) et affiche {issue, user, date, body} par commentaire."
  echo "  --login optionnel: ne garder que les commentaires de ce compte."
  echo "  Complète aggregate-issue-comments.sh (qui ne donne que des totaux par auteur, pas le détail"
  echo "  par issue) SANS avoir à écrire une requête GraphQL à la main."
  echo "  Vérifier rate-limit.sh avant si le repo a beaucoup d'issues."
  echo "  Repo par défaut: détecté depuis git remote origin."
}

require_gh
parse_repo_args "$@"
list=$(gh api "repos/$OWNER/$REPO/issues?state=all&per_page=$LIMIT" --jq '.[] | select(.pull_request == null) | .number')
for n in $list; do
  gh api "repos/$OWNER/$REPO/issues/$n/comments?per_page=100" \
    --jq ".[] | $(login_jq_filter '.user.login') | {issue: $n, user: .user.login, date: .created_at, body: .body[0:160]}" 2>/dev/null \
    || echo "(échec sur l'issue $n)" >&2
done
