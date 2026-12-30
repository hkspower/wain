# The light changes, applied to a copy of the game's source: python3 patch.py <src/game folder>
import sys
G=sys.argv[1].rstrip("/")+"/"
def edit(f,pairs):
    s=open(G+f).read()
    for a,b in pairs:
        assert s.count(a)==1,(f,s.count(a),a[:90]); s=s.replace(a,b)
    open(G+f,"w").write(s)
edit("flare.ts",[
("  threshold: 1.0,\n  knee: 0.5,\n  strength: 0.48,\n","  threshold: 1.0,\n  knee: 0.5,\n  // Was 0.48. The halo a lens throws is a fraction of the light, not a second lamp beside it.\n  strength: 0.28,\n"),
("  /** Halo diameter, metres, before the per-lamp size. Unchanged. */\n  haloSize: 0.85,","  /** Halo diameter, metres, before the per-lamp size. Was 0.85. */\n  haloSize: 0.7,"),
("  haloOpacity: 0.5,\n","  haloOpacity: 0.34,\n"),
("  /** At night on the player's car (applyDaylight). Unchanged. */\n  nightHalo: 0.9,","  /** At night on the player's car (applyDaylight). Was 0.9. */\n  nightHalo: 0.52,"),
("  /** Star diameter, metres. Was 1.7. */\n  starSize: 1.2,","  /** Star diameter, metres. Was 1.7, then 1.2. */\n  starSize: 0.95,"),
("  /** As built. Was 0.62. */\n  starOpacity: 0.42,","  /** As built. Was 0.62, then 0.42. */\n  starOpacity: 0.24,"),
("  /** At night on the player's car. Was 0.9, the same as the halo. */\n  nightStar: 0.55,","  /** At night on the player's car. Was 0.9, the same as the halo, then 0.55. */\n  nightStar: 0.28,"),
("/** How much of a lamp's flare shows at `cosOff`,","""/**
 * A street lamp's own glow, at the lens 12 m up: the corona under it and the star a lens throws.
 * The star's core stays white, because at range it is the lamp head; what came down is how far
 * both reach. At 2.8 and 2.6 m they were eight times the size of the 0.3 m lens they come from,
 * and with the bloom on top every lamp down the road was a white cross in a ball of fog.
 */
export const LAMP_GLOW = {
  /** Corona diameter, metres, and its opacity at full dark. Were 2.8 and 0.85. */
  coronaSize: 1.9,
  corona: 0.46,
  /** Star diameter, metres, and its opacity at full dark. Were 2.6 and 0.55. */
  starSize: 1.6,
  star: 0.4,
} as const;

/** How much of a lamp's flare shows at `cosOff`,""")])
edit("cars.ts",[("  glowIdle: 0.16,\n  glowBrake: 0.5,","  glowIdle: 0.1,\n  glowBrake: 0.32,")])
s=open(G+"world.ts").read()
def rep(a,b,n=1):
    global s
    assert s.count(a)==n,(s.count(a),a[:90]); s=s.replace(a,b)
rep("coronaPoints(lampPositions, 0xdbe7ff, 2.8)","coronaPoints(lampPositions, 0xdbe7ff, LAMP_GLOW.coronaSize)")
rep("        size: 2.6,\n        transparent: true,\n        opacity: 0.55,","        size: LAMP_GLOW.starSize,\n        transparent: true,\n        opacity: LAMP_GLOW.star,")
rep("(lampCoronaPts.material as THREE.PointsMaterial).opacity = 0.85 * lampLevel;","(lampCoronaPts.material as THREE.PointsMaterial).opacity = LAMP_GLOW.corona * lampLevel;")
rep("    // Tight: 2.8 m. A 4.6 m round corona","    // Tight: LAMP_GLOW.coronaSize. A 4.6 m round corona")
rep("(0.55 + Math.sin(time * 9.1) * 0.06 + Math.sin(time * 15.9) * 0.04) * lampLevel;","(LAMP_GLOW.star + Math.sin(time * 9.1) * 0.03 + Math.sin(time * 15.9) * 0.02) * lampLevel;")
rep('import { pointGlowTexture, poolGlowTexture } from "./glow";','import { LAMP_GLOW } from "./flare";\nimport { pointGlowTexture, poolGlowTexture } from "./glow";')
open(G+"world.ts","w").write(s)
