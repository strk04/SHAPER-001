# HANDOFF - SHAPER 001

_Actualitzat: 2026-11-29_

## Què ha canviat (última sessió)

- PNG i descàrrega SVG integrats amb `export-image.js` de BIBLES. Presets
  conserven Custom i els mm. Mirall LAB actualitzat preservant el seu wiring.

## Estat actual

- Projecte torna a tenir només Àtom + 3D (sense 2D, sense Director — tots dos eliminats a
  petició de l'usuari en sessions recents).
- 3D: pipeline complet (formes, càmera, projecció isomètrica/perspectiva, guies, superfície,
  morph). Perspectiva optimitzada (`ctx.font` no es reassigna si la mida no canvia).
- Presets: capturen/restauren estat creatiu sencer via `preset-state.js`; carregar un preset ja
  no canvia de panell actiu.

## Verificació

```bash
node --test tests/*.test.mjs   # 26 pass (Shaper)
```

## Fitxers clau

- `main.js`, `engine.js`, `index.html`, `preset-state.js`
- `tests/project-wiring.test.mjs`

## Següent pas

- El botó local A4 300 dpi dóna 2.480 × 3.508 px amb pHYs de 11.811 px/m.
  Pendent comprovació del flux autenticat a LAB.
- `engine.js`/`motion.js` conserven `applyMotionBehaviors`/`motionBehaviors` com a codi mort, previ
  al Director — netejar-ho és una tasca separada i opcional, no demanada encara.
