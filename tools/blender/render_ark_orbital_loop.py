"""Composite Cycles passes into the desktop poster and a periodic H.264 loop.
uv run --with opencv-python-headless --with imageio-ffmpeg tools/blender/render_ark_orbital_loop.py --render
"""
import math
from pathlib import Path
import subprocess
import sys

import cv2
import imageio_ffmpeg
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / ".temp" / "blender"
ASSETS = ROOT / "frontend" / "public" / "assets"
SIZE = (1920, 1080)
FPS, SECONDS = 30, 24
cv2.setNumThreads(6)


def read(name):
    rgba = cv2.imread(str(OUT / (name+".png")), cv2.IMREAD_UNCHANGED)
    # Premultiply before downsampling to conserve subpixel wire coverage.
    rgb = rgba[:,:,:3].astype(np.float32) * (1/65535)
    rgb *= rgba[:,:,3:4].astype(np.float32) * (1/65535)
    return cv2.resize(rgb, SIZE, interpolation=cv2.INTER_AREA)


def blur(layer, sigma):
    step = max(1,int(sigma / 3))
    small = cv2.resize(layer, (1920//step,1080//step), interpolation=cv2.INTER_AREA)
    return cv2.resize(cv2.GaussianBlur(small,(0,0),sigma/step),SIZE)


def u8(rgb):
    return np.clip(rgb*255,0,255).astype(np.uint8)


def plates():
    y,x = np.mgrid[:1080,:1920].astype('f') / (1920/1376)
    x -= 688
    z = 487-y
    r = np.hypot(x,z)
    def spot(cx,cz,w,h):
        return np.exp(-((x-cx)/w)**2-((z-cz)/h)**2)
    def tint(light,bgr):
        return light[:,:,None]*np.array(bgr,'f')

    stars, planet, net = map(read, ('stars','horizon','shell'))
    sky = np.full_like(stars, (.038,.016,.009))
    sky += stars*.77 + blur(stars,1.3)*.62
    sky += tint(spot(-510,150,290,240),(.04,.025,.002))
    sky += tint(spot(495,-112,228,87),(.029,.008,.022))
    # The shell is visible in front of the planet only at the silhouette.
    sky *= np.clip((r-232)*1.5,0,1)[:,:,None]
    planet *= (.045 + .955*np.exp(-np.maximum(232-r,0)/11))[:,:,None]
    sky += planet
    axial = np.clip((z-x*.14)/235,0,1)
    rim = np.exp(-((r-231.7)/3.4)**2)*axial**3
    corona = np.exp(-((r-232)/42)**2)*axial**6
    horizon = tint(rim,(1,1,.93)) + tint(corona,(.37,.38,.285))
    horizon += tint(spot(-42,224,194,88),(.36,.29,.21))
    horizon += tint(spot(-93,212,85,15),(.12,.095,.078))
    horizon += blur(planet,9)*.7
    net *= np.clip((r-180)/78,0,1)[:,:,None]
    net *= (.87-.55*spot(0,410,213,72)-.39*spot(-355,-148,105,140))[:,:,None]
    net *= np.array([1.11,.61,.69],'f')
    core = spot(353,-12,55,78)
    # Spectral dispersion is localized to the most highly charged sector.
    bright = net * core[:,:,None]
    net *= (1-.66*core)[:,:,None]
    for i,offset in enumerate((1,-6,7)):
        net[:,:,i] += np.roll(bright[:,:,i],offset,axis=1)*(.8,2.35,2.55)[i]
    net += blur(net,1.8)*.82 + blur(net,7)*1.32 + blur(net,23)*1.85
    net += tint(spot(-345,43,33,31),(.33,.016,.165))*np.minimum(net*8+.15,1)
    net += tint(spot(-378,-181,47,55),(.19,.004,.21))
    net += tint(spot(-315,235,72,60)+spot(268,295,89,64),(.156,.028,.0))
    for px,pz in ((364,-20),(338,27),(393,-30),(-375,-171),(-316,239)):
        net += tint(spot(px,pz,74,3),(.118,.032,.085))
    # A few glints scatter along the horizontal axis of the lens.
    net += tint(spot(394,-23,75,8),(.044,.009,.088))
    net += tint(spot(-376,-178,56,6),(.09,.01,.10))
    return u8(sky),u8(horizon),u8(net)


def main():
    sky,horizon,net = plates()
    # Coherent waves travel along the emissive lattice. Integer harmonics
    # ensure the end meets the start with continuous speed and brightness.
    y,x = np.mgrid[:135,:240].astype('f')
    theta = np.arctan2(y-85,x-120)
    radial = np.hypot(x-120,y-85)
    def frame(t):
        phase = t * math.tau
        light = (.84 + .23*np.sin(5*theta+phase*2)
                 + .23*np.cos(radial*.53+3*phase-theta*4)
                 + .16*np.sin(x*.78-y*.41-5*phase))
        wave = cv2.resize(light,SIZE,interpolation=cv2.INTER_CUBIC)
        field = cv2.multiply(net,cv2.merge([wave]*3),dtype=cv2.CV_8U)
        base = cv2.addWeighted(sky,1,horizon,1+.065*math.sin(phase),0)
        return cv2.add(base,field)

    poster = frame(0)
    cv2.imwrite(str(OUT/"poster.png"),poster)
    cv2.imwrite(str(OUT/"review.jpg"),cv2.resize(poster,(1376,774),interpolation=cv2.INTER_AREA))
    if "--render" not in sys.argv:
        return
    video = OUT/"eclipse.mp4"
    args = [imageio_ffmpeg.get_ffmpeg_exe(),"-loglevel","error","-y","-f","rawvideo",
            "-pixel_format","bgr24","-video_size","1920x1080","-framerate",str(FPS),
            "-i","pipe:0","-c:v","libx264","-preset","medium","-crf","16",
            "-pix_fmt","yuv420p","-movflags","+faststart",str(video)]
    with subprocess.Popen(args,stdin=subprocess.PIPE) as proc:
        for i in range(SECONDS*FPS):
            proc.stdin.write(frame(i/(SECONDS*FPS)).tobytes())
        proc.stdin.close()
        if proc.wait():
            raise RuntimeError("H.264 encoding failed")
    video.replace(ASSETS/"ark-orbital-loop.mp4")
    (OUT/"poster.png").replace(ASSETS/"ark-orbital-poster.png")


if __name__ == "__main__":
    main()
