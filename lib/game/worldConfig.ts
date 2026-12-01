/** Shared world-scale constants for the large coastal theatre. */
export const CELL_SIZE = 4.0;
export const GRID_SIZE = 9; // -4..+4 build cells (36m parade deck)
export const PAD_HALF = (GRID_SIZE * CELL_SIZE) / 2 + 0.6;

export const SHORE_Z = 70; // waterline
export const BEACH_START_Z = 52;

/** Playable bounds for ground forces. */
export const LAND_MIN_X = -150;
export const LAND_MAX_X = 150;
export const LAND_MIN_Z = -165;
export const LAND_MAX_Z = SHORE_Z - 6;

/** Littoral lane for the patrol boat. */
export const SEA_MIN_Z = SHORE_Z + 5;
export const SEA_MAX_Z = SHORE_Z + 45;

/** Horde spawn rings. */
export const SPAWN_NORTH_Z = -125;
export const SPAWN_SIDE_X = 125;

/** Camera pan limits in command view. */
export const CAM_MIN_X = -150;
export const CAM_MAX_X = 150;
export const CAM_MIN_Z = -160;
export const CAM_MAX_Z = SHORE_Z + 30;

/** Highway + side roads. */
export const ROAD_HALF_WIDTH = 4.2;
export const SIDE_ROAD_HALF_WIDTH = 3.2;
export const COAST_ROAD_Z = BEACH_START_Z - 7;
