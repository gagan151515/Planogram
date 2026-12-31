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

- **Icon strip** (`js/rail.js`): on the left of every page, with All stores, Endcaps, Price check, Products and Future ideas. Sent endcaps opens from the endcap page (History), not from here.
- **Home** (`#/`): 6 store cards (rename with ✏️) and the endcap card.
- **Floor map** (`#/store/s3`): click the left half of an aisle for Side A, the right half for Side B. The coolers, fridges and endcaps are clickable too. Every endcap starts empty, belongs to that store, with its own planogram (`#/store/s3/end/4A`), until you press Promo on it: then it holds the shared promo endcap (`js/ends.js`).
- **Layout editor** (`#/store/s3/layout`, Edit layout on the floor map): the store's real floor plan. Click a fixture for Turn 90° (or R) and Copy (or Ctrl/Cmd + C, V), which puts another one beside it. Drag, turn, resize, copy, add or remove aisles, coolers, multidecks, endcaps, checkouts and other fixtures, or type the measurements (`12 ft 6 in`, `150 in`, `380 cm`). Write a note (or double-click an empty spot) puts text anywhere on the layout; notes show only in this editor. Copy for Claude copies every measurement and note as text. Open layout file loads a layout from a `.json` file (`readPlan` in `js/plan.js`). The same layout can come as a link, `#/store/s3/layout/open/<code>`, with the code made by `packPlan`, or `<name>.<key>` for a locked layout in `layouts/` (`lockPlan`); it asks first if the store already has a layout. Save draft keeps it to work on. Make final puts it on the floor map and gives the planograms the same aisles, sections, doors and shelf sizes; products stay with their aisle. Several coolers share one run of doors, numbered in order.
- **Aisle editor** (`#/store/s3/aisle/4/B`): drag products from the tray onto shelves. Click a product, then press + or − for facings, Delete to remove, or drag it to move it. Undo and Save.
  - The sections of one side are one connected shelf at real proportions (`js/flow.js`). Products are saved per section but sit next to each other and may cross into the next section; a side is full only when the whole side is. A post, a joint in the shelf edge and the bracket above mark each section. Sections with other shelf heights start a new shelf. Nothing goes past the end: what doesn't fit comes off when the screen opens and is back in the product list (`cutRows`). Fridges and the glass-top freezer work the same way; cooler doors and endcaps don't.
  - **Section names**: click `Section 1` (or `Door 1`, or a freezer unit's code) above the shelves and type a name for your own reference, like Milk. It is saved on the section (`name`); empty brings the number back.
- **Arrow on the products** (on every shelf screen): slides the product row off the screen while the shelves grow to fill it, without percentages or marks. Only the arrow stays, now pointing up; it brings the row back the same way.
- **Coolers and fridges** (`#/store/s3/cooler/2`, `#/store/s3/multideck/5`): each one on the map opens on its own, with Auto-fill, with the same doors or sections as the map (`js/fixtures.js`). It is drawn as one connected run at real widths, with a tinted line where a door or section ends: glass doors, an open fridge, an open cooler in the black case of the cooler endcap, or a service counter. This works the same in every store. A store without a real layout has one cooler wall and one multideck (`#/store/s3/cooler`).
- **Glass-top freezer**: an aisle drawn with sliding lids. The lowest shelf is the freezer, the others hang above it. The name decides the look (an aisle with "frozen" or "freezer" in its name, a multideck with "counter", "dairy" or "drinks"), and Looks like in the layout editor changes it (`lookOf` in `js/plan.js`).
- **Islands** (`js/islands.js`, only stores in `REAL`): a frozen island has units on both long sides and one turned sideways on each end; its freezers and the dry shelves above are filled one at a time. A box named "Cheese island" or "Bakery" opens with stepped shelves on four sides.
- **Special fixtures** (on the floor map): a switch for each cheese island, bakery and service counter of the store (`item.idle`, `isOff` in `js/plan.js`). Off, it is grey on the map, does not open, and takes no part in search, fills and Shelves by sales. Its products stay saved. The cheese island and the bakery start off.
- **Store photos** (Photos, in the store layout): a strip under the map with a store's photos for the open questions, and a small picture inside each note that has one. Every note has a line to the fixture or spot it is about (`spotOf` in `js/plan.js`); drag the dot to point it somewhere else. `#/photos/s3:<set>.<key>,s4:…` adds the photos of several stores at once. A set sits locked in `layouts/photos/<set>/` and is added to a store with the link `#/store/s4/layout/photos/<set>.<key>`, which leaves the layout alone (`js/sitepics.js`). Stores without a set don't show the button.
- **Photos of every fixture**: select anything on the layout and its store photos show in the side panel, with where each came from. Wrong photo takes one off, the plus picks another from the store's set. Which photos show what is in `items.bin` of the set, next to `i<photo>.bin` and `t<photo>.bin` (small), all locked like the rest (`js/itempics.js`).
- **Notes as dots**: notes are small numbered dots on the map and a list in the side panel. Click one to read or change it. The bin on an open note, or next to it in the list, deletes it; Undo brings it back. Hide comments takes them off, and they step aside while something is dragged, drawn or shaped.
- **Draw** (in the store layout): straight, curved or freehand walls and shelves (`plan.draws`). Drag the dots to stretch or bend one. Copy for Claude lists them with their points.
- **Shape** (on an area such as Working area, or Change the store's shape): move, add or remove corners, and make one curved, slanted or stepped in (`item.shape`, `plan.shape`, `js/shapes.js`). Floor cut away from an area counts as free.
- **Preview of a name** (`js/placed.js`): with the mouse (or Tab) on a name under Add or Kind, a card shows the empty shelves you get, drawn as they open in this store. Not on what already stands on the layout, and not for a checkout, the entrance or an area.
- **Guessed sizes** (`js/guess.js`): a fixture with a size nobody measured has a red exclamation mark on the layout. Type the real size, or press **It is right**. A click on the mark turns it into a green tick, and back. A confirmed size that changes later is a guess again.
- **Design now**: the side panel of the layout editor shows how the selected fixture looks, under its photos. **Kind** and **Looks like** change it.
- **Dairy & drinks** (Add): the black open cooler of LFM Pitt Meadows, 9 sections of 4 ft. It is saved as a multideck with `look: 'case'`.
- **Kind** (side panel of a selected fixture): Change turns it into another kind on the same spot (`setKind` in `js/plan.js`). Its size, direction, name, notes and photos stay, and the other fixtures keep their numbers (only open coolers count on after new cooler doors).
- **Corner shelf** (Add, in the store layout): shelves that fill a corner, with a straight or curved front. For now only LFM Maple Ridge (Lougheed) has it (`cornerShelves` in `js/plan.js`).
- **Shelf heights** (Shelf heights on an aisle): each section has its own shelves. Drag a shelf, type the space above it, add or take out a shelf, or copy one section to the whole side. `~12 in` was read off a photo and `? in` is not measured yet; typing a height confirms it. It works this way in every store (`js/heights.js`), except on a frozen island, where all units have the same shelves.
- **Cooler endcap** (`#/store/s3/end/CE1`): an open drinks cooler, HALO LF18HS-M01 (1875 × 910 × 2060 mm, 3 to 8 °C). Add it in the layout editor at its real size and turn it so the thick blue line, its open front, faces the shoppers. On the map it is light blue with a code like CE1, and it opens its own planogram: 4 shelves and the base, drawn at real heights, with the tray and Auto-fill starting on Drinks. Shelf heights moves the shelves; the case keeps its height. The spaces between shelves were read off the side drawing of the spec sheet, so they show as `~10 in` until typed (`COLD` in `js/ends.js`).
- **Endcap** (`#/endcap`): two endcaps side by side, sent to all stores. Ctrl + scroll zooms (like Google Slides), plain scroll scrolls, drag empty space to move around. The bottom toolbar appears when the mouse reaches the bottom. Click a header sign or the title to type in it.
  - **Import from Google Sheet**: reads the Weekly Specials Form's End Cap rows that a Google script in the owner's account sends to Supabase every 15 minutes (`apps-script/EndcapPush.gs` + `supabase/endcap-feed.sql`; the sheet stays restricted, nothing to type on the site). Google sign-in (`js/google.js`, needs `GOOGLE_CLIENT_ID`) and a script web app (`apps-script/EndcapFeed.gs`) are other ways. Every row with "End Cap" in column AE, for the Main Theme (column C) you pick. 1 facing each, spread over both endcaps. Photos and sizes come from `data/library.json` + `img/lib/` (the product library exported from the Aisle Planner) by PLU, else the LBoss file's image link (column V), else Open Food Facts; otherwise the size is estimated from the pack size. Pasting rows from the form also works (Sheet, Paste rows), with or without the header row.
  - **Check for changes**: lists what changed in the form for this theme (new End Cap items, items no longer End Cap, changed details). Only ticked ones are applied.
  - **Not on the endcap**: form items for this theme that are not on a shelf (for example removed by mistake). Drag them back or press +.
- **Products** (`#/items`, the button at the top right of the home page): every item by PLU with its category, subcategory and the stores that carry it (sold at least one in the last 8 weeks), with a filter on each heading and by store (`js/items.js`). Suggestion says whether a store without an item should list it, from the sales in the other stores (`js/suggest.js`; its limits are marked `GUESS`). The rows hold sales figures, so they are never in this repository: a Google script in the owner's account sends them once a day to the `feed:items` row of `planogram_docs` (`apps-script/ProductsPush.gs` + `supabase/products-feed.sql`), and `data/items.json` (ignored by git) is for trying it locally. The sales by month (12 months, each store) come the same way from the monthly sales file (`apps-script/SalesPush.gs` + `supabase/sales-feed.sql`, row `feed:sales`, read by `js/sales.js`), which also keeps a Subcategories tab in that file.
- **Top sellers** (`#/items/top`, `js/topsell.js`): every item ranked by units or sales $ over 12 months, all stores added up, with monthly averages. **Volume deal?** says whether it sells evenly enough to promise a supplier a quantity (`dealOf` in `js/advise.js`, limits marked `GUESS`).
- **Needs fixing** (`#/items/fix`): products that look wrong in the list (wrong category, two PLUs, name cut short, no pack size), worked out by the rules in `js/checks.js`. They are corrected in LBoss, not here.
- **Products on the shelves** (`js/goods.js`): the planograms offer every item of the products list, next to the library's own. A cooler or fridge only offers the chilled categories, a freezer the Frozen category, and aisles and regular endcaps everything that is neither (`FITS`, `scopeOf`); a search says how many matches are outside them. A freezer is an aisle that looks like one, a fixture with freezer or frozen in its name, or cooler doors set to Frozen. A cooler endcap adds Beverage and starts on Drinks. All coolers of a store (glass doors, open coolers, cooler endcaps) share one list: a product on one of them is hidden in the others until Show placed is ticked (`coolerIds`). A store planogram offers only what that store carries (sold there in the last 8 weeks, `carried`), best sellers first. **Not carried** above the products shows the rest, the ones worth listing first, and See reasons opens the Products page on them. A product the store doesn't carry can still go on a shelf as a suggestion: it gets a dashed outline, and a click says why to list it or not. The promo endcap doesn't look at this. Items without a photo get a drawn pack with their name on it, and a size worked out from the pack size (`packOf`, all `GUESS`): click a product on a shelf, then its size, to type the real one. A store saves the names of the list items it uses (`goods`), so its shelves draw without the list. Auto-fill keeps to what the store carries and to the best sellers when not everything fits.
- **Price check** (`#/prices`, `js/prices.js`): produce prices next to four nearby stores, with the gap, comments, who changed what and an Excel download. Apart from the planograms on purpose: it has its own tables (`supabase/price-check.sql`), and no planogram screen reads a price. Prices are never in this repository; the list is loaded once on the page from a file. Check prices now and the weekly check run in the Supabase function `supabase/functions/price-check` (Verify JWT off, secret `SCRAPE_DO_TOKEN`), which reads the stores' produce pages through Scrape.do. It re-reads the products already matched to an item; a new match is added by hand with the product link.
- **Shelves by sales** (`#/store/s3/sales/cooler`, `dry` or `frozen`; the button on the floor map): how many shelves each category gets from its share of that store's sales, worked out apart for cooler, dry and frozen items (`js/share.js`). Tick the fixtures that take part. Every shelf is a box: drag it onto another to swap, drag a category onto it, drop it outside to empty it, or click it to pick. Fill the shelves this way puts the store's own items on them and keeps a copy of the store first (`archive:fill:…`). Auto-fill on any shelf has the same choice. The sales are the `sales` column of the products list, so longer sales in those rows are used as they are.
- **Future ideas** (`#/ideas`): ideas for later, each with a reminder date. An idea can have pictures under it: a locked set in `layouts/photos/<set>/`, added with the link `#/ideas/pics/<set>.<key>` (`idea` in the set's index is the idea's id). A picture with `video` in the index opens that file of the set as a video. The sets listed in `js/ideas.js` need no link in a store site with store photos: `key-<set>.bin` holds their code, locked with the key of those photos.
- **History** (`#/history`): endcaps sent to the stores. Ones saved but not sent are under **Drafts** on the endcap screen.

## Files

- `js/data.js`: product library, categories, seed data, measurements (all guesses are marked `GUESS`).
- `js/storage.js`: where data is saved. **For now: this browser only (localStorage).** Swap these functions for a shared backend.
- `js/floormap.js`: the floor map SVG (from `design-source/pages.html`).
- `js/plan.js`: store layouts (sizes, checks, applying one to the planograms), no DOM. `js/planmap.js` draws them, `js/layout.js` is the editor screen. Before a layout is made final, a copy of the store is saved as an `archive:layout:…` row.
- `js/shelves.js`: shelf rendering, drag-and-drop and the product tray.
- `js/editors.js`: aisle, multideck and cooler screens.
- `js/endcap.js`, `js/sheet.js`: endcap editor, sheet import and send dialog.
- `js/products.js`: product data for planograms and endcaps. Both read `data/library.json`, so change a product there once. Sizes typed on the endcap are saved in the shared settings and used on both. It also reads `data/goods.json` + `img/goods/`: size and photo of the items on the products list, by PLU.
- `data/`: `library.json` (all products; `aisle: true` = offered on planograms; `est: true` = size is a guess; `was` = size and photo before a correction, kept by endcaps that already had the product), `planner.json` from the handoff, `goods.json` (`items`: PLU -> [width, height, depth in cm, how, photo, source, photo from]; how: `r` listed for this pack, `c` usual size of the container, `e` worked out from the photo and the pack size; photo: 1 = the flat front, also on shelves and endcaps, 2 = only in the products list). The photos in `img/goods/` are straight, full fronts only, from the brand's own website first and then from stores; `photos` in `goods.json` lists where each one came from (`photo from`). An item without a good photo has none and keeps its drawn pack. The ones from [Open Food Facts](https://world.openfoodfacts.org/) are [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/deed.en), background removed; the others belong to the brands and stores.
- `tests/`: `node --test tests/*.test.mjs`.

## Guesses to replace

- Sizes in `data/goods.json` with how `c` or `e` (all of them today): not measured. Type the real size on a planogram or endcap.
- Shelf depth, used for "Holds about": `shelfDepth` in `js/editors.js`.
- Store names and aisle counts (mockup samples).
- Measurements: aisle sections 305 cm with 5 shelves, cooler doors 76 cm with 5 shelves and 19 doors, multideck 3 × 244 cm, endcap 4 ft with 7 shelves (from the old planner export).
- Eye-level shelves: 2nd and 3rd on aisles, 3rd and 4th on the endcap.
- Product categories for the tray chips (worked out from product ids and names).
- The old "Aisle 1" layout is loaded into section 1 of Aisle 1 in every store. The old "Photo check 1" endcap items stand in for a sheet import.

## Icons

Icons are from [Lucide](https://lucide.dev) v1.94.0 (ISC license), the set used on the "Icons in motion" page. The shapes are unchanged and live in `js/icons.js`; the small hover animations are plain CSS at the end of `css/app.css` and switch off under reduced motion.
