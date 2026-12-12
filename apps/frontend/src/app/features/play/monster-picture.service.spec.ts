import { TestBed } from '@angular/core/testing';
import { MONSTER_PICTURE_RENDER, MonsterPictureService, renderMonsterPicture } from './monster-picture.service';

const settle = () => new Promise((resolve) => setTimeout(resolve));

describe('MonsterPictureService', () => {
  it('renders each species once and keeps going after one fails', async () => {
    const render = jasmine.createSpy('render').and.callFake(async (id: string) => { if (id === 'mon_bad') throw new Error('no model'); return 'png:' + id; });
    TestBed.configureTestingModule({ providers: [{ provide: MONSTER_PICTURE_RENDER, useValue: render }] });
    const pictures = TestBed.inject(MonsterPictureService);
    expect(pictures.url('mon_bad')).toBe('');
    expect(pictures.url('mon_slime')).toBe('');
    pictures.url('mon_slime');
    await settle();
    expect(pictures.url('mon_slime')).toBe('png:mon_slime');
    expect(pictures.url('mon_bad')).toBe('');
    expect(render).toHaveBeenCalledTimes(2);
  });

  it('draws the real 3D model, not an empty picture (the slime is translucent)', async () => {
    for (const id of ['mon_slime', 'mon_bandit']) {
      const image = new Image();
      image.src = await renderMonsterPicture(id);
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width; canvas.height = image.height;
      const context = canvas.getContext('2d')!;
      context.drawImage(image, 0, 0);
      const alpha = context.getImageData(0, 0, canvas.width, canvas.height).data.filter((_, i) => i % 4 === 3);
      expect(alpha.filter((a) => a > 40).length / alpha.length).withContext(id).toBeGreaterThan(0.05);
    }
  }, 30_000);
});
