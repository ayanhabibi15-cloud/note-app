# Fuel

A small installable app for tracking **calories eaten and burned**, **protein**,
and **body weight**. It's a web app (PWA) in [`docs/`](docs): vanilla HTML, CSS
and JavaScript, no build step, no account, no server. Your data stays on your
device.

## Features

- **Daily calorie budget** from your profile (age, height, weight, sex, daily
  steps and goal) using the Mifflin-St Jeor equation. Steps are converted to
  calories and added on top of a resting baseline.
- **Food log** with calories and protein per item, by meal, with one-tap
  re-adding of recent foods.
- **Exercise log**: pick an activity and minutes and it estimates calories burned
  (MET × weight × hours), or enter your own number. Logged exercise adds to that
  day's allowance.
- **Protein tracking** against a daily goal (defaults to 1.6 g per kg of body
  weight; set your own in Profile).
- **Weight log** with a trend chart and change since your first weigh-in. Your
  latest weigh-in feeds the calorie and exercise maths automatically.
- **7-day charts** for net calories and protein.
- **Backup export/import (JSON)**, CSV export, and works offline once loaded.

The budget and burn figures are estimates, not medical advice.

## Put it on your phone

1. On github.com open **Settings → Pages**, set Source to *Deploy from a
   branch*, pick the branch this code is on, choose the **`/docs`** folder and
   save. Wait a minute or two.
2. Open the URL GitHub shows (`https://<your-username>.github.io/note-app/`) on
   your phone.
3. iPhone/iPad: Safari → Share → **Add to Home Screen**. Android: Chrome menu →
   **Install app**.

## Your data

Everything is stored in the browser's local storage on the device you use, so it
doesn't sync between devices and clearing the browser's site data would remove
it. Use **Profile → Export backup** now and then; the file can be restored with
**Import backup**, including on another device.

## Running it locally

```
cd docs && python3 -m http.server 8000
```

Then open `http://localhost:8000`. (The offline service worker only runs over
http, not from a `file://` URL; the app itself works either way.)
