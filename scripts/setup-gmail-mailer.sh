#!/usr/bin/env bash
# One-time GCP setup for keyless enquiry email (see docs/email-sending.md). Idempotent.
# Creates no service-account keys and grants no project-wide roles.
#   gcloud auth login parthsagar@cognaitive.in   # if the session expired
#   bash scripts/setup-gmail-mailer.sh
set -euo pipefail

PROJECT_ID="${PROJECT_ID:-emails-514511}"
TEAM="pscognaitive-6909s-projects"
POOL="vercel"
PROVIDER="vercel-cognaitive"
SUBJECT="owner:${TEAM}:project:cognaitive:environment:production"
SA="site-mailer@${PROJECT_ID}.iam.gserviceaccount.com"
g() { gcloud --project="$PROJECT_ID" --quiet "$@"; }

if ! gcloud projects describe "$PROJECT_ID" >/dev/null 2>&1; then
  echo "GCP project '$PROJECT_ID' not found or not accessible. This script does not create projects." >&2
  echo "Create or select the project in the Google Cloud console, then re-run with PROJECT_ID=<project-id>." >&2
  exit 1
fi
NUM="$(gcloud projects describe "$PROJECT_ID" --format='value(projectNumber)')"

g services enable gmail.googleapis.com iamcredentials.googleapis.com sts.googleapis.com iam.googleapis.com

echo "--- Effective org policy: iam.workloadIdentityPoolProviders"
g resource-manager org-policies describe iam.workloadIdentityPoolProviders --effective || true

g iam service-accounts describe "$SA" >/dev/null 2>&1 ||
  g iam service-accounts create site-mailer --display-name="Website mailer (keyless; Gmail send via DWD)"

g iam workload-identity-pools describe "$POOL" --location=global >/dev/null 2>&1 ||
  g iam workload-identity-pools create "$POOL" --location=global --display-name="Vercel"

PROVIDER_FLAGS=(
  --location=global --workload-identity-pool="$POOL"
  --issuer-uri="https://oidc.vercel.com/${TEAM}"
  --allowed-audiences="https://vercel.com/${TEAM}"
  --attribute-mapping="google.subject=assertion.sub"
  --attribute-condition="assertion.sub == '${SUBJECT}'"
)
if g iam workload-identity-pools providers describe "$PROVIDER" --location=global --workload-identity-pool="$POOL" >/dev/null 2>&1; then
  g iam workload-identity-pools providers update-oidc "$PROVIDER" "${PROVIDER_FLAGS[@]}"
else
  g iam workload-identity-pools providers create-oidc "$PROVIDER" --display-name="Vercel cognaitive production" "${PROVIDER_FLAGS[@]}"
fi

PRINCIPAL="principal://iam.googleapis.com/projects/${NUM}/locations/global/workloadIdentityPools/${POOL}/subject/${SUBJECT}"
for ROLE in roles/iam.workloadIdentityUser roles/iam.serviceAccountTokenCreator; do
  g iam service-accounts add-iam-policy-binding "$SA" --member="$PRINCIPAL" --role="$ROLE" --condition=None >/dev/null
done

echo "--- Keys on $SA (user-managed; must be empty):"
g iam service-accounts keys list --iam-account="$SA" --managed-by=user
echo "--- Vercel Production env vars:"
echo "GCP_PROJECT_NUMBER=$NUM"
echo "GCP_WIF_POOL_ID=$POOL"
echo "GCP_WIF_PROVIDER_ID=$PROVIDER"
echo "GCP_MAILER_SA_EMAIL=$SA"
echo "--- Domain-wide delegation Client ID: $(g iam service-accounts describe "$SA" --format='value(uniqueId)')"
