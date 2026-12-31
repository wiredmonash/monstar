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

# If there's no previous deployment SHA, always deploy.
if [[ -z "$VERCEL_GIT_PREVIOUS_SHA" ]]; then
  echo "No previous deployment found. Proceeding with deployment."
  exit 1
fi

echo "Comparing $VERCEL_GIT_PREVIOUS_SHA (previous) with $VERCEL_GIT_COMMIT_SHA (current)..."

# Check if anything that Vercel builds was changed.
# A plain name matches only at the repo root; glob and **/ match any folder.
if git diff "$VERCEL_GIT_PREVIOUS_SHA" "$VERCEL_GIT_COMMIT_SHA" --quiet -- . \
  ':(exclude)*.md' \
  ':(exclude)*.drawio' \
  ':(exclude)*.dio' \
  ':(exclude,glob)**/LICENSE' \
  ':(exclude,glob)**/.gitignore' \
  ':(exclude).gitattributes' \
  ':(exclude).prettierrc*' \
  ':(exclude,glob)**/.prettierignore' \
  ':(exclude).editorconfig' \
  ':(exclude,glob)**/processed_units.json' \
  ':(exclude,glob)**/.env.template' \
  ':(exclude).mcp.json' \
  ':(exclude).claude/**' \
  ':(exclude,glob)**/.vscode/**' \
  ':(exclude).idea/**' \
  ':(exclude).docs/**' \
  ':(exclude)key-service/**'; then
  echo "Nothing that Vercel builds has changed. Skipping deployment."
  exit 0
else
  echo "Code changes detected. Proceeding with deployment."
  exit 1
fi
