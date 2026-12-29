# Code traffic: story and animation guidelines

## The story in one line
Unstructured work drives in, passes through Fanout, and drives out in order.

## Cast
| Character | Means | Look | Behaviour |
|---|---|---|---|
| Vehicle | One task and its session | Kenney car kit, repainted | Always moving in this section; it will stop for you in Control tower |
| Messy side | Terminal tabs with no structure | Warm, muted, red lamp | Swerves, fishtails, hops, faces any way |
| The mark | Fanout | Extruded cyan icon, chrome sides | Floats and turns slowly. It is the only hero object |
| The gate | The moment of structure | Steel arch, neon rings | Repaints every vehicle that passes |
| Lane | A git worktree | Dark tarmac, cyan edge lines | Straight, parallel, never crossing |
| Lamp | Session status | Green working, amber needs you, red unknown | The colour is always paired with words |

## Beats and camera
| Beat | Scroll | Shot | Feeling |
|---|---|---|---|
| Arrival | load | Crane down to a wide three-quarter view | "What is this place?" |
| 01 Chaos drives in | 1/3 | Low, inside the messy side | Too much at once |
| 02 One junction | 2/3 | Close, looking up at the mark | Relief |
| 03 Order drives out | end | High, down the lanes | Calm and in control |

## Motion rules
1. Movement has a meaning: swerving is confusion, straight lines are order. Nothing drifts for decoration.
2. One thing leads at a time. During a camera move, text waits; when the camera settles, text arrives.
3. Camera moves are eased and damped, never linear. Each beat holds still for part of its scroll.
4. Type enters letter by letter with a slight overshoot (0.8 s, 25 ms stagger). Body text follows 250 ms later.
5. "Pause motion" stops traffic and type. Reduced motion starts paused, with no smooth scroll or intro.

## Colour and type
- Ground `#070a0c`, ink `#eef4f3`, lane cyan `#3bc4d6`, working `#4cc38a`, needs you `#f2b441`, chaos `#e5686d`.
- Red is for the messy side only. Amber appears once per screen at most.
- Headlines: Instrument Sans 700 with a moving white, cyan, green gradient. Body: Inter.

## Budgets
- One canvas and one WebGL context. Pixel ratio capped at 1.75 (1.5 on phones).
- 24 vehicles, one shadow-casting light, one bloom pass.
- Check every beat at 1440 px and 390 px before calling it done.

## Still to build
Each new section reuses this cast and these rules.

| Section | Moment | New asset |
|---|---|---|
| Control tower | One vehicle waits at an amber barrier; ⌘J or a click lifts it | Signal gantry, barrier |
| Cargo inspection | A container unfolds into removed and added code | Hinged container, the real diff screenshot |
| The island | A dome closes; nothing leaves your Mac | Island, dome, the optional update-check boat |
| Top view | Seen from above, the roads become the logo | Camera shot only |

## Credits and licences
- Vehicles: Kenney Car Kit 3.1, CC0 (`models/License.txt`).
- Instrument Sans, OFL 1.1 (`fonts/OFL.txt`).
- `../vendor/interchange.js` bundles three.js (MIT), postprocessing (Zlib), Lenis (MIT) and GSAP with ScrollTrigger and SplitText ([GSAP standard licence](https://gsap.com/standard-license), free to use, not open source).
