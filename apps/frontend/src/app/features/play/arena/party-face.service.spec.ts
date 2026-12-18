import { TestBed } from '@angular/core/testing';
import { CHARACTER_FACE_RENDER } from './character-face.service';
import { PartyFaceService } from './party-face.service';

describe('PartyFaceService', () => {
  it('renders each ally look once, one at a time, and hands the picture back when ready', async () => {
    const render = jasmine.createSpy('render').and.callFake(async (look: any) => `data:${look.appearance.hair}`);
    TestBed.configureTestingModule({ providers: [{ provide: CHARACTER_FACE_RENDER, useValue: { webglAvailable: () => true, render } }] });
    const faces = TestBed.inject(PartyFaceService);
    const a = { sex: 'female', heightCm: 165, appearance: { hair: 'a' } } as any;
    const b = { sex: 'male', heightCm: 180, appearance: { hair: 'b' } } as any;
    expect(faces.face(a)).toBeNull();
    expect(faces.face(a)).toBeNull();
    expect(faces.face(b)).toBeNull();
    expect(faces.face(null)).toBeNull();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(render).toHaveBeenCalledTimes(2);
    expect(faces.face(a)).toBe('data:a');
    expect(faces.face(b)).toBe('data:b');
    expect(render).toHaveBeenCalledTimes(2);
  });

  it('draws nothing without WebGL', () => {
    const render = jasmine.createSpy('render');
    TestBed.configureTestingModule({ providers: [{ provide: CHARACTER_FACE_RENDER, useValue: { webglAvailable: () => false, render } }] });
    expect(TestBed.inject(PartyFaceService).face({ sex: 'male', heightCm: 180, appearance: {} } as any)).toBeNull();
    expect(render).not.toHaveBeenCalled();
  });
});
