/**
 * The UI package holds the components of the Next.js app in apps/frontend,
 * so it is linted with the same rules. `eslint-config-next` is resolved from
 * the workspace root (pnpm hoists *eslint* packages publicly by default).
 */
module.exports = {
  root: true,
  extends: ["next/core-web-vitals"],
  settings: {
    // Lets @next/next/no-html-link-for-pages find the app's routes.
    next: { rootDir: "../../../apps/frontend/" },
  },
};
