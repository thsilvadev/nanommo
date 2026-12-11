import { ShopBubble, shopBubbleVisible } from './town-shop-bubble';
import { SpeechBubble } from './town-speech-bubble';

describe('shop bubble', () => {
  it('hidden without shop / after until / while chat is up', () => {
    expect(shopBubbleVisible(undefined, 0, false)).toBeFalse();
    expect(shopBubbleVisible(null, 0, false)).toBeFalse();
    expect(shopBubbleVisible({ title: 'Zé', until: 1000 }, 999, false)).toBeTrue();
    expect(shopBubbleVisible({ title: 'Zé', until: 1000 }, 1000, false)).toBeFalse();
    expect(shopBubbleVisible({ title: 'Zé', until: 1000 }, 10, true)).toBeFalse();
    expect(shopBubbleVisible({ title: '', until: 1000 }, 10, false)).toBeFalse();
  });

  it('is taller than a chat bubble for the same text', () => {
    const shop = new ShopBubble('Zé', 'ze-id');
    const speech = new SpeechBubble('Zé');
    shop.step(1, 0);
    speech.step(performance.now() + 1000, 1, 0); // past the pop-in
    expect(shop.sprite.scale.y).toBeGreaterThan(speech.sprite.scale.y);
    shop.dispose();
    speech.dispose();
  });

  it('is pickable as the shop of its character and follows visibility', () => {
    const shop = new ShopBubble('Poções do Zé', 'ze-id');
    expect(shop.sprite.name).toBe('shop-bubble');
    expect(shop.sprite.userData['pick']).toEqual({ kind: 'shop', id: 'ze-id' });
    expect(shop.visible(500, { title: 'Poções do Zé', until: 1000 }, false)).toBeTrue();
    expect(shop.sprite.visible).toBeTrue();
    expect(shop.visible(500, { title: 'Poções do Zé', until: 1000 }, true)).toBeFalse();
    expect(shop.sprite.visible).toBeFalse();
    expect(shop.visible(1500, { title: 'Poções do Zé', until: 1000 }, false)).toBeFalse();
    shop.dispose();
  });

  it('sits above the name plate and grows with the zoom scale', () => {
    const shop = new ShopBubble('Zé', 'ze-id');
    shop.step(1, 2);
    const y1 = shop.sprite.position.y;
    const h1 = shop.sprite.scale.y;
    expect(y1).toBeGreaterThan(2);
    shop.step(2, 2);
    expect(shop.sprite.scale.y).toBeCloseTo(h1 * 2, 5);
    shop.dispose();
  });
});
