import Phaser from "phaser";
import { DEPTH, GROUND_Y, type SkillSlot } from "../config/constants";
import type {
  AegisWallSkill,
  BlinkStrikeSkill,
  BoomerangSkill,
  BurstSkill,
  ChargeSkill,
  EclipseSkill,
  EruptionWaveSkill,
  FanVolleySkill,
  FieldSkill,
  FissureSpiresSkill,
  GravityWellSkill,
  MovingCycloneSkill,
  OrbitalRailgunSkill,
  PermafrostSkill,
  PhantomCutsSkill,
  ProjectileSkill,
  RailbeamSkill,
  RisingSkill,
  ShadowStepSkill,
  SkillDef,
  StrikesSkill,
  SweepSkill,
  WorldbreakerSkill,
} from "../config/heroes";
import type { Actor, Hit } from "../entities/Actor";
import type { Hero } from "../entities/Hero";
import type { GameScene } from "../scenes/GameScene";
import { addImg, hasTex } from "./assets";
import { fxSeq, PALETTE, type Palette } from "./Fx";
import { sfx } from "./sfx";
import { spawnPlasmaBeamImage, spawnVoidVortexImage } from "./shaders";
import { skinUltimateFor } from "./SkinUltimateFx";
import type { SpellRequest } from "./SpellFx";
import { scheduleAerialFinisher, type AerialFinisherCast } from "./aerialFinishers";
import { aimedSkillSpec, flightVector, planShadowStep, railbeamSpan, strikeAimX, type SkillAim } from "./skillAim";
import type { WeakPointStrike } from "./BossWeakPoints";

const spell = (scene: GameScene, hero: Hero, request: Omit<SpellRequest, "element" | "palette" | "facing">) => {
  scene.fx.spell({ skinId: hero.skinId, ...request, element: hero.def.element, palette: hero.activePal, facing: hero.facing });
};

const castProjectile = (scene: GameScene, hero: Hero, skill: ProjectileSkill, pal: Palette, dir: number, base: Hit, aim?: SkillAim) => {
  sfx.skillCast(hero.def.element, "skill1");
  const mx = hero.x + dir * 74;
  const my = hero.y - 88;
  spell(scene, hero, { phase: "release", kind: skill.kind, x: mx, y: my, radius: 78 });
  scene.fx.castSigil(hero.x, my, pal, 0.85, 340, false);
  scene.fx.playAnim(mx, my, fxSeq("fx_blast_anim", 8), {
    flipX: dir < 0,
    tint: pal.main,
    scale: 0.72,
    endScale: 1.0,
    alpha: 0.92,
    duration: 220,
  });
  const waveTex = scene.textures.exists("shock_wave") ? "shock_wave" : "ring";
  scene.fx.ring(mx + dir * 14, my, pal.main, 86, 220, 0.55, waveTex, 0.6);
  scene.fx.sparks(mx, my, pal.main, dir, 14, 760, 34);
  hero.vx -= dir * 145;
  scene.spawnProjectile({
    owner: hero,
    x: mx,
    y: my,
    ...flightVector(skill.speed, dir, aim?.pitch),
    size: skill.size,
    color: skill.color,
    pierce: skill.pierce ?? 1,
    style: hero.def.element,
    explodeRadius: skill.explodeRadius,
    chain: skill.chain,
    hit: { ...base, knock: skill.knock ?? 150 },
  });
};

// -------------------- NOVA BLADE (PLASMA) --------------------

const castRailbeam = (scene: GameScene, hero: Hero, skill: RailbeamSkill, pal: Palette, dir: number, base: Hit) => {
  sfx.skillCast("plasma", "skill1");
  const { start: startX, end: endX, left, width: len } = railbeamSpan(scene, hero.x, skill.range, dir);
  const midX = (startX + endX) / 2;
  const cy = hero.y - 88;
  spell(scene, hero, { phase: "release", kind: skill.kind, x: startX, y: cy, endX, radius: skill.width, duration: 440 });

  hero.vx -= dir * 210;
  scene.fx.playAnim(startX, cy, fxSeq("fx_blast_anim", 8), { flipX: dir < 0, tint: pal.main, scale: 0.86, endScale: 1.2, duration: 240, depth: DEPTH.fx + 5 });

  const railImg = spawnPlasmaBeamImage(scene, midX, cy, len, 18, pal.main, DEPTH.fx + 5);
  scene.tweens.chain({
    targets: railImg,
    tweens: [
      { displayHeight: 74, duration: 55, ease: "Cubic.easeOut" },
      { displayHeight: 62, alpha: 0.96, duration: 150 },
      { displayHeight: 6, alpha: 0, duration: 140, ease: "Quad.easeIn" },
    ],
    onComplete: () => railImg.destroy(),
  });

  const coreTex = hasTex(scene, "fx_plasma_beam_core") ? "fx_plasma_beam_core" : "beam";
  const core = addImg(scene, midX, cy, coreTex).setBlendMode(Phaser.BlendModes.ADD).setDisplaySize(len, 10).setDepth(DEPTH.fx + 6);
  scene.tweens.chain({
    targets: core,
    tweens: [
      { displayHeight: 34, duration: 50, ease: "Cubic.easeOut" },
      { displayHeight: 28, alpha: 0.96, duration: 130 },
      { displayHeight: 2, alpha: 0, duration: 120, ease: "Quad.easeIn" },
    ],
    onComplete: () => core.destroy(),
  });
  scene.fx.lightning(startX, cy, endX, cy + (Math.random() - 0.5) * 18, 0xffffff, 1.05, 2, 190);
  scene.fx.ring(startX + dir * 24, cy, pal.light, 90, 220, 0.45, scene.textures.exists("shock_wave") ? "shock_wave" : "ring");
  scene.fx.heavyImpact(startX + dir * 180, cy, pal, 0.95);
  scene.fx.shake(0.011, 180);

  const rect = new Phaser.Geom.Rectangle(left, cy - skill.width / 2, len, skill.width);
  const hits = scene.meleeHit(hero, rect, { ...base, ionMark: 4.0, heavy: true, knock: skill.knock ?? 180 });
  if (hits > 0) sfx.elementImpact("plasma", true);
};

const castRising = (scene: GameScene, hero: Hero, skill: RisingSkill, pal: Palette, dir: number, base: Hit) => {
  sfx.skillCast("plasma", "skill2");
  const cx = hero.x + dir * skill.offset;
  const cy = hero.y - 78;
  spell(scene, hero, { phase: "release", kind: skill.kind, x: cx, y: cy - 22, radius: skill.radius, duration: 460 });
  hero.enterSweep(0.36, 0.4, 0.18);
  hero.vx = dir * 180;
  hero.vy = -skill.heroLaunch;
  hero.y = Math.min(hero.y, GROUND_Y - 2);

  [0, 1, 2, 3, 4].forEach((i) => {
    scene.time.delayedCall(i * 42, () => {
      if (hero.dead) return;
      hero.afterimages.push(
        hero.x, hero.y, hero.sprite.texture.key, hero.sprite.frame?.name,
        pal.light, hero.sprite.scaleX, hero.sprite.scaleY, hero.sprite.rotation,
        0.44, hero.sprite.flipX, hero.sprite.originX, hero.sprite.originY, 0.22,
      );
      scene.fx.slash(cx + dir * ((i % 2) * 16 - 8), cy + 36 - i * 44, i % 2 === 0 ? dir : -dir, pal, {
        scale: 1.28 + i * 0.14,
        tilt: -0.32,
        sweep: 0.88,
        duration: 270,
        thin: i % 2 === 1,
      });
    });
  });

  const colTex = hasTex(scene, "fx_plasma_beam_core") ? "fx_plasma_beam_core" : "beam";
  const tint = hero.skinId !== "default" ? pal.main : undefined;
  for (const bOff of [-16, 16]) {
    const upBeam = addImg(scene, cx + bOff, GROUND_Y - 160, colTex)
      .setTint(bOff < 0 ? 0xffffff : pal.main)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setRotation(Math.PI * 0.5)
      .setDisplaySize(340, bOff < 0 ? 22 : 42)
      .setDepth(DEPTH.fx + 4);
    scene.tweens.chain({
      targets: upBeam,
      tweens: [
        { displayHeight: bOff < 0 ? 32 : 58, duration: 70, ease: "Cubic.easeOut" },
        { displayHeight: bOff < 0 ? 26 : 48, alpha: 0.9, duration: 150 },
        { displayHeight: 4, alpha: 0, duration: 150, ease: "Quad.easeIn" },
      ],
      onComplete: () => upBeam.destroy(),
    });
  }
  scene.fx.playAnim(cx, GROUND_Y + 6, fxSeq("fx_nova_vortex", 8), { originY: 1, scale: 0.95, endScale: 1.24, duration: 460, tint });
  scene.fx.playAnim(cx, GROUND_Y + 6, fxSeq("fx_nova_pillar", 8), { originY: 1, scale: 0.98, endScale: 1.18, duration: 520, tint });
  scene.fx.heavyImpact(cx, cy, pal, 1.15);
  scene.fx.shake(0.014, 220);
  sfx.elementImpact("plasma", true);
  scene.areaHit(hero, cx, cy - 30, skill.radius, { ...base, knock: 180, launch: skill.launch ?? 880, heavy: true });
  scene.time.delayedCall(340, () => {
    if (!hero.dead && hero.state === "sweep") hero.endSweep();
  });
};

const castOrbitalRailgun = (scene: GameScene, hero: Hero, skill: OrbitalRailgunSkill, pal: Palette, dir: number, base: Hit, finisher?: AerialFinisherCast) => {
  const cy = hero.y - 80;
  const [minX, maxX] = scene.arenaBounds();
  const midX = (minX + maxX) / 2;
  const skinId = hero.skinId;
  const moonsteel = skinUltimateFor("plasma", skinId) === "moonsteel";
  const endX = dir > 0 ? maxX : minX;

  sfx.skillCast("plasma", "ultimate");
  spell(scene, hero, { phase: "release", kind: skill.kind, x: moonsteel ? hero.cx : dir > 0 ? minX : maxX, y: cy, endX, radius: 155, duration: 770, ultimate: true, skinId });
  scene.fx.rimGlow(pal.main, 1280, moonsteel ? 0.31 : 0.45);
  scene.fx.speedLines(pal.main, 780, moonsteel ? 18 : 30);
  scene.fx.shake(0.025, 560);
  scene.fx.zoomPunch(0.08, 440);
  if (!moonsteel) {
    scene.fx.castSigil(hero.x, cy, pal, 2.1, 780, true);
    renderOrbitalRail(scene, hero, pal, dir, minX, maxX, cy);
  }
  scene.fx.shards(hero.cx, cy, pal, moonsteel ? 16 : 28, 1300);
  scene.fx.embers(hero.cx, cy, pal, moonsteel ? 14 : 36, 320);
  scene.areaHit(hero, midX, cy, skill.radius, { ...base, knock: 520, launch: skill.launch, campaignPrelude: finisher?.counter }, true);

  if (finisher) return scheduleAerialFinisher(scene, hero, finisher, base, 360);
  scene.time.delayedCall(360, () => {
    if (hero.dead) return;
    spell(scene, hero, { phase: "finale", kind: skill.kind, x: hero.cx + dir * (moonsteel ? 45 : 115), y: cy, endX, radius: moonsteel ? 204 : 156, duration: moonsteel ? 850 : 720, ultimate: true, skinId });
    scene.fx.impactFrame(moonsteel ? pal.light : 0xffffff, 60);
    scene.fx.heavyImpact(hero.cx + dir * 180, cy, pal, 1.55);
    scene.fx.screenShatter(hero.cx + dir * 180, cy, pal, moonsteel ? 14 : 24, 320);
    scene.fx.speedLines(pal.light, 480, 24);
    scene.fx.zoomPunch(0.09, 340);
    sfx.ultimateFinisher("plasma");
    scene.areaHit(hero, midX, cy, skill.radius, { ...base, damage: skill.damage * 0.42, knock: 620, launch: 460 }, true);
  });
};

const renderOrbitalRail = (scene: GameScene, hero: Hero, pal: Palette, dir: number, minX: number, maxX: number, cy: number) => {
  const midX = (minX + maxX) / 2;
  const fullW = maxX - minX;
  const tint = hero.skinId !== "default" ? pal.main : undefined;
  scene.fx.playAnim(hero.x + dir * 70, cy, fxSeq("fx_blast_anim", 8), { flipX: dir < 0, tint: pal.main, scale: 1.12, endScale: 1.54, duration: 330, depth: DEPTH.fx + 6 });
  scene.fx.playAnim(hero.x, GROUND_Y + 6, fxSeq("fx_nova_vortex", 8), { originY: 1, scale: 1.24, endScale: 1.6, duration: 700, tint });
  scene.fx.groundScorch(hero.x, pal.main, 1.45, 1300);

  const railTex = spawnPlasmaBeamImage(scene, midX, cy, fullW, 48, pal.main, DEPTH.fx + 5);
  scene.tweens.chain({
    targets: railTex,
    tweens: [
      { displayHeight: 218, alpha: 0.8, duration: 85, ease: "Cubic.easeOut" },
      { displayHeight: 195, alpha: 0.69, duration: 480 },
      { displayHeight: 16, alpha: 0, duration: 220, ease: "Quad.easeIn" },
    ],
    onComplete: () => railTex.destroy(),
  });

  const coreTex = hasTex(scene, "fx_plasma_beam_core") ? "fx_plasma_beam_core" : "beam";
  const beam = addImg(scene, midX, cy, coreTex).setTint(pal.light).setBlendMode(Phaser.BlendModes.ADD).setDisplaySize(fullW, 32).setDepth(DEPTH.fx + 4);
  const core = addImg(scene, midX, cy, coreTex).setBlendMode(Phaser.BlendModes.ADD).setDisplaySize(fullW, 16).setDepth(DEPTH.fx + 5);
  scene.tweens.chain({
    targets: beam,
    tweens: [
      { displayHeight: 142, alpha: 0.78, duration: 85, ease: "Cubic.easeOut" },
      { displayHeight: 119, alpha: 0.64, duration: 430 },
      { displayHeight: 8, alpha: 0, duration: 200, ease: "Quad.easeIn" },
    ],
    onComplete: () => beam.destroy(),
  });
  scene.tweens.chain({
    targets: core,
    tweens: [
      { displayHeight: 105, duration: 75, ease: "Cubic.easeOut" },
      { displayHeight: 88, alpha: 0.95, duration: 370 },
      { displayHeight: 4, alpha: 0, duration: 180, ease: "Quad.easeIn" },
    ],
    onComplete: () => core.destroy(),
  });
  scene.fx.lightning(hero.x + dir * 60, cy, midX + dir * 490, cy + (Math.random() - 0.5) * 40, 0xffffff, 1.5, 3, 290);

  const waveTex = scene.textures.exists("shock_wave") ? "shock_wave" : "ring";
  for (let i = 0; i < 7; i += 1) {
    scene.time.delayedCall(i * 45, () => {
      const rx = Phaser.Math.Clamp(hero.x + dir * (105 + i * 145), minX + 40, maxX - 40);
      scene.fx.ring(rx, cy, i % 2 ? 0xffffff : pal.main, 230 + i * 26, 400, 0.45, waveTex);
    });
  }
  for (let i = 0; i < 7; i += 1) {
    const px = Phaser.Math.Linear(minX + 110, maxX - 110, i / 6);
    scene.time.delayedCall(65 + Math.abs(px - hero.x) / 4.2, () => {
      scene.fx.playAnim(px, GROUND_Y + 6, fxSeq("fx_nova_pillar", 8), { originY: 1, scale: 0.96, endScale: 1.18, duration: 540, tint });
      scene.fx.groundScorch(px, pal.main, 0.95, 950);
    });
  }
  for (let k = 0; k < 6; k += 1) {
    scene.time.delayedCall(45 + k * 46, () => {
      const jx = Phaser.Math.Linear(minX + 150, maxX - 150, ((k * 3) % 6) / 5);
      const jy = cy - 40 + (k % 3) * 38;
      scene.fx.slash(jx, jy, k % 2 === 0 ? dir : -dir, pal, { scale: 1.18, tilt: k % 2 === 0 ? 0.34 : -0.34, sweep: 0.82, duration: 190, thin: true });
    });
  }
};

// -------------------- CRIMSON FLARE (FIRE) --------------------

const castCharge = (scene: GameScene, hero: Hero, skill: ChargeSkill, pal: Palette, dir: number, base: Hit) => {
  sfx.skillCast("fire", "skill1");
  spell(scene, hero, { phase: "release", kind: skill.kind, x: hero.cx + dir * 55, y: hero.cy + 12, radius: 94, duration: 320 });
  const tint = hero.skinId !== "default" ? pal.main : undefined;
  const dur = 0.25;
  hero.superArmor = Math.max(hero.superArmor, 0.45);
  hero.enterSweep(dur + 0.08, 0.28);
  hero.vx = dir * skill.speed;
  hero.vy = 0;

  const hitSet = new Set<Actor>();
  const rushTick = scene.time.addEvent({
    delay: 38,
    repeat: 5,
    callback: () => {
      if (hero.dead) return;
      scene.fx.afterimage(hero.sprite, pal.main, 0.54, 220);
      scene.fx.playAnim(hero.x - dir * 16, GROUND_Y + 6, fxSeq("fx_fire_vortex", 8), {
        originY: 1,
        flipX: dir < 0,
        scale: 0.72,
        endScale: 0.94,
        tint,
        duration: 240,
      });
      scene.fx.embers(hero.x, hero.cy, pal, 10, 40);
      const rushRect = new Phaser.Geom.Rectangle(hero.x - 70, hero.y - 150, 140, 145);
      for (const t of scene.targetsFor(hero)) {
        if (t.dead) continue;
        if (Phaser.Geom.Intersects.RectangleToRectangle(rushRect, t.bounds())) {
          t.x = Phaser.Math.Clamp(t.x + dir * 48, scene.arenaBounds()[0] + 40, scene.arenaBounds()[1] - 40);
          if (!hitSet.has(t)) {
            hitSet.add(t);
            scene.dealDamage(hero, t, { ...base, damage: skill.damage * 0.42, knock: 80 });
          }
        }
      }
    },
  });

  scene.time.delayedCall(dur * 1000, () => {
    rushTick.remove();
    if (hero.dead) return;
    hero.endSweep();
    const boomX = hero.x + dir * 54;
    const boomY = hero.y - 70;
    spell(scene, hero, { phase: "impact", kind: skill.kind, x: boomX, y: boomY, radius: skill.radius, duration: 520 });
    scene.fx.explosion(boomX, boomY, pal, skill.radius * 1.15, true);
    scene.fx.heavyImpact(boomX, boomY, pal, 1.25);
    scene.fx.groundScorch(boomX, pal.main, 1.35, 1100);
    scene.fx.shake(0.017, 260);
    sfx.elementImpact("fire", true);
    scene.areaHit(hero, boomX, boomY, skill.radius, { ...base, damage: skill.damage * 0.82, knock: skill.knock ?? 360, launch: skill.launch ?? 320, heavy: true });
  });
};

const castEruptionWave = (scene: GameScene, hero: Hero, skill: EruptionWaveSkill, pal: Palette, dir: number, base: Hit, aimedX?: number) => {
  sfx.skillCast("fire", "skill2");
  const [minX, maxX] = scene.arenaBounds();
  const tint = hero.skinId !== "default" ? pal.main : undefined;
  scene.fx.groundCrack(hero.x + dir * 45, 1.2, pal.main, 900);
  scene.fx.slash(hero.x + dir * 32, hero.y - 54, dir, pal, { scale: 1.25, tilt: 0.34, duration: 220 });

  for (let i = 0; i < skill.count; i += 1) {
    scene.time.delayedCall(i * 75, () => {
      if (hero.dead) return;
      const gx = Phaser.Math.Clamp((aimedX ?? hero.x) + dir * (105 + i * skill.spacing), minX + 55, maxX - 55);
      const pow = 1.15 + i * 0.1;
      spell(scene, hero, { phase: i === 0 ? "release" : "impact", kind: skill.kind, x: gx, y: GROUND_Y - 14, radius: skill.radius * pow, duration: 530 });
      scene.fx.playAnim(gx, GROUND_Y + 8, fxSeq("fx_fire_vortex", 8), {
        originY: 1,
        flipX: dir < 0,
        scale: 0.98 * pow,
        endScale: 1.34 * pow,
        tint,
        duration: 540,
        depth: DEPTH.fx + 4,
      });
      scene.fx.pillar(gx, tint ?? 0xff5511, 1.25 * pow, 1.15 * pow, 440);
      scene.fx.explosion(gx, GROUND_Y - 46, pal, skill.radius * 1.12, true);
      scene.fx.groundScorch(gx, pal.main, 1.2, 1050);
      if (i === skill.count - 1) {
        scene.fx.heavyImpact(gx, GROUND_Y - 45, pal, 1.4);
        scene.fx.shake(0.018, 260);
      } else {
        scene.fx.shake(0.009, 120);
      }
      sfx.elementImpact("fire", i === skill.count - 1);
      scene.areaHit(hero, gx, GROUND_Y - 68, skill.radius, {
        ...base,
        damage: skill.damage * (0.44 + (i === skill.count - 1 ? 0.25 : 0)),
        knock: (skill.knock ?? 280) * (i === skill.count - 1 ? 1.35 : 0.7),
        launch: skill.launch ?? 460,
        heavy: true,
      });
    });
  }
};

// -------------------- VOLT SENTINEL (VOLT) --------------------

const castBlinkStrike = (scene: GameScene, hero: Hero, skill: BlinkStrikeSkill, pal: Palette, dir: number, base: Hit) => {
  sfx.skillCast("volt", "skill1");
  const [minX, maxX] = scene.arenaBounds();
  const fromX = hero.x;
  const toX = Phaser.Math.Clamp(fromX + dir * skill.distance, minX + 50, maxX - 50);
  const cy = hero.y - 80;
  spell(scene, hero, { phase: "release", kind: skill.kind, x: fromX, y: cy, endX: toX, radius: 118 });
  spell(scene, hero, { phase: "impact", kind: skill.kind, x: toX, y: cy, radius: 76 });
  hero.invuln = Math.max(hero.invuln, 0.24);
  hero.x = toX;
  hero.afterimages.emitIntermediate(
    fromX, hero.y, toX, hero.y, hero.sprite.texture.key, hero.sprite.frame?.name,
    pal.light, hero.sprite.scaleX, hero.sprite.scaleY, hero.sprite.rotation, 6,
    hero.sprite.flipX, hero.sprite.originX, hero.sprite.originY, 0.56, 0.24,
  );
  scene.fx.playAnim(toX, GROUND_Y + 8, fxSeq("fx_volt_bolt", 8), { originY: 1, scale: 0.92, endScale: 1.15, duration: 340 });
  scene.fx.heavyImpact(toX, cy, pal, 1.15);
  scene.fx.shake(0.013, 200);
  sfx.elementImpact("volt", true);

  const rect = new Phaser.Geom.Rectangle(Math.min(fromX, toX) - 30, hero.y - 165, Math.abs(toX - fromX) + 60, 165);
  scene.meleeHit(hero, rect, { ...base, stun: skill.stun, knock: skill.knock ?? 120, heavy: true });
};

// -------------------- EMERALD PHANTOM (WIND) --------------------

const castBoomerang = (scene: GameScene, hero: Hero, skill: BoomerangSkill, pal: Palette, dir: number, base: Hit) => {
  sfx.skillCast("wind", "skill1");
  const mx = hero.x + dir * 64;
  const my = hero.y - 82;
  spell(scene, hero, { phase: "release", kind: skill.kind, x: mx, y: my, radius: 102, duration: 340 });
  scene.fx.slash(mx, my, dir, pal, { scale: 1.1, tilt: 0.12, duration: 200 });
  scene.fx.ring(mx, my, pal.light, 90, 220);
  scene.spawnProjectile({
    owner: hero,
    x: mx,
    y: my,
    vx: dir * skill.speed,
    vy: 0,
    size: skill.size,
    color: skill.color,
    pierce: 99,
    style: "wind",
    behavior: "boomerang",
    maxRange: skill.range,
    hoverTime: skill.hoverTime,
    spinRate: 18 * dir,
    life: 2.2,
    hit: { ...base, knock: skill.knock ?? 110, heavy: true },
  });
};

const castMovingCyclone = (scene: GameScene, hero: Hero, skill: MovingCycloneSkill, pal: Palette, dir: number, base: Hit) => {
  sfx.skillCast("wind", "skill2");
  const fxX = hero.x + dir * skill.offset;
  hero.vy = Math.min(hero.vy, -280);
  hero.vx = -dir * 160;
  scene.fx.castSigil(fxX, GROUND_Y - 70, pal, 1.35, 440, true);
  scene.fx.groundScorch(fxX, pal.main, 1.0, 880);
  scene.fx.ring(fxX, GROUND_Y - 30, pal.light, 155, 280, 0.35);
  scene.spawnField({
    owner: hero,
    offset: skill.offset,
    x: fxX,
    y: GROUND_Y - 70,
    radius: skill.radius,
    duration: skill.duration,
    tick: skill.tick,
    color: skill.color,
    style: "spiral",
    vx: dir * skill.moveSpeed,
    launchOnTick: 420,
    hit: { ...base, knock: 30, heavy: true },
  });
};

const castPhantomCuts = (scene: GameScene, hero: Hero, skill: PhantomCutsSkill, pal: Palette, dir: number, base: Hit) => {
  const [minX, maxX] = scene.arenaBounds();
  const midX = (minX + maxX) / 2;
  const cy = hero.y - 86;
  const slashLines: { line: Phaser.GameObjects.Image; x: number; y: number; ang: number }[] = [];
  const stepMs = 75;
  const sweeps = 6;
  hero.enterSweep((sweeps * stepMs) / 1000 + 0.45, 1.2);
  sfx.skillCast("wind", "ultimate");
  spell(scene, hero, { phase: "release", kind: skill.kind, x: hero.cx, y: cy, radius: 146, duration: 470, ultimate: true });
  scene.fx.rimGlow(pal.main, 1200, 0.44);
  scene.fx.speedLines(pal.main, 900, 28);

  for (let s = 0; s < sweeps; s += 1) {
    scene.time.delayedCall(s * stepMs, () => {
      if (hero.dead) return;
      const goingRight = s % 2 === 0 ? dir > 0 : dir < 0;
      const fromX = hero.x;
      const toX = goingRight ? maxX - 110 : minX + 110;
      hero.facing = goingRight ? 1 : -1;
      spell(scene, hero, { phase: "impact", kind: skill.kind, x: (fromX + toX) / 2, y: cy - 16, endX: toX, radius: 174, duration: 390, ultimate: true });
      hero.x = toX;
      hero.afterimages.emitIntermediate(
        fromX, hero.y, toX, hero.y, hero.sprite.texture.key, hero.sprite.frame?.name,
        s % 2 ? pal.light : pal.main, hero.sprite.scaleX, hero.sprite.scaleY, hero.sprite.rotation, 6,
        hero.sprite.flipX, hero.sprite.originX, hero.sprite.originY, 0.48, 0.28,
      );
      sfx.comboSwing(3, "wind");
      for (let k = 0; k < 2; k += 1) {
        const lx = Phaser.Math.Linear(minX + 150, maxX - 150, Math.random());
        const ly = cy - 60 + Math.random() * 90;
        const ang = (Math.random() - 0.5) * 1.6;
        const frozenSlash = addImg(scene, lx, ly, hasTex(scene, "fx_plasma_beam_core") ? "fx_plasma_beam_core" : "beam")
          .setTint(k === 0 ? 0xffffff : pal.main)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setRotation(ang)
          .setDisplaySize(320, 8)
          .setAlpha(0.95)
          .setDepth(DEPTH.fx + 5);
        slashLines.push({ line: frozenSlash, x: lx, y: ly, ang });
        scene.fx.slash(lx, ly, hero.facing, pal, { scale: 1.22, tilt: ang * 0.25, duration: 220, thin: true });
      }
      scene.areaHit(hero, midX, GROUND_Y - 180, 9999, { ...base, damage: skill.damage * 0.08, knock: 20, launch: 120 }, true);
    });
  }

  scene.time.delayedCall(sweeps * stepMs + 220, () => {
    if (hero.dead) {
      slashLines.forEach((s) => s.line.destroy());
      return;
    }
    scene.fx.impactFrame(pal.light, 60);
    spell(scene, hero, { phase: "finale", kind: skill.kind, x: midX, y: cy - 20, radius: 258, duration: 820, ultimate: true });
    scene.fx.heavyImpact(midX, cy, pal, 1.55);
    scene.fx.screenShatter(midX, cy, pal, 30, 360);
    scene.fx.zoomPunch(0.09, 340);
    sfx.ultimateFinisher("wind");
    for (const sl of slashLines) {
      scene.tweens.add({ targets: sl.line, displayHeight: 28, alpha: 0, duration: 240, ease: "Cubic.easeOut", onComplete: () => sl.line.destroy() });
      scene.fx.explosion(sl.x, sl.y, pal, 95, false);
    }
    scene.fx.playAnim(midX, GROUND_Y + 6, fxSeq("fx_wind_tornado", 8), { originY: 1, scale: 1.25, endScale: 1.55, duration: 480 });
    scene.areaHit(hero, midX, GROUND_Y - 180, 9999, { ...base, damage: skill.damage * 0.65, knock: 440, launch: 420 }, true);
    hero.endSweep();
  });
};

// -------------------- OBSIDIAN WARDEN (EARTH) --------------------

const castAegisWall = (scene: GameScene, hero: Hero, skill: AegisWallSkill, pal: Palette, dir: number, base: Hit) => {
  sfx.skillCast("earth", "skill1");
  const cx = hero.x + dir * skill.offset;
  spell(scene, hero, { phase: "release", kind: skill.kind, x: cx, y: GROUND_Y - 4, radius: skill.radius, duration: 515 });
  hero.guardTimer = Math.max(hero.guardTimer, skill.guardTime);
  const reflectBox = new Phaser.Geom.Rectangle(cx - 125, GROUND_Y - 210, 250, 215);
  scene.projectileSys.deflectAt(reflectBox, hero);

  // Sustained deflection window while wall is up
  const defTimer = scene.time.addEvent({
    delay: 60,
    repeat: 5,
    callback: () => {
      if (!hero.dead) scene.projectileSys.deflectAt(reflectBox, hero);
    },
  });

  [-68, -28, 12, 52].forEach((off, idx) => {
    scene.fx.playAnim(cx + off, GROUND_Y + 6, fxSeq("fx_earth_spire", 8), {
      originY: 1,
      blendMode: Phaser.BlendModes.NORMAL,
      tint: hero.skinId !== "default" ? pal.main : undefined,
      scale: idx === 1 || idx === 2 ? 0.92 : 0.74,
      endScale: idx === 1 || idx === 2 ? 1.06 : 0.86,
      duration: 520,
    });
  });
  scene.fx.dust(cx, dir, 1.4);
  scene.fx.shake(0.012, 160);

  // Wall shatters outward at 0.36s launching foes & hurling molten debris!
  scene.time.delayedCall(360, () => {
    defTimer.remove();
    if (hero.dead) return;
    spell(scene, hero, { phase: "impact", kind: skill.kind, x: cx, y: GROUND_Y - 20, radius: skill.radius * 1.05 });
    scene.fx.heavyImpact(cx, GROUND_Y - 52, pal, 1.3);
    scene.fx.screenShatter(cx, GROUND_Y - 60, pal, 18, 220);
    scene.fx.smoke(cx, GROUND_Y - 24, 7, 80, 0x261d17, 75);
    scene.fx.zoomPunch(0.045, 220);
    sfx.elementImpact("earth", true);
    scene.areaHit(hero, cx, GROUND_Y - 70, skill.radius, { ...base, knock: skill.knock ?? 380, launch: skill.launch ?? 480, postureMult: 2.5, heavy: true });
  });
};

const castFissureSpires = (scene: GameScene, hero: Hero, skill: FissureSpiresSkill, pal: Palette, dir: number, base: Hit, aimedX?: number) => {
  sfx.skillCast("earth", "skill2");
  const [minX, maxX] = scene.arenaBounds();
  scene.fx.groundCrack(hero.x + dir * 40, 1.25, pal.main, 950);

  for (let i = 0; i < skill.count; i += 1) {
    scene.time.delayedCall(i * 70, () => {
      if (hero.dead) return;
      const sx = Phaser.Math.Clamp((aimedX ?? hero.x) + dir * (95 + i * skill.spacing), minX + 55, maxX - 55);
      const sc = 0.76 + i * 0.08;
      spell(scene, hero, { phase: i === 0 ? "release" : "impact", kind: skill.kind, x: sx, y: GROUND_Y - 4, radius: skill.radius * sc, duration: 560 });
      scene.fx.playAnim(sx, GROUND_Y + 6, fxSeq("fx_earth_spire", 8), {
        originY: 1,
        blendMode: Phaser.BlendModes.NORMAL,
        tint: hero.skinId !== "default" ? pal.main : undefined,
        scale: sc,
        endScale: sc * 1.16,
        duration: 540,
      });
      scene.fx.groundScorch(sx, pal.main, 0.95, 950);
      scene.fx.shards(sx, GROUND_Y - 40, pal, 10, 560);
      if (i === skill.count - 1) scene.fx.heavyImpact(sx, GROUND_Y - 45, pal, 1.25);
      scene.fx.shake(0.011, 130);
      sfx.elementImpact("earth", i === skill.count - 1);
      scene.areaHit(hero, sx, GROUND_Y - 75, skill.radius, {
        ...base,
        damage: skill.damage * (0.45 + (i === skill.count - 1 ? 0.25 : 0)),
        knock: skill.knock ?? 260,
        launch: skill.launch ?? 520,
        postureMult: 2.2,
        heavy: true,
      });
    });
  }
};

const castWorldbreaker = (scene: GameScene, hero: Hero, skill: WorldbreakerSkill, pal: Palette, dir: number, base: Hit) => {
  const cy = hero.y - 80;
  const [minX, maxX] = scene.arenaBounds();
  const midX = (minX + maxX) / 2;
  sfx.skillCast("earth", "ultimate");
  scene.fx.castSigil(hero.x, cy, pal, 2.0, 760, true);
  scene.fx.rimGlow(pal.main, 1250, 0.44);
  scene.fx.speedLines(pal.main, 760, 28);
  hero.superArmor = Math.max(hero.superArmor, 1.1);
  hero.vy = -560;
  hero.vx = dir * 160;

  scene.time.delayedCall(260, () => {
    if (hero.dead) return;
    hero.vy = 980;
    spell(scene, hero, { phase: "release", kind: skill.kind, x: hero.cx, y: GROUND_Y - 5, radius: 162, duration: 610, ultimate: true });
    scene.fx.shake(0.026, 560);
    scene.fx.zoomPunch(0.09, 440);
    for (let i = 0; i < 6; i += 1) {
      const offset = i * 145;
      scene.time.delayedCall(i * 64, () => {
        for (const side of i === 0 ? [0] : [-1, 1]) {
          const px = Phaser.Math.Clamp(hero.x + side * offset, minX + 60, maxX - 60);
          if (i > 0 && i % 2 === 1) {
            spell(scene, hero, { phase: "impact", kind: skill.kind, x: px, y: GROUND_Y - 2, radius: 115, duration: 510, ultimate: true });
          }
          scene.fx.playAnim(px, GROUND_Y + 6, fxSeq("fx_earth_spire", 8), {
            originY: 1,
            blendMode: Phaser.BlendModes.NORMAL,
            tint: hero.skinId !== "default" ? pal.main : undefined,
            scale: i === 0 ? 1.12 : 0.9,
            endScale: i === 0 ? 1.3 : 1.06,
            duration: 660,
          });
          scene.fx.groundScorch(px, pal.main, 1.25, 1300);
          scene.fx.pillar(px, 0xffaa33, 1.35, 1.05, 440);
          scene.fx.explosion(px, GROUND_Y - 40, pal, 118, true);
        }
        sfx.elementImpact("earth", true);
      });
    }
    scene.fx.smoke(hero.x + dir * 70, GROUND_Y - 30, 10, 95, 0x241d18, 95);
    scene.areaHit(hero, midX, cy, skill.radius, { ...base, damage: skill.damage * 0.65, knock: 520, launch: skill.launch, postureMult: 2.8 }, true);

    scene.time.delayedCall(420, () => {
      if (hero.dead) return;
      spell(scene, hero, { phase: "finale", kind: skill.kind, x: hero.cx + dir * 85, y: GROUND_Y - 8, radius: 222, ultimate: true });
      scene.fx.impactFrame(pal.light, 60);
      scene.fx.heavyImpact(hero.cx + dir * 90, GROUND_Y - 60, pal, 1.75);
      scene.fx.screenShatter(hero.cx + dir * 90, GROUND_Y - 70, pal, 28, 340);
      scene.fx.groundScorch(hero.x + dir * 90, pal.main, 1.65, 1500);
      scene.fx.shake(0.03, 440);
      scene.fx.zoomPunch(0.095, 360);
      sfx.ultimateFinisher("earth");
      scene.areaHit(hero, midX, cy, skill.radius, { ...base, damage: skill.damage * 0.55, knock: 640, launch: 560, postureMult: 3.0 }, true);
    });
  });
};

// -------------------- CRYO ARCHON (CRYO) --------------------

const castFanVolley = (scene: GameScene, hero: Hero, skill: FanVolleySkill, pal: Palette, dir: number, base: Hit, aim?: SkillAim) => {
  sfx.skillCast("cryo", "skill1");
  const mx = hero.x + dir * 70;
  const my = hero.y - 88;
  spell(scene, hero, { phase: "release", kind: skill.kind, x: mx, y: my, radius: 108, duration: 350 });
  scene.fx.castSigil(hero.x, my, pal, 0.9, 320, false);
  scene.fx.ring(mx, my, pal.light, 95, 220);
  scene.fx.shards(mx, my, pal, 14, 520);
  hero.vx -= dir * 130;

  const half = (skill.count - 1) / 2;
  for (let i = 0; i < skill.count; i += 1) {
    const deg = (i - half) * skill.spreadDeg;
    const rad = Phaser.Math.DegToRad(deg) * dir + (aim?.pitch ?? 0);
    scene.spawnProjectile({
      owner: hero,
      x: mx,
      y: my + (i - half) * 10,
      ...flightVector(skill.speed, dir, rad),
      size: skill.size,
      color: skill.color,
      pierce: skill.pierce,
      style: "cryo",
      explodeRadius: skill.explodeRadius,
      hit: { ...base, knock: skill.knock ?? 170, shatterBonus: true },
    });
  }
};

const castPermafrost = (scene: GameScene, hero: Hero, skill: PermafrostSkill, pal: Palette, dir: number, base: Hit, aim?: SkillAim) => {
  const targets = scene.targetsFor(hero).filter((t) => !t.dead);
  const [minX, maxX] = scene.arenaBounds();
  const totalMs = skill.count * skill.interval * 1000;
  const landedCoords: number[] = [];
  const aimedX = aim && strikeAimX(scene, hero, dir, aim);
  sfx.skillCast("cryo", "ultimate");
  spell(scene, hero, { phase: "release", kind: skill.kind, x: hero.cx, y: GROUND_Y - 64, radius: 155, duration: 560, ultimate: true });
  scene.fx.castSigil(hero.x, hero.y - 80, pal, 1.9, 700, true);
  scene.fx.rimGlow(0x7dd3fc, totalMs + 600, 0.45);

  for (let i = 0; i < skill.count; i += 1) {
    scene.time.delayedCall(i * skill.interval * 1000, () => {
      const alive = targets.filter((t) => !t.dead);
      const x = aimedX ?? (alive.length ? alive[i % alive.length].x + Phaser.Math.Between(-30, 30) : Phaser.Math.Between(minX + 120, maxX - 120));
      const iceKeys = fxSeq("fx_ice_monolith", 8);
      const ice = addImg(scene, x, -120, hasTex(scene, iceKeys[0]) ? iceKeys[0] : "shard")
        .setOrigin(0.5, 1)
        .setRotation(Math.PI)
        .setScale(0.84)
        .setDepth(DEPTH.fx + 4);
      scene.tweens.add({
        targets: ice,
        y: GROUND_Y + 6,
        rotation: Math.PI,
        duration: 165,
        ease: "Cubic.easeIn",
        onComplete: () => {
          landedCoords.push(x);
          spell(scene, hero, { phase: "impact", kind: skill.kind, x, y: GROUND_Y - 37, radius: skill.radius, duration: 520, ultimate: true });
          sfx.elementImpact("cryo", true);
          ice.setOrigin(0.5, 1).setRotation(0);
          const tint = hero.skinId !== "default" ? pal.main : undefined;
          if (tint !== undefined) ice.setTint(tint);
          scene.fx.playAnim(x, GROUND_Y + 6, iceKeys, { originY: 1, blendMode: Phaser.BlendModes.NORMAL, scale: 0.9, endScale: 1.04, duration: 560, tint });
          scene.fx.playAnim(x, GROUND_Y - 10, fxSeq("fx_cryo_blizzard", 8), { scale: 0.94, scaleY: 0.36, duration: 420, tint });
          scene.fx.groundScorch(x, pal.light, 0.92, 1050);
          scene.fx.impactBurst(x, GROUND_Y - 35, pal, 0.95);
          scene.fx.shards(x, GROUND_Y - 30, pal, 24, 1020);
          scene.fx.shake(0.012, 130);
          scene.areaHit(hero, x, GROUND_Y - 80, skill.radius, { ...base, damage: skill.damage * 0.72, knock: 110, stun: 2.0, shatterBonus: true });
          scene.tweens.add({ targets: ice, alpha: 0, delay: 240, duration: 160, onComplete: () => ice.destroy() });
        },
      });
    });
  }

  // Simultaneous Absolute-Zero Shatter Detonation across every landed monolith!
  scene.time.delayedCall(totalMs + 220, () => {
    if (hero.dead) return;
    const alive = scene.targetsFor(hero).filter((t) => !t.dead);
    const center = aimedX ?? (alive.length ? alive[0].x : Phaser.Math.Clamp(hero.x + dir * 220, minX + 160, maxX - 160));
    spell(scene, hero, { phase: "finale", kind: skill.kind, x: center, y: GROUND_Y - 57, radius: 225, ultimate: true });
    scene.fx.speedLines(pal.light, 520, 28);
    scene.fx.impactFrame(0xe0faff, 60);
    scene.fx.heavyImpact(center, GROUND_Y - 75, pal, 1.65);
    scene.fx.screenShatter(center, GROUND_Y - 75, pal, 32, 360);
    for (const lx of landedCoords) {
      scene.fx.shards(lx, GROUND_Y - 60, pal, 18, 920);
      scene.fx.ring(lx, GROUND_Y - 40, 0xffffff, 150, 260);
    }
    scene.fx.zoomPunch(0.09, 340);
    scene.fx.shake(0.024, 340);
    sfx.ultimateFinisher("cryo");
    scene.areaHit(hero, (minX + maxX) / 2, GROUND_Y - 120, 9999, { ...base, damage: skill.damage * 0.95, knock: 320, launch: 340, stun: 2.0, shatterBonus: true }, true);
  });
};

// -------------------- VOID REAPER (VOID) --------------------

const castGravityWell = (scene: GameScene, hero: Hero, skill: GravityWellSkill, pal: Palette, dir: number, base: Hit, aim?: SkillAim) => {
  sfx.skillCast("void", "skill1");
  const mx = hero.x + dir * 74;
  const my = hero.y - 86;
  const tint = hero.skinId !== "default" ? pal.main : undefined;
  spell(scene, hero, { phase: "release", kind: skill.kind, x: mx, y: my, radius: 103, duration: 420 });
  scene.fx.castSigil(hero.x, my, pal, 0.95, 340, false);
  scene.fx.playAnim(mx, my, fxSeq("fx_void_rift", 8), { scale: 0.72, endScale: 0.96, duration: 240, depth: DEPTH.fx + 4, tint });
  hero.vx -= dir * 130;
  scene.spawnProjectile({
    owner: hero,
    x: mx,
    y: my,
    ...flightVector(skill.speed, dir, aim?.pitch),
    size: skill.size,
    color: skill.color,
    pierce: 99,
    style: "void",
    behavior: "gravity_well",
    pullRadius: skill.pullRadius,
    explodeRadius: skill.explodeRadius,
    life: skill.duration,
    hit: { ...base, knock: 0, heavy: true },
  });
};

const castShadowStep = (scene: GameScene, hero: Hero, skill: ShadowStepSkill, pal: Palette, dir: number, base: Hit, aim?: SkillAim) => {
  sfx.skillCast("void", "skill2");
  const originX = hero.x;
  const tint = hero.skinId !== "default" ? pal.main : undefined;
  const plan = planShadowStep(scene, hero, skill, dir, aim);

  scene.fx.playAnim(originX, hero.cy, fxSeq("fx_void_rift", 8), { scale: 0.7, endScale: 0.94, duration: 240, tint });
  scene.fx.smoke(originX, hero.cy, 6, 40, tint === undefined ? 0x1b0b28 : pal.dark, 45);

  hero.x = plan.landing;
  hero.facing = plan.facing;
  hero.invuln = Math.max(hero.invuln, 0.28);

  const cx = plan.impactX;
  const cy = hero.y - 80;
  spell(scene, hero, { phase: "release", kind: skill.kind, x: originX, y: cy, endX: hero.x, radius: 78, duration: 310 });
  spell(scene, hero, { phase: "impact", kind: skill.kind, x: cx, y: cy, radius: skill.radius });
  scene.fx.energyChargeRing(cx, cy, pal, 200);
  for (const rot of [-0.44, 0.44]) {
    scene.fx.playAnim(cx, cy, fxSeq("fx_void_rift", 8), { scale: 0.96, endScale: 1.28, rotation: rot, duration: 400, depth: DEPTH.fx + 4, tint });
  }
  scene.fx.playAnim(cx, cy, fxSeq("fx_void_orb", 8), { scale: 0.74, endScale: 1.02, blendMode: Phaser.BlendModes.NORMAL, duration: 380, depth: DEPTH.fx + 3, tint });
  scene.fx.slash(cx - hero.facing * 8, cy - 8, hero.facing, pal, { scale: 1.65, tilt: -0.36, sweep: 0.9, duration: 300, cross: true });
  scene.fx.heavyImpact(cx, cy, pal, 1.25);

  for (let w = 0; w < 3; w += 1) {
    const wisp = scene.add.image(cx + (w - 1) * 28, cy - 18 + (w % 2) * 26, "core").setTint(w === 1 ? 0xffffff : pal.light).setBlendMode(Phaser.BlendModes.ADD).setScale(0.55).setDepth(DEPTH.fx + 6);
    scene.tweens.add({ targets: wisp, x: hero.x, y: hero.cy, scale: 0.18, duration: 280 + w * 55, ease: "Cubic.easeIn", onComplete: () => wisp.destroy() });
  }
  sfx.elementImpact("void", true);
  scene.areaHit(hero, cx, cy, skill.radius, { ...base, pull: 120, knock: 0, launch: skill.launch ?? 340, lifesteal: skill.heal, heavy: true });
};

const castEclipse = (scene: GameScene, hero: Hero, skill: EclipseSkill, pal: Palette, dir: number, base: Hit, finisher?: AerialFinisherCast) => {
  const [minX, maxX] = scene.arenaBounds();
  const midArenaX = (minX + maxX) / 2;
  const step = 0.125;
  const totalSweepMs = skill.hits * step * 1000;
  const skinId = hero.skinId;
  const bloodmoon = skinUltimateFor("void", skinId) === "bloodmoon";
  const tint = skinId !== "default" ? pal.main : undefined;
  hero.enterSweep(skill.hits * step + 0.3);
  sfx.skillCast("void", "ultimate");
  spell(scene, hero, { phase: "release", kind: skill.kind, x: midArenaX, y: GROUND_Y - 235, radius: bloodmoon ? 220 : 192, duration: 970, ultimate: true, skinId });
  if (!bloodmoon) scene.fx.castSigil(midArenaX, hero.y - 80, pal, 2.0, 780, true);
  scene.fx.rimGlow(pal.main, totalSweepMs + 400, bloodmoon ? 0.35 : 0.45);
  scene.fx.speedLines(pal.main, totalSweepMs + 280, bloodmoon ? 20 : 30);

  let eclipseSun = bloodmoon ? undefined : spawnVoidVortexImage(scene, midArenaX, GROUND_Y - 235, 360, DEPTH.fx + 3);
  if (!bloodmoon && !eclipseSun && hasTex(scene, "fx_void_orb_1")) {
    eclipseSun = addImg(scene, midArenaX, GROUND_Y - 235, "fx_void_orb_1").setDisplaySize(300, 300).setDepth(DEPTH.fx + 3);
  }
  if (eclipseSun) {
    if (tint !== undefined) eclipseSun.setTint(tint);
    const startSc = eclipseSun.scaleX;
    eclipseSun.setScale(startSc * 0.42);
    scene.tweens.add({ targets: eclipseSun, scale: startSc * 1.24, duration: 260, ease: "Back.easeOut" });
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
        scene.fx.afterimage(hero.sprite, k % 2 ? pal.main : pal.light, 0.42, 300);
      }
      const y = hero.y - 80;
      const midX = (fromX + toX) / 2;
      spell(scene, hero, { phase: "impact", kind: skill.kind, x: fromX, y, endX: toX, radius: 92, duration: 285, ultimate: true, skinId });

      if (!bloodmoon) {
        scene.fx.playAnim(midX + ((i % 3) - 1) * 145, y, fxSeq("fx_void_rift", 8), { scale: 0.84, endScale: 1.06, rotation: (i % 2 ? 1 : -1) * 0.3, alpha: 0.92, duration: 320, depth: DEPTH.fx + 4, tint });
        if (i % 2 === 0) {
          scene.fx.playAnim(midX, GROUND_Y - 70, fxSeq("fx_void_orb", 8), { scale: 0.76, endScale: 1.0, blendMode: Phaser.BlendModes.NORMAL, alpha: 0.94, duration: 340, tint });
        }
      }
      sfx.comboSwing(3, "void");
      sfx.elementImpact("void", false);
      for (const t of scene.targetsFor(hero)) {
        if (t.dead) continue;
        if (t !== finisher?.counter?.target) t.x += (midArenaX - t.x) * 0.22;
        scene.fx.slash(t.cx, t.cy, hero.facing, pal, { scale: 1.4, tilt: i % 2 ? 0.28 : -0.28, sweep: 0.82, duration: 200, cross: i % 2 === 1 });
      }
      scene.areaHit(hero, midArenaX, GROUND_Y - 200, 9999, {
        ...base, damage: skill.damage * 0.14, knock: 0, pull: 160, campaignPrelude: finisher?.counter,
      }, true);
    });
  }

  const finalBeat = totalSweepMs + 110;
  if (finisher) {
    return scheduleAerialFinisher(scene, hero, finisher, { ...base, lifesteal: skill.heal }, finalBeat, () => {
      if (hero.state === "sweep") hero.endSweep();
    });
  }
  scene.time.delayedCall(finalBeat, () => {
    if (hero.dead) {
      eclipseSun?.destroy();
      return;
    }
    const cy = hero.y - 80;
    spell(scene, hero, { phase: "finale", kind: skill.kind, x: midArenaX, y: cy - 34, radius: bloodmoon ? 276 : 245, duration: 980, ultimate: true, skinId });
    scene.fx.impactFrame(pal.light, 60);
    scene.fx.heavyImpact(midArenaX, cy, pal, 1.7);
    if (eclipseSun) {
      const es = eclipseSun;
      scene.tweens.add({ targets: es, scale: es.scaleX * 1.55, alpha: 0, duration: 340, ease: "Cubic.easeOut", onComplete: () => es.destroy() });
    }
    if (!bloodmoon) {
      for (const rot of [-0.45, 0.45]) {
        scene.fx.playAnim(midArenaX, cy, fxSeq("fx_void_rift", 8), { scale: 1.4, endScale: 1.75, rotation: rot, duration: 440, depth: DEPTH.fx + 5, tint });
      }
      scene.fx.slash(midArenaX, cy - 20, hero.facing, pal, { scale: 1.98, tilt: -0.32, sweep: 0.92, duration: 320, cross: true });
    }
    scene.fx.screenShatter(midArenaX, cy, pal, bloodmoon ? 18 : 32, 360);
    scene.fx.speedLines(pal.light, 500, 26);
    scene.fx.zoomPunch(0.09, 340);
    sfx.ultimateFinisher("void");
    scene.areaHit(hero, midArenaX, GROUND_Y - 200, 9999, { ...base, damage: skill.damage * 0.65, knock: 420, launch: 360, lifesteal: skill.heal }, true);
    hero.endSweep();
    scene.fx.ring(hero.x, hero.y - 70, pal.main, 210, 420);
  });
};

// -------------------- SHARED GENERIC FALLBACK HANDLERS --------------------

const castLocalBurst = (scene: GameScene, hero: Hero, skill: BurstSkill, pal: Palette, dir: number, base: Hit) => {
  const cx = hero.x + dir * skill.offset;
  const cy = hero.y - 75;
  spell(scene, hero, { phase: "release", kind: skill.kind, x: cx, y: cy, radius: skill.radius });
  scene.fx.castSigil(hero.x, cy, pal, 1.15, 420, true);
  scene.fx.heavyImpact(cx, cy, pal, 1.15);
  scene.fx.shake(0.015, 220);
  sfx.elementImpact(hero.def.element, true);
  scene.areaHit(hero, cx, cy, skill.radius, { ...base, knock: skill.knock ?? 260, launch: skill.launch });
};

const castField = (scene: GameScene, hero: Hero, skill: FieldSkill, pal: Palette, dir: number, base: Hit) => {
  const fxX = hero.x + dir * skill.offset;
  const isVolt = hero.def.element === "volt";
  const isCryo = hero.def.element === "cryo";
  sfx.skillCast(hero.def.element, "skill2");
  scene.fx.castSigil(fxX, GROUND_Y - 70, pal, 1.35, 460, true);
  scene.fx.groundScorch(fxX, pal.main, 1.05, 900);
  scene.spawnField({
    owner: hero,
    offset: skill.offset,
    x: fxX,
    y: GROUND_Y - 70,
    radius: skill.radius,
    duration: skill.duration,
    tick: skill.tick,
    color: skill.color,
    style: isVolt ? "cage" : isCryo ? "blizzard" : "spiral",
    energyAura: isVolt,
    freezeEvery: isCryo ? 3 : undefined,
    hit: { ...base, knock: 40, shatterBonus: isCryo },
  });
};

const castStrikes = (scene: GameScene, hero: Hero, skill: StrikesSkill, pal: Palette, dir: number, base: Hit, finisher?: AerialFinisherCast, aim?: SkillAim) => {
  const targets = scene.targetsFor(hero).filter((t) => !t.dead);
  const [minX, maxX] = scene.arenaBounds();
  const totalMs = skill.count * skill.interval * 1000;
  const aimedX = aim && strikeAimX(scene, hero, dir, aim);
  const skinId = hero.skinId;
  const tideforge = skill.meteor && skinUltimateFor(hero.def.element, skinId) === "tideforge";
  sfx.skillCast(hero.def.element, "ultimate");
  spell(scene, hero, { phase: "release", kind: skill.kind, x: hero.cx, y: hero.cy, radius: tideforge ? 178 : 151, duration: 550, ultimate: true, skinId });
  if (!tideforge) scene.fx.castSigil(hero.x, hero.y - 80, pal, 1.9, 680, true);
  scene.fx.rimGlow(hero.def.element === "cryo" ? 0x7dd3fc : pal.main, totalMs + 500, 0.44);

  if (skill.meteor) {
    scene.fx.embers((minX + maxX) / 2, 160, pal, 44, 440);
  }

  for (let i = 0; i < skill.count; i += 1) {
    scene.time.delayedCall(i * skill.interval * 1000, () => {
      const alive = targets.filter((t) => !t.dead);
      const x = aimedX ?? (alive.length ? alive[i % alive.length].x + Phaser.Math.Between(-35, 35) : Phaser.Math.Between(minX + 120, maxX - 120));
      if (skill.meteor) {
        scene.spawnMeteor(hero, x, skill.radius, { ...base, knock: 300, launch: 500, campaignPrelude: finisher?.counter });
        return;
      }
      sfx.elementImpact("volt", false);
      const top = scene.cameras.main.worldView.y - 20;
      spell(scene, hero, { phase: "impact", kind: skill.kind, x, y: GROUND_Y - 14, endX: x - 35, endY: top, radius: 120, duration: 405, ultimate: true });
      scene.fx.slash(x, GROUND_Y - 72, i % 2 === 0 ? 1 : -1, pal, { scale: 1.18, tilt: -0.32, sweep: 0.78, duration: 200, cross: true });
      scene.fx.playAnim(x, GROUND_Y + 8, fxSeq("fx_volt_bolt", 8), { originY: 1, scale: 0.98, endScale: 1.16, duration: 360 });
      scene.fx.playAnim(x, GROUND_Y - 30, fxSeq("fx_boom_energy", 8), { scale: 0.72, endScale: 0.94, tint: pal.main, duration: 320 });
      scene.fx.groundScorch(x, pal.main, 0.9, 900);
      scene.fx.flashCore(x, GROUND_Y - 30, 1.45, 160);
      scene.fx.ring(x, GROUND_Y - 4, pal.light, skill.radius * 1.35, 380, 0.24);
      scene.fx.sparks(x, GROUND_Y - 20, pal.main, 1, 10, 860, 180);
      scene.fx.shake(0.01, 120);
      scene.areaHit(hero, x, GROUND_Y - 80, skill.radius, { ...base, knock: 120, stun: 1.2 });
    });
  }

  if (skill.meteor) {
    if (finisher) return scheduleAerialFinisher(scene, hero, finisher, base, totalMs + 160);
    scene.time.delayedCall(totalMs + 160, () => {
      if (hero.dead) return;
      const alive = scene.targetsFor(hero).filter((t) => !t.dead);
      const fxX = aimedX ?? (alive.length ? alive[0].x : Phaser.Math.Clamp(hero.x + dir * 240, minX + 160, maxX - 160));
      scene.fx.speedLines(pal.main, 560, 26);
      scene.spawnMeteor(hero, fxX, Math.round(skill.radius * 1.48), { ...base, damage: skill.damage * 1.5, knock: 540, launch: 660 });
      scene.time.delayedCall(450, () => {
        if (hero.dead) return;
        spell(scene, hero, { phase: "finale", kind: skill.kind, x: fxX, y: GROUND_Y - 30, radius: tideforge ? 255 : 228, duration: 920, ultimate: true, skinId });
        scene.fx.impactFrame(pal.light, 60);
        scene.fx.heavyImpact(fxX, GROUND_Y - 60, pal, 1.6);
        scene.fx.screenShatter(fxX, GROUND_Y - 60, pal, 24, 300);
        scene.fx.zoomPunch(0.09, 340);
        scene.fx.shake(0.028, 380);
        sfx.ultimateFinisher("fire");
      });
    });
  } else {
    scene.time.delayedCall(totalMs + 140, () => {
      if (hero.dead) return;
      const alive = scene.targetsFor(hero).filter((t) => !t.dead);
      const center = aimedX ?? (alive.length ? alive[0].x : Phaser.Math.Clamp(hero.x + dir * 220, minX + 160, maxX - 160));
      const top = scene.cameras.main.worldView.y - 20;
      spell(scene, hero, { phase: "finale", kind: skill.kind, x: center, y: GROUND_Y - 20, endX: center + 45, endY: top, radius: 219, ultimate: true });
      scene.fx.speedLines(pal.main, 480, 28);
      scene.fx.castSigil(center, GROUND_Y - 75, pal, 1.65, 480, false);
      scene.fx.lightning(center - 40, top, center, GROUND_Y - 4, pal.main, 2.3, 4, 340);
      scene.fx.lightning(center + 40, top, center, GROUND_Y - 4, 0xffffff, 1.6, 3, 300);
      for (const t of alive.slice(0, 4)) {
        scene.fx.lightning(center, GROUND_Y - 85, t.cx, t.cy, pal.light, 1.5, 2, 260);
      }
      scene.fx.impactFrame(0xffffff, 60);
      scene.fx.heavyImpact(center, GROUND_Y - 75, pal, 1.65);
      scene.fx.screenShatter(center, GROUND_Y - 75, pal, 20, 280);
      scene.fx.zoomPunch(0.09, 340);
      scene.fx.shake(0.024, 340);
      sfx.ultimateFinisher("volt");
      scene.areaHit(hero, center, GROUND_Y - 80, skill.radius * 2.0, { ...base, damage: skill.damage * 0.85, knock: 340, stun: 1.6 });
    });
  }
};

const castSweep = (scene: GameScene, hero: Hero, skill: SweepSkill, pal: Palette, dir: number, base: Hit) => {
  castEclipse(scene, hero, { ...skill, kind: "eclipse", heal: 12 }, pal, dir, base);
};

export const castSkill = (
  scene: GameScene, hero: Hero, slot: SkillSlot, skill: SkillDef, finisher?: AerialFinisherCast, aim?: SkillAim, laneCounterToken?: number,
  weakPointStrike?: WeakPointStrike,
) => {
  const pal = hero.activePal;
  const dir = aim?.direction ?? hero.facing;
  const directed = aimedSkillSpec(skill, aim);
  const col = hero.skinId !== "default" ? pal.main : skill.color;
  const activeSkill = col === skill.color ? directed : { ...directed, color: col };
  const flow = slot === "skill1" || slot === "skill2" ? scene.combatSys.flow.action(slot === "skill1" ? "K" : "L") : undefined;
  if (finisher && weakPointStrike) finisher = { ...finisher, weakPointStrike };
  const base: Hit = {
    damage: activeSkill.damage, dir, color: col, status: activeSkill.status, source: hero, heavy: slot !== "skill1", flow, laneCounterToken,
    weakPointStrike: finisher ? undefined : weakPointStrike,
  };

  // A predicted interrupt opening goes straight to the signature pose instead of playing the full ultimate prelude.
  if (finisher?.counter?.signature !== undefined) return scheduleAerialFinisher(scene, hero, finisher, base, 0);

  switch (activeSkill.kind) {
    case "projectile":
      return castProjectile(scene, hero, activeSkill, pal, dir, base, aim);
    case "burst":
      return castLocalBurst(scene, hero, activeSkill, pal, dir, base);
    case "field":
      return castField(scene, hero, activeSkill, pal, dir, base);
    case "strikes":
      return castStrikes(scene, hero, activeSkill, pal, dir, base, finisher, aim);
    case "sweep":
      return castSweep(scene, hero, activeSkill, pal, dir, base);
    case "railbeam":
      return castRailbeam(scene, hero, activeSkill, pal, dir, base);
    case "rising":
      return castRising(scene, hero, activeSkill, pal, dir, base);
    case "orbital_railgun":
      return castOrbitalRailgun(scene, hero, activeSkill, pal, dir, base, finisher);
    case "charge":
      return castCharge(scene, hero, activeSkill, pal, dir, base);
    case "eruption_wave":
      return castEruptionWave(scene, hero, activeSkill, pal, dir, base, aim ? hero.x : undefined);
    case "blink_strike":
      return castBlinkStrike(scene, hero, activeSkill, pal, dir, base);
    case "boomerang":
      return castBoomerang(scene, hero, activeSkill, pal, dir, base);
    case "moving_cyclone":
      return castMovingCyclone(scene, hero, activeSkill, pal, dir, base);
    case "phantom_cuts":
      return castPhantomCuts(scene, hero, activeSkill, pal, dir, base);
    case "aegis_wall":
      return castAegisWall(scene, hero, activeSkill, pal, dir, base);
    case "fissure_spires":
      return castFissureSpires(scene, hero, activeSkill, pal, dir, base, aim ? hero.x : undefined);
    case "worldbreaker":
      return castWorldbreaker(scene, hero, activeSkill, pal, dir, base);
    case "fan_volley":
      return castFanVolley(scene, hero, activeSkill, pal, dir, base, aim);
    case "permafrost":
      return castPermafrost(scene, hero, activeSkill, pal, dir, base, aim);
    case "gravity_well":
      return castGravityWell(scene, hero, activeSkill, pal, dir, base, aim);
    case "shadow_step":
      return castShadowStep(scene, hero, activeSkill, pal, dir, base, aim);
    case "eclipse":
      return castEclipse(scene, hero, activeSkill, pal, dir, base, finisher);
  }
};
