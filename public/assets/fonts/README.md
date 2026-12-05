# Fonts — drop the woff2 files here

The hero is wired for the Garcy hero fonts, but the files are **not**
in this repo. They are commercial fonts, so do not download them from
any unofficial site.

## Drop these exact filenames into this folder

- `RestartSoft-Regular.woff2` (400)
- `RestartSoft-Medium.woff2` (500)
- `RestartSoft-SemiBold.woff2` (600)
- `RestartSoft-Bold.woff2` (700)
- `PerfectlyNineties-SemiboldItalic.woff2` (600 italic)
- `ABCDiatypeMono-Regular.woff2` (400)

## What happens

- No code change needed. The `@font-face` rules in
  `src/pages/index.astro` already point at `/assets/fonts/<name>.woff2`.
- After dropping the files, restart `npm run dev` and hard-refresh.
  The hero headline will switch from the fallback to the real fonts.
- Until then the fallbacks render: Figtree / system sans for
  Restart Soft, Georgia serif italic for Perfectly Nineties, and
  ui-monospace for ABC Diatype Mono. Nothing breaks.
