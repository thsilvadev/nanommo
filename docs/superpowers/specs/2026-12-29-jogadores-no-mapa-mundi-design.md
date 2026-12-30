# Jogadores no mapa-múndi, em três zooms

**Por quê:** sentir que o mundo está acontecendo, não só o seu grind.

## O que o jogador vê
| Zoom | O que aparece | Clique |
|---|---|---|
| Longe | só o mapa, como hoje | viaja |
| Médio | por mapa, um pino com até 3 retratos sobrepostos e "+N" | no pino: aproxima até o mapa; no resto: viaja |
| Perto (o quadrado quase enche o canvas) | um ponto branco por personagem, andando ao acaso; grupos juntos; online com retrato sobre o ponto | no retrato: nome, nível, PM |

- Só mapas que você já explorou. Offline é só o ponto, sem clique. No pino, os retratos são de quem está online, e "+N" conta todo mundo que sobrou. Só offline: pino com pontinhos e o número.
- Convite não aparece aqui: continua exigindo o mesmo mapa.

## Como funciona
- `GET /world/players`: o servidor filtra por mapas explorados e bloqueios. Por mapa: total, até 50 online (id, nome, nível, aparência, grupo) e quantos offline. Lido ao abrir o mapa e a cada 15 s.
- **A posição do ponto é decorativa:** sai de id + relógio, então todos veem parecido sem tráfego. O jogo só sabe o mapa.
- Retratos: o mesmo gerador do painel de grupo, um por vez e guardado na sessão.
- Os pontos só existem no zoom perto e para os mapas na tela.

## Abordagens
1. **Camada sobre o mapa atual.** **Escolhida.**
2. Mapa 3D visto de cima com lutas: muito mais caro, e as lutas ficam para as streams.
3. Refazer o mapa antes: a arte pode ser trocada depois sem mexer nesta camada.

## Em aberto
1. **Arte:** são 153 px por quadrado; perto, ela amplia cerca de 5 vezes e borra. Proposta: versão ampliada por IA, em pedaços baixados só no zoom perto, com amostra para aprovar.
2. **Viajar no zoom perto:** proposta de botão "Viajar para cá", já que o clique no chão seria acidental.
