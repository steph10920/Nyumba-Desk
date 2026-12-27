# Backing up the database

Needs the Supabase CLI and Docker Desktop. Run in the project folder:

    supabase login
    supabase link --project-ref YOUR_PROJECT_REF
    supabase db dump -f supabase/schema.sql          # tables, functions, access rules: commit this
    mkdir backups
    supabase db dump --data-only -f backups/data.sql  # tenant data: keep private, never commit

Repeat the data dump regularly and store it somewhere other than this computer.
Also check Database > Backups in the Supabase dashboard to see what your plan keeps.
