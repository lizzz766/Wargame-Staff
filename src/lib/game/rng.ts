export type Rng = { state: number; int: (a: number, b: number) => number; range: (a: number, b: number) => number; chance: (p: number) => boolean };

export function seedFrom(n: number) {
  return (n >>> 0) || 1;
}

export function createRng(seed: number): Rng {
  let s = seedFrom(seed);
  const next = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  return {
    get state() {
      return s;
    },
    set state(v) {
      s = seedFrom(v);
    },
    int(a, b) {
      return a + Math.floor(next() * (b - a + 1));
    },
    range(a, b) {
      return a + next() * (b - a);
    },
    chance(p) {
      return next() < p;
    },
  };
}
