/**
 * Toy-style migratory birds with flapping wings (Graphics).
 * Nose points +X; flip root.scale.x = -1 to fly left.
 */
import { Container, Graphics } from "pixi.js";

const COL = {
  body: 0x2c3a4d,
  wing: 0x3a4d66,
  belly: 0x5a6d86,
  beak: 0xe8943a,
};

export type BirdView = {
  root: Container;
  /** Advance wing flap; phaseOffset keeps flock unsynced. */
  tick: (dt: number, flapHz?: number) => void;
  destroy: () => void;
};

export function createBirdView(scale = 1): BirdView {
  const root = new Container();
  const leftWing = new Graphics();
  const rightWing = new Graphics();
  const body = new Graphics();

  const s = scale;
  // Wings pivot near shoulder
  leftWing.x = -2 * s;
  leftWing.y = -1 * s;
  rightWing.x = -2 * s;
  rightWing.y = -1 * s;

  const paintWing = (g: Graphics, side: 1 | -1) => {
    g.clear();
    g.moveTo(0, 0);
    g.quadraticCurveTo(10 * s * side, -14 * s, 22 * s * side, -4 * s);
    g.quadraticCurveTo(12 * s * side, 2 * s, 0, 3 * s);
    g.closePath();
    g.fill({ color: COL.wing });
    // soft tip highlight
    g.ellipse(14 * s * side, -6 * s, 4 * s, 2.2 * s);
    g.fill({ color: 0xffffff, alpha: 0.12 });
  };

  paintWing(leftWing, -1);
  paintWing(rightWing, 1);

  body.clear();
  // torso
  body.ellipse(2 * s, 1 * s, 11 * s, 5.5 * s);
  body.fill({ color: COL.body });
  body.ellipse(1 * s, 3 * s, 8 * s, 3.2 * s);
  body.fill({ color: COL.belly, alpha: 0.55 });
  // head
  body.circle(12 * s, -1 * s, 4.2 * s);
  body.fill({ color: COL.body });
  // beak
  body.moveTo(15.5 * s, -1 * s);
  body.lineTo(21 * s, 0.5 * s);
  body.lineTo(15.5 * s, 2 * s);
  body.closePath();
  body.fill({ color: COL.beak });
  // eye
  body.circle(13.2 * s, -2 * s, 1.1 * s);
  body.fill({ color: 0xffffff, alpha: 0.85 });
  body.circle(13.5 * s, -2 * s, 0.55 * s);
  body.fill({ color: 0x1a2433 });
  // tail
  body.moveTo(-8 * s, 0);
  body.lineTo(-16 * s, -4 * s);
  body.lineTo(-14 * s, 1 * s);
  body.lineTo(-16 * s, 5 * s);
  body.closePath();
  body.fill({ color: COL.wing });

  root.addChild(leftWing, rightWing, body);

  let phase = Math.random() * Math.PI * 2;

  return {
    root,
    tick(dt, flapHz = 4.2) {
      phase += dt * flapHz * Math.PI * 2;
      const flap = Math.sin(phase);
      // Wings go up/down; slight foreshortening via scale.y
      const ang = flap * 0.72;
      leftWing.rotation = -ang;
      rightWing.rotation = ang;
      leftWing.scale.y = 0.75 + Math.abs(flap) * 0.25;
      rightWing.scale.y = 0.75 + Math.abs(flap) * 0.25;
    },
    destroy() {
      root.destroy({ children: true });
    },
  };
}

export type FlockBird = {
  bird: BirdView;
  /** Offset from flock leader in local flock space (facing +X). */
  ox: number;
  oy: number;
  flapHz: number;
};

/** Classic migratory V (клин): leader + left/right arms. */
export function createVFormation(count = 9, birdScale = 0.95): {
  root: Container;
  members: FlockBird[];
  destroy: () => void;
} {
  const root = new Container();
  const members: FlockBird[] = [];
  const n = Math.max(3, count);
  // leader
  const leader = createBirdView(birdScale * 1.05);
  root.addChild(leader.root);
  members.push({ bird: leader, ox: 0, oy: 0, flapHz: 4.0 });

  const perSide = Math.floor((n - 1) / 2);
  for (let i = 1; i <= perSide; i++) {
    for (const side of [-1, 1] as const) {
      if (members.length >= n) break;
      const b = createBirdView(birdScale * (1 - i * 0.04));
      root.addChild(b.root);
      members.push({
        bird: b,
        ox: -i * 22,
        oy: side * i * 14,
        flapHz: 3.6 + (i % 3) * 0.35 + Math.random() * 0.4,
      });
    }
  }

  for (const m of members) {
    m.bird.root.x = m.ox;
    m.bird.root.y = m.oy;
  }

  return {
    root,
    members,
    destroy() {
      for (const m of members) m.bird.destroy();
      root.destroy({ children: true });
    },
  };
}
