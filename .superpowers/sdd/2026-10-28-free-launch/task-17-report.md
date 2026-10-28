# Task 17 report
- :root = light, .dark = dark (next-themes class attr, system default); accent tokens grouped at end of each block under `/* ACCENT */`.
- Added .hairline, .prose list/link CSS, ThemeToggle in SiteHeader (covers reader), ThemeProvider mounted in providers.
- Tests: tests/unit/theme-contrast.test.ts (AA both themes), tests/e2e/theme.spec.ts, screenshots spec; shots in shots/task-17.
- Note: Chromium reports computed colors as lab(); e2e compares L.
