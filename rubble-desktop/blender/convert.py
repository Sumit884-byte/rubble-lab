# Pack Poly Haven maps the way Unity HDRP wants them: R metal, G occlusion, B unused, A smoothness.
import os; os.environ['OPENCV_IO_ENABLE_OPENEXR']='1'
import cv2, numpy as np, sys, glob, shutil, concurrent.futures as cf
src, out = sys.argv[1:3]
def tex(d):
    n=os.path.basename(d); a=cv2.imread(f'{d}/{n}_arm_4k.jpg')[:,:,::-1]
    m=np.dstack([np.zeros_like(a[:,:,0])+128, a[:,:,0], a[:,:,2], 255-a[:,:,1]]); cv2.imwrite(f'{out}/Tex/{n}_mask.png',m,[cv2.IMWRITE_PNG_COMPRESSION,1])
    for k in ('diff','nor_gl','disp'): shutil.copy(f'{d}/{n}_{k}_4k.jpg',f'{out}/Tex/{n}_{k}.jpg')
    return n
def model(d):
    n=os.path.basename(d); o=f'{out}/Models/{n}'; os.makedirs(o,exist_ok=True); shutil.copy(glob.glob(f'{d}/*.fbx')[0],f'{o}/{n}.fbx')
    for f in glob.glob(f'{d}/textures/*_diff_2k.*'):
        b=os.path.basename(f).split('_diff_2k')[0]; shutil.copy(f,f'{o}/{b}_diff{os.path.splitext(f)[1]}')
        g=lambda k: next(iter(glob.glob(f'{d}/textures/{b}_{k}_2k.*')),None)
        def rd(p):
            i=cv2.imread(p,cv2.IMREAD_UNCHANGED); i=i if i.ndim==2 else i[:,:,1] if 'nor' not in p else i; return (np.clip(i.astype(float)/(255 if i.dtype==np.uint8 else 65535 if i.dtype==np.uint16 else 1),0,1)*255).round().astype(np.uint8)
        cv2.imwrite(f'{o}/{b}_nor_gl.png',rd(g('nor_gl'))[:,:,:3]); r=rd(g('rough')); m=rd(g('metal')) if g('metal') else r*0
        cv2.imwrite(f'{o}/{b}_mask.png',np.dstack([r*0+128,r*0+255,m,255-r]),[cv2.IMWRITE_PNG_COMPRESSION,1])
    return n
with cf.ThreadPoolExecutor(5) as p: print(list(p.map(tex,sorted(glob.glob(src+'/tex/*')))),list(p.map(model,sorted(glob.glob(src+'/model/*')))))
for f in glob.glob(src+'/hdri/*/*.hdr'): shutil.copy(f,f'{out}/Tex/'+os.path.basename(f))
