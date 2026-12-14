#!/usr/bin/env bash
# Generate the synthetic data and load it into MongoDB, or remove it again.
# Unless --wipe is given, only synthetic documents are ever removed.
#
# synthetic-data/data is git ignored, so it is generated first, with node, or
# in the service's development image if node is not installed. The
# wahis-outbreaks dataset is copied from apha-insights-ingestion's synthetic
# data, so generate that first, or it is skipped.
#
# Usage: npm run synthetic:seed [-- options]
#
#   --clear           remove the synthetic documents and load nothing
#   --only <dataset>  risk-assessments or wahis-outbreaks (default: both)
#   --wipe            delete every document in each collection first
#   --no-generate     load data/ as it is, e.g. data generated on another
#                     machine
#   --help
#
# Environment:
#   MONGO_URI       default: mongodb://localhost:27017/
#   MONGO_DATABASE  default: the database named in manifest.json
#
# Start the API first: it applies the collection validators, and the loader
# refuses to load into a collection without one.
#
# Uses mongosh if it is installed. Otherwise it runs mongosh from the mongo
# image in a throwaway container.
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(dirname "$DIR")"
WAHIS_FROM="$(dirname "$REPO_ROOT")/apha-insights-ingestion/synthetic-data"
DEV_IMAGE="${DEV_IMAGE:-apha-risk-insights-backend-development}"
MONGO_URI="${MONGO_URI:-mongodb://localhost:27017/}"
MONGO_IMAGE="${MONGO_IMAGE:-mongo:7.0.28}"
LOADER=lib/load-mongo.mongosh.js

die() {
  echo "Error: $*" >&2
  exit 1
}

mode=seed
generate=true
only=
wipe=
while [[ $# -gt 0 ]]; do
  case "$1" in
    --clear) mode=clear ;;
    --wipe) wipe=1 ;;
    --no-generate) generate=false ;;
    --only)
      [[ $# -ge 2 ]] || die "--only needs a dataset name"
      only="$2"
      shift
      ;;
    -h | --help)
      # Print the comment block at the top of this file
      awk 'NR > 1 { if (!/^#/) exit; sub(/^# ?/, ""); print }' "$0"
      exit 0
      ;;
    *) die "Unknown option: $1" ;;
  esac
  shift
done

# Synthetic data must never reach production
[[ "${ENVIRONMENT:-local}" != prod ]] || die "Refusing to run with ENVIRONMENT=prod"

generate_data() {
  if [[ -z "${SYNTHETIC_USE_DOCKER:-}" ]] && command -v node >/dev/null 2>&1; then
    node "$DIR/generate.js"
    return
  fi
  command -v docker >/dev/null 2>&1 || die "Install node or Docker to generate the data"
  docker image inspect "$DEV_IMAGE" >/dev/null 2>&1 ||
    die "No $DEV_IMAGE image. Install node, or run npm run docker:build"
  # The generator imports src/ and its dependencies, so this folder is mounted
  # next to the image's own src/ and node_modules/ in /home/node. The
  # generator looks for the sibling repo two levels above its own folder, so
  # the ingestion folder is mounted at /home/apha-insights-ingestion. It may
  # not exist, in which case the WAHIS outbreaks are left out
  local app=/home/node
  local wahis_volume=()
  [[ ! -d "$WAHIS_FROM" ]] ||
    wahis_volume=(--volume "$WAHIS_FROM:/home/apha-insights-ingestion/synthetic-data:ro")
  docker run --rm \
    --user "$(id -u):$(id -g)" \
    --volume "$DIR:$app/synthetic-data" \
    ${wahis_volume[@]+"${wahis_volume[@]}"} \
    --entrypoint node \
    "$DEV_IMAGE" "$app/synthetic-data/generate.js"
}

# Clearing reads the dataset list from the manifest, so generate for that too
if [[ "$generate" = true ]]; then
  generate_data
fi

[[ -f "$DIR/manifest.json" ]] || die "No manifest in $DIR. Run npm run synthetic:generate"

export SYNTHETIC_MODE="$mode" SYNTHETIC_ONLY="$only" SYNTHETIC_WIPE="$wipe"

if command -v mongosh >/dev/null 2>&1 && [[ -z "${SYNTHETIC_USE_DOCKER:-}" ]]; then
  SYNTHETIC_DIR="$DIR" mongosh "$MONGO_URI" --quiet --file "$DIR/$LOADER"
else
  command -v docker >/dev/null 2>&1 || die "Install mongosh or Docker"
  # Inside a container, localhost is the container itself
  CONTAINER_URI="$(echo "$MONGO_URI" | sed -E 's#//(localhost|127\.0\.0\.1)#//host.docker.internal#')"
  docker run --rm \
    --add-host=host.docker.internal:host-gateway \
    --volume "$DIR:/synthetic-data:ro" \
    --env SYNTHETIC_DIR=/synthetic-data \
    --env SYNTHETIC_MODE --env SYNTHETIC_ONLY --env SYNTHETIC_WIPE \
    --env MONGO_DATABASE \
    "$MONGO_IMAGE" \
    mongosh "$CONTAINER_URI" --quiet --file "/synthetic-data/$LOADER"
fi
