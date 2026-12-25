/** The one place with the names of the elements, by id: English and Portuguese. */
const NAMES: Record<string, readonly [en: string, pt: string]> = {
  neutral: ['Neutral', 'Neutro'], earth: ['Earth', 'Terra'], water: ['Water', 'Água'], fire: ['Fire', 'Fogo'], wind: ['Wind', 'Vento'], holy: ['Holy', 'Sagrado'], shadow: ['Shadow', 'Sombras'],
};
/** English, which is also the key of the translations. */
export const ELEMENT_NAMES: Record<string, string> = Object.fromEntries(Object.entries(NAMES).map(([id, [en]]) => [id, en]));
/** The entries of the pt-BR dictionary. */
export const ELEMENT_NAMES_PT: Record<string, string> = Object.fromEntries(Object.values(NAMES));
/** For texts put together without the locale service. Undefined: no such element. */
export const elementName = (element: unknown, pt = false): string | undefined => NAMES[String(element)]?.[pt ? 1 : 0];
