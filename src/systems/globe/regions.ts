// Fixed geographic bounds in the 240 pixels/degree MODIS source tiles.
export const regions = [
  { id: 'nyc', lat: 40.7, lon: -74 },
  { id: 'chicago', lat: 41.9, lon: -87.6 },
  { id: 'sf', lat: 37.8, lon: -122.4 },
] as const

export const regionWidth = 8
export const regionHeight = 6.4

export function regionFor(lat: number, lon: number) {
  return regions.find(r => Math.abs(r.lat - lat) < regionHeight * .42 && Math.abs(r.lon - lon) < regionWidth * .42)
}
