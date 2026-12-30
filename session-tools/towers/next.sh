cd /home/user/wain
while pgrep -f "render_sky_night.py" >/dev/null; do sleep 2; done
nice -n 10 python3.13 tools/blender/render_towers.py --glb /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/towers/glb/kuwait-towers.glb --out /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/towers/p3 --lens 64 --azimuth 47 --moon=147.5,9.5 --preview > /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/towers/p3.log 2>&1
