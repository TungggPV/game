"""Generate high-emotion multi-segment English character & announcer voice clips.

Synthesizes contrasting prosody sub-phrases per line via `edge-tts` (e.g., quiet
intense focus -> explosive high-energy battle shout) and concatenates them into
expression-rich `.mp3` clips in `public/assets/audio/voice/`.
"""

from __future__ import annotations

import asyncio
from pathlib import Path
import edge_tts

OUT_DIR = Path(__file__).resolve().parent.parent / "public" / "assets" / "audio" / "voice"

# Seg = (phrase, voice, rate, pitch, volume)
Seg = tuple[str, str, str, str, str]

CLIPS: dict[str, list[Seg]] = {
    # Nova Blade — Determined Heroic Lead (AndrewNeural)
    "select_nova_blade": [
        ("Nova Blade... systems armed!", "en-US-AndrewNeural", "+0%", "+0Hz", "+10%"),
        ("Let's cut straight through the dark!", "en-US-AndrewNeural", "+14%", "+10Hz", "+35%"),
    ],
    "skill_nova_blade": [
        ("Hmph!", "en-US-AndrewNeural", "+18%", "+8Hz", "+20%"),
        ("Plasma SLASH!!", "en-US-AndrewNeural", "+20%", "+16Hz", "+45%"),
    ],
    "ult_nova_blade": [
        ("All reactors... OVERLIMIT!", "en-US-AndrewNeural", "-6%", "-4Hz", "+15%"),
        ("NOVA!! OVERDRIVE!!", "en-US-AndrewNeural", "+16%", "+18Hz", "+50%"),
    ],
    # Crimson Flare — Fiery Hot-Blooded Brawler (GuyNeural)
    "select_crimson_flare": [
        ("Heh... finally some action!", "en-US-GuyNeural", "+2%", "-4Hz", "+15%"),
        ("Burn EVERY LAST ONE to ash!!", "en-US-GuyNeural", "+15%", "+12Hz", "+45%"),
    ],
    "skill_crimson_flare": [
        ("Eat THIS!", "en-US-GuyNeural", "+18%", "+10Hz", "+30%"),
        ("FIRE BURST!!", "en-US-GuyNeural", "+20%", "+16Hz", "+50%"),
    ],
    "ult_crimson_flare": [
        ("Can you handle the heat?!", "en-US-GuyNeural", "+8%", "+4Hz", "+20%"),
        ("IGNITE!! CRIMSON METEOR!!", "en-US-GuyNeural", "+18%", "+18Hz", "+50%"),
    ],
    # Volt Sentinel — Cocky Lightning Speedster (RogerNeural)
    "select_volt_sentinel": [
        ("Volt Sentinel! Ready to roll!", "en-US-RogerNeural", "+10%", "+4Hz", "+15%"),
        ("Blink... and you're ALREADY FRIED!", "en-US-RogerNeural", "+18%", "+14Hz", "+40%"),
    ],
    "skill_volt_sentinel": [
        ("Too slow!", "en-US-RogerNeural", "+20%", "+10Hz", "+25%"),
        ("HIGH VOLTAGE!!", "en-US-RogerNeural", "+22%", "+18Hz", "+45%"),
    ],
    "ult_volt_sentinel": [
        ("Feel the sky CRACK!", "en-US-RogerNeural", "+8%", "+6Hz", "+25%"),
        ("STORM... BREAKER!!", "en-US-RogerNeural", "+18%", "+18Hz", "+50%"),
    ],
    # Emerald Phantom — Cheeky Razor-Fast Assassin (AvaNeural)
    "select_emerald_phantom": [
        ("Emerald Phantom, locked on.", "en-US-AvaNeural", "+0%", "+2Hz", "+10%"),
        ("Try keeping up... if you CAN!", "en-US-AvaNeural", "+14%", "+12Hz", "+35%"),
    ],
    "skill_emerald_phantom": [
        ("Tch—missed me!", "en-US-AvaNeural", "+18%", "+10Hz", "+25%"),
        ("WIND BLADE!!", "en-US-AvaNeural", "+20%", "+16Hz", "+45%"),
    ],
    "ult_emerald_phantom": [
        ("Now you see me...", "en-US-AvaNeural", "-6%", "-2Hz", "+10%"),
        ("Now you're GONE!! EMERALD MIRAGE!!", "en-US-AvaNeural", "+20%", "+18Hz", "+50%"),
    ],
    # Obsidian Warden — Deep Immovable Juggernaut (ChristopherNeural)
    "select_obsidian_warden": [
        ("Obsidian Warden.", "en-US-ChristopherNeural", "-12%", "-20Hz", "+20%"),
        ("Stand behind me! NOTHING BREAKS THIS WALL!!", "en-US-ChristopherNeural", "+4%", "-10Hz", "+45%"),
    ],
    "skill_obsidian_warden": [
        ("HOLD THE LINE!", "en-US-ChristopherNeural", "+6%", "-12Hz", "+35%"),
        ("EARTHQUAKE!!", "en-US-ChristopherNeural", "+12%", "-6Hz", "+50%"),
    ],
    "ult_obsidian_warden": [
        ("Brace for impact...", "en-US-ChristopherNeural", "-12%", "-20Hz", "+20%"),
        ("CRUMBLE TO DUST!! TECTONIC WRATH!!", "en-US-ChristopherNeural", "+10%", "-6Hz", "+50%"),
    ],
    # Cryo Archon — Cold Regal Empress -> Furious Tempest (SoniaNeural)
    "select_cryo_archon": [
        ("Cryo Archon.", "en-GB-SoniaNeural", "-8%", "-6Hz", "+10%"),
        ("Silence... and KNEEL before the frost!", "en-GB-SoniaNeural", "+6%", "+6Hz", "+35%"),
    ],
    "skill_cryo_archon": [
        ("SHATTER!", "en-GB-SoniaNeural", "+16%", "+10Hz", "+35%"),
        ("Glacial LANCE!", "en-GB-SoniaNeural", "+18%", "+14Hz", "+45%"),
    ],
    "ult_cryo_archon": [
        ("Winter... claims your soul.", "en-GB-SoniaNeural", "-10%", "-6Hz", "+15%"),
        ("ABSOLUTE ZERO!! ETERNAL PERMAFROST!!", "en-GB-SoniaNeural", "+14%", "+15Hz", "+50%"),
    ],
    # Void Reaper — Sinister Whisper -> Maniacal Abyssal Roar (RyanNeural)
    "select_void_reaper": [
        ("Void Reaper...", "en-GB-RyanNeural", "-14%", "-20Hz", "+10%"),
        ("Reality is so fragile. Let's SHATTER it!", "en-GB-RyanNeural", "+6%", "-6Hz", "+40%"),
    ],
    "skill_void_reaper": [
        ("Nowhere to run!", "en-GB-RyanNeural", "+12%", "-10Hz", "+30%"),
        ("VOID RIFT!!", "en-GB-RyanNeural", "+18%", "-2Hz", "+50%"),
    ],
    "ult_void_reaper": [
        ("Gaze into oblivion...", "en-GB-RyanNeural", "-14%", "-22Hz", "+15%"),
        ("TEAR REALITY!! DIMENSION ECLIPSE!!", "en-GB-RyanNeural", "+16%", "-4Hz", "+50%"),
    ],
    # Visceral Combat Kiai / Exertions
    "kiai_1": [("HAAAH!!", "en-US-GuyNeural", "+24%", "+18Hz", "+45%")],
    "kiai_2": [("KYAAAH!!", "en-US-AvaNeural", "+24%", "+20Hz", "+45%")],
    "kiai_3": [("BREAK THROUGH!!", "en-US-AndrewNeural", "+20%", "+16Hz", "+50%")],
    # Booming Arcade Announcer (ChristopherNeural)
    "ann_fight": [("ENGAGE!! FIGHT!!", "en-US-ChristopherNeural", "+16%", "-4Hz", "+50%")],
    "ann_break": [("SHIELD SHATTERED! ARMOR BREAK!!", "en-US-ChristopherNeural", "+14%", "-4Hz", "+50%")],
    "ann_parry": [("INCREDIBLE! PERFECT PARRY!!", "en-US-ChristopherNeural", "+14%", "-2Hz", "+50%")],
    "ann_reaction": [("CRITICAL RESONANCE! ELEMENTAL SURGE!!", "en-US-ChristopherNeural", "+14%", "-2Hz", "+48%")],
    "ann_boss": [
        ("DANGER!!", "en-US-ChristopherNeural", "+12%", "-4Hz", "+50%"),
        ("Massive threat detected... BOSS APPROACHING!", "en-US-ChristopherNeural", "-6%", "-14Hz", "+40%"),
    ],
    "ann_victory": [
        ("ALL TARGETS ELIMINATED!", "en-US-ChristopherNeural", "+10%", "-4Hz", "+45%"),
        ("VICTORY!!", "en-US-ChristopherNeural", "+14%", "+2Hz", "+50%"),
    ],
    "ann_defeat": [
        ("Armor offline...", "en-US-ChristopherNeural", "-14%", "-18Hz", "+15%"),
        ("Mission failed.", "en-US-ChristopherNeural", "-12%", "-20Hz", "+20%"),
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
                await asyncio.sleep(0.5 * (attempt + 1))
    raise RuntimeError(f"Failed segment: {phrase}")


async def synth_clip(sem: asyncio.Semaphore, key: str, segs: list[Seg]) -> None:
    out_path = OUT_DIR / f"{key}.mp3"
    parts = [await synth_seg(sem, s) for s in segs]
    out_path.write_bytes(b"".join(parts))
    print(f"Wrote {out_path.name:28s} ({len(segs)} segs, {out_path.stat().st_size} bytes)")


async def run() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for old_wav in OUT_DIR.glob("*.wav"):
        old_wav.unlink()
    sem = asyncio.Semaphore(2)
    await asyncio.gather(*(synth_clip(sem, k, segs) for k, segs in CLIPS.items()))
    print(f"EMOTIONAL_TTS_OK:{len(CLIPS)}")


if __name__ == "__main__":
    asyncio.run(run())
