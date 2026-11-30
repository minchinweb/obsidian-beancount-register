# Edge cases

## Tilde fence

~~~beancount
2026-12-03 * "Tilde" "Fence"
  Expenses:Misc  1.00 USD
  Assets:Cash
~~~

## Fence inside a list item

- Shopping list
  ```beancount
  2026-12-04 * "Bakery"
    Expenses:Food  4.00 USD
    Assets:Cash
  ```

## Example inside another fence

This should show as text, not a table, because it is inside a `md` fence:

````md
```beancount
2026-12-05 * "Example only"
  Expenses:Misc  1.00 USD
  Assets:Cash
```
````

## Empty fence

This should show nothing but the fence is valid:

```beancount
```
