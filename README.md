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
