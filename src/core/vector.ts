export function dot(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let s = 0
  for (let i = 0; i < a.length; i++) s += a[i]! * b[i]!
  return s
}

export function normalize(v: number[]): number[] {
  const len = Math.sqrt(dot(v, v))
  return len === 0 ? v : v.map((x) => x / len)
}
