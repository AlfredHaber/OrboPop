# OrboPop

Two new satisfying ball videos every day, made on your phone or laptop.
One ball turns into a thousand, the circle fills up, shakes, and explodes.

- 1080 x 1920, 60 frames per second, 22 to 28 seconds, with sound
- 8 characters, 4 endings, 8 colour themes, 5 ball styles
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
| `js/recipe.js` | Picks each day's character, colours, ball count and ending |
| `js/heroes.js` | The 8 characters |
| `js/sim.js` | Ball physics, timing, explosions |
| `js/scene.js` | Drawing |
| `js/sound.js` | All sound effects |
| `js/export.js`, `js/mp4.js` | Making the video file |
| `js/app.js` | Buttons and preview |
