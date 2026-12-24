// Gesture vocabulary shared by the engine, the UI and the integrations.

/** Static hand poses produced by the classifier. */
export const POSES = {
  none: { label: 'Nessuna', emoji: '·' },
  open_palm: { label: 'Mano aperta', emoji: '🖐️' },
  fist: { label: 'Pugno', emoji: '✊' },
  point: { label: 'Indice in su', emoji: '☝️' },
  point_left: { label: 'Indice a sinistra', emoji: '👈' },
  point_right: { label: 'Indice a destra', emoji: '👉' },
  victory: { label: 'Vittoria', emoji: '✌️' },
  thumb_up: { label: 'Pollice su', emoji: '👍' },
  thumb_down: { label: 'Pollice giù', emoji: '👎' },
  rock: { label: 'Corna', emoji: '🤘' },
  pinch: { label: 'Pizzico', emoji: '🤏' },
};

/**
 * Discrete gestures (the things an application reacts to). Each one is
 * emitted by the engine as a `gesture` event with `detail.id` set to the key.
 */
export const GESTURES = {
  // Swipes are made with the open hand: the arrow shows where it moves.
  swipe_left: { label: 'Scorri a sinistra (mano aperta)', emoji: '⬅️🖐️' },
  swipe_right: { label: 'Scorri a destra (mano aperta)', emoji: '🖐️➡️' },
  swipe_up: { label: 'Scorri in alto (mano aperta)', emoji: '🖐️⬆️' },
  swipe_down: { label: 'Scorri in basso (mano aperta)', emoji: '🖐️⬇️' },
  // Pointing: the index finger held towards a side (repeats if kept there).
  point_left: { label: 'Indica a sinistra', emoji: '👈' },
  point_right: { label: 'Indica a destra', emoji: '👉' },
  // Zoom: thumb and index closing (out) / opening (in), or two hands.
  zoom_in: { label: 'Zoom avanti', emoji: '🔍➕' },
  zoom_out: { label: 'Zoom indietro', emoji: '🔍➖' },
  tap: { label: 'Pizzico rapido (clic)', emoji: '🤏' },
  hold_open_palm: { label: 'Mano aperta ferma', emoji: '🖐️' },
  hold_fist: { label: 'Pugno fermo', emoji: '✊' },
  hold_point: { label: 'Indice in su fermo', emoji: '☝️' },
  hold_victory: { label: 'Vittoria ferma', emoji: '✌️' },
  hold_thumb_up: { label: 'Pollice su fermo', emoji: '👍' },
  hold_thumb_down: { label: 'Pollice giù fermo', emoji: '👎' },
  hold_rock: { label: 'Corna ferme', emoji: '🤘' },
};

export function describeGesture(id) {
  return GESTURES[id] ?? { label: id, emoji: '❔' };
}

export function describePose(id) {
  return POSES[id] ?? POSES.none;
}
