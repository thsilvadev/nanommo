# Tasks

- [x] 1. Shared: fauna types, `faunaPoseAt`, validator rules (`apps/api/test/town-fauna-shared.test.js`)
- [x] 2. API: pure chicken and dog brains (`apps/api/test/town-fauna-brains.test.js`)
- [x] 3. API: loop, Redis lock per Town, state, publishing, holder cache (`apps/api/test/town-fauna-service.test.js`)
- [x] 4. Frontend: models, sounds, store and renderer (`town-fauna.spec.ts`, `town.store.spec.ts`, `town-runtime.spec.ts`)
- [x] 5. Catalogue: Sierra's chicken and the Outpost's dog; scenario on the real catalogue (`apps/api/test/town-fauna-scenario.test.js`)
- [x] 7. Shared: perches ≥ 3 for macaws and monkeys, a cat needs `follows` (`town-fauna-shared.test.js`)
- [x] 8. API: cat, macaw and monkey brains (`town-fauna-brains.test.js`)
- [x] 9. API: `town:faunaClick` (`town-fauna-service.test.js`, `town-event-gateway.test.js`)
- [x] 10. Frontend: models, sounds, the pair, the unicycle, clicking the monkey (`town-fauna.spec.ts`, `town-runtime.spec.ts`, `town-scene.component.spec.ts`, `town.store.spec.ts`)
- [x] 11. Catalogue: Caelum's cat, Kwaiouá's macaws, Aramaia's monkey; scenario on the real catalogue (`town-fauna-scenario.test.js`)
- [x] 12. Feedback round: chicken dodges on click (10 in 30 s → coop, slower flights), cat less aloof, macaws never leave, animals 1.8×, arrival desync (`town-fauna-brains.test.js`, `town-fauna-service.test.js`, `town-fauna-scenario.test.js`, `town-event-gateway.test.js`, `town-fauna.spec.ts`, `town.store.spec.ts`)
- [ ] 6. (Done live 2026-12-18: Sierra chicken with two clients — dodges, coop, reload, arrival; Aramaia monkey click on two clients. Left: Outpost dog, Caelum cat, Kwaiouá macaws.) Check in the running game with two clients: click the chicken 10 times within 30 s, wait 2 minutes; carry meat in the Outpost, store it, go offline; in Caelum carry milk; in Kwaiouá watch the pair; in Aramaia click the monkey from one client and watch it flee on both
- [x] 13. Second feedback round: map room move on arrival (every tab) + `map:presence` (`gateway-map-room.test.js`, `town-event-gateway.test.js`), 1 s heartbeat and animals always listed (`town-fauna-service.test.js`, `town.store.spec.ts`), retry with a new seed (`town-fauna-liveness.test.js`), chicken not clickable (`town-fauna-brains.test.js`, `town-fauna-scenario.test.js`, `town-fauna.spec.ts`, `town-runtime.spec.ts`), four-legged monkey (`town-fauna.spec.ts`)
