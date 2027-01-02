import cv2,numpy as np,subprocess
cap=cv2.VideoCapture('../ending_graded_v3b_continuous.mp4'); cap.set(cv2.CAP_PROP_POS_FRAMES,480); f=cap.read()[1]
fr=[f]*3
p=subprocess.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','bgr24','-s','720x1280','-r','24','-i','-','-c:v','libx264','-crf','16','-preset','slow','-pix_fmt','yuv420p','/tmp/rt.mp4'],stdin=subprocess.PIPE)
for x in fr:p.stdin.write(x.tobytes())
p.stdin.close();p.wait()
g=cv2.VideoCapture('/tmp/rt.mp4').read()[1]
print((g.astype(float)-f).mean((0,1)),np.abs(g.astype(float)-f).mean())
