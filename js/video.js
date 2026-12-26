import { Sim } from './sim.js';
import { Scene } from './scene.js';
import { BeadSim, BeadScene } from './beads.js';

// Most videos are a machine in an arena; the bead dance is its own kind.
export const makeSim = (recipe) => (recipe.machine === 'beads' ? new BeadSim(recipe) : new Sim(recipe));
export const makeScene = (recipe, canvas, scale) => new (recipe.machine === 'beads' ? BeadScene : Scene)(recipe, canvas, scale);
