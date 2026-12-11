import * as THREE from 'three';
import { Avatar } from './avatar.js';

/** Small turntable renderer showing one avatar; used by onboarding and the profile page. */
export class AvatarPreview {
  constructor(container, user) {
    this.container = container;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    container.append(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x334155, 1.6));
    const key = new THREE.DirectionalLight(0xffffff, 2);
    key.position.set(3, 6, 5);
    this.scene.add(key);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(1.4, 48), new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.15 }));
    floor.rotation.x = -Math.PI / 2;
    this.scene.add(floor);

    this.camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
    this.camera.position.set(0, 2.4, 8);
    this.camera.lookAt(0, 1.75, 0);

    this.avatar = new Avatar(user, { labels: false });
    this.avatar.snapPose('stand');
    this.scene.add(this.avatar.root);

    this.clock = new THREE.Clock();
    this.running = true;
    this.resize();
    this.onResize = () => this.resize();
    window.addEventListener('resize', this.onResize);
    // Static by default; the user turns the character by dragging.
    const canvas = this.renderer.domElement;
    canvas.style.touchAction = 'none';
    canvas.style.cursor = 'grab';
    canvas.title = 'Drag to turn the character';
    let dragX = null;
    canvas.addEventListener('pointerdown', (event) => { dragX = event.clientX; canvas.setPointerCapture(event.pointerId); });
    canvas.addEventListener('pointermove', (event) => {
      if (dragX === null) return;
      this.avatar.root.rotation.y += (event.clientX - dragX) * 0.01;
      dragX = event.clientX;
    });
    const endDrag = () => { dragX = null; };
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
    const loop = () => {
      if (!this.running) return;
      requestAnimationFrame(loop);
      const dt = Math.min(this.clock.getDelta(), 0.1);
      this.avatar.update(dt, this.clock.elapsedTime);
      this.renderer.render(this.scene, this.camera);
    };
    loop();
  }

  resize() {
    const w = this.container.clientWidth || 240;
    const h = this.container.clientHeight || 300;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  setLook(look) {
    this.avatar.setLook(look);
  }

  dispose() {
    this.running = false;
    window.removeEventListener('resize', this.onResize);
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
