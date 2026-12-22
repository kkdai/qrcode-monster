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

# Cloud Build runs the deploy, so its account needs to build, to deploy and to run as ACCOUNT.
if $DRY_RUN; then
  BUILDER='CLOUD_BUILD_SERVICE_ACCOUNT'
  echo '? gcloud builds get-default-service-account'
else
  BUILDER=$(gcloud builds get-default-service-account --project="$PROJECT")
  BUILDER=${BUILDER##*/}
fi
for role in roles/cloudbuild.builds.builder roles/run.admin; do
  run gcloud projects add-iam-policy-binding "$PROJECT" \
    --member="serviceAccount:$BUILDER" --role="$role" --condition=None --format=none
done
retry run gcloud iam service-accounts add-iam-policy-binding "$ACCOUNT" --project="$PROJECT" \
  --member="serviceAccount:$BUILDER" --role=roles/iam.serviceAccountUser --format=none

run gcloud builds submit --project="$PROJECT" --config=cloudbuild.yaml .

if $DRY_RUN; then
  URL='SERVICE_URL'
  echo "? gcloud run services describe $NAME --format=value(status.url)"
else
  URL=$(gcloud run services describe "$NAME" --project="$PROJECT" --region="$REGION" --format='value(status.url)')
fi
run curl --fail --silent --show-error --retry 5 --retry-delay 3 --retry-all-errors "$URL/api/health"
printf '\n'
$DRY_RUN || echo "deployed: $URL"
