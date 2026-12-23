// One colour palette for every dot shape. The submarine uses the three brand colours directly (hero-shapes.js).
// Used by the hero's seahorse and logo (hero-shapes.js `seahorse()` / `logo()`), and through `seahorse()` also by the
// donate block's and the 404 page's dot seahorse (dot-seahorse.js) and their still pictures (tools/hero-still.mjs seahorse).
// After a change here, render the seahorse's still pictures again (tools/hero-still.mjs).
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t)); // t = share of b, like color-mix(in srgb)

export const TURQ = [43, 196, 184]; // turquoise-500 #2BC4B8
export const LIGHT = [127, 227, 218]; // turquoise-300 #7FE3DA
export const MIST = [234, 244, 244]; // mist-100 #EAF4F4

export const SEA = {
  edge: LIGHT.map((v) => Math.round(v * 1.1)), // outline dots: turquoise-300 at 110 % = #8CFAF0
  body: LIGHT, // most inner dots; seahorse() draws them almost opaque, or the body looks dim
  accent: TURQ, // about a quarter of the inner dots
};

export const LOGO = {
  arcs: TURQ, // the sonar arcs
  emblem: LIGHT, // the seahorse inside the emblem
  name: mix(MIST, LIGHT, 0.3), // the name: 70 % mist-100 + 30 % turquoise-300 = #CAEFEC, the lightest part
};
