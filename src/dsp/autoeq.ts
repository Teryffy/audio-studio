export interface AutoEqBand {
  type: 'lowshelf' | 'highshelf' | 'peaking';
  frequency: number;
  gain: number;
  q: number;
}

export interface AutoEqProfile {
  id: string;
  name: string;
  brand: string;
  preampDb: number;
  bands: readonly AutoEqBand[];
}

/**
 * Curated Harman-target parametric correction profiles for popular headphones & earbuds.
 * Applied as a dedicated transparent DSP stage so your 32-band EQ and presets stay clean on top.
 */
export const AUTOEQ_PROFILES: readonly AutoEqProfile[] = [
  {
    id: 'airpods-pro-2',
    name: 'AirPods Pro 2',
    brand: 'Apple',
    preampDb: -2.4,
    bands: [
      { type: 'lowshelf', frequency: 95, gain: -1.6, q: 0.71 },
      { type: 'peaking', frequency: 240, gain: -1.8, q: 1.1 },
      { type: 'peaking', frequency: 1450, gain: 1.4, q: 1.6 },
      { type: 'peaking', frequency: 3100, gain: 2.2, q: 1.8 },
      { type: 'peaking', frequency: 6400, gain: -2.6, q: 2.4 },
      { type: 'highshelf', frequency: 10500, gain: 2.4, q: 0.71 },
    ],
  },
  {
    id: 'airpods-pro-1',
    name: 'AirPods Pro (1st Gen)',
    brand: 'Apple',
    preampDb: -3.2,
    bands: [
      { type: 'lowshelf', frequency: 85, gain: 2.4, q: 0.71 },
      { type: 'peaking', frequency: 260, gain: -2.2, q: 1.1 },
      { type: 'peaking', frequency: 2900, gain: 2.8, q: 1.5 },
      { type: 'peaking', frequency: 6000, gain: -2.8, q: 2.6 },
      { type: 'highshelf', frequency: 10000, gain: 3.1, q: 0.71 },
    ],
  },
  {
    id: 'airpods-3',
    name: 'AirPods 3 / AirPods 4',
    brand: 'Apple',
    preampDb: -4.2,
    bands: [
      { type: 'lowshelf', frequency: 65, gain: 4.5, q: 0.71 },
      { type: 'peaking', frequency: 210, gain: -2.6, q: 1.2 },
      { type: 'peaking', frequency: 1700, gain: 1.8, q: 1.4 },
      { type: 'peaking', frequency: 4200, gain: 2.5, q: 1.7 },
      { type: 'highshelf', frequency: 11000, gain: 2.0, q: 0.71 },
    ],
  },
  {
    id: 'airpods-max',
    name: 'AirPods Max',
    brand: 'Apple',
    preampDb: -3.5,
    bands: [
      { type: 'lowshelf', frequency: 85, gain: -1.4, q: 0.71 },
      { type: 'peaking', frequency: 220, gain: -1.5, q: 1.1 },
      { type: 'peaking', frequency: 3400, gain: 3.4, q: 1.6 },
      { type: 'peaking', frequency: 5800, gain: 2.1, q: 2.0 },
      { type: 'highshelf', frequency: 9500, gain: 1.8, q: 0.71 },
    ],
  },
  {
    id: 'earpods',
    name: 'Apple EarPods',
    brand: 'Apple',
    preampDb: -4.8,
    bands: [
      { type: 'lowshelf', frequency: 70, gain: 5.2, q: 0.71 },
      { type: 'peaking', frequency: 250, gain: -3.2, q: 1.0 },
      { type: 'peaking', frequency: 3200, gain: 3.4, q: 1.5 },
      { type: 'highshelf', frequency: 9000, gain: 3.0, q: 0.71 },
    ],
  },
  {
    id: 'sony-xm5',
    name: 'Sony WH-1000XM5',
    brand: 'Sony',
    preampDb: -2.8,
    bands: [
      { type: 'lowshelf', frequency: 105, gain: -2.6, q: 0.71 },
      { type: 'peaking', frequency: 210, gain: -3.4, q: 1.0 },
      { type: 'peaking', frequency: 950, gain: 1.4, q: 1.4 },
      { type: 'peaking', frequency: 3100, gain: 2.9, q: 1.5 },
      { type: 'peaking', frequency: 6500, gain: -1.8, q: 2.5 },
      { type: 'highshelf', frequency: 11000, gain: 2.2, q: 0.71 },
    ],
  },
  {
    id: 'sony-xm4',
    name: 'Sony WH-1000XM4',
    brand: 'Sony',
    preampDb: -3.0,
    bands: [
      { type: 'lowshelf', frequency: 110, gain: -3.8, q: 0.71 },
      { type: 'peaking', frequency: 200, gain: -3.6, q: 0.9 },
      { type: 'peaking', frequency: 1300, gain: 1.6, q: 1.5 },
      { type: 'peaking', frequency: 3300, gain: 3.2, q: 1.4 },
      { type: 'highshelf', frequency: 10000, gain: 2.6, q: 0.71 },
    ],
  },
  {
    id: 'hd650',
    name: 'Sennheiser HD 650 / 6XX',
    brand: 'Sennheiser',
    preampDb: -4.5,
    bands: [
      { type: 'lowshelf', frequency: 75, gain: 4.8, q: 0.71 },
      { type: 'peaking', frequency: 190, gain: -1.8, q: 1.1 },
      { type: 'peaking', frequency: 3400, gain: -1.2, q: 1.8 },
      { type: 'peaking', frequency: 5800, gain: 2.0, q: 2.1 },
      { type: 'highshelf', frequency: 10500, gain: 2.4, q: 0.71 },
    ],
  },
  {
    id: 'dt770',
    name: 'Beyerdynamic DT 770 Pro',
    brand: 'Beyerdynamic',
    preampDb: -2.6,
    bands: [
      { type: 'lowshelf', frequency: 75, gain: 2.2, q: 0.71 },
      { type: 'peaking', frequency: 210, gain: 2.6, q: 1.6 },
      { type: 'peaking', frequency: 3800, gain: 2.2, q: 1.9 },
      { type: 'peaking', frequency: 8200, gain: -5.4, q: 3.2 },
      { type: 'highshelf', frequency: 12000, gain: -1.8, q: 0.71 },
    ],
  },
  {
    id: 'dt990',
    name: 'Beyerdynamic DT 990 Pro',
    brand: 'Beyerdynamic',
    preampDb: -4.0,
    bands: [
      { type: 'lowshelf', frequency: 75, gain: 4.2, q: 0.71 },
      { type: 'peaking', frequency: 200, gain: -2.5, q: 1.0 },
      { type: 'peaking', frequency: 3600, gain: 2.0, q: 1.8 },
      { type: 'peaking', frequency: 8500, gain: -6.2, q: 2.8 },
      { type: 'highshelf', frequency: 12500, gain: -2.4, q: 0.71 },
    ],
  },
  {
    id: 'hyperx-cloud2',
    name: 'HyperX Cloud II / Alpha',
    brand: 'HyperX',
    preampDb: -2.8,
    bands: [
      { type: 'lowshelf', frequency: 90, gain: -1.2, q: 0.71 },
      { type: 'peaking', frequency: 240, gain: -2.4, q: 1.2 },
      { type: 'peaking', frequency: 3800, gain: 3.0, q: 1.6 },
      { type: 'peaking', frequency: 8400, gain: -3.4, q: 2.6 },
      { type: 'highshelf', frequency: 11500, gain: 1.8, q: 0.71 },
    ],
  },
  {
    id: 'm50x',
    name: 'Audio-Technica ATH-M50x',
    brand: 'Audio-Technica',
    preampDb: -2.5,
    bands: [
      { type: 'lowshelf', frequency: 95, gain: -2.2, q: 0.71 },
      { type: 'peaking', frequency: 250, gain: -1.6, q: 1.2 },
      { type: 'peaking', frequency: 1500, gain: -1.5, q: 1.6 },
      { type: 'peaking', frequency: 3600, gain: 2.6, q: 1.7 },
      { type: 'peaking', frequency: 9200, gain: -2.6, q: 2.4 },
    ],
  },
];

export function findAutoEqProfile(id: string): AutoEqProfile | undefined {
  return AUTOEQ_PROFILES.find((p) => p.id === id);
}
