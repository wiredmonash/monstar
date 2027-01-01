#!/bin/bash

# Determines which git files changes will trigger deployment on Vercel.
# Exit 0 = Skip deployment
# Exit 1 = Proceed with deployment

echo "Checking if deployment should proceed..."

# Always skip Dependabot branches. Previews can write to the development
# database, and nobody has reviewed the dependency code these branches bring in.
if [[ "$VERCEL_GIT_COMMIT_REF" == dependabot/* ]]; then
  echo "Dependabot branch. Skipping deployment."
  exit 0
fi

previous="$VERCEL_GIT_PREVIOUS_SHA"

# A branch's first push has no previous deployment, so compare it with main.
if [[ -z "$previous" && "$VERCEL_ENV" == preview ]] &&
  git fetch --quiet --depth=1 https://github.com/wiredmonash/monstar.git main; then
  previous="$(git rev-parse FETCH_HEAD)"
fi

if [[ -z "$previous" ]]; then
  echo "Nothing to compare with. Proceeding with deployment."
  exit 1
fi

echo "Comparing $previous (previous) with $VERCEL_GIT_COMMIT_SHA (current)..."

# Only these paths reach the site. A new folder at the repo root never deploys.
# A plain name matches only at the repo root; glob and **/ match any folder.
if git diff "$previous" "$VERCEL_GIT_COMMIT_SHA" --quiet -- \
  frontend backend vercel.json \
  ':(exclude)*.md' \
  ':(exclude)*.spec.ts' \
  ':(exclude)*.test.ts' \
  ':(exclude)backend/scrapers/**' \
  ':(exclude,glob)**/Dockerfile.dev' \
  ':(exclude,glob)**/.dockerignore' \
  ':(exclude,glob)**/.gitignore' \
  ':(exclude,glob)**/.prettierignore' \
  ':(exclude,glob)**/processed_units.json' \
  ':(exclude,glob)**/.env.template' \
  ':(exclude,glob)**/.vscode/**'; then
  echo "Nothing that Vercel builds has changed. Skipping deployment."
  exit 0
else
  echo "Code changes detected. Proceeding with deployment."
  exit 1
fi
