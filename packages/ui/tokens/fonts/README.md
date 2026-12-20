# Fonts

Bundled locally (no font CDN, §13.3). Each is licensed under the SIL Open Font License 1.1
(https://openfontlicense.org). The license texts are `OFL-Jersey.txt` (Jersey 10 and 15) and
`OFL-Tiny5.txt`, copied from the google/fonts repository; they're included in
`docs/THIRD_PARTY_NOTICES.md`.

| File             | Font      | Author              | Source                                      |
| ---------------- | --------- | ------------------- | ------------------------------------------- |
| `Jersey10.woff2` | Jersey 10 | Sarah Cadigan-Fried | https://fonts.google.com/specimen/Jersey+10 |
| `Jersey15.woff2` | Jersey 15 | Sarah Cadigan-Fried | https://fonts.google.com/specimen/Jersey+15 |
| `Tiny5.woff2`    | Tiny5     | Stefie Justprince   | https://fonts.google.com/specimen/Tiny5     |

They are pixel fonts drawn on a grid: use them at whole multiples of
their design size (see `base.css`) so every font pixel lands on a screen pixel.
