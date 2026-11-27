import Phaser from "phaser";
import { DEPTH, GROUND_Y, type SkillSlot } from "../config/constants";
import type { BurstSkill, FieldSkill, ProjectileSkill, SkillDef, StrikesSkill, SweepSkill } from "../config/heroes";
import type { Hit } from "../entities/Actor";
import type { Hero } from "../entities/Hero";
import type { GameScene } from "../scenes/GameScene";
import { addImg, hasTex } from "./assets";
import { fxSeq, PALETTE, type Palette } from "./Fx";
import { sfx } from "./sfx";

const castProjectile = (scene: GameScene, hero: Hero, skill: ProjectileSkill, pal: Palette, dir: number, base: Hit) => {
  sfx.skillCast(hero.def.element, "skill1");
  const mx = hero.x + dir * 74;
  const my = hero.y - 88;
  scene.fx.castSigil(hero.x, my, pal, 0.92, 380, true);
  scene.fx.energyChargeRing(hero.cx + dir * 24, my, pal, 130);
  scene.fx.playAnim(mx, my, fxSeq("fx_blast_anim", 8), {
    flipX: dir < 0,
    tint: pal.main,
    scale: 0.88,
    endScale: 1.28,
    duration: 220,
  });
  scene.fx.impactBurst(mx, my, pal, 0.76);
  const waveTex = scene.textures.exists("shock_wave") ? "shock_wave" : "ring";
  scene.fx.ring(mx, my, pal.light, 64, 210, 0.55, waveTex);
  scene.fx.ring(mx + dir * 20, my, pal.main, 92, 260, 0.55, waveTex);
  scene.fx.sparks(mx, my, pal.main, dir, 14, 720, 34);
  hero.vx -= dir * 145;
  scene.spawnProjectile({
    owner: hero,
    x: mx,
    y: my,
    vx: dir * skill.speed,
    vy: 0,
    size: skill.size,
    color: skill.color,
    pierce: skill.pierce ?? 1,
    style: hero.def.element,
    explodeRadius: skill.explodeRadius,
    chain: skill.chain,
    hit: { ...base, knock: skill.knock ?? 150 },
  });
};

const castScreenUltimate = (scene: GameScene, hero: Hero, skill: BurstSkill, pal: Palette, dir: number, base: Hit) => {
  const cy = hero.y - 80;
  const [minX, maxX] = scene.arenaBounds();
  const midX = (minX + maxX) / 2;
  scene.fx.castSigil(hero.x, cy, pal, 2.0, 760, true);
  scene.fx.rimGlow(pal.main, 1250, 0.44);
  scene.fx.speedLines(pal.main, 760, 28);
  scene.fx.shake(0.024, 540);
  scene.fx.zoomPunch(0.075, 420);

  if (hero.def.element === "earth") {
    sfx.skillCast("earth", "ultimate");
    for (let i = 0; i < 6; i += 1) {
      const offset = i * 145;
      scene.time.delayedCall(i * 68, () => {
        for (const side of i === 0 ? [0] : [-1, 1]) {
          const px = Phaser.Math.Clamp(hero.x + side * offset, minX + 60, maxX - 60);
          scene.fx.playAnim(px, GROUND_Y + 6, fxSeq("fx_earth_spire", 8), {
            originY: 1,
            blendMode: Phaser.BlendModes.NORMAL,
            scale: i === 0 ? 1.62 : 1.36,
            endScale: i === 0 ? 1.9 : 1.6,
            duration: 650,
          });
          scene.fx.groundScorch(px, pal.main, 1.45, 1300);
          scene.fx.pillar(px, 0xffaa33, 1.45, 1.0, 440);
          scene.fx.explosion(px, GROUND_Y - 40, pal, 118, false);
        }
        sfx.elementImpact("earth", true);
      });
    }
    if (scene.textures.exists("hex_shield")) {
      const bastion = scene.add
        .image(hero.x + dir * 70, GROUND_Y - 92, "hex_shield")
        .setTint(0xffc94a)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setScale(0.4)
        .setAlpha(0.95)
        .setDepth(DEPTH.fx + 6);
      scene.tweens.add({ targets: bastion, scale: 2.9, alpha: 0, duration: 540, ease: "Cubic.easeOut", onComplete: () => bastion.destroy() });
    }
    scene.areaHit(hero, midX, cy, skill.radius, { ...base, knock: 520, launch: skill.launch }, true);
    scene.time.delayedCall(440, () => {
      if (hero.dead) return;
      scene.fx.impactBurst(hero.cx + dir * 90, GROUND_Y - 60, pal, 1.85);
      scene.fx.screenShatter(hero.cx + dir * 90, GROUND_Y - 70, pal, 24, 320);
      scene.fx.groundScorch(hero.x + dir * 90, pal.main, 1.95, 1500);
      scene.fx.shake(0.028, 420);
      scene.fx.zoomPunch(0.088, 340);
      sfx.ultimateFinisher("earth");
      scene.areaHit(hero, midX, cy, skill.radius, { ...base, damage: skill.damage * 0.45, knock: 620, launch: 540 }, true);
    });
    return;
  }

  // Nova Overdrive: twin railgun sigil gates + 4-layer plasma rail-cannon + shockwave rings + supernova shatter
  sfx.skillCast("plasma", "ultimate");
  if (scene.textures.exists("magic_sigil")) {
    for (const [dx, sc, rot] of [[68, 0.72, 2.6], [128, 0.52, -3.2]] as const) {
      const gate = scene.add
        .image(hero.x + dir * dx, cy, "magic_sigil")
        .setTint(dx === 68 ? pal.main : 0xffffff)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setScale(0.1, sc)
        .setDepth(DEPTH.fx + 6);
      scene.tweens.add({
        targets: gate,
        scaleX: sc * 0.42,
        scaleY: sc * 1.18,
        rotation: rot,
        alpha: 0,
        duration: 640,
        ease: "Cubic.easeOut",
        onComplete: () => gate.destroy(),
      });
    }
  }
  scene.fx.playAnim(hero.x, GROUND_Y + 6, fxSeq("fx_nova_vortex", 8), {
    originY: 1,
    scale: 1.95,
    endScale: 2.5,
    duration: 680,
  });
  scene.fx.groundScorch(hero.x, pal.main, 1.85, 1300);

  const outerBeam = scene.add
    .image(midX, cy, "beam")
    .setTint(pal.dark)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setDisplaySize(maxX - minX, 30)
    .setDepth(DEPTH.fx + 3);
  const beam = scene.add
    .image(midX, cy, "beam")
    .setTint(pal.main)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setDisplaySize(maxX - minX, 18)
    .setDepth(DEPTH.fx + 4);
  const core = scene.add
    .image(midX, cy, "beam")
    .setBlendMode(Phaser.BlendModes.ADD)
    .setDisplaySize(maxX - minX, 8)
    .setDepth(DEPTH.fx + 5);
  scene.tweens.add({ targets: outerBeam, displayHeight: 340, alpha: 0, duration: 640, ease: "Cubic.easeOut", onComplete: () => outerBeam.destroy() });
  scene.tweens.add({ targets: beam, displayHeight: 245, alpha: 0, duration: 560, ease: "Cubic.easeOut", onComplete: () => beam.destroy() });
  scene.tweens.add({ targets: core, displayHeight: 92, alpha: 0, duration: 430, ease: "Cubic.easeOut", onComplete: () => core.destroy() });

  const waveTex = scene.textures.exists("shock_wave") ? "shock_wave" : "ring";
  for (let i = 0; i < 7; i += 1) {
    scene.time.delayedCall(i * 48, () => {
      const rx = Phaser.Math.Clamp(hero.x + dir * (105 + i * 145), minX + 40, maxX - 40);
      scene.fx.ring(rx, cy, i % 2 ? 0xffffff : pal.main, 220 + i * 26, 400, 0.45, waveTex);
    });
  }
  for (let i = 0; i < 7; i += 1) {
    const px = Phaser.Math.Linear(minX + 110, maxX - 110, i / 6);
    scene.time.delayedCall(70 + Math.abs(px - hero.x) / 4.2, () => {
      scene.fx.playAnim(px, GROUND_Y + 6, fxSeq("fx_nova_pillar", 8), {
        originY: 1,
        scale: 1.48,
        endScale: 1.75,
        duration: 540,
      });
      scene.fx.groundScorch(px, pal.main, 1.05, 950);
    });
  }
  // Rapid crisscrossing full-screen Odachi Judgement Cuts along the railgun beam!
  if (scene.textures.exists("blade_crescent")) {
    for (let k = 0; k < 8; k += 1) {
      scene.time.delayedCall(45 + k * 38, () => {
        const jx = Phaser.Math.Linear(minX + 140, maxX - 140, ((k * 3) % 8) / 7);
        const jy = cy - 45 + (k % 3) * 42;
        const cut = scene.add
          .image(jx, jy, "blade_crescent")
          .setTint(k % 2 === 0 ? 0xffffff : pal.main)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setRotation((k % 2 === 0 ? 0.55 : -0.55) + (k * 0.35))
          .setScale(0.45, 0.85)
          .setDepth(DEPTH.fx + 6);
        scene.tweens.add({ targets: cut, scaleX: 1.25, scaleY: 1.35, alpha: 0, duration: 240, ease: "Cubic.easeOut", onComplete: () => cut.destroy() });
      });
    }
  }
  scene.fx.shards(hero.cx, cy, pal, 28, 1300);
  scene.fx.embers(hero.cx, cy, pal, 36, 320);
  scene.areaHit(hero, midX, cy, skill.radius, { ...base, knock: 520, launch: skill.launch }, true);

  scene.time.delayedCall(360, () => {
    if (hero.dead) return;
    scene.fx.impactBurst(hero.cx + dir * 180, cy, pal, 1.85);
    scene.fx.screenShatter(hero.cx + dir * 180, cy, pal, 22, 300);
    scene.fx.speedLines(pal.light, 480, 24);
    scene.fx.zoomPunch(0.085, 320);
    sfx.ultimateFinisher("plasma");
    scene.areaHit(hero, midX, cy, skill.radius, { ...base, damage: skill.damage * 0.42, knock: 600, launch: 460 }, true);
  });
};

const castLocalBurst = (scene: GameScene, hero: Hero, skill: BurstSkill, pal: Palette, dir: number, base: Hit) => {
  const cx = hero.x + dir * skill.offset;
  const cy = hero.y - 75;
  scene.fx.castSigil(hero.x, cy, pal, 1.25, 440, true);
  scene.fx.impactBurst(cx, cy, pal, 1.15);

  if (hero.def.element === "fire") {
    scene.fx.rimGlow(pal.main, 380, 0.28);
    scene.fx.playAnim(cx, GROUND_Y + 8, fxSeq("fx_fire_vortex", 8), {
      originY: 1,
      flipX: dir < 0,
      scale: 1.65,
      endScale: 2.12,
      duration: 420,
    });
    for (const off of [-60, 0, 65]) {
      scene.fx.pillar(cx + dir * off, pal.main, 0.95, 0.85, 360);
    }
    // Twin erupting volcanic magma geysers punching forward with the Dragon Gauntlet uppercut!
    [35, 115].forEach((ms, gi) => {
      scene.time.delayedCall(ms, () => scene.fx.lavaGeyser(cx + dir * (gi * 72 - 12)));
    });
    [0, 50, 100].forEach((ms, idx) => {
      scene.time.delayedCall(ms, () => {
        scene.fx.slash(cx + dir * (idx - 1) * 18, cy - idx * 8, dir, pal, {
          scale: 2.15 - idx * 0.15,
          tilt: idx === 1 ? -0.26 : 0.22,
          sweep: 0.84,
          duration: 300,
        });
      });
    });
    scene.fx.groundScorch(cx, pal.main, 1.5, 1100);
    scene.fx.particles(
      hero.x + dir * 60,
      cy,
      "flame",
      {
        speed: { min: 360, max: 980 },
        angle: dir > 0 ? { min: -45, max: 35 } : { min: 145, max: 225 },
        lifespan: { min: 280, max: 520 },
        scale: { start: 1.35, end: 0.15 },
        alpha: { start: 1, end: 0 },
        rotate: { onEmit: () => 0, onUpdate: (p: Phaser.GameObjects.Particles.Particle) => Math.atan2(p.velocityY, p.velocityX) * (180 / Math.PI) + 90 },
        color: [0xffffff, pal.light, pal.main, pal.dark],
        blendMode: Phaser.BlendModes.ADD,
      },
      34,
    );
    scene.fx.embers(cx, cy, pal, 24, skill.radius * 0.65);
    scene.fx.shake(0.013, 210);
    sfx.elementImpact("fire", true);
  } else if (hero.def.element === "void") {
    scene.fx.energyChargeRing(cx, cy, pal, 220);
    for (const rot of [-0.4, 0.4]) {
      scene.fx.playAnim(cx, cy, fxSeq("fx_void_rift", 8), {
        scale: 1.38,
        endScale: 1.78,
        rotation: rot * dir,
        endRotation: rot * dir * 1.25,
        duration: 400,
        depth: DEPTH.fx + 4,
      });
    }
    scene.fx.playAnim(cx, cy, fxSeq("fx_void_orb", 8), {
      scale: 0.98,
      endScale: 1.45,
      duration: 380,
      depth: DEPTH.fx + 3,
    });
    scene.fx.slash(cx - dir * 8, cy - 8, dir, pal, { scale: 2.35, tilt: -0.36, sweep: 0.9, duration: 300, cross: true });
    scene.fx.screenShatter(cx, cy, pal, 18, 220);
    scene.fx.groundScorch(cx, pal.main, 1.45, 1000);
    // Visible crimson-violet Soul-Leech Wisps flying back into Void Reaper's chest!
    for (let w = 0; w < 3; w += 1) {
      const wisp = scene.add
        .image(cx + (w - 1) * 28, cy - 18 + (w % 2) * 26, "core")
        .setTint(w === 1 ? 0xffffff : 0xf0abfc)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setScale(0.55)
        .setDepth(DEPTH.fx + 6);
      scene.tweens.add({
        targets: wisp,
        x: hero.x,
        y: hero.cy,
        scale: 0.18,
        duration: 280 + w * 55,
        ease: "Cubic.easeIn",
        onComplete: () => wisp.destroy(),
      });
    }
    hero.heal(8);
    scene.fx.label(hero.x, hero.y - 165, "+8 HP", "#f0abfc");
    scene.fx.shake(0.015, 210);
    sfx.elementImpact("void", true);
  } else if (hero.def.element === "earth") {
    // Bastion Hexagonal Greatshield Wall + projectile deflection + 5 erupting rock bulwarks!
    scene.projectileSys.deflectAt(new Phaser.Geom.Rectangle(cx - 120, GROUND_Y - 190, 240, 195), hero);
    if (scene.textures.exists("hex_shield")) {
      for (const [ox, oy, sc] of [[0, -86, 2.25], [-46, -68, 1.35], [46, -68, 1.35]] as const) {
        const wall = scene.add
          .image(hero.x + dir * 56 + ox * 0.4, GROUND_Y + oy, "hex_shield")
          .setTint(ox === 0 ? 0xffd166 : pal.main)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setScale(sc * 0.5)
          .setAlpha(0.95)
          .setDepth(DEPTH.fx + 5);
        scene.tweens.add({
          targets: wall,
          scale: sc,
          alpha: 0,
          duration: 520,
          ease: "Cubic.easeOut",
          onComplete: () => wall.destroy(),
        });
      }
    }
    [-90, -45, 0, 45, 90].forEach((off, idx) => {
      scene.time.delayedCall(Math.abs(off) * 0.55, () => {
        scene.fx.playAnim(cx + off, GROUND_Y + 6, fxSeq("fx_earth_spire", 8), {
          originY: 1,
          blendMode: Phaser.BlendModes.NORMAL,
          scale: off === 0 ? 1.42 : 1.12 + (idx % 2) * 0.12,
          endScale: off === 0 ? 1.62 : 1.28,
          duration: 580,
        });
      });
    });
    scene.fx.groundScorch(cx, pal.main, 1.6, 1150);
    scene.fx.screenShatter(cx, cy, pal, 14, 190);
    scene.fx.dust(cx, dir, 1.6);
    scene.fx.zoomPunch(0.038, 200);
    scene.fx.shake(0.017, 240);
    sfx.elementImpact("earth", true);
  } else {
    // Rising Blade: 5 ascending spiral cyan plasma crescents + twin rail-beams + base vortex + towering pillar
    [0, 1, 2, 3, 4].forEach((i) => {
      scene.time.delayedCall(i * 40, () =>
        scene.fx.slash(cx + dir * ((i % 2) * 14 - 7), cy + 44 - i * 34, i % 2 === 0 ? dir : -dir, pal, {
          scale: 1.65 + i * 0.22,
          tilt: -0.28,
          sweep: 0.86,
          duration: 270,
          thin: i % 2 === 1,
        }),
      );
    });
    for (const bOff of [-22, 22]) {
      const upBeam = scene.add
        .image(cx + bOff, GROUND_Y - 140, "beam")
        .setTint(bOff < 0 ? 0xffffff : pal.main)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setRotation(Math.PI * 0.5)
        .setDisplaySize(290, bOff < 0 ? 10 : 20)
        .setDepth(DEPTH.fx + 4);
      scene.tweens.add({ targets: upBeam, displayHeight: 2, alpha: 0, duration: 360, ease: "Cubic.easeOut", onComplete: () => upBeam.destroy() });
    }
    scene.fx.playAnim(cx, GROUND_Y + 6, fxSeq("fx_nova_vortex", 8), {
      originY: 1,
      scale: 1.25,
      endScale: 1.58,
      duration: 420,
    });
    scene.fx.playAnim(cx, GROUND_Y + 6, fxSeq("fx_nova_pillar", 8), {
      originY: 1,
      scale: 1.45,
      endScale: 1.7,
      duration: 500,
    });
    scene.fx.groundScorch(cx, pal.main, 1.35, 1000);
    scene.fx.particles(
      cx,
      GROUND_Y - 10,
      "streak",
      {
        speed: { min: 450, max: 980 },
        angle: { min: -100, max: -80 },
        lifespan: { min: 220, max: 420 },
        scale: { start: 0.95, end: 0 },
        color: [0xffffff, pal.main],
        blendMode: Phaser.BlendModes.ADD,
        rotate: -90,
        emitZone: { type: "random", source: new Phaser.Geom.Rectangle(-70, 0, 140, 10) as unknown as Phaser.Types.GameObjects.Particles.RandomZoneSource },
      },
      24,
    );
    scene.fx.shake(0.011, 180);
    sfx.elementImpact("plasma", true);
  }
  scene.areaHit(hero, cx, cy, skill.radius, { ...base, knock: skill.knock ?? 260, launch: skill.launch });
};

const castField = (scene: GameScene, hero: Hero, skill: FieldSkill, pal: Palette, dir: number, base: Hit) => {
  const fxX = hero.x + dir * skill.offset;
  sfx.skillCast(hero.def.element, "skill2");
  scene.fx.castSigil(fxX, GROUND_Y - 70, pal, 1.45, 520, true);
  scene.fx.energyChargeRing(fxX, GROUND_Y - 64, pal, 240);
  scene.fx.pillar(fxX, pal.main, 1.2, 1.0, 380);
  scene.fx.impactBurst(fxX, GROUND_Y - 70, pal, 1.08);
  scene.fx.groundScorch(fxX, pal.main, 1.2, 1000);
  scene.spawnField({
    owner: hero,
    offset: skill.offset,
    x: fxX,
    y: GROUND_Y - 70,
    radius: skill.radius,
    duration: skill.duration,
    tick: skill.tick,
    color: skill.color,
    style: hero.def.element === "volt" ? "cage" : hero.def.element === "cryo" ? "blizzard" : "spiral",
    hit: { ...base, knock: 40 },
  });
};

const castStrikes = (scene: GameScene, hero: Hero, skill: StrikesSkill, pal: Palette, dir: number, base: Hit) => {
  const targets = scene.targetsFor(hero).filter((t) => !t.dead);
  const [minX, maxX] = scene.arenaBounds();
  const totalMs = skill.count * skill.interval * 1000;
  sfx.skillCast(hero.def.element, "ultimate");
  scene.fx.castSigil(hero.x, hero.y - 80, pal, 1.85, 680, true);
  scene.fx.rimGlow(hero.def.element === "cryo" ? 0x7dd3fc : pal.main, totalMs + 500, 0.44);

  if (skill.meteor) {
    scene.fx.embers((minX + maxX) / 2, 160, pal, 40, 420);
  }

  for (let i = 0; i < skill.count; i += 1) {
    scene.time.delayedCall(i * skill.interval * 1000, () => {
      const alive = targets.filter((t) => !t.dead);
      const x = alive.length ? alive[i % alive.length].x + Phaser.Math.Between(-35, 35) : Phaser.Math.Between(minX + 120, maxX - 120);
      if (skill.meteor) {
        scene.spawnMeteor(hero, x, skill.radius, { ...base, knock: 300, launch: 500 });
        return;
      }
      if (hero.def.element === "cryo") {
        const iceKeys = fxSeq("fx_ice_monolith", 8);
        const ice = addImg(scene, x, -120, hasTex(scene, iceKeys[0]) ? iceKeys[0] : "shard")
          .setOrigin(0.5, 1)
          .setRotation(Math.PI)
          .setScale(1.18)
          .setDepth(DEPTH.fx + 4);
        scene.tweens.add({
          targets: ice,
          y: GROUND_Y + 6,
          rotation: Math.PI,
          duration: 170,
          ease: "Cubic.easeIn",
          onComplete: () => {
            sfx.elementImpact("cryo", true);
            ice.setOrigin(0.5, 1).setRotation(0);
            scene.fx.playAnim(x, GROUND_Y + 6, iceKeys, { originY: 1, blendMode: Phaser.BlendModes.NORMAL, scale: 1.3, endScale: 1.48, duration: 540 });
            scene.fx.playAnim(x, GROUND_Y - 10, fxSeq("fx_cryo_blizzard", 8), { scale: 1.22, scaleY: 0.44, duration: 400 });
            scene.fx.groundScorch(x, pal.light, 1.05, 1000);
            scene.fx.impactBurst(x, GROUND_Y - 35, pal, 0.95);
            scene.fx.shards(x, GROUND_Y - 30, pal, 22, 1000);
            scene.fx.shake(0.011, 130);
            scene.areaHit(hero, x, GROUND_Y - 80, skill.radius, { ...base, knock: 120, stun: skill.status?.time ?? 1.8 });
            scene.tweens.add({ targets: ice, alpha: 0, delay: 180, duration: 180, onComplete: () => ice.destroy() });
          },
        });
        return;
      }
      // Storm Breaker: multi-branch lightning + Raijin X-slash + crackling pillar + impact burst
      sfx.elementImpact("volt", false);
      const top = scene.cameras.main.worldView.y - 20;
      scene.fx.lightning(x + Phaser.Math.Between(-60, 60), top, x, GROUND_Y - 6, pal.main, 1.45, 3, 250);
      scene.fx.lightning(x + Phaser.Math.Between(-30, 30), top, x, GROUND_Y - 6, 0xffffff, 0.95, 2, 210);
      scene.fx.slash(x, GROUND_Y - 72, i % 2 === 0 ? 1 : -1, pal, { scale: 1.42, tilt: -0.32, sweep: 0.78, duration: 200, cross: true });
      scene.fx.playAnim(x, GROUND_Y + 8, fxSeq("fx_volt_bolt", 8), { originY: 1, scale: 1.45, endScale: 1.68, duration: 360 });
      scene.fx.playAnim(x, GROUND_Y - 30, fxSeq("fx_boom_energy", 8), { scale: 0.98, endScale: 1.28, tint: pal.main, duration: 320 });
      scene.fx.groundScorch(x, pal.main, 0.95, 900);
      scene.fx.flashCore(x, GROUND_Y - 30, 1.45, 160);
      scene.fx.ring(x, GROUND_Y - 4, pal.light, skill.radius * 1.35, 380, 0.24);
      scene.fx.sparks(x, GROUND_Y - 20, pal.main, 1, 10, 860, 180);
      scene.fx.shake(0.009, 110);
      scene.areaHit(hero, x, GROUND_Y - 80, skill.radius, { ...base, knock: 120, stun: 1.2 });
    });
  }

  // Climactic Finale after all strikes settle!
  if (skill.meteor) {
    scene.time.delayedCall(totalMs + 160, () => {
      if (hero.dead) return;
      const alive = scene.targetsFor(hero).filter((t) => !t.dead);
      const fxX = alive.length ? alive[0].x : Phaser.Math.Clamp(hero.x + dir * 240, minX + 160, maxX - 160);
      scene.fx.speedLines(pal.main, 560, 24);
      scene.spawnMeteor(hero, fxX, Math.round(skill.radius * 1.45), { ...base, damage: skill.damage * 1.45, knock: 520, launch: 640 });
      scene.time.delayedCall(450, () => {
        if (hero.dead) return;
        scene.fx.screenShatter(fxX, GROUND_Y - 60, pal, 22, 280);
        scene.fx.zoomPunch(0.085, 320);
        scene.fx.shake(0.026, 380);
        sfx.ultimateFinisher("fire");
      });
    });
  } else if (hero.def.element === "cryo") {
    scene.time.delayedCall(totalMs + 160, () => {
      if (hero.dead) return;
      const alive = scene.targetsFor(hero).filter((t) => !t.dead);
      const center = alive.length ? alive[0].x : Phaser.Math.Clamp(hero.x + dir * 220, minX + 160, maxX - 160);
      scene.fx.speedLines(pal.light, 500, 26);
      scene.fx.impactBurst(center, GROUND_Y - 75, pal, 1.85);
      scene.fx.screenShatter(center, GROUND_Y - 75, pal, 28, 340);
      scene.fx.zoomPunch(0.085, 320);
      scene.fx.shake(0.022, 320);
      sfx.ultimateFinisher("cryo");
      scene.areaHit(hero, center, GROUND_Y - 80, skill.radius * 1.8, { ...base, damage: skill.damage * 0.75, knock: 280, stun: 2.0 });
    });
  } else {
    scene.time.delayedCall(totalMs + 140, () => {
      if (hero.dead) return;
      const alive = scene.targetsFor(hero).filter((t) => !t.dead);
      const center = alive.length ? alive[0].x : Phaser.Math.Clamp(hero.x + dir * 220, minX + 160, maxX - 160);
      const top = scene.cameras.main.worldView.y - 20;
      scene.fx.speedLines(pal.main, 460, 26);
      scene.fx.castSigil(center, GROUND_Y - 75, pal, 1.6, 480, false);
      scene.fx.lightning(center - 40, top, center, GROUND_Y - 4, pal.main, 2.2, 4, 340);
      scene.fx.lightning(center + 40, top, center, GROUND_Y - 4, 0xffffff, 1.5, 3, 300);
      for (const t of alive.slice(0, 4)) {
        scene.fx.lightning(center, GROUND_Y - 85, t.cx, t.cy, pal.light, 1.5, 2, 260);
      }
      scene.fx.impactBurst(center, GROUND_Y - 75, pal, 1.85);
      scene.fx.screenShatter(center, GROUND_Y - 75, pal, 18, 260);
      scene.fx.zoomPunch(0.085, 320);
      scene.fx.shake(0.022, 340);
      sfx.ultimateFinisher("volt");
      scene.areaHit(hero, center, GROUND_Y - 80, skill.radius * 2.0, { ...base, damage: skill.damage * 0.85, knock: 340, stun: 1.6 });
    });
  }
};

const castSweep = (scene: GameScene, hero: Hero, skill: SweepSkill, pal: Palette, dir: number, base: Hit) => {
  const [minX, maxX] = scene.arenaBounds();
  const midArenaX = (minX + maxX) / 2;
  const step = 0.13;
  const isVoid = hero.def.element === "void";
  const totalSweepMs = skill.hits * step * 1000;
  hero.enterSweep(skill.hits * step + 0.28);
  sfx.skillCast(hero.def.element, "ultimate");
  scene.fx.castSigil(midArenaX, hero.y - 80, pal, 1.9, 760, true);
  scene.fx.rimGlow(pal.main, totalSweepMs + 360, 0.45);
  scene.fx.speedLines(pal.main, totalSweepMs + 260, 28);

  // Dimension Eclipse: Summon a colossal Black-Sun Eclipse sphere in the sky above the arena!
  let eclipseSun: Phaser.GameObjects.Container | undefined;
  if (isVoid) {
    eclipseSun = scene.add.container(midArenaX, GROUND_Y - 235).setDepth(DEPTH.fx + 2).setScale(0.78);
    const corona = scene.add.image(0, 0, "glow").setTint(0xd946ef).setBlendMode(Phaser.BlendModes.ADD).setScale(5.4);
    const sig = scene.textures.exists("magic_sigil")
      ? scene.add.image(0, 0, "magic_sigil").setTint(0xf0abfc).setBlendMode(Phaser.BlendModes.ADD).setScale(1.22)
      : undefined;
    const ringA = scene.textures.exists("blade_crescent")
      ? scene.add.image(0, 0, "blade_crescent").setTint(0xd946ef).setBlendMode(Phaser.BlendModes.ADD).setScale(0.95)
      : undefined;
    const ringB = scene.textures.exists("blade_crescent")
      ? scene.add.image(0, 0, "blade_crescent").setTint(0xffffff).setBlendMode(Phaser.BlendModes.ADD).setScale(0.82).setRotation(Math.PI)
      : undefined;
    const blackCore = scene.add.circle(0, 0, 82, 0x030109, 0.97).setStrokeStyle(5, 0xf0abfc, 1);
    eclipseSun.add([corona, ...(sig ? [sig] : []), ...(ringA ? [ringA] : []), ...(ringB ? [ringB] : []), blackCore]);
    scene.tweens.add({ targets: eclipseSun, scale: 1.18, duration: 240, ease: "Back.easeOut" });
    if (sig) scene.tweens.add({ targets: sig, rotation: 3.4, duration: totalSweepMs + 300 });
    if (ringA) scene.tweens.add({ targets: ringA, rotation: 5.2, duration: totalSweepMs + 300 });
    if (ringB) scene.tweens.add({ targets: ringB, rotation: -4.8, duration: totalSweepMs + 300 });
  }

  for (let i = 0; i < skill.hits; i += 1) {
    scene.time.delayedCall(i * step * 1000, () => {
      if (hero.dead) return;
      const goingRight = i % 2 === 0 ? dir > 0 : dir < 0;
      const fromX = hero.x;
      const toX = goingRight ? maxX - 100 : minX + 100;
      hero.facing = goingRight ? 1 : -1;
      for (let k = 0; k < 7; k += 1) {
        hero.x = Phaser.Math.Linear(fromX, toX, (k + 1) / 7);
        hero.sprite.setPosition(hero.x, hero.y).setFlipX(!goingRight);
        scene.fx.afterimage(hero.sprite, k % 2 ? pal.main : pal.light, 0.4, 300);
      }
      const y = hero.y - 80;
      const midX = (fromX + toX) / 2;
      const line = scene.add
        .image(midX, y, "beam")
        .setTint(pal.main)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDisplaySize(Math.abs(toX - fromX), 22)
        .setAlpha(0.7)
        .setDepth(DEPTH.fx + 3);
      scene.tweens.add({ targets: line, displayHeight: 2, alpha: 0, duration: 280, onComplete: () => line.destroy() });

      if (isVoid) {
        scene.fx.playAnim(midX + ((i % 3) - 1) * 145, y, fxSeq("fx_void_rift", 8), {
          scale: 1.15,
          endScale: 1.45,
          rotation: (i % 2 ? 1 : -1) * 0.28,
          alpha: 0.85,
          duration: 320,
          depth: DEPTH.fx + 4,
        });
        if (i % 2 === 0) {
          scene.fx.playAnim(midX, GROUND_Y - 70, fxSeq("fx_void_orb", 8), {
            scale: 1.05,
            endScale: 1.42,
            alpha: 0.82,
            duration: 340,
          });
        }
      } else if (i % 2 === 0) {
        scene.fx.playAnim(midX, GROUND_Y + 6, fxSeq("fx_wind_tornado", 8), {
          originY: 1,
          scale: 1.32,
          endScale: 1.58,
          alpha: 0.9,
          duration: 360,
        });
      }

      scene.fx.particles(
        midX,
        y,
        isVoid ? "shard" : "leaf",
        {
          emitZone: { type: "random", source: new Phaser.Geom.Rectangle(-Math.abs(toX - fromX) / 2, -22, Math.abs(toX - fromX), 44) as unknown as Phaser.Types.GameObjects.Particles.RandomZoneSource },
          speedX: { min: (goingRight ? 1 : -1) * 120, max: (goingRight ? 1 : -1) * 440 },
          speedY: { min: -160, max: 160 },
          lifespan: { min: 400, max: 720 },
          scale: { start: 1.05, end: 0.2 },
          rotate: { start: 0, end: 720 },
          color: [pal.light, pal.main, pal.dark],
          alpha: { start: 1, end: 0 },
        },
        16,
      );
      sfx.comboSwing(3, hero.def.element);
      sfx.elementImpact(hero.def.element, false);
      for (const t of scene.targetsFor(hero)) {
        if (t.dead) continue;
        if (isVoid) t.x += (midArenaX - t.x) * 0.14;
        scene.fx.slash(t.cx, t.cy, hero.facing, pal, { scale: 1.38, tilt: i % 2 ? 0.28 : -0.28, sweep: 0.8, duration: 200, cross: i % 2 === 1 });
      }
      scene.areaHit(hero, midArenaX, GROUND_Y - 200, 9999, { ...base, knock: 60, status: i === skill.hits - 1 ? { kind: "poison", time: 3 } : undefined }, true);
    });
  }

  scene.time.delayedCall(skill.hits * step * 1000 + 110, () => {
    if (hero.dead) return;
    const cy = hero.y - 80;
    if (isVoid) {
      if (eclipseSun) {
        scene.tweens.add({ targets: eclipseSun, scale: 1.75, alpha: 0, duration: 320, ease: "Cubic.easeOut", onComplete: () => eclipseSun?.destroy() });
      }
      for (const rot of [-0.45, 0.45]) {
        scene.fx.playAnim(midArenaX, cy, fxSeq("fx_void_rift", 8), { scale: 2.05, endScale: 2.55, rotation: rot, duration: 420, depth: DEPTH.fx + 5 });
      }
      scene.fx.slash(midArenaX, cy - 20, hero.facing, pal, { scale: 2.65, tilt: -0.32, sweep: 0.92, duration: 320, cross: true });
      scene.fx.impactBurst(midArenaX, cy, pal, 2.1);
      scene.fx.screenShatter(midArenaX, cy, pal, 30, 350);
    } else {
      scene.fx.playAnim(hero.x, GROUND_Y + 6, fxSeq("fx_wind_tornado", 8), { originY: 1, scale: 1.85, endScale: 2.25, duration: 420 });
      scene.fx.slash(hero.x + hero.facing * 40, cy, hero.facing, pal, { scale: 2.5, tilt: -0.28, sweep: 0.88, duration: 300, cross: true });
      scene.fx.slash(hero.x + hero.facing * 40, cy, -hero.facing, pal, { scale: 2.1, tilt: 0.34, sweep: 0.85, duration: 300, cross: true });
      scene.fx.impactBurst(hero.cx, cy, pal, 1.8);
      scene.fx.screenShatter(hero.cx, cy, pal, 20, 270);
    }
    scene.fx.speedLines(pal.light, 500, 26);
    scene.fx.zoomPunch(0.085, 340);
    scene.fx.shake(0.022, 340);
    sfx.ultimateFinisher(hero.def.element);
    scene.areaHit(hero, midArenaX, GROUND_Y - 200, 9999, { ...base, damage: skill.damage * 1.4, knock: 420, launch: 360 }, true);
    hero.endSweep();
    scene.fx.ring(hero.x, hero.y - 70, pal.main, 200, 420);
  });
};

export const castSkill = (scene: GameScene, hero: Hero, slot: SkillSlot, skill: SkillDef) => {
  const pal = PALETTE[hero.def.element];
  const dir = hero.facing;
  const base: Hit = { damage: skill.damage, dir, color: skill.color, status: skill.status, source: hero, heavy: slot !== "skill1" };

  switch (skill.kind) {
    case "projectile":
      castProjectile(scene, hero, skill, pal, dir, base);
      return;
    case "burst":
      if (skill.screen) castScreenUltimate(scene, hero, skill, pal, dir, base);
      else castLocalBurst(scene, hero, skill, pal, dir, base);
      return;
    case "field":
      castField(scene, hero, skill, pal, dir, base);
      return;
    case "strikes":
      castStrikes(scene, hero, skill, pal, dir, base);
      return;
    case "sweep":
      castSweep(scene, hero, skill, pal, dir, base);
      return;
  }
};
