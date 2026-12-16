# Diagnóstico do Rigging — Transformar dentro dos parâmetros

## Arquivos responsáveis

| Área | Arquivo |
|---|---|
| Parâmetros, keyforms, avaliação (base + parâmetros), deformadores warp/rotação, Glue, Skinning | `js/rig/engine.js` |
| Copy/Paste/Blend Form, combinações 2D (4 cantos), vinculação, validação, timeline | `js/rig/advanced.js` |
| Editor: ferramentas (Escolher, **Transformar**, Pontos, Deformar, Malha, Rotação, Traço), painéis, undo/redo, salvar | `js/rig/app.js` |
| Malha automática / triangulação | `js/rig/mesh.js` |
| Pré-visualização (WebGL, máscaras, cores) | `js/rig/render.js` |
| Runtime VTuber (câmera, voz, física, expressões) | `js/rig/runtime.js`, `js/rig/physics.js`, `js/rig/expressions.js` |
| Salvar/carregar (IndexedDB, zip) | `js/rig/store.js` (`saveModel`, `exportZip`, `importZip`) |
| Undo/redo | `app.js`: `snap()`, `undo()`, `redo()` (cópias JSON do modelo inteiro) |

## Por que o Transformar não funcionava dentro dos parâmetros

1. **Onde a transformação era gravada:** `startXf`, `xfTurn` e `xfApply` (app.js) **sempre** alteravam a forma
   base (`mesh.verts`, `warp.rect`, `rot.x/y`), ignorando o parâmetro ativo. Além disso, giravam/escalavam as
   diferenças de **todas** as chaves do objeto (`for (const k of Object.values(o.keys)) ...`), ou seja: mexer
   "num keyform" mexia na base e em todos os keyforms ao mesmo tempo.
2. **Ao trocar de keyform:** como nada era gravado no keyform, todos os keyforms mostravam a mesma
   transformação (a base mudada). Por isso "não acompanhava".
3. **Cálculo por frame:** `Evaluator.run` faz `forma final = base + Σ(diferença interpolada de cada parâmetro)`,
   só para vértices/grade (`d`), opacidade (`op`) e ordem (`z`); rotação só existia nos deformadores de rotação.
   Não havia posição/rotação/escala/inclinação por keyform para malhas e warps.
4. **Vinculação:** era só "mover junto na proporção" (`moveLinked`) + um quadrado X/Y sem grade. Os pontos da
   grade (combinações) existiam como "4 cantos" separados, criados à mão, e o controle não mostrava as
   linhas dos keyforms nem permitia escolher um ponto da grade.

## Plano de correção (sem criar sistema paralelo)

- **Motor:** cada forma (keyform) de malha/warp ganha um campo opcional `t = {x, y, r, sx, sy, kx, ky}`.
  Na avaliação: posição/rotação/inclinação **somam**, escala **multiplica**; aplicado em torno do pivô do
  objeto, antes dos deformadores pais. Deformadores de rotação continuam usando `a/x/y/s` do keyform.
  Interpolação, peso, Repeat, combinações 2D, espelho e Copy/Paste Form passam a levar `t`.
- **Transformar:** com parâmetro ativo e valor **exatamente** num keyform, grava só naquele keyform (`t`, ou
  vértices ao distorcer por cantos). Entre keyforms: aviso + "Criar keyform aqui". Sem parâmetro: forma base
  (comportamento antigo). Gizmo com alças (mover, girar, escalar, esticar/achatar, inclinar, distorcer cantos,
  pivô, travar proporção) na forma interpolada atual.
- **2D:** dois parâmetros vinculados mostram um controlador quadrado com grade nas posições dos keyforms,
  ponto vermelho, campos numéricos, toque num ponto da grade = escolher a combinação; cada ponto da grade é
  um keyform (correção bilinear em cima das formas de cada parâmetro, que começam preservadas).
- **Malhas:** manter auto/manual/pontos livres; acrescentar triangulação manual, laço, copiar/colar,
  duplicar, espelhar, suavizar, marcar "personalizada".
