#!/usr/bin/env bash
# Creates whatever is missing in the Google Cloud project, then builds and deploys. Safe to re-run.
set -euo pipefail

REGION=asia-east1
NAME=qrcode-monster # service, Artifact Registry repo, Firestore database and service account

usage() {
  echo "usage: scripts/deploy.sh [--dry-run] [PROJECT_ID]"
  echo "PROJECT_ID defaults to the project in gcloud config."
}

DRY_RUN=false
PROJECT=
for arg in "$@"; do
  case $arg in
    --dry-run) DRY_RUN=true ;;
    -h | --help) usage; exit 0 ;;
    -*) usage >&2; exit 2 ;;
    *) PROJECT=$arg ;;
  esac
done
[ -n "$PROJECT" ] || PROJECT=$(gcloud config get-value project 2>/dev/null || true)
if [ -z "$PROJECT" ] || [ "$PROJECT" = "(unset)" ]; then
  usage >&2
  exit 2
fi

cd "$(dirname "$0")/.."

ACCOUNT="$NAME@$PROJECT.iam.gserviceaccount.com"

# Prints a command, and runs it unless this is a dry run.
run() {
  printf '+'
  printf ' %q' "$@"
  printf '\n'
  $DRY_RUN || "$@"
}

# True when the resource exists. A dry run cannot ask, so it shows the creation commands.
exists() {
  printf '? %s\n' "$*"
  ! $DRY_RUN && "$@" >/dev/null 2>&1
}

# A new service account takes a while to be visible to IAM.
retry() {
  local attempt
  for attempt in 1 2 3 4 5; do
    "$@" && return 0
    sleep $((attempt * 3))
  done
  "$@"
}

echo "project: $PROJECT, region: $REGION"

run gcloud services enable --project="$PROJECT" \
  run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com \
  firestore.googleapis.com iam.googleapis.com

if ! exists gcloud artifacts repositories describe "$NAME" --project="$PROJECT" --location="$REGION"; then
  run gcloud artifacts repositories create "$NAME" --project="$PROJECT" --location="$REGION" \
    --repository-format=docker
fi

if ! exists gcloud firestore databases describe --project="$PROJECT" --database="$NAME"; then
  run gcloud firestore databases create --project="$PROJECT" --database="$NAME" \
    --location="$REGION" --type=firestore-native
fi

if ! exists gcloud iam service-accounts describe "$ACCOUNT" --project="$PROJECT"; then
  run gcloud iam service-accounts create "$NAME" --project="$PROJECT" --display-name="QR Code Monster server"
fi

# The server may read and write this one database and nothing else.
retry run gcloud projects add-iam-policy-binding "$PROJECT" \
  --member="serviceAccount:$ACCOUNT" --role=roles/datastore.user \
  --condition="expression=resource.name==\"projects/$PROJECT/databases/$NAME\",title=$NAME-database" \
  --format=none

TAG=$(date -u +%Y%m%d-%H%M%S)
IMAGE="$REGION-docker.pkg.dev/$PROJECT/$NAME/server:$TAG"

if ! run gcloud builds submit --project="$PROJECT" --config=cloudbuild.yaml --substitutions="_TAG=$TAG" .; then
  cat >&2 <<MESSAGE

The build failed; nothing was deployed. If the log shows that pushing the image was denied, the
Cloud Build service account may not write to the Artifact Registry repo "$NAME". This script does
not grant it. Find the account and ask a project admin to give it roles/artifactregistry.writer
on that repo:
  gcloud builds get-default-service-account --project=$PROJECT
MESSAGE
  exit 1
fi

# Battle rooms live in memory, so there can only be one instance.
# A WebSocket holds a request slot for as long as it is open, hence the high concurrency.
# The label lets a billing budget count this service alone.
# --update-env-vars keeps variables set by hand, such as EVENT_PUBLIC_KEYS
# and OFFICIAL_ORIGINS (the service's other address, so its QR codes are recognised).
run gcloud run deploy "$NAME" --project="$PROJECT" --region="$REGION" \
  --image="$IMAGE" \
  --service-account="$ACCOUNT" \
  --allow-unauthenticated \
  --port=8080 \
  --max-instances=1 \
  --min-instances=0 \
  --concurrency=1000 \
  --timeout=3600 \
  --session-affinity \
  --labels="app=$NAME" \
  --update-env-vars="NODE_ENV=production,FIRESTORE_DATABASE=$NAME"

if $DRY_RUN; then
  URL='SERVICE_URL'
  echo "? gcloud run services describe $NAME --format=value(status.url)"
else
  URL=$(gcloud run services describe "$NAME" --project="$PROJECT" --region="$REGION" --format='value(status.url)')
fi
run curl --fail --silent --show-error --retry 5 --retry-delay 3 --retry-all-errors "$URL/api/health"
printf '\n'
$DRY_RUN || echo "deployed: $URL"
