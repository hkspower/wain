# Runs step 1's own shell script here, with /h moved into a scratch folder.
import json,subprocess,os,shutil
C="/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/community"; j=json.load(open(C+"/tmp/1-nr-hub-load.json.cfg"))["services"]["load"]; h=C+"/tmp/h"; shutil.rmtree(h,ignore_errors=True); os.makedirs(h)
s=j["command"][2].replace("$$","$").replace("/h/",h+"/").replace("/h\n",h+"\n"); r=subprocess.run(["sh","-c",s],env={**os.environ,**j["environment"]},capture_output=True,text=True); print(r.returncode,r.stdout,r.stderr[-300:])
print(subprocess.run(f"ls -la {h} {h}/app-*; ls {h}/app-*/node_modules/ws",shell=True,capture_output=True,text=True).stdout[:900])
