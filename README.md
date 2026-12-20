# Γράφω (Grapho)

Особистий PWA-застосунок для підготовки до письма на іспиті Ελληνομάθεια A2: https://sdhnik.github.io/grapho/

- Код застосунку: [site/](site/) (Preact + Vite, публікується Action на GitHub Pages).
- Дані (завдання, тексти, фото, відгуки) лежать у приватному `sdhnik/grapho-data`; застосунок читає й пише їх через GitHub API токеном, який вводиться на ПК і передається на телефон QR-кодом.
- База знань проєкту: [docs/](docs/README.md).

Розробка: `cd site && npm ci && npm run dev`; тести `npm test`.
