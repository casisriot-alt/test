// Zoom strokes: something that opens or closes, like thumb and index of one
// hand or two hands moving apart. Pure logic, used twice by the engine.
//
//   'in'  (zoom in):  start closed, hold it a moment, then open
//   'out' (zoom out): start open, hold it a moment, then close
//
// In the air there is no "lifting the fingers off the screen": after a zoom the
// hand has to go back to where it started, and that movement must not zoom the
// other way. So the opposite stroke is only accepted once its starting position
// has been held for `returnHoldMs` after the last zoom (the same idea as the
// return stroke of a swipe).

export class ZoomStroke {
  /**
   * @param {object} options
   * @param {number} options.armClosedMs  closed position held this long arms a zoom in
   * @param {number} options.armOpenMs    open position held this long arms a zoom out
   * @param {number} options.strokeMs     the movement must reach the other end within this time
   * @param {number} options.returnHoldMs hold needed after a zoom before zooming the other way
   * @param {number} [options.maxMove]    allowed drift of `pos` while holding / moving
   */
  constructor(options) {
    this.options = options;
    this.last = null;
    this.info = null; // last notable event, to explain to the user what happened
    this.reset();
  }

  reset() {
    this.state = null;
    this.since = 0;
    this.anchor = null;
    this.stroke = null;
  }

  /** State for troubleshooting: what is held, for how long, what happened last. */
  snapshot(t) {
    return {
      state: this.state,
      heldMs: this.state ? Math.round(t - this.since) : 0,
      stroke: this.stroke ? { direction: this.stroke.direction, ms: Math.round(t - this.stroke.start) } : null,
      info: this.info,
    };
  }

  /** True while a stroke is armed or in progress, or right after a zoom. */
  busy(t, afterMs = 600) {
    return !!this.stroke || this.state === 'closed' || (!!this.last && t - this.last.t < afterMs);
  }

  /**
   * @param {number} t timestamp (ms)
   * @param {'closed'|'open'|'mid'|null} state null = nothing to follow (resets)
   * @param {number} openness 0 (closed) .. 1 (open), for the progress
   * @param {number[]} [pos] [x, y] position for the stillness check
   * @returns {Array<{type: 'zoom', direction} | {type: 'progress', direction, progress}>}
   */
  update(t, state, openness = 0, pos = null) {
    const o = this.options;
    const out = [];
    const note = (info) => (this.info = { ...info, t });
    const cancel = (reason, extra = {}) => {
      if (this.stroke) {
        out.push({ type: 'progress', direction: this.stroke.direction, progress: 0 });
        if (reason) note({ type: 'cancel', reason, direction: this.stroke.direction, ...extra });
      }
      this.stroke = null;
    };
    if (state === null) {
      cancel('lost');
      this.reset();
      return out;
    }
    if (pos && o.maxMove) {
      if (!this.anchor) this.anchor = pos;
      else if (Math.hypot(pos[0] - this.anchor[0], pos[1] - this.anchor[1]) > o.maxMove) {
        // The hand is travelling (a swipe, a drag): start over from here.
        if (this.stroke) cancel('moved');
        else if (this.state === 'open' || this.state === 'closed') note({ type: 'moved', state: this.state });
        this.anchor = pos;
        this.since = t;
      }
    }
    if (state !== this.state) {
      const previous = this.state;
      if (previous === 'closed' || previous === 'open') {
        const direction = previous === 'closed' ? 'in' : 'out';
        const need = previous === 'closed' ? o.armClosedMs : o.armOpenMs;
        const held = Math.round(t - this.since);
        const isReturn = this.last && this.last.direction !== direction && t < this.last.t + o.returnHoldMs;
        if (isReturn) {
          cancel();
          note({ type: 'return', direction, waitMs: Math.round(this.last.t + o.returnHoldMs - t) });
        } else if (held < need) {
          cancel();
          note({ type: 'short', direction, heldMs: held, needMs: need });
        } else {
          this.stroke = { direction, start: t };
          note({ type: 'start', direction, heldMs: held });
        }
      }
      if (this.stroke) {
        const target = this.stroke.direction === 'in' ? 'open' : 'closed';
        const origin = this.stroke.direction === 'in' ? 'closed' : 'open';
        if (state === target) {
          out.push({ type: 'zoom', direction: this.stroke.direction });
          note({ type: 'zoom', direction: this.stroke.direction, ms: Math.round(t - this.stroke.start) });
          this.last = { direction: this.stroke.direction, t };
          this.stroke = null;
        } else if (state === origin) {
          cancel('back');
        }
      }
      this.state = state;
      this.since = t;
      if (pos) this.anchor = pos;
    }
    if (this.stroke) {
      if (t - this.stroke.start > o.strokeMs) cancel('slow', { ms: Math.round(t - this.stroke.start), maxMs: o.strokeMs });
      else if (state === 'mid') {
        const progress = this.stroke.direction === 'in' ? openness : 1 - openness;
        out.push({ type: 'progress', direction: this.stroke.direction, progress: Math.min(Math.max(progress, 0), 1) });
      }
    }
    return out;
  }
}
