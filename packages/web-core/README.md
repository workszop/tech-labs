# web-core

React components and helpers shared by the RAG Lab and Service Agent Lab web apps.

- There is no `package.json` here. npm imports resolve from the lab that builds the code
  (`resolve.dedupe` in its `vite.config.ts`, `paths` in its `tsconfig.json`). When a file here needs
  a new package, add it to both labs and to both lists.
- `@/i18n` resolves to the lab that imports the file, so each lab supplies its own texts and language.
- Each lab keeps one-line re-exports at the old paths (`@/components/ui/button`, `@/lib/utils`, ...).
- `switch.tsx` stays in each lab: the two designs differ on purpose.
