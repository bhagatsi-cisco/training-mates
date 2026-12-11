/**
 * Arrow keys move relative to where the camera looks (mouse/trackpad controls the view).
 * `forward` is the camera's horizontal look direction; returns a unit step or zero.
 */
export function cameraRelativeStep(keys, forward) {
  const right = Number(keys.has('right')) - Number(keys.has('left'));
  const ahead = Number(keys.has('up')) - Number(keys.has('down'));
  const length = Math.hypot(forward.x, forward.z);
  if ((!right && !ahead) || length < 1e-6) return { dx: 0, dz: 0 };
  const fx = forward.x / length;
  const fz = forward.z / length;
  // Screen-right of a horizontal view direction (fx, fz) is (-fz, fx).
  const dx = ahead * fx - right * fz;
  const dz = ahead * fz + right * fx;
  const size = Math.hypot(dx, dz);
  const round = (value) => Math.round(value * 1000) / 1000 || 0;
  return { dx: round(dx / size), dz: round(dz / size) };
}

/** Initial camera placement for a follow mode; `head` is the avatar's head centre in world space. */
export function cameraPose(head, yaw, mode) {
  const fx = Math.sin(yaw);
  const fz = Math.cos(yaw);
  if (mode === 'fpp') {
    const eye = [head.x + fx * 0.05, head.y + 0.03, head.z + fz * 0.05];
    return { position: eye, target: [eye[0] + fx * 0.15, eye[1], eye[2] + fz * 0.15] };
  }
  return {
    position: [head.x - fx * 3, head.y + 1, head.z - fz * 3],
    target: [head.x + fx * 0.5, head.y + 0.55, head.z + fz * 0.5],
  };
}