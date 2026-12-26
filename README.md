# OrboPop

Two new satisfying ball videos every day, made on your phone or laptop.
Balls bounce off the walls like billiards. A machine catches them, crushes them,
and lets twice as many out. When the arena is completely full it shakes, cracks,
and explodes.

- 1080 x 1920, 60 frames per second, 20 to 30 seconds, with sound
- 10 machines (press, flower, jaws, gears, claws, scissors, crane, carousel, star press, rolling gears), plus the bead dance: a thousand beads that all land together
- 3 arenas (box, hexagon, circle), 5 metal styles, 7 endings (three with a creature: monster, octopus, snake)
- Choose the machine, sound, walls, bounce, ball size, metal, colours and ending, or leave them on Auto
- After a shuffle you see what was picked, and tap what you want to keep for the next one
- 16 sound packs, from classic to weird, plus your own clips
- The number caught is different every time, and it always comes out doubled
- Every split gets a new colour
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

## Use your own sounds

Tap **Sound > My sounds > Add a sound**, pick an MP3 or WAV, and choose when it plays:
every bounce, every split, when it is full, or at the explosion. Up to 8 clips of 8 seconds.
They are kept on that phone or laptop only, never uploaded, so add them once on each device.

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
| `js/machines.js` | The 10 machines |
| `js/beads.js` | The bead dance |
| `js/shape.js` | The walls: box, hexagon, circle |
| `js/sim.js` | Ball physics, timing, explosions |
| `js/creatures.js` | The monster, octopus and snake endings |
| `js/scene.js` | Drawing |
| `js/sound.js` | Makes every sound effect |
| `js/packs.js` | Sound packs: which sound plays when |
| `js/clips.js` | Your own sounds |
| `js/video.js` | Starts the right kind of video |
| `js/export.js`, `js/mp4.js` | Making the video file |
| `js/app.js` | Buttons and preview |
