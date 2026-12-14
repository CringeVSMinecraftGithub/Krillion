declare module 'dictionary-de' {
  const dict: { aff: Buffer; dic: Buffer };
  export default dict;
}

declare module 'nspell' {
  interface NSpellInstance {
    correct(word: string): boolean;
    suggest(word: string): string[];
    add(word: string, model?: string): NSpellInstance;
    personal(dic: string | Buffer): NSpellInstance;
  }
  function nspell(dictionary: { aff: Buffer | string; dic: Buffer | string }): NSpellInstance;
  export default nspell;
}
