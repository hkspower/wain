const ss=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t)},Y=c=>.2126*c[0]+.7152*c[1]+.0722*c[2];const T=[.026,.03,.042],H=[.056,.064,.085],G=[.085,.046,.01];
for(const e of [1,3,5,8,12,17]){const h=Math.sin(e*Math.PI/180),k=ss(0,.6,h),g=1-ss(0,.16,h);console.log(e,Y([0,1,2].map(i=>H[i]+(T[i]-H[i])*k+G[i]*g)).toFixed(3));}
