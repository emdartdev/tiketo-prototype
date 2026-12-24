# tiketo-prototype

A clickable prototype of Tiketo, a toolbox for travel agencies. Plain HTML, CSS and JavaScript: no build step and no internet needed.

## See it

- Open `index.html` in a browser to start at the landing page.
- Open `all-screens.html` to jump to any screen.

## What is inside

| Folder | What it holds |
|---|---|
| `index.html` | Landing page |
| `all-screens.html` | A list of every screen |
| `pages/` | One HTML file for each screen |
| `css/` | Colours, light and dark themes, phone layout, fonts |
| `js/` | Clicks, menus, search, dialogs, calculators |
| `js/ticket-extractor/` | Ticket extractor: reading (`parse.js`), exports, words and page code, kept apart |
| `js/vendor/` | PDF.js and Tesseract.js, both Apache-2.0 |
| `tests/` | Reading and checking tests. Run `node tests/ticket-extractor.test.js` |
| `assets/` | Logo, icon and fonts |

This is a preview. Names, tickets and amounts are samples. Nothing is saved, sent or paid. The Ticket extractor is the one tool that really reads files: PDFs, photos and pasted text are read in the browser and never uploaded. Words in brackets, like `[PRICE]`, are still to be decided.
