# Planogram app (first version)

Plain HTML, CSS and JavaScript. No build step and no install.

## Run it

The app loads its product data with `fetch`, so open it through a small web server rather than double-clicking `index.html`:

```
cd planogram-app
python3 -m http.server 8000
# then open http://localhost:8000
```

Any static host works too (GitHub Pages, Netlify, Vercel, S3).

## Shared saving (Supabase) and going live

Without setup the app saves in each browser only. To share layouts and the endcap across all stores:

1. Create a free project at supabase.com.
2. In the SQL Editor, run `supabase/setup.sql`. Then add each staff email:
   `insert into public.staff (email) values ('name@example.com');`
3. Under Authentication → Users → Add user, create each person's login (email + password, auto-confirm).
   Under Authentication → Sign In / Providers, turn off "Allow new users to sign up".
4. Put the Project URL and publishable key (or legacy anon key) in `js/config.js`. Never use the secret or service_role key.
5. Host the folder anywhere static. On GitHub: Settings → Pages → Deploy from branch `main`, folder `/`.

Each store and the endcap is one row in `planogram_docs`, and only rows that changed are written. If two people edit the same store at the same moment, the last save wins.

## Screens

- **Home** (`#/`): 6 store cards (rename with ✏️) and the endcap card.
- **Floor map** (`#/store/s3`): click the left half of an aisle for Side A, the right half for Side B. The cooler wall, multideck and endcap spots are clickable too.
- **Aisle editor** (`#/store/s3/aisle/4/B`): drag products from the tray onto shelves. Click a product, then press + or − for facings, Delete to remove, or drag it to move it. Undo and Save.
- **Cooler** (`#/store/s3/cooler`): glass doors with 5 shelves, 5 doors at a time, with a side panel for the selected door.
- **Multideck** (`#/store/s3/multideck`): same editor as an aisle, 3 bays.
- **Endcap** (`#/endcap`): the one shared endcap. Import from a Google Sheet link or pasted rows (only rows whose ad-type column contains "Endcap"), drag side handles for facings, drag items between shelves, Delete keeps the item in the list, then Send to stores.

## Files

- `js/data.js`: product library, categories, seed data, measurements (all guesses are marked `GUESS`).
- `js/storage.js`: where data is saved. **For now: this browser only (localStorage).** Swap these functions for a shared backend.
- `js/floormap.js`: the floor map SVG (from `design-source/pages.html`).
- `js/shelves.js`: shelf rendering, drag-and-drop and the product tray.
- `js/editors.js`: aisle, multideck and cooler screens.
- `js/endcap.js`, `js/sheet.js`: endcap editor, sheet import and send dialog.
- `data/`: `photos.json` (149 photos), `names.json`, `planner.json` from the handoff.

## Guesses to replace

- Store names, regions and aisle counts (mockup samples).
- Measurements: aisle sections 305 cm with 5 shelves, cooler doors 76 cm with 5 shelves and 19 doors, multideck 3 × 244 cm, endcap 4 ft with 7 shelves (from the old planner export).
- Eye-level shelves: 2nd and 3rd on aisles, 3rd and 4th on the endcap.
- Product categories for the tray chips (worked out from product ids and names).
- The old "Aisle 1" layout is loaded into section 1 of Aisle 1 in every store. The old "Photo check 1" endcap items stand in for a sheet import.

## Icons

Icons are from [Lucide](https://lucide.dev) v1.94.0 (ISC license), the set used on the "Icons in motion" page. The shapes are unchanged and live in `js/icons.js`; the small hover animations are plain CSS at the end of `css/app.css` and switch off under reduced motion.
