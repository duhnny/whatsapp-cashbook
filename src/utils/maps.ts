export const zeroRecordFromEnum = <T extends Record<string, string>>(e: T) => {
  const initialValue: Record<string, number> = {};

  const result = Object.values(e).reduce((acc, currentEnumValue) => {
    acc[currentEnumValue] = 0; // ✅ Sem erro de índice agora!
    return acc;
  }, initialValue);

  return result as Record<T[keyof T], number>;
};

export function omitKeys<T extends object, K extends keyof T>(obj: T, chaves: K[]): Omit<T, K> {
  const chavesParaRemover = new Set(chaves);
  
  // Filtra as entradas do objeto e reconstrói um novo objeto
  return Object.fromEntries(
    Object.entries(obj).filter(([chave]) => !chavesParaRemover.has(chave as K))
  ) as Omit<T, K>;
};

/** Extends objects keeping prototype getters (e.g. Fastify's id, ip, headers...). */
export const extend = <In extends object, P extends object>(original: In, patch: P): Omit<In, keyof P> & P =>
  Object.create(
    original,
    Object.fromEntries(
      Object.entries(patch).map(([k, value]) => [
        k,
        { value, enumerable: true, writable: true, configurable: true },
      ]),
    ),
  );
 
