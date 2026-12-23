// The two machines whose output is the height of the board. A dot is { at: [x, y], wants }, each across from -1 to 1; wants is 1 for up and -1 for down.

// 1958. A flat board: its height is a weighted sum of where you are on it.
export function newPerceptron(weights) {
  const w = [...weights];
  const out = ([x, y]) => w[0] * x + w[1] * y + w[2];
  return {
    w, out,
    // Rosenblatt's rule: if the dot is on the wrong side, move every weight towards what it wanted.
    learn({ at: [x, y], wants }, rate) {
      if (out([x, y]) * wants > 0) return false;
      w[0] += rate * wants * x; w[1] += rate * wants * y; w[2] += rate * wants;
      return true;
    },
  };
}

// 1986. A soft one: two layers of units in between, and every weight corrected at once by back-propagation.
// Decay shrinks every weight a little at each step, which keeps the board from creasing.
const HIDDEN = 24, REACH = 2.5;
export function newNet(rand, decay = 0) {
  const H = HIDDEN, count = 3 * H + (H + 1) * H + H + 1, w = new Float64Array(count), g = new Float64Array(count), m = new Float64Array(count), v = new Float64Array(count);
  const B = 3 * H, C = B + (H + 1) * H, a = new Float64Array(H), b = new Float64Array(H), da = new Float64Array(H);
  const bell = () => rand() + rand() + rand() + rand() - 2;
  for (let i = 0; i < H; i++) { w[3 * i] = REACH * bell(); w[3 * i + 1] = REACH * bell(); w[3 * i + 2] = REACH * bell(); }
  for (let i = B; i < C; i++) w[i] = bell() * 1.7 / Math.sqrt(H);
  for (let i = C; i < count; i++) w[i] = bell() * 0.4 / Math.sqrt(H);
  let steps = 0;

  function out([x, y]) {
    for (let i = 0; i < H; i++) a[i] = Math.tanh(w[3 * i] * x + w[3 * i + 1] * y + w[3 * i + 2]);
    let sum = w[count - 1];
    for (let j = 0; j < H; j++) {
      const at = B + j * (H + 1);
      let s = w[at + H];
      for (let i = 0; i < H; i++) s += w[at + i] * a[i];
      b[j] = Math.tanh(s); sum += w[C + j] * b[j];
    }
    return Math.tanh(sum);
  }
  return {
    out,
    // One look at every dot (some may matter less, by their share), then one step (Adam) down the slope of the squared error. Gives back how far out it was.
    learn(dots, rate) {
      g.fill(0);
      let error = 0;
      for (const { at, wants, share = 1 } of dots) {
        const o = out(at), miss = o - 0.9 * wants, back = share * miss * (1 - o * o);
        error += share * miss * miss;
        da.fill(0);
        for (let j = 0; j < H; j++) {
          g[C + j] += back * b[j];
          const d = back * w[C + j] * (1 - b[j] * b[j]), k = B + j * (H + 1);
          for (let i = 0; i < H; i++) { g[k + i] += d * a[i]; da[i] += d * w[k + i]; }
          g[k + H] += d;
        }
        g[count - 1] += back;
        for (let i = 0; i < H; i++) { const d = da[i] * (1 - a[i] * a[i]); g[3 * i] += d * at[0]; g[3 * i + 1] += d * at[1]; g[3 * i + 2] += d; }
      }
      steps++;
      const mm = 1 - 0.9 ** steps, vv = 1 - 0.99 ** steps;
      for (let i = 0; i < count; i++) {
        m[i] = 0.9 * m[i] + 0.1 * g[i]; v[i] = 0.99 * v[i] + 0.01 * g[i] * g[i];
        w[i] -= rate * ((m[i] / mm) / (Math.sqrt(v[i] / vv) + 1e-8) + decay * w[i]);
      }
      return error / dots.length;
    },
  };
}
export const settled = (machine, dots, by = 0) => dots.every(({ at, wants }) => machine.out(at) * wants > by);
