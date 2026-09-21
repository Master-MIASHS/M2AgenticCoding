#!/usr/bin/env bash
# identities.sh — mapping login GitHub <-> profil <-> identités Git locales, en un seul appel.
# Usage: identities.sh [owner/repo] [--limit N]
set -euo pipefail
source "$(cd "$(dirname "$0")" && pwd)/lib.sh"

usage() {
  echo "Usage: identities.sh [owner/repo] [--limit N]"
  echo "  Remplace la boucle manuelle 'collaborators.sh puis user.sh par login' + le dépouillement"
  echo "  séparé de 'git log --all' : un seul appel donne les deux tables nécessaires pour associer"
  echo "  un alias GitHub à un nom réel."
  echo ""
  echo "  1) Pour chaque collaborateur: login, nom de profil (souvent vide), date de création du compte."
  echo "  2) Chaque identité Git locale distincte (nom + email) vue sur toutes les branches, avec son"
  echo "     nombre de commits — à rapprocher des logins ci-dessus par email/nom (l'auteur d'un commit"
  echo "     n'est PAS forcément le login GitHub : croiser les deux tables à la main reste nécessaire,"
  echo "     mais les deux sources sont maintenant côte à côte dans une seule sortie)."
  echo "  Repo par défaut: détecté depuis git remote origin."
}

require_gh
require_git
parse_repo_args "$@"

echo "## Collaborateurs (login + profil GitHub)"
gh api "repos/$OWNER/$REPO/collaborators?per_page=$LIMIT" --jq '.[].login' | while read -r login; do
  gh api "users/$login" --jq '{login, name, created_at}' 2>/dev/null \
    || printf '{"login": "%s", "error": "lookup failed"}\n' "$login"
done

echo
echo "## Identités Git locales (nom + email, comptées sur 'git log --all')"
git fetch --all --quiet 2>/dev/null || true
git log --all --format='%an <%ae>' | sort | uniq -c | sort -rn
