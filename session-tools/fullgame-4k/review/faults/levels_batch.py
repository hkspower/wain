import sys
sys.path.insert(0, "/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fullgame-4k/review/faults")
import regstat as st
def run(Q):
    for q in Q:
        s = st.stat(*q[:6])
        print(f"{q[0]:8s}{q[1]:10s}{q[6]:40s} mean {s['mean_rgb']} luma p5 {s['p5']} p50 {s['p50']} p95 {s['p95']} max {s['max']}  >=250: {s['pct_ge250']}%  >=235: {s['pct_ge235']}%  <=4: {s['pct_le4']}%")
if __name__ == "__main__":
    Q = [
     ("sharq","side",0.652,0.44,0.70,0.52,"black windscreen highlight"),
     ("salmiya","side",0.63,0.40,0.70,0.49,"black windscreen highlight"),
     ("sharq","hero",0.59,0.40,0.62,0.50,"black windscreen left slab"),
     ("salmiya","hero",0.595,0.42,0.63,0.52,"black windscreen left slab"),
     ("sharq","rear",0.262,0.415,0.285,0.46,"black wing end plate (right)"),
     ("sharq","rear",0.058,0.415,0.075,0.46,"black wing end plate (left)"),
     ("salmiya","rear",0.265,0.41,0.29,0.455,"black wing end plate (right)"),
     ("sharq","rear",0.47,0.49,0.50,0.555,"purple rear glass white patch"),
     ("salmiya","rear",0.47,0.49,0.50,0.555,"purple rear glass white patch"),
     ("sharq","front",0.265,0.465,0.335,0.515,"purple bonnet/windscreen white blotch"),
     ("salmiya","front",0.265,0.465,0.335,0.515,"purple bonnet/windscreen white blotch"),
     ("sharq","front",0.25,0.545,0.40,0.568,"purple headlamp bar"),
     ("sharq","hero",0.15,0.545,0.31,0.575,"purple headlamp bar"),
     ("sharq","rear",0.48,0.585,0.61,0.607,"purple tail bar"),
     ("sharq","rear",0.085,0.545,0.225,0.575,"black tail lamps"),
     ("salmiya","hero",0.638,0.36,0.652,0.38,"bus shelter sign"),
     ("sharq","front",0.75,0.53,0.95,0.545,"guard rail bright strip"),
     ("salmiya","wide-back",0.60,0.62,0.95,0.70,"right rail"),
     ("sharq","wide",0.65,0.60,0.95,0.72,"dark lot right of rail"),
     ("salmiya","front",0.37,0.42,0.63,0.455,"flyover deck side"),
     ("salmiya","wide-back",0.40,0.455,0.55,0.49,"flyover deck side"),
     ("sharq","hero",0.0,0.70,1.0,1.0,"road, foreground"),
     ("salmiya","hero",0.0,0.70,1.0,1.0,"road, foreground"),
     ("sharq","side",0.0,0.70,1.0,1.0,"road, foreground"),
     ("sharq","front",0.0,0.70,1.0,1.0,"road, foreground"),
     ("sharq","rear",0.0,0.70,1.0,1.0,"road, foreground"),
     ("sharq","wide",0.3,0.70,0.9,1.0,"road, foreground"),
    ]
    run(Q)
