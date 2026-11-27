// Pilot input: the keyboard flies the plane, the mouse can too — moving
// the pointer away from the screen's centre asks for pitch and bank, the
// way a stick would. This file only reads devices and reports a control
// state; the flight model decides what the controls do.

export function createInput() {
  return {
    keys: new Set(),
    mouseX: 0.5,
    mouseY: 0.5,
    mouseSeen: false,
    toggleGear: false,
    togglePause: false,
    confirm: false,
  };
}

/** Wire an input state to a canvas: keys, pointer, and one-shot toggles. */
export function attachInput(input, canvas) {
  window.addEventListener('keydown', (event) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) {
      event.preventDefault();
    }
    if (event.repeat) return;
    input.keys.add(event.code);
    if (event.code === 'KeyG') input.toggleGear = true;
    if (event.code === 'KeyP') input.togglePause = true;
    if (event.code === 'Enter' || event.code === 'Space') input.confirm = true;
  });
  window.addEventListener('keyup', (event) => {
    input.keys.delete(event.code);
  });
  canvas.addEventListener('pointermove', (event) => {
    const rect = canvas.getBoundingClientRect();
    input.mouseX = (event.clientX - rect.left) / rect.width;
    input.mouseY = (event.clientY - rect.top) / rect.height;
    input.mouseSeen = true;
  });
  canvas.addEventListener('pointerdown', () => {
    input.confirm = true;
  });
}

/**
 * The control ask for this frame: pitch and roll in -1..1, a throttle
 * direction, brake and gear. Keyboard wins over the mouse while a key is
 * held; otherwise the pointer's offset from centre steers.
 */
export function readControls(input) {
  const keys = input.keys;
  let pitch = 0;
  let roll = 0;
  if (keys.has('ArrowUp')) pitch += 1;
  if (keys.has('ArrowDown')) pitch -= 1;
  if (keys.has('ArrowLeft')) roll -= 1;
  if (keys.has('ArrowRight')) roll += 1;
  if (keys.has('KeyA')) roll -= 1;
  if (keys.has('KeyD')) roll += 1;
  if (pitch === 0 && roll === 0 && input.mouseSeen) {
    const dx = (input.mouseX - 0.5) * 2;
    const dy = (0.5 - input.mouseY) * 2;
    if (Math.abs(dx) > 0.08) roll = dx * 0.9;
    if (Math.abs(dy) > 0.08) pitch = dy * 0.85;
  }
  let throttleDelta = 0;
  if (keys.has('KeyW') || keys.has('ShiftLeft') || keys.has('ShiftRight')) throttleDelta += 1;
  if (keys.has('KeyS') || keys.has('ControlLeft') || keys.has('ControlRight')) throttleDelta -= 1;
  return {
    pitch,
    roll,
    throttleDelta,
    brake: keys.has('KeyB'),
  };
}
