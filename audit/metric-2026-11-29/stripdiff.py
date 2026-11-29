import sys,subprocess,re
repo,a,b=sys.argv[1:4]
def files(ref):
    out=subprocess.run(['git','-C',repo,'ls-tree','-r','--name-only',ref,'contracts'],capture_output=True,text=True).stdout.split()
    return set(f for f in out if f.endswith('.sol'))
def src(ref,f):
    r=subprocess.run(['git','-C',repo,'show',f'{ref}:{f}'],capture_output=True,text=True)
    s=r.stdout
    s=re.sub(r'/\*.*?\*/','',s,flags=re.S)
    s=re.sub(r'//[^\n]*','',s)
    return [re.sub(r'\s+','',l) for l in s.split('\n') if l.strip() and re.sub(r'\s+','',l)]
fa,fb=files(a),files(b)
for f in sorted(fa|fb):
    if f not in fa: print('ADDED',f);continue
    if f not in fb: print('REMOVED',f);continue
    x,y=src(a,f),src(b,f)
    if ''.join(x)!=''.join(y): print('CODE-CHANGED',f)
