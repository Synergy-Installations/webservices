# Synergie Webservices

Website und Dashboard der SYNERGIE Montagen Riegler GmbH: Next.js in `apps/frontend`, Pakete in `packages/frontend`.

## Welche Datenbank trifft was?

Die Adresse in `MONGODB_URI` nennt die echte Datenbank. Die Auswahl steht in `packages/frontend/backend/dashboard/src/db/utils/databaseName.ts`:

1. `MONGODB_DB`, wenn gesetzt. Gewinnt immer.
2. In der Entwicklung (`NODE_ENV=development`) `dashboard-dev` auf demselben Server.
3. Sonst die Datenbank aus `MONGODB_URI`.

| Aufruf | Datenbank |
|---|---|
| Vercel, live und Vorschau | aus `MONGODB_URI` (**echt**) |
| `pnpm dev` | `dashboard-dev`, der Name steht beim ersten Verbinden im Log |
| `pnpm build` und `next start` am eigenen Rechner | aus `MONGODB_URI` (**echt**) |
| `pnpm db:*` (Skripte in `scripts/`) | aus `MONGODB_URI` (**echt**), der Name steht am Anfang der Ausgabe |
| `pnpm trigger:dev` | `dashboard-dev` |
| Trigger.dev, veröffentlicht | aus dem dort gesetzten `MONGODB_URI` (**echt**) |

- Ein Skript gegen die Entwicklungsdatenbank: `MONGODB_DB=dashboard-dev pnpm db:ensure-indexes`.
- `dashboard-dev` ist am Anfang leer. Beim ersten Anmelden legt das Dashboard den Benutzer mit seinen Rechten aus Clerk an, Indizes und Regelwerk kommen mit dem Aufruf oben.
- Die Skripte laufen ohne `NODE_ENV`. Steht `NODE_ENV=development` in der `.env.local`, gilt auch für sie Punkt 2.

---

# Turborepo Tailwind CSS starter

This is an official starter Turborepo.

## Using this example

Run the following command:

```sh
npx create-turbo@latest -e with-tailwind
```

## What's inside?

This Turborepo includes the following packages/apps:

### Apps and Packages

- `web`: another [Next.js](https://nextjs.org/) app with [Tailwind CSS](https://tailwindcss.com/)
- `ui`: a stub React component library with [Tailwind CSS](https://tailwindcss.com/) shared by both `web` and `docs` applications
- `@com.synergy/eslint-config`: `eslint` configurations (includes `eslint-config-next` and `eslint-config-prettier`)
- `@com.synergy/typescript-config`: `tsconfig.json`s used throughout the monorepo

Each package/app is 100% [TypeScript](https://www.typescriptlang.org/).

### Building packages/ui

This example is set up to produce compiled styles for `ui` components into the `dist` directory. The component `.tsx` files are consumed by the Next.js apps directly using `transpilePackages` in `next.config.js`. This was chosen for several reasons:

- Make sharing one `tailwind.config.js` to apps and packages as easy as possible.
- Make package compilation simple by only depending on the Next.js Compiler and `tailwindcss`.
- Ensure Tailwind classes do not overwrite each other. The `ui` package uses a `ui-` prefix for it's classes.
- Maintain clear package export boundaries.

Another option is to consume `packages/ui` directly from source without building. If using this option, you will need to update the `tailwind.config.js` in your apps to be aware of your package locations, so it can find all usages of the `tailwindcss` class names for CSS compilation.

For example, in [tailwind.config.js](packages/frontend-shared-tailwind-config/tailwind.config.js):

```js
  content: [
    // app content
    `src/**/*.{js,ts,jsx,tsx}`,
    // include packages if not transpiling
    "../../packages/ui/*.{js,ts,jsx,tsx}",
  ],
```

If you choose this strategy, you can remove the `tailwindcss` and `autoprefixer` dependencies from the `ui` package.

### Utilities

This Turborepo has some additional tools already setup for you:

- [Tailwind CSS](https://tailwindcss.com/) for styles
- [TypeScript](https://www.typescriptlang.org/) for static type checking
- [ESLint](https://eslint.org/) for code linting
- [Prettier](https://prettier.io) for code formatting
