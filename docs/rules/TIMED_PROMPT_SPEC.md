# Generated shots: a timed spec per shot; after 3 to 5 failed rolls, build it in Blender

**Answer:** every generation prompt names the lens, the camera's height, distance and side, each camera move with its
start and end second, each body beat with its seconds, and every prop that must be in the shot from the first frame.
A prop that matters starts in the start frame. If 3 to 5 rolls of the tightened spec still fail, stop prompting and
build the scene in Blender (set, characters, camera and body motion) as the guide for the generation.

| | |
|---|---|
| Out | Loose prompts ("he walks with a stack of books", "camera follows"). A prop that is not in the start frame and appears later. Generic props ("a stack of books"). A sixth roll of the same failing spec. |
| In use | A timed spec per shot (template below). Start frames that already hold the key prop. Few, named, real-looking props. A roll count per slot, then the Blender guide ([`BLENDER_SCENE_THEN_SEEDANCE.md`](BLENDER_SCENE_THEN_SEEDANCE.md)). |
| His words | "Book that falls first appears out of nowhere on top of his other books. The books in general look like AI slop. White mans movements is unnatural so we need to tighten prompt being super specific on camera angles time stamps of camera movement and camera positioning, body movement etc. if that doesn't work after 3-5 generations we need to rebuild scene in blender to capture the film level of quality, character movement, and camera movement that we need" |
| When and where | 23 Dec 2026, morning CT, chat with Claude, on the CMEW cold open (CO-02, CO-03). |
| Stored in AVT as | standing rule `timed-prompt-spec` on project `8e30f156-1a5e-40a1-9600-43f0ba07e3a2` |

## The spec, per shot

```
LENS: <mm equivalent>, <aperture look>. CAMERA: <height> m, <distance> m from <subject>, <side/angle>.
0.0-2.0 s: camera <static | dolly in/out x m | pan | tracks beside at walking pace>; <subject> <body beat: feet, weight, arms, head, eyes>.
2.0-4.0 s: ...
PROPS IN FRAME FROM 0.0 s: <each prop, its look, where it is held>.
NEVER: <what failed on earlier rolls>.
```

## Evidence

CMEW cold open, 22 and 23 Dec 2026: CO-02 rolls A and B (student carrying a tall stack of generic white-paged books,
stiff stride); CO-03 roll C started from an edited frame in which the leather book was added to the top of the stack,
so it appears only from that shot on. Ledger: [`../LEDGER_CMEW_2026-12-21.md`](../LEDGER_CMEW_2026-12-21.md).

## The agent's reading (not his words)

A "failed roll" is one he would reject on the points he named: a prop that pops in, props that read as generated,
movement that is not natural, or a camera that does not do what the spec says. The roll count is per slot and per
spec; a rewritten spec after a failure keeps counting.
