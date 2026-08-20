import { slugify } from './slug.util';

describe('slugify', () => {
  it('normaliza acentos, espacios y mayúsculas', () => {
    expect(slugify('Estética Facial')).toBe('estetica-facial');
    expect(slugify('  Barbería  ')).toBe('barberia');
    expect(slugify('Juan Pérez!!')).toBe('juan-perez');
  });

  it('colapsa separadores y recorta guiones', () => {
    expect(slugify('a---b__c')).toBe('a-b-c');
    expect(slugify('-hola-')).toBe('hola');
  });
});
