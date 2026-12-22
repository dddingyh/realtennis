// Seated poses used for the umpire and for baking the spectators.
export const SIT = (clap = 0, lean = 0.08) => ({ pelvis: [0, 0.56, 0], tilt: lean, headPitch: -0.05, foot: [[-0.13, 0.09, 0.44], [0.13, 0.09, 0.44]], hand: clap === 2 ? [[-0.25, 1.62, 0.12], [0.25, 1.62, 0.12]] : clap ? [[-0.035, 1.03, 0.30], [0.035, 1.03, 0.30]] : [[-0.14, 0.72, 0.30], [0.14, 0.72, 0.30]] });
