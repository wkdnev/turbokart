'use strict';

// ---------------------------------------------------------------------------
// Authored visual modules. A roster entry chooses a driver and a kart by ID;
// neither asset knows about the other. Karts own effect sockets so boosts,
// wheel animation and future powers survive driver or kart swaps.
// ---------------------------------------------------------------------------
const MODULAR_DIRS_16 = [
  [0, 0], [1, 0], [2, 0], [3, 0], [4, 0], [5, 0], [6, 0], [7, 0], [8, 0],
  [7, 1], [6, 1], [5, 1], [4, 1], [3, 1], [2, 1], [1, 1]
];

const DRIVER_MODULES = {
  cherky: {
    frames: 9,
    path: 'assets/karts/cherky/modular-v5/driver',
    headCrop: [0.29, 0, 0.42, 0.42],
    headShift: 0.014
  },
  callie: {
    frames: 9,
    path: 'assets/karts/callie/modular-v3/driver',
    headCrop: [0.30, 0, 0.40, 0.43],
    headShift: 0.014
  },
  nova: {
    frames: 9,
    path: 'assets/karts/nova/modular-v1/driver',
    headCrop: [0.23, 0, 0.54, 0.48],
    headShift: 0.012
  },
  trix: {
    frames: 9,
    path: 'assets/karts/trix/modular-v1/driver',
    // The small-input animation follows the goggles and face without dragging
    // the gadget backpack across the fixed rear kart silhouette.
    headCrop: [0.30, 0.02, 0.40, 0.34],
    headShift: 0.011
  },
  grom: {
    frames: 9,
    path: 'assets/karts/grom/modular-v1/driver',
    headCrop: [0.28, 0, 0.44, 0.46],
    headShift: 0.012
  },
  penny: {
    frames: 9,
    path: 'assets/karts/penny/modular-v1/driver',
    // Move the complete coin face as one rigid embossed disc during subtle
    // lane corrections while the small body and rear kart remain planted.
    headCrop: [0.22, 0, 0.56, 0.50],
    headShift: 0.007
  },
  zed: {
    frames: 9,
    path: 'assets/karts/zed/modular-v1/driver',
    // Minor lane corrections follow ZED's expressive face and fauxhawk while
    // keeping the studded shoulders and rear kart silhouette planted.
    headCrop: [0.25, 0, 0.50, 0.48],
    headShift: 0.009
  },
  mochi: {
    frames: 9,
    path: 'assets/karts/mochi/modular-v1/driver',
    // The ears define MOCHI's expression, so minor lane corrections move the
    // whole face-and-ear group while the shoulders and kart remain planted.
    headCrop: [0.20, 0, 0.60, 0.46],
    headShift: 0.009
  },
  fang: {
    frames: 9,
    path: 'assets/karts/fang/modular-v1/driver',
    headCrop: [0.24, 0, 0.52, 0.50],
    headShift: 0.011
  },
  bolt: {
    frames: 9,
    path: 'assets/karts/bolt/modular-v1/driver',
    // Move the compact hat/eyes/beard group during small lane corrections
    // without dragging the wand, shoulders, or fixed kart silhouette.
    headCrop: [0.25, 0, 0.50, 0.50],
    headShift: 0.009
  },
  luna: {
    frames: 9,
    path: 'assets/karts/luna/modular-v1/driver',
    // Include the broad ears and compact trunk in LUNA's subtle lane-change
    // response while keeping her shoulders and the rear kart fixed.
    headCrop: [0.20, 0, 0.60, 0.48],
    headShift: 0.009
  },
  rex: {
    frames: 9,
    path: 'assets/karts/rex/modular-v1/driver',
    // Follow REX's face and horns during small corrections without moving the
    // folded wings, curled tail, shoulders or fixed rear kart silhouette.
    headCrop: [0.25, 0, 0.50, 0.47],
    headShift: 0.009
  },
  jazz: {
    frames: 9,
    path: 'assets/karts/jazz/modular-v1/driver',
    // Move JAZZ's face, curls and beret during small lane corrections while
    // the stowed trumpet, shoulders and rear kart remain firmly planted.
    headCrop: [0.27, 0, 0.46, 0.46],
    headShift: 0.009
  },
  orbit: {
    frames: 9,
    path: 'assets/karts/orbit/modular-v1/driver',
    // Keep the helmet and face moving as one sealed unit during minor lane
    // corrections while the life-support pack and kart remain steady.
    headCrop: [0.24, 0, 0.52, 0.50],
    headShift: 0.008
  },
  pip: {
    frames: 9,
    path: 'assets/karts/pip/modular-v1/driver',
    // Follow the oversized goggles during lane corrections while the little
    // mid-flap wings remain steady against the fixed rear kart view.
    headCrop: [0.30, 0, 0.40, 0.34],
    headShift: 0.011
  },
  vex: {
    frames: 9,
    path: 'assets/karts/vex/modular-v1/driver',
    // Keep the tall tail planted while the face/upper body subtly follows
    // minor steering inputs in the rear chase-camera view.
    headCrop: [0.29, 0.20, 0.42, 0.34],
    headShift: 0.008
  },
  frost: {
    frames: 9,
    path: 'assets/karts/frost/modular-v1/driver',
    // Keep the round torso and trailing scarf fixed while the face and cap
    // subtly follow minor chase-camera steering input.
    headCrop: [0.28, 0.02, 0.44, 0.40],
    headShift: 0.010
  },
  percy: {
    frames: 9,
    path: 'assets/karts/percy/modular-v2/frames/driver',
    headCrop: [0.33, 0, 0.34, 0.39],
    headShift: 0.014
  }
};

const KART_MODULES = {
  // Ground values intentionally share Percy's per-angle tyre-contact profile.
  // The visible pixels extend below that contact line; anchoring the transparent
  // canvas edge instead makes angled frames appear to hover above the road.
  cherkyBlue: {
    frames: 9,
    path: 'assets/karts/cherky/modular-v5/kart',
    sockets: [
      { ground: 0.84, exhaust: [[0.45,0.78,0,0.11],[0.56,0.78,0,0.11]], wheels: [[0.17,0.68,0.17,0.30],[0.83,0.68,0.17,0.30]], power: [0.50,0.38] },
      { ground: 0.83, exhaust: [[0.37,0.75,-0.08,0.07],[0.28,0.75,-0.09,0.06]], power: [0.49,0.38] },
      { ground: 0.84, exhaust: [[0.34,0.74,-0.10,0.05],[0.25,0.73,-0.11,0.04]], power: [0.48,0.38] },
      { ground: 0.89, exhaust: [[0.28,0.72,-0.12,0.02]], power: [0.47,0.38] },
      { ground: 0.86, exhaust: [[0.12,0.66,-0.12,0]], power: [0.47,0.38] },
      { ground: 0.66, exhaust: [[0.12,0.64,-0.11,-0.01]], power: [0.48,0.38] },
      { ground: 0.84, exhaust: [[0.14,0.61,-0.10,-0.02]], power: [0.49,0.38] },
      { ground: 0.85, exhaust: [], power: [0.50,0.38] },
      { ground: 0.84, exhaust: [], power: [0.50,0.38] }
    ]
  },
  calliePink: {
    frames: 9,
    path: 'assets/karts/callie/modular-v3/kart',
    sockets: [
      { ground: 0.84, exhaust: [[0.43,0.79,0,0.11],[0.55,0.79,0,0.11]], wheels: [[0.16,0.68,0.18,0.31],[0.84,0.68,0.18,0.31]], power: [0.50,0.38] },
      { ground: 0.83, exhaust: [[0.31,0.73,-0.09,0.06],[0.40,0.74,-0.08,0.06]], power: [0.49,0.38] },
      { ground: 0.84, exhaust: [[0.31,0.74,-0.10,0.05],[0.21,0.73,-0.11,0.04]], power: [0.48,0.38] },
      { ground: 0.89, exhaust: [[0.24,0.72,-0.12,0.02],[0.33,0.73,-0.10,0.03]], power: [0.49,0.38] },
      { ground: 0.86, exhaust: [[0.09,0.64,-0.12,0]], power: [0.48,0.38] },
      { ground: 0.66, exhaust: [[0.12,0.63,-0.11,-0.01]], power: [0.49,0.38] },
      { ground: 0.84, exhaust: [[0.12,0.61,-0.10,-0.02]], power: [0.50,0.38] },
      { ground: 0.85, exhaust: [], power: [0.50,0.38] },
      { ground: 0.84, exhaust: [], power: [0.50,0.38] }
    ]
  },
  novaCosmic: {
    frames: 9,
    path: 'assets/karts/nova/modular-v1/kart',
    sockets: [
      { ground: 0.84, exhaust: [[0.43,0.82,0,0.11],[0.56,0.82,0,0.11]], wheels: [[0.17,0.70,0.16,0.34],[0.83,0.70,0.16,0.34]], power: [0.50,0.38] },
      { ground: 0.83, exhaust: [[0.39,0.79,-0.02,0.10],[0.50,0.80,-0.01,0.10]], power: [0.52,0.38] },
      { ground: 0.84, exhaust: [[0.35,0.76,-0.05,0.08],[0.45,0.78,-0.03,0.09]], power: [0.54,0.38] },
      { ground: 0.89, exhaust: [[0.17,0.70,-0.10,0.03],[0.26,0.72,-0.09,0.04]], power: [0.55,0.38] },
      { ground: 0.86, exhaust: [[0.14,0.67,-0.12,0]], power: [0.53,0.38] },
      { ground: 0.66, exhaust: [[0.17,0.61,-0.11,-0.02]], power: [0.51,0.38] },
      { ground: 0.84, exhaust: [[0.16,0.57,-0.10,-0.03]], power: [0.50,0.38] },
      { ground: 0.85, exhaust: [[0.14,0.55,-0.08,-0.03]], power: [0.50,0.38] },
      { ground: 0.84, exhaust: [], power: [0.50,0.38] }
    ]
  },
  trixGadget: {
    frames: 9,
    path: 'assets/karts/trix/modular-v1/kart',
    sockets: [
      { ground: 0.84, exhaust: [[0.43,0.82,0,0.11],[0.56,0.82,0,0.11]], wheels: [[0.17,0.70,0.16,0.34],[0.83,0.70,0.16,0.34]], power: [0.50,0.38] },
      { ground: 0.83, exhaust: [[0.39,0.79,-0.02,0.10],[0.50,0.80,-0.01,0.10]], power: [0.52,0.38] },
      { ground: 0.84, exhaust: [[0.35,0.76,-0.05,0.08],[0.45,0.78,-0.03,0.09]], power: [0.54,0.38] },
      { ground: 0.89, exhaust: [[0.17,0.70,-0.10,0.03],[0.26,0.72,-0.09,0.04]], power: [0.55,0.38] },
      { ground: 0.86, exhaust: [[0.14,0.67,-0.12,0]], power: [0.53,0.38] },
      { ground: 0.66, exhaust: [[0.17,0.61,-0.11,-0.02]], power: [0.51,0.38] },
      { ground: 0.84, exhaust: [[0.16,0.57,-0.10,-0.03]], power: [0.50,0.38] },
      { ground: 0.85, exhaust: [[0.14,0.55,-0.08,-0.03]], power: [0.50,0.38] },
      { ground: 0.84, exhaust: [], power: [0.50,0.38] }
    ]
  },
  gromArmored: {
    frames: 9,
    path: 'assets/karts/grom/modular-v1/kart',
    sockets: [
      { ground: 0.84, exhaust: [[0.43,0.82,0,0.11],[0.56,0.82,0,0.11]], wheels: [[0.17,0.70,0.16,0.34],[0.83,0.70,0.16,0.34]], power: [0.50,0.38] },
      { ground: 0.83, exhaust: [[0.39,0.79,-0.02,0.10],[0.50,0.80,-0.01,0.10]], power: [0.52,0.38] },
      { ground: 0.84, exhaust: [[0.35,0.76,-0.05,0.08],[0.45,0.78,-0.03,0.09]], power: [0.54,0.38] },
      { ground: 0.89, exhaust: [[0.17,0.70,-0.10,0.03],[0.26,0.72,-0.09,0.04]], power: [0.55,0.38] },
      { ground: 0.86, exhaust: [[0.14,0.67,-0.12,0]], power: [0.53,0.38] },
      { ground: 0.66, exhaust: [[0.17,0.61,-0.11,-0.02]], power: [0.51,0.38] },
      { ground: 0.84, exhaust: [[0.16,0.57,-0.10,-0.03]], power: [0.50,0.38] },
      { ground: 0.85, exhaust: [[0.14,0.55,-0.08,-0.03]], power: [0.50,0.38] },
      { ground: 0.84, exhaust: [], power: [0.50,0.38] }
    ]
  },
  pennyMint: {
    frames: 9,
    path: 'assets/karts/penny/modular-v1/kart',
    sockets: [
      { ground: 0.84, exhaust: [[0.43,0.82,0,0.11],[0.56,0.82,0,0.11]], wheels: [[0.17,0.70,0.16,0.34],[0.83,0.70,0.16,0.34]], power: [0.50,0.38] },
      { ground: 0.83, exhaust: [[0.39,0.79,-0.02,0.10],[0.50,0.80,-0.01,0.10]], power: [0.52,0.38] },
      { ground: 0.84, exhaust: [[0.35,0.76,-0.05,0.08],[0.45,0.78,-0.03,0.09]], power: [0.54,0.38] },
      { ground: 0.89, exhaust: [[0.17,0.70,-0.10,0.03],[0.26,0.72,-0.09,0.04]], power: [0.55,0.38] },
      { ground: 0.86, exhaust: [[0.14,0.67,-0.12,0]], power: [0.53,0.38] },
      { ground: 0.66, exhaust: [[0.17,0.61,-0.11,-0.02]], power: [0.51,0.38] },
      { ground: 0.84, exhaust: [[0.16,0.57,-0.10,-0.03]], power: [0.50,0.38] },
      { ground: 0.85, exhaust: [[0.14,0.55,-0.08,-0.03]], power: [0.50,0.38] },
      { ground: 0.84, exhaust: [], power: [0.50,0.38] }
    ]
  },
  zedStage: {
    frames: 9,
    path: 'assets/karts/zed/modular-v1/kart',
    sockets: [
      { ground: 0.84, exhaust: [[0.43,0.82,0,0.11],[0.56,0.82,0,0.11]], wheels: [[0.17,0.70,0.16,0.34],[0.83,0.70,0.16,0.34]], power: [0.50,0.38] },
      { ground: 0.83, exhaust: [[0.39,0.79,-0.02,0.10],[0.50,0.80,-0.01,0.10]], power: [0.52,0.38] },
      { ground: 0.84, exhaust: [[0.35,0.76,-0.05,0.08],[0.45,0.78,-0.03,0.09]], power: [0.54,0.38] },
      { ground: 0.89, exhaust: [[0.17,0.70,-0.10,0.03],[0.26,0.72,-0.09,0.04]], power: [0.55,0.38] },
      { ground: 0.86, exhaust: [[0.14,0.67,-0.12,0]], power: [0.53,0.38] },
      { ground: 0.66, exhaust: [[0.17,0.61,-0.11,-0.02]], power: [0.51,0.38] },
      { ground: 0.84, exhaust: [[0.16,0.57,-0.10,-0.03]], power: [0.50,0.38] },
      { ground: 0.85, exhaust: [[0.14,0.55,-0.08,-0.03]], power: [0.50,0.38] },
      { ground: 0.84, exhaust: [], power: [0.50,0.38] }
    ]
  },
  mochiPearl: {
    frames: 9,
    path: 'assets/karts/mochi/modular-v1/kart',
    sockets: [
      { ground: 0.84, exhaust: [[0.43,0.82,0,0.11],[0.56,0.82,0,0.11]], wheels: [[0.17,0.70,0.16,0.34],[0.83,0.70,0.16,0.34]], power: [0.50,0.38] },
      { ground: 0.83, exhaust: [[0.39,0.79,-0.02,0.10],[0.50,0.80,-0.01,0.10]], power: [0.52,0.38] },
      { ground: 0.84, exhaust: [[0.35,0.76,-0.05,0.08],[0.45,0.78,-0.03,0.09]], power: [0.54,0.38] },
      { ground: 0.89, exhaust: [[0.17,0.70,-0.10,0.03],[0.26,0.72,-0.09,0.04]], power: [0.55,0.38] },
      { ground: 0.86, exhaust: [[0.14,0.67,-0.12,0]], power: [0.53,0.38] },
      { ground: 0.66, exhaust: [[0.17,0.61,-0.11,-0.02]], power: [0.51,0.38] },
      { ground: 0.84, exhaust: [[0.16,0.57,-0.10,-0.03]], power: [0.50,0.38] },
      { ground: 0.85, exhaust: [[0.14,0.55,-0.08,-0.03]], power: [0.50,0.38] },
      { ground: 0.84, exhaust: [], power: [0.50,0.38] }
    ]
  },
  fangCrimson: {
    frames: 9,
    path: 'assets/karts/fang/modular-v1/kart',
    sockets: [
      { ground: 0.84, exhaust: [[0.43,0.82,0,0.11],[0.56,0.82,0,0.11]], wheels: [[0.17,0.70,0.16,0.34],[0.83,0.70,0.16,0.34]], power: [0.50,0.38] },
      { ground: 0.83, exhaust: [[0.39,0.79,-0.02,0.10],[0.50,0.80,-0.01,0.10]], power: [0.52,0.38] },
      { ground: 0.84, exhaust: [[0.35,0.76,-0.05,0.08],[0.45,0.78,-0.03,0.09]], power: [0.54,0.38] },
      { ground: 0.89, exhaust: [[0.17,0.70,-0.10,0.03],[0.26,0.72,-0.09,0.04]], power: [0.55,0.38] },
      { ground: 0.86, exhaust: [[0.14,0.67,-0.12,0]], power: [0.53,0.38] },
      { ground: 0.66, exhaust: [[0.17,0.61,-0.11,-0.02]], power: [0.51,0.38] },
      { ground: 0.84, exhaust: [[0.16,0.57,-0.10,-0.03]], power: [0.50,0.38] },
      { ground: 0.85, exhaust: [[0.14,0.55,-0.08,-0.03]], power: [0.50,0.38] },
      { ground: 0.84, exhaust: [], power: [0.50,0.38] }
    ]
  },
  boltArcane: {
    frames: 9,
    path: 'assets/karts/bolt/modular-v1/kart',
    sockets: [
      { ground: 0.84, exhaust: [[0.43,0.82,0,0.11],[0.56,0.82,0,0.11]], wheels: [[0.17,0.70,0.16,0.34],[0.83,0.70,0.16,0.34]], power: [0.50,0.38] },
      { ground: 0.83, exhaust: [[0.39,0.79,-0.02,0.10],[0.50,0.80,-0.01,0.10]], power: [0.52,0.38] },
      { ground: 0.84, exhaust: [[0.35,0.76,-0.05,0.08],[0.45,0.78,-0.03,0.09]], power: [0.54,0.38] },
      { ground: 0.89, exhaust: [[0.17,0.70,-0.10,0.03],[0.26,0.72,-0.09,0.04]], power: [0.55,0.38] },
      { ground: 0.86, exhaust: [[0.14,0.67,-0.12,0]], power: [0.53,0.38] },
      { ground: 0.66, exhaust: [[0.17,0.61,-0.11,-0.02]], power: [0.51,0.38] },
      { ground: 0.84, exhaust: [[0.16,0.57,-0.10,-0.03]], power: [0.50,0.38] },
      { ground: 0.85, exhaust: [[0.14,0.55,-0.08,-0.03]], power: [0.50,0.38] },
      { ground: 0.84, exhaust: [], power: [0.50,0.38] }
    ]
  },
  lunaMoon: {
    frames: 9,
    path: 'assets/karts/luna/modular-v1/kart',
    sockets: [
      { ground: 0.84, exhaust: [[0.43,0.82,0,0.11],[0.56,0.82,0,0.11]], wheels: [[0.17,0.70,0.16,0.34],[0.83,0.70,0.16,0.34]], power: [0.50,0.38] },
      { ground: 0.83, exhaust: [[0.39,0.79,-0.02,0.10],[0.50,0.80,-0.01,0.10]], power: [0.52,0.38] },
      { ground: 0.84, exhaust: [[0.35,0.76,-0.05,0.08],[0.45,0.78,-0.03,0.09]], power: [0.54,0.38] },
      { ground: 0.89, exhaust: [[0.17,0.70,-0.10,0.03],[0.26,0.72,-0.09,0.04]], power: [0.55,0.38] },
      { ground: 0.86, exhaust: [[0.14,0.67,-0.12,0]], power: [0.53,0.38] },
      { ground: 0.66, exhaust: [[0.17,0.61,-0.11,-0.02]], power: [0.51,0.38] },
      { ground: 0.84, exhaust: [[0.16,0.57,-0.10,-0.03]], power: [0.50,0.38] },
      { ground: 0.85, exhaust: [[0.14,0.55,-0.08,-0.03]], power: [0.50,0.38] },
      { ground: 0.84, exhaust: [], power: [0.50,0.38] }
    ]
  },
  rexEmber: {
    frames: 9,
    path: 'assets/karts/rex/modular-v1/kart',
    sockets: [
      { ground: 0.84, exhaust: [[0.43,0.82,0,0.11],[0.56,0.82,0,0.11]], wheels: [[0.17,0.70,0.16,0.34],[0.83,0.70,0.16,0.34]], power: [0.50,0.38] },
      { ground: 0.83, exhaust: [[0.39,0.79,-0.02,0.10],[0.50,0.80,-0.01,0.10]], power: [0.52,0.38] },
      { ground: 0.84, exhaust: [[0.35,0.76,-0.05,0.08],[0.45,0.78,-0.03,0.09]], power: [0.54,0.38] },
      { ground: 0.89, exhaust: [[0.17,0.70,-0.10,0.03],[0.26,0.72,-0.09,0.04]], power: [0.55,0.38] },
      { ground: 0.86, exhaust: [[0.14,0.67,-0.12,0]], power: [0.53,0.38] },
      { ground: 0.66, exhaust: [[0.17,0.61,-0.11,-0.02]], power: [0.51,0.38] },
      { ground: 0.84, exhaust: [[0.16,0.57,-0.10,-0.03]], power: [0.50,0.38] },
      { ground: 0.85, exhaust: [[0.14,0.55,-0.08,-0.03]], power: [0.50,0.38] },
      { ground: 0.84, exhaust: [], power: [0.50,0.38] }
    ]
  },
  jazzBrass: {
    frames: 9,
    path: 'assets/karts/jazz/modular-v1/kart',
    sockets: [
      { ground: 0.84, exhaust: [[0.43,0.82,0,0.11],[0.56,0.82,0,0.11]], wheels: [[0.17,0.70,0.16,0.34],[0.83,0.70,0.16,0.34]], power: [0.50,0.38] },
      { ground: 0.83, exhaust: [[0.39,0.79,-0.02,0.10],[0.50,0.80,-0.01,0.10]], power: [0.52,0.38] },
      { ground: 0.84, exhaust: [[0.35,0.76,-0.05,0.08],[0.45,0.78,-0.03,0.09]], power: [0.54,0.38] },
      { ground: 0.89, exhaust: [[0.17,0.70,-0.10,0.03],[0.26,0.72,-0.09,0.04]], power: [0.55,0.38] },
      { ground: 0.86, exhaust: [[0.14,0.67,-0.12,0]], power: [0.53,0.38] },
      { ground: 0.66, exhaust: [[0.17,0.61,-0.11,-0.02]], power: [0.51,0.38] },
      { ground: 0.84, exhaust: [[0.16,0.57,-0.10,-0.03]], power: [0.50,0.38] },
      { ground: 0.85, exhaust: [[0.14,0.55,-0.08,-0.03]], power: [0.50,0.38] },
      { ground: 0.84, exhaust: [], power: [0.50,0.38] }
    ]
  },
  orbitRover: {
    frames: 9,
    path: 'assets/karts/orbit/modular-v1/kart',
    sockets: [
      { ground: 0.84, exhaust: [[0.43,0.82,0,0.11],[0.56,0.82,0,0.11]], wheels: [[0.17,0.70,0.16,0.34],[0.83,0.70,0.16,0.34]], power: [0.50,0.38] },
      { ground: 0.83, exhaust: [[0.39,0.79,-0.02,0.10],[0.50,0.80,-0.01,0.10]], power: [0.52,0.38] },
      { ground: 0.84, exhaust: [[0.35,0.76,-0.05,0.08],[0.45,0.78,-0.03,0.09]], power: [0.54,0.38] },
      { ground: 0.89, exhaust: [[0.17,0.70,-0.10,0.03],[0.26,0.72,-0.09,0.04]], power: [0.55,0.38] },
      { ground: 0.86, exhaust: [[0.14,0.67,-0.12,0]], power: [0.53,0.38] },
      { ground: 0.66, exhaust: [[0.17,0.61,-0.11,-0.02]], power: [0.51,0.38] },
      { ground: 0.84, exhaust: [[0.16,0.57,-0.10,-0.03]], power: [0.50,0.38] },
      { ground: 0.85, exhaust: [[0.14,0.55,-0.08,-0.03]], power: [0.50,0.38] },
      { ground: 0.84, exhaust: [], power: [0.50,0.38] }
    ]
  },
  pipSunny: {
    frames: 9,
    path: 'assets/karts/pip/modular-v1/kart',
    sockets: [
      { ground: 0.84, exhaust: [[0.43,0.82,0,0.11],[0.56,0.82,0,0.11]], wheels: [[0.17,0.70,0.16,0.34],[0.83,0.70,0.16,0.34]], power: [0.50,0.38] },
      { ground: 0.83, exhaust: [[0.39,0.79,-0.02,0.10],[0.50,0.80,-0.01,0.10]], power: [0.52,0.38] },
      { ground: 0.84, exhaust: [[0.35,0.76,-0.05,0.08],[0.45,0.78,-0.03,0.09]], power: [0.54,0.38] },
      { ground: 0.89, exhaust: [[0.17,0.70,-0.10,0.03],[0.26,0.72,-0.09,0.04]], power: [0.55,0.38] },
      { ground: 0.86, exhaust: [[0.14,0.67,-0.12,0]], power: [0.53,0.38] },
      { ground: 0.66, exhaust: [[0.17,0.61,-0.11,-0.02]], power: [0.51,0.38] },
      { ground: 0.84, exhaust: [[0.16,0.57,-0.10,-0.03]], power: [0.50,0.38] },
      { ground: 0.85, exhaust: [[0.14,0.55,-0.08,-0.03]], power: [0.50,0.38] },
      { ground: 0.84, exhaust: [], power: [0.50,0.38] }
    ]
  },
  vexVenom: {
    frames: 9,
    path: 'assets/karts/vex/modular-v1/kart',
    sockets: [
      { ground: 0.84, exhaust: [[0.43,0.82,0,0.11],[0.56,0.82,0,0.11]], wheels: [[0.17,0.70,0.16,0.34],[0.83,0.70,0.16,0.34]], power: [0.50,0.38] },
      { ground: 0.83, exhaust: [[0.39,0.79,-0.02,0.10],[0.50,0.80,-0.01,0.10]], power: [0.52,0.38] },
      { ground: 0.84, exhaust: [[0.35,0.76,-0.05,0.08],[0.45,0.78,-0.03,0.09]], power: [0.54,0.38] },
      { ground: 0.89, exhaust: [[0.17,0.70,-0.10,0.03],[0.26,0.72,-0.09,0.04]], power: [0.55,0.38] },
      { ground: 0.86, exhaust: [[0.14,0.67,-0.12,0]], power: [0.53,0.38] },
      { ground: 0.66, exhaust: [[0.17,0.61,-0.11,-0.02]], power: [0.51,0.38] },
      { ground: 0.84, exhaust: [[0.16,0.57,-0.10,-0.03]], power: [0.50,0.38] },
      { ground: 0.85, exhaust: [[0.14,0.55,-0.08,-0.03]], power: [0.50,0.38] },
      { ground: 0.84, exhaust: [], power: [0.50,0.38] }
    ]
  },
  frostSnowball: {
    frames: 9,
    path: 'assets/karts/frost/modular-v1/kart',
    sockets: [
      { ground: 0.84, exhaust: [[0.43,0.82,0,0.11],[0.56,0.82,0,0.11]], wheels: [[0.17,0.70,0.16,0.34],[0.83,0.70,0.16,0.34]], power: [0.50,0.38] },
      { ground: 0.83, exhaust: [[0.39,0.79,-0.02,0.10],[0.50,0.80,-0.01,0.10]], power: [0.52,0.38] },
      { ground: 0.84, exhaust: [[0.35,0.76,-0.05,0.08],[0.45,0.78,-0.03,0.09]], power: [0.54,0.38] },
      { ground: 0.89, exhaust: [[0.17,0.70,-0.10,0.03],[0.26,0.72,-0.09,0.04]], power: [0.55,0.38] },
      { ground: 0.86, exhaust: [[0.14,0.67,-0.12,0]], power: [0.53,0.38] },
      { ground: 0.66, exhaust: [[0.17,0.61,-0.11,-0.02]], power: [0.51,0.38] },
      { ground: 0.84, exhaust: [[0.16,0.57,-0.10,-0.03]], power: [0.50,0.38] },
      { ground: 0.85, exhaust: [[0.14,0.55,-0.08,-0.03]], power: [0.50,0.38] },
      { ground: 0.84, exhaust: [], power: [0.50,0.38] }
    ]
  },
  percyBlue: {
    frames: 9,
    path: 'assets/karts/percy/modular-v2/frames/kart',
    // Coordinates are normalized within a 104x88 frame. Exhaust entries are
    // [x, y, flameDx, flameDy]; wheel entries are [x, y, width, height].
    sockets: [
      { ground: 0.84, exhaust: [[0.43,0.82,0,0.11],[0.56,0.82,0,0.11]], wheels: [[0.17,0.70,0.16,0.34],[0.83,0.70,0.16,0.34]], power: [0.50,0.38] },
      { ground: 0.83, exhaust: [[0.39,0.79,-0.02,0.10],[0.50,0.80,-0.01,0.10]], power: [0.52,0.38] },
      { ground: 0.84, exhaust: [[0.35,0.76,-0.05,0.08],[0.45,0.78,-0.03,0.09]], power: [0.54,0.38] },
      { ground: 0.89, exhaust: [[0.17,0.70,-0.10,0.03],[0.26,0.72,-0.09,0.04]], power: [0.55,0.38] },
      { ground: 0.86, exhaust: [[0.14,0.67,-0.12,0]], power: [0.53,0.38] },
      { ground: 0.66, exhaust: [[0.17,0.61,-0.11,-0.02]], power: [0.51,0.38] },
      { ground: 0.84, exhaust: [[0.16,0.57,-0.10,-0.03]], power: [0.50,0.38] },
      { ground: 0.85, exhaust: [[0.14,0.55,-0.08,-0.03]], power: [0.50,0.38] },
      { ground: 0.84, exhaust: [], power: [0.50,0.38] }
    ]
  }
};

const RACER_VISUALS = {
  0: {
    directions: 16,
    driver: 'cherky',
    kart: 'cherkyBlue',
    renderCombined: true,
    combinedFrames: 9,
    combinedPath: 'assets/karts/cherky/modular-v5/combined',
    portraitFrame: 6,
    playerFrameStart: 0.38,
    playerTurnFrames: 1.15,
    playerDriftFrames: 2.0
  },
  1: {
    directions: 16,
    driver: 'callie',
    kart: 'calliePink',
    renderCombined: true,
    combinedFrames: 9,
    combinedPath: 'assets/karts/callie/modular-v3/combined',
    portraitFrame: 6,
    playerFrameStart: 0.38,
    playerTurnFrames: 1.15,
    playerDriftFrames: 2.0
  },
  2: {
    directions: 16,
    driver: 'nova',
    kart: 'novaCosmic',
    renderCombined: true,
    combinedFrames: 9,
    combinedPath: 'assets/karts/nova/modular-v1/combined',
    portraitFrame: 6,
    playerFrameStart: 0.38,
    playerTurnFrames: 1.15,
    playerDriftFrames: 2.0
  },
  3: {
    directions: 16,
    driver: 'trix',
    kart: 'trixGadget',
    renderCombined: true,
    combinedFrames: 9,
    combinedPath: 'assets/karts/trix/modular-v1/combined',
    portraitFrame: 6,
    playerFrameStart: 0.38,
    playerTurnFrames: 1.15,
    playerDriftFrames: 2.0
  },
  4: {
    directions: 16,
    driver: 'grom',
    kart: 'gromArmored',
    renderCombined: true,
    combinedFrames: 9,
    combinedPath: 'assets/karts/grom/modular-v1/combined',
    portraitFrame: 6,
    playerFrameStart: 0.38,
    playerTurnFrames: 1.15,
    playerDriftFrames: 2.0
  },
  5: {
    directions: 16,
    driver: 'penny',
    kart: 'pennyMint',
    renderCombined: true,
    combinedFrames: 9,
    combinedPath: 'assets/karts/penny/modular-v1/combined',
    portraitFrame: 6,
    playerFrameStart: 0.38,
    playerTurnFrames: 1.15,
    playerDriftFrames: 2.0
  },
  6: {
    directions: 16,
    driver: 'zed',
    kart: 'zedStage',
    renderCombined: true,
    combinedFrames: 9,
    combinedPath: 'assets/karts/zed/modular-v1/combined',
    portraitFrame: 6,
    playerFrameStart: 0.38,
    playerTurnFrames: 1.15,
    playerDriftFrames: 2.0
  },
  7: {
    directions: 16,
    driver: 'mochi',
    kart: 'mochiPearl',
    renderCombined: true,
    combinedFrames: 9,
    combinedPath: 'assets/karts/mochi/modular-v1/combined',
    portraitFrame: 6,
    playerFrameStart: 0.38,
    playerTurnFrames: 1.15,
    playerDriftFrames: 2.0
  },
  8: {
    directions: 16,
    driver: 'bolt',
    kart: 'boltArcane',
    renderCombined: true,
    combinedFrames: 9,
    combinedPath: 'assets/karts/bolt/modular-v1/combined',
    portraitFrame: 6,
    playerFrameStart: 0.38,
    playerTurnFrames: 1.15,
    playerDriftFrames: 2.0
  },
  9: {
    directions: 16,
    driver: 'fang',
    kart: 'fangCrimson',
    renderCombined: true,
    combinedFrames: 9,
    combinedPath: 'assets/karts/fang/modular-v1/combined',
    portraitFrame: 6,
    playerFrameStart: 0.38,
    playerTurnFrames: 1.15,
    playerDriftFrames: 2.0
  },
  10: {
    directions: 16,
    driver: 'luna',
    kart: 'lunaMoon',
    renderCombined: true,
    combinedFrames: 9,
    combinedPath: 'assets/karts/luna/modular-v1/combined',
    portraitFrame: 6,
    playerFrameStart: 0.38,
    playerTurnFrames: 1.15,
    playerDriftFrames: 2.0
  },
  11: {
    directions: 16,
    driver: 'rex',
    kart: 'rexEmber',
    renderCombined: true,
    combinedFrames: 9,
    combinedPath: 'assets/karts/rex/modular-v1/combined',
    portraitFrame: 6,
    playerFrameStart: 0.38,
    playerTurnFrames: 1.15,
    playerDriftFrames: 2.0
  },
  12: {
    directions: 16,
    driver: 'jazz',
    kart: 'jazzBrass',
    renderCombined: true,
    combinedFrames: 9,
    combinedPath: 'assets/karts/jazz/modular-v1/combined',
    portraitFrame: 6,
    playerFrameStart: 0.38,
    playerTurnFrames: 1.15,
    playerDriftFrames: 2.0
  },
  13: {
    directions: 16,
    driver: 'orbit',
    kart: 'orbitRover',
    renderCombined: true,
    combinedFrames: 9,
    combinedPath: 'assets/karts/orbit/modular-v1/combined',
    portraitFrame: 6,
    playerFrameStart: 0.38,
    playerTurnFrames: 1.15,
    playerDriftFrames: 2.0
  },
  14: {
    directions: 16,
    driver: 'pip',
    kart: 'pipSunny',
    renderCombined: true,
    combinedFrames: 9,
    combinedPath: 'assets/karts/pip/modular-v1/combined',
    portraitFrame: 6,
    playerFrameStart: 0.38,
    playerTurnFrames: 1.15,
    playerDriftFrames: 2.0
  },
  15: {
    directions: 16,
    driver: 'vex',
    kart: 'vexVenom',
    renderCombined: true,
    combinedFrames: 9,
    combinedPath: 'assets/karts/vex/modular-v1/combined',
    portraitFrame: 6,
    playerFrameStart: 0.38,
    playerTurnFrames: 1.15,
    playerDriftFrames: 2.0
  },
  16: {
    directions: 16,
    driver: 'frost',
    kart: 'frostSnowball',
    renderCombined: true,
    combinedFrames: 9,
    combinedPath: 'assets/karts/frost/modular-v1/combined',
    portraitFrame: 6,
    playerFrameStart: 0.38,
    playerTurnFrames: 1.15,
    playerDriftFrames: 2.0
  },
  17: {
    directions: 16,
    driver: 'percy',
    kart: 'percyBlue',
    combinedFrames: 9,
    combinedPath: 'assets/karts/percy/modular-v2/frames/combined',
    portraitFrame: 6,
    playerFrameStart: 0.38,
    playerTurnFrames: 1.15,
    playerDriftFrames: 2.0
  }
};
