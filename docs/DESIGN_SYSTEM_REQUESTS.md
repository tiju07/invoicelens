# Design system requests

Things the Foundry design system (`~/Desktop/PlayingAround/design-system/`) lacks or gets wrong,
found while adopting it in InvoiceLens. The vendored copy in `frontend/design-system/` is unchanged;
each fix below is built locally in the project instead.

1. **Lint rules in Next.js projects.** `SiteNav` and `ClosedAuthCard` use `<a href="/">`
   (`@next/next/no-html-link-for-pages`), and `useTheme` sets state inside an effect
   (`react-hooks/set-state-in-effect`). Both are correct for a framework-neutral package. Local fix:
   the two rules are turned off for `design-system/**` in `frontend/eslint.config.mjs`. Suggestion:
   read the theme with `useSyncExternalStore` so the hook passes the React compiler rule.
2. **Theme state is per hook instance.** Two `useTheme` callers (the toggle and the command menu)
   do not see each other's change until they re-render. Local fix: the command menu reads
   `data-theme` from the document when it runs. Suggestion: one store shared by every caller,
   with a `MutationObserver` on `<html data-theme>`.
3. **Touch targets.** `IconButton` and the walkthrough controls are 32 x 32 px. Local fix: the
   project pads them to 44 x 44 px on coarse pointers with a CSS rule in `app/globals.css`.
   Suggestion: a `size` prop on `IconButton`, or a coarse-pointer rule in `base.css`.
4. **Missing components.** Dialog, dropdown menu, select, sheet (drawer), tooltip, toast and
   command palette. InvoiceLens keeps its Radix-based versions in `frontend/components/ui/` and
   restyles them with Foundry tokens (`bg-surface`, `border-line`, `shadow-pop`, radius `md`/`lg`).
   Suggestion: add Foundry versions so every project uses the same overlays.
5. **Dark mode for `dark:` utilities.** The tokens switch on `data-theme` and on
   `prefers-color-scheme`, but Tailwind's `dark:` variant knows neither. Local fix: a
   `@custom-variant dark` in `app/globals.css` that matches both. Suggestion: ship it in `theme.css`.
6. **`ClosedAuthCard` copy.** It always says "Watch the walkthrough on the home page"; fine here.
   Its password placeholder uses bullet characters, which is fine. No change made.
7. **Status colour contrast in light mode.** `text-success` on `bg-success-soft` measures 4.49:1
   and `text-warning` on `bg-warning-soft` about 4.47:1, just under WCAG AA for the 12 px
   `StatusPill` text (axe flags both). Local fix: `--success: #097350` and `--warning: #9a520a` for
   the light theme in `app/globals.css` (about 5.1:1). Suggestion: adopt these values in `tokens.css`.
8. **No "Sign in" slot in `SiteNav`.** The brief asks for a quiet "Sign in" link; it is passed as
   the last item of `links`, so it hides on phones with the other anchors. Suggestion: an optional
   `secondary` link prop.
9. **`themeInitScript` placement in Next.js.** The README says to put it in `<head>`. In a Next.js
   static export, Turbopack's chunk loader appends `<script>` tags to `<head>` while React is
   hydrating, and the inline script there is a hydratable node, so slow devices hit React error
   #418. Local fix: render it as the first child of `<body>` (it still runs before first paint).
   `next/script` with `beforeInteractive` is not a fix: inline content is deferred to Next's
   runtime and can flash. Suggestion: say this in the README's Next.js notes.
10. **Hero headline animation and LCP.** `Hero` starts the `h1` and lede at opacity 0
    (`foundry-rise`). The headline is the largest contentful paint, so it only counts once the
    animation shows it, after the scripts have run; Lighthouse (mobile, simulated) put LCP near
    7.6 s and performance at 75. Local fix: a `.lcp-now` wrapper in `app/globals.css` turns the
    animation off for the `h1` and lede only. Suggestion: do not animate the headline, or animate
    `transform` only.
    Also fixed locally: `foundry-rise` is redefined with movement only, because accessibility checks
    that ran mid-fade reported low contrast on the other hero elements.
