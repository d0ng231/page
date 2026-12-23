# Matt Li · page

A minimal, mostly monochrome personal site for Matt (Chenjun) Li. Plain HTML, CSS, and JavaScript with a self-hosted font; no packages, analytics, or backend are required.

## Local preview

Node.js 20 or newer:

```sh
npm run dev
npm test
npm run build
npm run preview
```

Open `http://127.0.0.1:4173/`. The preview also accepts the older `/page/` prefix. Without npm, use `node scripts/serve.mjs`, `node --test tests/*.test.mjs`, and `node scripts/build.mjs`. The page also works as a local HTML file.

## Content and design

- `index.html` contains the biography, six projects, the MELD demo, background, and a photography gallery. Selected work uses the publication year. MELD and Overjet-1 are listed under ICLR 2027. The background timeline uses the dates of each role.
- `styles.css`: compact responsive layout, light/dark themes, subtle hover feedback, reduced-motion support, and a print layout with the opening six photographs.
- `theme.js` restores the saved theme before the first paint. `app.js` handles the theme switch, photo viewer, and older section bookmarks.
- `motion.js` follows the pointer across navigation, contact, and research links. In the top navigation a horizontal drag selects the link under the release point. Escape or releasing outside the row cancels it. Native links also work by keyboard. Visitors who request less motion, less transparency, or higher contrast get standard controls.
- `assets/photos/`: responsive web copies of photographs selected by Matt from Apple Photos and his edited files. Full compositions, borders, and collages are retained. Large images use up to 2400 pixels on the long edge, without upscaling; the gallery offers 400-pixel and up-to-720-pixel thumbnails. The portrait also has a 1080-pixel option for high-density screens. Web exports omit EXIF and location metadata; library originals are unchanged. The previous four image URLs remain available for existing links.
- `assets/design/`: Manrope font and OFL license, favicon, home-screen icon, and social card. `social-card.svg` is the source of `social-card.png`. After a change, open it in a 1200 × 630 window and save the picture. `favicon.ico` in the root holds the same favicon for browsers and services that don't read SVG.
- `archive/indigo/`: preserved original Jekyll source, excluded from publication.

The Demo section links to MELD. GFT appears in Selected work.

Photographs have English titles. Years come from the saved photograph or its reference series. Captions include a city, park, or region when supported by Photos, the original series, or visible place signage. The faint `© Matt Li` watermark is a website overlay on each thumbnail and enlarged view. Its color follows the photograph's border, independently of the site theme. When adding images, preserve their aspect ratio, add descriptive alternative text, and include the watermark in the same image wrapper. The build publishes the referenced JPEGs and four explicitly listed legacy images.

The gallery starts with six photos. As the last visible card approaches the viewport or receives keyboard focus, the next 12 photos fill the shortest columns. Thumbnails load lazily. The viewer can step through the full collection from the start. On reload, and when Back returns to a page the browser no longer holds, the tab uses session storage to restore the visible photo. Turning a phone or resizing the window keeps the photo in the middle in place. Without JavaScript or observer support, the native disclosure still opens the entire collection.

A small, thin frame holds the forest portrait of Matt seen from behind, beside the introduction on larger screens and above the name on phones. Its full composition and original colors carry through to its standalone enlarged view. Both views are unwatermarked. The responsive web copies omit private metadata.

The latest CV's phone number and private Google Doc URL are not included in the public site. Update project links and paper statuses as needed. The archived theme retains historical sources and links but is not served.

## Accessibility

All primary content is available without JavaScript. The site opens in dark mode and remembers a visitor's theme choice when local storage is available. The portrait links directly to its full-size JPEG. With JavaScript it opens in the photo viewer, which supports Escape and returns focus to the opening link. The browser's Back button or gesture also closes a photograph, without leaving the page. Arrow keys move between photographs in the gallery. For each photograph, screen readers announce the title, year, place, position in the set, and description.

The enlarged gallery groups Previous, the photo count, and Next in one glass control. Use the buttons, the left and right arrow keys, or a horizontal swipe. On small screens the control sits below the image. The photograph follows the finger and reveals the neighboring preview when available. Distance and release speed determine whether to turn or settle back. The effect stops drawing at rest. Reduced motion, reduced transparency, and high contrast use a solid control.

## GitHub Pages

The primary address is [d0ng231.github.io](https://d0ng231.github.io/). The [source repository](https://github.com/d0ng231/page) remains on the `matt` branch. Commit the intended changes and run the following command from a clean working tree to publish both addresses.

```sh
npm run deploy
```

The command tests the site, builds a fresh copy in a temporary directory and pushes the source to `page`. It publishes only the generated files to the [root site repository](https://github.com/d0ng231/d0ng231.github.io) on `main`. GitHub Pages serves that branch from `/`. Make edits in the source repository because each release replaces the generated tree. The release commit carries the author of the source commit. Every new commit has to use the GitHub noreply address.

When `styles.css`, `theme.js`, `app.js`, or `motion.js` changes, raise the `?v=` version of all four in `index.html`. Otherwise a returning visitor can combine a new page with older cached files.

Pushing only to `page` updates the older [project address](https://d0ng231.github.io/page/) through GitHub Actions. Pull requests run checks without deployment. Both addresses use the root homepage as the canonical URL.

The main navigation links to `#work`, `#demo`, and `#photos`. The short paths `/work/`, `/demo/`, and `/photos/` open those same sections. The corresponding paths under `/page/`, their `.html` forms, and the former homepage anchors still work. The site's earlier address `/web/` opens the introduction.

Each project also has a direct link. Append `#meld`, `#overjet`, `#octa-svr`, `#adaopd`, `#gft`, or `#ddevenet` to the homepage URL. These links work without JavaScript.

The build and preview share a list of publishable files and reject symbolic links. The homepage, redirects, and 404 page use a Content Security Policy that allows local scripts, styles, fonts, and images and blocks form submissions and background network requests. The project site workflow pins its actions to commit SHAs and restricts Pages write access to its deployment job.
