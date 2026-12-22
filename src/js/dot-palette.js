// DeepCurrent moodul 3 (C1): one colour palette for every dot shape except the submarine.
// Used by the hero's seahorse and logo (hero-shapes.js `seahorse()` / `logo()`), and through `seahorse()` also by the
// donate block's and the 404 page's dot seahorse (dot-seahorse.js) and their still pictures (tools/hero-still.mjs seahorse).
// Tinted toward the brand turquoise the submarine uses for its rims and accents (_tokens.scss):
//   turquoise-500 #2BC4B8, turquoise-300 #7FE3DA, mist-100 #EAF4F4. The submarine keeps its own colours in hero-shapes.js.
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t)); // t = share of b, like color-mix(in srgb)

export const TURQ = [43, 196, 184]; // turquoise-500 #2BC4B8
export const LIGHT = [127, 227, 218]; // turquoise-300 #7FE3DA
export const MIST = [234, 244, 244]; // mist-100 #EAF4F4

export const SEA = {
  edge: LIGHT.map((v) => Math.round(v * 1.1)), // outline dots: turquoise-300 at 110 % = #8CFAF0, same hue, bright enough to match the mist-100 they were
  body: LIGHT, // most inner dots (were mist-100); darker than mist, so seahorse() draws them more opaque to keep the brightness
  accent: TURQ, // about a quarter of the inner dots (were turquoise-300)
};

export const LOGO = {
  arcs: TURQ, // the sonar arcs, as before
  emblem: LIGHT, // the seahorse inside the emblem (was mist-100)
  name: mix(MIST, LIGHT, 0.3), // the name: 70 % mist-100 + 30 % turquoise-300 = #CAEFEC (was mist-100), stays the lightest
};
