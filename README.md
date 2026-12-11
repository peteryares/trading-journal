# Simple Trading Journal

A focused journal for writing about individual trades and attaching screenshots. Built with React, TypeScript, and Vite.

## Run locally

1. Install Node.js (version 18 or newer).
2. In this project folder, run `npm install`.
3. Run `npm run dev` and open the local address printed in the terminal.
4. Run `npm run build` to create a production build.

## Included

- Create, edit, search, and delete journal entries.
- Record a title, date, market, outcome, and thoughts about each trade.
- Attach screenshots by pasting (Ctrl+V), dragging, or choosing a file. Click one to view it full size.
- Responsive layout for desktop and mobile.

## Supabase setup (free plan)

1. Create a project at supabase.com.
2. In the dashboard open **SQL Editor**, paste the contents of `supabase/setup.sql`, and click **Run**.
3. Copy `.env.example` to `.env` and fill in the Project URL and anon public key from **Project Settings → API**.
4. Run `npm run dev`.

## Data and privacy

Each trader signs up with their own email and password. Entries are stored in a Supabase database and screenshots in a private storage bucket. Row Level Security ensures each trader can only see and change their own entries and screenshots. Screenshots are shrunk and converted to WebP before upload so the free 1 GB of storage lasts longer.
