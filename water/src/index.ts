/* @short/water: the water simulation (docs/water-core.md, section 5). */
export { WaterRef, GRAVITY, type WaterRefOptions } from './ref';
export { WaterSim, type WaterOptions, type WaterStats, type Region } from './gpu';
export { createWaterSurface, createTerrain, type WaterSurfaceOptions, type TerrainOptions } from './render';
export { cellsInShape, sourceField, splashWeights, preciseSum, type BedShape, type Source } from './shapes';
