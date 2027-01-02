# React + TypeScript + Vite

## SEO limitations for this React SPA

- This frontend is a client-side React SPA. The initial HTML from `index.html`
  contains the base metadata, while route-specific metadata is updated by the
  `Seo` component after React mounts.
- JavaScript-only metadata updates can improve browser behavior and may be
  processed by crawlers that execute JavaScript, but they do not guarantee
  indexing. Crawlers that do not execute JavaScript may only see the static
  metadata in `index.html`.
- The project intentionally does not use SSR or a large prerendering framework.
  For stronger server-rendered indexing of public routes, a future build-time
  prerender or SSR solution would be required.
- `public/robots.txt` and `public/sitemap.xml` are static Netlify assets.
  The sitemap includes only the public sign-in and sign-up routes.
- Authenticated dashboard, transaction, report, and settings routes use
  `noindex, nofollow` in the browser DOM. They are also disallowed in
  `robots.txt`.
- No suitable social sharing image exists. `index.html` contains a documented
  placeholder comment. Add a real 1200x630 branded image and then add
  `og:image`/`twitter:image` tags before relying on social previews.
- Netlify redirects explicitly serve existing React routes through
  `index.html`. Unknown paths are served as static `404.html` with HTTP 404,
  while React's catch-all route remains available for application routing.

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Babel](https://babeljs.io/) for Fast Refresh
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/) for Fast Refresh

## Expanding the ESLint configuration

If you are developing a production application, we recommend updating the configuration to enable type-aware lint rules:

```js
export default tseslint.config({
  extends: [
    // Remove ...tseslint.configs.recommended and replace with this
    ...tseslint.configs.recommendedTypeChecked,
    // Alternatively, use this for stricter rules
    ...tseslint.configs.strictTypeChecked,
    // Optionally, add this for stylistic rules
    ...tseslint.configs.stylisticTypeChecked,
  ],
  languageOptions: {
    // other options...
    parserOptions: {
      project: ['./tsconfig.node.json', './tsconfig.app.json'],
      tsconfigRootDir: import.meta.dirname,
    },
  },
})
```

You can also install [eslint-plugin-react-x](https://github.com/Rel1cx/eslint-react/tree/main/packages/plugins/eslint-plugin-react-x) and [eslint-plugin-react-dom](https://github.com/Rel1cx/eslint-react/tree/main/packages/plugins/eslint-plugin-react-dom) for React-specific lint rules:

```js
// eslint.config.js
import reactX from 'eslint-plugin-react-x'
import reactDom from 'eslint-plugin-react-dom'

export default tseslint.config({
  plugins: {
    // Add the react-x and react-dom plugins
    'react-x': reactX,
    'react-dom': reactDom,
  },
  rules: {
    // other rules...
    // Enable its recommended typescript rules
    ...reactX.configs['recommended-typescript'].rules,
    ...reactDom.configs.recommended.rules,
  },
})
```
