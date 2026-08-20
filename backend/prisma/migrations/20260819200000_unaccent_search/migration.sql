-- Búsqueda insensible a tildes.
--
-- En español la gente escribe "barberia", "peluqueria" o "estetica" sin acento, pero los
-- rubros están cargados como "Barbería", "Peluquería" y "Estética". Con ILIKE a secas esas
-- búsquedas devolvían cero resultados: el usuario ve una app vacía y concluye que no hay
-- profesionales, cuando en realidad sólo le faltó una tilde.
--
-- `unaccent` normaliza ambos lados de la comparación. Es IMMUTABLE-wrapped para poder
-- indexarlo si más adelante hace falta (hoy el conjunto es chico y el seq scan alcanza).
CREATE EXTENSION IF NOT EXISTS unaccent;

-- unaccent() es STABLE por definición del diccionario; se envuelve en una función IMMUTABLE
-- para que pueda usarse en índices de expresión cuando el catálogo crezca.
CREATE OR REPLACE FUNCTION flexwi_unaccent(text)
  RETURNS text
  LANGUAGE sql
  IMMUTABLE
  PARALLEL SAFE
  STRICT
AS $$ SELECT public.unaccent('public.unaccent'::regdictionary, $1) $$;
