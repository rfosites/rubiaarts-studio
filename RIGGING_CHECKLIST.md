# Checklist do Rigging

Legenda: ✅ feito e testado · 🟡 parcial · ❌ não feito

Testes automáticos do motor: `node tests/rig.test.mjs` (43 verificações: interpolação 1D, grade 2D bilinear,
isolamento entre keyforms, Copy/Paste com transformação, vinculação sem perda, salvar/carregar).
Testes no editor: Chrome sem tela (puppeteer), com mouse e eventos de toque simulados (`pointerType: 'touch'`).

## Fase 1: Transformar dentro dos parâmetros
- ✅ Transformação gravada no keyform (`form.t`: posição, rotação, escala X/Y, inclinação X/Y). A base não é tocada.
- ✅ Valor final = base + parâmetros (posição/rotação/inclinação somam; escala multiplica), em torno do pivô.
- ✅ Com valor exatamente num keyform: grava só nele. Os outros keyforms ficam iguais (teste T5).
- ✅ Entre keyforms: aviso + "Criar keyform aqui"; nada é gravado (teste T6).
- ✅ Sem parâmetro: edita a forma base (comportamento antigo).
- ✅ Arrastar o parâmetro interpola sem saltos (teste T4). O gizmo fica na forma interpolada atual.
- ✅ Mover, girar (alça redonda), escala proporcional (cantos), esticar/achatar (laterais), inclinar (modo Inclinar),
  distorcer cada canto (modo Distorcer cantos, grava nos vértices do keyform), espelhar (⇋), travar proporção,
  várias peças ao mesmo tempo.
- ✅ Pivô salvo por peça: arrastar a cruz vermelha com uma peça escolhida grava nela, sem mexer no desenho dos keyforms.
  Com várias peças escolhidas, o pivô é do grupo e vale só durante a seleção.
- ✅ Undo/redo (T7), salvar e recarregar (T8).
- 🟡 Toque/S Pen: usa Pointer Events com `touch-action: none` e alças com área mínima para o dedo e a caneta.
  Testado com mouse e toque simulado; não foi testado num tablet de verdade.
- 🟡 Escala e inclinação no keyform usam os eixos da própria peça (como no Cubism). Peça já girada + esticar
  "na tela" estica no eixo da peça, não no da tela.

## Fase 2: Vinculação 2D
- ✅ Dois vinculados: controlador quadrado com grade nas posições dos keyforms, ponto vermelho e campos numéricos.
- ✅ Tocar num cruzamento escolhe aquela combinação; arrastar muda os dois, inclusive na diagonal.
- ✅ Cada cruzamento é um keyform (correção bilinear em cima das formas de cada parâmetro). O Transformar grava nele.
- ✅ Interpolação bilinear (teste: meio da célula = 1/4 da correção do canto).
- ✅ "+ Linha aqui" / "− Linha": acrescenta ou tira keyforms num eixo; a grade se atualiza sem perder as formas.
- ✅ Desvincular, revincular e trocar eixos sem perder dados. Vários controladores independentes.
- ✅ Os parâmetros continuam funcionando sozinhos. Com três ou mais vinculados, eles se movem juntos na proporção.

## Fase 3: Malhas
- ✅ Três métodos independentes: malha automática, malha manual/personalizada, pontos livres sem malha (deformador de curva).
- ✅ Pôr, tirar e mover pontos; seleção por laço; ligar 3 pontos (triângulo manual); tirar triângulo.
- ✅ Densidade (Mais/Menos pontos), suavizar (bordas protegidas), "Tornar personalizada" (a malha automática pede confirmação).
- ✅ Copiar/colar malha entre peças, espelhar malha, duplicar peça. As formas das chaves são reamostradas.
- ✅ Vértices gravados por keyform (Pontos, Deformar, Distorcer cantos), com undo/redo.
- ✅ Copiar/colar e espelhar malha mantêm o Skinning (pesos reamostrados) e refazem o Glue onde os pontos encostam;
  se nenhum encostar, o Glue sai e o app avisa. Pôr e tirar pontos também ajusta os dois.

## Fase 4
- ✅ 4.1 Parâmetros: nome/ID, limites, grupos, busca, validação, duplicar, lote, apagar keyform(s) com confirmação,
  travar padrão, selecionar peças.
- ✅ 4.2 Copy/Paste/Paste Special/Blend Form, com espelho; a transformação entra como propriedade.
- ✅ 4.3 Interpolação linear/suave/Bézier/degrau por parâmetro; curva Bézier com alças arrastáveis ou por números.
- ✅ 4.4 Opacidade, visibilidade, ordem, Multiply/Screen, máscara invertida por parâmetro.
- 🟡 4.5 Warp, rotação, hierarquia, Skinning (pesos automáticos, sem pintura manual), ArtPath, Glue, áreas de toque,
  Motion Mirroring, edição espelhada, Repeat, pesos. Deformação compartilhada = colocar as peças no mesmo deformador.
- ✅ 4.6 Timeline: copiar, recortar, colar, mover, mudar entre trilhas, modos de colagem, interpolação por trecho,
  curvas Bézier com alças (vão para o .motion3.json).
- ✅ 4.7 VTuber: rastreamento, voz/fonemas, piscar, física, expressões, prioridade por parâmetro.

## Não possível
- ❌ Gerar `.moc3` / `.cmo3` (formatos fechados do Live2D).

## Apresentação VTuber + exportação VTube Studio (Prompt 1)
- [x] Expressões do Rigging aparecem sozinhas no Estúdio (mesmo registro, sem cópia), com ícone, tecla, liga/desliga, Neutro
- [x] Modo Editar no Estúdio: nome, ícone, intensidade, entrada/saída, duração, transição, tecla, reordenar, esconder (não apaga do rig)
- [x] Combinar várias ou "uma de cada vez"; força geral; tecla do Neutro
- [x] Com câmera: por expressão, escolher quais partes (cabeça, olhos, olhar, sobrancelhas, boca) seguem o rosto
- [x] Sincronização Rig ↔ Estúdio (BroadcastChannel + ao voltar para a aba), sem perder edições dos dois lados
- [x] Copiar parâmetros entre camadas (todos ou escolhidos, várias de destino), adaptando à malha de destino; espelho troca L/R e inverte direção (AngleX/Z, BodyAngleX/Z, EyeBallX...) incluindo transformação e grades 2D
- [x] Duplicar deformador espelhado
- [x] Pacote VTube Studio/Cubism: physics3, cdi3, exp3, motion3, model3, PSD com camadas, texturas, ícone, LEIA-ME
- [ ] .moc3: formato binário fechado da Live2D; só o Cubism Editor gera (documentado no LEIA-ME, sem arquivo falso)
- Testes: tests/rig.test.mjs (transferKeys, track, força) + navegador (Estúdio, sync, pacote validado, PSD 8BPS)

## Prompt mestre: Partes 6 (parcial), 7 e 8
- [x] Expressão isolada: editar dentro dela guarda só as diferenças; a personagem base não muda (tests/camadas.test.mjs)
- [x] Aparências (roupa, penteado, acessório) no mesmo rig, com troca de imagem; aparecem no Estúdio
- [x] Opacidade global e por parâmetro
- [x] Contorno claro: causa era a cor da textura sem alfa pré-multiplicado (medido antes/depois no navegador)
- [x] Bordas cortadas (queixo, laterais): a malha automática deixava pixels de fora; agora a cobertura é garantida (tests/malha.test.mjs). Personagens antigas: botão "Recuperar bordas cortadas"
- [x] Desfazer/Refazer do rig continua depois de fechar e reabrir
- [ ] Não testado em tablet com caneta nem com personagem real importada de PSD

## Prompt mestre: Parte 9 (animação) e parte da 6 e da 11
- [x] Desfazer/Refazer do desenho e da animação gravado junto com o trabalho (tests/quadros.test.mjs + navegador)
- [x] Seleção múltipla de quadros, copiar/recortar/colar, repetir, arrastar, marcas, exposição própria por camada
- [x] Papel vegetal configurável, trajetória, câmera com marcas, áudio com corte, pastas, referência, etiquetas
- [x] Exportar MP4, WebM, GIF e PNG com trecho, tamanho, fps e qualidade; pincéis próprios, atalhos e layouts
- [x] Lip sync: as formas por vogal agora valem no Estúdio (antes só o volume chegava); calibrar com a própria voz
- [x] Física: rigidez, massa, ângulo máximo, barreiras, encadeamento, copiar/colar, pausar
- [x] Seleção e ajuste de cores no desenho; "Procurar problemas" no rig; cópia de segurança e versões
- [x] Máscara de camada (esconder sem apagar), biblioteca de componentes, mapa de conexões, painéis soltos, temas, barra de ferramentas própria
- [x] Inclinação da S Pen (calculada e testada por conta; falta sentir na caneta real), importar SVG, GIF e vídeo (tests/extras.test.mjs + navegador)
- [ ] Ainda de fora: colisão real entre peças (há barreiras na física), WebM transparente
- [ ] .moc3 não é possível (formato fechado). Nada testado em tablet, S Pen, câmera ou microfone reais
