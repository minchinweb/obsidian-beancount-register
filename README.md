Beancount (in Obsidian)
=======================

This is a plugin for Obsidian, that aims to "pretty display" beancount entries
embedded in other notes.

For example, your daily note might look like:

    ---
    date: 2026-11-30T10:38:48-06:00
    ---

    <!-- journal/2026/11/30.md -->

    # Today -- November 30, 2026

    Our trip to Paris is awesome!

    ```beancount
    2024-09-26 * "Airbnb Payments" "Paris Trip" #ParisTrip
      id: "20261130_092828"
      Liabilities:CreditCard:MyBank                    -200 EUR
      Expenses:Travel:Accomodation

    2024-09-26 * "Café du Coin" "crescents pour petit-déjeuner" #ParisTrip
      Assets:PocketCash:EUR                    -0.70 EUR
      Expenses:Travel:Food
    ```

and it will display it like:

![Paris Trip](./docs/images/0.1.0/paris-trip.png)

## Install with BRAT

This plugin is not in Obsidian's community plugin list yet, so install it with
[BRAT](https://github.com/TfTHacker/obsidian42-brat) (Beta Reviewers Auto-update Tester).

1. In Obsidian, open **Settings → Community plugins**, turn on community plugins if asked,
   then **Browse** and install **BRAT**. Enable it.
2. Open **Settings → BRAT** and click **Add Beta plugin**.
3. Enter the repository `MinchinWeb/obsidian-beancount-register` and click **Add Plugin**.
   BRAT downloads the latest release.
4. Go to **Settings → Community plugins** and enable **Beancount Register**.

BRAT checks for new releases and updates the plugin for you. To update it by hand, use
**Settings → BRAT → Check for updates**.

To install a specific version instead, choose **Add Beta plugin** and give the version
tag as well, for example `MinchinWeb/obsidian-beancount-register@0.1.0`.

Desktop is the tested platform. Mobile is not tested yet.

### For maintainers: publishing a release

BRAT reads the release assets, so each release needs `main.js`, `manifest.json` and
`styles.css` attached. The tag must match the `version` in `manifest.json`.

    npm run build
    git tag 0.1.0
    git push origin 0.1.0
    gh release create 0.1.0 main.js manifest.json styles.css --title "0.1.0" --notes "..."

## Licence

MIT. The vendored parser in `vendor/beancount-parser` is also MIT; see its `LICENSE`.
