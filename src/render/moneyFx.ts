import * as THREE from 'three';

/**
 * Billets qui volent : un client paie à l'accueil, au café… (montant en vert), ou le joueur
 * construit / achète (montant en rouge). Effet purement visuel, au temps réel de l'écran.
 */

const LIFE = 1.6;
const MAX_EFFECTS = 24;

interface Bill {
  mesh: THREE.Mesh;
  v: THREE.Vector3;
  spin: THREE.Vector3;
  phase: number;
}

interface Effect {
  age: number;
  bills: Bill[];
  label: THREE.Sprite;
  group: THREE.Group;
}

let billTexture: THREE.CanvasTexture | null = null;

/** Un billet stylisé : vert, bordure claire, médaillon « € ». */
function billMap(): THREE.CanvasTexture {
  if (billTexture) return billTexture;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#5fae5f';
  g.fillRect(0, 0, 128, 64);
  g.strokeStyle = '#d9f0cf';
  g.lineWidth = 5;
  g.strokeRect(5, 5, 118, 54);
  g.fillStyle = '#3f8a45';
  g.beginPath();
  g.ellipse(64, 32, 20, 18, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#e8f7df';
  g.font = 'bold 28px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('€', 64, 33);
  g.fillStyle = '#3f8a45';
  g.fillRect(14, 14, 14, 8);
  g.fillRect(100, 42, 14, 8);
  billTexture = new THREE.CanvasTexture(c);
  billTexture.colorSpace = THREE.SRGBColorSpace;
  return billTexture;
}

const billGeometry = new THREE.PlaneGeometry(0.28, 0.14);

function label(cents: number): THREE.Sprite {
  const e = Math.abs(cents) / 100;
  const amount = e < 100 && !Number.isInteger(e) ? e.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : Math.round(e).toLocaleString('fr-FR');
  const text = `${cents > 0 ? '+' : '−'}${amount} €`;
  const c = document.createElement('canvas');
  c.width = 320;
  c.height = 80;
  const g = c.getContext('2d')!;
  g.font = 'bold 46px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 9;
  g.strokeStyle = 'rgba(255, 253, 248, .95)';
  g.strokeText(text, 160, 42);
  g.fillStyle = cents > 0 ? '#2f8a3a' : '#c8473b';
  g.fillText(text, 160, 42);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthTest: false }));
  sprite.scale.set(1.4, 0.35, 1);
  sprite.renderOrder = 10;
  return sprite;
}

export class MoneyFx {
  private readonly effects: Effect[] = [];

  constructor(private readonly parent: THREE.Object3D) {}

  /** Lance l'effet en (x, z) : quelques billets pour un ticket d'entrée, une gerbe pour un chantier. */
  spawn(x: number, z: number, cents: number): void {
    if (!cents) return;
    while (this.effects.length >= MAX_EFFECTS) this.dispose(this.effects.shift()!);
    const income = cents > 0;
    const count = Math.max(2, Math.min(14, Math.round(1 + Math.log10(Math.max(1, Math.abs(cents) / 100)) * (income ? 1.6 : 2.6))));
    const group = new THREE.Group();
    group.position.set(x, income ? 1.3 : 1.1, z);
    const mat = new THREE.MeshBasicMaterial({ map: billMap(), side: THREE.DoubleSide, transparent: true });
    const bills: Bill[] = [];
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(billGeometry, mat);
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.6;
      const spread = income ? 0.6 : 1.4;
      mesh.position.set(Math.cos(a) * 0.1, 0, Math.sin(a) * 0.1);
      mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      bills.push({
        mesh,
        v: new THREE.Vector3(Math.cos(a) * spread * (0.5 + Math.random()), (income ? 2.2 : 3) + Math.random() * 1.2, Math.sin(a) * spread * (0.5 + Math.random())),
        spin: new THREE.Vector3((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9),
        phase: Math.random() * Math.PI * 2,
      });
      group.add(mesh);
    }
    const tag = label(cents);
    // Plusieurs paiements au même endroit en même temps (vitesse rapide) : les montants s'empilent sans se chevaucher
    const stacked = this.effects.filter((o) => o.age < 0.9 && Math.hypot(o.group.position.x - x, o.group.position.z - z) < 1.5).length;
    tag.position.set(0, 0.25 + stacked * 0.22, 0);
    group.add(tag);
    this.parent.add(group);
    this.effects.push({ age: 0, bills, label: tag, group });
  }

  /**
   * Avance les effets. La taille suit le zoom de la caméra : les billets et le montant
   * restent lisibles à l'écran, de près comme de loin.
   */
  update(dt: number, camera: THREE.OrthographicCamera, viewportPx: number): void {
    const metersPerPx = (camera.top - camera.bottom) / camera.zoom / Math.max(1, viewportPx);
    const scale = Math.max(1, Math.min(6, metersPerPx * 110));
    for (let i = this.effects.length - 1; i >= 0; i--) {
      const e = this.effects[i]!;
      e.age += dt;
      e.group.scale.setScalar(scale);
      const fade = e.age < LIFE * 0.6 ? 1 : Math.max(0, 1 - (e.age - LIFE * 0.6) / (LIFE * 0.4));
      for (const b of e.bills) {
        // Montée, puis les billets planent en se balançant
        b.v.y -= 4.5 * dt;
        if (b.v.y < -0.6) b.v.y = -0.6;
        b.v.x *= 1 - 1.5 * dt;
        b.v.z *= 1 - 1.5 * dt;
        b.mesh.position.x += (b.v.x + Math.sin(e.age * 7 + b.phase) * 0.35) * dt;
        b.mesh.position.y += b.v.y * dt;
        b.mesh.position.z += b.v.z * dt;
        b.mesh.rotation.x += b.spin.x * dt;
        b.mesh.rotation.y += b.spin.y * dt;
        b.mesh.rotation.z += b.spin.z * dt;
      }
      (e.bills[0]!.mesh.material as THREE.MeshBasicMaterial).opacity = fade;
      e.label.position.y += 0.6 * dt;
      e.label.material.opacity = fade;
      if (e.age >= LIFE) {
        this.dispose(e);
        this.effects.splice(i, 1);
      }
    }
  }

  private dispose(e: Effect): void {
    this.parent.remove(e.group);
    (e.bills[0]?.mesh.material as THREE.Material | undefined)?.dispose();
    e.label.material.map?.dispose();
    e.label.material.dispose();
  }
}
