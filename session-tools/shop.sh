#!/bin/bash
cd /home/user/wain
nice -n 10 python3.13 tools/blender/render_shop.py --out /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/shopfinal --width 1920 --height 1080 --samples 96 >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/shop.log 2>&1
echo SHOPDONE >> /tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/shop.log
