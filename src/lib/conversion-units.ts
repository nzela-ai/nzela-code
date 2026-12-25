export type LinearUnit = { id: string; name: string; symbol: string; factor: number }

export const KINDS = {
  length: {
    label: 'Length',
    units: [
      { id: 'mm', name: 'Millimeters', symbol: 'mm', factor: 0.001 },
      { id: 'cm', name: 'Centimeters', symbol: 'cm', factor: 0.01 },
      { id: 'm', name: 'Meters', symbol: 'm', factor: 1 },
      { id: 'km', name: 'Kilometers', symbol: 'km', factor: 1000 },
      { id: 'in', name: 'Inches', symbol: 'in', factor: 0.0254 },
      { id: 'ft', name: 'Feet', symbol: 'ft', factor: 0.3048 },
      { id: 'yd', name: 'Yards', symbol: 'yd', factor: 0.9144 },
      { id: 'mi', name: 'Miles', symbol: 'mi', factor: 1609.344 },
      { id: 'nmi', name: 'Nautical miles', symbol: 'nmi', factor: 1852 },
    ],
  },
  area: {
    label: 'Area',
    units: [
      { id: 'cm2', name: 'Square centimeters', symbol: 'cm²', factor: 0.0001 },
      { id: 'm2', name: 'Square meters', symbol: 'm²', factor: 1 },
      { id: 'ha', name: 'Hectares', symbol: 'ha', factor: 10_000 },
      { id: 'km2', name: 'Square kilometers', symbol: 'km²', factor: 1_000_000 },
      { id: 'in2', name: 'Square inches', symbol: 'in²', factor: 0.00064516 },
      { id: 'ft2', name: 'Square feet', symbol: 'ft²', factor: 0.09290304 },
      { id: 'yd2', name: 'Square yards', symbol: 'yd²', factor: 0.83612736 },
      { id: 'ac', name: 'Acres', symbol: 'ac', factor: 4046.8564224 },
      { id: 'mi2', name: 'Square miles', symbol: 'mi²', factor: 2_589_988.110336 },
    ],
  },
  volume: {
    label: 'Volume',
    units: [
      { id: 'ml', name: 'Milliliters', symbol: 'mL', factor: 0.001 },
      { id: 'l', name: 'Liters', symbol: 'L', factor: 1 },
      { id: 'm3', name: 'Cubic meters', symbol: 'm³', factor: 1000 },
      { id: 'tsp', name: 'Teaspoons', symbol: 'tsp', factor: 0.00492892159375 },
      { id: 'tbsp', name: 'Tablespoons', symbol: 'tbsp', factor: 0.01478676478125 },
      { id: 'floz', name: 'Fluid ounces', symbol: 'fl oz', factor: 0.0295735295625 },
      { id: 'cup', name: 'Cups', symbol: 'cups', factor: 0.2365882365 },
      { id: 'pt', name: 'Pints', symbol: 'pt', factor: 0.473176473 },
      { id: 'qt', name: 'Quarts', symbol: 'qt', factor: 0.946352946 },
      { id: 'gal', name: 'Gallons', symbol: 'gal', factor: 3.785411784 },
    ],
  },
  mass: {
    label: 'Mass',
    units: [
      { id: 'mg', name: 'Milligrams', symbol: 'mg', factor: 0.000001 },
      { id: 'g', name: 'Grams', symbol: 'g', factor: 0.001 },
      { id: 'kg', name: 'Kilograms', symbol: 'kg', factor: 1 },
      { id: 't', name: 'Metric tons', symbol: 't', factor: 1000 },
      { id: 'oz', name: 'Ounces', symbol: 'oz', factor: 0.028349523125 },
      { id: 'lb', name: 'Pounds', symbol: 'lb', factor: 0.45359237 },
      { id: 'st', name: 'Stone', symbol: 'st', factor: 6.35029318 },
    ],
  },
  temperature: {
    label: 'Temperature',

    units: [
      { id: 'c', name: 'Celsius', symbol: '°C', factor: 1 },
      { id: 'f', name: 'Fahrenheit', symbol: '°F', factor: 1 },
      { id: 'k', name: 'Kelvin', symbol: 'K', factor: 1 },
    ],
  },
  speed: {
    label: 'Speed',
    units: [
      { id: 'mps', name: 'Meters per second', symbol: 'm/s', factor: 1 },
      { id: 'kmh', name: 'Kilometers per hour', symbol: 'km/h', factor: 1 / 3.6 },
      { id: 'mph', name: 'Miles per hour', symbol: 'mph', factor: 0.44704 },
      { id: 'fps', name: 'Feet per second', symbol: 'ft/s', factor: 0.3048 },
      { id: 'kn', name: 'Knots', symbol: 'kn', factor: 1852 / 3600 },
    ],
  },
  time: {
    label: 'Time',
    units: [
      { id: 'ms', name: 'Milliseconds', symbol: 'ms', factor: 0.001 },
      { id: 's', name: 'Seconds', symbol: 's', factor: 1 },
      { id: 'min', name: 'Minutes', symbol: 'min', factor: 60 },
      { id: 'h', name: 'Hours', symbol: 'h', factor: 3600 },
      { id: 'd', name: 'Days', symbol: 'd', factor: 86_400 },
      { id: 'wk', name: 'Weeks', symbol: 'wk', factor: 604_800 },

      { id: 'mo', name: 'Months', symbol: 'mo', factor: 2_629_746 },
      { id: 'yr', name: 'Years', symbol: 'yr', factor: 31_556_952 },
    ],
  },
  data: {
    label: 'Data',
    units: [
      { id: 'bit', name: 'Bits', symbol: 'bit', factor: 0.125 },
      { id: 'b', name: 'Bytes', symbol: 'B', factor: 1 },
      { id: 'kb', name: 'Kilobytes', symbol: 'kB', factor: 1e3 },
      { id: 'mb', name: 'Megabytes', symbol: 'MB', factor: 1e6 },
      { id: 'gb', name: 'Gigabytes', symbol: 'GB', factor: 1e9 },
      { id: 'tb', name: 'Terabytes', symbol: 'TB', factor: 1e12 },
      { id: 'kib', name: 'Kibibytes', symbol: 'KiB', factor: 2 ** 10 },
      { id: 'mib', name: 'Mebibytes', symbol: 'MiB', factor: 2 ** 20 },
      { id: 'gib', name: 'Gibibytes', symbol: 'GiB', factor: 2 ** 30 },
      { id: 'tib', name: 'Tebibytes', symbol: 'TiB', factor: 2 ** 40 },
    ],
  },
  energy: {
    label: 'Energy',
    units: [
      { id: 'j', name: 'Joules', symbol: 'J', factor: 1 },
      { id: 'kj', name: 'Kilojoules', symbol: 'kJ', factor: 1000 },
      { id: 'cal', name: 'Calories', symbol: 'cal', factor: 4.184 },
      { id: 'kcal', name: 'Kilocalories', symbol: 'kcal', factor: 4184 },
      { id: 'wh', name: 'Watt-hours', symbol: 'Wh', factor: 3600 },
      { id: 'kwh', name: 'Kilowatt-hours', symbol: 'kWh', factor: 3_600_000 },
      { id: 'btu', name: 'British thermal units', symbol: 'BTU', factor: 1055.05585262 },
    ],
  },
  power: {
    label: 'Power',
    units: [
      { id: 'w', name: 'Watts', symbol: 'W', factor: 1 },
      { id: 'kw', name: 'Kilowatts', symbol: 'kW', factor: 1000 },
      { id: 'mw', name: 'Megawatts', symbol: 'MW', factor: 1_000_000 },
      { id: 'hp', name: 'Horsepower', symbol: 'hp', factor: 745.69987158227 },
    ],
  },
  pressure: {
    label: 'Pressure',
    units: [
      { id: 'pa', name: 'Pascals', symbol: 'Pa', factor: 1 },
      { id: 'kpa', name: 'Kilopascals', symbol: 'kPa', factor: 1000 },
      { id: 'bar', name: 'Bar', symbol: 'bar', factor: 100_000 },
      { id: 'psi', name: 'Pounds per square inch', symbol: 'psi', factor: 6894.757293168 },
      { id: 'atm', name: 'Atmospheres', symbol: 'atm', factor: 101_325 },
      { id: 'mmhg', name: 'Millimeters of mercury', symbol: 'mmHg', factor: 133.322387415 },
    ],
  },
  angle: {
    label: 'Angle',
    units: [
      { id: 'deg', name: 'Degrees', symbol: '°', factor: 1 },
      { id: 'rad', name: 'Radians', symbol: 'rad', factor: 180 / Math.PI },
      { id: 'grad', name: 'Gradians', symbol: 'grad', factor: 0.9 },
      { id: 'arcmin', name: 'Arcminutes', symbol: '′', factor: 1 / 60 },
      { id: 'turn', name: 'Turns', symbol: 'turns', factor: 360 },
    ],
  },
} as const satisfies Record<string, { label: string; units: readonly LinearUnit[] }>

export type ConversionKind = keyof typeof KINDS

export const TO_KELVIN: Record<string, (value: number) => number> = {
  c: (value) => value + 273.15,
  f: (value) => ((value - 32) * 5) / 9 + 273.15,
  k: (value) => value,
}
export const FROM_KELVIN: Record<string, (value: number) => number> = {
  c: (value) => value - 273.15,
  f: (value) => ((value - 273.15) * 9) / 5 + 32,
  k: (value) => value,
}

export function convertUnit(kind: ConversionKind, value: number, from: string, to: string) {
  if (kind === 'temperature') return FROM_KELVIN[to]!(TO_KELVIN[from]!(value))
  return (value * unitOf(kind, from).factor) / unitOf(kind, to).factor
}

export const unitOf = (kind: ConversionKind, id: string): LinearUnit =>
  KINDS[kind].units.find((each) => each.id === id) ?? KINDS[kind].units[0]!

export const withUnit = (number: string, symbol: string) =>
  /^[°′]/.test(symbol) ? `${number}${symbol}` : `${number} ${symbol}`

export function unitFormula(
  kind: ConversionKind,
  value: number,
  from: string,
  to: string,
  figures: (value: number) => string,
  short: (value: number) => string,
) {
  const given = withUnit(figures(value), unitOf(kind, from).symbol)
  const result = withUnit(short(convertUnit(kind, value, from, to)), unitOf(kind, to).symbol)
  if (from === to) return `${given} = ${given}`
  if (kind === 'temperature') {
    const steps: Record<string, string> = {
      'c-f': `(${given} × 9/5) + 32`,
      'f-c': `(${given} − 32) × 5/9`,
      'c-k': `${given} + 273.15`,
      'k-c': `${given} − 273.15`,
      'f-k': `(${given} − 32) × 5/9 + 273.15`,
      'k-f': `(${given} − 273.15) × 9/5 + 32`,
    }
    return `${steps[`${from}-${to}`] ?? given} = ${result}`
  }
  if (kind === 'angle' && from === 'deg' && to === 'rad') return `${given} × π/180 = ${result}`
  if (kind === 'angle' && from === 'rad' && to === 'deg') return `${given} × 180/π = ${result}`
  const times = unitOf(kind, from).factor / unitOf(kind, to).factor
  return times >= 1
    ? `${given} × ${short(times)} = ${result}`
    : `${given} ÷ ${short(1 / times)} = ${result}`
}
