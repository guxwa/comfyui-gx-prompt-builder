# ファイル編集の確認：実データの写しに対して、ランダムな編集をくり返し、中身・コメント・改行が崩れないかを見る
# 使い方：python tests/test_edit.py <このノードのフォルダ> <元データのフォルダ> <作業用フォルダ> <乱数の種> <回数>
import sys,os,shutil,random,importlib,types,difflib,time,json,collections
R,SRC,W=sys.argv[1:4]; sys.dont_write_bytecode=True
pk=types.ModuleType('gxpb'); pk.__path__=[R]; sys.modules['gxpb']=pk
D=importlib.import_module('gxpb.pb_data'); E=importlib.import_module('gxpb.pb_edit'); F=importlib.import_module('gxpb.pb_fav')
shutil.rmtree(W,ignore_errors=True); os.makedirs(W+'/Presets')
for d in('Wildcards','Tags','Prompts'):
    os.makedirs(W+'/'+d)
    for n in os.listdir(SRC+'/'+d):
        if n.lower().endswith(('.yml','.yaml','.txt')): shutil.copy(f'{SRC}/{d}/{n}',f'{W}/{d}/{n}')
open(W+'/Tags/z.txt','wb').write('# 見出し\r\na, b\r\n\r\nc\r\n'.encode())
open(W+'/Tags/odd.yaml','w').write('# top\na: [x, y]\nb: {k: v}\nc:\nd: |\n  l1\n  # not comment\ne:\n- - p\n  - q\n- r # note\n\n# 後ろ\nf: &A\n - s\ng: *A\n')
D.load_settings=lambda:{"roots":[{"label":"Wildcards","path":W+"/Wildcards","wildcard":True},{"label":"Tags","path":W+"/Tags"},{"label":"Prompts","path":W+"/Prompts","prompts":True}],"presets_dir":W+"/Presets"}
rng=random.Random(int(sys.argv[4])); st=collections.Counter(); slow=0
def containers(node,p=()):
    yield p,node
    if isinstance(node,dict) and not D.is_prompt(node):
        for k,v in node.items():
            if isinstance(v,(dict,list)) or v is None: yield from containers(v,p+(str(k),))
VAL=['1boy','a: b, c','# hash','yes','012','- x','{a|b}, __X/y__','"q"',"it's",'<!neg!>','日本語、の文','[z','x: ','null','*st','{2$$, $$a|b}','a #b']
files=D.list_files(); N=int(sys.argv[5])
for n in range(N):
    f=rng.choice(files); data=D.get_file(f['path'])["data"]
    before=open(f['path'],encoding='utf-8-sig',newline='').read()
    if f['name'].endswith('.txt'):
        act=rng.choice(['entry_add','entry_set','entry_del']); ln=data; i=rng.randrange(len(ln)) if ln else 0
        if act!='entry_add' and not ln: continue
        exp=list(ln); v='v%d'%n; b={'value':v,'i':i,'old':ln[i] if ln else ''}
        if act=='entry_add': exp.append(v)
        elif act=='entry_set': exp[i]=v
        else: del exp[i]
        E.edit(f['id'],[],act,b); assert D.get_file(f['path'])["data"]==exp; st['txt']+=1; continue
    p,c=rng.choice([x for x in containers(data)]) if len(files)<3 else (lambda L:L[min(rng.randrange(len(L)),rng.randrange(len(L)))])(list(containers(data)))
    p=list(p); v=E._line(rng.choice(VAL)+(str(n) if rng.random()<.5 else '')); b={}; exp=E._clone(data)
    def at(o,p):
        for x in p: o=o[D._find_key(o,x)]
        return o
    if D.is_prompt(c):
        act=rng.choice(['prompt_set','rename','delete']); b={'sections':[{'name':'x','items':[{'text':v,'on':n%2==0}]}],'name':'完%d'%n}
    elif isinstance(c,list):
        act=rng.choice(['entry_add','entry_set','entry_del'])
        if act!='entry_add':
            if not c: continue
            i=rng.randrange(len(c)); b={'i':i,'old':D.describe([c[i]])["entries"][0]["value"]}
        b['value']=v; b['label']=rng.choice(['','L: %d'%n])
    else:
        ch=['rename','delete','group_add'] if p else ['group_add']
        if f['prompts']: ch+=['prompt_add']*2
        elif not f['wildcard']: ch+=['entry_add']*2+(['entry_set','entry_del']*2 if D._is_leaf_dict(c) else [])
        elif c in({},None) and p: ch+=['entry_add']
        act=rng.choice(ch); b={'name':rng.choice(['名%d'%n,str(n),'yes' if rng.random()<.1 else 'g %d'%n]),'value':v,'label':rng.choice(['%d'%n,'ラ:%d'%n]),'sections':[{'name':'x','items':[v]}]}
        if act in('entry_set','entry_del'): k=rng.choice(list(c)); b.update(key=str(k),old=D._to_text(c[k]))
    t=time.time()
    try: res=E.edit(f['id'],p,act,b)
    except ValueError as e: st['断り:'+str(e)[:14]]+=1; assert open(f['path'],encoding='utf-8-sig',newline='').read()==before; continue
    slow=max(slow,time.time()-t)
    now=D.get_file(f['path'])["data"]; now={} if now is None else now
    # 期待する中身を別に作って比べる
    if D.is_prompt(c) or act in('rename','delete','prompt_set'):
        par=at(exp,p[:-1]); k=D._find_key(par,p[-1])
        if act=='delete': del par[k]
        elif act=='prompt_set': par[k]=D.prompt_pack(b['sections'])
        else:
            nn=E._name(f,b['name']); it=[(nn if x==k else x,y) for x,y in par.items()]; par.clear(); par.update(it)
        assert E._same(now,exp),(f['name'],p,act,b)
    elif isinstance(c,list) and c:
        L=at(exp,p); x={b['label']:v} if b['label'] else v
        if act=='entry_add': L.append(x)
        elif act=='entry_set': L[b['i']]=x
        else: del L[b['i']]
        assert E._same(now,exp),(f['name'],p,act,b)
    elif act=='entry_set': assert D._to_text(at(now,p)[D._find_key(at(now,p),b['label'])])==v
    st[act]+=1; st['全体書き直し']+=bool(res.get('reformatted'))
    if res.get('reformatted'): st['書直:'+f['name']+':'+act]+=1
    else:
        after=open(f['path'],encoding='utf-8-sig',newline='').read()
        assert ('\r\n' in before)==('\r\n' in after) or not before.count('\n')
        A,B=before.split('\n'),after.split('\n')
        i=0
        while i<min(len(A),len(B)) and A[i]==B[i]: i+=1
        j=0
        while j<min(len(A),len(B))-i and A[-1-j]==B[-1-j]: j+=1
        ch=max(len(A),len(B))-i-j
        ca=sum(l.strip().startswith('#') for l in A); cb=sum(l.strip().startswith('#') for l in B)
        if act not in('delete','prompt_set') : assert ch<60 or act=='entry_del',(f['name'],act,ch)
        if act!='delete': assert ca<=cb,(f['name'],act,ca,cb)
print(dict(st)); print('最も遅い1回 %.2f秒'%slow)
bd=[ (r,len(fs)) for r,_,fs in os.walk(W+'/Presets/backup') if fs]; assert max(x for _,x in bd)<=10; print('控え',len(bd),'ファイル分、最大',max(x for _,x in bd))
f=files[0]; cur=open(f['path'],'rb').read(); L=D.backup_list(f['id']); print(L[:1])
D.backup_restore(f['id'],L[-1]['id']); D.backup_restore(f['id'],D.backup_list(f['id'])[0]['id']); assert open(f['path'],'rb').read()==cur; print('控えの戻し OK')
