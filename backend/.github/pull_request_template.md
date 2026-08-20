## Qué cambia
<!-- Descripción breve del cambio y por qué. Linkeá el issue: Closes #123 -->

## Tipo
- [ ] Feature
- [ ] Fix
- [ ] Refactor / chore
- [ ] Docs

## Checklist (obligatorio antes de pedir review)
- [ ] `npm test` (unit) en verde
- [ ] `npx eslint "{src,test}/**/*.ts"` sin errores
- [ ] Si toqué `schema.prisma`: agregué la **migración** correspondiente
- [ ] Si toqué **pagos/dinero**: agregué/corrí los tests y respeté las reglas de `CLAUDE.md` §4–§6
- [ ] **No** subí secretos (`.env` real, tokens, claves) — solo `.env.example`/`.env.test` con placeholders
- [ ] Actualicé docs/HANDOFF si corresponde

## Cómo probarlo
<!-- Pasos para que el revisor lo verifique -->
