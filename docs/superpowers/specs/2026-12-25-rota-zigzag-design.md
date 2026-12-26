# Rota em zig-zag e nível recomendado (design)

Aprovado pelo usuário em 2026-12-25, na conversa. Substitui a tabela da rota em `2026-12-23-monstros-rota-equipamento-design.md`.

**Objetivo:** o jogador sobe, apanha, desce, apanha de novo, volta mais forte. O nível recomendado do mapa é o do monstro mais forte dele.

- **Rota:** Menace 3 (14) → ponte (18) → Wastelands 0 (21) → Iporá (25) → Kwaiouá 0 (27), 2 (29) e 1 (33). Tabela completa no `SPEC.md` §11.4.2.
- **Decisões dele:** Bandit do 25 para o 18 e fora de Iporá, com crocodilos no lugar; Saltfang Crab do 18 para o 25; Giant Carapanã na floresta. GG5 fica no 7.
- **Escolhas minhas, aceitas:** Venom Viper sobe para Wastelands 1 e 2; Rootbound Brute sai de Wastelands; Crab em 35% em Iporá 0 e 55% em Iporá 1; a raid Ridgebreaker + Sand Scorpion vai para Wastelands 1.
- **Abordagens deixadas de lado:** Ridgebreaker na ponte (as duas barreiras teriam o mesmo dono); GG5 em 18 com o assaltante da estrada (medida e boa, mas ele preferiu a ponte); mostrar a faixa de níveis do mapa (o que mata é a frequência do mais forte).

**"+ E" no Gambit:** pronto e desligado. `GAMBIT_TWO_CONDITIONS_ENABLED=true` no `.env` da API liga (SPEC §8.3).
