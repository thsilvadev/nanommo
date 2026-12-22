import { isTypingTarget } from './typing-target';

const input = (type: string) => Object.assign(document.createElement('input'), { type });

describe('isTypingTarget', () => {
  it('is true for fields that take text', () => {
    const editable = document.createElement('div');
    editable.setAttribute('contenteditable', 'true');
    document.body.appendChild(editable);
    for (const target of [input('text'), input('number'), input('search'), document.createElement('textarea'), document.createElement('select'), editable]) {
      expect(isTypingTarget(target)).withContext((target as HTMLElement).outerHTML).toBeTrue();
    }
    editable.remove();
  });

  it('is false for controls that only click', () => {
    for (const target of [input('checkbox'), input('radio'), input('button'), document.createElement('button'), document.createElement('div'), null]) {
      expect(isTypingTarget(target)).toBeFalse();
    }
  });
});
