# InvVenta

ERP y punto de venta para restaurantes mexicanos: POS, mesas, cocina (KDS),
inventario con recetas, turnos y corte de caja, nómina y reportes.
Multi-restaurante y **offline-first**: la caja sigue cobrando sin internet y
sincroniza al volver.

- **Front:** React 19, Vite, Zustand y Dexie (la copia local).
- **Nube:** Supabase (Postgres con RLS por restaurante, Edge Functions,
  tiempo real).
- **La caja:** Tauri v2 con Rust. Sirve la app a los teléfonos por la red del
  local, imprime en térmicas ESC/POS y se actualiza sola.

Todo, código, comentarios y commits, va en español.

## Correrlo

```bash
npm ci
npm run dev          # el front en el navegador
npm run tauri dev    # la caja, con el hub y la impresión
```

## Probarlo

```bash
npm run test:run     # la suite completa: es la que decide
npm run test:rapido  # sólo la lógica, para ir rápido
npm run lint
npm run format:check
npm run e2e:humo     # la única E2E segura contra una base real
npm run base:local   # levanta la base local de prueba
npm run e2e:local    # las E2E que escriben, sólo contra la base local
```

**Nunca** se corren contra un restaurante real las E2E que escriben
(`npm run e2e` sin filtro, `flujo-pos`, `realtime-turnos`).

## Publicar una versión

`npm run version -- <x.y.z>` sube el número en los cinco archivos, y
`npm run publicar -- "<nota en una línea>"` sube el release. Para compilar
hacen falta las llaves de firma del updater, que **nunca** van al repo. El
paso a paso está en `docs/INSTALAR_Y_PUBLICAR.md`, parte 1.

## Documentos

- **`docs/`:** lo que describe el código y lo que sirve para instalar y
  operar: los diseños de lo construido (`DISENO_*`), el sistema visual, la
  guía de instalación y publicación, la identidad de las cuentas, los
  contratos.
- **`docs/historial/`:** lo cerrado (traspasos, listas viejas, versiones y
  barridas pasadas). Se conserva por el porqué; **nada de ahí es el estado**.
  Su `LEEME.md` dice qué hay.
- El estado, el plan y lo pendiente viven en el proyecto de claude.ai.
