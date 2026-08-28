# Larder

A mobile-first daily food and macro tracker. Type in what you ate and Claude
estimates the calories and macros for you — no manual number-crunching
required (though you can always enter or correct numbers by hand).

This is a static frontend (`index.html`) plus one small serverless function
(`api/estimate.js`) that calls the Anthropic API. It's built to deploy on
[Vercel](https://vercel.com) for free.

## One-time setup (about 10 minutes)

### 1. Get an Anthropic API key

1. Go to [console.anthropic.com](https://console.anthropic.com) and sign in
   or create an account.
2. Add a small amount of credit under **Billing** (a few dollars covers a
   very large number of estimates — each request costs a fraction of a
   cent).
3. Go to **API Keys**, create a new key, and copy it somewhere safe. You
   won't be able to see it again after this.

### 2. Deploy to Vercel

1. Go to [vercel.com](https://vercel.com) and sign in with your GitHub
   account.
2. Click **Add New → Project**, and import this repository
   (`larder`) from your GitHub account.
3. Before clicking Deploy, open **Environment Variables** and add two:
   - `ANTHROPIC_API_KEY` — the key you copied in step 1.
   - `APP_SECRET` — paste exactly this value:
     `_YEdu4-I2QU0AjulCbsvQPtEIvXTX2lh`
     (This just keeps random visitors from hammering your estimate endpoint
     and running up your API bill — it's already baked into the app's code,
     so it must match exactly.)
4. Click **Deploy**. After a minute or two you'll get a live URL like
   `https://larder-yourname.vercel.app`.

### 3. Add it to your phone

Open the deployed URL in Safari (iPhone) or Chrome (Android):

- **iPhone:** tap the Share icon → **Add to Home Screen**.
- **Android:** tap the ⋮ menu → **Add to Home Screen** (or you may see an
  automatic "Install app" prompt).

It'll appear as its own icon and open full-screen, like a regular app.

## Using it

- Tap the **+** button on the Today tab, type what you ate (e.g. "two eggs
  and toast with butter") and/or tap **add a photo** to snap or upload a
  picture of it, pick the meal, and tap **Estimate & log**. Claude estimates
  the calories and macros for you — text-based entries get a sparkle icon,
  photo-based ones get a small camera icon.
- Don't want an estimate for something? Tap **Enter numbers myself instead**
  on the same screen.
- Tap any logged entry to edit or correct it.
- The **Trends** tab shows calories and macros over the last 7, 14, or 30
  days, plus a "7 days straight" card whenever the last week is fully logged.
- **Settings** lets you set your daily calorie/macro targets, see your streak
  and badges, and clear your data.

## Streaks, badges, and sparkle points

Logging a day (any day — doesn't matter what or how much) extends your
streak, at 3/7/14/30/60/100/200/365 days you get a little celebration, and
every entry earns a sparkle point. On purpose, none of it is tied to
calories, macros, or hitting your targets — there's no reward for
restriction and no penalty for going over. It only tracks whether you showed
up. Missing a single day doesn't reset you either: the app banks one "streak
freeze" that auto-covers a missed day, and you earn another every time you
complete a full week.

## Notes

- All entries are stored locally in your phone's browser storage. There's
  no account and no server-side database — if you clear your browser data
  or switch devices, you start a fresh log. (If you outgrow this later, a
  real database is a natural next step.)
- Estimates are just that — estimates. They're a fast starting point, not a
  substitute for a nutrition label when precision matters.
- Your Anthropic API key only ever lives in Vercel's environment variables;
  it's never exposed in the app's code that ships to the browser.

## Local development

```
npm install -g vercel
vercel dev
```

This runs the site and the `/api/estimate` function together on
`localhost`. You'll be prompted to link the project and can set the same
two environment variables locally (or create a `.env.local` file with
`ANTHROPIC_API_KEY=...` and `APP_SECRET=...`).
