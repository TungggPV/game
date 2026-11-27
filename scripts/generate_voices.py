"""Generate 41 high-emotion English character & announcer voice clips.

Uses natural expressive sentence casing, em-dash breath pivots, and dynamic
two-stage prosody (intense dramatic setup -> explosive climax shout) so
neural TTS renders genuine vocal emotion instead of flat acronym monotone.
"""

from __future__ import annotations

import asyncio
from pathlib import Path
import edge_tts

OUT_DIR = Path(__file__).resolve().parent.parent / "public" / "assets" / "audio" / "voice"

# Seg = (phrase, voice, rate, pitch, volume)
Seg = tuple[str, str, str, str, str]

CLIPS: dict[str, list[Seg]] = {
    # 1. Nova Blade — Heroic Plasma Commander (AndrewNeural)
    "select_nova_blade": [
        ("Nova Blade, online...", "en-US-AndrewNeural", "-2%", "-2Hz", "+12%"),
        ("Stand back— I'll carve a path straight through the dark!", "en-US-AndrewNeural", "+13%", "+11Hz", "+42%"),
    ],
    "skill_nova_blade": [
        ("Locked on—", "en-US-AndrewNeural", "+16%", "+8Hz", "+22%"),
        ("Plasma Slash!", "en-US-AndrewNeural", "+19%", "+16Hz", "+48%"),
    ],
    "ult_nova_blade": [
        ("Reactor limiters... disengaged!", "en-US-AndrewNeural", "-6%", "-4Hz", "+18%"),
        ("Take everything I have— Nova Overdrive!", "en-US-AndrewNeural", "+15%", "+18Hz", "+50%"),
    ],
    "kiai_nova_blade": [
        ("Hah! Break through!", "en-US-AndrewNeural", "+22%", "+16Hz", "+48%"),
    ],

    # 2. Crimson Flare — Fierce Hot-Blooded Pyro Brawler (GuyNeural)
    "select_crimson_flare": [
        ("Heh, my gauntlets are already burning up...", "en-US-GuyNeural", "+2%", "-3Hz", "+15%"),
        ("Come on! Let's turn this whole battlefield to ash!", "en-US-GuyNeural", "+15%", "+13Hz", "+46%"),
    ],
    "skill_crimson_flare": [
        ("Burn, baby!", "en-US-GuyNeural", "+16%", "+10Hz", "+30%"),
        ("Inferno Burst!", "en-US-GuyNeural", "+20%", "+17Hz", "+50%"),
    ],
    "ult_crimson_flare": [
        ("Think you can survive my flames?!", "en-US-GuyNeural", "+8%", "+6Hz", "+25%"),
        ("Roar from the heavens— Crimson Meteor!", "en-US-GuyNeural", "+17%", "+18Hz", "+50%"),
    ],
    "kiai_crimson_flare": [
        ("Graah! Eat flames!", "en-US-GuyNeural", "+22%", "+16Hz", "+50%"),
    ],

    # 3. Volt Sentinel — Reckless Hyper-Speedster (RogerNeural)
    "select_volt_sentinel": [
        ("Volt Sentinel, charged to the max!", "en-US-RogerNeural", "+10%", "+4Hz", "+18%"),
        ("Blink once— and you're already history!", "en-US-RogerNeural", "+18%", "+14Hz", "+42%"),
    ],
    "skill_volt_sentinel": [
        ("Way too slow!", "en-US-RogerNeural", "+20%", "+10Hz", "+28%"),
        ("Thunder Strike!", "en-US-RogerNeural", "+22%", "+18Hz", "+48%"),
    ],
    "ult_volt_sentinel": [
        ("Hear the thunder tear the sky apart?!", "en-US-RogerNeural", "+9%", "+6Hz", "+25%"),
        ("Ten million volts— Storm Breaker!", "en-US-RogerNeural", "+18%", "+18Hz", "+50%"),
    ],
    "kiai_volt_sentinel": [
        ("Zapped ya!", "en-US-RogerNeural", "+24%", "+16Hz", "+46%"),
    ],

    # 4. Emerald Phantom — Razor-Sharp Wind Assassin (AvaNeural)
    "select_emerald_phantom": [
        ("Emerald Phantom... in the shadows.", "en-US-AvaNeural", "-4%", "+0Hz", "+12%"),
        ("Catch the wind— if you dare!", "en-US-AvaNeural", "+14%", "+13Hz", "+38%"),
    ],
    "skill_emerald_phantom": [
        ("Too late!", "en-US-AvaNeural", "+18%", "+11Hz", "+28%"),
        ("Venom Gale!", "en-US-AvaNeural", "+20%", "+17Hz", "+48%"),
    ],
    "ult_emerald_phantom": [
        ("You're already inside my tempest...", "en-US-AvaNeural", "-6%", "-2Hz", "+15%"),
        ("Vanish into the gale— Emerald Mirage!", "en-US-AvaNeural", "+18%", "+18Hz", "+50%"),
    ],
    "kiai_emerald_phantom": [
        ("Hyah! Slice!", "en-US-AvaNeural", "+24%", "+18Hz", "+46%"),
    ],

    # 5. Obsidian Warden — Unbreakable Titan Guardian (ChristopherNeural)
    "select_obsidian_warden": [
        ("Obsidian Warden... standing guard.", "en-US-ChristopherNeural", "-10%", "-18Hz", "+22%"),
        ("Not a single step further— I am the mountain!", "en-US-ChristopherNeural", "+6%", "-8Hz", "+48%"),
    ],
    "skill_obsidian_warden": [
        ("Stand firm!", "en-US-ChristopherNeural", "+8%", "-12Hz", "+35%"),
        ("Earth Shatter!", "en-US-ChristopherNeural", "+12%", "-4Hz", "+50%"),
    ],
    "ult_obsidian_warden": [
        ("Feel the weight of the earth itself...", "en-US-ChristopherNeural", "-10%", "-18Hz", "+24%"),
        ("Kneel and crumble— Tectonic Wrath!", "en-US-ChristopherNeural", "+10%", "-4Hz", "+50%"),
    ],
    "kiai_obsidian_warden": [
        ("Hmph! Crush them!", "en-US-ChristopherNeural", "+14%", "-8Hz", "+50%"),
    ],

    # 6. Cryo Archon — Sovereign Ice Empress (SoniaNeural)
    "select_cryo_archon": [
        ("Cryo Archon... the frost awakens.", "en-GB-SoniaNeural", "-8%", "-4Hz", "+14%"),
        ("Tremble, mortals— winter claims this battlefield!", "en-GB-SoniaNeural", "+8%", "+10Hz", "+42%"),
    ],
    "skill_cryo_archon": [
        ("Freeze where you stand!", "en-GB-SoniaNeural", "+14%", "+10Hz", "+34%"),
        ("Glacial Lance!", "en-GB-SoniaNeural", "+18%", "+16Hz", "+48%"),
    ],
    "ult_cryo_archon": [
        ("Even time itself freezes before my throne...", "en-GB-SoniaNeural", "-8%", "-4Hz", "+18%"),
        ("Shatter into eternity— Eternal Permafrost!", "en-GB-SoniaNeural", "+14%", "+16Hz", "+50%"),
    ],
    "kiai_cryo_archon": [
        ("Hah! Shatter!", "en-GB-SoniaNeural", "+20%", "+15Hz", "+46%"),
    ],

    # 7. Void Reaper — Sinister Abyssal Phantom (RyanNeural)
    "select_void_reaper": [
        ("Void Reaper...hungers.", "en-GB-RyanNeural", "-12%", "-18Hz", "+14%"),
        ("Reality is so fragile— let's rip it wide open!", "en-GB-RyanNeural", "+8%", "-4Hz", "+45%"),
    ],
    "skill_void_reaper": [
        ("No escape!", "en-GB-RyanNeural", "+14%", "-8Hz", "+32%"),
        ("Phantom Rift!", "en-GB-RyanNeural", "+18%", "+0Hz", "+50%"),
    ],
    "ult_void_reaper": [
        ("Stare into the abyss, and despair...", "en-GB-RyanNeural", "-12%", "-20Hz", "+18%"),
        ("Devour the light— Dimension Eclipse!", "en-GB-RyanNeural", "+15%", "-2Hz", "+50%"),
    ],
    "kiai_void_reaper": [
        ("Reap their souls!", "en-GB-RyanNeural", "+18%", "-4Hz", "+48%"),
    ],

    # Legacy generic kiai fallbacks + Matched Hurt Reactions
    "kiai_1": [("Hah! Take this!", "en-US-AndrewNeural", "+22%", "+15Hz", "+45%")],
    "kiai_2": [("Hyah! Too slow!", "en-US-AvaNeural", "+22%", "+18Hz", "+45%")],
    "kiai_3": [("Finish it!", "en-US-GuyNeural", "+20%", "+16Hz", "+50%")],
    "hurt_male": [("Ugh— not yet!", "en-US-AndrewNeural", "+18%", "+8Hz", "+38%")],
    "hurt_female": [("Kh— watch it!", "en-US-AvaNeural", "+18%", "+12Hz", "+38%")],
    "hurt_heavy": [("Grrgh— scratch damage!", "en-US-ChristopherNeural", "+10%", "-10Hz", "+42%")],

    # High-Drama Arcade Combat Announcer (EricNeural / ChristopherNeural)
    "ann_fight": [
        ("Armor cores synchronized...", "en-US-EricNeural", "+6%", "-4Hz", "+30%"),
        ("Engage— Fight!", "en-US-EricNeural", "+16%", "+8Hz", "+50%"),
    ],
    "ann_break": [("Defense obliterated— Armor Break!", "en-US-EricNeural", "+15%", "+8Hz", "+50%")],
    "ann_parry": [("Unbelievable reflex— Perfect Parry!", "en-US-EricNeural", "+16%", "+10Hz", "+50%")],
    "ann_reaction": [("Elemental surge— Critical Resonance!", "en-US-EricNeural", "+15%", "+8Hz", "+48%")],
    "ann_style_s": [("Savage combo— S Rank Style!", "en-US-EricNeural", "+15%", "+10Hz", "+50%")],
    "ann_style_sss": [("Unstoppable! Godlike Triple-S Style!", "en-US-EricNeural", "+16%", "+14Hz", "+50%")],
    "ann_boss": [
        ("Warning! Extreme energy reading ahead!", "en-US-EricNeural", "+12%", "+6Hz", "+45%"),
        ("Apex threat approaching— prepare for battle!", "en-US-ChristopherNeural", "-4%", "-12Hz", "+48%"),
    ],
    "ann_victory": [
        ("All hostiles neutralized!", "en-US-EricNeural", "+10%", "+4Hz", "+44%"),
        ("Glorious Victory!", "en-US-EricNeural", "+14%", "+12Hz", "+50%"),
    ],
    "ann_defeat": [
        ("Critical core failure...", "en-US-ChristopherNeural", "-12%", "-16Hz", "+22%"),
        ("Armor offline... Mission failed.", "en-US-ChristopherNeural", "-14%", "-20Hz", "+26%"),
    ],
}


async def synth_seg(sem: asyncio.Semaphore, seg: Seg) -> bytes:
    phrase, voice, rate, pitch, volume = seg
    async with sem:
        for attempt in range(4):
            try:
                comm = edge_tts.Communicate(phrase, voice, rate=rate, pitch=pitch, volume=volume)
                chunks: list[bytes] = []
                async for msg in comm.stream():
                    if msg["type"] == "audio":
                        chunks.append(msg["data"])
                data = b"".join(chunks)
                if len(data) < 400:
                    raise RuntimeError(f"Empty audio segment for '{phrase}'")
                return data
            except Exception:
                if attempt == 3:
                    raise
                await asyncio.sleep(0.6 * (attempt + 1))
    raise RuntimeError(f"Failed segment: {phrase}")


async def synth_clip(sem: asyncio.Semaphore, key: str, segs: list[Seg]) -> None:
    out_path = OUT_DIR / f"{key}.mp3"
    parts = [await synth_seg(sem, s) for s in segs]
    out_path.write_bytes(b"".join(parts))
    print(f"Wrote {out_path.name:28s} ({len(segs)} segs, {out_path.stat().st_size} bytes)")


async def run() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    sem = asyncio.Semaphore(2)
    await asyncio.gather(*(synth_clip(sem, k, segs) for k, segs in CLIPS.items()))
    print(f"EMOTIONAL_TTS_OK:{len(CLIPS)}")


if __name__ == "__main__":
    asyncio.run(run())
