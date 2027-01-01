# OrboPop

Two new satisfying ball videos every day, made on your phone or laptop.
Balls bounce off the walls like billiards. A machine catches them, crushes them bit by bit,
and lets twice as many out. The machine never stops: when the arena is completely
full it crushes one more time, and the moment those balls double, everything explodes.
Sometimes the machine breaks, sometimes it just keeps working while the balls fly.

- 1080 x 1920, 60 frames per second, 20 to 30 seconds (longer with a slow machine or a ball that dodges), with sound
- 17 machines (press, flower, jaws, gears, claws, scissors, crane, carousel, star press, rolling gears, oval gear, fingernails, spiral, zipper, wrecking balls, piano press, triple press), plus the bead dance: a thousand beads that all land together
- 3 arenas (box, hexagon, circle), 5 metal styles, 9 endings (shatter breaks all the steel to pieces, red hot makes the border glow and leak before it bursts, three with a creature: monster, octopus, snake)
- **Dodge**: one button, for every machine. The first ball gets away again and again for 10 to 15 seconds before it is caught
- **Big to small** balls: one big glossy ball that breaks into smaller and smaller ones, in mixed colours
- Choose the machine, how fast it moves (slower makes a longer video), sounds, walls, a thin line, a steel ring or a gear ring as border, a steady or shaky one, bounce, ball size, metal, colours, the ending, and if the machine breaks or keeps working. Or leave them on Auto
- After a shuffle you see what was picked, and tap what you want to keep for the next one
- Four sounds, each with its own on/off switch, samples, volume and your own files: background, pop, border and explosion
- The number caught is different every time, and it always comes out doubled (the triple press starts with four out of one)
- Every split gets a new colour (with big to small balls they are mixed)
- The end of each video joins its beginning, so it loops
- Everything runs in the browser: no server, no account, nothing to install

## Try it on this computer

```bash
cd ~/orbopop
python3 -m http.server 8377
```

Open http://localhost:8377 in Chrome.

## Put it on GitHub and on your phone

1. On github.com, create a new **public** repository called `orbopop`. Leave it empty.
2. Run this in Ubuntu, with your own GitHub username:

   ```bash
   cd ~/orbopop
   git init -b main
   git add .
   git commit -m "Ball video maker"
   git remote add origin https://github.com/YOUR-USERNAME/orbopop.git
   git push -u origin main
   ```

3. On GitHub: **Settings > Pages > Branch: main > Save**.
4. After about a minute, open `https://YOUR-USERNAME.github.io/orbopop/` on your phone.
5. Add it to the home screen: Chrome menu > *Add to Home screen*, or Safari share button > *Add to Home Screen*.

Saving needs the `https://` address (or `localhost`). It does not work from a plain `http://192.168...` address.

## Sounds

Tap **Sounds**. Every sound has its own card, and tapping a sample plays it.

| Sound | When you hear it | Samples |
| --- | --- | --- |
| Background sound | Always, in time with every move of the machine. Real recordings. On Auto each machine has its own | hydraulic press, air press, punch press, gear machine, triple press (a motor that winds up and a heavy slam) |
| Pop sound | Every time balls double. Few balls: each one pops. Many: a whole crowd | rising pops (four quick notes, higher every time), bubbles, water drops, bubble wrap, marbles, wood, keyboard, glass ting, classic, pop melody (every ball plays the next note), 7 instruments, guess the song, song storm |
| Border sound | Every time a ball touches the border | soft tap, glass ticks (every single touch is heard), tiny clicks (balls touching each other too), and most of the pop sounds |
| Explosion sound | The ending | big boom, deep bass, fireworks, sparkle, red hot blast |

A shuffle also decides which sounds are on and off. A sound you choose by hand always stays.

### Your own sounds

Tap **Add sound** in any card and pick an MP3, WAV or MP4 (from a video only its sound is used).
Drag the two handles to choose where it starts and stops, up to 30 seconds. Then choose how it plays:

- Background: always repeating, or every time the machine closes
- Pop and border: **Pile up** (on top of the last one), **Restart** (cuts the last one) or **Keep going** (plays a bit more of the song each time)
- Explosion: at the explosion, or when it is full

Up to 16 sounds. They are kept on that phone or laptop only, never uploaded, so add them once on each device.
Use sounds you are allowed to post.

## Change the watermark

Edit `config.js`. To rename the app itself too, change the name in `index.html` and `manifest.webmanifest`.

## Which browsers can save

- Android: up-to-date Chrome
- iPhone: Safari on iOS 26 or newer
- Laptop: Chrome or Edge on Windows or Mac. Firefox, and any browser on desktop Linux, cannot add the sound.

## Files

| File | What it does |
| --- | --- |
| `config.js` | Watermark and hashtags |
| `js/recipe.js` | Picks each day's machine, style, colours and ending, and lists what can be chosen |
| `js/machines.js` | The 17 machines |
| `js/beads.js` | The bead dance |
| `js/shape.js` | The walls: box, hexagon, circle |
| `js/sim.js` | Ball physics, timing, explosions |
| `js/creatures.js` | The monster, octopus and snake endings |
| `js/scene.js` | Drawing |
| `js/synth.js` | The tools every sound is built with |
| `js/noises.js` | The machine recordings, and the sound of one ball |
| `audio/` | Real presses, cut into single moves (see below) |
| `js/sound.js` | Instruments, effects and the mixer |
| `js/packs.js` | Which sound plays when |
| `js/clips.js` | Your own sounds |
| `js/cutter.js` | The screen where you cut a sound |
| `js/video.js` | Starts the right kind of video |
| `js/export.js`, `js/mp4.js` | Making the video file |
| `js/app.js` | Buttons and preview |

## Where the machine sounds come from

All of them are public domain (CC0) recordings from freesound.org, free to use in any video:

- [Hydraulic press working and shut down](https://freesound.org/people/Andriejus/sounds/866648/)
- [Press at work](https://freesound.org/people/mark646/sounds/209217/)
- [Punch press, 20 ton](https://freesound.org/people/dnewtonjr/sounds/232597/) and [10 ton](https://freesound.org/people/dnewtonjr/sounds/232598/)
- [Pneumatics of a screen printing machine](https://freesound.org/people/JappeHallunken/sounds/501304/)
