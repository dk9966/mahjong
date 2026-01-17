#!/bin/bash
set -e
cd "$(dirname "$0")/.."

if ! command -v supabase &> /dev/null; then
    echo "Install Supabase CLI: brew install supabase/tap/supabase"
    exit 1
fi

if ! docker info &> /dev/null 2>&1; then
    echo "Start Docker first"
    exit 1
fi

[ ! -L "supabase/.env" ] && ln -sf ../.env.local supabase/.env
[ ! -L "client/.env.local" ] && ln -sf ../.env.local client/.env.local

echo "Starting Supabase..."
supabase start

echo "Running migrations..."
supabase db reset --no-seed

STATUS=$(supabase status 2>/dev/null)
API_URL=$(echo "$STATUS" | grep "Project URL" | awk -F'│' '{print $3}' | xargs)
ANON_KEY=$(echo "$STATUS" | grep "Publishable" | awk -F'│' '{print $3}' | xargs)

# Fallback for older CLI format
if [ -z "$API_URL" ]; then
    API_URL=$(echo "$STATUS" | grep "API URL" | awk -F'│' '{print $3}' | xargs)
fi
if [ -z "$ANON_KEY" ]; then
    ANON_KEY=$(echo "$STATUS" | grep "anon key" | awk -F'│' '{print $3}' | xargs)
fi

if [ -z "$API_URL" ] || [ -z "$ANON_KEY" ]; then
    echo "Could not extract Supabase credentials. Run 'supabase status' manually."
    exit 1
fi

cat > .env.local << EOF
NEXT_PUBLIC_SUPABASE_URL=$API_URL
NEXT_PUBLIC_SUPABASE_ANON_KEY=$ANON_KEY
EOF

echo ""
echo "Done! Run 'pnpm dev' to start."
echo "Supabase Studio: http://localhost:54323"
